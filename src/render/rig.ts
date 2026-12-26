import { SKIN_GLSL, SKIN_LIGHT, SKIN_UNIFORMS_GLSL } from './ultra/skin';
import * as THREE from 'three';
import { box, softBox, merge, outlineMaterial, toonMaterial, glowMaterial, addOutlineNormals, WOBBLE_GLSL, RIM_GLSL, RIM_UNIFORMS_GLSL, type Xform } from './toon';
import { shade } from '../core/math';

export type JointName =
  | 'hips'
  | 'spine'
  | 'neck'
  | 'shoulderL'
  | 'elbowL'
  | 'handL'
  | 'shoulderR'
  | 'elbowR'
  | 'handR'
  | 'hipL'
  | 'kneeL'
  | 'footL'
  | 'hipR'
  | 'kneeR'
  | 'footR';

export const JOINTS: JointName[] = [
  'hips',
  'spine',
  'neck',
  'shoulderL',
  'elbowL',
  'handL',
  'shoulderR',
  'elbowR',
  'handR',
  'hipL',
  'kneeL',
  'footL',
  'hipR',
  'kneeR',
  'footR',
];

export type Vec3T = [number, number, number];
export type Pose = Partial<Record<JointName, Vec3T>> & { hipsY?: number; hipsZ?: number; hipsX?: number; lean?: number };

export interface Palette {
  skin: number;
  primary: number;
  secondary: number;
  accent: number;
  dark: number;
  boots: number;
  glow: number;
  hair: number;
  eyes: number;
}

export interface Build {
  scale: number;
  torsoW: number;
  torsoH: number;
  torsoD: number;
  pelvisW: number;
  headW: number;
  headH: number;
  armW: number;
  upperArm: number;
  foreArm: number;
  handS: number;
  legW: number;
  thigh: number;
  shin: number;
  bootW: number;
  bootH: number;
  bootL: number;
}

export const DEFAULT_BUILD: Build = {
  scale: 1,
  torsoW: 0.66,
  torsoH: 0.62,
  torsoD: 0.4,
  pelvisW: 0.56,
  headW: 0.5,
  headH: 0.48,
  armW: 0.21,
  upperArm: 0.36,
  foreArm: 0.32,
  handS: 0.27,
  legW: 0.26,
  thigh: 0.36,
  shin: 0.32,
  bootW: 0.31,
  bootH: 0.24,
  bootL: 0.46,
};

/** Distance from the physics body center down to the feet. */
export const BODY_HALF_HEIGHT = 1.0;

export class Rig {
  readonly root = new THREE.Group();
  readonly joints = {} as Record<JointName, THREE.Group>;
  readonly toonMat: THREE.MeshToonMaterial;
  readonly glowMat: THREE.MeshBasicMaterial;
  readonly outlineMat: THREE.ShaderMaterial;
  readonly palette: Palette;
  readonly build: Build;
  /** Current joint rotations (animated). */
  readonly rot = {} as Record<JointName, THREE.Vector3>;
  hipsY = 0;
  hipsZ = 0;
  hipsX = 0;
  /** Whole-body acrobatics added on top of the pose: flips (x), cartwheels (z) and hops. */
  readonly acro = { flip: 0, roll: 0, hop: 0 };
  private toonParts = new Map<JointName, THREE.BufferGeometry[]>();
  private glowParts = new Map<JointName, THREE.BufferGeometry[]>();
  private updaters: ((dt: number, time: number) => void)[] = [];
  private disposers: (() => void)[] = [];
  /** Awakened right now (auras and other accessories react to it). */
  awake = false;
  /** Extra meshes shown only while awakened. */
  readonly awakenParts: THREE.Object3D[] = [];
  private flashT = 0;
  private emissiveBase = new THREE.Color(0x000000);
  private emissiveBaseI = 0;
  time = 0;
  /** World-space motion of the owner, for cloth-like accessories. */
  readonly motion = { vx: 0, vy: 0, vz: 0, facing: 0 };
  /** Base height of hips joint from ground. */
  readonly hipHeight: number;
  /**
   * Procedural layers on top of the authored pose, all driven by damped springs:
   * squash & stretch (root scale), hit flinch (spine/neck pitch & roll),
   * acceleration lean, and a vertex jiggle on impact.
   */
  /** Last hit taken: local direction it pushed toward (x right, z forward = pushed back) and strength. */
  readonly lastHit = { x: 0, z: 1, power: 0.5 };
  readonly springs = { squash: 0, squashV: 0, flinchX: 0, flinchXV: 0, flinchZ: 0, flinchZV: 0, leanX: 0, leanXV: 0 };
  private wobbleAmp = 0;
  private readonly wobbleU = { value: 0 };
  private readonly wobbleTU = { value: 0 };
  private prevMotion = { vx: 0, vz: 0, init: false };
  /** Extra uniform size multiplier (growth, transformations). */
  sizeMult = 1;
  /** Cel rim light: warm sky light normally, the element's colour while Awakened. */
  readonly rimColor = { value: new THREE.Color(0xfff0dc) };
  readonly rimStrength = { value: 0.34 };

  constructor(palette: Palette, build: Partial<Build> = {}) {
    this.palette = palette;
    this.build = { ...DEFAULT_BUILD, ...build };
    this.toonMat = toonMaterial(0xffffff, true);
    this.glowMat = glowMaterial(true);
    this.glowMat.color.setScalar(1.9); // glowing details bloom
    this.outlineMat = outlineMaterial(0x0b0610, 0.032);
    // Vertex jiggle on impact (mesh deformation), mirrored in the outline hull.
    this.outlineMat.uniforms.uWobble = this.wobbleU;
    this.outlineMat.uniforms.uWobbleT = this.wobbleTU;
    this.toonMat.onBeforeCompile = (sh) => {
      sh.uniforms.uWobble = this.wobbleU;
      sh.uniforms.uWobbleT = this.wobbleTU;
      sh.uniforms.uRimColor = this.rimColor;
      sh.uniforms.uRim = this.rimStrength;
      sh.uniforms.uSkin = SKIN_LIGHT;
      sh.vertexShader = `attribute vec3 outlineNormal;\n${WOBBLE_GLSL}\n${sh.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  transformed += wobbleOffset(position, outlineNormal);',
      );
      sh.fragmentShader = `${RIM_UNIFORMS_GLSL}\n${SKIN_UNIFORMS_GLSL}\n${sh.fragmentShader}`.replace('#include <opaque_fragment>', `${RIM_GLSL}\n${SKIN_GLSL}\n#include <opaque_fragment>`);
    };
    this.toonMat.customProgramCacheKey = () => 'toon-wobble-rim';
    const b = this.build;
    for (const j of JOINTS) {
      const g = new THREE.Group();
      g.name = j;
      this.joints[j] = g;
      this.rot[j] = new THREE.Vector3();
    }
    const J = this.joints;
    const ankle = b.bootH * 0.55;
    this.hipHeight = ankle + b.shin + b.thigh + 0.06;
    this.root.add(J.hips);
    J.hips.position.set(0, this.hipHeight, 0);
    J.hips.add(J.spine);
    J.spine.position.set(0, 0.12, 0);
    J.spine.add(J.neck);
    J.neck.position.set(0, b.torsoH, 0);
    const shoulderX = b.torsoW / 2 + b.armW / 2 + 0.01;
    J.spine.add(J.shoulderL, J.shoulderR);
    J.shoulderL.position.set(shoulderX, b.torsoH - 0.1, 0);
    J.shoulderR.position.set(-shoulderX, b.torsoH - 0.1, 0);
    J.shoulderL.add(J.elbowL);
    J.shoulderR.add(J.elbowR);
    J.elbowL.position.set(0, -b.upperArm, 0);
    J.elbowR.position.set(0, -b.upperArm, 0);
    J.elbowL.add(J.handL);
    J.elbowR.add(J.handR);
    J.handL.position.set(0, -b.foreArm, 0);
    J.handR.position.set(0, -b.foreArm, 0);
    const hipX = b.pelvisW / 2 - b.legW / 2 + 0.01;
    J.hips.add(J.hipL, J.hipR);
    J.hipL.position.set(hipX, -0.06, 0);
    J.hipR.position.set(-hipX, -0.06, 0);
    J.hipL.add(J.kneeL);
    J.hipR.add(J.kneeR);
    J.kneeL.position.set(0, -b.thigh, 0);
    J.kneeR.position.set(0, -b.thigh, 0);
    J.kneeL.add(J.footL);
    J.kneeR.add(J.footR);
    J.footL.position.set(0, -b.shin, 0);
    J.footR.position.set(0, -b.shin, 0);
    this.root.scale.setScalar(b.scale);
  }

  /** Add a vertex-colored toon piece to a joint (merged at finalize). */
  add(joint: JointName, geo: THREE.BufferGeometry): void {
    const arr = this.toonParts.get(joint) || [];
    arr.push(geo);
    this.toonParts.set(joint, arr);
  }

  /** Add an unlit glowing piece to a joint. */
  addGlow(joint: JointName, geo: THREE.BufferGeometry): void {
    const arr = this.glowParts.get(joint) || [];
    arr.push(geo);
    this.glowParts.set(joint, arr);
  }

  /** A rounded, softly shaded box part (characters). */
  box(joint: JointName, w: number, h: number, d: number, color: number, t?: Xform): void {
    this.add(joint, softBox(w, h, d, color, t));
  }

  /** A crisp-edged box part (tiny details, flat decals). */
  flat(joint: JointName, w: number, h: number, d: number, color: number, t?: Xform): void {
    this.add(joint, box(w, h, d, color, t));
  }

  /** A separately animated mesh (with outline) attached to a parent object. */
  dynamic(parent: THREE.Object3D, parts: THREE.BufferGeometry[], glow = false, outline = true): THREE.Mesh {
    const geo = merge(parts, outline);
    const mesh = new THREE.Mesh(geo, glow ? this.glowMat : this.toonMat);
    mesh.castShadow = !glow;
    if (outline && !glow) {
      const o = new THREE.Mesh(geo, this.outlineMat);
      o.name = 'outline';
      mesh.add(o);
    }
    parent.add(mesh);
    return mesh;
  }

  onUpdate(fn: (dt: number, time: number) => void): void {
    this.updaters.push(fn);
  }

  /** Extra cleanup when the rig is disposed (accessory materials). */
  onDispose(fn: () => void): void {
    this.disposers.push(fn);
  }

  /** Merge all static parts per joint into single meshes. */
  finalize(): this {
    for (const j of JOINTS) {
      const tp = this.toonParts.get(j);
      if (tp && tp.length) {
        const geo = merge(tp, true);
        const mesh = new THREE.Mesh(geo, this.toonMat);
        mesh.castShadow = true;
        const o = new THREE.Mesh(geo, this.outlineMat);
        o.name = 'outline';
        mesh.add(o);
        this.joints[j].add(mesh);
      }
      const gp = this.glowParts.get(j);
      if (gp && gp.length) {
        const geo = merge(gp, false);
        const mesh = new THREE.Mesh(geo, this.glowMat);
        this.joints[j].add(mesh);
      }
    }
    this.toonParts.clear();
    this.glowParts.clear();
    for (const p of this.awakenParts) p.visible = false;
    return this;
  }

  setAwakened(on: boolean, glowColor: number): void {
    this.awake = on;
    for (const p of this.awakenParts) p.visible = on;
    this.rimColor.value.setHex(on ? glowColor : 0xfff0dc);
    this.rimStrength.value = on ? 0.9 : 0.34;
    if (on) {
      this.emissiveBase.setHex(glowColor);
      this.emissiveBaseI = 0.28;
      (this.outlineMat.uniforms.color.value as THREE.Color).copy(shade(glowColor, -0.25));
      this.outlineMat.uniforms.thickness.value = 0.045;
    } else {
      this.emissiveBaseI = 0;
      (this.outlineMat.uniforms.color.value as THREE.Color).setHex(0x0b0610);
      this.outlineMat.uniforms.thickness.value = 0.032;
    }
  }

  /** Brief white flash when taking a hit. */
  flash(t = 0.12): void {
    this.flashT = Math.max(this.flashT, t);
  }

  /** Kick the squash & stretch spring: positive stretches tall, negative squashes. */
  squash(v: number): void {
    this.springs.squashV += v;
  }

  /**
   * Hit reaction: knock the upper body away from a hit coming from the local
   * direction (x right, z forward) with the given strength, plus a jiggle.
   */
  flinch(localX: number, localZ: number, strength: number): void {
    this.lastHit.x = localX;
    this.lastHit.z = localZ;
    this.lastHit.power = strength;
    const s = this.springs;
    s.flinchXV += -localZ * strength * 6;
    s.flinchZV += localX * strength * 6;
    this.wobbleAmp = Math.max(this.wobbleAmp, Math.min(0.05, 0.012 + strength * 0.02));
  }

  private stepSprings(dt: number): void {
    const s = this.springs;
    const h = Math.min(dt, 1 / 30);
    // Semi-implicit damped springs toward rest (k = stiffness, c = damping).
    const spring = (x: number, v: number, k: number, c: number): [number, number] => {
      v += (-k * x - c * v) * h;
      return [x + v * h, v];
    };
    [s.squash, s.squashV] = spring(s.squash, s.squashV, 260, 15);
    [s.flinchX, s.flinchXV] = spring(s.flinchX, s.flinchXV, 170, 13);
    [s.flinchZ, s.flinchZV] = spring(s.flinchZ, s.flinchZV, 170, 13);
    // Acceleration lean: the torso lags behind speed changes along the facing.
    const m = this.motion;
    if (this.prevMotion.init && dt > 0) {
      const ax = (m.vx - this.prevMotion.vx) / dt;
      const az = (m.vz - this.prevMotion.vz) / dt;
      const fwdA = ax * Math.sin(m.facing) + az * Math.cos(m.facing);
      s.leanXV += Math.max(-60, Math.min(60, fwdA)) * 0.0045;
    }
    this.prevMotion.vx = m.vx;
    this.prevMotion.vz = m.vz;
    this.prevMotion.init = true;
    [s.leanX, s.leanXV] = spring(s.leanX, s.leanXV, 90, 12);
    s.squash = Math.max(-0.22, Math.min(0.22, s.squash));
    s.flinchX = Math.max(-0.55, Math.min(0.55, s.flinchX));
    s.flinchZ = Math.max(-0.55, Math.min(0.55, s.flinchZ));
    s.leanX = Math.max(-0.25, Math.min(0.25, s.leanX));
    // Jiggle decays fast.
    this.wobbleAmp *= Math.exp(-h * 9);
    if (this.wobbleAmp < 1e-4) this.wobbleAmp = 0;
    this.wobbleU.value = this.wobbleAmp;
    this.wobbleTU.value = this.time;
  }

  applyPose(): void {
    for (const j of JOINTS) {
      const r = this.rot[j];
      this.joints[j].rotation.set(r.x, r.y, r.z);
    }
    const a = this.acro;
    if (a.flip || a.roll) this.joints.hips.rotation.set(this.rot.hips.x + a.flip, this.rot.hips.y, this.rot.hips.z + a.roll);
    this.joints.hips.position.y = this.hipHeight + this.hipsY + a.hop;
    this.joints.hips.position.z = this.hipsZ;
    this.joints.hips.position.x = this.hipsX;
    // Procedural layers (additive): flinch + lean on spine and neck.
    const s = this.springs;
    const sp = this.joints.spine.rotation;
    sp.x += s.flinchX * 0.7 + s.leanX;
    sp.z += s.flinchZ * 0.7;
    const nk = this.joints.neck.rotation;
    nk.x += s.flinchX * 0.45 - s.leanX * 0.5;
    nk.z += s.flinchZ * 0.4;
    // Squash & stretch around the feet, volume-preserving-ish.
    const base = this.build.scale * this.sizeMult;
    const q = s.squash;
    this.root.scale.set(base * (1 - q * 0.5), base * (1 + q), base * (1 - q * 0.5));
  }

  update(dt: number): void {
    this.time += dt;
    this.stepSprings(dt);
    for (const u of this.updaters) u(dt, this.time);
    if (this.flashT > 0) this.flashT -= dt;
    const pulse = this.emissiveBaseI > 0 ? this.emissiveBaseI * (0.8 + 0.2 * Math.sin(this.time * 8)) : 0;
    if (this.flashT > 0) {
      this.toonMat.emissive.setRGB(1, 0.96, 0.9);
      this.toonMat.emissiveIntensity = Math.min(0.7, this.flashT * 6);
    } else {
      this.toonMat.emissive.copy(this.emissiveBase);
      this.toonMat.emissiveIntensity = pulse;
    }
  }

  worldPos(joint: JointName, out: THREE.Vector3): THREE.Vector3 {
    return this.joints[joint].getWorldPosition(out);
  }

  dispose(): void {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    this.toonMat.dispose();
    this.glowMat.dispose();
    this.outlineMat.dispose();
    for (const fn of this.disposers) fn();
    this.disposers.length = 0;
  }
}

export interface FigureOptions {
  /** Skip default head so a character can build a custom one. */
  customHead?: boolean;
  gloves?: number;
  torsoColor?: number;
  beltColor?: number;
  upperArmColor?: number;
  foreArmColor?: number;
  thighColor?: number;
  shinColor?: number;
  hairStyle?: 'crop' | 'swept' | 'spiky' | 'long' | 'none' | 'bald';
  collar?: number;
  eyeGlow?: boolean;
  /** A mask covers the lower face: skip the mouth. */
  faceCover?: boolean;
}

/** Builds the shared chunky "toy figure" body onto a rig. */
export function buildFigure(rig: Rig, o: FigureOptions = {}): void {
  const p = rig.palette;
  const b = rig.build;
  const torso = o.torsoColor ?? p.primary;
  const dk = (c: number, k: number) => shade(c, -k).getHex();
  // Pelvis + belt with buckle and belt loops
  rig.box('hips', b.pelvisW, 0.3, b.torsoD * 0.92, p.secondary, { y: 0.02 });
  const belt = o.beltColor ?? p.dark;
  rig.box('hips', b.pelvisW + 0.04, 0.1, b.torsoD * 0.98, belt, { y: 0.14 });
  rig.box('hips', 0.16, 0.1, 0.05, p.accent, { y: 0.14, z: b.torsoD * 0.5 });
  rig.flat('hips', 0.08, 0.05, 0.02, dk(p.accent, 0.35), { y: 0.14, z: b.torsoD * 0.5 + 0.025 });
  for (const sx of [-1, 1]) rig.flat('hips', 0.035, 0.12, 0.02, dk(belt, 0.25), { x: sx * b.pelvisW * 0.3, y: 0.14, z: b.torsoD * 0.49 + 0.005 });
  // Seat seam
  rig.flat('hips', 0.02, 0.2, 0.02, dk(p.secondary, 0.22), { y: -0.04, z: -b.torsoD * 0.46 - 0.002 });
  // Torso: slightly tapered chest block + abdomen, with a hem and shoulder seams
  rig.box('spine', b.torsoW * 0.86, b.torsoH * 0.45, b.torsoD * 0.9, torso, { y: b.torsoH * 0.22 });
  rig.box('spine', b.torsoW, b.torsoH * 0.58, b.torsoD, torso, { y: b.torsoH * 0.7 });
  rig.box('spine', b.torsoW * 0.9, 0.06, b.torsoD * 0.94, dk(torso, 0.18), { y: 0.03 });
  rig.flat('spine', b.torsoW * 0.5, 0.02, 0.02, dk(torso, 0.2), { y: b.torsoH * 0.55, z: b.torsoD / 2 + 0.004 });
  rig.flat('spine', 0.02, b.torsoH * 0.36, 0.02, dk(torso, 0.2), { y: b.torsoH * 0.2, z: b.torsoD * 0.45 + 0.004 });
  for (const sx of [-1, 1]) rig.flat('spine', 0.02, b.torsoH * 0.5, b.torsoD * 0.9, dk(torso, 0.15), { x: sx * (b.torsoW / 2 + 0.002), y: b.torsoH * 0.62 });
  if (o.collar !== undefined) {
    rig.box('spine', b.torsoW * 0.7, 0.1, b.torsoD * 0.9, o.collar, { y: b.torsoH + 0.02 });
    rig.box('spine', b.torsoW * 0.74, 0.03, b.torsoD * 0.94, dk(o.collar, 0.2), { y: b.torsoH - 0.02 });
  }
  // Neck
  rig.box('neck', 0.2, 0.12, 0.2, p.skin, { y: 0.04 });
  if (!o.customHead) buildHead(rig, o);
  // Arms
  for (const side of ['L', 'R'] as const) {
    const sh = `shoulder${side}` as JointName;
    const el = `elbow${side}` as JointName;
    const ha = `hand${side}` as JointName;
    const inner = side === 'L' ? -1 : 1;
    const upper = o.upperArmColor ?? p.skin;
    const fore = o.foreArmColor ?? p.skin;
    const glove = o.gloves ?? p.dark;
    rig.box(sh, b.armW * 1.25, 0.2, b.armW * 1.25, torso, { y: -0.04 });
    rig.box(sh, b.armW * 1.28, 0.035, b.armW * 1.28, dk(torso, 0.2), { y: -0.135 });
    rig.box(sh, b.armW, b.upperArm, b.armW, upper, { y: -b.upperArm / 2 });
    // Elbow joint fills the gap when the arm bends.
    rig.box(el, b.armW * 0.96, b.armW * 0.9, b.armW * 0.96, fore, { y: 0 });
    rig.box(el, b.armW * 0.95, b.foreArm, b.armW * 0.95, fore, { y: -b.foreArm / 2 });
    // Fist: cuff, palm, curled fingers, knuckles and thumb.
    const hs = b.handS;
    rig.box(ha, hs * 1.04, 0.06, hs * 1.04, dk(glove, 0.12), { y: 0.04 });
    rig.box(ha, hs, hs * 0.92, hs, glove, { y: -hs / 2 + 0.02 });
    for (let i = 0; i < 4; i++) {
      const fx = (i - 1.5) * hs * 0.235;
      rig.box(ha, hs * 0.22, hs * 0.36, hs * 0.2, glove, { x: fx, y: -hs * 0.62, z: hs * 0.46 });
      rig.flat(ha, hs * 0.2, 0.012, hs * 0.18, dk(glove, 0.25), { x: fx, y: -hs * 0.45, z: hs * 0.47 });
    }
    rig.flat(ha, hs * 0.92, 0.018, 0.02, dk(glove, 0.3), { y: -hs * 0.83, z: hs * 0.5 + 0.004 });
    rig.box(ha, hs * 0.32, hs * 0.5, hs * 0.55, glove, { x: inner * hs * 0.46, y: -hs * 0.24, z: hs * 0.14 });
  }
  // Legs
  for (const side of ['L', 'R'] as const) {
    const hp = `hip${side}` as JointName;
    const kn = `knee${side}` as JointName;
    const ft = `foot${side}` as JointName;
    const thighC = o.thighColor ?? p.secondary;
    const shinC = o.shinColor ?? p.dark;
    rig.box(hp, b.legW, b.thigh + 0.06, b.legW * 1.05, thighC, { y: -b.thigh / 2 });
    rig.flat(hp, 0.018, b.thigh * 0.8, 0.018, dk(thighC, 0.2), { x: (side === 'L' ? 1 : -1) * (b.legW / 2 + 0.002), y: -b.thigh / 2 });
    rig.box(kn, b.legW * 0.98, b.legW * 0.9, b.legW * 1.02, shinC, { y: 0 });
    rig.box(kn, b.legW * 0.95, b.shin, b.legW, shinC, { y: -b.shin / 2 });
    rig.box(kn, b.legW * 1.04, 0.05, b.legW * 1.08, dk(shinC, 0.18), { y: -b.shin + 0.04 });
    const ankle = b.bootH * 0.55;
    rig.box(ft, b.bootW, b.bootH, b.bootL, p.boots, { y: -ankle + b.bootH / 2, z: b.bootL * 0.16 });
    rig.box(ft, b.bootW * 1.06, b.bootH * 0.4, b.bootW * 1.02, p.boots, { y: -ankle + b.bootH + 0.02, z: 0 });
    rig.flat(ft, b.bootW * 1.04, 0.06, b.bootL * 1.02, shade(p.boots, -0.12).getHex(), { y: -ankle + 0.03, z: b.bootL * 0.16 });
    // Toe cap and laces
    rig.box(ft, b.bootW * 1.02, b.bootH * 0.5, b.bootL * 0.26, shade(p.boots, 0.1).getHex(), { y: -ankle + b.bootH * 0.3, z: b.bootL * 0.16 + b.bootL * 0.38 });
    for (const lz of [0.04, 0.12]) rig.flat(ft, b.bootW * 0.55, 0.02, 0.035, shade(p.boots, 0.35).getHex(), { y: -ankle + b.bootH + 0.002, z: b.bootL * 0.16 + lz });
  }
}

export function buildHead(rig: Rig, o: FigureOptions = {}): void {
  const p = rig.palette;
  const b = rig.build;
  const hy = b.headH / 2 + 0.08;
  rig.box('neck', b.headW, b.headH, b.headW * 0.95, p.skin, { y: hy });
  const ey = hy + 0.02;
  const ez = b.headW * 0.475 + 0.005;
  const skinDk = shade(p.skin, -0.12).getHex();
  // Ears and mouth
  for (const sx of [-1, 1]) {
    rig.box('neck', 0.06, 0.12, 0.09, p.skin, { x: sx * (b.headW / 2 + 0.02), y: hy - 0.01, z: -0.02 });
    rig.flat('neck', 0.012, 0.07, 0.05, skinDk, { x: sx * (b.headW / 2 + 0.052), y: hy - 0.01, z: -0.02 });
  }
  if (!o.faceCover) rig.flat('neck', 0.11, 0.022, 0.012, shade(p.skin, -0.42).getHex(), { y: ey - 0.16, z: ez + 0.002 });
  // Eyes: whites, coloured iris, pupil and a glint (or glowing slits)
  const iris = new THREE.Color(p.eyes).lerp(new THREE.Color(0x140c10), 0.45).getHex();
  for (const sx of [-1, 1]) {
    if (o.eyeGlow) {
      rig.addGlow('neck', box(0.09, 0.07, 0.02, p.eyes, { x: sx * 0.11, y: ey, z: ez }));
    } else {
      rig.flat('neck', 0.1, 0.11, 0.014, 0xf6f2ea, { x: sx * 0.11, y: ey, z: ez });
      rig.flat('neck', 0.065, 0.085, 0.014, iris, { x: sx * 0.11 - sx * 0.004, y: ey - 0.008, z: ez + 0.006 });
      rig.flat('neck', 0.035, 0.05, 0.012, 0x0c0608, { x: sx * 0.11 - sx * 0.004, y: ey - 0.008, z: ez + 0.012 });
      rig.addGlow('neck', box(0.026, 0.026, 0.01, 0xffffff, { x: sx * 0.11 + 0.016, y: ey + 0.022, z: ez + 0.016 }));
    }
    rig.flat('neck', 0.12, 0.03, 0.02, shade(p.hair, -0.1).getHex(), { x: sx * 0.11, y: ey + 0.09, z: ez, rz: sx * -0.12 });
  }
  const style = o.hairStyle ?? 'crop';
  const hc = p.hair;
  const top = hy + b.headH / 2;
  // Sideburns frame the face for every style with hair.
  if (style !== 'none' && style !== 'bald') for (const sx of [-1, 1]) rig.box('neck', 0.05, b.headH * 0.35, 0.1, hc, { x: sx * (b.headW / 2 + 0.01), y: top - b.headH * 0.24, z: -0.06 });
  if (style === 'crop') {
    rig.box('neck', b.headW + 0.04, 0.12, b.headW + 0.02, hc, { y: top + 0.03 });
    rig.box('neck', b.headW + 0.04, b.headH * 0.5, 0.1, hc, { y: top - b.headH * 0.22, z: -b.headW * 0.46 });
    rig.box('neck', b.headW * 0.9, 0.06, 0.08, hc, { y: top - 0.02, z: b.headW * 0.44 });
  } else if (style === 'swept') {
    rig.box('neck', b.headW + 0.06, 0.14, b.headW + 0.04, hc, { y: top + 0.04 });
    rig.box('neck', b.headW + 0.06, b.headH * 0.7, 0.12, hc, { y: top - b.headH * 0.3, z: -b.headW * 0.46 });
    rig.box('neck', b.headW * 0.6, 0.12, 0.3, hc, { x: 0.08, y: top + 0.1, z: 0.1, rz: -0.25 });
    rig.box('neck', b.headW * 0.4, 0.08, 0.2, shade(hc, 0.12).getHex(), { x: 0.1, y: top + 0.15, z: 0.12, rz: -0.3 });
  } else if (style === 'spiky') {
    rig.box('neck', b.headW + 0.04, 0.1, b.headW + 0.02, hc, { y: top + 0.02 });
    for (let i = 0; i < 5; i++) {
      rig.box('neck', 0.12, 0.26, 0.12, hc, { x: -0.18 + i * 0.09, y: top + 0.14, z: -0.05 - (i % 2) * 0.08, rx: -0.5, rz: (i - 2) * 0.25 });
    }
    for (let i = 0; i < 3; i++) rig.box('neck', 0.1, 0.16, 0.1, hc, { x: -0.1 + i * 0.1, y: top + 0.04, z: b.headW * 0.4, rx: 0.5, rz: (i - 1) * 0.3 });
  } else if (style === 'long') {
    rig.box('neck', b.headW + 0.06, 0.14, b.headW + 0.04, hc, { y: top + 0.04 });
    rig.box('neck', b.headW + 0.08, b.headH + 0.2, 0.14, hc, { y: top - b.headH * 0.55, z: -b.headW * 0.46 });
    for (const sx of [-1, 1]) rig.box('neck', 0.08, b.headH * 0.85, b.headW * 0.7, hc, { x: sx * (b.headW / 2 + 0.03), y: top - b.headH * 0.42, z: -0.06 });
    rig.box('neck', b.headW * 0.8, 0.07, 0.08, hc, { y: top - 0.03, z: b.headW * 0.45 });
  }
}

/** Attaches the rig's outline normals to a dynamic geometry built after finalize. */
export function withOutline(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  return addOutlineNormals(geo);
}
