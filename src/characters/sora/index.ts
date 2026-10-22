import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { meleeSweep, radialHit, spec } from '../../combat/actions';
import { crescent } from '../../combat/fxmesh';
import { distPointSegment, yawOf } from '../../core/math';
import { emitFrom, linkCombos } from '../shared';
import { acrobat, variant } from '../../combat/melee';
import { buildSoraRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { ActiveMove, MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.sora;
const X = C.combos;
const S = C.skills;
const TEAL = 0x3affd2;
const PALE = 0xb9ffff;
const _v = new THREE.Vector3();

function soundRings(vfx: VFX, p: THREE.Vector3, scale = 1, normal?: THREE.Vector3): void {
  vfx.shockwave(p, PALE, 1.6 * scale, 0.22, { normal, r0: 0.3 });
  vfx.shockwave(p, TEAL, 2.6 * scale, 0.32, { normal, r0: 0.5, opacity: 0.7 });
  vfx.burst(p, { count: Math.round(10 * scale), color: 0xffffff, color2: TEAL, speed: [3, 8 * scale], life: [0.12, 0.28], size: [0.04, 0.08], shape: 'spark', stretch: 2 });
}

// ---------------------------------------------------------------------------
// Tempo: a metronome ticks every 0.6 s. An ability started on the beat hits
// 25% harder and gets a second of cooldown back. The meter shows the beat.
// ---------------------------------------------------------------------------
const BEAT = 0.6;
const WINDOW = 0.13;
function beatPhase(f: Fighter): number {
  return (f.match.time % BEAT) / BEAT;
}
function onBeat(f: Fighter): boolean {
  if (f.awakened) return true;
  const ph = beatPhase(f) * BEAT;
  return ph < WINDOW || BEAT - ph < WINDOW;
}
/** Call at the start of every Sora ability. */
function takeBeat(f: Fighter, m: ActiveMove): void {
  if (!onBeat(f)) return;
  f.kit.beatUntil = f.match.time + m.startup + m.active + m.endlag + 0.2;
  if (m.slot) f.cooldowns.set(m.slot, Math.max(0, f.cooldown(m.slot) - 1));
  f.match.hud.popup('ON BEAT', f.pos, TEAL, 'small');
  soundRings(f.match.vfx, f.chest(), 0.5);
}
const TEMPO: ResourceDef = {
  name: 'Tempo',
  max: 1,
  color: TEAL,
  damageMult: (f) => (((f.kit.beatUntil as number) ?? 0) > f.match.time ? 1.25 : 1),
  label: (f) => (onBeat(f) ? 'Tempo · ON BEAT' : 'Tempo'),
  barColor: (f) => (onBeat(f) ? 0xffffff : TEAL),
  update(f) {
    // The bar fills toward each beat and resets on it.
    f.res = beatPhase(f);
    const tick = Math.floor(f.match.time / BEAT);
    if (tick !== f.kit.lastBeat) {
      f.kit.lastBeat = tick;
      if (f.isPlayer || f.awakened) f.match.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), TEAL, 1.6, 0.2, { opacity: 0.4 });
    }
  },
};

// ---------------------------------------------------------------------------
/** Wave push: a somersault kick that throws a widening crescent of sound. */
const SB = S.sonicSomersault;
const sonicSomersault: MoveDef = {
  id: 'sonicSomersault',
  name: SB.name,
  type: 'PROJECTILE',
  desc: SB.desc,
  anim: 'flipKick',
  startup: SB.startup,
  active: SB.active,
  endlag: SB.endlag,
  cooldown: SB.cooldown,
  damage: SB.damage,
  canAir: true,
  track: true,
  moveMult: 0.2,
  ai: { min: 1.5, max: 12, kind: 'ranged', weight: 1.2 },
  onStart(f, m) {
    takeBeat(f, m);
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(3);
    m.keepVy = true;
  },
  onActiveStart(f, m) {
    m.lunge = null;
    const mt = f.match;
    const fwd = f.forward(new THREE.Vector3());
    const mesh = crescent(TEAL, 1);
    mt.audio.play('whip', { pos: f.pos, pitch: 0.6, vol: 1.2 });
    soundRings(mt.vfx, f.chest().addScaledVector(fwd, 0.8), 0.8, fwd);
    mt.projectiles.spawn({
      owner: f,
      element: 'sound',
      pos: f.chest().addScaledVector(fwd, 1),
      vel: fwd.clone().multiplyScalar(SB.speed),
      radius: SB.radius,
      grow: SB.grow,
      life: SB.life,
      pierce: true,
      mesh,
      spec: (p) => spec(f, { name: SB.name, type: 'PROJECTILE', damage: SB.damage * (f.awakened ? 1.25 : 1), knockback: SB.knockback, lift: SB.lift, hitstun: 0.45, dir: p.vel.clone().normalize() }),
      onUpdate: (p) => {
        mesh.scale.setScalar(p.radius);
        if (Math.random() < 0.6) mt.vfx.burst(p.pos, { count: 2, color: 0xffffff, color2: TEAL, speed: [1, 3], life: [0.12, 0.25], size: [0.04, 0.08], shape: 'spark', radius: p.radius * 0.8 });
      },
      onHit: (p, t) => soundRings(mt.vfx, t.chest(), 0.6, p.vel.clone().normalize()),
    });
  },
};

/** Debuff: Silences everyone close by. */
const SS = S.silenceShriek;
const silenceShriek: MoveDef = {
  id: 'silenceShriek',
  name: SS.name,
  type: 'BEAM',
  desc: SS.desc,
  anim: 'castUp',
  startup: SS.startup,
  active: SS.active,
  endlag: SS.endlag,
  cooldown: SS.cooldown,
  damage: SS.damage,
  canAir: true,
  moveMult: 0,
  ai: { min: 0, max: SS.radius, kind: 'area', weight: 1.1 },
  onStart(f, m) {
    takeBeat(f, m);
  },
  onActiveStart(f) {
    const mt = f.match;
    const c = f.chest();
    for (let i = 0; i < 3; i++) mt.after(i * 0.06, () => soundRings(mt.vfx, f.chest(), 1 + i * 0.6));
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), PALE, SS.radius * 2, 0.4);
    mt.vfx.ripple(c, 0.5, 0.4);
    mt.audio.play('counterStance', { pos: f.pos, pitch: 2, vol: 1.2 });
    radialHit(f, f.pos, SS.radius, spec(f, { name: SS.name, type: 'BEAM', damage: SS.damage * (f.awakened ? 1.25 : 1), knockback: 3, hitstun: 0.35, status: 'silenced', statusTime: SS.silenceTime }), { height: 3 });
  },
};

/** Guard and armor breaker. */
const RS = S.resonantStrike;
const resonantStrike: MoveDef = {
  id: 'resonantStrike',
  name: RS.name,
  type: 'STRIKE',
  desc: RS.desc,
  anim: 'palm',
  startup: RS.startup,
  active: RS.active,
  endlag: RS.endlag,
  cooldown: RS.cooldown,
  damage: RS.damage,
  canAir: true,
  track: true,
  moveMult: 0.1,
  ai: { min: 0, max: 2.8, kind: 'melee', weight: 1.1 },
  onStart(f, m) {
    takeBeat(f, m);
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(5);
    m.keepVy = true;
    f.match.audio.play('charge', { pos: f.pos, element: 'sound', vol: 0.5 });
  },
  onActive(f, m) {
    if (m.connected) return;
    const fwd = f.forward(new THREE.Vector3());
    const hits = meleeSweep(f, m, { range: RS.range, arc: 100, height: 2.3, max: 1, spec: spec(f, { name: RS.name, type: 'STRIKE', damage: RS.damage * (f.awakened ? 1.25 : 1), knockback: RS.knockback, lift: RS.lift, heavy: true, guardBreak: true, breakArmor: true, hitstun: 0.6, dir: fwd }) });
    for (const h of hits) {
      soundRings(f.match.vfx, h.chest(), 1.2, fwd);
      f.match.vfx.ripple(h.chest(), 0.4, 0.35);
    }
    m.connected = m.connected || hits.length > 0;
  },
  onEndlagStart(_f, m) {
    m.lunge = null;
  },
};

/** Hit-and-run dash; the boom goes off along the path a moment later. */
const DD = S.dopplerDash;
const dopplerDash: MoveDef = {
  id: 'dopplerDash',
  name: DD.name,
  type: 'RUSH',
  desc: DD.desc,
  anim: 'airDash',
  startup: DD.startup,
  active: DD.active,
  endlag: DD.endlag,
  cooldown: DD.cooldown,
  damage: DD.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 2, max: 10, kind: 'melee', weight: 1.1 },
  onStart(f, m) {
    takeBeat(f, m);
  },
  onActiveStart(f, m) {
    const dir = f.forward(new THREE.Vector3());
    m.data.from = f.pos.clone();
    m.data.dir = dir;
    m.lunge = dir.clone().multiplyScalar(DD.speed);
    m.keepVy = !f.grounded ? false : true;
    f.invuln = Math.max(f.invuln, m.active);
    f.match.vfx.shockwave(f.chest(), PALE, 2.4, 0.25, { normal: dir });
    f.match.audio.play('dash', { pos: f.pos, pitch: 1.4 });
  },
  onActive(f, m) {
    const dir = m.data.dir as THREE.Vector3;
    f.match.vfx.burst(f.chest(), { count: 3, color: 0xffffff, color2: TEAL, speed: [1, 3], dir: dir.clone().negate(), spread: 0.25, life: [0.2, 0.4], size: [0.06, 0.12], shape: 'spark', stretch: 3 });
  },
  onEndlagStart(f, m) {
    const mt = f.match;
    const from = m.data.from as THREE.Vector3;
    const to = f.pos.clone();
    const dir = m.data.dir as THREE.Vector3;
    m.lunge = null;
    f.body.setLinvel({ x: dir.x * 3, y: Math.min(0, f.vel.y), z: dir.z * 3 }, true);
    // The delayed sonic boom along the path.
    mt.after(DD.delay, () => {
      const n = 6;
      for (let i = 0; i <= n; i++) soundRings(mt.vfx, from.clone().lerp(to, i / n), 0.9, dir);
      mt.vfx.ripple(from.clone().lerp(to, 0.5), 0.6, 0.4);
      mt.audio.play('bigExplosion', { pos: to, vol: 0.6, pitch: 1.5 });
      mt.camRig.addTrauma(f.isPlayer ? 0.3 : 0.1);
      for (const e of f.enemies()) {
        if (distPointSegment(_v.copy(e.pos).setY(from.y), from, to) > DD.width + 0.45) continue;
        mt.combat.applyHit(f, e, spec(f, { name: DD.name, type: 'RUSH', damage: DD.damage * (f.awakened ? 1.25 : 1), knockback: 4, lift: DD.lift, ragdoll: true, heavy: true }), e.pos.clone().setY(e.pos.y - 1));
      }
    });
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
/** Doppler Dash -> Resonant Strike: a handspring into a guard-shattering double kick. */
const sonicRebound = acrobat('sonicRebound', X.sonicRebound, { element: 'sound', fx: (f, at, power) => soundRings(f.match.vfx, at, 0.5 + power * 0.5) }, {
  anim: 'handspring',
  leap: [-6, 5],
  dive: [18, -1],
  single: true,
  ai: { min: 0, max: 3.5, kind: 'melee', weight: 1.3 },
  trail: (f) => f.match.vfx.burst(f.rig.worldPos('footR', _v), { count: 2, color: 0xffffff, color2: TEAL, speed: [0.3, 1.2], life: [0.15, 0.3], size: [0.05, 0.09], shape: 'spark' }),
  onHit: (f, t) => {
    soundRings(f.match.vfx, t.chest(), 1.3, f.forward(new THREE.Vector3()));
    f.match.vfx.ripple(t.chest(), 0.5, 0.35);
  },
});

/** Resonant Strike -> Silence Shriek: a harder shriek that also staggers. */
const feedbackShriek = variant(silenceShriek, {
  id: 'feedbackShriek',
  name: X.feedbackShriek.name,
  desc: X.feedbackShriek.desc,
  power: 1.4,
  startup: X.feedbackShriek.startup,
  onHitTarget: (_f, t) => {
    if (t.alive && t.state !== 'ragdoll') t.stun('shock', X.feedbackShriek.stagger);
  },
});

/** Sonic Somersault -> Doppler Dash: a faster dash that bursts where it stops. */
const MC = X.machChase;
const machChase = variant(dopplerDash, {
  id: 'machChase',
  name: MC.name,
  desc: MC.desc,
  anim: 'corkscrew',
  startup: MC.startup,
  active: MC.active,
  onActiveStart: (_f, m) => m.lunge?.multiplyScalar(1.4),
  onEndlagStart: (f) => {
    const mt = f.match;
    soundRings(mt.vfx, f.chest(), 1.4);
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), PALE, MC.burstRadius * 2, 0.35);
    mt.audio.play('sonicBoom', { pos: f.pos, vol: 0.9 });
    radialHit(f, f.pos, MC.burstRadius, spec(f, { name: MC.name, type: 'RUSH', damage: MC.burstDamage * (f.awakened ? 1.25 : 1), knockback: 6, lift: MC.burstLift, ragdoll: true, heavy: true }));
  },
});

const COMBOS = linkCombos('sora', [
  [dopplerDash, resonantStrike, sonicRebound],
  [resonantStrike, silenceShriek, feedbackShriek],
  [sonicSomersault, dopplerDash, machChase],
]);

// ---------------------------------------------------------------------------
// Crescendo: four swelling pulses; each Silences, the last launches.
const U = C.ultimate;
const crescendo: MoveDef = {
  id: 'crescendo',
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
  ai: { min: 0, max: U.radius * 0.8, kind: 'area' },
  onStart(f, m) {
    m.data.n = 0;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onActive(f, m) {
    const mt = f.match;
    const n = m.data.n as number;
    const k = (m.t - m.startup) / m.active;
    if (n >= U.pulses || k < n / U.pulses) return;
    m.data.n = n + 1;
    const last = n + 1 === U.pulses;
    const r = U.radius * (0.45 + 0.55 * ((n + 1) / U.pulses));
    const g = f.pos.clone().setY(f.groundY + 0.05);
    soundRings(mt.vfx, f.chest(), 1.5 + n * 0.6);
    mt.vfx.shockwave(g, TEAL, r * 2, 0.4);
    mt.vfx.blastSphere(f.chest(), last ? 0xffffff : TEAL, r, 0.3);
    mt.vfx.ripple(f.chest(), last ? 1.3 : 0.5, 0.5);
    mt.audio.play(last ? 'bigExplosion' : 'counterStance', { pos: f.pos, pitch: last ? 1.2 : 1 + n * 0.3, vol: 1 + n * 0.2 });
    mt.camRig.addTrauma(f.isPlayer ? 0.2 + n * 0.15 : 0.1);
    const hitSet = new Set<Fighter>();
    radialHit(f, f.pos, r, spec(f, { name: U.name, type: 'BEAM', damage: last ? U.finalDamage : U.damage, knockback: last ? 18 : 4, lift: last ? U.lift : 2, ragdoll: last, heavy: last, hitstun: 0.5, unblockable: true, noCounter: true, armorPierce: true, status: 'silenced', statusTime: 3 }), { height: 4, hitSet });
  },
};

// ---------------------------------------------------------------------------
export const SORA: CharacterDef = {
  id: 'sora',
  name: 'Sora Vance',
  title: 'The Resonant',
  element: 'sound',
  playstyle: 'Disruptor',
  blurb: 'A rhythm fighter who plays on the beat: sound waves shove enemies away, shrieks Silence their abilities and tuned palms shatter guards and armor.',
  color: TEAL,
  ratings: { power: 3, speed: 3, range: 5, defense: 2, difficulty: 4 },
  numbers: C,
  buildRig: buildSoraRig,
  m1: makeM1Moves(C, 'sound'),
  skills: [sonicSomersault, silenceShriek, resonantStrike, dopplerDash],
  combos: COMBOS,
  ultimate: crescendo,
  resource: TEMPO,
  awakening: { name: C.awakening.name, desc: C.awakening.desc },
  onUpdate(f, dt) {
    emitFrom(f, 'neck', dt, f.awakened ? 14 : 3, { count: 1, color: 0xffffff, color2: TEAL, speed: [0.4, 1], up: 1, life: [0.3, 0.5], size: [0.04, 0.07], shape: 'spark' });
    void yawOf;
  },
  ai: { preferredRange: 5, style: 'control' },
};
