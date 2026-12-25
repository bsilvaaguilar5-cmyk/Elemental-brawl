// Touch input state. The on-screen controls (src/mobile/controls.ts) write to it
// and the single-player input source reads it next to the keyboard and gamepad.
import { input, type Action } from './input';
import { settings } from './settings';

export type TouchHold = 'm1' | 'jump' | 'block' | 'descend';

/** Stick push (0..1) past which the fighter sprints. */
const SPRINT_PUSH = 0.93;
const DEADZONE = 0.14;
/** Camera pixels per finger pixel: half a phone screen turns the camera about 180 degrees. */
const LOOK_GAIN = 3.2;

class TouchState {
  /** Touch controls are in use (set once at startup on phones and tablets). */
  enabled = false;
  readonly held = new Set<TouchHold>();
  private stick = { x: 0, y: 0 };
  private presses = new Map<Action, number>();
  private pending = { dx: 0, dy: 0 };
  private frame = { dx: 0, dy: 0 };

  setStick(x: number, y: number): void {
    this.stick.x = x;
    this.stick.y = y;
  }

  press(a: Action): void {
    if (input.gameplay) this.presses.set(a, performance.now());
  }

  drag(dx: number, dy: number): void {
    this.pending.dx += dx;
    this.pending.dy += dy;
  }

  releaseAll(): void {
    this.held.clear();
    this.presses.clear();
    this.setStick(0, 0);
    this.pending = { dx: 0, dy: 0 };
  }

  /** Once per frame: hand over the finger travel since the last one. */
  poll(): void {
    this.frame = this.pending;
    this.pending = { dx: 0, dy: 0 };
  }

  moveAxes(): { x: number; y: number } {
    const m = Math.hypot(this.stick.x, this.stick.y);
    if (m < DEADZONE) return { x: 0, y: 0 };
    const k = Math.min(1, (m - DEADZONE) / (0.8 - DEADZONE)) / m;
    return { x: this.stick.x * k, y: this.stick.y * k };
  }

  get sprint(): boolean {
    return Math.hypot(this.stick.x, this.stick.y) > SPRINT_PUSH;
  }

  buffered(a: Action, windowMs = 160): boolean {
    const t = this.presses.get(a);
    return t !== undefined && performance.now() - t <= windowMs;
  }

  consume(a: Action): void {
    this.presses.delete(a);
  }

  look(): { dx: number; dy: number } {
    const k = LOOK_GAIN * settings.get('sensitivity');
    return { dx: this.frame.dx * k, dy: this.frame.dy * k };
  }

  rumble(strong: number, weak: number, ms: number): void {
    if (this.enabled && settings.get('vibration') && Math.max(strong, weak) > 0.25) navigator.vibrate?.(Math.min(60, ms * 0.4));
  }
}

export const touch = new TouchState();
