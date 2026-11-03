import { BOT_POOL, getChar } from '../characters/registry';
import { pick } from '../core/math';
import type { CharacterDef } from '../characters/types';
import type { CharId } from '../combat/types';
import type { Difficulty } from '../config/characters';
import type { StageId } from '../world/stages';

// ============================================================================
// Arcade: a six-fight ladder across the stages that ends with a boss on the
// Eclipse Throne. Each fight is its own Match; the run (score, continues,
// which fight is next) lives here between them.
// ============================================================================

export type FightKind = 'duel' | 'double' | 'shadow' | 'boss';

export interface ArcadeFoe {
  char: CharId;
  alt: boolean;
}

export interface ArcadeFight {
  step: number;
  total: number;
  kind: FightKind;
  stage: StageId;
  difficulty: Difficulty;
  title: string;
  foes: ArcadeFoe[];
}

export interface ArcadeRun {
  char: CharId;
  base: Difficulty;
  fights: ArcadeFight[];
  step: number;
  score: number;
  continues: number;
  /** Score of each cleared fight. */
  cleared: number[];
}

/** One finished arcade fight, as shown on the results screen. */
export interface ArcadeOutcome {
  won: boolean;
  fight: ArcadeFight;
  score: number;
  breakdown: [string, number][];
  total: number;
  final: boolean;
  rank: string | null;
}

const LADDER: { kind: FightKind; stage: StageId; title: string; tier: number }[] = [
  { kind: 'duel', stage: 'plaza', title: 'Opening Bout', tier: 0 },
  { kind: 'duel', stage: 'verdant', title: 'Into the Ruins', tier: 1 },
  { kind: 'double', stage: 'frostfall', title: 'Double Trouble', tier: 1 },
  { kind: 'duel', stage: 'stormspire', title: 'Eye of the Storm', tier: 2 },
  { kind: 'shadow', stage: 'caldera', title: 'Shadow Self', tier: 2 },
  // The boss leans on health, armor and phases rather than reflexes.
  { kind: 'boss', stage: 'throne', title: 'The Eclipse', tier: 1 },
];

const TIERS: Record<Difficulty, Difficulty[]> = {
  easy: ['easy', 'easy', 'medium'],
  medium: ['easy', 'medium', 'hard'],
  hard: ['medium', 'hard', 'hard'],
};

export function newArcadeRun(char: CharId, base: Difficulty): ArcadeRun {
  const used = new Set<string>([char]);
  // Magnus resizes himself, which would fight the boss scale.
  const foe = (boss = false): ArcadeFoe => {
    const pool = BOT_POOL.filter((c) => !used.has(c.id) && (!boss || c.id !== 'magnus'));
    const def = pool.length ? pick(pool) : pick(BOT_POOL);
    used.add(def.id);
    return { char: def.id, alt: def.id === char };
  };
  const fights = LADDER.map((L, step): ArcadeFight => {
    let foes: ArcadeFoe[];
    if (L.kind === 'double') foes = [foe(), foe()];
    else if (L.kind === 'shadow') foes = [{ char, alt: true }];
    else foes = [foe(L.kind === 'boss')];
    return { step, total: LADDER.length, kind: L.kind, stage: L.stage, difficulty: TIERS[base][L.tier], title: L.title, foes };
  });
  return { char, base, fights, step: 0, score: 0, continues: 0, cleared: [] };
}

/** Boss health, weight and damage over a regular fighter. */
export const BOSS = { hpMult: 2.3, weightMult: 1.6, damageMult: 1, size: 1.45, enraged: 1.15, minionHp: 35 } as const;

/**
 * A boss copy of a fighter: more health, heavier, harder hitting. The copy is
 * a fresh object so its numbers can change mid-fight (phases) without
 * touching the roster entry.
 */
export function makeBoss(base: CharacterDef, hpMult: number = BOSS.hpMult, label = 'Eclipse'): CharacterDef {
  const stats = base.numbers.stats;
  return {
    ...base,
    name: `${label} ${base.name.split(' ')[0]}`,
    title: label === 'Eclipse' ? 'The Black Sun' : base.title,
    numbers: { ...base.numbers, stats: { ...stats, maxHealth: Math.round((stats.maxHealth ?? 100) * hpMult), weight: stats.weight * BOSS.weightMult } },
    mods: { ...base.mods, damageMult: (base.mods?.damageMult ?? 1) * BOSS.damageMult },
  };
}

/** A weaker copy (Double Trouble foes, Survival chaff, boss minions). */
export function scaledDef(base: CharacterDef, hp: number, damageMult = 1): CharacterDef {
  const stats = base.numbers.stats;
  return {
    ...base,
    numbers: { ...base.numbers, stats: { ...stats, maxHealth: Math.round(hp) } },
    mods: { ...base.mods, damageMult: (base.mods?.damageMult ?? 1) * damageMult },
  };
}

const DIFF_MULT: Record<Difficulty, number> = { easy: 0.7, medium: 1, hard: 1.4 };

/** Score for one fight. */
export function scoreFight(fight: ArcadeFight, o: { won: boolean; time: number; hp01: number; maxCombo: number; perfect: boolean }): { score: number; breakdown: [string, number][] } {
  if (!o.won) return { score: 0, breakdown: [] };
  const rows: [string, number][] = [
    ['Victory', fight.kind === 'boss' ? 4000 : 2000],
    ['Health left', Math.round(o.hp01 * 1500)],
    ['Speed', Math.round(Math.max(0, 120 - o.time) * 15)],
    ['Best combo', o.maxCombo * 60],
  ];
  if (o.perfect) rows.push(['PERFECT', 2000]);
  const raw = rows.reduce((a, r) => a + r[1], 0);
  const mult = DIFF_MULT[fight.difficulty];
  if (mult !== 1) rows.push([`${fight.difficulty.toUpperCase()} ×${mult}`, Math.round(raw * mult) - raw]);
  return { score: Math.round(raw * mult), breakdown: rows };
}

/** Final letter grade for a cleared run. */
export function arcadeRank(run: ArcadeRun): string {
  const avg = run.score / run.fights.length - run.continues * 500;
  return avg >= 6000 ? 'S' : avg >= 4800 ? 'A' : avg >= 3600 ? 'B' : avg >= 2400 ? 'C' : 'D';
}

export function foeDef(f: ArcadeFoe): CharacterDef {
  return getChar(f.char);
}
