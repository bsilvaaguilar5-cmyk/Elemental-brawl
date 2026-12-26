import * as THREE from 'three';

// ============================================================================
// Contact-hardening soft shadows (PCSS). Ultra switches the renderer to raw
// shadow depth (BasicShadowMap), which nothing else in the game uses, so the
// "basic" branch of three's shadow lookup is replaced with one that measures
// how far the blocker is and widens the penumbra to match: feet stay crisp,
// tall pillars and leaping fighters throw soft edges.
// ============================================================================

const PCSS = /* glsl */ `
    float ebIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
    vec2 ebDisk(int i, float n, float phi) {
      float r = sqrt((float(i) + 0.5) / n);
      float a = float(i) * 2.399963229728653 + phi;
      return vec2(cos(a), sin(a)) * r;
    }
    float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
      vec3 c = shadowCoord.xyz / shadowCoord.w;
      // Follow the receiver's slope so wide kernels don't shadow the floor with itself.
      vec3 dx = dFdx(c);
      vec3 dy = dFdy(c);
      float det = dx.x * dy.y - dx.y * dy.x;
      vec2 slope = abs(det) > 1e-14 ? vec2(dy.y * dx.z - dx.y * dy.z, dx.x * dy.z - dy.x * dx.z) / det : vec2(0.0);
      slope = clamp(slope, vec2(-1.2), vec2(1.2));
      if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
      c.z += shadowBias;
      float phi = ebIgn(gl_FragCoord.xy) * 6.2831853;
      float texel = 1.0 / shadowMapSize.x;
      // Blocker search.
      float search = max(shadowRadius * 0.045, texel * 3.0);
      float sum = 0.0;
      float hits = 0.0;
      for (int i = 0; i < 12; i++) {
        vec2 o = ebDisk(i, 12.0, phi) * search;
        float d = texture2D(shadowMap, c.xy + o).r;
        if (d < c.z + dot(o, slope)) { sum += d; hits += 1.0; }
      }
      if (hits < 0.5) return 1.0;
      float gap = c.z - sum / hits;
      float radius = clamp(gap * shadowRadius, texel * 1.25, search);
      float lit = 0.0;
      for (int i = 0; i < 20; i++) {
        vec2 o = ebDisk(i, 20.0, phi) * radius;
        lit += step(c.z + dot(o, slope), texture2D(shadowMap, c.xy + o).r);
      }
      // Fade out at the edge of the shadow map.
      vec2 e = smoothstep(vec2(0.5), vec2(0.46), abs(c.xy - 0.5));
      return mix(1.0, lit / 20.0, shadowIntensity * e.x * e.y);
    }
`;

let installed = false;

/** Swap the shader chunk once; it only compiles in while Ultra selects BasicShadowMap. */
export function installSoftShadows(): void {
  if (installed) return;
  installed = true;
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  // The raw-depth lookup is the last getShadow in the chunk; its return ends the function.
  const from = src.lastIndexOf('float getShadow( sampler2D shadowMap');
  const ret = 'return mix( 1.0, shadow, shadowIntensity );';
  const at = from < 0 ? -1 : src.indexOf(ret, from);
  const to = at < 0 ? -1 : src.indexOf('}', at) + 1;
  if (to <= 0) {
    console.warn('Soft shadows: unexpected shadow shader, keeping hard-edged shadows');
    return;
  }
  THREE.ShaderChunk.shadowmap_pars_fragment = `${src.slice(0, from)}${PCSS}\n${src.slice(to)}`;
}
