import * as THREE from 'three';
import { toonMaterial } from './toon';
import { clamp, rand, randomUnit, TAU } from '../core/math';
import type { QualityProfile } from '../core/settings';

export type Shape = 'cube' | 'tetra' | 'spark' | 'puff';

export interface BurstOpts {
  count: number;
  color: number;
  color2?: number;
  speed?: [number, number];
  dir?: THREE.Vector3;
  spread?: number; // 0 = exactly along dir, 1 = full sphere
  up?: number;
  gravity?: number;
  drag?: number;
  life?: [number, number];
  size?: [number, number];
  sizeEnd?: number;
  shape?: Shape;
  additive?: boolean;
  radius?: number;
  flat?: boolean; // spawn on a horizontal disc
  stretch?: number;
  spin?: number;
}

interface Pool {
  mesh: THREE.InstancedMesh;
  cap: number;
  n: number;
  additive: boolean;
  shape: Shape;
  f: Float32Array; // packed per-particle floats
}

// Per-particle layout in the float array.
const F = {
  px: 0, py: 1, pz: 2, vx: 3, vy: 4, vz: 5, life: 6, max: 7, s0: 8, s1: 9,
  r0: 10, g0: 11, b0: 12, r1: 13, g1: 14, b1: 15, grav: 16, drag: 17, rx: 18, ry: 19, spin: 20, stretch: 21,
};
const STRIDE = 22;

interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  life: number;
  r0: number;
  r1: number;
  active: boolean;
  hold: boolean; // telegraph marker (no expansion)
  baseOpacity: number;
}

interface Sphere {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  t: number;
  life: number;
  r0: number;
  r1: number;
  active: boolean;
}

interface Flash {
  sprite: THREE.Sprite;
  t: number;
  life: number;
  size: number;
  active: boolean;
}

interface BoltSeg {
  mid: THREE.Vector3;
  quat: THREE.Quaternion;
  len: number;
  width: number;
  t: number;
  life: number;
  color: THREE.Color;
}

/** HDR multiplier for ability effects: values above 1.0 trigger bloom. */
export const GLOW = 2.1;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _c2 = new THREE.Color();
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

function radialTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.25)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ringTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0.0)');
  grd.addColorStop(0.62, 'rgba(255,255,255,0.12)');
  grd.addColorStop(0.86, 'rgba(255,255,255,0.9)');
  grd.addColorStop(0.94, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** A camera-facing ribbon that follows a moving point (fists, dashes, projectiles). */
export class Trail {
  readonly mesh: THREE.Mesh;
  private pts: THREE.Vector3[] = [];
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private col: Float32Array;
  emitting = false;
  color = new THREE.Color();
  width: number;
  private fade = 0;
  constructor(
    color: number,
    width: number,
    readonly length = 14,
  ) {
    this.width = width;
    this.color.setHex(color);
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(length * 2 * 3);
    this.col = new Float32Array(length * 2 * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const idx: number[] = [];
    for (let i = 0; i < length - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    mat.color.setScalar(GLOW);
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(dt: number, head: THREE.Vector3, camPos: THREE.Vector3): void {
    if (this.emitting) {
      this.fade = 1;
      this.pts.unshift(head.clone());
      if (this.pts.length > this.length) this.pts.pop();
    } else if (this.pts.length) {
      this.fade -= dt * 5;
      this.pts.pop();
      if (this.fade <= 0) this.pts.length = 0;
    }
    const n = this.pts.length;
    this.mesh.visible = n > 1;
    if (n < 2) return;
    for (let i = 0; i < this.length; i++) {
      const p = this.pts[Math.min(i, n - 1)];
      const q = this.pts[Math.min(i + 1, n - 1)];
      const r = this.pts[Math.min(Math.max(i - 1, 0), n - 1)];
      _v.subVectors(r, q);
      if (_v.lengthSq() < 1e-6) _v.set(0, 1, 0);
      _v2.subVectors(camPos, p);
      _v.cross(_v2).normalize();
      const k = 1 - i / (this.length - 1);
      const w = this.width * k;
      const o = i * 6;
      this.pos[o] = p.x + _v.x * w;
      this.pos[o + 1] = p.y + _v.y * w;
      this.pos[o + 2] = p.z + _v.z * w;
      this.pos[o + 3] = p.x - _v.x * w;
      this.pos[o + 4] = p.y - _v.y * w;
      this.pos[o + 5] = p.z - _v.z * w;
      const a = k * k * Math.max(0, this.fade) * (i < n ? 1 : 0);
      for (let s = 0; s < 2; s++) {
        this.col[o + s * 3] = this.color.r * a;
        this.col[o + s * 3 + 1] = this.color.g * a;
        this.col[o + s * 3 + 2] = this.color.b * a;
      }
    }
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  reset(): void {
    this.pts.length = 0;
    this.mesh.visible = false;
  }
}

/** A screen-space distortion ripple (rendered by the post-processing pass). */
export interface Ripple {
  pos: THREE.Vector3;
  t: number;
  life: number;
  strength: number;
}

export class VFX {
  readonly group = new THREE.Group();
  /** Active distortion ripples, read by the post pass each frame. */
  readonly ripples: Ripple[] = [];
  private pools = new Map<string, Pool>();
  private rings: Ring[] = [];
  private spheres: Sphere[] = [];
  private flashes: Flash[] = [];
  private bolts: BoltSeg[] = [];
  private boltMesh: THREE.InstancedMesh;
  private lights: { light: THREE.PointLight; t: number; life: number; i0: number }[] = [];
  private trails: { trail: Trail; head: () => THREE.Vector3 }[] = [];
  private radialTex = radialTexture();
  private ringTex = ringTexture();
  private scale: number;
  camera: THREE.Camera | null = null;

  constructor(
    scene: THREE.Scene,
    private q: QualityProfile,
  ) {
    scene.add(this.group);
    this.scale = q.particleScale;
    const cap = q.maxParticles;
    const geos: Record<Shape, THREE.BufferGeometry> = {
      cube: new THREE.BoxGeometry(1, 1, 1),
      tetra: new THREE.TetrahedronGeometry(0.75),
      spark: new THREE.BoxGeometry(0.35, 0.35, 1.6),
      puff: new THREE.IcosahedronGeometry(0.62, 0),
    };
    const make = (shape: Shape, additive: boolean, frac: number) => {
      const n = Math.max(32, Math.floor(cap * frac));
      const mat = additive
        ? new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false })
        : toonMaterial(0xffffff);
      const mesh = new THREE.InstancedMesh(geos[shape], mat, n);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = false;
      this.group.add(mesh);
      this.pools.set(shape + (additive ? '+' : ''), { mesh, cap: n, n: 0, additive, shape, f: new Float32Array(n * STRIDE) });
    };
    make('cube', true, 0.3);
    make('spark', true, 0.25);
    make('tetra', true, 0.15);
    make('puff', true, 0.2);
    make('cube', false, 0.3);
    make('tetra', false, 0.12);
    make('puff', false, 0.22);

    const ringGeo = new THREE.PlaneGeometry(2, 2);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.ringTex,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.rings.push({ mesh, mat, t: 0, life: 1, r0: 0, r1: 1, active: false, hold: false, baseOpacity: 1 });
    }
    const sphGeo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(sphGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.spheres.push({ mesh, mat, t: 0, life: 1, r0: 0, r1: 1, active: false });
    }
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.radialTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.flashes.push({ sprite, t: 0, life: 1, size: 1, active: false });
    }
    const boltMat = new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
    this.boltMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), boltMat, 400);
    this.boltMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
    this.boltMesh.count = 0;
    this.boltMesh.frustumCulled = false;
    this.group.add(this.boltMesh);
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 14, 1.6);
      this.group.add(light);
      this.lights.push({ light, t: 1, life: 1, i0: 0 });
    }
  }

  setScale(s: number): void {
    this.scale = s;
  }

  /** Expanding heat-haze ring that bends the image around a point (high-energy moments). */
  ripple(pos: THREE.Vector3, strength = 1, life = 0.7): void {
    if (this.ripples.length >= 4) this.ripples.shift();
    this.ripples.push({ pos: pos.clone(), t: 0, life, strength });
  }

  // ---------------------------------------------------------------------
  burst(pos: THREE.Vector3, o: BurstOpts): void {
    const shape = o.shape ?? 'cube';
    const additive = o.additive ?? true;
    const pool = this.pools.get(shape + (additive ? '+' : '')) || this.pools.get(shape + '+')!;
    const count = Math.max(1, Math.round(o.count * this.scale));
    const c0 = _c.setHex(o.color);
    const c1 = _c2.setHex(o.color2 ?? o.color);
    const [sp0, sp1] = o.speed ?? [2, 6];
    const [l0, l1] = o.life ?? [0.3, 0.7];
    const [z0, z1] = o.size ?? [0.12, 0.25];
    const spread = o.spread ?? 1;
    for (let k = 0; k < count; k++) {
      if (pool.n >= pool.cap) break;
      const i = pool.n++ * STRIDE;
      const f = pool.f;
      randomUnit(_v);
      if (o.flat) _v.y = Math.abs(_v.y) * 0.15;
      if (o.dir) {
        _v2.copy(o.dir).normalize();
        _v.lerp(_v2, 1 - spread).normalize();
      }
      const r = o.radius ? Math.random() * o.radius : 0;
      if (o.flat && o.radius) {
        const a = Math.random() * TAU;
        f[i + F.px] = pos.x + Math.cos(a) * r;
        f[i + F.py] = pos.y;
        f[i + F.pz] = pos.z + Math.sin(a) * r;
      } else {
        f[i + F.px] = pos.x + _v.x * r;
        f[i + F.py] = pos.y + _v.y * r;
        f[i + F.pz] = pos.z + _v.z * r;
      }
      const s = rand(sp0, sp1);
      f[i + F.vx] = _v.x * s;
      f[i + F.vy] = _v.y * s + (o.up ?? 0);
      f[i + F.vz] = _v.z * s;
      const life = rand(l0, l1);
      f[i + F.life] = life;
      f[i + F.max] = life;
      const size = rand(z0, z1);
      f[i + F.s0] = size;
      f[i + F.s1] = size * (o.sizeEnd ?? 0);
      const mix = o.color2 !== undefined && !additive ? Math.random() : 0;
      f[i + F.r0] = c0.r + (c1.r - c0.r) * mix;
      f[i + F.g0] = c0.g + (c1.g - c0.g) * mix;
      f[i + F.b0] = c0.b + (c1.b - c0.b) * mix;
      f[i + F.r1] = additive ? c1.r : f[i + F.r0];
      f[i + F.g1] = additive ? c1.g : f[i + F.g0];
      f[i + F.b1] = additive ? c1.b : f[i + F.b0];
      f[i + F.grav] = o.gravity ?? 0;
      f[i + F.drag] = o.drag ?? 1.5;
      f[i + F.rx] = Math.random() * TAU;
      f[i + F.ry] = Math.random() * TAU;
      f[i + F.spin] = (o.spin ?? 6) * (Math.random() - 0.5) * 2;
      f[i + F.stretch] = o.stretch ?? 1;
    }
  }

  /** Expanding ground (or oriented) ring. */
  shockwave(pos: THREE.Vector3, color: number, radius = 4, life = 0.4, opts: { r0?: number; normal?: THREE.Vector3; opacity?: number } = {}): void {
    const r = this.rings.find((x) => !x.active);
    if (!r) return;
    r.active = true;
    r.hold = false;
    r.t = 0;
    r.life = life;
    r.r0 = opts.r0 ?? radius * 0.15;
    r.r1 = radius;
    r.baseOpacity = opts.opacity ?? 1;
    r.mat.color.setHex(color).multiplyScalar(GLOW * 0.75);
    r.mesh.position.copy(pos);
    r.mesh.position.y += 0.06;
    if (opts.normal) r.mesh.quaternion.setFromUnitVectors(Y, _v.copy(opts.normal).normalize());
    else r.mesh.quaternion.identity();
    r.mesh.visible = true;
  }

  /** Telegraph marker: a static pulsing ring on the ground. */
  marker(pos: THREE.Vector3, radius: number, color: number, life: number): void {
    const r = this.rings.find((x) => !x.active);
    if (!r) return;
    r.active = true;
    r.hold = true;
    r.t = 0;
    r.life = life;
    r.r0 = r.r1 = radius;
    r.baseOpacity = 0.9;
    r.mat.color.setHex(color);
    r.mesh.position.copy(pos);
    r.mesh.position.y += 0.07;
    r.mesh.quaternion.identity();
    r.mesh.visible = true;
  }

  blastSphere(pos: THREE.Vector3, color: number, radius = 2.5, life = 0.3): void {
    const s = this.spheres.find((x) => !x.active);
    if (!s) return;
    s.active = true;
    s.t = 0;
    s.life = life;
    s.r0 = radius * 0.3;
    s.r1 = radius;
    s.mat.color.setHex(color).multiplyScalar(GLOW * 0.75);
    s.mesh.position.copy(pos);
    s.mesh.visible = true;
  }

  flash(pos: THREE.Vector3, color: number, size = 2, life = 0.14): void {
    const fl = this.flashes.find((x) => !x.active);
    if (!fl) return;
    fl.active = true;
    fl.t = 0;
    fl.life = life;
    fl.size = size;
    (fl.sprite.material as THREE.SpriteMaterial).color.setHex(color).multiplyScalar(GLOW);
    fl.sprite.position.copy(pos);
    fl.sprite.visible = true;
  }

  light(pos: THREE.Vector3, color: number, intensity = 30, life = 0.25): void {
    let best = this.lights[0];
    for (const l of this.lights) if (l.t / l.life > best.t / best.life) best = l;
    best.light.position.copy(pos);
    best.light.color.setHex(color);
    best.i0 = intensity;
    best.t = 0;
    best.life = life;
  }

  /** Jagged lightning bolt between two points. */
  bolt(from: THREE.Vector3, to: THREE.Vector3, color: number, opts: { width?: number; life?: number; segments?: number; jag?: number; branches?: number } = {}): void {
    const segs = opts.segments ?? 9;
    const jag = opts.jag ?? 0.45;
    const width = opts.width ?? 0.09;
    const life = opts.life ?? 0.18;
    const pts: THREE.Vector3[] = [from.clone()];
    const dir = _v.subVectors(to, from);
    const len = dir.length();
    for (let i = 1; i < segs; i++) {
      const p = from.clone().addScaledVector(dir, i / segs);
      p.add(randomUnit(_v2).multiplyScalar(jag * Math.min(1, len / 4) * rand(0.4, 1)));
      pts.push(p);
    }
    pts.push(to.clone());
    for (let i = 0; i < pts.length - 1; i++) this.boltSeg(pts[i], pts[i + 1], width, life, color);
    const br = opts.branches ?? 1;
    for (let b = 0; b < br; b++) {
      const start = pts[1 + Math.floor(Math.random() * (pts.length - 2))];
      const end = start.clone().add(randomUnit(_v2).multiplyScalar(rand(0.6, 1.4)));
      this.boltSeg(start, end, width * 0.6, life * 0.8, color);
    }
  }

  private boltSeg(a: THREE.Vector3, b: THREE.Vector3, width: number, life: number, color: number): void {
    if (this.bolts.length >= 400) return;
    const d = _v2.subVectors(b, a);
    const len = d.length();
    if (len < 1e-4) return;
    const quat = new THREE.Quaternion().setFromUnitVectors(Z, d.clone().normalize());
    this.bolts.push({ mid: a.clone().lerp(b, 0.5), quat, len, width, t: 0, life, color: new THREE.Color(color) });
  }

  addTrail(trail: Trail, head: () => THREE.Vector3): void {
    this.group.add(trail.mesh);
    this.trails.push({ trail, head });
  }

  removeTrail(trail: Trail): void {
    this.trails = this.trails.filter((t) => t.trail !== trail);
    this.group.remove(trail.mesh);
    trail.mesh.geometry.dispose();
    (trail.mesh.material as THREE.Material).dispose();
  }

  // ---------------------------------------------------------------------
  update(dt: number): void {
    for (const pool of this.pools.values()) this.updatePool(pool, dt);
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.t += dt;
      if (r.t >= r.life) this.ripples.splice(i, 1);
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      if (r.hold) {
        r.mesh.scale.setScalar(r.r1 * (0.96 + 0.04 * Math.sin(r.t * 18)));
        r.mat.opacity = r.baseOpacity * (0.55 + 0.45 * Math.sin(r.t * 14)) * Math.min(1, (1 - k) * 6);
      } else {
        const e = 1 - Math.pow(1 - k, 3);
        r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
        r.mat.opacity = r.baseOpacity * (1 - k);
      }
    }
    for (const s of this.spheres) {
      if (!s.active) continue;
      s.t += dt;
      const k = s.t / s.life;
      if (k >= 1) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const e = 1 - Math.pow(1 - k, 2);
      s.mesh.scale.setScalar(s.r0 + (s.r1 - s.r0) * e);
      s.mat.opacity = (1 - k) * 0.85;
    }
    for (const fl of this.flashes) {
      if (!fl.active) continue;
      fl.t += dt;
      const k = fl.t / fl.life;
      if (k >= 1) {
        fl.active = false;
        fl.sprite.visible = false;
        continue;
      }
      fl.sprite.scale.setScalar(fl.size * (0.6 + k * 0.8));
      (fl.sprite.material as THREE.SpriteMaterial).opacity = 1 - k;
    }
    for (const l of this.lights) {
      l.t += dt;
      l.light.intensity = l.t < l.life ? l.i0 * (1 - l.t / l.life) : 0;
    }
    // Bolts
    let bi = 0;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.t += dt;
      if (b.t >= b.life) this.bolts.splice(i, 1);
    }
    for (const b of this.bolts) {
      const k = 1 - b.t / b.life;
      const flicker = 0.7 + Math.random() * 0.3;
      _s.set(b.width * k * 1.4, b.width * k * 1.4, b.len);
      _m.compose(b.mid, b.quat, _s);
      this.boltMesh.setMatrixAt(bi, _m);
      _c.copy(b.color).multiplyScalar(1.6 * GLOW * k * flicker);
      this.boltMesh.setColorAt(bi, _c);
      bi++;
    }
    this.boltMesh.count = bi;
    this.boltMesh.instanceMatrix.needsUpdate = true;
    if (this.boltMesh.instanceColor) this.boltMesh.instanceColor.needsUpdate = true;
    // Trails
    const camPos = this.camera ? this.camera.position : _v.set(0, 10, 10);
    for (const t of this.trails) t.trail.update(dt, t.head(), camPos);
  }

  private updatePool(pool: Pool, dt: number): void {
    const f = pool.f;
    const mesh = pool.mesh;
    let i = 0;
    while (i < pool.n) {
      const o = i * STRIDE;
      f[o + F.life] -= dt;
      if (f[o + F.life] <= 0) {
        // swap-remove
        const last = (pool.n - 1) * STRIDE;
        if (last !== o) f.copyWithin(o, last, last + STRIDE);
        pool.n--;
        continue;
      }
      const drag = Math.exp(-f[o + F.drag] * dt);
      f[o + F.vx] *= drag;
      f[o + F.vz] *= drag;
      f[o + F.vy] = f[o + F.vy] * drag - f[o + F.grav] * dt;
      f[o + F.px] += f[o + F.vx] * dt;
      f[o + F.py] += f[o + F.vy] * dt;
      f[o + F.pz] += f[o + F.vz] * dt;
      if (!pool.additive && f[o + F.py] < 0.05 && f[o + F.grav] > 0 && f[o + F.py] > -1) {
        f[o + F.py] = 0.05;
        f[o + F.vy] *= -0.3;
        f[o + F.vx] *= 0.7;
        f[o + F.vz] *= 0.7;
      }
      const k = 1 - f[o + F.life] / f[o + F.max]; // 0 -> 1
      const size = f[o + F.s0] + (f[o + F.s1] - f[o + F.s0]) * k;
      _v.set(f[o + F.px], f[o + F.py], f[o + F.pz]);
      if (pool.shape === 'spark') {
        _v2.set(f[o + F.vx], f[o + F.vy], f[o + F.vz]);
        const sp = _v2.length();
        if (sp > 1e-3) _q.setFromUnitVectors(Z, _v2.multiplyScalar(1 / sp));
        const st = f[o + F.stretch] * clamp(sp / 8, 0.4, 2.2);
        _s.set(size, size, size * st);
      } else {
        f[o + F.rx] += f[o + F.spin] * dt;
        _e.set(f[o + F.rx], f[o + F.ry] + f[o + F.rx] * 0.5, 0);
        _q.setFromEuler(_e);
        _s.set(size, size, size);
      }
      _m.compose(_v, _q, _s);
      mesh.setMatrixAt(i, _m);
      if (pool.additive) {
        const a = Math.pow(1 - k, 0.7) * 1.25 * GLOW;
        _c.setRGB(
          (f[o + F.r0] + (f[o + F.r1] - f[o + F.r0]) * k) * a,
          (f[o + F.g0] + (f[o + F.g1] - f[o + F.g0]) * k) * a,
          (f[o + F.b0] + (f[o + F.b1] - f[o + F.b0]) * k) * a,
        );
      } else {
        _c.setRGB(f[o + F.r0], f[o + F.g0], f[o + F.b0]);
      }
      mesh.setColorAt(i, _c);
      i++;
    }
    mesh.count = pool.n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | undefined;
      if (mat && !Array.isArray(mat)) mat.dispose();
    });
    this.radialTex.dispose();
    this.ringTex.dispose();
    this.group.removeFromParent();
  }
}

// ---------------------------------------------------------------------------
// Element-flavoured effect recipes shared by every character.
// ---------------------------------------------------------------------------
export type ElementId = 'fire' | 'water' | 'earth' | 'lightning' | 'wind' | 'frost' | 'shadow' | 'nature' | 'force';

export const ELEMENT_COLORS: Record<ElementId | 'none', { main: number; light: number; dark: number }> = {
  fire: { main: 0xff5a1f, light: 0xffd04a, dark: 0x8a1a0a },
  water: { main: 0x1fb5c9, light: 0xb8f4ff, dark: 0x0c4f6e },
  earth: { main: 0x8c7a5a, light: 0xc8e07a, dark: 0x4a4038 },
  lightning: { main: 0xffe02a, light: 0xfffbd0, dark: 0x8a6a00 },
  wind: { main: 0x8fe8b0, light: 0xf2fff4, dark: 0x3a8a68 },
  frost: { main: 0x7cc8ff, light: 0xeaf8ff, dark: 0x2a5a9a },
  shadow: { main: 0x8a4dff, light: 0xd9c2ff, dark: 0x2a1450 },
  nature: { main: 0x55c24a, light: 0xd6ffb0, dark: 0x1e5a24 },
  force: { main: 0xffb52e, light: 0xfff4c8, dark: 0x8a4a10 },
  none: { main: 0xffffff, light: 0xffffff, dark: 0x888888 },
};

/** The core "this hit was heavy" impact recipe. */
export function impactFx(vfx: VFX, pos: THREE.Vector3, element: ElementId | 'none', heavy: boolean, dir?: THREE.Vector3): void {
  const c = ELEMENT_COLORS[element];
  vfx.flash(pos, c.light, heavy ? 3.4 : 1.9, heavy ? 0.16 : 0.1);
  vfx.burst(pos, { count: heavy ? 22 : 10, color: c.light, color2: c.main, speed: [5, heavy ? 15 : 10], life: [0.12, 0.32], size: [0.06, 0.12], shape: 'spark', dir, spread: dir ? 0.65 : 1, drag: 4 });
  vfx.burst(pos, { count: heavy ? 10 : 5, color: c.main, color2: c.dark, speed: [2, 6], life: [0.25, 0.5], size: [0.16, 0.3], shape: 'cube', drag: 3, gravity: 6 });
  if (heavy) {
    vfx.shockwave(pos, c.light, 2.6, 0.28, { normal: dir ? dir.clone().setY(0).normalize() : undefined, r0: 0.3 });
    vfx.blastSphere(pos, c.main, 1.3, 0.18);
    vfx.light(pos, c.main, 40, 0.2);
  }
  // Element flavour
  switch (element) {
    case 'fire':
      vfx.burst(pos, { count: heavy ? 12 : 6, color: 0xffb030, color2: 0xff2a00, speed: [1, 4], up: 3, life: [0.3, 0.6], size: [0.2, 0.35], shape: 'puff', drag: 2 });
      break;
    case 'water':
      vfx.burst(pos, { count: heavy ? 14 : 7, color: 0x9ff0ff, speed: [3, 7], up: 3, gravity: 18, life: [0.3, 0.6], size: [0.1, 0.18], shape: 'puff', additive: false });
      break;
    case 'earth':
      vfx.burst(pos, { count: heavy ? 10 : 5, color: 0x7a6a58, color2: 0x5a8a3a, speed: [3, 8], up: 4, gravity: 22, life: [0.5, 0.9], size: [0.14, 0.3], shape: 'tetra', additive: false });
      break;
    case 'lightning':
      for (let i = 0; i < (heavy ? 3 : 1); i++) vfx.bolt(pos, pos.clone().add(randomUnit().multiplyScalar(rand(1, 2))), 0xfff27a, { width: 0.06, segments: 4, branches: 0 });
      break;
    case 'wind':
      vfx.shockwave(pos, 0xe8fff0, heavy ? 2.2 : 1.4, 0.25, { normal: dir, r0: 0.2, opacity: 0.8 });
      break;
    case 'frost':
      vfx.burst(pos, { count: heavy ? 10 : 5, color: 0xdff4ff, color2: 0x7cc8ff, speed: [3, 8], gravity: 12, life: [0.4, 0.8], size: [0.1, 0.22], shape: 'tetra', additive: false });
      break;
    case 'shadow':
      vfx.burst(pos, { count: heavy ? 10 : 5, color: 0x3a1f66, color2: 0x140a26, speed: [1.5, 4], up: 1, life: [0.35, 0.7], size: [0.25, 0.45], sizeEnd: 0.1, shape: 'puff', additive: false, drag: 3 });
      break;
    case 'nature':
      vfx.burst(pos, { count: heavy ? 10 : 5, color: 0x7ad65a, color2: 0x3a9a3a, speed: [2, 6], up: 2, gravity: 4, drag: 2, life: [0.6, 1.1], size: [0.1, 0.18], shape: 'tetra', additive: false, spin: 8 });
      if (heavy) vfx.burst(pos, { count: 4, color: 0xffa8d8, speed: [1, 3], up: 2, gravity: 3, life: [0.6, 1], size: [0.08, 0.14], shape: 'tetra', additive: false });
      break;
    case 'force':
      vfx.shockwave(pos, 0xfff4c8, heavy ? 3.2 : 1.8, 0.25, { normal: dir, r0: 0.3 });
      break;
  }
}
