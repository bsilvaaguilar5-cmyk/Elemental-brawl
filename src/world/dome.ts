import * as THREE from 'three';
import { GLOBAL } from '../config/characters';
import { clamp } from '../core/math';
import { Physics, RAPIER, GROUP, groups } from './physics';
import type { Fighter } from '../combat/fighter';

// Energy dome over the arena: a sphere cap centered below the floor, so its
// wall leans inward a little and meets the tiles just inside the edge.
// Fighters are kept inside by Fighter.postStep (no tunneling at any speed);
// a coarse trimesh catches flying debris.

const D = GLOBAL.dome;
export const DOME_CENTER = new THREE.Vector3(0, D.centerY, 0);
const MAX_RIPPLES = 12;
const MAX_NEAR = 8;
/** Polar angle where the shell dips just below the floor. */
const THETA_MAX = Math.acos((-D.centerY - 0.6) / D.radius);

/** Signed distance from the shell: positive means outside (pad shrinks the dome). */
export function domeDepth(p: THREE.Vector3, pad = 0): number {
  return Math.hypot(p.x, p.y - D.centerY, p.z) - (D.radius - pad);
}

/** Outward unit normal of the shell at the point closest to p. */
export function domeNormal(p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set(p.x, p.y - D.centerY, p.z).normalize();
}

const VERT = /* glsl */ `
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vLocal = position;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uRadius;
uniform float uIntensity;
uniform vec3 uColor;
uniform vec3 uLine;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform vec4 uRippleColors[${MAX_RIPPLES}];
uniform vec4 uNear[${MAX_NEAR}];
varying vec3 vLocal;
varying vec3 vWorld;
varying vec3 vNormalW;

float hexDist(vec2 p) {
  p = abs(p);
  return max(dot(p, vec2(0.5, 0.8660254)), p.x);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  // Azimuthal-equidistant map from the top keeps hex cells nearly even.
  vec3 dir = normalize(vLocal);
  float theta = acos(clamp(dir.y, -1.0, 1.0));
  vec2 xz = dir.xz / max(length(dir.xz), 1e-4);
  vec2 uv = xz * theta * uRadius / 1.7;
  const vec2 r = vec2(1.0, 1.7320508);
  vec2 a = mod(uv, r) - r * 0.5;
  vec2 b = mod(uv - r * 0.5, r) - r * 0.5;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 id = uv - gv;
  float edge = 0.5 - hexDist(gv);
  float line = 1.0 - smoothstep(0.0, 0.05, edge);
  float h = hash12(id);
  float pulse = pow(max(0.5 + 0.5 * sin(uTime * (0.5 + h * 1.3) + h * 40.0), 0.0), 8.0);

  vec3 V = normalize(cameraPosition - vWorld);
  float fres = pow(max(1.0 - abs(dot(normalize(vNormalW), V)), 0.0), 3.0);
  float base = exp(-max(vWorld.y, 0.0) * 0.6);
  float scanY = mod(uTime * 2.6, 34.0) - 3.0;
  float scanD = (vWorld.y - scanY) * 0.6;
  float scan = exp(-scanD * scanD);

  float near = 0.0;
  for (int i = 0; i < ${MAX_NEAR}; i++) {
    if (uNear[i].w <= 0.0) continue;
    float d = distance(vWorld, uNear[i].xyz);
    near += uNear[i].w * exp(-d * d * 0.07);
  }
  vec3 rip = vec3(0.0);
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    float age = uTime - uRipples[i].w;
    if (uRipples[i].w < 0.0 || age < 0.0 || age > 1.8) continue;
    float d = distance(vWorld, uRipples[i].xyz);
    float ringD = (d - age * 12.0) * 1.2;
    float ring = exp(-ringD * ringD) * exp(-age * 2.2);
    float core = exp(-d * 0.9) * exp(-age * 6.0);
    rip += uRippleColors[i].rgb * uRippleColors[i].w * (ring * (0.35 + line * 1.8) + core * 2.2);
  }

  float fill = 0.008 + fres * 0.03 + pulse * 0.05 * (1.0 - smoothstep(0.0, 0.3, edge)) + base * 0.08 + near * 0.05;
  float lines = line * (0.018 + fres * 0.08 + base * 0.42 + scan * 0.12 + near * 0.85);
  vec3 col = (uColor * fill + uLine * lines) * uIntensity + rip;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export class Dome {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial;
  private time = 0;
  private next = 0;

  constructor(scene: THREE.Scene, physics: Physics, tint: { color: number; line: number } = { color: 0x6fd8ff, line: 0xb4f2ff }) {
    const geo = new THREE.SphereGeometry(D.radius, 96, 40, 0, Math.PI * 2, 0, THETA_MAX);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uRadius: { value: D.radius },
        uIntensity: { value: 1 },
        uColor: { value: new THREE.Color(tint.color) },
        uLine: { value: new THREE.Color(tint.line) },
        uRipples: { value: Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, 0, -1)) },
        uRippleColors: { value: Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(1, 1, 1, 0)) },
        uNear: { value: Array.from({ length: MAX_NEAR }, () => new THREE.Vector4(0, 0, 0, 0)) },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.copy(DOME_CENTER);
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);

    // Debris collider: a low-poly copy of the shell.
    const low = new THREE.SphereGeometry(D.radius + 0.2, 40, 14, 0, Math.PI * 2, 0, THETA_MAX);
    const verts = new Float32Array(low.getAttribute('position').array);
    for (let i = 1; i < verts.length; i += 3) verts[i] += D.centerY;
    const index = low.getIndex()!;
    const body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    physics.world.createCollider(
      RAPIER.ColliderDesc.trimesh(verts, new Uint32Array(index.array)).setRestitution(0.3).setCollisionGroups(groups(GROUP.DOME, GROUP.CHUNK)),
      body,
    );
    low.dispose();
  }

  /** Flash an expanding ring on the shell where something hit it. */
  ripple(at: THREE.Vector3, color: number, strength = 1): void {
    const u = this.mat.uniforms;
    const i = this.next++ % MAX_RIPPLES;
    const p = domeNormal(at).multiplyScalar(D.radius).add(DOME_CENTER);
    (u.uRipples.value[i] as THREE.Vector4).set(p.x, p.y, p.z, this.time);
    const c = new THREE.Color(color);
    (u.uRippleColors.value[i] as THREE.Vector4).set(c.r, c.g, c.b, strength);
  }

  update(dt: number, fighters: readonly Fighter[]): void {
    this.time += dt;
    const u = this.mat.uniforms;
    u.uTime.value = this.time;
    // Cells light up around anyone pressing close to the wall.
    const near = u.uNear.value as THREE.Vector4[];
    let k = 0;
    for (const f of fighters) {
      if (k >= MAX_NEAR) break;
      if (!f.alive || !f.body.isEnabled()) continue;
      const s = clamp(1 + domeDepth(f.pos) / 5, 0, 1);
      if (s <= 0) continue;
      near[k++].set(f.pos.x, f.pos.y + 0.4, f.pos.z, s);
    }
    for (; k < MAX_NEAR; k++) near[k].w = 0;
  }
}
