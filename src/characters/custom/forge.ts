// ============================================================================
// The Forge: creator-only abilities. Unlike borrowed roster moves, every Forge
// ability is built for the fighter that equips it, so its colours, particles,
// sounds and the status it inflicts all come from that fighter's element.
// ============================================================================
import * as THREE from 'three';
import { lineHit, meleeSweep, radialHit, spec, targetPoint } from '../../combat/actions';
import { acrobat, animSeg, counter, counterHit, flurry, grab, launcher, slam, variant, type Flavor } from '../../combat/melee';
import { ELEMENT_COLORS, GLOW, impactFx } from '../../render/vfx';
import { clamp, yawOf } from '../../core/math';
import type { Fighter } from '../../combat/fighter';
import type { AttackType, ElementId, MoveDef, StatusId } from '../../combat/types';
import type { Sfx } from '../../core/audio';
import type { MoveNumbers } from '../../config/characters';
import type { ForgeSkillId, ForgeUltId } from './data';
import type { ComboDef } from '../types';
import { linkCombos } from '../shared';

/** The status each element inflicts (Forge hits, Elemental Edge). */
export const EDGE: Record<ElementId, { status: StatusId; time: number }> = {
  fire: { status: 'burn', time: 4 },
  water: { status: 'soaked', time: 4 },
  earth: { status: 'cracked', time: 4 },
  lightning: { status: 'shocked', time: 4 },
  wind: { status: 'winded', time: 3 },
  frost: { status: 'frostbite', time: 4 },
  shadow: { status: 'hexed', time: 3 },
  nature: { status: 'rooted', time: 0.8 },
  force: { status: 'cracked', time: 4 },
  plasma: { status: 'ionized', time: 4 },
  sound: { status: 'silenced', time: 1.2 },
  crystal: { status: 'crystallized', time: 0.6 },
  void: { status: 'grounded', time: 1.5 },
  prism: { status: 'burn', time: 4 },
  metal: { status: 'cracked', time: 4 },
  ink: { status: 'hexed', time: 3 },
};

const SOUND: Record<ElementId, Sfx> = {
  fire: 'fireWhoosh',
  water: 'splash',
  earth: 'rock',
  lightning: 'zap',
  wind: 'wind',
  frost: 'ice',
  shadow: 'shade',
  nature: 'vine',
  force: 'megaPunch',
  plasma: 'zap',
  sound: 'sonicBoom',
  crystal: 'shatter',
  void: 'teleport',
  prism: 'bloom',
  metal: 'clack',
  ink: 'whip',
};

/** Everything a Forge move needs to look and feel like its owner's element. */
interface El {
  element: ElementId;
  main: number;
  light: number;
  dark: number;
  status: StatusId;
  time: number;
  sfx: Sfx;
  fl: Flavor;
  /** A short-lived status (for multi-hit moves), or none for statuses that would stun-lock. */
  light1: { status?: StatusId; statusTime?: number };
}

function el(element: ElementId): El {
  const c = ELEMENT_COLORS[element];
  const e = EDGE[element];
  const hard = e.status === 'crystallized' || e.status === 'rooted' || e.status === 'silenced';
  const E: El = {
    element,
    main: c.main,
    light: c.light,
    dark: c.dark,
    status: e.status,
    time: e.time,
    sfx: SOUND[element],
    fl: { element, status: e.status, statusTime: e.time, fx: (f, at, power) => elemBurst(f, at, power, E) },
    light1: hard ? {} : { status: e.status, statusTime: e.time * 0.6 },
  };
  return E;
}

function elemBurst(f: Fighter, at: THREE.Vector3, power: number, E: El): void {
  const vfx = f.match.vfx;
  vfx.burst(at, { count: Math.round(8 + power * 10), color: E.light, color2: E.main, speed: [2, 5 + power * 5], life: [0.2, 0.45], size: [0.07, 0.14 + power * 0.06], shape: 'spark', drag: 3 });
  vfx.burst(at, { count: Math.round(3 + power * 5), color: E.main, color2: E.dark, speed: [1, 3 + power * 2], up: 1.5, life: [0.35, 0.7], size: [0.18, 0.3 + power * 0.1], sizeEnd: 0.3, shape: 'puff', drag: 2 });
}

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

const pw = (f: Fighter) => (f.awakened ? 1.25 : 1);

function orb(color: number, r: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(GLOW), toneMapped: false }));
  const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 1.6, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.9), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  m.add(halo);
  return m;
}

/** Hand position for casts. */
const hand = (f: Fighter, out = new THREE.Vector3()) => f.rig.worldPos('handR', out);

/** Lingering effect that stops when the caster dies. */
function linger(f: Fighter, fn: (dt: number) => boolean): void {
  f.match.effects.push({ update: (dt) => f.alive && fn(dt) });
}

function N(name: string, type: AttackType, desc: string, o: Partial<MoveNumbers> & { damage: number; cooldown: number; startup: number; active: number; endlag: number }): MoveNumbers {
  return { name, type, desc, ...o };
}

// ============================================================================
// Skills
// ============================================================================
type Maker = (E: El) => MoveDef;

/** Element Bolt: a fast shot that inflicts your element's status. */
const bolt: Maker = (E) => ({
  id: 'f_bolt',
  name: 'Element Bolt',
  type: 'PROJECTILE',
  desc: 'Fire a fast bolt of your element that inflicts its status. Awakened, it pierces.',
  anim: 'castForward',
  startup: 9,
  active: 2,
  endlag: 14,
  cooldown: 6,
  damage: 8,
  canAir: true,
  track: true,
  moveMult: 0.3,
  ai: { min: 3, max: 18, kind: 'ranged', weight: 1.2 },
  onActiveStart(f) {
    const mt = f.match;
    const from = hand(f);
    const dir = f.aimVector(new THREE.Vector3());
    const t = mt.combat.aimTarget(f, 22, 0.5);
    if (t) dir.subVectors(t.chest(), from).normalize();
    mt.audio.play(E.sfx, { pos: f.pos, vol: 0.7, pitch: 1.2 });
    mt.vfx.flash(from, E.light, 1.6, 0.1);
    mt.projectiles.spawn({
      owner: f,
      element: E.element,
      pos: from,
      vel: dir.multiplyScalar(32),
      radius: 0.45,
      life: 0.85,
      pierce: f.awakened,
      reflectable: true,
      mesh: orb(E.light, 0.22),
      spec: (p) => spec(f, { name: 'Element Bolt', type: 'PROJECTILE', damage: 8 * pw(f) * p.damageMult, knockback: 7, lift: 4, hitstun: 0.45, status: E.status, statusTime: E.time }),
      onUpdate: (p) => mt.vfx.burst(p.pos, { count: 2, color: E.light, color2: E.main, speed: [0.3, 1.2], life: [0.12, 0.25], size: [0.08, 0.15], shape: 'spark' }),
      onHit: (p) => impactFx(mt.vfx, p.pos, E.element, false),
      onExpire: (p, why) => {
        if (why !== 'hit') elemBurst(f, p.pos, 0.4, E);
      },
    });
  },
});

/** Rapid Volley: five small homing shots in a fan. */
const volley: Maker = (E) => ({
  id: 'f_volley',
  name: 'Rapid Volley',
  type: 'PROJECTILE',
  desc: 'Spray five small homing shots in a fan. Each one chips in a little of your status.',
  anim: 'castTwo',
  startup: 10,
  active: 14,
  endlag: 14,
  cooldown: 10,
  damage: 2,
  canAir: true,
  track: true,
  moveMult: 0.25,
  ai: { min: 3, max: 16, kind: 'ranged', weight: 1.1 },
  onActiveStart(f, m) {
    m.data.n = 0;
    m.data.next = 0;
  },
  onActive(f, m) {
    const t = m.t - m.startup;
    if (t < (m.data.next as number) || (m.data.n as number) >= 5) return;
    const i = m.data.n as number;
    m.data.n = i + 1;
    m.data.next = t + 0.045;
    const mt = f.match;
    const from = f.rig.worldPos(i % 2 ? 'handL' : 'handR', new THREE.Vector3());
    const dir = f.aimVector(new THREE.Vector3(), false).applyAxisAngle(UP, (i - 2) * 0.22);
    dir.y += 0.12;
    mt.audio.play('swing', { pos: f.pos, vol: 0.4, pitch: 1.6 });
    mt.projectiles.spawn({
      owner: f,
      element: E.element,
      pos: from,
      vel: dir.normalize().multiplyScalar(19),
      radius: 0.35,
      life: 1.15,
      homing: 3.4,
      reflectable: true,
      mesh: orb(E.light, 0.12),
      spec: (p) => spec(f, { name: 'Rapid Volley', type: 'PROJECTILE', damage: 2.1 * pw(f) * p.damageMult, knockback: 3, lift: 2, hitstun: 0.32, silent: true, ...E.light1 }),
      onUpdate: (p) => {
        if (Math.random() < 0.6) mt.vfx.burst(p.pos, { count: 1, color: E.light, color2: E.main, speed: [0.2, 0.6], life: [0.1, 0.2], size: [0.06, 0.1], shape: 'spark' });
      },
      onHit: (p) => mt.vfx.burst(p.pos, { count: 6, color: E.light, color2: E.main, speed: [2, 5], life: [0.12, 0.25], size: [0.05, 0.1], shape: 'spark' }),
    });
  },
});

/** Ground Wave: a wave races along the floor and trips everyone it reaches. */
const wave: Maker = (E) => ({
  id: 'f_wave',
  name: 'Ground Wave',
  type: 'PROJECTILE',
  desc: 'Slam the floor to send a wave racing forward that trips every grounded enemy it reaches.',
  anim: 'castDown',
  startup: 11,
  active: 2,
  endlag: 16,
  cooldown: 9,
  damage: 6,
  canAir: false,
  track: true,
  moveMult: 0,
  ai: { min: 2, max: 14, kind: 'ranged', weight: 1, needsGround: true },
  onActiveStart(f) {
    const mt = f.match;
    const dir = f.forward(new THREE.Vector3());
    const at = f.pos.clone().addScaledVector(dir, 0.8).setY(Math.max(0, f.groundY) + 0.3);
    mt.audio.play('stomp', { pos: f.pos });
    mt.audio.play(E.sfx, { pos: f.pos, vol: 0.6 });
    mt.vfx.shockwave(at.clone().setY(at.y - 0.25), E.light, 2.2, 0.3);
    mt.camRig.addTrauma(f.isPlayer ? 0.2 : 0.05);
    mt.projectiles.spawn({
      owner: f,
      element: E.element,
      pos: at,
      vel: dir.multiplyScalar(17),
      radius: 0.95,
      life: 0.95,
      pierce: true,
      filter: (_p, t) => t.pos.y - Math.max(0, t.groundY) < 1.6,
      spec: (p) => spec(f, { name: 'Ground Wave', type: 'PROJECTILE', damage: 7 * pw(f) * p.damageMult, knockback: 4, lift: 10, ragdoll: true, ragdollTime: 0.8, low: true, status: E.status, statusTime: E.time }),
      onUpdate: (p) => {
        const g = p.pos.clone().setY(Math.max(0, p.pos.y - 0.3));
        mt.vfx.burst(g, { count: 3, color: E.light, color2: E.main, speed: [1, 3], up: 5, life: [0.2, 0.4], size: [0.1, 0.2], shape: 'spark', radius: 0.5, flat: true });
        if (Math.random() < 0.5) mt.vfx.burst(g, { count: 1, color: E.main, color2: E.dark, speed: [0.5, 1.5], up: 3, gravity: 14, life: [0.3, 0.5], size: [0.14, 0.24], shape: 'tetra', additive: false });
      },
      onHit: (p) => elemBurst(f, p.pos, 0.6, E),
    });
  },
});

/** Orbit Guard: three orbs circle you for a while and strike whoever they touch. */
const orbit: Maker = (E) => ({
  id: 'f_orbit',
  name: 'Orbit Guard',
  type: 'SHIELD',
  desc: 'Summon three orbs that circle you for 6 s, striking any enemy they touch.',
  anim: 'summon',
  startup: 8,
  active: 2,
  endlag: 12,
  cooldown: 15,
  damage: 3,
  canAir: true,
  moveMult: 0.4,
  ai: { min: 0, max: 4, kind: 'self', weight: 0.9 },
  onActiveStart(f) {
    const mt = f.match;
    mt.audio.play(E.sfx, { pos: f.pos, vol: 0.6, pitch: 1.3 });
    mt.vfx.shockwave(f.chest(), E.light, 2.4, 0.3, { normal: UP });
    let t = 0;
    const last = new Map<Fighter, number>();
    const n = f.awakened ? 4 : 3;
    linger(f, (dt) => {
      t += dt;
      if (t > 6) return false;
      for (let i = 0; i < n; i++) {
        const a = t * 4.2 + (i / n) * Math.PI * 2;
        const p = _v.set(f.pos.x + Math.cos(a) * 1.55, f.pos.y + 0.15 + Math.sin(t * 3 + i) * 0.2, f.pos.z + Math.sin(a) * 1.55);
        mt.vfx.burst(p, { count: 2, color: E.light, color2: E.main, speed: [0, 0.4], life: [0.12, 0.22], size: [0.18, 0.26], sizeEnd: 0.3, shape: 'spark' });
        for (const e of f.enemies()) {
          if (e.pos.distanceTo(p) > 1.0) continue;
          if (mt.time - (last.get(e) ?? -9) < 0.55) continue;
          last.set(e, mt.time);
          const r = mt.combat.applyHit(f, e, spec(f, { name: 'Orbit Guard', type: 'PROJECTILE', damage: 3 * pw(f), knockback: 7, lift: 4, hitstun: 0.35, silent: true, ...E.light1 }), p.clone());
          if (r === 'hit') impactFx(mt.vfx, p, E.element, false);
        }
      }
      return true;
    });
  },
});

/** Surge Dash: blast through everyone in a line; the trail detonates a beat later. */
const surge: Maker = (E) => ({
  id: 'f_surge',
  name: 'Surge Dash',
  type: 'RUSH',
  desc: 'Blast straight through everyone in your path, leaving a trail of your element that detonates a moment later.',
  anim: 'dashPunch',
  startup: 6,
  active: 14,
  endlag: 16,
  cooldown: 11,
  damage: 4,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 2, max: 10, kind: 'melee', weight: 1.2 },
  onStart(f) {
    f.match.audio.play('charge', { pos: f.pos, element: E.element, vol: 0.6 });
  },
  onActiveStart(f, m) {
    const dir = f.aimVector(new THREE.Vector3(), false).setY(0).normalize();
    f.facing = yawOf(dir.x, dir.z);
    m.data.from = f.pos.clone();
    m.data.dir = dir;
    m.lunge = dir.clone().multiplyScalar(34);
    m.keepVy = f.grounded;
    f.match.audio.play('dash', { pos: f.pos });
    f.match.vfx.shockwave(f.chest(), E.light, 2, 0.25, { normal: dir, r0: 0.3 });
  },
  onActive(f, m) {
    const mt = f.match;
    const dir = m.data.dir as THREE.Vector3;
    mt.vfx.burst(f.chest(), { count: 3, color: E.light, color2: E.main, speed: [1, 3], dir: dir.clone().negate(), spread: 0.3, life: [0.2, 0.4], size: [0.12, 0.22], shape: 'spark', stretch: 2.5 });
    mt.vfx.burst(f.pos.clone().setY(f.pos.y - 0.6), { count: 1, color: E.main, color2: E.dark, speed: [0.1, 0.4], life: [0.6, 0.9], size: [0.3, 0.45], shape: 'puff' });
    const hits = radialHit(f, f.pos, 1.5, spec(f, { name: 'Surge Dash', type: 'RUSH', damage: 4 * pw(f), knockback: 3, lift: 6, hitstun: 0.8, dir: dir.clone() }), { hitSet: m.hitSet });
    for (const h of hits) impactFx(mt.vfx, h.chest(), E.element, false, dir);
    if (hits.length) m.connected = true;
  },
  onEndlagStart(f, m) {
    m.lunge = null;
    f.body.setLinvel({ x: 0, y: f.grounded ? 0 : 1, z: 0 }, true);
    const mt = f.match;
    const a = (m.data.from as THREE.Vector3).clone();
    const b = f.pos.clone();
    mt.after(0.32, () => {
      const len = a.distanceTo(b);
      const steps = Math.max(2, Math.ceil(len / 1.6));
      const seen = new Set<Fighter>();
      mt.audio.play('explosion', { pos: b, vol: 0.7 });
      mt.audio.play(E.sfx, { pos: b, vol: 0.6 });
      for (let i = 0; i <= steps; i++) {
        const p = a.clone().lerp(b, i / steps);
        mt.vfx.blastSphere(p, E.main, 1.2, 0.22);
        elemBurst(f, p, 0.5, E);
        radialHit(f, p, 1.5, spec(f, { name: 'Surge Dash', type: 'RUSH', damage: 4.5 * pw(f), knockback: 9, lift: 9, ragdoll: true, status: E.status, statusTime: E.time }), { hitSet: seen, height: 2.6 });
      }
    });
  },
});

/** Flash Step: vanish and reappear behind the target with a backfist. */
const flash: Maker = (E) => ({
  id: 'f_flash',
  name: 'Flash Step',
  type: 'RUSH',
  desc: 'Vanish and reappear behind the nearest enemy, then turn and backfist them.',
  anim: 'backfist',
  startup: 8,
  active: 6,
  endlag: 18,
  cooldown: 12,
  damage: 7,
  canAir: true,
  moveMult: 0,
  ai: { min: 2, max: 11, kind: 'melee', weight: 1.1 },
  onStart(f, m) {
    const mt = f.match;
    const t = mt.combat.aimTarget(f, 12, 0.9);
    const from = f.chest();
    mt.vfx.burst(from, { count: 20, color: E.light, color2: E.main, speed: [2, 6], life: [0.2, 0.4], size: [0.08, 0.16], shape: 'spark' });
    mt.vfx.flash(from, E.light, 2.2, 0.12);
    mt.audio.play('teleport', { pos: f.pos });
    let to: THREE.Vector3;
    if (t) {
      const back = t.forward(new THREE.Vector3()).negate().multiplyScalar(1.35);
      to = t.pos.clone().add(back);
      to.y = Math.max(t.pos.y, Math.max(0, t.groundY) + 1.0);
      f.facing = yawOf(t.pos.x - to.x, t.pos.z - to.z);
    } else {
      to = f.pos.clone().addScaledVector(f.forward(new THREE.Vector3()), 6);
    }
    f.teleport(to);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    f.invuln = Math.max(f.invuln, 0.15);
    mt.vfx.burst(f.chest(), { count: 16, color: E.light, color2: E.main, speed: [-5, -2], radius: 1.4, life: [0.15, 0.3], size: [0.08, 0.14], shape: 'spark' });
    m.data.target = t;
  },
  onActive(f, m) {
    if (m.connected) return;
    const hits = meleeSweep(f, m, { range: 2.5, arc: 170, height: 2.2, spec: spec(f, { name: 'Flash Step', type: 'RUSH', damage: 7 * pw(f), knockback: 13, lift: 6, ragdoll: true, heavy: true, status: E.status, statusTime: E.time }) });
    for (const h of hits) impactFx(f.match.vfx, h.chest(), E.element, true, f.forward(new THREE.Vector3()));
  },
});

/** Comet Drop: leap and crash down on the target. */
const comet: Maker = (E) => {
  const def = slam('f_comet', N('Comet Drop', 'SLAM', 'Leap high and crash down on the target like a comet, blasting everyone nearby.', { damage: 9, cooldown: 12, startup: 16, active: 10, endlag: 18, range: 13, radius: 3.4, knockback: 9, lift: 13 }), E.fl, {
    anim: 'divePunch',
    leapHeight: 6,
    trail: (f) => f.match.vfx.burst(f.chest(), { count: 3, color: E.light, color2: E.main, speed: [0.5, 2], up: 3, life: [0.25, 0.45], size: [0.2, 0.34], sizeEnd: 0.2, shape: 'puff' }),
    onImpact: (f, at) => {
      const mt = f.match;
      mt.audio.play(E.sfx, { pos: at, vol: 0.9 });
      mt.vfx.blastSphere(at.clone().setY(at.y + 0.5), E.main, 3.2, 0.3);
      elemBurst(f, at.clone().setY(at.y + 0.4), 1.5, E);
    },
  });
  return { ...def, ai: { min: 3, max: 12, kind: 'melee', weight: 1.1 } };
};

/** Nova Pulse: an armored ring blast that clears space. */
const nova: Maker = (E) => ({
  id: 'f_nova',
  name: 'Nova Pulse',
  type: 'SLAM',
  desc: 'Armored: release a ring of your element that blows everyone around you away.',
  anim: 'stomp',
  startup: 10,
  active: 3,
  endlag: 16,
  cooldown: 12,
  damage: 6,
  canAir: true,
  armor: true,
  moveMult: 0,
  ai: { min: 0, max: 3.8, kind: 'area', weight: 1.1 },
  onStart(f) {
    f.match.audio.play('awakenCharge', { pos: f.pos, vol: 0.5, pitch: 1.4 });
    f.match.vfx.burst(f.chest(), { count: 20, color: E.light, color2: E.main, speed: [-7, -4], radius: 3, life: [0.2, 0.3], size: [0.06, 0.12], shape: 'spark', stretch: 2 });
  },
  onActiveStart(f) {
    const mt = f.match;
    const c = f.chest();
    const r = 4.3 * (f.awakened ? 1.2 : 1);
    mt.vfx.flash(c, 0xffffff, 6, 0.18);
    mt.vfx.blastSphere(c, E.main, r * 0.75, 0.3);
    mt.vfx.shockwave(f.pos.clone().setY(Math.max(0, f.groundY) + 0.05), E.light, r * 1.9, 0.4);
    mt.vfx.shockwave(c, E.light, r * 1.4, 0.35, { normal: f.forward(new THREE.Vector3()) });
    mt.vfx.ripple(c, 0.7, 0.5);
    elemBurst(f, c, 1.4, E);
    mt.audio.play('explosion', { pos: c, vol: 0.8 });
    mt.audio.play(E.sfx, { pos: c });
    mt.camRig.addTrauma(f.isPlayer ? 0.3 : 0.1);
    radialHit(f, f.pos, r, spec(f, { name: 'Nova Pulse', type: 'SLAM', damage: 7 * pw(f), knockback: 16, lift: 7, ragdoll: true, heavy: true, status: E.status, statusTime: E.time }), { height: 3 });
  },
});

/** Rising Pillar: a column of your element erupts under the target. */
const pillar: Maker = (E) => ({
  id: 'f_pillar',
  name: 'Rising Pillar',
  type: 'LAUNCHER',
  desc: 'Mark a spot under your target; a moment later a pillar of your element erupts and launches them.',
  anim: 'castUp',
  startup: 10,
  active: 2,
  endlag: 14,
  cooldown: 11,
  damage: 7,
  canAir: true,
  track: true,
  moveMult: 0.2,
  ai: { min: 2, max: 12, kind: 'ranged', weight: 1.2 },
  onActiveStart(f) {
    const mt = f.match;
    const tp = targetPoint(f, 13, 7);
    const at = tp.pos.clone();
    at.y = Math.max(0, tp.target ? Math.max(0, tp.target.groundY) : at.y);
    mt.vfx.marker(at.clone().setY(at.y + 0.05), 1.9, E.light, 0.4);
    mt.audio.play('charge', { pos: at, element: E.element, vol: 0.5 });
    mt.after(0.3, () => {
      const c = at.clone().setY(at.y + 0.1);
      mt.vfx.vortex(c, 1.4, 4.5, E.main, 0.5, 2.2, E.light);
      mt.vfx.burst(c, { count: 30, color: E.light, color2: E.main, speed: [3, 7], up: 16, life: [0.3, 0.6], size: [0.14, 0.26], shape: 'spark', radius: 0.9, flat: true });
      mt.vfx.burst(c, { count: 12, color: E.main, color2: E.dark, speed: [1, 3], up: 9, gravity: 14, life: [0.4, 0.8], size: [0.2, 0.34], shape: 'tetra', additive: false, radius: 0.7 });
      mt.vfx.shockwave(c, E.light, 3.6, 0.35);
      mt.vfx.light(c.clone().setY(c.y + 1.5), E.main, 70, 0.3);
      mt.audio.play(E.sfx, { pos: c });
      mt.audio.play('stomp', { pos: c, vol: 0.7 });
      radialHit(f, c.clone().setY(c.y + 1), 2.4, spec(f, { name: 'Rising Pillar', type: 'LAUNCHER', damage: 10 * pw(f), knockback: 2, lift: 19, ragdoll: true, ragdollTime: 1.1, heavy: true, status: E.status, statusTime: E.time }), { height: 3.5 });
    });
  },
});

/** Spiral Ascent: a spinning launcher that carries you up with your victims. */
const spiral: Maker = (E) =>
  launcher('f_spiral', N('Spiral Ascent', 'LAUNCHER', 'Spin upward in a cyclone of your element, launching everyone around you and rising after them.', { damage: 7, cooldown: 11, startup: 7, active: 10, endlag: 18, radius: 2.7, knockback: 4, lift: 16, selfLift: 12 }), E.fl, {
    anim: 'tornadoKick',
    radial: true,
    ai: { min: 0, max: 2.8, kind: 'melee', weight: 1.1 },
    trail: (f, m) => {
      const t = m.t * 18;
      for (const s of [0, Math.PI]) {
        const p = _w.set(f.pos.x + Math.cos(t + s) * 1.1, f.pos.y - 0.4 + (m.t % 0.3) * 4, f.pos.z + Math.sin(t + s) * 1.1);
        f.match.vfx.burst(p, { count: 2, color: E.light, color2: E.main, speed: [0.3, 1], up: 3, life: [0.2, 0.35], size: [0.14, 0.22], shape: 'spark' });
      }
    },
  });

/** Chain Hook: lash a chain of your element and yank the first enemy to you. */
const chain: Maker = (E) => ({
  id: 'f_chain',
  name: 'Chain Hook',
  type: 'GRAB',
  desc: 'Lash out a chain of your element that hooks the first enemy and yanks them to your feet. Unblockable.',
  anim: 'whip',
  startup: 10,
  active: 3,
  endlag: 14,
  cooldown: 10,
  damage: 4,
  canAir: true,
  track: true,
  moveMult: 0.2,
  ai: { min: 3, max: 13, kind: 'ranged', weight: 1.1 },
  onActiveStart(f) {
    const mt = f.match;
    const from = hand(f);
    const dir = f.aimVector(new THREE.Vector3());
    const t = mt.combat.aimTarget(f, 15, 0.6);
    if (t) dir.subVectors(t.chest(), from).normalize();
    mt.audio.play('whip', { pos: f.pos });
    mt.projectiles.spawn({
      owner: f,
      element: E.element,
      pos: from,
      vel: dir.multiplyScalar(36),
      radius: 0.55,
      life: 0.42,
      mesh: orb(E.light, 0.16),
      spec: () => spec(f, { name: 'Chain Hook', type: 'GRAB', damage: 4 * pw(f), knockback: Math.min(20, 6 + f.pos.distanceTo(t?.pos ?? f.pos) * 1.15), lift: 4, pull: true, hitstun: 0.75, unblockable: true, ...E.light1 }),
      onUpdate: (p) => mt.vfx.bolt(hand(f, _v), p.pos, E.light, { width: 0.09, life: 0.05, segments: 6, jag: 0.12 }),
      onHit: (p, tgt) => {
        impactFx(mt.vfx, p.pos, E.element, false);
        mt.vfx.bolt(hand(f, _v), tgt.chest(), E.light, { width: 0.12, life: 0.16, segments: 8, jag: 0.15 });
        mt.audio.play('hitHeavy', { pos: tgt.pos, element: E.element });
      },
    });
  },
});

/** Burst Suplex: a suplex that ends in an explosion of your element. */
const suplex: Maker = (E) =>
  grab('f_suplex', N('Burst Suplex', 'GRAB', 'Grab an enemy and suplex them; the landing explodes, hitting everyone nearby too.', { damage: 2, cooldown: 12, startup: 6, active: 8, endlag: 22, range: 2.4, slamDamage: 9 }), E.fl, {
    finish: 'suplex',
    hold: 0.3,
    holding: (f, t) => f.match.vfx.burst(t.chest(), { count: 1, color: E.light, color2: E.main, speed: [0.5, 1.5], life: [0.15, 0.3], size: [0.1, 0.16], shape: 'spark' }),
    onFinish: (f, t) => {
      const mt = f.match;
      const g = t.pos.clone().setY(Math.max(0, t.groundY) + 0.2);
      mt.vfx.blastSphere(g, E.main, 2.6, 0.3);
      elemBurst(f, g, 1.3, E);
      mt.audio.play('explosion', { pos: g, vol: 0.8 });
      radialHit(f, g, 2.8, spec(f, { name: 'Burst Suplex', type: 'GRAB', damage: 4 * pw(f), knockback: 11, lift: 9, ragdoll: true, status: E.status, statusTime: E.time }), { exclude: [t] });
    },
  });

/** Element Barrage: a flurry of charged punches. */
const barrage: Maker = (E) =>
  flurry('f_barrage', N('Element Barrage', 'FLURRY', 'A storm of punches charged with your element; the finishing haymaker inflicts its status.', { damage: 1.1, cooldown: 12, startup: 6, active: 30, endlag: 16, range: 2.6, hitInterval: 0.06, finisherDamage: 6, knockback: 15, lift: 8 }), E.fl, {
    anims: ['jabL', 'jabR'],
    finisherAnim: 'heavyPunch',
    trail: (f) => {
      for (const j of ['handL', 'handR'] as const) f.match.vfx.burst(f.rig.worldPos(j, _v), { count: 1, color: E.light, color2: E.main, speed: [0.3, 1], life: [0.12, 0.22], size: [0.1, 0.16], shape: 'spark' });
    },
  });

/** Breaker Fist: a slow, armored haymaker that shatters guards and armor. */
const breaker: Maker = (E) => ({
  id: 'f_breaker',
  name: 'Breaker Fist',
  type: 'STRIKE',
  desc: 'Armored: wind up a colossal punch that shatters guards and super armor and sends the target flying.',
  anim: 'heavyPunch',
  startup: 18,
  active: 5,
  endlag: 20,
  cooldown: 13,
  damage: 11,
  canAir: false,
  armor: true,
  track: true,
  moveMult: 0,
  ai: { min: 0, max: 3, kind: 'melee', weight: 1 },
  onStart(f) {
    f.match.audio.play('awakenCharge', { pos: f.pos, vol: 0.4, pitch: 1.6 });
  },
  onUpdate(f, m) {
    if (m.phase !== 'startup') return;
    f.match.vfx.burst(hand(f, _v), { count: 2, color: E.light, color2: E.main, speed: [-4, -2], radius: 1.1, life: [0.15, 0.25], size: [0.06, 0.1], shape: 'spark' });
  },
  onActiveStart(f, m) {
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(9);
    m.keepVy = true;
    f.match.audio.play('swingHeavy', { pos: f.pos, pitch: 0.7 });
  },
  onActive(f, m) {
    if (m.connected) return;
    const fwd = f.forward(new THREE.Vector3());
    const hits = meleeSweep(f, m, { range: 2.6, arc: 90, height: 2.2, max: 1, spec: spec(f, { name: 'Breaker Fist', type: 'STRIKE', damage: 11 * pw(f), knockback: 21, lift: 6, ragdoll: true, heavy: true, guardBreak: true, breakArmor: true, hitstop: 0.14, status: E.status, statusTime: E.time }) });
    if (!hits.length) return;
    const mt = f.match;
    const c = hits[0].chest();
    impactFx(mt.vfx, c, E.element, true, fwd);
    mt.vfx.shockwave(c, E.light, 4, 0.35, { normal: fwd, r0: 0.4 });
    mt.vfx.ripple(c, 0.8, 0.5);
    mt.audio.play('megaPunch', { pos: c });
    mt.camRig.addTrauma(f.isPlayer ? 0.45 : 0.15);
  },
  onEndlagStart(_f, m) {
    m.lunge = null;
  },
});

/** Mirror Counter: catch a blow and answer with a burst of your element. */
const mirror: Maker = (E) =>
  counter('f_mirror', N('Mirror Counter', 'COUNTER', 'Brace for a blow. If one lands, reflect it as a burst of your element that hits everyone around you.', { damage: 8, cooldown: 12, startup: 3, active: 22, endlag: 26, knockback: 14, lift: 10 }), E.fl, (f, att) => {
    const mt = f.match;
    const c = f.chest();
    mt.vfx.blastSphere(c, E.main, 3.2, 0.25);
    mt.vfx.shockwave(c, E.light, 5, 0.35, { normal: UP });
    elemBurst(f, c, 1.4, E);
    mt.audio.play(E.sfx, { pos: c });
    const dir = _v.subVectors(att.pos, f.pos).setY(0).normalize().clone();
    mt.combat.applyHit(f, att, counterHit(f, N('Mirror Counter', 'COUNTER', '', { damage: 8, cooldown: 0, startup: 0, active: 0, endlag: 0, knockback: 14, lift: 10 }), E.fl, dir), f.pos);
    radialHit(f, f.pos, 3.4, spec(f, { name: 'Mirror Counter', type: 'COUNTER', damage: 4 * pw(f), knockback: 12, lift: 7, ragdoll: true, noCounter: true, status: E.status, statusTime: E.time }), { exclude: [att] });
  });

/** Vortex Snare: a thrown orb opens a whirlpool that drags enemies in, then implodes. */
const vortex: Maker = (E) => ({
  id: 'f_vortex',
  name: 'Vortex Snare',
  type: 'PROJECTILE',
  desc: 'Throw an orb that opens a whirlpool of your element, dragging nearby enemies in before it implodes.',
  anim: 'castForward',
  startup: 11,
  active: 2,
  endlag: 15,
  cooldown: 15,
  damage: 7,
  canAir: true,
  track: true,
  moveMult: 0.2,
  ai: { min: 3, max: 12, kind: 'ranged', weight: 1 },
  onActiveStart(f) {
    const mt = f.match;
    const tp = targetPoint(f, 12, 7);
    const from = hand(f);
    const to = tp.pos.clone().setY(Math.max(0, tp.pos.y) + 1);
    const T = 0.4;
    const vel = to.clone().sub(from).divideScalar(T);
    vel.y += 0.5 * 18 * T;
    mt.audio.play('swing', { pos: f.pos, pitch: 0.7 });
    const open = (c: THREE.Vector3) => {
      const R = 4.6 * (f.awakened ? 1.2 : 1);
      const life = 1.5;
      mt.vfx.vortex(c.clone().setY(Math.max(0, c.y - 1)), R * 0.7, 2.6, E.main, life, 2.4, E.light);
      mt.audio.play(E.sfx, { pos: c, vol: 0.8, pitch: 0.7 });
      let t = 0;
      linger(f, (dt) => {
        t += dt;
        for (const e of f.enemies()) {
          _w.subVectors(c, e.pos).setY(0);
          const d = _w.length();
          if (d > R || d < 0.3) continue;
          const k = (1 - d / R) * 14 * dt + 2 * dt;
          _w.normalize().multiplyScalar(k);
          e.nudge(_w.x, 0, _w.z);
        }
        if (Math.random() < 0.7) mt.vfx.burst(c, { count: 2, color: E.light, color2: E.main, speed: [-6, -3], radius: R, life: [0.25, 0.4], size: [0.08, 0.14], shape: 'spark', flat: true });
        if (t < life) return true;
        mt.vfx.blastSphere(c, E.main, 2.6, 0.3);
        mt.vfx.flash(c, E.light, 5, 0.2);
        elemBurst(f, c, 1.4, E);
        mt.audio.play('explosion', { pos: c, vol: 0.9 });
        radialHit(f, c, 2.8, spec(f, { name: 'Vortex Snare', type: 'PROJECTILE', damage: 7 * pw(f), knockback: 5, lift: 11, ragdoll: true, heavy: true, status: E.status, statusTime: E.time }), { height: 3 });
        return false;
      });
    };
    mt.projectiles.spawn({
      owner: f,
      element: E.element,
      pos: from,
      vel,
      gravity: 18,
      radius: 0.5,
      life: T + 0.3,
      mesh: orb(E.light, 0.24),
      spec: () => spec(f, { name: 'Vortex Snare', type: 'PROJECTILE', damage: 1, knockback: 1, hitstun: 0.3, silent: true }),
      onUpdate: (p) => mt.vfx.burst(p.pos, { count: 1, color: E.light, color2: E.main, speed: [0.3, 1], life: [0.15, 0.3], size: [0.1, 0.16], shape: 'spark' }),
      onExpire: (p) => open(p.pos.clone().setY(Math.max(1, p.pos.y))),
    });
  },
});

/** Element Barrier: a shell that soaks damage, then bursts. */
const barrier: Maker = (E) => ({
  id: 'f_barrier',
  name: 'Element Barrier',
  type: 'SHIELD',
  desc: 'Wrap yourself in a shell of your element that absorbs up to 18 damage for 5 s. When it breaks or fades it bursts outward.',
  anim: 'summon',
  startup: 6,
  active: 2,
  endlag: 10,
  cooldown: 18,
  damage: 0,
  canAir: true,
  moveMult: 0.4,
  ai: { min: 0, max: 6, kind: 'self', weight: 0.8 },
  onActiveStart(f) {
    const mt = f.match;
    f.kit.fBarrier = 18 * (f.awakened ? 1.3 : 1);
    f.kit.fBarrierUntil = mt.time + 5;
    mt.audio.play(E.sfx, { pos: f.pos, vol: 0.7, pitch: 1.2 });
    mt.vfx.shieldHit(f.chest(), f.forward(new THREE.Vector3()), E.light, 1.4);
    linger(f, () => {
      const left = (f.kit.fBarrier as number) ?? 0;
      const live = left > 0 && mt.time < ((f.kit.fBarrierUntil as number) ?? 0);
      if (live) {
        if (Math.random() < 0.6) mt.vfx.burst(f.chest(), { count: 1, color: E.light, color2: E.main, speed: [0.1, 0.4], life: [0.25, 0.4], size: [0.1, 0.16], shape: 'spark', radius: 1.1 });
        return true;
      }
      f.kit.fBarrier = 0;
      const c = f.chest();
      mt.vfx.blastSphere(c, E.main, 2.4, 0.25);
      elemBurst(f, c, 1, E);
      mt.audio.play('shatter', { pos: c, vol: 0.6 });
      radialHit(f, f.pos, 2.8, spec(f, { name: 'Element Barrier', type: 'SHIELD', damage: 4 * pw(f), knockback: 12, lift: 6, ragdoll: true, status: E.status, statusTime: E.time }));
      return false;
    });
  },
});

/** Battle Cry: a roar that shoves enemies away and fires you up. */
const cry: Maker = (E) => ({
  id: 'f_cry',
  name: 'Battle Cry',
  type: 'SHIELD',
  desc: 'Roar to shove nearby enemies away, then fight 20% harder and run 15% faster for 6 s.',
  anim: 'castUp',
  startup: 8,
  active: 4,
  endlag: 12,
  cooldown: 18,
  damage: 2,
  canAir: true,
  moveMult: 0,
  ai: { min: 0, max: 5, kind: 'self', weight: 0.9 },
  onActiveStart(f) {
    const mt = f.match;
    f.kit.cryUntil = mt.time + 6;
    const c = f.chest();
    mt.audio.play('sonicBoom', { pos: c, vol: 0.8 });
    mt.vfx.shockwave(c, E.light, 6, 0.4, { normal: f.forward(new THREE.Vector3()) });
    mt.vfx.shockwave(f.pos.clone().setY(Math.max(0, f.groundY) + 0.05), E.main, 6, 0.45);
    mt.vfx.ripple(c, 0.8, 0.6);
    mt.hud.popup('FIRED UP!', f.pos, E.light, 'small');
    radialHit(f, f.pos, 3.4, spec(f, { name: 'Battle Cry', type: 'SHIELD', damage: 2, knockback: 13, lift: 5, hitstun: 0.5 }));
    linger(f, () => {
      if (mt.time > (f.kit.cryUntil as number)) return false;
      if (Math.random() < 0.5) {
        for (const j of ['handL', 'handR'] as const) mt.vfx.burst(f.rig.worldPos(j, _v), { count: 1, color: E.light, color2: E.main, speed: [0.3, 1], up: 2, life: [0.2, 0.35], size: [0.1, 0.16], shape: 'spark' });
      }
      return true;
    });
  },
});

/** Restoring Bloom: heal over time and shake off every status. */
const bloom: Maker = (E) => ({
  id: 'f_bloom',
  name: 'Restoring Bloom',
  type: 'SHIELD',
  desc: 'Cleanse every status on you and restore 12 health over 3 s.',
  anim: 'summon',
  startup: 8,
  active: 2,
  endlag: 12,
  cooldown: 22,
  damage: 0,
  canAir: true,
  moveMult: 0.3,
  ai: { min: 4, max: 30, kind: 'self', weight: 0.7 },
  onActiveStart(f) {
    const mt = f.match;
    f.statuses.clear();
    mt.audio.play('bloom', { pos: f.pos });
    mt.vfx.shockwave(f.pos.clone().setY(Math.max(0, f.groundY) + 0.05), 0xb8f29a, 3, 0.5);
    mt.hud.popup('RESTORE', f.pos, 0xb8f29a, 'small');
    let t = 0;
    linger(f, (dt) => {
      t += dt;
      f.health = Math.min(f.maxHealth, f.health + 4 * dt);
      if (Math.random() < 0.6) mt.vfx.burst(f.pos.clone().setY(f.pos.y - 0.6), { count: 1, color: 0xd6ffb0, color2: E.light, speed: [0.2, 0.6], up: 2.5, life: [0.5, 0.8], size: [0.08, 0.14], shape: 'spark', radius: 0.7 });
      return t < 3;
    });
  },
});

/** Afterimage: flip away and leave a decoy that explodes. */
const afterimage: Maker = (E) => ({
  id: 'f_afterimage',
  name: 'Afterimage',
  type: 'STRIKE',
  desc: 'Backflip away, untouchable, leaving an afterimage of your element that explodes a moment later.',
  anim: 'moonsault',
  startup: 3,
  active: 14,
  endlag: 10,
  cooldown: 13,
  damage: 7,
  canAir: true,
  invuln: true,
  moveMult: 0,
  ai: { min: 0, max: 3, kind: 'mobility', weight: 0.9 },
  onStart(f, m) {
    const mt = f.match;
    const at = f.pos.clone();
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(-16);
    m.lunge.y = f.grounded ? 7 : 3;
    m.keepVy = false;
    mt.audio.play('teleport', { pos: at, vol: 0.6 });
    mt.vfx.marker(at.clone().setY(Math.max(0, f.groundY) + 0.05), 2.6, E.light, 0.65);
    let t = 0;
    linger(f, (dt) => {
      t += dt;
      if (t < 0.65) {
        mt.vfx.burst(at, { count: 3, color: E.light, color2: E.main, speed: [0.1, 0.4], life: [0.15, 0.3], size: [0.16, 0.28], shape: 'spark', radius: 0.45 });
        return true;
      }
      mt.vfx.blastSphere(at, E.main, 2.6, 0.28);
      mt.vfx.flash(at, E.light, 5, 0.18);
      elemBurst(f, at, 1.3, E);
      mt.audio.play('explosion', { pos: at, vol: 0.8 });
      radialHit(f, at, 2.9, spec(f, { name: 'Afterimage', type: 'STRIKE', damage: 7 * pw(f), knockback: 12, lift: 9, ragdoll: true, heavy: true, status: E.status, statusTime: E.time }), { height: 2.8 });
      return false;
    });
  },
  onActiveStart(_f, m) {
    if (m.lunge) m.lunge.multiplyScalar(0.6);
  },
  onEndlagStart(_f, m) {
    m.lunge = null;
  },
});

/** Element Beam: a steerable channelled beam. */
function beamMove(E: El, o: { id: string; name: string; desc: string; length: number; width: number; tick: number; dmg: number; final: number; active: number; ult?: boolean }): MoveDef {
  return {
    id: o.id,
    name: o.name,
    type: 'BEAM',
    desc: o.desc,
    anim: 'castForward',
    startup: o.ult ? 28 : 12,
    active: o.active,
    endlag: o.ult ? 24 : 16,
    cooldown: o.ult ? 0 : 13,
    damage: o.dmg,
    canAir: true,
    track: true,
    armor: o.ult,
    invuln: o.ult,
    isUltimate: o.ult,
    noCancel: o.ult,
    moveMult: 0,
    ai: o.ult ? { min: 2, max: o.length * 0.85, kind: 'ranged' } : { min: 2, max: o.length * 0.85, kind: 'ranged', weight: 1.1 },
    onStart(f, m) {
      const mt = f.match;
      if (o.ult) {
        mt.audio.play('ultimate', { pos: f.pos });
        mt.hud.ultimateBanner(f, o.name);
        mt.vfx.vortex(f.pos.clone().setY(Math.max(0, f.groundY)), 3.5, 3.5, E.main, m.startup, -1.6, E.light);
      }
      mt.audio.play('awakenCharge', { pos: f.pos, vol: 0.5, pitch: o.ult ? 0.8 : 1.3 });
      m.data.next = 0;
      if (!f.grounded) {
        m.lunge = new THREE.Vector3(0, 0.3, 0);
        m.keepVy = false;
      }
    },
    onUpdate(f, m) {
      if (m.phase === 'startup') f.match.vfx.burst(hand(f, _v), { count: o.ult ? 4 : 2, color: E.light, color2: E.main, speed: [-5, -2], radius: o.ult ? 2.2 : 1.2, life: [0.15, 0.25], size: [0.06, 0.12], shape: 'spark' });
    },
    onActiveStart(f) {
      f.match.audio.play(E.sfx, { pos: f.pos, vol: 0.9, pitch: 0.8 });
      if (o.ult) f.match.camRig.addTrauma(f.isPlayer ? 0.4 : 0.15);
    },
    onActive(f, m, dt) {
      const mt = f.match;
      const t = m.t - m.startup;
      // Steer with the aim (bots aim at their target).
      const want = f.intent.aimYaw;
      let d = want - f.facing;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      f.facing += clamp(d, -dt * (o.ult ? 1.6 : 2.6), dt * (o.ult ? 1.6 : 2.6));
      const fwd = f.forward(new THREE.Vector3());
      const from = hand(f);
      const to = from.clone().addScaledVector(fwd, o.length);
      mt.vfx.bolt(from, to, E.light, { width: o.width, life: 0.05, segments: 10, jag: 0.04 });
      mt.vfx.bolt(from, to, E.main, { width: o.width * 1.9, life: 0.05, segments: 6, jag: 0.02 });
      mt.vfx.burst(to, { count: 2, color: E.light, color2: E.main, speed: [2, 5], life: [0.12, 0.25], size: [0.1, 0.2], shape: 'spark' });
      if (Math.random() < 0.5) mt.vfx.burst(from.clone().lerp(to, Math.random()), { count: 1, color: E.light, color2: E.main, speed: [0.5, 2], life: [0.15, 0.3], size: [0.12, 0.2], shape: 'spark' });
      if (t < (m.data.next as number)) return;
      m.data.next = t + o.tick;
      m.hitSet.clear();
      const hits = lineHit(f, m, o.length, o.width * 2 + 0.3, spec(f, { name: o.name, type: 'BEAM', damage: o.dmg * pw(f), knockback: o.ult ? 4 : 2.5, lift: 1.5, hitstun: 0.4, silent: true, unblockable: o.ult, noCounter: o.ult, dir: fwd.clone() }));
      for (const h of hits) mt.vfx.burst(h.chest(), { count: 4, color: E.light, color2: E.main, speed: [2, 5], life: [0.1, 0.2], size: [0.06, 0.12], shape: 'spark' });
    },
    onEndlagStart(f, m) {
      m.lunge = null;
      const mt = f.match;
      const fwd = f.forward(new THREE.Vector3());
      const from = hand(f);
      const to = from.clone().addScaledVector(fwd, o.length);
      mt.vfx.bolt(from, to, 0xffffff, { width: o.width * 2.4, life: 0.14, segments: 8, jag: 0.03 });
      mt.vfx.flash(to, E.light, o.ult ? 8 : 4, 0.2);
      mt.audio.play(o.ult ? 'bigExplosion' : 'explosion', { pos: to, vol: 0.8 });
      m.hitSet.clear();
      const hits = lineHit(f, m, o.length, o.width * 2 + 0.5, spec(f, { name: o.name, type: 'BEAM', damage: o.final * pw(f), knockback: o.ult ? 22 : 13, lift: o.ult ? 12 : 7, ragdoll: true, heavy: true, unblockable: o.ult, noCounter: o.ult, dir: fwd.clone(), status: E.status, statusTime: E.time }));
      for (const h of hits) impactFx(mt.vfx, h.chest(), E.element, true, fwd);
      if (o.ult) for (let i = 1; i <= 4; i++) mt.vfx.blastSphere(from.clone().lerp(to, i / 4), E.main, 1.6, 0.25);
    },
  };
}

const beam: Maker = (E) => beamMove(E, { id: 'f_beam', name: 'Element Beam', desc: 'Channel a beam of your element you can sweep with your aim; it ends in a blast that inflicts its status.', length: 11, width: 0.32, tick: 0.12, dmg: 1.9, final: 6, active: 42 });

const SKILLS: Record<ForgeSkillId, Maker> = { bolt, volley, wave, orbit, surge, flash, comet, nova, pillar, spiral, chain, suplex, barrage, breaker, mirror, vortex, barrier, cry, bloom, afterimage, beam };

// ============================================================================
// Ultimates
// ============================================================================
type UltMaker = (E: El) => MoveDef;

function asUltimate(def: MoveDef, name: string): MoveDef {
  const start = def.onStart;
  return {
    ...def,
    cooldown: 0,
    isUltimate: true,
    invuln: true,
    noCancel: true,
    onStart(f, m) {
      f.match.audio.play('ultimate', { pos: f.pos });
      f.match.hud.ultimateBanner(f, name);
      start?.(f, m);
    },
  };
}

/** Cataclysm: rise into the sky and crash down as a meteor. */
const cataclysm: UltMaker = (E) =>
  asUltimate(
    slam('u_cataclysm', N('Cataclysm', 'SLAM', 'Soar into the sky and crash down as a meteor of your element, flattening everything in a huge blast.', { damage: 19, cooldown: 0, startup: 34, active: 12, endlag: 28, range: 18, radius: 7, knockback: 20, lift: 15 }), E.fl, {
      anim: 'divePunch',
      leapHeight: 10,
      trail: (f) => {
        const mt = f.match;
        mt.vfx.burst(f.chest(), { count: 6, color: E.light, color2: E.main, speed: [0.5, 2.5], up: 4, life: [0.3, 0.55], size: [0.3, 0.5], sizeEnd: 0.2, shape: 'puff' });
        mt.vfx.burst(f.chest(), { count: 3, color: 0xffffff, color2: E.light, speed: [3, 7], life: [0.15, 0.3], size: [0.06, 0.12], shape: 'spark' });
      },
      onImpact: (f, at) => {
        const mt = f.match;
        const c = at.clone().setY(at.y + 0.8);
        mt.vfx.flash(c, 0xffffff, 16, 0.4);
        mt.vfx.blastSphere(c, E.main, 7, 0.5);
        mt.vfx.blastSphere(c, E.light, 4, 0.4);
        mt.vfx.shockwave(at, E.light, 14, 0.7);
        mt.vfx.light(c, E.main, 220, 0.7);
        mt.vfx.ripple(c, 1.4, 0.9);
        elemBurst(f, c, 3, E);
        mt.audio.play('bigExplosion', { pos: c });
        mt.audio.play(E.sfx, { pos: c });
        mt.camRig.addTrauma(f.isPlayer ? 0.95 : 0.45);
        if (f.isPlayer) mt.slowmo(0.4, 0.4);
      },
    }),
    'Cataclysm',
  );

/** Elemental Tempest: call down a storm of strikes on every enemy nearby. */
const tempest: UltMaker = (E) => ({
  id: 'u_tempest',
  name: 'Elemental Tempest',
  type: 'STRIKE',
  desc: 'Hover in the eye of a storm of your element: strikes rain down on every enemy within 12 m for 3.5 s, ending in a launching blast.',
  anim: 'castUp',
  startup: 20,
  active: 210,
  endlag: 22,
  cooldown: 0,
  damage: 3,
  canAir: true,
  invuln: true,
  isUltimate: true,
  noCancel: true,
  moveMult: 0.25,
  ai: { min: 0, max: 10, kind: 'area' },
  onStart(f, m) {
    const mt = f.match;
    mt.audio.play('ultimate', { pos: f.pos });
    mt.hud.ultimateBanner(f, 'Elemental Tempest');
    m.lunge = new THREE.Vector3(0, 6, 0);
    m.keepVy = false;
    m.data.next = 0.2;
    m.data.n = 0;
  },
  onUpdate(f, m) {
    if (m.phase === 'active') animSeg(m, 'castUp', 'active', ((m.t - m.startup) * 1.5) % 1);
  },
  onActiveStart(f, m) {
    m.lunge = new THREE.Vector3(0, 0.2, 0);
    m.keepVy = false;
    f.match.vfx.vortex(f.pos.clone().setY(Math.max(0, f.groundY)), 12, 6, E.main, m.active, 0.8, E.light);
    f.match.audio.play('thunder', { pos: f.pos, vol: 0.7 });
  },
  onActive(f, m) {
    const mt = f.match;
    const t = m.t - m.startup;
    if (Math.random() < 0.5) mt.vfx.burst(f.chest(), { count: 2, color: E.light, color2: E.main, speed: [1, 4], life: [0.2, 0.4], size: [0.1, 0.18], shape: 'spark', radius: 1.2 });
    if (t < (m.data.next as number)) return;
    m.data.next = t + 0.36;
    m.data.n = (m.data.n as number) + 1;
    const last = t > m.active - 0.4;
    for (const e of f.enemies()) {
      if (e.pos.distanceTo(f.pos) > 12 || e.hidden) continue;
      const g = e.pos.clone();
      const sky = g.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 9, (Math.random() - 0.5) * 2));
      mt.vfx.bolt(sky, g, E.light, { width: 0.22, life: 0.14, segments: 10, jag: 0.5, branches: 2 });
      mt.vfx.flash(g, E.light, 2.5, 0.12);
      elemBurst(f, g, 0.6, E);
      mt.combat.applyHit(f, e, spec(f, { name: 'Elemental Tempest', type: 'STRIKE', damage: last ? 6 : 2.8, knockback: last ? 12 : 2, lift: last ? 16 : 3, ragdoll: last, hitstun: 0.5, unblockable: true, noCounter: true, armorPierce: true, heavy: last, silent: !last, ...(last ? { status: E.status, statusTime: E.time } : E.light1) }), sky);
    }
    mt.audio.play(E.sfx, { pos: f.pos, vol: 0.5 });
  },
  onEndlagStart(_f, m) {
    m.lunge = null;
  },
});

/** Thousand Fists: dash in, lock the target in a storm of blows, then launch them. */
const thousand: UltMaker = (E) => ({
  id: 'u_thousand',
  name: 'Thousand Fists',
  type: 'FLURRY',
  desc: 'Dash to the target and bury them in a storm of element-charged fists, then launch them with a final uppercut.',
  anim: 'dashPunch',
  startup: 14,
  active: 84,
  endlag: 26,
  cooldown: 0,
  damage: 1,
  canAir: true,
  invuln: true,
  isUltimate: true,
  noCancel: true,
  moveMult: 0,
  ai: { min: 0, max: 12, kind: 'melee' },
  onStart(f, m) {
    const mt = f.match;
    mt.audio.play('ultimate', { pos: f.pos });
    mt.hud.ultimateBanner(f, 'Thousand Fists');
    m.data.target = mt.combat.aimTarget(f, 15, 0.8);
    m.data.next = 0;
    m.data.count = 0;
  },
  onUpdate(f, m) {
    const t = m.data.target as Fighter | null;
    if (m.phase === 'startup' && t && t.alive) {
      const to = _v.subVectors(t.pos, f.pos);
      const d = to.length();
      f.facing = yawOf(to.x, to.z);
      m.lunge = d > 1.6 ? to.normalize().multiplyScalar(Math.min(40, d / Math.max(0.05, m.startup - m.t))) : new THREE.Vector3();
      m.keepVy = false;
    }
  },
  onActiveStart(f, m) {
    m.lunge = null;
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    const t = m.data.target as Fighter | null;
    if (!t || !t.alive || t.pos.distanceTo(f.pos) > 3) {
      m.active = 0.15;
      return;
    }
    const r = f.match.combat.applyHit(f, t, spec(f, { name: 'Thousand Fists', type: 'FLURRY', damage: 2, hitstun: 1.9, unblockable: true, noCounter: true, armorPierce: true, stunKind: 'hit' }), f.pos);
    m.data.locked = r === 'hit' || r === 'armored' ? t : null;
    if (!m.data.locked) m.active = 0.15;
    f.match.camRig.addTrauma(f.isPlayer ? 0.35 : 0.1);
  },
  onActive(f, m) {
    const mt = f.match;
    const e = m.data.locked as Fighter | null;
    if (!e || !e.alive) return;
    const t = m.t - m.startup;
    const fwd = f.forward(new THREE.Vector3());
    const want = fwd.clone().multiplyScalar(1.3).add(f.pos);
    e.teleport(want.setY(f.pos.y));
    e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    if (t < (m.data.next as number)) return;
    m.data.next = t + 0.05;
    const i = (m.data.count as number) + 1;
    m.data.count = i;
    m.data.anim = i % 2 ? 'jabL' : 'jabR';
    const p = e.chest().addScaledVector(fwd, -0.3).add(new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.9));
    mt.vfx.flash(p, i % 3 ? E.light : 0xffffff, 1.4, 0.06);
    mt.vfx.burst(p, { count: 3, color: E.light, color2: E.main, speed: [2, 5], life: [0.1, 0.2], size: [0.06, 0.12], shape: 'spark' });
    if (i % 2) mt.audio.play('hit', { pos: e.pos, element: E.element, vol: 0.4, pitch: 1.2 });
    e.stunTime = Math.max(e.stunTime, 0.4);
    mt.combat.dot(e, 0.75 * f.damageMult(), f, 'Thousand Fists', true);
  },
  onEndlagStart(f, m) {
    const mt = f.match;
    const e = m.data.locked as Fighter | null;
    m.data.anim = 'uppercut';
    if (!e || !e.alive) return;
    const c = e.chest();
    mt.vfx.flash(c, 0xffffff, 9, 0.25);
    mt.vfx.blastSphere(c, E.main, 3.4, 0.35);
    mt.vfx.shockwave(c, E.light, 7, 0.45, { normal: UP });
    elemBurst(f, c, 2.2, E);
    mt.audio.play('megaPunch', { pos: c });
    mt.camRig.addTrauma(f.isPlayer ? 0.7 : 0.3);
    mt.combat.applyHit(f, e, spec(f, { name: 'Thousand Fists', type: 'FLURRY', damage: 9, knockback: 6, lift: 22, ragdoll: true, ragdollTime: 1.4, heavy: true, unblockable: true, noCounter: true, armorPierce: true, hitstop: 0.16, status: E.status, statusTime: E.time }), f.pos);
  },
});

const finalBeam: UltMaker = (E) => beamMove(E, { id: 'u_finalBeam', name: 'Final Beam', desc: 'Gather everything and fire a colossal beam of your element you can sweep across the arena, ending in a devastating blast.', length: 20, width: 0.85, tick: 0.1, dmg: 1.45, final: 8, active: 96, ult: true });

const ULTS: Record<ForgeUltId, UltMaker> = { cataclysm, tempest, thousand, finalBeam };

// ============================================================================
const cache = new Map<string, MoveDef>();

/** A Forge skill built for an element (cached: moves are stateless across fighters). */
export function forgeSkill(id: ForgeSkillId, element: ElementId): MoveDef {
  const key = `${id}:${element}`;
  let m = cache.get(key);
  if (!m) {
    m = SKILLS[id](el(element));
    cache.set(key, m);
  }
  return m;
}

export function forgeUlt(id: ForgeUltId, element: ElementId): MoveDef {
  const key = `u:${id}:${element}`;
  let m = cache.get(key);
  if (!m) {
    m = ULTS[id](el(element));
    cache.set(key, m);
  }
  return m;
}

/** Barrier soak for Element Barrier (called from the custom fighter's absorbHit). */
export function forgeAbsorb(f: Fighter, dmg: number): number | undefined {
  const left = (f.kit.fBarrier as number) ?? 0;
  if (left <= 0 || f.match.time >= ((f.kit.fBarrierUntil as number) ?? 0)) return undefined;
  const soak = Math.min(left, dmg);
  f.kit.fBarrier = left - soak;
  f.match.vfx.shieldHit(f.chest(), f.forward(new THREE.Vector3()), ELEMENT_COLORS[f.def.element].light, 1);
  return dmg - soak;
}

/** Battle Cry buff. */
export const crying = (f: Fighter) => ((f.kit.cryUntil as number) ?? 0) > f.match.time;


// ============================================================================
// Forge combinations: pairs of Forge skills that chain into a special variant,
// built in the fighter's element like the skills themselves.
// ============================================================================
const comboCache = new Map<ElementId, ComboDef[]>();

export function forgeCombos(element: ElementId): ComboDef[] {
  const hit = comboCache.get(element);
  if (hit) return hit;
  const E = el(element);
  const sk = (id: ForgeSkillId) => forgeSkill(id, element);
  const meteorSpiral = acrobat('fc_meteorSpiral', N('Meteor Spiral', 'SLAM', 'From the top of the spiral, drill-kick straight down onto a target and spike them into the floor.', { damage: 9, cooldown: 12, startup: 5, active: 20, endlag: 14, range: 2.3, reach: 16, knockback: 3, spikeSpeed: 24 }), E.fl, {
    anim: 'drillKick',
    dive: [28, 0],
    home: true,
    spike: true,
    single: true,
    landStop: true,
    trail: (f) => f.match.vfx.burst(f.chest(), { count: 2, color: E.light, color2: E.main, speed: [0.5, 2], life: [0.15, 0.3], size: [0.08, 0.14], shape: 'spark', stretch: 2 }),
    onLand: (f) => elemBurst(f, f.pos.clone().setY(f.groundY + 0.3), 1, E),
  });
  const hookRush = variant(sk('barrage'), { id: 'fc_hookRush', name: 'Hook Rush', desc: 'Reel the hooked enemy straight into a barrage that starts at once and hits 25% harder.', power: 1.25, startup: 3 });
  const blindside = variant(sk('breaker'), { id: 'fc_blindside', name: 'Blindside Breaker', desc: 'Reappear behind them already wound up: a much faster Breaker Fist that hits 30% harder.', power: 1.3, startup: 9 });
  const pillarRider = launcher('fc_pillarRider', N('Pillar Rider', 'LAUNCHER', 'Ride your own pillar upward in a spinning kick that launches everyone around you higher than the pillar did.', { damage: 8, cooldown: 11, startup: 4, active: 10, endlag: 18, radius: 3, knockback: 3, lift: 20, selfLift: 15 }), E.fl, {
    anim: 'tornadoKick',
    radial: true,
    trail: (f) => f.match.vfx.burst(f.pos.clone().setY(f.pos.y - 0.6), { count: 2, color: E.light, color2: E.main, speed: [0.3, 1.2], up: 5, life: [0.2, 0.35], size: [0.14, 0.22], shape: 'spark' }),
  });
  const suplexComet = slam('fc_suplexComet', N('Suplex Comet', 'SLAM', 'Spring off the suplex and come down on the planted enemy as a comet of your element.', { damage: 8, cooldown: 12, startup: 13, active: 8, endlag: 16, range: 9, radius: 3, knockback: 7, lift: 11 }), E.fl, {
    anim: 'axeFlip',
    leapHeight: 3.2,
    onImpact: (f, at) => elemBurst(f, at.clone().setY(at.y + 0.4), 1.2, E),
  });
  const phantomSurge = variant(sk('surge'), { id: 'fc_phantomSurge', name: 'Phantom Surge', desc: 'Burst out of the afterimage into a Surge Dash that is untouchable and hits 20% harder.', power: 1.2, invuln: true });
  const implosionNova = variant(sk('nova'), { id: 'fc_implosionNova', name: 'Implosion Nova', desc: 'Detonate a Nova Pulse in the middle of the gathered crowd that hits 35% harder.', power: 1.35, startup: 6 });
  const boltStep = variant(sk('flash'), { id: 'fc_boltStep', name: 'Bolt Step', desc: 'Ride your own bolt: a Flash Step that starts at once and backfists 20% harder.', power: 1.2, startup: 3 });
  const list = linkCombos('forge', [
    [sk('spiral'), sk('comet'), meteorSpiral],
    [sk('chain'), sk('barrage'), hookRush],
    [sk('flash'), sk('breaker'), blindside],
    [sk('pillar'), sk('spiral'), pillarRider],
    [sk('suplex'), sk('comet'), suplexComet],
    [sk('afterimage'), sk('surge'), phantomSurge],
    [sk('vortex'), sk('nova'), implosionNova],
    [sk('bolt'), sk('flash'), boltStep],
  ]);
  comboCache.set(element, list);
  return list;
}
