import * as THREE from 'three';
import { toonMaterial, merge, cone, ico, cyl, dodeca, SHARED } from './toon';
import { rand, TAU } from '../core/math';

export const SUN_DIR = new THREE.Vector3(-0.62, 0.22, -0.75).normalize();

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
    col += sunColor * (pow(s, 600.0) * 3.0 + pow(s, 40.0) * 0.45 + pow(s, 6.0) * 0.18);
    // subtle banding for a stylized look
    col = floor(col * 28.0) / 28.0;
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function buildSky(scene: THREE.Scene, cloudCount: number): { update: (dt: number) => void } {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(500, 32, 20),
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        sunDir: { value: SUN_DIR },
        top: { value: new THREE.Color(0x2b2766) },
        mid: { value: new THREE.Color(0xc4567e) },
        horizon: { value: new THREE.Color(0xffa860) },
        below: { value: new THREE.Color(0xe98d73) },
        sunColor: { value: new THREE.Color(0xfff0b0) },
      },
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);

  // Cloud sea: instanced low-poly puffs.
  const cloudGeo = new THREE.IcosahedronGeometry(1, 0);
  const cloudMat = toonMaterial(0xffffff);
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
  clouds.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cloudCount * 3), 3);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  const tints = [0xfff1e6, 0xffd7c2, 0xffc1b0, 0xf6b0b8, 0xffe3c8];
  let i = 0;
  while (i < cloudCount) {
    const a = Math.random() * TAU;
    const far = Math.random() < 0.35;
    const r = far ? rand(160, 300) : rand(26, 150);
    const cy = far ? rand(-30, 0) : rand(-34, -16);
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const puffs = 4 + Math.floor(Math.random() * 6);
    const big = far ? rand(9, 16) : rand(4, 9);
    for (let k = 0; k < puffs && i < cloudCount; k++, i++) {
      p.set(cx + rand(-1.6, 1.6) * big, cy + rand(-0.3, 0.6) * big * 0.5, cz + rand(-1.6, 1.6) * big);
      const sc = big * rand(0.6, 1.2);
      s.set(sc * rand(1.1, 1.6), sc * rand(0.55, 0.8), sc * rand(1.1, 1.5));
      e.set(rand(0, 0.3), rand(0, TAU), rand(0, 0.3));
      q.setFromEuler(e);
      m.compose(p, q, s);
      clouds.setMatrixAt(i, m);
      c.setHex(tints[Math.floor(Math.random() * tints.length)]);
      clouds.setColorAt(i, c);
    }
  }
  clouds.frustumCulled = false;
  const cloudGroup = new THREE.Group();
  cloudGroup.add(clouds);
  scene.add(cloudGroup);

  // Distant floating islands
  const islands = new THREE.Group();
  const islandMeshes: { mesh: THREE.Object3D; base: number; phase: number }[] = [];
  for (let k = 0; k < 7; k++) {
    const parts: THREE.BufferGeometry[] = [];
    const R = rand(3, 7);
    parts.push(cyl(R, R * 0.92, 0.8, 9, 0x6aa04a, { y: 0 }));
    parts.push(cone(R * 0.95, R * 2.2, 8, 0x7a6658, { y: -R * 1.1 - 0.4, rx: Math.PI }));
    for (let j = 0; j < 3; j++) parts.push(dodeca(R * rand(0.25, 0.45), 0x8a7464, { x: rand(-R, R) * 0.5, y: -R * rand(0.6, 1.2), z: rand(-R, R) * 0.5 }));
    const trees = Math.floor(rand(1, 4));
    for (let j = 0; j < trees; j++) {
      const tx = rand(-R, R) * 0.5;
      const tz = rand(-R, R) * 0.5;
      parts.push(cyl(0.18, 0.25, 1.6, 5, 0x6b4a30, { x: tx, y: 1.2, z: tz }));
      parts.push(ico(rand(0.9, 1.4), j % 2 ? 0xe0883a : 0x8cc04a, { x: tx, y: 2.6, z: tz }));
    }
    const mesh = new THREE.Mesh(merge(parts, true), SHARED.toonVC);
    const outline = new THREE.Mesh(mesh.geometry, SHARED.outline);
    mesh.add(outline);
    const a = rand(0, TAU);
    const r = rand(70, 140);
    const base = rand(-8, 14);
    mesh.position.set(Math.cos(a) * r, base, Math.sin(a) * r);
    mesh.rotation.y = rand(0, TAU);
    islands.add(mesh);
    islandMeshes.push({ mesh, base, phase: rand(0, TAU) });
  }
  scene.add(islands);

  let t = 0;
  return {
    update(dt: number) {
      t += dt;
      cloudGroup.rotation.y += dt * 0.004;
      for (const im of islandMeshes) im.mesh.position.y = im.base + Math.sin(t * 0.4 + im.phase) * 0.8;
    },
  };
}
