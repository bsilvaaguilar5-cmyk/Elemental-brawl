// Subsurface light for fighters: on skin, light bleeds a little past the edge of
// the shadow and turns warm; hair, cloth and thin parts glow at the rim when the
// sun is behind them. Off (0) except while an Ultra match is on screen.
export const SKIN_LIGHT = { value: 0 };

export const SKIN_UNIFORMS_GLSL = 'uniform float uSkin;';
export const SKIN_GLSL = /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
  if (uSkin > 0.0) {
    vec3 c = diffuseColor.rgb;
    vec3 sunC = directionalLights[0].color * RECIPROCAL_PI;
    vec3 sunL = directionalLights[0].direction;
    vec3 toEye = normalize(vViewPosition);
    float ndl = dot(normalize(normal), sunL);
    float hue = (c.r - c.b) / max(c.r, 1e-3);
    float skin = smoothstep(0.18, 0.35, hue) * (1.0 - smoothstep(0.80, 0.92, hue)) * step(c.b, c.g) * step(c.g, c.r) * smoothstep(0.03, 0.10, c.r);
    float edge = smoothstep(-0.55, 0.0, ndl) * (1.0 - smoothstep(0.0, 0.45, ndl));
    outgoingLight += c * sunC * vec3(1.0, 0.30, 0.16) * edge * skin * 0.55 * uSkin;
    float behind = pow(max(dot(toEye, -sunL), 0.0), 3.0);
    float thin = pow(1.0 - clamp(dot(normalize(normal), toEye), 0.0, 1.0), 2.0);
    outgoingLight += (c + 0.06) * sunC * behind * thin * 0.9 * uSkin;
  }
  #endif
`;
