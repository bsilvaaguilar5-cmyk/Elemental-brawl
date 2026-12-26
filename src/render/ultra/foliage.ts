import * as THREE from 'three';
import { plantTexture } from './textures';
import { patchMaterial, SHADING_GLSL } from './surfaces';
import { NOISE_GLSL, SKY_GLSL } from './noise.glsl';
import { TERRAIN_SPAN } from './terrain';
import type { EnvUniforms } from './env';
import type { LeafKind, UltraLook } from './look';

// ============================================================================
// Alpha-cut plants. Crowns are shells of leaf cards with outward normals, so
// they light like a rounded tree; grass and forests are instanced, one draw
// call each. Wind bends everything in the vertex shader and sunlight passes
// through the leaves.
// ============================================================================

const TAU = Math.PI * 2;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

/** Cards with position, normal, uv and `aShade` (0 deep inside, 1 at the tips). */
class Cards {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private shade: number[] = [];
  private idx: number[] = [];

  add(center: THREE.Vector3, right: THREE.Vector3, up: THREE.Vector3, normal: THREE.Vector3, shade: number, tipShade = shade): void {
    const o = this.pos.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      this.pos.push(center.x + right.x * u + up.x * v, center.y + right.y * u + up.y * v, center.z + right.z * u + up.z * v);
      this.nor.push(normal.x, normal.y, normal.z);
      this.uv.push(u * 0.5 + 0.5, v * 0.5 + 0.5);
      this.shade.push(v < 0 ? shade : tipShade);
    }
    this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aShade', new THREE.Float32BufferAttribute(this.shade, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** A round broadleaf crown of radius ~1 made of `n` leaf cards in a few overlapping lobes. */
export function broadleafCrown(n: number, card: number): THREE.BufferGeometry {
  const cards = new Cards();
  const lobes = [
    { c: new THREE.Vector3(0, 0, 0), r: 0.78 },
    { c: new THREE.Vector3(0.42, -0.18, 0.24), r: 0.5 },
    { c: new THREE.Vector3(-0.44, -0.06, -0.18), r: 0.5 },
    { c: new THREE.Vector3(-0.06, 0.4, 0.12), r: 0.52 },
    { c: new THREE.Vector3(0.12, -0.12, -0.46), r: 0.46 },
  ];
  const d = new THREE.Vector3();
  const p = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const nn = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const L = lobes[i % lobes.length];
    d.set(rnd(-1, 1), rnd(-0.75, 1), rnd(-1, 1)).normalize();
    const depth = Math.pow(Math.random(), 0.45);
    p.copy(L.c).addScaledVector(d, L.r * (0.5 + 0.5 * depth));
    // Face mostly outward, tilted at random so the edge of the crown is ragged.
    nn.copy(d).add(a.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(0.75)).normalize();
    a.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).cross(nn).normalize();
    b.crossVectors(nn, a);
    const s = card * rnd(0.75, 1.15);
    const out = p.clone().setY(p.y + 0.15).normalize();
    cards.add(p, a.multiplyScalar(s), b.multiplyScalar(s), out, 0.25 + 0.75 * depth * (0.6 + 0.4 * out.y));
  }
  return cards.build();
}

/** A fir of height 1 and base radius ~0.42: drooping boughs in tightening rings. */
export function needleCrown(rings: number, boughs: number): THREE.BufferGeometry {
  const cards = new Cards();
  const right = new THREE.Vector3();
  const out = new THREE.Vector3();
  const nn = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < rings; i++) {
    const k = i / (rings - 1);
    const r = 0.42 * (1 - k * 0.93);
    const count = Math.max(3, Math.round(boughs * (1 - k * 0.45)));
    for (let j = 0; j < count; j++) {
      const a = (j / count) * TAU + i * 0.9 + rnd(-0.2, 0.2);
      out.set(Math.cos(a), -0.42 - (1 - k) * 0.2, Math.sin(a)).normalize();
      right.set(-Math.sin(a), rnd(-0.25, 0.25), Math.cos(a)).normalize();
      c.set(Math.cos(a) * r * 0.5, 0.07 + k * 0.88, Math.sin(a) * r * 0.5);
      nn.set(Math.cos(a) * 0.7, 0.72, Math.sin(a) * 0.7).normalize();
      cards.add(c, right.clone().multiplyScalar(r * 0.62), out.clone().multiplyScalar(r * 0.62), nn, 0.3 + k * 0.2, 0.85 + k * 0.15);
    }
  }
  return cards.build();
}

/** Three crossed cards of grass, 1 m tall. */
function tuft(): THREE.BufferGeometry {
  const cards = new Cards();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    cards.add(new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62), new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0, 1, 0), 0, 1);
  }
  return cards.build();
}

const WIND_GLSL = /* glsl */ `
  uniform float uTime;
  uniform float uWind;
  vec3 ebWind(vec3 w, float k) {
    float gust = sin(uTime * 0.9 + w.x * 0.13 + w.z * 0.09) * 0.6 + sin(uTime * 2.3 + w.x * 0.5 - w.z * 0.4) * 0.28 + sin(uTime * 6.1 + w.x * 2.1 + w.y * 1.7) * 0.12;
    return vec3(gust, -abs(gust) * 0.22, gust * 0.6) * uWind * k;
  }
`;

interface LeafOpts {
  map: THREE.Texture;
  tip: number;
  through: number;
  wind: number;
  glow: number;
  /** Bend grows with height (grass) or evenly over the crown. */
  rooted: boolean;
}

/** Lit, alpha-cut plant material: receives the arena's shadows and ability lights. */
function leafMaterial(env: EnvUniforms, o: LeafOpts): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({ map: o.map, alphaTest: 0.42, side: THREE.DoubleSide, alphaToCoverage: true });
  const uniforms = {
    uTime: env.uTime,
    uWind: { value: o.wind },
    uTip: { value: new THREE.Color(o.tip) },
    uThrough: { value: o.through },
    uTipGlow: { value: o.glow },
  };
  patchMaterial(mat, `ultra-leaf-${o.rooted ? 'root' : 'crown'}`, (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = `attribute float aShade;\nvarying float vShade;\n${WIND_GLSL}\n${sh.vertexShader}`.replace(
      '#include <project_vertex>',
      `vShade = aShade;
      vec4 mvPosition = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      vec4 ebW = modelMatrix * mvPosition;
      ebW.xyz += ebWind(ebW.xyz, ${o.rooted ? 'position.y * position.y' : '0.5 + 0.5 * aShade'});
      mvPosition = viewMatrix * ebW;
      gl_Position = projectionMatrix * mvPosition;`,
    );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_toon_pars_fragment>', `${SHADING_GLSL}\nvarying float vShade;\nuniform vec3 uTip;\nuniform float uThrough;\nuniform float uTipGlow;`)
      // Cards are lit by the crown's shape, whichever side faces the camera.
      .replace('#include <normal_fragment_maps>', `
        normal *= faceDirection;
        diffuseColor.rgb = mix(diffuseColor.rgb, uTip * dot(diffuseColor.rgb, vec3(1.2)) + uTip * 0.12, vShade * vShade * 0.42);
        diffuseColor.rgb *= 0.38 + 0.72 * vShade;
        ebThrough = diffuseColor.rgb * uThrough * (0.35 + 0.65 * vShade);
        ebSpec = 0.05;
        totalEmissiveRadiance += uTip * uTipGlow * pow(max(vShade, 0.0), 5.0);
      `);
  });
  return mat;
}

/** Crown mesh for a planter: replaces the low-poly blobs while Ultra is on. */
export class PlanterCrowns {
  private readonly geo: THREE.BufferGeometry;
  private readonly mats: THREE.MeshToonMaterial[];
  private readonly added: { parent: THREE.Object3D; mesh: THREE.Mesh; old: THREE.Object3D }[] = [];

  constructor(scene: THREE.Scene, look: UltraLook, env: EnvUniforms) {
    const F = look.foliage;
    const needle = F.leaf === 'needle';
    this.geo = needle ? needleCrown(13, 9) : broadleafCrown(230, 0.3);
    this.mats = F.crown.map((c) => {
      const m = leafMaterial(env, { map: plantTexture(F.leaf), tip: F.crownTip, through: F.through, wind: 0.05, glow: F.tipGlow * 0.25, rooted: false });
      m.color.set(c).multiplyScalar(1.25);
      return m;
    });
    const crowns: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (o.name === 'crown') crowns.push(o);
    });
    crowns.forEach((old, i) => {
      old.visible = false;
      // Trees on floating islands come with their own list of spots.
      const spots = old.userData.spots as [number, number, number, number][] | undefined;
      if (spots) {
        spots.forEach(([x, y, z, r], k) => {
          const mesh = new THREE.Mesh(this.geo, this.mats[(i + k) % this.mats.length]);
          mesh.position.set(x, y, z);
          mesh.scale.setScalar(r);
          mesh.rotation.y = i + k * 2.1;
          old.parent!.add(mesh);
          this.added.push({ parent: old.parent!, mesh, old });
        });
        return;
      }
      const mesh = new THREE.Mesh(this.geo, this.mats[i % this.mats.length]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (needle) {
        mesh.scale.set(2.9, 3.3, 2.9);
        mesh.position.y = 0.95;
      } else {
        mesh.scale.setScalar(1.28);
        mesh.position.set(0.05, 2.95, 0);
      }
      mesh.rotation.y = i * 1.7;
      old.parent!.add(mesh);
      this.added.push({ parent: old.parent!, mesh, old });
    });
  }

  dispose(): void {
    for (const a of this.added) {
      a.parent.remove(a.mesh);
      a.old.visible = true;
    }
    this.geo.dispose();
    for (const m of this.mats) m.dispose();
  }
}

/** Instanced grass creeping in from the rim, clear of the fighting space. */
export class Grass {
  readonly mesh: THREE.InstancedMesh;

  constructor(look: UltraLook, env: EnvUniforms, arenaRadius: number, inner: number) {
    const F = look.foliage;
    const mat = leafMaterial(env, { map: plantTexture('grass'), tip: F.grassTip, through: F.through * 0.7, wind: 0.13, glow: F.tipGlow, rooted: true });
    const mesh = new THREE.InstancedMesh(tuft(), mat, F.grassCount);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const a = new THREE.Color(F.grass[0]);
    const b = new THREE.Color(F.grass[1]);
    const c = new THREE.Color();
    // Clumps, denser toward the rim.
    const clumps = Array.from({ length: Math.ceil(F.grassCount / 26) }, () => {
      const r = arenaRadius - 0.5 - Math.pow(Math.random(), 1.7) * (arenaRadius - inner);
      return { a: rnd(0, TAU), r, spread: rnd(0.35, 1.3) };
    });
    for (let i = 0; i < F.grassCount; i++) {
      const k = clumps[i % clumps.length];
      const x = Math.cos(k.a) * k.r + rnd(-1, 1) * k.spread;
      const z = Math.sin(k.a) * k.r + rnd(-1, 1) * k.spread;
      const r = Math.hypot(x, z);
      const fit = r > arenaRadius - 0.25 ? (arenaRadius - 0.25) / r : 1;
      const edge = THREE.MathUtils.clamp((r - inner) / (arenaRadius - inner), 0, 1);
      const h = F.grassHeight * rnd(0.55, 1.15) * (0.6 + 0.55 * edge);
      p.set(x * fit, -0.02, z * fit);
      q.setFromAxisAngle(up, rnd(0, TAU));
      s.set(h * 1.5, h, h * 1.5);
      mesh.setMatrixAt(i, m.compose(p, q, s));
      mesh.setColorAt(i, c.copy(a).lerp(b, Math.random()).multiplyScalar(rnd(1.0, 1.45)));
    }
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.name = 'ultra-grass';
    this.mesh = mesh;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

// ---------------------------------------------------------------------------
// Forests: thousands of trees that find the ground themselves, by reading the
// terrain's height and slope maps in the vertex shader.
// ---------------------------------------------------------------------------
const FOREST_VERT = /* glsl */ `
  attribute float aShade;
  attribute vec4 aTree;  // x, z, scale, yaw
  attribute vec3 aTint;
  uniform sampler2D tHeight;
  uniform sampler2D tShade;
  uniform vec4 uGrow;    // lowest ground, highest ground, steepest normal.y, squash
  uniform float uFixed;  // canopy mode: y comes from uGrow.x
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vW;
  varying vec3 vTint;
  varying float vShade;
  varying vec2 vLight;
  ${WIND_GLSL}
  void main() {
    vUv = uv;
    vShade = aShade;
    vTint = aTint;
    vec2 map = aTree.xy / ${TERRAIN_SPAN}.0 + 0.5;
    float ground = texture2D(tHeight, map).r;
    vec4 sh = textureLod(tShade, map, 1.0);
    vec2 nxz = sh.xy * 2.0 - 1.0;
    float ny = sqrt(max(1.0 - dot(nxz, nxz), 0.0));
    float size = aTree.z * smoothstep(uGrow.z - 0.06, uGrow.z + 0.06, ny) * step(uGrow.x, ground) * smoothstep(uGrow.y, uGrow.y - 14.0, ground);
    vLight = sh.zw;
    if (uFixed > 0.5) { size = aTree.z; ground = uGrow.x + aTree.z * (fract(aTree.w * 7.31) - 0.5) * 0.9; vLight = vec2(1.0); }
    float c = cos(aTree.w);
    float s = sin(aTree.w);
    mat2 rot = mat2(c, s, -s, c);
    vec3 p = position;
    p.xz = rot * p.xz;
    vN = normal;
    vN.xz = rot * vN.xz;
    vec3 w = vec3(aTree.x, ground, aTree.y) + p * size * vec3(1.0, uGrow.w, 1.0);
    w += ebWind(w, aShade * size * 0.12);
    vW = w;
    gl_Position = size < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0);
  }
`;
const FOREST_FRAG = /* glsl */ `
  uniform sampler2D map;
  uniform vec3 uTip;
  uniform float uThrough;
  uniform float uHaze;
  uniform vec3 uHemiSky;
  uniform vec3 uHemiGround;
  uniform vec3 uSunLight;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vW;
  varying vec3 vTint;
  varying float vShade;
  varying vec2 vLight;
  ${SKY_GLSL}
  void main() {
    vec4 t = texture2D(map, vUv);
    float a = smoothstep(0.38, 0.38 + max(fwidth(t.a), 0.02), t.a);
    if (a < 0.02) discard;
    vec3 n = normalize(vN);
    vec3 v = normalize(vW - cameraPosition);
    vec3 col = vTint * t.rgb * 1.25;
    col = mix(col, uTip * (0.3 + dot(col, vec3(0.8))), vShade * vShade * 0.4) * (0.3 + 0.8 * vShade);
    float ndl = dot(n, uSunDir);
    float back = pow(max(dot(v, uSunDir), 0.0), 4.0);
    float sun = smoothstep(0.1, 0.9, vLight.x);
    vec3 light = uSunLight * sun * (max(ndl * 0.75 + 0.25, 0.0) + uThrough * (back * 1.1 + max(-ndl, 0.0) * 0.3) * vShade);
    light += mix(uHemiGround, uHemiSky, n.y * 0.5 + 0.5) * vLight.y;
    col *= light * 0.3183;
    float dist = distance(cameraPosition, vW);
    float haze = 1.0 - exp(-pow(dist / uHaze, 1.35) * (1.0 + 1.1 * smoothstep(0.0, -60.0, vW.y)));
    col = mix(col, ebSky(vec3(v.x, max(v.y * 0.6, 0.015), v.z)), clamp(haze, 0.0, 0.96));
    gl_FragColor = vec4(col, a);
  }
`;

export interface ForestPlan {
  leaf: LeafKind;
  count: number;
  scale: number;
  tints: [number, number];
  /** Ring the trees are scattered over. */
  r0: number;
  r1: number;
  /** Lowest and highest ground trees take, and the steepest slope (normal.y). */
  low: number;
  high: number;
  slope: number;
  squash: number;
  /** A fixed-height canopy instead of standing on the terrain. */
  canopy?: boolean;
}

export class Forest {
  readonly mesh: THREE.Mesh;

  constructor(look: UltraLook, env: EnvUniforms, height: THREE.Texture, shade: THREE.Texture, plan: ForestPlan) {
    const src = plan.leaf === 'needle' ? needleCrown(8, 6) : broadleafCrown(plan.canopy ? 90 : 46, plan.canopy ? 0.34 : 0.42);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = src.index;
    for (const k of ['position', 'normal', 'uv', 'aShade']) geo.setAttribute(k, src.getAttribute(k));
    const tree = new Float32Array(plan.count * 4);
    const tint = new Float32Array(plan.count * 3);
    const a = new THREE.Color(plan.tints[0]);
    const b = new THREE.Color(plan.tints[1]);
    const c = new THREE.Color();
    for (let i = 0; i < plan.count; i++) {
      const ang = rnd(0, TAU);
      const r = Math.sqrt(rnd(plan.r0 * plan.r0, plan.r1 * plan.r1));
      tree.set([Math.cos(ang) * r, Math.sin(ang) * r, plan.scale * rnd(0.65, 1.35), rnd(0, TAU)], i * 4);
      c.copy(a).lerp(b, Math.random()).multiplyScalar(rnd(0.8, 1.25));
      tint.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('aTree', new THREE.InstancedBufferAttribute(tree, 4));
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
    geo.instanceCount = plan.count;
    const mat = new THREE.ShaderMaterial({
      vertexShader: FOREST_VERT,
      fragmentShader: FOREST_FRAG,
      side: THREE.DoubleSide,
      alphaToCoverage: true,
      uniforms: {
        ...env,
        map: { value: plantTexture(plan.leaf) },
        tHeight: { value: height },
        tShade: { value: shade },
        uGrow: { value: new THREE.Vector4(plan.low, plan.high, plan.slope, plan.squash) },
        uFixed: { value: plan.canopy ? 1 : 0 },
        uWind: { value: 0.4 },
        uTip: { value: new THREE.Color(look.foliage.crownTip) },
        uThrough: { value: look.foliage.through },
        uHaze: { value: look.terrain.haze },
      },
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'ultra-forest';
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// ---------------------------------------------------------------------------
// Cloud sea: smooth puffs displaced by 3D noise, lit through their edges.
// ---------------------------------------------------------------------------
const CLOUD_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vN;
  varying vec3 vW;
  varying float vLump;
  ${NOISE_GLSL}
  float lump(vec3 p, vec3 seed) {
    return ebNoise3(p * 1.7 + seed) * 0.62 + ebNoise3(p * 3.9 + seed * 1.3 + uTime * 0.02) * 0.28 + ebNoise3(p * 8.5 + seed) * 0.10;
  }
  void main() {
    vec3 seed = instanceMatrix[3].xyz * 0.37;
    vec3 n = normalize(position);
    vec3 t = normalize(cross(n, abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)));
    vec3 b = cross(n, t);
    float e = 0.09;
    float d = lump(n, seed);
    float da = lump(normalize(n + t * e), seed);
    float db = lump(normalize(n + b * e), seed);
    vec3 bent = normalize(n - (t * (da - d) + b * (db - d)) / e * 0.75);
    vec4 w = modelMatrix * instanceMatrix * vec4(n * (0.62 + d * 0.72), 1.0);
    vLump = d;
    vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * bent);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const CLOUD_FRAG = /* glsl */ `
  uniform vec3 uLit;
  uniform vec3 uShade;
  uniform vec3 uRim;
  uniform float uHaze;
  uniform float uFlash;
  varying vec3 vN;
  varying vec3 vW;
  varying float vLump;
  ${NOISE_GLSL}
  ${SKY_GLSL}
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(vW - cameraPosition);
    float facing = max(dot(n, -v), 0.0);
    float erode = ebNoise3(vW * 0.55) * 0.6 + ebNoise3(vW * 1.4) * 0.4;
    float a = smoothstep(0.02, 0.36, facing + (erode - 0.5) * 0.16);
    if (a < 0.03) discard;
    float ndl = dot(n, uSunDir) * 0.5 + 0.5;
    vec3 col = mix(uShade, uLit, smoothstep(0.2, 0.95, ndl * 0.75 + n.y * 0.2 + vLump * 0.3));
    col *= 0.72 + 0.45 * vLump;
    // Thin edges toward the sun light up from behind.
    float back = pow(max(dot(v, uSunDir), 0.0), 5.0);
    col += uRim * back * (1.0 - facing) * 0.9;
    col += vec3(0.7, 0.8, 1.0) * uFlash * 0.5 * vLump;
    float dist = distance(cameraPosition, vW);
    float haze = 1.0 - exp(-pow(dist / uHaze, 1.2));
    col = mix(col, ebSky(vec3(v.x, max(v.y, 0.01), v.z)), clamp(haze, 0.0, 0.95));
    gl_FragColor = vec4(col, a);
  }
`;

export class CloudSea {
  readonly mesh: THREE.InstancedMesh;

  constructor(look: UltraLook, env: EnvUniforms, count: number) {
    const mat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      alphaToCoverage: true,
      uniforms: { ...env, uLit: { value: new THREE.Color(look.clouds.lit) }, uShade: { value: new THREE.Color(look.clouds.shade) }, uRim: { value: new THREE.Color(look.clouds.rim) }, uHaze: { value: look.terrain.haze * 0.9 } },
    });
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 8), mat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    let i = 0;
    while (i < count) {
      const a = rnd(0, TAU);
      const far = Math.random() < 0.4;
      const r = far ? rnd(140, 290) : rnd(36, 140);
      const y = far ? rnd(-34, -12) : rnd(-36, -20);
      const big = far ? rnd(13, 24) : rnd(7, 14);
      for (let k = Math.floor(rnd(3, 7)); k > 0 && i < count; k--, i++) {
        p.set(Math.cos(a) * r + rnd(-1.5, 1.5) * big, y + rnd(-0.2, 0.35) * big, Math.sin(a) * r + rnd(-1.5, 1.5) * big);
        const c = big * rnd(0.6, 1.2);
        q.setFromEuler(e.set(0, rnd(0, TAU), 0));
        s.set(c * rnd(1.3, 1.9), c * rnd(0.55, 0.8), c * rnd(1.2, 1.7));
        mesh.setMatrixAt(i, m.compose(p, q, s));
      }
    }
    mesh.frustumCulled = false;
    mesh.name = 'ultra-clouds';
    this.mesh = mesh;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
