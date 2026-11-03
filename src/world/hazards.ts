import * as THREE from 'three';
import { rand, TAU, clamp } from '../core/math';
import { cone, cyl, ico, merge, SHARED, glowMaterial } from '../render/toon';
import { ARENA_RADIUS } from './arena';
import type { StageDef } from './stages';
import type { Match } from '../game/match';
import type { Fighter } from '../combat/fighter';

// ============================================================================
// Stage hazards. Each one is telegraphed (a marker, a shadow, a rumble) before
// it bites, hits everyone in its area regardless of team, and can be switched
// off per match. The Frostfall ice ring is terrain and stays on either way.
// ============================================================================

interface Pending {
  pos: THREE.Vector3;
  t: number;
  total: number;
  mesh?: THREE.Object3D;
}

interface Mushroom {
  pos: THREE.Vector3;
  mesh: THREE.Group;
  squash: number;
}

interface Blossom {
  pos: THREE.Vector3;
  mesh: THREE.Group;
  life: number;
}

/** Stage hazard timings and strengths. */
export const HAZARDS = {
  vent: { every: [6, 9], warn: 1.3, radius: 2.3, damage: 8, lift: 16, knockback: 4 },
  icicle: { every: [3.5, 5], warn: 1.1, fall: 0.45, radius: 1.6, damage: 6, lift: 7, knockback: 5 },
  ice: { accel: 0.3 },
  lightning: { every: [4.5, 6.5], warn: 1.1, radius: 2.2, damage: 7, lift: 10, knockback: 5 },
  gust: { every: [11, 15], time: 2.4, ground: 3.5, air: 6.5 },
  mushroom: { radius: 1.15, launch: 21, count: 4, ring: 13 },
  blossom: { every: [12, 16], life: 14, heal: 15, meter: 8, max: 2 },
} as const;

const between = (r: readonly [number, number]) => rand(r[0], r[1]);

export class StageHazards {
  private pending: Pending[] = [];
  private timer = 4;
  private gustTimer = 9;
  private gust: { dir: THREE.Vector3; t: number } | null = null;
  private mushrooms: Mushroom[] = [];
  private blossoms: Blossom[] = [];
  private blossomTimer = 8;
  private bounceCd = new WeakMap<Fighter, number>();
  private icicleGeo: THREE.BufferGeometry | null = null;
  private objects: THREE.Object3D[] = [];
  private glow = glowMaterial(true);

  constructor(
    private m: Match,
    private stage: StageDef,
    readonly enabled: boolean,
  ) {
    this.glow.color.setScalar(1.6);
    if (stage.id === 'verdant') this.buildMushrooms();
    if (stage.id === 'frostfall') this.icicleGeo = merge([cone(0.42, 2.6, 6, 0xdff6ff, { rx: Math.PI }), cone(0.22, 1.2, 5, 0xffffff, { y: -0.2, x: 0.25, rx: Math.PI })], true);
  }

  /** Ground acceleration multiplier for a fighter (slick ice on Frostfall). */
  accelMult(f: Fighter): number {
    const R = this.stage.iceFrom;
    if (!R || !f.grounded) return 1;
    return Math.hypot(f.pos.x, f.pos.z) > R ? HAZARDS.ice.accel : 1;
  }

  /** Bots: the way out of a telegraphed hazard zone this position is standing in, if any. */
  danger(pos: THREE.Vector3, out: THREE.Vector3): boolean {
    const r = this.stage.id === 'caldera' ? HAZARDS.vent.radius : this.stage.id === 'frostfall' ? HAZARDS.icicle.radius : HAZARDS.lightning.radius;
    for (const p of this.pending) {
      const dx = pos.x - p.pos.x;
      const dz = pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > r + 1.2) continue;
      if (d < 0.2) out.set(rand(-1, 1), 0, rand(-1, 1)).normalize();
      else out.set(dx / d, 0, dz / d);
      return true;
    }
    return false;
  }

  update(dt: number): void {
    this.updateMushrooms(dt);
    if (!this.enabled || this.m.frozen) return;
    switch (this.stage.id) {
      case 'caldera':
        this.tick(dt, HAZARDS.vent.every, 2, HAZARDS.vent.warn, (p) => this.warnVent(p), (p) => this.erupt(p), (p, k) => this.bubble(p, k));
        break;
      case 'frostfall':
        this.tick(dt, HAZARDS.icicle.every, 3, HAZARDS.icicle.warn, (p) => this.warnIcicle(p), (p) => this.icicleHit(p), (p, k) => this.icicleFall(p, k));
        break;
      case 'stormspire':
        this.tick(dt, HAZARDS.lightning.every, 2, HAZARDS.lightning.warn, (p) => this.warnBolt(p), (p) => this.strike(p), (p) => this.crackle(p));
        this.updateGust(dt);
        break;
      case 'verdant':
        this.updateBlossoms(dt);
        break;
    }
  }

  /** Shared telegraph → impact loop. */
  private tick(dt: number, every: readonly [number, number], n: number, warn: number, onWarn: (p: Pending) => void, onHit: (p: Pending) => void, during: (p: Pending, k: number) => void): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = between(every) / this.m.mods.hazardRate;
      const count = n + (this.m.fighters.length > 4 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const p: Pending = { pos: this.spot(), t: warn, total: warn };
        onWarn(p);
        this.pending.push(p);
      }
    }
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      p.t -= dt;
      during(p, 1 - p.t / p.total);
      if (p.t > 0) continue;
      this.pending.splice(i, 1);
      onHit(p);
      if (p.mesh) {
        this.m.scene.remove(p.mesh);
        this.objects = this.objects.filter((o) => o !== p.mesh);
      }
    }
  }

  /** Somewhere on the floor, usually right next to someone. */
  private spot(): THREE.Vector3 {
    const alive = this.m.fighters.filter((f) => f.alive && !f.isDummy);
    if (alive.length && Math.random() < 0.65) {
      const f = alive[Math.floor(Math.random() * alive.length)];
      const p = new THREE.Vector3(f.pos.x + rand(-2.5, 2.5), 0, f.pos.z + rand(-2.5, 2.5));
      return this.clamp(p);
    }
    const a = rand(0, TAU);
    const r = rand(4, ARENA_RADIUS - 4);
    return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
  }

  private clamp(p: THREE.Vector3): THREE.Vector3 {
    const r = Math.hypot(p.x, p.z);
    const max = ARENA_RADIUS - 3;
    if (r > max) p.multiplyScalar(max / r);
    p.y = 0;
    return p;
  }

  /** Everyone standing (or hanging low) inside a hazard's circle. */
  private victims(at: THREE.Vector3, radius: number, height: number): Fighter[] {
    return this.m.fighters.filter((f) => f.alive && Math.hypot(f.pos.x - at.x, f.pos.z - at.z) < radius + 0.45 && f.pos.y - at.y < height);
  }

  private shake(at: THREE.Vector3, k: number): void {
    const d = at.distanceTo(this.m.cameraFocus());
    if (d < 18) this.m.camRig.addTrauma(k * (1 - d / 18));
  }

  // ---- Ember Caldera: lava vents ----------------------------------------------
  private warnVent(p: Pending): void {
    this.m.vfx.marker(p.pos.clone().setY(0.06), HAZARDS.vent.radius, 0xff6a1a, p.total);
    this.m.audio.play('rock', { pos: p.pos, pitch: 0.55, vol: 0.6 });
  }

  private bubble(p: Pending, k: number): void {
    if (Math.random() < 0.5 + k) this.m.vfx.burst(p.pos.clone().setY(0.15), { count: 2, color: 0xffd04a, color2: 0xff3000, speed: [1, 3 + k * 4], up: 4, life: [0.25, 0.5], size: [0.12, 0.25], shape: 'puff', radius: HAZARDS.vent.radius * 0.7, flat: true });
  }

  private erupt(p: Pending): void {
    const V = HAZARDS.vent;
    const mt = this.m;
    const c = p.pos.clone().setY(0.4);
    for (let i = 0; i < 4; i++) mt.vfx.burst(c.clone().setY(0.4 + i * 1.6), { count: 14, color: 0xfff0a0, color2: 0xff3000, speed: [2, 6], up: 10 - i, life: [0.4, 0.8], size: [0.35, 0.6], sizeEnd: 0.15, shape: 'puff', radius: 0.8 });
    mt.vfx.burst(c, { count: 24, color: 0xffd04a, color2: 0xff5a1c, speed: [6, 14], up: 12, gravity: 18, life: [0.5, 1], size: [0.08, 0.16], shape: 'spark' });
    mt.vfx.blastSphere(c.clone().setY(1.2), 0xff6a1a, V.radius, 0.3);
    mt.vfx.shockwave(p.pos.clone().setY(0.06), 0xffb030, V.radius * 2, 0.35);
    mt.vfx.light(c.clone().setY(2), 0xff6a1a, 120, 0.5);
    mt.audio.play('explosion', { pos: c, vol: 0.9, pitch: 0.8 });
    mt.audio.play('fireWhoosh', { pos: c });
    this.shake(c, 0.4);
    for (const f of this.victims(p.pos, V.radius, 3.5)) mt.combat.hazardHit(f, { name: 'Lava Vent', damage: V.damage, from: p.pos, knockback: V.knockback, lift: V.lift, color: 0xff8a3a, status: 'burn', stacks: 2 });
  }

  // ---- Frostfall Lake: icicles ----------------------------------------------
  private warnIcicle(p: Pending): void {
    const I = HAZARDS.icicle;
    this.m.vfx.marker(p.pos.clone().setY(0.06), I.radius, 0x9ad8ff, p.total);
    const mesh = new THREE.Mesh(this.icicleGeo!, SHARED.toonVC);
    mesh.add(new THREE.Mesh(this.icicleGeo!, SHARED.outline));
    mesh.position.copy(p.pos).setY(18);
    mesh.visible = false;
    this.m.scene.add(mesh);
    this.objects.push(mesh);
    p.mesh = mesh;
  }

  private icicleFall(p: Pending, k: number): void {
    const I = HAZARDS.icicle;
    const start = 1 - I.fall / I.warn;
    if (!p.mesh || k < start) return;
    const f = clamp((k - start) / (1 - start), 0, 1);
    p.mesh.visible = true;
    p.mesh.position.y = 18 - f * f * 16.6;
  }

  private icicleHit(p: Pending): void {
    const I = HAZARDS.icicle;
    const mt = this.m;
    const c = p.pos.clone().setY(0.5);
    mt.vfx.burst(c, { count: 22, color: 0xf0fbff, color2: 0x8ad8ff, speed: [3, 9], up: 5, gravity: 16, life: [0.4, 0.8], size: [0.1, 0.24], shape: 'tetra', additive: false, spin: 12 });
    mt.vfx.shockwave(p.pos.clone().setY(0.06), 0xbff0ff, I.radius * 2.2, 0.3);
    mt.audio.play('shatter', { pos: c, vol: 1 });
    this.shake(c, 0.25);
    for (const f of this.victims(p.pos, I.radius, 2.5)) mt.combat.hazardHit(f, { name: 'Icicle', damage: I.damage, from: p.pos, knockback: I.knockback, lift: I.lift, color: 0xbff0ff, status: 'frostbite' });
  }

  // ---- Storm Spire: lightning and gusts -----------------------------------------
  private warnBolt(p: Pending): void {
    this.m.vfx.marker(p.pos.clone().setY(0.06), HAZARDS.lightning.radius, 0xfff27a, p.total);
    this.m.audio.play('zap', { pos: p.pos, pitch: 0.6, vol: 0.5 });
  }

  private crackle(p: Pending): void {
    if (Math.random() < 0.35) this.m.vfx.burst(p.pos.clone().setY(0.2), { count: 1, color: 0xffffff, color2: 0xfff27a, speed: [1, 4], up: 3, life: [0.08, 0.2], size: [0.04, 0.08], shape: 'spark', stretch: 3, radius: HAZARDS.lightning.radius, flat: true });
  }

  private strike(p: Pending): void {
    const L = HAZARDS.lightning;
    const mt = this.m;
    const top = p.pos.clone().add(new THREE.Vector3(rand(-3, 3), 45, rand(-3, 3)));
    const g = p.pos.clone().setY(0.1);
    mt.vfx.bolt(top, g, 0xfff27a, { width: 0.55, segments: 14, branches: 3, life: 0.35, jag: 1.2 });
    mt.vfx.bolt(top, g, 0xffffff, { width: 0.22, segments: 10, branches: 0, life: 0.3 });
    mt.vfx.flash(g.clone().setY(1), 0xffffff, 6, 0.18);
    mt.vfx.light(g.clone().setY(2), 0xfff27a, 160, 0.3);
    mt.vfx.shockwave(g, 0xfff27a, L.radius * 2.2, 0.3);
    mt.audio.play('thunder', { pos: g, vol: 1 });
    this.shake(g, 0.45);
    for (const f of this.victims(p.pos, L.radius, 4)) mt.combat.hazardHit(f, { name: 'Lightning', damage: L.damage, from: p.pos, knockback: L.knockback, lift: L.lift, color: 0xfff27a, status: 'shocked' });
  }

  private updateGust(dt: number): void {
    const G = HAZARDS.gust;
    const mt = this.m;
    if (!this.gust) {
      this.gustTimer -= dt;
      if (this.gustTimer > 0) return;
      this.gustTimer = between(G.every) / this.m.mods.hazardRate;
      const a = rand(0, TAU);
      this.gust = { dir: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), t: G.time };
      mt.audio.play('wind', { vol: 1.1, pitch: 0.8 });
      if (mt.player) mt.hud.popup('GUST!', mt.player.pos.clone().setY(mt.player.pos.y + 1), 0xd8ecff, 'small');
      return;
    }
    const g = this.gust;
    g.t -= dt;
    const k = Math.sin(Math.PI * clamp(1 - g.t / G.time, 0, 1));
    for (const f of mt.fighters) {
      if (!f.alive || f.state === 'dead' || (f.state === 'stun' && f.stunKind === 'grabbed')) continue;
      const s = (f.grounded ? G.ground : G.air) * k * dt;
      f.nudge(g.dir.x * s, 0, g.dir.z * s);
    }
    // Wind streaks across the arena.
    const focus = mt.cameraFocus();
    if (Math.random() < 0.9) {
      const p = focus.clone().add(new THREE.Vector3(rand(-14, 14), rand(0.3, 5), rand(-14, 14))).addScaledVector(g.dir, -8);
      mt.vfx.burst(p, { count: 2, color: 0xffffff, color2: 0xbfd0e8, speed: [14, 20], dir: g.dir, spread: 0.05, life: [0.3, 0.6], size: [0.04, 0.07], shape: 'spark', stretch: 6 });
    }
    if (g.t <= 0) this.gust = null;
  }

  // ---- Verdant Ruins: bounce mushrooms and healing blossoms ----------------------
  private buildMushrooms(): void {
    const M = HAZARDS.mushroom;
    for (let i = 0; i < M.count; i++) {
      const a = Math.PI / 4 + (i * TAU) / M.count;
      const pos = new THREE.Vector3(Math.cos(a) * M.ring, 0, Math.sin(a) * M.ring);
      const parts = [cyl(0.35, 0.45, 0.35, 8, 0xf4ead8, { y: 0.17 }), cyl(1.15, 1.25, 0.28, 12, 0xe04a4a, { y: 0.42 }), cyl(0.9, 1.15, 0.12, 12, 0xff6a6a, { y: 0.6 })];
      for (let k = 0; k < 6; k++) parts.push(ico(0.16, 0xffffff, { x: Math.cos(k) * 0.7, y: 0.62, z: Math.sin(k) * 0.7, sy: 0.5 }));
      const geo = merge(parts, true);
      const mesh = new THREE.Group();
      const body = new THREE.Mesh(geo, SHARED.toonVC);
      body.add(new THREE.Mesh(geo, SHARED.outline));
      body.receiveShadow = true;
      mesh.add(body);
      mesh.position.copy(pos);
      this.m.scene.add(mesh);
      this.objects.push(mesh);
      this.mushrooms.push({ pos, mesh, squash: 0 });
    }
  }

  private updateMushrooms(dt: number): void {
    if (!this.mushrooms.length) return;
    const M = HAZARDS.mushroom;
    const mt = this.m;
    for (const mu of this.mushrooms) {
      mu.squash = Math.max(0, mu.squash - dt * 4);
      const k = mu.squash;
      mu.mesh.scale.set(1 + k * 0.25, 1 - k * 0.45, 1 + k * 0.25);
      for (const f of mt.fighters) {
        if (!f.alive || f.state === 'dead' || (f.state === 'stun' && f.stunKind === 'grabbed')) continue;
        if (Math.hypot(f.pos.x - mu.pos.x, f.pos.z - mu.pos.z) > M.radius) continue;
        if (f.pos.y > 2.2 || f.vel.y > 1) continue;
        if ((this.bounceCd.get(f) ?? 0) > mt.time) continue;
        this.bounceCd.set(f, mt.time + 0.5);
        f.body.setLinvel({ x: f.vel.x * 0.6, y: M.launch, z: f.vel.z * 0.6 }, true);
        f.vel.set(f.vel.x * 0.6, M.launch, f.vel.z * 0.6);
        f.airJumps = 0;
        f.airDashes = 0;
        f.grounded = false;
        mu.squash = 1;
        f.rig.squash(3);
        mt.vfx.burst(mu.pos.clone().setY(0.7), { count: 12, color: 0xffffff, color2: 0xff9a9a, speed: [2, 5], up: 4, life: [0.3, 0.6], size: [0.1, 0.18], shape: 'puff', additive: false, flat: true });
        mt.audio.play('jump', { pos: mu.pos, pitch: 0.6, vol: 0.9 });
        mt.audio.play('bubble', { pos: mu.pos, pitch: 0.7 });
      }
    }
  }

  private updateBlossoms(dt: number): void {
    const B = HAZARDS.blossom;
    const mt = this.m;
    this.blossomTimer -= dt;
    if (this.blossomTimer <= 0 && this.blossoms.length < B.max) {
      this.blossomTimer = between(B.every) / this.m.mods.hazardRate;
      this.spawnBlossom();
    }
    for (let i = this.blossoms.length - 1; i >= 0; i--) {
      const b = this.blossoms[i];
      b.life -= dt;
      b.mesh.rotation.y += dt * 1.2;
      b.mesh.position.y = 0.6 + Math.sin(mt.time * 3 + i) * 0.12;
      b.mesh.scale.setScalar(Math.min(1, (B.life - b.life) * 3) * (b.life < 1 ? b.life : 1));
      if (Math.random() < dt * 8) mt.vfx.burst(b.pos.clone().setY(0.8), { count: 1, color: 0xffd8ec, color2: 0xb8f29a, speed: [0.2, 0.8], up: 1.5, life: [0.6, 1], size: [0.06, 0.1], shape: 'spark' });
      const taker = mt.fighters.find((f) => f.alive && f.health < f.maxHealth && Math.hypot(f.pos.x - b.pos.x, f.pos.z - b.pos.z) < 1.3 && f.pos.y < 3);
      if (taker || b.life <= 0) {
        if (taker) {
          taker.health = Math.min(taker.maxHealth, taker.health + B.heal);
          taker.gainMeter(B.meter);
          mt.hud.popup(`+${B.heal}`, taker.pos.clone().setY(taker.pos.y + 1), 0x8fe870, 'big');
          mt.vfx.burst(taker.chest(), { count: 18, color: 0xffd8ec, color2: 0x8fe870, speed: [2, 5], up: 2, life: [0.4, 0.8], size: [0.08, 0.14], shape: 'spark' });
          mt.vfx.shockwave(taker.pos.clone().setY(taker.groundY + 0.05), 0xb8f29a, 2.4, 0.4);
          mt.audio.play('bloom', { pos: taker.pos });
        }
        mt.scene.remove(b.mesh);
        this.objects = this.objects.filter((o) => o !== b.mesh);
        this.blossoms.splice(i, 1);
      }
    }
  }

  private spawnBlossom(): void {
    const a = rand(0, TAU);
    const r = rand(4, ARENA_RADIUS - 6);
    const pos = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    const petals: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 6; k++) petals.push(ico(0.26, k % 2 ? 0xff8ac8 : 0xffb0d8, { x: Math.cos((k / 6) * TAU) * 0.32, z: Math.sin((k / 6) * TAU) * 0.32, sy: 0.4 }));
    petals.push(ico(0.18, 0xffe27a, { y: 0.05 }));
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(merge(petals, true), this.glow));
    mesh.position.copy(pos).setY(0.6);
    mesh.scale.setScalar(0.01);
    this.m.scene.add(mesh);
    this.objects.push(mesh);
    this.blossoms.push({ pos, mesh, life: HAZARDS.blossom.life });
    this.m.vfx.shockwave(pos.clone().setY(0.06), 0xff8ac8, 2, 0.4);
  }

  dispose(): void {
    for (const o of this.objects) this.m.scene.remove(o);
    this.icicleGeo?.dispose();
    this.glow.dispose();
  }
}
