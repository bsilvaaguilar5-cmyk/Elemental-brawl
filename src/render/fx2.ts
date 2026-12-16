import * as THREE from 'three';

// ============================================================================
// Ability effect primitives (pooled, shader-driven):
//  - ImpactStars: anime-style spiky impact flashes facing the camera,
//  - Slashes: crescent swooshes that sweep along a strike's path,
//  - Decals: scorch marks, cracks, frost and ink splats left on the floor.
// Everything is additive or alpha-blended with no depth writes, recycled from
// fixed pools, and animated by a single uniform per instance.
// ============================================================================

const HDR = 2.1;

/** Shared effect clock (seconds, slow-motion aware); animated ability materials read it. */
export const fxTime = { value: 0 };
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();

// ---------------------------------------------------------------------------
// Impact star: N spikes of random length radiating from a hot core.
const STAR_VERT = /* glsl */ `
  attribute float aSpike;   // 0 at the center, 1 at a spike tip
  varying float vSpike;
  varying vec2 vP;
  void main() {
    vSpike = aSpike;
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const STAR_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uK;
  varying float vSpike;
  varying vec2 vP;
  void main() {
    float fade = 1.0 - uK;
    float core = 1.0 - smoothstep(0.0, 0.32, length(vP));
    vec3 col = mix(vec3(1.0), uColor, smoothstep(0.15, 0.85, vSpike));
    float a = (1.0 - vSpike * 0.55) * fade + core * 1.5 * fade;
    gl_FragColor = vec4(col * a, 1.0);
  }
`;

function starGeometry(spikes: number, seed: number): THREE.BufferGeometry {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pos: number[] = [];
  const spike: number[] = [];
  for (let i = 0; i < spikes; i++) {
    const a = (i / spikes) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
    const len = 0.55 + rnd() * 0.75;
    const w = 0.06 + rnd() * 0.07;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    // Thin triangle from the center to the tip.
    pos.push(-sa * w, ca * w, 0, sa * w, -ca * w, 0, ca * len, sa * len, 0);
    spike.push(0, 0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSpike', new THREE.Float32BufferAttribute(spike, 1));
  return g;
}

interface Star {
  mesh: THREE.Mesh;
  u: { uColor: { value: THREE.Color }; uK: { value: number } };
  base: THREE.Color;
  t: number;
  life: number;
  size: number;
  spin: number;
  active: boolean;
}

export class ImpactStars {
  private stars: Star[] = [];
  constructor(group: THREE.Group) {
    const geos = [starGeometry(11, 7), starGeometry(14, 91), starGeometry(9, 1234)];
    for (let i = 0; i < 14; i++) {
      const u = { uColor: { value: new THREE.Color() }, uK: { value: 0 } };
      const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: STAR_VERT, fragmentShader: STAR_FRAG, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(geos[i % geos.length], mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      mesh.frustumCulled = false;
      group.add(mesh);
      this.stars.push({ mesh, u, base: new THREE.Color(), t: 0, life: 0.1, size: 1, spin: 0, active: false });
    }
  }

  spawn(pos: THREE.Vector3, color: number, size: number, life: number): void {
    const s = this.stars.find((x) => !x.active) ?? this.stars.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    s.active = true;
    s.t = 0;
    s.life = life;
    s.size = size;
    s.spin = Math.random() * Math.PI * 2;
    s.base.setHex(color).multiplyScalar(HDR);
    s.u.uColor.value.copy(s.base);
    s.mesh.position.copy(pos);
    s.mesh.visible = true;
  }

  update(dt: number, cam: THREE.Camera | null): void {
    for (const s of this.stars) {
      if (!s.active) continue;
      s.t += dt;
      const k = s.t / s.life;
      if (k >= 1) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      // Pop out fast, then thin and fade.
      const e = 1 - Math.pow(1 - Math.min(1, k * 1.6), 3);
      s.mesh.scale.set(s.size * (0.35 + 0.9 * e), s.size * (0.35 + 0.9 * e), 1);
      if (cam) {
        s.mesh.quaternion.copy(cam.quaternion);
        // Fade (and fold away) stars that pop right in front of the lens.
        const d = cam.position.distanceTo(s.mesh.position);
        const near = Math.min(1, Math.max(0, (d - 1.4) / 2.6));
        s.u.uColor.value.copy(s.base).multiplyScalar(near);
        if (near < 1) s.mesh.scale.multiplyScalar(0.4 + 0.6 * near);
      }
      s.mesh.rotateZ(s.spin);
      s.u.uK.value = k;
    }
  }
}

// ---------------------------------------------------------------------------
// Slash: a ring sector swept over time, bright at the leading edge with a
// white-hot inner rim and a soft fading tail.
const SLASH_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SLASH_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColor2;
  uniform float uK;
  uniform float uSweep;
  varying vec2 vUv;
  float h(float x) { return fract(sin(x * 91.7) * 43758.5); }
  void main() {
    // vUv.x: 0 at the start of the arc, 1 at its end. vUv.y: 0 inner edge, 1 outer edge.
    float head = uSweep;
    float behind = head - vUv.x;
    if (behind < 0.0) discard;
    float tail = 1.0 - smoothstep(0.0, 0.85, behind);
    float rim = smoothstep(0.55, 1.0, vUv.y) * (1.0 - smoothstep(0.93, 1.0, vUv.y));
    float body = smoothstep(0.0, 0.55, vUv.y) * (1.0 - smoothstep(0.9, 1.0, vUv.y));
    // Wind-streaks along the blade.
    float streak = 0.75 + 0.25 * sin(vUv.y * 40.0 + floor(vUv.x * 18.0) * 3.1);
    float fade = 1.0 - uK;
    float a = (body * 0.55 * streak + rim * 1.4) * tail * fade;
    vec3 col = mix(uColor2, uColor, body) + vec3(rim * 0.9 * tail);
    gl_FragColor = vec4(col * a, 1.0);
  }
`;

export type SlashKind = 'h' | 'v' | 'spin' | 'thrust';

interface Slash {
  mesh: THREE.Mesh;
  u: { uColor: { value: THREE.Color }; uColor2: { value: THREE.Color }; uK: { value: number }; uSweep: { value: number } };
  t: number;
  life: number;
  active: boolean;
}

export class Slashes {
  private slashes: Slash[] = [];
  private arcGeo: THREE.BufferGeometry;
  private fullGeo: THREE.BufferGeometry;
  private thrustGeo: THREE.BufferGeometry;
  constructor(group: THREE.Group) {
    // Unit ring sectors in the XZ plane (y up), UVs: x along the arc, y across it.
    const sector = (arc: number, inner: number, segs: number) => {
      const g = new THREE.RingGeometry(inner, 1, segs, 1, 0, arc);
      g.rotateX(-Math.PI / 2);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const r = Math.hypot(x, z);
        let a = Math.atan2(-z, x);
        if (a < 0) a += Math.PI * 2;
        uv.setXY(i, Math.min(1, a / arc), (r - inner) / (1 - inner));
      }
      return g;
    };
    this.arcGeo = sector(Math.PI * 1.15, 0.55, 40);
    this.fullGeo = sector(Math.PI * 1.95, 0.6, 64);
    // Thrust: a long tapered streak along +Z (u along length, v across).
    const tg = new THREE.PlaneGeometry(1, 1, 12, 1);
    tg.rotateX(-Math.PI / 2);
    tg.translate(0, 0, 0.5);
    {
      const uv = tg.getAttribute('uv') as THREE.BufferAttribute;
      const p = tg.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const along = p.getZ(i);
        const taper = 0.25 + 0.75 * along;
        p.setX(i, p.getX(i) * taper);
        uv.setXY(i, along, 1 - Math.abs(p.getX(i) * 2) / taper);
      }
    }
    this.thrustGeo = tg;
    for (let i = 0; i < 12; i++) {
      const u = { uColor: { value: new THREE.Color() }, uColor2: { value: new THREE.Color() }, uK: { value: 0 }, uSweep: { value: 0 } };
      const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: SLASH_VERT, fragmentShader: SLASH_FRAG, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(this.arcGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 5;
      mesh.frustumCulled = false;
      group.add(mesh);
      this.slashes.push({ mesh, u, t: 0, life: 0.2, active: false });
    }
  }

  /**
   * Sweep a slash around `center`: `fwd` is where the strike goes, `kind` picks
   * the plane (h: horizontal, v: vertical through fwd, spin: full circle,
   * thrust: a straight streak along fwd). `mirror` sweeps the other way.
   */
  spawn(center: THREE.Vector3, fwd: THREE.Vector3, kind: SlashKind, radius: number, color: number, color2: number, life = 0.2, mirror = false, tilt = 0, view: THREE.Vector3 | null = null): void {
    const s = this.slashes.find((x) => !x.active) ?? this.slashes.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    s.active = true;
    s.t = 0;
    s.life = life;
    s.u.uColor.value.setHex(color).multiplyScalar(HDR);
    s.u.uColor2.value.setHex(color2).multiplyScalar(HDR * 0.8);
    s.mesh.geometry = kind === 'thrust' ? this.thrustGeo : kind === 'spin' ? this.fullGeo : this.arcGeo;
    // The sector's angle θ maps to the direction cosθ·X − sinθ·Z, so with Z = −forward,
    // θ = 90° is straight ahead. X picks where the sweep starts; Y = Z × X keeps the
    // basis right-handed (the plane is double-sided, so its normal sign is free).
    const flat = _z.copy(fwd).setY(0);
    if (flat.lengthSq() < 1e-6) flat.set(0, 0, 1);
    flat.normalize();
    if (kind === 'thrust') {
      // A straight streak along the full 3D forward, turned to face the camera.
      _z.copy(fwd).normalize();
      if (view) _y.subVectors(view, center);
      else _y.set(0, 1, 0);
      _y.addScaledVector(_z, -_y.dot(_z));
      if (_y.lengthSq() < 1e-6) _y.set(0, 1, 0);
      _y.normalize();
      _x.crossVectors(_y, _z);
    } else {
      if (kind === 'v') {
        // Vertical plane through forward: rising from below (or, mirrored, chopping down from above).
        _x.set(0, mirror ? 1 : -1, 0);
      } else {
        // Horizontal: from the fighter's left (+side) across the front (mirrored: from the right).
        _x.set(flat.z, 0, -flat.x).multiplyScalar(mirror ? -1 : 1);
      }
      _z.copy(flat).negate();
      _y.crossVectors(_z, _x);
    }
    _m.makeBasis(_x, _y, _z);
    s.mesh.quaternion.setFromRotationMatrix(_m);
    if (tilt) s.mesh.quaternion.multiply(_q.setFromAxisAngle(_y.set(0, 0, 1), tilt));
    s.mesh.position.copy(center);
    if (kind === 'thrust') s.mesh.scale.set(radius * 0.55, 1, radius * 2.2);
    else s.mesh.scale.setScalar(radius);
    s.mesh.visible = true;
  }

  update(dt: number): void {
    for (const s of this.slashes) {
      if (!s.active) continue;
      s.t += dt;
      const k = s.t / s.life;
      if (k >= 1) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      // The head races across in the first ~45% of the life, then the tail catches up.
      s.u.uSweep.value = Math.min(1.85, (k / 0.45) * 1.0 + Math.max(0, k - 0.45) * 1.6);
      s.u.uK.value = Math.max(0, (k - 0.35) / 0.65);
    }
  }
}

// ---------------------------------------------------------------------------
// Ground decals: procedural scorch, crack web, frost bloom and ink splat.
export type DecalKind = 'scorch' | 'crack' | 'frost' | 'splat';
const DECAL_VERT = /* glsl */ `
  varying vec2 vUv;
  #include <common>
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const DECAL_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uKind;
  uniform float uFade;
  uniform float uSeed;
  varying vec2 vUv;
  #include <common>
  #include <fog_pars_fragment>
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }
  vec2 h22(vec2 p) { return vec2(h21(p), h21(p + 17.3)); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  // Distance to the nearest Voronoi edge (crack lines).
  float voronoiEdge(vec2 p) {
    vec2 n = floor(p), f = fract(p);
    vec2 mg, mr;
    float md = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 r = g + h22(n + g) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
    md = 8.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 r = g + h22(n + g) - f;
      if (dot(mr - r, mr - r) > 0.00001) md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
    }
    return md;
  }
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p) * 2.0;
    float n = vnoise(p * 9.0) * 0.6 + vnoise(p * 21.0) * 0.4;
    float edge = 1.0 - smoothstep(0.55, 1.0, r + (n - 0.5) * 0.45);
    vec3 col = uColor;
    float a = 0.0;
    if (uKind < 0.5) {
      // Scorch: dark char with a glowing ember rim that cools.
      a = edge * 0.85;
      col = mix(vec3(0.05, 0.03, 0.02), uColor * 1.6, smoothstep(0.55, 0.9, r) * edge * uFade * uFade);
    } else if (uKind < 1.5) {
      // Crack web: radial Voronoi cracks, densest at the center, plus a dusty ring.
      float e = voronoiEdge(p * (5.0 + r * 3.0) + uSeed);
      float crack = 1.0 - smoothstep(0.0, 0.06 + 0.05 * (1.0 - r), e);
      float ray = smoothstep(0.82, 1.0, sin(atan(p.y, p.x) * 7.0 + n * 3.0)) * (1.0 - r);
      a = (max(crack, ray) * 0.9 + 0.25) * edge;
      col = mix(uColor * 0.35, vec3(0.08, 0.06, 0.05), max(crack, ray));
    } else if (uKind < 2.5) {
      // Frost bloom: crystalline rays and a pale sheen.
      float ang = atan(p.y, p.x);
      float ray = smoothstep(0.75, 1.0, abs(sin(ang * 6.0 + n * 2.0))) * (1.0 - r * 0.6);
      a = (0.35 + ray * 0.65) * edge;
      col = mix(uColor, vec3(1.0), ray * 0.6) * 1.4;
    } else {
      // Ink splat: blobby body with droplets around it.
      float drops = step(0.83, vnoise(p * 14.0 + 3.0)) * (1.0 - smoothstep(0.7, 1.0, r));
      float body = 1.0 - smoothstep(0.42, 0.62, r + (n - 0.5) * 0.6);
      a = max(body, drops) * 0.95;
      col = uColor * (0.7 + 0.3 * n);
    }
    gl_FragColor = vec4(col, a * uFade);
    #include <fog_fragment>
  }
`;

interface Decal {
  mesh: THREE.Mesh;
  u: { uColor: { value: THREE.Color }; uKind: { value: number }; uFade: { value: number }; uSeed: { value: number } };
  t: number;
  life: number;
  active: boolean;
}

export class Decals {
  private decals: Decal[] = [];
  constructor(group: THREE.Group) {
    const g = new THREE.PlaneGeometry(2, 2);
    g.rotateX(-Math.PI / 2);
    for (let i = 0; i < 14; i++) {
      const u = { uColor: { value: new THREE.Color() }, uKind: { value: 0 }, uFade: { value: 0 }, uSeed: { value: 0 } };
      const mat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, u]),
        vertexShader: DECAL_VERT,
        fragmentShader: DECAL_FRAG,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        fog: true,
      });
      const mu = mat.uniforms as unknown as Decal['u'];
      const mesh = new THREE.Mesh(g, mat);
      mesh.visible = false;
      mesh.renderOrder = 1;
      group.add(mesh);
      this.decals.push({ mesh, u: mu, t: 0, life: 3, active: false });
    }
  }

  spawn(pos: THREE.Vector3, radius: number, kind: DecalKind, color: number, life = 3.5): void {
    const d = this.decals.find((x) => !x.active) ?? this.decals.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    d.active = true;
    d.t = 0;
    d.life = life;
    d.u.uColor.value.setHex(color);
    d.u.uKind.value = kind === 'scorch' ? 0 : kind === 'crack' ? 1 : kind === 'frost' ? 2 : 3;
    d.u.uSeed.value = Math.random() * 100;
    d.mesh.position.set(pos.x, pos.y + 0.035, pos.z);
    d.mesh.rotation.y = Math.random() * Math.PI * 2;
    d.mesh.scale.setScalar(radius);
    d.mesh.visible = true;
  }

  update(dt: number): void {
    for (const d of this.decals) {
      if (!d.active) continue;
      d.t += dt;
      const k = d.t / d.life;
      if (k >= 1) {
        d.active = false;
        d.mesh.visible = false;
        continue;
      }
      d.u.uFade.value = Math.min(1, d.t * 12) * (1 - Math.max(0, (k - 0.6) / 0.4));
    }
  }
}
