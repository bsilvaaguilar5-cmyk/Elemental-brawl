// Per-player input sources: the usual keyboard + mouse, the two halves of a
// shared keyboard for couch play, and standard-mapping gamepads.
import { input, type Action } from './input';

export type InputKind = 'kbm' | 'kbLeft' | 'kbRight' | 'pad0' | 'pad1';

export type KeyLabels = Record<'move' | 'jump' | 'm1' | 'block' | 'dash' | 'skill1' | 'skill2' | 'skill3' | 'skill4' | 'heavy' | 'grab' | 'awaken' | 'descend' | 'sprint', string>;

export interface InputSource {
  readonly kind: InputKind;
  readonly label: string;
  readonly keys: KeyLabels;
  /** Called once per frame before reading (gamepads poll here). */
  poll(): void;
  /** x = right, y = forward. */
  moveAxes(): { x: number; y: number };
  readonly sprint: boolean;
  readonly jumpHeld: boolean;
  readonly descendHeld: boolean;
  readonly m1Held: boolean;
  readonly blockHeld: boolean;
  buffered(a: Action, windowMs?: number): boolean;
  consume(a: Action): void;
  /** Camera look delta (mouse-pixel units) from a right stick; zero for keyboards. */
  look(dt: number): { dx: number; dy: number };
  /** True on the frame the pad's Start button went down. */
  pausePressed(): boolean;
}

// ---------------------------------------------------------------------------
/** The single-player keyboard + mouse source (wraps the global input). */
export const kbmSource: InputSource = {
  kind: 'kbm',
  label: 'Keyboard + Mouse',
  keys: { move: 'WASD', jump: 'Space', m1: 'LMB', block: 'F', dash: 'Q', skill1: '1', skill2: '2', skill3: '3', skill4: '4', heavy: 'R', grab: 'T', awaken: 'G', descend: 'C', sprint: 'Shift' },
  poll() {},
  moveAxes: () => input.moveAxes(),
  get sprint() {
    return input.sprint;
  },
  get jumpHeld() {
    return input.jumpHeld;
  },
  get descendHeld() {
    return input.descendHeld;
  },
  get m1Held() {
    return input.m1Held;
  },
  get blockHeld() {
    return input.blockHeld;
  },
  buffered: (a, w) => input.buffered(a, w),
  consume: (a) => input.consume(a),
  look: () => ({ dx: 0, dy: 0 }),
  pausePressed: () => false,
};

// ---------------------------------------------------------------------------
interface KeyLayout {
  up: string[];
  down: string[];
  left: string[];
  right: string[];
  sprint: string[];
  descend: string[];
  hold: { jump: string[]; m1: string[]; block: string[] };
  press: Partial<Record<Action, string[]>>;
  keys: KeyLabels;
}

const LEFT: KeyLayout = {
  up: ['KeyW'],
  down: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  sprint: ['ShiftLeft'],
  descend: ['KeyC', 'ControlLeft'],
  hold: { jump: ['Space'], m1: ['KeyE'], block: ['KeyF'] },
  press: { jump: ['Space'], m1: ['KeyE'], dash: ['KeyQ'], skill1: ['Digit1'], skill2: ['Digit2'], skill3: ['Digit3'], skill4: ['Digit4'], heavy: ['KeyR'], grab: ['KeyT'], awaken: ['KeyG'] },
  keys: { move: 'WASD', jump: 'Space', m1: 'E', block: 'F', dash: 'Q', skill1: '1', skill2: '2', skill3: '3', skill4: '4', heavy: 'R', grab: 'T', awaken: 'G', descend: 'C', sprint: 'L-Shift' },
};

const RIGHT: KeyLayout = {
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  sprint: ['ShiftRight', 'KeyM'],
  descend: ['KeyN'],
  hold: { jump: ['KeyK'], m1: ['KeyJ'], block: ['Semicolon'] },
  press: { jump: ['KeyK'], m1: ['KeyJ'], dash: ['KeyL'], skill1: ['KeyU'], skill2: ['KeyI'], skill3: ['KeyO'], skill4: ['KeyP'], heavy: ['KeyH'], grab: ['Quote'], awaken: ['KeyY'] },
  keys: { move: 'Arrows', jump: 'K', m1: 'J', block: ';', dash: 'L', skill1: 'U', skill2: 'I', skill3: 'O', skill4: 'P', heavy: 'H', grab: "'", awaken: 'Y', descend: 'N', sprint: 'M' },
};

class KeyboardSource implements InputSource {
  readonly label: string;
  readonly keys: KeyLabels;
  private presses = new Map<Action, number>();
  private byCode = new Map<string, Action[]>();
  private lastUp = -1000;
  private sprintLatched = false;

  constructor(
    readonly kind: 'kbLeft' | 'kbRight',
    private L: KeyLayout,
  ) {
    this.label = kind === 'kbLeft' ? 'Keyboard (left side)' : 'Keyboard (right side)';
    this.keys = L.keys;
    for (const [a, codes] of Object.entries(L.press) as [Action, string[]][]) {
      for (const c of codes) this.byCode.set(c, [...(this.byCode.get(c) ?? []), a]);
    }
    input.onPress((code) => {
      if (!input.gameplay) return;
      const now = performance.now();
      for (const a of this.byCode.get(code) ?? []) this.presses.set(a, now);
      if (L.up.includes(code)) {
        if (now - this.lastUp < 300) this.sprintLatched = true;
        this.lastUp = now;
      }
    });
  }

  private any(codes: string[]): boolean {
    for (const c of codes) if (input.isDown(c)) return true;
    return false;
  }

  poll(): void {
    if (!this.any(this.L.up)) this.sprintLatched = false;
  }

  moveAxes(): { x: number; y: number } {
    const L = this.L;
    return { x: (this.any(L.right) ? 1 : 0) - (this.any(L.left) ? 1 : 0), y: (this.any(L.up) ? 1 : 0) - (this.any(L.down) ? 1 : 0) };
  }
  get sprint(): boolean {
    return this.sprintLatched || this.any(this.L.sprint);
  }
  get jumpHeld(): boolean {
    return this.any(this.L.hold.jump);
  }
  get descendHeld(): boolean {
    return this.any(this.L.descend);
  }
  get m1Held(): boolean {
    return this.any(this.L.hold.m1);
  }
  get blockHeld(): boolean {
    return this.any(this.L.hold.block);
  }
  buffered(a: Action, windowMs = 160): boolean {
    const t = this.presses.get(a);
    return t !== undefined && performance.now() - t <= windowMs;
  }
  consume(a: Action): void {
    this.presses.delete(a);
  }
  look(): { dx: number; dy: number } {
    return { dx: 0, dy: 0 };
  }
  pausePressed(): boolean {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Standard gamepad mapping (Xbox names; PlayStation equivalents in brackets).
const PAD_PRESS: [number, Action][] = [
  [0, 'jump'], // A [Cross]
  [2, 'm1'], // X [Square]
  [1, 'dash'], // B [Circle]
  [3, 'heavy'], // Y [Triangle]
  [14, 'grab'], // D-pad left
  [4, 'skill1'], // LB [L1]
  [5, 'skill2'], // RB [R1]
  [7, 'skill3'], // RT [R2]
  [11, 'skill4'], // R3
  [15, 'skill4'], // D-pad right
  [12, 'awaken'], // D-pad up
  [8, 'awaken'], // View / Share
];
const PAD_DEADZONE = 0.22;

function deadzone(x: number, y: number): { x: number; y: number } {
  const m = Math.hypot(x, y);
  if (m < PAD_DEADZONE) return { x: 0, y: 0 };
  const k = Math.min(1, (m - PAD_DEADZONE) / (1 - PAD_DEADZONE)) / m;
  return { x: x * k, y: y * k };
}

export function connectedPads(): Gamepad[] {
  const list = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
  return Array.from(list).filter((p): p is Gamepad => !!p && p.connected);
}

class GamepadSource implements InputSource {
  readonly label: string;
  readonly keys: KeyLabels = { move: 'L-Stick', jump: 'A', m1: 'X', block: 'LT', dash: 'B', skill1: 'LB', skill2: 'RB', skill3: 'RT', skill4: 'R3', heavy: 'Y', grab: 'D←', awaken: 'D↑', descend: 'D↓', sprint: 'L3' };
  private pad: Gamepad | null = null;
  private prev: boolean[] = [];
  private presses = new Map<Action, number>();
  private sprintLatched = false;
  private startEdge = false;

  constructor(
    readonly kind: 'pad0' | 'pad1',
    private slot: number,
  ) {
    this.label = `Gamepad ${slot + 1}`;
  }

  poll(): void {
    // Slot N = the Nth connected pad, so a single pad is always "Gamepad 1".
    this.pad = connectedPads()[this.slot] ?? null;
    const p = this.pad;
    this.startEdge = false;
    if (!p) return;
    const now = performance.now();
    const down = p.buttons.map((b) => b.pressed || b.value > 0.5);
    for (const [i, a] of PAD_PRESS) if (down[i] && !this.prev[i] && input.gameplay) this.presses.set(a, now);
    if (down[10] && !this.prev[10]) this.sprintLatched = true;
    if (down[9] && !this.prev[9]) this.startEdge = true;
    const m = this.moveAxes();
    if (Math.hypot(m.x, m.y) < 0.3) this.sprintLatched = false;
    this.prev = down;
  }

  private btn(i: number): boolean {
    const b = this.pad?.buttons[i];
    return !!b && (b.pressed || b.value > 0.5);
  }

  moveAxes(): { x: number; y: number } {
    const p = this.pad;
    if (!p) return { x: 0, y: 0 };
    const d = deadzone(p.axes[0] ?? 0, p.axes[1] ?? 0);
    return { x: d.x, y: -d.y };
  }
  get sprint(): boolean {
    return this.sprintLatched;
  }
  get jumpHeld(): boolean {
    return this.btn(0) || (this.pad?.axes[3] ?? 0) < -0.6;
  }
  get descendHeld(): boolean {
    return this.btn(13) || (this.pad?.axes[3] ?? 0) > 0.6;
  }
  get m1Held(): boolean {
    return this.btn(2);
  }
  get blockHeld(): boolean {
    return this.btn(6);
  }
  buffered(a: Action, windowMs = 160): boolean {
    const t = this.presses.get(a);
    return t !== undefined && performance.now() - t <= windowMs;
  }
  consume(a: Action): void {
    this.presses.delete(a);
  }
  look(dt: number): { dx: number; dy: number } {
    const p = this.pad;
    if (!p) return { dx: 0, dy: 0 };
    const d = deadzone(p.axes[2] ?? 0, p.axes[3] ?? 0);
    return { dx: d.x * 900 * dt, dy: d.y * 600 * dt };
  }
  pausePressed(): boolean {
    return this.startEdge;
  }
}

const cache = new Map<InputKind, InputSource>();

export function getSource(kind: InputKind): InputSource {
  let s = cache.get(kind);
  if (!s) {
    if (kind === 'kbm') s = kbmSource;
    else if (kind === 'kbLeft') s = new KeyboardSource('kbLeft', LEFT);
    else if (kind === 'kbRight') s = new KeyboardSource('kbRight', RIGHT);
    else s = new GamepadSource(kind, kind === 'pad0' ? 0 : 1);
    cache.set(kind, s);
  }
  return s;
}

export const COUCH_INPUTS: { kind: InputKind; label: string }[] = [
  { kind: 'kbLeft', label: 'Keyboard (left side)' },
  { kind: 'kbRight', label: 'Keyboard (right side)' },
  { kind: 'pad0', label: 'Gamepad 1' },
  { kind: 'pad1', label: 'Gamepad 2' },
];
