import { input, type Action } from '../core/input';
import { clamp, yawOf } from '../core/math';
import type { Controller, Fighter, PressAction } from '../combat/fighter';
import type { Match } from './match';

const MAP: [Action, PressAction][] = [
  ['m1', 'm1'],
  ['jump', 'jump'],
  ['dash', 'dash'],
  ['skill1', 'skill1'],
  ['skill2', 'skill2'],
  ['skill3', 'skill3'],
  ['skill4', 'skill4'],
  ['special', 'special'],
  ['awaken', 'awaken'],
];

/** Turns keyboard/mouse input into a fighter intent, relative to the camera. */
export class PlayerController implements Controller {
  constructor(private match: Match) {}

  update(f: Fighter, _dt: number): void {
    const I = f.intent;
    const cam = this.match.camRig;
    const ax = input.moveAxes();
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
    I.sprint = input.sprint && ax.y > 0;
    I.jumpHeld = input.jumpHeld;
    I.descend = input.descendHeld;
    I.m1Held = input.m1Held;
    I.block = input.blockHeld;
    const lock = this.match.lockTarget;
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
      if (input.buffered(a)) {
        I.press[p] = 0.22;
        input.consume(a);
      }
    }
  }
}
