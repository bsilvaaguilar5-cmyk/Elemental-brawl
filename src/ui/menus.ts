import { ROSTER, getChar } from '../characters/registry';
import { settings, type Quality, type CameraMode } from '../core/settings';
import { native } from '../core/native';
import { elementIcon, TYPE_COLORS } from './icons';
import { abilityIcon, comboIcon } from './abilityIcons';
import { CharacterPreview } from './preview';
import { portrait } from './portraits';
import { MenuNav } from './nav';
import { DUALSENSE_SVG } from './dualsense';
import { device, glyph, padGlyph, keyGlyph, touchGlyph } from '../core/device';
import { touch } from '../core/touch';
import { viewport } from '../core/viewport';
import { hexToCss } from '../core/math';
import { ELEMENT_COLORS } from '../render/vfx';
import { MODES, type Difficulty } from '../config/characters';
import type { App } from '../core/app';
import type { CharId, MoveDef } from '../combat/types';
import type { MatchConfig, MatchResult, ModeId, VersusRules } from '../game/match';
import type { CharacterDef, ComboDef } from '../characters/types';
import { COUCH_INPUTS, connectedPads, kbmSource, type InputKind } from '../core/sources';
import { STAGES, getStage, randomStage, type StageId } from '../world/stages';
import { progress, levelOf, ACHIEVEMENTS, TITLES, type Reward } from '../game/progress';
import { SKINS, type SkinId } from '../characters/skins';
import { MUTATORS, type MutatorId } from '../game/mutators';
import { TEAM_COLORS } from '../game/versus';
import { EMOTES, SHOP_TITLES, buy, dailies, emoteUnlocked, equipEmote, equippedEmote, owns, shopItems } from '../game/shop';
import type { ItemFreq } from '../game/items';

type ScreenId = 'title' | 'chars' | 'settings' | 'controls' | 'pause' | 'results' | 'combos' | 'profile' | 'custom' | 'shop';
type HubTab = 'home' | 'play' | 'versus' | 'fighters' | 'customise';

/** Display first name ("Super Mateo Potato" goes by Mateo). */
function shortName(c: CharacterDef): string {
  const w = c.name.split(' ');
  return w[0] === 'Super' ? w[1] : w[0];
}

/** One-line explanation of each fighter's unique meter (fighter select). */
const RESOURCE_DESC: Partial<Record<CharId, string>> = {
  vesta: 'Fills with every hit. At 100 she Overheats for 5 s: Burn ticks twice as fast, harder hits, faster cooldowns.',
  nerissa: 'Builds from hits and from damage Still Water absorbs. Full Tide turns Tide Lash into a Tidal Wave.',
  gorran: 'Builds as he takes punishment. More Grit means up to 15% less damage taken and harder hits.',
  juno: 'Three Static pips from landing hits, each a little extra speed. Volt Flurry spends them all.',
  tamsin: 'Fills while airborne, drains on the ground. Speeds her up; past half it grants a third Tailwind.',
  halvard: 'While it holds, his abilities have super armor. Hits chip it; it regrows when left alone.',
  vesper: 'Builds while untouched and pays out on her next ability hit for up to 30% more damage.',
  briar: 'Grows through Sprout, Bloom, Thicket and Ancient: tougher bark and longer roots. Heavy hits knock a stage off.',
  paragon: 'Soaked up while airborne. Powers every blow; when full, Rocket Punch recharges twice as fast.',
  kaelen: 'Three blink charges for Phase Blink. They recharge on their own, faster with every hit landed.',
  sora: 'A beat ticks every 0.6 s. Abilities started on the beat hit 25% harder and refund a second.',
  magnus: 'A crystal coat that soaks 30% of physical damage (all of it inside Prism Aegis) and fuels Mirror Shards.',
  zephyrine: 'Builds from hits and widens her gravity: wells reach further and pull harder.',
  ferra: 'Builds with every hit and drains when she backs off. Up to 8% harder hits; full Charge makes Lodestone Yank drag in a crowd.',
  calla: 'Ability hits fill it. Full, the next ability hit is a Masterstroke: a seal bursts on the target for bonus damage and refunds half the cooldown.',
  mateo: 'The element wheel: Fire, Water, Lightning, Frost, Nature, Void. Each grants its own stance passive.',
};

interface Tile {
  title: string;
  desc: string;
  art?: string;
  /** Accent tint for the panel (CSS color). */
  tint?: string;
  /** Let the cutout break out of the top edge. */
  tall?: boolean;
  onSelect: () => void;
  /** Inline controls or extra content. */
  extra?: (tile: HTMLElement) => void;
  /** Rotating slides (title/desc/art/tint) with dots. */
  slides?: { title: string; desc: string; art: string; tint?: string; onSelect?: () => void }[];
}

const TABS: [HubTab, string][] = [
  ['home', 'HOME'],
  ['play', 'PLAY'],
  ['versus', 'VERSUS'],
  ['fighters', 'FIGHTERS'],
  ['customise', 'CUSTOMISE'],
];

/** Versus presets behind the hub tiles (Custom Match starts from Team Battle). */
const VERSUS_PRESETS = {
  teams: { rule: 'kos', teams: 2, fighters: 6, goal: 15, timeLimit: 0 },
  koth: { rule: 'koth', teams: 2, fighters: 6, goal: 100, timeLimit: 0 },
  stock: { rule: 'stock', teams: 0, fighters: 4, goal: 3, timeLimit: 0 },
} satisfies Record<string, VersusRules>;

function versusLabel(r: VersusRules): string {
  const rule = r.rule === 'koth' ? 'KING OF THE HILL' : r.rule === 'stock' ? 'STOCK' : r.teams ? 'TEAM BATTLE' : 'FREE-FOR-ALL';
  return r.teams && r.rule !== 'kos' ? `TEAM ${rule}` : rule;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

const ELEMENTS = ['fire', 'water', 'earth', 'lightning', 'wind', 'frost', 'shadow', 'nature'] as const;

export class Menus {
  readonly root: HTMLDivElement;
  private screens = {} as Record<ScreenId, HTMLDivElement>;
  current: ScreenId | null = 'title';
  private preview = new CharacterPreview();
  selectedChar: CharId = 'vesta';
  mode: ModeId = 'ffa';
  bots = 5;
  difficulty: Difficulty = 'medium';
  /** Arena for the next match ('random' rolls one at FIGHT!). */
  stage: StageId | 'random' = 'plaza';
  hazards = true;
  /** Versus rules for the next match (Team Battle / Stock / Hill presets and Custom Match). */
  versus: VersusRules = { ...VERSUS_PRESETS.teams };
  itemFreq: ItemFreq = 'normal';
  mutators = new Set<MutatorId>();
  private stageEl!: HTMLDivElement;
  private hazardBtn!: HTMLButtonElement;
  private returnTo: ScreenId = 'title';
  private detailEl!: HTMLDivElement;
  private nameEl!: HTMLDivElement;
  private cardEls = new Map<CharId, HTMLDivElement>();
  /** Couch setup: which player is picking, their picks and input devices. */
  private couchStep = 0;
  private couchChars: [CharId, CharId] = ['vesta', 'nerissa'];
  private couchInputs: [InputKind, InputKind] = ['kbLeft', 'kbRight'];
  private charTitleEl!: HTMLDivElement;
  private fightBtn!: HTMLButtonElement;
  private padStatusEl: HTMLDivElement | null = null;
  readonly nav: MenuNav;
  private tab: HubTab = 'home';
  private tabEls = new Map<HubTab, HTMLButtonElement>();
  private gridEl!: HTMLDivElement;
  private hintsEl!: HTMLDivElement;
  private spotlight = 0;
  private slideT = 0;
  private slideTiles: { el: HTMLElement; tile: Tile; idx: number }[] = [];

  constructor(
    private app: App,
    parent: HTMLElement,
  ) {
    this.root = h('div', 'menus');
    parent.appendChild(this.root);
    for (const id of ['title', 'chars', 'settings', 'controls', 'pause', 'results', 'combos', 'profile', 'custom', 'shop'] as ScreenId[]) {
      const s = h('div', `screen screen-${id} hidden`);
      this.root.appendChild(s);
      this.screens[id] = s;
    }
    this.nav = new MenuNav(this.root, {
      back: () => this.back(),
      tab: (d) => this.cycleTab(d),
      moved: () => this.sfx('uiHover'),
    });
    device.onChange(() => this.refreshHints());
    window.addEventListener('gamepadconnected', () => this.refreshPads());
    window.addEventListener('gamepaddisconnected', () => this.refreshPads());
    this.buildTitle();
    this.buildChars();
    this.buildSettings();
    this.buildControls();
    this.buildPause();
    this.buildCombos();
  }

  private sfx(name: 'uiClick' | 'uiHover' | 'uiBack'): void {
    this.app.audio.play(name, { vol: name === 'uiHover' ? 0.5 : 0.8 });
  }

  private button(label: string, onClick: () => void, cls = ''): HTMLButtonElement {
    const b = h('button', `btn ${cls}`, label);
    b.dataset.nav = '';
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      b.blur();
      this.app.audio.unlock();
      this.sfx(cls.includes('back') ? 'uiBack' : 'uiClick');
      onClick();
    });
    return b;
  }

  show(id: ScreenId): void {
    const prev = this.current;
    for (const [k, s] of Object.entries(this.screens)) s.classList.toggle('hidden', k !== id);
    this.current = id;
    this.root.classList.remove('hidden');
    this.root.classList.toggle('dim', id !== 'title');
    this.root.classList.toggle('hub-on', id === 'title');
    if (id === 'chars') {
      this.charMidEl.insertBefore(this.preview.canvas, this.charMidEl.firstChild);
      this.preview.canvas.style.visibility = 'visible';
      this.preview.start();
      this.refreshCharHeader();
      this.selectChar(this.selectedChar);
    } else if (id === 'combos') {
      this.comboMidEl.insertBefore(this.preview.canvas, this.comboMidEl.firstChild);
      this.preview.start();
      this.fillComboList();
    } else this.preview.stop();
    if (id === 'settings') this.refreshSettings();
    if (id === 'profile') this.fillProfile();
    if (id === 'custom') this.fillCustom();
    if (id === 'shop') this.fillShop();
    if (id === 'title') {
      this.renderTab(prev === 'title');
      this.refreshPads();
    }
    this.refreshHints();
    this.nav.setFocus(null);
    this.nav.ensureFocus(id === 'chars' ? this.cardEls.get(this.selectedChar) : id === 'combos' ? this.comboCards.get(this.comboChar) : null);
  }

  /** Per-frame menu work: gamepad navigation and rotating tiles. */
  update(dt: number): void {
    if (!this.current) return;
    this.nav.update(dt);
    if (this.current !== 'title') return;
    this.slideT += dt;
    if (this.slideT > 5) {
      this.slideT = 0;
      for (const st of this.slideTiles) this.setSlide(st, st.idx + 1);
      // The fighters tab's move list browses the roster on its own.
      if (this.tab === 'fighters') {
        this.spotlight = (this.spotlight + 1) % ROSTER.length;
        this.renderTab(true);
      }
    }
  }

  /** Esc / Circle / Backspace. */
  back(): void {
    switch (this.current) {
      case 'title':
        if (this.tab !== 'home') this.setTab('home');
        return;
      case 'chars':
        this.screens.chars.querySelector<HTMLButtonElement>('.btn.back')?.click();
        return;
      case 'settings':
      case 'controls':
      case 'combos':
        this.sfx('uiBack');
        this.show(this.returnTo);
        return;
      case 'pause':
        this.app.resume();
        return;
      case 'profile':
      case 'custom':
      case 'shop':
        this.sfx('uiBack');
        this.show('title');
        return;
      default:
        return;
    }
  }

  hideAll(): void {
    for (const s of Object.values(this.screens)) s.classList.add('hidden');
    this.current = null;
    this.root.classList.add('hidden');
    this.preview.stop();
  }

  // ------------------------------------------------------------------------
  // Main menu hub: logo, tab strip and a five-panel grid (two wide panels on
  // top; one large and two narrow below), over the live arena.
  // ------------------------------------------------------------------------
  private buildTitle(): void {
    const s = this.screens.title;
    s.classList.add('hub');
    const logo = h('div', 'hub-logo');
    logo.innerHTML = `<img src="${elementIcon('fire', 96)}"/><span class="w1">ELEMENTAL</span><span class="w2">BRAWL</span>`;
    s.appendChild(logo);
    const tabs = h('div', 'hub-tabs');
    const lb = h('span', 'tab-hint l');
    tabs.appendChild(lb);
    for (const [id, label] of TABS) {
      const t = h('button', 'hub-tab', `<span>${label}</span>`);
      t.dataset.nav = '';
      t.addEventListener('click', () => {
        this.app.audio.unlock();
        this.setTab(id);
      });
      this.tabEls.set(id, t);
      tabs.appendChild(t);
    }
    const rb = h('span', 'tab-hint r');
    tabs.appendChild(rb);
    s.appendChild(tabs);
    this.gridEl = h('div', 'hub-grid');
    s.appendChild(this.gridEl);
    this.hintsEl = h('div', 'hub-hints');
    s.appendChild(this.hintsEl);
    s.appendChild(h('div', 'hub-version', `v${__APP_VERSION__}`));
  }

  private setTab(t: HubTab): void {
    if (t === this.tab && this.gridEl.childElementCount) return;
    this.tab = t;
    this.sfx('uiClick');
    this.renderTab(false);
    this.nav.setFocus(null);
    this.nav.ensureFocus(this.gridEl.querySelector<HTMLElement>('.tile'));
  }

  private cycleTab(d: -1 | 1): void {
    if (this.current !== 'title') return;
    const i = TABS.findIndex(([id]) => id === this.tab);
    this.setTab(TABS[(i + d + TABS.length) % TABS.length][0]);
  }

  private refreshHints(): void {
    if (!this.hintsEl) return;
    const pad = device.current === 'pad';
    const l = this.screens.title.querySelector('.tab-hint.l');
    const r = this.screens.title.querySelector('.tab-hint.r');
    if (l) l.innerHTML = pad ? padGlyph('l1') : keyGlyph('Q');
    if (r) r.innerHTML = pad ? padGlyph('r1') : keyGlyph('E');
    this.hintsEl.innerHTML = `${glyph('Enter', 'cross')} SELECT &nbsp; ${glyph('Esc', 'circle')} BACK &nbsp; ${pad ? padGlyph('l1') + padGlyph('r1') : keyGlyph('Q') + keyGlyph('E')} TABS`;
  }

  private rosterFor(start: number, n: number): CharacterDef[] {
    const out: CharacterDef[] = [];
    for (let i = 0; i < n; i++) out.push(ROSTER[(start + i) % ROSTER.length]);
    return out;
  }

  private goChars(mode: ModeId, char?: CharId): void {
    this.mode = mode;
    if (char) this.selectedChar = char;
    if (mode === 'couch') {
      this.couchStep = 0;
      this.selectedChar = this.couchChars[0];
    }
    this.show('chars');
  }

  private tint(c: CharacterDef): string {
    return hexToCss(ELEMENT_COLORS[c.element].main);
  }

  private tilesFor(tab: HubTab): Tile[] {
    const me = getChar(this.selectedChar);
    const idx = ROSTER.findIndex((c) => c.id === this.selectedChar);
    const [a, b, c2, d] = this.rosterFor(idx + 1, 4);
    // Spotlight cycles the roster, starting past the fighters already shown on this tab.
    const spot = this.rosterFor(idx + 4, ROSTER.length).map((c) => ({ title: `SPOTLIGHT: ${shortName(c).toUpperCase()}`, desc: `${c.title}. ${/^[aeiou]/i.test(c.playstyle) ? 'An' : 'A'} ${c.playstyle.toLowerCase()} fighter of ${c.element}.`, art: portrait(c), onSelect: () => this.goChars(this.mode === 'couch' || this.mode === 'training' ? 'ffa' : this.mode, c.id) }));
    const diffLabel = () => this.difficulty.toUpperCase();
    const P = progress.p;
    switch (tab) {
      case 'home':
        return [
          { title: 'ARCADE', desc: `Six fights, one final boss.${P.arcadeBestRank ? ` Best rank: ${P.arcadeBestRank}.` : ''}`, art: portrait(me), onSelect: () => this.goChars('arcade'), extra: (t) => t.appendChild(h('div', 'tile-chip', diffLabel())) },
          { title: `DAILY CHALLENGES · ◆ ${P.shards}`, desc: '', art: portrait(ROSTER[(idx + 6) % ROSTER.length]), tall: true, onSelect: () => this.show('shop'), extra: (t) => this.dailyStrip(t) },
          { title: 'QUICK FIGHT', desc: `Free-for-all brawl as ${shortName(me)}.`, art: portrait(a), tint: this.tint(a), onSelect: () => this.goChars('ffa') },
          { title: 'SURVIVAL', desc: P.survivalBest ? `Endless waves, one life. Best: ${P.survivalBest} waves cleared.` : 'Endless waves, one life. How long can you last?', art: portrait(b), tint: this.tint(b), onSelect: () => this.goChars('survival') },
          { title: 'TUTORIAL', desc: P.tutorialDone ? 'Run through the basics again.' : 'Learn to move, fight and combo in a few minutes.', art: portrait(c2), tint: this.tint(c2), onSelect: () => this.app.startTutorial(this.selectedChar) },
        ];
      case 'play':
        return [
          { title: 'FREE-FOR-ALL', desc: `You vs bots. First to ${MODES.ffa.koTarget} KOs wins.`, art: portrait(d), onSelect: () => this.goChars('ffa'), extra: (t) => this.botStepper(t) },
          { title: 'BOT DIFFICULTY', desc: 'How hard the bots hit back. Select to change.', art: portrait(a), tall: true, onSelect: () => {
              const order: Difficulty[] = ['easy', 'medium', 'hard'];
              this.difficulty = order[(order.indexOf(this.difficulty) + 1) % 3];
              this.renderTab(true);
            }, extra: (t) => t.appendChild(h('div', 'tile-chip', diffLabel())) },
          { title: '1v1 DUEL', desc: 'Best of three rounds against a single bot.', art: portrait(b), tint: this.tint(b), onSelect: () => this.goChars('duel') },
          touch.enabled
            ? { title: 'SURVIVAL', desc: 'Endless waves, one life.', art: portrait(c2), tint: this.tint(c2), onSelect: () => this.goChars('survival') }
            : { title: 'LOCAL 1v1', desc: 'Two players, one screen.', art: portrait(c2), tint: this.tint(c2), onSelect: () => this.goChars('couch'), extra: (t) => this.couchInputsInline(t) },
          { title: 'TRAINING', desc: 'Dummy drills.', art: portrait(me), tint: this.tint(me), onSelect: () => this.goChars('training') },
        ];
      case 'versus': {
        const preset = (k: keyof typeof VERSUS_PRESETS) => () => {
          this.versus = { ...VERSUS_PRESETS[k] };
          this.goChars('versus');
        };
        return [
          { title: 'TEAM BATTLE', desc: 'Three on three with bot teammates. First team to 15 KOs.', art: portrait(a), onSelect: preset('teams') },
          { title: 'KING OF THE HILL', desc: 'Hold the glowing zone to score. It moves every 30 seconds.', art: portrait(b), tall: true, tint: this.tint(b), onSelect: preset('koth') },
          { title: 'STOCK BATTLE', desc: 'Three lives each. Last fighter standing wins.', art: portrait(c2), tint: this.tint(c2), onSelect: preset('stock') },
          touch.enabled
            ? { title: '1v1 DUEL', desc: 'Best of three rounds.', art: portrait(d), tint: this.tint(d), onSelect: () => this.goChars('duel') }
            : { title: 'LOCAL 1v1', desc: 'Two players, one screen.', art: portrait(d), tint: this.tint(d), onSelect: () => this.goChars('couch'), extra: (t) => this.couchInputsInline(t) },
          { title: 'CUSTOM MATCH', desc: 'Your rules: teams, lives, the hill, time limits, items and mutators.', art: portrait(me), tint: this.tint(me), onSelect: () => this.show('custom') },
        ];
      }
      case 'fighters': {
        const f = ROSTER[this.spotlight % ROSTER.length];
        return [
          { title: 'ROSTER', desc: `${ROSTER.length} elemental brawlers.`, onSelect: () => this.goChars(this.mode === 'training' || this.mode === 'couch' ? 'ffa' : this.mode), extra: (t) => this.rosterStrip(t) },
          { title: spot[0].title, desc: spot[0].desc, art: spot[0].art, tall: true, slides: spot, onSelect: () => spot[0].onSelect() },
          { title: `MOVE LIST: ${shortName(f).toUpperCase()}`, desc: `${f.blurb}`, art: portrait(f), tint: this.tint(f), onSelect: () => this.goChars('ffa', f.id), extra: (t) => this.moveStrip(t, f) },
          { title: 'COMBO TRIALS', desc: touch.enabled ? 'Air-combat routes to master. Tap TRIALS in the Training Room.' : 'Air-combat routes to master. Press N in the Training Room.', art: portrait(b), tint: this.tint(b), onSelect: () => this.goChars('training') },
          { title: 'COMBO LIST', desc: 'Every fighter\'s skill combinations, plus the acrobatic moves everyone shares.', art: portrait(ROSTER[(this.spotlight + 1) % ROSTER.length]), tint: this.tint(ROSTER[(this.spotlight + 1) % ROSTER.length]), onSelect: () => this.openComboList(f.id) },
        ];
      }
      case 'customise':
        return [
          { title: 'SHOP', desc: `Spend Shards on skins, emotes and titles. You have ${P.shards} Shards.`, art: portrait(b), onSelect: () => this.show('shop'), extra: (t) => t.appendChild(h('div', 'tile-chip', `◆ ${P.shards}`)) },
          { title: 'SETTINGS', desc: touch.enabled ? 'Graphics, audio and camera options.' : 'Graphics, audio, camera and controller options.', art: portrait(a), onSelect: () => {
              this.returnTo = 'title';
              this.show('settings');
            } },
          { title: 'CONTROLS', desc: touch.enabled ? 'What every on-screen button does.' : 'Keyboard, mouse and DualSense layouts.', art: portrait(b), tall: true, onSelect: () => {
              this.returnTo = 'title';
              this.show('controls');
            } },
          { title: 'PROFILE', desc: `Level ${progress.level} · ${progress.titleName()}. Stats, achievements, titles and skins.`, art: portrait(c2), tint: this.tint(c2), onSelect: () => this.show('profile'), extra: (t) => t.appendChild(h('div', 'tile-chip', `${ACHIEVEMENTS.filter((x) => P.achievements[x.id]).length}/${ACHIEVEMENTS.length} ★`)) },
          touch.enabled
            ? { title: 'COMBO LIST', desc: 'Skill combinations for every fighter.', art: portrait(d), tint: this.tint(d), onSelect: () => this.openComboList(this.selectedChar) }
            : { title: 'QUIT', desc: 'See you next round.', art: portrait(d), tint: this.tint(d), onSelect: () => {
              settings.saveNow();
              native.quit();
            } },
        ];
    }
  }

  /** Rebuild the grid for the current tab (keep = refresh in place, no entrance animation). */
  private renderTab(keep: boolean): void {
    for (const [id, el] of this.tabEls) el.classList.toggle('on', id === this.tab);
    const focusIdx = keep && this.nav.focused ? [...this.gridEl.querySelectorAll('[data-nav]')].indexOf(this.nav.focused) : -1;
    this.gridEl.innerHTML = '';
    this.gridEl.classList.toggle('static', keep);
    this.slideTiles = [];
    this.tilesFor(this.tab).forEach((t, i) => {
      const el = h('div', `tile t${i + 1}${t.tint ? ' tinted' : ''}${t.tall ? ' tall' : ''}`);
      el.dataset.nav = '';
      if (i === 0) el.dataset.navDefault = '';
      el.style.setProperty('--tint', t.tint ?? '#ffffff');
      el.style.animationDelay = `${i * 45}ms`;
      el.innerHTML = `<div class="tile-bg"></div>${t.art ? `<div class="tile-art"><img src="${t.art}"/></div>` : ''}<div class="tile-text"><div class="tile-title">${t.title}</div><div class="tile-desc">${t.desc}</div></div>`;
      t.extra?.(el);
      if (t.slides) {
        const dots = h('div', 'tile-dots');
        t.slides.forEach((_, k) => {
          const dot = h('i');
          dot.addEventListener('click', (e) => {
            e.stopPropagation();
            this.setSlide(st, k);
            this.slideT = 0;
          });
          dots.appendChild(dot);
        });
        el.appendChild(dots);
        const st = { el, tile: t, idx: 0 };
        this.slideTiles.push(st);
        this.setSlide(st, 0);
      }
      el.addEventListener('click', () => {
        this.app.audio.unlock();
        this.sfx('uiClick');
        el.classList.add('pressed');
        setTimeout(() => el.classList.remove('pressed'), 140);
        const st = this.slideTiles.find((x) => x.el === el);
        if (st && t.slides) (t.slides[st.idx].onSelect ?? t.onSelect)();
        else t.onSelect();
      });
      this.gridEl.appendChild(el);
    });
    if (focusIdx >= 0) {
      const list = [...this.gridEl.querySelectorAll<HTMLElement>('[data-nav]')];
      this.nav.setFocus(null);
      this.nav.setFocus(list[Math.min(focusIdx, list.length - 1)] ?? null, false);
    }
  }

  private setSlide(st: { el: HTMLElement; tile: Tile; idx: number }, k: number): void {
    const slides = st.tile.slides!;
    st.idx = ((k % slides.length) + slides.length) % slides.length;
    const sl = slides[st.idx];
    const img = st.el.querySelector<HTMLImageElement>('.tile-art img');
    const title = st.el.querySelector('.tile-title');
    const desc = st.el.querySelector('.tile-desc');
    st.el.classList.remove('swap');
    void st.el.offsetWidth;
    st.el.classList.add('swap');
    if (img) img.src = sl.art;
    if (title) title.textContent = sl.title;
    if (desc) desc.textContent = sl.desc;
    st.el.querySelectorAll('.tile-dots i').forEach((d, i) => d.classList.toggle('on', i === st.idx));
  }

  /** Today's three challenges inside the hub tile. */
  private dailyStrip(tile: HTMLElement): void {
    const box = h('div', 'tile-daily');
    box.innerHTML = dailies()
      .map((c) => `<div class="td-row${c.done ? ' done' : ''}"><span>${c.done ? '✓ ' : ''}${c.def.text}</span><i><b style="width:${(c.progress / c.def.goal) * 100}%"></b></i><em>${c.done ? 'DONE' : `${Math.min(c.progress, c.def.goal)}/${c.def.goal}`} · ◆${c.def.shards}</em></div>`)
      .join('') + `<div class="td-shards">◆ ${progress.p.shards} Shards · new challenges at midnight</div>`;
    tile.appendChild(box);
  }

  private botStepper(tile: HTMLElement): void {
    const box = h('div', 'tile-stepper');
    box.dataset.nav = '';
    box.dataset.adjust = '';
    const render = () => (box.innerHTML = `<b>◂</b><span>BOTS <em>${this.bots}</em></span><b>▸</b>`);
    render();
    const step = (d: number) => {
      this.bots = Math.max(1, Math.min(MODES.ffa.maxBots, this.bots + d));
      render();
      this.sfx('uiClick');
    };
    box.addEventListener('nav-adjust', (e) => step((e as CustomEvent<number>).detail));
    box.addEventListener('click', (e) => {
      e.stopPropagation();
      step((e as MouseEvent).clientX && viewport.onLeftHalf(e as MouseEvent, box) ? -1 : 1);
    });
    tile.appendChild(box);
  }

  private couchInputsInline(tile: HTMLElement): void {
    const box = h('div', 'tile-inputs');
    ([0, 1] as const).forEach((i) => {
      const b = h('button', `tile-input p${i + 1}`);
      b.dataset.nav = '';
      b.dataset.adjust = '';
      const render = () => (b.innerHTML = `<span class="ptag">P${i + 1}</span>${COUCH_INPUTS.find((o) => o.kind === this.couchInputs[i])?.label ?? ''}`);
      render();
      const cycle = (d: number) => {
        const k = COUCH_INPUTS.findIndex((o) => o.kind === this.couchInputs[i]);
        this.couchInputs[i] = COUCH_INPUTS[(k + d + COUCH_INPUTS.length) % COUCH_INPUTS.length].kind;
        render();
        this.sfx('uiClick');
      };
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        cycle(1);
      });
      b.addEventListener('nav-adjust', (e) => cycle((e as CustomEvent<number>).detail));
      box.appendChild(b);
    });
    this.padStatusEl = h('div', 'pad-status');
    box.appendChild(this.padStatusEl);
    tile.appendChild(box);
    this.refreshPads();
  }

  private rosterStrip(tile: HTMLElement): void {
    const strip = h('div', 'tile-roster');
    for (const c of ROSTER) strip.insertAdjacentHTML('beforeend', `<img style="--c:${this.tint(c)}" src="${portrait(c)}" title="${c.name}"/>`);
    tile.appendChild(strip);
  }

  private moveStrip(tile: HTMLElement, c: CharacterDef): void {
    const strip = h('div', 'tile-moves');
    const slots = ['skill1', 'skill2', 'skill3', 'skill4', 'ultimate'] as const;
    const names = [...c.skills.map((s) => s.name), c.ultimate.name];
    slots.forEach((sl, i) => strip.insertAdjacentHTML('beforeend', `<div><img src="${abilityIcon(c, sl, 64)}"/><span>${names[i]}</span></div>`));
    tile.appendChild(strip);
  }

  private refreshPads(): void {
    if (!this.padStatusEl) return;
    const n = connectedPads().length;
    this.padStatusEl.textContent = n ? `${n} gamepad${n > 1 ? 's' : ''} connected` : 'No gamepads detected (press a button on one)';
    this.padStatusEl.classList.toggle('on', n > 0);
  }

  private refreshCharHeader(): void {
    if (!this.charTitleEl) return;
    const couch = this.mode === 'couch';
    this.charTitleEl.textContent = couch ? `PLAYER ${this.couchStep + 1}: CHOOSE YOUR FIGHTER` : this.mode === 'arcade' ? `ARCADE (${this.difficulty.toUpperCase()}): CHOOSE YOUR FIGHTER` : this.mode === 'survival' ? 'SURVIVAL: CHOOSE YOUR FIGHTER' : this.mode === 'versus' ? `${versusLabel(this.versus)}: CHOOSE YOUR FIGHTER` : 'CHOOSE YOUR FIGHTER';
    this.charTitleEl.classList.toggle('p1', couch && this.couchStep === 0);
    this.charTitleEl.classList.toggle('p2', couch && this.couchStep === 1);
    this.fightBtn.textContent = couch && this.couchStep === 0 ? 'NEXT: P2 ▸' : 'FIGHT!';
    this.renderStagePicker();
  }

  private charGridEl!: HTMLDivElement;
  private charMidEl!: HTMLDivElement;

  /** (Re)build the fighter cards. */
  private fillCharGrid(): void {
    const grid = this.charGridEl;
    if (!grid) return;
    grid.innerHTML = '';
    this.cardEls.clear();
    if (!ROSTER.some((c) => c.id === this.selectedChar)) this.selectedChar = 'vesta';
    for (const c of ROSTER) {
      const card = h('div', 'char-card');
      card.style.setProperty('--c', hexToCss(c.color));
      card.innerHTML = `<img class="cc-port" src="${portrait(c)}"/><img class="cc-el" src="${elementIcon(c.element, 48)}"/><div class="cc-name">${shortName(c).toUpperCase()}</div><div class="cc-style">${c.playstyle}</div>${c.overpowered ? '<div class="cc-op">OP</div>' : ''}`;
      if (c.overpowered) card.classList.add('op');
      card.dataset.nav = '';
      // Picking takes a click (or Enter / Cross): hovering or moving the focus
      // only highlights, so crossing the grid on the way to FIGHT! never swaps.
      card.addEventListener('click', () => {
        this.app.audio.unlock();
        this.sfx('uiClick');
        this.selectChar(c.id);
      });
      this.cardEls.set(c.id, card);
      grid.appendChild(card);
    }
  }

  private buildChars(): void {
    const s = this.screens.chars;
    this.charTitleEl = h('div', 'screen-title', 'CHOOSE YOUR FIGHTER');
    s.appendChild(this.charTitleEl);
    const layout = h('div', 'char-layout');
    const grid = h('div', 'char-grid');
    this.charGridEl = grid;
    this.fillCharGrid();
    const mid = h('div', 'char-mid');
    this.charMidEl = mid;
    mid.appendChild(this.preview.canvas);
    this.nameEl = h('div', 'char-name');
    mid.appendChild(this.nameEl);
    this.skinEl = h('div', 'skin-row');
    mid.appendChild(this.skinEl);
    this.detailEl = h('div', 'char-detail');
    layout.append(grid, mid, this.detailEl);
    s.appendChild(layout);
    const foot = h('div', 'screen-foot');
    foot.appendChild(
      this.button('BACK', () => {
        if (this.mode === 'couch' && this.couchStep === 1) {
          this.couchChars[1] = this.selectedChar;
          this.couchStep = 0;
          this.selectedChar = this.couchChars[0];
          this.show('chars');
          return;
        }
        this.show('title');
      }, 'back'),
    );
    foot.appendChild(this.buildStagePicker());
    this.fightBtn = this.button('FIGHT!', () => {
      if (this.mode === 'couch' && this.couchStep === 0) {
        this.couchChars[0] = this.selectedChar;
        this.couchStep = 1;
        this.selectedChar = this.couchChars[1];
        this.show('chars');
        return;
      }
      if (this.mode === 'couch') this.couchChars[1] = this.selectedChar;
      if (this.mode === 'arcade') {
        this.app.startArcade(this.selectedChar, this.difficulty);
        return;
      }
      this.app.startMatch(this.matchConfig());
    }, 'primary big');
    foot.appendChild(this.fightBtn);
    s.appendChild(foot);
  }

  matchConfig(): MatchConfig {
    const stage = this.stage === 'random' ? randomStage().id : this.stage;
    const arena = { stage, hazards: this.hazards, skin: progress.skinFor(this.selectedChar) };
    if (this.mode === 'couch') {
      return { mode: 'couch', playerChar: this.couchChars[0], opponentChar: this.couchChars[1], botCount: 0, difficulty: this.difficulty, koTarget: MODES.ffa.koTarget, inputs: [...this.couchInputs], stage, hazards: this.hazards };
    }
    if (this.mode === 'versus') {
      return { mode: 'versus', playerChar: this.selectedChar, botCount: this.versus.fighters - 1, difficulty: this.difficulty, koTarget: this.versus.goal, rules: { ...this.versus }, items: this.itemFreq, mutators: [...this.mutators], ...arena };
    }
    return { mode: this.mode, playerChar: this.selectedChar, botCount: this.mode === 'ffa' ? this.bots : this.mode === 'survival' ? 0 : 1, difficulty: this.difficulty, koTarget: MODES.ffa.koTarget, ...arena };
  }

  /** Stage carousel (◂ thumbnail + name ▸) and the hazards toggle, in the fighter-select footer. */
  private buildStagePicker(): HTMLDivElement {
    const wrap = h('div', 'stage-pick');
    const box = h('div', 'stage-sel');
    box.dataset.nav = '';
    box.dataset.adjust = '';
    this.stageEl = box;
    const order = (): (StageId | 'random')[] => [...STAGES.filter((st) => !st.secret || this.stageUnlocked(st.id)).map((st) => st.id), 'random'];
    const step = (d: number) => {
      const o = order();
      this.stage = o[(Math.max(0, o.indexOf(this.stage)) + d + o.length) % o.length];
      this.renderStagePicker();
      this.sfx('uiClick');
    };
    box.addEventListener('nav-adjust', (e) => step((e as CustomEvent<number>).detail));
    box.addEventListener('click', (e) => {
      e.stopPropagation();
      this.app.audio.unlock();
      step((e as MouseEvent).clientX && viewport.onLeftHalf(e as MouseEvent, box) ? -1 : 1);
    });
    this.hazardBtn = this.button('', () => {
      this.hazards = !this.hazards;
      this.renderStagePicker();
    }, 'hazard-btn');
    wrap.append(box, this.hazardBtn);
    this.renderStagePicker();
    return wrap;
  }

  /** Secret stages open up through progression. */
  private stageUnlocked(id: StageId): boolean {
    return progress.stageUnlocked(id);
  }

  private renderStagePicker(): void {
    if (!this.stageEl) return;
    const st = this.stage === 'random' ? null : getStage(this.stage);
    const css = (n: number) => hexToCss(n);
    const thumb = st
      ? `background: linear-gradient(180deg, ${css(st.sky.top)} 0%, ${css(st.sky.mid)} 38%, ${css(st.sky.horizon)} 62%, ${css(st.floor.tones[0])} 63%, ${css(st.floor.edge)} 100%)`
      : 'background: conic-gradient(#ffa860, #ff5a1f, #7cc8ff, #fff27a, #6cc24a, #ffa860)';
    const name = st ? st.name.toUpperCase() : 'RANDOM STAGE';
    const sub = st ? (st.hazards && this.hazards && this.mode !== 'training' ? st.hazards : st.tagline) : 'A different arena every match.';
    this.stageEl.style.setProperty('--sc', st ? css(st.accent) : '#ffd04a');
    this.stageEl.innerHTML = `<b>◂</b><div class="stage-thumb" style="${thumb}"></div><div class="stage-txt"><span class="stage-name">${name}</span><span class="stage-sub">${sub}</span></div><b>▸</b>`;
    (this.stageEl.parentElement as HTMLElement).classList.toggle('hidden', this.mode === 'arcade');
    const noHazards = this.mode === 'training' || (st !== null && !st.hazards);
    this.hazardBtn.textContent = noHazards ? 'HAZARDS —' : `HAZARDS ${this.hazards ? 'ON' : 'OFF'}`;
    this.hazardBtn.classList.toggle('off', !this.hazards || noHazards);
  }

  private skinEl!: HTMLDivElement;

  /** Skin swatches under the preview: click an unlocked one to wear it on this fighter. */
  private renderSkins(c: CharacterDef): void {
    const row = this.skinEl;
    row.innerHTML = '';
    row.classList.toggle('hidden', this.mode === 'couch');
    const cur = progress.skinFor(c.id);
    for (const sk of SKINS) {
      const open = progress.skinUnlocked(sk.id);
      const b = h('button', `skin-sw${sk.id === cur ? ' on' : ''}${open ? '' : ' locked'}`);
      b.dataset.nav = '';
      b.title = open ? sk.name : `${sk.name}: ${sk.how}`;
      b.style.background = `linear-gradient(135deg, ${hexToCss(sk.swatch[0])} 0 45%, ${hexToCss(sk.swatch[1])} 45% 70%, ${hexToCss(sk.swatch[2])} 70%)`;
      if (!open) b.innerHTML = '<i>🔒</i>';
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.app.audio.unlock();
        if (!open) {
          this.sfx('uiBack');
          this.skinLabel(row, `${sk.name}: ${sk.how}`);
          return;
        }
        this.sfx('uiClick');
        progress.setSkin(c.id, sk.id as SkinId);
        this.preview.setCharacter(c, sk.id as SkinId);
        this.renderSkins(c);
      });
      row.appendChild(b);
    }
    this.skinLabel(row, SKINS.find((k) => k.id === cur)?.name ?? '');
  }

  private skinLabel(row: HTMLElement, text: string): void {
    let l = row.querySelector<HTMLElement>('.skin-label');
    if (!l) {
      l = h('span', 'skin-label');
      row.appendChild(l);
    }
    l.textContent = text;
  }

  private selectChar(id: CharId): void {
    this.selectedChar = id;
    const c = getChar(id);
    for (const [k, el] of this.cardEls) el.classList.toggle('on', k === id);
    this.preview.setCharacter(c, this.mode === 'couch' ? 'classic' : progress.skinFor(id));
    this.renderSkins(c);
    const ec = ELEMENT_COLORS[c.element];
    this.nameEl.innerHTML = `<img src="${elementIcon(c.element, 64)}"/><div><b>${c.name.toUpperCase()}</b><span>${c.title} · ${c.element.toUpperCase()}</span></div><em style="background:${hexToCss(ec.main)}">${c.playstyle.toUpperCase()}</em>`;
    this.detailEl.innerHTML = this.detailHtml(c);
  }

  private detailHtml(c: CharacterDef): string {
    const r = c.ratings;
    const bar = (label: string, v: number) => `<div class="rating"><span>${label}</span><i>${'<b></b>'.repeat(v)}${'<s></s>'.repeat(5 - v)}</i></div>`;
    const skill = (key: string, name: string, type: string, desc: string, icon: string, extra = '') =>
      `<div class="skill"><img src="${icon}"/><div><div class="sk-head"><kbd>${key}</kbd> <b>${name}</b> <span class="tag" style="background:${TYPE_COLORS[type as keyof typeof TYPE_COLORS] ?? '#888'}">${type}</span>${extra}</div><div class="sk-desc">${desc}</div></div></div>`;
    const extra = (d: MoveDef) => (d.counter ? ` <span class="beats">catches everything but grabs</span>` : '');
    const res = c.resource ? `<div class="cd-res" style="--res:${hexToCss(c.resource.color)}"><b>${c.resource.name.toUpperCase()}</b> · ${RESOURCE_DESC[c.id] ?? ''}</div>` : '';
    return `<div class="blurb">${c.blurb}</div>${res}
      <div class="ratings">${bar('Power', r.power)}${bar('Speed', r.speed)}${bar('Range', r.range)}${bar('Defense', r.defense)}${bar('Difficulty', r.difficulty)}</div>
      <div class="skills">
        ${c.skills.map((s, i) => skill(String(i + 1), s.name, s.type, s.desc, abilityIcon(c, `skill${i + 1}` as 'skill1', 64), extra(s))).join('')}
        <div class="skill awaken"><img src="${abilityIcon(c, 'awaken', 64)}"/><div><div class="sk-head">${touch.enabled ? '' : '<kbd>G</kbd> '}<b>${c.awakening.name}</b> <span class="tag" style="background:#ffe066;color:#222">AWAKENING</span></div>
        <div class="sk-desc">${c.awakening.desc}</div></div></div>
        <div class="skill awaken"><img src="${abilityIcon(c, 'ultimate', 64)}"/><div><div class="sk-head">${touch.enabled ? '' : '<kbd>G</kbd> '}<b>${c.ultimate.name}</b> <span class="tag" style="background:#ff8a3a;color:#222">ULTIMATE</span></div>
        <div class="sk-desc">${c.ultimate.desc} (press ${touch.enabled ? 'AWAKEN' : 'G'} again while awakened)</div></div></div>
      </div>`;
  }

  // ------------------------------------------------------------------------
  // Combo List: every fighter's skill combinations and the shared acrobatics.
  // Fighters are picked by clicking (or Enter / Cross), never by hovering.
  // ------------------------------------------------------------------------
  private comboChar: CharId = 'vesta';
  private comboCards = new Map<CharId, HTMLDivElement>();
  private comboListEl!: HTMLDivElement;
  private comboMidEl!: HTMLDivElement;
  private comboNameEl!: HTMLDivElement;
  private comboBodyEl!: HTMLDivElement;

  /** Open the Combo List on a fighter, returning to `from` afterwards. */
  openComboList(id?: CharId, from: ScreenId = 'title'): void {
    if (id) this.comboChar = id;
    this.returnTo = from;
    this.show('combos');
  }

  /** Profile: level, title, lifetime stats, achievements and the skin gallery. */
  private fillProfile(): void {
    const s = this.screens.profile;
    s.innerHTML = '';
    const P = progress.p;
    const L = levelOf(P.xp);
    s.appendChild(h('div', 'screen-title', 'PROFILE'));
    const wrap = h('div', 'profile-wrap');
    s.appendChild(wrap);
    // Level + title
    const head = h('div', 'pf-head');
    head.innerHTML = `<div class="lvl big"><small>LV</small><b>${L.level}</b></div>
      <div class="pf-xp"><div class="xp-bar"><div class="xp-fill" style="width:${(L.into / L.need) * 100}%"></div></div><span>${L.into} / ${L.need} XP to level ${L.level + 1} · ${P.xp.toLocaleString()} XP total</span></div>`;
    const titleSel = h('div', 'pf-title');
    titleSel.dataset.nav = '';
    titleSel.dataset.adjust = '';
    const titles = () => progress.allTitles().filter((t) => progress.titleUnlocked(t.id));
    const renderTitle = () => (titleSel.innerHTML = `<small>TITLE</small><b>◂ ${progress.titleName().toUpperCase()} ▸</b><span>${titles().length} of ${progress.allTitles().length} unlocked</span>`);
    const stepTitle = (d: number) => {
      const list = titles();
      const i = list.findIndex((t) => t.id === P.title);
      progress.setTitle(list[(Math.max(0, i) + d + list.length) % list.length].id);
      renderTitle();
      this.sfx('uiClick');
    };
    titleSel.addEventListener('nav-adjust', (e) => stepTitle((e as CustomEvent<number>).detail));
    titleSel.addEventListener('click', (e) => {
      stepTitle(viewport.onLeftHalf(e as MouseEvent, titleSel) ? -1 : 1);
    });
    renderTitle();
    head.appendChild(titleSel);
    wrap.appendChild(head);
    // Stats
    const fav = Object.entries(P.charPlays).sort((a, b) => b[1] - a[1])[0];
    const favName = fav ? (ROSTER.find((c) => c.id === fav[0])?.name ?? '-') : '-';
    const stat = (k: string, v: string | number) => `<div class="pf-stat"><span>${k}</span><b>${v}</b></div>`;
    const stats = h('div', 'pf-panel pf-stats');
    stats.innerHTML =
      '<div class="pf-h">STATS</div>' +
      [
        stat('Matches', P.matches),
        stat('Wins', P.wins),
        stat('Win rate', P.matches ? `${Math.round((P.wins / P.matches) * 100)}%` : '-'),
        stat('KOs', P.kos),
        stat('Damage dealt', P.damage.toLocaleString()),
        stat('Best combo', P.bestCombo),
        stat('Skill combos', P.skillCombos),
        stat('Reactions', P.reactions),
        stat('Counters', P.counters),
        stat('Ring outs', P.ringOuts),
        stat('Arcade clears', P.arcadeClears),
        stat('Arcade best', P.arcadeBestScore ? `${P.arcadeBestScore.toLocaleString()} (${P.arcadeBestRank})` : '-'),
        stat('Survival best', P.survivalBest ? `${P.survivalBest} waves` : '-'),
        stat('Favourite', favName),
      ].join('');
    // Achievements
    const got = ACHIEVEMENTS.filter((a) => P.achievements[a.id]).length;
    const ach = h('div', 'pf-panel pf-ach');
    ach.innerHTML =
      `<div class="pf-h">ACHIEVEMENTS <em>${got} / ${ACHIEVEMENTS.length}</em></div><div class="ach-grid">` +
      ACHIEVEMENTS.map((a) => {
        const on = !!P.achievements[a.id];
        const reward = a.title ? `<u>Title: ${progress.titleName(a.title)}</u>` : '';
        return `<div class="ach-card${on ? '' : ' locked'}"><i>${on ? '★' : '☆'}</i><div><b>${a.name}</b><span>${a.desc}</span>${reward}</div></div>`;
      }).join('') +
      '</div>';
    // Skins
    const skins = h('div', 'pf-panel pf-skins');
    skins.innerHTML =
      '<div class="pf-h">SKINS <em>Wear them from fighter select</em></div><div class="skin-grid">' +
      SKINS.map((k) => {
        const open = progress.skinUnlocked(k.id);
        return `<div class="skin-card${open ? '' : ' locked'}"><div class="skin-sw" style="background:linear-gradient(135deg, ${hexToCss(k.swatch[0])} 0 45%, ${hexToCss(k.swatch[1])} 45% 70%, ${hexToCss(k.swatch[2])} 70%)">${open ? '' : '<i>🔒</i>'}</div><b>${k.name}</b><span>${open ? 'Unlocked' : k.how}</span></div>`;
      }).join('') +
      '</div>';
    const cols = h('div', 'pf-cols');
    const left = h('div', 'pf-col');
    left.append(stats, skins);
    cols.append(left, ach);
    wrap.appendChild(cols);
    const foot = h('div', 'screen-foot');
    foot.appendChild(this.button('BACK', () => this.show('title'), 'back'));
    s.appendChild(foot);
    this.nav.ensureFocus(titleSel);
  }

  /** Custom Match: every Versus rule, items and mutators, then on to fighter select. */
  private fillCustom(): void {
    const s = this.screens.custom;
    s.innerHTML = '';
    s.appendChild(h('div', 'screen-title', 'CUSTOM MATCH'));
    const wrap = h('div', 'custom-wrap');
    s.appendChild(wrap);
    const V = this.versus;
    const rows = h('div', 'cm-rows');
    wrap.appendChild(rows);
    const GOALS: Record<VersusRules['rule'], number[]> = { kos: [5, 10, 15, 20, 30], stock: [1, 2, 3, 4, 5], koth: [60, 100, 150, 200] };
    const fix = () => {
      const g = GOALS[V.rule];
      if (!g.includes(V.goal)) V.goal = g[Math.min(2, g.length - 1)];
      if (V.teams && V.fighters < V.teams) V.fighters = V.teams;
    };
    const renders: (() => void)[] = [];
    const refresh = () => renders.forEach((r) => r());
    const stepper = <T,>(label: string, opts: () => [T, string][], get: () => T, set: (v: T) => void, hint?: () => string) => {
      const row = h('div', 'cm-row');
      row.dataset.nav = '';
      row.dataset.adjust = '';
      renders.push(() => {
        const o = opts();
        const i = Math.max(0, o.findIndex(([v]) => v === get()));
        row.innerHTML = `<span class="cm-label">${label}</span><span class="cm-val"><b>◂</b><em>${o[i][1]}</em><b>▸</b></span><span class="cm-hint">${hint ? hint() : ''}</span>`;
      });
      const step = (d: number) => {
        const o = opts();
        const i = Math.max(0, o.findIndex(([v]) => v === get()));
        set(o[(i + d + o.length) % o.length][0]);
        fix();
        this.sfx('uiClick');
        refresh();
      };
      row.addEventListener('nav-adjust', (e) => step((e as CustomEvent<number>).detail));
      row.addEventListener('click', (e) => {
        const val = row.querySelector('.cm-val');
        step(val && viewport.onLeftHalf(e as MouseEvent, val) ? -1 : 1);
      });
      rows.appendChild(row);
    };
    const unit = () => (V.rule === 'kos' ? (V.teams ? 'team KOs' : 'KOs') : V.rule === 'stock' ? (V.goal === 1 ? 'life each' : 'lives each') : 'points');
    stepper('Rule', () => [['kos', 'KOs'], ['stock', 'Stock (lives)'], ['koth', 'King of the Hill']] as [VersusRules['rule'], string][], () => V.rule, (v) => (V.rule = v), () => (V.rule === 'kos' ? 'First to the KO target wins.' : V.rule === 'stock' ? 'Lose every life and you are out.' : 'Stand in the zone to score; it moves.'));
    stepper('Teams', () => [[0, 'Off'], [2, '2 Teams'], [3, '3 Teams'], [4, '4 Teams']] as [number, string][], () => V.teams, (v) => (V.teams = v), () => (V.teams ? 'Bot teammates, no friendly fire' : 'Every fighter for themselves'));
    stepper('Fighters', () => [2, 3, 4, 5, 6, 7, 8].map((n) => [n, String(n)] as [number, string]), () => V.fighters, (v) => (V.fighters = v), () => `You and ${V.fighters - 1} bot${V.fighters > 2 ? 's' : ''}`);
    stepper('Goal', () => GOALS[V.rule].map((g) => [g, `${g} ${unit()}`] as [number, string]), () => V.goal, (v) => (V.goal = v));
    stepper('Time Limit', () => [[0, 'None'], [120, '2:00'], [180, '3:00'], [300, '5:00'], [480, '8:00']] as [number, string][], () => V.timeLimit, (v) => (V.timeLimit = v), () => (V.timeLimit ? 'Best score when time runs out wins' : ''));
    stepper('Bots', () => [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']] as [Difficulty, string][], () => this.difficulty, (v) => (this.difficulty = v));
    stepper('Items', () => [['off', 'Off'], ['low', 'Low'], ['normal', 'Normal'], ['high', 'High']] as [ItemFreq, string][], () => this.itemFreq, (v) => (this.itemFreq = v), () => (this.itemFreq === 'off' ? '' : 'Health, meter, haste, power, aegis and more'));
    // Mutators
    const mut = h('div', 'cm-mutators');
    mut.appendChild(h('div', 'cm-sub', 'MUTATORS'));
    const grid = h('div', 'cm-mgrid');
    for (const mu of MUTATORS) {
      const b = h('button', 'cm-mut');
      b.dataset.nav = '';
      const render = () => {
        b.classList.toggle('on', this.mutators.has(mu.id));
        b.innerHTML = `<b>${mu.name}</b><span>${mu.desc}</span>`;
      };
      render();
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.mutators.has(mu.id)) this.mutators.delete(mu.id);
        else this.mutators.add(mu.id);
        this.sfx('uiClick');
        render();
      });
      grid.appendChild(b);
    }
    mut.appendChild(grid);
    wrap.appendChild(mut);
    fix();
    refresh();
    const foot = h('div', 'screen-foot');
    foot.append(
      this.button('BACK', () => this.show('title'), 'back'),
      this.button('CHOOSE FIGHTER ▸', () => this.goChars('versus'), 'primary big'),
    );
    s.appendChild(foot);
    this.nav.ensureFocus(rows.firstElementChild as HTMLElement);
  }

  /** Shop: Shards balance, today's challenges, and skins / emotes / titles to buy or equip. */
  private fillShop(): void {
    const s = this.screens.shop;
    s.innerHTML = '';
    const P = progress.p;
    const head = h('div', 'screen-title', `SHOP <span class="shop-bal">◆ ${P.shards}</span>`);
    s.appendChild(head);
    const wrap = h('div', 'shop-wrap');
    s.appendChild(wrap);
    // Daily challenges
    const daily = h('div', 'shop-daily');
    daily.innerHTML =
      '<div class="pf-h">DAILY CHALLENGES <em>Earn Shards; new ones at midnight</em></div>' +
      dailies()
        .map((c) => `<div class="sd-row${c.done ? ' done' : ''}"><b>${c.done ? '✓ ' : ''}${c.def.text}</b><i><u style="width:${(c.progress / c.def.goal) * 100}%"></u></i><em>${c.done ? 'COMPLETE' : `${Math.min(c.progress, c.def.goal)} / ${c.def.goal}`}</em><span>◆ ${c.def.shards}</span></div>`)
        .join('');
    wrap.appendChild(daily);
    const grid = h('div', 'shop-grid');
    wrap.appendChild(grid);
    const refresh = () => this.fillShop();
    const card = (o: { title: string; sub: string; art: string; owned: boolean; equipped: boolean; price?: number; key?: string; equip?: () => void }) => {
      const c = h('div', `shop-card${o.owned ? ' owned' : ''}${o.equipped ? ' equipped' : ''}`);
      c.innerHTML = `<div class="sc-art">${o.art}</div><b>${o.title}</b><span>${o.sub}</span>`;
      let btn: HTMLButtonElement;
      if (!o.owned && o.price !== undefined && o.key) {
        const afford = P.shards >= o.price;
        btn = this.button(`◆ ${o.price}`, () => {
          if (buy(o.key!)) {
            this.app.audio.play('awaken', { vol: 0.5 });
            refresh();
          }
        }, afford ? 'primary' : 'locked');
        if (!afford) btn.title = 'Not enough Shards';
      } else if (o.equip) {
        btn = this.button(o.equipped ? 'EQUIPPED' : 'EQUIP', () => {
          o.equip!();
          refresh();
        }, o.equipped ? 'on' : '');
      } else {
        btn = this.button(o.owned ? 'OWNED' : '—', () => undefined, 'on');
      }
      c.appendChild(btn);
      return c;
    };
    const sw = (c: [number, number, number]) => `<i class="skin-sw big" style="background:linear-gradient(135deg, ${hexToCss(c[0])} 0 45%, ${hexToCss(c[1])} 45% 70%, ${hexToCss(c[2])} 70%)"></i>`;
    const section = (title: string, note: string) => grid.appendChild(h('div', 'shop-sec', `${title} <em>${note}</em>`));
    section('SKINS', 'Wear them on any fighter from fighter select');
    for (const sk of SKINS.filter((k) => k.price)) {
      grid.appendChild(card({ title: sk.name, sub: 'Skin', art: sw(sk.swatch), owned: owns(`skin:${sk.id}`), equipped: false, price: sk.price, key: `skin:${sk.id}` }));
    }
    section('EMOTES', touch.enabled ? 'Tap the speech bubble in a match; plays after your wins' : 'Press B (D-pad up) in a match; plays after your wins');
    const eq = equippedEmote().id;
    for (const e of EMOTES) {
      const open = emoteUnlocked(e.id);
      grid.appendChild(card({ title: e.name, sub: `“${e.say}”`, art: '<i class="sc-emote">💬</i>', owned: open, equipped: eq === e.id, price: e.price, key: `emote:${e.id}`, equip: open ? () => equipEmote(e.id) : undefined }));
    }
    section('TITLES', 'Shown on your results and profile');
    for (const t of SHOP_TITLES) {
      const open = owns(`title:${t.id}`);
      grid.appendChild(card({ title: t.name, sub: 'Title', art: '<i class="sc-emote">🏷</i>', owned: open, equipped: P.title === t.id, price: t.price, key: `title:${t.id}`, equip: open ? () => progress.setTitle(t.id) : undefined }));
    }
    void shopItems;
    const foot = h('div', 'screen-foot');
    foot.appendChild(this.button('BACK', () => this.show('title'), 'back'));
    s.appendChild(foot);
  }

  private buildCombos(): void {
    const s = this.screens.combos;
    s.appendChild(h('div', 'screen-title', 'COMBO LIST'));
    const layout = h('div', 'combo-layout');
    this.comboListEl = h('div', 'combo-fighters');
    this.comboMidEl = h('div', 'combo-mid');
    this.comboNameEl = h('div', 'char-name');
    this.comboMidEl.appendChild(this.comboNameEl);
    this.comboBodyEl = h('div', 'combo-body');
    layout.append(this.comboListEl, this.comboMidEl, this.comboBodyEl);
    s.appendChild(layout);
    const foot = h('div', 'screen-foot');
    foot.appendChild(this.button('BACK', () => this.show(this.returnTo), 'back'));
    s.appendChild(foot);
  }

  /** (Re)build the fighter list. */
  private fillComboList(): void {
    const list = this.comboListEl;
    list.innerHTML = '';
    this.comboCards.clear();
    if (!ROSTER.some((c) => c.id === this.comboChar)) this.comboChar = 'vesta';
    const add = (id: CharId, name: string, art: string, color: string, count: number) => {
      const card = h('div', 'combo-card');
      card.style.setProperty('--c', color);
      card.innerHTML = `<img src="${art}"/><b>${name}</b><span>${count} combo${count === 1 ? '' : 's'}</span>`;
      card.dataset.nav = '';
      card.addEventListener('click', () => {
        this.app.audio.unlock();
        this.sfx('uiClick');
        this.selectComboChar(id);
      });
      this.comboCards.set(id, card);
      list.appendChild(card);
    };
    for (const c of ROSTER) add(c.id, shortName(c).toUpperCase(), portrait(c), hexToCss(c.color), c.combos?.length ?? 0);
    this.selectComboChar(this.comboChar);
  }

  private selectComboChar(id: CharId): void {
    this.comboChar = id;
    for (const [k, el] of this.comboCards) el.classList.toggle('on', k === id);
    const keyFor = (i: number) => (device.current === 'pad' ? padGlyph('l2') + padGlyph((['square', 'triangle', 'circle', 'cross'] as const)[i]) : keyGlyph(String(i + 1)));
    const row = (a: { icon: string; name: string; key: string }, b: { icon: string; name: string; key: string }, c: ComboDef, icon: string) =>
      `<div class="combo-row" data-nav data-anim="${c.move.anim}">
        <div class="cr-seq"><div class="cr-skill"><img src="${a.icon}"/><span>${a.key}<b>${a.name}</b></span></div><i class="cr-then">▸</i><div class="cr-skill"><img src="${b.icon}"/><span>${b.key}<b>${b.name}</b></span></div></div>
        <div class="cr-result"><img src="${icon}"/><div><div class="cr-name">${c.move.name.toUpperCase()} <span class="tag" style="background:${TYPE_COLORS[c.move.type]}">${c.move.type}</span></div><div class="cr-desc">${c.move.desc}</div></div></div>
      </div>`;
    let rows = '';
    {
      const c = getChar(id);
      const info = (mid: string) => {
        const i = c.skills.findIndex((x) => x.id === mid);
        return { icon: abilityIcon(c, `skill${i + 1}` as 'skill1', 64), name: c.skills[i]?.name ?? mid, key: keyFor(i) };
      };
      rows = (c.combos ?? []).map((cb) => row(info(cb.from), info(cb.to), cb, comboIcon(c, cb.move, 64))).join('');
      if (!rows) rows = `<div class="combo-empty">This fighter has no skill combinations yet.</div>`;
      const ec = ELEMENT_COLORS[c.element];
      this.comboNameEl.innerHTML = `<img src="${elementIcon(c.element, 64)}"/><div><b>${c.name.toUpperCase()}</b><span>${c.title} · ${c.element.toUpperCase()}</span></div><em style="background:${hexToCss(ec.main)}">${c.playstyle.toUpperCase()}</em>`;
      this.preview.canvas.style.visibility = 'visible';
      this.preview.setCharacter(c);
    }
    const dash = glyph('Q', 'circle');
    const m1 = glyph('E', 'square');
    const jump = glyph('Space', 'cross');
    const heavy = glyph('R', 'triangle');
    const tech = (keys: string, name: string, desc: string) => `<div class="tech-row"><div class="tk">${keys}</div><div><b>${name}</b><span>${desc}</span></div></div>`;
    this.comboBodyEl.innerHTML = `<div class="combo-howto">Use the first skill, then the second while the first is recovering or within a second after it. The second skill's slot glows <b>gold</b> while its combo is ready, and the combo takes over that slot's cooldown.</div>
      <div class="combo-section">SKILL COMBINATIONS</div>${rows}
      <div class="combo-section">AIR COMBAT · EVERY FIGHTER</div>
      <div class="tech-list">
        ${tech(`${m1} ×3, hold ${jump} + ${m1}`, 'Uppercut', 'The fourth basic hit launches the target and carries you up with them. Keep pressing to start an air string.')}
        ${tech(`${m1} in the air`, 'Air String', 'Basic hits in the air home in on a juggled target and keep you both floating between hits.')}
        ${tech(`4th ${m1} in the air`, 'Meteor Spike', 'Ends an air string by slamming the target off the floor so they bounce back up for more.')}
        ${tech(`hold ${jump} on the 4th air ${m1}`, 'Sky Launch', 'Sends the target even higher instead: jump after them and go again.')}
        ${tech(`${jump} right after a launch`, 'Sky Chase', 'Leap up after the enemy you just launched (also a jump cancel out of any hit that landed).')}
        ${tech(`${dash}, then ${heavy}`, 'Rising Knee', 'Heavy straight out of a dash: a flying knee that launches the target and lifts you with them.')}
        ${tech(`${heavy} in the air`, 'Hammer Spike', 'Dive with both fists and hammer the target into the floor.')}
        ${tech(`${m1} right as a hit lands`, 'Perfect Impact', 'Press each basic hit on the beat of the last one (no mashing) for a heavy, meter-building blow.')}
      </div>
      <div class="combo-section">ACROBATICS · EVERY FIGHTER</div>
      <div class="tech-list">
        ${tech(`${dash} in the air, then ${m1}`, 'Dive Kick', 'Dive heel-first at the target: spikes airborne enemies, knocks grounded ones down and bounces you back up with your air jump and air dash restored.')}
        ${tech(`${dash} right after a launch`, 'Pursuit Dash', 'Home in on the enemy you just launched through the air and arrive ready to keep the combo going.')}
        ${tech(`${jump} during a landed skill`, 'Jump Cancel', 'Backflip straight out of an ability that hit, into the air.')}
        ${tech(`${jump} at the dome wall`, 'Wall Kick', 'In mid-air next to the arena dome, kick off it and spring back in with your air dash restored (twice per jump).')}
        ${tech(`${jump} + direction in the air`, 'Flip Jumps', 'The double jump flips toward the stick: front flip, backflip or side flip.')}
      </div>`;
    this.comboBodyEl.querySelectorAll<HTMLElement>('.combo-row').forEach((r) =>
      r.addEventListener('click', () => {
        this.sfx('uiClick');
        this.preview.play(r.dataset.anim as MoveDef['anim']);
      }),
    );
    this.comboBodyEl.scrollTop = 0;
  }

  // ------------------------------------------------------------------------
  private settingsBody!: HTMLDivElement;
  private buildSettings(): void {
    const s = this.screens.settings;
    s.appendChild(h('div', 'screen-title', 'SETTINGS'));
    this.settingsBody = h('div', 'settings-body');
    s.appendChild(this.settingsBody);
    const foot = h('div', 'screen-foot');
    foot.appendChild(this.button('BACK', () => this.show(this.returnTo), 'back'));
    s.appendChild(foot);
  }

  private refreshSettings(): void {
    const b = this.settingsBody;
    b.innerHTML = '';
    const d = settings.data;
    const slider = (label: string, key: 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'sensitivity' | 'screenShake' | 'padSensitivity' | 'padDeadzone', min: number, max: number, step: number, fmt: (v: number) => string) => {
      const row = h('div', 'set-row');
      row.appendChild(h('span', 'set-label', label));
      const inp = h('input') as HTMLInputElement;
      inp.type = 'range';
      inp.min = String(min);
      inp.max = String(max);
      inp.step = String(step);
      inp.value = String(d[key]);
      inp.dataset.nav = '';
      const val = h('span', 'set-val', fmt(d[key]));
      inp.addEventListener('input', () => {
        settings.set(key, Number(inp.value));
        val.textContent = fmt(Number(inp.value));
        this.app.applySettings();
      });
      inp.addEventListener('change', () => this.sfx('uiClick'));
      row.append(inp, val);
      b.appendChild(row);
    };
    const seg = <T extends string>(label: string, options: [T, string][], get: () => T, set: (v: T) => void) => {
      const row = h('div', 'set-row');
      row.appendChild(h('span', 'set-label', label));
      const box = h('div', 'seg-box');
      const btns = options.map(([v, l]) => {
        const btn = this.button(l, () => {
          set(v);
          btns.forEach((x, i) => x.classList.toggle('on', options[i][0] === v));
          this.app.applySettings();
        }, 'seg');
        btn.classList.toggle('on', get() === v);
        return btn;
      });
      box.append(...btns);
      row.appendChild(box);
      b.appendChild(row);
    };
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    slider('Master Volume', 'masterVolume', 0, 1, 0.01, pct);
    slider('Music Volume', 'musicVolume', 0, 1, 0.01, pct);
    slider('Effects Volume', 'sfxVolume', 0, 1, 0.01, pct);
    seg<'on' | 'off'>('Announcer Voice', [['on', 'ON'], ['off', 'OFF']], () => (settings.get('announcer') ? 'on' : 'off'), (v) => settings.set('announcer', v === 'on'));
    seg<Quality>('Quality (Ultra adds terrain, foliage, mirrors, soft shadows and fog)', [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH'], ['ultra', 'ULTRA']], () => settings.get('quality'), (v) => {
      settings.set('autoQuality', false);
      settings.set('quality', v);
    });
    slider(touch.enabled ? 'Camera Swipe Speed' : 'Mouse Sensitivity', 'sensitivity', 0.2, 3, 0.05, (v) => v.toFixed(2));
    seg<'on' | 'off'>(touch.enabled ? 'Invert Camera Y' : 'Invert Mouse Y', [['off', 'OFF'], ['on', 'ON']], () => (settings.get('invertY') ? 'on' : 'off'), (v) => settings.set('invertY', v === 'on'));
    seg<CameraMode>('Camera', touch.enabled ? [['lockon', 'FOLLOW NEAREST ENEMY'], ['free', 'SWIPE TO TURN']] : [['free', 'FREE (MOUSE)'], ['lockon', 'LOCK-ON (TRACKPAD)']], () => settings.get('cameraMode'), (v) => settings.set('cameraMode', v));
    slider('Screen Shake', 'screenShake', 0, 1, 0.05, pct);
    if (!touch.enabled) seg<'on' | 'off'>('Fullscreen', [['off', 'WINDOWED'], ['on', 'FULLSCREEN']], () => (settings.get('fullscreen') ? 'on' : 'off'), (v) => {
      settings.set('fullscreen', v === 'on');
      native.setFullscreen(v === 'on');
    });
    seg<'on' | 'off'>('Bloom (glowing abilities)', [['on', 'ON'], ['off', 'OFF']], () => (settings.get('bloom') ? 'on' : 'off'), (v) => settings.set('bloom', v === 'on'));
    seg<'on' | 'off'>('Show FPS', [['off', 'OFF'], ['on', 'ON']], () => (settings.get('showFps') ? 'on' : 'off'), (v) => settings.set('showFps', v === 'on'));
    seg<'on' | 'off'>('Show Hitboxes (strike capsules and hurtboxes)', [['off', 'OFF'], ['on', 'ON']], () => (settings.get('showHitboxes') ? 'on' : 'off'), (v) => {
      settings.set('showHitboxes', v === 'on');
      if (this.app.match) this.app.match.debug.enabled = v === 'on';
    });
    if (touch.enabled) {
      if ('vibrate' in navigator) seg<'on' | 'off'>('Vibration', [['on', 'ON'], ['off', 'OFF']], () => (settings.get('vibration') ? 'on' : 'off'), (v) => settings.set('vibration', v === 'on'));
      return;
    }
    b.appendChild(h('div', 'set-head', 'CONTROLLER'));
    seg<'on' | 'off'>('Vibration', [['on', 'ON'], ['off', 'OFF']], () => (settings.get('vibration') ? 'on' : 'off'), (v) => {
      settings.set('vibration', v === 'on');
      if (v === 'on') kbmSource.rumble?.(0.6, 0.6, 180);
    });
    slider('Stick Sensitivity (camera)', 'padSensitivity', 0.3, 3, 0.05, (v) => v.toFixed(2));
    slider('Stick Deadzone', 'padDeadzone', 0.05, 0.4, 0.01, pct);
  }

  private buildControls(): void {
    const s = this.screens.controls;
    s.appendChild(h('div', 'screen-title', 'CONTROLS'));
    if (touch.enabled) {
      this.buildTouchControls(s);
      return;
    }
    const rows: [string, string][] = [
      ['W A S D', 'Move'],
      ['W + W (or Shift)', 'Sprint'],
      ['Space', 'Jump (hold to fly up as Orion)'],
      ['C or Ctrl', 'Fly down (Orion)'],
      ['Left Click (or E)', 'M1 — 4-hit combo; hold Space for an uppercut finisher, C for a downslam'],
      ['R', 'Heavy — guard-breaking launcher'],
      ['T', 'Grab — unblockable throw'],
      ['Q', 'Dash — forward, side cartwheel, backflip, air dash; Sprint + Q slides'],
      ['Q while comboed', 'Evasive — break out of a combo or grab (long cooldown)'],
      ['F (or Right Click)', 'Block — only from the front; heavies and grabs break it'],
      ['1  2  3  4', 'Skills (one of them may be a counter)'],
      ['Skill, then skill', 'Skill combination: the second skill turns gold and unleashes its special variant (Combo List)'],
      ['Q in the air, then Left Click', 'Dive Kick: spike or knock down the target and bounce back up'],
      ['Q right after a launch', 'Pursuit Dash: home in on the enemy you just launched'],
      ['Space during a landed skill', 'Jump Cancel: backflip out of the recovery'],
      ['Hold Space on the 4th hit', 'Uppercut: launch them and rise with them, then keep hitting in the air'],
      ['4th hit in the air', 'Meteor Spike (hold Space instead for a Sky Launch)'],
      ['Space right after a launch', 'Sky Chase: leap up after the enemy you launched'],
      ['Q, then R', 'Rising Knee: a launcher straight out of a dash'],
      ['R in the air', 'Hammer Spike: dive and hammer them into the floor'],
      ['Left Click on the beat', 'Perfect Impact: press each hit right as the last one lands'],
      ['Space at the dome wall', 'Wall Kick (in mid-air, twice per jump)'],
      ['G', 'Awaken (meter full) · Ultimate (while awakened)'],
      ['Mouse', 'Camera'],
      ['Middle Click / Tab', 'Lock-on toggle / cycle target'],
      ['B', 'Emote (pick yours in the Shop)'],
      ['Esc', 'Pause'],
      ['F11 / Ctrl+Cmd+F', 'Fullscreen'],
    ];
    const t = h('div', 'controls-grid');
    t.innerHTML = rows.map(([k, v]) => `<div class="ck">${k
      .split('  ')
      .map((x) => `<kbd>${x}</kbd>`)
      .join(' ')}</div><div class="cv">${v}</div>`).join('');
    const couch = h('div', 'couch-controls');
    const crow = (label: string, p1: string, p2: string, pad: string) => `<tr><td>${label}</td><td><kbd>${p1}</kbd></td><td><kbd>${p2}</kbd></td><td><kbd>${pad}</kbd></td></tr>`;
    couch.innerHTML = `<div class="cc-title">LOCAL 1v1 (split-screen, cameras auto-lock on your rival)</div>
      <table><tr><th></th><th>P1 keyboard (left)</th><th>P2 keyboard (right)</th><th>Gamepad</th></tr>
      ${crow('Move', 'W A S D', 'Arrows', 'Left stick')}
      ${crow('Jump / fly up', 'Space', 'K', '✕')}
      ${crow('M1', 'E', 'J', '□')}
      ${crow('Block', 'F', ';', 'L1')}
      ${crow('Dash / Evasive', 'Q', 'L', '○')}
      ${crow('Skills 1-4', '1 2 3 4', 'U I O P', 'L2 + □ △ ○ ✕')}
      ${crow('Heavy', 'R', 'H', '△')}
      ${crow('Grab', 'T', "'", 'R1')}
      ${crow('Awaken / Ultimate', 'G', 'Y', 'R2')}
      ${crow('Sprint', 'L-Shift', 'M', 'L3')}
      ${crow('Fly down / crouch', 'C', 'N', 'D-pad ↓')}
      ${crow('Pause', 'Esc', 'Esc', 'Options')}</table>`;
    const pad = h('div', 'pad-controls');
    const prow = (b: string, label: string) => `<div class="pk">${b}</div><div class="pv">${label}</div>`;
    pad.innerHTML = `<div class="cc-title">DUALSENSE / GAMEPAD</div><div class="pad-wrap">${DUALSENSE_SVG}<div class="pad-grid">
      ${prow(padGlyph('lstick'), 'Move')}
      ${prow(padGlyph('rstick'), 'Camera')}
      ${prow(padGlyph('square'), 'Light attack (M1 combo)')}
      ${prow(padGlyph('triangle'), 'Heavy / launcher')}
      ${prow(padGlyph('cross'), 'Jump (hold during the combo: uppercut)')}
      ${prow(padGlyph('circle'), 'Dash · Evasive when comboed')}
      ${prow(padGlyph('l1'), 'Block')}
      ${prow(padGlyph('r1'), 'Grab')}
      ${prow(padGlyph('l2') + ' + ' + padGlyph('square') + padGlyph('triangle') + padGlyph('circle') + padGlyph('cross'), 'Abilities 1-4')}
      ${prow(padGlyph('circle') + ' ▸ ' + padGlyph('square'), 'In the air: Dive Kick')}
      ${prow(padGlyph('circle'), 'Right after a launch: Pursuit Dash')}
      ${prow(padGlyph('cross'), 'During a landed ability: Jump Cancel · at the dome: Wall Kick · after a launch: Sky Chase')}
      ${prow(padGlyph('circle') + ' ▸ ' + padGlyph('triangle') + ' · ' + padGlyph('triangle') + ' in the air', 'Rising Knee · Hammer Spike')}
      ${prow(padGlyph('r2'), 'Awaken · Ultimate')}
      ${prow(padGlyph('l3'), 'Sprint')}
      ${prow(padGlyph('r3'), 'Lock-on')}
      ${prow(padGlyph('up'), 'Emote')}
      ${prow(padGlyph('down'), 'Crouch (downslam finisher) · fly down')}
      ${prow(padGlyph('options'), 'Pause')}
      ${prow(padGlyph('dpad'), 'Menu navigation')}
    </div></div>`;
    const crow2 = h('div', 'controls-row');
    crow2.append(t, couch);
    s.appendChild(crow2);
    s.appendChild(pad);
    const tips = h('div', 'tips');
    tips.innerHTML = `
      <div class="tip"><b>Move types</b> — ${(['RUSH', 'LAUNCHER', 'GRAB', 'FLURRY', 'SLAM', 'COUNTER'] as const).map((x) => `<span class="tag" style="background:${TYPE_COLORS[x]}">${x}</span>`).join(' ')}. Grabs go through blocks and counters; counters catch everything else, but a whiffed counter is punishable.</div>
      <div class="tip"><b>Reactions</b> — Soaked + Lightning = <b>Conduct</b> · Chilled + Fire = <b>Thaw</b> · Burn + Wind = <b>Flare</b> · Cracked + Earth = <b>Shatter</b></div>
      <div class="tip"><b>Trackpad?</b> Set Camera to <b>LOCK-ON</b> in Settings and use <kbd>E</kbd> for M1.</div>`;
    s.appendChild(tips);
    const foot = h('div', 'screen-foot');
    foot.appendChild(this.button('BACK', () => this.show(this.returnTo), 'back'));
    s.appendChild(foot);
  }

  /** Controls screen on phones: what each on-screen button does. */
  private buildTouchControls(s: HTMLDivElement): void {
    const rows: [string, string][] = [
      [touchGlyph('lstick'), 'Move. Push it all the way forward to sprint'],
      [touchGlyph('Swipe'), 'Turn the camera (right side of the screen, when no enemy is locked)'],
      [touchGlyph('square'), 'Tap for the 4-hit combo, or hold to keep hitting'],
      [touchGlyph('triangle'), 'Heavy: guard-breaking launcher · in the air: Hammer Spike'],
      [touchGlyph('cross'), 'Jump, twice for a double jump · hold on the 4th hit: uppercut · hold to fly up as Orion'],
      [touchGlyph('circle'), 'Dash in the stick direction · while you are being comboed: Evasive'],
      [touchGlyph('l1'), 'Hold to block hits from the front'],
      [touchGlyph('r1'), 'Grab: an unblockable throw'],
      [touchGlyph('1') + touchGlyph('2') + touchGlyph('3') + touchGlyph('4'), 'Abilities. A gold one is ready to chain into its combo version'],
      [touchGlyph('r2'), 'Awaken when the meter is full · Ultimate while awakened'],
      [touchGlyph('r3'), 'Lock onto an enemy, or switch to the next one'],
      [touchGlyph('circle') + ' ▸ ' + touchGlyph('triangle'), 'Rising Knee: a launcher straight out of a dash'],
      [touchGlyph('circle') + ' ▸ ' + touchGlyph('square'), 'In the air: Dive Kick'],
      [touchGlyph('cross'), 'Right after a launch: Sky Chase · at the dome wall: Wall Kick'],
    ];
    const t = h('div', 'controls-grid touch-grid');
    t.innerHTML = rows.map(([k, v]) => `<div class="ck">${k}</div><div class="cv">${v}</div>`).join('');
    s.appendChild(t);
    const foot = h('div', 'screen-foot');
    foot.appendChild(this.button('BACK', () => this.show(this.returnTo), 'back'));
    s.appendChild(foot);
  }

  private buildPause(): void {
    const s = this.screens.pause;
    s.appendChild(h('div', 'screen-title', 'PAUSED'));
    const col = h('div', 'title-buttons');
    col.append(
      this.button('RESUME', () => this.app.resume(), 'primary'),
      this.button('SETTINGS', () => {
        this.returnTo = 'pause';
        this.show('settings');
      }),
      this.button('CONTROLS', () => {
        this.returnTo = 'pause';
        this.show('controls');
      }),
      this.button('COMBO LIST', () => this.openComboList(this.app.match?.player?.def.id, 'pause')),
      ...(touch.enabled ? [] : [this.button('PHOTO MODE', () => this.app.enterPhoto())]),
      this.button('RESTART MATCH', () => this.app.restart()),
      this.button('QUIT TO MENU', () => this.app.quitToMenu()),
      this.button('QUIT GAME', () => {
        settings.saveNow();
        native.quit();
      }, 'back'),
    );
    s.appendChild(col);
  }

  showResults(r: MatchResult, reward: Reward | null = null): void {
    const s = this.screens.results;
    s.innerHTML = '';
    const A = r.arcade;
    const S = r.survival;
    s.appendChild(h('div', `screen-title ${r.playerWon ? 'win' : 'lose'}`, A?.final ? 'ARCADE CLEAR!' : r.title));
    const sub = h('div', 'results-sub', r.subtitle);
    if (r.mode !== 'couch' && r.mode !== 'training') sub.innerHTML += ` <span class="res-title">${progress.titleName().toUpperCase()}</span>`;
    s.appendChild(sub);
    const body = h('div', 'results-body');
    s.appendChild(body);
    const main = h('div', 'results-main');
    body.appendChild(main);
    if (A) {
      const panel = h('div', 'res-panel arcade');
      const rows = A.breakdown.map(([k, v]) => `<div class="row"><span>${k}</span><b>${v >= 0 ? '+' : ''}${v.toLocaleString()}</b></div>`).join('');
      panel.innerHTML = A.won
        ? `<div class="res-h">FIGHT SCORE <b>${A.score.toLocaleString()}</b></div>${rows}<div class="row total"><span>Run total${A.continues ? ` (${A.continues} continue${A.continues > 1 ? 's' : ''})` : ''}</span><b>${(A.total ?? 0).toLocaleString()}</b></div>`
        : `<div class="res-h">KNOCKED OUT</div><div class="row"><span>Run total so far</span><b>${(A.total ?? 0).toLocaleString()}</b></div><div class="row"><span>Continue to retry this fight. Each continue lowers your final rank.</span></div>`;
      if (A.final && A.rank) {
        const rk = h('div', `res-rank r${A.rank}`, `<small>RANK</small><b>${A.rank}</b>`);
        panel.prepend(rk);
      }
      main.appendChild(panel);
    } else if (S) {
      const best = progress.p.survivalBest;
      const panel = h('div', 'res-panel survival');
      const mins = Math.floor(S.time / 60);
      const secs = String(Math.floor(S.time % 60)).padStart(2, '0');
      panel.innerHTML = `<div class="res-big"><small>WAVES CLEARED</small><b>${S.cleared}</b>${S.cleared >= best && S.cleared > 0 ? '<em>NEW BEST!</em>' : `<em>Best: ${best}</em>`}</div>
        <div class="row"><span>Reached wave</span><b>${S.wave}</b></div><div class="row"><span>KOs</span><b>${S.kos}</b></div><div class="row"><span>Time</span><b>${mins}:${secs}</b></div>`;
      main.appendChild(panel);
    }
    if (!S) {
      const table = h('table', 'results-table');
      table.innerHTML =
        `<tr><th></th><th>Fighter</th><th>KOs</th><th>Deaths</th><th>Damage</th><th>Reactions</th><th>Counters</th><th>Best Combo</th></tr>` +
        r.rows
          .map(
            (row) => `<tr class="${row.isPlayer ? 'me' : ''} ${row.winner ? 'winner' : ''}">
          <td>${row.winner ? '🏆' : ''}</td>
          <td class="fighter">${row.team !== undefined && row.team >= 0 ? `<i class="team-dot" style="background:${hexToCss(TEAM_COLORS[row.team])}"></i>` : ''}<img src="${elementIcon(row.char.element, 40)}"/><b style="color:${hexToCss(row.char.color)}">${row.name}</b><small>${row.char.name}</small></td>
          <td>${row.kos}</td><td>${row.deaths}</td><td>${row.damage}</td><td>${row.reactions}</td><td>${row.counters}</td><td>${row.maxCombo}</td></tr>`,
          )
          .join('');
      main.appendChild(table);
    }
    if (reward && reward.xp > 0) body.appendChild(this.rewardPanel(reward));

    const foot = h('div', 'screen-foot');
    const charSelect = (mode: ModeId) =>
      this.button('CHARACTER SELECT', () => {
        this.app.quitToMenu();
        this.couchStep = 0;
        this.mode = mode;
        if (mode === 'couch') this.selectedChar = this.couchChars[0];
        this.show('chars');
      });
    if (A) {
      if (A.final) {
        const run = this.app.arcade;
        foot.append(this.button('MAIN MENU', () => this.app.quitToMenu(), 'back'), charSelect('arcade'), this.button('PLAY AGAIN', () => run && this.app.startArcade(run.char, run.base), 'primary'));
      } else if (A.won) {
        foot.append(this.button('GIVE UP', () => this.app.quitToMenu(), 'back'), this.button('NEXT FIGHT ▸', () => this.app.nextArcade(), 'primary big'));
      } else {
        foot.append(this.button('GIVE UP', () => this.app.quitToMenu(), 'back'), this.button('CONTINUE', () => this.app.continueArcade(), 'primary big'));
      }
    } else {
      foot.append(this.button('MAIN MENU', () => this.app.quitToMenu(), 'back'), charSelect(r.mode === 'survival' ? 'survival' : this.mode), this.button(S ? 'TRY AGAIN' : 'REMATCH', () => this.app.restart(), 'primary'));
    }
    s.appendChild(foot);
    this.show('results');
  }

  /** XP earned (line by line), the level bar filling up, new achievements and unlocks. */
  private rewardPanel(rw: Reward): HTMLElement {
    const box = h('div', 'res-reward');
    const lines = rw.lines.map(([k, v]) => `<div class="row${k.startsWith('★') ? ' ach' : ''}"><span>${k}</span><b>+${v}</b></div>`).join('');
    box.innerHTML = `<div class="res-h">+${rw.xp} XP</div><div class="xp-lines">${lines}</div>
      <div class="xp-wrap"><div class="lvl"><small>LV</small><b>${rw.before.level}</b></div><div class="xp-bar"><div class="xp-fill"></div></div><div class="xp-num"></div></div>
      <div class="lvl-up hidden">LEVEL UP!</div>`;
    const fill = box.querySelector<HTMLElement>('.xp-fill')!;
    const lvl = box.querySelector<HTMLElement>('.lvl b')!;
    const num = box.querySelector<HTMLElement>('.xp-num')!;
    const up = box.querySelector<HTMLElement>('.lvl-up')!;
    fill.style.width = `${(rw.before.into / rw.before.need) * 100}%`;
    num.textContent = `${rw.before.into} / ${rw.before.need}`;
    const finish = () => {
      fill.style.width = `${(rw.after.into / rw.after.need) * 100}%`;
      num.textContent = `${rw.after.into} / ${rw.after.need}`;
    };
    window.setTimeout(() => {
      if (rw.after.level > rw.before.level) {
        fill.style.width = '100%';
        window.setTimeout(() => {
          lvl.textContent = String(rw.after.level);
          fill.style.transition = 'none';
          fill.style.width = '0%';
          void fill.offsetWidth;
          fill.style.transition = '';
          up.classList.remove('hidden');
          up.textContent = `LEVEL UP! → ${rw.after.level}`;
          this.app.audio.play('awaken', { vol: 0.5 });
          window.setTimeout(finish, 60);
        }, 750);
      } else finish();
    }, 350);
    if (rw.shards > 0) box.appendChild(h('div', 'res-shards', `◆ +${rw.shards} Shards <em>(${progress.p.shards} total)</em>`));
    if (rw.achievements.length || rw.unlocks.length || rw.challenges.length) {
      const list = h('div', 'res-unlocks');
      list.innerHTML =
        rw.challenges.map((c) => `<div class="unlock-card daily"><i>☀</i><b>Daily: ${c.text} <em>◆ +${c.shards}</em></b></div>`).join('') +
        rw.achievements.map((a) => `<div class="ach-card"><i>★</i><div><b>${a.name}</b><span>${a.desc}</span></div></div>`).join('') +
        rw.unlocks.map((u) => `<div class="unlock-card"><i>🔓</i><b>${u}</b></div>`).join('');
      box.appendChild(list);
    }
    return box;
  }
}
