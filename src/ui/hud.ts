import * as THREE from 'three';
import { setAccent } from './theme';
import { TRIALS } from '../game/trials';
import { elementIcon, statusIcon, buffIcon, STATUS_INFO, TYPE_COLORS } from './icons';
import { BUFFS } from '../game/items';
import { abilityIcon, comboIcon, heavyVariantIcon } from './abilityIcons';
import { hexToCss, clamp } from '../core/math';
import { settings } from '../core/settings';
import { touch } from '../core/touch';
import { viewport } from '../core/viewport';
import { GLOBAL as G } from '../config/characters';
import { ELEMENT_COLORS } from '../render/vfx';
import type { Match, HudView } from '../game/match';
import type { Fighter } from '../combat/fighter';
import type { StatusId } from '../combat/types';
import type { KeyLabels } from '../core/sources';
import { TrainingMode } from '../game/modes';
import { portrait } from './portraits';
import type { CharacterDef } from '../characters/types';

interface Floater {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  vy: number;
  life: number;
  max: number;
  active: boolean;
  view: number;
}

export interface AbilitySlot {
  root: HTMLDivElement;
  cd: HTMLDivElement;
  txt: HTMLSpanElement;
  slot: string;
  img: HTMLImageElement;
  label: HTMLSpanElement;
  name: string;
  icon: string;
}

interface Plate {
  el: HTMLDivElement;
  fill: HTMLDivElement;
  lag: HTMLDivElement;
  st: HTMLDivElement;
  lastStatus: string;
  lag01: number;
  fighter: number;
}

const _v = new THREE.Vector3();
const FLOATERS_PER_VIEW = 48;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
}

/** Set innerHTML only when it changed (keeps per-frame HUD updates cheap). */
function setHtml(e: HTMLElement, html: string): void {
  if (e.dataset.html !== html) {
    e.dataset.html = html;
    e.innerHTML = html;
  }
}

type Projector = (p: THREE.Vector3) => { x: number; y: number; visible: boolean };

/** One local player's panel, ability bar, reticle and messages (one per split-screen view). */
class LocalHud {
  readonly root: HTMLDivElement;
  private vignette: HTMLDivElement;
  private crosshair: HTMLDivElement;
  private reticle: HTMLDivElement;
  private playerPanel: HTMLDivElement;
  private skillBar: HTMLDivElement;
  private comboEl: HTMLDivElement;
  private centerMsg: HTMLDivElement;
  private refs: Record<string, HTMLElement> = {};
  private slots: AbilitySlot[] = [];
  private hpLag = 1;
  private lastStatusKey = '';
  fighter: Fighter | null = null;
  keys: KeyLabels | null = null;

  constructor(parent: HTMLElement, readonly index: number) {
    this.root = el('div', `hud-local v${index}`, parent);
    this.vignette = el('div', 'hud-vignette', this.root);
    this.crosshair = el('div', 'hud-crosshair', this.root);
    this.reticle = el('div', 'hud-reticle hidden', this.root);
    this.playerPanel = el('div', 'hud-player', this.root);
    this.skillBar = el('div', 'hud-skills', this.root);
    this.comboEl = el('div', 'hud-combo', this.root);
    this.centerMsg = el('div', 'hud-center', this.root);
  }

  /** Live ability slots (icon, cooldown, ready state) for the on-screen touch buttons. */
  get abilitySlots(): readonly AbilitySlot[] {
    return this.slots;
  }

  reset(): void {
    this.fighter = null;
    this.keys = null;
    this.playerPanel.innerHTML = '';
    this.skillBar.innerHTML = '';
    this.comboEl.innerHTML = '';
    this.centerMsg.textContent = '';
    this.slots = [];
    this.hpLag = 1;
    this.lastStatusKey = '';
  }

  build(p: Fighter, keys: KeyLabels, tag: string | null): void {
    this.fighter = p;
    this.keys = keys;
    const d = p.def;
    const ec = ELEMENT_COLORS[d.element];
    this.playerPanel.innerHTML = '';
    this.playerPanel.style.setProperty('--el', hexToCss(ec.main));
    this.playerPanel.style.setProperty('--el-light', hexToCss(ec.light));
    if (this.index === 0) setAccent(d.element);
    const port = el('div', 'hp-portrait', this.playerPanel);
    el('img', '', port).src = elementIcon(d.element, 128);
    if (tag) el('div', `hp-tag p${this.index + 1}`, port, tag);
    const main = el('div', 'hp-main', this.playerPanel);
    el('div', 'hp-name', main, `${d.name.toUpperCase()} <span>${d.title.toUpperCase()}</span>`);
    const hp = el('div', 'bar health', main);
    this.refs.hpLag = el('div', 'lag', hp);
    this.refs.hpFill = el('div', 'fill', hp);
    this.refs.hpVal = el('span', 'val', hp);
    const guard = el('div', 'bar guard', main);
    this.refs.guardFill = el('div', 'fill', guard);
    // Unique resource meter (bar or charge pips).
    const R = d.resource;
    if (R) {
      const res = el('div', `bar res${R.pips ? ' pipbar' : ''}`, main);
      res.style.setProperty('--res', hexToCss(R.color));
      this.refs.resBar = res;
      this.refs.resFill = el('div', 'fill', res);
      if (R.pips) {
        const pipRow = el('div', 'rpips', res);
        for (let i = 0; i < R.pips; i++) el('i', '', pipRow);
        this.refs.resPips = pipRow;
      }
      this.refs.resLabel = el('span', 'label', res, R.name.toUpperCase());
    }
    const meter = el('div', 'bar meter', main);
    this.refs.meterFill = el('div', 'fill', meter);
    this.refs.meterLabel = el('span', 'label', meter, 'AWAKENING');
    this.refs.statuses = el('div', 'statuses', main);

    this.skillBar.innerHTML = '';
    const top = el('div', 'skill-top', this.skillBar);
    this.refs.pips = el('div', 'm1pips', top, `<i></i><i></i><i></i><i></i><b>M1${keys.m1 !== 'LMB' ? ` · ${keys.m1}` : ''}</b>`);
    const row = el('div', 'slots', this.skillBar);
    const mk = (slot: string, key: string, name: string, img: string, typeColor: string, cls = '', parent: HTMLElement = row) => {
      const s = el('div', `slot${cls ? ` ${cls}` : ''}`, parent);
      s.style.setProperty('--type', typeColor);
      const im = el('img', '', s);
      im.src = img;
      const cd = el('div', 'cd', s);
      el('span', `key${key.includes('<') ? ' glyphs' : key.length > 1 ? ' long' : ''}`, s, key);
      const txt = el('span', 'cdtext', s);
      const label = el('span', 'sname', s, name);
      this.slots.push({ root: s, cd, txt, slot, img: im, label, name, icon: img });
    };
    // Core moves every character shares, in a compact row above the skills.
    const core = el('div', 'slot-core', top);
    mk('dash', keys.dash, 'Dash', abilityIcon(d, 'dash'), '#ffffff', 'mini', core);
    if (d.heavy) mk('heavy', keys.heavy, 'Heavy', abilityIcon(d, 'heavy'), TYPE_COLORS[d.heavy.type], 'mini', core);
    if (d.grab) mk('grab', keys.grab, 'Grab', abilityIcon(d, 'grab'), TYPE_COLORS.GRAB, 'mini', core);
    mk('recover', keys.dash, 'Evasive', abilityIcon(d, 'evasive'), hexToCss(ec.light), 'mini', core);
    d.skills.forEach((s, i) => mk(`skill${i + 1}`, keys[`skill${i + 1}` as 'skill1'], s.name, abilityIcon(d, `skill${i + 1}` as 'skill1'), TYPE_COLORS[s.type]));
    mk('awaken', keys.awaken, 'Awaken', abilityIcon(d, 'awaken'), hexToCss(ec.light), 'wide');
  }

  update(dt: number, m: Match, lock: Fighter | null, project: Projector): void {
    const p = this.fighter;
    const keys = this.keys;
    if (!p || !keys) return;
    // Health
    const hp = clamp(p.health / p.maxHealth, 0, 1);
    this.hpLag = Math.max(hp, this.hpLag - dt * 0.35);
    (this.refs.hpFill as HTMLElement).style.width = `${hp * 100}%`;
    (this.refs.hpLag as HTMLElement).style.width = `${this.hpLag * 100}%`;
    this.refs.hpVal.textContent = String(Math.ceil(Math.max(0, p.health)));
    this.playerPanel.classList.toggle('low', hp < 0.3);
    (this.refs.guardFill as HTMLElement).style.width = `${(p.guard / G.block.guardMax) * 100}%`;
    // Meter / awakening
    const mf = this.refs.meterFill as HTMLElement;
    const ml = this.refs.meterLabel;
    if (p.awakened) {
      mf.style.width = `${(p.awakenTime / G.awakening.duration) * 100}%`;
      setHtml(ml, `${p.def.awakening.name.toUpperCase()} ${Math.ceil(p.awakenTime)}s${p.ultimateUsed ? '' : ` · ${keys.awaken}: ULTIMATE`}`);
      this.playerPanel.classList.add('awakened');
      this.playerPanel.classList.remove('ready');
    } else {
      mf.style.width = `${p.meter}%`;
      setHtml(ml, p.meter >= 100 ? `PRESS ${keys.awaken} TO AWAKEN` : `AWAKENING ${Math.floor(p.meter)}%`);
      this.playerPanel.classList.toggle('ready', p.meter >= 100);
      this.playerPanel.classList.remove('awakened');
    }
    // Resource meter
    const R = p.def.resource;
    if (R && this.refs.resBar) {
      const frac = clamp(p.resFrac, 0, 1);
      const col = R.barColor?.(p) ?? R.color;
      this.refs.resBar.style.setProperty('--res', hexToCss(col));
      (this.refs.resFill as HTMLElement).style.width = `${frac * 100}%`;
      if (this.refs.resPips) {
        const per = R.max / (R.pips ?? 1);
        this.refs.resPips.querySelectorAll('i').forEach((pip, i) => pip.classList.toggle('on', p.res + 1e-6 >= per * (i + 1)));
      }
      setHtml(this.refs.resLabel, (R.label?.(p) ?? `${R.name} ${Math.floor(p.res)}`).toUpperCase());
      this.refs.resBar.classList.toggle('full', frac >= 0.999);
    }
    // Status icons (with stack counts)
    const key = [...p.statuses.entries()].map(([id, s]) => `${id}${s.stacks ?? 1}`).join(',') + '|' + [...p.buffs.entries()].map(([id, t]) => `${id}${Math.ceil(t)}`).join(',');
    if (key !== this.lastStatusKey) {
      this.lastStatusKey = key;
      this.refs.statuses.innerHTML =
        [...p.statuses.entries()]
          .map(([id, s]) => `<span class="st"><img title="${STATUS_INFO[id].label}" src="${statusIcon(id, 40)}"/>${(s.stacks ?? 1) > 1 ? `<b>${s.stacks}</b>` : ''}</span>`)
          .join('') +
        [...p.buffs.entries()].map(([id, t]) => `<span class="st buff"><img title="${BUFFS[id].name}: ${BUFFS[id].desc}" src="${buffIcon(id, 40)}"/><b>${Math.ceil(t)}</b></span>`).join('');
    }
    // M1 pips
    const pips = this.refs.pips.querySelectorAll('i');
    pips.forEach((pip, i) => pip.classList.toggle('on', i < p.m1Index || (p.move?.def.isM1 && i <= (p.move.def.m1Index ?? 0))));
    this.refs.pips.classList.toggle('cooling', p.m1Cooldown > 0);
    // Skill slots
    for (const s of this.slots) {
      let rem = 0;
      let max = 1;
      let ready = true;
      if (s.slot === 'awaken') {
        ready = (!p.awakened && p.meter >= 100) || (p.awakened && !p.ultimateUsed);
        rem = p.awakened ? (p.ultimateUsed ? 1 : 0) : 1 - p.meter / 100;
        max = 1;
        s.root.querySelector('.sname')!.textContent = p.awakened ? p.def.ultimate.name : 'Awaken';
        const want = abilityIcon(p.def, p.awakened ? 'ultimate' : 'awaken');
        if (s.img.src !== want) s.img.src = want;
        s.root.classList.toggle('glow', ready);
        s.txt.textContent = '';
      } else {
        rem = Math.max(0, p.cooldown(s.slot));
        max = p.cooldownMax.get(s.slot) || 1;
        ready = rem <= 0;
        s.txt.textContent = rem > 0 ? (rem < 1 ? rem.toFixed(1) : String(Math.ceil(rem))) : '';
        // The heavy slot shows the variant it would throw right now (air / out of a dash).
        if (s.slot === 'heavy') {
          const hv = p.heavyMove();
          const id = hv && (hv.id === 'risingKnee' || hv.id === 'hammerSpike') ? hv.id : null;
          const want = id ? heavyVariantIcon(p.def, id) : s.icon;
          if (s.img.src !== want) s.img.src = want;
          const name = id ? hv!.name : s.name;
          if (s.label.textContent !== name) s.label.textContent = name;
        }
        // A ready skill combination turns the slot into its special variant.
        if (s.slot.startsWith('skill')) {
          const c = ready ? p.comboFor(Number(s.slot.slice(5)) - 1) : null;
          const want = c ? comboIcon(p.def, c.move) : s.icon;
          if (s.img.src !== want) s.img.src = want;
          const name = c ? c.move.name : s.name;
          if (s.label.textContent !== name) s.label.textContent = name;
          s.root.classList.toggle('combo', !!c);
        }
      }
      const frac = clamp(rem / max, 0, 1);
      s.cd.style.background = frac > 0 ? `conic-gradient(rgba(10,6,14,0.72) ${frac * 360}deg, transparent 0deg)` : 'transparent';
      s.root.classList.toggle('ready', ready);
    }
    // Recover availability
    if (p.state === 'ragdoll') {
      const rc = p.cooldown('recover');
      const m1 = keys.m1 === 'LMB' ? 'M1' : keys.m1;
      this.centerMsg.innerHTML = rc <= 0 ? `<b>${keys.dash}</b> EVASIVE <small>(hold <b>${m1}</b> to dash at them)</small>` : `Evasive ready in ${rc.toFixed(1)}s`;
      this.centerMsg.className = 'hud-center recover';
    } else if (!p.alive) {
      const t = Math.max(0, p.respawnTimer);
      this.centerMsg.textContent = m.cfg.mode === 'duel' || m.cfg.mode === 'couch' ? '' : `Respawning in ${Math.ceil(t)}`;
      this.centerMsg.className = 'hud-center dead';
    } else {
      this.centerMsg.textContent = '';
    }
    // Combo counter
    if (p.combo.hits >= 2) {
      this.comboEl.innerHTML = `<b>${p.combo.hits}</b> HITS<small>${Math.round(p.combo.damage)} DMG</small>`;
      this.comboEl.classList.add('show');
    } else this.comboEl.classList.remove('show');
    // Lock reticle
    if (lock && lock.alive && !lock.hidden) {
      const s = project(lock.chest());
      this.reticle.classList.toggle('hidden', !s.visible);
      this.reticle.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%)`;
      this.crosshair.classList.add('hidden');
    } else {
      this.reticle.classList.add('hidden');
      this.crosshair.classList.remove('hidden');
    }
    // Low health vignette
    this.vignette.style.opacity = String(hp < 0.3 && p.alive ? 0.55 + Math.sin(m.time * 6) * 0.15 : 0);
  }
}

export class Hud {
  readonly root: HTMLDivElement;
  private match: Match | null = null;
  private floaters: Floater[] = [];
  private floatLayer: HTMLDivElement;
  private plateLayer: HTMLDivElement;
  private plates = new Map<string, Plate>();
  private locals: LocalHud[] = [];
  private views: HudView[] = [];
  private divider: HTMLDivElement;
  private feed: HTMLDivElement;
  private board: HTMLDivElement;
  private bannerEl: HTMLDivElement;
  private ultEl: HTMLDivElement;
  private flashEl: HTMLDivElement;
  private trainingEl: HTMLDivElement;
  private fpsEl: HTMLDivElement;
  private vsEl: HTMLDivElement;
  private bossEl: HTMLDivElement;
  private calloutEl: HTMLDivElement;
  private tutEl: HTMLDivElement;
  private tutKey = '';
  private bossLag = 1;
  private bossKey = '';
  private vsT = 0;
  private calloutT = 0;
  private boardT = 0;
  private bannerT = 0;
  private fpsAcc = 0;
  private fpsN = 0;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'hud hidden', parent);
    this.plateLayer = el('div', 'hud-plates', this.root);
    this.floatLayer = el('div', 'hud-floats', this.root);
    this.locals = [new LocalHud(this.root, 0), new LocalHud(this.root, 1)];
    this.divider = el('div', 'hud-divider', this.root);
    this.feed = el('div', 'hud-feed', this.root);
    this.board = el('div', 'hud-board', this.root);
    this.bannerEl = el('div', 'hud-banner', this.root);
    this.ultEl = el('div', 'hud-ult', this.root);
    this.flashEl = el('div', 'hud-flash', this.root);
    this.trainingEl = el('div', 'hud-training hidden', this.root);
    this.fpsEl = el('div', 'hud-fps hidden', this.root);
    this.vsEl = el('div', 'hud-vs hidden', this.root);
    this.bossEl = el('div', 'hud-boss hidden', this.root);
    this.calloutEl = el('div', 'hud-callout', this.root);
    this.tutEl = el('div', 'hud-tut hidden', this.root);
    for (let i = 0; i < FLOATERS_PER_VIEW * 2; i++) {
      const d = el('div', 'floater', this.floatLayer);
      d.style.display = 'none';
      this.floaters.push({ el: d, pos: new THREE.Vector3(), vy: 0, life: 0, max: 1, active: false, view: 0 });
    }
  }

  // ------------------------------------------------------------------------
  attach(m: Match): void {
    this.match = m;
    this.feed.innerHTML = '';
    this.plateLayer.innerHTML = '';
    this.plates.clear();
    this.bannerEl.className = 'hud-banner';
    for (const f of this.floaters) {
      f.active = false;
      f.el.style.display = 'none';
    }
    const attract = m.cfg.mode === 'attract';
    this.root.classList.toggle('attract', attract);
    this.root.classList.remove('split');
    this.trainingEl.classList.toggle('hidden', m.cfg.mode !== 'training');
    for (const l of this.locals) l.reset();
    this.views = [];
    this.vsEl.className = 'hud-vs hidden';
    this.bossEl.className = 'hud-boss hidden';
    this.bossKey = '';
    this.calloutEl.className = 'hud-callout';
    this.vsT = 0;
    this.tutEl.className = 'hud-tut hidden';
    this.tutKey = '';
  }

  /** Arcade intro: your fighter against the next opponent(s), with the fight title and stage. */
  vsCard(o: { header: string; title: string; stage: string; left: CharacterDef; right: { def: CharacterDef; name: string; tag?: string }[] }, duration: number): void {
    const side = (d: CharacterDef, name: string, cls: string, tag?: string) =>
      `<div class="vs-side ${cls}" style="--c:${hexToCss(d.color)}"><img src="${portrait(d)}"/><div class="vs-name">${name.toUpperCase()}</div><div class="vs-title">${tag ?? d.title}</div></div>`;
    this.vsEl.innerHTML = `<div class="vs-head"><small>${o.header}</small><b>${o.title.toUpperCase()}</b><em>${o.stage}</em></div>
      <div class="vs-row">${side(o.left, o.left.name, 'l')}<div class="vs-mark">VS</div><div class="vs-right">${o.right.map((r) => side(r.def, r.name, 'r', r.tag)).join('')}</div></div>`;
    this.vsEl.className = 'hud-vs';
    void this.vsEl.offsetWidth;
    this.vsEl.className = 'hud-vs show';
    this.vsT = duration;
  }

  /** Announcer line under the scoreboard ("FIRST BLOOD", "TRIPLE KO", ...). */
  callout(text: string, color: number, duration = 1.6): void {
    this.calloutEl.textContent = text;
    this.calloutEl.style.setProperty('--cc', hexToCss(color));
    this.calloutEl.className = 'hud-callout';
    void this.calloutEl.offsetWidth;
    this.calloutEl.className = 'hud-callout show';
    this.calloutT = duration;
  }

  private updateTutorial(m: Match): void {
    const t = m.mode.tutorial?.() ?? null;
    if (!t) {
      if (this.tutKey) this.tutEl.className = 'hud-tut hidden';
      this.tutKey = '';
      return;
    }
    const key = `${t.step}|${t.text}|${t.done}`;
    if (key !== this.tutKey) {
      const fresh = !this.tutKey.startsWith(`${t.step}|`);
      this.tutKey = key;
      this.tutEl.innerHTML = `<div class="tut-step">STEP ${t.step} / ${t.total}</div><div class="tut-title">${t.title.toUpperCase()}${t.done ? ' <i>✓</i>' : ''}</div><div class="tut-text">${t.text}</div><div class="tut-bar"><div></div></div><div class="tut-skip">${touch.enabled ? 'Pause to quit' : 'Esc → pause menu to quit'}</div>`;
      this.tutEl.className = `hud-tut${t.done ? ' done' : ''}${fresh ? ' fresh' : ''}`;
    }
    const bar = this.tutEl.querySelector<HTMLDivElement>('.tut-bar div');
    if (bar) bar.style.width = `${t.progress * 100}%`;
  }

  private updateBoss(m: Match): void {
    const b = m.mode.boss?.() ?? null;
    if (!b) {
      if (this.bossKey) this.bossEl.className = 'hud-boss hidden';
      this.bossKey = '';
      return;
    }
    const key = `${b.fighter.id}:${b.phase}`;
    if (key !== this.bossKey) {
      const first = !this.bossKey;
      this.bossKey = key;
      const pips = Array.from({ length: b.phases }, (_, i) => `<i class="${i < b.phase ? 'on' : ''}"></i>`).join('');
      this.bossEl.innerHTML = `<div class="boss-top"><b>${b.fighter.name.toUpperCase()}</b><span>${b.label}</span><span class="pips">${pips}</span></div><div class="boss-bar"><div class="lag"></div><div class="fill"></div>${b.marks.map((k) => `<u style="left:${k * 100}%"></u>`).join('')}</div>`;
      this.bossEl.style.setProperty('--c', hexToCss(b.color));
      this.bossEl.className = first ? 'hud-boss show' : 'hud-boss show phase';
      if (first) this.bossLag = 1;
    }
    const hp = clamp(b.fighter.health / b.fighter.maxHealth, 0, 1);
    this.bossLag = Math.max(hp, this.bossLag - 0.004);
    (this.bossEl.querySelector('.fill') as HTMLDivElement).style.width = `${hp * 100}%`;
    (this.bossEl.querySelector('.lag') as HTMLDivElement).style.width = `${this.bossLag * 100}%`;
  }

  get abilitySlots(): readonly AbilitySlot[] {
    return this.locals[0].abilitySlots;
  }

  detach(): void {
    this.match = null;
    this.root.classList.add('hidden');
  }

  show(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
  }

  // ------------------------------------------------------------------------
  private size(): { w: number; h: number } {
    return { w: this.root.clientWidth || viewport.width, h: this.root.clientHeight || viewport.height };
  }

  private project(p: THREE.Vector3, vi = 0): { x: number; y: number; visible: boolean } {
    const view = this.views[vi] ?? this.views[0];
    const { w, h } = this.size();
    if (!view) return { x: 0, y: 0, visible: false };
    _v.copy(p).project(view.camera);
    const inside = view.w >= 1 || Math.abs(_v.x) <= 1.02;
    return { x: (view.x0 + (_v.x * 0.5 + 0.5) * view.w) * w, y: (-_v.y * 0.5 + 0.5) * h, visible: _v.z < 1 && _v.z > -1 && inside };
  }

  private spawnFloat(html: string, cls: string, pos: THREE.Vector3, life: number, vy: number, color?: string): void {
    const n = Math.max(1, this.views.length);
    for (let vi = 0; vi < n; vi++) {
      let f = this.floaters.find((x) => !x.active);
      if (!f) f = this.floaters.reduce((a, b) => (a.life < b.life ? a : b));
      f.active = true;
      f.view = vi;
      f.pos.copy(pos);
      f.vy = vy;
      f.life = life;
      f.max = life;
      f.el.className = `floater ${cls}`;
      f.el.innerHTML = html;
      f.el.style.color = color ?? '';
      f.el.style.display = 'block';
      // restart CSS animation
      void f.el.offsetWidth;
      f.el.classList.add('pop');
    }
  }

  damageNumber(target: Fighter, amount: number, color: number, heavy: boolean): void {
    if (!this.match || amount <= 0) return;
    const p = target.pos.clone();
    p.y += 1.3 + Math.random() * 0.3;
    p.x += (Math.random() - 0.5) * 0.6;
    p.z += (Math.random() - 0.5) * 0.6;
    const txt = amount < 10 ? amount.toFixed(1).replace(/\.0$/, '') : Math.round(amount).toString();
    this.spawnFloat(txt, heavy ? 'dmg heavy' : 'dmg', p, heavy ? 0.9 : 0.7, 1.6, hexToCss(color));
  }

  popup(text: string, pos: THREE.Vector3, color: number, size: 'small' | 'big' | 'huge'): void {
    if (!this.match) return;
    const p = pos.clone();
    p.y += size === 'small' ? 1.6 : 2.0;
    this.spawnFloat(text, `pop-${size}`, p, size === 'huge' ? 1.1 : size === 'big' ? 1.0 : 0.8, 0.9, hexToCss(color));
  }

  reaction(label: string, target: Fighter, color: number): void {
    const p = target.pos.clone();
    p.y += 2.3;
    this.spawnFloat(label, 'reaction', p, 1.3, 0.6, hexToCss(color));
  }

  statusPopup(f: Fighter, id: StatusId): void {
    if (!this.match) return;
    const info = STATUS_INFO[id];
    this.spawnFloat(`<img src="${statusIcon(id, 32)}"/>${info.label.toUpperCase()}`, 'status', f.pos.clone().setY(f.pos.y + 1.0), 0.8, 1.0, hexToCss(info.color));
  }

  private nameOf(f: Fighter): string {
    const couch = this.match?.cfg.mode === 'couch';
    return f.isPlayer && !couch ? 'You' : f.name;
  }

  killFeed(killer: Fighter | null, victim: Fighter, cause: string): void {
    const row = el('div', 'feed-row', this.feed);
    const name = (f: Fighter) => `<b style="color:${hexToCss(f.color)}">${this.nameOf(f)}</b>`;
    const icon = `<img src="${elementIcon((killer ?? victim).def.element, 32)}"/>`;
    row.innerHTML = killer && killer !== victim ? `${name(killer)} ${icon} ${name(victim)} <small>${cause}</small>` : `${name(victim)} <small>${cause === 'Ring Out' ? 'fell off' : cause}</small>`;
    if (killer?.isPlayer || victim.isPlayer) row.classList.add('me');
    while (this.feed.children.length > 5) this.feed.removeChild(this.feed.firstChild!);
    setTimeout(() => row.classList.add('fade'), 6000);
    setTimeout(() => row.remove(), 7000);
  }

  banner(text: string, color: number, duration: number): void {
    // A slash band sweeps in behind the text.
    this.bannerEl.innerHTML = `<i class="band"></i><span></span>`;
    this.bannerEl.querySelector('span')!.textContent = text;
    this.bannerEl.style.setProperty('--bc', hexToCss(color));
    this.bannerEl.style.color = hexToCss(color);
    this.bannerEl.className = 'hud-banner';
    void this.bannerEl.offsetWidth;
    this.bannerEl.className = 'hud-banner show';
    this.bannerT = duration;
  }

  flash(color: number, intensity: number): void {
    if (this.views.length > 1) intensity *= 0.6;
    this.flashEl.style.background = hexToCss(color);
    this.flashEl.style.transition = 'none';
    this.flashEl.style.opacity = String(intensity);
    void this.flashEl.offsetWidth;
    this.flashEl.style.transition = 'opacity 0.45s ease-out';
    this.flashEl.style.opacity = '0';
  }

  awakenBanner(f: Fighter): void {
    const ec = ELEMENT_COLORS[f.def.element];
    const couch = this.match?.cfg.mode === 'couch';
    this.sideBanner(f, `${f.isPlayer && !couch ? 'YOU' : f.name.toUpperCase()} AWAKENED`, f.def.awakening.name.toUpperCase(), ec.light);
  }

  ultimateBanner(f: Fighter, name: string): void {
    const ec = ELEMENT_COLORS[f.def.element];
    const couch = this.match?.cfg.mode === 'couch';
    this.sideBanner(f, f.isPlayer && !couch ? 'ULTIMATE' : `${f.name.toUpperCase()} · ULTIMATE`, name.toUpperCase(), ec.main);
  }

  private sideBanner(f: Fighter, small: string, big: string, color: number): void {
    if (!f.isPlayer && f.pos.distanceTo(this.match?.cameraFocus() ?? f.pos) > 22) return;
    this.ultEl.innerHTML = `<img src="${elementIcon(f.def.element, 96)}"/><div><small>${small}</small><b>${big}</b></div>`;
    this.ultEl.style.setProperty('--c', hexToCss(color));
    this.ultEl.className = 'hud-ult';
    void this.ultEl.offsetWidth;
    this.ultEl.className = 'hud-ult show';
  }

  // ------------------------------------------------------------------------
  update(dt: number): void {
    const m = this.match;
    if (!m) return;
    this.views = m.hudViews();
    const split = this.views.length > 1;
    this.root.classList.toggle('split', split);
    const attract = m.cfg.mode === 'attract';
    // FPS
    this.fpsEl.classList.toggle('hidden', !settings.get('showFps'));
    this.fpsAcc += dt;
    this.fpsN++;
    if (this.fpsAcc >= 0.5) {
      this.fpsEl.textContent = `${Math.round(this.fpsN / this.fpsAcc)} FPS`;
      this.fpsAcc = 0;
      this.fpsN = 0;
    }
    // Floaters
    for (const f of this.floaters) {
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        f.el.style.display = 'none';
        continue;
      }
      f.pos.y += f.vy * dt;
      f.vy *= Math.exp(-dt * 2);
      const s = this.project(f.pos, f.view);
      if (!s.visible) {
        f.el.style.visibility = 'hidden';
        continue;
      }
      f.el.style.visibility = 'visible';
      f.el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(clamp(f.life / (f.max * 0.35), 0, 1));
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.bannerEl.className = 'hud-banner hide';
    }
    if (this.vsT > 0) {
      this.vsT -= dt;
      if (this.vsT <= 0) this.vsEl.className = 'hud-vs hide';
    }
    if (this.calloutT > 0) {
      this.calloutT -= dt;
      if (this.calloutT <= 0) this.calloutEl.className = 'hud-callout hide';
    }
    if (!attract) this.updateBoss(m);
    this.bossEl.style.visibility = this.vsT > 0 ? 'hidden' : '';
    this.updateTutorial(m);
    this.updatePlates();
    if (attract) return;

    // Per-player panels
    this.views.forEach((v, i) => {
      const L = this.locals[i];
      if (!v.fighter || !v.keys) return;
      if (L.fighter !== v.fighter || L.keys !== v.keys) L.build(v.fighter, v.keys, split ? `P${i + 1}` : null);
      L.update(dt, m, v.lock, (p) => this.project(p, i));
    });
    for (let i = this.views.length; i < this.locals.length; i++) if (this.locals[i].fighter) this.locals[i].reset();
    // Scoreboard
    this.boardT -= dt;
    if (this.boardT <= 0) {
      this.boardT = 0.25;
      const info = m.mode.hud();
      this.board.innerHTML = info.title ? `<div class="title">${info.title}</div>` + info.lines.map((l) => `<div class="line${l.highlight ? ' me' : ''}" style="color:${l.color !== undefined ? hexToCss(l.color) : '#fff'}">${l.text}</div>`).join('') : '';
      if (m.mode instanceof TrainingMode && m.player) this.updateTraining(m.mode, m.player);
    }
  }

  private updateTraining(t: TrainingMode, p: Fighter): void {
    const mv = t.lastMove;
    const fd = mv
      ? `<div class="fd"><b>${mv.name}</b> <span class="tag" style="background:${TYPE_COLORS[mv.type]}">${mv.type}</span>
        <table><tr><td>Startup</td><td>${mv.startup}f</td><td>Active</td><td>${mv.active}f</td></tr>
        <tr><td>Endlag</td><td>${mv.endlag}f</td><td>Total</td><td>${mv.startup + mv.active + mv.endlag}f</td></tr>
        <tr><td>Damage</td><td>${mv.damage ?? '-'}</td><td>Cooldown</td><td>${mv.cooldown ? mv.cooldown + 's' : '-'}</td></tr></table></div>`
      : '<div class="fd dim">Use a move to see its frame data</div>';
    let trial = '';
    if (t.trial >= 0) {
      const T = TRIALS[t.trial];
      const cleared = settings.data.profile.trials.includes(T.id);
      trial = `<div class="trial"><div class="tr-name">TRIAL ${t.trial + 1}/${TRIALS.length} · ${T.name}${cleared ? ' <span class="tr-ok">CLEARED</span>' : ''}</div>
        <div class="tr-desc">${T.desc}</div>
        <ol>${T.steps.map((st, i) => `<li class="${i < t.trialStep ? 'done' : i === t.trialStep ? 'cur' : ''}">${st.label}</li>`).join('')}</ol></div>`;
    }
    this.trainingEl.innerHTML = `
      <div class="t-title">TRAINING</div>
      <div class="row"><span>Dummy</span><b>${t.dummyMode.toUpperCase()}</b></div>
      <div class="row"><span>Combo</span><b>${p.combo.hits} hits · ${Math.round(p.combo.damage)} dmg</b></div>
      <div class="row"><span>Best</span><b>${t.bestCombo} hits · ${Math.round(t.bestDamage)} dmg</b></div>
      ${trial || fd}
      <div class="keys"><b>Z</b> dummy mode · <b>X</b> reset · <b>C</b> refill meter · <b>V</b> change dummy · <b>H</b> hitboxes · <b>N</b> combo trials</div>`;
  }

  private updatePlates(): void {
    const m = this.match!;
    const views = this.views.length ? this.views : [{ camera: m.camRig.camera, x0: 0, w: 1, fighter: m.player, keys: null, lock: m.lockTarget }];
    const seen = new Set<string>();
    views.forEach((view, vi) => {
      const focus = view.fighter?.pos ?? m.cameraFocus();
      for (const f of m.fighters) {
        if (f === view.fighter || (views.length === 1 && f.isPlayer)) continue;
        const id = `${vi}:${f.id}`;
        seen.add(id);
        let pl = this.plates.get(id);
        if (!pl) {
          const root = el('div', 'plate', this.plateLayer);
          el('div', 'pname', root, f.name).style.color = hexToCss(f.teamColor ?? f.color);
          if (f.teamColor !== null) root.style.setProperty('--team', hexToCss(f.teamColor));
          if (m.player && m.player.isAlly(f)) root.classList.add('ally');
          const bar = el('div', 'pbar', root);
          const lag = el('div', 'lag', bar);
          const fill = el('div', 'fill', bar);
          const st = el('div', 'pst', root);
          pl = { el: root, fill, lag, st, lastStatus: '', lag01: 1, fighter: f.id };
          this.plates.set(id, pl);
        }
        const visible = f.alive && f.visual.visible && !f.hidden;
        if (!visible) {
          pl.el.style.display = 'none';
          continue;
        }
        const s = this.project(_v.copy(f.pos).setY(f.pos.y + 1.55), vi);
        const d = f.pos.distanceTo(focus);
        if (!s.visible || d > 45) {
          pl.el.style.display = 'none';
          continue;
        }
        pl.el.style.display = 'block';
        const sc = clamp(1.25 - d / 40, 0.55, 1) * (views.length > 1 ? 0.85 : 1);
        pl.el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%) scale(${sc})`;
        const hp = clamp(f.health / f.maxHealth, 0, 1);
        pl.lag01 = Math.max(hp, pl.lag01 - 0.006);
        pl.fill.style.width = `${hp * 100}%`;
        pl.lag.style.width = `${pl.lag01 * 100}%`;
        pl.el.classList.toggle('awakened', f.awakened);
        pl.el.classList.toggle('locked', view.lock === f);
        const key = [...f.statuses.keys()].join(',') + '|' + [...f.buffs.keys()].join(',');
        if (key !== pl.lastStatus) {
          pl.lastStatus = key;
          pl.st.innerHTML = [...f.statuses.keys()].map((st) => `<img src="${statusIcon(st, 24)}"/>`).join('') + [...f.buffs.keys()].map((b) => `<img src="${buffIcon(b, 24)}"/>`).join('');
        }
      }
    });
    for (const [id, pl] of this.plates) {
      if (!seen.has(id)) {
        pl.el.remove();
        this.plates.delete(id);
      }
    }
  }
}
