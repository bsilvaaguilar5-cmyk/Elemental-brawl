// Ultra costs a lot of GPU time per pixel. When a computer can't keep up, this
// lowers the internal resolution a step at a time; every effect stays on.
const STEPS = [1, 0.85, 0.72, 0.6];
/** Frames slower than this on average (about 45 fps) trigger a step down. */
const SLOW_MS = 22;
const WINDOW = 45;
const WARMUP = 90;

export class ResolutionGovernor {
  private step = 0;
  private wait = WARMUP;
  private n = 0;
  private sum = 0;

  get scale(): number {
    return STEPS[this.step];
  }

  /** Back to full resolution (quality changed). */
  reset(): void {
    this.step = 0;
    this.settle();
  }

  /** Skip the hitches right after a match loads or the resolution changes. */
  settle(): void {
    this.wait = WARMUP;
    this.n = 0;
    this.sum = 0;
  }

  /** Feed one frame's real duration; true when the resolution should drop. */
  frame(ms: number): boolean {
    // Long stalls are loading or a hidden window, not rendering speed.
    if (ms > 250) return false;
    if (this.wait > 0) {
      this.wait--;
      return false;
    }
    this.sum += ms;
    if (++this.n < WINDOW) return false;
    const slow = this.sum / this.n > SLOW_MS;
    this.n = 0;
    this.sum = 0;
    if (!slow || this.step >= STEPS.length - 1) return false;
    this.step++;
    this.settle();
    return true;
  }
}
