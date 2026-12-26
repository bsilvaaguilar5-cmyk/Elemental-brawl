import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { Ripple } from './vfx';
import { UltraScenePass } from './ultra/pipeline';
import type { UltraEnvironment } from './ultra';

const MAX_RIPPLES = 4;

/**
 * Drops invalid (NaN / infinite) pixels. Bloom blurs the whole frame, so a single
 * invalid pixel from any shader would otherwise grow into a black square that covers
 * the screen. Reads the bits because GPUs may optimise isnan() away.
 */
export const FINITE_GLSL = /* glsl */ `
  vec3 finite3(vec3 c) {
    uvec3 e = floatBitsToUint(c) & uvec3(0x7f800000u);
    return any(equal(e, uvec3(0x7f800000u))) ? vec3(0.0) : c;
  }
`;

/** Bloom's bright-area pass (same maths as Three's own), reading only valid pixels. */
const HIGH_PASS_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec3 defaultColor;
  uniform float defaultOpacity;
  uniform float luminosityThreshold;
  uniform float smoothWidth;
  varying vec2 vUv;
  ${FINITE_GLSL}
  void main() {
    vec4 texel = vec4(finite3(texture2D(tDiffuse, vUv).rgb), 1.0);
    float alpha = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, luminance(texel.rgb));
    gl_FragColor = mix(vec4(defaultColor, defaultOpacity), texel, alpha);
  }
`;

/**
 * Screen-space distortion: each ripple is an expanding ring that pushes the
 * image outward (refraction-like), with a hint of chromatic split at its edge.
 */
const DistortionShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uCount: { value: 0 },
    uRipple: { value: Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4()) },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform int uCount;
    uniform vec4 uRipple[${MAX_RIPPLES}]; // xy = screen uv, z = radius (uv), w = strength
    uniform float uAspect;
    varying vec2 vUv;
    void main() {
      vec2 offset = vec2(0.0);
      float edge = 0.0;
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        if (i >= uCount) break;
        vec4 r = uRipple[i];
        vec2 d = vUv - r.xy;
        d.x *= uAspect;
        float dist = length(d);
        float band = 0.07 + r.z * 0.12;
        float k = 1.0 - smoothstep(0.0, band, abs(dist - r.z));
        vec2 dir = dist > 1e-4 ? d / dist : vec2(0.0);
        dir.x /= uAspect;
        offset += dir * k * r.w * 0.035;
        edge += k * r.w;
      }
      vec2 uv = vUv - offset;
      vec4 col = texture2D(tDiffuse, uv);
      if (edge > 0.01) {
        float ca = edge * 0.006;
        col.r = texture2D(tDiffuse, uv + offset * 0.6 + vec2(ca, 0.0)).r;
        col.b = texture2D(tDiffuse, uv - offset * 0.6 - vec2(ca, 0.0)).b;
        col.rgb += vec3(edge * 0.06);
      }
      gl_FragColor = col;
    }
  `,
};

/**
 * Colour grade in linear HDR before output: a touch more saturation, cool
 * lifted shadows, warm highlights, gentle contrast and a soft vignette.
 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSat: { value: 1.1 },
    uContrast: { value: 1.06 },
    uLift: { value: new THREE.Vector3(0.006, 0.004, 0.016) },
    uGain: { value: new THREE.Vector3(1.04, 1.0, 0.95) },
    uVignette: { value: 0.42 },
    uShoulder: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSat;
    uniform float uContrast;
    uniform vec3 uLift;
    uniform vec3 uGain;
    uniform float uVignette;
    uniform float uShoulder;
    varying vec2 vUv;
    ${FINITE_GLSL}
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = finite3(c.rgb);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      // Contrast around linear mid-grey, applied gently in log-ish space.
      col = pow(max(col, 0.0) / 0.18, vec3(uContrast)) * 0.18;
      col += uLift * (1.0 - smoothstep(0.0, 0.35, l));
      col *= mix(vec3(1.0), uGain, smoothstep(0.25, 1.1, l));
      vec2 d = vUv - 0.5;
      col *= 1.0 - dot(d, d) * uVignette;
      if (uShoulder > 0.5) {
        // Ultra: roll highlights off by their brightest channel, so stacked blasts keep their colour.
        float m = max(col.r, max(col.g, col.b));
        if (m > 0.78) {
          float t = 0.78 + 0.22 * (1.0 - exp(-(m - 0.78) / 0.7));
          col = mix(col * (t / m), vec3(t), smoothstep(2.0, 18.0, m) * 0.5);
        }
      }
      gl_FragColor = vec4(col, c.a);
    }
  `,
};

const _p = new THREE.Vector3();

/**
 * HDR render + bloom. The scene renders into a half-float target so ability
 * effects brighter than 1.0 (see GLOW in vfx.ts) bleed light, while the
 * toon-shaded world stays below the threshold and keeps its crisp look.
 */
export class PostFX {
  private composer: EffectComposer;
  private renderPass: RenderPass | UltraScenePass;
  readonly bloom: UnrealBloomPass;
  private distortion: ShaderPass;
  readonly grade: ShaderPass;

  constructor(
    private renderer: THREE.WebGLRenderer,
    samples: number,
    private ultra = false,
  ) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      // Ultra's scene pass antialiases in its own target.
      samples: ultra ? 0 : samples,
    });
    this.composer = new EffectComposer(renderer, target);
    this.renderPass = ultra ? new UltraScenePass(samples) : new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.6, 0.42, 1.0);
    this.bloom.materialHighPassFilter.fragmentShader = HIGH_PASS_FRAG;
    this.distortion = new ShaderPass(DistortionShader);
    this.distortion.enabled = false;
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.distortion);
    this.grade = new ShaderPass(GradeShader);
    this.grade.uniforms.uShoulder.value = ultra ? 1 : 0;
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  setStrength(s: number): void {
    this.bloom.strength = s;
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
  }

  /** Project active ripples to screen space for this frame's camera. */
  setRipples(ripples: readonly Ripple[], camera: THREE.Camera, aspect: number): void {
    const u = this.distortion.uniforms;
    let n = 0;
    for (const r of ripples) {
      if (n >= MAX_RIPPLES) break;
      _p.copy(r.pos).project(camera);
      if (_p.z > 1 || Math.abs(_p.x) > 1.6 || Math.abs(_p.y) > 1.6) continue;
      const k = r.t / r.life;
      const ease = 1 - Math.pow(1 - k, 2.2);
      (u.uRipple.value as THREE.Vector4[])[n].set(_p.x * 0.5 + 0.5, _p.y * 0.5 + 0.5, 0.02 + ease * 0.55 * Math.min(1.4, r.strength + 0.3), r.strength * (1 - k) * (1 - k));
      n++;
    }
    u.uCount.value = n;
    u.uAspect.value = aspect;
    this.distortion.enabled = n > 0;
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.ultra) {
      const B = (scene.userData.ultra as UltraEnvironment | undefined)?.look.bloom;
      if (B) {
        this.bloom.strength = B.strength;
        this.bloom.radius = B.radius;
        this.bloom.threshold = B.threshold;
      }
    }
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.composer.render();
  }

  dispose(): void {
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    this.bloom.dispose();
    this.renderPass.dispose();
    void this.renderer;
  }
}
