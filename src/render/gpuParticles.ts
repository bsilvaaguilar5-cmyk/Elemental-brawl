// GPU-simulated particles. Every particle is written once, at spawn, into
// instanced attributes (spawn point, velocity, birth time, life, gravity,
// drag, size curve, colors, spin, optional orbit). The vertex shader solves
// the motion analytically each frame, so the CPU cost per frame is a single
// uniform update no matter how many particles are alive, and only freshly
// spawned slots are uploaded.
import * as THREE from 'three';
import { toonGradient } from './toon';

export type ParticleShape = 'cube' | 'tetra' | 'spark' | 'puff';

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

  constructor(base: THREE.BufferGeometry, cap: number, readonly additive: boolean, readonly shape: ParticleShape, glow: number) {
    this.cap = cap;
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('normal', base.getAttribute('normal'));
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
    if (additive) {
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
