import { ROSTER, getChar } from '../characters/registry';
import { settings, type Quality, type CameraMode } from '../core/settings';
import { native } from '../core/native';
import { elementIcon, TYPE_COLORS } from './icons';
import { abilityIcon } from './abilityIcons';
import { CharacterPreview } from './preview';
import { hexToCss } from '../core/math';
import { ELEMENT_COLORS } from '../render/vfx';
import { MODES, type Difficulty } from '../config/characters';
import type { App } from '../core/app';
import type { CharId, MoveDef } from '../combat/types';
import type { MatchConfig, MatchResult, ModeId } from '../game/match';
import type { CharacterDef } from '../characters/types';
import { COUCH_INPUTS, connectedPads, type InputKind } from '../core/sources';

type ScreenId = 'title' | 'modes' | 'chars' | 'settings' | 'controls' | 'pause' | 'results';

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

  constructor(
    private app: App,
    parent: HTMLElement,
  ) {
    this.root = h('div', 'menus');
    parent.appendChild(this.root);
    for (const id of ['title', 'modes', 'chars', 'settings', 'controls', 'pause', 'results'] as ScreenId[]) {
      const s = h('div', `screen screen-${id} hidden`);
      this.root.appendChild(s);
      this.screens[id] = s;
    }
    this.buildTitle();
    this.buildModes();
    this.buildChars();
    this.buildSettings();
    this.buildControls();
    this.buildPause();
  }

  private sfx(name: 'uiClick' | 'uiHover' | 'uiBack'): void {
    this.app.audio.play(name, { vol: name === 'uiHover' ? 0.5 : 0.8 });
  }

  private button(label: string, onClick: () => void, cls = ''): HTMLButtonElement {
    const b = h('button', `btn ${cls}`, label);
    b.addEventListener('mouseenter', () => this.sfx('uiHover'));
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      this.app.audio.unlock();
      this.sfx(cls.includes('back') ? 'uiBack' : 'uiClick');
      onClick();
    });
    return b;
  }

  show(id: ScreenId): void {
    for (const [k, s] of Object.entries(this.screens)) s.classList.toggle('hidden', k !== id);
    this.current = id;
    this.root.classList.remove('hidden');
    this.root.classList.toggle('dim', id !== 'title');
    if (id === 'chars') {
      this.preview.start();
      this.refreshCharHeader();
      this.selectChar(this.selectedChar);
    } else this.preview.stop();
    if (id === 'modes') this.refreshPads();
    if (id === 'settings') this.refreshSettings();
  }

  hideAll(): void {
    for (const s of Object.values(this.screens)) s.classList.add('hidden');
    this.current = null;
    this.root.classList.add('hidden');
    this.preview.stop();
  }

  // ------------------------------------------------------------------------
  private buildTitle(): void {
    const s = this.screens.title;
    const logo = h('div', 'logo');
    logo.innerHTML = `<div class="logo-orbs">${ELEMENTS.map((e) => `<img src="${elementIcon(e, 96)}"/>`).join('')}</div>
      <div class="logo-top">ELEMENTAL</div><div class="logo-main">BRAWL</div>
      <div class="logo-sub">A physics-driven elemental arena fighter</div>`;
    s.appendChild(logo);
    const col = h('div', 'title-buttons');
    col.append(
      this.button('PLAY', () => this.show('modes'), 'primary'),
      this.button('TRAINING ROOM', () => {
        this.mode = 'training';
        this.show('chars');
      }),
      this.button('SETTINGS', () => {
        this.returnTo = 'title';
        this.show('settings');
      }),
      this.button('CONTROLS', () => {
        this.returnTo = 'title';
        this.show('controls');
      }),
      this.button('QUIT', () => {
        settings.saveNow();
        native.quit();
      }, 'back'),
    );
    s.appendChild(col);
    s.appendChild(h('div', 'title-foot', 'v1.2 · Click to enable sound · F11 / ⌃⌘F fullscreen'));
  }

  private buildModes(): void {
    const s = this.screens.modes;
    s.appendChild(h('div', 'screen-title', 'SELECT MODE'));
    const diff = h('div', 'diff-row');
    diff.appendChild(h('span', 'label', 'BOT DIFFICULTY'));
    const diffs: Difficulty[] = ['easy', 'medium', 'hard'];
    const diffBtns = diffs.map((d) => {
      const b = this.button(d.toUpperCase(), () => {
        this.difficulty = d;
        diffBtns.forEach((x, i) => x.classList.toggle('on', diffs[i] === d));
      }, 'seg');
      b.classList.toggle('on', d === this.difficulty);
      return b;
    });
    diff.append(...diffBtns);
    s.appendChild(diff);
    const cards = h('div', 'mode-cards');
    const card = (id: ModeId, title: string, desc: string, extra?: HTMLElement) => {
      const c = h('div', 'mode-card');
      c.innerHTML = `<div class="mc-title">${title}</div><div class="mc-desc">${desc}</div>`;
      if (extra) c.appendChild(extra);
      const go = this.button('SELECT', () => {
        this.mode = id;
        if (id === 'couch') {
          this.couchStep = 0;
          this.selectedChar = this.couchChars[0];
        }
        this.show('chars');
      }, 'primary small');
      c.appendChild(go);
      c.addEventListener('mouseenter', () => this.sfx('uiHover'));
      cards.appendChild(c);
    };
    const botRow = h('div', 'bot-row');
    const botLabel = h('span', '', `BOTS: <b>${this.bots}</b>`);
    const slider = h('input') as HTMLInputElement;
    slider.type = 'range';
    slider.min = '1';
    slider.max = String(MODES.ffa.maxBots);
    slider.value = String(this.bots);
    slider.addEventListener('input', () => {
      this.bots = Number(slider.value);
      botLabel.innerHTML = `BOTS: <b>${this.bots}</b>`;
    });
    botRow.append(botLabel, slider);
    card('ffa', 'FREE-FOR-ALL', `You vs up to 7 bots. First to <b>${MODES.ffa.koTarget} KOs</b> wins. Slam rivals into the dome!`, botRow);
    card('duel', '1v1 DUEL', 'Face a single bot. <b>Best of 3</b> rounds, one life per round.');
    card('training', 'TRAINING ROOM', 'Infinite-health dummy with idle / block / attack behaviors, combo damage and frame data.');
    card('couch', 'LOCAL 1v1', 'Two players, one screen split in half. <b>Best of 3</b>. Share the keyboard or plug in gamepads.', this.couchSetup());
    s.appendChild(cards);
    const foot = h('div', 'screen-foot');
    foot.appendChild(this.button('BACK', () => this.show('title'), 'back'));
    s.appendChild(foot);
  }

  private couchSetup(): HTMLDivElement {
    const box = h('div', 'couch-setup');
    ([0, 1] as const).forEach((i) => {
      const row = h('label', `couch-row p${i + 1}`);
      row.appendChild(h('span', 'ptag', `P${i + 1}`));
      const sel = h('select') as HTMLSelectElement;
      for (const o of COUCH_INPUTS) {
        const opt = h('option') as HTMLOptionElement;
        opt.value = o.kind;
        opt.textContent = o.label;
        sel.appendChild(opt);
      }
      sel.value = this.couchInputs[i];
      sel.addEventListener('change', () => {
        this.couchInputs[i] = sel.value as InputKind;
        this.sfx('uiClick');
      });
      sel.addEventListener('click', (e) => e.stopPropagation());
      row.appendChild(sel);
      box.appendChild(row);
    });
    this.padStatusEl = h('div', 'pad-status');
    box.appendChild(this.padStatusEl);
    window.addEventListener('gamepadconnected', () => this.refreshPads());
    window.addEventListener('gamepaddisconnected', () => this.refreshPads());
    return box;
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
    this.charTitleEl.textContent = couch ? `PLAYER ${this.couchStep + 1}: CHOOSE YOUR FIGHTER` : 'CHOOSE YOUR FIGHTER';
    this.charTitleEl.classList.toggle('p1', couch && this.couchStep === 0);
    this.charTitleEl.classList.toggle('p2', couch && this.couchStep === 1);
    this.fightBtn.textContent = couch && this.couchStep === 0 ? 'NEXT: P2 ▸' : 'FIGHT!';
  }

  private buildChars(): void {
    const s = this.screens.chars;
    this.charTitleEl = h('div', 'screen-title', 'CHOOSE YOUR FIGHTER');
    s.appendChild(this.charTitleEl);
    const layout = h('div', 'char-layout');
    const grid = h('div', 'char-grid');
    for (const c of ROSTER) {
      const card = h('div', 'char-card');
      card.style.setProperty('--c', hexToCss(c.color));
      card.innerHTML = `<img src="${elementIcon(c.element, 96)}"/><div class="cc-name">${c.name.split(' ')[0].toUpperCase()}</div><div class="cc-style">${c.playstyle}</div>${c.overpowered ? '<div class="cc-op">OP</div>' : ''}`;
      if (c.overpowered) card.classList.add('op');
      card.addEventListener('mouseenter', () => this.sfx('uiHover'));
      card.addEventListener('click', () => {
        this.app.audio.unlock();
        this.sfx('uiClick');
        this.selectChar(c.id);
      });
      this.cardEls.set(c.id, card);
      grid.appendChild(card);
    }
    const mid = h('div', 'char-mid');
    mid.appendChild(this.preview.canvas);
    this.nameEl = h('div', 'char-name');
    mid.appendChild(this.nameEl);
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
        this.show(this.mode === 'training' ? 'title' : 'modes');
      }, 'back'),
    );
    this.fightBtn = this.button('FIGHT!', () => {
      if (this.mode === 'couch' && this.couchStep === 0) {
        this.couchChars[0] = this.selectedChar;
        this.couchStep = 1;
        this.selectedChar = this.couchChars[1];
        this.show('chars');
        return;
      }
      if (this.mode === 'couch') this.couchChars[1] = this.selectedChar;
      this.app.startMatch(this.matchConfig());
    }, 'primary big');
    foot.appendChild(this.fightBtn);
    s.appendChild(foot);
  }

  matchConfig(): MatchConfig {
    if (this.mode === 'couch') {
      return { mode: 'couch', playerChar: this.couchChars[0], opponentChar: this.couchChars[1], botCount: 0, difficulty: this.difficulty, koTarget: MODES.ffa.koTarget, inputs: [...this.couchInputs] };
    }
    return { mode: this.mode, playerChar: this.selectedChar, botCount: this.mode === 'ffa' ? this.bots : 1, difficulty: this.difficulty, koTarget: MODES.ffa.koTarget };
  }

  private selectChar(id: CharId): void {
    this.selectedChar = id;
    const c = getChar(id);
    for (const [k, el] of this.cardEls) el.classList.toggle('on', k === id);
    this.preview.setCharacter(c);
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
    return `<div class="blurb">${c.blurb}</div>
      <div class="ratings">${bar('Power', r.power)}${bar('Speed', r.speed)}${bar('Range', r.range)}${bar('Defense', r.defense)}${bar('Difficulty', r.difficulty)}</div>
      <div class="skills">
        ${c.skills.map((s, i) => skill(String(i + 1), s.name, s.type, s.desc, abilityIcon(c, `skill${i + 1}` as 'skill1', 64), extra(s))).join('')}
        <div class="skill awaken"><img src="${abilityIcon(c, 'awaken', 64)}"/><div><div class="sk-head"><kbd>G</kbd> <b>${c.awakening.name}</b> <span class="tag" style="background:#ffe066;color:#222">AWAKENING</span></div>
        <div class="sk-desc">${c.awakening.desc}</div></div></div>
        <div class="skill awaken"><img src="${abilityIcon(c, 'ultimate', 64)}"/><div><div class="sk-head"><kbd>G</kbd> <b>${c.ultimate.name}</b> <span class="tag" style="background:#ff8a3a;color:#222">ULTIMATE</span></div>
        <div class="sk-desc">${c.ultimate.desc} (press G again while awakened)</div></div></div>
      </div>`;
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
    const slider = (label: string, key: 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'sensitivity' | 'screenShake', min: number, max: number, step: number, fmt: (v: number) => string) => {
      const row = h('div', 'set-row');
      row.appendChild(h('span', 'set-label', label));
      const inp = h('input') as HTMLInputElement;
      inp.type = 'range';
      inp.min = String(min);
      inp.max = String(max);
      inp.step = String(step);
      inp.value = String(d[key]);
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
    seg<Quality>('Quality (particles / shadows)', [['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH']], () => settings.get('quality'), (v) => settings.set('quality', v));
    slider('Mouse Sensitivity', 'sensitivity', 0.2, 3, 0.05, (v) => v.toFixed(2));
    seg<'on' | 'off'>('Invert Mouse Y', [['off', 'OFF'], ['on', 'ON']], () => (settings.get('invertY') ? 'on' : 'off'), (v) => settings.set('invertY', v === 'on'));
    seg<CameraMode>('Camera', [['free', 'FREE (MOUSE)'], ['lockon', 'LOCK-ON (TRACKPAD)']], () => settings.get('cameraMode'), (v) => settings.set('cameraMode', v));
    slider('Screen Shake', 'screenShake', 0, 1, 0.05, pct);
    seg<'on' | 'off'>('Fullscreen', [['off', 'WINDOWED'], ['on', 'FULLSCREEN']], () => (settings.get('fullscreen') ? 'on' : 'off'), (v) => {
      settings.set('fullscreen', v === 'on');
      native.setFullscreen(v === 'on');
    });
    seg<'on' | 'off'>('Bloom (glowing abilities)', [['on', 'ON'], ['off', 'OFF']], () => (settings.get('bloom') ? 'on' : 'off'), (v) => settings.set('bloom', v === 'on'));
    seg<'on' | 'off'>('Show FPS', [['off', 'OFF'], ['on', 'ON']], () => (settings.get('showFps') ? 'on' : 'off'), (v) => settings.set('showFps', v === 'on'));
  }

  private buildControls(): void {
    const s = this.screens.controls;
    s.appendChild(h('div', 'screen-title', 'CONTROLS'));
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
      ['G', 'Awaken (meter full) · Ultimate (while awakened)'],
      ['Mouse', 'Camera'],
      ['Middle Click / Tab', 'Lock-on toggle / cycle target'],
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
      ${crow('Jump / fly up', 'Space', 'K', 'A')}
      ${crow('M1', 'E', 'J', 'X')}
      ${crow('Block', 'F', ';', 'LT')}
      ${crow('Dash / Evasive', 'Q', 'L', 'B')}
      ${crow('Skills 1-4', '1 2 3 4', 'U I O P', 'LB RB RT R3')}
      ${crow('Heavy', 'R', 'H', 'Y')}
      ${crow('Grab', 'T', "'", 'D-pad left')}
      ${crow('Awaken / Ultimate', 'G', 'Y', 'D-pad up')}
      ${crow('Sprint', 'L-Shift', 'M', 'L3')}
      ${crow('Fly down', 'C', 'N', 'D-pad down')}
      ${crow('Pause', 'Esc', 'Esc', 'Start')}</table>`;
    const crow2 = h('div', 'controls-row');
    crow2.append(t, couch);
    s.appendChild(crow2);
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
      this.button('RESTART MATCH', () => this.app.restart()),
      this.button('QUIT TO MENU', () => this.app.quitToMenu()),
      this.button('QUIT GAME', () => {
        settings.saveNow();
        native.quit();
      }, 'back'),
    );
    s.appendChild(col);
  }

  showResults(r: MatchResult): void {
    const s = this.screens.results;
    s.innerHTML = '';
    s.appendChild(h('div', `screen-title ${r.playerWon ? 'win' : 'lose'}`, r.title));
    s.appendChild(h('div', 'results-sub', r.subtitle));
    const table = h('table', 'results-table');
    table.innerHTML =
      `<tr><th></th><th>Fighter</th><th>KOs</th><th>Deaths</th><th>Damage</th><th>Reactions</th><th>Counters</th><th>Best Combo</th></tr>` +
      r.rows
        .map(
          (row) => `<tr class="${row.isPlayer ? 'me' : ''} ${row.winner ? 'winner' : ''}">
          <td>${row.winner ? '🏆' : ''}</td>
          <td class="fighter"><img src="${elementIcon(row.char.element, 40)}"/><b style="color:${hexToCss(row.char.color)}">${row.name}</b><small>${row.char.name}</small></td>
          <td>${row.kos}</td><td>${row.deaths}</td><td>${row.damage}</td><td>${row.reactions}</td><td>${row.counters}</td><td>${row.maxCombo}</td></tr>`,
        )
        .join('');
    s.appendChild(table);
    const foot = h('div', 'screen-foot');
    foot.append(
      this.button('MAIN MENU', () => this.app.quitToMenu(), 'back'),
      this.button('CHARACTER SELECT', () => {
        this.app.quitToMenu();
        this.couchStep = 0;
        if (this.mode === 'couch') this.selectedChar = this.couchChars[0];
        this.show('chars');
      }),
      this.button('REMATCH', () => this.app.restart(), 'primary'),
    );
    s.appendChild(foot);
    this.show('results');
  }
}
