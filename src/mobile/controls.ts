// On-screen controls: a floating stick on the left, the attack cluster on the
// right, and a free area that turns the camera. Buttons show the live icon and
// cooldown of the ability they trigger, mirrored from the HUD's ability slots.
import type { App } from '../core/app';
import type { Action } from '../core/input';
import { device } from '../core/device';
import { touch, type TouchHold } from '../core/touch';
import { viewport } from '../core/viewport';

interface ButtonDef {
  id: string;
  label: string;
  /** Pressed once per tap. */
  press?: Action;
  /** Stays on while the finger is down. */
  hold?: TouchHold;
  /** HUD ability slot whose icon and cooldown the button shows. */
  slot?: string;
  tap?: (app: App) => void;
}

const BUTTONS: ButtonDef[] = [
  { id: 'attack', label: 'ATTACK', press: 'm1', hold: 'm1' },
  { id: 'jump', label: 'JUMP', press: 'jump', hold: 'jump' },
  { id: 'dash', label: 'DASH', press: 'dash', slot: 'dash' },
  { id: 'block', label: 'BLOCK', hold: 'block' },
  { id: 'heavy', label: 'HEAVY', press: 'heavy', slot: 'heavy' },
  { id: 'grab', label: 'GRAB', press: 'grab', slot: 'grab' },
  { id: 's1', label: '1', press: 'skill1', slot: 'skill1' },
  { id: 's2', label: '2', press: 'skill2', slot: 'skill2' },
  { id: 's3', label: '3', press: 'skill3', slot: 'skill3' },
  { id: 's4', label: '4', press: 'skill4', slot: 'skill4' },
  { id: 'awaken', label: 'AWAKEN', press: 'awaken', slot: 'awaken' },
  { id: 'lock', label: 'LOCK', press: 'lock' },
  { id: 'down', label: 'DOWN', hold: 'descend' },
  { id: 'emote', label: 'EMOTE', press: 'emote' },
  { id: 'pause', label: '', tap: (app) => app.pause() },
];

/** Training Room actions; the codes are the keys TrainingMode listens to. */
const TRAINING: [string, string][] = [
  ['KeyZ', 'DUMMY'],
  ['KeyV', 'SWAP'],
  ['KeyX', 'RESET'],
  ['KeyC', 'REFILL'],
  ['KeyN', 'TRIALS'],
];

/** Stick travel and extra reach around a button, in real pixels. */
const STICK_RADIUS = 54;
const BUTTON_SLOP = 12;
/** A finger that slides this far off a button also turns the camera. */
const DRAG_START = 16;
/** Share of the screen (from the left) where a touch starts the stick. */
const STICK_ZONE = 0.42;

interface Button {
  def: ButtonDef;
  el: HTMLDivElement;
  icon: HTMLImageElement | null;
  cd: HTMLDivElement;
  txt: HTMLSpanElement;
  fingers: Set<number>;
}

interface Finger {
  button: Button | null;
  stick: boolean;
  x0: number;
  y0: number;
  x: number;
  y: number;
  dragging: boolean;
}

const ICONS: Record<string, string> = {
  attack: '<path d="M4.5 13V9.500a1.9 1.9 0 0 1 3.8 0V8a1.9 1.9 0 0 1 3.8 0v.4a1.9 1.9 0 0 1 3.7.6v.6a1.9 1.9 0 0 1 3.7.8V14a6.5 6.5 0 0 1-6.5 6.500h-2A6.5 6.5 0 0 1 4.5 14z"/><path d="M4.5 13.500H11a2 2 0 0 1 0 4H9"/>',
  jump: '<path d="M6 13l6-6 6 6M6 19l6-6 6 6"/>',
  block: '<path d="M12 3l7 2.500v6c0 4.5-3 7.7-7 9.5-4-1.8-7-5-7-9.500v-6z"/>',
  lock: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.500v5M12 16.500v5M2.5 12h5M16.5 12h5"/>',
  down: '<path d="M6 5l6 6 6-6M6 12l6 6 6-6"/>',
  emote: '<path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M9 10h.01M12 10h.01M15 10h.01"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
};

export class TouchControls {
  private root: HTMLDivElement;
  private base: HTMLDivElement;
  private knob: HTMLDivElement;
  private training: HTMLDivElement;
  private buttons: Button[] = [];
  private fingers = new Map<number, Finger>();
  private shown = false;

  constructor(
    private app: App,
    parent: HTMLElement,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'touch-ui hidden';
    parent.appendChild(this.root);
    this.base = this.div('tc-stick', this.root);
    this.knob = this.div('tc-knob', this.base);
    for (const def of BUTTONS) this.addButton(def);
    this.training = this.div('tc-training', this.root);
    for (const [code, label] of TRAINING) {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('click', () => this.app.match?.mode.onKey?.(code));
      this.training.appendChild(b);
    }
    const el = this.root;
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e));
    // No zoom, scroll, text loupe or made-up mouse events from the controls.
    el.addEventListener('touchstart', (e) => {
      if (e.cancelable && !(e.target as HTMLElement).closest('.tc-training')) e.preventDefault();
    }, { passive: false });
  }

  private div(cls: string, parent: HTMLElement): HTMLDivElement {
    const e = document.createElement('div');
    e.className = cls;
    parent.appendChild(e);
    return e;
  }

  private addButton(def: ButtonDef): void {
    const el = this.div(`tc-btn tc-${def.id}`, this.root);
    let icon: HTMLImageElement | null = null;
    if (def.slot) {
      icon = document.createElement('img');
      icon.draggable = false;
      el.appendChild(icon);
    } else el.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[def.id]}</svg>`;
    const cd = this.div('tc-cd', el);
    const txt = document.createElement('span');
    txt.className = 'tc-time';
    el.appendChild(txt);
    if (def.label) {
      const l = document.createElement('span');
      l.className = 'tc-label';
      l.textContent = def.label;
      el.appendChild(l);
    }
    this.buttons.push({ def, el, icon, cd, txt, fingers: new Set() });
  }

  /** The button under a screen point, with some slop so near misses count. */
  private hit(x: number, y: number): Button | null {
    let best: Button | null = null;
    let bestD = Infinity;
    for (const b of this.buttons) {
      const r = b.el.getBoundingClientRect();
      if (!r.width) continue;
      const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2)) - r.width / 2;
      if (d < BUTTON_SLOP && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    return best;
  }

  private down(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('.tc-training')) return;
    e.preventDefault();
    device.set('touch');
    const button = this.hit(e.clientX, e.clientY);
    const p = viewport.toPage(e.clientX, e.clientY);
    const stick = !button && p.x < viewport.width * STICK_ZONE && ![...this.fingers.values()].some((f) => f.stick);
    this.fingers.set(e.pointerId, { button, stick, x0: p.x, y0: p.y, x: p.x, y: p.y, dragging: !button });
    try {
      this.root.setPointerCapture(e.pointerId);
    } catch {
      /* the finger already left */
    }
    if (stick) {
      this.base.style.left = `${p.x}px`;
      this.base.style.top = `${p.y}px`;
      this.base.classList.add('on');
      this.placeKnob(0, 0);
    } else if (button) {
      const { press, hold, tap } = button.def;
      button.fingers.add(e.pointerId);
      button.el.classList.add('on');
      if (press) touch.press(press);
      if (hold) touch.held.add(hold);
      tap?.(this.app);
    }
  }

  private move(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const p = viewport.toPage(e.clientX, e.clientY);
    if (f.stick) {
      let x = ((p.x - f.x0) * viewport.scale) / STICK_RADIUS;
      let y = ((p.y - f.y0) * viewport.scale) / STICK_RADIUS;
      const m = Math.hypot(x, y);
      if (m > 1) {
        x /= m;
        y /= m;
      }
      touch.setStick(x, -y);
      this.placeKnob(x, y);
    } else {
      if (!f.dragging && Math.hypot(p.x - f.x0, p.y - f.y0) * viewport.scale > DRAG_START) f.dragging = true;
      else if (f.dragging) touch.drag((p.x - f.x) * viewport.scale, (p.y - f.y) * viewport.scale);
    }
    f.x = p.x;
    f.y = p.y;
  }

  private up(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    if (f.stick) this.dropStick();
    else if (f.button) this.release(f.button, e.pointerId);
  }

  private release(b: Button, id: number): void {
    b.fingers.delete(id);
    if (b.fingers.size) return;
    b.el.classList.remove('on');
    if (b.def.hold) touch.held.delete(b.def.hold);
  }

  private dropStick(): void {
    touch.setStick(0, 0);
    this.base.classList.remove('on');
    this.base.style.left = '';
    this.base.style.top = '';
    this.placeKnob(0, 0);
  }

  private placeKnob(x: number, y: number): void {
    const r = STICK_RADIUS / viewport.scale;
    this.knob.style.transform = `translate(${x * r}px, ${y * r}px)`;
    this.base.classList.toggle('sprint', touch.sprint);
  }

  /** Let go of everything (pause, match end, app in the background). */
  releaseAll(): void {
    this.fingers.clear();
    for (const b of this.buttons) {
      b.fingers.clear();
      b.el.classList.remove('on');
    }
    this.dropStick();
    touch.releaseAll();
  }

  /** Once per frame. */
  update(): void {
    const app = this.app;
    const m = app.match;
    const p = m?.player;
    const show = app.state === 'match' && !!p && !m!.over && !app.couch;
    if (show !== this.shown) {
      this.shown = show;
      this.root.classList.toggle('hidden', !show);
      this.releaseAll();
    }
    if (!show || !p) return;
    this.root.classList.toggle('training', m!.cfg.mode === 'training');
    this.root.classList.toggle('locked', !!m!.lockTarget);
    this.root.classList.toggle('flyer', !!p.def.numbers.flight || (p.awakened && !!p.def.awakening.hover));
    const slots = app.hud.abilitySlots;
    for (const b of this.buttons) {
      if (!b.def.slot || !b.icon) continue;
      // Knocked down, the dash button becomes Evasive.
      const id = b.def.slot === 'dash' && p.state === 'ragdoll' ? 'recover' : b.def.slot;
      const s = slots.find((x) => x.slot === id);
      b.el.classList.toggle('missing', !s);
      if (!s) continue;
      if (b.icon.src !== s.img.src) b.icon.src = s.img.src;
      const bg = s.cd.style.background;
      if (b.cd.dataset.bg !== bg) {
        b.cd.dataset.bg = bg;
        b.cd.style.background = bg;
      }
      const t = s.txt.textContent ?? '';
      if (b.txt.textContent !== t) b.txt.textContent = t;
      b.el.classList.toggle('ready', s.root.classList.contains('ready'));
      b.el.classList.toggle('combo', s.root.classList.contains('combo'));
      b.el.classList.toggle('evade', id === 'recover' && p.cooldown('recover') <= 0);
    }
  }
}
