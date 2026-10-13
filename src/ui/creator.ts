// Fighter Creator: design a fighter (name, element, body, fighting style,
// look and gear), pick four abilities and an ultimate borrowed from the
// roster, preview it live and save it to one of three slots.
import { getChar, syncCustomFighters } from '../characters/registry';
import { settings } from '../core/settings';
import { buildCustomDef } from '../characters/custom';
import {
  BUILDS,
  CUSTOM_IDS,
  ELEMENT_CHOICES,
  HAIR_COLORS,
  HAIR_STYLES,
  HEADGEAR,
  OUTFIT_COLORS,
  SHOULDERS,
  SKILL_POOL,
  SKIN_TONES,
  STYLES,
  ULT_POOL,
  defaultFighter,
  randomFighter,
  randomName,
  sameMove,
  type CustomFighterData,
  type MoveRef,
} from '../characters/custom/data';
import { CharacterPreview } from './preview';
import { abilityIcon } from './abilityIcons';
import { elementIcon, TYPE_COLORS } from './icons';
import { hexToCss } from '../core/math';
import { ELEMENT_COLORS } from '../render/vfx';
import type { CharId } from '../combat/types';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export interface CreatorHooks {
  button(label: string, onClick: () => void, cls?: string): HTMLButtonElement;
  sfx(name: 'uiClick' | 'uiHover' | 'uiBack'): void;
  back(): void;
  /** Saved: the roster changed (refresh the fighter select). */
  saved(id: CharId): void;
  fight(id: CharId): void;
  /** Move the menu focus (keeps controller navigation in place after a redraw). */
  focus(el: HTMLElement | null): void;
}

export class FighterCreator {
  readonly preview = new CharacterPreview();
  private slot = 0;
  private data: CustomFighterData = defaultFighter(0);
  private dirty = false;
  private formEl: HTMLDivElement;
  private movesEl: HTMLDivElement;
  private nameEl: HTMLDivElement;
  private statusEl: HTMLDivElement;
  private previewTimer = 0;

  constructor(
    readonly root: HTMLDivElement,
    private hooks: CreatorHooks,
  ) {
    root.appendChild(h('div', 'screen-title', 'FIGHTER CREATOR'));
    const layout = h('div', 'cr-layout');
    this.formEl = h('div', 'cr-form');
    const mid = h('div', 'char-mid cr-mid');
    mid.appendChild(this.preview.canvas);
    this.nameEl = h('div', 'char-name');
    mid.appendChild(this.nameEl);
    this.movesEl = h('div', 'cr-moves');
    layout.append(this.formEl, mid, this.movesEl);
    root.appendChild(layout);
    const foot = h('div', 'screen-foot');
    this.statusEl = h('div', 'cr-status');
    foot.append(
      hooks.button('BACK', () => hooks.back(), 'back'),
      hooks.button('RANDOMIZE', () => {
        this.data = randomFighter();
        this.renderForm();
        this.changed(true);
      }),
      hooks.button('SAVE', () => this.save()),
      hooks.button('DELETE', () => this.remove()),
      hooks.button('FIGHT!', () => {
        this.save();
        hooks.fight(CUSTOM_IDS[this.slot]);
      }, 'primary big'),
      this.statusEl,
    );
    root.appendChild(foot);
  }

  /** Open the creator on a slot (its saved fighter, or a fresh one). */
  open(slot = this.slot): void {
    this.slot = slot;
    const saved = settings.get('customFighters')[slot];
    this.data = saved ? structuredClone(saved) : defaultFighter(slot);
    this.dirty = false;
    this.preview.start();
    this.renderForm();
    this.changed(false);
  }

  close(): void {
    this.preview.stop();
  }

  // ------------------------------------------------------------------------
  /** Redraw everything that depends on the fighter (the form redraws itself only when needed). */
  private changed(dirty = true): void {
    if (dirty) this.dirty = true;
    this.renderMoves();
    this.renderName();
    this.status(this.dirty ? 'Unsaved changes' : settings.get('customFighters')[this.slot] ? `Saved in slot ${this.slot + 1}` : `Empty slot ${this.slot + 1}`);
    // Rebuilding the rig is the heavy part; coalesce rapid changes.
    clearTimeout(this.previewTimer);
    this.previewTimer = window.setTimeout(() => this.preview.setCharacter(this.def()), 60);
  }

  private def() {
    return buildCustomDef(this.data, CUSTOM_IDS[this.slot], 0, (id) => getChar(id));
  }

  private status(text: string): void {
    this.statusEl.textContent = text;
  }

  private save(): void {
    const slots = [...settings.get('customFighters')];
    slots[this.slot] = structuredClone(this.data);
    settings.set('customFighters', slots);
    settings.saveNow();
    syncCustomFighters(slots);
    this.dirty = false;
    this.status(`Saved in slot ${this.slot + 1}`);
    this.hooks.saved(CUSTOM_IDS[this.slot]);
  }

  private remove(): void {
    const slots = [...settings.get('customFighters')];
    if (!slots[this.slot]) {
      this.status('This slot is already empty');
      return;
    }
    slots[this.slot] = null;
    settings.set('customFighters', slots);
    settings.saveNow();
    syncCustomFighters(slots);
    this.hooks.saved(CUSTOM_IDS[this.slot]);
    this.open(this.slot);
    this.status(`Slot ${this.slot + 1} cleared`);
  }

  // ------------------------------------------------------------------------
  /** A ◂ value ▸ selector: click steps forward, left/right (or the stick) steps either way. */
  private picker<T>(parent: HTMLElement, label: string, options: T[], get: () => T, set: (v: T) => void, show: (v: T) => string): void {
    const row = h('div', 'set-row cr-row');
    row.appendChild(h('span', 'set-label', label));
    const btn = h('button', 'cr-pick');
    btn.dataset.nav = '';
    btn.dataset.adjust = '';
    const render = () => (btn.innerHTML = `<b>◂</b><span>${show(get())}</span><b>▸</b>`);
    const step = (d: number) => {
      const i = Math.max(0, options.indexOf(get()));
      set(options[(i + d + options.length) % options.length]);
      this.hooks.sfx('uiClick');
      if (label === 'Save slot') {
        this.hooks.focus(this.formEl.querySelector<HTMLElement>('.cr-pick'));
        return;
      }
      render();
      this.changed();
    };
    btn.addEventListener('click', (e) => {
      const r = btn.getBoundingClientRect();
      step((e as MouseEvent).clientX && (e as MouseEvent).clientX < r.left + r.width * 0.3 ? -1 : 1);
    });
    btn.addEventListener('nav-adjust', (e) => step((e as CustomEvent<number>).detail));
    render();
    row.appendChild(btn);
    parent.appendChild(row);
  }

  private swatch(c: number): string {
    return `<i class="cr-sw" style="background:${hexToCss(c)}"></i>`;
  }

  private renderForm(): void {
    const f = this.formEl;
    f.innerHTML = '';
    const d = this.data;
    const saved = settings.get('customFighters');
    this.picker(f, 'Save slot', [0, 1, 2], () => this.slot, (v) => this.open(v), (v) => `Slot ${v + 1} · ${saved[v] ? esc(saved[v]!.name) : 'empty'}`);
    // Name and title
    for (const [key, label, max] of [['name', 'Name', 18], ['title', 'Title', 22]] as const) {
      const row = h('div', 'set-row cr-row');
      row.appendChild(h('span', 'set-label', label));
      const inp = h('input', 'cr-text') as HTMLInputElement;
      inp.type = 'text';
      inp.maxLength = max;
      inp.value = d[key];
      inp.dataset.nav = '';
      inp.dataset.key = key;
      inp.addEventListener('input', () => {
        d[key] = inp.value.replace(/[<>&"]/g, '');
        this.dirty = true;
        this.renderName();
        this.status('Unsaved changes');
      });
      inp.addEventListener('keydown', (e) => e.stopPropagation());
      row.appendChild(inp);
      if (key === 'name') {
        const dice = this.hooks.button('🎲', () => {
          d.name = randomName();
          inp.value = d.name;
          this.changed();
        }, 'cr-dice');
        row.appendChild(dice);
      }
      f.appendChild(row);
    }
    f.appendChild(h('div', 'set-head', 'BODY'));
    this.picker(f, 'Element', ELEMENT_CHOICES, () => d.element, (v) => (d.element = v), (v) => `<img class="cr-el" src="${elementIcon(v, 32)}"/>${cap(v)}`);
    this.picker(f, 'Build', BUILDS.map((b) => b[0]), () => d.build, (v) => (d.build = v), (v) => { const b = BUILDS.find((x) => x[0] === v)!; return `${b[1]} <small>${b[2]}</small>`; });
    this.picker(f, 'Fighting style', STYLES.map((b) => b[0]), () => d.style, (v) => (d.style = v), (v) => { const b = STYLES.find((x) => x[0] === v)!; return `${b[1]} <small>${b[2]}</small>`; });
    this.picker(f, 'Skin', SKIN_TONES, () => d.skin, (v) => (d.skin = v), (v) => `${this.swatch(v)}Tone ${SKIN_TONES.indexOf(v) + 1}`);
    f.appendChild(h('div', 'set-head', 'LOOK'));
    this.picker(f, 'Hair', HAIR_STYLES.map((b) => b[0]), () => d.hairStyle, (v) => (d.hairStyle = v), (v) => HAIR_STYLES.find((x) => x[0] === v)![1]);
    this.picker(f, 'Hair colour', HAIR_COLORS, () => d.hair, (v) => (d.hair = v), (v) => `${this.swatch(v)}Colour ${HAIR_COLORS.indexOf(v) + 1}`);
    this.picker(f, 'Outfit', OUTFIT_COLORS, () => d.primary, (v) => (d.primary = v), (v) => `${this.swatch(v)}Main`);
    this.picker(f, 'Trim', OUTFIT_COLORS, () => d.secondary, (v) => (d.secondary = v), (v) => `${this.swatch(v)}Pants & trim`);
    this.picker(f, 'Accent', OUTFIT_COLORS, () => d.accent, (v) => (d.accent = v), (v) => `${this.swatch(v)}Gloves & gear`);
    this.picker(f, 'Headgear', HEADGEAR.map((b) => b[0]), () => d.headgear, (v) => (d.headgear = v), (v) => HEADGEAR.find((x) => x[0] === v)![1]);
    this.picker(f, 'Shoulders', SHOULDERS.map((b) => b[0]), () => d.shoulders, (v) => (d.shoulders = v), (v) => SHOULDERS.find((x) => x[0] === v)![1]);
    this.picker(f, 'Cape', [false, true], () => d.cape, (v) => (d.cape = v), (v) => (v ? 'On' : 'Off'));
  }

  private renderName(): void {
    const d = this.data;
    const ec = ELEMENT_COLORS[d.element];
    this.nameEl.innerHTML = `<img src="${elementIcon(d.element, 64)}"/><div><b>${esc(d.name.toUpperCase() || 'NAMELESS')}</b><span>${esc(d.title)} · ${d.element.toUpperCase()}</span></div><em style="background:${hexToCss(ec.main)}">CUSTOM</em>`;
  }

  private renderMoves(): void {
    const m = this.movesEl;
    m.innerHTML = '';
    const d = this.data;
    const def = this.def();
    m.appendChild(h('div', 'set-head', 'ABILITIES'));
    d.skills.forEach((ref, i) => {
      const others = d.skills.filter((_, k) => k !== i);
      const options = SKILL_POOL.filter((p) => sameMove(p, ref) || !others.some((o) => sameMove(o, p)));
      this.movePicker(m, `${i + 1}`, options, () => d.skills[i], (v) => (d.skills[i] = v), def, `skill${i + 1}` as 'skill1');
    });
    m.appendChild(h('div', 'set-head', 'ULTIMATE'));
    const ultRefs: MoveRef[] = ULT_POOL.map((c) => ({ char: c, slot: 'ult' }));
    this.movePicker(m, 'G', ultRefs, () => ({ char: d.ultimate, slot: 'ult' }), (v) => (d.ultimate = v.char), def, 'ultimate');
    m.appendChild(h('div', 'cr-note', 'Borrowed abilities keep their original element and effects. Bonuses tied to another fighter’s meter only apply to that fighter.'));
  }

  private movePicker(parent: HTMLElement, key: string, options: MoveRef[], get: () => MoveRef, set: (v: MoveRef) => void, def: ReturnType<FighterCreator['def']>, slot: 'skill1' | 'skill2' | 'skill3' | 'skill4' | 'ultimate'): void {
    const card = h('button', 'cr-move');
    card.dataset.nav = '';
    card.dataset.adjust = '';
    const render = () => {
      const ref = get();
      const owner = getChar(ref.char);
      const mv = ref.slot === 'ult' ? owner.ultimate : owner.skills[ref.slot];
      card.innerHTML = `<b class="arr">◂</b><img src="${abilityIcon(def, slot, 64)}"/><div><div class="sk-head"><kbd>${key}</kbd> <b>${mv.name}</b> <span class="tag" style="background:${TYPE_COLORS[mv.type] ?? '#888'}">${mv.type}</span> <small>from ${owner.name.split(' ')[0] === 'Super' ? 'Mateo' : owner.name.split(' ')[0]}</small></div><div class="sk-desc">${mv.desc}</div></div><b class="arr">▸</b>`;
    };
    const step = (dir: number) => {
      const i = Math.max(0, options.findIndex((o) => sameMove(o, get())));
      set(options[(i + dir + options.length) % options.length]);
      this.hooks.sfx('uiClick');
      const idx = [...this.movesEl.querySelectorAll('.cr-move')].indexOf(card);
      this.changed();
      this.hooks.focus(this.movesEl.querySelectorAll<HTMLElement>('.cr-move')[idx] ?? null);
    };
    card.addEventListener('click', (e) => {
      const r = card.getBoundingClientRect();
      step((e as MouseEvent).clientX && (e as MouseEvent).clientX < r.left + r.width * 0.25 ? -1 : 1);
    });
    card.addEventListener('nav-adjust', (e) => step((e as CustomEvent<number>).detail));
    render();
    parent.appendChild(card);
  }
}
