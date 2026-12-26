import * as THREE from 'three';
import type { StageDef } from '../../world/stages';
import { bake, bakeMaterial, tileTexture } from './textures';
import { NOISE_GLSL, SKY_GLSL } from './noise.glsl';
import type { UltraLook, TerrainStyle } from './look';
import type { EnvUniforms } from './env';

// ============================================================================
// Mountains around the arena. A height map is baked on the GPU, a polar grid is
// displaced by it in the vertex shader, and a second map holds the slopes, the
// sunlight reaching each point (so ridges cast shadows) and ambient occlusion.
// ============================================================================

/** Width of the square of world the height map covers (metres). */
export const TERRAIN_SPAN = 800;
const RINGS = 150;
const SEGMENTS = 576;
const OUTER = 392;
const MAP = 1536;
const MAX_CONES = 9;

const STYLE_ID: Record<TerrainStyle, number> = { alpine: 0, karst: 1, volcanic: 2, crags: 3, mesas: 4 };

export interface VolcanoSpot {
  x: number;
  z: number;
  h: number;
  r: number;
}

const HEIGHT_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform int uStyle;
  uniform float uSpan;
  uniform float uBase;
  uniform float uAmp;
  uniform float uInner;
  uniform float uSeed;
  uniform vec4 uCones[${MAX_CONES}];
  ${NOISE_GLSL}
  // Ridged multifractal: sharp crests with detail concentrated on the high ground.
  float ridged(vec2 p) {
    float s = 0.0;
    float a = 0.5;
    float w = 1.0;
    mat2 m = mat2(1.62, 1.18, -1.18, 1.62);
    for (int i = 0; i < 8; i++) {
      float n = 1.0 - abs(ebNoise(p) * 2.0 - 1.0);
      n *= n * w;
      w = clamp(n * 1.9, 0.0, 1.0);
      s += n * a;
      a *= 0.5;
      p = m * p + 3.1;
    }
    return s;
  }
  void main() {
    vec2 p = (vUv - 0.5) * uSpan;
    float r = length(p);
    vec2 q = p + uSeed * 97.0;
    vec2 warp = vec2(ebFbm(q * 0.012), ebFbm(q * 0.012 + 31.7)) - 0.5;
    // Rises from the inner edge; passes and massifs alternate around the ring.
    float rise = smoothstep(uInner, uInner + 95.0, r + warp.x * 50.0);
    float massif = 0.45 + 0.75 * ebFbm(q * 0.0085 + 5.0);
    float h = 0.0;
    float mask = 0.0;
    if (uStyle == 0) {
      h = ridged((q + warp * 40.0) * 0.0078);
      h = pow(h, 1.15) * 1.3 * massif;
    } else if (uStyle == 1) { // karst: rounded towers with steep sides
      float n = ebFbm((q + warp * 40.0) * 0.021);
      float tower = smoothstep(0.42, 0.62, n);
      h = tower * (0.45 + 0.75 * massif * ebNoise(q * 0.013)) + ridged(q * 0.022) * 0.26 + n * 0.12;
    } else if (uStyle == 2) { // volcanoes over a broken lava field
      h = ridged((q + warp * 20.0) * 0.02) * 0.9 * massif;
      mask = smoothstep(0.30, 0.18, h) * 0.6;
    } else if (uStyle == 3) { // crags: needles
      float n = ridged((q + warp * 26.0) * 0.016);
      h = pow(n, 1.8) * 2.1 * massif;
    } else { // mesas: terraces cut by glowing rifts
      float n = ebFbm((q + warp * 46.0) * 0.017) * 1.25 * massif;
      float t = n * 6.0;
      float f = fract(t);
      h = (floor(t) + smoothstep(0.55, 0.95, f)) / 6.0 + ridged(q * 0.05) * 0.05;
      float vein = abs(ebNoise(q * 0.035 + warp * 3.0) * 2.0 - 1.0);
      mask = smoothstep(0.045, 0.0, vein);
    }
    float y = uBase + h * uAmp * rise;
    if (uStyle == 2) {
      for (int i = 0; i < ${MAX_CONES}; i++) {
        vec4 v = uCones[i];
        vec2 d = p - v.xy;
        float k = length(d) / v.w;
        float ang = atan(d.y, d.x);
        // Gullies run downhill, wider toward the foot.
        float gully = ebNoise(vec2(ang * 7.0 + float(i) * 13.0, k * 2.2)) * 0.6 + ebNoise(vec2(ang * 19.0 + float(i) * 5.0, k * 5.0)) * 0.4;
        float slope = pow(max(1.0 - k * 0.78, 0.0), 1.55);
        float cone = v.z * slope * (1.0 - (1.0 - slope) * (gully - 0.35) * 0.55) + (ebFbm(q * 0.09) - 0.5) * 9.0 * slope;
        // The crater: a rim, then a drop to the lava lake.
        float rim = v.z * 0.80;
        if (cone > rim) cone = rim - (cone - rim) * 0.9;
        float top = -34.0 + cone;
        if (k < 1.28 && top > y) {
          y = top;
          float run = smoothstep(0.30, 0.22, gully) * smoothstep(0.95, 0.35, k) * smoothstep(0.04, 0.16, k);
          mask = max(run, smoothstep(0.13, 0.07, k));
        }
      }
    }
    if (uStyle == 1) {
      // Table cliffs for the waterfalls: flat top, sheer face toward the arena.
      for (int i = 0; i < ${MAX_CONES}; i++) {
        vec4 v = uCones[i];
        if (v.z <= 0.0) continue;
        vec2 out_ = normalize(v.xy);
        vec2 d = p - (v.xy + out_ * 24.0);
        vec2 e = vec2(dot(d, vec2(-out_.y, out_.x)) / 34.0, dot(d, out_) / 23.0);
        float wall = 1.0 - smoothstep(0.86, 1.06, pow(pow(abs(e.x), 4.0) + pow(abs(e.y), 4.0), 0.25) + warp.x * 0.10);
        // A notch in the lip that the water runs through.
        float notch = smoothstep(0.26, 0.16, abs(e.x)) * 3.0;
        y = mix(y, max(y, v.z + ebFbm(q * 0.06) * 12.0 * smoothstep(0.2, 0.5, abs(e.x)) - notch), wall);
      }
    }
    gl_FragColor = vec4(y, mask, 0.0, 1.0);
  }
`;

const SHADE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tHeight;
  uniform float uSpan;
  uniform vec3 uSunDir;
  float H(vec2 uv) { return texture2D(tHeight, uv).r; }
  void main() {
    float t = 1.0 / ${MAP}.0;
    float cell = uSpan * t;
    float h = H(vUv);
    vec3 n = normalize(vec3(H(vUv - vec2(t, 0.0)) - H(vUv + vec2(t, 0.0)), 2.0 * cell, H(vUv - vec2(0.0, t)) - H(vUv + vec2(0.0, t))));
    // Sunlight: walk toward the sun; nearer misses soften the shadow's edge.
    vec3 s = normalize(vec3(uSunDir.x, max(uSunDir.y, 0.22), uSunDir.z));
    float lit = 1.0;
    float d = cell * 2.0;
    for (int i = 0; i < 56; i++) {
      vec2 uv = vUv + s.xz * d / uSpan;
      float gap = h + 0.4 + s.y * d - H(uv);
      lit = min(lit, 0.5 + 9.0 * gap / d * 0.5);
      d *= 1.085;
      d += cell * 0.5;
    }
    // Occlusion: how far the surroundings rise above this point.
    float occ = 0.0;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 2.399963;
      float r = 4.0 + float(i) * 2.2;
      occ += clamp((H(vUv + vec2(cos(a), sin(a)) * r / uSpan) - h) / r, 0.0, 1.0);
    }
    gl_FragColor = vec4(n.x * 0.5 + 0.5, n.z * 0.5 + 0.5, clamp(lit, 0.0, 1.0), clamp(1.0 - occ / 11.0, 0.15, 1.0));
  }
`;

const VERT = /* glsl */ `
  uniform sampler2D tHeight;
  varying vec3 vW;
  varying vec2 vMap;
  void main() {
    vMap = position.xz / ${TERRAIN_SPAN}.0 + 0.5;
    vec3 p = position;
    p.y = texture2D(tHeight, vMap).r;
    vW = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

/** Triplanar sampling of a packed tile: returns the bent world normal, height and cavity. */
export const TRIPLANAR_GLSL = /* glsl */ `
  vec2 ebTri(sampler2D tex, vec3 p, vec3 n, float bump, out vec3 bent) {
    vec3 w = pow(abs(n), vec3(5.0));
    w /= max(w.x + w.y + w.z, 1e-4);
    vec4 x = texture2D(tex, p.zy);
    vec4 y = texture2D(tex, p.xz);
    vec4 z = texture2D(tex, p.xy);
    vec2 tx = (x.xy * 2.0 - 1.0) * bump;
    vec2 ty = (y.xy * 2.0 - 1.0) * bump;
    vec2 tz = (z.xy * 2.0 - 1.0) * bump;
    bent = normalize(n + vec3(0.0, tx.y, tx.x) * w.x + vec3(ty.x, 0.0, ty.y) * w.y + vec3(tz.x, tz.y, 0.0) * w.z);
    return x.zw * w.x + y.zw * w.y + z.zw * w.z;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D tShade;
  uniform sampler2D tHeight;
  uniform sampler2D tRock;
  uniform sampler2D tCover;
  uniform vec3 uRockA;
  uniform vec3 uRockB;
  uniform vec3 uCoverA;
  uniform vec3 uCoverB;
  uniform vec2 uCoverAt;
  uniform vec3 uGlow;
  uniform float uSss;
  uniform float uHaze;
  uniform vec4 uMist; // rgb and strength of the mist filling the valleys
  uniform vec3 uHemiSky;
  uniform vec3 uHemiGround;
  uniform vec3 uSunLight;
  uniform float uFlash;
  uniform float uTime;
  varying vec3 vW;
  varying vec2 vMap;
  ${NOISE_GLSL}
  ${SKY_GLSL}
  ${TRIPLANAR_GLSL}
  void main() {
    vec4 sh = texture2D(tShade, vMap);
    vec2 nxz = sh.xy * 2.0 - 1.0;
    vec3 n0 = normalize(vec3(nxz.x, sqrt(max(1.0 - dot(nxz, nxz), 0.02)), nxz.y));
    float dist = distance(cameraPosition, vW);
    // Two scales of cliff detail hide the tiling.
    vec3 nA;
    vec3 nB;
    vec2 a = ebTri(tRock, vW * 0.034, n0, 0.95, nA);
    vec2 b = ebTri(tRock, vW * 0.011 + 0.37, n0, 0.8, nB);
    vec3 nRock = normalize(nA + nB - n0 * 0.6);
    float strata = 0.5 + 0.5 * sin(vW.y * 0.55 + ebNoise(vW.xz * 0.035) * 7.0);
    vec3 rock = mix(uRockB, uRockA, clamp(a.x * 0.75 + b.x * 0.55 - 0.2, 0.0, 1.0));
    rock *= 0.82 + 0.3 * strata;
    rock *= 1.0 - max(a.y, b.y * 0.7) * 0.45;
    // Snow, grass or ash clings to ledges and fills hollows.
    vec4 c = texture2D(tCover, vW.xz * 0.045);
    float patchy = ebFbm(vW.xz * 0.045);
    float cling = smoothstep(uCoverAt.y - 0.14, uCoverAt.y + 0.12, n0.y + (a.x - 0.5) * 0.35 + (patchy - 0.5) * 0.35);
    cling *= smoothstep(uCoverAt.x, uCoverAt.x + 22.0, vW.y + (patchy - 0.5) * 24.0);
    vec3 cover = mix(uCoverB, uCoverA, clamp(c.z * 0.9 + patchy * 0.7 - 0.25, 0.0, 1.0));
    vec3 nCover = normalize(n0 + vec3((c.x * 2.0 - 1.0) * 0.4, 0.0, (c.y * 2.0 - 1.0) * 0.4));
    vec3 albedo = mix(rock, cover, cling);
    vec3 n = normalize(mix(nRock, nCover, cling));

    float ndl = dot(n, uSunDir);
    float sun = smoothstep(0.0, 1.0, sh.z);
    vec3 light = uSunLight * max(ndl, 0.0) * sun;
    // Subsurface: light wraps past the edge of the shadow and comes out tinted.
    float wrap = max((ndl + 0.55) / 1.55, 0.0) - max(ndl, 0.0);
    light += uSunLight * wrap * uSss * cling * mix(0.35, 1.0, sun) * mix(vec3(1.0), uCoverB, 0.5);
    vec3 fill = mix(uHemiGround, uHemiSky, n.y * 0.5 + 0.5) * sh.w;
    vec3 col = albedo * (light + fill * (1.0 + uFlash * 1.4)) * 0.3183;

    float hot = texture2D(tHeight, vMap).g;
    if (hot > 0.01) {
      float flow = ebNoise(vW.xz * 0.35 + vec2(uTime * 0.05, vW.y * 0.12 + uTime * 0.35)) * 0.6 + a.x * 0.5;
      float k = smoothstep(0.12, 0.75, hot * (0.55 + flow));
      col = mix(col, uGlow * (0.35 + 0.8 * k * flow), k);
    }

    col = mix(col, uMist.rgb, uMist.a * smoothstep(-28.0, -58.0, vW.y));
    // Aerial perspective, thicker in the valleys, picking up the glow round the sun.
    vec3 v = normalize(vW - cameraPosition);
    float haze = 1.0 - exp(-pow(dist / uHaze, 1.35) * (1.0 + 1.1 * smoothstep(0.0, -60.0, vW.y)));
    col = mix(col, ebSky(vec3(v.x, max(v.y * 0.6, 0.015), v.z)), clamp(haze, 0.0, 0.96));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Rings spaced tighter near the arena, where the detail shows. */
function polarGrid(inner: number): THREE.BufferGeometry {
  const pos = new Float32Array((RINGS + 1) * (SEGMENTS + 1) * 3);
  let o = 0;
  for (let i = 0; i <= RINGS; i++) {
    const r = inner + (OUTER - inner) * Math.pow(i / RINGS, 1.25);
    for (let j = 0; j <= SEGMENTS; j++) {
      const a = (j / SEGMENTS) * Math.PI * 2;
      pos[o++] = Math.cos(a) * r;
      pos[o++] = 0;
      pos[o++] = Math.sin(a) * r;
    }
  }
  const idx = new Uint32Array(RINGS * SEGMENTS * 6);
  o = 0;
  const row = SEGMENTS + 1;
  for (let i = 0; i < RINGS; i++)
    for (let j = 0; j < SEGMENTS; j++) {
      const a = i * row + j;
      idx.set([a, a + 1, a + row, a + 1, a + row + 1, a + row], o);
      o += 6;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

export class Terrain {
  readonly mesh: THREE.Mesh;
  readonly height: THREE.WebGLRenderTarget;
  readonly shade: THREE.WebGLRenderTarget;

  constructor(renderer: THREE.WebGLRenderer, stage: StageDef, look: UltraLook, env: EnvUniforms, cones: VolcanoSpot[]) {
    const T = look.terrain;
    this.height = new THREE.WebGLRenderTarget(MAP, MAP, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false });
    this.shade = new THREE.WebGLRenderTarget(MAP, MAP, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    const coneU = Array.from({ length: MAX_CONES }, (_, i) => {
      const v = cones[i];
      return v ? new THREE.Vector4(v.x, v.z, v.h, v.r) : new THREE.Vector4(9999, 9999, 0, 1);
    });
    const hm = bakeMaterial(HEIGHT_FRAG, {
      uStyle: { value: STYLE_ID[T.style] },
      uSpan: { value: TERRAIN_SPAN },
      uBase: { value: T.base },
      uAmp: { value: T.amp },
      uInner: { value: T.inner },
      uSeed: { value: stage.id.length * 1.37 + stage.id.charCodeAt(0) * 0.11 },
      uCones: { value: coneU },
    });
    bake(renderer, this.height, hm);
    hm.dispose();
    const sm = bakeMaterial(SHADE_FRAG, { tHeight: { value: this.height.texture }, uSpan: { value: TERRAIN_SPAN }, uSunDir: env.uSunDir });
    bake(renderer, this.shade, sm);
    sm.dispose();

    const mist = new THREE.Color(look.clouds.shade).lerp(new THREE.Color(look.clouds.lit), 0.45);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        ...env,
        tHeight: { value: this.height.texture },
        tShade: { value: this.shade.texture },
        tRock: { value: tileTexture(renderer, 'rock') },
        tCover: { value: tileTexture(renderer, 'snow') },
        uRockA: { value: new THREE.Color(T.rockA) },
        uRockB: { value: new THREE.Color(T.rockB) },
        uCoverA: { value: new THREE.Color(T.cover) },
        uCoverB: { value: new THREE.Color(T.coverB) },
        uCoverAt: { value: new THREE.Vector2(T.coverFrom, T.coverSlope) },
        uGlow: { value: new THREE.Color(T.glow[0]).multiplyScalar(T.glow[1]) },
        uSss: { value: T.sss },
        uHaze: { value: T.haze },
        uMist: { value: new THREE.Vector4(mist.r, mist.g, mist.b, stage.sea === 'clouds' || stage.sea === 'storm' ? 0.85 : 0) },
      },
    });
    this.mesh = new THREE.Mesh(polarGrid(T.inner - 14), mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'ultra-terrain';
  }

  dispose(): void {
    this.height.dispose();
    this.shade.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
