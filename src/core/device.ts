// Tracks which device the player touched last (keyboard/mouse or a gamepad) so
// menus and the HUD can show the matching button glyphs, and polls gamepads
// for activity.

import { touch } from './touch';

export type Device = 'kbm' | 'pad' | 'touch';

export function connectedPads(): Gamepad[] {
  const list = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  return Array.from(list).filter((p): p is Gamepad => !!p && p.connected);
}
export type PadFamily = 'playstation' | 'xbox' | 'generic';

/** Standard-mapping button indices. */
export const PAD = {
  cross: 0,
  circle: 1,
  square: 2,
  triangle: 3,
  l1: 4,
  r1: 5,
  l2: 6,
  r2: 7,
  share: 8,
  options: 9,
  l3: 10,
  r3: 11,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
  ps: 16,
  touchpad: 17,
} as const;

export function padFamily(p: Gamepad | null | undefined): PadFamily {
  if (!p) return 'playstation';
  const id = p.id.toLowerCase();
  if (id.includes('054c') || id.includes('dualsense') || id.includes('dualshock') || id.includes('wireless controller') || id.includes('playstation')) return 'playstation';
  if (id.includes('xbox') || id.includes('045e') || id.includes('xinput')) return 'xbox';
  return 'generic';
}

class DeviceTracker {
  current: Device = 'kbm';
  family: PadFamily = 'playstation';
  private listeners: ((d: Device) => void)[] = [];
  private prevPressed = new Map<number, boolean[]>();

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', () => this.set('kbm'), true);
    // After every tap phones also send made-up mouse events; those are not a mouse.
    window.addEventListener('mousedown', () => {
      if (!touch.enabled) this.set('kbm');
    }, true);
    window.addEventListener('mousemove', (e) => {
      if (!touch.enabled && Math.abs(e.movementX) + Math.abs(e.movementY) > 4) this.set('kbm');
    }, true);
  }

  onChange(fn: (d: Device) => void): void {
    this.listeners.push(fn);
  }

  set(d: Device): void {
    if (d === this.current) return;
    this.current = d;
    document.documentElement.dataset.device = d;
    for (const fn of this.listeners) fn(d);
  }

  /** Call once per frame: any pad button or stick push switches glyphs to the pad. */
  poll(): void {
    for (const p of connectedPads()) {
      const prev = this.prevPressed.get(p.index) ?? [];
      const now = p.buttons.map((b) => b.pressed || b.value > 0.5);
      let active = now.some((v, i) => v && !prev[i]);
      if (!active) for (const a of p.axes) if (Math.abs(a) > 0.5) active = true;
      this.prevPressed.set(p.index, now);
      if (active) {
        this.family = padFamily(p);
        document.documentElement.dataset.pad = this.family;
        this.set('pad');
      }
    }
  }
}

export const device = new DeviceTracker();

// ---------------------------------------------------------------------------
// Glyphs
// ---------------------------------------------------------------------------
export type PadButton = keyof typeof PAD | 'lstick' | 'rstick' | 'dpad';

const PS_FACE: Partial<Record<PadButton, [string, string]>> = {
  cross: ['✕', 'cross'],
  circle: ['○', 'circle'],
  square: ['□', 'square'],
  triangle: ['△', 'triangle'],
};
const PS_TEXT: Partial<Record<PadButton, string>> = {
  l1: 'L1',
  r1: 'R1',
  l2: 'L2',
  r2: 'R2',
  l3: 'L3',
  r3: 'R3',
  options: 'OPTIONS',
  share: 'CREATE',
  up: 'D↑',
  down: 'D↓',
  left: 'D←',
  right: 'D→',
  lstick: 'L',
  rstick: 'R',
  dpad: 'D-PAD',
  ps: 'PS',
  touchpad: 'PAD',
};
const XB_TEXT: Partial<Record<PadButton, string>> = {
  cross: 'A',
  circle: 'B',
  square: 'X',
  triangle: 'Y',
  l1: 'LB',
  r1: 'RB',
  l2: 'LT',
  r2: 'RT',
  l3: 'LS',
  r3: 'RS',
  options: 'MENU',
  share: 'VIEW',
};

/** HTML for a gamepad button glyph (PlayStation shapes by default). */
export function padGlyph(b: PadButton, family: PadFamily = device.family): string {
  if (family === 'xbox' && XB_TEXT[b]) return `<span class="glyph xb">${XB_TEXT[b]}</span>`;
  const face = PS_FACE[b];
  if (face) return `<span class="glyph ps ${face[1]}">${face[0]}</span>`;
  const t = PS_TEXT[b] ?? XB_TEXT[b] ?? b.toUpperCase();
  return `<span class="glyph ps text${b === 'lstick' || b === 'rstick' ? ' stick' : ''}">${t}</span>`;
}

const TOUCH_TEXT: Partial<Record<PadButton, string>> = {
  cross: 'JUMP',
  circle: 'DASH',
  square: 'ATTACK',
  triangle: 'HEAVY',
  l1: 'BLOCK',
  r1: 'GRAB',
  r2: 'AWAKEN',
  r3: 'LOCK',
  up: 'EMOTE',
  down: 'DOWN',
  options: 'PAUSE',
  lstick: 'STICK',
};

/** HTML naming an on-screen touch button. */
export function touchGlyph(b: PadButton | string): string {
  return `<span class="glyph touch">${TOUCH_TEXT[b as PadButton] ?? b.toUpperCase()}</span>`;
}

/** HTML for a keyboard key glyph. */
export function keyGlyph(k: string): string {
  return `<span class="glyph key">${k}</span>`;
}

/** Glyph for the device in use: a pad button, an on-screen button or the key. */
export function glyph(key: string, pad: PadButton): string {
  return device.current === 'pad' ? padGlyph(pad) : device.current === 'touch' ? touchGlyph(pad) : keyGlyph(key);
}
