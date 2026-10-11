import * as THREE from 'three';
import { CHARACTERS, GLOBAL as G } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { radialHit, spec, targetPoint } from '../../combat/actions';
import { rush } from '../../combat/melee';
import { beam, spark } from '../../combat/fxmesh';
import { dodeca, merge, SHARED } from '../../render/toon';
import { ELEMENT_COLORS, impactFx, type ElementId } from '../../render/vfx';
import { rand, TAU, yawOf } from '../../core/math';
import { buildMateoRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef, StatusId } from '../../combat/types';

const C = CHARACTERS.mateo;
const S = C.skills;
const _v = new THREE.Vector3();

/** The element wheel: each stop has a status and a stance passive. */
const WHEEL: { el: ElementId; name: string; status: StatusId; time: number }[] = [
  { el: 'fire', name: 'Fire', status: 'burn', time: 4 },
  { el: 'water', name: 'Water', status: 'soaked', time: 5 },
  { el: 'lightning', name: 'Lightning', status: 'shocked', time: 5 },
  { el: 'frost', name: 'Frost', status: 'frostbite', time: 4 },
  { el: 'nature', name: 'Nature', status: 'rooted', time: 1 },
  { el: 'void', name: 'Void', status: 'grounded', time: 1.5 },
];
const RAINBOW = [0xff4a4a, 0xff9a2a, 0xffe14a, 0x5ae05a, 0x4ab0ff, 0x8a5aff, 0xff7ab0];

const elemIndex = (f: Fighter) => ((f.kit.elem as number) ?? 0) % WHEEL.length;
const elem = (f: Fighter) => WHEEL[elemIndex(f)];
/** Stance passives: the current element's, or all of them in Full Spectrum. */
const stance = (f: Fighter, el: ElementId) => f.awakened || elem(f).el === el;

function prismBurst(f: Fighter, p: THREE.Vector3, scale = 1): void {
  const vfx = f.match.vfx;
  RAINBOW.forEach((c, i) => vfx.burst(p, { count: Math.round(3 * scale), color: 0xffffff, color2: c, speed: [3 + i * 0.4, 9 * scale], life: [0.15, 0.35], size: [0.05, 0.1], shape: 'spark', stretch: 2 }));
  vfx.flash(p, 0xffffff, 2.4 * scale, 0.12);
}

function applyElement(f: Fighter, t: Fighter, w = elem(f)): void {
  if (!t.alive) return;
  if (w.status === 'rooted' && t.state === 'ragdoll') return;
  t.addStatus(w.status, w.time, f);
  impactFx(f.match.vfx, t.chest(), w.el, false);
}

// ---------------------------------------------------------------------------
// Prism: the element wheel. The meter shows the current element in its colour.
// ---------------------------------------------------------------------------
const PRISM: ResourceDef = {
  name: 'Prism',
  max: WHEEL.length,
  pips: WHEEL.length,
  persist: true,
  color: 0xff7ab0,
  label: (f) => (f.awakened ? 'Full Spectrum' : `Element · ${elem(f).name}`),
  barColor: (f) => ELEMENT_COLORS[elem(f).el].main,
  speedMult: (f) => (stance(f, 'water') ? 1.2 : 1),
  cooldownRate: (f) => (stance(f, 'lightning') ? 1.3 : 1),
  update(f, dt) {
    f.res = elemIndex(f) + 1;
    if (stance(f, 'nature') && f.alive) f.health = Math.min(f.maxHealth, f.health + 2 * dt);
  },
};

// ---------------------------------------------------------------------------
/** Element-cycling gap-closer. */
const rainbowDash = rush('rainbowDash', S.rainbowDash, { element: 'prism', fx: (f, at, power) => prismBurst(f, at, 0.4 + power * 0.5) }, {
  anim: 'dashPunch',
  anim3d: true,
  ai: { min: 2, max: 14, kind: 'melee', weight: 1.3 },
  trail: (f) => {
    const i = Math.floor(f.match.time * 30) % RAINBOW.length;
    f.match.vfx.burst(f.chest(), { count: 3, color: RAINBOW[i], color2: RAINBOW[(i + 2) % RAINBOW.length], speed: [0.5, 1.5], life: [0.3, 0.55], size: [0.18, 0.3], sizeEnd: 0.05, shape: 'puff' });
  },
  onHit: (f, t) => applyElement(f, t),
});

/** Homing split projectile: one orb, seven rainbow shards. */
const PC = S.prismCannon;
const prismCannon: MoveDef = {
  id: 'prismCannon',
  name: PC.name,
  type: 'PROJECTILE',
  desc: PC.desc,
  anim: 'castForward',
  startup: PC.startup,
  active: PC.active,
  endlag: PC.endlag,
  cooldown: PC.cooldown,
  damage: PC.damage,
  canAir: true,
  track: true,
  moveMult: 0.3,
  ai: { min: 3, max: 20, kind: 'ranged', weight: 1.2 },
  onActiveStart(f) {
    const mt = f.match;
    const dir = f.forward(new THREE.Vector3());
    const t = mt.combat.aimTarget(f, 30, 0.6);
    if (t) dir.subVectors(t.chest(), f.chest()).normalize();
    const orb = spark(0xffffff, 0.4);
    mt.audio.play('charge', { pos: f.pos, element: 'prism', vol: 0.7 });
    mt.projectiles.spawn({
      owner: f,
      element: 'prism',
      pos: f.chest().addScaledVector(dir, 1),
      vel: dir.multiplyScalar(PC.speed),
      radius: 0.5,
      life: 2,
      mesh: orb,
      spec: () => spec(f, { name: PC.name, type: 'PROJECTILE', damage: PC.damage * 2, knockback: 6, lift: 3, hitstun: 0.4 }),
      onUpdate: (p) => {
        mt.vfx.burst(p.pos, { count: 2, color: 0xffffff, color2: RAINBOW[Math.floor(p.t * 20) % 7], speed: [0.5, 1.5], life: [0.15, 0.3], size: [0.08, 0.14], shape: 'spark' });
        if (p.t < PC.split) return;
        // Split into seven homing shards.
        p.alive = false;
        prismBurst(f, p.pos, 1.2);
        mt.audio.play('shatter', { pos: p.pos, pitch: 1.6, vol: 0.7 });
        const fwd = p.vel.clone().normalize();
        const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
        for (let i = 0; i < PC.shards; i++) {
          const a = ((i - (PC.shards - 1) / 2) / PC.shards) * 1.6;
          const v = fwd.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).setY(0.15).normalize().multiplyScalar(PC.speed * 0.9);
          const col = RAINBOW[i];
          const w = WHEEL[i % WHEEL.length];
          mt.projectiles.spawn({
            owner: f,
            element: i < WHEEL.length ? w.el : 'prism',
            pos: p.pos.clone(),
            vel: v,
            radius: 0.35,
            life: 1.6,
            homing: PC.homing,
            mesh: spark(col, 0.18),
            spec: () => spec(f, { name: PC.name, type: 'PROJECTILE', damage: PC.damage * (f.awakened ? 1.25 : 1), knockback: 4, lift: 2, hitstun: 0.3, silent: true }),
            onUpdate: (q) => {
              if (Math.random() < 0.5) mt.vfx.burst(q.pos, { count: 1, color: col, speed: [0.2, 0.6], life: [0.15, 0.3], size: [0.06, 0.1], shape: 'spark' });
            },
            onHit: (_q, tgt) => {
              if (i < WHEEL.length) applyElement(f, tgt, w);
            },
          });
        }
      },
    });
  },
};

/** Stance: rotate the wheel with a nova of the new element. */
const ES = S.elementShift;
const elementShift: MoveDef = {
  id: 'elementShift',
  name: ES.name,
  type: 'SHIELD',
  desc: ES.desc,
  anim: 'castUp',
  startup: ES.startup,
  active: ES.active,
  endlag: ES.endlag,
  cooldown: ES.cooldown,
  damage: ES.damage,
  canAir: true,
  moveMult: 0.5,
  ai: { min: 0, max: ES.radius, kind: 'area', weight: 0.9 },
  onActiveStart(f) {
    const mt = f.match;
    f.kit.elem = (elemIndex(f) + 1) % WHEEL.length;
    const w = elem(f);
    const ec = ELEMENT_COLORS[w.el];
    const c = f.chest();
    mt.vfx.blastSphere(c, ec.light, ES.radius * 0.8, 0.3);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), ec.main, ES.radius * 2, 0.4);
    impactFx(mt.vfx, c, w.el, true);
    mt.hud.popup(w.name.toUpperCase(), f.pos, ec.light, 'big');
    mt.audio.play('charge', { pos: f.pos, element: w.el });
    radialHit(f, f.pos, ES.radius, spec(f, { name: ES.name, type: 'SHIELD', damage: ES.damage * (f.awakened ? 1.25 : 1), element: w.el, knockback: 10, lift: 5, status: w.status, statusTime: w.time }));
  },
};

function potatoMesh(): THREE.Mesh {
  const parts = [dodeca(1, 0xd8a83a, {}), dodeca(0.16, 0x8a6020, { x: 0.6, y: 0.5, z: 0.4 }), dodeca(0.12, 0x8a6020, { x: -0.5, y: 0.2, z: 0.7 }), dodeca(0.14, 0x8a6020, { x: 0.1, y: -0.6, z: 0.6 })];
  const geo = merge(parts, true);
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  mesh.scale.set(1.5, 1.05, 1.05);
  mesh.castShadow = true;
  return mesh;
}

/** Bouncing projectile: a golden potato falls and bounces through everyone. */
const SM = S.spudMeteor;
const spudMeteor: MoveDef = {
  id: 'spudMeteor',
  name: SM.name,
  type: 'PROJECTILE',
  desc: SM.desc,
  anim: 'castUp',
  startup: SM.startup,
  active: SM.active,
  endlag: SM.endlag,
  cooldown: SM.cooldown,
  damage: SM.damage,
  canAir: true,
  track: true,
  moveMult: 0.3,
  ai: { min: 3, max: SM.range, kind: 'ranged', weight: 1.1 },
  onActiveStart(f) {
    const mt = f.match;
    const at = targetPoint(f, SM.range, 9).pos;
    const fwd = f.forward(new THREE.Vector3());
    const mesh = potatoMesh();
    const start = at.clone().addScaledVector(fwd, -4).setY(at.y + 16);
    const T = 0.75;
    const g = 30;
    const vel = new THREE.Vector3((at.x - start.x) / T, (at.y - start.y + 0.5 * g * T * T) / T, (at.z - start.z) / T);
    mt.vfx.marker(at.clone().setY(at.y + 0.05), SM.radius, 0xffd23a, T);
    mt.audio.play('fireWhoosh', { pos: at, pitch: 0.6 });
    const impact = (p: THREE.Vector3, big: boolean) => {
      const c = p.clone().setY(Math.max(0, p.y - 0.8));
      mt.vfx.shockwave(c.clone().setY(c.y + 0.05), 0xffd23a, SM.radius * 2.2, 0.4);
      mt.vfx.burst(c, { count: 18, color: 0xd8a83a, color2: 0x8a6020, speed: [3, 9], up: 6, gravity: 22, life: [0.4, 0.8], size: [0.12, 0.26], shape: 'tetra', additive: false });
      prismBurst(f, c.clone().setY(c.y + 0.6), big ? 1.6 : 0.9);
      mt.audio.play('stomp', { pos: c, vol: big ? 1.4 : 1 });
      mt.camRig.addTrauma(c.distanceTo(mt.cameraFocus()) < 12 ? (big ? 0.5 : 0.25) : 0.05);
      mt.props.breakInRadius(c.clone().setY(1), SM.radius * 0.8, 12);
      radialHit(f, c, SM.radius, spec(f, { name: SM.name, type: 'PROJECTILE', damage: SM.damage * (big ? 1.2 : 0.7) * (f.awakened ? 1.25 : 1), knockback: 8, lift: SM.lift, ragdoll: true, heavy: true }), { height: 3 });
    };
    mt.projectiles.spawn({
      owner: f,
      element: 'prism',
      pos: start,
      vel,
      gravity: g,
      radius: 1.6,
      life: 4,
      bounces: SM.bounces,
      pierce: true,
      reflectable: false,
      mesh,
      spec: () => spec(f, { name: SM.name, type: 'PROJECTILE', damage: 3, knockback: 6, lift: 6, silent: true }),
      onUpdate: (p, dt) => {
        mesh.rotation.x += dt * 6;
        mesh.rotation.z += dt * 3;
        if (Math.random() < 0.6) mt.vfx.burst(p.pos, { count: 1, color: 0xffe08a, color2: 0xffd23a, speed: [0.2, 0.8], life: [0.3, 0.5], size: [0.2, 0.35], shape: 'puff' });
      },
      onBounce: (p) => {
        // Keep rolling forward along the facing at Mateo's cast.
        p.vel.x = p.vel.x * 0.4 + fwd.x * 7;
        p.vel.z = p.vel.z * 0.4 + fwd.z * 7;
        p.vel.y = Math.max(p.vel.y, 9);
        p.hitSet.clear();
        impact(p.pos, p.bounces === SM.bounces - 1);
      },
      onExpire: (p, reason) => {
        if (reason === 'ground' || reason === 'dome') impact(p.pos, false);
      },
    });
  },
};

// ---------------------------------------------------------------------------
// Infinite Spectrum: every element in turn, then a prism beam.
const U = C.ultimate;
const infiniteSpectrum: MoveDef = {
  id: 'infiniteSpectrum',
  name: U.name,
  type: 'BEAM',
  desc: U.desc,
  anim: 'jabR',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  canAir: true,
  moveMult: 0,
  isUltimate: true,
  noCancel: true,
  ai: { min: 0, max: U.range, kind: 'melee' },
  onStart(f, m) {
    m.data.tf = f.match.combat.aimTarget(f, U.range, 1.2) ?? f.match.combat.nearestEnemy(f, U.range);
    m.data.n = 0;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    prismBurst(f, f.chest(), 2);
  },
  onActive(f, m) {
    const t = m.data.tf as Fighter | null;
    const mt = f.match;
    if (!t || !t.alive) return;
    const step = m.active / (WHEEL.length + 1);
    const n = m.data.n as number;
    if (m.t - m.startup < n * step || n >= WHEEL.length) return;
    m.data.n = n + 1;
    const w = WHEEL[n];
    const ec = ELEMENT_COLORS[w.el];
    const a = (n / WHEEL.length) * TAU + rand(-0.2, 0.2);
    const p = t.pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.4, 0.2, Math.sin(a) * 1.4));
    f.teleport(p);
    f.facing = yawOf(t.pos.x - p.x, t.pos.z - p.z);
    m.data.anim = n % 2 ? 'spinKick' : 'jabR';
    t.body.setLinvel({ x: 0, y: 1.5, z: 0 }, true);
    impactFx(mt.vfx, t.chest(), w.el, true);
    mt.vfx.shockwave(t.chest(), ec.light, 3, 0.3);
    mt.hud.popup(w.name.toUpperCase(), t.pos, ec.light, 'small');
    mt.audio.play('hitHeavy', { pos: t.pos, element: w.el });
    mt.combat.applyHit(f, t, spec(f, { name: U.name, type: 'BEAM', element: w.el, damage: U.damage, knockback: 1, hitstun: 0.6, unblockable: true, noCounter: true, armorPierce: true, hitstop: 0.05, silent: true, noReaction: true }), p);
    if (w.status !== 'rooted' && w.status !== 'grounded') t.addStatus(w.status, w.time, f);
  },
  onEndlagStart(f, m) {
    const t = m.data.tf as Fighter | null;
    const mt = f.match;
    m.data.anim = 'castForward';
    if (!t || !t.alive) return;
    const dir = _v.subVectors(t.pos, f.pos).setY(0).normalize();
    const from = f.chest();
    // Six coloured beams braided into one.
    RAINBOW.forEach((c, i) => {
      const b = beam(c, 0.5 - i * 0.04);
      const off = new THREE.Vector3(Math.cos(i) * 0.25, Math.sin(i) * 0.25, 0);
      b.position.copy(from).add(off);
      b.lookAt(t.chest().addScaledVector(dir, 20).add(off));
      b.scale.z = 26;
      mt.scene.add(b);
      let k = 0;
      mt.addEffect({
        update(dt) {
          k += dt;
          b.scale.x = b.scale.y = (0.5 - i * 0.04) * (1 + k * 4);
          (b.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 * (1 - k / 0.45));
          return k < 0.45;
        },
        dispose() {
          b.removeFromParent();
        },
      });
    });
    prismBurst(f, t.chest(), 3);
    mt.vfx.flash(t.chest(), 0xffffff, 12, 0.3);
    mt.vfx.light(t.chest(), 0xffffff, 180, 0.5);
    mt.vfx.ripple(t.chest(), 1.3, 0.8);
    mt.audio.play('bigExplosion', { pos: t.pos });
    mt.camRig.addTrauma(f.isPlayer || t.isPlayer ? 0.9 : 0.35);
    mt.combat.applyHit(f, t, spec(f, { name: U.name, type: 'BEAM', damage: U.finalDamage, knockback: U.knockback, lift: U.lift, ragdoll: true, ragdollTime: 1.5, heavy: true, unblockable: true, noCounter: true, armorPierce: true, dir }), f.pos);
  },
};

// ---------------------------------------------------------------------------
export const MATEO: CharacterDef = {
  id: 'mateo',
  name: 'Super Mateo Potato',
  title: 'The Spectrum',
  element: 'prism',
  playstyle: 'Overpowered',
  blurb: 'A regular guy with glasses who somehow holds every element at once. Orion’s equal: he flies (hold Space, C or Ctrl to descend, sprint to soar) and rotates through six elemental stances.',
  color: 0xff7ab0,
  ratings: { power: 5, speed: 5, range: 5, defense: 5, difficulty: 2 },
  numbers: C,
  buildRig: buildMateoRig,
  m1: makeM1Moves(C, 'prism'),
  skills: [rainbowDash, prismCannon, elementShift, spudMeteor],
  ultimate: infiniteSpectrum,
  resource: PRISM,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    speedMult: C.awakening.speedMult,
    armor: true,
    damageTakenMult: C.awakening.damageTakenMult,
  },
  onHitDealt(f, t, s) {
    if (s.silent || !t.alive) return;
    // Stance passives on every real hit.
    if (stance(f, 'fire')) t.addStatus('burn', G.status.burn.duration, f);
    if (stance(f, 'frost') && (s.isM1 ? s.m1Index === 3 : true)) t.addStatus('frostbite', 4, f);
    if (stance(f, 'void') && !s.isM1 && t.state !== 'ragdoll') t.addStatus('grounded', 1, f);
  },
  onUpdate(f, dt) {
    const mt = f.match;
    // Rainbow contrail while flying fast, a soft shimmer otherwise.
    const fast = f.flightFx > 0.15 || Math.hypot(f.vel.x, f.vel.y, f.vel.z) > 14;
    const rate = fast ? 60 : f.awakened ? 18 : 4;
    if (Math.random() < dt * rate) {
      const i = Math.floor(mt.time * 12) % RAINBOW.length;
      f.rig.worldPos(fast ? 'hips' : Math.random() < 0.5 ? 'handL' : 'handR', _v);
      mt.vfx.burst(_v, { count: fast ? 2 : 1, color: RAINBOW[i], color2: RAINBOW[(i + 1) % RAINBOW.length], speed: [0.1, 0.5], life: fast ? [0.5, 0.9] : [0.25, 0.45], size: fast ? [0.22, 0.34] : [0.05, 0.09], sizeEnd: 0.05, shape: fast ? 'puff' : 'spark' });
    }
  },
  ai: { preferredRange: 2.4, style: 'rush' },
  overpowered: true,
};
