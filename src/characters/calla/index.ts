import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { radialHit, spec, targetPoint } from '../../combat/actions';
import { launcher, rush, animSeg, type Flavor } from '../../combat/melee';
import { rand, TAU } from '../../core/math';
import { glowMaterial, ico, merge, SHARED } from '../../render/toon';
import { emitFrom, linkCombos } from '../shared';
import { buildCallaRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { ActiveMove, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.calla;
const S = C.skills;
const K = C.combos;
const INK = 0x1a1428;
const INK2 = 0x2a1e40;
const SEAL = 0xff6a7a;
const _v = new THREE.Vector3();

function splat(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(14 * scale), color: INK, color2: INK2, speed: [3 * scale, 8 * scale], gravity: 14, life: [0.3, 0.6], size: [0.12, 0.24], sizeEnd: 0.05, shape: 'puff', additive: false, drag: 2 });
  vfx.burst(p, { count: Math.round(6 * scale), color: SEAL, color2: 0xd83a4a, speed: [4, 9 * scale], life: [0.12, 0.3], size: [0.04, 0.08], shape: 'spark', stretch: 2 });
}

const ink = (status?: Flavor['status'], statusTime?: number): Flavor => ({
  element: 'ink',
  status,
  statusTime,
  fx: (f, at, power) => splat(f.match.vfx, at, 0.4 + power * 0.6),
});

/** Ink drips off the brush tip while an ability is out. */
function brushTrail(f: Fighter): void {
  const tip = f.rig.worldPos('handR', _v).add(new THREE.Vector3(0, -0.9, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.facing));
  f.match.vfx.burst(tip, { count: 2, color: INK, color2: INK2, speed: [0.2, 1], gravity: 6, life: [0.3, 0.6], size: [0.12, 0.2], sizeEnd: 0.04, shape: 'puff', additive: false });
}

// ---------------------------------------------------------------------------
// Inspiration: fills with every ability hit. Full, her next ability hit is a
// Masterstroke: a red seal bursts on the target for bonus damage and refunds
// half that ability's cooldown.
// ---------------------------------------------------------------------------
const MASTER = { bonus: 5, refund: 0.5 };
const INSPIRATION: ResourceDef = {
  name: 'Inspiration',
  max: 100,
  color: SEAL,
  onHit: 3,
  onAbilityHit: 9,
  regen: -3,
  delay: 3.5,
  label: (f) => (f.res >= 100 ? 'MASTERSTROKE READY' : `Inspiration ${Math.floor(f.res)}`),
  barColor: (f) => (f.res >= 100 ? 0xffffff : SEAL),
};

/** A painted stroke on the floor that bursts after a beat (twice while awakened). */
function paintStroke(f: Fighter, from: THREE.Vector3, to: THREE.Vector3, damage: number, delay: number, name: string): void {
  const mt = f.match;
  const a = from.clone().setY(Math.max(0, f.groundY) + 0.08);
  const b = to.clone().setY(a.y);
  const len = a.distanceTo(b);
  if (len < 0.5) return;
  const n = Math.max(3, Math.round(len / 0.8));
  for (let i = 0; i <= n; i++) {
    const p = new THREE.Vector3().lerpVectors(a, b, i / n);
    mt.vfx.marker(p, 0.55, i % 3 === 0 ? SEAL : 0x3a2a56, delay);
  }
  const burstAt = (k: number) => {
    const hitSet = new Set<Fighter>();
    for (let i = 0; i <= n; i++) {
      const p = new THREE.Vector3().lerpVectors(a, b, i / n);
      splat(mt.vfx, p.clone().setY(p.y + 0.3), 0.45 * k);
      radialHit(f, p, 1, spec(f, { name, type: 'BEAM', damage: damage * k, knockback: 3, lift: 8, hitstun: 0.45, status: 'hexed', statusTime: 3 }), { hitSet, height: 2.4 });
    }
    mt.audio.play('whip', { pos: a.clone().lerp(b, 0.5), pitch: 1.3, vol: 0.8 });
  };
  mt.after(delay, () => burstAt(1));
  if (f.awakened) mt.after(delay + 0.45, () => burstAt(0.6));
}

// ---------------------------------------------------------------------------
/** Dash through the target; the stroke left behind bursts a moment later. */
function strokeRush(id: string, n: typeof S.brushDash | typeof K.dragThePaint): MoveDef {
  const base = rush(id, n, ink('hexed', 3), {
    anim: 'dashPunch',
    trail: (f) => brushTrail(f),
  });
  return {
    ...base,
    onActiveStart(f, m) {
      m.data.from = f.pos.clone();
      base.onActiveStart?.(f, m);
    },
    onEndlagStart(f, m) {
      base.onEndlagStart?.(f, m);
      paintStroke(f, m.data.from as THREE.Vector3, f.pos.clone(), n.strokeDamage, n.strokeDelay, n.name);
    },
  };
}

const brushDash = strokeRush('brushDash', S.brushDash);

/** A homing painted serpent (three while awakened). */
const IS = S.inkSerpent;
function serpentMesh(): THREE.Object3D {
  const g = new THREE.Group();
  const parts = [ico(0.32, INK, { z: 0.2, sz: 1.3 }), ico(0.24, INK2, { z: -0.25 }), ico(0.17, INK, { z: -0.6 }), ico(0.1, INK2, { z: -0.85 })];
  const body = new THREE.Mesh(merge(parts, true), SHARED.toonVC);
  body.add(new THREE.Mesh(body.geometry, SHARED.outline));
  const eyes = new THREE.Mesh(merge([ico(0.06, SEAL, { x: 0.15, y: 0.12, z: 0.42 }), ico(0.06, SEAL, { x: -0.15, y: 0.12, z: 0.42 })], false), glowMaterial(true));
  g.add(body, eyes);
  return g;
}

function fireSerpent(f: Fighter, dir: THREE.Vector3, onBite?: (t: Fighter) => void): void {
  const mt = f.match;
  const mesh = serpentMesh();
  const start = f.chest().addScaledVector(dir, 0.9);
  mt.projectiles.spawn({
    owner: f,
    element: 'ink',
    pos: start,
    vel: dir.clone().multiplyScalar(IS.speed),
    radius: IS.radius,
    life: IS.life,
    homing: IS.homing,
    mesh,
    spec: (p) => spec(f, { name: IS.name, type: 'PROJECTILE', damage: IS.damage, knockback: IS.knockback, lift: IS.lift, status: 'hexed', statusTime: 4, dir: p.vel.clone().normalize() }),
    onUpdate: (p) => {
      mesh.lookAt(p.pos.clone().add(p.vel));
      const wig = Math.sin(p.t * 22) * 0.35;
      mesh.rotation.z = wig;
      mt.vfx.burst(p.pos, { count: 1, color: INK, color2: INK2, speed: [0.2, 0.8], gravity: 4, life: [0.3, 0.5], size: [0.12, 0.2], sizeEnd: 0.04, shape: 'puff', additive: false });
    },
    onHit: (_p, t, r) => {
      splat(mt.vfx, t.chest(), 0.9);
      if (r === 'hit') onBite?.(t);
    },
    onExpire: (p, why) => {
      if (why !== 'hit') splat(mt.vfx, p.pos, 0.6);
    },
  });
}

const inkSerpent: MoveDef = {
  id: 'inkSerpent',
  name: IS.name,
  type: 'PROJECTILE',
  desc: IS.desc,
  anim: 'castForward',
  startup: IS.startup,
  active: IS.active,
  endlag: IS.endlag,
  cooldown: IS.cooldown,
  damage: IS.damage,
  canAir: true,
  track: true,
  moveMult: 0.3,
  ai: { min: 4, max: 15, kind: 'ranged', weight: 1.3 },
  onUpdate(f, m) {
    if (m.phase === 'startup') brushTrail(f);
  },
  onActiveStart(f) {
    const mt = f.match;
    const tp = targetPoint(f, 22, 10);
    const dir = tp.pos.clone().sub(f.chest()).normalize();
    fireSerpent(f, dir);
    if (f.awakened) {
      for (const s of [-0.35, 0.35]) fireSerpent(f, dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), s));
    }
    mt.audio.play('whip', { pos: f.pos, pitch: 0.8 });
  },
};

/** A pool of ink at the aimed spot: slows and wears down everyone inside. */
function inkPool(f: Fighter, at: THREE.Vector3, o: { radius: number; life: number; tick: number; damage: number; root?: number; name: string }): void {
  const mt = f.match;
  const c = at.clone().setY(Math.max(0, at.y) + 0.06);
  mt.vfx.marker(c, o.radius, 0x3a2a56, o.life);
  mt.vfx.shockwave(c, SEAL, o.radius * 2, 0.4);
  splat(mt.vfx, c.clone().setY(c.y + 0.4), 1.2);
  mt.audio.play('splash', { pos: c, pitch: 0.6 });
  let t = 0;
  let next = 0;
  let first = true;
  mt.addEffect({
    update(dt) {
      t += dt;
      if (Math.random() < dt * 30) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * o.radius;
        mt.vfx.burst(c.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.1, Math.sin(a) * r)), { count: 1, color: INK, color2: INK2, speed: [0.2, 0.8], up: 1.5, life: [0.4, 0.8], size: [0.14, 0.26], sizeEnd: 0.05, shape: 'puff', additive: false });
      }
      if (t >= next) {
        next = t + o.tick;
        const hits = radialHit(f, c, o.radius, spec(f, { name: o.name, type: 'BEAM', damage: o.damage, knockback: 0, lift: 0, hitstun: 0.12, silent: true, noReaction: true, status: first && o.root ? 'rooted' : 'chilled', statusTime: first && o.root ? o.root : 1 }), { height: 2.2 });
        if (hits.length && first && o.root) mt.hud.popup('ROOTED', hits[0].pos, SEAL, 'small');
        first = false;
      }
      return t < o.life;
    },
  });
}

const SC = S.splashCanvas;
const splashCanvas: MoveDef = {
  id: 'splashCanvas',
  name: SC.name,
  type: 'BEAM',
  desc: SC.desc,
  anim: 'whip',
  startup: SC.startup,
  active: SC.active,
  endlag: SC.endlag,
  cooldown: SC.cooldown,
  damage: SC.damage,
  canAir: true,
  track: true,
  moveMult: 0.3,
  ai: { min: 2, max: SC.range, kind: 'ranged', weight: 1.1 },
  onActiveStart(f) {
    const at = targetPoint(f, SC.range, 7).pos;
    at.y = 0;
    inkPool(f, at, { radius: SC.radius * (f.awakened ? 1.2 : 1), life: SC.life, tick: SC.tick, damage: SC.damage, name: SC.name });
  },
};

/** Reversal: invulnerable upward brushstroke that launches and lifts her after them. */
const grandStroke: MoveDef = {
  ...launcher('grandStroke', S.grandStroke, ink('hexed', 3), {
    anim: 'uppercut',
    ai: { min: 0, max: 3, kind: 'melee', weight: 1.2 },
    trail: (f, m) => {
      brushTrail(f);
      const k = (m.t - m.startup) / Math.max(0.01, m.active);
      const fwd = f.forward(new THREE.Vector3());
      f.match.vfx.burst(f.pos.clone().addScaledVector(fwd, 1.2).setY(f.pos.y - 0.6 + k * 2.4), { count: 3, color: INK, color2: SEAL, speed: [0.5, 2], life: [0.3, 0.5], size: [0.2, 0.32], sizeEnd: 0.05, shape: 'puff', additive: false });
    },
  }),
  invuln: true,
};

// ---------------------------------------------------------------------------
/** Ultimate: paint a giant seal around her, then stamp it. */
const U = C.ultimate;
const masterpiece: MoveDef = {
  id: 'masterpiece',
  name: U.name,
  type: 'BEAM',
  desc: U.desc,
  anim: 'summon',
  startup: U.startup,
  active: U.active,
  endlag: U.endlag,
  cooldown: 0,
  damage: U.damage,
  invuln: true,
  canAir: false,
  moveMult: 0,
  isUltimate: true,
  noCancel: true,
  ai: { min: 0, max: U.radius * 0.8, kind: 'area' },
  onStart(f, m) {
    const mt = f.match;
    mt.audio.play('ultimate', { pos: f.pos });
    mt.hud.ultimateBanner(f, U.name);
    const c = f.pos.clone().setY(Math.max(0, f.groundY) + 0.07);
    m.data.c = c;
    mt.vfx.marker(c, U.radius, SEAL, m.startup + 0.3);
    mt.vfx.marker(c, U.radius * 0.62, 0x3a2a56, m.startup + 0.3);
  },
  onUpdate(f, m) {
    if (m.phase !== 'startup') return;
    animSeg(m, 'summon', 'startup', m.t / m.startup);
    // The brush races around the seal's rim, painting it.
    const mt = f.match;
    const c = m.data.c as THREE.Vector3;
    const k = m.t / m.startup;
    for (let i = 0; i < 3; i++) {
      const a = k * TAU * 1.5 + i * 0.12;
      const r = i % 2 ? U.radius : U.radius * 0.62;
      mt.vfx.burst(c.clone().add(new THREE.Vector3(Math.cos(a) * r, 0.1, Math.sin(a) * r)), { count: 2, color: INK, color2: SEAL, speed: [0.2, 1], up: 1, life: [0.5, 0.9], size: [0.2, 0.34], sizeEnd: 0.08, shape: 'puff', additive: false });
    }
  },
  onActiveStart(f, m: ActiveMove) {
    const mt = f.match;
    const c = m.data.c as THREE.Vector3;
    mt.vfx.flash(c.clone().setY(c.y + 1.5), SEAL, 12, 0.3);
    mt.vfx.shockwave(c, SEAL, U.radius * 2.2, 0.6);
    mt.vfx.shockwave(c, 0xffffff, U.radius * 1.4, 0.4);
    mt.vfx.light(c.clone().setY(2), SEAL, 200, 0.6);
    mt.vfx.ripple(c.clone().setY(1), 1.2, 0.8);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      splat(mt.vfx, c.clone().add(new THREE.Vector3(Math.cos(a) * U.radius * 0.7, 0.4, Math.sin(a) * U.radius * 0.7)), 1);
    }
    mt.audio.play('bigExplosion', { pos: c, vol: 0.9 });
    mt.camRig.addTrauma(f.isPlayer ? 0.8 : 0.3);
    radialHit(f, c, U.radius, spec(f, { name: U.name, type: 'BEAM', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'hexed', statusTime: 5 }), { hitSet: m.hitSet, height: 4 });
    mt.props.breakInRadius(c.clone().setY(1), U.radius * 0.6, 12);
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Brush Dash -> Grand Stroke: a spiralling rising stroke that launches everyone around. */
const upwardFlourish: MoveDef = {
  ...launcher('upwardFlourish', K.upwardFlourish, ink('hexed', 3), {
    anim: 'corkscrew',
    radial: true,
    ai: { min: 0, max: 3, kind: 'melee', weight: 1.3 },
    trail: (f, m) => {
      const a = m.t * 20;
      for (const k of [0, Math.PI]) f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a + k) * 1.3, (m.t % 0.25) * 6 - 0.6, Math.sin(a + k) * 1.3)), { count: 2, color: INK, color2: SEAL, speed: [0.5, 1.5], up: 4, life: [0.3, 0.5], size: [0.2, 0.32], sizeEnd: 0.05, shape: 'puff', additive: false });
    },
  }),
  invuln: true,
};

/** Ink Serpent -> Splash Canvas: the serpent bursts into a huge rooting pool under its target. */
const SP = K.serpentPool;
const serpentPool: MoveDef = {
  id: 'serpentPool',
  name: SP.name,
  type: 'BEAM',
  desc: SP.desc,
  anim: 'castDown',
  startup: SP.startup,
  active: SP.active,
  endlag: SP.endlag,
  cooldown: SP.cooldown,
  damage: SP.damage,
  canAir: true,
  track: true,
  moveMult: 0.3,
  ai: { min: 2, max: SP.range, kind: 'ranged', weight: 1.3 },
  onActiveStart(f) {
    const tp = targetPoint(f, SP.range, 7);
    const at = (tp.target ? tp.target.pos.clone() : tp.pos).setY(0);
    inkPool(f, at, { radius: SP.radius, life: SP.life, tick: SP.tick, damage: SP.damage, root: SP.root, name: SP.name });
  },
};

/** Splash Canvas -> Brush Dash: a long fast slash that leaves a second stroke. */
const dragThePaint = strokeRush('dragThePaint', K.dragThePaint);

const COMBOS = linkCombos('calla', [
  [brushDash, grandStroke, upwardFlourish],
  [inkSerpent, splashCanvas, serpentPool],
  [splashCanvas, brushDash, dragThePaint],
]);

// ---------------------------------------------------------------------------
export const CALLA: CharacterDef = {
  id: 'calla',
  name: 'Calla Inkwright',
  title: 'The Calligrapher',
  element: 'ink',
  playstyle: 'Zoner',
  blurb: 'A calligrapher who fights with a giant brush: homing ink serpents, pools that slow and wear foes down, and strokes that burst a beat after she paints them.',
  color: 0xd83a4a,
  ratings: { power: 3, speed: 3, range: 5, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildCallaRig,
  m1: makeM1Moves(C, 'ink'),
  skills: [brushDash, inkSerpent, splashCanvas, grandStroke],
  combos: COMBOS,
  ultimate: masterpiece,
  resource: INSPIRATION,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    speedMult: C.awakening.speedMult,
  },
  onHitDealt(f, t, s) {
    // Masterstroke: the first ability hit at full Inspiration stamps a seal on the target.
    if (f.res < 100 || s.isM1 || s.silent || s.name === 'Masterstroke' || s.name === U.name) return;
    const mt = f.match;
    f.res = 0;
    mt.combat.dot(t, MASTER.bonus * f.damageMult(), f, 'Masterstroke');
    const c = t.chest();
    mt.vfx.flash(c, SEAL, 4, 0.18);
    mt.vfx.shockwave(c, SEAL, 3, 0.3, { normal: f.forward(new THREE.Vector3()) });
    splat(mt.vfx, c, 1.2);
    mt.hud.popup('MASTERSTROKE', t.pos, SEAL, 'big');
    mt.audio.play('bloom', { pos: c, pitch: 0.7 });
    const move = f.move;
    if (move?.slot) f.cooldowns.set(move.slot, f.cooldown(move.slot) * (1 - MASTER.refund));
  },
  onUpdate(f, dt) {
    const o = { count: 1, color: INK, color2: INK2, speed: [0.1, 0.4] as [number, number], gravity: 3, life: [0.4, 0.7] as [number, number], size: [0.08, 0.14] as [number, number], shape: 'puff' as const, additive: false };
    emitFrom(f, 'handR', dt, f.awakened ? 10 : 2.5, o);
    if (f.res >= 100) emitFrom(f, 'handR', dt, 8, { ...o, color: SEAL, color2: 0xd83a4a, shape: 'spark', additive: true, size: [0.04, 0.07] });
  },
  ai: { preferredRange: 7, style: 'control' },
};
