// Ability icons: renders a recipe onto an element-coloured tile and caches
// the data URL. Recipes live in fighters.ts (per fighter) and combos.ts.
import type { CharacterDef } from '../../characters/types';
import type { AttackType, ElementId, MoveDef } from '../../combat/types';
import { ELEMENT_COLORS } from '../../render/vfx';
import { hexToCss } from '../../core/math';
import { drawElementGlyph, TYPE_COLORS } from '../icons';
import { type IconSlot, INK, Pen, type Draw } from './pen';
import { dashIcon, heavyIcon, risingKneeIcon, hammerSpikeIcon, grabIcon, evasiveIcon, ICONS } from './fighters';
import { GOLD, COMBO_ICONS } from './combos';
export type { IconSlot } from './pen';

/** Icon for a skill combination, drawn in the fighter's element with the gold combo frame. */
export function comboIcon(def: CharacterDef, move: MoveDef, size = 96): string {
  return renderIcon(`${def.id}-${def.rev ?? 0}-combo-${move.id}-${size}`, def.element, 'skill1', move.type, COMBO_ICONS[move.id], size, true);
}


const cache = new Map<string, string>();

function typeOf(def: CharacterDef, slot: IconSlot): AttackType | null {
  if (slot.startsWith('skill')) return def.skills[Number(slot.slice(5)) - 1]?.type ?? null;
  if (slot === 'heavy') return def.heavy?.type ?? null;
  if (slot === 'grab') return 'GRAB';
  if (slot === 'ultimate') return def.ultimate.type;
  return null;
}

/** Unique icon for a character's ability slot (data URL, cached). */
export function abilityIcon(def: CharacterDef, slot: IconSlot, size = 96): string {
  const draw = slot === 'dash' ? dashIcon : slot === 'heavy' ? heavyIcon : slot === 'grab' ? grabIcon : slot === 'evasive' ? evasiveIcon : ICONS[def.id]?.[slot];
  return renderIcon(`${def.id}-${def.rev ?? 0}-${slot}-${size}`, def.element, slot, typeOf(def, slot), draw, size);
}

/** Context variants of the heavy slot: Rising Knee (after a dash) and Hammer Spike (in the air). */
export function heavyVariantIcon(def: CharacterDef, id: 'risingKnee' | 'hammerSpike', size = 96): string {
  return renderIcon(`${def.id}-${def.rev ?? 0}-${id}-${size}`, def.element, 'heavy', id === 'risingKnee' ? 'LAUNCHER' : 'SLAM', id === 'risingKnee' ? risingKneeIcon : hammerSpikeIcon, size);
}

function renderIcon(key: string, element: ElementId, slot: IconSlot, type: AttackType | null, draw: Draw | undefined, size: number, combo = false): string {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const col = ELEMENT_COLORS[element];
  const round = slot === 'awaken';
  // Tile background
  const grd = g.createLinearGradient(0, 0, size, size);
  grd.addColorStop(0, hexToCss(col.main));
  grd.addColorStop(1, hexToCss(col.dark));
  g.fillStyle = grd;
  g.beginPath();
  if (round) g.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  else g.roundRect(2, 2, size - 4, size - 4, size * 0.18);
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.13)';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(size * 0.75, 0);
  g.lineTo(0, size * 0.75);
  g.closePath();
  g.fill();
  if (slot === 'ultimate') {
    // Radiating rays mark the ultimate.
    g.translate(size / 2, size / 2);
    g.fillStyle = 'rgba(255,240,180,0.18)';
    for (let i = 0; i < 12; i++) {
      g.rotate(Math.PI / 6);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(size, -size * 0.12);
      g.lineTo(size, size * 0.12);
      g.fill();
    }
  }
  g.restore();
  // Glyph
  g.save();
  g.translate(size / 2, size / 2);
  g.scale(size * 0.36, size * 0.36);
  const pen = new Pen(g, hexToCss(col.light), hexToCss(col.main));
  if (draw) draw(pen);
  else {
    g.scale(0.9, 0.9);
    drawElementGlyph(g, element, '#fffaf0');
  }
  g.restore();
  // Skill combinations: a gold inner frame and a double-chevron badge.
  if (combo) {
    g.save();
    g.strokeStyle = GOLD;
    g.lineWidth = size * 0.035;
    g.beginPath();
    g.roundRect(size * 0.08, size * 0.08, size * 0.84, size * 0.84, size * 0.13);
    g.stroke();
    g.translate(size * 0.8, size * 0.2);
    g.fillStyle = INK;
    g.beginPath();
    g.arc(0, 0, size * 0.13, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = GOLD;
    g.lineWidth = size * 0.03;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const dx of [-0.045, 0.03]) {
      g.beginPath();
      g.moveTo(size * (dx - 0.03), -size * 0.055);
      g.lineTo(size * (dx + 0.025), 0);
      g.lineTo(size * (dx - 0.03), size * 0.055);
      g.stroke();
    }
    g.restore();
  }
  // Attack-type stripe
  if (type && !round) {
    g.fillStyle = TYPE_COLORS[type];
    g.beginPath();
    g.roundRect(size * 0.12, size - size * 0.13, size * 0.76, size * 0.07, size * 0.03);
    g.fill();
  }
  // Ink border
  g.strokeStyle = INK;
  g.lineWidth = size * 0.05;
  g.beginPath();
  if (round) g.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  else g.roundRect(2, 2, size - 4, size - 4, size * 0.18);
  g.stroke();
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}
