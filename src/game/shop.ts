import { settings } from '../core/settings';
import { SKINS } from '../characters/skins';
import { ROSTER } from '../characters/registry';
import { STAGES } from '../world/stages';
import type { EmoteClip } from '../render/anims';
import type { PlayerProfile } from '../core/profileData';
import type { MatchConfig, MatchResult } from './match';

// ============================================================================
// Shop, emotes and daily challenges. Shards come from every match and from
// challenges; they buy shop skins, emotes and titles.
// ============================================================================

export interface EmoteDef {
  id: string;
  name: string;
  clip: EmoteClip;
  /** Speech bubble shown over the fighter. */
  say: string;
  /** Shards; free emotes have none. */
  price?: number;
}

export const EMOTES: EmoteDef[] = [
  { id: 'wave', name: 'Wave', clip: 'emWave', say: 'Hey!' },
  { id: 'bow', name: 'Bow', clip: 'emBow', say: 'Good fight.' },
  { id: 'flex', name: 'Flex', clip: 'emFlex', say: 'Feel that?', price: 150 },
  { id: 'cheer', name: 'Cheer', clip: 'emCheer', say: 'YES!', price: 150 },
  { id: 'spin', name: 'Victory Spin', clip: 'emSpin', say: 'Too easy!', price: 200 },
  { id: 'beckon', name: 'Come On', clip: 'emBeckon', say: 'Come on!', price: 200 },
  { id: 'laugh', name: 'Laugh', clip: 'emLaugh', say: 'Ha ha ha!', price: 250 },
  { id: 'salute', name: 'Salute', clip: 'emSalute', say: 'Respect.', price: 200 },
  { id: 'flip', name: 'Show-off Flip', clip: 'emFlip', say: 'Ta-da!', price: 300 },
  { id: 'shrug', name: 'Shrug', clip: 'emShrug', say: 'Whatever.', price: 150 },
];

/** Titles sold in the shop (achievement titles live in progress.ts). */
export const SHOP_TITLES: { id: string; name: string; price: number }[] = [
  { id: 'scrapper', name: 'Scrapper', price: 250 },
  { id: 'nightowl', name: 'Night Owl', price: 300 },
  { id: 'artisan', name: 'Artisan', price: 400 },
  { id: 'showstopper', name: 'Showstopper', price: 500 },
  { id: 'highroller', name: 'High Roller', price: 1000 },
];

export type ShopKind = 'skin' | 'emote' | 'title';

export interface ShopItem {
  key: string;
  kind: ShopKind;
  id: string;
  name: string;
  price: number;
}

export function shopItems(): ShopItem[] {
  return [
    ...SKINS.filter((s) => s.price).map((s) => ({ key: `skin:${s.id}`, kind: 'skin' as const, id: s.id, name: s.name, price: s.price! })),
    ...EMOTES.filter((e) => e.price).map((e) => ({ key: `emote:${e.id}`, kind: 'emote' as const, id: e.id, name: e.name, price: e.price! })),
    ...SHOP_TITLES.map((t) => ({ key: `title:${t.id}`, kind: 'title' as const, id: t.id, name: t.name, price: t.price })),
  ];
}

const P = (): PlayerProfile => settings.data.profile;

export function owns(key: string): boolean {
  return P().owned.includes(key);
}

export function emoteUnlocked(id: string): boolean {
  const e = EMOTES.find((x) => x.id === id);
  return !!e && (!e.price || owns(`emote:${id}`));
}

export function equippedEmote(): EmoteDef {
  const id = P().emote;
  return (emoteUnlocked(id) && EMOTES.find((e) => e.id === id)) || EMOTES[0];
}

export function equipEmote(id: string): void {
  if (!emoteUnlocked(id)) return;
  P().emote = id;
  settings.touch();
}

/** Spend Shards on an item. Returns false when unaffordable or already owned. */
export function buy(key: string): boolean {
  const item = shopItems().find((i) => i.key === key);
  const p = P();
  if (!item || owns(key) || p.shards < item.price) return false;
  p.shards -= item.price;
  p.owned.push(key);
  settings.touch();
  return true;
}

// ---------------------------------------------------------------------------
// Daily challenges: three a day from a fixed pool, picked by the date.
// ---------------------------------------------------------------------------
interface ChallengeCtx {
  r: MatchResult;
  cfg: MatchConfig;
  stage: string;
  won: boolean;
}

interface ChallengeDef {
  id: string;
  text: string;
  goal: number;
  shards: number;
  /** How much this match adds. */
  count(c: ChallengeCtx): number;
}

const me = (c: ChallengeCtx) => c.r.rows.find((x) => x.isPlayer);
const openStages = STAGES.filter((s) => !s.secret);
const fighters = ROSTER.filter((c) => !c.custom);

function pool(): ChallengeDef[] {
  const base: ChallengeDef[] = [
    { id: 'win2', text: 'Win 2 matches', goal: 2, shards: 80, count: (c) => (c.won ? 1 : 0) },
    { id: 'kos15', text: 'Score 15 KOs', goal: 15, shards: 80, count: (c) => me(c)?.kos ?? 0 },
    { id: 'combo5', text: 'Land 5 skill combinations', goal: 5, shards: 90, count: (c) => me(c)?.skillCombos ?? 0 },
    { id: 'dmg800', text: 'Deal 800 damage', goal: 800, shards: 80, count: (c) => me(c)?.damage ?? 0 },
    { id: 'react10', text: 'Trigger 10 elemental reactions', goal: 10, shards: 90, count: (c) => me(c)?.reactions ?? 0 },
    { id: 'items6', text: 'Pick up 6 items', goal: 6, shards: 80, count: (c) => me(c)?.items ?? 0 },
    { id: 'wall8', text: 'Kick off the dome 8 times', goal: 8, shards: 70, count: (c) => me(c)?.wallKicks ?? 0 },
    { id: 'combo12', text: 'Land a 12-hit combo', goal: 1, shards: 90, count: (c) => ((me(c)?.maxCombo ?? 0) >= 12 ? 1 : 0) },
    { id: 'surv5', text: 'Clear 5 waves in one Survival run', goal: 1, shards: 110, count: (c) => ((c.r.survival?.cleared ?? 0) >= 5 ? 1 : 0) },
    { id: 'arcade3', text: 'Win 3 Arcade fights', goal: 3, shards: 100, count: (c) => (c.r.arcade?.won ? 1 : 0) },
    { id: 'team', text: 'Win a Team Battle', goal: 1, shards: 100, count: (c) => (c.won && c.cfg.mode === 'versus' && (c.cfg.rules?.teams ?? 0) > 0 && c.cfg.rules?.rule === 'kos' ? 1 : 0) },
    { id: 'hill', text: 'Win King of the Hill', goal: 1, shards: 100, count: (c) => (c.won && c.cfg.rules?.rule === 'koth' ? 1 : 0) },
    { id: 'stock', text: 'Win a Stock Battle', goal: 1, shards: 100, count: (c) => (c.won && c.cfg.rules?.rule === 'stock' ? 1 : 0) },
    { id: 'ult2', text: 'Unleash 2 ultimates', goal: 2, shards: 70, count: (c) => me(c)?.ultimates ?? 0 },
  ];
  for (const s of openStages) base.push({ id: `stage-${s.id}`, text: `Win a match on ${s.name}`, goal: 1, shards: 90, count: (c) => (c.won && c.stage === s.id ? 1 : 0) });
  for (const f of fighters) base.push({ id: `char-${f.id}`, text: `Win a match as ${f.name.split(' ')[0] === 'Super' ? f.name.split(' ')[1] : f.name.split(' ')[0]}`, goal: 1, shards: 90, count: (c) => (c.won && c.cfg.playerChar === f.id ? 1 : 0) });
  return base;
}

let POOL: ChallengeDef[] | null = null;
const getPool = () => (POOL ??= pool());

export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Deterministic pick of three challenges (at most one stage and one fighter challenge). */
function pickFor(day: string): string[] {
  let h = 2166136261;
  for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  const all = getPool();
  const out: string[] = [];
  const kinds = new Set<string>();
  let guard = 0;
  while (out.length < 3 && guard++ < 200) {
    const c = all[Math.floor(rnd() * all.length)];
    const kind = c.id.startsWith('stage-') ? 'stage' : c.id.startsWith('char-') ? 'char' : c.id;
    if (out.includes(c.id) || kinds.has(kind)) continue;
    kinds.add(kind);
    out.push(c.id);
  }
  return out;
}

/** Today's challenges, rolling over at local midnight. */
export function dailies(): { def: ChallengeDef; progress: number; done: boolean }[] {
  const p = P();
  const day = today();
  if (p.daily.day !== day) {
    const ids = pickFor(day);
    p.daily = { day, ids, progress: ids.map(() => 0), done: ids.map(() => false) };
    settings.touch();
  }
  return p.daily.ids.map((id, i) => ({ def: getPool().find((c) => c.id === id) ?? getPool()[0], progress: p.daily.progress[i] ?? 0, done: !!p.daily.done[i] }));
}

/** Count a finished match toward today's challenges; returns the ones it completed. */
export function countChallenges(r: MatchResult, cfg: MatchConfig, stage: string, won: boolean): { text: string; shards: number }[] {
  const list = dailies();
  const p = P();
  const ctx: ChallengeCtx = { r, cfg, stage, won };
  const done: { text: string; shards: number }[] = [];
  list.forEach((c, i) => {
    if (c.done) return;
    const v = Math.min(c.def.goal, c.progress + Math.max(0, Math.round(c.def.count(ctx))));
    p.daily.progress[i] = v;
    if (v >= c.def.goal) {
      p.daily.done[i] = true;
      p.shards += c.def.shards;
      p.challenges++;
      done.push({ text: c.def.text, shards: c.def.shards });
    }
  });
  return done;
}
