/** GLSL noise shared by the Ultra environment shaders (terrain, clouds, water, fog). */
export const NOISE_GLSL = /* glsl */ `
  float ebHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float ebHash3(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float ebNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(
      mix(ebHash(i), ebHash(i + vec2(1.0, 0.0)), u.x),
      mix(ebHash(i + vec2(0.0, 1.0)), ebHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float ebNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 e = vec2(0.0, 1.0);
    return mix(
      mix(mix(ebHash3(i), ebHash3(i + e.yxx), f.x), mix(ebHash3(i + e.xyx), ebHash3(i + e.yyx), f.x), f.y),
      mix(mix(ebHash3(i + e.xxy), ebHash3(i + e.yxy), f.x), mix(ebHash3(i + e.xyy), ebHash3(i + e.yyy), f.x), f.y), f.z);
  }
  float ebFbm(vec2 p) {
    float a = 0.5;
    float s = 0.0;
    mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
    for (int i = 0; i < 5; i++) { s += a * ebNoise(p); p = m * p + 7.3; a *= 0.5; }
    return s;
  }
`;

/** The stage's sky gradient, used by water, terrain haze and fog so everything agrees with the sky dome. */
export const SKY_GLSL = /* glsl */ `
  uniform vec3 uSkyTop;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyBelow;
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  vec3 ebSky(vec3 d) {
    float y = d.y;
    vec3 c = y > 0.0
      ? mix(mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.18, y)), uSkyTop, smoothstep(0.12, 0.75, y))
      : mix(uSkyHorizon, uSkyBelow, smoothstep(0.0, 0.25, -y));
    float s = max(dot(d, uSunDir), 0.0);
    return c + uSunCol * (pow(s, 40.0) * 0.3 + pow(s, 6.0) * 0.14);
  }
`;
