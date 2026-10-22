import * as THREE from 'three';
import { CHARACTERS, GLOBAL as G } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { radialHit, spec } from '../../combat/actions';
import { acrobat, launcher, flurry, slam, animSeg, type Flavor } from '../../combat/melee';
import { dampAngle } from '../../core/math';
import { emitFrom, linkCombos } from '../shared';
import { buildVestaRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.vesta;
const S = C.skills;
const K = C.combos;
const _v = new THREE.Vector3();

function fireBurst(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(18 * scale), color: 0xffd04a, color2: 0xff3000, speed: [3 * scale, 9 * scale], up: 2, life: [0.3, 0.6], size: [0.25 * scale, 0.45 * scale], sizeEnd: 0.2, shape: 'puff', drag: 3 });
  vfx.burst(p, { count: Math.round(14 * scale), color: 0xfff0a0, color2: 0xff5a1f, speed: [6, 14 * scale], life: [0.2, 0.4], size: [0.06, 0.12], shape: 'spark' });
  vfx.burst(p, { count: Math.round(8 * scale), color: 0x3a3030, color2: 0x1a1414, speed: [1, 3], up: 3, life: [0.6, 1.0], size: [0.25, 0.4], sizeEnd: 0.4, shape: 'puff', additive: false, drag: 2 });
}

const fire = (status?: Flavor['status'], statusTime?: number): Flavor => ({
  element: 'fire',
  status,
  statusTime,
  fx: (f, at, power) => fireBurst(f.match.vfx, at, 0.4 + power * 0.6),
});

/** Flames streaming off the fists while an ability is out. */
function fistFlames(f: Fighter): void {
  const o = { count: 2, color: 0xffd04a, color2: 0xff3000, speed: [0.5, 2] as [number, number], up: 1.5, life: [0.2, 0.4] as [number, number], size: [0.18, 0.3] as [number, number], sizeEnd: 0.1, shape: 'puff' as const };
  f.match.vfx.burst(f.rig.worldPos('handR', _v), o);
  f.match.vfx.burst(f.rig.worldPos('handL', _v), o);
}

// ---------------------------------------------------------------------------
// Heat: builds with every hit and drains when she backs off. At 100 she
// Overheats for a few seconds: her burns tick twice as fast, she hits harder
// and her cooldowns spin faster. Then the meter empties.
// ---------------------------------------------------------------------------
const OVERHEAT = 5;
const overheated = (f: Fighter) => ((f.kit.overheat as number) ?? 0) > 0;

const HEAT: ResourceDef = {
  name: 'Heat',
  max: 100,
  color: 0xff7a1a,
  onHit: 4,
  onAbilityHit: 6,
  regen: -9,
  delay: 2.5,
  cooldownRate: (f) => (overheated(f) ? 1.2 : 1),
  damageMult: (f) => (overheated(f) ? 1.06 : 1),
  burnTickRate: (f) => (overheated(f) ? 2 : 1),
  label: (f) => (overheated(f) ? `Overheat ${Math.ceil(f.kit.overheat as number)}s` : `Heat ${Math.floor(f.res)}`),
  barColor: (f) => (overheated(f) ? 0xfff0b0 : 0xff7a1a),
  onFull(f) {
    if (overheated(f)) return;
    f.kit.overheat = OVERHEAT;
    const mt = f.match;
    mt.hud.popup('OVERHEAT!', f.pos, 0xffd04a, 'big');
    mt.audio.play('fireWhoosh', { pos: f.pos, pitch: 0.8 });
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), 0xffb030, 4, 0.4);
    fireBurst(mt.vfx, f.chest(), 1.2);
  },
  update(f, dt) {
    const t = (f.kit.overheat as number) ?? 0;
    if (t <= 0) return;
    const left = t - dt;
    f.kit.overheat = Math.max(0, left);
    f.res = left > 0 ? (100 * left) / OVERHEAT : 0;
    if (Math.random() < dt * 30) fireBurst(f.match.vfx, f.pos.clone().setY(f.pos.y - 0.4), 0.18);
  },
  reset(f) {
    f.kit.overheat = 0;
  },
};

// ---------------------------------------------------------------------------
/** Front flip onto the target, heel first. Refunds half its cooldown when the target was already Burning. */
const meteorHeel = slam('meteorHeel', S.meteorHeel, fire('burn', S.meteorHeel.burnTime), {
  anim: 'axeFlip',
  leapHeight: 3.2,
  trail: (f) => {
    f.match.vfx.burst(f.rig.worldPos('footR', _v), { count: 2, color: 0xffd04a, color2: 0xff3000, speed: [0.5, 2], life: [0.2, 0.4], size: [0.25, 0.4], sizeEnd: 0.1, shape: 'puff' });
  },
  onImpact: (f, at) => {
    const mt = f.match;
    fireBurst(mt.vfx, at.clone().setY(at.y + 0.4), 1.1);
    mt.vfx.blastSphere(at.clone().setY(at.y + 0.6), 0xff6a1a, 2.2, 0.3);
    mt.audio.play('fireWhoosh', { pos: at });
  },
  onHit: (f, t, m) => {
    // The heel adds one stack, so two or more means the target was already on fire.
    if (t.statusStacks('burn') < 2 || !m.slot) return;
    f.cooldowns.set(m.slot, f.cooldown(m.slot) * (1 - S.meteorHeel.refund));
    f.match.hud.popup('REIGNITE', f.pos, 0xffd04a, 'small');
  },
});

/** Reversal: invulnerable through startup and the hit itself. */
const risingFlame: MoveDef = {
  ...launcher('risingFlame', S.risingFlame, fire('burn', S.risingFlame.burnTime), {
    anim: 'moonsault',
    ai: { min: 0, max: 3, kind: 'melee', weight: 1.2 },
    trail: (f) => {
      fistFlames(f);
      f.match.vfx.burst(f.pos.clone().setY(f.pos.y - 0.5), { count: 2, color: 0xffd04a, color2: 0xff3000, speed: [1, 3], up: 6, life: [0.2, 0.4], size: [0.25, 0.4], shape: 'puff' });
    },
  }),
  invuln: true,
};

/** Cash in every Burn stack on the target at once (or light them up if they weren't burning). */
function detonate(f: Fighter, t: Fighter, per: number, name: string): void {
  const mt = f.match;
  const stacks = t.statusStacks('burn');
  if (stacks <= 0) {
    t.addStatus('burn', G.status.burn.duration, f, 2);
    return;
  }
  t.removeStatus('burn');
  mt.combat.dot(t, per * stacks * f.damageMult(), f, name);
  const c = t.chest();
  fireBurst(mt.vfx, c, 0.8 + stacks * 0.5);
  mt.vfx.blastSphere(c, 0xff6a1a, 1.4 + stacks * 0.5, 0.3);
  mt.vfx.flash(c, 0xfff0a0, 3 + stacks, 0.18);
  mt.audio.play('explosion', { pos: c, vol: 0.6 + stacks * 0.15 });
  mt.hud.popup(`DETONATE x${stacks}`, t.pos, 0xffb030, stacks >= 3 ? 'big' : 'small');
}

/** Burn detonator: the finisher cashes in every Burn stack at once. */
const blazeBarrage = flurry('blazeBarrage', S.blazeBarrage, fire(), {
  anims: ['jabL', 'jabR'],
  finisherAnim: 'butterflyKick',
  trail: (f) => fistFlames(f),
  onHit: (f, t) => detonate(f, t, S.blazeBarrage.detonate, 'Blaze Barrage'),
});

/** Rolling pressure: a steerable burning cartwheel that hits repeatedly. */
const W = S.flameWheel;
const flameWheel: MoveDef = {
  id: 'flameWheel',
  name: W.name,
  type: 'RUSH',
  desc: W.desc,
  anim: 'cartwheelKick',
  startup: W.startup,
  active: W.active,
  endlag: W.endlag,
  cooldown: W.cooldown,
  damage: W.damage,
  canAir: false,
  track: true,
  moveMult: 0,
  ai: { min: 0, max: 8, kind: 'melee', weight: 1.1, needsGround: true },
  onStart(f) {
    f.match.audio.play('charge', { pos: f.pos, element: 'fire', vol: 0.6 });
  },
  onActiveStart(f, m) {
    m.data.next = 0;
    f.match.audio.play('fireWhoosh', { pos: f.pos });
  },
  onActive(f, m, dt) {
    const mt = f.match;
    const t = m.t - m.startup;
    // Steer with the aim (bots aim at their target).
    f.facing = dampAngle(f.facing, f.intent.aimYaw, 3.2, dt);
    const fwd = f.forward(_v);
    m.lunge = fwd.clone().multiplyScalar(W.speed * (f.awakened ? 1.2 : 1));
    m.keepVy = true;
    animSeg(m, 'cartwheelKick', 'active', (t * 2.4) % 1);
    // A ring of flame around the wheel.
    const a = t * 18;
    for (const s of [0, Math.PI]) {
      const p = f.pos.clone().add(new THREE.Vector3(Math.cos(a + s) * fwd.z * 0.9, 0.2 + Math.sin(a + s) * 0.9, -Math.cos(a + s) * fwd.x * 0.9));
      mt.vfx.burst(p, { count: 2, color: 0xffd04a, color2: 0xff3000, speed: [0.5, 1.5], life: [0.25, 0.45], size: [0.25, 0.42], sizeEnd: 0.1, shape: 'puff' });
    }
    mt.vfx.burst(f.pos.clone().setY(f.groundY + 0.1), { count: 1, color: 0xff8a2a, color2: 0x3a1a10, speed: [0.2, 0.6], life: [0.5, 0.9], size: [0.3, 0.45], shape: 'puff', additive: true, flat: true });
    if (t < (m.data.next as number)) return;
    m.data.next = t + W.hitInterval;
    m.hitSet.clear();
    const hits = radialHit(f, f.pos, W.radius, spec(f, { name: W.name, type: 'RUSH', damage: W.damage * (f.awakened ? 1.25 : 1), knockback: 2, lift: 2.5, hitstun: 0.36, hitstop: 0.02, status: 'burn', silent: true, dir: fwd.clone() }), { hitSet: m.hitSet });
    for (const h of hits) {
      m.connected = true;
      // Carry them along in front of the wheel.
      const want = fwd.clone().multiplyScalar(1.3).add(f.pos);
      h.nudge((want.x - h.pos.x) * 0.4, 0, (want.z - h.pos.z) * 0.4);
      fireBurst(mt.vfx, h.chest(), 0.25);
    }
    if (hits.length) mt.audio.play('hit', { pos: f.pos, element: 'fire', vol: 0.5 });
  },
  onEndlagStart(f, m) {
    m.lunge = null;
    const mt = f.match;
    const c = f.chest();
    fireBurst(mt.vfx, c, 1.3);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), 0xffb030, W.radius * 2.4, 0.35);
    mt.audio.play('explosion', { pos: c, vol: 0.7 });
    m.hitSet.clear();
    radialHit(f, f.pos, W.radius + 0.7, spec(f, { name: W.name, type: 'RUSH', damage: W.finisherDamage * (f.awakened ? 1.25 : 1), knockback: W.knockback, lift: W.lift, ragdoll: true, heavy: true, status: 'burn' }), { hitSet: m.hitSet });
  },
};

// ---------------------------------------------------------------------------
const U = C.ultimate;
const supernova: MoveDef = {
  id: 'supernova',
  name: U.name,
  type: 'STRIKE',
  desc: U.desc,
  anim: 'awaken',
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
  ai: { min: 0, max: U.radius * 0.8, kind: 'area' },
  onStart(f, m) {
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
    m.lunge = new THREE.Vector3(0, 3, 0);
    m.keepVy = false;
    f.match.vfx.vortex(f.pos.clone().setY(f.groundY), 4.5, 4, 0xff6a1a, m.startup, -1.4, 0xffd04a);
  },
  onUpdate(f, m) {
    if (m.phase !== 'startup') return;
    animSeg(m, 'awaken', 'startup', m.t / m.startup);
    // Heat rushes inward.
    f.match.vfx.burst(f.chest(), { count: 4, color: 0xfff0a0, color2: 0xff3000, speed: [-9, -5], radius: 5, life: [0.35, 0.5], size: [0.08, 0.16], shape: 'spark', stretch: 3 });
  },
  onActiveStart(f, m) {
    m.lunge = new THREE.Vector3(0, 0, 0);
    const mt = f.match;
    const c = f.chest();
    mt.vfx.flash(c, 0xffffff, 14, 0.35);
    mt.vfx.blastSphere(c, 0xff6a1a, U.radius, m.active + 0.1);
    mt.vfx.blastSphere(c, 0xfff0a0, U.radius * 0.55, m.active);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), 0xffd04a, U.radius * 1.8, 0.7);
    mt.vfx.shockwave(c, 0xff3000, U.radius * 1.2, 0.5, { normal: new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.facing) });
    mt.vfx.light(c, 0xff6a1a, 200, 0.8);
    mt.vfx.ripple(c, 1.3, 0.9);
    fireBurst(mt.vfx, c, 3.2);
    mt.audio.play('bigExplosion', { pos: c });
    mt.camRig.addTrauma(f.isPlayer ? 0.9 : 0.4);
    mt.props.breakInRadius(c, U.radius * 0.7, 16);
    // Instant Overheat.
    f.kit.overheat = 0;
    f.res = 0;
    f.gainRes(100);
  },
  onActive(f, m) {
    const k = Math.min(1, (m.t - m.startup) / m.active);
    const r = 1.5 + (U.radius - 1.5) * k;
    radialHit(f, f.pos, r, spec(f, { name: U.name, type: 'STRIKE', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, heavy: true, armorPierce: true, noCounter: true, unblockable: true, status: 'burn', stacks: 3 }), { hitSet: m.hitSet, height: 4.5 });
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Rising Flame -> Meteor Heel: flip over the juggled target and spike them down. */
const phoenixDrop = acrobat('phoenixDrop', K.phoenixDrop, fire('burn', 4), {
  anim: 'axeFlip',
  leap: [2, 7],
  dive: [27, 0],
  home: true,
  spike: true,
  single: true,
  landStop: true,
  ai: { min: 0, max: 9, kind: 'melee', weight: 1.4 },
  trail: (f) => {
    fistFlames(f);
    f.match.vfx.burst(f.rig.worldPos('footR', _v), { count: 3, color: 0xffd04a, color2: 0xff3000, speed: [0.5, 2], life: [0.2, 0.4], size: [0.3, 0.5], sizeEnd: 0.1, shape: 'puff' });
  },
  onHit: (f, t) => {
    t.addStatus('burn', G.status.burn.duration, f, 2);
    fireBurst(f.match.vfx, t.chest(), 1.2);
  },
  onLand: (f) => fireBurst(f.match.vfx, f.pos.clone().setY(f.groundY + 0.3), 0.9),
});

/** Flame Wheel -> Blaze Barrage: a whirling kick storm that detonates Burn at the end. */
const infernoRave = acrobat('infernoRave', K.infernoRave, fire(), {
  anim: 'raveL',
  anims: ['raveL', 'raveR'],
  every: 0.06,
  radial: true,
  ai: { min: 0, max: 3, kind: 'melee', weight: 1.3 },
  trail: (f, m) => {
    const a = m.t * 22;
    f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.3, 0.1, Math.sin(a) * 1.3)), { count: 2, color: 0xffd04a, color2: 0xff3000, speed: [0.5, 1.5], life: [0.25, 0.45], size: [0.25, 0.42], sizeEnd: 0.1, shape: 'puff' });
  },
  onHit: (f, t) => detonate(f, t, K.infernoRave.detonate, 'Inferno Rave'),
});

/** Meteor Heel -> Rising Flame: a rising fire corkscrew that launches everyone around. */
const solarFlare: MoveDef = {
  ...launcher('solarFlare', K.solarFlare, fire('burn', K.solarFlare.burnTime), {
    anim: 'tornadoKick',
    radial: true,
    ai: { min: 0, max: 3.2, kind: 'melee', weight: 1.3 },
    trail: (f, m) => {
      const a = m.t * 20;
      for (const k of [0, Math.PI]) f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a + k) * 1.2, (m.t % 0.25) * 6 - 0.6, Math.sin(a + k) * 1.2)), { count: 2, color: 0xffd04a, color2: 0xff3000, speed: [0.5, 1.5], up: 5, life: [0.25, 0.45], size: [0.3, 0.45], sizeEnd: 0.1, shape: 'puff' });
    },
  }),
  invuln: true,
};

const COMBOS = linkCombos('vesta', [
  [risingFlame, meteorHeel, phoenixDrop],
  [flameWheel, blazeBarrage, infernoRave],
  [meteorHeel, risingFlame, solarFlare],
]);

// ---------------------------------------------------------------------------
export const VESTA: CharacterDef = {
  id: 'vesta',
  name: 'Vesta Ashgrove',
  title: 'The Kindler',
  element: 'fire',
  playstyle: 'Rushdown',
  blurb: 'A relentless brawler who stacks Burn at point-blank range, cashes it in with Blaze Barrage and rides her Heat into Overheat.',
  color: 0xff5a1f,
  ratings: { power: 4, speed: 4, range: 2, defense: 2, difficulty: 2 },
  numbers: C,
  buildRig: buildVestaRig,
  m1: makeM1Moves(C, 'fire'),
  skills: [meteorHeel, risingFlame, blazeBarrage, flameWheel],
  combos: COMBOS,
  ultimate: supernova,
  resource: HEAT,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
    burnOnHit: true,
  },
  onUpdate(f, dt) {
    const hot = f.awakened || overheated(f);
    const rate = hot ? 14 : 5;
    const o = { count: 1, color: 0xffa040, color2: 0xff3000, speed: [0.2, 0.6] as [number, number], up: 1.5, life: [0.3, 0.55] as [number, number], size: [0.05, 0.1] as [number, number], shape: 'cube' as const };
    emitFrom(f, 'handL', dt, rate, o);
    emitFrom(f, 'handR', dt, rate, o);
    emitFrom(f, 'neck', dt, hot ? 10 : 3, { ...o, up: 2.5 });
    if (f.awakened && Math.random() < dt * 20) fireBurst(f.match.vfx, f.pos.clone().setY(f.pos.y - 0.6), 0.15);
  },
  ai: { preferredRange: 2.2, style: 'rush' },
};
