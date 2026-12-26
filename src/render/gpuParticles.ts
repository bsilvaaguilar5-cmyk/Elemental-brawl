// GPU-simulated particles. Every particle is written once, at spawn, into
// instanced attributes (spawn point, velocity, birth time, life, gravity,
// drag, size curve, colors, spin, optional orbit). The vertex shader solves
// the motion analytically each frame, so the CPU cost per frame is a single
// uniform update no matter how many particles are alive, and only freshly
// spawned slots are uploaded.
import * as THREE from 'three';
import { toonGradient } from './toon';

export type ParticleShape = 'cube' | 'tetra' | 'spark' | 'puff' | 'glow' | 'shard';

/**
 * How a pool draws its particles:
 *  - mesh: instanced 3D geometry (glowing or toon-lit debris),
 *  - halo: soft camera-facing glow with a white-hot core (embers, energy motes),
 *  - streak: soft camera-facing streak stretched along the velocity (sparks),
 *  - smoke: soft, noise-edged, two-tone shaded puff with alpha blending (dust, smoke, ink).
 */
export type ParticleLook = 'mesh' | 'halo' | 'streak' | 'smoke';

/** Per-particle spawn data (all in world units / seconds). */
export interface ParticleSpawn {
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  gravity: number;
  drag: number;
  s0: number;
  s1: number;
  stretch: number;
  spin: number;
  rx: number;
  ry: number;
  r0: number;
  g0: number;
  b0: number;
  r1: number;
  g1: number;
  b1: number;
  /** Orbit around (ox, oz) at angular speed `ow` (rad/s) while the radius changes by `orr` m/s. */
  ox: number;
  oz: number;
  ow: number;
  orr: number;
}

const COMMON_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSolid;
  attribute vec3 aP0;
  attribute vec3 aV0;
  attribute vec4 aTime;   // birth, life, gravity, drag
  attribute vec4 aSize;   // s0, s1, stretch, spin
  attribute vec2 aRot;    // initial euler x / y
  attribute vec3 aC0;
  attribute vec3 aC1;
  attribute vec4 aOrbit;  // center x, center z, angular speed, radial speed
  uniform float uSpark;

  // Analytic solution of dv/dt = -drag * v - g * up.
  vec3 particleCenter(float age, out vec3 vel) {
    float drag = max(aTime.w, 0.05);
    float e = exp(-drag * age);
    float g = aTime.z;
    vec3 p;
    if (aOrbit.z != 0.0) {
      vec2 rel = aP0.xz - aOrbit.xy;
      float r0 = length(rel);
      float th0 = atan(rel.y, rel.x);
      float r = max(0.05, r0 + aOrbit.w * age);
      float th = th0 + aOrbit.z * age;
      vec2 radial = vec2(cos(th), sin(th));
      p.xz = aOrbit.xy + radial * r;
      vel.xz = vec2(-radial.y, radial.x) * r * aOrbit.z + radial * aOrbit.w;
    } else {
      p.xz = aP0.xz + aV0.xz * (1.0 - e) / drag;
      vel.xz = aV0.xz * e;
    }
    p.y = aP0.y + (aV0.y + g / drag) * (1.0 - e) / drag - g * age / drag;
    vel.y = (aV0.y + g / drag) * e - g / drag;
    // Solid debris settles on the floor instead of sinking through it.
    if (uSolid > 0.5 && g > 0.0 && aP0.y > -1.0) p.y = max(p.y, 0.05);
    return p;
  }

  mat3 eulerXY(float ax, float ay) {
    float cx = cos(ax), sx = sin(ax), cy = cos(ay), sy = sin(ay);
    mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx);
    mat3 ry = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
    return ry * rx;
  }

  // Basis whose z axis points along d (for sparks stretched along their motion).
  mat3 lookAlong(vec3 d) {
    vec3 z = normalize(d);
    vec3 up = abs(z.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 x = normalize(cross(up, z));
    vec3 y = cross(z, x);
    return mat3(x, y, z);
  }

  // Fills: center (world), basis, scale (xyz), life fraction k. Returns false when dead.
  bool particleTransform(out vec3 center, out mat3 basis, out vec3 scl, out float k) {
    float age = uTime - aTime.x;
    k = age / aTime.y;
    if (k < 0.0 || k >= 1.0) { center = vec3(0.0, -9999.0, 0.0); basis = mat3(1.0); scl = vec3(0.0); return false; }
    vec3 vel;
    center = particleCenter(age, vel);
    float size = mix(aSize.x, aSize.y, k);
    if (uSpark > 0.5) {
      float sp = length(vel);
      basis = sp > 1e-3 ? lookAlong(vel) : eulerXY(aRot.x, aRot.y);
      float st = aSize.z * clamp(sp / 8.0, 0.4, 2.2);
      scl = vec3(size, size, size * st);
    } else {
      float a = aRot.x + aSize.w * age;
      basis = eulerXY(a, aRot.y + a * 0.5);
      scl = vec3(size);
    }
    return true;
  }
`;

const ADD_VERT = /* glsl */ `
  ${COMMON_VERT}
  uniform float uGlow;
  varying vec3 vCol;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vec3 center; mat3 basis; vec3 scl; float k;
    bool alive = particleTransform(center, basis, scl, k);
    vec3 world = center + basis * (position * scl);
    float a = alive ? pow(1.0 - k, 0.7) * 1.25 * uGlow : 0.0;
    vCol = mix(aC0, aC1, k) * a;
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const ADD_FRAG = /* glsl */ `
  varying vec3 vCol;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    gl_FragColor = vec4(vCol, 1.0);
    #include <fog_fragment>
  }
`;

// Camera-facing quads for the soft looks. `position` is a unit quad in [-0.5, 0.5].
const BILL_VERT = /* glsl */ `
  ${COMMON_VERT}
  uniform float uMode; // 0 halo, 1 streak, 2 smoke
  varying vec3 vCol;
  varying vec2 vUv;
  varying float vK;
  varying float vSeed;
  varying float vShade;
  varying float vNear;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    float age = uTime - aTime.x;
    vNear = 1.0;
    float k = age / aTime.y;
    vUv = position.xy + 0.5;
    vSeed = aRot.y;
    vShade = position.y;
    vK = k;
    if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0); return; }
    vec3 vel;
    vec3 center = particleCenter(age, vel);
    float size = mix(aSize.x, aSize.y, k);
    vec4 mvPosition = viewMatrix * vec4(center, 1.0);
    // Fade out right in front of the lens so a burst never whites out the view.
    vNear = smoothstep(1.1, 3.4, -mvPosition.z);
    vec2 q = position.xy;
    vec2 offs;
    if (uMode > 0.5 && uMode < 1.5) {
      vec2 d = (viewMatrix * vec4(vel, 0.0)).xy;
      float l = length(d);
      vec2 dir = l > 1e-4 ? d / l : vec2(1.0, 0.0);
      vec2 nrm = vec2(-dir.y, dir.x);
      float len = size * 2.6 * aSize.z * clamp(length(vel) / 7.0, 0.5, 3.2);
      offs = dir * q.x * max(len, size * 1.2) + nrm * q.y * size * 1.1;
    } else {
      float a = aRot.x + aSize.w * age * (uMode > 1.5 ? 0.25 : 1.0);
      float c = cos(a), sn = sin(a);
      offs = vec2(c * q.x - sn * q.y, sn * q.x + c * q.y) * size * (uMode > 1.5 ? 2.3 : 2.9);
    }
    mvPosition.xy += offs;
    gl_Position = projectionMatrix * mvPosition;
    vCol = mix(aC0, aC1, k);
    #include <fog_vertex>
  }
`;

const HALO_FRAG = /* glsl */ `
  uniform float uGlow;
  uniform float uMode;
  varying vec3 vCol;
  varying vec2 vUv;
  varying float vK;
  varying float vSeed;
  varying float vNear;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    vec2 p = vUv - 0.5;
    float a;
    float core;
    if (uMode > 0.5) {
      // Streak: bright head (the leading end), tapering tail, soft sides.
      float across = 1.0 - abs(p.y) * 2.0;
      float along = vUv.x;
      a = pow(max(across, 0.0), 1.6) * smoothstep(0.0, 0.55, along) * (1.0 - smoothstep(0.92, 1.0, along));
      core = pow(max(across, 0.0), 6.0) * smoothstep(0.45, 0.85, along);
    } else {
      float r = length(p) * 2.0;
      float f = max(0.0, 1.0 - r);
      a = f * f;
      core = pow(f, 7.0);
    }
    float life = pow(max(1.0 - vK, 0.0), 0.75) * smoothstep(0.0, 0.06, vK);
    // A little flicker so embers never look printed on.
    life *= 0.85 + 0.15 * sin(vK * 40.0 + vSeed * 13.0);
    vec3 col = (vCol * (a * 1.4 + core * 1.7) + vec3(core * 0.85)) * life * uGlow * vNear;
    gl_FragColor = vec4(col, 1.0);
    #include <fog_fragment>
  }
`;

const SMOKE_FRAG = /* glsl */ `
  varying vec3 vCol;
  varying vec2 vUv;
  varying float vK;
  varying float vSeed;
  varying float vShade;
  varying float vNear;
  #include <common>
  #include <fog_pars_fragment>
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { return vnoise(p) * 0.6 + vnoise(p * 2.03 + 7.1) * 0.3 + vnoise(p * 4.1 + 3.7) * 0.1; }
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    float n = fbm(vUv * 3.2 + vec2(vSeed * 5.3, vSeed * 2.1) + vK * 0.9);
    // Billowy, noise-eaten edge that erodes as the puff thins out.
    float edge = r + (n - 0.5) * 0.7 + vK * 0.35;
    float body = 1.0 - smoothstep(0.55, 0.95, edge);
    if (body <= 0.01) discard;
    // Toon shading: lit from above in two soft bands, darker core underneath.
    float lit = smoothstep(-0.2, 0.25, vShade + (n - 0.5) * 0.3);
    vec3 col = vCol * mix(0.62, 1.12, lit);
    float alpha = body * (1.0 - smoothstep(0.5, 1.0, vK)) * smoothstep(0.0, 0.07, vK) * 0.78 * mix(0.2, 1.0, vNear);
    gl_FragColor = vec4(col, alpha);
    #include <fog_fragment>
  }
`;

const STRIDE = 25;

export class GpuParticlePool {
  readonly mesh: THREE.Mesh;
  readonly cap: number;
  private geo: THREE.InstancedBufferGeometry;
  private next = 0;
  private dirtyMin = Infinity;
  private dirtyMax = -1;
  private attrs: Record<string, THREE.InstancedBufferAttribute> = {};
  private uniforms: { uTime: { value: number }; uSolid: { value: number }; uSpark: { value: number } };
  /** Spawns since creation (for stats). */
  spawned = 0;

  constructor(base: THREE.BufferGeometry, cap: number, readonly additive: boolean, readonly shape: ParticleShape, glow: number, readonly look: ParticleLook = 'mesh') {
    this.cap = cap;
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    if (base.getAttribute('normal')) geo.setAttribute('normal', base.getAttribute('normal'));
    const add = (name: string, size: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      this.attrs[name] = a;
    };
    add('aP0', 3);
    add('aV0', 3);
    add('aTime', 4);
    add('aSize', 4);
    add('aRot', 2);
    add('aC0', 3);
    add('aC1', 3);
    add('aOrbit', 4);
    // Every slot starts dead (born far in the past with a tiny life).
    const t = this.attrs.aTime.array as Float32Array;
    for (let i = 0; i < cap; i++) {
      t[i * 4] = -1e6;
      t[i * 4 + 1] = 0.001;
    }
    geo.instanceCount = cap;
    this.geo = geo;
    this.uniforms = { uTime: { value: 0 }, uSolid: { value: additive ? 0 : 1 }, uSpark: { value: shape === 'spark' ? 1 : 0 } };
    let mat: THREE.Material;
    if (look !== 'mesh') {
      const smoke = look === 'smoke';
      mat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uGlow: { value: glow }, uMode: { value: look === 'streak' ? 1 : smoke ? 2 : 0 } }]),
        vertexShader: BILL_VERT,
        fragmentShader: smoke ? SMOKE_FRAG : HALO_FRAG,
        blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        fog: true,
        toneMapped: smoke,
      });
      const u = (mat as THREE.ShaderMaterial).uniforms;
      u.uTime = this.uniforms.uTime;
      u.uSolid = this.uniforms.uSolid;
      u.uSpark = this.uniforms.uSpark;
    } else if (additive) {
      mat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uGlow: { value: glow } }]),
        vertexShader: ADD_VERT,
        fragmentShader: ADD_FRAG,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        fog: true,
        toneMapped: false,
      });
      const u = (mat as THREE.ShaderMaterial).uniforms;
      u.uTime = this.uniforms.uTime;
      u.uSolid = this.uniforms.uSolid;
      u.uSpark = this.uniforms.uSpark;
    } else {
      // Lit toon debris: inject the GPU transform into the stock toon shader.
      const toon = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: toonGradient(), vertexColors: true });
      toon.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = this.uniforms.uTime;
        sh.uniforms.uSolid = this.uniforms.uSolid;
        sh.uniforms.uSpark = this.uniforms.uSpark;
        sh.vertexShader = `${COMMON_VERT}\n${sh.vertexShader}`
          .replace(
            '#include <beginnormal_vertex>',
            `vec3 pCenter; mat3 pBasis; vec3 pScale; float pK;
             particleTransform(pCenter, pBasis, pScale, pK);
             vec3 objectNormal = normalize(pBasis * normal);
             #ifdef USE_TANGENT
               vec3 objectTangent = vec3(1.0, 0.0, 0.0);
             #endif`,
          )
          .replace('#include <begin_vertex>', 'vec3 transformed = pCenter + pBasis * (position * pScale);')
          .replace('#include <color_vertex>', 'vColor = vec4(aC0, 1.0);')
          // World-space positions: skip the (identity) model matrix.
          .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;');
      };
      toon.customProgramCacheKey = () => 'gpu-particle-toon';
      mat = toon;
    }
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.matrixAutoUpdate = false;
  }

  spawn(time: number, s: ParticleSpawn): void {
    const i = this.next;
    this.next = (this.next + 1) % this.cap;
    const A = this.attrs;
    const w = (name: string, size: number, ...v: number[]) => {
      const arr = A[name].array as Float32Array;
      for (let k = 0; k < size; k++) arr[i * size + k] = v[k];
    };
    w('aP0', 3, s.px, s.py, s.pz);
    w('aV0', 3, s.vx, s.vy, s.vz);
    w('aTime', 4, time, s.life, s.gravity, s.drag);
    w('aSize', 4, s.s0, s.s1, s.stretch, s.spin);
    w('aRot', 2, s.rx, s.ry);
    w('aC0', 3, s.r0, s.g0, s.b0);
    w('aC1', 3, s.r1, s.g1, s.b1);
    w('aOrbit', 4, s.ox, s.oz, s.ow, s.orr);
    if (i < this.dirtyMin) this.dirtyMin = i;
    if (i > this.dirtyMax) this.dirtyMax = i;
    this.spawned++;
    void STRIDE;
  }

  /** Upload freshly written slots and advance the clock. */
  update(time: number): void {
    this.uniforms.uTime.value = time;
    if (this.dirtyMax < 0) return;
    for (const [name, a] of Object.entries(this.attrs)) {
      const size = a.itemSize;
      a.clearUpdateRanges();
      a.addUpdateRange(this.dirtyMin * size, (this.dirtyMax - this.dirtyMin + 1) * size);
      a.needsUpdate = true;
      void name;
    }
    this.dirtyMin = Infinity;
    this.dirtyMax = -1;
  }

  /** Number of slots holding a particle that is still alive at `time`. */
  aliveCount(time: number): number {
    const t = this.attrs.aTime.array as Float32Array;
    let n = 0;
    for (let i = 0; i < this.cap; i++) if (time - t[i * 4] < t[i * 4 + 1]) n++;
    return n;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
