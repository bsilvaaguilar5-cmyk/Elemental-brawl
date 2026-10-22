import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { radialHit, spec } from '../../combat/actions';
import { acrobat, animSeg, variant, type Flavor } from '../../combat/melee';
import { spark } from '../../combat/fxmesh';
import { distPointSegment, yawOf } from '../../core/math';
import { ARENA_RADIUS } from '../../world/arena';
import { emitFrom, linkCombos } from '../shared';
import { Tether } from '../kitfx';
import { buildKaelenRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.kaelen;
const S = C.skills;
const X = C.combos;
const PINK = 0xff5eff;
const HOT = 0xffb8ff;
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();

function plasmaBurst(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.flash(p, HOT, 2 * scale, 0.12);
  vfx.burst(p, { count: Math.round(16 * scale), color: 0xffffff, color2: PINK, speed: [4, 11 * scale], life: [0.12, 0.3], size: [0.04, 0.09], shape: 'spark', stretch: 3, drag: 2 });
  vfx.burst(p, { count: Math.round(8 * scale), color: HOT, color2: 0x632bff, speed: [1, 3 * scale], life: [0.25, 0.5], size: [0.15, 0.3], sizeEnd: 0.05, shape: 'puff', drag: 3 });
}

function clampArena(p: THREE.Vector3): THREE.Vector3 {
  const r = Math.hypot(p.x, p.z);
  if (r > ARENA_RADIUS - 1) {
    p.x *= (ARENA_RADIUS - 1) / r;
    p.z *= (ARENA_RADIUS - 1) / r;
  }
  return p;
}

// ---------------------------------------------------------------------------
// Flux: three blink charges. They trickle back on their own, and every hit
// Kaelen lands feeds a little more in (Phase Tempo).
// ---------------------------------------------------------------------------
const FLUX: ResourceDef = {
  name: 'Flux',
  max: 3,
  pips: 3,
  start: 3,
  color: PINK,
  onHit: 0.18,
  label: (f) => `Flux ${Math.floor(f.res)}/3`,
  update(f, dt) {
    f.res = Math.min(3, f.res + (f.awakened ? 1.5 : 0.5) * dt);
  },
  reset(f) {
    (f.kit.field as NodeField | undefined)?.clear();
  },
};

// ---------------------------------------------------------------------------
// Plasma nodes: short-lived floating traps. Never more than two, never older
// than a few seconds; they pop on contact, link into a fence, or get ruptured.
// ---------------------------------------------------------------------------
interface PlasmaNode {
  pos: THREE.Vector3;
  mesh: THREE.Object3D;
  age: number;
}

class NodeField {
  readonly nodes: PlasmaNode[] = [];
  private fence: Tether | null = null;
  private fenceTick = 0;
  private fenceHit = new Map<Fighter, number>();

  constructor(private f: Fighter) {
    f.match.addEffect({ update: (dt) => this.update(dt), dispose: () => this.clear() });
  }

  add(pos: THREE.Vector3): void {
    if (this.nodes.length >= 2) this.remove(this.nodes[0], false);
    const mesh = spark(PINK, 0.22);
    mesh.position.copy(pos);
    this.f.match.scene.add(mesh);
    this.nodes.push({ pos: pos.clone(), mesh, age: 0 });
  }

  remove(n: PlasmaNode, burst = true): void {
    const i = this.nodes.indexOf(n);
    if (i < 0) return;
    this.nodes.splice(i, 1);
    n.mesh.removeFromParent();
    if (burst) plasmaBurst(this.f.match.vfx, n.pos, 0.6);
    if (this.nodes.length < 2) this.dropFence();
  }

  clear(): void {
    for (const n of [...this.nodes]) this.remove(n, false);
    this.dropFence();
  }

  private dropFence(): void {
    this.fence?.dispose();
    this.fence = null;
  }

  private update(dt: number): boolean {
    const f = this.f;
    const mt = f.match;
    const life = S.plasmaSnare.life * (f.awakened ? 1.5 : 1);
    for (const n of [...this.nodes]) {
      n.age += dt;
      n.mesh.position.set(n.pos.x, n.pos.y + Math.sin(n.age * 5) * 0.12, n.pos.z);
      n.mesh.rotation.y += dt * 6;
      if (Math.random() < dt * 20) mt.vfx.burst(n.mesh.position, { count: 1, color: HOT, color2: PINK, speed: [0.5, 1.5], life: [0.2, 0.4], size: [0.04, 0.07], shape: 'spark' });
      if (n.age >= life || !f.alive) {
        this.remove(n);
        continue;
      }
      // Pop on the first enemy that gets close.
      for (const e of f.enemies()) {
        if (e.pos.distanceTo(n.pos) > S.plasmaSnare.trigger + 0.4) continue;
        mt.combat.applyHit(f, e, spec(f, { name: S.plasmaSnare.name, type: 'PROJECTILE', damage: S.plasmaSnare.damage * (f.awakened ? 1.25 : 1), knockback: 4, lift: 4, hitstun: 0.5, status: 'ionized', statusTime: S.plasmaSnare.ionTime }), n.pos);
        mt.audio.play('zap', { pos: n.pos, pitch: 1.4 });
        this.remove(n);
        break;
      }
    }
    // Two nodes link into a fence beam.
    if (this.nodes.length === 2) {
      const [a, b] = this.nodes;
      if (!this.fence) this.fence = new Tether(mt, PINK, 0.09);
      this.fence.set(a.mesh.position, b.mesh.position, Math.random() * 0.6);
      this.fenceTick -= dt;
      if (this.fenceTick <= 0) {
        this.fenceTick = 0.05;
        for (const e of f.enemies()) {
          if ((this.fenceHit.get(e) ?? -1) > mt.time) continue;
          if (distPointSegment(_v.copy(e.pos).setY(a.pos.y), a.pos, b.pos) > 0.9) continue;
          this.fenceHit.set(e, mt.time + S.plasmaSnare.fenceTick);
          mt.combat.applyHit(f, e, spec(f, { name: 'Plasma Fence', type: 'PROJECTILE', damage: S.plasmaSnare.fenceDamage, knockback: 2, hitstun: 0.3, status: 'ionized', statusTime: S.plasmaSnare.ionTime, silent: true }), e.pos);
          plasmaBurst(mt.vfx, e.chest(), 0.4);
        }
      }
    } else this.dropFence();
    return true;
  }
}

function field(f: Fighter): NodeField {
  let fld = f.kit.field as NodeField | undefined;
  if (!fld) {
    fld = new NodeField(f);
    f.kit.field = fld;
  }
  return fld;
}

// ---------------------------------------------------------------------------
/** Directional teleport on Flux charges; Ionizes anyone it passes through. */
const PB = S.phaseBlink;
const phaseBlink: MoveDef = {
  id: 'phaseBlink',
  name: PB.name,
  type: 'RUSH',
  desc: PB.desc,
  anim: 'blink',
  startup: PB.startup,
  active: PB.active,
  endlag: PB.endlag,
  cooldown: PB.cooldown,
  damage: 0,
  canAir: true,
  moveMult: 0,
  ai: { min: 4, max: 20, kind: 'mobility' },
  canUse: (f) => f.res >= 1,
  onStart(f) {
    f.spendRes(1);
  },
  onActiveStart(f) {
    const mt = f.match;
    const I = f.intent;
    const dir = I.move.lengthSq() > 0.01 ? new THREE.Vector3(I.move.x, 0, I.move.y).normalize() : f.forward(new THREE.Vector3());
    let dist = PB.distance;
    const wall = mt.physics.castRay(f.pos, dir, dist + 0.6, undefined, f.body);
    if (wall) dist = Math.max(0, wall.dist - 0.7);
    const from = f.pos.clone();
    const to = clampArena(from.clone().addScaledVector(dir, dist));
    for (const e of f.enemies()) {
      if (distPointSegment(_a.copy(e.pos).setY(from.y), from, to) < 1.2) {
        e.addStatus('ionized', PB.ionTime, f);
        plasmaBurst(mt.vfx, e.chest(), 0.5);
      }
    }
    f.teleport(to);
    f.facing = yawOf(dir.x, dir.z);
    f.invuln = Math.max(f.invuln, 0.12);
    mt.vfx.bolt(from, to, PINK, { width: 0.14, segments: 7, branches: 1, life: 0.2, jag: 0.4 });
    plasmaBurst(mt.vfx, from.setY(from.y + 0.3), 0.8);
    plasmaBurst(mt.vfx, f.chest(), 0.6);
    mt.audio.play('teleport', { pos: to, pitch: 1.2 });
  },
};

/** Trap: a floating node ahead; two link into a fence. */
const PS = S.plasmaSnare;
const plasmaSnare: MoveDef = {
  id: 'plasmaSnare',
  name: PS.name,
  type: 'PROJECTILE',
  desc: PS.desc,
  anim: 'castForward',
  startup: PS.startup,
  active: PS.active,
  endlag: PS.endlag,
  cooldown: PS.cooldown,
  damage: PS.damage,
  canAir: true,
  track: true,
  moveMult: 0.4,
  ai: { min: 1, max: 7, kind: 'ranged', weight: 0.9 },
  onActiveStart(f) {
    const p = f.forward(new THREE.Vector3()).multiplyScalar(PS.place).add(f.pos);
    p.y = Math.max(0, f.groundY) + 1.1;
    clampArena(p);
    field(f).add(p);
    plasmaBurst(f.match.vfx, p, 0.7);
    f.match.audio.play('zap', { pos: p, pitch: 0.8, vol: 0.6 });
  },
};

/** Pierce-through teleport along a line, hitting everyone on it. */
const IL = S.ionLance;
const ionLance: MoveDef = {
  id: 'ionLance',
  name: IL.name,
  type: 'RUSH',
  desc: IL.desc,
  anim: 'corkscrew',
  startup: IL.startup,
  active: IL.active,
  endlag: IL.endlag,
  cooldown: IL.cooldown,
  damage: IL.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 2, max: IL.length, kind: 'melee', weight: 1.2 },
  onActiveStart(f) {
    const mt = f.match;
    const dir = f.forward(new THREE.Vector3());
    let len = IL.length;
    const wall = mt.physics.castRay(f.pos, dir, len + 0.6, undefined, f.body);
    if (wall) len = Math.max(0, wall.dist - 0.7);
    const from = f.pos.clone();
    const to = clampArena(from.clone().addScaledVector(dir, len));
    f.teleport(to);
    f.invuln = Math.max(f.invuln, 0.15);
    mt.vfx.bolt(from, to, PINK, { width: 0.3, segments: 10, branches: 2, life: 0.3, jag: 0.3 });
    mt.vfx.bolt(from, to, 0xffffff, { width: 0.1, segments: 6, branches: 0, life: 0.25 });
    mt.vfx.shockwave(to.clone().setY(to.y + 0.3), HOT, 2.4, 0.25, { normal: dir });
    mt.audio.play('teleport', { pos: to, pitch: 0.8 });
    for (const e of f.enemies()) {
      if (distPointSegment(_a.copy(e.pos).setY(from.y), from, to) > IL.width + 0.45) continue;
      mt.combat.applyHit(f, e, spec(f, { name: IL.name, type: 'RUSH', damage: IL.damage * (f.awakened ? 1.25 : 1), knockback: IL.knockback, lift: IL.lift, hitstun: 0.55, heavy: true, armorPierce: true, dir: dir.clone().negate() }), to);
      plasmaBurst(mt.vfx, e.chest(), 1);
    }
    f.facing = yawOf(-dir.x, -dir.z);
  },
};

/** Remote detonation: every node blows, dragging enemies in and launching them. */
const FR = S.fluxRupture;
const fluxRupture: MoveDef = {
  id: 'fluxRupture',
  name: FR.name,
  type: 'SLAM',
  desc: FR.desc,
  anim: 'castTwo',
  startup: FR.startup,
  active: FR.active,
  endlag: FR.endlag,
  cooldown: FR.cooldown,
  damage: FR.damage,
  canAir: true,
  moveMult: 0.3,
  ai: { min: 0, max: 3, kind: 'area', weight: 1 },
  onActiveStart(f) {
    const mt = f.match;
    const fld = field(f);
    const centers = fld.nodes.map((n) => n.pos.clone());
    fld.clear();
    const self = !centers.length;
    if (self) centers.push(f.pos.clone());
    const radius = self ? FR.selfRadius : FR.radius;
    for (const c of centers) {
      mt.vfx.blastSphere(c, PINK, radius * 0.8, 0.3);
      mt.vfx.shockwave(c, HOT, radius * 1.8, 0.35);
      mt.vfx.vortex(c.clone().setY(Math.max(0, c.y - 1.1)), radius * 0.6, 2.4, PINK, 0.3, -2, HOT);
      plasmaBurst(mt.vfx, c, 1.6);
      // Drag them in, then launch.
      for (const e of f.enemies()) {
        const d = _v.subVectors(c, e.pos).setY(0);
        const len = d.length();
        if (len > radius + 0.6 || len < 0.2) continue;
        e.nudge((d.x / len) * Math.min(len, FR.pull * 0.12), 0, (d.z / len) * Math.min(len, FR.pull * 0.12));
      }
      radialHit(f, c, radius, spec(f, { name: FR.name, type: 'SLAM', damage: (self ? FR.selfDamage : FR.damage) * (f.awakened ? 1.25 : 1), knockback: 2, lift: FR.lift, ragdoll: true, heavy: true, status: 'ionized', statusTime: 5 }), { height: 3 });
    }
    mt.audio.play('explosion', { pos: centers[0], pitch: 1.3 });
  },
};

// ---------------------------------------------------------------------------
// Skill combinations
// ---------------------------------------------------------------------------
const plasma = (ionTime: number): Flavor => ({ element: 'plasma', status: 'ionized', statusTime: ionTime, fx: (f, at, power) => plasmaBurst(f.match.vfx, at, 0.4 + power * 0.5) });

/** Phase Blink -> Ion Lance: a harder lance that re-Ionizes. */
const phaseLance = variant(ionLance, {
  id: 'phaseLance',
  name: X.phaseLance.name,
  desc: X.phaseLance.desc,
  power: 1.15,
  startup: X.phaseLance.startup,
  onHitTarget: (f, t) => t.addStatus('ionized', X.phaseLance.ionTime, f),
});

/** Ion Lance -> Flux Rupture: a butterfly kick that ruptures a plasma ring. */
const FP = X.fluxPinwheel;
const fluxPinwheel = acrobat('fluxPinwheel', FP, plasma(FP.ionTime), {
  anim: 'butterflyKick',
  radial: true,
  single: true,
  ai: { min: 0, max: 5, kind: 'area', weight: 1.3 },
  onRelease: (f) => {
    const mt = f.match;
    const c = f.pos.clone();
    for (const e of f.enemies()) {
      const d = _v.subVectors(c, e.pos).setY(0);
      const len = d.length();
      if (len > FP.pullRadius || len < 1) continue;
      e.nudge((d.x / len) * Math.min(len - 1, 3), 0, (d.z / len) * Math.min(len - 1, 3));
    }
    mt.vfx.blastSphere(f.chest(), PINK, FP.radius * 0.8, 0.3);
    mt.vfx.shockwave(c.clone().setY(f.groundY + 0.05), HOT, FP.radius * 2, 0.35);
    mt.vfx.vortex(c.clone().setY(f.groundY), FP.radius * 0.7, 2.4, PINK, 0.3, -2, HOT);
    mt.audio.play('explosion', { pos: c, pitch: 1.4 });
  },
});

/** Flux Rupture -> Phase Blink: blink behind an enemy into a somersault kick. */
const qfBase = acrobat('quantumFlip', X.quantumFlip, plasma(X.quantumFlip.ionTime), {
  anim: 'moonsault',
  single: true,
  selfLift: 11,
  ai: { min: 0, max: 10, kind: 'melee', weight: 1.3 },
  trail: (f, _m, dt) => emitFrom(f, 'footR', dt, 40, { count: 1, color: HOT, color2: PINK, speed: [0.3, 1], life: [0.2, 0.35], size: [0.08, 0.14], shape: 'spark' }),
});
const quantumFlip: MoveDef = {
  ...qfBase,
  onActiveStart(f, m) {
    const t = m.data.target as Fighter | null;
    if (t && t.alive && t.pos.distanceTo(f.pos) < X.quantumFlip.reach) {
      const from = f.pos.clone();
      const d = _v.subVectors(t.pos, f.pos).setY(0);
      if (d.lengthSq() < 1e-4) d.set(0, 0, 1);
      d.normalize();
      const to = clampArena(t.pos.clone().addScaledVector(d, 1.2).setY(Math.max(t.pos.y, from.y)));
      f.teleport(to);
      f.facing = yawOf(-d.x, -d.z);
      f.invuln = Math.max(f.invuln, 0.12);
      f.match.vfx.bolt(from, to, PINK, { width: 0.14, segments: 7, branches: 1, life: 0.2, jag: 0.4 });
      f.match.audio.play('teleport', { pos: to, pitch: 1.3 });
    }
    qfBase.onActiveStart!(f, m);
  },
};

const COMBOS = linkCombos('kaelen', [
  [phaseBlink, ionLance, phaseLance],
  [ionLance, fluxRupture, fluxPinwheel],
  [fluxRupture, phaseBlink, quantumFlip],
]);

// ---------------------------------------------------------------------------
// Supercollider: pin the target, then two orbs crash into it from both sides.
const U = C.ultimate;
const supercollider: MoveDef = {
  id: 'supercollider',
  name: U.name,
  type: 'PROJECTILE',
  desc: U.desc,
  anim: 'castTwo',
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
  ai: { min: 0, max: U.range, kind: 'ranged' },
  onStart(f, m) {
    m.data.tf = f.match.combat.aimTarget(f, U.range, 1) ?? f.match.combat.nearestEnemy(f, U.range);
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const t = m.data.tf as Fighter | null;
    const center = t ? t.chest() : f.forward(new THREE.Vector3()).multiplyScalar(8).add(f.chest());
    m.data.center = center;
    if (t) mt.combat.applyHit(f, t, spec(f, { name: U.name, type: 'PROJECTILE', damage: 2, hitstun: m.active + 0.1, stunKind: 'trapped', unblockable: true, noCounter: true, armorPierce: true, silent: true }), center);
    const side = new THREE.Vector3(-Math.cos(f.facing), 0, Math.sin(f.facing));
    m.data.side = side;
    m.data.orbs = [-1, 1].map(() => {
      const o = spark(PINK, 0.6);
      mt.scene.add(o);
      return o;
    });
    mt.vfx.vortex(center.clone().setY(center.y - 1.2), 1.4, 2.6, PINK, m.active, 2, HOT);
  },
  onActive(f, m) {
    const mt = f.match;
    const orbs = m.data.orbs as THREE.Object3D[] | undefined;
    if (!orbs) return;
    const t = m.data.tf as Fighter | null;
    const center = t && t.alive ? t.chest() : (m.data.center as THREE.Vector3);
    const side = m.data.side as THREE.Vector3;
    const k = Math.min(1, (m.t - m.startup) / m.active);
    const dist = 10 * (1 - k * k);
    orbs.forEach((o, i) => {
      const s = i ? 1 : -1;
      o.position.copy(center).addScaledVector(side, s * dist).setY(center.y + Math.sin(k * Math.PI) * 1.5);
      o.scale.setScalar(1 + k);
      mt.vfx.burst(o.position, { count: 3, color: 0xffffff, color2: PINK, speed: [1, 3], life: [0.15, 0.35], size: [0.1, 0.22], shape: 'puff' });
    });
    animSeg(m, 'castTwo', 'active', k);
  },
  onEndlagStart(f, m) {
    const mt = f.match;
    for (const o of (m.data.orbs as THREE.Object3D[]) ?? []) o.removeFromParent();
    m.data.orbs = undefined;
    const t = m.data.tf as Fighter | null;
    const c = t && t.alive ? t.chest() : (m.data.center as THREE.Vector3);
    mt.vfx.flash(c, 0xffffff, 14, 0.35);
    mt.vfx.blastSphere(c, PINK, 4, 0.4);
    mt.vfx.shockwave(c, HOT, 9, 0.6);
    mt.vfx.light(c, PINK, 180, 0.6);
    mt.vfx.ripple(c, 1.2, 0.8);
    plasmaBurst(mt.vfx, c, 3);
    mt.audio.play('bigExplosion', { pos: c });
    mt.camRig.addTrauma(f.isPlayer || t?.isPlayer ? 0.85 : 0.35);
    if (t && t.state === 'stun' && t.stunKind === 'trapped') t.stunTime = 0.01;
    radialHit(f, c, 3.2, spec(f, { name: U.name, type: 'PROJECTILE', damage: U.damage, knockback: U.knockback, lift: U.lift, ragdoll: true, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'ionized', statusTime: 5 }), { height: 3.5 });
  },
  onCancel(_f, m) {
    for (const o of (m.data.orbs as THREE.Object3D[]) ?? []) o.removeFromParent();
  },
  onEnd(_f, m) {
    for (const o of (m.data.orbs as THREE.Object3D[]) ?? []) o.removeFromParent();
  },
};

// ---------------------------------------------------------------------------
export const KAELEN: CharacterDef = {
  id: 'kaelen',
  name: 'Kaelen Voss',
  title: 'The Phase Runner',
  element: 'plasma',
  playstyle: 'Striker',
  blurb: 'A hit-and-run plasma striker who blinks around on Flux charges, zones with short-lived floating snares and ruptures them all at once.',
  color: PINK,
  ratings: { power: 3, speed: 5, range: 4, defense: 1, difficulty: 4 },
  numbers: C,
  buildRig: buildKaelenRig,
  m1: makeM1Moves(C, 'plasma'),
  skills: [phaseBlink, plasmaSnare, ionLance, fluxRupture],
  combos: COMBOS,
  ultimate: supercollider,
  resource: FLUX,
  awakening: { name: C.awakening.name, desc: C.awakening.desc, speedMult: 1.2 },
  onUpdate(f, dt) {
    const o = { count: 1, color: HOT, color2: PINK, speed: [0.3, 0.9] as [number, number], life: [0.15, 0.3] as [number, number], size: [0.04, 0.07] as [number, number], shape: 'spark' as const };
    emitFrom(f, 'handR', dt, f.awakened ? 20 : 6, o);
    emitFrom(f, 'footL', dt, f.awakened ? 10 : 2, o);
  },
  ai: { preferredRange: 3, style: 'speed' },
};
