import * as THREE from 'three';
import { toonMaterial } from './toon';
import { clamp, rand, randomUnit, TAU } from '../core/math';
import type { QualityProfile } from '../core/settings';
import { GpuParticlePool, type ParticleLook, type ParticleShape, type ParticleSpawn } from './gpuParticles';
import { Decals, ImpactStars, Slashes, fxTime, type DecalKind, type SlashKind } from './fx2';

/**
 * Particle shapes: cube / tetra (glowing or toon-lit debris), shard (crystal splinters),
 * spark (soft streaks along their motion), puff (soft glow when additive, noise smoke when not)
 * and glow (soft embers and energy motes).
 */
export type Shape = ParticleShape;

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
  /** Swirl around a vertical axis through `center` (vortex particles). */
  orbit?: { center: THREE.Vector3; angular: number; radial: number };
}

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
  mat: THREE.ShaderMaterial;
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
const _v3 = new THREE.Vector3();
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

// Soft ribbon: color falls off across the width, with a thin white-hot core line.
const TRAIL_VERT = /* glsl */ `
  attribute vec3 aCol;
  attribute float aSide;
  varying vec3 vCol;
  varying float vSide;
  void main() {
    vCol = aCol;
    vSide = aSide;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const TRAIL_FRAG = /* glsl */ `
  uniform float uGlow;
  varying vec3 vCol;
  varying float vSide;
  void main() {
    // With antialiasing vSide can land just past +-1 at the ribbon's edge, and pow() of a
    // negative number is NaN: one such pixel, spread by bloom, blacks out the screen.
    float x = max(1.0 - abs(vSide), 0.0);
    float soft = pow(x, 1.3);
    float core = pow(x, 8.0);
    float lum = clamp(dot(vCol, vec3(0.4)), 0.0, 1.0);
    gl_FragColor = vec4((vCol * soft * 1.25 + vec3(core * lum * 0.9)) * uGlow, 1.0);
  }
`;

// Energy dome for blasts: bright fresnel rim with churning bands, nearly clear in the middle.
const SPHERE_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  void main() {
    vP = position;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const SPHERE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uT;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  void main() {
    float fres = pow(max(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0), 1.8);
    float bands = 0.5 + 0.5 * sin(vP.y * 9.0 + sin(vP.x * 7.0 + uT * 9.0) * 1.5 - uT * 14.0);
    float a = (fres * 1.25 + bands * 0.18 + 0.08) * uOpacity;
    gl_FragColor = vec4(uColor * a * 0.8 + vec3(fres * fres * 0.28 * uOpacity), 1.0);
  }
`;

/**
 * A camera-facing ribbon that follows a moving point (fists, dashes, fast
 * attacks). Points live in a recycled ring (no per-frame allocation) and the
 * color fades from the bright head to the element's darker tail.
 */
export class Trail {
  readonly mesh: THREE.Mesh;
  private pts: THREE.Vector3[];
  private n = 0;
  private geo: THREE.BufferGeometry;
  private pos: Float32Array;
  private col: Float32Array;
  emitting = false;
  color = new THREE.Color();
  /** Tail color (defaults to the head color). */
  color2 = new THREE.Color();
  width: number;
  /** Overall brightness multiplier. */
  intensity = 1;
  private fade = 0;
  constructor(
    color: number,
    width: number,
    readonly length = 14,
    color2?: number,
  ) {
    this.width = width;
    this.color.setHex(color);
    this.color2.setHex(color2 ?? color);
    this.pts = Array.from({ length }, () => new THREE.Vector3());
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(length * 2 * 3);
    this.col = new Float32Array(length * 2 * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('aCol', new THREE.BufferAttribute(this.col, 3));
    const side = new Float32Array(length * 2);
    for (let i = 0; i < length; i++) {
      side[i * 2] = 1;
      side[i * 2 + 1] = -1;
    }
    this.geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    const idx: number[] = [];
    for (let i = 0; i < length - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uGlow: { value: GLOW } },
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Newest point (valid while the trail has points). */
  get head(): THREE.Vector3 {
    return this.pts[0];
  }

  update(dt: number, head: THREE.Vector3, camPos: THREE.Vector3): void {
    if (this.emitting) {
      this.fade = 1;
      // Shift the ring by one: recycle the oldest vector as the new head.
      const last = this.pts[this.length - 1];
      for (let i = this.length - 1; i > 0; i--) this.pts[i] = this.pts[i - 1];
      this.pts[0] = last.copy(head);
      this.n = Math.min(this.length, this.n + 1);
    } else if (this.n) {
      this.fade -= dt * 5;
      this.n--;
      if (this.fade <= 0) this.n = 0;
    }
    const n = this.n;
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
      const w = this.width * (0.25 + 0.75 * k);
      const o = i * 6;
      this.pos[o] = p.x + _v.x * w;
      this.pos[o + 1] = p.y + _v.y * w;
      this.pos[o + 2] = p.z + _v.z * w;
      this.pos[o + 3] = p.x - _v.x * w;
      this.pos[o + 4] = p.y - _v.y * w;
      this.pos[o + 5] = p.z - _v.z * w;
      // Fade ribbons that pass close to the camera so they never wash out the view.
      const cd = Math.sqrt(_v2.lengthSq());
      const near = cd < 1.6 ? 0 : cd > 5 ? 1 : (cd - 1.6) / 3.4;
      const a = k * k * Math.max(0, this.fade) * (i < n ? 1 : 0) * near * this.intensity;
      const cr = this.color2.r + (this.color.r - this.color2.r) * k;
      const cg = this.color2.g + (this.color.g - this.color2.g) * k;
      const cb = this.color2.b + (this.color.b - this.color2.b) * k;
      for (let sd = 0; sd < 2; sd++) {
        this.col[o + sd * 3] = cr * a;
        this.col[o + sd * 3 + 1] = cg * a;
        this.col[o + sd * 3 + 2] = cb * a;
      }
    }
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aCol') as THREE.BufferAttribute).needsUpdate = true;
  }

  reset(): void {
    this.n = 0;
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

// ---------------------------------------------------------------------------
// Energy shell flashed in front of a blocking fighter: hex lattice, fresnel
// rim and a ring rippling out from the point of impact.
const SHIELD_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vView;
  varying vec2 vUv;
  varying float vAng;
  void main() {
    vUv = uv;
    vAng = acos(clamp(normalize(position).z, -1.0, 1.0));
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const SHIELD_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uK;
  varying vec3 vN;
  varying vec3 vView;
  varying vec2 vUv;
  varying float vAng;
  float hexDist(vec2 p) { p = abs(p); return max(dot(p, normalize(vec2(1.0, 1.732))), p.x); }
  vec2 hexCell(vec2 uv) {
    vec2 r = vec2(1.0, 1.732);
    vec2 h = r * 0.5;
    vec2 a = mod(uv, r) - h;
    vec2 b = mod(uv - h, r) - h;
    return dot(a, a) < dot(b, b) ? a : b;
  }
  void main() {
    vec2 gv = hexCell(vUv * vec2(14.0, 7.0));
    float lattice = smoothstep(0.38, 0.48, hexDist(gv));
    float ring = 1.0 - smoothstep(0.0, 0.14, abs(vAng - uK * 1.2));
    float core = (1.0 - smoothstep(0.0, 0.45, vAng)) * (1.0 - uK);
    float fres = pow(max(1.0 - abs(dot(normalize(vN), normalize(vView))), 0.0), 2.0);
    float edgeFade = 1.0 - smoothstep(0.85, 1.05, vAng);
    float a = (lattice * 0.45 + ring * 1.1 + core * 1.6 + fres * 0.5) * (1.0 - uK) * edgeFade;
    gl_FragColor = vec4(uColor * a, 1.0);
  }
`;

// Swirling vortex: a tapered, open tube with spiral bands scrolling around and up.
const VORTEX_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vView;
  uniform float uTime;
  void main() {
    vUv = uv;
    vec3 p = position;
    // Wobble the tube so it never looks rigid.
    float w = sin(uv.y * 6.0 + uTime * 5.0) * 0.08 * (1.0 - uv.y);
    p.xz *= 1.0 + w;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vN = normalize(normalMatrix * normal);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const VORTEX_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColor2;
  uniform float uTime;
  uniform float uSpin;
  uniform float uFade;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vView;
  void main() {
    float ang = vUv.x * 6.2831853;
    float bands = sin(ang * 3.0 + vUv.y * 9.0 - uTime * uSpin * 7.0);
    float streak = smoothstep(0.35, 1.0, bands);
    float fine = smoothstep(0.7, 1.0, sin(ang * 9.0 - vUv.y * 20.0 - uTime * uSpin * 11.0));
    float fres = pow(max(1.0 - abs(dot(normalize(vN), normalize(vView))), 0.0), 1.5);
    float vert = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
    float a = (streak * 0.75 + fine * 0.45 + fres * 0.35) * vert * uFade;
    vec3 col = mix(uColor2, uColor, streak);
    gl_FragColor = vec4(col * a, 1.0);
  }
`;

interface ShieldFx {
  mesh: THREE.Mesh;
  u: { uColor: { value: THREE.Color }; uK: { value: number } };
  t: number;
  life: number;
  active: boolean;
}

interface VortexFx {
  mesh: THREE.Mesh;
  u: { uColor: { value: THREE.Color }; uColor2: { value: THREE.Color }; uTime: { value: number }; uSpin: { value: number }; uFade: { value: number } };
  t: number;
  life: number;
  active: boolean;
  center: THREE.Vector3;
  radius: number;
  height: number;
  color: number;
}

export class VFX {
  readonly group = new THREE.Group();
  private shields: ShieldFx[] = [];
  private vortices: VortexFx[] = [];
  /** Active distortion ripples, read by the post pass each frame. */
  readonly ripples: Ripple[] = [];
  private pools = new Map<string, GpuParticlePool>();
  /** Particle clock (slow-motion aware); the GPU solves motion against it. */
  private clock = 0;
  private spawnScratch: ParticleSpawn = { px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, life: 1, gravity: 0, drag: 1.5, s0: 0.1, s1: 0, stretch: 1, spin: 0, rx: 0, ry: 0, r0: 1, g0: 1, b0: 1, r1: 1, g1: 1, b1: 1, ox: 0, oz: 0, ow: 0, orr: 0 };
  private rings: Ring[] = [];
  private spheres: Sphere[] = [];
  private flashes: Flash[] = [];
  private bolts: BoltSeg[] = [];
  private boltMesh: THREE.InstancedMesh;
  /** Wide, faint glow around every bolt segment. */
  private boltHalo: THREE.InstancedMesh;
  private stars: ImpactStars;
  private slashes: Slashes;
  private decals: Decals;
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
    const quad = new THREE.PlaneGeometry(1, 1);
    const shardGeo = new THREE.OctahedronGeometry(0.5, 0);
    shardGeo.scale(0.45, 1.6, 0.45);
    const geos: Record<Shape, THREE.BufferGeometry> = {
      cube: new THREE.BoxGeometry(1, 1, 1),
      tetra: new THREE.TetrahedronGeometry(0.75),
      shard: shardGeo,
      spark: quad,
      puff: quad,
      glow: quad,
    };
    // GPU pools are cheap to keep large: the CPU never touches live particles.
    const make = (shape: Shape, additive: boolean, frac: number, look: ParticleLook = 'mesh') => {
      const n = Math.max(64, Math.floor(cap * 1.6 * frac));
      const pool = new GpuParticlePool(geos[shape], n, additive, shape, GLOW, look);
      this.group.add(pool.mesh);
      this.pools.set(shape + (additive ? '+' : ''), pool);
    };
    make('cube', true, 0.25);
    make('spark', true, 0.3, 'streak');
    make('tetra', true, 0.12);
    make('shard', true, 0.08);
    make('puff', true, 0.2, 'halo');
    make('glow', true, 0.25, 'halo');
    make('cube', false, 0.25);
    make('tetra', false, 0.12);
    make('shard', false, 0.12);
    make('puff', false, 0.26, 'smoke');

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
    const sphGeo = new THREE.IcosahedronGeometry(1, 3);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uOpacity: { value: 0 }, uT: { value: 0 } },
        vertexShader: SPHERE_VERT,
        fragmentShader: SPHERE_FRAG,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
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
    const haloMat = new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
    this.boltHalo = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), haloMat, 400);
    this.boltHalo.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(400 * 3), 3);
    this.boltHalo.count = 0;
    this.boltHalo.frustumCulled = false;
    this.group.add(this.boltHalo);
    this.stars = new ImpactStars(this.group);
    this.slashes = new Slashes(this.group);
    this.decals = new Decals(this.group);
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 14, 1.6);
      this.group.add(light);
      this.lights.push({ light, t: 1, life: 1, i0: 0 });
    }
    // Shield shells: a spherical cap around +z.
    const capGeo = new THREE.SphereGeometry(1.25, 30, 14, 0, Math.PI * 2, 0, 1.05);
    capGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const u = { uColor: { value: new THREE.Color() }, uK: { value: 0 } };
      const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SHIELD_VERT, fragmentShader: SHIELD_FRAG, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(capGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.shields.push({ mesh, u, t: 0, life: 0.3, active: false });
    }
    // Vortex tubes (wider at the top, open ended).
    const tubeGeo = new THREE.CylinderGeometry(1, 0.32, 1, 28, 10, true);
    tubeGeo.translate(0, 0.5, 0);
    for (let i = 0; i < 6; i++) {
      const u = { uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() }, uTime: { value: 0 }, uSpin: { value: 1 }, uFade: { value: 0 } };
      const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VORTEX_VERT, fragmentShader: VORTEX_FRAG, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(tubeGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.vortices.push({ mesh, u, t: 0, life: 1, active: false, center: new THREE.Vector3(), radius: 1, height: 1, color: 0xffffff });
    }
  }

  /**
   * Hex-lattice energy shell flashed at a blocked hit: centered on `pos`,
   * facing `normal` (toward the attacker), with sparks skating off it.
   */
  shieldHit(pos: THREE.Vector3, normal: THREE.Vector3, color: number, strength = 1): void {
    const s = this.shields.find((x) => !x.active) ?? this.shields[0];
    s.active = true;
    s.t = 0;
    s.life = 0.26 + strength * 0.12;
    s.u.uColor.value.setHex(color).multiplyScalar(GLOW * 0.9);
    s.mesh.position.copy(pos);
    _v.copy(normal).normalize();
    s.mesh.quaternion.setFromUnitVectors(Z, _v);
    s.mesh.scale.setScalar(0.85 + strength * 0.25);
    s.mesh.visible = true;
    // Sparks skating tangentially off the shell.
    const tangent = _v2.set(-_v.z, 0.4, _v.x);
    this.burst(_v3.copy(pos).addScaledVector(_v, 1.1), { count: Math.round(10 + strength * 10), color: 0xffffff, color2: color, speed: [5, 12], dir: tangent, spread: 0.9, life: [0.12, 0.3], size: [0.04, 0.08], shape: 'spark', stretch: 3, drag: 4 });
    this.flash(_v3, color, 1.6 + strength, 0.1);
  }

  /**
   * Swirling vortex (wind, void, gravity wells): a spinning tapered tube with
   * spiral bands, plus particles orbiting inward. `spin` > 0 is counter-clockwise.
   */
  vortex(center: THREE.Vector3, radius: number, height: number, color: number, life: number, spin = 1, color2?: number): void {
    const v = this.vortices.find((x) => !x.active) ?? this.vortices[0];
    v.active = true;
    v.t = 0;
    v.life = life;
    v.center.copy(center);
    v.radius = radius;
    v.height = height;
    v.color = color;
    v.u.uColor.value.setHex(color).multiplyScalar(GLOW * 0.55);
    v.u.uColor2.value.setHex(color2 ?? color).multiplyScalar(GLOW * 0.35);
    v.u.uSpin.value = spin;
    v.mesh.position.copy(center);
    v.mesh.scale.set(radius, height, radius);
    v.mesh.visible = true;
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
    const S = this.spawnScratch;
    for (let k = 0; k < count; k++) {
      randomUnit(_v);
      if (o.flat) _v.y = Math.abs(_v.y) * 0.15;
      if (o.dir) {
        _v2.copy(o.dir).normalize();
        _v.lerp(_v2, 1 - spread).normalize();
      }
      const r = o.radius ? Math.random() * o.radius : 0;
      if (o.flat && o.radius) {
        const a = Math.random() * TAU;
        S.px = pos.x + Math.cos(a) * r;
        S.py = pos.y;
        S.pz = pos.z + Math.sin(a) * r;
      } else {
        S.px = pos.x + _v.x * r;
        S.py = pos.y + _v.y * r;
        S.pz = pos.z + _v.z * r;
      }
      const sp = rand(sp0, sp1);
      S.vx = _v.x * sp;
      S.vy = _v.y * sp + (o.up ?? 0);
      S.vz = _v.z * sp;
      S.life = rand(l0, l1);
      const size = rand(z0, z1);
      S.s0 = size;
      S.s1 = size * (o.sizeEnd ?? 0);
      const mix = o.color2 !== undefined && !additive ? Math.random() : 0;
      S.r0 = c0.r + (c1.r - c0.r) * mix;
      S.g0 = c0.g + (c1.g - c0.g) * mix;
      S.b0 = c0.b + (c1.b - c0.b) * mix;
      S.r1 = additive ? c1.r : S.r0;
      S.g1 = additive ? c1.g : S.g0;
      S.b1 = additive ? c1.b : S.b0;
      S.gravity = o.gravity ?? 0;
      S.drag = o.drag ?? 1.5;
      S.rx = Math.random() * TAU;
      S.ry = Math.random() * TAU;
      S.spin = (o.spin ?? 6) * (Math.random() - 0.5) * 2;
      S.stretch = o.stretch ?? 1;
      if (o.orbit) {
        S.ox = o.orbit.center.x;
        S.oz = o.orbit.center.z;
        S.ow = o.orbit.angular * (0.8 + Math.random() * 0.4);
        S.orr = o.orbit.radial;
      } else {
        S.ow = 0;
        S.orr = 0;
      }
      pool.spawn(this.clock, S);
    }
  }

  /** Anime-style spiky impact flash facing the camera. */
  impactStar(pos: THREE.Vector3, color: number, size = 1.2, life = 0.12): void {
    this.stars.spawn(pos, color, size, life);
  }

  /** Crescent swoosh swept along a strike (see Slashes.spawn). */
  slash(center: THREE.Vector3, fwd: THREE.Vector3, kind: SlashKind, radius: number, color: number, color2: number, life = 0.2, mirror = false, tilt = 0): void {
    this.slashes.spawn(center, fwd, kind, radius, color, color2, life, mirror, tilt, this.camera ? this.camera.position : null);
  }

  /** Mark on the floor (scorch, crack web, frost bloom, ink splat) that fades out. */
  decal(pos: THREE.Vector3, radius: number, kind: DecalKind, color: number, life = 3.5): void {
    this.decals.spawn(pos, radius, kind, color, life);
  }

  /** Energy gathering in: motes and streaks drawn from a shell of `radius` into `pos` over `life`. */
  gather(pos: THREE.Vector3, color: number, color2: number, radius: number, count: number, life: number): void {
    const S = this.spawnScratch;
    const n = Math.max(1, Math.round(count * this.scale));
    const c0 = _c.setHex(color);
    const c1 = _c2.setHex(color2);
    for (let k = 0; k < n; k++) {
      randomUnit(_v);
      const r = radius * rand(0.7, 1.1);
      const l = life * rand(0.75, 1.05);
      S.px = pos.x + _v.x * r;
      S.py = pos.y + _v.y * r;
      S.pz = pos.z + _v.z * r;
      // Drag 0.3: covering r over l needs v0 = r * drag / (1 - e^(-drag * l)).
      const v0 = (r * 0.3) / (1 - Math.exp(-0.3 * l));
      S.vx = -_v.x * v0;
      S.vy = -_v.y * v0;
      S.vz = -_v.z * v0;
      S.life = l;
      S.gravity = 0;
      S.drag = 0.3;
      const streak = k % 3 === 0;
      S.s0 = streak ? rand(0.03, 0.05) : rand(0.05, 0.1);
      S.s1 = S.s0 * 1.6;
      S.stretch = 2.2;
      S.spin = 0;
      S.rx = Math.random() * TAU;
      S.ry = Math.random() * TAU;
      S.r0 = c1.r;
      S.g0 = c1.g;
      S.b0 = c1.b;
      S.r1 = c0.r;
      S.g1 = c0.g;
      S.b1 = c0.b;
      S.ow = 0;
      S.orr = 0;
      (this.pools.get(streak ? 'spark+' : 'glow+')!).spawn(this.clock, S);
    }
  }

  /** Live particle count across every pool (diagnostics / perf tests). */
  particleCount(): number {
    let n = 0;
    for (const p of this.pools.values()) n += p.aliveCount(this.clock);
    return n;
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
    (s.mat.uniforms.uColor.value as THREE.Color).setHex(color).multiplyScalar(GLOW * 0.75);
    s.mesh.position.copy(pos);
    s.mesh.rotation.set(Math.random() * TAU, Math.random() * TAU, 0);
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
    this.clock += dt;
    fxTime.value += dt;
    for (const pool of this.pools.values()) pool.update(this.clock);
    this.stars.update(dt, this.camera);
    this.slashes.update(dt);
    this.decals.update(dt);
    for (const sh of this.shields) {
      if (!sh.active) continue;
      sh.t += dt;
      const k = sh.t / sh.life;
      if (k >= 1) {
        sh.active = false;
        sh.mesh.visible = false;
        continue;
      }
      sh.u.uK.value = k;
    }
    for (const v of this.vortices) {
      if (!v.active) continue;
      v.t += dt;
      const k = v.t / v.life;
      if (k >= 1) {
        v.active = false;
        v.mesh.visible = false;
        continue;
      }
      v.u.uTime.value = v.t;
      v.u.uFade.value = Math.min(1, v.t * 6) * Math.min(1, (1 - k) * 4);
      v.mesh.rotation.y += dt * 4 * v.u.uSpin.value;
      // Keep feeding particles that spiral inward and up.
      if (Math.random() < dt * 40) {
        const a = Math.random() * TAU;
        const h = Math.random() * v.height * 0.9;
        const r = v.radius * (0.8 + 0.4 * (h / v.height));
        _v3.set(v.center.x + Math.cos(a) * r, v.center.y + h, v.center.z + Math.sin(a) * r);
        this.burst(_v3, { count: 2, color: 0xffffff, color2: v.color, speed: [0, 0.4], up: 1.2, life: [0.5, 0.9], size: [0.05, 0.1], shape: 'spark', stretch: 2.5, orbit: { center: v.center, angular: 5.5 * v.u.uSpin.value, radial: -v.radius * 0.9 } });
      }
    }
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
      s.mat.uniforms.uOpacity.value = (1 - k) * 0.95;
      s.mat.uniforms.uT.value = s.t;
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
      // White-hot core inside a wide colored glow.
      _s.set(b.width * k * 0.9, b.width * k * 0.9, b.len);
      _m.compose(b.mid, b.quat, _s);
      this.boltMesh.setMatrixAt(bi, _m);
      _c.copy(b.color).lerp(_c2.setRGB(1, 1, 1), 0.65).multiplyScalar(1.8 * GLOW * k * flicker);
      this.boltMesh.setColorAt(bi, _c);
      _s.set(b.width * k * 4.2, b.width * k * 4.2, b.len * 1.04);
      _m.compose(b.mid, b.quat, _s);
      this.boltHalo.setMatrixAt(bi, _m);
      _c.copy(b.color).multiplyScalar(0.55 * GLOW * k * flicker);
      this.boltHalo.setColorAt(bi, _c);
      bi++;
    }
    this.boltMesh.count = bi;
    this.boltHalo.count = bi;
    this.boltMesh.instanceMatrix.needsUpdate = true;
    this.boltHalo.instanceMatrix.needsUpdate = true;
    if (this.boltMesh.instanceColor) this.boltMesh.instanceColor.needsUpdate = true;
    if (this.boltHalo.instanceColor) this.boltHalo.instanceColor.needsUpdate = true;
    // Trails
    const camPos = this.camera ? this.camera.position : _v.set(0, 10, 10);
    for (const t of this.trails) t.trail.update(dt, t.head(), camPos);
  }

  dispose(): void {
    for (const p of this.pools.values()) p.dispose();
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
export type ElementId = 'fire' | 'water' | 'earth' | 'lightning' | 'wind' | 'frost' | 'shadow' | 'nature' | 'force' | 'plasma' | 'sound' | 'crystal' | 'void' | 'prism' | 'metal' | 'ink';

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
  plasma: { main: 0xff3ad0, light: 0xffc8f4, dark: 0x6a0a5a },
  sound: { main: 0x3affd2, light: 0xd2fff4, dark: 0x0a6a5a },
  crystal: { main: 0x8ad8ff, light: 0xf0fbff, dark: 0x3a5a9a },
  void: { main: 0x5a2aff, light: 0xc8b8ff, dark: 0x0c0626 },
  prism: { main: 0xff7ab0, light: 0xfff6c8, dark: 0x5a3aa0 },
  metal: { main: 0x9aa8bc, light: 0xeef4ff, dark: 0x3a4252 },
  ink: { main: 0x4a3a6e, light: 0xff6a7a, dark: 0x120c1c },
  none: { main: 0xffffff, light: 0xffffff, dark: 0x888888 },
};

/**
 * The shared hit recipe, in layers: a white-hot flash and spiky impact star, soft
 * spark streaks along the blow, glowing motes and debris, then (heavy) a ring, an
 * energy dome, a light and a heat ripple, and finally the element's own flavour.
 */
export function impactFx(vfx: VFX, pos: THREE.Vector3, element: ElementId | 'none', heavy: boolean, dir?: THREE.Vector3): void {
  const c = ELEMENT_COLORS[element];
  vfx.flash(pos, c.light, heavy ? 3.6 : 2.0, heavy ? 0.16 : 0.1);
  vfx.impactStar(pos, c.light, heavy ? 1.9 : 1.05, heavy ? 0.16 : 0.1);
  vfx.burst(pos, { count: heavy ? 20 : 10, color: 0xffffff, color2: c.light, speed: [6, heavy ? 16 : 11], life: [0.1, 0.26], size: [0.045, 0.085], shape: 'spark', stretch: 2.2, dir, spread: dir ? 0.6 : 1, drag: 4 });
  vfx.burst(pos, { count: heavy ? 8 : 4, color: c.light, color2: c.main, speed: [1.5, 5], life: [0.25, 0.5], size: [0.1, 0.18], shape: 'glow', drag: 3 });
  vfx.burst(pos, { count: heavy ? 6 : 3, color: c.main, color2: c.dark, speed: [2, 6], life: [0.25, 0.5], size: [0.12, 0.22], shape: 'cube', drag: 3, gravity: 6 });
  if (heavy) {
    vfx.shockwave(pos, c.light, 2.6, 0.28, { normal: dir ? dir.clone().setY(0).normalize() : undefined, r0: 0.3 });
    vfx.blastSphere(pos, c.main, 1.4, 0.2);
    vfx.light(pos, c.main, 40, 0.2);
    vfx.ripple(pos, 0.45, 0.45);
  }
  const H = heavy ? 2 : 1;
  switch (element) {
    case 'fire':
      // Flame licks, rising embers and a curl of smoke.
      vfx.burst(pos, { count: 5 * H, color: 0xffd04a, color2: 0xff3a00, speed: [1, 3.5], up: 3, life: [0.2, 0.4], size: [0.22, 0.4], sizeEnd: 0.2, shape: 'glow', drag: 2.5 });
      vfx.burst(pos, { count: 7 * H, color: 0xffe08a, color2: 0xff4a10, speed: [1.5, 5], up: 2.5, gravity: -2, life: [0.5, 1.0], size: [0.035, 0.07], shape: 'glow', drag: 1.5 });
      vfx.burst(pos, { count: 2 * H, color: 0x4a3a36, color2: 0x2a2224, speed: [0.5, 1.5], up: 1.6, life: [0.6, 1.0], size: [0.28, 0.42], sizeEnd: 1.7, shape: 'puff', additive: false, drag: 2 });
      break;
    case 'water':
      // Droplets that fall and land, a splash crown and a puff of mist.
      vfx.burst(pos, { count: 8 * H, color: 0xbff6ff, color2: 0x5ad0ec, speed: [3, 7.5], up: 3, gravity: 18, life: [0.35, 0.7], size: [0.07, 0.13], shape: 'puff', additive: false });
      vfx.shockwave(pos, 0xb8f4ff, heavy ? 2.2 : 1.4, 0.24, { normal: dir, r0: 0.25, opacity: 0.8 });
      vfx.burst(pos, { count: 2 * H, color: 0xe8fbff, speed: [0.5, 1.5], life: [0.35, 0.6], size: [0.25, 0.4], sizeEnd: 1.8, shape: 'puff', additive: false, drag: 3 });
      break;
    case 'earth':
      // Rock chunks and a dust cloud.
      vfx.burst(pos, { count: 5 * H, color: 0x7a6a58, color2: 0x5a8a3a, speed: [3, 8], up: 4, gravity: 22, life: [0.5, 0.9], size: [0.14, 0.3], shape: 'tetra', additive: false, spin: 10 });
      vfx.burst(pos, { count: 3 * H, color: 0xc8b89a, color2: 0xa89878, speed: [0.8, 2.5], up: 0.8, life: [0.6, 1.0], size: [0.3, 0.5], sizeEnd: 1.8, shape: 'puff', additive: false, drag: 2.5 });
      break;
    case 'lightning':
      for (let i = 0; i < (heavy ? 4 : 2); i++) vfx.bolt(pos, pos.clone().add(randomUnit().multiplyScalar(rand(1, 2.2))), 0xfff27a, { width: 0.06, segments: 5, branches: heavy ? 1 : 0, life: 0.14 });
      vfx.burst(pos, { count: 6 * H, color: 0xffffff, color2: 0xffe02a, speed: [7, 15], life: [0.06, 0.16], size: [0.03, 0.06], shape: 'spark', stretch: 3.5, drag: 6 });
      break;
    case 'wind':
      vfx.shockwave(pos, 0xe8fff0, heavy ? 2.2 : 1.4, 0.25, { normal: dir, r0: 0.2, opacity: 0.8 });
      vfx.burst(pos, { count: 7 * H, color: 0xffffff, color2: 0x8fe8b0, speed: [0.4, 1], life: [0.25, 0.45], size: [0.04, 0.07], shape: 'spark', stretch: 3, orbit: { center: pos, angular: 11, radial: 2.5 } });
      vfx.burst(pos, { count: 2 * H, color: 0xf2fff4, speed: [1, 3], life: [0.25, 0.45], size: [0.22, 0.35], sizeEnd: 1.5, shape: 'puff', additive: false, drag: 3 });
      break;
    case 'frost':
      // Ice shards, a frosty mist and twinkling glints.
      vfx.burst(pos, { count: 6 * H, color: 0xe6f6ff, color2: 0x8ad0ff, speed: [3, 8], gravity: 14, life: [0.45, 0.85], size: [0.14, 0.26], shape: 'shard', additive: false, spin: 12 });
      vfx.burst(pos, { count: 2 * H, color: 0xdff4ff, speed: [0.6, 1.8], life: [0.4, 0.7], size: [0.26, 0.4], sizeEnd: 1.6, shape: 'puff', additive: false, drag: 3 });
      vfx.burst(pos, { count: 5 * H, color: 0xffffff, color2: 0x9fdcff, speed: [1, 4], life: [0.3, 0.6], size: [0.04, 0.08], shape: 'glow', drag: 2.5 });
      break;
    case 'shadow':
      // Ink-dark smoke blooming outward, motes sucked back into the wound.
      vfx.burst(pos, { count: 4 * H, color: 0x3a1f66, color2: 0x140a26, speed: [1.5, 4], up: 1, life: [0.4, 0.75], size: [0.28, 0.45], sizeEnd: 1.5, shape: 'puff', additive: false, drag: 3 });
      vfx.burst(pos, { count: 7 * H, color: 0xd9c2ff, color2: 0x8a4dff, speed: [0.2, 0.8], life: [0.3, 0.55], size: [0.05, 0.09], shape: 'glow', orbit: { center: pos, angular: 8, radial: -2.2 } });
      break;
    case 'nature':
      vfx.burst(pos, { count: 5 * H, color: 0x7ad65a, color2: 0x3a9a3a, speed: [2, 6], up: 2, gravity: 4, drag: 2, life: [0.6, 1.1], size: [0.1, 0.18], shape: 'tetra', additive: false, spin: 8 });
      vfx.burst(pos, { count: 2 * H, color: 0xffa8d8, speed: [1, 3], up: 2, gravity: 3, life: [0.6, 1], size: [0.08, 0.14], shape: 'tetra', additive: false, spin: 6 });
      vfx.burst(pos, { count: 5 * H, color: 0xeaffb0, color2: 0x7ad65a, speed: [0.5, 2], up: 0.8, gravity: -0.5, life: [0.5, 0.9], size: [0.03, 0.06], shape: 'glow', drag: 2 });
      break;
    case 'force':
      vfx.shockwave(pos, 0xfff4c8, heavy ? 3.2 : 1.8, 0.25, { normal: dir, r0: 0.3 });
      vfx.burst(pos, { count: 8 * H, color: 0xffffff, color2: 0xffb52e, speed: [8, 16], life: [0.08, 0.18], size: [0.04, 0.07], shape: 'spark', stretch: 3, dir, spread: dir ? 0.4 : 1, drag: 5 });
      break;
    case 'plasma':
      vfx.burst(pos, { count: 7 * H, color: 0xffffff, color2: 0xff3ad0, speed: [6, 14], life: [0.08, 0.2], size: [0.03, 0.06], shape: 'spark', stretch: 4, drag: 5 });
      vfx.burst(pos, { count: 4 * H, color: 0xffc8f4, color2: 0xff3ad0, speed: [1, 3], life: [0.2, 0.4], size: [0.1, 0.18], shape: 'glow', drag: 3 });
      if (heavy) vfx.blastSphere(pos, 0xff3ad0, 1.7, 0.18);
      break;
    case 'sound':
      for (let i = 0; i < (heavy ? 3 : 2); i++) vfx.shockwave(pos, 0x9affe8, 1.2 + i * 0.9, 0.22 + i * 0.06, { normal: dir, r0: 0.2 + i * 0.3, opacity: 0.8 - i * 0.2 });
      vfx.burst(pos, { count: 4 * H, color: 0xd2fff4, color2: 0x3affd2, speed: [2, 5], life: [0.15, 0.3], size: [0.06, 0.1], shape: 'glow', drag: 4 });
      break;
    case 'crystal':
      vfx.burst(pos, { count: 6 * H, color: 0xf0fbff, color2: 0x8ad8ff, speed: [3, 9], gravity: 16, life: [0.45, 0.85], size: [0.12, 0.24], shape: 'shard', additive: false, spin: 14 });
      vfx.burst(pos, { count: 4 * H, color: 0xffffff, color2: 0x8ad8ff, speed: [4, 9], life: [0.1, 0.25], size: [0.04, 0.08], shape: 'spark', stretch: 2 });
      vfx.burst(pos, { count: 3 * H, color: 0xffffff, color2: 0xbfeaff, speed: [3, 7], life: [0.2, 0.4], size: [0.1, 0.16], shape: 'shard', spin: 10 });
      break;
    case 'void':
      vfx.burst(pos, { count: 8 * H, color: 0xc8b8ff, color2: 0x5a2aff, speed: [0.2, 1], life: [0.3, 0.6], size: [0.05, 0.1], shape: 'glow', orbit: { center: pos, angular: 9, radial: -2.5 } });
      vfx.burst(pos, { count: 3 * H, color: 0x0c0626, color2: 0x2a1460, speed: [0.5, 1.5], life: [0.4, 0.7], size: [0.25, 0.4], sizeEnd: 0.05, shape: 'puff', additive: false, drag: 3 });
      break;
    case 'prism': {
      const rainbow = [0xff4a4a, 0xffa04a, 0xffe84a, 0x4aff7a, 0x4ac8ff, 0x8a5aff, 0xff5ad8];
      for (let i = 0; i < (heavy ? 7 : 4); i++) {
        vfx.burst(pos, { count: 2, color: rainbow[i % 7], color2: 0xffffff, speed: [4, 10], life: [0.15, 0.35], size: [0.05, 0.09], shape: 'spark', stretch: 2.5 });
        vfx.burst(pos, { count: 1, color: rainbow[(i + 3) % 7], speed: [1, 3], life: [0.3, 0.5], size: [0.08, 0.14], shape: 'glow', drag: 3 });
      }
      break;
    }
    case 'metal':
      vfx.burst(pos, { count: 8 * H, color: 0xffffff, color2: 0xffb04a, speed: [6, 14], gravity: 18, life: [0.18, 0.4], size: [0.03, 0.055], shape: 'spark', stretch: 3 });
      vfx.burst(pos, { count: 4 * H, color: 0xc8d0dc, color2: 0x6a7484, speed: [3, 8], gravity: 20, life: [0.4, 0.7], size: [0.1, 0.18], shape: 'shard', additive: false, spin: 14 });
      if (heavy) vfx.shockwave(pos, 0xd8e4ff, 2.4, 0.2, { normal: dir, r0: 0.2 });
      break;
    case 'ink':
      vfx.burst(pos, { count: 7 * H, color: 0x1a1428, color2: 0x2a1e40, speed: [3, 8], gravity: 14, life: [0.3, 0.6], size: [0.1, 0.22], sizeEnd: 0.4, shape: 'puff', additive: false, drag: 2 });
      vfx.burst(pos, { count: 3 * H, color: 0xff6a7a, color2: 0xd83a4a, speed: [4, 9], life: [0.12, 0.3], size: [0.04, 0.08], shape: 'spark', stretch: 2 });
      break;
  }
}

/** The decal an element leaves when it slams something into the floor. */
export function elementDecal(element: ElementId | 'none'): { kind: DecalKind; color: number } {
  switch (element) {
    case 'fire':
    case 'plasma':
      return { kind: 'scorch', color: element === 'fire' ? 0xff6a1f : 0xff3ad0 };
    case 'frost':
    case 'crystal':
      return { kind: 'frost', color: element === 'frost' ? 0xbfe6ff : 0xc8f0ff };
    case 'ink':
    case 'shadow':
    case 'void':
      return { kind: 'splat', color: element === 'ink' ? 0x1a1428 : 0x24123e };
    default:
      return { kind: 'crack', color: 0x8a7a64 };
  }
}

/** Small element-flavored particles shed from a moving trail head. */
export function elementTrailFx(vfx: VFX, at: THREE.Vector3, element: ElementId | 'none', vel: THREE.Vector3): void {
  const c = ELEMENT_COLORS[element];
  const back = _v3.copy(vel).multiplyScalar(-0.15);
  switch (element) {
    case 'fire':
      vfx.burst(at, { count: 2, color: 0xffd04a, color2: 0xff3a00, speed: [0.5, 2], up: 2.5, life: [0.25, 0.5], size: [0.1, 0.2], sizeEnd: 0.05, shape: 'puff', drag: 2, dir: back, spread: 0.6 });
      break;
    case 'water':
      vfx.burst(at, { count: 2, color: 0xbff6ff, color2: 0x3ac0e0, speed: [1, 3], up: 2, gravity: 16, life: [0.3, 0.5], size: [0.06, 0.12], shape: 'puff', additive: false });
      break;
    case 'lightning':
      vfx.burst(at, { count: 2, color: 0xffffff, color2: 0xffe02a, speed: [3, 7], life: [0.06, 0.14], size: [0.03, 0.06], shape: 'spark', stretch: 3, drag: 6 });
      break;
    case 'frost':
      vfx.burst(at, { count: 1, color: 0xeaf8ff, color2: 0x7cc8ff, speed: [0.5, 2], gravity: 5, life: [0.4, 0.7], size: [0.06, 0.12], shape: 'tetra', additive: false, spin: 10 });
      break;
    case 'nature':
      vfx.burst(at, { count: 1, color: 0x7ad65a, color2: 0x3a9a3a, speed: [0.5, 1.5], up: 0.5, gravity: 2.5, drag: 2, life: [0.6, 1], size: [0.06, 0.1], shape: 'tetra', additive: false, spin: 9 });
      break;
    case 'shadow':
      vfx.burst(at, { count: 1, color: 0x2a1450, color2: 0x140a26, speed: [0.3, 1], life: [0.4, 0.7], size: [0.18, 0.3], sizeEnd: 0.05, shape: 'puff', additive: false, drag: 3 });
      break;
    case 'earth':
      vfx.burst(at, { count: 1, color: 0x9a8a78, color2: 0x6a5a48, speed: [1, 2.5], gravity: 18, life: [0.4, 0.7], size: [0.08, 0.14], shape: 'cube', additive: false });
      break;
    case 'plasma':
      vfx.burst(at, { count: 2, color: 0xffffff, color2: 0xff3ad0, speed: [0.5, 2], life: [0.12, 0.25], size: [0.04, 0.08], shape: 'cube', drag: 3 });
      break;
    case 'sound':
      if (Math.random() < 0.3) vfx.shockwave(at, 0x9affe8, 0.9, 0.18, { normal: back.lengthSq() > 0.01 ? back : undefined, r0: 0.1, opacity: 0.6 });
      break;
    case 'crystal':
      vfx.burst(at, { count: 1, color: 0xf0fbff, color2: 0x8ad8ff, speed: [0.3, 1.2], gravity: 6, life: [0.3, 0.6], size: [0.06, 0.11], shape: 'tetra', additive: false, spin: 12 });
      break;
    case 'void':
      vfx.burst(at, { count: 1, color: 0x1a0c40, color2: 0x0c0626, speed: [0.2, 0.8], life: [0.4, 0.7], size: [0.2, 0.32], sizeEnd: 0.04, shape: 'puff', additive: false, drag: 3 });
      vfx.burst(at, { count: 1, color: 0xc8b8ff, color2: 0x5a2aff, speed: [0.5, 1.5], life: [0.2, 0.4], size: [0.04, 0.07], shape: 'spark' });
      break;
    case 'prism': {
      const rainbow = [0xff4a4a, 0xffa04a, 0xffe84a, 0x4aff7a, 0x4ac8ff, 0x8a5aff, 0xff5ad8];
      vfx.burst(at, { count: 2, color: rainbow[Math.floor(Math.random() * 7)], color2: 0xffffff, speed: [0.5, 2], life: [0.2, 0.4], size: [0.05, 0.09], shape: 'spark', dir: back, spread: 0.7 });
      break;
    }
    case 'metal':
      vfx.burst(at, { count: 1, color: 0xffffff, color2: 0xffb04a, speed: [1, 4], gravity: 10, life: [0.1, 0.25], size: [0.03, 0.05], shape: 'spark', stretch: 2.5 });
      vfx.burst(at, { count: 1, color: 0xb8c4d4, color2: 0x6a7484, speed: [0.3, 1], gravity: 8, life: [0.3, 0.5], size: [0.05, 0.09], shape: 'tetra', additive: false, spin: 10 });
      break;
    case 'ink':
      vfx.burst(at, { count: 2, color: 0x1a1428, color2: 0x2a1e40, speed: [0.3, 1.2], gravity: 6, life: [0.4, 0.7], size: [0.12, 0.22], sizeEnd: 0.04, shape: 'puff', additive: false, drag: 2, dir: back, spread: 0.5 });
      break;
    default:
      vfx.burst(at, { count: 2, color: c.light, color2: c.main, speed: [0.5, 2], life: [0.15, 0.3], size: [0.05, 0.1], shape: 'spark', stretch: 2, dir: back, spread: 0.7 });
      break;
  }
}
