import * as THREE from 'three';
import { CHARACTERS, GLOBAL as G, type CharacterNumbers } from '../../config/characters';
import { makeM1Moves, makeSlideKick } from '../../combat/common';
import { makeHeavy, makeThrow } from '../../combat/melee';
import { emitFrom } from '../shared';
import { ELEMENT_COLORS } from '../../render/vfx';
import { buildCustomRig } from './model';
import type { CharacterDef } from '../types';
import type { BaseCharId, CustomCharId, ElementId, StatusId } from '../../combat/types';
import type { AnimName } from '../../render/anims';
import type { IconSlot } from '../../ui/abilityIcons';
import type { Fighter } from '../../combat/fighter';
import { BUILDS, PASSIVES, STYLES, type CustomFighterData, type StatId } from './data';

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
  capoeira: { anims: ['sweep', 'spin', 'cartwheelKick', 'moonsault'], damage: [2.7, 3, 3.2, 5.4] },
  wrestler: { anims: ['shoulder', 'hook', 'hammerFist', 'elbowDrop'], damage: [3.2, 3.1, 3.6, 6] },
};

/** The status each element's Elemental Edge inflicts. */
const EDGE: Record<ElementId, { status: StatusId; time: number }> = {
  fire: { status: 'burn', time: 4 },
  water: { status: 'soaked', time: 4 },
  earth: { status: 'cracked', time: 4 },
  lightning: { status: 'shocked', time: 4 },
  wind: { status: 'winded', time: 3 },
  frost: { status: 'frostbite', time: 4 },
  shadow: { status: 'hexed', time: 3 },
  nature: { status: 'rooted', time: 0.8 },
  force: { status: 'cracked', time: 4 },
  plasma: { status: 'ionized', time: 4 },
  sound: { status: 'silenced', time: 1.2 },
  crystal: { status: 'crystallized', time: 0.6 },
  void: { status: 'grounded', time: 1.5 },
  prism: { status: 'burn', time: 4 },
};

/** Stat points around the average spend (17 points over 5 stats). */
const MID = 3.4;
const pts = (d: CustomFighterData, s: StatId) => d.stats[s] - MID;

/**
 * Turns creator data into a playable fighter. Abilities are borrowed from the
 * roster as-is (they keep their own element and effects); the look, body,
 * stats, passive and basic combo come from the creator.
 */
export function buildCustomDef(d: CustomFighterData, id: CustomCharId, rev: number, lookup: (id: BaseCharId) => CharacterDef): CharacterDef {
  const base = STATS[d.build];
  const p = d.passive;
  const style = M1[d.style];
  const heavyMult = d.build === 'heavy' ? 1.12 : d.build === 'lean' ? 0.92 : 1;
  const stats: CharacterNumbers['stats'] = {
    walkSpeed: base.walkSpeed * (1 + pts(d, 'speed') * 0.05) * (p === 'ironSkin' ? 0.94 : 1),
    jump: base.jump + pts(d, 'agility') * 0.45,
    weight: base.weight * (1 + d.body.bulk * 0.12 + d.body.height * 0.06),
    airControl: base.airControl + pts(d, 'agility') * 0.08,
    dashCooldown: Math.max(0.6, (base.dashCooldown - pts(d, 'agility') * 0.08) * (p === 'adrenaline' ? 0.65 : 1)),
    maxHealth: Math.round(((base.maxHealth ?? 100) + pts(d, 'vitality') * 8) * (p === 'glassCannon' ? 0.88 : 1)),
  };
  const numbers: CharacterNumbers = {
    stats,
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
  const passive = PASSIVES.find((x) => x[0] === p)!;
  const edge = EDGE[d.element];
  const momentum = (f: Fighter) => (((f.kit.momUntil as number) ?? 0) > f.match.time ? ((f.kit.mom as number) ?? 0) : 0);
  const auraColor = d.aura === 'none' ? ec.light : d.auraColor;
  const aura = auraEmitter(d.aura, auraColor, ec.main);

  const def: CharacterDef = {
    id,
    name: d.name,
    title: d.title,
    element: d.element,
    playstyle: 'Custom',
    blurb: `Your own fighter: a ${build.toLowerCase()} ${styleName.toLowerCase()} of ${d.element} with the ${passive[1]} passive, wielding ${skills.map((s) => s.name).join(', ')} and ${ultDonor.ultimate.name}.`,
    color: ec.main,
    ratings: {
      power: Math.max(1, Math.min(5, Math.round(d.stats.power * 0.85))),
      speed: Math.max(1, Math.min(5, Math.round((d.stats.speed + d.stats.agility) / 2 * 0.85))),
      range: 3,
      defense: Math.max(1, Math.min(5, Math.round((d.stats.defense + d.stats.vitality) / 2 * 0.85))),
      difficulty: 3,
    },
    numbers,
    buildRig: (alt) => buildCustomRig(d, alt),
    m1: makeM1Moves(numbers, d.element),
    skills,
    ultimate: ultDonor.ultimate,
    slideKick: makeSlideKick(d.element),
    heavy: makeHeavy(d.element),
    grab: makeThrow(d.element),
    awakening: { name: 'Ascension', desc: numbers.awakening.desc, speedMult: 1.15 },
    mods: {
      damageMult: (1 + pts(d, 'power') * 0.06) * (p === 'glassCannon' ? 1.14 : 1),
      damageTakenMult: (1 - pts(d, 'defense') * 0.05) * (p === 'ironSkin' ? 0.9 : 1),
      meterGain: p === 'quickCharge' ? 1.3 : 1,
      airJumps: p === 'skywalker' ? 1 : 0,
    },
    speedMult: p === 'momentum' ? (f) => 1 + 0.04 * momentum(f) : undefined,
    // Barriers and dodges belong to the move's original owner: hand the hit to them.
    absorbHit(f, att, s, dmg) {
      const mv = f.move?.def;
      let r: number | 'dodge' | undefined;
      if (mv && f.state === 'move') r = donors.find((dn) => dn.skills.includes(mv))?.absorbHit?.(f, att, s, dmg);
      if (r === undefined) r = briar?.absorbHit?.(f, att, s, dmg);
      if (p === 'thorns' && r !== 'dodge' && r !== 0 && att !== f && att.alive && att.pos.distanceTo(f.pos) < 4 && s.type !== 'PROJECTILE' && s.type !== 'BEAM') {
        f.match.combat.dot(att, (typeof r === 'number' ? r : dmg) * 0.2, f, 'Thorns', true);
      }
      return r;
    },
    onHitDealt(f, t, s) {
      // Night Rend keeps its lifesteal.
      if (s.name === 'Night Rend' && s.damage > 0) f.health = Math.min(f.maxHealth, f.health + s.damage * f.damageMult() * 0.35);
      if (s.damage <= 0) return;
      switch (p) {
        case 'vampiric':
          f.health = Math.min(f.maxHealth, f.health + s.damage * f.damageMult() * 0.06);
          break;
        case 'momentum':
          f.kit.mom = Math.min(5, momentum(f) + 1);
          f.kit.momUntil = f.match.time + 3;
          break;
        case 'comboMaster':
          if (f.combo.hits > 0 && f.combo.hits % 5 === 0) {
            for (let i = 1; i <= 4; i++) f.cooldowns.set(`skill${i}`, Math.max(0, f.cooldown(`skill${i}`) - 1));
            f.match.hud.popup('COMBO!', f.pos, ec.light, 'small');
          }
          break;
        case 'elementalEdge':
          if (s.isM1 && s.m1Index === 3 && t.alive && !(edge.status === 'rooted' && t.state === 'ragdoll')) t.addStatus(edge.status, edge.time, f);
          break;
        case 'executioner':
          if (t.alive && t.health < t.maxHealth * 0.3 && !s.silent) f.match.combat.dot(t, s.damage * f.damageMult() * 0.25, f, 'Executioner', true);
          break;
        default:
          break;
      }
    },
    onUpdate(f, dt) {
      const o = { count: 1, color: ec.light, color2: ec.main, speed: [0.2, 0.6] as [number, number], up: 0.8, life: [0.25, 0.45] as [number, number], size: [0.04, 0.08] as [number, number], shape: 'spark' as const };
      emitFrom(f, 'handL', dt, f.awakened ? 14 : 3, o);
      emitFrom(f, 'handR', dt, f.awakened ? 14 : 3, o);
      aura?.(f, dt);
      if (p === 'secondWind' && f.alive && f.health < f.maxHealth * 0.3) {
        f.health = Math.min(f.maxHealth, f.health + 2.5 * dt);
        if (Math.random() < dt * 6) f.match.vfx.burst(f.chest(), { count: 1, color: 0xb8f29a, speed: [0.3, 0.8], up: 1.5, life: [0.4, 0.7], size: [0.06, 0.1], shape: 'spark' });
      }
    },
    ai: { preferredRange: 2.6, style: d.build === 'heavy' ? 'tank' : d.build === 'lean' ? 'speed' : 'rush' },
    custom: true,
    rev,
    iconFrom,
  };
  void G;
  return def;
}

const _v = new THREE.Vector3();

/** Idle particle aura around the fighter. */
function auraEmitter(kind: CustomFighterData['aura'], color: number, color2: number): ((f: Fighter, dt: number) => void) | null {
  if (kind === 'none') return null;
  return (f, dt) => {
    const rate = f.awakened ? 26 : 9;
    if (Math.random() > rate * dt || f.hidden) return;
    const vfx = f.match.vfx;
    const a = Math.random() * Math.PI * 2;
    const r = 0.5 + Math.random() * 0.4;
    _v.set(f.pos.x + Math.cos(a) * r, f.pos.y - 0.8 + Math.random() * 1.8, f.pos.z + Math.sin(a) * r);
    switch (kind) {
      case 'embers':
        vfx.burst(_v, { count: 1, color, color2: 0xff3000, speed: [0.2, 0.6], up: 1.8, life: [0.5, 0.9], size: [0.05, 0.09], shape: 'cube' });
        break;
      case 'sparks':
        vfx.burst(_v, { count: 2, color: 0xffffff, color2: color, speed: [1.5, 3], life: [0.1, 0.2], size: [0.03, 0.05], shape: 'spark', stretch: 3 });
        break;
      case 'swirl':
        vfx.burst(_v, { count: 1, color, color2, speed: [0.2, 0.4], life: [0.6, 0.9], size: [0.05, 0.08], shape: 'spark', orbit: { center: f.pos.clone(), angular: 3, radial: 0.1 } });
        break;
      case 'petals':
        vfx.burst(_v.setY(f.pos.y + 1), { count: 1, color, color2: 0xffffff, speed: [0.2, 0.5], gravity: 1.2, drag: 2, life: [1, 1.6], size: [0.07, 0.1], shape: 'tetra', additive: false, spin: 6 });
        break;
      case 'bubbles':
        vfx.burst(_v, { count: 1, color, color2: 0xffffff, speed: [0.1, 0.3], up: 1, life: [0.8, 1.2], size: [0.06, 0.12], sizeEnd: 0.14, shape: 'puff' });
        break;
      case 'pixels':
        vfx.burst(_v, { count: 1, color, color2, speed: [0, 0.2], life: [0.3, 0.6], size: [0.07, 0.07], shape: 'cube', spin: 0 });
        break;
      case 'stars':
        vfx.burst(_v, { count: 1, color: 0xffffff, color2: color, speed: [0.05, 0.2], life: [0.6, 1], size: [0.05, 0.02], shape: 'tetra', spin: 4 });
        break;
      default:
        break;
    }
  };
}
