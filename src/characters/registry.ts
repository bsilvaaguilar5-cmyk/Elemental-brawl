import type { CharacterDef } from './types';
import type { CharId } from '../combat/types';
import { VESTA } from './vesta';
import { NERISSA } from './nerissa';
import { GORRAN } from './gorran';
import { JUNO } from './juno';
import { TAMSIN } from './tamsin';
import { HALVARD } from './halvard';
import { VESPER } from './vesper';
import { BRIAR } from './briar';
import { PARAGON } from './paragon';
import { KAELEN } from './kaelen';
import { SORA } from './sora';
import { MAGNUS } from './magnus';
import { ZEPHYRINE } from './zephyrine';
import { FERRA } from './ferra';
import { CALLA } from './calla';
import { MATEO } from './mateo';
import { makeDiveKick, makeHammerSpike, makeRisingKnee, makeSlideKick } from '../combat/common';
import { makeHeavy, makeThrow } from '../combat/melee';
import { buildCustomDef } from './custom';
import { CUSTOM_IDS, type CustomFighterData } from './custom/data';

// To add a character: create a folder with model.ts + index.ts that
// exports a CharacterDef, add its numbers to config/characters.ts, and list it here.
export const ROSTER: CharacterDef[] = [VESTA, NERISSA, GORRAN, JUNO, TAMSIN, HALVARD, VESPER, BRIAR, PARAGON, KAELEN, SORA, MAGNUS, ZEPHYRINE, FERRA, CALLA, MATEO];
for (const c of ROSTER) {
  c.slideKick ??= makeSlideKick(c.element);
  c.diveKick ??= makeDiveKick(c.element);
  c.heavy ??= makeHeavy(c.element);
  c.risingKnee ??= makeRisingKnee(c.element);
  c.hammerSpike ??= makeHammerSpike(c.element);
  c.grab ??= makeThrow(c.element);
}


/** Characters bots may pick at random (the deliberately overpowered hero is player-only). */
export const BOT_POOL: CharacterDef[] = ROSTER.filter((c) => !c.overpowered && !c.custom);

export function getChar(id: CharId): CharacterDef {
  return ROSTER.find((c) => c.id === id) ?? ROSTER[0];
}

export function randomChar(): CharacterDef {
  return BOT_POOL[Math.floor(Math.random() * BOT_POOL.length)];
}

let customRev = 0;

/**
 * Rebuild the player-made fighters from the creator's save slots and put them
 * at the end of the roster (empty slots are left out).
 */
export function syncCustomFighters(slots: (CustomFighterData | null)[]): void {
  for (let i = ROSTER.length - 1; i >= 0; i--) if (ROSTER[i].custom) ROSTER.splice(i, 1);
  customRev++;
  slots.forEach((d, i) => {
    if (d) ROSTER.push(buildCustomDef(d, CUSTOM_IDS[i], customRev, (id) => getChar(id)));
  });
}
