// Keyboard + mouse input with buffered presses, W+W sprint detection and pointer lock.

export type Action =
  | 'm1'
  | 'dash'
  | 'jump'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'skill4'
  | 'heavy'
  | 'grab'
  | 'awaken'
  | 'lock'
  | 'emote';

const KEY_ACTIONS: Record<string, Action> = {
  Space: 'jump',
  KeyQ: 'dash',
  Digit1: 'skill1',
  Digit2: 'skill2',
  Digit3: 'skill3',
  Digit4: 'skill4',
  KeyR: 'heavy',
  KeyT: 'grab',
  KeyG: 'awaken',
  Tab: 'lock',
  KeyB: 'emote',
  KeyE: 'm1', // trackpad-friendly alternative to left click
};

const PREVENT = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backquote', 'Slash', 'Quote']);

export class Input {
  private keys = new Set<string>();
  private mouse = [false, false, false];
  private pressTime = new Map<Action, number>();
  private mdx = 0;
  private mdy = 0;
  private lastWTap = -1000;
  private sprintLatched = false;
  private keyListeners: ((code: string, e: KeyboardEvent) => void)[] = [];
  private pressListeners: ((code: string) => void)[] = [];
  private lockListeners: ((locked: boolean) => void)[] = [];
  canvas: HTMLCanvasElement | null = null;
  /** When false, gameplay presses are ignored (menus open). */
  gameplay = false;

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.onKeyUp(e));
    window.addEventListener('mousedown', (e) => this.onMouseDown(e));
    window.addEventListener('mouseup', (e) => {
      if (e.button < 3) this.mouse[e.button] = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (this.locked) {
        // Ignore absurd spikes some browsers emit when (re)locking.
        if (Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) {
          this.mdx += e.movementX;
          this.mdy += e.movementY;
        }
      }
    });
    window.addEventListener('blur', () => this.releaseAll());
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      const l = this.locked;
      if (!l) this.releaseAll();
      for (const fn of this.lockListeners) fn(l);
    });
    document.addEventListener('pointerlockerror', () => {
      for (const fn of this.lockListeners) fn(false);
    });
  }

  get locked(): boolean {
    return !!this.canvas && document.pointerLockElement === this.canvas;
  }

  requestLock(): void {
    if (!this.canvas || this.locked) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      /* not allowed without a gesture */
    }
  }

  exitLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  onKey(fn: (code: string, e: KeyboardEvent) => void): void {
    this.keyListeners.push(fn);
  }

  /** Fresh (non-repeat) key presses, for the couch keyboard layouts. */
  onPress(fn: (code: string) => void): void {
    this.pressListeners.push(fn);
  }

  onLockChange(fn: (locked: boolean) => void): void {
    this.lockListeners.push(fn);
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (PREVENT.has(e.code)) e.preventDefault();
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT') && e.code !== 'Escape') return;
    for (const fn of this.keyListeners) fn(e.code, e);
    if (e.repeat) return;
    this.keys.add(e.code);
    for (const fn of this.pressListeners) fn(e.code);
    if (e.code === 'KeyW' || e.code === 'ArrowUp') {
      const now = performance.now();
      if (now - this.lastWTap < 300) this.sprintLatched = true;
      this.lastWTap = now;
    }
    const action = KEY_ACTIONS[e.code];
    if (action && this.gameplay) this.pressTime.set(action, performance.now());
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'KeyW' || e.code === 'ArrowUp') this.sprintLatched = false;
  }

  private onMouseDown(e: MouseEvent): void {
    if (e.button < 3) this.mouse[e.button] = true;
    if (!this.gameplay || !this.locked) return;
    if (e.button === 0) this.pressTime.set('m1', performance.now());
    if (e.button === 1) {
      e.preventDefault();
      this.pressTime.set('lock', performance.now());
    }
  }

  releaseAll(): void {
    this.keys.clear();
    this.mouse = [false, false, false];
    this.sprintLatched = false;
    this.pressTime.clear();
  }

  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** Movement axes: x = right, y = forward. */
  moveAxes(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    return { x, y };
  }

  get sprint(): boolean {
    return this.sprintLatched || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  get m1Held(): boolean {
    return (this.mouse[0] && this.locked) || this.keys.has('KeyE');
  }

  get blockHeld(): boolean {
    return this.keys.has('KeyF') || (this.mouse[2] && this.locked);
  }

  get jumpHeld(): boolean {
    return this.keys.has('Space');
  }

  /** Fly down (flight characters). */
  get descendHeld(): boolean {
    return this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.keys.has('ControlRight');
  }

  /** True if the action was pressed within the buffer window and not consumed yet. */
  buffered(action: Action, windowMs = 160): boolean {
    const t = this.pressTime.get(action);
    return t !== undefined && performance.now() - t <= windowMs;
  }

  consume(action: Action): void {
    this.pressTime.delete(action);
  }

  takeMouseDelta(): { dx: number; dy: number } {
    const d = { dx: this.mdx, dy: this.mdy };
    this.mdx = 0;
    this.mdy = 0;
    return d;
  }
}

export const input = new Input();
