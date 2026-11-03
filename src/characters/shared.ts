import * as THREE from 'three';
import { Rig, buildFigure, type Build, type FigureOptions, type Palette } from '../render/rig';
import type { Fighter } from '../combat/fighter';
import type { JointName } from '../render/rig';
import type { BaseCharId, MoveDef } from '../combat/types';
import type { ComboDef } from './types';
import { skinPalette } from './skins';

/** Alternate palette for mirror matches: hue-shifted and slightly darker. */
export function altPalette(p: Palette): Palette {
  const shift = (hex: number, dh: number, dl: number) => {
    const c = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    c.setHSL((hsl.h + dh + 1) % 1, hsl.s, Math.max(0, Math.min(1, hsl.l + dl)));
    return c.getHex();
  };
  return {
    ...p,
    primary: shift(p.primary, 0.08, -0.08),
    secondary: shift(p.secondary, 0.05, 0.06),
    accent: shift(p.accent, -0.06, 0.05),
  };
}

export function makeRig(palette: Palette, alt: boolean, build: Partial<Build>, fig: FigureOptions, decorate: (rig: Rig) => void): Rig {
  const rig = new Rig(skinPalette(alt ? altPalette(palette) : palette), build);
  buildFigure(rig, fig);
  decorate(rig);
  return rig.finalize();
}

const _v = new THREE.Vector3();

/** Emit a few particles from a joint at a given rate (per second). */
export function emitFrom(f: Fighter, joint: JointName, dt: number, rate: number, opts: Parameters<Fighter['match']['vfx']['burst']>[1]): void {
  if (Math.random() > rate * dt) return;
  f.rig.worldPos(joint, _v);
  f.match.vfx.burst(_v, opts);
}

export function cooldownDesc(cd: number): string {
  return `${cd}s cooldown`;
}

/**
 * Skill combinations for a kit: [first skill, second skill, combo move]. The
 * combo takes the second skill's slot (and its cooldown unless it sets one).
 */
export function linkCombos(owner: BaseCharId | 'forge', list: [MoveDef, MoveDef, MoveDef][]): ComboDef[] {
  return list.map(([from, to, move]) => {
    move.combo = { from: from.id, to: to.id };
    if (!move.cooldown) move.cooldown = to.cooldown;
    return { from: from.id, to: to.id, move, owner };
  });
}
