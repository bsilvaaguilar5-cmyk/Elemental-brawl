// ============================================================================
// The player's saved profile: lifetime stats, XP, unlocks and cosmetic
// choices. Stored alongside settings; everything read from disk is sanitized.
// ============================================================================

export interface PlayerProfile {
  xp: number;
  matches: number;
  wins: number;
  kos: number;
  deaths: number;
  damage: number;
  bestCombo: number;
  ringOuts: number;
  counters: number;
  reactions: number;
  skillCombos: number;
  ultimates: number;
  wallKicks: number;
  pursuits: number;
  hazardKOs: number;
  /** Matches played / won per fighter id. */
  charPlays: Record<string, number>;
  charWins: Record<string, number>;
  /** Wins per stage id. */
  stageWins: Record<string, number>;
  arcadeClears: number;
  arcadeBestScore: number;
  /** Best letter grade (S..D), '' if never cleared. */
  arcadeBestRank: string;
  survivalBest: number;
  /** Achievement id → unix ms when unlocked. */
  achievements: Record<string, number>;
  /** Equipped title id. */
  title: string;
  /** Equipped skin per fighter id. */
  skins: Record<string, string>;
  tutorialDone: boolean;
}

export const DEFAULT_PROFILE: PlayerProfile = {
  xp: 0,
  matches: 0,
  wins: 0,
  kos: 0,
  deaths: 0,
  damage: 0,
  bestCombo: 0,
  ringOuts: 0,
  counters: 0,
  reactions: 0,
  skillCombos: 0,
  ultimates: 0,
  wallKicks: 0,
  pursuits: 0,
  hazardKOs: 0,
  charPlays: {},
  charWins: {},
  stageWins: {},
  arcadeClears: 0,
  arcadeBestScore: 0,
  arcadeBestRank: '',
  survivalBest: 0,
  achievements: {},
  title: 'rookie',
  skins: {},
  tutorialDone: false,
};

const COUNTERS = ['xp', 'matches', 'wins', 'kos', 'deaths', 'damage', 'bestCombo', 'ringOuts', 'counters', 'reactions', 'skillCombos', 'ultimates', 'wallKicks', 'pursuits', 'hazardKOs', 'arcadeClears', 'arcadeBestScore', 'survivalBest'] as const;

function count(v: unknown): number {
  return typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function numMap(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (/^[\w-]{1,40}$/.test(k) && count(x)) out[k] = count(x);
  return out;
}

function strMap(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (/^[\w-]{1,40}$/.test(k) && typeof x === 'string' && /^[\w-]{1,24}$/.test(x)) out[k] = x;
  return out;
}

export function sanitizeProfile(raw: unknown): PlayerProfile {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const p: PlayerProfile = { ...DEFAULT_PROFILE, charPlays: {}, charWins: {}, stageWins: {}, achievements: {}, skins: {} };
  for (const k of COUNTERS) p[k] = count(r[k]);
  p.charPlays = numMap(r.charPlays);
  p.charWins = numMap(r.charWins);
  p.stageWins = numMap(r.stageWins);
  p.achievements = numMap(r.achievements);
  p.skins = strMap(r.skins);
  p.arcadeBestRank = typeof r.arcadeBestRank === 'string' && /^[SABCD]?$/.test(r.arcadeBestRank) ? r.arcadeBestRank : '';
  p.title = typeof r.title === 'string' && /^[\w-]{1,24}$/.test(r.title) ? r.title : 'rookie';
  p.tutorialDone = r.tutorialDone === true;
  return p;
}
