import * as THREE from 'three';
import { clamp, damp, dampAngle, noise1, wrapAngle, yawOf } from '../core/math';

export type RaycastFn = (origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number) => number | null;

const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _want = new THREE.Vector3();
const _look = new THREE.Vector3();
const _d = new THREE.Vector3();
const _v = new THREE.Vector3();

/** Third-person over-the-shoulder camera with lock-on, collision, shake and orbit modes. */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  yaw = 0;
  pitch = -0.22;
  distance = 6.4;
  shoulder = 0.9;
  height = 1.35;
  mode: 'follow' | 'orbit' = 'follow';
  shakeScale = 1;
  /** Other rigs that share this rig's shake and FOV kicks (split-screen). */
  readonly linked: CameraRig[] = [];
  private trauma = 0;
  private time = 0;
  private focus = new THREE.Vector3();
  private dist = 6.4;
  private fovBase = 68;
  private fovKick = 0;
  /** Camera recoil (positional kick + pitch) on heavy hits, sprung back to rest. */
  private recoilP = new THREE.Vector3();
  private recoilV = new THREE.Vector3();
  private recoilPitch = 0;
  private recoilPitchV = 0;
  /** Air combo framing: the juggled target (null when none). The camera pulls back, tilts toward it and shifts its focus a little its way. */
  comboTarget: THREE.Vector3 | null = null;
  private comboK = 0;
  private comboPitch = 0;
  private comboShift = new THREE.Vector3();
  /** 0..1 flight speed of the followed fighter: widens the FOV and pulls back. */
  speedFx = 0;
  private speedFxS = 0;
  private orbitAngle = 0;
  orbitCenter = new THREE.Vector3(0, 0, 0);
  orbitRadius = 34;
  orbitHeight = 14;
  orbitSpeed = 0.06;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(this.fovBase, aspect, 0.1, 900);
    this.camera.position.set(0, 12, 30);
  }

  /** Finishing-KO shot: a slow orbit around a (moving) target that overrides the follow camera. */
  private cine: { target: THREE.Vector3; t: number; dur: number; angle: number } | null = null;

  cinematic(target: THREE.Vector3, dur: number, fromYaw = this.yaw): void {
    this.cine = { target, t: 0, dur, angle: -fromYaw + Math.PI / 2 + 0.9 };
  }

  get inCinematic(): boolean {
    return this.cine !== null;
  }

  addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
    for (const r of this.linked) r.addTrauma(amount);
  }

  /** Knock the camera along a world direction (the hit direction) by `amount` meters-ish. */
  recoil(dir: THREE.Vector3, amount: number): void {
    this.recoilV.addScaledVector(_d.copy(dir).setY(0).normalize(), amount * 14);
    this.recoilV.y += amount * 4;
    this.recoilPitchV += amount * 0.9;
    for (const r of this.linked) r.recoil(dir, amount);
  }

  /** Positive widens the view (speed punch), negative zooms in (ultimate punch-in). */
  kickFov(amount: number): void {
    this.fovKick = amount >= 0 ? Math.max(this.fovKick, amount) : Math.min(this.fovKick, amount);
    for (const r of this.linked) r.kickFov(amount);
  }

  look(dx: number, dy: number, sensitivity: number, invertY: boolean): void {
    const k = 0.0024 * sensitivity;
    this.yaw = wrapAngle(this.yaw - dx * k);
    this.pitch = clamp(this.pitch - dy * k * (invertY ? -1 : 1), -1.15, 0.55);
  }

  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  aimDir(out = new THREE.Vector3()): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize();
  }

  snapBehind(yaw: number): void {
    this.yaw = yaw;
    this.pitch = -0.22;
  }

  update(dt: number, focus: THREE.Vector3 | null, lockPos: THREE.Vector3 | null, raycast: RaycastFn | null): void {
    this.time += dt;
    const cam = this.camera;
    const C = this.cine;
    if (C) {
      C.t += dt;
      const k = Math.min(1, C.t / C.dur);
      const e = 1 - Math.pow(1 - k, 3);
      const a = C.angle + e * 0.9;
      const r = 6.2 - e * 1.8;
      const ty = Math.max(C.target.y, -2);
      cam.position.set(C.target.x + Math.cos(a) * r, ty + 1.4 + (1 - e) * 1.4, C.target.z + Math.sin(a) * r);
      cam.lookAt(C.target.x, ty + 0.6, C.target.z);
      if (C.t >= C.dur) this.cine = null;
    } else if (this.mode === 'orbit' || !focus) {
      this.orbitAngle += dt * this.orbitSpeed;
      cam.position.set(
        this.orbitCenter.x + Math.cos(this.orbitAngle) * this.orbitRadius,
        this.orbitCenter.y + this.orbitHeight,
        this.orbitCenter.z + Math.sin(this.orbitAngle) * this.orbitRadius,
      );
      cam.lookAt(this.orbitCenter.x, this.orbitCenter.y + 1.5, this.orbitCenter.z);
    } else {
      if (this.focus.lengthSq() === 0) this.focus.copy(focus);
      // Air combo framing eases in and out.
      const ct = this.comboTarget;
      this.comboK += ((ct ? 1 : 0) - this.comboK) * damp(ct ? 5 : 2.5, dt);
      if (ct) {
        _d.subVectors(ct, focus);
        const hd = Math.max(1, Math.hypot(_d.x, _d.z));
        this.comboShift.lerp(_v.set(_d.x * 0.3, Math.max(0, _d.y) * 0.4, _d.z * 0.3), damp(6, dt));
        const wantP = clamp(Math.atan2(ct.y - focus.y, hd) * 0.35, -0.05, 0.3);
        this.comboPitch += (wantP - this.comboPitch) * damp(5, dt);
      }
      this.focus.lerp(_v.copy(focus).addScaledVector(this.comboShift, this.comboK), damp(18, dt));
      if (lockPos) {
        _d.subVectors(lockPos, this.focus);
        const hd = Math.hypot(_d.x, _d.z);
        if (hd > 0.5) {
          this.yaw = dampAngle(this.yaw, yawOf(_d.x, _d.z), 7, dt);
          const wantPitch = clamp(Math.atan2(_d.y - 0.4, hd) * 0.5 - 0.2, -0.75, 0.35);
          this.pitch += (wantPitch - this.pitch) * damp(4, dt);
        }
      }
      const pitch = clamp(this.pitch + this.comboPitch * this.comboK, -1.2, 0.6);
      _f.set(Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(this.yaw) * Math.cos(pitch));
      _r.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
      _pivot.copy(this.focus).y += this.height;
      _pivot.addScaledVector(_r, this.shoulder);
      this.speedFxS += (this.speedFx - this.speedFxS) * damp(3, dt);
      let want = this.distance + this.speedFxS * 1.6 + this.comboK * 1.6;
      if (raycast) {
        _d.copy(_f).multiplyScalar(-1);
        const hit = raycast(_pivot, _d, want + 0.4);
        if (hit !== null) want = Math.max(1.2, hit - 0.4);
      }
      // Pull in quickly, ease back out.
      this.dist += (want - this.dist) * damp(want < this.dist ? 25 : 4, dt);
      _want.copy(_pivot).addScaledVector(_f, -this.dist);
      if (_want.y < -4 && focus.y > -2) _want.y = -4;
      cam.position.copy(_want);
      _look.copy(_pivot).addScaledVector(_f, 12);
      cam.lookAt(_look);
    }
    // Recoil spring
    {
      const h = Math.min(dt, 1 / 30);
      this.recoilV.addScaledVector(this.recoilP, -220 * h).multiplyScalar(Math.max(0, 1 - 18 * h));
      this.recoilP.addScaledVector(this.recoilV, h);
      this.recoilPitchV += (-180 * this.recoilPitch - 16 * this.recoilPitchV) * h;
      this.recoilPitch += this.recoilPitchV * h;
      if (this.mode !== 'orbit') {
        cam.position.add(this.recoilP);
        cam.rotateX(this.recoilPitch * 0.08);
      }
    }
    // Screen shake (trauma^2 falloff)
    const sh = this.trauma * this.trauma * this.shakeScale;
    if (sh > 0.0001) {
      const t = this.time * 32;
      cam.position.x += noise1(t, 1) * sh * 0.55;
      cam.position.y += noise1(t, 2) * sh * 0.45;
      cam.position.z += noise1(t, 3) * sh * 0.55;
      cam.rotation.z += noise1(t, 4) * sh * 0.05;
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    this.fovKick -= Math.sign(this.fovKick) * Math.min(Math.abs(this.fovKick), dt * (this.fovKick < 0 ? 9 : 18));
    const fov = this.fovBase + this.fovKick + this.speedFxS * 10;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * damp(10, dt);
      cam.updateProjectionMatrix();
    }
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
