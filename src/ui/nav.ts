// Spatial menu navigation for keyboard and gamepad. Any element marked
// [data-nav] on the visible screen is focusable; arrows / D-pad / left stick
// move to the nearest element in that direction, Enter / Cross activates,
// Esc / Circle goes back and Q-E / L1-R1 switch tabs.
import { connectedPads } from '../core/sources';
import { device, PAD } from '../core/device';

export interface NavHooks {
  back(): void;
  tab(dir: -1 | 1): void;
  moved(): void;
}

type Dir = 'up' | 'down' | 'left' | 'right';
const VEC: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const REPEAT_DELAY = 0.38;
const REPEAT_RATE = 0.11;

export class MenuNav {
  focused: HTMLElement | null = null;
  enabled = true;
  private prev: boolean[] = [];
  private held: Dir | null = null;
  private heldT = 0;

  constructor(
    private root: HTMLElement,
    private hooks: NavHooks,
  ) {
    window.addEventListener('keydown', (e) => this.onKey(e));
    root.addEventListener('mouseover', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]');
      if (t && t !== this.focused && this.candidates().includes(t)) this.setFocus(t, false);
    });
  }

  private active(): boolean {
    return this.enabled && !this.root.classList.contains('hidden');
  }

  candidates(): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const el of this.root.querySelectorAll<HTMLElement>('.screen:not(.hidden) [data-nav]')) {
      if (el.closest('.hidden')) continue;
      if ((el as HTMLButtonElement).disabled) continue;
      if (el.getClientRects().length === 0) continue;
      out.push(el);
    }
    return out;
  }

  setFocus(el: HTMLElement | null, scroll = true): void {
    if (this.focused === el) return;
    this.focused?.classList.remove('nav-focus');
    this.focused = el;
    if (!el) return;
    el.classList.add('nav-focus');
    if (scroll) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    el.dispatchEvent(new CustomEvent('nav-focus'));
    this.hooks.moved();
  }

  /** Keep focus on something sensible when screens or tabs change. */
  ensureFocus(prefer?: HTMLElement | null): void {
    const list = this.candidates();
    if (prefer && list.includes(prefer)) return this.setFocus(prefer);
    if (this.focused && list.includes(this.focused)) return;
    const def = list.find((e) => e.dataset.navDefault !== undefined) ?? list[0] ?? null;
    this.setFocus(def);
  }

  private move(dir: Dir): void {
    const list = this.candidates();
    if (!this.focused || !list.includes(this.focused)) {
      this.ensureFocus();
      return;
    }
    const a = this.focused.getBoundingClientRect();
    const ax = a.left + a.width / 2;
    const ay = a.top + a.height / 2;
    const [vx, vy] = VEC[dir];
    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const el of list) {
      if (el === this.focused) continue;
      const b = el.getBoundingClientRect();
      // Distance between facing edges along the move axis, center offset across it.
      const along = vx ? (vx > 0 ? b.left - a.right : a.left - b.right) : vy > 0 ? b.top - a.bottom : a.top - b.bottom;
      const bx = b.left + b.width / 2;
      const by = b.top + b.height / 2;
      const centerAlong = (bx - ax) * vx + (by - ay) * vy;
      if (centerAlong <= 4 || along < -Math.min(a.width, a.height) * 0.5) continue;
      // Overlap across the axis is free; otherwise penalize the sideways gap.
      const across = vx ? Math.max(0, Math.max(b.top - a.bottom, a.top - b.bottom)) : Math.max(0, Math.max(b.left - a.right, a.left - b.right));
      const score = Math.max(0, along) + across * 2.5 + Math.abs(vx ? by - ay : bx - ax) * 0.15;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) this.setFocus(best);
  }

  /** Left/right on a slider, select or stepper changes its value instead of moving. */
  private adjust(dir: -1 | 1): boolean {
    const el = this.focused;
    if (!el) return false;
    if (el instanceof HTMLInputElement && el.type === 'range') {
      const step = Number(el.step) || 1;
      const v = Math.min(Number(el.max), Math.max(Number(el.min), Number(el.value) + dir * step * (step < 0.1 ? 5 : 1)));
      el.value = String(v);
      el.dispatchEvent(new Event('input'));
      el.dispatchEvent(new Event('change'));
      return true;
    }
    if (el instanceof HTMLSelectElement) {
      const n = el.options.length;
      el.selectedIndex = (el.selectedIndex + dir + n) % n;
      el.dispatchEvent(new Event('change'));
      return true;
    }
    if (el.dataset.adjust !== undefined) {
      el.dispatchEvent(new CustomEvent('nav-adjust', { detail: dir }));
      return true;
    }
    return false;
  }

  private activate(): void {
    const el = this.focused;
    if (!el) return;
    if (el instanceof HTMLInputElement && el.type === 'range') return;
    if (el instanceof HTMLSelectElement) {
      this.adjust(1);
      return;
    }
    el.click();
  }

  private press(dir: Dir): void {
    if ((dir === 'left' || dir === 'right') && this.adjust(dir === 'left' ? -1 : 1)) return;
    this.move(dir);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.active()) return;
    const t = e.target as HTMLElement | null;
    if (t && t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text') return;
    const map: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
    const dir = map[e.code];
    if (dir) {
      e.preventDefault();
      if (!this.focused) this.ensureFocus();
      else this.press(dir);
      return;
    }
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
      if (!this.focused) return;
      e.preventDefault();
      if (!e.repeat) this.activate();
      return;
    }
    if (e.code === 'Backspace') {
      e.preventDefault();
      this.hooks.back();
      return;
    }
    if (e.code === 'KeyQ' || e.code === 'PageUp') this.hooks.tab(-1);
    else if (e.code === 'KeyE' || e.code === 'PageDown') this.hooks.tab(1);
  }

  /** Poll gamepads (call every frame while menus are open). */
  update(dt: number): void {
    if (!this.active()) {
      this.prev = [];
      return;
    }
    const pads = connectedPads();
    const down: boolean[] = [];
    let sx = 0;
    let sy = 0;
    for (const p of pads) {
      p.buttons.forEach((b, i) => {
        if (b.pressed || b.value > 0.5) down[i] = true;
      });
      if (Math.abs(p.axes[0] ?? 0) > Math.abs(sx)) sx = p.axes[0] ?? 0;
      if (Math.abs(p.axes[1] ?? 0) > Math.abs(sy)) sy = p.axes[1] ?? 0;
    }
    const edge = (i: number) => !!down[i] && !this.prev[i];
    if (pads.length && (edge(PAD.cross) || edge(PAD.circle) || edge(PAD.up) || edge(PAD.down) || edge(PAD.left) || edge(PAD.right))) device.set('pad');
    if (edge(PAD.cross)) {
      if (!this.focused) this.ensureFocus();
      else this.activate();
    }
    if (edge(PAD.circle)) this.hooks.back();
    if (edge(PAD.l1)) this.hooks.tab(-1);
    if (edge(PAD.r1)) this.hooks.tab(1);
    // Directions: D-pad or left stick, with key-repeat when held.
    let dir: Dir | null = null;
    if (down[PAD.up] || sy < -0.6) dir = 'up';
    else if (down[PAD.down] || sy > 0.6) dir = 'down';
    else if (down[PAD.left] || sx < -0.6) dir = 'left';
    else if (down[PAD.right] || sx > 0.6) dir = 'right';
    if (dir !== this.held) {
      this.held = dir;
      this.heldT = REPEAT_DELAY;
      if (dir) {
        device.set('pad');
        if (!this.focused) this.ensureFocus();
        else this.press(dir);
      }
    } else if (dir) {
      this.heldT -= dt;
      if (this.heldT <= 0) {
        this.heldT = REPEAT_RATE;
        this.press(dir);
      }
    }
    this.prev = down;
  }
}
