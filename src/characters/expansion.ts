import * as THREE from 'three';
import { CHARACTERS } from '../config/characters';
import { makeM1Moves } from '../combat/common';
import { coneHit, meleeSweep, radialHit, spec } from '../combat/actions';
import { makeRig } from './shared';
import { box, cone, octa, torus } from '../render/toon';
import type { CharacterDef } from './types';
import type { Fighter } from '../combat/fighter';
import type { ActiveMove, ElementId, MoveDef } from '../combat/types';
import type { Palette, Rig } from '../render/rig';

const V = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function palette(skin: number, primary: number, secondary: number, accent: number, dark: number, boots: number, glow: number, hair: number, eyes: number): Palette {
  return { skin, primary, secondary, accent, dark, boots, glow, hair, eyes };
}

function buildSilhouette(p: Palette, alt: boolean, shape: 'runner' | 'sound' | 'tank' | 'void'): Rig {
  const build = shape === 'tank'
    ? { torsoW: 0.92, torsoH: 0.72, torsoD: 0.48, armW: 0.3, handS: 0.34, legW: 0.3 }
    : shape === 'runner'
      ? { torsoW: 0.52, torsoH: 0.72, torsoD: 0.34, armW: 0.16, handS: 0.23, legW: 0.19 }
      : shape === 'void'
        ? { torsoW: 0.58, torsoH: 0.76, torsoD: 0.36, armW: 0.17, handS: 0.24, legW: 0.2 }
        : { torsoW: 0.62, torsoH: 0.68, torsoD: 0.34, armW: 0.19, handS: 0.25, legW: 0.22 };
  return makeRig(p, alt, build, { hairStyle: shape === 'tank' ? 'short' : shape === 'void' ? 'long' : 'crop', gloves: p.secondary, collar: p.accent, foreArmColor: p.primary, thighColor: p.dark, shinColor: p.secondary }, (rig) => {
    const b = rig.build;
    const top = b.torsoH + 0.36;
    if (shape === 'runner') {
      // Asymmetric swept-back plasma fins and a narrow waist create a speedster silhouette.
      rig.add('shoulderR', cone(0.13, 0.66, 5, p.glow, { y: 0.16, z: -0.16, rx: -0.75 }));
      rig.add('shoulderL', cone(0.1, 0.44, 5, p.accent, { y: 0.12, z: -0.12, rx: -0.65 }));
      rig.addGlow('hips', box(0.12, 0.5, 0.12, p.glow, { x: -0.22, y: -0.22, rz: -0.3 }));
      rig.addGlow('hips', box(0.12, 0.42, 0.12, p.accent, { x: 0.22, y: -0.22, rz: 0.3 }));
      rig.addGlow('handR', octa(0.16, p.glow, { y: -0.12 }));
    } else if (shape === 'sound') {
      // Broad resonator collar, ear-like fins, and a chest diaphragm.
      rig.add('neck', torus(0.34, 0.055, 6, 24, p.glow, { y: 0.04, rx: Math.PI / 2 }));
      rig.add('shoulderL', cone(0.12, 0.34, 4, p.accent, { x: -0.18, y: 0.13, rz: 0.65 }));
      rig.add('shoulderR', cone(0.12, 0.34, 4, p.accent, { x: 0.18, y: 0.13, rz: -0.65 }));
      rig.addGlow('spine', torus(0.18, 0.045, 6, 20, p.glow, { y: b.torsoH * 0.55, z: b.torsoD / 2 + 0.02 }));
      rig.box('spine', 0.12, b.torsoH * 0.52, 0.04, p.accent, { y: b.torsoH * 0.45, z: b.torsoD / 2 + 0.03 });
    } else if (shape === 'tank') {
      // Oversized crystal pauldrons, angular forearms and a faceted crown.
      rig.add('shoulderL', octa(0.32, p.accent, { x: -0.1, y: 0.12, z: -0.03 }));
      rig.add('shoulderR', octa(0.32, p.accent, { x: 0.1, y: 0.12, z: -0.03 }));
      rig.add('elbowL', octa(0.24, p.glow, { y: -0.18 }));
      rig.add('elbowR', octa(0.24, p.glow, { y: -0.18 }));
      rig.addGlow('neck', octa(0.2, p.glow, { y: top + 0.1 }));
      rig.box('spine', b.torsoW + 0.1, 0.12, b.torsoD + 0.1, p.accent, { y: b.torsoH * 0.36 });
    } else {
      // Long tapered void mantle, orbiting shards and a gravity halo.
      rig.box('hips', 0.52, 0.68, 0.07, p.dark, { y: -0.28, z: -0.24, rx: 0.12 });
      rig.add('shoulderL', cone(0.16, 0.5, 5, p.accent, { x: -0.12, y: 0.18, rz: 0.4 }));
      rig.add('shoulderR', cone(0.16, 0.5, 5, p.accent, { x: 0.12, y: 0.18, rz: -0.4 }));
      rig.addGlow('neck', torus(0.32, 0.035, 6, 24, p.glow, { y: top + 0.04, rx: Math.PI / 2 }));
      rig.addGlow('handL', octa(0.12, p.glow, { y: -0.1 }));
      rig.addGlow('handR', octa(0.12, p.glow, { y: -0.1 }));
    }
    rig.onUpdate((_dt, t) => {
      if (shape === 'void' || shape === 'sound') {
        const j = rig.joints.neck;
        if (j) j.rotation.y = Math.sin(t * 1.7) * 0.06;
      }
    });
  });
}

function nums(id: keyof typeof CHARACTERS, stats: { walkSpeed: number; jump: number; weight: number; airControl: number; dashCooldown: number; maxHealth?: number }, skills: Record<string, { name: string; desc: string; damage: number; cooldown: number; startup: number; active: number; endlag: number; [key: string]: unknown }>, awakening: string, ult: { name: string; desc: string; damage: number; cooldown: number; startup: number; active: number; endlag: number; [key: string]: unknown }) {
  const c = CHARACTERS[id];
  return {
    stats,
    m1: {
      damage: [2.7, 2.8, 3.1, 4.8] as [number, number, number, number],
      startup: [4, 4, 5, 7] as [number, number, number, number],
      active: [3, 3, 3, 4] as [number, number, number, number],
      endlag: [8, 8, 9, 16] as [number, number, number, number],
      anims: ['jabL', 'jabR', 'hook', 'spinKick'] as ['jabL', 'jabR', 'hook', 'spinKick'],
      launchKnockback: 14,
      launchLift: 8,
    },
    skills,
    awakening: { name: awakening, desc: 'Enter a heightened state that upgrades this fighter’s signature mechanic.' },
    ultimate: ult,
  } as typeof c;
}

const plasma = palette(0x9c6b55, 0x25243e, 0x343453, 0xff5eff, 0x111225, 0x1a1a2b, 0xff8cff, 0x21172c, 0x9dfcff);
const sound = palette(0x9a705e, 0x214d63, 0xd4e8ed, 0x68f6ff, 0x102b3c, 0x152d3c, 0x9bffff, 0x202e40, 0xffffff);
const crystal = palette(0x98735e, 0x475c82, 0x9bb8d8, 0x77fff0, 0x253047, 0x303c56, 0xb4fff7, 0x253047, 0xe2ffff);
const voidP = palette(0x785c6f, 0x281c3d, 0x59406f, 0xd49aff, 0x120d20, 0x20152c, 0xe0a6ff, 0x160f25, 0xf6d7ff);

const K = {
  stats: { walkSpeed: 9.2, jump: 13.4, weight: 0.86, airControl: 1.25, dashCooldown: 0.95 },
  skills: {
    phaseCut: { name: 'Phase Cut', desc: 'Blink through a target and strike from the opposite side.', damage: 8, cooldown: 7.5, startup: 4, active: 5, endlag: 10, range: 2.2 },
    afterimageMine: { name: 'Afterimage Mine', desc: 'Leave a delayed plasma snare at your previous position.', damage: 7, cooldown: 10, startup: 5, active: 20, endlag: 12, radius: 2.5 },
    vectorBreak: { name: 'Vector Break', desc: 'A tight, high-speed cross that punishes whiff recovery.', damage: 10, cooldown: 9, startup: 3, active: 4, endlag: 18, range: 2.8 },
    eventHorizon: { name: 'Event Horizon', desc: 'Blink between marked targets in a short, escalating strike sequence.', damage: 20, cooldown: 0, startup: 16, active: 12, endlag: 20, radius: 4.2 },
  },
};
const kaelenNumbers = nums('vesta', K.stats, K.skills, 'Overclock', K.skills.eventHorizon);
const phaseCut: MoveDef = {
  id: 'phaseCut', name: K.skills.phaseCut.name, desc: K.skills.phaseCut.desc, type: 'RUSH', anim: 'dashPunch',
  startup: 4, active: 5, endlag: 10, cooldown: 7.5, damage: 8, invuln: true, track: true, moveMult: 0,
  onActiveStart(f, m) {
    const t = f.match.combat.aimTarget(f, 10, 0.5);
    const dest = t ? t.pos.clone().addScaledVector(t.forward(), 1.15) : f.pos.clone().addScaledVector(f.forward(), 3);
    dest.y = f.pos.y; m.data.dest = dest; f.teleport(dest);
    f.match.vfx.burst(f.chest(), { count: 22, color: 0xff8cff, color2: 0x633bff, speed: [3, 8], life: [0.15, 0.35], size: [0.06, 0.14], shape: 'spark' });
  },
  onActive(f, m) { if (m.connected) return; meleeSweep(f, m, { range: 2.2, arc: 125, spec: spec(f, { name: K.skills.phaseCut.name, type: 'RUSH', damage: 8, knockback: 10, lift: 3, hitstun: 0.42, armorPierce: true }) }); },
};
const afterimageMine: MoveDef = {
  id: 'afterimageMine', name: K.skills.afterimageMine.name, desc: K.skills.afterimageMine.desc, type: 'BEAM', anim: 'counter',
  startup: 5, active: 20, endlag: 12, cooldown: 10, damage: 7, moveMult: 0,
  onStart(f, m) { m.data.mine = f.pos.clone(); f.match.vfx.telegraph(m.data.mine as THREE.Vector3, 0xff5eff, 2.5, 0.35); },
  onActive(f, m) {
    m.data.age = (m.data.age as number ?? 0) + 1 / 60;
    if ((m.data.age as number) < 0.25 || m.data.detonated) return;
    m.data.detonated = true;
    const p = m.data.mine as THREE.Vector3;
    f.match.vfx.shockwave(p, 0xff5eff, 3.5, 0.3);
    radialHit(f, p, 2.5, spec(f, { name: K.skills.afterimageMine.name, type: 'BEAM', damage: 7, knockback: 5, lift: 5, status: 'rooted', statusTime: 0.7, heavy: true }));
  },
};
const vectorBreak: MoveDef = {
  id: 'vectorBreak', name: K.skills.vectorBreak.name, desc: K.skills.vectorBreak.desc, type: 'STRIKE', anim: 'hook',
  startup: 3, active: 4, endlag: 18, cooldown: 9, damage: 10, moveMult: 0.05,
  onActiveStart(f, m) { m.lunge = f.forward().multiplyScalar(18); m.keepVy = true; },
  onActive(f, m) { meleeSweep(f, m, { range: 2.8, arc: 65, spec: spec(f, { name: K.skills.vectorBreak.name, type: 'STRIKE', damage: 10, knockback: 8, lift: 2, hitstun: 0.6, armorPierce: true }) }); },
};
const eventHorizon: MoveDef = {
  id: 'eventHorizon', name: K.skills.eventHorizon.name, desc: K.skills.eventHorizon.desc, type: 'RUSH', anim: 'spinKick',
  startup: 16, active: 12, endlag: 20, cooldown: 0, damage: 20, canAir: true, isUltimate: true, noCancel: true, invuln: true,
  onStart(f) { f.match.audio.play('ultimate', { pos: f.pos }); f.match.hud.ultimateBanner(f, K.skills.eventHorizon.name); },
  onActive(f, m) {
    if (m.data.done) return; m.data.done = true;
    const targets = f.enemies().filter(e => e.alive && e.pos.distanceTo(f.pos) < 8).slice(0, 3);
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]; const p = t.pos.clone(); f.teleport(p.clone().addScaledVector(t.forward(), 1.2));
      f.match.vfx.burst(p, { count: 18, color: 0xff8cff, color2: 0x633bff, speed: [3, 10], life: [0.2, 0.45], size: [0.07, 0.18], shape: 'spark' });
      f.match.combat.applyHit(f, t, spec(f, { name: K.skills.eventHorizon.name, type: 'RUSH', damage: 20 / Math.max(1, targets.length), knockback: 10 + i * 3, lift: 5, heavy: true, armorPierce: true, noCounter: true }), p);
    }
    f.match.camRig.addTrauma(f.isPlayer ? 0.65 : 0.25);
  },
};

const S = {
  stats: { walkSpeed: 7.8, jump: 12.2, weight: 1.02, airControl: 0.95, dashCooldown: 1.3 },
  skills: {
    pulseLance: { name: 'Pulse Lance', desc: 'A narrow directional pressure wave that pushes foes out of melee range.', damage: 7, cooldown: 8, startup: 6, active: 5, endlag: 12, range: 8 },
    feedbackWall: { name: 'Feedback Wall', desc: 'A broad frontal cone that staggers and strips an opponent’s ability rhythm.', damage: 5, cooldown: 11, startup: 9, active: 7, endlag: 14, range: 6 },
    breakNote: { name: 'Break Note', desc: 'A close-range resonant burst that cracks guard and launches blocking enemies.', damage: 9, cooldown: 12, startup: 10, active: 4, endlag: 18, radius: 3.1 },
    cathedral: { name: 'Cathedral of Noise', desc: 'A radial crescendo that repeatedly repels nearby enemies and ends in a crushing silence.', damage: 18, cooldown: 0, startup: 22, active: 16, endlag: 22, radius: 7 },
  },
};
const soraNumbers = nums('vesta', S.stats, S.skills, 'Resonance', S.skills.cathedral);
const pulseLance: MoveDef = {
  id: 'pulseLance', name: S.skills.pulseLance.name, desc: S.skills.pulseLance.desc, type: 'BEAM', anim: 'dashPunch',
  startup: 6, active: 5, endlag: 12, cooldown: 8, damage: 7, moveMult: 0,
  onActive(f, m) { coneHit(f, m, 8, 18, spec(f, { name: S.skills.pulseLance.name, type: 'BEAM', damage: 7, knockback: 18, lift: 2, status: 'winded', statusTime: 2, armorPierce: true })); },
};
const feedbackWall: MoveDef = {
  id: 'feedbackWall', name: S.skills.feedbackWall.name, desc: S.skills.feedbackWall.desc, type: 'BEAM', anim: 'counter',
  startup: 9, active: 7, endlag: 14, cooldown: 11, damage: 5, moveMult: 0,
  onActive(f, m) { coneHit(f, m, 6, 105, spec(f, { name: S.skills.feedbackWall.name, type: 'BEAM', damage: 5, knockback: 8, lift: 1, hitstun: 0.9, status: 'silenced', statusTime: 2.2 })); },
};
const breakNote: MoveDef = {
  id: 'breakNote', name: S.skills.breakNote.name, desc: S.skills.breakNote.desc, type: 'SLAM', anim: 'stomp',
  startup: 10, active: 4, endlag: 18, cooldown: 12, damage: 9, moveMult: 0,
  onActiveStart(f) { f.match.vfx.shockwave(f.pos, 0x68f6ff, 3.1, 0.3); },
  onActive(f, m) { radialHit(f, f.pos, 3.1, spec(f, { name: S.skills.breakNote.name, type: 'SLAM', damage: 9, knockback: 10, lift: 7, guardBreak: true, heavy: true, status: 'winded', statusTime: 3 }), { hitSet: m.hitSet }); },
};
const cathedral: MoveDef = {
  id: 'cathedral', name: S.skills.cathedral.name, desc: S.skills.cathedral.desc, type: 'SLAM', anim: 'spinKick',
  startup: 22, active: 16, endlag: 22, cooldown: 0, damage: 18, isUltimate: true, noCancel: true, invuln: true,
  onStart(f) { f.match.audio.play('ultimate', { pos: f.pos }); f.match.hud.ultimateBanner(f, S.skills.cathedral.name); },
  onActive(f, m) {
    if (m.data.pulses === undefined) m.data.pulses = 0;
    const pulse = Math.floor(Math.max(0, m.t - m.startup) * 60 / 4);
    if (pulse === m.data.pulses) return; m.data.pulses = pulse;
    f.match.vfx.shockwave(f.chest(), 0x68f6ff, 3 + pulse * 1.4, 0.25);
    radialHit(f, f.pos, 3 + pulse * 1.2, spec(f, { name: S.skills.cathedral.name, type: 'SLAM', damage: 18 / 4, knockback: 12 + pulse * 2, lift: pulse === 3 ? 12 : 2, heavy: true, guardBreak: pulse === 3, noMeter: true }), { hitSet: m.hitSet });
  },
};

const M = {
  stats: { walkSpeed: 5.9, jump: 10.8, weight: 1.55, airControl: 0.68, dashCooldown: 1.55, maxHealth: 125 },
  skills: {
    facetGuard: { name: 'Facet Guard', desc: 'Brace inside a reflective crystal shell; counterable strikes rebound on the attacker.', damage: 6, cooldown: 10, startup: 3, active: 26, endlag: 10, radius: 2.2 },
    faultline: { name: 'Faultline Drive', desc: 'A slow armored shoulder charge that cracks through a guarded target.', damage: 13, cooldown: 12, startup: 12, active: 10, endlag: 20, range: 3.4 },
    prismCage: { name: 'Prism Cage', desc: 'Raise a short-lived ring of crystal pillars that traps nearby fighters.', damage: 8, cooldown: 14, startup: 10, active: 8, endlag: 16, radius: 3.6 },
    worldshard: { name: 'Worldshard', desc: 'A towering crystal impact that launches enemies and leaves a brief defensive bastion.', damage: 23, cooldown: 0, startup: 28, active: 6, endlag: 24, radius: 5.5 },
  },
};
const magnusNumbers = nums('vesta', M.stats, M.skills, 'Prismatic Bastion', M.skills.worldshard);
const facetGuard: MoveDef = {
  id: 'facetGuard', name: M.skills.facetGuard.name, desc: M.skills.facetGuard.desc, type: 'COUNTER', anim: 'counter',
  startup: 3, active: 26, endlag: 10, cooldown: 10, damage: 6, moveMult: 0,
  counter: { beats: ['STRIKE', 'RUSH', 'LAUNCHER', 'FLURRY', 'SLAM', 'COUNTER', 'BEAM'] },
  armor: true,
  onStart(f) { f.armorTimer = 0.5; f.match.vfx.blastSphere(f.chest(), 0x77fff0, 1.2, 0.2); },
  onCounter(f, attacker) {
    const p = attacker.chest();
    f.match.vfx.burst(p, { count: 26, color: 0xb4fff7, color2: 0x4b8cff, speed: [3, 9], life: [0.2, 0.5], size: [0.07, 0.18], shape: 'tetra' });
    f.match.combat.applyHit(f, attacker, spec(f, { name: M.skills.facetGuard.name, type: 'COUNTER', damage: 6, knockback: 12, lift: 5, heavy: true, noCounter: true }), f.pos);
  },
};
const faultline: MoveDef = {
  id: 'faultline', name: M.skills.faultline.name, desc: M.skills.faultline.desc, type: 'RUSH', anim: 'dashPunch',
  startup: 12, active: 10, endlag: 20, cooldown: 12, damage: 13, armor: true, moveMult: 0,
  onActiveStart(f, m) { f.armorTimer = 0.7; m.lunge = f.forward().multiplyScalar(13); m.keepVy = true; },
  onActive(f, m) { meleeSweep(f, m, { range: 3.4, arc: 95, spec: spec(f, { name: M.skills.faultline.name, type: 'RUSH', damage: 13, knockback: 13, lift: 3, guardBreak: true, heavy: true, armorPierce: true }) }); },
};
const prismCage: MoveDef = {
  id: 'prismCage', name: M.skills.prismCage.name, desc: M.skills.prismCage.desc, type: 'SLAM', anim: 'stomp',
  startup: 10, active: 8, endlag: 16, cooldown: 14, damage: 8, moveMult: 0,
  onActiveStart(f) { f.match.vfx.shockwave(f.pos, 0x77fff0, 3.6, 0.45); },
  onActive(f, m) { radialHit(f, f.pos, 3.6, spec(f, { name: M.skills.prismCage.name, type: 'SLAM', damage: 8, knockback: 4, lift: 1, status: 'rooted', statusTime: 1.1, heavy: true }), { hitSet: m.hitSet }); },
};
const worldshard: MoveDef = {
  id: 'worldshard', name: M.skills.worldshard.name, desc: M.skills.worldshard.desc, type: 'SLAM', anim: 'stomp',
  startup: 28, active: 6, endlag: 24, cooldown: 0, damage: 23, isUltimate: true, noCancel: true, invuln: true, moveMult: 0,
  onStart(f) { f.match.audio.play('ultimate', { pos: f.pos }); f.match.hud.ultimateBanner(f, M.skills.worldshard.name); },
  onActiveStart(f) { f.match.vfx.flash(f.chest(), 0xdfffff, 6, 0.25); f.match.vfx.light(f.pos, 0x77fff0, 120, 0.5); },
  onActive(f, m) { radialHit(f, f.pos, 5.5, spec(f, { name: M.skills.worldshard.name, type: 'SLAM', damage: 23, knockback: 16, lift: 13, ragdoll: true, heavy: true, guardBreak: true, armorPierce: true, noCounter: true }), { hitSet: m.hitSet }); },
};

const Z = {
  stats: { walkSpeed: 8.1, jump: 14.2, weight: 0.92, airControl: 1.18, dashCooldown: 1.15 },
  skills: {
    gravityWell: { name: 'Gravity Well', desc: 'Seed a local singularity that drags opponents toward its center.', damage: 6, cooldown: 9, startup: 7, active: 18, endlag: 12, radius: 5 },
    orbitalFeint: { name: 'Orbital Feint', desc: 'Curve around the target in a gravity-assisted side-switch and punish their facing.', damage: 8, cooldown: 8, startup: 4, active: 5, endlag: 12, range: 2.5 },
    downforce: { name: 'Downforce Dive', desc: 'Launch upward, then crash down with a gravity spike that grounds nearby enemies.', damage: 12, cooldown: 13, startup: 12, active: 8, endlag: 18, radius: 3.5 },
    singularity: { name: 'Singularity Fall', desc: 'Create a collapsing gravity well that pulls enemies in before a vertical implosion.', damage: 22, cooldown: 0, startup: 25, active: 15, endlag: 24, radius: 6 },
  },
};
const zephyrNumbers = nums('vesta', Z.stats, Z.skills, 'Black Orbit', Z.skills.singularity);
const gravityWell: MoveDef = {
  id: 'gravityWell', name: Z.skills.gravityWell.name, desc: Z.skills.gravityWell.desc, type: 'BEAM', anim: 'counter',
  startup: 7, active: 18, endlag: 12, cooldown: 9, damage: 6, moveMult: 0,
  onStart(f, m) { const p = f.forward().multiplyScalar(3).add(f.pos); p.y = Math.max(0, p.y); m.data.center = p; f.match.vfx.telegraph(p, 0xd49aff, 5, 0.4); },
  onActive(f, m) {
    const p = m.data.center as THREE.Vector3;
    f.match.vfx.burst(p, { count: 3, color: 0xd49aff, color2: 0x281c3d, speed: [0.5, 2], dir: UP, spread: 1, life: [0.2, 0.45], size: [0.08, 0.16], shape: 'tetra' });
    for (const e of f.enemies()) {
      if (m.hitSet.has(e) || !e.alive || e.pos.distanceTo(p) > 5) continue;
      m.hitSet.add(e);
      f.match.combat.applyHit(f, e, spec(f, { name: Z.skills.gravityWell.name, type: 'BEAM', damage: 6, pull: true, knockback: 8, lift: -1, hitstun: 0.28, status: 'rooted', statusTime: 0.55 }), p);
    }
  },
};
const orbitalFeint: MoveDef = {
  id: 'orbitalFeint', name: Z.skills.orbitalFeint.name, desc: Z.skills.orbitalFeint.desc, type: 'RUSH', anim: 'cartwheelKick',
  startup: 4, active: 5, endlag: 12, cooldown: 8, damage: 8, invuln: true, moveMult: 0,
  onActiveStart(f, m) {
    const t = f.match.combat.aimTarget(f, 8, 0.5);
    const side = f.forward().applyAxisAngle(UP, Math.PI / 2);
    const dest = t ? t.pos.clone().addScaledVector(side, 1.6) : f.pos.clone().addScaledVector(side, 2.5);
    dest.y = f.pos.y; m.data.dest = dest; f.teleport(dest);
    f.match.vfx.burst(dest, { count: 16, color: 0xd49aff, color2: 0x59406f, speed: [2, 6], life: [0.2, 0.4], size: [0.06, 0.13], shape: 'tetra' });
  },
  onActive(f, m) { meleeSweep(f, m, { range: 2.5, arc: 150, spec: spec(f, { name: Z.skills.orbitalFeint.name, type: 'RUSH', damage: 8, knockback: 7, lift: 4, hitstun: 0.55 }) }); },
};
const downforce: MoveDef = {
  id: 'downforce', name: Z.skills.downforce.name, desc: Z.skills.downforce.desc, type: 'SLAM', anim: 'flipKick',
  startup: 12, active: 8, endlag: 18, cooldown: 13, damage: 12, canAir: true, moveMult: 0,
  onStart(f, m) { m.data.startedY = f.pos.y; m.lunge = new THREE.Vector3(0, 15, 0); m.keepVy = false; },
  onActiveStart(f, m) { m.lunge = new THREE.Vector3(0, -24, 0); m.keepVy = false; },
  onActive(f, m) { if (m.data.done || (!f.grounded && m.t < m.startup + m.active - 1 / 60)) return; m.data.done = true; const impact = f.pos.clone().setY(0); f.match.vfx.shockwave(impact, 0xd49aff, 3.5, 0.28); radialHit(f, impact, 3.5, spec(f, { name: Z.skills.downforce.name, type: 'SLAM', damage: 12, knockback: 7, lift: -8, spike: true, ragdoll: true, heavy: true, status: 'rooted', statusTime: 1 }), { hitSet: m.hitSet }); },
};
const singularity: MoveDef = {
  id: 'singularity', name: Z.skills.singularity.name, desc: Z.skills.singularity.desc, type: 'SLAM', anim: 'flipKick',
  startup: 25, active: 15, endlag: 24, cooldown: 0, damage: 22, canAir: true, isUltimate: true, noCancel: true, invuln: true, moveMult: 0,
  onStart(f) { f.match.audio.play('ultimate', { pos: f.pos }); f.match.hud.ultimateBanner(f, Z.skills.singularity.name); },
  onActive(f, m) {
    if (m.data.done) return;
    if (m.t < m.startup + m.active * 0.65) {
      for (const e of f.enemies()) {
        if (e.alive && e.pos.distanceTo(f.pos) < 6) {
          const d = f.pos.clone().sub(e.pos).setY(0).normalize();
          e.body.applyImpulse({ x: d.x * 0.7, y: 0.05, z: d.z * 0.7 }, true);
        }
      }
      f.match.vfx.burst(f.pos, { count: 5, color: 0xd49aff, color2: 0x281c3d, speed: [1, 3], life: [0.2, 0.5], size: [0.08, 0.18], shape: 'tetra' });
      return;
    }
    m.data.done = true;
    f.match.vfx.blastSphere(f.pos, 0xd49aff, 5.5, 0.4);
    f.match.vfx.shockwave(f.pos, 0xd49aff, 8, 0.55);
    radialHit(f, f.pos, 6, spec(f, { name: Z.skills.singularity.name, type: 'SLAM', damage: 22, knockback: 10, lift: 16, ragdoll: true, heavy: true, armorPierce: true, noCounter: true }), { hitSet: m.hitSet });
    f.match.camRig.addTrauma(f.isPlayer ? 0.8 : 0.3);
  },
};


const overclockBurst: MoveDef = {
  id: 'overclockBurst', name: 'Overclock Burst', desc: 'Dump stored plasma in a close-range radial pulse that interrupts nearby attacks.', type: 'SLAM', anim: 'awaken',
  startup: 8, active: 5, endlag: 14, cooldown: 16, damage: 12, moveMult: 0,
  onActiveStart(f) { f.match.vfx.flash(f.chest(), 0xff8cff, 3.2, 0.16); },
  onActive(f, m) { radialHit(f, f.pos, 3.8, spec(f, { name: 'Overclock Burst', type: 'SLAM', damage: 12, knockback: 13, lift: 6, hitstun: 0.7, heavy: true }), { hitSet: m.hitSet }); },
};
const resonantBurst: MoveDef = {
  id: 'resonantBurst', name: 'Resonant Burst', desc: 'A quick expanding ring that creates breathing room and briefly disrupts enemy rhythm.', type: 'BEAM', anim: 'castDown',
  startup: 7, active: 4, endlag: 14, cooldown: 16, damage: 10, moveMult: 0,
  onActiveStart(f) { f.match.vfx.shockwave(f.chest(), 0x68f6ff, 4.8, 0.32); },
  onActive(f, m) { radialHit(f, f.pos, 4.4, spec(f, { name: 'Resonant Burst', type: 'BEAM', damage: 10, knockback: 15, lift: 4, status: 'winded', statusTime: 2.5, heavy: true }), { hitSet: m.hitSet }); },
};
const shardCrash: MoveDef = {
  id: 'shardCrash', name: 'Shard Crash', desc: 'Drive both fists into the arena, breaking guards and knocking clustered enemies away.', type: 'SLAM', anim: 'hammerFist',
  startup: 15, active: 5, endlag: 18, cooldown: 16, damage: 15, moveMult: 0,
  onActiveStart(f) { f.match.vfx.shockwave(f.pos, 0x77fff0, 4.2, 0.35); },
  onActive(f, m) { radialHit(f, f.pos, 4.2, spec(f, { name: 'Shard Crash', type: 'SLAM', damage: 15, knockback: 15, lift: 8, guardBreak: true, heavy: true }), { hitSet: m.hitSet }); },
};
const gravityCollapse: MoveDef = {
  id: 'gravityCollapse', name: 'Gravity Collapse', desc: 'Compress a gravity pocket around Zephyrine, dragging nearby enemies inward before a sharp upward implosion.', type: 'SLAM', anim: 'castDown',
  startup: 16, active: 8, endlag: 18, cooldown: 18, damage: 15, moveMult: 0,
  onActive(f, m) {
    if (m.data.done) return;
    m.data.done = true;
    for (const e of f.enemies()) {
      if (!e.alive || e.pos.distanceTo(f.pos) > 5.5) continue;
      const d = f.pos.clone().sub(e.pos).setY(0).normalize();
      e.body.applyImpulse({ x: d.x * 2.2, y: 0.35, z: d.z * 2.2 }, true);
    }
    f.match.vfx.blastSphere(f.pos, 0xd49aff, 4.2, 0.3);
    radialHit(f, f.pos, 4.2, spec(f, { name: 'Gravity Collapse', type: 'SLAM', damage: 15, knockback: 7, lift: 11, heavy: true, status: 'rooted', statusTime: 0.8 }), { hitSet: m.hitSet });
  },
};

function kitDef(id: CharacterDef['id'], name: string, title: string, element: ElementId, style: string, blurb: string, color: number, ratings: CharacterDef['ratings'], numbers: CharacterDef['numbers'], rig: (alt: boolean) => Rig, skills: MoveDef[], ultimate: MoveDef, ai: CharacterDef['ai']): CharacterDef {
  return { id, name, title, element, playstyle: style, blurb, color, ratings, numbers, buildRig: rig, m1: makeM1Moves(numbers, element), skills, ultimate, awakening: { name: numbers.awakening.name, desc: numbers.awakening.desc }, onHitDealt: id === 'kaelen' ? (f) => { for (const slot of ['skill1', 'skill2', 'skill3']) { const cd = f.cooldown(slot); if (cd > 0) f.cooldowns.set(slot, Math.max(0, cd - 0.16)); } } : undefined, ai };
}

export const KAELEN: CharacterDef = kitDef('kaelen', 'Kaelen Voss', 'The Phase Runner', 'plasma', 'Blink Striker', 'A mobile hit-and-run specialist whose confirmed hits feed Phase Tempo, reducing skill cooldowns while delayed energy snares punish recovery.', 0xff5eff, { power: 3, speed: 5, range: 3, defense: 1, difficulty: 4 }, kaelenNumbers, (alt) => buildSilhouette(plasma, alt, 'runner'), [phaseCut, afterimageMine, vectorBreak, overclockBurst], eventHorizon, { preferredRange: 2.2, style: 'speed' });
export const SORA: CharacterDef = kitDef('sora', 'Sora Vance', 'The Resonant', 'sound', 'Disruptor', 'A spacing specialist whose directional pressure waves interrupt rhythm, push enemies out of range and break defensive stances.', 0x68f6ff, { power: 3, speed: 3, range: 5, defense: 2, difficulty: 3 }, soraNumbers, (alt) => buildSilhouette(sound, alt, 'sound'), [pulseLance, feedbackWall, breakNote, resonantBurst], cathedral, { preferredRange: 5, style: 'control' });
export const MAGNUS: CharacterDef = kitDef('magnus', 'Magnus Golem', 'The Prism Bastion', 'crystal', 'Juggernaut', 'A slow, durable counter-fighter who converts blocked pressure into reflected force and controls space with crystal restraints.', 0x77fff0, { power: 5, speed: 1, range: 2, defense: 5, difficulty: 2 }, magnusNumbers, (alt) => buildSilhouette(crystal, alt, 'tank'), [facetGuard, faultline, prismCage, shardCrash], worldshard, { preferredRange: 2.5, style: 'tank' });
export const ZEPHYRINE: CharacterDef = kitDef('zephyrine', 'Zephyrine Nightshade', 'The Gravity Weaver', 'void', 'Gravity Technician', 'A technical aerial fighter who bends positioning with singularities, side-switch feints and dive attacks that ground careless opponents.', 0xd49aff, { power: 4, speed: 4, range: 4, defense: 2, difficulty: 5 }, zephyrNumbers, (alt) => buildSilhouette(voidP, alt, 'void'), [gravityWell, orbitalFeint, downforce, gravityCollapse], singularity, { preferredRange: 4, style: 'aerial' });
