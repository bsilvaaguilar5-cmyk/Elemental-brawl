import * as THREE from 'three';
import { getChar } from '../characters/registry';
import { BotController } from '../ai/bot';
import { TAU, rand, shuffle } from '../core/math';
import { botNames, countdown, pickBots, setupPlayer, type HudLine, type ModeRules } from './modes';
import type { Match, MatchConfig, MatchResult, VersusRules } from './match';
import type { Fighter } from '../combat/fighter';

// ============================================================================
// Versus: one ruleset behind Team Battle, Stock, King of the Hill and Custom
// Match. Fighters play alone or in teams (no friendly fire), and win by KOs,
// by being the last side with lives left, or by holding the hill.
// ============================================================================

export const TEAM_COLORS = [0x3a9aff, 0xff4a3a, 0xffc83a, 0x5ad86a];
export const TEAM_NAMES = ['BLUE', 'RED', 'GOLD', 'GREEN'];

/** King of the Hill tuning. */
export const HILL = { radius: 4.5, pointsPerSec: 4, moveEvery: 30, warn: 5 } as const;

type Side = number | Fighter;

export class VersusMode implements ModeRules {
  private R: VersusRules;
  private player!: Fighter;
  private ending = false;
  private startT = 0;
  private started = false;
  private stocks = new Map<Fighter, number>();
  private points = new Map<Side, number>();
  private rings = new Map<Fighter, THREE.Mesh>();
  private ringGeo = new THREE.RingGeometry(0.55, 0.78, 28);
  private ringMats: THREE.MeshBasicMaterial[] = [];
  // King of the Hill
  private hillAt = new THREE.Vector3();
  private hillNext = new THREE.Vector3();
  private hillSpots: THREE.Vector3[] = [];
  private hillIdx = 0;
  private hillT = 0;
  private hillOwner: Side | null = null;
  private hillContested = false;
  private hillGroup: THREE.Group | null = null;
  private hillRingMat: THREE.MeshBasicMaterial | null = null;
  private hillBeamMat: THREE.MeshBasicMaterial | null = null;
  private hillWarned = false;

  constructor(
    private m: Match,
    private cfg: MatchConfig,
  ) {
    this.R = cfg.rules ?? { rule: 'kos', teams: 0, fighters: 6, goal: 10, timeLimit: 0 };
  }

  private side(f: Fighter): Side {
    return this.R.teams ? f.team : f;
  }

  private sideName(s: Side): string {
    return typeof s === 'number' ? `${TEAM_NAMES[s]} TEAM` : s.name.toUpperCase();
  }

  private sideColor(s: Side): number {
    return typeof s === 'number' ? TEAM_COLORS[s] : s.color;
  }

  private sides(): Side[] {
    if (this.R.teams) return Array.from({ length: this.R.teams }, (_, i) => i);
    return this.m.fighters.filter((f) => !f.isDummy);
  }

  start(): void {
    const m = this.m;
    const R = this.R;
    const n = Math.max(2, Math.min(8, R.fighters));
    const T = R.teams;
    const pdef = getChar(this.cfg.playerChar!);
    const names = botNames(n - 1);
    const bots = pickBots(n - 1, [pdef]);
    // Spawn positions: teams start grouped on their own side of the arena.
    const spot = (i: number): THREE.Vector3 => {
      if (!T) return m.spawns[i % m.spawns.length].clone();
      const team = i % T;
      const k = Math.floor(i / T);
      const per = Math.ceil(n / T);
      const a = (team / T) * TAU + Math.PI / 2 + (per > 1 ? (k / (per - 1) - 0.5) * 0.9 : 0);
      return new THREE.Vector3(Math.cos(a) * 13, 1.2, Math.sin(a) * 13);
    };
    this.player = m.spawnFighter(pdef, 'You', spot(0), false, this.cfg.skin);
    setupPlayer(m, this.player);
    bots.forEach((b, i) => {
      const f = m.spawnFighter(b.def, names[i], spot(i + 1), b.alt);
      f.controller = new BotController(this.cfg.difficulty);
    });
    m.fighters.forEach((f, i) => {
      if (T) {
        f.team = i % T;
        f.teamColor = TEAM_COLORS[f.team];
        f.facing = Math.atan2(-f.pos.x, -f.pos.z);
        this.addRing(f);
      }
      if (R.rule === 'stock') this.stocks.set(f, R.goal);
    });
    for (const s of this.sides()) this.points.set(s, 0);
    if (R.rule === 'koth') this.buildHill();
    m.camRig.snapBehind(this.player.facing);
    m.frozen = true;
    const title = R.rule === 'koth' ? 'KING OF THE HILL' : R.rule === 'stock' ? 'STOCK BATTLE' : T ? 'TEAM BATTLE' : 'FREE-FOR-ALL';
    m.hud.banner(title, 0xffd04a, 1.3);
    m.after(1.1, () =>
      countdown(m, () => {
        this.startT = m.time;
        this.started = true;
      }),
    );
  }

  private addRing(f: Fighter): void {
    const mat = new THREE.MeshBasicMaterial({ color: f.teamColor ?? 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
    this.ringMats.push(mat);
    const ring = new THREE.Mesh(this.ringGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 2;
    this.m.scene.add(ring);
    this.rings.set(f, ring);
  }

  // ---- King of the Hill ---------------------------------------------------------
  private buildHill(): void {
    const m = this.m;
    const spots = [new THREE.Vector3(0, 0, 0)];
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * TAU) / 4 + Math.PI / 8;
      spots.push(new THREE.Vector3(Math.cos(a) * 11, 0, Math.sin(a) * 11));
    }
    this.hillSpots = [spots[0], ...shuffle(spots.slice(1))];
    this.hillAt.copy(this.hillSpots[0]);
    this.hillNext.copy(this.hillSpots[1]);
    const g = new THREE.Group();
    this.hillRingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.RingGeometry(HILL.radius - 0.35, HILL.radius, 48), this.hillRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    this.hillBeamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(HILL.radius, HILL.radius, 7, 40, 1, true), this.hillBeamMat);
    beam.position.y = 3.5;
    g.add(ring, beam);
    g.position.copy(this.hillAt);
    m.scene.add(g);
    this.hillGroup = g;
  }

  private moveHill(): void {
    const m = this.m;
    this.hillIdx = (this.hillIdx + 1) % this.hillSpots.length;
    this.hillAt.copy(this.hillSpots[this.hillIdx]);
    this.hillNext.copy(this.hillSpots[(this.hillIdx + 1) % this.hillSpots.length]);
    this.hillGroup?.position.copy(this.hillAt);
    this.hillT = 0;
    this.hillWarned = false;
    m.vfx.shockwave(this.hillAt.clone().setY(0.08), 0xffffff, HILL.radius * 2.2, 0.5);
    m.hud.callout('THE HILL HAS MOVED', 0xffffff, 1.4);
    m.audio.play('teleport', { pos: this.hillAt, vol: 0.8 });
  }

  private updateHill(dt: number): void {
    const m = this.m;
    if (!this.hillGroup) return;
    this.hillT += dt;
    if (!this.hillWarned && this.hillT > HILL.moveEvery - HILL.warn) {
      this.hillWarned = true;
      m.vfx.marker(this.hillNext.clone().setY(0.06), HILL.radius, 0xffffff, HILL.warn);
      m.hud.callout('HILL MOVING SOON', 0xd8ecff, 1.2);
    }
    if (this.hillT >= HILL.moveEvery) this.moveHill();
    const inside = new Set<Side>();
    for (const f of m.fighters) {
      if (!f.alive || f.isDummy) continue;
      if (Math.hypot(f.pos.x - this.hillAt.x, f.pos.z - this.hillAt.z) < HILL.radius && f.pos.y < 4) inside.add(this.side(f));
    }
    this.hillContested = inside.size > 1;
    this.hillOwner = inside.size === 1 ? [...inside][0] : null;
    const col = this.hillContested ? (Math.sin(m.time * 14) > 0 ? 0xffffff : 0xff8a3a) : this.hillOwner !== null ? this.sideColor(this.hillOwner) : 0xffffff;
    this.hillRingMat!.color.setHex(col);
    this.hillBeamMat!.color.setHex(col);
    this.hillBeamMat!.opacity = 0.1 + Math.sin(m.time * 3) * 0.03 + (this.hillOwner !== null ? 0.06 : 0);
    if (this.hillOwner === null || !this.started || this.ending) return;
    const s = this.hillOwner;
    const v = (this.points.get(s) ?? 0) + HILL.pointsPerSec * dt;
    this.points.set(s, v);
    if (Math.random() < dt * 6) m.vfx.burst(this.hillAt.clone().add(new THREE.Vector3(rand(-3, 3), 0.2, rand(-3, 3))), { count: 1, color: this.sideColor(s), color2: 0xffffff, speed: [0.5, 1.5], up: 4, life: [0.5, 0.9], size: [0.06, 0.1], shape: 'spark' });
    if (v >= this.R.goal) this.end(s);
  }

  objective(f: Fighter): { pos: THREE.Vector3; radius: number } | null {
    if (this.R.rule !== 'koth' || !this.started) return null;
    void f;
    return { pos: this.hillAt, radius: HILL.radius };
  }

  // ---- Flow -----------------------------------------------------------------------
  update(dt: number): void {
    const m = this.m;
    // Rings follow their fighters.
    for (const [f, ring] of this.rings) {
      ring.visible = f.alive && f.visual.visible;
      ring.position.set(f.pos.x, Math.max(f.groundY, -2) + 0.05, f.pos.z);
    }
    if (this.R.rule === 'koth') this.updateHill(dt);
    // Respawns
    for (const f of m.fighters) {
      if (f.alive || this.ending) continue;
      if (this.R.rule === 'stock' && (this.stocks.get(f) ?? 0) <= 0) continue;
      f.respawnTimer -= dt;
      if (f.respawnTimer <= 0) {
        f.respawn(m.safeSpawn());
        f.markSpawned();
      }
    }
    // Spectate an ally (or anyone) once you are out of lives.
    if (!this.player.alive && this.R.rule === 'stock' && (this.stocks.get(this.player) ?? 0) <= 0) {
      if (!m.spectate || !m.spectate.alive) m.spectate = m.fighters.find((f) => f.alive && this.player.isAlly(f)) ?? m.fighters.find((f) => f.alive) ?? null;
    }
    // Time limit
    if (this.started && !this.ending && this.R.timeLimit > 0 && m.time - this.startT >= this.R.timeLimit) this.timeUp();
  }

  countsKO(): boolean {
    return !this.ending;
  }

  private score(s: Side): number {
    if (this.R.rule === 'koth') return this.points.get(s) ?? 0;
    const members = this.m.fighters.filter((f) => this.side(f) === s);
    if (this.R.rule === 'stock') return members.reduce((a, f) => a + (this.stocks.get(f) ?? 0), 0);
    return members.reduce((a, f) => a + f.stats.kos, 0);
  }

  onKO(victim: Fighter, killer: Fighter | null): void {
    if (this.ending) return;
    const R = this.R;
    if (R.rule === 'kos') {
      if (!killer || killer === victim) return;
      const s = this.side(killer);
      if (this.score(s) >= R.goal) {
        this.m.finisher(victim, killer);
        this.end(s);
      }
    } else if (R.rule === 'stock') {
      const left = Math.max(0, (this.stocks.get(victim) ?? 1) - 1);
      this.stocks.set(victim, left);
      if (left === 0) {
        this.m.hud.callout(victim.isPlayer ? 'YOU ARE OUT' : `${victim.name.toUpperCase()} IS OUT`, 0xff8a6a, 1.4);
        if (victim.isPlayer) this.m.camRig.addTrauma(0.3);
      }
      const alive = this.sides().filter((s) => this.score(s) > 0);
      if (alive.length <= 1) {
        this.m.finisher(victim, killer);
        this.end(alive[0] ?? null);
      }
    }
  }

  private timeUp(): void {
    const ranked = this.sides()
      .map((s) => ({ s, v: this.score(s) }))
      .sort((a, b) => b.v - a.v);
    const tie = ranked.length > 1 && ranked[0].v === ranked[1].v;
    this.m.hud.callout('TIME!', 0xffffff, 1.2);
    this.end(tie ? null : ranked[0].s);
  }

  private end(winner: Side | null): void {
    if (this.ending) return;
    this.ending = true;
    const m = this.m;
    const won = winner !== null && winner === this.side(this.player);
    for (const f of m.fighters) if (winner !== null && this.side(f) === winner) f.victory = true;
    const label = winner === null ? 'DRAW' : won ? 'VICTORY!' : `${this.sideName(winner)} WINS`;
    m.hud.banner(label, winner === null ? 0xffffff : won ? 0xffd04a : this.sideColor(winner), 3);
    m.audio.play(won ? 'victory' : 'defeat');
    m.after(1.4, () => (m.frozen = true));
    m.after(3.4, () => {
      const rows = m.results().map((r) => {
        const f = m.fighters.find((x) => x.name === r.name)!;
        return { ...r, winner: winner !== null && this.side(f) === winner, team: f.team };
      });
      rows.sort((a, b) => Number(b.winner) - Number(a.winner) || b.kos - a.kos || a.deaths - b.deaths);
      const what = this.R.rule === 'koth' ? 'held the hill' : this.R.rule === 'stock' ? 'outlasted everyone' : `reached ${this.R.goal} KOs`;
      const res: MatchResult = {
        mode: 'versus',
        title: winner === null ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT',
        subtitle: winner === null ? 'Time ran out with the scores level' : `${winner === this.player ? 'You' : this.sideName(winner)} ${what}`,
        playerWon: won,
        rows,
      };
      m.finish(res);
    });
  }

  hud(): { title: string; lines: HudLine[] } {
    const R = this.R;
    const m = this.m;
    const clock = R.timeLimit > 0 && this.started ? ` · ${fmtTime(Math.max(0, R.timeLimit - (m.time - this.startT)))}` : '';
    const rule = R.rule === 'koth' ? `KING OF THE HILL · ${R.goal}` : R.rule === 'stock' ? `STOCK · ${R.goal} LIVES` : `FIRST TO ${R.goal} KOs`;
    const sides = this.sides()
      .map((s) => ({ s, v: this.score(s) }))
      .sort((a, b) => b.v - a.v);
    const mine = this.side(this.player);
    const val = (s: Side, v: number) => (R.rule === 'stock' ? (typeof s === 'number' ? `${v} lives` : '●'.repeat(v) || '✕') : String(Math.floor(v)));
    const lines: HudLine[] = sides.slice(0, 4).map(({ s, v }) => ({
      text: `${typeof s === 'number' ? TEAM_NAMES[s] : s.name}${this.hillOwner === s ? ' ▲' : ''} — ${val(s, v)}`,
      color: this.sideColor(s),
      highlight: s === mine,
    }));
    if (!sides.slice(0, 4).some((x) => x.s === mine)) lines.push({ text: `You — ${val(mine, this.score(mine))}`, color: this.sideColor(mine), highlight: true });
    if (R.rule === 'koth' && this.hillContested) lines.push({ text: 'CONTESTED', color: 0xff8a3a });
    return { title: `${R.teams ? 'TEAMS · ' : ''}${rule}${clock}`, lines };
  }

  dispose(): void {
    for (const r of this.rings.values()) this.m.scene.remove(r);
    this.ringGeo.dispose();
    for (const mt of this.ringMats) mt.dispose();
  }
}

function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}
