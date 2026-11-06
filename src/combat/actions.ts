import * as THREE from 'three';
import { clamp, distPointSegment, distSegSeg, wrapAngle } from '../core/math';
import { GLOBAL as G } from '../config/characters';
import { ARENA_RADIUS } from '../world/arena';
import type { JointName } from '../render/rig';
import type { Fighter } from './fighter';
import type { ActiveMove, AttackType, HitResult, HitSpec } from './types';

const _d = new THREE.Vector3();
const _f = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _o = new THREE.Vector3();
const _t = new THREE.Vector3();
const _t2 = new THREE.Vector3();
const _c = new THREE.Vector3();
const _l = new THREE.Vector3();
const _w = new THREE.Vector3();
const _s = new THREE.Vector3();
const _ha = new THREE.Vector3();
const _hb = new THREE.Vector3();
const _fa = new THREE.Vector3();
const _fb = new THREE.Vector3();

export type SpecInput = Omit<HitSpec, 'element'> & { element?: HitSpec['element'] };

/** Fill in the element from the fighter. */
export function spec(f: Fighter, s: SpecInput): HitSpec {
  return { element: f.def.element, ...s } as HitSpec;
}

function landed(r: HitResult): boolean {
  return r === 'hit' || r === 'armored';
}

export interface SweepOpts {
  /** Reach from the attacker's centre to the target's body surface (m). */
  range: number;
  /** Horizontal arc (degrees) the strike can be aimed within; 360 hits all around. */
  arc: number;
  /** Vertical window (m) between the two bodies' centres, kept as an outer bound. */
  height?: number;
  spec: HitSpec;
  max?: number;
  /** Strike capsule radius (default GLOBAL.hitbox.radius). */
  radius?: number;
  /** Limb whose capsule joins the hitbox (default: the move's striking limb; null for none). */
  limb?: JointName | null;
  /** Steepest aim up or down toward a target, in degrees (default GLOBAL.hitbox.maxPitch). */
  pitch?: number;
}

/** Which part of the last tested strike connected ('strike', 'contact', 'limb' or ''), for tests. */
export let lastStrikePart = '';
function hitPart(p: string): true {
  lastStrikePart = p;
  return true;
}

/**
 * Does `f`'s strike reach `e`'s body? Writes the strike capsule it tested into `tipOut`
 * (from `f.chest()`). Pure geometry: no hit is applied.
 */
export function strikeReaches(f: Fighter, e: Fighter, o: SweepOpts, tipOut: THREE.Vector3 = _t): boolean {
  const H = G.hitbox;
  const R = e.hurtbox(_ha, _hb);
  const origin = f.chest(_o);
  // Aim at the nearest point of the target's body, held inside the move's arc and pitch.
  closestOnSegment(origin, _ha, _hb, _c);
  _d.subVectors(_c, origin);
  const hd = Math.hypot(_d.x, _d.z);
  let yaw = f.facing;
  if (hd > 1e-3) {
    const off = wrapAngle(Math.atan2(_d.x, _d.z) - f.facing);
    const half = o.arc >= 360 ? Math.PI : (o.arc * Math.PI) / 360;
    yaw += clamp(off, -half, half);
  }
  const maxP = ((o.pitch ?? H.maxPitch) * Math.PI) / 180;
  const pitch = clamp(Math.atan2(_d.y, Math.max(hd, 1e-3)), -maxP, maxP);
  const r = o.radius ?? H.radius;
  const len = Math.max(0.3, o.range + H.reachBonus - r);
  tipOut.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(len).add(origin);
  if (distSegSeg(origin, tipOut, _ha, _hb) <= r + R) return hitPart('strike');
  // Bodies pressed together always connect.
  const fr = f.hurtbox(_fa, _fb);
  if (distSegSeg(_fa, _fb, _ha, _hb) <= fr + R + H.contact) return hitPart('contact');
  // The striking limb, reaching a little past the joint (only while the pose is near the body:
  // the visual can trail the physics body for a frame after a teleport).
  if (o.limb !== null) {
    f.rig.worldPos(o.limb ?? f.strikeLimb(), _l);
    _w.subVectors(_l, origin);
    const ll = _w.length();
    if (ll > 1e-3 && ll < H.limbMax) {
      _l.addScaledVector(_w, 0.25 / ll);
      if (distSegSeg(origin, _l, _ha, _hb) <= H.limbRadius + R) return hitPart('limb');
    }
  }
  lastStrikePart = '';
  return false;
}

/**
 * Melee hit in front of the fighter: a strike capsule (plus limb and body contact, see
 * GLOBAL.hitbox) against each enemy's hurtbox. Swept: when the attacker moved since the
 * last frame of this move, the capsule from the previous position is tested as well.
 */
export function meleeSweep(f: Fighter, m: ActiveMove, o: SweepOpts): Fighter[] {
  const out: Fighter[] = [];
  const dbg = f.match.debug;
  const prev = m.data.__sweepFrom as THREE.Vector3 | undefined;
  const moved = prev ? prev.distanceToSquared(f.pos) > 0.09 : false;
  let drawn = false;
  for (const e of f.enemies()) {
    if (m.hitSet.has(e)) continue;
    if (Math.abs(e.pos.y - f.pos.y) > (o.height ?? 1.8) + G.hitbox.heightSlack) continue;
    let hit = strikeReaches(f, e, o, _t);
    if (!hit && moved && prev) {
      // Swept: test again from where the attacker was last frame.
      _s.copy(f.pos);
      f.pos.copy(prev);
      hit = strikeReaches(f, e, o, _t2);
      f.pos.copy(_s);
    }
    if (dbg.enabled && (hit || !drawn)) {
      dbg.capsule(f.chest(_o), _t, o.radius ?? G.hitbox.radius, hit);
      drawn = true;
    }
    if (!hit) continue;
    m.hitSet.add(e);
    const r = f.match.combat.applyHit(f, e, o.spec, f.pos);
    if (landed(r)) {
      m.connected = true;
      out.push(e);
      // Air combat: an airborne attacker hangs beside an airborne target it just hit.
      if (!f.grounded && !e.grounded && !o.spec.spike) f.comboHang(G.air.hang.time, false);
    }
    if (r === 'countered' || !f.alive || f.state !== 'move') break;
    if (o.max && out.length >= o.max) break;
  }
  if (dbg.enabled && !drawn) {
    const fwd = f.forward(_f);
    const len = Math.max(0.3, o.range + G.hitbox.reachBonus - (o.radius ?? G.hitbox.radius));
    dbg.capsule(f.chest(_o), _t.copy(_o).addScaledVector(fwd, len), o.radius ?? G.hitbox.radius, false);
  }
  if (prev) prev.copy(f.pos);
  else m.data.__sweepFrom = f.pos.clone();
  return out;
}

/** Closest point to p on segment a–b. */
function closestOnSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  out.subVectors(b, a);
  const l2 = out.lengthSq();
  const t = l2 > 0 ? clamp(_w.subVectors(p, a).dot(out) / l2, 0, 1) : 0;
  return out.multiplyScalar(t).add(a);
}

/** Sphere/cylinder area hit around a point. */
export function radialHit(
  f: Fighter,
  center: THREE.Vector3,
  radius: number,
  s: HitSpec,
  o: { height?: number; hitSet?: Set<Fighter>; exclude?: Fighter[] } = {},
): Fighter[] {
  const out: Fighter[] = [];
  for (const e of f.enemies()) {
    if (o.hitSet?.has(e) || o.exclude?.includes(e)) continue;
    _d.subVectors(e.pos, center);
    if (Math.abs(_d.y) > (o.height ?? 2.2)) continue;
    _d.y = 0;
    if (_d.length() > radius + 0.45) continue;
    o.hitSet?.add(e);
    const r = f.match.combat.applyHit(f, e, s, center);
    if (landed(r)) out.push(e);
  }
  return out;
}

/** Cone in front of the fighter (sprays, breath). */
export function coneHit(f: Fighter, m: ActiveMove, length: number, angleDeg: number, s: HitSpec): Fighter[] {
  const out: Fighter[] = [];
  const fwd = f.forward(_f);
  const half = (angleDeg * Math.PI) / 360;
  for (const e of f.enemies()) {
    if (m.hitSet.has(e)) continue;
    _d.subVectors(e.pos, f.pos);
    if (Math.abs(_d.y) > 2.2) continue;
    _d.y = 0;
    const hd = _d.length();
    if (hd > length + 0.45) continue;
    if (hd > 0.5 && Math.acos(clamp(_d.dot(fwd) / hd, -1, 1)) > half) continue;
    m.hitSet.add(e);
    const r = f.match.combat.applyHit(f, e, s, f.pos);
    if (landed(r)) out.push(e);
  }
  return out;
}

/** Narrow rectangle in front of the fighter (whips, lines). */
export function lineHit(f: Fighter, m: ActiveMove, length: number, width: number, s: HitSpec): Fighter[] {
  const out: Fighter[] = [];
  _a.copy(f.pos);
  _b.copy(f.pos).addScaledVector(f.forward(_f), length);
  for (const e of f.enemies()) {
    if (m.hitSet.has(e)) continue;
    if (Math.abs(e.pos.y - f.pos.y) > 2) continue;
    const d = distPointSegment(_d.copy(e.pos).setY(f.pos.y), _a, _b);
    if (d > width + 0.45) continue;
    m.hitSet.add(e);
    const r = f.match.combat.applyHit(f, e, s, f.pos);
    if (landed(r)) out.push(e);
  }
  return out;
}

/** Set a forward lunge for the current move. */
export function lunge(f: Fighter, m: ActiveMove, speed: number, keepVy = true, vy = 0): void {
  m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(speed);
  m.lunge.y = vy;
  m.keepVy = keepVy;
}

/** Ground point some distance ahead of the fighter (null if off the arena). */
export function groundAhead(f: Fighter, dist: number): THREE.Vector3 {
  const p = f.forward(new THREE.Vector3()).multiplyScalar(dist).add(f.pos);
  p.y = 0;
  const r = Math.hypot(p.x, p.z);
  if (r > ARENA_RADIUS - 0.5) p.multiplyScalar((ARENA_RADIUS - 0.5) / r);
  p.y = 0;
  return p;
}

/** Target position for targeted moves: aim target, else a point ahead. */
export function targetPoint(f: Fighter, range: number, fallbackDist: number): { pos: THREE.Vector3; target: Fighter | null } {
  const t = f.match.combat.aimTarget(f, range, 0.7);
  if (t) return { pos: t.pos.clone().setY(Math.max(0, t.pos.y - 1)), target: t };
  return { pos: groundAhead(f, fallbackDist), target: null };
}

export function isOnArena(p: THREE.Vector3): boolean {
  return Math.hypot(p.x, p.z) <= ARENA_RADIUS;
}

export const TYPE_LABEL: Record<AttackType, string> = {
  STRIKE: 'Strike',
  RUSH: 'Rush',
  LAUNCHER: 'Launcher',
  GRAB: 'Grab',
  FLURRY: 'Flurry',
  SLAM: 'Slam',
  COUNTER: 'Counter',
  BEAM: 'Beam',
  PROJECTILE: 'Projectile',
  SHIELD: 'Shield',
};
