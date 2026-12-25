// Per-player input sources: the usual keyboard + mouse, the two halves of a
// shared keyboard for couch play, and standard-mapping gamepads.
import { input, type Action } from './input';
import { settings } from './settings';
import { device, padGlyph, touchGlyph, PAD, connectedPads } from './device';
import { touch } from './touch';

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
  /** "Down" for the downslam finisher (crouch key, D-pad down or the stick pulled back hard). */
  readonly downHeld: boolean;
  readonly m1Held: boolean;
  readonly blockHeld: boolean;
  buffered(a: Action, windowMs?: number): boolean;
  consume(a: Action): void;
  /** Camera look delta (mouse-pixel units) from a right stick; zero for keyboards. */
  look(dt: number): { dx: number; dy: number };
  /** True on the frame the pad's Options / Start button went down. */
  pausePressed(): boolean;
  /** Controller vibration (no-op without a pad or with vibration off). */
  rumble?(strong: number, weak: number, ms: number): void;
}

// ---------------------------------------------------------------------------
const KBM_KEYS: KeyLabels = { move: 'WASD', jump: 'Space', m1: 'LMB', block: 'F', dash: 'Q', skill1: '1', skill2: '2', skill3: '3', skill4: '4', heavy: 'R', grab: 'T', awaken: 'G', descend: 'C', sprint: 'Shift' };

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
  get downHeld(): boolean {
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
// DualSense / standard gamepad mapping:
//   Left stick move, right stick camera, Square light, Triangle heavy,
//   Cross jump, Circle dash, L1 block, R1 grab, L2 (hold) + Square / Triangle /
//   Circle / Cross for abilities 1-4, R2 ultimate, L3 sprint, R3 lock-on,
//   Options pause, D-pad down crouch / fly down.
const FACE: [number, Action, Action][] = [
  [PAD.square, 'm1', 'skill1'],
  [PAD.triangle, 'heavy', 'skill2'],
  [PAD.circle, 'dash', 'skill3'],
  [PAD.cross, 'jump', 'skill4'],
];
const SHOULDER: [number, Action][] = [
  [PAD.r1, 'grab'],
  [PAD.r2, 'awaken'],
  [PAD.r3, 'lock'],
  [PAD.up, 'emote'],
];
/** L2 counts as held past this trigger depth. */
const L2_HOLD = 0.35;

function deadzone(x: number, y: number): { x: number; y: number } {
  const dz = settings.get('padDeadzone');
  const m = Math.hypot(x, y);
  if (m < dz) return { x: 0, y: 0 };
  const k = Math.min(1, (m - dz) / (1 - dz)) / m;
  return { x: x * k, y: y * k };
}

export { connectedPads };

/** HUD / menu labels for the pad, as button glyphs. */
function padKeys(): KeyLabels {
  const l2 = (b: 'square' | 'triangle' | 'circle' | 'cross') => `${padGlyph('l2')}${padGlyph(b)}`;
  return {
    move: padGlyph('lstick'),
    jump: padGlyph('cross'),
    m1: padGlyph('square'),
    block: padGlyph('l1'),
    dash: padGlyph('circle'),
    skill1: l2('square'),
    skill2: l2('triangle'),
    skill3: l2('circle'),
    skill4: l2('cross'),
    heavy: padGlyph('triangle'),
    grab: padGlyph('r1'),
    awaken: padGlyph('r2'),
    descend: padGlyph('down'),
    sprint: padGlyph('l3'),
  };
}

/** HUD / tutorial labels for the on-screen touch buttons. */
function touchKeys(): KeyLabels {
  return {
    move: touchGlyph('lstick'),
    jump: touchGlyph('cross'),
    m1: touchGlyph('square'),
    block: touchGlyph('l1'),
    dash: touchGlyph('circle'),
    skill1: touchGlyph('1'),
    skill2: touchGlyph('2'),
    skill3: touchGlyph('3'),
    skill4: touchGlyph('4'),
    heavy: touchGlyph('triangle'),
    grab: touchGlyph('r1'),
    awaken: touchGlyph('r2'),
    descend: touchGlyph('down'),
    sprint: touchGlyph('lstick'),
  };
}
const TOUCH_KEYS = touchKeys();

export class GamepadSource implements InputSource {
  readonly label: string;
  private pad: Gamepad | null = null;
  private prev: boolean[] = [];
  private presses = new Map<Action, number>();
  private sprintLatched = false;
  private startEdge = false;
  private keyCache: { family: string; keys: KeyLabels } | null = null;

  constructor(
    readonly kind: 'pad0' | 'pad1',
    private slot: number,
  ) {
    this.label = `Gamepad ${slot + 1}`;
  }

  get keys(): KeyLabels {
    if (!this.keyCache || this.keyCache.family !== device.family) this.keyCache = { family: device.family, keys: padKeys() };
    return this.keyCache.keys;
  }

  get connected(): boolean {
    return !!this.pad;
  }

  poll(): void {
    // Slot N = the Nth connected pad, so a single pad is always "Gamepad 1".
    this.pad = connectedPads()[this.slot] ?? null;
    const p = this.pad;
    this.startEdge = false;
    if (!p) {
      this.prev = [];
      return;
    }
    const now = performance.now();
    const down = p.buttons.map((b) => b.pressed || b.value > 0.5);
    const l2 = (p.buttons[PAD.l2]?.value ?? 0) > L2_HOLD || !!p.buttons[PAD.l2]?.pressed;
    const edge = (i: number) => down[i] && !this.prev[i];
    if (input.gameplay) {
      for (const [i, plain, withL2] of FACE) if (edge(i)) this.presses.set(l2 ? withL2 : plain, now);
      for (const [i, a] of SHOULDER) if (edge(i)) this.presses.set(a, now);
    }
    if (edge(PAD.l3)) this.sprintLatched = !this.sprintLatched;
    if (edge(PAD.options)) this.startEdge = true;
    const m = this.moveAxes();
    if (Math.hypot(m.x, m.y) < 0.3) this.sprintLatched = false;
    this.prev = down;
  }

  private btn(i: number): boolean {
    const b = this.pad?.buttons[i];
    return !!b && (b.pressed || b.value > 0.5);
  }

  private get l2(): boolean {
    const b = this.pad?.buttons[PAD.l2];
    return !!b && (b.pressed || b.value > L2_HOLD);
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
    return this.btn(PAD.cross) && !this.l2;
  }
  get descendHeld(): boolean {
    return this.btn(PAD.down);
  }
  get downHeld(): boolean {
    return this.btn(PAD.down) || (this.pad?.axes[1] ?? 0) > 0.75;
  }
  get m1Held(): boolean {
    return this.btn(PAD.square) && !this.l2;
  }
  get blockHeld(): boolean {
    return this.btn(PAD.l1);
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
    // Gentle response curve: fine aim near the center, fast turns at full tilt.
    const m = Math.hypot(d.x, d.y);
    const k = m > 0 ? Math.pow(m, 1.5) / m : 0;
    const sens = settings.get('padSensitivity');
    return { dx: d.x * k * 1000 * sens * dt, dy: d.y * k * 650 * sens * dt };
  }
  pausePressed(): boolean {
    return this.startEdge;
  }
  rumble(strong: number, weak: number, ms: number): void {
    if (!settings.get('vibration')) return;
    const act = (this.pad as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | null)?.vibrationActuator;
    if (!act?.playEffect) return;
    act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------
/** Single player: keyboard + mouse, the touch controls and the first gamepad at the same time. */
const soloPad = new GamepadSource('pad0', 0);
export const kbmSource: InputSource = {
  kind: 'kbm',
  label: 'Keyboard + Mouse / Controller',
  get keys() {
    return device.current === 'pad' ? soloPad.keys : device.current === 'touch' ? TOUCH_KEYS : KBM_KEYS;
  },
  poll() {
    touch.poll();
    soloPad.poll();
  },
  moveAxes() {
    const k = input.moveAxes();
    if (k.x || k.y) return k;
    const t = touch.moveAxes();
    return t.x || t.y ? t : soloPad.moveAxes();
  },
  get sprint() {
    return input.sprint || touch.sprint || soloPad.sprint;
  },
  get jumpHeld() {
    return input.jumpHeld || touch.held.has('jump') || soloPad.jumpHeld;
  },
  get descendHeld() {
    return input.descendHeld || touch.held.has('descend') || soloPad.descendHeld;
  },
  get downHeld() {
    return input.descendHeld || touch.held.has('descend') || touch.moveAxes().y < -0.85 || soloPad.downHeld;
  },
  get m1Held() {
    return input.m1Held || touch.held.has('m1') || soloPad.m1Held;
  },
  get blockHeld() {
    return input.blockHeld || touch.held.has('block') || soloPad.blockHeld;
  },
  buffered: (a, w) => input.buffered(a, w) || touch.buffered(a, w) || soloPad.buffered(a, w),
  consume: (a) => {
    input.consume(a);
    touch.consume(a);
    soloPad.consume(a);
  },
  look: (dt) => {
    const t = touch.look();
    return t.dx || t.dy ? t : soloPad.look(dt);
  },
  pausePressed: () => soloPad.pausePressed(),
  rumble: (s, w, ms) => {
    touch.rumble(s, w, ms);
    soloPad.rumble(s, w, ms);
  },
};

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
