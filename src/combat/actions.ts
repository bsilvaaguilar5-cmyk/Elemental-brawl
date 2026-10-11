import * as THREE from 'three';
import { clamp, distPointSegment } from '../core/math';
import { ARENA_RADIUS } from '../world/arena';
import type { Fighter } from './fighter';
import type { ActiveMove, AttackType, HitResult, HitSpec } from './types';

const _d = new THREE.Vector3();
const _f = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export type SpecInput = Omit<HitSpec, 'element'> & { element?: HitSpec['element'] };

/** Fill in the element from the fighter. */
export function spec(f: Fighter, s: SpecInput): HitSpec {
  return { element: f.def.element, ...s } as HitSpec;
}

function landed(r: HitResult): boolean {
  return r === 'hit' || r === 'armored';
}

/** Arc-shaped melee check in front of the fighter. */
export function meleeSweep(
  f: Fighter,
  m: ActiveMove,
  o: { range: number; arc: number; height?: number; spec: HitSpec; max?: number },
): Fighter[] {
  const out: Fighter[] = [];
  const fwd = f.forward(_f);
  const half = (o.arc * Math.PI) / 360;
  for (const e of f.enemies()) {
    if (m.hitSet.has(e)) continue;
    _d.subVectors(e.pos, f.pos);
    if (Math.abs(_d.y) > (o.height ?? 1.8)) continue;
    _d.y = 0;
    const hd = _d.length();
    if (hd > o.range + 0.45) continue;
    if (hd > 0.6 && o.arc < 360) {
      const ang = Math.acos(clamp(_d.dot(fwd) / hd, -1, 1));
      if (ang > half) continue;
    }
    m.hitSet.add(e);
    const r = f.match.combat.applyHit(f, e, o.spec, f.pos);
    if (landed(r)) {
      m.connected = true;
      out.push(e);
    }
    if (r === 'countered' || !f.alive || f.state !== 'move') break;
    if (o.max && out.length >= o.max) break;
  }
  return out;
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
