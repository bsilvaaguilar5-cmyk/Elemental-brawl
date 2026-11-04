import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { radialHit, spec, targetPoint } from '../../combat/actions';
import { acrobat, flurry, launcher, rush, slam, animSeg, type Flavor } from '../../combat/melee';
import { rand, TAU } from '../../core/math';
import { emitFrom, linkCombos } from '../shared';
import { buildFerraRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.ferra;
const S = C.skills;
const K = C.combos;
const STEEL = 0xc8d4e4;
const FIELD = 0x9ad0ff;
const RED = 0xe8503a;
const _v = new THREE.Vector3();

function sparks(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(16 * scale), color: 0xffffff, color2: 0xffb04a, speed: [5 * scale, 13 * scale], gravity: 18, life: [0.15, 0.35], size: [0.03, 0.06], shape: 'spark', stretch: 3 });
  vfx.burst(p, { count: Math.round(8 * scale), color: STEEL, color2: 0x6a7484, speed: [3, 8 * scale], gravity: 20, life: [0.4, 0.8], size: [0.07, 0.14], shape: 'tetra', additive: false, spin: 14 });
}

/** Field lines: arcs of blue sparks flowing from `a` to `b`. */
function fieldLines(vfx: VFX, a: THREE.Vector3, b: THREE.Vector3, n = 6): void {
  for (let i = 0; i < n; i++) {
    const k = Math.random();
    const p = new THREE.Vector3().lerpVectors(a, b, k);
    p.y += Math.sin(k * Math.PI) * rand(0.3, 1);
    vfx.burst(p, { count: 1, color: 0xffffff, color2: FIELD, speed: [0.2, 1], life: [0.12, 0.25], size: [0.04, 0.07], shape: 'spark' });
  }
}

const metal = (status?: Flavor['status'], statusTime?: number): Flavor => ({
  element: 'metal',
  status,
  statusTime,
  fx: (f, at, power) => sparks(f.match.vfx, at, 0.4 + power * 0.6),
});

// ---------------------------------------------------------------------------
// Charge: builds with every hit, bleeds off when she stops fighting. It makes
// her hit harder (up to +12%), and at full Charge Lodestone Yank drags in
// everyone near its target.
// ---------------------------------------------------------------------------
const CHARGE: ResourceDef = {
  name: 'Charge',
  max: 100,
  color: FIELD,
  onHit: 5,
  onAbilityHit: 6,
  onHurt: 1.5,
  regen: -5,
  delay: 2.5,
  damageMult: (f) => 1 + 0.08 * f.resFrac,
  label: (f) => (f.res >= 100 ? 'Charge FULL · Yank pulls a crowd' : `Charge ${Math.floor(f.res)}%`),
  barColor: (f) => (f.res >= 100 ? 0xffffff : FIELD),
};

// ---------------------------------------------------------------------------
/** Reel a foe (and at full Charge, everyone near them) in to point-blank range. */
const LY = S.lodestoneYank;
const lodestoneYank: MoveDef = {
  id: 'lodestoneYank',
  name: LY.name,
  type: 'BEAM',
  desc: LY.desc,
  anim: 'castForward',
  startup: LY.startup,
  active: LY.active,
  endlag: LY.endlag,
  cooldown: LY.cooldown,
  damage: LY.damage,
  canAir: true,
  track: true,
  moveMult: 0.2,
  ai: { min: 3.5, max: LY.range, kind: 'ranged', weight: 1.3 },
  onStart(f) {
    f.match.audio.play('charge', { pos: f.pos, element: 'metal', vol: 0.7 });
  },
  onUpdate(f, m) {
    if (m.phase === 'startup') f.match.vfx.burst(f.rig.worldPos('handR', _v), { count: 2, color: 0xffffff, color2: FIELD, speed: [-4, -2], radius: 1, life: [0.15, 0.3], size: [0.04, 0.07], shape: 'spark' });
  },
  onActiveStart(f) {
    const mt = f.match;
    const full = f.res >= 100;
    const tp = targetPoint(f, LY.range * (f.awakened ? 1.2 : 1), 8);
    const hand = f.rig.worldPos('handR', new THREE.Vector3());
    const main = tp.target && tp.target.alive && !tp.target.hidden ? tp.target : null;
    const end = main ? main.chest() : tp.pos.setY(f.pos.y + 0.6);
    mt.vfx.bolt(hand, end, FIELD, { width: 0.18, segments: 10, branches: 1, life: 0.25, jag: 0.25 });
    mt.vfx.bolt(hand, end, 0xffffff, { width: 0.07, segments: 8, branches: 0, life: 0.2, jag: 0.15 });
    mt.audio.play('whip', { pos: f.pos, pitch: 0.6 });
    if (!main) return;
    const victims = [main];
    if (full) for (const e of f.enemies()) if (e !== main && !e.hidden && e.pos.distanceTo(main.pos) < LY.sweep) victims.push(e);
    for (const e of victims) {
      const d = _v.subVectors(e.pos, f.pos);
      const dist = Math.hypot(d.x, d.z);
      const pull = Math.min(LY.pull, Math.max(6, (dist - 1.6) * 3.2));
      const r = mt.combat.applyHit(f, e, spec(f, { name: LY.name, type: 'BEAM', damage: LY.damage, knockback: pull, lift: LY.lift, pull: true, hitstun: LY.hitstun, status: 'cracked', statusTime: 4 }), f.pos);
      if (r === 'hit') {
        fieldLines(mt.vfx, hand, e.chest(), 10);
        sparks(mt.vfx, e.chest(), 0.6);
      }
    }
    if (full) {
      f.res = 0;
      mt.vfx.shockwave(main.pos.clone().setY(main.groundY + 0.06), FIELD, LY.sweep * 2, 0.35);
      mt.hud.popup('MAGNETIZED', main.pos, FIELD, 'small');
    }
  },
};

/** A storm of scrap orbiting her: a radial flurry with a flung finisher. */
const scrapCyclone = flurry('scrapCyclone', S.scrapCyclone, metal('cracked', 3), {
  anims: ['raveL', 'raveR'],
  finisherAnim: 'spinKick',
  radial: true,
  ai: { min: 0, max: 2.8, kind: 'melee', weight: 1.2 },
  trail: (f, m) => {
    const vfx = f.match.vfx;
    for (let i = 0; i < 3; i++) {
      const a = m.t * 14 + (i / 3) * TAU;
      const p = f.pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.8, Math.sin(m.t * 9 + i) * 0.5, Math.sin(a) * 1.8));
      vfx.burst(p, { count: 1, color: STEEL, color2: 0x6a7484, speed: [0.2, 0.8], life: [0.2, 0.35], size: [0.08, 0.14], shape: 'tetra', additive: false, spin: 16 });
      if (Math.random() < 0.4) vfx.burst(p, { count: 1, color: 0xffffff, color2: 0xffb04a, speed: [2, 5], life: [0.08, 0.18], size: [0.03, 0.05], shape: 'spark', stretch: 2 });
    }
  },
});

/** Reverse polarity: armored blast that throws everyone back and reflects projectiles. */
const RP = S.repulsorPulse;
const repulsorPulse: MoveDef = {
  id: 'repulsorPulse',
  name: RP.name,
  type: 'SHIELD',
  desc: RP.desc,
  anim: 'stomp',
  startup: RP.startup,
  active: RP.active,
  endlag: RP.endlag,
  cooldown: RP.cooldown,
  damage: RP.damage,
  armor: true,
  canAir: true,
  moveMult: 0,
  ai: { min: 0, max: RP.radius * 0.8, kind: 'area', weight: 1.1 },
  onStart(f) {
    f.reflecting = RP.reflect;
    f.match.audio.play('charge', { pos: f.pos, element: 'metal', vol: 0.6, pitch: 1.4 });
  },
  onActiveStart(f) {
    const mt = f.match;
    const c = f.chest();
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.06), FIELD, RP.radius * 2.2, 0.4);
    mt.vfx.shockwave(c, 0xffffff, RP.radius * 1.5, 0.3);
    mt.vfx.blastSphere(c, FIELD, RP.radius * 0.8, 0.22);
    mt.vfx.burst(c, { count: 30, color: 0xffffff, color2: FIELD, speed: [9, 16], life: [0.15, 0.3], size: [0.04, 0.07], shape: 'spark', stretch: 3 });
    mt.audio.play('sonicBoom', { pos: c, pitch: 0.8, vol: 0.8 });
    mt.camRig.addTrauma(f.isPlayer ? 0.25 : 0.08);
    radialHit(f, f.pos, RP.radius * (f.awakened ? 1.2 : 1), spec(f, { name: RP.name, type: 'SHIELD', damage: RP.damage, knockback: RP.knockback, lift: RP.lift, ragdoll: true, heavy: true }), { height: 3 });
  },
  onEndlagStart(f) {
    f.reflecting = 0;
  },
};

/** Leap in on a steel spike and drive it into the ground. */
const railspike = slam('railspike', S.railspike, metal('cracked', 4), {
  anim: 'axeKick',
  leapHeight: 3,
  trail: (f) => f.match.vfx.burst(f.rig.worldPos('handR', _v), { count: 2, color: 0xffffff, color2: FIELD, speed: [0.5, 2], life: [0.15, 0.3], size: [0.04, 0.08], shape: 'spark' }),
  onImpact: (f, at) => {
    const mt = f.match;
    sparks(mt.vfx, at.clone().setY(at.y + 0.3), 1.4);
    mt.vfx.shockwave(at.clone().setY(at.y + 0.06), STEEL, 6, 0.35);
    mt.audio.play('stomp', { pos: at });
    mt.audio.play('clack', { pos: at, pitch: 0.6 });
  },
});

// ---------------------------------------------------------------------------
/** Ultimate: seize everyone nearby, crush them together overhead, then hammer them down. */
const U = C.ultimate;
const magnetarCrush: MoveDef = {
  id: 'magnetarCrush',
  name: U.name,
  type: 'BEAM',
  desc: U.desc,
  anim: 'castUp',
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
  ai: { min: 0, max: U.range * 0.8, kind: 'area' },
  onStart(f) {
    const mt = f.match;
    mt.audio.play('ultimate', { pos: f.pos });
    mt.hud.ultimateBanner(f, U.name);
    mt.vfx.vortex(f.pos.clone().setY(f.groundY), 6, 4, FIELD, U.startup / 60, 1.6, 0xffffff);
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const victims = f.enemies().filter((e) => !e.hidden && e.invuln <= 0 && e.pos.distanceTo(f.pos) < U.range);
    m.data.victims = victims;
    m.data.point = f.pos.clone().add(f.forward(new THREE.Vector3()).multiplyScalar(2.2)).setY(Math.max(0, f.groundY) + 4.2);
    m.data.next = 0;
    mt.vfx.flash(f.chest(), 0xffffff, 8, 0.25);
    mt.audio.play('teleport', { pos: f.pos, pitch: 0.5 });
    mt.camRig.addTrauma(f.isPlayer ? 0.4 : 0.15);
  },
  onActive(f, m, dt) {
    const mt = f.match;
    const pt = m.data.point as THREE.Vector3;
    const t = m.t - m.startup;
    animSeg(m, 'castUp', 'active', t / m.active);
    for (const e of m.data.victims as Fighter[]) {
      if (!e.alive) continue;
      const d = _v.subVectors(pt, e.pos);
      const len = d.length();
      if (len > 0.3) e.setVel(d.multiplyScalar(Math.min(14, len * 7) / len));
      else e.setVel(_v.set(0, 0, 0));
      if (Math.random() < 0.5) fieldLines(mt.vfx, f.chest(), e.chest(), 2);
    }
    if (Math.random() < 0.8) mt.vfx.burst(pt, { count: 3, color: STEEL, color2: 0x6a7484, speed: [-5, -2], radius: 2.2, life: [0.2, 0.4], size: [0.08, 0.14], shape: 'tetra', additive: false, spin: 14 });
    if (t < (m.data.next as number)) return;
    m.data.next = t + 0.2;
    for (const e of m.data.victims as Fighter[]) {
      if (!e.alive || e.pos.distanceTo(pt) > 4) continue;
      mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'BEAM', damage: U.damage, knockback: 0, lift: 0, hitstun: 0.4, silent: true, unblockable: true, noCounter: true, armorPierce: true, noReaction: true }), pt);
      sparks(mt.vfx, e.chest(), 0.4);
    }
    mt.audio.play('clack', { pos: pt, vol: 0.5, pitch: rand(0.8, 1.2) });
  },
  onEndlagStart(f, m) {
    const mt = f.match;
    const pt = m.data.point as THREE.Vector3;
    sparks(mt.vfx, pt, 2.4);
    mt.vfx.blastSphere(pt, FIELD, 3, 0.3);
    mt.vfx.light(pt, FIELD, 180, 0.5);
    mt.audio.play('bigExplosion', { pos: pt, vol: 0.9 });
    mt.camRig.addTrauma(f.isPlayer ? 0.7 : 0.3);
    for (const e of m.data.victims as Fighter[]) {
      if (!e.alive) continue;
      mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'BEAM', damage: U.finalDamage, knockback: U.knockback, lift: -U.spikeSpeed, spike: true, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'cracked', statusTime: 5 }), pt.clone().setY(pt.y + 2));
    }
    mt.props.breakInRadius(pt.clone().setY(1), 4, 14);
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Lodestone Yank -> Railspike: ride the tether in, flip over them and spike them down. */
const lodestarDrop = acrobat('lodestarDrop', K.lodestarDrop, metal('cracked', 4), {
  anim: 'axeFlip',
  leap: [3, 7],
  dive: [27, 0],
  home: true,
  spike: true,
  single: true,
  landStop: true,
  ai: { min: 0, max: 9, kind: 'melee', weight: 1.4 },
  trail: (f) => f.match.vfx.burst(f.rig.worldPos('handR', _v), { count: 3, color: 0xffffff, color2: FIELD, speed: [0.5, 2], life: [0.15, 0.3], size: [0.04, 0.08], shape: 'spark' }),
  onHit: (f, t) => sparks(f.match.vfx, t.chest(), 1.2),
  onLand: (f) => {
    sparks(f.match.vfx, f.pos.clone().setY(f.groundY + 0.3), 1);
    f.match.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.06), STEEL, 4.5, 0.3);
  },
});

/** Scrap Cyclone -> Repulsor Pulse: blast the scrap outward and launch everyone. */
const shrapnelNova: MoveDef = {
  ...launcher('shrapnelNova', K.shrapnelNova, metal('cracked', 3), {
    anim: 'tornadoKick',
    radial: true,
    ai: { min: 0, max: 3.4, kind: 'melee', weight: 1.3 },
    trail: (f, m) => {
      const a = m.t * 18;
      for (let i = 0; i < 4; i++) f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a + i * 1.57) * 2, 0.2, Math.sin(a + i * 1.57) * 2)), { count: 1, color: STEEL, color2: 0x6a7484, speed: [3, 7], life: [0.2, 0.4], size: [0.08, 0.14], shape: 'tetra', additive: false, spin: 16 });
    },
  }),
  armor: true,
};

/** Railspike -> Lodestone Yank: magnetize to the nearest foe and rocket in shoulder-first. */
const recallStrike = rush('recallStrike', K.recallStrike, metal('cracked', 3), {
  anim: 'shoulder',
  trail: (f) => f.match.vfx.burst(f.chest(), { count: 2, color: 0xffffff, color2: FIELD, speed: [1, 3], life: [0.1, 0.25], size: [0.04, 0.07], shape: 'spark', stretch: 2 }),
  onHit: (f, t) => sparks(f.match.vfx, t.chest(), 1),
});

const COMBOS = linkCombos('ferra', [
  [lodestoneYank, railspike, lodestarDrop],
  [scrapCyclone, repulsorPulse, shrapnelNova],
  [railspike, lodestoneYank, recallStrike],
]);

// ---------------------------------------------------------------------------
export const FERRA: CharacterDef = {
  id: 'ferra',
  name: 'Ferra Calloway',
  title: 'The Lodestar',
  element: 'metal',
  playstyle: 'Grappler',
  blurb: 'A scrapyard brawler with a magnet gauntlet who drags foes in from across the arena, shreds them with orbiting steel and blasts away anyone who crowds her.',
  color: 0x9ab0c8,
  ratings: { power: 4, speed: 2, range: 4, defense: 4, difficulty: 3 },
  numbers: C,
  buildRig: buildFerraRig,
  m1: makeM1Moves(C, 'metal'),
  skills: [lodestoneYank, scrapCyclone, repulsorPulse, railspike],
  combos: COMBOS,
  ultimate: magnetarCrush,
  resource: CHARGE,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    armor: true,
    damageTakenMult: C.awakening.damageTakenMult,
  },
  onHitDealt(f, t) {
    // Iron Will: every hit drags nearby enemies a little closer.
    if (!f.awakened) return;
    for (const e of f.enemies()) {
      if (e === t || e.pos.distanceTo(f.pos) > 6) continue;
      const d = _v.subVectors(f.pos, e.pos).setY(0);
      const len = d.length();
      if (len > 1.5) e.nudge((d.x / len) * 0.35, 0, (d.z / len) * 0.35);
    }
  },
  onUpdate(f, dt) {
    const o = { count: 1, color: 0xffffff, color2: FIELD, speed: [0.2, 0.8] as [number, number], life: [0.12, 0.25] as [number, number], size: [0.03, 0.06] as [number, number], shape: 'spark' as const };
    emitFrom(f, 'handR', dt, f.awakened ? 18 : 4 + f.resFrac * 8, o);
    if (f.awakened) emitFrom(f, 'spine', dt, 10, { ...o, radius: 0.8 });
  },
  ai: { preferredRange: 3.2, style: 'tank' },
};
