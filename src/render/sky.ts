import * as THREE from 'three';
import { toonMaterial, merge, cone, ico, cyl, dodeca, box, SHARED, glowMaterial } from './toon';
import type { StageDef } from '../world/stages';
import { rand, TAU } from '../core/math';
import { NOISE_GLSL } from './ultra/noise.glsl';
import type { VolcanoSpot } from './ultra/terrain';


const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * p;
    gl_Position.z = gl_Position.w; // keep at far plane
  }
`;
const SKY_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 sunDir;
  uniform vec3 top;
  uniform vec3 mid;
  uniform vec3 horizon;
  uniform vec3 below;
  uniform vec3 sunColor;
  uniform float uDetail; // 1 on Ultra: drifting clouds, stars and a smooth gradient
  uniform float uNight;
  uniform float uCover;
  uniform float uTime;
  ${NOISE_GLSL}
  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    vec3 col;
    if (y > 0.0) {
      float t1 = smoothstep(0.0, 0.18, y);
      float t2 = smoothstep(0.12, 0.75, y);
      col = mix(horizon, mid, t1);
      col = mix(col, top, t2);
    } else {
      col = mix(horizon, below, smoothstep(0.0, 0.25, -y));
    }
    float s = max(dot(d, sunDir), 0.0);
    col += sunColor * (pow(s, 600.0) * 1.6 + pow(s, 40.0) * 0.4 + pow(s, 6.0) * 0.16);
    if (uDetail > 0.5) {
      if (y > 0.02) {
        if (uNight > 0.0) {
          vec3 q = d * 190.0;
          vec3 id = floor(q);
          float star = step(0.9965, ebHash3(id)) * smoothstep(0.42, 0.05, length(fract(q) - 0.5));
          col += vec3(0.8, 0.9, 1.0) * star * uNight * smoothstep(0.08, 0.4, y) * (0.6 + 0.4 * sin(uTime * 2.0 + ebHash3(id + 3.0) * 40.0)) * 1.6;
        }
        // Two sheets of high cloud on a flat ceiling, lit from the sun's side.
        vec2 c = d.xz / (y + 0.16);
        float n = ebFbm(c * 1.25 + vec2(uTime * 0.006, 0.0) + ebFbm(c * 0.7) * 1.1);
        float n2 = ebFbm((c - sunDir.xz * 0.10) * 1.25 + vec2(uTime * 0.006, 0.0) + ebFbm(c * 0.7) * 1.1);
        float cover = smoothstep(uCover, uCover + 0.26, n) * smoothstep(0.02, 0.16, y);
        float lit = clamp(0.5 + (n - n2) * 4.0, 0.0, 1.0);
        vec3 cloud = mix(mix(top, mid, 0.6) * 0.8, mix(horizon, sunColor, 0.45), lit * (0.45 + 0.55 * pow(s, 2.0)) + pow(s, 8.0) * 0.4);
        col = mix(col, cloud, cover * 0.72);
      }
    } else {
      // subtle banding for a stylized look
      col = floor(col * 28.0) / 28.0;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface SkyHandle {
  update(dt: number): void;
  /** Storm Spire: brightness of the current lightning flash (0..1). */
  flash: number;
  /** Live sky colours, plus the switch for the detailed Ultra sky. */
  uniforms: SkyUniforms;
  /** Simple scenery that Ultra swaps for its own terrain, clouds and seas. */
  standIns: THREE.Object3D[];
  /** Where the volcanoes stand (Ember Caldera). */
  volcanoes: VolcanoSpot[];
  /** Waterfalls (Verdant Ruins): foot position and the way they face. */
  falls: { x: number; z: number; yaw: number }[];
}

type ColorUniform = { value: THREE.Color };
export interface SkyUniforms {
  [name: string]: THREE.IUniform;
  top: ColorUniform;
  mid: ColorUniform;
  uDetail: { value: number };
}

/** Star brightness and cloud cover (higher = clearer) of the detailed sky. */
const SKY_DETAIL: Record<StageDef['id'], [number, number]> = {
  plaza: [0.25, 0.44],
  caldera: [0.3, 0.42],
  frostfall: [1, 0.52],
  stormspire: [0, 0.3],
  verdant: [0, 0.46],
  throne: [1, 0.5],
};

/** Sky dome, the sea below the arena and distant scenery for a stage. */
export function buildSky(scene: THREE.Scene, cloudCount: number, stage: StageDef): SkyHandle {
  const S = stage.sky;
  const uniforms: SkyUniforms = {
    uDetail: { value: 0 },
    uNight: { value: SKY_DETAIL[stage.id][0] },
    uCover: { value: SKY_DETAIL[stage.id][1] },
    uTime: { value: 0 },
    sunDir: { value: S.sunDir.clone() },
    top: { value: new THREE.Color(S.top) },
    mid: { value: new THREE.Color(S.mid) },
    horizon: { value: new THREE.Color(S.horizon) },
    below: { value: new THREE.Color(S.below) },
    sunColor: { value: new THREE.Color(S.sun) },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(500, 32, 20),
    new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, uniforms }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  const updaters: ((dt: number, t: number) => void)[] = [];
  const handle: SkyHandle = { flash: 0, update: () => undefined, uniforms, standIns: [], volcanoes: [], falls: [] };
  if (stage.sea === 'lava') updaters.push(lavaSea(scene, handle));
  else updaters.push(puffSea(scene, cloudCount, stage, handle));
  switch (stage.id) {
    case 'plaza':
      updaters.push(floatingIslands(scene));
      break;
    case 'caldera':
      updaters.push(volcanoes(scene, handle));
      break;
    case 'frostfall':
      updaters.push(icePeaks(scene, handle), aurora(scene));
      break;
    case 'stormspire':
      updaters.push(stormSpires(scene, handle, uniforms));
      break;
    case 'verdant':
      updaters.push(jungle(scene, handle));
      break;
    case 'throne':
      updaters.push(eclipse(scene, stage), shards(scene));
      break;
  }
  let t = 0;
  handle.update = (dt: number) => {
    t += dt;
    uniforms.uTime.value = t;
    for (const u of updaters) u(dt, t);
  };
  return handle;
}

/** Instanced low-poly puffs: the cloud sea (or ice field, storm clouds, canopy). */
function puffSea(scene: THREE.Scene, cloudCount: number, stage: StageDef, handle: SkyHandle): (dt: number) => void {
  const canopy = stage.sea === 'canopy';
  const ice = stage.sea === 'icefield';
  const geo = canopy ? new THREE.IcosahedronGeometry(1, 1) : new THREE.IcosahedronGeometry(1, 0);
  const clouds = new THREE.InstancedMesh(geo, toonMaterial(0xffffff), cloudCount);
  clouds.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cloudCount * 3), 3);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  const tints = stage.cloudTints;
  let i = 0;
  while (i < cloudCount) {
    const a = Math.random() * TAU;
    const far = Math.random() < 0.35;
    const r = far ? rand(160, 300) : rand(26, 150);
    const cy = (far ? rand(-30, 0) : rand(-34, -16)) - (canopy ? 8 : 0) - (ice ? 10 : 0);
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const puffs = 4 + Math.floor(Math.random() * 6);
    const big = far ? rand(9, 16) : rand(4, 9);
    for (let k = 0; k < puffs && i < cloudCount; k++, i++) {
      p.set(cx + rand(-1.6, 1.6) * big, cy + rand(-0.3, 0.6) * big * 0.5, cz + rand(-1.6, 1.6) * big);
      const sc = big * rand(0.6, 1.2);
      // Ice floes are flat slabs; the canopy is round; clouds are squashed puffs.
      if (ice) s.set(sc * rand(1.4, 2), sc * rand(0.12, 0.2), sc * rand(1.4, 2));
      else if (canopy) s.set(sc * rand(0.9, 1.2), sc * rand(0.7, 0.95), sc * rand(0.9, 1.2));
      else s.set(sc * rand(1.1, 1.6), sc * rand(0.55, 0.8), sc * rand(1.1, 1.5));
      e.set(ice ? 0 : rand(0, 0.3), rand(0, TAU), ice ? 0 : rand(0, 0.3));
      q.setFromEuler(e);
      m.compose(p, q, s);
      clouds.setMatrixAt(i, m);
      c.setHex(tints[Math.floor(Math.random() * tints.length)]);
      clouds.setColorAt(i, c);
    }
  }
  clouds.frustumCulled = false;
  const group = new THREE.Group();
  group.add(clouds);
  // Ultra keeps the ice floes (its water runs between them).
  if (!ice) handle.standIns.push(group);
  scene.add(group);
  const spin = ice || canopy ? 0 : stage.sea === 'storm' ? 0.012 : 0.004;
  return (dt) => {
    group.rotation.y += dt * spin;
  };
}

const LAVA_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  void main() {
    vec2 p = vUv * 60.0;
    float n = noise(p + vec2(uTime * 0.15, uTime * 0.08)) * 0.6 + noise(p * 2.3 - uTime * 0.2) * 0.4;
    float crust = smoothstep(0.42, 0.62, n);
    vec3 hot = vec3(2.2, 0.75, 0.12);
    vec3 cool = vec3(0.18, 0.05, 0.04);
    vec3 col = mix(hot, cool, crust);
    col = floor(col * 10.0) / 10.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Ember Caldera: a flowing lava sea far below. */
function lavaSea(scene: THREE.Scene, handle: SkyHandle): (dt: number) => void {
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: LAVA_FRAG,
    uniforms: { uTime: { value: 0 } },
    toneMapped: false,
  });
  const sea = new THREE.Mesh(new THREE.CircleGeometry(420, 48), mat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -34;
  scene.add(sea);
  handle.standIns.push(sea);
  return (dt) => {
    mat.uniforms.uTime.value += dt;
  };
}

/** Sky Plaza: distant floating islands that bob gently. */
function floatingIslands(scene: THREE.Scene): (dt: number, t: number) => void {
  const islands = new THREE.Group();
  const meshes: { mesh: THREE.Object3D; base: number; phase: number }[] = [];
  for (let k = 0; k < 7; k++) {
    const parts: THREE.BufferGeometry[] = [];
    const R = rand(3, 7);
    parts.push(cyl(R, R * 0.92, 0.8, 9, 0x6aa04a, { y: 0 }));
    parts.push(cone(R * 0.95, R * 2.2, 8, 0x7a6658, { y: -R * 1.1 - 0.4, rx: Math.PI }));
    for (let j = 0; j < 3; j++) parts.push(dodeca(R * rand(0.25, 0.45), 0x8a7464, { x: rand(-R, R) * 0.5, y: -R * rand(0.6, 1.2), z: rand(-R, R) * 0.5 }));
    const trees = Math.floor(rand(1, 4));
    const leaves: THREE.BufferGeometry[] = [];
    const spots: [number, number, number, number][] = [];
    for (let j = 0; j < trees; j++) {
      const tx = rand(-R, R) * 0.5;
      const tz = rand(-R, R) * 0.5;
      parts.push(cyl(0.18, 0.25, 1.6, 5, 0x6b4a30, { x: tx, y: 1.2, z: tz }));
      const size = rand(0.9, 1.4);
      leaves.push(ico(size, j % 2 ? 0xe0883a : 0x8cc04a, { x: tx, y: 2.6, z: tz }));
      spots.push([tx, 2.7, tz, size * 1.25]);
    }
    const mesh = outlined(merge(parts, true));
    mesh.add(leafy(merge(leaves, true), spots));
    const a = rand(0, TAU);
    const r = rand(70, 140);
    const base = rand(-8, 14);
    mesh.position.set(Math.cos(a) * r, base, Math.sin(a) * r);
    mesh.rotation.y = rand(0, TAU);
    islands.add(mesh);
    meshes.push({ mesh, base, phase: rand(0, TAU) });
  }
  scene.add(islands);
  return (_dt, t) => {
    for (const im of meshes) im.mesh.position.y = im.base + Math.sin(t * 0.4 + im.phase) * 0.8;
  };
}

/** Low-poly tree crowns, tagged so Ultra can swap in alpha-cut foliage at each spot (x, y, z, radius). */
function leafy(geo: THREE.BufferGeometry, spots: [number, number, number, number][]): THREE.Mesh {
  const mesh = outlined(geo);
  mesh.name = 'crown';
  mesh.userData.spots = spots;
  return mesh;
}

function outlined(geo: THREE.BufferGeometry): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, SHARED.toonVC);
  mesh.add(new THREE.Mesh(geo, SHARED.outline));
  return mesh;
}

/** Ember Caldera: smoking volcano cones with glowing craters ring the horizon. */
function volcanoes(scene: THREE.Scene, handle: SkyHandle): (dt: number) => void {
  const rock: THREE.BufferGeometry[] = [];
  const hot: THREE.BufferGeometry[] = [];
  const smoke: { mesh: THREE.Mesh; base: THREE.Vector3; phase: number }[] = [];
  const smokeMat = toonMaterial(0x2a2024);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * TAU + rand(-0.2, 0.2);
    const r = rand(130, 240);
    const h = rand(40, 90);
    const R = h * rand(0.7, 1.0);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    handle.volcanoes.push({ x, z, h, r: R });
    rock.push(cone(R, h, 9, k % 2 ? 0x2a2026 : 0x3a2a2e, { x, y: -30 + h / 2, z }));
    rock.push(cone(R * 0.6, h * 0.5, 7, 0x1e161a, { x: x + rand(-8, 8), y: -30 + h * 0.25, z: z + rand(-8, 8) }));
    hot.push(cyl(R * 0.16, R * 0.2, 1.5, 9, 0xff7a2a, { x, y: -30 + h - 1.5, z }));
    // Lava rivulets down the side.
    for (let j = 0; j < 3; j++) {
      const b = rand(0, TAU);
      hot.push(box(0.9, h * 0.5, 0.6, 0xff5a1c, { x: x + Math.cos(b) * R * 0.3, y: -30 + h * 0.7, z: z + Math.sin(b) * R * 0.3, ry: -b, rz: Math.cos(b) * 0.5, rx: Math.sin(b) * 0.5 }));
    }
    for (let j = 0; j < 4; j++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(4, 8), 0), smokeMat);
      const base = new THREE.Vector3(x, -30 + h + 4 + j * 9, z);
      m.position.copy(base);
      scene.add(m);
      handle.standIns.push(m);
      smoke.push({ mesh: m, base, phase: rand(0, TAU) });
    }
  }
  const cones = outlined(merge(rock, true));
  const glow = glowMaterial(true);
  glow.color.setScalar(1.8);
  const lava = new THREE.Mesh(merge(hot, true), glow);
  scene.add(cones, lava);
  handle.standIns.push(cones, lava);
  // Basalt shards floating near the arena.
  const shards: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 14; k++) {
    const a = rand(0, TAU);
    const r = rand(40, 90);
    shards.push(dodeca(rand(1.5, 4), 0x2e2428, { x: Math.cos(a) * r, y: rand(-20, 6), z: Math.sin(a) * r }));
  }
  scene.add(outlined(merge(shards, true)));
  let t = 0;
  return (dt) => {
    t += dt;
    for (const s of smoke) {
      s.mesh.position.set(s.base.x + Math.sin(t * 0.2 + s.phase) * 3, s.base.y + Math.sin(t * 0.3 + s.phase) * 1.5, s.base.z);
      s.mesh.rotation.y += dt * 0.1;
    }
  };
}

/** Frostfall Lake: jagged ice peaks around the lake. */
function icePeaks(scene: THREE.Scene, handle: SkyHandle): (dt: number) => void {
  const parts: THREE.BufferGeometry[] = [];
  const bergs: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU + rand(-0.15, 0.15);
    const r = rand(120, 230);
    const h = rand(30, 80);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    parts.push(cone(h * 0.5, h, 6, k % 2 ? 0x8ab0d8 : 0x6a90c0, { x, y: -40 + h / 2, z, ry: rand(0, 3) }));
    parts.push(cone(h * 0.22, h * 0.36, 6, 0xf4fbff, { x, y: -40 + h - h * 0.17, z, ry: rand(0, 3) }));
    parts.push(cone(h * 0.3, h * 0.6, 5, 0x9ac0e4, { x: x + rand(-14, 14), y: -40 + h * 0.3, z: z + rand(-14, 14) }));
  }
  // Floating icebergs closer in.
  for (let k = 0; k < 12; k++) {
    const a = rand(0, TAU);
    const r = rand(45, 100);
    const s = rand(2, 5);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = rand(-30, -18);
    bergs.push(cyl(s * 1.6, s * 1.2, s * 0.8, 6, 0xe8f6ff, { x, y, z }));
    bergs.push(cone(s * 1.2, s * 3, 6, 0xbfe0f8, { x, y: y - s * 1.8, z, rx: Math.PI }));
  }
  const peaks = outlined(merge(parts, true));
  scene.add(peaks, outlined(merge(bergs, true)));
  handle.standIns.push(peaks);
  return () => undefined;
}

const AURORA_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform vec3 uA;
  uniform vec3 uB;
  void main() {
    float wave = sin(vUv.x * 9.0 + uTime * 0.6) * 0.5 + 0.5;
    float band = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
    float stripes = 0.6 + 0.4 * sin(vUv.x * 60.0 + uTime * 1.3 + wave * 3.0);
    vec3 col = mix(uA, uB, vUv.y + wave * 0.2);
    gl_FragColor = vec4(col * band * stripes * 0.9, 1.0);
  }
`;

/** Frostfall Lake: slow aurora curtains across the night sky. */
function aurora(scene: THREE.Scene): (dt: number) => void {
  const mats: THREE.ShaderMaterial[] = [];
  const colors: [number, number][] = [
    [0x3aff9a, 0x6a7aff],
    [0x5affd0, 0xb06aff],
    [0x8aff6a, 0x3ab8ff],
  ];
  colors.forEach(([a, b], k) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; uniform float uTime; void main(){ vUv = uv; vec3 p = position; p.z += sin(uv.x * 6.0 + uTime * 0.4) * 18.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
      fragmentShader: AURORA_FRAG,
      uniforms: { uTime: { value: k * 3 }, uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    mats.push(mat);
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(420, 70, 64, 1), mat);
    ribbon.position.set(rand(-60, 60), 110 + k * 22, -160 + k * 70);
    ribbon.rotation.set(-0.35, rand(-0.5, 0.5), 0);
    ribbon.renderOrder = -5;
    scene.add(ribbon);
  });
  return (dt) => {
    for (const m of mats) m.uniforms.uTime.value += dt;
  };
}

/** Storm Spire: neighbouring spires in the clouds and distant lightning. */
function stormSpires(scene: THREE.Scene, handle: SkyHandle, sky: { top: { value: THREE.Color }; mid: { value: THREE.Color } }): (dt: number) => void {
  const parts: THREE.BufferGeometry[] = [];
  const lights: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * TAU + rand(-0.2, 0.2);
    const r = rand(90, 200);
    const h = rand(60, 140);
    const w = rand(6, 14);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    parts.push(cyl(w * 0.7, w, h, 8, k % 2 ? 0x3a4252 : 0x2e3644, { x, y: -60 + h / 2, z }));
    parts.push(cone(w * 0.8, w * 2.2, 8, 0x2a303c, { x, y: -60 + h + w * 1.1, z }));
    for (let j = 0; j < 8; j++) lights.push(box(0.8, 1.2, 0.3, j % 3 ? 0xffe8a0 : 0x9ad8ff, { x: x + Math.cos(j) * w * 0.72, y: -60 + rand(0.3, 0.95) * h, z: z + Math.sin(j) * w * 0.72, ry: -j }));
    lights.push(box(0.5, 0.5, 0.5, 0xff4a4a, { x, y: -60 + h + w * 2.2, z }));
  }
  scene.add(outlined(merge(parts, true)));
  const glow = glowMaterial(true);
  glow.color.setScalar(1.5);
  scene.add(new THREE.Mesh(merge(lights, true), glow));
  // Distant bolts: a few jagged lines that flash on and off.
  const boltMat = new THREE.LineBasicMaterial({ color: 0xe8f0ff, transparent: true, opacity: 0, toneMapped: false });
  const bolts: THREE.Line[] = [];
  for (let k = 0; k < 4; k++) {
    const pts: THREE.Vector3[] = [];
    const a = rand(0, TAU);
    const r = rand(120, 220);
    let x = Math.cos(a) * r;
    let z = Math.sin(a) * r;
    for (let y = 120; y > -40; y -= 14) {
      pts.push(new THREE.Vector3(x, y, z));
      x += rand(-8, 8);
      z += rand(-8, 8);
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), boltMat);
    line.visible = false;
    scene.add(line);
    bolts.push(line);
  }
  const top0 = sky.top.value.clone();
  const mid0 = sky.mid.value.clone();
  let next = rand(2, 5);
  let flashT = 0;
  return (dt) => {
    next -= dt;
    if (next <= 0) {
      next = rand(3, 8);
      flashT = 0.35;
      bolts.forEach((b) => (b.visible = false));
      bolts[Math.floor(Math.random() * bolts.length)].visible = true;
    }
    if (flashT > 0) {
      flashT -= dt;
      const k = Math.max(0, flashT / 0.35) * (Math.random() < 0.7 ? 1 : 0.3);
      handle.flash = k;
      boltMat.opacity = k;
      sky.top.value.copy(top0).lerp(new THREE.Color(0x8a9ab8), k * 0.6);
      sky.mid.value.copy(mid0).lerp(new THREE.Color(0xb8c8e8), k * 0.6);
      if (flashT <= 0) bolts.forEach((b) => (b.visible = false));
    } else handle.flash = 0;
  };
}

/** Verdant Ruins: giant trees, waterfalls and floating ruins around the temple. */
function jungle(scene: THREE.Scene, handle: SkyHandle): (dt: number, t: number) => void {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU + rand(-0.2, 0.2);
    const r = rand(90, 180);
    const h = rand(50, 100);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    parts.push(cyl(h * 0.05, h * 0.09, h, 7, 0x6a4a2e, { x, y: -40 + h / 2, z }));
    for (let j = 0; j < 4; j++) parts.push(ico(h * rand(0.16, 0.26), j % 2 ? 0x4a9a3a : 0x3a8a3a, { x: x + rand(-h, h) * 0.12, y: -40 + h + rand(-h, h) * 0.08, z: z + rand(-h, h) * 0.12 }));
  }
  // Floating ruin islands with broken columns.
  const isles: { mesh: THREE.Mesh; base: number; phase: number }[] = [];
  for (let k = 0; k < 6; k++) {
    const g: THREE.BufferGeometry[] = [];
    const R = rand(3, 6);
    g.push(cyl(R, R * 0.9, 0.9, 8, 0x8a9a7a, { y: 0 }));
    g.push(cone(R, R * 2, 8, 0x6a5a48, { y: -R - 0.4, rx: Math.PI }));
    for (let j = 0; j < 3; j++) g.push(cyl(0.35, 0.4, rand(1.5, 4), 8, 0xc8c0a8, { x: rand(-R, R) * 0.5, y: 1.5, z: rand(-R, R) * 0.5 }));
    const mesh = outlined(merge(g, true));
    mesh.add(leafy(merge([ico(R * 0.4, 0x5a9a3a, { x: R * 0.3, y: 0.9, z: -R * 0.2 })], true), [[R * 0.3, 1.2, -R * 0.2, R * 0.5], [-R * 0.35, 0.9, R * 0.3, R * 0.34]]));
    const a = rand(0, TAU);
    const r = rand(55, 110);
    const base = rand(-6, 12);
    mesh.position.set(Math.cos(a) * r, base, Math.sin(a) * r);
    scene.add(mesh);
    isles.push({ mesh, base, phase: rand(0, TAU) });
  }
  const giants = outlined(merge(parts, true));
  scene.add(giants);
  handle.standIns.push(giants);
  // Waterfalls pouring off two cliffs.
  const fallMat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform float uTime; void main(){ float s = fract(vUv.y * 8.0 + uTime * 1.6 + sin(vUv.x * 20.0) * 0.1); vec3 c = mix(vec3(0.55, 0.8, 1.0), vec3(1.0), step(0.7, s)); gl_FragColor = vec4(c, 0.85); }',
    uniforms: { uTime: { value: 0 } },
    transparent: true,
  });
  for (const a of [0.6, 3.6]) {
    const r = 120;
    const cliff = outlined(merge([box(30, 50, 20, 0x7a6a52, { y: 0 }), box(32, 4, 22, 0x5a9a3a, { y: 26 })], true));
    cliff.position.set(Math.cos(a) * r, -5, Math.sin(a) * r);
    cliff.rotation.y = -a + Math.PI / 2;
    scene.add(cliff);
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(10, 70), fallMat);
    fall.position.set(Math.cos(a) * (r - 11), -15, Math.sin(a) * (r - 11));
    fall.rotation.y = -a - Math.PI / 2;
    scene.add(fall);
    handle.standIns.push(cliff, fall);
    handle.falls.push({ x: Math.cos(a) * (r - 11), z: Math.sin(a) * (r - 11), yaw: -a - Math.PI / 2 });
  }
  return (dt, t) => {
    fallMat.uniforms.uTime.value += dt;
    for (const im of isles) im.mesh.position.y = im.base + Math.sin(t * 0.35 + im.phase) * 0.9;
  };
}

/** Eclipse Throne: a black sun with a blazing corona hangs over the arena. */
function eclipse(scene: THREE.Scene, stage: StageDef): (dt: number, t: number) => void {
  const g = new THREE.Group();
  const d = stage.sky.sunDir.clone().normalize();
  g.position.copy(d).multiplyScalar(420);
  g.lookAt(0, 0, 0);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(38, 48), new THREE.MeshBasicMaterial({ color: 0x06020c, fog: false }));
  const coronaMat = glowMaterial(false);
  coronaMat.color.set(0xffc8ff).multiplyScalar(2.4);
  coronaMat.fog = false;
  const corona = new THREE.Mesh(new THREE.RingGeometry(38, 44, 64), coronaMat);
  corona.position.z = -0.5;
  const haloMat = glowMaterial(false);
  haloMat.color.set(0xb06aff).multiplyScalar(1.3);
  haloMat.transparent = true;
  haloMat.opacity = 0.55;
  haloMat.fog = false;
  const halo = new THREE.Mesh(new THREE.RingGeometry(44, 70, 64), haloMat);
  halo.position.z = -1;
  // Flares: thin spikes radiating from the corona.
  const flareMat = haloMat.clone();
  flareMat.opacity = 0.7;
  const flares = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(2.2, rand(18, 34)), flareMat);
    const a = (i / 12) * TAU + rand(-0.1, 0.1);
    f.position.set(Math.cos(a) * 52, Math.sin(a) * 52, -1.2);
    f.rotation.z = a - Math.PI / 2;
    flares.add(f);
  }
  for (const m of [disc, corona, halo, flares]) {
    m.renderOrder = -9;
    m.frustumCulled = false;
  }
  g.add(halo, flares, corona, disc);
  scene.add(g);
  return (_dt, t) => {
    flares.rotation.z = t * 0.03;
    const k = 1 + Math.sin(t * 1.3) * 0.04;
    halo.scale.setScalar(k);
  };
}

/** Eclipse Throne: broken temple shards orbit slowly around the arena. */
function shards(scene: THREE.Scene): (dt: number, t: number) => void {
  const group = new THREE.Group();
  const glow = glowMaterial(true);
  glow.color.setScalar(1.6);
  const items: { mesh: THREE.Object3D; r: number; a: number; y: number; sp: number }[] = [];
  for (let k = 0; k < 16; k++) {
    const parts: THREE.BufferGeometry[] = [];
    const h = rand(6, 16);
    parts.push(box(rand(2, 3.5), h, rand(2, 3.5), 0x3a3048, { y: 0, rx: rand(-0.3, 0.3), rz: rand(-0.3, 0.3) }));
    parts.push(cone(1.6, rand(2, 4), 4, 0x2a2236, { y: -h / 2 - 1.2, rx: Math.PI }));
    const mesh = outlined(merge(parts, true));
    const rune = new THREE.Mesh(box(0.25, h * 0.6, 0.6, 0xc88aff, { x: 1.4 }), glow);
    mesh.add(rune);
    const r = rand(60, 120);
    const a = rand(0, TAU);
    const y = rand(-14, 26);
    group.add(mesh);
    items.push({ mesh, r, a, y, sp: rand(0.01, 0.03) * (k % 2 ? 1 : -1) });
  }
  scene.add(group);
  return (dt, t) => {
    for (const it of items) {
      it.a += it.sp * dt;
      it.mesh.position.set(Math.cos(it.a) * it.r, it.y + Math.sin(t * 0.5 + it.r) * 1.5, Math.sin(it.a) * it.r);
      it.mesh.rotation.y += dt * 0.05;
    }
  };
}
