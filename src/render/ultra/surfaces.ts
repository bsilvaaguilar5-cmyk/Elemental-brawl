import * as THREE from 'three';
import { tileTexture } from './textures';
import { TRIPLANAR_GLSL } from './terrain';
import { NOISE_GLSL } from './noise.glsl';
import type { UltraLook } from './look';
import type { EnvUniforms } from './env';

// ============================================================================
// Procedural surfaces for things that already exist: the arena floor, props and
// scenery keep their toon materials and vertex colours, and Ultra patches in
// texture, bent normals, sheen, reflections and a smoother light ramp.
// ============================================================================

/**
 * Replaces the 4-step toon light: same brightness range, continuous ramp, plus
 * specular and light passing through thin material. Set the eb* values before
 * the lights run. directLight.color already includes the shadow.
 */
export const SHADING_GLSL = /* glsl */ `
  varying vec3 vViewPosition;
  struct ToonMaterial { vec3 diffuseColor; };
  float ebSpec = 0.0;
  float ebGloss = 32.0;
  vec3 ebThrough = vec3(0.0);
  void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
    float ndl = dot(geometryNormal, directLight.direction);
    float ramp = mix(0.3, 1.04, smoothstep(-0.65, 0.8, ndl));
    reflectedLight.directDiffuse += ramp * directLight.color * BRDF_Lambert(material.diffuseColor);
    float back = pow(max(dot(geometryViewDir, -directLight.direction), 0.0), 3.0);
    reflectedLight.directDiffuse += ebThrough * directLight.color * (back * 0.8 + max(-ndl, 0.0) * 0.45 + 0.12) * RECIPROCAL_PI;
    vec3 h = normalize(directLight.direction + geometryViewDir);
    reflectedLight.directDiffuse += directLight.color * ebSpec * pow(max(dot(geometryNormal, h), 0.0), ebGloss) * smoothstep(0.0, 0.2, ndl);
  }
  void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
    reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
  }
  #define RE_Direct RE_Direct_Toon
  #define RE_IndirectDiffuse RE_IndirectDiffuse_Toon
`;

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

const noop = (): void => undefined;

/** Patch (or restore) a material; the program is rebuilt on the next draw. */
export function patchMaterial(mat: THREE.Material, key: string | null, fn: (sh: Shader) => void = noop): void {
  mat.onBeforeCompile = fn;
  mat.customProgramCacheKey = () => key ?? '';
  mat.needsUpdate = true;
}

const VARY = /* glsl */ `
  varying vec3 vEbP;
  varying vec3 vEbN;
`;

/** What the floor's mirror pass provides. */
export interface ReflectionUniforms {
  tReflect: { value: THREE.Texture | null };
  uReflectMat: { value: THREE.Matrix4 };
}

const FLOOR_PARS = /* glsl */ `
  uniform sampler2D tBase;
  uniform sampler2D tPatch;
  uniform sampler2D tWater;
  uniform sampler2D tReflect;
  uniform mat4 uReflectMat;
  uniform vec4 uFloor;    // 1/scale, bump, specular, gloss
  uniform vec4 uMirror;   // reflect, wet reflect, puddle share, rain
  uniform vec3 uVein;
  uniform vec4 uDust;     // rgb, amount
  uniform float uIceFrom;
  uniform float uTime;
  float ebMirror;
  float ebRough;
  vec3 ebWorldN;
  // Rings spreading from raindrops: one drop per cell, each on its own clock.
  vec2 ebRain(vec2 p) {
    vec2 sum = vec2(0.0);
    for (int k = 0; k < 2; k++) {
      vec2 q = p * (k == 0 ? 1.1 : 1.9) + float(k) * 4.7;
      vec2 id = floor(q);
      float h = ebHash(id + float(k) * 31.0);
      float t = fract(uTime * (0.9 + h * 0.5) + h * 7.0);
      vec2 c = 0.3 + 0.4 * vec2(ebHash(id + 3.1), ebHash(id + 8.7));
      vec2 d = fract(q) - c;
      float r = length(d);
      float ring = sin((r - t * 0.34) * 62.0) * smoothstep(0.07, 0.0, abs(r - t * 0.34)) * (1.0 - t);
      sum += d / max(r, 1e-3) * ring;
    }
    return sum;
  }
`;

const FLOOR_NORMAL = /* glsl */ `
  {
    vec3 n0 = normalize(vEbN);
    float r = length(vEbP.xz);
    float far = distance(cameraPosition, vEbP);
    float keep = 1.0 / (1.0 + far * 0.012);
    vec3 bent;
    vec2 t = ebTri(tBase, vEbP * uFloor.x, n0, uFloor.y * keep, bent);
    float ice = smoothstep(uIceFrom - 0.35, uIceFrom + 0.35, r + (t.x - 0.5) * 0.9);
    float broad = ebNoise(vEbP.xz * 0.21 + 3.0) * 0.65 + ebNoise(vEbP.xz * 0.55 + 11.0) * 0.35;
    float top = smoothstep(0.7, 0.95, n0.y);

    // Worn stone: brighter crowns, dark cracks, dust or moss in the hollows.
    diffuseColor.rgb *= 0.80 + 0.42 * t.x;
    diffuseColor.rgb *= 1.0 - t.y * 0.42 * (1.0 - ice);
    float settle = uDust.a * smoothstep(0.36, 0.66, broad + (0.5 - t.x) * 0.5) * top * (1.0 - ice);
    diffuseColor.rgb = mix(diffuseColor.rgb, uDust.rgb * (0.7 + 0.6 * t.x), settle);

    float wet = uMirror.z > 0.0 ? smoothstep(1.0 - uMirror.z, 1.0 - uMirror.z + 0.10, broad * 1.18 + (0.45 - t.x) * 0.22) * top : 0.0;
    diffuseColor.rgb *= 1.0 - wet * 0.42;
    bent = normalize(mix(bent, n0, wet * 0.93));

    if (ice > 0.0) {
      vec3 iceN;
      vec2 c = ebTri(tPatch, vEbP * 0.17, n0, 0.22, iceN);
      // Looking into the ice: a second layer of cracks slides with the view.
      vec3 v = normalize(vEbP - cameraPosition);
      vec2 under = vEbP.xz + v.xz / max(-v.y, 0.25) * 0.55;
      float deep = texture2D(tPatch, under * 0.11 + 0.4).a;
      vec3 iceCol = mix(vec3(0.10, 0.32, 0.52), vec3(0.42, 0.72, 0.90), c.x * 0.8);
      iceCol += vec3(0.75, 0.9, 1.0) * (c.y * 0.55 + deep * 0.22);
      diffuseColor.rgb = mix(diffuseColor.rgb, iceCol, ice * top * 0.85);
      bent = normalize(mix(bent, iceN, ice));
      ebThrough = vec3(0.10, 0.26, 0.36) * ice;
    }
    if (wet > 0.01) {
      vec2 w = texture2D(tWater, vEbP.xz * 0.16 + uTime * vec2(0.021, 0.013)).xy + texture2D(tWater, vEbP.zx * 0.23 - uTime * vec2(0.017, 0.024)).xy - 1.0;
      w *= 0.12;
      if (uMirror.w > 0.5) w += ebRain(vEbP.xz) * 0.34 * keep;
      bent = normalize(bent + vec3(w.x, 0.0, w.y) * wet);
    }

    if (uVein.r + uVein.b > 0.0) {
      float line = texture2D(tPatch, vEbP.xz * 0.085 + 0.21).a;
      float where = smoothstep(0.50, 0.68, ebNoise(vEbP.xz * 0.17 + 21.0));
      float beat = 0.7 + 0.3 * sin(uTime * 1.3 + broad * 14.0);
      totalEmissiveRadiance += uVein * line * line * where * beat * top;
    }

    float shiny = max(wet, ice * (1.0 - t.y));
    ebSpec = uFloor.z * (0.35 + 0.65 * t.x) * (1.0 - t.y) + shiny * 0.9;
    ebGloss = mix(uFloor.w, 260.0, shiny);
    ebMirror = mix(uMirror.x * (0.55 + 0.45 * t.x) * (1.0 - settle), uMirror.y, shiny) * top;
    ebRough = mix(0.55, 0.06, shiny);
    ebWorldN = bent;
    normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);
  }
`;

const FLOOR_MIRROR = /* glsl */ `
  if (ebMirror > 0.003) {
    vec3 v = normalize(cameraPosition - vEbP);
    float fres = 0.22 + 0.78 * pow(1.0 - clamp(dot(ebWorldN, v), 0.0, 1.0), 4.0);
    vec4 m = uReflectMat * vec4(vEbP.x, 0.0, vEbP.z, 1.0);
    vec2 uv = m.xy / m.w + ebWorldN.xz * vec2(0.09, 0.14);
    vec3 mirror = min(textureLod(tReflect, clamp(uv, 0.002, 0.998), ebRough * 6.0).rgb, vec3(3.0));
    outgoingLight = mix(outgoingLight, mirror, clamp(ebMirror * fres * 1.5, 0.0, 0.85));
  }
`;

/** The tiled arena floor: texture, puddles or ice, glowing cracks and the planar mirror. */
export function floorSurface(renderer: THREE.WebGLRenderer, look: UltraLook, env: EnvUniforms, mirror: ReflectionUniforms, iceFrom: number | undefined): (sh: Shader) => void {
  const F = look.floor;
  const dust = new THREE.Color(F.dust);
  // Eclipse Throne and the Caldera draw their glowing cracks from the ice fracture pattern.
  const patchKind = F.vein[1] > 0 ? 'ice' : F.patch;
  const uniforms = {
    tBase: { value: tileTexture(renderer, F.base) },
    tPatch: { value: tileTexture(renderer, patchKind) },
    tWater: { value: tileTexture(renderer, 'water') },
    ...mirror,
    uFloor: { value: new THREE.Vector4(1 / F.scale, F.bump, F.spec, F.gloss) },
    uMirror: { value: new THREE.Vector4(F.reflect, F.wetReflect, F.wet, F.rain ? 1 : 0) },
    uVein: { value: new THREE.Color(F.vein[0]).multiplyScalar(F.vein[1]) },
    uDust: { value: new THREE.Vector4(dust.r, dust.g, dust.b, F.dustAmount) },
    uIceFrom: { value: iceFrom ?? 9999 },
    uTime: env.uTime,
  };
  return (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = `${VARY}\n${sh.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec4 ebW = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vEbN = normalize(mat3(modelMatrix) * (mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)))));
      #else
        vec4 ebW = modelMatrix * vec4(position, 1.0);
        vEbN = normalize(mat3(modelMatrix) * normal);
      #endif
      vEbP = ebW.xyz;`,
    );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_toon_pars_fragment>', `${SHADING_GLSL}\n${VARY}\n${NOISE_GLSL}\n${TRIPLANAR_GLSL}\n${FLOOR_PARS}`)
      .replace('#include <normal_fragment_maps>', FLOOR_NORMAL)
      .replace('#include <opaque_fragment>', `${FLOOR_MIRROR}\n#include <opaque_fragment>`);
  };
}

const PROP_PARS = /* glsl */ `
  uniform sampler2D tStone;
  uniform sampler2D tWood;
  uniform vec3 uWood[4];
  uniform vec4 uSettle;   // rgb, amount of snow / moss / ash on upward faces
  uniform mat3 normalMatrix;
`;
const PROP_NORMAL = /* glsl */ `
  {
    vec3 n0 = normalize(vEbN);
    float wood = 0.0;
    for (int i = 0; i < 4; i++) wood = max(wood, 1.0 - step(0.012, distance(vColor.rgb, uWood[i])));
    vec3 nS;
    vec3 nW;
    vec2 s = ebTri(tStone, vEbP * 0.42, n0, 0.75, nS);
    vec2 w = ebTri(tWood, vEbP.zxy * 0.62, n0.zxy, 0.6, nW);
    nW = nW.yzx;
    vec2 t = mix(s, w, wood);
    diffuseColor.rgb *= (0.72 + 0.56 * t.x) * (1.0 - t.y * 0.38);
    normal = normalize(normalMatrix * mix(nS, nW, wood));
    float up = (vec4(normal, 0.0) * viewMatrix).y;
    // Nothing settles at floor level, which keeps the centre emblem swept clean.
    float settle = uSettle.a * step(0.06, vEbP.y) * smoothstep(0.72, 0.95, up + (s.x - 0.5) * 0.5) * (1.0 - wood * 0.4);
    diffuseColor.rgb = mix(diffuseColor.rgb, uSettle.rgb * (0.75 + 0.5 * s.x), settle);
    ebSpec = 0.10 + 0.10 * t.x;
    ebGloss = 24.0;
  }
`;

/** Props and scenery that share one vertex-coloured material: wood grain on wood, stone on the rest. */
export function propSurface(renderer: THREE.WebGLRenderer, woods: number[], settle: { color: number; amount: number }): (sh: Shader) => void {
  const c = new THREE.Color(settle.color);
  const uniforms = {
    tStone: { value: tileTexture(renderer, 'rock') },
    tWood: { value: tileTexture(renderer, 'wood') },
    uWood: { value: woods.map((w) => new THREE.Color(w)) },
    uSettle: { value: new THREE.Vector4(c.r, c.g, c.b, settle.amount) },
  };
  return (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = `${VARY}\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEbP = position;\n  vEbN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_toon_pars_fragment>', `${SHADING_GLSL}\n${VARY}\n${TRIPLANAR_GLSL}\n${PROP_PARS}`)
      .replace('#include <normal_fragment_maps>', PROP_NORMAL);
  };
}
