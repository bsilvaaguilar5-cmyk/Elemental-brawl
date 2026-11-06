import * as THREE from 'three';
import { TRIALS, stepMatches, type TechId } from './trials';
import { progress } from './progress';
import { ROSTER, BOT_POOL, getChar, randomChar } from '../characters/registry';
import { BotController, DummyController, type DummyMode } from '../ai/bot';
import { pick, rand, TAU } from '../core/math';
import { MODES, type Difficulty } from '../config/characters';
import { BOSS, makeBoss, scaledDef, scoreFight, type ArcadeFight } from './arcade';
import { getStage } from '../world/stages';
import { TutorialMode, type TutorialView } from './tutorial';
import { VersusMode } from './versus';
import type { Match, MatchConfig, MatchResult } from './match';
import type { Fighter } from '../combat/fighter';
import type { MoveDef } from '../combat/types';
import type { CharacterDef, ComboDef } from '../characters/types';

export interface HudLine {
  text: string;
  color?: number;
  highlight?: boolean;
}

export interface BossInfo {
  fighter: Fighter;
  label: string;
  phase: number;
  phases: number;
  /** Phase thresholds as health fractions (drawn as notches). */
  marks: number[];
  color: number;
}

export interface ModeRules {
  start(): void;
  update(dt: number): void;
  onKO(victim: Fighter, killer: Fighter | null): void;
  onMoveStart?(f: Fighter, def: MoveDef): void;
  onSkillCombo?(f: Fighter, c: ComboDef): void;
  /** A Perfect Impact landed (combo trials and the tutorial watch for it). */
  onPerfect?(f: Fighter, t: Fighter): void;
  /** An air-combat event (combo trials and the tutorial watch these). */
  onTech?(f: Fighter, tech: TechId): void;
  onKey?(code: string): void;
  /** False once the round/match is decided, so stray KOs don't count. */
  countsKO?(): boolean;
  /** Boss health bar, when a boss is on the field. */
  boss?(): BossInfo | null;
  /** Tutorial prompt panel. */
  tutorial?(): TutorialView | null;
  dispose?(): void;
  /** Where bots should stand for the mode's objective (King of the Hill). */
  objective?(f: Fighter): { pos: THREE.Vector3; radius: number } | null;
  hud(): { title: string; lines: HudLine[] };
}

const BOT_NAMES = ['Kestrel', 'Bramble', 'Quill', 'Marlo', 'Sable', 'Tobin', 'Wren', 'Ivo', 'Pike', 'Lumen', 'Rook', 'Fennick', 'Corvin', 'Dax', 'Odessa', 'Brin', 'Talia', 'Hollis'];

export function botNames(n: number): string[] {
  const pool = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  return pool.slice(0, n);
}

/** Pick characters for bots, giving duplicates alternate palettes. */
export function pickBots(n: number, taken: CharacterDef[]): { def: CharacterDef; alt: boolean }[] {
  const out: { def: CharacterDef; alt: boolean }[] = [];
  const counts = new Map<string, number>();
  for (const t of taken) counts.set(t.id, (counts.get(t.id) || 0) + 1);
  for (let i = 0; i < n; i++) {
    // Prefer characters not yet used.
    const unused = BOT_POOL.filter((c) => !counts.has(c.id));
    const def = unused.length ? pick(unused) : randomChar();
    const c = counts.get(def.id) || 0;
    counts.set(def.id, c + 1);
    out.push({ def, alt: c % 2 === 1 });
  }
  return out;
}

/** Marks the player fighter; in autotest mode a hard bot drives it. */
export function setupPlayer(m: Match, f: Fighter): void {
  f.isPlayer = true;
  m.player = f;
  if (!m.playerController) f.controller = new BotController('hard');
}

export function countdown(m: Match, then?: () => void): void {
  m.frozen = true;
  m.hud.banner('3', 0xffffff, 0.6);
  m.audio.play('countdown');
  m.after(0.65, () => {
    m.hud.banner('2', 0xffffff, 0.6);
    m.audio.play('countdown');
  });
  m.after(1.3, () => {
    m.hud.banner('1', 0xffffff, 0.6);
    m.audio.play('countdown');
  });
  m.after(1.95, () => {
    m.hud.banner('FIGHT!', 0xffd04a, 0.9);
    m.audio.play('fight');
    m.frozen = false;
    then?.();
  });
}

// ---------------------------------------------------------------------------
class FFAMode implements ModeRules {
  private ending = false;
  constructor(
    private m: Match,
    private cfg: MatchConfig,
  ) {}

  start(): void {
    const m = this.m;
    const pdef = getChar(this.cfg.playerChar!);
    const player = m.spawnFighter(pdef, 'You', m.spawns[0], false, this.cfg.skin);
    setupPlayer(m, player);
    const names = botNames(this.cfg.botCount);
    pickBots(this.cfg.botCount, [pdef]).forEach((b, i) => {
      const f = m.spawnFighter(b.def, names[i], m.spawns[(i + 1) % m.spawns.length], b.alt);
      f.controller = new BotController(this.cfg.difficulty);
    });
    countdown(m);
  }

  update(dt: number): void {
    for (const f of this.m.fighters) {
      if (f.alive || this.ending) continue;
      f.respawnTimer -= dt;
      if (f.respawnTimer <= 0) {
        f.respawn(this.m.safeSpawn());
        f.markSpawned();
      }
    }
  }

  countsKO(): boolean {
    return !this.ending;
  }

  onKO(_victim: Fighter, killer: Fighter | null): void {
    if (this.ending || !killer || killer.stats.kos < this.cfg.koTarget) return;
    this.ending = true;
    const m = this.m;
    killer.victory = true;
    m.finisher(_victim, killer);
    m.after(1.4, () => (m.frozen = true));
    m.hud.banner(killer.isPlayer ? 'VICTORY!' : `${killer.name.toUpperCase()} WINS`, killer.isPlayer ? 0xffd04a : 0xffffff, 3);
    m.audio.play(killer.isPlayer ? 'victory' : 'defeat');
    m.after(3.2, () => {
      const rows = m.results().map((r) => ({ ...r, winner: r.name === killer.name }));
      rows.sort((a, b) => b.kos - a.kos || a.deaths - b.deaths);
      const res: MatchResult = {
        mode: 'ffa',
        title: killer.isPlayer ? 'VICTORY' : 'DEFEAT',
        subtitle: `${killer.name} reached ${this.cfg.koTarget} KOs`,
        playerWon: killer.isPlayer,
        rows,
      };
      m.finish(res);
    });
  }

  hud(): { title: string; lines: HudLine[] } {
    const sorted = [...this.m.fighters].sort((a, b) => b.stats.kos - a.stats.kos);
    const lines: HudLine[] = sorted.slice(0, 4).map((f, i) => ({ text: `${i + 1}. ${f.name} — ${f.stats.kos}`, color: f.color, highlight: f.isPlayer }));
    const p = this.m.player;
    if (p && !sorted.slice(0, 4).includes(p)) lines.push({ text: `${sorted.indexOf(p) + 1}. You — ${p.stats.kos}`, color: p.color, highlight: true });
    return { title: `FREE-FOR-ALL · FIRST TO ${this.cfg.koTarget} KOs`, lines };
  }
}

// ---------------------------------------------------------------------------
class DuelMode implements ModeRules {
  private round = 1;
  private wins = new Map<Fighter, number>();
  private roundOver = false;
  private player!: Fighter;
  private bot!: Fighter;
  constructor(
    private m: Match,
    private cfg: MatchConfig,
  ) {}

  start(): void {
    const m = this.m;
    const pdef = getChar(this.cfg.playerChar!);
    this.player = m.spawnFighter(pdef, 'You', m.spawns[0], false, this.cfg.skin);
    setupPlayer(m, this.player);
    const others = BOT_POOL.filter((c) => c.id !== pdef.id);
    const bdef = this.cfg.opponentChar ? getChar(this.cfg.opponentChar) : others.length ? pick(others) : pdef;
    this.bot = m.spawnFighter(bdef, botNames(1)[0], m.spawns[4], bdef.id === pdef.id);
    this.bot.controller = new BotController(this.cfg.difficulty);
    this.wins.set(this.player, 0);
    this.wins.set(this.bot, 0);
    this.startRound();
  }

  private startRound(): void {
    const m = this.m;
    this.roundOver = false;
    m.projectiles.clear();
    const reset = (f: Fighter, s: THREE.Vector3) => {
      f.respawn(s.clone());
      f.invuln = 0;
      f.cooldowns.clear();
      f.victory = false;
      f.markSpawned();
      f.kit.spawnedAt = -10;
    };
    reset(this.player, m.spawns[0]);
    reset(this.bot, m.spawns[4]);
    m.camRig.snapBehind(this.player.facing);
    m.hud.banner(this.round === 3 ? 'FINAL ROUND' : `ROUND ${this.round}`, 0xffffff, 1.2);
    m.after(1.0, () => countdown(m));
    m.frozen = true;
  }

  update(): void {
    /* rounds handle respawns */
  }

  countsKO(): boolean {
    return !this.roundOver;
  }

  onKO(victim: Fighter, killer: Fighter | null): void {
    if (this.roundOver) return;
    this.roundOver = true;
    const m = this.m;
    const winner = victim === this.player ? this.bot : this.player;
    void killer;
    this.wins.set(winner, (this.wins.get(winner) || 0) + 1);
    const w = this.wins.get(winner)!;
    if (w >= 2) m.finisher(victim, winner);
    else m.slowmo(0.2, 1.0);
    m.hud.banner('K.O.!', 0xff5a3a, 1.8);
    m.after(2.6, () => {
      if (w >= 2) {
        winner.victory = true;
        m.camRig.snapBehind(winner.facing);
        m.frozen = true;
        m.hud.banner(winner.isPlayer ? 'VICTORY!' : 'DEFEAT', winner.isPlayer ? 0xffd04a : 0xff5a3a, 2.5);
        m.audio.play(winner.isPlayer ? 'victory' : 'defeat');
        m.after(2.6, () => {
          const rows = m.results().map((r) => ({ ...r, winner: r.name === winner.name }));
          m.finish({
            mode: 'duel',
            title: winner.isPlayer ? 'VICTORY' : 'DEFEAT',
            subtitle: `${this.wins.get(this.player)} – ${this.wins.get(this.bot)} rounds`,
            playerWon: winner.isPlayer,
            rows,
          });
        });
      } else {
        this.round++;
        this.startRound();
      }
    });
  }

  hud(): { title: string; lines: HudLine[] } {
    const pip = (n: number) => '●'.repeat(n) + '○'.repeat(2 - n);
    return {
      title: `1v1 DUEL · ROUND ${this.round}`,
      lines: [
        { text: `You  ${pip(this.wins.get(this.player) || 0)}`, color: this.player.color, highlight: true },
        { text: `${this.bot.name}  ${pip(this.wins.get(this.bot) || 0)}`, color: this.bot.color },
      ],
    };
  }
}

// ---------------------------------------------------------------------------
/** Local versus: two humans on one machine, split-screen, best of 3 rounds. */
class CouchMode implements ModeRules {
  private round = 1;
  private wins = [0, 0];
  private roundOver = false;
  private p: Fighter[] = [];
  constructor(
    private m: Match,
    private cfg: MatchConfig,
  ) {}

  start(): void {
    const m = this.m;
    const a = getChar(this.cfg.playerChar!);
    const b = getChar(this.cfg.opponentChar ?? this.cfg.playerChar!);
    const inputs = this.cfg.inputs ?? ['kbLeft', 'kbRight'];
    const p1 = m.spawnFighter(a, 'Player 1', m.spawns[0]);
    const p2 = m.spawnFighter(b, 'Player 2', m.spawns[4], a.id === b.id);
    m.addLocal(p1, inputs[0]);
    m.addLocal(p2, inputs[1]);
    this.p = [p1, p2];
    this.startRound();
  }

  private startRound(): void {
    const m = this.m;
    this.roundOver = false;
    m.projectiles.clear();
    const spots = [m.spawns[0], m.spawns[4]];
    this.p.forEach((f, i) => {
      f.respawn(spots[i].clone());
      f.invuln = 0;
      f.cooldowns.clear();
      f.victory = false;
      f.markSpawned();
      f.kit.spawnedAt = -10;
    });
    for (const L of m.locals) L.rig.snapBehind(L.fighter.facing);
    m.hud.banner(this.round === 3 ? 'FINAL ROUND' : `ROUND ${this.round}`, 0xffffff, 1.2);
    m.after(1.0, () => countdown(m));
    m.frozen = true;
  }

  update(): void {
    /* rounds handle respawns */
  }

  countsKO(): boolean {
    return !this.roundOver;
  }

  onKO(victim: Fighter): void {
    if (this.roundOver) return;
    this.roundOver = true;
    const m = this.m;
    const wi = victim === this.p[0] ? 1 : 0;
    const winner = this.p[wi];
    this.wins[wi]++;
    m.hud.banner('K.O.!', 0xff5a3a, 1.8);
    m.slowmo(0.2, 1.0);
    m.after(2.6, () => {
      if (this.wins[wi] >= MODES.duel.winsNeeded) {
        winner.victory = true;
        m.frozen = true;
        m.hud.banner(`${winner.name.toUpperCase()} WINS!`, 0xffd04a, 2.5);
        m.audio.play('victory');
        m.after(2.6, () => {
          const rows = m.results().map((r) => ({ ...r, winner: r.name === winner.name }));
          rows.sort((x, y) => Number(y.winner) - Number(x.winner));
          m.finish({ mode: 'couch', title: `${winner.name.toUpperCase()} WINS`, subtitle: `${this.wins[0]} – ${this.wins[1]} rounds`, playerWon: true, rows });
        });
      } else {
        this.round++;
        this.startRound();
      }
    });
  }

  hud(): { title: string; lines: HudLine[] } {
    const pip = (n: number) => '●'.repeat(n) + '○'.repeat(MODES.duel.winsNeeded - n);
    return {
      title: `LOCAL 1v1 · ROUND ${this.round}`,
      lines: this.p.map((f, i) => ({ text: `P${i + 1} ${f.def.name.split(' ')[0]}  ${pip(this.wins[i])}`, color: f.color, highlight: true })),
    };
  }
}

// ---------------------------------------------------------------------------
export class TrainingMode implements ModeRules {
  dummyMode: DummyMode = 'idle';
  dummy!: Fighter;
  private dummyIdx = 0;
  lastMove: MoveDef | null = null;
  bestCombo = 0;
  bestDamage = 0;
  /** Combo trial in progress (-1: none), the next step to land, and a short pause after a clear. */
  trial = -1;
  trialStep = 0;
  trialClearT = 0;
  constructor(
    private m: Match,
    private cfg: MatchConfig,
  ) {}

  start(): void {
    const m = this.m;
    const pdef = getChar(this.cfg.playerChar!);
    const p = m.spawnFighter(pdef, 'You', new THREE.Vector3(0, 1.2, 8), false, this.cfg.skin);
    setupPlayer(m, p);
    this.dummyIdx = ROSTER.findIndex((c) => c.id !== pdef.id);
    if (this.dummyIdx < 0) this.dummyIdx = 0;
    this.spawnDummy();
    p.facing = Math.PI;
    m.camRig.snapBehind(Math.PI);
    m.hud.banner('TRAINING ROOM', 0xffffff, 1.5);
  }

  private spawnDummy(): void {
    const m = this.m;
    if (this.dummy) m.removeFighter(this.dummy);
    const def = ROSTER[this.dummyIdx % ROSTER.length];
    this.dummy = m.spawnFighter(def, `Dummy (${def.name.split(' ')[0]})`, new THREE.Vector3(0, 1.2, 2), def.id === m.player?.def.id);
    this.dummy.isDummy = true;
    this.dummy.controller = new DummyController(this.dummyMode);
    this.dummy.facing = 0;
  }

  onKey(code: string): void {
    const m = this.m;
    if (code === 'KeyZ') {
      const modes: DummyMode[] = ['idle', 'block', 'attack'];
      this.dummyMode = modes[(modes.indexOf(this.dummyMode) + 1) % modes.length];
      (this.dummy.controller as DummyController).mode = this.dummyMode;
      m.hud.popup(`DUMMY: ${this.dummyMode.toUpperCase()}`, this.dummy.pos, 0xffffff, 'big');
    } else if (code === 'KeyX') {
      m.projectiles.clear();
      m.player!.respawn(new THREE.Vector3(0, 1.2, 8));
      m.player!.invuln = 0;
      this.dummy.respawn(new THREE.Vector3(0, 1.2, 2));
      this.dummy.invuln = 0;
      m.player!.facing = Math.PI;
      m.camRig.snapBehind(Math.PI);
    } else if (code === 'KeyC') {
      const p = m.player!;
      p.meter = 100;
      p.cooldowns.clear();
      p.ultimateUsed = false;
      m.hud.popup('REFILLED', p.pos, 0x8fe8b0, 'small');
    } else if (code === 'KeyV') {
      this.dummyIdx++;
      this.spawnDummy();
    } else if (code === 'KeyH') {
      m.debug.enabled = !m.debug.enabled;
      m.hud.popup(m.debug.enabled ? 'HITBOXES ON' : 'HITBOXES OFF', m.player!.pos, 0x7ac8ff, 'small');
    } else if (code === 'KeyN') {
      // Cycle the combo trials (and back to free training).
      this.trial = this.trial + 1 >= TRIALS.length ? -1 : this.trial + 1;
      this.trialStep = 0;
      this.trialClearT = 0;
      this.onKey('KeyX');
      m.player!.cooldowns.clear();
      m.hud.banner(this.trial < 0 ? 'FREE TRAINING' : `TRIAL ${this.trial + 1}: ${TRIALS[this.trial].name.toUpperCase()}`, 0xffd04a, 1.4);
    }
  }

  onTech(f: Fighter, tech: TechId): void {
    if (!f.isPlayer || this.trial < 0 || this.trialClearT > 0) return;
    const T = TRIALS[this.trial];
    const step = T.steps[this.trialStep];
    if (!step || !stepMatches(step, tech)) return;
    const m = this.m;
    this.trialStep++;
    m.audio.play('uiClick', { vol: 0.8, pitch: 1 + this.trialStep * 0.08 });
    if (this.trialStep >= T.steps.length) {
      this.trialClearT = 2;
      m.hud.banner('TRIAL CLEAR!', 0xffd04a, 1.8);
      m.audio.play('victory', { vol: 0.6 });
      const got = progress.clearTrial(T.id);
      for (const a of got) m.hud.popup(`ACHIEVEMENT: ${a.name.toUpperCase()}`, f.pos, 0xffd04a, 'big');
    }
  }

  update(dt: number): void {
    const p = this.m.player!;
    // Trials: dropping the combo restarts the route; a clear shows for a moment, then resets.
    if (this.trialClearT > 0) {
      this.trialClearT -= dt;
      if (this.trialClearT <= 0) this.trialStep = 0;
    } else if (this.trial >= 0 && this.trialStep > 0 && p.combo.hits === 0 && this.dummy.state !== 'stun' && this.dummy.state !== 'ragdoll') {
      this.trialStep = 0;
      this.m.hud.popup('DROPPED', p.pos, 0xff8a6a, 'small');
    }
    if (p.combo.hits > this.bestCombo) this.bestCombo = p.combo.hits;
    if (p.combo.damage > this.bestDamage) this.bestDamage = p.combo.damage;
    for (const f of this.m.fighters) {
      if (f.alive) continue;
      f.respawnTimer -= dt;
      if (f.respawnTimer <= 1.5) {
        f.respawn(f.isDummy ? new THREE.Vector3(0, 1.2, 2) : new THREE.Vector3(0, 1.2, 8));
        f.invuln = 0;
      }
    }
    // Infinite health: dummy heals when left alone.
    if (this.dummy.alive && this.m.time - this.dummy.lastAttackTime > 2.5) this.dummy.health = this.dummy.maxHealth;
  }

  onKO(): void {
    /* no win condition */
  }

  onMoveStart(f: Fighter, def: MoveDef): void {
    if (f.isPlayer) this.lastMove = def;
  }

  hud(): { title: string; lines: HudLine[] } {
    return { title: 'TRAINING ROOM', lines: [] };
  }
}

// ---------------------------------------------------------------------------
/** One rung of the Arcade ladder: KO every opponent, one life, no respawns. */
class ArcadeMode implements ModeRules {
  private fight: ArcadeFight;
  private player!: Fighter;
  private foes: Fighter[] = [];
  private minions: Fighter[] = [];
  private bossF: Fighter | null = null;
  private phase = 1;
  private over = false;
  private startT = 0;
  constructor(
    private m: Match,
    private cfg: MatchConfig,
  ) {
    this.fight = cfg.arcade!;
  }

  start(): void {
    const m = this.m;
    const F = this.fight;
    const pdef = getChar(this.cfg.playerChar!);
    this.player = m.spawnFighter(pdef, 'You', m.spawns[0], false, this.cfg.skin);
    setupPlayer(m, this.player);
    const spots = F.foes.length > 1 ? [3, 5] : [4];
    const cards: { def: CharacterDef; name: string; tag?: string }[] = [];
    F.foes.forEach((fo, i) => {
      let def = getChar(fo.char);
      const first = def.name.split(' ')[0];
      let name = first;
      if (F.kind === 'boss') {
        def = makeBoss(def);
        name = def.name;
      } else if (F.kind === 'double') {
        def = scaledDef(def, (def.numbers.stats.maxHealth ?? 100) * 0.65);
      } else if (F.kind === 'shadow') {
        name = `Shadow ${first}`;
      }
      const f = m.spawnFighter(def, name, m.spawns[spots[i]], fo.alt);
      f.controller = new BotController(F.difficulty);
      if (F.kind === 'boss') {
        f.rig.sizeMult = BOSS.size;
        this.bossF = f;
      }
      this.foes.push(f);
      cards.push({ def, name, tag: F.kind === 'shadow' ? 'Your own reflection' : F.kind === 'boss' ? 'The Black Sun · Final Boss' : def.title });
    });
    m.camRig.snapBehind(this.player.facing);
    m.frozen = true;
    m.hud.vsCard({ header: F.kind === 'boss' ? 'FINAL BATTLE' : `ARCADE · FIGHT ${F.step + 1} OF ${F.total}`, title: F.title, stage: getStage(F.stage).name.toUpperCase(), left: pdef, right: cards }, 2.8);
    m.after(2.9, () => countdown(m, () => (this.startT = m.time)));
  }

  update(): void {
    const b = this.bossF;
    if (!b || !b.alive || this.over) return;
    const hp = b.health / b.maxHealth;
    if (this.phase === 1 && hp < 0.66) this.enterPhase(2);
    else if (this.phase === 2 && hp < 0.33) this.enterPhase(3);
  }

  /** The boss sheds its restraint: a roar that throws you back, armor, and (phase 3) minions. */
  private enterPhase(n: number): void {
    const m = this.m;
    const b = this.bossF!;
    this.phase = n;
    m.hud.callout(n === 2 ? 'THE ECLIPSE DEEPENS' : 'TOTAL ECLIPSE', 0xc88aff, 2);
    m.slowmo(0.35, 0.6);
    m.camRig.addTrauma(0.5);
    m.vfx.shockwave(b.pos.clone().setY(b.groundY + 0.08), 0xb06aff, 18, 0.6);
    m.vfx.shockwave(b.chest(), 0xffd8ff, 7, 0.35);
    m.vfx.ripple(b.chest(), 1);
    m.audio.play('awaken', { pos: b.pos });
    m.audio.play('sonicBoom', { pos: b.pos, pitch: 0.6 });
    const p = this.player;
    if (p.alive && p.pos.distanceTo(b.pos) < 9) m.combat.hazardHit(p, { name: 'Eclipse Roar', damage: 5, from: b.pos, knockback: 16, lift: 9, color: 0xc88aff });
    b.armorTimer = 2.5;
    // Phase 3 hands the boss its Awakening; you get a little meter for the push.
    if (n === 3) b.meter = 100;
    p.gainMeter(25);
    b.cooldowns.clear();
    b.rig.sizeMult = n === 2 ? 1.55 : 1.65;
    if (n === 3) {
      if (b.def.mods) b.def.mods.damageMult = (b.def.mods.damageMult ?? 1) * (BOSS.enraged / BOSS.damageMult);
      const taken = [b.def, p.def];
      pickBots(2, taken).forEach((pk, i) => {
        const a = Math.atan2(b.pos.z, b.pos.x) + (i ? 0.6 : -0.6);
        const at = new THREE.Vector3(Math.cos(a) * 12, 1.2, Math.sin(a) * 12);
        const f = m.spawnFighter(scaledDef(pk.def, BOSS.minionHp), `Shade of ${pk.def.name.split(' ')[0]}`, at, true);
        f.controller = new BotController('medium');
        f.markSpawned();
        m.vfx.shockwave(at.clone().setY(0.08), 0xb06aff, 4, 0.4);
        this.minions.push(f);
      });
    }
  }

  countsKO(): boolean {
    return !this.over;
  }

  onKO(victim: Fighter): void {
    if (this.over) return;
    if (victim === this.player) this.end(false, victim);
    else if (this.foes.every((f) => !f.alive)) this.end(true, victim);
  }

  private end(won: boolean, victim?: Fighter): void {
    this.over = true;
    const m = this.m;
    const p = this.player;
    const F = this.fight;
    if (won) p.victory = true;
    if (victim) m.finisher(victim, won ? p : null);
    m.hud.banner(won ? (F.kind === 'boss' ? 'ECLIPSE BROKEN!' : 'STAGE CLEAR!') : 'DEFEAT', won ? 0xffd04a : 0xff5a3a, 2.8);
    m.audio.play(won ? 'victory' : 'defeat');
    m.after(1.4, () => (m.frozen = true));
    const time = m.time - this.startT;
    m.after(3.2, () => {
      const sc = scoreFight(F, { won, time, hp01: Math.max(0, p.health) / p.maxHealth, maxCombo: p.stats.maxCombo, perfect: p.stats.taken <= 0 });
      const rows = m.results().map((r) => ({ ...r, winner: won ? r.isPlayer : !r.isPlayer }));
      m.finish({
        mode: 'arcade',
        title: won ? (F.kind === 'boss' ? 'ARCADE CLEAR' : 'STAGE CLEAR') : 'DEFEAT',
        subtitle: `Fight ${F.step + 1} of ${F.total} · ${F.title}`,
        playerWon: won,
        rows,
        arcade: { won, score: sc.score, breakdown: sc.breakdown, time },
      });
    });
  }

  boss(): BossInfo | null {
    const b = this.bossF;
    if (!b || this.over) return null;
    return { fighter: b, label: 'FINAL BOSS', phase: this.phase, phases: 3, marks: [0.33, 0.66], color: 0xb06aff };
  }

  hud(): { title: string; lines: HudLine[] } {
    const F = this.fight;
    const lines: HudLine[] = this.foes
      .filter((f) => f !== this.bossF)
      .map((f) => ({ text: `${f.name} ${f.alive ? `${Math.max(0, Math.round((f.health / f.maxHealth) * 100))}%` : '✕'}`, color: f.color }));
    return { title: `ARCADE ${F.step + 1}/${F.total} · ${F.title.toUpperCase()}`, lines };
  }
}

// ---------------------------------------------------------------------------
/** Endless waves; one life, a breather and some health between waves, a boss every fifth. */
class SurvivalMode implements ModeRules {
  wave = 0;
  private player!: Fighter;
  private enemies: Fighter[] = [];
  private elite: Fighter | null = null;
  private breakT = 0;
  private over = false;
  private kos = 0;
  private startT = 0;
  constructor(
    private m: Match,
    private cfg: MatchConfig,
  ) {}

  start(): void {
    const m = this.m;
    const pdef = getChar(this.cfg.playerChar!);
    this.player = m.spawnFighter(pdef, 'You', new THREE.Vector3(0, 1.2, 6), false, this.cfg.skin);
    setupPlayer(m, this.player);
    this.player.facing = Math.PI;
    m.camRig.snapBehind(Math.PI);
    m.hud.banner('SURVIVAL', 0xffd04a, 1.3);
    m.frozen = true;
    m.after(1.2, () =>
      countdown(m, () => {
        this.startT = m.time;
        this.nextWave();
      }),
    );
  }

  private waveDifficulty(w: number): Difficulty {
    return w <= 3 ? 'easy' : w <= 7 ? 'medium' : 'hard';
  }

  private nextWave(): void {
    const m = this.m;
    this.wave++;
    const w = this.wave;
    // Clean out last wave's bodies (nothing of theirs is left in flight).
    for (const f of this.enemies) m.removeFighter(f);
    this.enemies = [];
    this.elite = null;
    const p = this.player;
    if (p.lastAttacker && !m.fighters.includes(p.lastAttacker)) p.lastAttacker = null;
    const bossWave = w % 5 === 0;
    const dmg = Math.min(1.6, 1 + Math.max(0, w - 6) * 0.05);
    const hp = 100 * (0.7 + Math.min(w, 14) * 0.04);
    const count = bossWave ? Math.floor(w / 10) : Math.min(4, 1 + Math.floor(w / 3));
    const diff = this.waveDifficulty(w);
    const spawnAt = (i: number, n: number) => {
      const base = Math.atan2(-p.pos.z, -p.pos.x);
      const a = base + (n > 1 ? (i / (n - 1) - 0.5) * 1.6 : 0) + rand(-0.15, 0.15);
      return new THREE.Vector3(Math.cos(a) * 15, 1.2, Math.sin(a) * 15);
    };
    const names = botNames(count + 1);
    const total = count + (bossWave ? 1 : 0);
    if (bossWave) {
      const pool = BOT_POOL.filter((c) => c.id !== 'magnus' && c.id !== p.def.id);
      const def = makeBoss(pick(pool.length ? pool : BOT_POOL), 1.6 + w * 0.08, 'Elite');
      def.mods = { ...def.mods, damageMult: (def.mods?.damageMult ?? 1) * dmg };
      const b = m.spawnFighter(def, def.name, spawnAt(0, total), false);
      b.controller = new BotController(w >= 10 ? 'hard' : 'medium');
      b.rig.sizeMult = 1.3;
      b.markSpawned();
      this.elite = b;
      this.enemies.push(b);
    }
    pickBots(count, [p.def]).forEach((pk, i) => {
      const f = m.spawnFighter(scaledDef(pk.def, hp, dmg), names[i], spawnAt(i + (bossWave ? 1 : 0), total), pk.alt);
      f.controller = new BotController(diff);
      f.markSpawned();
      this.enemies.push(f);
    });
    for (const f of this.enemies) m.vfx.shockwave(f.pos.clone().setY(0.08), 0xffd04a, 3, 0.4);
    m.hud.banner(bossWave ? `WAVE ${w} · ELITE` : `WAVE ${w}`, bossWave ? 0xc88aff : 0xffffff, 1.4);
    m.audio.play('fight', { vol: 0.7 });
  }

  update(dt: number): void {
    if (this.over || !this.wave) return;
    const m = this.m;
    if (this.breakT > 0) {
      this.breakT -= dt;
      if (this.breakT <= 0) this.nextWave();
      return;
    }
    if (this.enemies.length && this.enemies.every((f) => !f.alive)) {
      // Wave clear: breathe, heal a little, refresh cooldowns.
      const p = this.player;
      const heal = Math.min(40, p.maxHealth - p.health);
      p.health += heal;
      p.cooldowns.clear();
      p.gainMeter(20);
      m.projectiles.clear();
      m.hud.callout(`WAVE ${this.wave} CLEAR`, 0x8fe870, 1.8);
      if (heal > 0) m.hud.popup(`+${Math.round(heal)}`, p.pos.clone().setY(p.pos.y + 1), 0x8fe870, 'big');
      m.vfx.shockwave(p.pos.clone().setY(p.groundY + 0.05), 0x8fe870, 3, 0.45);
      m.audio.play('recover', { pos: p.pos });
      this.breakT = 4;
    }
  }

  countsKO(): boolean {
    return !this.over;
  }

  onKO(victim: Fighter, killer: Fighter | null): void {
    if (this.over) return;
    if (victim !== this.player) {
      if (killer === this.player || this.enemies.includes(victim)) this.kos++;
      return;
    }
    this.over = true;
    const m = this.m;
    const cleared = this.wave - 1;
    m.finisher(victim, killer);
    m.hud.banner(`WAVE ${this.wave}`, 0xff5a3a, 2.6);
    m.audio.play('defeat');
    m.after(0.6, () => (m.frozen = true));
    const time = m.time - this.startT;
    m.after(3, () => {
      const rows = m.results().filter((r) => r.isPlayer);
      m.finish({
        mode: 'survival',
        title: 'SURVIVAL OVER',
        subtitle: `Reached wave ${this.wave} · ${this.kos} KOs`,
        playerWon: cleared >= 5,
        rows,
        survival: { wave: this.wave, cleared, kos: this.kos, time },
      });
    });
  }

  boss(): BossInfo | null {
    const b = this.elite;
    if (!b || !b.alive || this.over) return null;
    return { fighter: b, label: `WAVE ${this.wave} ELITE`, phase: 1, phases: 1, marks: [], color: 0xc88aff };
  }

  hud(): { title: string; lines: HudLine[] } {
    const left = this.enemies.filter((f) => f.alive).length;
    const lines: HudLine[] = [
      { text: this.breakT > 0 ? `Next wave in ${Math.ceil(this.breakT)}` : `${left} foe${left === 1 ? '' : 's'} left`, color: 0xffffff },
      { text: `KOs ${this.kos}`, color: 0xffd04a, highlight: true },
    ];
    return { title: `SURVIVAL · WAVE ${Math.max(1, this.wave)}`, lines };
  }
}

// ---------------------------------------------------------------------------
class AttractMode implements ModeRules {
  constructor(private m: Match) {}
  start(): void {
    const m = this.m;
    const names = botNames(6);
    pickBots(6, []).forEach((b, i) => {
      const f = m.spawnFighter(b.def, names[i], m.spawns[i], b.alt);
      f.controller = new BotController(i % 2 ? 'medium' : 'hard');
    });
  }
  update(dt: number): void {
    for (const f of this.m.fighters) {
      if (f.alive) continue;
      f.respawnTimer -= dt;
      if (f.respawnTimer <= 0) f.respawn(this.m.safeSpawn());
    }
  }
  onKO(): void {
    for (const f of this.m.fighters) if (f.stats.kos > 50) f.stats.kos = 0;
  }
  hud(): { title: string; lines: HudLine[] } {
    return { title: '', lines: [] };
  }
}

export function createMode(m: Match, cfg: MatchConfig): ModeRules {
  switch (cfg.mode) {
    case 'ffa':
      return new FFAMode(m, cfg);
    case 'duel':
      return new DuelMode(m, cfg);
    case 'training':
      return new TrainingMode(m, cfg);
    case 'couch':
      return new CouchMode(m, cfg);
    case 'arcade':
      return new ArcadeMode(m, cfg);
    case 'survival':
      return new SurvivalMode(m, cfg);
    case 'tutorial':
      return new TutorialMode(m, cfg);
    case 'versus':
      return new VersusMode(m, cfg);
    default:
      return new AttractMode(m);
  }
}
