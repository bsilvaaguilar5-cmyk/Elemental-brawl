import * as THREE from 'three';
import { rand, TAU } from '../core/math';
import { box, cone, cyl, dodeca, ico, merge, glowMaterial } from '../render/toon';
import { ARENA_RADIUS } from '../world/arena';
import type { Match } from './match';
import type { Fighter } from '../combat/fighter';

// ============================================================================
// Items: power-ups that drop onto the arena during a match. Walk over one to
// take it. Timed effects are buffs on the fighter (separate from statuses, so
// they never feed elemental reactions).
// ============================================================================

export type BuffId = 'haste' | 'power' | 'aegis';
export type ItemKind = 'heal' | 'core' | 'haste' | 'power' | 'aegis' | 'hourglass' | 'storm';
export type ItemFreq = 'off' | 'low' | 'normal' | 'high';

export const BUFFS: Record<BuffId, { name: string; color: number; time: number; desc: string }> = {
  haste: { name: 'Haste', color: 0x5ae0ff, time: 10, desc: '30% faster running.' },
  power: { name: 'Power', color: 0xff5a3a, time: 10, desc: '30% more damage.' },
  aegis: { name: 'Aegis', color: 0x9ab8ff, time: 8, desc: 'Half damage taken.' },
};

export const ITEMS: Record<ItemKind, { name: string; color: number; weight: number }> = {
  heal: { name: 'Health Orb', color: 0x6cf07a, weight: 3 },
  core: { name: 'Element Core', color: 0xffd04a, weight: 2 },
  haste: { name: 'Swift Boots', color: 0x5ae0ff, weight: 2 },
  power: { name: 'Power Gauntlet', color: 0xff5a3a, weight: 2 },
  aegis: { name: 'Aegis Shell', color: 0x9ab8ff, weight: 2 },
  hourglass: { name: 'Hourglass', color: 0xc88aff, weight: 1.5 },
  storm: { name: 'Storm Charm', color: 0xfff27a, weight: 1.2 },
};

/** Tuning: spawn interval (s) and max items on the floor per frequency. */
export const ITEM_RATE: Record<ItemFreq, { every: number; max: number }> = {
  off: { every: Infinity, max: 0 },
  low: { every: 16, max: 2 },
  normal: { every: 10, max: 3 },
  high: { every: 5, max: 5 },
};

const HEAL = 30;
const CORE = 50;
const STORM = { radius: 9, targets: 3, damage: 9 };

interface Item {
  kind: ItemKind;
  pos: THREE.Vector3;
  mesh: THREE.Group;
  /** Drop-in animation 0..1. */
  drop: number;
  life: number;
}

function itemGeometry(kind: ItemKind): THREE.BufferGeometry {
  const c = ITEMS[kind].color;
  switch (kind) {
    case 'heal':
      return merge([box(0.62, 0.2, 0.2, c), box(0.2, 0.62, 0.2, c), ico(0.18, 0xffffff, { z: 0.02 })], false);
    case 'core':
      return merge([dodeca(0.32, c), ico(0.14, 0xffffff)], false);
    case 'haste':
      return merge([cone(0.2, 0.42, 4, c, { rz: -Math.PI / 2, x: 0.1 }), cone(0.2, 0.42, 4, c, { rz: -Math.PI / 2, x: -0.18 }), box(0.3, 0.08, 0.08, 0xffffff, { x: -0.38 })], false);
    case 'power':
      return merge([box(0.42, 0.36, 0.34, c), box(0.12, 0.2, 0.3, c, { x: -0.26, y: -0.04 }), box(0.44, 0.06, 0.36, 0xffffff, { y: 0.2 })], false);
    case 'aegis':
      return merge([ico(0.34, c, { sz: 0.45 }), ico(0.16, 0xffffff, { z: 0.08, sz: 0.5 })], false);
    case 'hourglass':
      return merge([cone(0.24, 0.3, 6, c, { y: 0.16, rx: Math.PI }), cone(0.24, 0.3, 6, c, { y: -0.16 }), cyl(0.28, 0.28, 0.05, 8, 0xffffff, { y: 0.32 }), cyl(0.28, 0.28, 0.05, 8, 0xffffff, { y: -0.32 })], false);
    case 'storm':
      return merge([box(0.12, 0.34, 0.1, c, { x: 0.06, y: 0.16, rz: 0.4 }), box(0.12, 0.34, 0.1, c, { x: -0.04, y: -0.08, rz: -0.3 }), box(0.1, 0.26, 0.08, c, { x: 0.05, y: -0.3, rz: 0.4 }), ico(0.1, 0xffffff, { y: 0.32 })], false);
  }
}

export class ItemSystem {
  private items: Item[] = [];
  private timer: number;
  private rate: { every: number; max: number };
  private mat = glowMaterial(true);
  private ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
  private geos = new Map<ItemKind, THREE.BufferGeometry>();
  private ringGeo = new THREE.RingGeometry(0.62, 0.8, 28);
  private auraT = 0;

  constructor(
    private m: Match,
    readonly freq: ItemFreq,
  ) {
    this.rate = ITEM_RATE[freq];
    this.timer = Math.min(6, this.rate.every * 0.6);
    this.mat.color.setScalar(1.6);
  }

  get enabled(): boolean {
    return this.freq !== 'off';
  }

  update(dt: number): void {
    const m = this.m;
    this.updateAuras(dt);
    if (!this.enabled) return;
    if (!m.frozen) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = this.rate.every * rand(0.8, 1.2);
        if (this.items.length < this.rate.max) this.spawn();
      }
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.drop = Math.min(1, it.drop + dt * 2.2);
      it.life -= dt;
      const e = 1 - Math.pow(1 - it.drop, 3);
      const body = it.mesh.children[0];
      body.position.y = 0.85 + (1 - e) * 9 + Math.sin(m.time * 3 + i) * 0.12;
      body.rotation.y += dt * 2;
      const ring = it.mesh.children[1];
      ring.scale.setScalar(1 + Math.sin(m.time * 4) * 0.08);
      it.mesh.visible = it.life > 2 || Math.sin(it.life * 18) > 0;
      if (it.drop < 1) continue;
      const taker = m.fighters.find((f) => f.alive && !f.isDummy && Math.hypot(f.pos.x - it.pos.x, f.pos.z - it.pos.z) < 1.3 && Math.abs(f.pos.y - it.pos.y - 0.8) < 2.2);
      if (taker || it.life <= 0) {
        if (taker) this.apply(taker, it);
        this.remove(i);
      }
    }
  }

  /** Bots: the closest item worth walking to, if any. */
  nearestFor(f: Fighter, maxDist = 10): THREE.Vector3 | null {
    let best: Item | null = null;
    let bd = maxDist;
    for (const it of this.items) {
      if (it.drop < 0.6) continue;
      if (it.kind === 'heal' && f.health > f.maxHealth * 0.8) continue;
      if (it.kind === 'core' && (f.awakened || f.meter > 80)) continue;
      const d = Math.hypot(f.pos.x - it.pos.x, f.pos.z - it.pos.z);
      if (d < bd) {
        bd = d;
        best = it;
      }
    }
    return best?.pos ?? null;
  }

  private pickKind(): ItemKind {
    const kinds = Object.keys(ITEMS) as ItemKind[];
    const total = kinds.reduce((a, k) => a + ITEMS[k].weight, 0);
    let r = Math.random() * total;
    for (const k of kinds) {
      r -= ITEMS[k].weight;
      if (r <= 0) return k;
    }
    return 'heal';
  }

  private spawn(): void {
    const m = this.m;
    let pos: THREE.Vector3 | null = null;
    for (let tries = 0; tries < 12 && !pos; tries++) {
      const a = rand(0, TAU);
      const r = rand(3, ARENA_RADIUS - 6);
      const p = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      if (m.props.hitTest(p.clone().setY(0.8), 1.2)) continue;
      if (m.fighters.some((f) => f.alive && f.pos.distanceTo(p) < 3)) continue;
      if (this.items.some((it) => it.pos.distanceTo(p) < 4)) continue;
      pos = p;
    }
    if (!pos) return;
    const kind = this.pickKind();
    let geo = this.geos.get(kind);
    if (!geo) {
      geo = itemGeometry(kind);
      this.geos.set(kind, geo);
    }
    const g = new THREE.Group();
    const body = new THREE.Mesh(geo, this.mat);
    const ring = new THREE.Mesh(this.ringGeo, this.ringMat.clone());
    (ring.material as THREE.MeshBasicMaterial).color.setHex(ITEMS[kind].color);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(body, ring);
    g.position.copy(pos);
    m.scene.add(g);
    this.items.push({ kind, pos, mesh: g, drop: 0, life: 22 });
    m.vfx.marker(pos.clone().setY(0.06), 0.9, ITEMS[kind].color, 0.5);
    m.audio.play('teleport', { pos, vol: 0.45, pitch: 1.6 });
  }

  private remove(i: number): void {
    const it = this.items[i];
    this.m.scene.remove(it.mesh);
    ((it.mesh.children[1] as THREE.Mesh).material as THREE.Material).dispose();
    this.items.splice(i, 1);
  }

  private apply(f: Fighter, it: Item): void {
    const m = this.m;
    const info = ITEMS[it.kind];
    const at = f.pos.clone().setY(f.pos.y + 1.1);
    m.vfx.burst(f.chest(), { count: 18, color: 0xffffff, color2: info.color, speed: [2, 6], up: 2, life: [0.3, 0.6], size: [0.08, 0.15], shape: 'spark' });
    m.vfx.shockwave(f.pos.clone().setY(f.groundY + 0.06), info.color, 2.6, 0.35);
    m.audio.play('recover', { pos: f.pos, pitch: 1.5, vol: 0.7 });
    f.stats.items++;
    switch (it.kind) {
      case 'heal': {
        const h = Math.min(HEAL, f.maxHealth - f.health);
        f.health += h;
        m.hud.popup(`+${Math.round(h)}`, at, info.color, 'big');
        break;
      }
      case 'core':
        if (!f.awakened) f.meter = Math.min(100, f.meter + CORE);
        m.hud.popup('+50 METER', at, info.color, 'small');
        break;
      case 'haste':
      case 'power':
      case 'aegis':
        f.addBuff(it.kind, BUFFS[it.kind].time);
        m.hud.popup(BUFFS[it.kind].name.toUpperCase(), at, info.color, 'small');
        break;
      case 'hourglass':
        f.cooldowns.clear();
        m.hud.popup('COOLDOWNS RESET', at, info.color, 'small');
        break;
      case 'storm':
        m.hud.popup('STORM CHARM', at, info.color, 'small');
        m.after(0.35, () => this.storm(f));
        break;
    }
  }

  /** Storm Charm: lightning on the nearest few enemies. */
  private storm(f: Fighter): void {
    const m = this.m;
    if (!f.alive) return;
    const foes = f
      .enemies()
      .filter((e) => !e.hidden && e.pos.distanceTo(f.pos) < STORM.radius)
      .sort((a, b) => a.pos.distanceTo(f.pos) - b.pos.distanceTo(f.pos))
      .slice(0, STORM.targets);
    for (const e of foes) {
      const top = e.pos.clone().add(new THREE.Vector3(rand(-2, 2), 30, rand(-2, 2)));
      m.vfx.bolt(top, e.chest(), 0xfff27a, { width: 0.45, segments: 12, branches: 2, life: 0.3 });
      m.vfx.flash(e.chest(), 0xffffff, 3, 0.15);
      m.combat.applyHit(f, e, { name: 'Storm Charm', type: 'PROJECTILE', element: 'lightning', damage: STORM.damage, knockback: 6, lift: 10, status: 'shocked', unblockable: true, noCounter: true }, e.pos.clone().setY(e.pos.y + 3));
    }
    if (foes.length) m.audio.play('thunder', { pos: f.pos, vol: 0.9 });
  }

  /** Sparkles around buffed fighters. */
  private updateAuras(dt: number): void {
    this.auraT -= dt;
    if (this.auraT > 0) return;
    this.auraT = 0.08;
    for (const f of this.m.fighters) {
      if (!f.alive || !f.buffs.size || !f.visual.visible) continue;
      for (const id of f.buffs.keys()) {
        this.m.vfx.burst(f.pos.clone().setY(f.pos.y + rand(-0.6, 0.8)), { count: 1, color: BUFFS[id].color, color2: 0xffffff, speed: [0.3, 1], up: 1.5, life: [0.3, 0.5], size: [0.05, 0.09], shape: 'spark', radius: 0.45 });
      }
    }
  }

  dispose(): void {
    for (const it of this.items) this.m.scene.remove(it.mesh);
    this.items = [];
    for (const g of this.geos.values()) g.dispose();
    this.ringGeo.dispose();
    this.mat.dispose();
    this.ringMat.dispose();
  }
}
