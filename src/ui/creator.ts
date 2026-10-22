// Fighter Creator: a tabbed studio for designing fighters. Identity
// (name, title, element, archetype templates, full-look presets, "inspired
// by" a roster fighter), body sliders and fighting style, face, hair, outfit,
// gear, a configurable aura, four abilities and an ultimate from a filterable
// browser (Forge abilities in your own element plus the roster's), stat
// points with a radar chart, and a signature passive. Live 3D preview with
// poses and zoom, undo/redo, eight save slots in a gallery, share codes, and
// a test room.
import { getChar, ROSTER, syncCustomFighters } from '../characters/registry';
import { settings } from '../core/settings';
import { buildCustomDef } from '../characters/custom';
import {
  AURA_GROUNDS,
  AURA_SOURCES,
  AURAS,
  BACKS,
  BELTS,
  BOOTS,
  EARS,
  FORGE_SKILL_IDS,
  LOOKS,
  PATTERNS,
  ROSTER_ULTS,
  TAILS,
  isForgeUlt,
  BUILDS,
  CUSTOM_IDS,
  ELEMENT_CHOICES,
  EMBLEMS,
  EYES,
  FACIAL,
  HAIR_COLORS,
  HAIR_STYLES,
  HANDS,
  HATS,
  HEADGEAR,
  MARKINGS,
  MASKS,
  PASSIVES,
  SHOULDERS,
  SKILL_POOL,
  SKIN_TONES,
  SLOT_COUNT,
  STAT_BUDGET,
  STAT_MAX,
  STAT_MIN,
  STATS,
  STYLES,
  SWATCHES,
  TEMPLATES,
  ULT_POOL,
  defaultFighter,
  exportCode,
  importCode,
  randomName,
  randomTitle,
  randomize,
  sameMove,
  statTotal,
  type CustomFighterData,
  type MoveRef,
  type RandomPart,
  type StatId,
  type UltId,
} from '../characters/custom/data';
import { forgeSkill, forgeUlt } from '../characters/custom/forge';
import { CharacterPreview } from './preview';
import { abilityIcon, comboIcon, forgeIcon, type IconSlot } from './abilityIcons';
import { elementIcon, TYPE_COLORS } from './icons';
import { portrait } from './portraits';
import { hexToCss } from '../core/math';
import { ELEMENT_COLORS } from '../render/vfx';
import type { AttackType, BaseCharId, CharId, MoveDef } from '../combat/types';
import type { CharacterDef } from '../characters/types';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const first = (c: CharacterDef) => (c.name.split(' ')[0] === 'Super' ? 'Mateo' : c.name.split(' ')[0]);

export interface CreatorHooks {
  button(label: string, onClick: () => void, cls?: string): HTMLButtonElement;
  sfx(name: 'uiClick' | 'uiHover' | 'uiBack'): void;
  back(): void;
  /** Saved: the roster changed (refresh the fighter select). */
  saved(id: CharId): void;
  fight(id: CharId): void;
  /** Jump into the training room with this fighter. */
  test(id: CharId): void;
  /** Move the menu focus (keeps controller navigation in place after a redraw). */
  focus(el: HTMLElement | null): void;
}

type TabId = 'identity' | 'body' | 'face' | 'hair' | 'outfit' | 'gear' | 'effects' | 'moves' | 'stats' | 'passive';
const TABS: [TabId, string, string][] = [
  ['identity', 'Identity', '🪪'],
  ['body', 'Body', '💪'],
  ['face', 'Face', '🙂'],
  ['hair', 'Hair', '💇'],
  ['outfit', 'Outfit', '👕'],
  ['gear', 'Gear', '🎩'],
  ['effects', 'Aura', '✨'],
  ['moves', 'Moves', '⚔️'],
  ['stats', 'Stats', '📊'],
  ['passive', 'Passive', '🧬'],
];
const RANDOM_PARTS: [RandomPart, string][] = [
  ['all', 'EVERYTHING'],
  ['look', 'LOOK'],
  ['aura', 'AURA'],
  ['body', 'BODY'],
  ['moves', 'MOVES'],
  ['stats', 'STATS'],
];
type MoveSlot = 0 | 1 | 2 | 3 | 'ult';
const AURA_ICON: Partial<Record<CustomFighterData['aura'], string>> = {
  none: '⦸',
  embers: '✦',
  flames: '🔥',
  sparks: '✴',
  storm: '⚡',
  swirl: '🌀',
  orbs: '🔮',
  wisps: '👻',
  petals: '🌸',
  leaves: '🍃',
  bubbles: '🫧',
  pixels: '👾',
  stars: '✨',
  snow: '❄️',
  smoke: '💨',
  hearts: '💗',
  runes: 'ᚱ',
  notes: '🎵',
  void: '🕳️',
  prism: '🌈',
  shards: '💎',
};

export class FighterCreator {
  readonly preview = new CharacterPreview();
  private slot = 0;
  private data: CustomFighterData = defaultFighter(0);
  private dirty = false;
  private tab: TabId = 'identity';
  private tabsEl: HTMLDivElement;
  private panelEl: HTMLDivElement;
  private nameEl: HTMLDivElement;
  private statusEl: HTMLDivElement;
  private modalEl: HTMLDivElement;
  private randomBtn: HTMLButtonElement;
  private randomPart = 0;
  private previewTimer = 0;
  private historyTimer = 0;
  private history: string[] = [];
  private hIndex = -1;
  private leaveArmed = false;
  /** Moves tab state. */
  private moveSlot: MoveSlot = 0;
  private moveType: AttackType | 'ALL' = 'ALL';
  private moveFrom: BaseCharId | 'forge' | 'ALL' = 'ALL';
  private moveQuery = '';
  private openColor = '';

  constructor(
    readonly root: HTMLDivElement,
    private hooks: CreatorHooks,
  ) {
    this.preview.setFraming(8.6, 1.12);
    const head = h('div', 'cr-head');
    head.appendChild(h('div', 'screen-title', 'FIGHTER CREATOR'));
    const tools = h('div', 'cr-tools');
    tools.append(
      this.tool('↶ UNDO', () => this.undo()),
      this.tool('↷ REDO', () => this.redo()),
      this.tool('▦ GALLERY', () => this.showGallery()),
      this.tool('⇄ SHARE', () => this.showShare()),
    );
    head.appendChild(tools);
    root.appendChild(head);
    const layout = h('div', 'cr-layout');
    this.tabsEl = h('div', 'cr-tabs');
    this.panelEl = h('div', 'cr-panel');
    const mid = h('div', 'char-mid cr-mid');
    mid.appendChild(this.preview.canvas);
    mid.appendChild(this.previewBar());
    this.nameEl = h('div', 'char-name');
    mid.appendChild(this.nameEl);
    layout.append(this.tabsEl, this.panelEl, mid);
    root.appendChild(layout);
    const foot = h('div', 'screen-foot');
    this.statusEl = h('div', 'cr-status');
    this.randomBtn = hooks.button('🎲 RANDOM: EVERYTHING', () => this.roll());
    this.randomBtn.dataset.adjust = '';
    this.randomBtn.addEventListener('nav-adjust', (e) => {
      this.randomPart = (this.randomPart + (e as CustomEvent<number>).detail + RANDOM_PARTS.length) % RANDOM_PARTS.length;
      this.randomBtn.textContent = `🎲 RANDOM: ${RANDOM_PARTS[this.randomPart][1]}`;
    });
    foot.append(
      hooks.button('BACK', () => this.leave(), 'back'),
      this.randomBtn,
      hooks.button('SAVE', () => this.save()),
      hooks.button('TEST ROOM', () => {
        this.save();
        hooks.test(CUSTOM_IDS[this.slot]);
      }),
      hooks.button('FIGHT!', () => {
        this.save();
        hooks.fight(CUSTOM_IDS[this.slot]);
      }, 'primary big'),
      this.statusEl,
    );
    root.appendChild(foot);
    this.modalEl = h('div', 'cr-modal hidden');
    root.appendChild(this.modalEl);
    this.renderTabs();
    window.addEventListener('keydown', (e) => {
      if (this.root.classList.contains('hidden') || !(e.ctrlKey || e.metaKey)) return;
      if (e.code === 'KeyZ' && !e.shiftKey) {
        e.preventDefault();
        this.undo();
      } else if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) {
        e.preventDefault();
        this.redo();
      } else if (e.code === 'KeyS') {
        e.preventDefault();
        this.save();
      }
    });
  }

  private tool(label: string, fn: () => void): HTMLButtonElement {
    const b = h('button', 'cr-tool', label);
    b.dataset.nav = '';
    b.addEventListener('click', () => {
      this.hooks.sfx('uiClick');
      fn();
    });
    return b;
  }

  // ------------------------------------------------------------------------
  // Lifecycle
  // ------------------------------------------------------------------------
  /** Open the creator on a slot (its saved fighter, or a fresh one). */
  open(slot = this.slot): void {
    this.load(slot);
    this.preview.start();
    this.closeModal();
  }

  close(): void {
    this.preview.stop();
  }

  /** Esc / Back: close a dialog first, then warn once about unsaved work. */
  back(): void {
    if (!this.modalEl.classList.contains('hidden')) {
      this.closeModal();
      return;
    }
    this.leave();
  }

  /** Bumpers / Q-E: next or previous tab. */
  cycleTab(d: -1 | 1): void {
    const i = TABS.findIndex(([id]) => id === this.tab);
    this.setTab(TABS[(i + d + TABS.length) % TABS.length][0]);
  }

  private leave(): void {
    if (this.dirty && !this.leaveArmed) {
      this.leaveArmed = true;
      this.status('Unsaved changes. Press BACK again to discard them.', true);
      return;
    }
    this.leaveArmed = false;
    this.hooks.back();
  }

  private load(slot: number): void {
    this.slot = slot;
    const saved = settings.get('customFighters')[slot];
    this.data = saved ? structuredClone(saved) : defaultFighter(slot);
    this.dirty = false;
    this.leaveArmed = false;
    this.history = [];
    this.hIndex = -1;
    this.pushHistory();
    this.refreshAll();
    this.status(saved ? `Editing slot ${slot + 1}` : `New fighter in slot ${slot + 1}`);
  }

  // ------------------------------------------------------------------------
  // Change tracking
  // ------------------------------------------------------------------------
  /** Something changed: redraw the dependent bits (the open panel redraws itself only when asked). */
  private changed(opts: { panel?: boolean; history?: 'now' | 'later' } = {}): void {
    this.dirty = true;
    this.leaveArmed = false;
    this.renderName();
    this.status('Unsaved changes');
    if (opts.panel) this.renderPanel();
    clearTimeout(this.previewTimer);
    this.previewTimer = window.setTimeout(() => this.refreshPreview(), 60);
    clearTimeout(this.historyTimer);
    if (opts.history === 'later') this.historyTimer = window.setTimeout(() => this.pushHistory(), 450);
    else this.pushHistory();
  }

  private pushHistory(): void {
    const snap = JSON.stringify(this.data);
    if (this.history[this.hIndex] === snap) return;
    this.history = this.history.slice(0, this.hIndex + 1);
    this.history.push(snap);
    if (this.history.length > 80) this.history.shift();
    this.hIndex = this.history.length - 1;
  }

  private undo(): void {
    if (this.hIndex <= 0) return this.status('Nothing to undo');
    this.hIndex--;
    this.data = JSON.parse(this.history[this.hIndex]);
    this.dirty = true;
    this.refreshAll();
    this.status('Undone');
  }

  private redo(): void {
    if (this.hIndex >= this.history.length - 1) return this.status('Nothing to redo');
    this.hIndex++;
    this.data = JSON.parse(this.history[this.hIndex]);
    this.dirty = true;
    this.refreshAll();
    this.status('Redone');
  }

  private refreshAll(): void {
    this.renderTabs();
    this.renderPanel();
    this.renderName();
    this.refreshPreview();
  }

  private def(): CharacterDef {
    return buildCustomDef(this.data, CUSTOM_IDS[this.slot], 0, (id) => getChar(id));
  }

  private refreshPreview(): void {
    this.preview.setCharacter(this.def());
    this.preview.setMoteColor(ELEMENT_COLORS[this.data.element].light);
    this.preview.setMotes(this.data.aura === 'none');
  }

  private status(text: string, warn = false): void {
    this.statusEl.textContent = text;
    this.statusEl.classList.toggle('warn', warn);
  }

  private roll(): void {
    const [part, label] = RANDOM_PARTS[this.randomPart];
    this.data = randomize(this.data, part);
    this.changed({ panel: true });
    this.status(`Randomized ${label.toLowerCase()}`);
  }

  // ------------------------------------------------------------------------
  // Saving
  // ------------------------------------------------------------------------
  private slots(): (CustomFighterData | null)[] {
    return [...settings.get('customFighters')];
  }

  private writeSlots(slots: (CustomFighterData | null)[]): void {
    settings.set('customFighters', slots);
    settings.saveNow();
    syncCustomFighters(slots);
  }

  private save(): void {
    const slots = this.slots();
    slots[this.slot] = structuredClone(this.data);
    this.writeSlots(slots);
    this.dirty = false;
    this.leaveArmed = false;
    this.status(`Saved in slot ${this.slot + 1}`);
    this.hooks.saved(CUSTOM_IDS[this.slot]);
  }

  // ------------------------------------------------------------------------
  // Preview toolbar
  // ------------------------------------------------------------------------
  private previewBar(): HTMLDivElement {
    const bar = h('div', 'cr-pbar');
    const poses: [CharacterPreview['pose'], string][] = [
      ['showcase', 'Showcase'],
      ['idle', 'Idle'],
      ['run', 'Run'],
      ['block', 'Guard'],
      ['victory', 'Victory'],
    ];
    const poseBtns = poses.map(([id, label]) => {
      const b = h('button', `cr-chip${id === 'showcase' ? ' on' : ''}`, label);
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        this.preview.pose = id;
        poseBtns.forEach((x) => x.classList.toggle('on', x === b));
        this.hooks.sfx('uiClick');
      });
      return b;
    });
    bar.append(...poseBtns);
    let zoom = 0;
    const zb = h('button', 'cr-chip', '🔍 Face');
    zb.dataset.nav = '';
    zb.addEventListener('click', () => {
      zoom = zoom ? 0 : 1;
      this.preview.setZoom(zoom);
      zb.classList.toggle('on', !!zoom);
      this.hooks.sfx('uiClick');
    });
    let awake = false;
    const ab = h('button', 'cr-chip', '⚡ Awakened');
    ab.dataset.nav = '';
    ab.addEventListener('click', () => {
      awake = !awake;
      this.preview.setAwakened(awake);
      ab.classList.toggle('on', awake);
      this.hooks.sfx('uiClick');
    });
    const sb = h('button', 'cr-chip on', '⟳ Spin');
    sb.dataset.nav = '';
    sb.addEventListener('click', () => {
      this.preview.spin = !this.preview.spin;
      sb.classList.toggle('on', this.preview.spin);
      this.hooks.sfx('uiClick');
    });
    bar.append(zb, ab, sb);
    return bar;
  }

  // ------------------------------------------------------------------------
  // Tabs and panels
  // ------------------------------------------------------------------------
  private renderTabs(): void {
    this.tabsEl.innerHTML = '';
    for (const [id, label, icon] of TABS) {
      const b = h('button', `cr-tab${id === this.tab ? ' on' : ''}`, `<i>${icon}</i><span>${label}</span>`);
      b.dataset.nav = '';
      b.addEventListener('click', () => this.setTab(id));
      this.tabsEl.appendChild(b);
    }
  }

  private setTab(id: TabId): void {
    if (this.tab === id) return;
    this.tab = id;
    this.hooks.sfx('uiClick');
    this.renderTabs();
    this.renderPanel();
    this.hooks.focus(this.tabsEl.querySelector<HTMLElement>('.cr-tab.on'));
  }

  private renderPanel(): void {
    const p = this.panelEl;
    const scroll = p.scrollTop;
    p.innerHTML = '';
    switch (this.tab) {
      case 'identity':
        this.identityPanel(p);
        break;
      case 'body':
        this.bodyPanel(p);
        break;
      case 'face':
        this.facePanel(p);
        break;
      case 'hair':
        this.hairPanel(p);
        break;
      case 'outfit':
        this.outfitPanel(p);
        break;
      case 'gear':
        this.gearPanel(p);
        break;
      case 'effects':
        this.effectsPanel(p);
        break;
      case 'moves':
        this.movesPanel(p);
        break;
      case 'stats':
        this.statsPanel(p);
        break;
      case 'passive':
        this.passivePanel(p);
        break;
    }
    p.scrollTop = scroll;
  }

  private headline(p: HTMLElement, text: string, sub = ''): void {
    p.appendChild(h('div', 'set-head cr-h', `${text}${sub ? `<small>${sub}</small>` : ''}`));
  }

  /** A row of option chips; the chosen one is highlighted. */
  private chips<T>(p: HTMLElement, label: string, options: readonly (readonly [T, string, ...unknown[]])[], get: () => T, set: (v: T) => void, render?: (v: T, label: string) => string, quiet = false): void {
    if (label) p.appendChild(h('div', 'cr-label', label));
    const box = h('div', 'cr-chips');
    const btns = options.map(([v, l]) => {
      const b = h('button', `cr-chip${get() === v ? ' on' : ''}`, render ? render(v, l) : l);
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        set(v);
        btns.forEach((x, i) => x.classList.toggle('on', options[i][0] === get()));
        this.hooks.sfx('uiClick');
        if (!quiet) this.changed();
      });
      return b;
    });
    box.append(...btns);
    p.appendChild(box);
  }

  /** Colour picker: curated swatches plus hue / shade sliders for any colour. */
  private colorField(p: HTMLElement, key: string, label: string, colors: number[], get: () => number, set: (v: number) => void): void {
    const row = h('button', 'cr-colorrow', `<span>${label}</span><i class="cr-sw big" style="background:${hexToCss(get())}"></i>`);
    row.dataset.nav = '';
    const body = h('div', `cr-colorbody${this.openColor === key ? '' : ' hidden'}`);
    row.addEventListener('click', () => {
      this.openColor = this.openColor === key ? '' : key;
      this.hooks.sfx('uiClick');
      this.renderPanel();
      this.hooks.focus(this.panelEl.querySelector<HTMLElement>(`.cr-colorrow[data-key="${key}"]`));
    });
    row.dataset.key = key;
    p.appendChild(row);
    if (this.openColor !== key) return;
    const grid = h('div', 'cr-swatches');
    const swBtns = colors.map((c) => {
      const b = h('button', `cr-swatch${c === get() ? ' on' : ''}`);
      b.style.background = hexToCss(c);
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        set(c);
        swBtns.forEach((x) => x.classList.toggle('on', x === b));
        (row.querySelector('.cr-sw') as HTMLElement).style.background = hexToCss(c);
        this.hooks.sfx('uiClick');
        this.changed();
      });
      return b;
    });
    grid.append(...swBtns);
    body.appendChild(grid);
    // Hue / saturation / lightness sliders for anything else.
    const hsl = { h: 0, s: 0, l: 0 };
    const c0 = get();
    const r = ((c0 >> 16) & 255) / 255;
    const g = ((c0 >> 8) & 255) / 255;
    const bl = (c0 & 255) / 255;
    const mx = Math.max(r, g, bl);
    const mn = Math.min(r, g, bl);
    hsl.l = (mx + mn) / 2;
    const dd = mx - mn;
    hsl.s = dd === 0 ? 0 : dd / (1 - Math.abs(2 * hsl.l - 1));
    hsl.h = dd === 0 ? 0 : mx === r ? ((g - bl) / dd) % 6 : mx === g ? (bl - r) / dd + 2 : (r - g) / dd + 4;
    hsl.h = ((hsl.h * 60) + 360) % 360;
    const apply = () => {
      const c = (1 - Math.abs(2 * hsl.l - 1)) * hsl.s;
      const x = c * (1 - Math.abs(((hsl.h / 60) % 2) - 1));
      const m = hsl.l - c / 2;
      const [rr, gg, bb] = hsl.h < 60 ? [c, x, 0] : hsl.h < 120 ? [x, c, 0] : hsl.h < 180 ? [0, c, x] : hsl.h < 240 ? [0, x, c] : hsl.h < 300 ? [x, 0, c] : [c, 0, x];
      const hex = (Math.round((rr + m) * 255) << 16) | (Math.round((gg + m) * 255) << 8) | Math.round((bb + m) * 255);
      set(hex);
      (row.querySelector('.cr-sw') as HTMLElement).style.background = hexToCss(hex);
      swBtns.forEach((x) => x.classList.remove('on'));
      this.changed({ history: 'later' });
    };
    const slider = (name: string, key2: 'h' | 's' | 'l', max: number, bg: string) => {
      const line = h('label', 'cr-slider', `<span>${name}</span>`);
      const inp = h('input') as HTMLInputElement;
      inp.type = 'range';
      inp.min = '0';
      inp.max = String(max);
      inp.step = key2 === 'h' ? '1' : '0.01';
      inp.value = String(hsl[key2]);
      inp.dataset.nav = '';
      inp.style.background = bg;
      inp.addEventListener('input', () => {
        hsl[key2] = Number(inp.value);
        apply();
      });
      line.appendChild(inp);
      body.appendChild(line);
    };
    slider('Hue', 'h', 359, 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)');
    slider('Vivid', 's', 1, 'linear-gradient(90deg,#888,#f4a)');
    slider('Shade', 'l', 1, 'linear-gradient(90deg,#000,#888,#fff)');
    p.appendChild(body);
  }

  private bodySlider(p: HTMLElement, label: string, key: keyof CustomFighterData['body'], lo: string, hi: string): void {
    const line = h('label', 'cr-slider body', `<span>${label}</span><small>${lo}</small>`);
    const inp = h('input') as HTMLInputElement;
    inp.type = 'range';
    inp.min = '-1';
    inp.max = '1';
    inp.step = '0.1';
    inp.value = String(this.data.body[key]);
    inp.dataset.nav = '';
    inp.addEventListener('input', () => {
      this.data.body[key] = Number(inp.value);
      this.changed({ history: 'later' });
    });
    line.appendChild(inp);
    line.appendChild(h('small', '', hi));
    p.appendChild(line);
  }

  // ---- Identity ---------------------------------------------------------------
  private identityPanel(p: HTMLElement): void {
    const d = this.data;
    this.headline(p, 'IDENTITY');
    for (const [key, label, max, roll] of [['name', 'Name', 18, randomName], ['title', 'Title', 22, randomTitle]] as const) {
      const row = h('div', 'cr-textrow');
      row.appendChild(h('span', 'cr-label', label));
      const inp = h('input', 'cr-text') as HTMLInputElement;
      inp.type = 'text';
      inp.maxLength = max;
      inp.value = d[key];
      inp.dataset.nav = '';
      inp.addEventListener('input', () => {
        d[key] = inp.value.replace(/[<>&"]/g, '');
        this.changed({ history: 'later' });
      });
      inp.addEventListener('keydown', (e) => e.stopPropagation());
      const dice = this.tool('🎲', () => {
        d[key] = roll();
        inp.value = d[key];
        this.changed();
      });
      row.append(inp, dice);
      p.appendChild(row);
    }
    this.headline(p, 'ELEMENT', 'Colours the glow, emblem, combo and Awakening');
    this.chips(p, '', ELEMENT_CHOICES.map((e) => [e, cap(e)] as const), () => d.element, (v) => (d.element = v), (v, l) => `<img src="${elementIcon(v, 32)}"/>${l}`);
    this.headline(p, 'START FROM AN ARCHETYPE', 'Sets body, stats, passive and moves (keeps your look)');
    const tgrid = h('div', 'cr-cards');
    for (const t of TEMPLATES) {
      const b = h('button', 'cr-card', `<b>${t.name}</b><small>${t.desc}</small>`);
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        this.data = t.make(structuredClone(this.data));
        this.hooks.sfx('uiClick');
        this.changed({ panel: true });
        this.status(`Applied the ${t.name} archetype`);
      });
      tgrid.appendChild(b);
    }
    p.appendChild(tgrid);
    this.headline(p, 'LOOK PRESETS', 'Full outfits with a matching aura (keeps your moves and stats)');
    const lgrid = h('div', 'cr-cards three');
    for (const l of LOOKS) {
      const b = h('button', 'cr-card', `<b>${l.name}</b>`);
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        this.data = l.make(structuredClone(this.data));
        this.hooks.sfx('uiClick');
        this.changed({ panel: true });
        this.status(`Applied the ${l.name} look`);
      });
      lgrid.appendChild(b);
    }
    p.appendChild(lgrid);
    this.headline(p, 'INSPIRED BY', 'Borrow a roster fighter’s element, colours and kit');
    const igrid = h('div', 'cr-inspire');
    for (const c of ROSTER.filter((x) => !x.custom && !x.overpowered)) {
      const b = h('button', 'cr-ins', `<img src="${portrait(c)}"/><span>${first(c)}</span>`);
      b.style.setProperty('--c', hexToCss(c.color));
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        this.inspire(c);
        this.hooks.sfx('uiClick');
      });
      igrid.appendChild(b);
    }
    p.appendChild(igrid);
  }

  private inspire(c: CharacterDef): void {
    const d = this.data;
    d.element = c.element;
    d.primary = c.color;
    d.accent = ELEMENT_COLORS[c.element].light;
    d.secondary = ELEMENT_COLORS[c.element].dark;
    const own = SKILL_POOL.filter((m) => m.char === c.id);
    const skills = [...own];
    for (const m of d.skills) if (skills.length < 4 && !skills.some((s) => sameMove(s, m))) skills.push(m);
    for (const m of SKILL_POOL) if (skills.length < 4 && !skills.some((s) => sameMove(s, m))) skills.push(m);
    d.skills = skills.slice(0, 4) as CustomFighterData['skills'];
    if (ROSTER_ULTS.includes(c.id as BaseCharId)) d.ultimate = c.id as BaseCharId;
    this.changed({ panel: true });
    this.status(`Inspired by ${c.name}`);
  }

  // ---- Body ---------------------------------------------------------------------
  private bodyPanel(p: HTMLElement): void {
    const d = this.data;
    this.headline(p, 'FRAME', 'Sets base speed, weight and health');
    this.chips(p, '', BUILDS, () => d.build, (v) => (d.build = v), (_v, l) => l);
    this.headline(p, 'PROPORTIONS', 'Bigger and taller fighters are heavier to knock away');
    this.bodySlider(p, 'Height', 'height', 'Short', 'Tall');
    this.bodySlider(p, 'Bulk', 'bulk', 'Slim', 'Broad');
    this.bodySlider(p, 'Head', 'head', 'Small', 'Big');
    this.bodySlider(p, 'Arms', 'arms', 'Short', 'Long');
    this.bodySlider(p, 'Legs', 'legs', 'Short', 'Long');
    this.headline(p, 'FIGHTING STYLE', 'Your four-hit basic combo');
    const grid = h('div', 'cr-cards');
    for (const [id, label, desc] of STYLES) {
      const b = h('button', `cr-card${d.style === id ? ' on' : ''}`, `<b>${label}</b><small>${desc}</small>`);
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        d.style = id;
        grid.querySelectorAll('.cr-card').forEach((x) => x.classList.toggle('on', x === b));
        this.hooks.sfx('uiClick');
        this.changed();
        window.setTimeout(() => this.def().m1.forEach((m, i) => window.setTimeout(() => this.preview.play(m.anim), i * 700)), 120);
      });
      grid.appendChild(b);
    }
    p.appendChild(grid);
    this.headline(p, 'SKIN');
    this.colorField(p, 'skin', 'Skin tone', SKIN_TONES, () => d.skin, (v) => (d.skin = v));
  }

  // ---- Face -------------------------------------------------------------------
  private facePanel(p: HTMLElement): void {
    const d = this.data;
    this.headline(p, 'EYES');
    this.chips(p, '', EYES, () => d.eyes, (v) => (d.eyes = v));
    this.colorField(p, 'eyes', 'Eye colour', SWATCHES, () => d.eyeColor, (v) => (d.eyeColor = v));
    this.headline(p, 'FACIAL HAIR', 'Uses your hair colour');
    this.chips(p, '', FACIAL, () => d.facial, (v) => (d.facial = v));
    this.headline(p, 'FACE MARKINGS');
    this.chips(p, '', MARKINGS, () => d.marking, (v) => (d.marking = v));
    this.colorField(p, 'mark', 'Marking colour', SWATCHES, () => d.markColor, (v) => (d.markColor = v));
    this.headline(p, 'MASK');
    this.chips(p, '', MASKS, () => d.mask, (v) => (d.mask = v));
    this.headline(p, 'EYEWEAR & HEAD');
    this.chips(p, '', HEADGEAR, () => d.headgear, (v) => (d.headgear = v));
  }

  // ---- Hair -------------------------------------------------------------------
  private hairPanel(p: HTMLElement): void {
    const d = this.data;
    this.headline(p, 'HAIRSTYLE');
    this.chips(p, '', HAIR_STYLES, () => d.hairStyle, (v) => (d.hairStyle = v));
    this.headline(p, 'COLOUR');
    this.openColor ||= 'hair';
    this.colorField(p, 'hair', 'Hair colour', [...HAIR_COLORS, ...SWATCHES.slice(0, 10)], () => d.hair, (v) => (d.hair = v));
    this.headline(p, 'HAT', 'Helmets and ninja wraps hide the hair');
    this.chips(p, '', HATS, () => d.hat, (v) => (d.hat = v));
    this.headline(p, 'EARS', 'Animal ears use your hair colour');
    this.chips(p, '', EARS, () => d.ears, (v) => (d.ears = v));
  }

  // ---- Outfit -------------------------------------------------------------------
  private outfitPanel(p: HTMLElement): void {
    const d = this.data;
    this.headline(p, 'COLOURS');
    this.colorField(p, 'primary', 'Top', SWATCHES, () => d.primary, (v) => (d.primary = v));
    this.colorField(p, 'secondary', 'Pants & trim', SWATCHES, () => d.secondary, (v) => (d.secondary = v));
    this.colorField(p, 'accent', 'Gloves & gear', SWATCHES, () => d.accent, (v) => (d.accent = v));
    this.headline(p, 'CHEST EMBLEM');
    this.chips(p, '', EMBLEMS, () => d.emblem, (v) => (d.emblem = v));
    this.headline(p, 'PATTERN', 'Uses your trim and gear colours');
    this.chips(p, '', PATTERNS, () => d.pattern, (v) => (d.pattern = v));
    this.headline(p, 'BELT');
    this.chips(p, '', BELTS, () => d.belt, (v) => (d.belt = v));
    this.headline(p, 'FOOTWEAR');
    this.chips(p, '', BOOTS, () => d.boots, (v) => (d.boots = v));
    this.headline(p, 'GLOWING SEAMS', 'Element-coloured light along the outfit');
    this.chips(p, '', [[false, 'Off'], [true, 'On']] as const, () => d.glowTrim, (v) => (d.glowTrim = v));
  }

  // ---- Gear ---------------------------------------------------------------------
  private gearPanel(p: HTMLElement): void {
    const d = this.data;
    this.headline(p, 'HANDS');
    this.chips(p, '', HANDS, () => d.hands, (v) => (d.hands = v));
    this.headline(p, 'SHOULDERS');
    this.chips(p, '', SHOULDERS, () => d.shoulders, (v) => (d.shoulders = v));
    this.headline(p, 'BACK');
    this.chips(p, '', BACKS, () => d.back, (v) => (d.back = v));
    this.headline(p, 'TAIL', 'Sways as you move and straightens when you run');
    this.chips(p, '', TAILS, () => d.tail, (v) => (d.tail = v));
    this.headline(p, 'HAT');
    this.chips(p, '', HATS, () => d.hat, (v) => (d.hat = v));
  }

  // ---- Aura ---------------------------------------------------------------------
  private effectsPanel(p: HTMLElement): void {
    const d = this.data;
    this.headline(p, 'AURA', 'Shown on the pedestal now, and around you in every match. Stronger when Awakened.');
    this.chips(p, '', AURAS, () => d.aura, (v) => (d.aura = v), (v, l) => `<i class="cr-ai">${AURA_ICON[v] ?? '✦'}</i>${l}`);
    const desc = AURAS.find((x) => x[0] === d.aura)?.[2] ?? '';
    p.appendChild(h('div', 'cr-note cr-adesc', esc(desc)));
    this.headline(p, 'COLOURS');
    this.colorField(p, 'aura', 'Main colour', SWATCHES, () => d.auraColor, (v) => (d.auraColor = v));
    this.colorField(p, 'aura2', 'Second colour', SWATCHES, () => d.auraColor2, (v) => (d.auraColor2 = v));
    const tools = h('div', 'cr-chips');
    tools.append(
      this.tool('USE ELEMENT COLOURS', () => {
        const ec = ELEMENT_COLORS[d.element];
        d.auraColor = ec.light;
        d.auraColor2 = ec.main;
        this.changed({ panel: true });
      }),
      this.tool('⇄ SWAP', () => {
        [d.auraColor, d.auraColor2] = [d.auraColor2, d.auraColor];
        this.changed({ panel: true });
      }),
    );
    p.appendChild(tools);
    this.headline(p, 'TUNING');
    this.valueSlider(p, 'Density', 'Sparse', 'Dense', 0, 1, () => d.auraDensity, (v) => (d.auraDensity = v));
    this.valueSlider(p, 'Size', 'Small', 'Large', -1, 1, () => d.auraSize, (v) => (d.auraSize = v));
    this.valueSlider(p, 'Speed', 'Calm', 'Wild', -1, 1, () => d.auraSpeed, (v) => (d.auraSpeed = v));
    this.headline(p, 'SOURCE', 'Where the particles come from');
    this.chips(p, '', AURA_SOURCES, () => d.auraSource, (v) => (d.auraSource = v));
    this.headline(p, 'GROUND EFFECT', 'A glowing mark under your feet (fades while airborne)');
    this.chips(p, '', AURA_GROUNDS, () => d.auraGround, (v) => (d.auraGround = v));
    p.appendChild(h('div', 'cr-note', 'Tip: switch the preview to ⚡ Awakened to see the aura at full power.'));
  }

  /** A labelled slider for a numeric field. */
  private valueSlider(p: HTMLElement, label: string, lo: string, hi: string, min: number, max: number, get: () => number, set: (v: number) => void): void {
    const line = h('label', 'cr-slider body', `<span>${label}</span><small>${lo}</small>`);
    const inp = h('input') as HTMLInputElement;
    inp.type = 'range';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = '0.1';
    inp.value = String(get());
    inp.dataset.nav = '';
    inp.addEventListener('input', () => {
      set(Number(inp.value));
      this.changed({ history: 'later' });
    });
    line.appendChild(inp);
    line.appendChild(h('small', '', hi));
    p.appendChild(line);
  }

  // ---- Moves ----------------------------------------------------------------------
  private moveOf(ref: MoveRef): MoveDef {
    if (ref.char === 'forge') return forgeSkill(FORGE_SKILL_IDS[ref.slot as number], this.data.element);
    const c = getChar(ref.char);
    return ref.slot === 'ult' ? c.ultimate : c.skills[ref.slot];
  }

  private ultOf(u: UltId): MoveDef {
    return isForgeUlt(u) ? forgeUlt(u, this.data.element) : getChar(u).ultimate;
  }

  private movesPanel(p: HTMLElement): void {
    const d = this.data;
    const def = this.def();
    this.headline(p, 'LOADOUT', 'Pick a slot, then choose from the library below');
    const slots = h('div', 'cr-loadout');
    const slotIds: MoveSlot[] = [0, 1, 2, 3, 'ult'];
    for (const s of slotIds) {
      const mv = s === 'ult' ? this.ultOf(d.ultimate) : this.moveOf(d.skills[s]);
      const icon = abilityIcon(def, (s === 'ult' ? 'ultimate' : `skill${s + 1}`) as IconSlot, 64);
      const b = h('button', `cr-lslot${this.moveSlot === s ? ' on' : ''}`, `<kbd>${s === 'ult' ? 'G' : s + 1}</kbd><img src="${icon}"/><span>${mv.name}</span>`);
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        this.moveSlot = s;
        this.hooks.sfx('uiClick');
        this.renderPanel();
        this.preview.play(mv.anim);
        this.hooks.focus(this.panelEl.querySelector<HTMLElement>('.cr-lslot.on'));
      });
      slots.appendChild(b);
    }
    p.appendChild(slots);
    const ult = this.moveSlot === 'ult';
    const entries = this.libEntries();
    const types = [...new Set(entries.map((e) => e.mv.type))];
    const forgeN = entries.filter((e) => e.owner === 'forge').length;
    this.headline(p, ult ? 'ULTIMATE LIBRARY' : 'ABILITY LIBRARY', `${entries.length} to choose from · ★ ${forgeN} Forge moves take on your element`);
    const search = h('input', 'cr-text cr-search') as HTMLInputElement;
    search.type = 'text';
    search.placeholder = 'Search abilities…';
    search.value = this.moveQuery;
    search.dataset.nav = '';
    search.addEventListener('keydown', (e) => e.stopPropagation());
    search.addEventListener('input', () => {
      this.moveQuery = search.value;
      this.renderMoveList(list);
    });
    p.appendChild(search);
    if (!ult) {
      this.chips(p, '', [['ALL', 'All'] as const, ...types.map((t) => [t, cap(t.toLowerCase())] as const)], () => this.moveType, (v) => {
        this.moveType = v as AttackType | 'ALL';
        this.renderMoveList(list);
      }, undefined, true);
    }
    const owners = [...new Set(entries.map((e) => e.owner))].filter((o) => o !== 'forge') as BaseCharId[];
    this.chips(p, '', [['ALL', 'Everyone'] as const, ['forge', '★ Forge'] as const, ...owners.map((c) => [c, first(getChar(c))] as const)], () => this.moveFrom, (v) => {
      this.moveFrom = v as BaseCharId | 'forge' | 'ALL';
      this.renderMoveList(list);
    }, undefined, true);
    const list = h('div', 'cr-movelist');
    p.appendChild(list);
    this.renderMoveList(list);
    p.appendChild(h('div', 'cr-note', '★ Forge abilities are built in your own element: their colours, effects and status change with it. Borrowed roster abilities keep their original element and effects, and bonuses tied to another fighter’s meter only apply to that fighter.'));
    // Skill combinations this loadout unlocks (pairs from one fighter, or Forge pairs).
    const combos = def.combos ?? [];
    this.headline(p, 'SKILL COMBOS', combos.length ? `${combos.length} unlocked by this loadout` : 'Equip both skills of a pair to unlock its combo (see the Combo List)');
    const box = h('div', 'cr-combos');
    for (const c of combos) {
      const name = (mid: string) => def.skills.find((x) => x.id === mid)?.name ?? mid;
      box.insertAdjacentHTML('beforeend', `<div class="cr-combo"><img src="${comboIcon(def, c.move, 48)}"/><div><b>${c.move.name}</b><span>${name(c.from)} ▸ ${name(c.to)}</span></div></div>`);
    }
    p.appendChild(box);
  }

  /** Library entries for the selected slot (Forge first, then the roster). */
  private libEntries(): { mv: MoveDef; owner: BaseCharId | 'forge'; icon: () => string; ref?: MoveRef; ult?: UltId }[] {
    const d = this.data;
    if (this.moveSlot === 'ult') {
      return ULT_POOL.map((u) => {
        const mv = this.ultOf(u);
        return { mv, owner: isForgeUlt(u) ? ('forge' as const) : (u as BaseCharId), ult: u, icon: () => (isForgeUlt(u) ? forgeIcon(mv.id, d.element, mv.type, true, 64) : abilityIcon(getChar(u), 'ultimate', 64)) };
      });
    }
    return SKILL_POOL.map((ref) => {
      const mv = this.moveOf(ref);
      return { mv, owner: ref.char, ref, icon: () => (ref.char === 'forge' ? forgeIcon(mv.id, d.element, mv.type, false, 64) : abilityIcon(getChar(ref.char), `skill${(ref.slot as number) + 1}` as IconSlot, 64)) };
    });
  }

  private renderMoveList(list: HTMLElement): void {
    const d = this.data;
    const s = this.moveSlot;
    const q = this.moveQuery.trim().toLowerCase();
    list.innerHTML = '';
    let shown = 0;
    for (const e of this.libEntries()) {
      const mv = e.mv;
      const ownerName = e.owner === 'forge' ? 'Forge' : first(getChar(e.owner));
      if (s !== 'ult' && this.moveType !== 'ALL' && mv.type !== this.moveType) continue;
      if (this.moveFrom !== 'ALL' && e.owner !== this.moveFrom) continue;
      if (q && !`${mv.name} ${mv.desc} ${ownerName} ${mv.type}`.toLowerCase().includes(q)) continue;
      const usedAt = s === 'ult' || !e.ref ? -1 : d.skills.findIndex((x) => sameMove(x, e.ref!));
      const isCur = s === 'ult' ? e.ult === d.ultimate : usedAt === s;
      const forge = e.owner === 'forge';
      const b = h('button', `cr-mv${isCur ? ' on' : ''}${usedAt >= 0 && !isCur ? ' used' : ''}${forge ? ' forge' : ''}`);
      b.innerHTML = `<img src="${e.icon()}"/><div><div class="sk-head"><b>${forge ? '★ ' : ''}${mv.name}</b> <span class="tag" style="background:${TYPE_COLORS[mv.type] ?? '#888'}">${mv.type}</span><small>${ownerName}${usedAt >= 0 && !isCur ? ` · in slot ${usedAt + 1}` : ''}</small></div><div class="sk-desc">${mv.desc}</div></div>`;
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        if (s === 'ult') d.ultimate = e.ult!;
        else {
          // Picking a move that is already equipped swaps the two slots.
          if (usedAt >= 0 && usedAt !== s) d.skills[usedAt] = d.skills[s];
          d.skills[s] = e.ref!;
        }
        this.hooks.sfx('uiClick');
        this.preview.play(mv.anim);
        const scroll = list.scrollTop;
        this.changed({ panel: true });
        const nl = this.panelEl.querySelector<HTMLElement>('.cr-movelist');
        if (nl) nl.scrollTop = scroll;
        this.hooks.focus(this.panelEl.querySelector<HTMLElement>('.cr-mv.on'));
      });
      b.addEventListener('nav-focus', () => this.preview.play(mv.anim));
      list.appendChild(b);
      shown++;
    }
    if (!shown) list.appendChild(h('div', 'cr-note', 'No abilities match those filters.'));
  }

  // ---- Stats ----------------------------------------------------------------------
  private statsPanel(p: HTMLElement): void {
    const d = this.data;
    const left = STAT_BUDGET - statTotal(d.stats);
    this.headline(p, 'STAT POINTS', `${left} point${left === 1 ? '' : 's'} left of ${STAT_BUDGET}`);
    const wrap = h('div', 'cr-stats');
    const rows = h('div', 'cr-statrows');
    for (const [id, label, desc] of STATS) {
      const row = h('div', 'cr-stat');
      const minus = this.tool('−', () => this.bump(id, -1));
      const plus = this.tool('+', () => this.bump(id, 1));
      const pips = Array.from({ length: STAT_MAX }, (_, i) => `<i class="${i < d.stats[id] ? 'on' : ''}"></i>`).join('');
      row.innerHTML = `<div class="cr-statname"><b>${label}</b><small>${desc}</small></div>`;
      const ctl = h('div', 'cr-statctl');
      ctl.append(minus, h('span', 'cr-pips', pips), plus);
      row.appendChild(ctl);
      rows.appendChild(row);
    }
    wrap.append(rows, this.radar());
    p.appendChild(wrap);
    // Derived numbers
    const def = this.def();
    const st = def.numbers.stats;
    const m = def.mods ?? {};
    this.headline(p, 'IN BATTLE');
    const tbl = h('div', 'cr-derived');
    const line = (k: string, v: string) => tbl.insertAdjacentHTML('beforeend', `<div><span>${k}</span><b>${v}</b></div>`);
    line('Health', String(st.maxHealth ?? 100));
    line('Run speed', st.walkSpeed.toFixed(1));
    line('Jump', st.jump.toFixed(1));
    line('Damage', `×${(m.damageMult ?? 1).toFixed(2)}`);
    line('Damage taken', `×${(m.damageTakenMult ?? 1).toFixed(2)}`);
    line('Weight', st.weight.toFixed(2));
    line('Dash recharge', `${st.dashCooldown.toFixed(2)} s`);
    line('Air control', st.airControl.toFixed(2));
    p.appendChild(tbl);
  }

  private bump(id: StatId, dir: number): void {
    const d = this.data;
    const next = d.stats[id] + dir;
    if (next < STAT_MIN || next > STAT_MAX) return this.status(`${cap(id)} is at its ${dir > 0 ? 'maximum' : 'minimum'}`, true);
    if (dir > 0 && statTotal(d.stats) >= STAT_BUDGET) return this.status('No points left: take one from another stat first', true);
    d.stats[id] = next;
    const idx = STATS.findIndex(([s]) => s === id);
    this.changed({ panel: true });
    this.hooks.focus(this.panelEl.querySelectorAll<HTMLElement>('.cr-statctl')[idx]?.querySelectorAll<HTMLElement>('.cr-tool')[dir > 0 ? 1 : 0] ?? null);
  }

  private radar(): HTMLElement {
    const d = this.data;
    const n = STATS.length;
    const R = 70;
    const pt = (i: number, v: number) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
      return `${(90 + Math.cos(a) * R * v).toFixed(1)},${(90 + Math.sin(a) * R * v).toFixed(1)}`;
    };
    const ring = (v: number) => `<polygon points="${STATS.map((_, i) => pt(i, v)).join(' ')}" class="rg"/>`;
    const shape = STATS.map(([id], i) => pt(i, d.stats[id] / STAT_MAX)).join(' ');
    const labels = STATS.map(([, label], i) => {
      const [x, y] = pt(i, 1.22).split(',');
      return `<text x="${x}" y="${y}">${label}</text>`;
    }).join('');
    const c = hexToCss(ELEMENT_COLORS[d.element].light);
    const el = h('div', 'cr-radar');
    el.innerHTML = `<svg viewBox="0 0 180 180">${[0.33, 0.66, 1].map(ring).join('')}<polygon points="${shape}" style="fill:${c};fill-opacity:.35;stroke:${c};stroke-width:2.5"/>${labels}</svg>`;
    return el;
  }

  // ---- Passive --------------------------------------------------------------------
  private passivePanel(p: HTMLElement): void {
    const d = this.data;
    this.headline(p, 'SIGNATURE PASSIVE', 'Always on, in every match');
    const grid = h('div', 'cr-cards one');
    for (const [id, label, desc] of PASSIVES) {
      const b = h('button', `cr-card${d.passive === id ? ' on' : ''}`, `<b>${label}</b><small>${desc}</small>`);
      b.dataset.nav = '';
      b.addEventListener('click', () => {
        d.passive = id;
        grid.querySelectorAll('.cr-card').forEach((x) => x.classList.toggle('on', x === b));
        this.hooks.sfx('uiClick');
        this.changed();
      });
      grid.appendChild(b);
    }
    p.appendChild(grid);
  }

  // ------------------------------------------------------------------------
  private renderName(): void {
    const d = this.data;
    const ec = ELEMENT_COLORS[d.element];
    const passive = PASSIVES.find((x) => x[0] === d.passive)![1];
    this.nameEl.innerHTML = `<img src="${elementIcon(d.element, 64)}"/><div><b>${esc(d.name.toUpperCase() || 'NAMELESS')}</b><span>${esc(d.title)} · ${d.element.toUpperCase()} · ${passive.toUpperCase()}</span></div><em style="background:${hexToCss(ec.main)}">SLOT ${this.slot + 1}</em>`;
  }

  // ------------------------------------------------------------------------
  // Dialogs: gallery and share codes
  // ------------------------------------------------------------------------
  private closeModal(): void {
    this.modalEl.classList.add('hidden');
    this.modalEl.innerHTML = '';
  }

  private modal(title: string): HTMLDivElement {
    this.modalEl.innerHTML = '';
    this.modalEl.classList.remove('hidden');
    const box = h('div', 'cr-dialog');
    box.appendChild(h('div', 'cr-dtitle', title));
    this.modalEl.appendChild(box);
    const close = this.tool('✕ CLOSE', () => this.closeModal());
    close.classList.add('cr-dclose');
    box.appendChild(close);
    return box;
  }

  private showGallery(): void {
    const box = this.modal('YOUR FIGHTERS');
    const grid = h('div', 'cr-gallery');
    const slots = this.slots();
    for (let i = 0; i < SLOT_COUNT; i++) {
      const saved = slots[i];
      const card = h('div', `cr-gcard${i === this.slot ? ' on' : ''}`);
      const def = saved ? getChar(CUSTOM_IDS[i]) : null;
      if (saved && def?.custom) {
        card.style.setProperty('--c', hexToCss(ELEMENT_COLORS[saved.element].main));
        card.innerHTML = `<img src="${portrait(def)}"/><b>${esc(saved.name)}</b><small>${esc(saved.title)}</small>`;
      } else card.innerHTML = `<div class="cr-empty">＋</div><b>Empty slot ${i + 1}</b><small>Start a new fighter</small>`;
      const actions = h('div', 'cr-gactions');
      actions.appendChild(this.tool(saved ? 'EDIT' : 'CREATE', () => {
        if (this.dirty && i !== this.slot) this.status('Unsaved changes were discarded', true);
        this.load(i);
        this.closeModal();
      }));
      if (saved) {
        actions.appendChild(this.tool('COPY', () => {
          const free = this.slots().findIndex((x) => !x);
          if (free < 0) return this.status('All 8 slots are full', true);
          const s2 = this.slots();
          s2[free] = structuredClone(saved);
          s2[free]!.name = `${saved.name.slice(0, 13)} II`;
          this.writeSlots(s2);
          this.hooks.saved(CUSTOM_IDS[free]);
          this.showGallery();
          this.status(`Copied to slot ${free + 1}`);
        }));
        actions.appendChild(this.tool('DELETE', () => {
          const s2 = this.slots();
          s2[i] = null;
          this.writeSlots(s2);
          this.hooks.saved(CUSTOM_IDS[i]);
          if (i === this.slot) this.load(i);
          this.showGallery();
          this.status(`Slot ${i + 1} cleared`);
        }));
      }
      card.appendChild(actions);
      grid.appendChild(card);
    }
    box.appendChild(grid);
    this.hooks.focus(box.querySelector<HTMLElement>('.cr-gcard.on .cr-tool'));
  }

  private showShare(): void {
    const box = this.modal('SHARE CODES');
    box.appendChild(h('div', 'cr-note', 'Copy this code to share your fighter. Paste a friend’s code below to load it into the current slot.'));
    const out = h('textarea', 'cr-code') as HTMLTextAreaElement;
    out.readOnly = true;
    out.value = exportCode(this.data);
    box.appendChild(out);
    box.appendChild(this.tool('COPY CODE', () => {
      out.select();
      navigator.clipboard?.writeText(out.value).then(
        () => this.status('Code copied'),
        () => this.status('Select the code and copy it'),
      );
    }));
    const inp = h('textarea', 'cr-code') as HTMLTextAreaElement;
    inp.placeholder = 'Paste a code that starts with EB2:';
    inp.dataset.nav = '';
    inp.addEventListener('keydown', (e) => e.stopPropagation());
    box.appendChild(inp);
    box.appendChild(this.tool('LOAD CODE', () => {
      const d = importCode(inp.value);
      if (!d) return this.status('That code is not valid', true);
      this.data = d;
      this.changed({ panel: true });
      this.closeModal();
      this.status(`Loaded ${d.name}. Save to keep it.`);
    }));
  }
}
