import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// ============================================================================
// Procedural textures, baked once on the GPU at load. Each tile repeats
// seamlessly and packs: RG = tangent-space normal, B = height, A = cavity
// (dark cracks and pits). Nothing is read from disk.
// ============================================================================

export type TileKind = 'stone' | 'rock' | 'wood' | 'ice' | 'metal' | 'snow' | 'water';
const KIND_ID: Record<TileKind, number> = { stone: 0, rock: 1, wood: 2, ice: 3, metal: 4, snow: 5, water: 6 };
/** How strongly each kind's height turns into slope. */
const RELIEF: Record<TileKind, number> = { stone: 5, rock: 9, wood: 3.5, ice: 3, metal: 2.2, snow: 4, water: 7 };
const SIZE = 512;

const QUAD_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const HEIGHT_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform int uKind;
  float h21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  // Value noise and Worley cells that wrap every "per" cells.
  float tn(vec2 uv, vec2 per, float seed) {
    vec2 p = uv * per;
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    #define H(o) h21(mod(i + o, per) + seed)
    return mix(mix(H(vec2(0.0)), H(vec2(1.0, 0.0)), u.x), mix(H(vec2(0.0, 1.0)), H(vec2(1.0)), u.x), u.y);
  }
  float tfbm(vec2 uv, vec2 per, float seed) {
    float a = 0.5;
    float s = 0.0;
    for (int i = 0; i < 6; i++) { s += a * tn(uv, per, seed + float(i) * 17.0); per *= 2.0; a *= 0.5; }
    return s;
  }
  vec2 cells(vec2 uv, float per, float seed) {
    vec2 p = uv * per;
    vec2 i = floor(p);
    vec2 f = fract(p);
    float d1 = 9.0;
    float d2 = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 c = mod(i + o, vec2(per)) + seed;
      vec2 r = o + vec2(h21(c), h21(c + 57.0)) - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    return sqrt(vec2(d1, d2));
  }
  void main() {
    vec2 uv = vUv;
    vec2 warp = vec2(tfbm(uv, vec2(4.0), 3.0), tfbm(uv, vec2(4.0), 91.0)) - 0.5;
    float h = 0.0;
    float cav = 0.0;
    if (uKind == 0) { // worn stone: grain, chips, a few long cracks
      vec2 c = cells(uv + warp * 0.12, 5.0, 11.0);
      float crack = 1.0 - smoothstep(0.0, 0.055, c.y - c.x);
      crack *= smoothstep(0.42, 0.62, tn(uv, vec2(5.0), 40.0));
      float pits = smoothstep(0.32, 0.05, cells(uv, 22.0, 5.0).x) * smoothstep(0.5, 0.75, tn(uv, vec2(9.0), 71.0));
      h = tfbm(uv, vec2(6.0), 1.0) * 0.6 + tfbm(uv, vec2(28.0), 2.0) * 0.28 - crack * 0.45 - pits * 0.22;
      cav = clamp(crack + pits * 0.6, 0.0, 1.0);
    } else if (uKind == 1) { // cliff rock: ridged, fractured
      float r = 0.0;
      float a = 0.55;
      vec2 per = vec2(4.0);
      for (int i = 0; i < 6; i++) { r += a * (1.0 - abs(tn(uv + warp * 0.1, per, 9.0 + float(i) * 13.0) * 2.0 - 1.0)); per *= 2.0; a *= 0.5; }
      vec2 c = cells(uv + warp * 0.16, 6.0, 23.0);
      float crack = 1.0 - smoothstep(0.0, 0.07, c.y - c.x);
      h = r * 0.75 + c.x * 0.25 - crack * 0.35;
      cav = crack;
    } else if (uKind == 2) { // planks: long grain with knots
      float g = tfbm(uv + vec2(0.0, warp.x * 0.05), vec2(3.0, 40.0), 4.0);
      float rings = 0.5 + 0.5 * sin((uv.y * 22.0 + tfbm(uv, vec2(2.0, 6.0), 8.0) * 3.0) * 6.2831853);
      float gap = smoothstep(0.46, 0.5, abs(fract(uv.y * 4.0) - 0.5));
      h = g * 0.6 + rings * 0.18 - gap * 0.6;
      cav = max(gap, smoothstep(0.62, 0.8, g) * 0.35);
    } else if (uKind == 3) { // lake ice: glassy with branching fracture lines
      vec2 c = cells(uv + warp * 0.22, 4.0, 31.0);
      vec2 c2 = cells(uv + warp * 0.3, 11.0, 77.0);
      float crack = (1.0 - smoothstep(0.0, 0.035, c.y - c.x)) + (1.0 - smoothstep(0.0, 0.05, c2.y - c2.x)) * 0.45 * step(0.5, tn(uv, vec2(4.0), 3.0));
      h = tfbm(uv, vec2(3.0), 6.0) * 0.35 - crack * 0.12;
      cav = clamp(crack, 0.0, 1.0);
    } else if (uKind == 4) { // rolled metal: brushed scratches and dents
      float s = tn(uv, vec2(4.0, 220.0), 14.0) * 0.5 + tn(uv, vec2(9.0, 128.0), 15.0) * 0.5;
      float dent = tfbm(uv, vec2(5.0), 16.0);
      float rust = smoothstep(0.52, 0.72, tfbm(uv, vec2(7.0), 19.0));
      h = s * 0.16 + dent * 0.5 - rust * 0.12;
      cav = rust * 0.7;
    } else if (uKind == 5) { // drifted snow, moss, fine soil
      h = tfbm(uv + warp * 0.08, vec2(5.0), 20.0) * 0.7 + tfbm(uv, vec2(40.0), 21.0) * 0.2;
      cav = smoothstep(0.5, 0.3, h) * 0.4;
    } else { // open water: crossing swell and chop
      float a = tfbm(uv + warp * 0.1, vec2(5.0, 7.0), 25.0);
      float b = 1.0 - abs(tn(uv + warp * 0.12, vec2(11.0, 9.0), 26.0) * 2.0 - 1.0);
      h = a * 0.7 + b * 0.16;
      cav = 0.0;
    }
    gl_FragColor = vec4(h, cav, 0.0, 1.0);
  }
`;

const PACK_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tHeight;
  uniform float uRelief;
  uniform float uTexel;
  void main() {
    vec4 c = texture2D(tHeight, vUv);
    float l = texture2D(tHeight, vUv - vec2(uTexel, 0.0)).r;
    float r = texture2D(tHeight, vUv + vec2(uTexel, 0.0)).r;
    float d = texture2D(tHeight, vUv - vec2(0.0, uTexel)).r;
    float u = texture2D(tHeight, vUv + vec2(0.0, uTexel)).r;
    vec3 n = normalize(vec3((l - r) * uRelief, (d - u) * uRelief, 1.0));
    gl_FragColor = vec4(n.xy * 0.5 + 0.5, clamp(c.r, 0.0, 1.0), clamp(c.g, 0.0, 1.0));
  }
`;

/** Runs one full-screen shader into a target, leaving the renderer as it was. */
export function bake(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, material: THREE.ShaderMaterial): void {
  const prev = renderer.getRenderTarget();
  const quad = new FullScreenQuad(material);
  renderer.setRenderTarget(target);
  quad.render(renderer);
  renderer.setRenderTarget(prev);
  quad.dispose();
}

export function bakeMaterial(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
}

const libraries = new WeakMap<THREE.WebGLRenderer, Map<TileKind, THREE.WebGLRenderTarget>>();

/** A tiling procedural texture (baked on first use, then shared by every match). */
export function tileTexture(renderer: THREE.WebGLRenderer, kind: TileKind): THREE.Texture {
  let lib = libraries.get(renderer);
  if (!lib) libraries.set(renderer, (lib = new Map()));
  const hit = lib.get(kind);
  if (hit) return hit.texture;
  const height = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  const out = new THREE.WebGLRenderTarget(SIZE, SIZE, {
    depthBuffer: false,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
  });
  const a = bakeMaterial(HEIGHT_FRAG, { uKind: { value: KIND_ID[kind] } });
  const b = bakeMaterial(PACK_FRAG, { tHeight: { value: height.texture }, uRelief: { value: RELIEF[kind] }, uTexel: { value: 1 / SIZE } });
  bake(renderer, height, a);
  bake(renderer, out, b);
  a.dispose();
  b.dispose();
  height.dispose();
  lib.set(kind, out);
  return out.texture;
}

// ---------------------------------------------------------------------------
// Alpha-cut leaf and grass textures, painted on a canvas. RGB holds shading
// (tinted per plant in the shader), alpha is the cut-out.
// ---------------------------------------------------------------------------
type PlantKind = 'broadleaf' | 'needle' | 'grass';
const plants = new Map<PlantKind, THREE.CanvasTexture>();

/** Small deterministic random source, so every launch paints the same leaves. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export function plantTexture(kind: PlantKind): THREE.CanvasTexture {
  const hit = plants.get(kind);
  if (hit) return hit;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const rnd = seeded(kind.length * 7919);
  const grey = (v: number) => `rgb(${v},${v},${v})`;
  if (kind === 'broadleaf') {
    // A sprig: pointed leaves fanning out, darker ones behind.
    for (let i = 0; i < 46; i++) {
      const k = i / 46;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * S * 0.36;
      const len = S * (0.12 + rnd() * 0.07);
      const w = len * 0.36;
      const tone = Math.round(105 + k * 130 + rnd() * 20);
      g.save();
      g.translate(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r);
      g.rotate(a + (rnd() - 0.5) * 1.6);
      g.fillStyle = grey(tone);
      g.beginPath();
      g.moveTo(-len * 0.5, 0);
      g.quadraticCurveTo(-len * 0.05, -w, len * 0.6, 0);
      g.quadraticCurveTo(-len * 0.05, w, -len * 0.5, 0);
      g.fill();
      g.strokeStyle = grey(Math.max(40, tone - 45));
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(-len * 0.5, 0);
      g.lineTo(len * 0.5, 0);
      g.stroke();
      g.restore();
    }
  } else if (kind === 'needle') {
    // A fir bough: a drooping stem with short needles on both sides.
    for (let b = 0; b < 5; b++) {
      const y0 = S * (0.16 + b * 0.17);
      for (let i = 0; i < 74; i++) {
        const t = i / 74;
        const x = S * (0.04 + t * 0.92);
        const y = y0 + Math.sin(t * Math.PI) * -S * 0.05;
        const len = S * 0.1 * (0.5 + Math.sin(t * Math.PI) * 0.7);
        const tone = Math.round(110 + rnd() * 130);
        g.strokeStyle = grey(tone);
        g.lineWidth = 3.4;
        for (const s of [-1, 1]) {
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + (rnd() - 0.2) * 14, y + s * len);
          g.stroke();
        }
      }
    }
  } else {
    // A tuft of blades growing from the bottom edge.
    for (let i = 0; i < 30; i++) {
      const x0 = S * (0.16 + rnd() * 0.68);
      const lean = (rnd() - 0.5) * S * 0.55;
      const h = S * (0.45 + rnd() * 0.52);
      const w = 5 + rnd() * 6;
      const grd = g.createLinearGradient(0, S, 0, S - h);
      grd.addColorStop(0, grey(80));
      grd.addColorStop(1, grey(Math.round(180 + rnd() * 75)));
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(x0 - w, S);
      g.quadraticCurveTo(x0 - w * 0.4 + lean * 0.2, S - h * 0.6, x0 + lean, S - h);
      g.quadraticCurveTo(x0 + w * 0.8 + lean * 0.2, S - h * 0.55, x0 + w, S);
      g.fill();
    }
  }
  // Spread colour under the cut-out so mipmaps never pick up a dark fringe.
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] < 8) img.data[i] = img.data[i + 1] = img.data[i + 2] = 150;
    if (img.data[i + 3] < 8) img.data[i + 3] = 0;
  }
  const t = new THREE.DataTexture(new Uint8Array(img.data.buffer), S, S, THREE.RGBAFormat) as unknown as THREE.CanvasTexture;
  t.flipY = true;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  plants.set(kind, t);
  return t;
}
