import { touch } from '../core/touch';
import * as THREE from 'three';
import { getChar, ROSTER } from '../characters/registry';
import { DummyController } from '../ai/bot';
import { BotController } from '../ai/bot';
import { kbmSource, type KeyLabels } from '../core/sources';
import type { Match, MatchConfig } from './match';
import type { Fighter } from '../combat/fighter';
import type { MoveDef } from '../combat/types';
import type { CharacterDef, ComboDef } from '../characters/types';
import type { HudLine, ModeRules } from './modes';
import type { TechId } from './trials';

// ============================================================================
// Tutorial: a guided run on a practice dummy. Each step names its controls
// (from the live key labels, so pad players see pad glyphs), tracks its own
// goal, and moves on by itself when the goal is met.
// ============================================================================

export interface TutorialView {
  step: number;
  total: number;
  title: string;
  text: string;
  /** 0..1 */
  progress: number;
  done: boolean;
}

interface Step {
  title: string;
  text(k: KeyLabels, c: CharacterDef, combo: ComboDef | null): string;
  /** 0..1; the step completes at 1. */
  progress(): number;
  enter?(): void;
  skip?(): boolean;
}

const PLAYER_AT = new THREE.Vector3(0, 1.2, 8);
const DUMMY_AT = new THREE.Vector3(0, 1.2, 2);
const k = (s: string) => `<kbd>${s}</kbd>`;

export class TutorialMode implements ModeRules {
  private player!: Fighter;
  private dummy!: Fighter;
  private steps: Step[] = [];
  private idx = 0;
  private doneT = -1;
  private finished = false;
  // Goal trackers
  private walked = 0;
  private lastPos = new THREE.Vector3();
  private dashes = 0;
  private wasDash = false;
  private bestCombo = 0;
  private heavies = 0;
  private grabs = 0;
  private skillsUsed = new Set<string>();
  private combos = 0;
  private blocks0 = 0;
  private ults0 = 0;
  private dummyKO = false;
  private refillT = 0;
  private combo: ComboDef | null = null;
  private dummyHeals = true;
  /** Air-combat lesson trackers. */
  private airHits = 0;
  private spikes = 0;
  private perfects = 0;
  private stepT = 0;

  constructor(
    private m: Match,
    private cfg: MatchConfig,
  ) {}

  start(): void {
    const m = this.m;
    const pdef = getChar(this.cfg.playerChar!);
    const p = m.spawnFighter(pdef, 'You', PLAYER_AT.clone(), false, this.cfg.skin);
    p.isPlayer = true;
    m.player = p;
    if (!m.playerController) p.controller = new BotController('hard');
    this.player = p;
    const ddef = ROSTER.find((c) => c.id !== pdef.id) ?? pdef;
    this.dummy = m.spawnFighter(ddef, 'Practice Dummy', DUMMY_AT.clone(), ddef.id === pdef.id);
    this.dummy.isDummy = true;
    this.dummy.controller = new DummyController('idle');
    p.facing = Math.PI;
    this.dummy.facing = 0;
    m.camRig.snapBehind(Math.PI);
    this.combo = pdef.combos?.[0] ?? null;
    this.lastPos.copy(p.pos);
    this.buildSteps(pdef);
    m.hud.banner('TUTORIAL', 0xffd04a, 1.4);
    this.enter(0);
  }

  private moveName(id: string): string {
    const c = this.player.def;
    const s = c.skills.find((x) => x.id === id);
    return s?.name ?? id;
  }

  private buildSteps(c: CharacterDef): void {
    const p = () => this.player;
    const dm = () => this.dummy.controller as DummyController;
    this.steps = [
      {
        title: 'Move',
        text: (K) => `Move with ${k(K.move)}. ${touch.enabled ? 'Push it all the way forward to sprint. The camera follows your rival.' : `Hold ${k(K.sprint)} to sprint. Turn the camera with the mouse.`}`,
        progress: () => this.walked / 10,
        enter: () => (this.walked = 0),
      },
      {
        title: 'Jump',
        text: (K) => `Jump with ${k(K.jump)}, then press it again in the air for a double jump.`,
        progress: () => (p().airJumps > 0 ? 1 : 0),
      },
      {
        title: 'Dash',
        text: (K) => `Dash with ${k(K.dash)}. It works in the air too. Dash twice.`,
        progress: () => this.dashes / 2,
        enter: () => (this.dashes = 0),
      },
      {
        title: 'Attack',
        text: (K) => `Walk up to the dummy and press ${k(K.m1)} four times in a row for a full combo.`,
        progress: () => this.bestCombo / 4,
        enter: () => (this.bestCombo = 0),
      },
      {
        title: 'Heavy attack',
        text: (K) => `Press ${k(K.heavy)} for a heavy attack. It cracks guards and sends people flying.`,
        progress: () => this.heavies,
        enter: () => (this.heavies = 0),
      },
      {
        title: 'Launch',
        text: (K) => `Basic hits again, but on the fourth hold ${k(K.jump)} to uppercut the dummy into the air. You rise with it: keep pressing ${k(K.m1)} to hit it in the air twice.`,
        progress: () => this.airHits / 2,
        enter: () => (this.airHits = 0),
      },
      {
        title: 'Spike',
        text: (K) => `Finish an air string: the fourth hit in the air is a Meteor Spike that slams them off the floor. ${k(K.heavy)} in the air does it too (Hammer Spike).`,
        progress: () => this.spikes,
        enter: () => (this.spikes = 0),
      },
      {
        title: 'Perfect Impact',
        text: (K) => `Timing beats mashing: press ${k(K.m1)} once per hit, right as the last one lands, for a Perfect Impact (more damage, more meter).`,
        progress: () => (this.perfects > 0 || this.m.time - this.stepT > 40 ? 1 : 0),
        enter: () => {
          this.perfects = 0;
          this.stepT = this.m.time;
        },
      },
      {
        title: 'Grab',
        text: (K) => `Get close and press ${k(K.grab)} to grab and throw. Grabs beat blocking.`,
        progress: () => this.grabs,
        enter: () => (this.grabs = 0),
      },
      {
        title: 'Abilities',
        text: (K) => `Use all four of your abilities: ${k(K.skill1)} ${k(K.skill2)} ${k(K.skill3)} ${k(K.skill4)}. ${touch.enabled ? 'The Combo List explains what they do.' : 'Hover the icons at the bottom to see what they do.'}`,
        progress: () => this.skillsUsed.size / 4,
        enter: () => {
          this.skillsUsed.clear();
          p().cooldowns.clear();
        },
      },
      {
        title: 'Skill combination',
        text: (K, _c, cb) => {
          if (!cb) return 'Chain two abilities.';
          const slot = (id: string) => {
            const i = this.player.def.skills.findIndex((s) => s.id === id);
            return i >= 0 ? k(K[`skill${i + 1}` as 'skill1']) : '';
          };
          return `Some abilities chain into a stronger version. Use <b>${this.moveName(cb.from)}</b> ${slot(cb.from)}, then <b>${this.moveName(cb.to)}</b> ${slot(cb.to)} while the first is still going (it glows gold) to fire <b>${cb.move.name}</b>.`;
        },
        progress: () => this.combos,
        enter: () => {
          this.combos = 0;
          p().cooldowns.clear();
        },
        skip: () => !this.combo,
      },
      {
        title: 'Block',
        text: (K) => `The dummy fights back now. Face it and hold ${k(K.block)} to block. Block 3 hits.`,
        progress: () => (p().stats.blocks - this.blocks0) / 3,
        enter: () => {
          this.blocks0 = p().stats.blocks;
          dm().mode = 'attack';
        },
      },
      {
        title: 'Awaken',
        text: (K) => `Hits fill your meter; it is full now. Press ${k(K.awaken)} to Awaken: you get stronger for a while.`,
        progress: () => (p().awakened ? 1 : 0),
        enter: () => {
          dm().mode = 'idle';
          p().meter = 100;
        },
      },
      {
        title: 'Ultimate',
        text: (K) => `While Awakened, press ${k(K.awaken)} again to unleash your Ultimate.`,
        progress: () => (p().stats.ultimates > this.ults0 ? 1 : 0),
        enter: () => (this.ults0 = p().stats.ultimates),
      },
      {
        title: 'Finish it',
        text: () => 'Last lesson: everything together. KO the dummy!',
        progress: () => (this.dummyKO ? 1 : 0),
        enter: () => {
          this.dummyKO = false;
          this.dummyHeals = false;
          dm().mode = 'block';
          p().cooldowns.clear();
        },
      },
    ];
  }

  onTech(f: Fighter, tech: TechId): void {
    if (f !== this.player) return;
    if (tech === 'airHit') this.airHits++;
    else if (tech === 'meteor' || tech === 'hammer') this.spikes++;
    else if (tech === 'perfect') this.perfects++;
  }

  private enter(i: number): void {
    while (i < this.steps.length && this.steps[i].skip?.()) i++;
    this.idx = i;
    if (i >= this.steps.length) return this.complete();
    this.steps[i].enter?.();
    this.m.audio.play('uiClick', { vol: 0.6 });
  }

  private complete(): void {
    if (this.finished) return;
    this.finished = true;
    const m = this.m;
    m.hud.banner('TUTORIAL COMPLETE!', 0xffd04a, 2.6);
    m.audio.play('victory');
    m.after(0.4, () => (m.frozen = true));
    m.after(3, () => {
      const rows = m.results().map((r) => ({ ...r, winner: r.isPlayer }));
      m.finish({ mode: 'tutorial', title: 'TUTORIAL COMPLETE', subtitle: 'You know the basics. Try Arcade next!', playerWon: true, rows });
    });
  }

  update(dt: number): void {
    const p = this.player;
    const d = this.dummy;
    // Trackers
    const step = this.lastPos.distanceTo(p.pos);
    if (step < 2 && p.grounded) this.walked += step;
    this.lastPos.copy(p.pos);
    const dashing = p.state === 'dash';
    if (dashing && !this.wasDash) this.dashes++;
    this.wasDash = dashing;
    this.bestCombo = Math.max(this.bestCombo, p.combo.hits);
    // Nobody gets hurt for real: you stay healthy, the dummy heals while left alone.
    if (p.alive && p.health < p.maxHealth * 0.3) p.health = p.maxHealth;
    if (this.dummyHeals && d.alive && this.m.time - d.lastAttackTime > 2.5) d.health = d.maxHealth;
    for (const f of [p, d]) {
      if (f.alive) continue;
      f.respawnTimer -= dt;
      if (f.respawnTimer <= 1.5) {
        f.respawn(f === d ? DUMMY_AT.clone() : PLAYER_AT.clone());
        f.invuln = 0;
      }
    }
    // Keep the meter and cooldowns topped up where a step needs them.
    const cur = this.steps[this.idx];
    if (!cur || this.finished) return;
    this.refillT -= dt;
    if (this.refillT <= 0) {
      this.refillT = 1;
      if (cur.title === 'Skill combination') p.cooldowns.clear();
      if ((cur.title === 'Awaken' && !p.awakened) || (cur.title === 'Ultimate' && !p.awakened)) p.meter = 100;
    }
    if (this.doneT >= 0) {
      this.doneT -= dt;
      if (this.doneT < 0) this.enter(this.idx + 1);
      return;
    }
    if (cur.progress() >= 1) {
      this.doneT = 0.9;
      this.m.hud.callout('NICE!', 0x8fe870, 0.9);
      this.m.audio.play('recover', { vol: 0.6, pitch: 1.4 });
    }
  }

  onMoveStart(f: Fighter, def: MoveDef): void {
    if (f !== this.player) return;
    if (def === f.def.heavy) this.heavies++;
    if (def === f.def.grab) this.grabs++;
    if (f.def.skills.includes(def)) this.skillsUsed.add(def.id);
  }

  onSkillCombo(f: Fighter, _c: ComboDef): void {
    if (f === this.player) this.combos++;
  }

  onKO(victim: Fighter): void {
    if (victim === this.dummy && !this.dummyHeals) this.dummyKO = true;
  }

  tutorial(): TutorialView | null {
    const cur = this.steps[this.idx];
    if (!cur) return null;
    const total = this.steps.filter((s) => !s.skip?.()).length;
    const n = this.steps.slice(0, this.idx + 1).filter((s) => !s.skip?.()).length;
    return { step: n, total, title: cur.title, text: cur.text(kbmSource.keys, this.player.def, this.combo), progress: Math.min(1, cur.progress()), done: this.doneT >= 0 };
  }

  hud(): { title: string; lines: HudLine[] } {
    return { title: '', lines: [] };
  }
}
