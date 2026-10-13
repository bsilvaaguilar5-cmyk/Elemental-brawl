import { CHARACTERS, type CharacterNumbers } from '../../config/characters';
import { makeM1Moves, makeSlideKick } from '../../combat/common';
import { makeHeavy, makeThrow } from '../../combat/melee';
import { emitFrom } from '../shared';
import { ELEMENT_COLORS } from '../../render/vfx';
import { buildCustomRig } from './model';
import type { CharacterDef } from '../types';
import type { BaseCharId, CustomCharId } from '../../combat/types';
import type { AnimName } from '../../render/anims';
import type { IconSlot } from '../../ui/abilityIcons';
import { BUILDS, STYLES, type CustomFighterData } from './data';

const STATS: Record<CustomFighterData['build'], CharacterNumbers['stats']> = {
  lean: { walkSpeed: 8.8, jump: 13.2, weight: 0.9, airControl: 1.25, dashCooldown: 1.15, maxHealth: 92 },
  standard: { walkSpeed: 8.2, jump: 12.6, weight: 1.0, airControl: 1.05, dashCooldown: 1.3, maxHealth: 100 },
  heavy: { walkSpeed: 7.3, jump: 11.4, weight: 1.3, airControl: 0.85, dashCooldown: 1.5, maxHealth: 115 },
};

const M1: Record<CustomFighterData['style'], { anims: [AnimName, AnimName, AnimName, AnimName]; damage: [number, number, number, number] }> = {
  boxer: { anims: ['jabL', 'jabR', 'hook', 'heavyPunch'], damage: [2.8, 2.8, 3.2, 5.2] },
  kicker: { anims: ['kick', 'kick', 'spinKick', 'tornadoKick'], damage: [2.9, 2.9, 3.3, 5] },
  brawler: { anims: ['jabR', 'hook', 'backfist', 'hammerFist'], damage: [3, 3, 3.4, 5.6] },
  martial: { anims: ['palm', 'knee', 'cartwheelKick', 'dropKick'], damage: [2.8, 3, 3.2, 5.2] },
};

/**
 * Turns creator data into a playable fighter. Abilities are borrowed from the
 * roster as-is (they keep their own element and effects); the look, body,
 * stats and basic combo come from the creator.
 */
export function buildCustomDef(d: CustomFighterData, id: CustomCharId, rev: number, lookup: (id: BaseCharId) => CharacterDef): CharacterDef {
  const heavyMult = d.build === 'heavy' ? 1.12 : d.build === 'lean' ? 0.92 : 1;
  const style = M1[d.style];
  const numbers: CharacterNumbers = {
    stats: STATS[d.build],
    m1: {
      damage: style.damage.map((v) => Math.round(v * heavyMult * 10) / 10) as [number, number, number, number],
      startup: d.build === 'heavy' ? [5, 5, 6, 8] : [4, 4, 5, 7],
      active: [3, 3, 3, 4],
      endlag: d.build === 'lean' ? [7, 7, 8, 16] : [8, 8, 9, 18],
      anims: style.anims,
      launchKnockback: 15,
      launchLift: 10,
    },
    skills: {},
    awakening: { name: 'Ascension', desc: 'Your element surges: abilities hit harder and recharge faster. Press again for the Ultimate.' },
    ultimate: CHARACTERS[d.ultimate].ultimate,
  };
  const donors = d.skills.map((m) => lookup(m.char));
  const skills = d.skills.map((m, i) => donors[i].skills[m.slot as number]);
  const ultDonor = lookup(d.ultimate);
  const iconFrom: Partial<Record<IconSlot, { char: BaseCharId; slot: IconSlot }>> = { ultimate: { char: d.ultimate, slot: 'ultimate' } };
  d.skills.forEach((m, i) => (iconFrom[`skill${i + 1}` as IconSlot] = { char: m.char, slot: `skill${(m.slot as number) + 1}` as IconSlot }));
  const briar = d.skills.find((m) => m.char === 'briar' && m.slot === 3) ? lookup('briar') : null;
  const ec = ELEMENT_COLORS[d.element];
  const build = BUILDS.find((b) => b[0] === d.build)![1];
  const styleName = STYLES.find((s) => s[0] === d.style)![1];
  const def: CharacterDef = {
    id,
    name: d.name,
    title: d.title,
    element: d.element,
    playstyle: 'Custom',
    blurb: `Your own fighter: a ${build.toLowerCase()} ${styleName.toLowerCase()} of ${d.element}, wielding ${skills.map((s) => s.name).join(', ')} and ${ultDonor.ultimate.name}.`,
    color: ec.main,
    ratings: { power: 3, speed: d.build === 'lean' ? 4 : d.build === 'heavy' ? 2 : 3, range: 3, defense: d.build === 'heavy' ? 4 : d.build === 'lean' ? 2 : 3, difficulty: 3 },
    numbers,
    buildRig: (alt) => buildCustomRig(d, alt),
    m1: makeM1Moves(numbers, d.element),
    skills,
    ultimate: ultDonor.ultimate,
    slideKick: makeSlideKick(d.element),
    heavy: makeHeavy(d.element),
    grab: makeThrow(d.element),
    awakening: { name: 'Ascension', desc: numbers.awakening.desc, speedMult: 1.15 },
    // Barriers and dodges belong to the move's original owner: hand the hit to them.
    absorbHit(f, att, s, dmg) {
      const mv = f.move?.def;
      if (mv && f.state === 'move') {
        const owner = donors.find((dn) => dn.skills.includes(mv));
        const r = owner?.absorbHit?.(f, att, s, dmg);
        if (r !== undefined) return r;
      }
      return briar?.absorbHit?.(f, att, s, dmg);
    },
    onHitDealt(f, _t, s) {
      // Night Rend keeps its lifesteal.
      if (s.name === 'Night Rend' && s.damage > 0) f.health = Math.min(f.maxHealth, f.health + s.damage * f.damageMult() * 0.35);
    },
    onUpdate(f, dt) {
      const o = { count: 1, color: ec.light, color2: ec.main, speed: [0.2, 0.6] as [number, number], up: 0.8, life: [0.25, 0.45] as [number, number], size: [0.04, 0.08] as [number, number], shape: 'spark' as const };
      emitFrom(f, 'handL', dt, f.awakened ? 14 : 3, o);
      emitFrom(f, 'handR', dt, f.awakened ? 14 : 3, o);
    },
    ai: { preferredRange: 2.6, style: d.build === 'heavy' ? 'tank' : d.build === 'lean' ? 'speed' : 'rush' },
    custom: true,
    rev,
    iconFrom,
  };
  return def;
}
