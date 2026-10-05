import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { spec } from '../../combat/actions';
import { grab, strike, launcher, counter, counterHit, animSeg, type Flavor } from '../../combat/melee';
import { beam } from '../../combat/fxmesh';
import { TAU, rand } from '../../core/math';
import { emitFrom } from '../shared';
import { buildNerissaRig } from './model';
import type { CharacterDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.nerissa;
const S = C.skills;
const _v = new THREE.Vector3();

function splash(vfx: VFX, p: THREE.Vector3, scale = 1): void {
  vfx.burst(p, { count: Math.round(20 * scale), color: 0xbff6ff, color2: 0x1fb5c9, speed: [3 * scale, 9 * scale], up: 4, gravity: 20, life: [0.4, 0.8], size: [0.1, 0.22], shape: 'puff', additive: false });
  vfx.burst(p, { count: Math.round(12 * scale), color: 0xe0ffff, color2: 0x5ee8ff, speed: [4, 10 * scale], life: [0.2, 0.4], size: [0.06, 0.1], shape: 'spark' });
  vfx.shockwave(p, 0x9ff6ff, 2 * scale, 0.35);
}

const water = (statusTime: number): Flavor => ({ element: 'water', status: 'soaked', statusTime, fx: (f, at, power) => splash(f.match.vfx, at, 0.4 + power * 0.5) });

/** Spray streaming from the hands while an ability is out. */
function handSpray(f: Fighter): void {
  const o = { count: 2, color: 0xbff6ff, color2: 0x1fb5c9, speed: [0.5, 2] as [number, number], gravity: 10, life: [0.25, 0.45] as [number, number], size: [0.08, 0.14] as [number, number], shape: 'puff' as const, additive: false };
  f.match.vfx.burst(f.rig.worldPos('handR', _v), o);
}

// ---------------------------------------------------------------------------
// Riptide: a water tether that reaches a few meters out, reels the target in and slams them.
const riptide = grab('riptide', S.riptide, water(S.riptide.soakTime), {
  finish: 'slam',
  reach: 9,
  anim: 'whip',
  finishAnim: 'slamDown',
  holding: (f, e) => {
    const hand = f.rig.worldPos('handR', new THREE.Vector3());
    f.match.vfx.burst(hand.lerp(e.chest(), Math.random()), { count: 2, color: 0xe0ffff, color2: 0x1fb5c9, speed: [0.2, 1], life: [0.15, 0.3], size: [0.08, 0.14], shape: 'puff' });
  },
  onFinish: (f, e) => splash(f.match.vfx, e.pos.clone().setY(Math.max(0, e.groundY) + 0.3), 1.4),
});

const tideLash = strike('tideLash', S.tideLash, water(S.tideLash.soakTime), {
  anim: 'whip',
  trail: (f, m) => {
    // The whip itself: a short-lived water arc sweeping in front of her.
    const k = (m.t - m.startup) / Math.max(0.01, m.active);
    const fwd = f.forward(new THREE.Vector3());
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    for (let i = 1; i <= 6; i++) {
      const a = (k - 0.5) * 1.6;
      const r = (i / 6) * S.tideLash.range;
      const p = f.chest().addScaledVector(fwd, Math.cos(a) * r).addScaledVector(right, Math.sin(a) * r);
      f.match.vfx.burst(p, { count: 1, color: 0xe0ffff, color2: 0x1fb5c9, speed: [0.2, 1], life: [0.12, 0.25], size: [0.12, 0.2], shape: 'puff' });
    }
  },
});

const undertowKick = launcher('undertowKick', S.undertowKick, water(S.undertowKick.soakTime), {
  anim: 'moonsault',
  trail: (f) => f.match.vfx.burst(f.rig.worldPos('footR', _v), { count: 2, color: 0xe0ffff, color2: 0x1fb5c9, speed: [0.5, 2], life: [0.2, 0.35], size: [0.12, 0.2], shape: 'puff' }),
});

const stillWater = counter('stillWater', S.stillWater, water(S.stillWater.soakTime), (f, att) => {
  const mt = f.match;
  splash(mt.vfx, f.chest(), 1.5);
  mt.audio.play('splash', { pos: f.pos, vol: 1.3 });
  if (!att.alive) return;
  const dir = att.pos.clone().sub(f.pos).setY(0).normalize();
  mt.vfx.shockwave(att.chest(), 0x9ff6ff, 3.2, 0.3, { normal: dir });
  mt.combat.applyHit(f, att, counterHit(f, S.stillWater, water(S.stillWater.soakTime), dir), f.pos);
});

// ---------------------------------------------------------------------------
// Tidal Crush: surge into the target, hold them in a whirlpool, then launch them on a geyser.
const U = C.ultimate;
const tidalCrush: MoveDef = {
  ...grab('tidalCrush', { ...U, slamDamage: U.damage } as never, water(5), { finish: 'throw', reach: U.speed, hold: 0.7, anim: 'grab', finishAnim: 'castUp' }),
  name: U.name,
  desc: U.desc,
  isUltimate: true,
  invuln: true,
  cooldown: 0,
  ai: { min: 0, max: 6, kind: 'melee' },
  onStart(f, m) {
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(U.speed);
    m.keepVy = true;
    f.match.audio.play('ultimate', { pos: f.pos });
    f.match.hud.ultimateBanner(f, U.name);
  },
  onUpdate(f, m) {
    const e = m.data.held as Fighter | undefined;
    if (!e || m.phase !== 'endlag') return;
    const mt = f.match;
    const ht = m.t - m.startup - m.active;
    if (ht < 0.7 && e.alive) {
      // Whirlpool spin around the held target
      animSeg(m, 'grab', 'endlag', 0.05);
      const a = ht * 14;
      e.teleport(f.forward(_v).multiplyScalar(1.3).add(f.pos).setY(f.pos.y + 0.3 + ht * 1.2));
      e.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      for (let i = 0; i < 3; i++) {
        const aa = a + (i * TAU) / 3;
        mt.vfx.burst(e.pos.clone().add(new THREE.Vector3(Math.cos(aa) * 1.2, rand(-0.6, 0.8), Math.sin(aa) * 1.2)), { count: 1, color: 0xe0ffff, color2: 0x1fb5c9, speed: [0.2, 0.6], life: [0.25, 0.45], size: [0.15, 0.25], shape: 'puff' });
      }
    } else if (!m.data.finished) {
      m.data.finished = true;
      animSeg(m, 'castUp', 'active', 0.6);
      const g = e.pos.clone().setY(Math.max(0, e.groundY) + 0.1);
      const column = beam(0x9ff6ff, 1.1);
      column.position.copy(g);
      column.lookAt(g.clone().setY(g.y + 20));
      column.scale.z = 18;
      mt.scene.add(column);
      let t = 0;
      mt.addEffect({
        update(dt) {
          t += dt;
          (column.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.7 * (1 - t / 0.55));
          column.scale.x = column.scale.y = 1 + t * 2;
          return t < 0.55;
        },
        dispose() {
          mt.scene.remove(column);
        },
      });
      splash(mt.vfx, g.clone().setY(g.y + 0.5), 3);
      mt.vfx.burst(g, { count: 50, color: 0xe0ffff, color2: 0x1fb5c9, speed: [6, 14], up: 20, gravity: 18, life: [0.6, 1.2], size: [0.15, 0.3], shape: 'puff', additive: false, radius: 1 });
      mt.audio.play('bigExplosion', { pos: g, vol: 0.8 });
      mt.audio.play('splash', { pos: g, vol: 1.5 });
      mt.camRig.addTrauma(f.isPlayer || e.isPlayer ? 0.7 : 0.3);
      mt.combat.applyHit(f, e, spec(f, { name: U.name, type: 'GRAB', damage: U.damage, knockback: 2, lift: U.lift, ragdoll: true, ragdollTime: 1.6, heavy: true, unblockable: true, noCounter: true, armorPierce: true, status: 'soaked', statusTime: 5 }), f.pos);
    } else {
      animSeg(m, 'castUp', 'endlag', (ht - 0.7) / Math.max(0.05, m.endlag - 0.7));
    }
  },
};

// ---------------------------------------------------------------------------
export const NERISSA: CharacterDef = {
  id: 'nerissa',
  name: 'Nerissa Vale',
  title: 'The Undertow',
  element: 'water',
  playstyle: 'Control',
  blurb: 'A fluid grappler who reels enemies in with water tethers, cracks her tide whip across the arena and punishes careless strikes with Still Water.',
  color: 0x1fb5c9,
  ratings: { power: 3, speed: 3, range: 4, defense: 3, difficulty: 3 },
  numbers: C,
  buildRig: buildNerissaRig,
  m1: makeM1Moves(C, 'water'),
  skills: [riptide, tideLash, undertowKick, stillWater],
  ultimate: tidalCrush,
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
  },
  onHitDealt(f, target, s) {
    if (!f.awakened || s.silent || s.damage <= 0) return;
    // Maelstrom: every hit Soaks and tugs the target closer.
    target.addStatus('soaked', 2, f);
    const d = _v.subVectors(f.pos, target.pos).setY(0);
    const dist = d.length();
    if (dist > 2) target.nudge((d.x / dist) * C.awakening.pull * 0.2, 0, (d.z / dist) * C.awakening.pull * 0.2);
  },
  onUpdate(f, dt) {
    emitFrom(f, 'handL', dt, f.awakened ? 10 : 3, { count: 1, color: 0xbff6ff, speed: [0, 0.4], gravity: 8, life: [0.3, 0.5], size: [0.05, 0.09], shape: 'puff', additive: false });
    emitFrom(f, 'handR', dt, f.awakened ? 10 : 3, { count: 1, color: 0xbff6ff, speed: [0, 0.4], gravity: 8, life: [0.3, 0.5], size: [0.05, 0.09], shape: 'puff', additive: false });
    if (f.awakened && f.state === 'move') handSpray(f);
    if (f.awakened && Math.random() < dt * 14) {
      const a = Math.random() * TAU;
      f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a) * 0.8, rand(-0.8, 0.6), Math.sin(a) * 0.8)), { count: 1, color: 0xe0ffff, color2: 0x1fb5c9, speed: [0.5, 1.5], dir: new THREE.Vector3(-Math.sin(a), 0.2, Math.cos(a)), spread: 0.2, life: [0.3, 0.5], size: [0.06, 0.1], shape: 'spark' });
    }
  },
  ai: { preferredRange: 3.5, style: 'control' },
};
