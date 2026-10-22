// ============================================================================
// Melee ability archetypes. Every ability in the game is built from these:
//   rush      dash forward and hit the first enemy in the path
//   launcher  uppercut/knee/kick that sends the target airborne for an air combo
//   grab      seize an enemy (unblockable), then slam, throw or suplex them
//   flurry    multi-hit barrage that locks both fighters in place
//   slam      leap onto a target and land a single instant hit with knockback
//   counter   brief stance that punishes an incoming strike
// Hitboxes ride on the fighter and resolve on contact; nothing is left behind in
// the world when the animation ends. In the Ultimate state every archetype is
// upgraded (stronger, bigger, faster, extra effects).
// ============================================================================
import * as THREE from 'three';
import { meleeSweep, radialHit, spec, targetPoint } from './actions';
import { makeCounter } from './common';
import { ELEMENT_COLORS, impactFx } from '../render/vfx';
import { clamp, yawOf } from '../core/math';
import type { Fighter } from './fighter';
import type { ActiveMove, AiHint, ElementId, HitSpec, MoveDef, StatusId } from './types';
import type { AnimName } from '../render/anims';
import { GLOBAL, type MoveNumbers } from '../config/characters';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

type N = MoveNumbers & Record<string, number | string | unknown>;
const num = (n: N, k: string, d = 0): number => (typeof n[k] === 'number' ? (n[k] as number) : d);

/** Per-character flavor shared by every builder. */
export interface Flavor {
  element: ElementId;
  /** Extra element particles at a point (power 0..2). */
  fx?(f: Fighter, at: THREE.Vector3, power: number): void;
  /** Status applied by the ability's main hit. */
  status?: StatusId;
  statusTime?: number;
}

interface Common {
  anim?: AnimName;
  ai?: AiHint;
  /** Called when the main hit lands. */
  onHit?(f: Fighter, target: Fighter, m: ActiveMove): void;
  /** Extra per-frame visuals while the hitbox is out. */
  trail?(f: Fighter, m: ActiveMove, dt: number): void;
  canAir?: boolean;
  armor?: boolean;
}

/** Ultimate-state multipliers. */
const UP = { damage: 1.25, knockback: 1.2, lift: 1.15, speed: 1.2, radius: 1.35, hits: 1.4, window: 1.5 };
const up = (f: Fighter, k: keyof typeof UP) => (f.awakened ? UP[k] : 1);

function statusOf(fl: Flavor): Partial<HitSpec> {
  return fl.status ? { status: fl.status, statusTime: fl.statusTime } : {};
}

function burst(f: Fighter, at: THREE.Vector3, power: number, fl: Flavor, dir?: THREE.Vector3): void {
  const ec = ELEMENT_COLORS[fl.element];
  f.match.vfx.shockwave(at, ec.light, 1.6 + power * 1.4, 0.25, dir ? { normal: dir, r0: 0.3 } : {});
  fl.fx?.(f, at, power);
}

/** Ultimate upgrade shared by rushes and slams: an instant elemental shock around the impact. */
function ultShock(f: Fighter, at: THREE.Vector3, fl: Flavor, exclude: Fighter[]): void {
  if (!f.awakened) return;
  const ec = ELEMENT_COLORS[fl.element];
  f.match.vfx.blastSphere(at, ec.light, 2.6, 0.22);
  radialHit(f, at, 2.8, spec(f, { name: 'Ultimate Shock', type: 'STRIKE', damage: 4, knockback: 10, lift: 6, silent: true, noMeter: true }), { exclude });
}

/** Override the animation segment shown for a move (grab holds, finishers). */
export function animSeg(m: ActiveMove, anim: AnimName, phase: 'startup' | 'active' | 'endlag', progress: number): void {
  m.data.anim = anim;
  m.data.animPhase = phase;
  m.data.animProgress = clamp(progress, 0, 1);
}

// ---------------------------------------------------------------------------
export function rush(id: string, n: N, fl: Flavor, o: Common & { anim3d?: boolean } = {}): MoveDef {
  const speed = num(n, 'speed', num(n, 'dashSpeed', 24));
  const range = num(n, 'range', 1.9);
  return {
    id,
    name: n.name,
    type: 'RUSH',
    desc: n.desc,
    anim: o.anim ?? 'dashPunch',
    startup: n.startup,
    active: n.active,
    endlag: n.endlag,
    cooldown: n.cooldown,
    damage: n.damage,
    canAir: o.canAir ?? true,
    armor: o.armor,
    track: true,
    moveMult: 0,
    ai: o.ai ?? { min: 2, max: 13, kind: 'melee', weight: 1.3 },
    onStart(f, m) {
      m.data.target = f.match.combat.aimTarget(f, 16, 0.7);
      f.match.audio.play('charge', { pos: f.pos, element: fl.element, vol: 0.6 });
    },
    onActiveStart(f, m) {
      const t = m.data.target as Fighter | null;
      const dir = f.forward(new THREE.Vector3());
      if (t && t.alive) dir.subVectors(t.chest(), f.chest());
      if (f.grounded && !o.anim3d) dir.y = Math.max(0, Math.min(dir.y, 0.2 * dir.length()));
      dir.normalize();
      f.facing = yawOf(dir.x, dir.z);
      m.data.dir = dir;
      m.lunge = dir.clone().multiplyScalar(speed * up(f, 'speed'));
      m.keepVy = !(o.anim3d || !f.grounded);
      f.match.audio.play('dash', { pos: f.pos });
      burst(f, f.chest(), 0.3, fl, dir);
    },
    onActive(f, m, dt) {
      const dir = m.data.dir as THREE.Vector3;
      o.trail?.(f, m, dt);
      const ec = ELEMENT_COLORS[fl.element];
      f.match.vfx.burst(f.chest(), { count: 2, color: ec.light, color2: ec.main, speed: [1, 3], dir: dir.clone().negate(), spread: 0.35, life: [0.15, 0.3], size: [0.07, 0.13], shape: 'spark', stretch: 2 });
      if (m.connected) return;
      const hits = meleeSweep(f, m, {
        range: range * up(f, 'radius'),
        arc: 100,
        height: 2.4,
        max: 1,
        spec: spec(f, { name: n.name, type: 'RUSH', damage: n.damage * up(f, 'damage'), knockback: num(n, 'knockback', 10) * up(f, 'knockback'), lift: num(n, 'lift', 4), hitstun: num(n, 'hitstun', 0.5), heavy: true, dir, ...statusOf(fl) }),
      });
      if (hits.length) {
        m.t = Math.max(m.t, m.startup + m.active);
        m.lunge = dir.clone().multiplyScalar(3);
        burst(f, hits[0].chest(), 1, fl, dir);
        ultShock(f, hits[0].pos, fl, hits);
        o.onHit?.(f, hits[0], m);
      }
    },
    onEndlagStart(f, m) {
      const dir = (m.data.dir as THREE.Vector3) ?? f.forward(_v);
      m.lunge = null;
      f.body.setLinvel({ x: dir.x * 4, y: f.grounded ? 0 : Math.min(2, dir.y * 3), z: dir.z * 4 }, true);
    },
  };
}

// ---------------------------------------------------------------------------
export function launcher(id: string, n: N, fl: Flavor, o: Common & { radial?: boolean } = {}): MoveDef {
  const range = num(n, 'range', num(n, 'radius', 2.5));
  return {
    id,
    name: n.name,
    type: 'LAUNCHER',
    desc: n.desc,
    anim: o.anim ?? 'uppercut',
    startup: n.startup,
    active: n.active,
    endlag: n.endlag,
    cooldown: n.cooldown,
    damage: n.damage,
    canAir: o.canAir ?? true,
    track: true,
    moveMult: 0.1,
    ai: o.ai ?? { min: 0, max: 3, kind: 'melee', weight: 1.2 },
    onStart(f, m) {
      m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(5);
      m.keepVy = true;
      f.match.audio.play('swingHeavy', { pos: f.pos });
    },
    onActiveStart(f, m) {
      m.lunge = null;
      const ec = ELEMENT_COLORS[fl.element];
      f.match.vfx.burst(f.pos.clone().setY(f.groundY + 0.1), { count: 10, color: ec.light, color2: ec.main, speed: [2, 5], up: 6, life: [0.25, 0.5], size: [0.08, 0.14], shape: 'spark', radius: 0.6 });
    },
    onActive(f, m, dt) {
      o.trail?.(f, m, dt);
      if (m.connected) return;
      const s = spec(f, { name: n.name, type: 'LAUNCHER', damage: n.damage * up(f, 'damage'), knockback: num(n, 'knockback', 3), lift: num(n, 'lift', 17) * up(f, 'lift'), ragdoll: true, ragdollTime: 1.0, heavy: true, ...statusOf(fl) });
      const hits = o.radial ? radialHit(f, f.pos, range * up(f, 'radius'), s, { hitSet: m.hitSet }) : meleeSweep(f, m, { range: range * up(f, 'radius'), arc: 120, height: 2.4, spec: s });
      if (hits.length) {
        m.connected = true;
        for (const h of hits) burst(f, h.chest(), 0.9, fl, new THREE.Vector3(0, 1, 0));
        o.onHit?.(f, hits[0], m);
      }
      // Follow the target up for an air combo.
      const selfLift = num(n, 'selfLift', 0);
      if (selfLift > 0 && (hits.length || o.radial) && !m.data.lifted) {
        m.data.lifted = true;
        f.body.setLinvel({ x: f.vel.x * 0.3, y: selfLift * (f.awakened ? 1.1 : 1), z: f.vel.z * 0.3 }, true);
        f.airJumps = 0;
        f.airDashes = 0;
      }
    },
  };
}

// ---------------------------------------------------------------------------
export type GrabFinish = 'slam' | 'throw' | 'suplex';

export interface GrabOpts extends Common {
  finish: GrabFinish;
  finishAnim?: AnimName;
  /** Lunge speed while reaching. */
  reach?: number;
  /** Seconds the target is held before the finisher. */
  hold?: number;
  /** Called every frame while holding (visuals). */
  holding?(f: Fighter, target: Fighter, k: number, m: ActiveMove): void;
  /** Called at the finishing blow. */
  onFinish?(f: Fighter, target: Fighter, m: ActiveMove): void;
  /** Throw speed for 'throw'. */
  throwSpeed?: number;
  /** Cleanup when the grab ends early (escape, interrupt) or finishes. */
  onRelease?(f: Fighter, m: ActiveMove): void;
  /** Snatch tumbling (ragdolled) enemies too, this far above or below. */
  catchDowned?: number;
}

/** Hold point in front of (and above) the grabber. */
function holdPoint(f: Fighter, lift: number, fwd = 1.15, out = new THREE.Vector3()): THREE.Vector3 {
  return f.forward(out).multiplyScalar(fwd).add(f.pos).setY(f.pos.y + lift);
}

export function grab(id: string, n: N, fl: Flavor, o: GrabOpts): MoveDef {
  const range = num(n, 'range', 2.4);
  const hold = o.hold ?? 0.32;
  const finishT = 0.26;
  return {
    id,
    name: n.name,
    type: 'GRAB',
    desc: n.desc,
    anim: o.anim ?? 'grab',
    startup: n.startup,
    active: n.active,
    endlag: n.endlag,
    cooldown: n.cooldown,
    damage: n.damage,
    canAir: o.canAir ?? false,
    track: true,
    moveMult: 0,
    noCancel: true,
    ai: o.ai ?? { min: 0, max: Math.max(2.6, range), kind: 'melee', weight: 1.1 },
    onStart(f, m) {
      m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(o.reach ?? 6);
      m.keepVy = true;
      f.match.audio.play('swing', { pos: f.pos, pitch: 0.8 });
    },
    onActive(f, m) {
      if (m.data.held) return;
      const fwd = f.forward(_v);
      for (const e of f.enemies()) {
        if (e.state === 'dead' || e.invuln > 0) continue;
        _w.subVectors(e.pos, f.pos);
        if (Math.abs(_w.y) > (o.catchDowned ?? 2)) continue;
        _w.y = 0;
        const d = _w.length();
        if (d > range * up(f, 'radius') + 0.45) continue;
        if (d > 0.5 && _w.dot(fwd) / d < Math.cos(0.8)) continue;
        // Pull a tumbling enemy out of their ragdoll into the hold.
        if (e.state === 'ragdoll' && o.catchDowned) e.stun('grabbed', 0.1);
        const r = f.match.combat.applyHit(f, e, spec(f, { name: n.name, type: 'GRAB', armorPierce: true, damage: n.damage, hitstun: hold + finishT + 0.3, stunKind: 'grabbed', unblockable: true, noCounter: true, hitstop: 0.06 }), f.pos);
        if (r !== 'hit') continue;
        m.data.held = e;
        m.data.holdStart = m.t;
        m.connected = true;
        // Jump straight to the hold/finish part of the move.
        m.endlag = Math.max(m.endlag, hold + finishT + 0.22);
        m.t = m.startup + m.active;
        m.lunge = null;
        f.match.audio.play('hitHeavy', { pos: e.pos, element: fl.element });
        burst(f, e.chest(), 0.5, fl);
        break;
      }
    },
    onUpdate(f, m) {
      const e = m.data.held as Fighter | undefined;
      if (!e || m.phase !== 'endlag') return;
      const ht = m.t - m.startup - m.active;
      const stillHeld = e.alive && e.state === 'stun' && e.stunKind === 'grabbed';
      if (!stillHeld && !m.data.finished) {
        // Escaped (evasive) or knocked free.
        m.data.held = undefined;
        o.onRelease?.(f, m);
        return;
      }
      if (ht < hold) {
        const k = ht / hold;
        animSeg(m, o.anim ?? 'grab', 'endlag', 0.05);
        const lift = o.finish === 'slam' ? 0.2 + k * 1.6 : o.finish === 'suplex' ? 0.3 : 0.25;
        e.teleport(holdPoint(f, lift, o.finish === 'slam' ? 0.95 : 1.15, _w));
        e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        o.holding?.(f, e, k, m);
      } else if (!m.data.finished) {
        const k = (ht - hold) / finishT;
        const anim = o.finishAnim ?? (o.finish === 'throw' ? 'throw' : o.finish === 'suplex' ? 'suplex' : 'slamDown');
        animSeg(m, anim, k < 0.5 ? 'startup' : 'active', k < 0.5 ? k * 2 : (k - 0.5) * 2);
        if (k < 0.55) {
          const lift = o.finish === 'slam' ? 1.8 + k * 0.6 : o.finish === 'suplex' ? 0.4 + Math.sin(k * Math.PI) * 1.6 : 0.6;
          const back = o.finish === 'suplex' ? 1.15 - k * 3.2 : 1.1;
          e.teleport(holdPoint(f, lift, back, _w));
          e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        } else {
          m.data.finished = true;
          finishGrab(f, e, n, fl, o);
          o.onFinish?.(f, e, m);
        }
      } else {
        animSeg(m, o.finishAnim ?? (o.finish === 'throw' ? 'throw' : o.finish === 'suplex' ? 'suplex' : 'slamDown'), 'endlag', (ht - hold - finishT) / Math.max(0.05, m.endlag - hold - finishT));
      }
    },
    onCancel(f, m) {
      const e = m.data.held as Fighter | undefined;
      if (e && e.alive && e.state === 'stun' && e.stunKind === 'grabbed') e.stunTime = Math.min(e.stunTime, 0.1);
      o.onRelease?.(f, m);
    },
    onEnd(f, m) {
      o.onRelease?.(f, m);
    },
  };
}

function finishGrab(f: Fighter, e: Fighter, n: N, fl: Flavor, o: GrabOpts): void {
  const mt = f.match;
  const fwd = f.forward(new THREE.Vector3());
  const dmg = num(n, 'slamDamage', 9) * up(f, 'damage');
  const ec = ELEMENT_COLORS[fl.element];
  if (o.finish === 'throw') {
    const dir = fwd.clone();
    mt.combat.applyHit(f, e, spec(f, { name: n.name, type: 'GRAB', armorPierce: true, damage: dmg, knockback: (o.throwSpeed ?? 22) * up(f, 'knockback'), lift: 9, ragdoll: true, ragdollTime: 1.1, unblockable: true, noCounter: true, heavy: true, dir, ...statusOf(fl) }), f.pos);
    burst(f, e.chest(), 1.1, fl, dir);
    return;
  }
  // Slam / suplex: drive them into the ground with a bounce.
  const at = o.finish === 'suplex' ? f.pos.clone().addScaledVector(fwd, -1.3) : f.pos.clone().addScaledVector(fwd, 1.2);
  at.y = Math.max(f.groundY, 0) + 0.6;
  e.teleport(at);
  const g = at.clone().setY(Math.max(f.groundY, 0) + 0.05);
  mt.combat.applyHit(f, e, spec(f, { name: n.name, type: 'GRAB', armorPierce: true, damage: dmg, knockback: 4, lift: 9 * up(f, 'lift'), ragdoll: true, ragdollTime: 1.0, unblockable: true, noCounter: true, heavy: true, hitstop: 0.12, dir: o.finish === 'suplex' ? fwd.clone().negate() : fwd.clone(), ...statusOf(fl) }), f.pos);
  mt.vfx.shockwave(g, ec.light, 4.2, 0.4);
  mt.vfx.shockwave(g, 0xe8dcc8, 5.5, 0.5, { opacity: 0.5 });
  mt.vfx.burst(g, { count: 18, color: 0x9a8a78, color2: 0x6a5a48, speed: [4, 10], up: 6, gravity: 22, life: [0.4, 0.8], size: [0.12, 0.28], shape: 'tetra', additive: false });
  mt.audio.play('stomp', { pos: g });
  mt.props.breakInRadius(g.clone().setY(1), 2.2, 10);
  burst(f, g, 1.2, fl);
  if (f.awakened) {
    // Ultimate: bounce them back up for a second slam.
    mt.after(0.3, () => {
      if (!e.alive || e.state !== 'ragdoll') return;
      mt.combat.applyHit(f, e, spec(f, { name: n.name, type: 'GRAB', armorPierce: true, damage: dmg * 0.4, knockback: 10, lift: 12, ragdoll: true, unblockable: true, noCounter: true, silent: true }), f.pos);
      impactFx(mt.vfx, e.chest(), fl.element, true);
      mt.vfx.shockwave(e.pos.clone().setY(Math.max(e.groundY, 0) + 0.05), ec.light, 3.5, 0.3);
    });
  }
}

// ---------------------------------------------------------------------------
export interface FlurryOpts extends Common {
  anims?: [AnimName, AnimName];
  finisherAnim?: AnimName;
  /** Hit everyone around instead of in front (spinning flurries). */
  radial?: boolean;
  finisherStatus?: StatusId;
}

export function flurry(id: string, n: N, fl: Flavor, o: FlurryOpts = {}): MoveDef {
  const range = num(n, 'range', num(n, 'radius', 2.6));
  const interval = num(n, 'hitInterval', 0.06);
  const anims = o.anims ?? ['jabL', 'jabR'];
  return {
    id,
    name: n.name,
    type: 'FLURRY',
    desc: n.desc,
    anim: anims[0],
    startup: n.startup,
    active: n.active,
    endlag: n.endlag,
    cooldown: n.cooldown,
    damage: n.damage,
    canAir: o.canAir ?? true,
    track: true,
    moveMult: 0,
    ai: o.ai ?? { min: 0, max: 3, kind: 'melee', weight: 1.3 },
    onStart(f, m) {
      m.data.next = 0;
      m.data.count = 0;
      if (f.awakened) m.active *= UP.hits;
    },
    onActiveStart(f, m) {
      m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(3);
      f.trails.handL.emitting = f.trails.handR.emitting = true;
    },
    onActive(f, m, dt) {
      o.trail?.(f, m, dt);
      const t = m.t - m.startup;
      const locked = m.data.locked as Fighter | undefined;
      // Keep the locked target pinned in front.
      if (locked && locked.alive && locked.state === 'stun') {
        const want = f.forward(_w).multiplyScalar(1.35).add(f.pos);
        locked.nudge((want.x - locked.pos.x) * 0.35, 0, (want.z - locked.pos.z) * 0.35);
      }
      if (t < (m.data.next as number)) return;
      m.data.next = t + interval;
      const i = (m.data.count as number) + 1;
      m.data.count = i;
      m.data.anim = anims[i % 2];
      m.hitSet.clear();
      const fwd = f.forward(new THREE.Vector3());
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const p = f.chest().addScaledVector(fwd, o.radial ? 0 : 1.3).addScaledVector(right, (Math.random() - 0.5) * 1.2);
      p.y += (Math.random() - 0.5) * 0.6;
      const ec = ELEMENT_COLORS[fl.element];
      f.match.vfx.flash(p, i % 2 ? ec.light : 0xffffff, 1 + Math.random() * 0.4, 0.07);
      if (i % 2) f.match.audio.play('swing', { pos: f.pos, vol: 0.45, pitch: 1.3 });
      const s = spec(f, { name: n.name, type: 'FLURRY', damage: n.damage * up(f, 'damage'), knockback: 1.5, hitstun: 0.32, hitstop: 0.012, silent: true });
      const hits = o.radial ? radialHit(f, f.pos, range, s, { hitSet: m.hitSet }) : meleeSweep(f, m, { range, arc: 100, height: 2.2, spec: s });
      if (hits.length) {
        m.connected = true;
        if (!m.data.locked) m.data.locked = hits[0];
        if (i % 3 === 0) fl.fx?.(f, hits[0].chest(), 0.3);
      }
    },
    onEndlagStart(f, m) {
      m.lunge = null;
      m.data.anim = o.finisherAnim ?? 'hook';
      m.hitSet.clear();
      const s = spec(f, { name: n.name, type: 'FLURRY', damage: num(n, 'finisherDamage', 8) * up(f, 'damage'), knockback: num(n, 'knockback', 15) * up(f, 'knockback'), lift: num(n, 'lift', 8), ragdoll: true, heavy: true, hitstop: 0.11, ...statusOf(fl), ...(o.finisherStatus ? { status: o.finisherStatus } : {}) });
      const hits = o.radial ? radialHit(f, f.pos, range + 0.6, s) : meleeSweep(f, m, { range: range + 0.5, arc: 120, height: 2.4, spec: s });
      for (const h of hits) burst(f, h.chest(), 1.1, fl, f.forward(new THREE.Vector3()));
      if (hits.length) o.onHit?.(f, hits[0], m);
    },
  };
}

// ---------------------------------------------------------------------------
export interface SlamOpts extends Common {
  /** Extra hang height above the target point during the leap. */
  leapHeight?: number;
  /** Called at the moment of impact. */
  onImpact?(f: Fighter, at: THREE.Vector3): void;
}

export function slam(id: string, n: N, fl: Flavor, o: SlamOpts = {}): MoveDef {
  const range = num(n, 'range', 12);
  const radius = num(n, 'radius', 3);
  return {
    id,
    name: n.name,
    type: 'SLAM',
    desc: n.desc,
    anim: o.anim ?? 'axeKick',
    startup: n.startup,
    active: n.active,
    endlag: n.endlag,
    cooldown: n.cooldown,
    damage: n.damage,
    canAir: o.canAir ?? true,
    armor: o.armor,
    moveMult: 0,
    ai: o.ai ?? { min: 0, max: Math.min(12, range), kind: 'melee', weight: 1.1 },
    onStart(f, m) {
      const tp = targetPoint(f, range, Math.min(6, range));
      m.data.target = tp.pos;
      m.data.tf = tp.target;
      m.data.startY = f.pos.y;
      f.match.audio.play('jump', { pos: f.pos, pitch: 0.8 });
    },
    onUpdate(f, m) {
      if (m.phase !== 'startup') return;
      const target = m.data.target as THREE.Vector3;
      const tf = m.data.tf as Fighter | null;
      if (tf && tf.alive && tf.grounded) target.set(tf.pos.x, Math.max(0, tf.groundY), tf.pos.z);
      const wantY = Math.max(m.data.startY as number, target.y + 1) + (o.leapHeight ?? 4.5);
      const to = _v.subVectors(target, f.pos).setY(0);
      const k = 1 / Math.max(0.08, m.startup - m.t + 0.05);
      m.lunge = new THREE.Vector3(to.x * Math.min(k, 6), f.pos.y < wantY ? 18 : 0.5, to.z * Math.min(k, 6));
      m.keepVy = false;
    },
    onActiveStart(f, m) {
      const target = m.data.target as THREE.Vector3;
      const d = _v.set(target.x, target.y + 1.0, target.z).sub(f.pos);
      m.lunge = d.multiplyScalar(1 / Math.max(0.05, m.active));
      m.keepVy = false;
      f.match.audio.play('swingHeavy', { pos: f.pos });
    },
    onActive(f, m, dt) {
      o.trail?.(f, m, dt);
    },
    onEndlagStart(f, m) {
      const target = m.data.target as THREE.Vector3;
      m.lunge = null;
      f.teleport(new THREE.Vector3(target.x, target.y + 1.02, target.z));
      f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      const mt = f.match;
      const g = target.clone().setY(target.y + 0.08);
      const r = radius * up(f, 'radius');
      const ec = ELEMENT_COLORS[fl.element];
      mt.vfx.flash(g.clone().setY(g.y + 0.5), 0xffffff, 4 + r, 0.2);
      mt.vfx.shockwave(g, ec.light, r * 1.8, 0.4);
      mt.vfx.shockwave(g, 0xe8dcc8, r * 2.3, 0.55, { opacity: 0.55 });
      mt.vfx.burst(g, { count: 24, color: 0x9a8a78, color2: 0x6a5a48, speed: [5, 12], up: 7, gravity: 22, life: [0.4, 0.9], size: [0.12, 0.3], shape: 'tetra', additive: false });
      mt.vfx.light(g.clone().setY(g.y + 1), ec.main, 90, 0.35);
      mt.audio.play('stomp', { pos: g, vol: 1.2 });
      mt.camRig.addTrauma(f.isPlayer ? 0.55 : 0.2);
      mt.props.breakInRadius(g.clone().setY(1), r * 0.8, 12);
      fl.fx?.(f, g, 1.3);
      const hits = radialHit(f, target, r, spec(f, { name: n.name, type: 'SLAM', damage: n.damage * up(f, 'damage'), knockback: num(n, 'knockback', 10) * up(f, 'knockback'), lift: num(n, 'lift', 12), ragdoll: true, heavy: true, guardBreak: true, hitstop: 0.1, ...statusOf(fl) }), { height: 3.2 });
      o.onImpact?.(f, g);
      if (hits.length) o.onHit?.(f, hits[0], m);
    },
  };
}

// ---------------------------------------------------------------------------
/** Counter stance: the ultimate state widens the window. */
export function counter(id: string, n: N, fl: Flavor, onCounter: (f: Fighter, att: Fighter, s: HitSpec) => void): MoveDef {
  const def = makeCounter({ ...n, beats: [] } as never, fl.element, onCounter);
  const start = def.onStart;
  return {
    ...def,
    id,
    type: 'COUNTER',
    onStart(f, m) {
      if (f.awakened) m.active *= UP.window;
      start?.(f, m);
    },
  };
}

/** Spec for a counter's punishing blow. */
export function counterHit(f: Fighter, n: N, fl: Flavor, dir?: THREE.Vector3): HitSpec {
  return spec(f, { name: n.name, type: 'COUNTER', damage: n.damage * up(f, 'damage'), knockback: num(n, 'knockback', 14) * up(f, 'knockback'), lift: num(n, 'lift', 10), ragdoll: true, heavy: true, noCounter: true, unblockable: true, hitstop: 0.13, dir, ...statusOf(fl) });
}

/** A plain wide melee strike (whips, big swings). */
export function strike(id: string, n: N, fl: Flavor, o: Common & { arc?: number } = {}): MoveDef {
  return {
    id,
    name: n.name,
    type: 'STRIKE',
    desc: n.desc,
    anim: o.anim ?? 'whip',
    startup: n.startup,
    active: n.active,
    endlag: n.endlag,
    cooldown: n.cooldown,
    damage: n.damage,
    canAir: o.canAir ?? true,
    track: true,
    ai: o.ai ?? { min: 0, max: num(n, 'range', 3), kind: 'melee' },
    onStart(f, m) {
      m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(4);
      m.keepVy = true;
      f.match.audio.play('whip', { pos: f.pos });
    },
    onActive(f, m, dt) {
      o.trail?.(f, m, dt);
      const hits = meleeSweep(f, m, { range: num(n, 'range', 3) * up(f, 'radius'), arc: num(n, 'arc', o.arc ?? 90), height: 2.2, spec: spec(f, { name: n.name, type: 'STRIKE', damage: n.damage * up(f, 'damage'), knockback: num(n, 'knockback', 10) * up(f, 'knockback'), lift: num(n, 'lift', 4), heavy: true, ...statusOf(fl) }) });
      for (const h of hits) {
        burst(f, h.chest(), 0.8, fl, f.forward(new THREE.Vector3()));
        o.onHit?.(f, h, m);
      }
    },
    onEndlagStart(_f, m) {
      m.lunge = null;
    },
  };
}

// ---------------------------------------------------------------------------
export interface AcroOpts extends Common {
  /** Velocity through startup: [forward, up] (negative forward springs away). */
  leap?: [number, number];
  /** Velocity through the active window: [forward, up], or [speed] at the target with `home`. */
  dive?: [number, number];
  /** Aim the dive straight at the target in 3D. */
  home?: boolean;
  /** Invulnerable through startup (evasive flips). */
  evade?: boolean;
  /** Hit everyone around instead of an arc in front. */
  radial?: boolean;
  arc?: number;
  /** Repeat the hit every this many seconds through the active window (a flurry). */
  every?: number;
  /** Alternate between two animations on each flurry hit. */
  anims?: [AnimName, AnimName];
  /** Drive airborne targets into the floor (and bounce grounded ones). */
  spike?: boolean;
  /** Bounce off the first target hit (upward speed), air jump and dash restored. */
  bounce?: number;
  /** Rise after the target once something is hit. */
  selfLift?: number;
  /** End the active window on the first hit. */
  single?: boolean;
  /** Stop when touching down (dives), with a small impact. */
  landStop?: boolean;
  /** Extra effects when the active window opens (projectiles, waves). */
  onRelease?(f: Fighter, m: ActiveMove): void;
  /** Called on touching down with `landStop`. */
  onLand?(f: Fighter, m: ActiveMove): void;
}

/**
 * Acrobatic strikes: flips, vaults, dives and spinning kicks. The body moves
 * along a scripted arc (startup leap, active dive or homing strike) and the
 * hit resolves on contact, once or as a flurry that ends in a finisher.
 */
export function acrobat(id: string, n: N, fl: Flavor, o: AcroOpts = {}): MoveDef {
  const range = num(n, 'range', num(n, 'radius', 2.4));
  const multi = (o.every ?? 0) > 0;
  const mainSpec = (f: Fighter, dir: THREE.Vector3, finisher: boolean): HitSpec => {
    const lift = num(n, 'lift', 6) * up(f, 'lift');
    const dmg = (finisher ? num(n, 'finisherDamage', n.damage) : n.damage) * up(f, 'damage');
    return spec(f, {
      name: n.name,
      type: n.type,
      damage: dmg,
      knockback: num(n, 'knockback', 8) * up(f, 'knockback'),
      lift: o.spike ? -num(n, 'spikeSpeed', 22) : lift,
      spike: o.spike,
      ragdoll: !!o.spike || lift >= 10 || !!n.ragdoll,
      ragdollTime: num(n, 'ragdollTime', 0.9),
      hitstun: num(n, 'hitstun', 0.5),
      heavy: true,
      guardBreak: !!n.guardBreak,
      unblockable: !!n.unblockable,
      breakArmor: !!n.breakArmor,
      armorPierce: !!n.armorPierce,
      hitstop: num(n, 'hitstop', 0.09),
      dir,
      ...statusOf(fl),
    });
  };
  const tickSpec = (f: Fighter): HitSpec =>
    spec(f, { name: n.name, type: n.type, damage: n.damage * up(f, 'damage'), knockback: 1.5, lift: num(n, 'tickLift', 2.5), hitstun: 0.34, hitstop: 0.014, silent: true });
  const hitAll = (f: Fighter, m: ActiveMove, s: HitSpec): Fighter[] =>
    o.radial ? radialHit(f, f.pos, range * up(f, 'radius'), s, { hitSet: m.hitSet, height: 2.6 }) : meleeSweep(f, m, { range: range * up(f, 'radius'), arc: o.arc ?? 120, height: 2.6, spec: s, max: o.single ? 1 : undefined });
  return {
    id,
    name: n.name,
    type: n.type,
    desc: n.desc,
    anim: o.anim ?? 'flipKick',
    startup: n.startup,
    active: n.active,
    endlag: n.endlag,
    cooldown: n.cooldown,
    damage: n.damage,
    canAir: o.canAir ?? true,
    armor: o.armor,
    track: true,
    moveMult: 0,
    ai: o.ai ?? { min: 0, max: Math.max(3, range + 1), kind: 'melee', weight: 1.1 },
    onStart(f, m) {
      m.data.target = f.match.combat.aimTarget(f, num(n, 'reach', 12), 0.8);
      m.data.next = 0;
      if (o.leap) {
        m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(o.leap[0]);
        m.lunge.y = o.leap[1];
        m.keepVy = false;
      } else {
        m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(num(n, 'lunge', 3));
        m.keepVy = true;
      }
      if (o.evade) f.invuln = Math.max(f.invuln, m.startup + 0.04);
      if (multi && f.awakened) m.active *= UP.hits;
      f.match.audio.play('swingHeavy', { pos: f.pos, pitch: 1.1 });
    },
    onActiveStart(f, m) {
      const t = m.data.target as Fighter | null;
      const fwd = f.forward(new THREE.Vector3());
      if (o.dive) {
        if (o.home && t && t.alive) {
          const d = new THREE.Vector3().subVectors(t.chest(), f.chest());
          f.facing = yawOf(d.x, d.z);
          m.lunge = d.normalize().multiplyScalar(o.dive[0] * up(f, 'speed'));
        } else {
          m.lunge = fwd.clone().multiplyScalar(o.dive[0] * up(f, 'speed'));
          m.lunge.y = o.dive[1] ?? 0;
        }
        m.keepVy = false;
      } else {
        m.lunge = fwd.clone().multiplyScalar(num(n, 'lunge', 3));
        m.keepVy = true;
      }
      m.data.dir = m.lunge.lengthSq() > 0.01 ? m.lunge.clone().normalize() : fwd;
      burst(f, f.chest(), 0.3, fl, m.data.dir as THREE.Vector3);
      o.onRelease?.(f, m);
    },
    onActive(f, m, dt) {
      o.trail?.(f, m, dt);
      const dir = (m.data.dir as THREE.Vector3) ?? f.forward(_v);
      if (multi) {
        const t = m.t - m.startup;
        const locked = m.data.locked as Fighter | undefined;
        if (locked && locked.alive && locked.state === 'stun') {
          const want = f.forward(_w).multiplyScalar(o.radial ? 1.1 : 1.35).add(f.pos);
          locked.nudge((want.x - locked.pos.x) * 0.35, (f.pos.y - locked.pos.y) * 0.25, (want.z - locked.pos.z) * 0.35);
        }
        if (t < (m.data.next as number)) return;
        m.data.next = t + (o.every as number);
        m.hitSet.clear();
        const tick = (m.data.ticks = ((m.data.ticks as number) ?? 0) + 1) as number;
        if (o.anims) m.data.anim = o.anims[tick % 2];
        const hits = hitAll(f, m, tickSpec(f));
        if (hits.length) {
          m.connected = true;
          m.data.locked ??= hits[0];
          const c = hits[0].chest();
          f.match.vfx.flash(c, ELEMENT_COLORS[fl.element].light, 1, 0.06);
          if (tick % 3 === 0) fl.fx?.(f, c, 0.3);
          f.match.audio.play('hit', { pos: f.pos, element: fl.element, vol: 0.4, pitch: 1.2 });
        }
      } else if (!m.connected) {
        const hits = hitAll(f, m, mainSpec(f, dir.clone().setY(0).normalize(), false));
        if (hits.length) {
          m.connected = true;
          for (const h of hits) burst(f, h.chest(), 1, fl, dir);
          ultShock(f, hits[0].pos, fl, hits);
          o.onHit?.(f, hits[0], m);
          if (o.bounce) {
            m.lunge = null;
            f.vel.set(-dir.x * 3, o.bounce, -dir.z * 3);
            f.body.setLinvel({ x: f.vel.x, y: f.vel.y, z: f.vel.z }, true);
            f.airJumps = 0;
            f.airDashes = 0;
          } else if (o.selfLift) {
            m.lunge = null;
            f.vel.set(f.vel.x * 0.3, o.selfLift * (f.awakened ? 1.1 : 1), f.vel.z * 0.3);
            f.body.setLinvel({ x: f.vel.x, y: f.vel.y, z: f.vel.z }, true);
            f.airJumps = 0;
            f.airDashes = 0;
          }
          if (o.single || o.bounce || o.selfLift) m.t = Math.max(m.t, m.startup + m.active);
        }
      }
      if (o.landStop && f.grounded && m.t > m.startup + 0.06 && m.phase === 'active') {
        const g = f.pos.clone().setY(f.groundY + 0.05);
        f.match.vfx.shockwave(g, ELEMENT_COLORS[fl.element].light, 2.4, 0.3);
        f.match.audio.play('stomp', { pos: g, vol: 0.6 });
        o.onLand?.(f, m);
        m.t = Math.max(m.t, m.startup + m.active);
      }
    },
    onEndlagStart(f, m) {
      m.lunge = null;
      if (!multi) return;
      m.hitSet.clear();
      const dir = f.forward(new THREE.Vector3());
      const hits = hitAll(f, m, mainSpec(f, dir, true));
      for (const h of hits) burst(f, h.chest(), 1.1, fl, dir);
      if (hits.length) {
        m.connected = true;
        o.onHit?.(f, hits[0], m);
      }
    },
  };
}

/** Overrides for a variant of an existing move (combo versions). */
export interface VariantOpts {
  id: string;
  name: string;
  desc: string;
  anim?: AnimName;
  /** Damage multiplier on every hit of the base move. */
  power?: number;
  /** Frame overrides. */
  startup?: number;
  active?: number;
  endlag?: number;
  cooldown?: number;
  invuln?: boolean;
  armor?: boolean;
  canAir?: boolean;
  /** Extra effects on every hit that lands. */
  onHitTarget?(f: Fighter, target: Fighter, s: HitSpec): void;
  onStart?(f: Fighter, m: ActiveMove): void;
  onActiveStart?(f: Fighter, m: ActiveMove): void;
  onEndlagStart?(f: Fighter, m: ActiveMove): void;
  onEnd?(f: Fighter, m: ActiveMove): void;
}

/** A special variant of a move: same mechanics, new name, look and extra effects. */
export function variant(base: MoveDef, o: VariantOpts): MoveDef {
  const chain = <A extends unknown[]>(a?: (...x: A) => void, b?: (...x: A) => void) => (a && b ? (...x: A) => (a(...x), b(...x)) : a ?? b);
  return {
    ...base,
    id: o.id,
    name: o.name,
    desc: o.desc,
    anim: o.anim ?? base.anim,
    power: o.power ?? base.power,
    startup: o.startup ?? base.startup,
    active: o.active ?? base.active,
    endlag: o.endlag ?? base.endlag,
    cooldown: o.cooldown ?? base.cooldown,
    invuln: o.invuln ?? base.invuln,
    armor: o.armor ?? base.armor,
    canAir: o.canAir ?? base.canAir,
    canUse: undefined,
    onStart: chain(base.onStart, o.onStart),
    onActiveStart: chain(base.onActiveStart, o.onActiveStart),
    onEndlagStart: chain(base.onEndlagStart, o.onEndlagStart),
    onEnd: chain(base.onEnd, o.onEnd),
    onHitTarget: chain(base.onHitTarget, o.onHitTarget),
  };
}

// ---------------------------------------------------------------------------
// Universal moves every fighter has.

/** Heavy Strike: a block-breaking launcher on its own short cooldown. */
export function makeHeavy(element: ElementId): MoveDef {
  const H = GLOBAL.heavy as unknown as N;
  const fl: Flavor = { element };
  const def = launcher('heavy', H, fl, { anim: 'heavyPunch', ai: { min: 0, max: 2.8, kind: 'melee', weight: 0.8 } });
  return {
    ...def,
    onStart(f, m) {
      m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(4);
      m.keepVy = true;
      const ec = ELEMENT_COLORS[element];
      f.match.vfx.flash(f.rig.worldPos('handR', new THREE.Vector3()), ec.light, 1.4, 0.18);
      f.match.audio.play('charge', { pos: f.pos, element, vol: 0.5 });
    },
    onActive(f, m, dt) {
      if (m.connected) return;
      const s = spec(f, { name: H.name, type: 'LAUNCHER', damage: H.damage * up(f, 'damage'), knockback: num(H, 'knockback', 6), lift: num(H, 'lift', 15), ragdoll: true, ragdollTime: 0.9, heavy: true, guardBreak: true, hitstop: 0.1 });
      const hits = meleeSweep(f, m, { range: num(H, 'range', 2.4), arc: 110, height: 2.3, spec: s });
      if (hits.length) burst(f, hits[0].chest(), 1, fl, f.forward(new THREE.Vector3()));
      void dt;
    },
  };
}

/** Grab: unblockable, beats counters, throws the target away. */
export function makeThrow(element: ElementId): MoveDef {
  return grab('grab', GLOBAL.grab as unknown as N, { element }, { finish: 'throw', throwSpeed: 22, ai: { min: 0, max: 2.4, kind: 'melee', weight: 0.7 } });
}
