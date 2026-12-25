// The size the game lays itself out for. On a computer that is the window. On a
// phone the interface is laid out on a larger landscape page that is then scaled
// (and turned sideways when the phone is upright) to fill the real screen, so
// menus and HUD keep their desktop proportions.

/** Smallest landscape page the menus and HUD fit on, in CSS pixels. */
const PAGE_MIN_W = 1060;
const PAGE_MIN_H = 520;

class Viewport {
  width = window.innerWidth;
  height = window.innerHeight;
  /** Real pixels per page pixel. */
  scale = 1;
  /** The page is turned 90 degrees because the phone is held upright. */
  rotated = false;
  private fitted = false;
  private listeners: (() => void)[] = [];

  constructor() {
    window.addEventListener('resize', () => this.refresh());
  }

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  /** Switch to the scaled landscape page (touch screens). */
  fit(): void {
    this.fitted = true;
    // iOS reports the new size a moment after the turn.
    window.addEventListener('orientationchange', () => setTimeout(() => this.refresh(), 300));
    window.visualViewport?.addEventListener('resize', () => this.refresh());
    this.refresh();
  }

  refresh(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.fitted) {
      this.rotated = h > w;
      const long = Math.max(w, h);
      const short = Math.min(w, h);
      this.scale = Math.min(1, short / PAGE_MIN_H, long / PAGE_MIN_W);
      this.width = Math.round(long / this.scale);
      this.height = Math.round(short / this.scale);
      const b = document.body.style;
      b.width = `${this.width}px`;
      b.height = `${this.height}px`;
      b.transform = `${this.rotated ? `translateX(${w}px) rotate(90deg) ` : ''}scale(${this.scale})`;
      const root = document.documentElement;
      root.style.setProperty('--s', String(this.scale));
      root.classList.toggle('turned', this.rotated);
    } else {
      this.width = w;
      this.height = h;
    }
    for (const fn of this.listeners) fn();
  }

  /** Screen point (an event's clientX / clientY) to page coordinates. */
  toPage(x: number, y: number): { x: number; y: number } {
    if (this.rotated) return { x: y / this.scale, y: (window.innerWidth - x) / this.scale };
    return { x: x / this.scale, y: y / this.scale };
  }

  /** True when the event landed on the left half of `el` as the player sees it. */
  onLeftHalf(e: MouseEvent, el: Element): boolean {
    const r = el.getBoundingClientRect();
    return this.toPage(e.clientX, e.clientY).x < this.toPage(r.left + r.width / 2, r.top + r.height / 2).x;
  }
}

export const viewport = new Viewport();
