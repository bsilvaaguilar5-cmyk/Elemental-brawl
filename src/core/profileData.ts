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
  /** Shop currency. */
  shards: number;
  /** Bought shop items ("skin:neon", "emote:dance", "title:highroller"). */
  owned: string[];
  /** Equipped emote id. */
  emote: string;
  /** Today's three daily challenges. */
  daily: { day: string; ids: string[]; progress: number[]; done: boolean[] };
  /** Lifetime counters added in 3.0. */
  items: number;
  challenges: number;
  /** Air combat (4.0): Perfect Impacts, spikes, Sky Chases, air hits, cleared combo trial ids. */
  perfects: number;
  spikes: number;
  skyChases: number;
  airHits: number;
  trials: string[];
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
  shards: 0,
  owned: [],
  emote: 'wave',
  daily: { day: '', ids: [], progress: [], done: [] },
  items: 0,
  challenges: 0,
  perfects: 0,
  spikes: 0,
  skyChases: 0,
  airHits: 0,
  trials: [],
};

const COUNTERS = ['xp', 'matches', 'wins', 'kos', 'deaths', 'damage', 'bestCombo', 'ringOuts', 'counters', 'reactions', 'skillCombos', 'ultimates', 'wallKicks', 'pursuits', 'hazardKOs', 'arcadeClears', 'arcadeBestScore', 'survivalBest', 'shards', 'items', 'challenges', 'perfects', 'spikes', 'skyChases', 'airHits'] as const;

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
  const p: PlayerProfile = { ...DEFAULT_PROFILE, charPlays: {}, charWins: {}, stageWins: {}, achievements: {}, skins: {}, owned: [], trials: [], daily: { day: '', ids: [], progress: [], done: [] } };
  for (const k of COUNTERS) p[k] = count(r[k]);
  p.charPlays = numMap(r.charPlays);
  p.charWins = numMap(r.charWins);
  p.stageWins = numMap(r.stageWins);
  p.achievements = numMap(r.achievements);
  p.skins = strMap(r.skins);
  p.arcadeBestRank = typeof r.arcadeBestRank === 'string' && /^[SABCD]?$/.test(r.arcadeBestRank) ? r.arcadeBestRank : '';
  p.title = typeof r.title === 'string' && /^[\w-]{1,24}$/.test(r.title) ? r.title : 'rookie';
  p.tutorialDone = r.tutorialDone === true;
  const id = (v: unknown) => typeof v === 'string' && /^[\w:-]{1,40}$/.test(v);
  p.trials = Array.isArray(r.trials) ? [...new Set((r.trials as unknown[]).filter((x): x is string => typeof x === 'string' && /^[a-z]{1,20}$/.test(x)))].slice(0, 40) : [];
  p.owned = Array.isArray(r.owned) ? [...new Set((r.owned as unknown[]).filter(id) as string[])].slice(0, 200) : [];
  p.emote = id(r.emote) ? (r.emote as string) : 'wave';
  const d = (r.daily && typeof r.daily === 'object' ? r.daily : {}) as Record<string, unknown>;
  const ids = Array.isArray(d.ids) ? (d.ids as unknown[]).filter(id).slice(0, 3) as string[] : [];
  p.daily = {
    day: typeof d.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.day) ? d.day : '',
    ids,
    progress: ids.map((_, i) => count(Array.isArray(d.progress) ? (d.progress as unknown[])[i] : 0)),
    done: ids.map((_, i) => Array.isArray(d.done) && (d.done as unknown[])[i] === true),
  };
  return p;
}
