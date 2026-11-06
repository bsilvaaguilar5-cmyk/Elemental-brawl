import { settings } from '../core/settings';
import { TRIALS } from './trials';
import { STAGES, type StageId } from '../world/stages';
import { SKINS, getSkin, type SkinId } from '../characters/skins';
import { SHOP_TITLES, countChallenges, owns } from './shop';
import type { PlayerProfile } from '../core/profileData';
import { CUSTOM_IDS } from '../characters/custom/data';
import type { MatchConfig, MatchResult, FighterResult } from './match';

// ============================================================================
// Progression: XP and levels from every match, achievements with titles and
// skins as rewards, and the stage/skin unlock rules. The profile itself lives
// in settings (saved with them).
// ============================================================================

/** XP to go from `level` to `level + 1`. */
export function xpToNext(level: number): number {
  return 250 + (level - 1) * 100;
}

export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let left = xp;
  while (left >= xpToNext(level) && level < 99) {
    left -= xpToNext(level);
    level++;
  }
  return { level, into: left, need: xpToNext(level) };
}

/** What the match did, as achievements see it. */
export interface MatchFacts {
  mode: MatchConfig['mode'];
  won: boolean;
  me: FighterResult | null;
  stage: StageId;
  difficulty: MatchConfig['difficulty'];
  custom: boolean;
  arcadeFinal: boolean;
  arcadeRank: string | null;
  arcadeContinues: number;
  survivalCleared: number;
  teams: number;
  rule: string;
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  xp: number;
  /** Title awarded with it. */
  title?: string;
  check(p: PlayerProfile, m: MatchFacts | null): boolean;
}

const open = STAGES.filter((s) => !s.secret);

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_win', name: 'First Victory', desc: 'Win any match.', xp: 100, check: (p) => p.wins >= 1 },
  { id: 'ffa_win', name: 'Brawl Champion', desc: 'Win a Free-for-All.', xp: 100, check: (_p, m) => !!m && m.mode === 'ffa' && m.won },
  { id: 'duel_win', name: 'Duelist', desc: 'Win a 1v1 Duel.', xp: 100, check: (_p, m) => !!m && m.mode === 'duel' && m.won },
  { id: 'flawless', name: 'Untouchable', desc: 'Win a Duel or Arcade fight without taking damage.', xp: 250, title: 'untouchable', check: (_p, m) => !!m && (m.mode === 'duel' || m.mode === 'arcade') && m.won && (m.me?.taken ?? 1) <= 0 },
  { id: 'arcade_clear', name: 'Ladder Climber', desc: 'Clear Arcade mode.', xp: 500, title: 'champion', check: (p) => p.arcadeClears >= 1 },
  { id: 'arcade_hard', name: 'Hardened', desc: 'Clear Arcade on Hard.', xp: 500, check: (_p, m) => !!m && m.arcadeFinal && m.difficulty === 'hard' },
  { id: 'arcade_nocont', name: 'One Credit', desc: 'Clear Arcade without using a continue.', xp: 400, check: (_p, m) => !!m && m.arcadeFinal && m.arcadeContinues === 0 },
  { id: 'arcade_s', name: 'Sun Eater', desc: 'Earn an S rank in Arcade.', xp: 600, title: 'blacksun', check: (p) => p.arcadeBestRank === 'S' },
  { id: 'survival_5', name: 'Holding the Line', desc: 'Clear 5 waves in Survival.', xp: 150, check: (p) => p.survivalBest >= 5 },
  { id: 'survival_10', name: 'Last One Standing', desc: 'Clear 10 waves in Survival.', xp: 300, check: (p) => p.survivalBest >= 10 },
  { id: 'survival_20', name: 'Unbreakable', desc: 'Clear 20 waves in Survival.', xp: 600, title: 'unbreakable', check: (p) => p.survivalBest >= 20 },
  { id: 'combo_10', name: 'Combo Artist', desc: 'Land a 10-hit combo.', xp: 100, check: (p) => p.bestCombo >= 10 },
  { id: 'combo_20', name: 'Combo Maestro', desc: 'Land a 20-hit combo.', xp: 300, title: 'maestro', check: (p) => p.bestCombo >= 20 },
  { id: 'skill_combo', name: 'Linked Up', desc: 'Land a skill combination.', xp: 50, check: (p) => p.skillCombos >= 1 },
  { id: 'skill_combo_25', name: 'Chain Master', desc: 'Land 25 skill combinations.', xp: 250, title: 'stormcaller', check: (p) => p.skillCombos >= 25 },
  { id: 'ringout', name: 'Out of Bounds', desc: 'Ring out an opponent.', xp: 100, check: (p) => p.ringOuts >= 1 },
  { id: 'hazard_ko', name: 'Act of Nature', desc: 'KO an opponent with a stage hazard.', xp: 150, check: (p) => p.hazardKOs >= 1 },
  { id: 'ultimate', name: 'Ultimate Power', desc: 'Unleash an ultimate.', xp: 50, check: (p) => p.ultimates >= 1 },
  { id: 'counters_10', name: 'Read Like a Book', desc: 'Land 10 counters.', xp: 150, check: (p) => p.counters >= 10 },
  { id: 'reactions_50', name: 'Elemental Chemist', desc: 'Trigger 50 elemental reactions.', xp: 200, check: (p) => p.reactions >= 50 },
  { id: 'wallkick_20', name: 'Wall Runner', desc: 'Kick off the dome 20 times.', xp: 150, check: (p) => p.wallKicks >= 20 },
  { id: 'pursuit_20', name: 'Relentless', desc: 'Chase down 20 launched foes with a pursuit dash.', xp: 150, check: (p) => p.pursuits >= 20 },
  { id: 'kos_100', name: 'Centurion', desc: 'Score 100 KOs.', xp: 300, title: 'centurion', check: (p) => p.kos >= 100 },
  { id: 'kos_500', name: 'Legend of the Arena', desc: 'Score 500 KOs.', xp: 800, title: 'legend', check: (p) => p.kos >= 500 },
  { id: 'matches_25', name: 'Regular', desc: 'Play 25 matches.', xp: 200, check: (p) => p.matches >= 25 },
  { id: 'world_tour', name: 'World Tour', desc: `Win on all ${open.length} open stages.`, xp: 400, title: 'globetrotter', check: (p) => open.every((s) => (p.stageWins[s.id] ?? 0) > 0) },
  { id: 'overgrown', name: 'Overgrown', desc: 'Win 10 matches on Verdant Ruins.', xp: 200, check: (p) => (p.stageWins.verdant ?? 0) >= 10 },
  { id: 'versatile', name: 'Versatile', desc: 'Win with 8 different fighters.', xp: 400, title: 'jack', check: (p) => Object.keys(p.charWins).length >= 8 },
  { id: 'inventor', name: 'Inventor', desc: 'Win a match with a fighter you made.', xp: 150, check: (_p, m) => !!m && m.won && m.custom },
  { id: 'couch', name: 'Couch Rivals', desc: 'Play a Local 1v1 match.', xp: 50, check: (_p, m) => !!m && m.mode === 'couch' },
  { id: 'tutorial', name: 'Fresh Recruit', desc: 'Finish the tutorial.', xp: 150, check: (p) => p.tutorialDone },
  { id: 'level_10', name: 'Seasoned', desc: 'Reach level 10.', xp: 0, title: 'veteran', check: (p) => levelOf(p.xp).level >= 10 },
  { id: 'level_25', name: 'Grandmaster', desc: 'Reach level 25.', xp: 0, title: 'grandmaster', check: (p) => levelOf(p.xp).level >= 25 },
  { id: 'daily10', name: 'Daily Grind', desc: 'Complete 10 daily challenges.', xp: 300, title: 'grinder', check: (p) => p.challenges >= 10 },
  { id: 'collector', name: 'Collector', desc: 'Own 5 shop items.', xp: 200, check: (p) => p.owned.length >= 5 },
  { id: 'teamwin', name: 'Team Player', desc: 'Win a Team Battle, Team Stock or Team Hill match.', xp: 150, check: (_p, m) => !!m && m.won && m.teams > 0 },
  { id: 'hill', name: 'King of the Hill', desc: 'Win a King of the Hill match.', xp: 150, check: (_p, m) => !!m && m.won && m.rule === 'koth' },
  { id: 'items25', name: 'Scavenger', desc: 'Pick up 25 items.', xp: 150, check: (p) => p.items >= 25 },
  { id: 'newblood', name: 'New Blood', desc: 'Win with Ferra and with Calla.', xp: 200, check: (p) => (p.charWins.ferra ?? 0) > 0 && (p.charWins.calla ?? 0) > 0 },
  { id: 'perfect_1', name: 'On the Beat', desc: 'Land a Perfect Impact in a match.', xp: 100, check: (p) => p.perfects >= 1 },
  { id: 'perfect_50', name: 'Metronome', desc: 'Land 50 Perfect Impacts.', xp: 400, title: 'metronome', check: (p) => p.perfects >= 50 },
  { id: 'spike_25', name: 'Meteor Shower', desc: 'Spike 25 foes into the floor.', xp: 250, check: (p) => p.spikes >= 25 },
  { id: 'skychase_20', name: 'Skybound', desc: 'Sky Chase 20 launched foes.', xp: 200, check: (p) => p.skyChases >= 20 },
  { id: 'air_200', name: 'Cloud Walker', desc: 'Land 200 basic hits in the air.', xp: 300, title: 'aerialist', check: (p) => p.airHits >= 200 },
  { id: 'trials_3', name: 'Student of the Air', desc: 'Clear 3 combo trials in the Training Room.', xp: 150, check: (p) => p.trials.length >= 3 },
  { id: 'trials_all', name: 'Combo Scholar', desc: 'Clear every combo trial in the Training Room.', xp: 500, title: 'scholar', check: (p) => TRIALS.every((t) => p.trials.includes(t.id)) },
];

export interface TitleDef {
  id: string;
  name: string;
  how: string;
}

export const TITLES: TitleDef[] = [
  { id: 'rookie', name: 'Rookie', how: 'Where everyone starts.' },
  { id: 'brawler', name: 'Brawler', how: 'Reach level 5.' },
  ...ACHIEVEMENTS.filter((a) => a.title).map((a) => ({ id: a.title!, name: titleName(a.title!), how: `${a.name}: ${a.desc}` })),
];

function titleName(id: string): string {
  return (
    {
      untouchable: 'The Untouchable',
      champion: 'Arcade Champion',
      blacksun: 'Black Sun',
      unbreakable: 'The Unbreakable',
      maestro: 'Combo Maestro',
      stormcaller: 'Stormcaller',
      centurion: 'Centurion',
      legend: 'Arena Legend',
      globetrotter: 'Globetrotter',
      jack: 'Jack of All Elements',
      veteran: 'Veteran',
      grandmaster: 'Grandmaster',
      grinder: 'The Grinder',
      metronome: 'The Metronome',
      aerialist: 'Aerialist',
      scholar: 'Combo Scholar',
    } as Record<string, string>
  )[id] ?? id;
}

/** Skin unlock rules (classic and rival are always open). */
const SKIN_RULES: Partial<Record<SkinId, (p: PlayerProfile) => boolean>> = {
  gold: (p) => !!p.achievements.arcade_clear,
  eclipse: (p) => !!p.achievements.arcade_nocont,
  glacier: (p) => !!p.achievements.survival_10,
  magma: (p) => levelOf(p.xp).level >= 10,
  wild: (p) => !!p.achievements.overgrown,
  storm: (p) => !!p.achievements.skill_combo_25,
  prism: (p) => levelOf(p.xp).level >= 25,
};

export interface Reward {
  xp: number;
  lines: [string, number][];
  before: ReturnType<typeof levelOf>;
  after: ReturnType<typeof levelOf>;
  xpBefore: number;
  achievements: AchievementDef[];
  unlocks: string[];
  shards: number;
  challenges: { text: string; shards: number }[];
}

class Progress {
  get p(): PlayerProfile {
    return settings.data.profile;
  }

  get level(): number {
    return levelOf(this.p.xp).level;
  }

  skinUnlocked(id: SkinId): boolean {
    if (getSkin(id).price) return owns(`skin:${id}`);
    const rule = SKIN_RULES[id];
    return !rule || rule(this.p);
  }

  skinFor(char: string): SkinId {
    const s = this.p.skins[char] as SkinId | undefined;
    return s && SKINS.some((k) => k.id === s) && this.skinUnlocked(s) ? s : 'classic';
  }

  setSkin(char: string, id: SkinId): void {
    if (!this.skinUnlocked(id)) return;
    this.p.skins[char] = id;
    settings.touch();
  }

  titleUnlocked(id: string): boolean {
    if (id === 'rookie') return true;
    if (id === 'brawler') return this.level >= 5;
    if (SHOP_TITLES.some((t) => t.id === id)) return owns(`title:${id}`);
    const a = ACHIEVEMENTS.find((x) => x.title === id);
    return !!a && !!this.p.achievements[a.id];
  }

  titleName(id = this.p.title): string {
    return TITLES.find((t) => t.id === id)?.name ?? SHOP_TITLES.find((t) => t.id === id)?.name ?? 'Rookie';
  }

  /** Every title (achievement, level and shop ones). */
  allTitles(): { id: string; name: string; how: string }[] {
    return [...TITLES, ...SHOP_TITLES.map((t) => ({ id: t.id, name: t.name, how: `Shop: ${t.price} Shards` }))];
  }

  setTitle(id: string): void {
    if (!this.titleUnlocked(id)) return;
    this.p.title = id;
    settings.touch();
  }

  stageUnlocked(id: StageId): boolean {
    return id !== 'throne' || !!this.p.achievements.arcade_clear;
  }

  /** Mark the tutorial finished (awards its achievement). */
  finishTutorial(): AchievementDef[] {
    this.p.tutorialDone = true;
    const got = this.evaluate(null);
    settings.touch();
    return got;
  }

  /** A combo trial was cleared (Training Room); returns achievements it unlocked. */
  clearTrial(id: string): AchievementDef[] {
    if (!this.p.trials.includes(id)) this.p.trials.push(id);
    const got = this.evaluate(null);
    settings.touch();
    return got;
  }

  /** Fold a finished match into the profile; returns what it earned. */
  record(r: MatchResult, cfg: MatchConfig, stage: StageId): Reward {
    const p = this.p;
    const xpBefore = p.xp;
    const before = levelOf(p.xp);
    const unlockedBefore = this.unlockSnapshot();
    const me = r.rows.find((x) => x.isPlayer) ?? null;
    const lines: [string, number][] = [];
    const add = (label: string, v: number) => {
      v = Math.round(v);
      if (v > 0) lines.push([label, v]);
    };
    const counted = cfg.mode !== 'training' && cfg.mode !== 'attract' && cfg.mode !== 'tutorial';
    if (cfg.mode === 'tutorial' && r.playerWon) {
      if (!p.tutorialDone) add('Tutorial finished', 100);
      p.tutorialDone = true;
    }
    const won = r.playerWon && cfg.mode !== 'couch';
    if (counted) {
      p.matches++;
      if (cfg.playerChar) p.charPlays[cfg.playerChar] = (p.charPlays[cfg.playerChar] ?? 0) + 1;
      if (won) {
        p.wins++;
        if (cfg.playerChar) p.charWins[cfg.playerChar] = (p.charWins[cfg.playerChar] ?? 0) + 1;
        p.stageWins[stage] = (p.stageWins[stage] ?? 0) + 1;
      }
      if (me && cfg.mode !== 'couch') {
        p.kos += me.kos;
        p.deaths += me.deaths;
        p.damage += me.damage;
        p.bestCombo = Math.max(p.bestCombo, me.maxCombo);
        p.ringOuts += me.ringOuts;
        p.counters += me.counters;
        p.reactions += me.reactions;
        p.skillCombos += me.skillCombos;
        p.ultimates += me.ultimates;
        p.wallKicks += me.wallKicks;
        p.pursuits += me.pursuits;
        p.hazardKOs += me.hazardKOs;
        p.items += me.items;
        p.perfects += me.perfects;
        p.spikes += me.spikes;
        p.skyChases += me.skyChases;
        p.airHits += me.airHits;
      }
      // XP
      if (cfg.mode === 'couch') add('Local match', 60);
      else {
        add('Match played', 50);
        if (won) add(cfg.mode === 'arcade' ? 'Fight won' : 'Victory', cfg.mode === 'ffa' ? 120 : 100);
        if (me) {
          add(`KOs ×${me.kos}`, me.kos * 15);
          add('Damage dealt', me.damage / 10);
          add('Reactions', me.reactions * 3);
          add('Skill combos', me.skillCombos * 8);
          if (me.maxCombo >= 10) add(`${me.maxCombo}-hit combo`, 25 + (me.maxCombo - 10) * 3);
        }
        if (cfg.difficulty === 'hard' && won && cfg.mode !== 'survival') add('Hard bots', 50);
      }
    }
    let arcadeFinal = false;
    if (r.arcade) {
      if (r.arcade.won) add('Arcade score', r.arcade.score / 25);
      if (r.arcade.final) {
        arcadeFinal = true;
        p.arcadeClears++;
        add('Arcade cleared', 400);
        p.arcadeBestScore = Math.max(p.arcadeBestScore, r.arcade.total ?? 0);
        const order = ['S', 'A', 'B', 'C', 'D'];
        const rank = r.arcade.rank ?? 'D';
        if (!p.arcadeBestRank || order.indexOf(rank) < order.indexOf(p.arcadeBestRank)) p.arcadeBestRank = rank;
      }
    }
    if (r.survival) {
      add(`Waves cleared ×${r.survival.cleared}`, r.survival.cleared * 40);
      if (r.survival.cleared > p.survivalBest) {
        if (p.survivalBest > 0) add('New best', 100);
        p.survivalBest = r.survival.cleared;
      }
    }
    const xp = lines.reduce((a, l) => a + l[1], 0);
    p.xp += xp;
    const facts: MatchFacts = {
      mode: cfg.mode,
      won,
      me,
      stage,
      difficulty: cfg.arcadeBase ?? cfg.difficulty,
      custom: !!cfg.playerChar && (CUSTOM_IDS as readonly string[]).includes(cfg.playerChar),
      arcadeFinal,
      arcadeRank: r.arcade?.rank ?? null,
      arcadeContinues: r.arcade?.continues ?? 0,
      survivalCleared: r.survival?.cleared ?? 0,
      teams: cfg.rules?.teams ?? 0,
      rule: cfg.rules?.rule ?? '',
    };
    const achievements = counted ? this.evaluate(facts) : cfg.mode === 'tutorial' ? this.evaluate(null) : [];
    for (const a of achievements) lines.push([`★ ${a.name}`, a.xp]);
    const after = levelOf(p.xp);
    // Level-ups can themselves unlock titles (level_10/25).
    if (after.level !== before.level) for (const a of this.evaluate(facts)) achievements.push(a);
    // Shards: a share of the XP plus any daily challenges this match finished.
    const shardsBefore = p.shards;
    const challenges = counted ? countChallenges(r, cfg, stage, won) : [];
    p.shards += Math.round((p.xp - xpBefore) / 6);
    if (challenges.length) for (const a of this.evaluate(facts)) achievements.push(a);
    const unlocks = this.diffUnlocks(unlockedBefore);
    settings.touch();
    return { xp: p.xp - xpBefore, lines, before, after: levelOf(p.xp), xpBefore, achievements, unlocks, shards: p.shards - shardsBefore, challenges };
  }

  /** Unlock any achievements now met; adds their XP. */
  private evaluate(m: MatchFacts | null): AchievementDef[] {
    const p = this.p;
    const got: AchievementDef[] = [];
    for (const a of ACHIEVEMENTS) {
      if (p.achievements[a.id]) continue;
      if (!a.check(p, m)) continue;
      p.achievements[a.id] = Date.now();
      p.xp += a.xp;
      got.push(a);
    }
    return got;
  }

  private unlockSnapshot(): Set<string> {
    const s = new Set<string>();
    for (const k of SKINS) if (this.skinUnlocked(k.id)) s.add(`skin:${k.id}`);
    for (const t of TITLES) if (this.titleUnlocked(t.id)) s.add(`title:${t.id}`);
    if (this.stageUnlocked('throne')) s.add('stage:throne');
    return s;
  }

  private diffUnlocks(before: Set<string>): string[] {
    const out: string[] = [];
    for (const k of this.unlockSnapshot()) {
      if (before.has(k)) continue;
      const [kind, id] = k.split(':');
      if (kind === 'skin') out.push(`Skin: ${SKINS.find((s) => s.id === id)?.name ?? id}`);
      else if (kind === 'title') out.push(`Title: ${this.titleName(id)}`);
      else out.push('Stage: Eclipse Throne');
    }
    return out;
  }
}

export const progress = new Progress();
