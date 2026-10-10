import { type Action } from '../core/input';
import { kbmSource, type InputSource } from '../core/sources';
import { clamp, yawOf } from '../core/math';
import { GLOBAL as G } from '../config/characters';
import type { Controller, Fighter, PressAction } from '../combat/fighter';
import type { CameraRig } from '../render/cameraRig';
import type { Match } from './match';

const MAP: [Action, PressAction][] = [
  ['m1', 'm1'],
  ['jump', 'jump'],
  ['dash', 'dash'],
  ['skill1', 'skill1'],
  ['skill2', 'skill2'],
  ['skill3', 'skill3'],
  ['skill4', 'skill4'],
  ['heavy', 'heavy'],
  ['grab', 'grab'],
  ['awaken', 'awaken'],
];

/** A human player on this machine: their fighter, camera, input and lock-on. */
export interface LocalPlayer {
  index: number;
  fighter: Fighter;
  rig: CameraRig;
  source: InputSource;
  lock: Fighter | null;
  /** Horizontal slice of the screen this player's view uses (0..1). */
  view: { x0: number; w: number };
}

/** Turns keyboard/mouse (or a couch input source) into a fighter intent, relative to the camera. */
export class PlayerController implements Controller {
  constructor(
    private match: Match,
    private local: LocalPlayer | null = null,
  ) {}

  update(f: Fighter, _dt: number): void {
    const I = f.intent;
    const src = this.local?.source ?? kbmSource;
    const cam = this.local?.rig ?? this.match.camRig;
    const ax = src.moveAxes();
    const yaw = cam.yaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = -Math.cos(yaw);
    const rz = Math.sin(yaw);
    let mx = fx * ax.y + rx * ax.x;
    let mz = fz * ax.y + rz * ax.x;
    const l = Math.hypot(mx, mz);
    if (l > 1) {
      mx /= l;
      mz /= l;
    }
    I.move.set(mx, mz);
    I.sprint = src.sprint && ax.y > 0;
    I.jumpHeld = src.jumpHeld;
    I.descend = src.descendHeld;
    I.down = src.downHeld;
    I.m1Held = src.m1Held;
    I.block = src.blockHeld;
    const lock = this.local ? this.local.lock : this.match.lockTarget;
    f.lockTarget = lock && lock.alive ? lock : null;
    if (lock && lock.alive) {
      const dx = lock.pos.x - f.pos.x;
      const dz = lock.pos.z - f.pos.z;
      I.aimYaw = yawOf(dx, dz);
      I.aimPitch = clamp(Math.atan2(lock.pos.y - f.pos.y, Math.hypot(dx, dz)), -0.6, 0.6);
      I.target = lock;
    } else {
      I.aimYaw = yaw;
      I.aimPitch = cam.pitch + 0.22;
      I.target = null;
    }
    for (const [a, p] of MAP) {
      if (src.buffered(a)) {
        I.press[p] = G.input.buffer;
        src.consume(a);
      }
    }
  }
}
