import * as THREE from 'three';
import { CHARACTERS } from '../../config/characters';
import { makeM1Moves } from '../../combat/common';
import { meleeSweep, radialHit, spec } from '../../combat/actions';
import { acrobat, grab, animSeg, type Flavor } from '../../combat/melee';
import { beam, bubble, crescent } from '../../combat/fxmesh';
import { Tether, dropTether, dragToward } from '../kitfx';
import { TAU, rand } from '../../core/math';
import { emitFrom, linkCombos } from '../shared';
import { buildNerissaRig } from './model';
import type { CharacterDef, ResourceDef } from '../types';
import type { Fighter } from '../../combat/fighter';
import type { MoveDef } from '../../combat/types';
import type { VFX } from '../../render/vfx';

const C = CHARACTERS.nerissa;
const S = C.skills;
const X = C.combos;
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
// Tide: builds with every hit (twice as fast in Maelstrom) and from damage
// absorbed by Still Water. A full meter turns the next Tide Lash into a wave.
// ---------------------------------------------------------------------------
const TIDE: ResourceDef = {
  name: 'Tide',
  max: 100,
  color: 0x3ad8f0,
  onHit: 5,
  onAbilityHit: 7,
  regen: -3,
  delay: 5,
  label: (f) => (f.res >= 100 ? 'Tidal Wave ready' : `Tide ${Math.floor(f.res)}`),
  barColor: (f) => (f.res >= 100 ? 0xbff6ff : 0x3ad8f0),
  onFull(f) {
    f.match.hud.popup('TIDE FULL', f.pos, 0xbff6ff, 'small');
    splash(f.match.vfx, f.chest(), 0.6);
  },
};

// ---------------------------------------------------------------------------
/** Pull: a water tether yanks the first enemy within 9 m to her feet. */
const R = S.riptide;
const riptide: MoveDef = {
  id: 'riptide',
  name: R.name,
  type: 'GRAB',
  desc: R.desc,
  anim: 'whip',
  startup: R.startup,
  active: R.active,
  endlag: R.endlag,
  cooldown: R.cooldown,
  damage: R.damage,
  canAir: true,
  track: true,
  moveMult: 0,
  ai: { min: 3, max: R.range, kind: 'ranged', weight: 1.2 },
  onStart(f) {
    f.match.audio.play('whip', { pos: f.pos, pitch: 0.85 });
  },
  onActiveStart(f, m) {
    const mt = f.match;
    const tether = new Tether(mt, 0x9ff6ff, 0.13);
    m.data.tether = tether;
    m.data.reachT = 0;
    const t = mt.combat.aimTarget(f, R.range, 0.45);
    m.data.target = t;
    const hand = f.rig.worldPos('handR', new THREE.Vector3());
    m.data.tip = t ? t.chest() : f.forward(new THREE.Vector3()).multiplyScalar(R.range).add(hand);
  },
  onUpdate(f, m, dt) {
    const mt = f.match;
    const tether = m.data.tether as Tether | undefined;
    if (!tether) return;
    const hand = f.rig.worldPos('handR', _v);
    const pulled = m.data.pulled as Fighter | undefined;
    if (pulled) {
      // Reel them in.
      const k = Math.min(1, (m.data.pullT as number) / R.pullTime);
      m.data.pullT = (m.data.pullT as number) + dt;
      const from = m.data.from as THREE.Vector3;
      const to = f.forward(new THREE.Vector3()).multiplyScalar(1.3).add(f.pos);
      to.y = f.pos.y;
      dragToward(pulled, from.clone().lerp(to, k * k), 1);
      tether.set(hand, pulled.chest(), Math.sin(m.t * 40) * 0.3);
      mt.vfx.burst(pulled.pos, { count: 2, color: 0xe0ffff, color2: 0x1fb5c9, speed: [0.5, 2], gravity: 10, life: [0.25, 0.45], size: [0.1, 0.18], shape: 'puff', additive: false });
      if (k >= 1 && !m.data.landed) {
        m.data.landed = true;
        tether.dispose();
        pulled.stun('hit', R.stun);
        splash(mt.vfx, pulled.chest(), 0.9);
        mt.audio.play('splash', { pos: pulled.pos });
      }
      return;
    }
    if (m.phase === 'active') {
      // The tether shoots out; the hit is checked when it reaches the tip.
      const k = Math.min(1, (m.t - m.startup) / m.active);
      const target = m.data.target as Fighter | null;
      const tip = target && target.alive ? target.chest() : (m.data.tip as THREE.Vector3);
      tether.set(hand, hand.clone().lerp(tip, k));
      if (k >= 0.99 && !m.data.checked) {
        m.data.checked = true;
        if (target && target.alive && target.pos.distanceTo(f.pos) <= R.range + 0.6) {
          const r = mt.combat.applyHit(f, target, spec(f, { name: R.name, type: 'GRAB', damage: R.damage, hitstun: R.pullTime + 0.3, stunKind: 'grabbed', unblockable: true, status: 'soaked', statusTime: R.soakTime, hitstop: 0.04 }), f.pos);
          if (r === 'hit') {
            m.connected = true;
            m.data.pulled = target;
            m.data.pullT = 0;
            m.data.from = target.pos.clone();
          }
        }
      }
    } else if (m.phase === 'endlag' && !m.data.landed) {
      // Missed: the tether snaps back.
      const k = Math.min(1, (m.t - m.startup - m.active) / 0.15);
      const tip = m.data.tip as THREE.Vector3;
      tether.set(hand, tip.clone().lerp(hand, k));
      if (k >= 1) tether.dispose();
    }
  },
  onEnd(_f, m) {
    dropTether(m.data);
  },
  onCancel(_f, m) {
    dropTether(m.data);
    const pulled = m.data.pulled as Fighter | undefined;
    if (pulled && pulled.state === 'stun' && pulled.stunKind === 'grabbed') pulled.stunTime = Math.min(pulled.stunTime, 0.1);
  },
};

/** Spacing poke with a sweet spot at the tip; a full Tide adds a travelling wave. */
const L = S.tideLash;
const tideLash: MoveDef = {
  id: 'tideLash',
  name: L.name,
  type: 'STRIKE',
  desc: L.desc,
  anim: 'whip',
  startup: L.startup,
  active: L.active,
  endlag: L.endlag,
  cooldown: L.cooldown,
  damage: L.damage,
  canAir: true,
  track: true,
  moveMult: 0.1,
  ai: { min: 2.5, max: L.range, kind: 'melee', weight: 1.2 },
  onStart(f, m) {
    m.lunge = f.forward(new THREE.Vector3()).multiplyScalar(2);
    m.keepVy = true;
    f.match.audio.play('whip', { pos: f.pos });
  },
  onActiveStart(f) {
    if (f.res < 100) return;
    f.spendRes(100);
    const mt = f.match;
    const fwd = f.forward(new THREE.Vector3());
    const mesh = crescent(0x9ff6ff, 1.4);
    mesh.scale.set(1, 1.3, 1);
    mt.audio.play('splash', { pos: f.pos, vol: 1.3, pitch: 0.8 });
    mt.hud.popup('TIDAL WAVE!', f.pos, 0xbff6ff, 'big');
    mt.projectiles.spawn({
      owner: f,
      element: 'water',
      pos: f.pos.clone().addScaledVector(fwd, 1.4).setY(Math.max(0, f.groundY) + 0.7),
      vel: fwd.clone().multiplyScalar(L.waveSpeed),
      radius: 1.3,
      grow: 1.1,
      life: 1.3,
      pierce: true,
      mesh,
      spec: (p) => spec(f, { name: 'Tidal Wave', type: 'PROJECTILE', damage: L.waveDamage, knockback: 18, lift: 7, ragdoll: true, heavy: true, status: 'soaked', statusTime: L.soakTime, dir: p.vel.clone().normalize() }),
      onUpdate: (p) => {
        mesh.scale.setScalar(p.radius / 1.3);
        mt.vfx.burst(p.pos.clone().setY(Math.max(0.1, p.pos.y - 0.5)), { count: 3, color: 0xe0ffff, color2: 0x1fb5c9, speed: [1, 3], up: 3, gravity: 16, life: [0.3, 0.6], size: [0.15, 0.3], shape: 'puff', additive: false, radius: p.radius * 0.7 });
      },
      onHit: (_p, t) => splash(mt.vfx, t.chest(), 0.8),
      onExpire: (p) => splash(mt.vfx, p.pos, 1),
    });
  },
  onActive(f, m) {
    const mt = f.match;
    // The whip arc sweeping in front of her.
    const k = (m.t - m.startup) / Math.max(0.01, m.active);
    const fwd = f.forward(new THREE.Vector3());
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    for (let i = 1; i <= 6; i++) {
      const a = (k - 0.5) * 1.6;
      const r = (i / 6) * L.range;
      const p = f.chest().addScaledVector(fwd, Math.cos(a) * r).addScaledVector(right, Math.sin(a) * r);
      mt.vfx.burst(p, { count: 1, color: i === 6 ? 0xffffff : 0xe0ffff, color2: 0x1fb5c9, speed: [0.2, 1], life: [0.12, 0.25], size: [i === 6 ? 0.24 : 0.12, 0.2], shape: 'puff' });
    }
    const half = (L.arc * Math.PI) / 360;
    const reach = L.range * (f.awakened ? 1.2 : 1);
    for (const e of f.enemies()) {
      if (m.hitSet.has(e)) continue;
      _v.subVectors(e.pos, f.pos);
      if (Math.abs(_v.y) > 2.2) continue;
      _v.y = 0;
      const d = _v.length();
      if (d > reach + 0.45) continue;
      if (d > 0.6 && Math.acos(Math.max(-1, Math.min(1, _v.dot(fwd) / d))) > half) continue;
      m.hitSet.add(e);
      const tip = d >= L.tipFrom;
      const r = mt.combat.applyHit(f, e, spec(f, { name: tip ? 'Tide Lash (Tip)' : L.name, type: 'STRIKE', damage: L.damage * (tip ? 2 : 1) * (f.awakened ? 1.25 : 1), knockback: L.knockback * (tip ? 1.5 : 1), lift: L.lift + (tip ? 4 : 0), ragdoll: tip, heavy: tip, status: 'soaked', statusTime: L.soakTime }), f.pos);
      if (r === 'hit' || r === 'armored') {
        m.connected = true;
        splash(mt.vfx, e.chest(), tip ? 1 : 0.5);
        if (tip) mt.hud.popup('TIPPER!', e.pos, 0xbff6ff, 'small');
      }
    }
  },
  onEndlagStart(_f, m) {
    m.lunge = null;
  },
};

/** Evasive flip: a back handspring (untouchable) that springs into a two-footed kick. */
const BH = S.breakerHandspring;
const breakerHandspring = acrobat('breakerHandspring', BH, water(BH.soakTime), {
  anim: 'handspring',
  leap: [-9, 5],
  dive: [24, -1],
  evade: true,
  single: true,
  ai: { min: 0, max: 4, kind: 'melee', weight: 1.1 },
  trail: (f) => {
    const mt = f.match;
    for (const j of ['footL', 'footR'] as const) mt.vfx.burst(f.rig.worldPos(j, _v), { count: 2, color: 0xe0ffff, color2: 0x1fb5c9, speed: [0.5, 2], gravity: 12, life: [0.25, 0.45], size: [0.1, 0.18], shape: 'puff', additive: false });
  },
  onHit: (f, t) => splash(f.match.vfx, t.chest(), 0.7),
});

/** Absorb barrier: hits feed Tide, then everything bursts back out. */
const W = S.stillWater;
const stillWater: MoveDef = {
  id: 'stillWater',
  name: W.name,
  type: 'SHIELD',
  desc: W.desc,
  anim: 'counter',
  startup: W.startup,
  active: W.active,
  endlag: W.endlag,
  cooldown: W.cooldown,
  damage: W.damage,
  canAir: true,
  moveMult: 0,
  ai: { min: 0, max: 4, kind: 'self', weight: 0.9 },
  onStart(f, m) {
    m.data.absorbed = 0;
    f.body.setLinvel({ x: 0, y: Math.min(0, f.vel.y), z: 0 }, true);
    f.match.audio.play('bubble', { pos: f.pos });
  },
  onActiveStart(f, m) {
    const orb = bubble(1.35);
    orb.position.copy(f.pos);
    f.match.scene.add(orb);
    m.data.orb = orb;
  },
  onActive(f, m) {
    const orb = m.data.orb as THREE.Object3D | undefined;
    if (orb) {
      orb.position.copy(f.pos);
      orb.scale.setScalar(1 + Math.sin(m.t * 9) * 0.04);
    }
    m.lunge = new THREE.Vector3(0, 0, 0);
    m.keepVy = !f.grounded;
  },
  onEndlagStart(f, m) {
    removeOrb(f, m.data);
    const mt = f.match;
    const absorbed = m.data.absorbed as number;
    const c = f.chest();
    splash(mt.vfx, c, 1.4 + Math.min(2, absorbed / 10));
    mt.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.05), 0x9ff6ff, W.radius * 2, 0.4);
    mt.audio.play('splash', { pos: f.pos, vol: 1.2 });
    const dmg = Math.min(W.maxDamage, W.damage + absorbed * W.absorbScale);
    radialHit(f, f.pos, W.radius, spec(f, { name: W.name, type: 'SHIELD', damage: dmg * (f.awakened ? 1.25 : 1), knockback: W.knockback + Math.min(10, absorbed * 0.4), lift: W.lift, ragdoll: absorbed > 0, heavy: absorbed > 6, status: 'soaked', statusTime: W.soakTime }));
    if (absorbed > 0) mt.hud.popup(`RELEASE ${Math.round(absorbed)}`, f.pos, 0xbff6ff, 'small');
  },
  onEnd(f, m) {
    removeOrb(f, m.data);
  },
  onCancel(f, m) {
    removeOrb(f, m.data);
  },
};

function removeOrb(f: Fighter, data: Record<string, unknown>): void {
  const orb = data.orb as THREE.Object3D | undefined;
  if (orb) f.match.scene.remove(orb);
  data.orb = undefined;
}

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
// Skill combinations
// ---------------------------------------------------------------------------
/** Riptide -> Tide Lash: a whirlpool of whip strikes all around her. */
const maelstromLash = acrobat('maelstromLash', X.maelstromLash, water(X.maelstromLash.soakTime), {
  anim: 'spin',
  every: 0.14,
  radial: true,
  ai: { min: 0, max: 3.6, kind: 'melee', weight: 1.3 },
  trail: (f, m) => {
    const a = m.t * 16;
    for (const k of [0, Math.PI]) f.match.vfx.burst(f.pos.clone().add(new THREE.Vector3(Math.cos(a + k) * 3, 0.1, Math.sin(a + k) * 3)), { count: 2, color: 0xbff6ff, color2: 0x1fb5c9, speed: [0.5, 2], gravity: 10, life: [0.25, 0.45], size: [0.14, 0.24], shape: 'puff', additive: false });
  },
  onHit: (f, t) => splash(f.match.vfx, t.chest(), 0.9),
});

/** Breaker Handspring -> Riptide: reel the downed enemy back in onto a rising knee. */
const snapBase = acrobat('undertowSnap', X.undertowSnap, water(X.undertowSnap.soakTime), {
  anim: 'risingKnee',
  selfLift: 11,
  single: true,
  ai: { min: 0, max: 10, kind: 'melee', weight: 1.3 },
  trail: (f) => handSpray(f),
});
const undertowSnap: MoveDef = {
  ...snapBase,
  onStart(f, m) {
    snapBase.onStart!(f, m);
    const t = m.data.target as Fighter | null;
    if (!t || !t.alive || t.pos.distanceTo(f.pos) > X.undertowSnap.reach) return;
    // Yank them back to the knee.
    const d = _v.subVectors(f.pos, t.pos).setY(0);
    const dist = d.length();
    t.setVel(d.normalize().multiplyScalar(Math.min(26, dist * 3.2)).setY(4));
    f.match.vfx.bolt(f.rig.worldPos('handR', new THREE.Vector3()), t.chest(), 0x9ff6ff, { width: 0.12, life: 0.18, segments: 8, jag: 0.15 });
    f.match.audio.play('whip', { pos: f.pos });
    splash(f.match.vfx, t.chest(), 0.5);
  },
};

/** Still Water -> Breaker Handspring: ride a geyser into an overhead bicycle kick. */
const geyserBase = acrobat('geyserSpring', X.geyserSpring, water(4), {
  anim: 'bicycleKick',
  leap: [2, 12],
  single: true,
  ai: { min: 0, max: 3, kind: 'melee', weight: 1.3 },
  trail: (f) => f.match.vfx.burst(f.pos.clone().setY(f.pos.y - 0.9), { count: 3, color: 0xe0ffff, color2: 0x1fb5c9, speed: [1, 3], up: -4, gravity: 10, life: [0.3, 0.5], size: [0.2, 0.32], shape: 'puff', additive: false }),
});
const geyserSpring: MoveDef = {
  ...geyserBase,
  onStart(f, m) {
    geyserBase.onStart!(f, m);
    const mt = f.match;
    const g = f.pos.clone().setY(f.groundY + 0.05);
    splash(mt.vfx, g, 1.3);
    mt.vfx.shockwave(g, 0x9ff6ff, X.geyserSpring.geyserRadius * 2, 0.4);
    mt.audio.play('splash', { pos: g, vol: 1.1 });
    radialHit(f, f.pos, X.geyserSpring.geyserRadius, spec(f, { name: X.geyserSpring.name, type: 'LAUNCHER', damage: X.geyserSpring.geyserDamage, knockback: 2, lift: 11, hitstun: 0.6, status: 'soaked', statusTime: 4 }));
  },
};

const COMBOS = linkCombos('nerissa', [
  [riptide, tideLash, maelstromLash],
  [breakerHandspring, riptide, undertowSnap],
  [stillWater, breakerHandspring, geyserSpring],
]);

// ---------------------------------------------------------------------------
export const NERISSA: CharacterDef = {
  id: 'nerissa',
  name: 'Nerissa Vale',
  title: 'The Undertow',
  element: 'water',
  playstyle: 'Control',
  blurb: 'A fluid controller who yanks enemies in with Riptide, spaces with the tip of her whip, handsprings clear of attacks and drinks damage with Still Water to fuel her Tide.',
  color: 0x1fb5c9,
  ratings: { power: 3, speed: 3, range: 4, defense: 3, difficulty: 3 },
  numbers: C,
  buildRig: buildNerissaRig,
  m1: makeM1Moves(C, 'water'),
  skills: [riptide, tideLash, breakerHandspring, stillWater],
  combos: COMBOS,
  ultimate: tidalCrush,
  resource: TIDE,
  absorbHit(f, _att, _s, dmg) {
    const m = f.move;
    if (!m || f.state !== 'move') return undefined;
    if (m.def.id === 'stillWater' && m.phase === 'active') {
      m.data.absorbed = (m.data.absorbed as number) + dmg;
      f.gainRes(dmg * 4);
      splash(f.match.vfx, f.chest(), 0.5);
      f.match.audio.play('bubble', { pos: f.pos, pitch: 1.3 });
      return 0;
    }
    return undefined;
  },
  awakening: {
    name: C.awakening.name,
    desc: C.awakening.desc,
  },
  onHitDealt(f, target, s) {
    if (!f.awakened || s.silent || s.damage <= 0) return;
    f.gainRes(6);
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
