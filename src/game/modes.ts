import * as THREE from 'three';
import { ROSTER, BOT_POOL, getChar, randomChar } from '../characters/registry';
import { BotController, DummyController, type DummyMode } from '../ai/bot';
import { pick } from '../core/math';
import { MODES } from '../config/characters';
import type { Match, MatchConfig, MatchResult } from './match';
import type { Fighter } from '../combat/fighter';
import type { MoveDef } from '../combat/types';
import type { CharacterDef, ComboDef } from '../characters/types';

export interface HudLine {
  text: string;
  color?: number;
  highlight?: boolean;
}

export interface ModeRules {
  start(): void;
  update(dt: number): void;
  onKO(victim: Fighter, killer: Fighter | null): void;
  onMoveStart?(f: Fighter, def: MoveDef): void;
  onSkillCombo?(f: Fighter, c: ComboDef): void;
  onKey?(code: string): void;
  /** False once the round/match is decided, so stray KOs don't count. */
  countsKO?(): boolean;
  hud(): { title: string; lines: HudLine[] };
}

const BOT_NAMES = ['Kestrel', 'Bramble', 'Quill', 'Marlo', 'Sable', 'Tobin', 'Wren', 'Ivo', 'Pike', 'Lumen', 'Rook', 'Fennick', 'Corvin', 'Dax', 'Odessa', 'Brin', 'Talia', 'Hollis'];

function botNames(n: number): string[] {
  const pool = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  return pool.slice(0, n);
}

/** Pick characters for bots, giving duplicates alternate palettes. */
function pickBots(n: number, taken: CharacterDef[]): { def: CharacterDef; alt: boolean }[] {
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
function setupPlayer(m: Match, f: Fighter): void {
  f.isPlayer = true;
  m.player = f;
  if (!m.playerController) f.controller = new BotController('hard');
}

function countdown(m: Match, then?: () => void): void {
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
    const player = m.spawnFighter(pdef, 'You', m.spawns[0]);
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
    m.after(0.6, () => (m.frozen = true));
    m.slowmo(0.2, 1.2);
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
    this.player = m.spawnFighter(pdef, 'You', m.spawns[0]);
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
    m.hud.banner('K.O.!', 0xff5a3a, 1.8);
    m.slowmo(0.2, 1.0);
    const w = this.wins.get(winner)!;
    m.after(2.6, () => {
      if (w >= 2) {
        winner.victory = true;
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
  constructor(
    private m: Match,
    private cfg: MatchConfig,
  ) {}

  start(): void {
    const m = this.m;
    const pdef = getChar(this.cfg.playerChar!);
    const p = m.spawnFighter(pdef, 'You', new THREE.Vector3(0, 1.2, 8));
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
    }
  }

  update(dt: number): void {
    const p = this.m.player!;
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
    default:
      return new AttractMode(m);
  }
}
