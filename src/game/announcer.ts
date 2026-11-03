import { settings } from '../core/settings';
import type { Match } from './match';
import type { Fighter } from '../combat/fighter';

// ============================================================================
// Announcer: big-moment callouts (first blood, multi-KOs, streaks, revenge,
// shutdowns, long combos), shown under the scoreboard and, when the voice is
// on, spoken with the system's speech voice.
// ============================================================================

const STREAKS: [number, string][] = [
  [3, 'ON FIRE'],
  [5, 'UNSTOPPABLE'],
  [8, 'LEGENDARY'],
];
const MULTI = ['', '', 'DOUBLE KO', 'TRIPLE KO', 'QUAD KO', 'MEGA KO'];
const COMBOS: [number, string][] = [
  [10, 'BRUTAL COMBO'],
  [15, 'SAVAGE COMBO'],
  [20, 'INSANE COMBO'],
  [30, 'IMPOSSIBLE'],
];
/** Real seconds between player KOs that still count as one multi-KO. */
const MULTI_WINDOW = 5;

let voice: SpeechSynthesisVoice | null | undefined;

function pickVoice(): SpeechSynthesisVoice | null {
  if (voice !== undefined) return voice;
  try {
    const all = window.speechSynthesis?.getVoices() ?? [];
    if (!all.length) return null;
    const en = all.filter((v) => v.lang.toLowerCase().startsWith('en'));
    const pref = ['Daniel', 'Alex', 'Fred', 'Google UK English Male', 'Microsoft David', 'Aaron', 'Arthur'];
    voice = pref.map((n) => en.find((v) => v.name.includes(n))).find(Boolean) ?? en[0] ?? all[0];
  } catch {
    voice = null;
  }
  return voice;
}

export class Announcer {
  private firstBlood = false;
  private streak = new Map<Fighter, number>();
  private lastKilledBy = new Map<Fighter, Fighter>();
  private multi = 0;
  private multiAt = -99;
  private comboStep = 0;
  private queue: { text: string; color: number }[] = [];
  private gap = 0;

  constructor(private m: Match) {}

  /** Show (and maybe speak) a callout. Queued so two in one frame don't overwrite each other. */
  say(text: string, color = 0xffd04a): void {
    if (this.queue.length < 3) this.queue.push({ text, color });
  }

  /** Interrupt everything queued (the match-deciding KO). */
  priority(text: string, color: number, hold = 2.2): void {
    this.queue.length = 0;
    this.m.hud.callout(text, color, 1.4);
    this.speak(text);
    this.gap = hold;
    this.comboStep = COMBOS.length;
  }

  private involved(f: Fighter | null | undefined): boolean {
    return !!f && (f.isPlayer || this.m.locals.some((L) => L.fighter === f));
  }

  onKO(victim: Fighter, killer: Fighter | null): void {
    const m = this.m;
    if (m.cfg.mode === 'attract' || m.cfg.mode === 'training' || m.cfg.mode === 'tutorial') return;
    const k = killer && killer !== victim ? killer : null;
    const vStreak = this.streak.get(victim) ?? 0;
    this.streak.set(victim, 0);
    if (!k) return;
    const s = (this.streak.get(k) ?? 0) + 1;
    this.streak.set(k, s);
    const mine = this.involved(k);
    if (!this.firstBlood) {
      this.firstBlood = true;
      if (mine || this.involved(victim) || m.cfg.mode === 'ffa') this.say(mine ? 'FIRST BLOOD' : `FIRST BLOOD · ${k.name.toUpperCase()}`, 0xff5a3a);
    }
    if (!mine) {
      this.lastKilledBy.set(victim, k);
      return;
    }
    // Multi-KO window (real time, so slow-mo doesn't stretch it).
    const now = performance.now() / 1000;
    this.multi = now - this.multiAt < MULTI_WINDOW ? this.multi + 1 : 1;
    this.multiAt = now;
    if (this.multi >= 2) this.say(MULTI[Math.min(this.multi, MULTI.length - 1)], 0xff8a3a);
    const st = STREAKS.find(([n]) => n === s);
    if (st) this.say(st[1], 0xffd04a);
    if (this.lastKilledBy.get(k) === victim) {
      this.say('REVENGE', 0xc88aff);
      this.lastKilledBy.delete(k);
    } else if (vStreak >= 3) this.say('SHUTDOWN', 0x7cc8ff);
  }

  update(rawDt: number): void {
    const m = this.m;
    // Long combos by a local player.
    const p = m.player;
    if (p && m.cfg.mode !== 'attract') {
      const hits = p.combo.hits;
      if (hits < 2) this.comboStep = 0;
      else {
        const next = COMBOS[this.comboStep];
        if (next && hits >= next[0]) {
          this.comboStep++;
          this.say(next[1], 0xff8ac8);
        }
      }
    }
    // Drain the queue one callout at a time (real time).
    if (this.gap > 0) this.gap -= rawDt;
    if (this.gap <= 0 && this.queue.length) {
      const c = this.queue.shift()!;
      m.hud.callout(c.text, c.color, 1.5);
      this.speak(c.text);
      this.gap = 0.9;
    }
  }

  private speak(text: string): void {
    if (!settings.get('announcer') || this.m.app.autotest) return;
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      const u = new SpeechSynthesisUtterance(text.split('·')[0].toLowerCase());
      const v = pickVoice();
      if (v) u.voice = v;
      u.pitch = 0.75;
      u.rate = 1.05;
      u.volume = Math.min(1, settings.get('masterVolume') * settings.get('sfxVolume') * 1.2);
      synth.cancel();
      synth.speak(u);
    } catch {
      /* no speech on this platform */
    }
  }
}
