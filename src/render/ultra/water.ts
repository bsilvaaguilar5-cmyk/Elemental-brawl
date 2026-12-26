import * as THREE from 'three';
import { tileTexture } from './textures';
import { NOISE_GLSL, SKY_GLSL } from './noise.glsl';
import type { EnvUniforms } from './env';
import type { UltraLook } from './look';
import { TERRAIN_SPAN } from './terrain';

// ============================================================================
// Liquid far below the arena, lit through two layers of scrolling normals:
// dark meltwater between the ice floes, jungle lakes and rolling lava.
// ============================================================================

const VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSwell;
  varying vec3 vW;
  ${NOISE_GLSL}
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    w.y += (ebNoise(w.xz * 0.05 + uTime * 0.12) + ebNoise(w.xz * 0.11 - uTime * 0.09) * 0.5 - 0.75) * uSwell;
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const COMMON = /* glsl */ `
  uniform sampler2D tWater;
  uniform sampler2D tHeight;
  uniform float uTime;
  uniform vec3 uSunLight;
  uniform float uHaze;
  uniform float uLevel;
  varying vec3 vW;
  ${NOISE_GLSL}
  ${SKY_GLSL}
  vec3 waves(vec2 p, float bump) {
    vec2 a = texture2D(tWater, p * 0.018 + vec2(uTime * 0.012, uTime * 0.007)).xy * 2.0 - 1.0;
    vec2 b = texture2D(tWater, p.yx * 0.047 - vec2(uTime * 0.016, -uTime * 0.011)).xy * 2.0 - 1.0;
    return normalize(vec3((a + b * 0.7) * bump, 1.0)).xzy;
  }
  vec3 aerial(vec3 col, vec3 v, float dist) {
    float haze = 1.0 - exp(-pow(dist / uHaze, 1.35) * 1.6);
    return mix(col, ebSky(vec3(v.x, 0.015, v.z)), clamp(haze, 0.0, 0.97));
  }
`;

const WATER_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  void main() {
    vec3 v = normalize(vW - cameraPosition);
    float dist = distance(cameraPosition, vW);
    vec3 n = waves(vW.xz, 0.95 / (1.0 + dist * 0.004));
    float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(n, -v), 0.0, 1.0), 5.0);
    vec3 r = reflect(v, n);
    r.y = abs(r.y);
    // Shores: the bed shows through and foam gathers where the ground breaks the surface.
    float bed = texture2D(tHeight, vW.xz / ${TERRAIN_SPAN}.0 + 0.5).r;
    float depth = uLevel - bed;
    vec3 body = mix(uShallow, uDeep, smoothstep(0.0, 9.0, depth));
    body *= 0.75 + 0.9 * max(dot(n, normalize(uSunDir + vec3(0.0, 0.6, 0.0))) - 0.55, 0.0) * 2.0;
    vec3 col = mix(body, ebSky(r), fres);
    col += uSunLight * pow(max(dot(r, uSunDir), 0.0), 420.0) * 5.0;
    float foam = smoothstep(1.6, 0.0, depth + (ebNoise(vW.xz * 0.5 + uTime * 0.3) - 0.5) * 2.0);
    col = mix(col, vec3(0.9) * (0.5 + 0.5 * uSunLight * 0.3), foam * 0.65);
    gl_FragColor = vec4(aerial(col, v, dist), 1.0);
  }
`;

const LAVA_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uHot;
  void main() {
    vec3 v = normalize(vW - cameraPosition);
    float dist = distance(cameraPosition, vW);
    vec2 flow = vec2(ebFbm(vW.xz * 0.018 + uTime * 0.012), ebFbm(vW.xz * 0.018 + 9.0 - uTime * 0.01)) * 9.0;
    vec4 a = texture2D(tWater, (vW.xz + flow) * 0.022 + uTime * vec2(0.0035, 0.002));
    vec4 b = texture2D(tWater, (vW.zx + flow) * 0.061 - uTime * vec2(0.004, 0.003));
    float plates = ebFbm((vW.xz + flow * 1.6) * 0.055 + uTime * 0.01);
    float crust = smoothstep(0.40, 0.56, plates + (a.z - 0.4) * 0.35 + (b.z - 0.4) * 0.12);
    vec3 n = normalize(vec3(((a.xy + b.xy * 0.8) * 2.0 - 1.8) * (0.4 + crust), 1.0)).xzy;
    float pulse = 0.85 + 0.15 * sin(uTime * 0.8 + vW.x * 0.05);
    vec3 molten = mix(uHot, uHot * vec3(1.35, 2.6, 4.0), pow(1.0 - crust, 4.0)) * pulse;
    vec3 rock = vec3(0.030, 0.020, 0.022) + uSunLight * max(dot(n, uSunDir), 0.0) * 0.022;
    // Cooling seams stay lit where the plates touch.
    float seam = smoothstep(0.10, 0.0, abs(crust - 0.5)) * 0.8;
    vec3 col = mix(molten, rock, crust) + uHot * seam * 0.35;
    col += ebSky(reflect(v, n)) * 0.08 * crust;
    gl_FragColor = vec4(aerial(col, v, dist), 1.0);
  }
`;

const FALL_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uShallow;
  varying vec2 vUv;
  void main() {
    // Sheets of water stretch and speed up as they drop.
    float drop = 1.0 - vUv.y;
    float t = uTime * 0.55;
    vec2 p = vec2(vUv.x * 1.6, vUv.y * 1.1 / (0.6 + drop * 0.7));
    vec4 a = texture2D(tWater, p * vec2(1.0, 0.42) + vec2(0.0, t));
    vec4 b = texture2D(tWater, p * vec2(2.7, 0.8) + vec2(0.31, t * 1.6));
    vec2 bend = (a.xy + b.xy - 1.0);
    vec3 n = normalize(vec3(bend.x * 0.9, 0.35, 1.0));
    float strands = smoothstep(0.30, 0.72, a.z * 0.6 + b.z * 0.55 + drop * 0.12);
    float edge = smoothstep(0.0, 0.16, vUv.x + (b.z - 0.5) * 0.10) * smoothstep(1.0, 0.84, vUv.x + (a.z - 0.5) * 0.10);
    vec3 col = mix(uShallow * 0.9, vec3(0.92, 0.97, 1.0), strands);
    col *= 0.55 + uSunLight * (0.10 + 0.14 * max(dot(n, vec3(0.0, 0.7, 0.7)), 0.0));
    float mist = smoothstep(0.75, 1.0, drop) * (0.5 + 0.5 * b.z);
    col = mix(col, vec3(0.95), mist * 0.6);
    vec3 v = normalize(vW - cameraPosition);
    float alpha = edge * (0.62 + 0.38 * strands) * smoothstep(0.0, 0.03, drop) * (1.0 - smoothstep(0.93, 1.0, drop));
    gl_FragColor = vec4(aerial(col, v, distance(cameraPosition, vW)), alpha);
  }
`;

/** Waterfalls pouring down the karst walls. */
export class Waterfalls {
  readonly group = new THREE.Group();
  private readonly geo = new THREE.PlaneGeometry(15, 92, 8, 24);
  private readonly mat: THREE.ShaderMaterial;

  constructor(renderer: THREE.WebGLRenderer, spots: { x: number; z: number; yaw: number }[], look: UltraLook, env: EnvUniforms) {
    // The lip curls over the edge and the sheet bows outward.
    const p = this.geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = (p.getY(i) + 46) / 92;
      p.setZ(i, Math.sqrt(1 - k) * 5 - Math.pow(Math.abs(p.getX(i)) / 7.5, 2) * 1.6);
    }
    this.mat = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: FALL_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { ...env, tWater: { value: tileTexture(renderer, 'water') }, uHaze: { value: look.terrain.haze }, uShallow: { value: new THREE.Color(0x6fb8c8) } },
    });
    for (const s of spots) {
      const m = new THREE.Mesh(this.geo, this.mat);
      m.position.set(s.x, 1, s.z);
      m.rotation.y = s.yaw;
      this.group.add(m);
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

export class Sea {
  readonly mesh: THREE.Mesh;

  constructor(renderer: THREE.WebGLRenderer, kind: 'water' | 'lava', level: number, colors: { shallow: number; deep: number }, look: UltraLook, env: EnvUniforms, height: THREE.Texture) {
    const lava = kind === 'lava';
    const geo = new THREE.RingGeometry(1, 390, 160, 60).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: lava ? LAVA_FRAG : WATER_FRAG,
      uniforms: {
        ...env,
        tWater: { value: tileTexture(renderer, 'water') },
        tHeight: { value: height },
        uSwell: { value: lava ? 1.6 : 0.7 },
        uHaze: { value: look.terrain.haze },
        uLevel: { value: level },
        uShallow: { value: new THREE.Color(colors.shallow) },
        uDeep: { value: new THREE.Color(colors.deep) },
        uHot: { value: new THREE.Color(0xff3c08).multiplyScalar(2.2) },
      },
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = level;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'ultra-sea';
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
