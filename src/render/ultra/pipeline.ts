import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { FINITE_GLSL } from '../post';
import { NOISE_GLSL } from './noise.glsl';
import type { UltraEnvironment } from './index';

// ============================================================================
// Ultra's scene pass, in place of the plain render pass:
//   1. the floor's mirror image (half resolution, mipmapped for rough stone),
//   2. the scene, multisampled, keeping its depth,
//   3. volumetric fog marched through that depth at half resolution, reading
//      the sun's shadow map so pillars and leaves carve shafts of light,
//   4. both combined, with invalid pixels stopped before bloom sees them.
// ============================================================================

const QUAD_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const FOG_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tDepth;
  uniform sampler2D tShadow;
  uniform float uHasShadow;
  uniform mat4 uShadowMat;
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform vec3 uCam;
  uniform vec3 uSunDir;
  uniform vec3 uSunLight;
  uniform vec3 uFogCol;
  uniform vec4 uFog;     // density, height, deep density, shafts
  uniform vec3 uUnder;
  uniform float uFlash;
  uniform float uTime;
  ${NOISE_GLSL}
  const int STEPS = 26;
  float sunAt(vec3 p) {
    if (uHasShadow < 0.5) return 1.0;
    vec4 c = uShadowMat * vec4(p, 1.0);
    c.xyz /= c.w;
    if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
    return step(c.z - 0.0008, texture2D(tShadow, c.xy).r);
  }
  void main() {
    float z = texture2D(tDepth, vUv).r;
    vec4 v = uInvProj * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
    vec3 view = v.xyz / v.w;
    vec3 dir = (uCamWorld * vec4(view, 0.0)).xyz;
    float dist = length(dir);
    dir /= max(dist, 1e-4);
    float reach = min(dist, 120.0);
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float g = 0.74;
    float mu = dot(dir, uSunDir);
    float phase = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * mu, 1e-3), 1.5) * 0.22 + 0.16;
    vec3 sum = vec3(0.0);
    float through = 1.0;
    float prev = 0.0;
    for (int i = 0; i < STEPS; i++) {
      float k = (float(i) + 1.0) / float(STEPS);
      float t = reach * k * sqrt(k);
      float dt = t - prev;
      vec3 p = uCam + dir * (prev + dt * jitter);
      prev = t;
      float wisps = ebNoise3(p * vec3(0.13, 0.22, 0.13) + vec3(uTime * 0.10, -uTime * 0.03, uTime * 0.06)) * 0.7 + ebNoise3(p * 0.42 - vec3(uTime * 0.16, 0.0, 0.0)) * 0.3;
      float density = uFog.x * (0.30 + exp(-max(p.y, 0.0) / uFog.y) * 2.4 * smoothstep(0.22, 0.75, wisps));
      // Mist pools on the arena; outside, distance haze takes over.
      density *= mix(1.0, 0.12, smoothstep(26.0, 48.0, length(p.xz)));
      density += uFog.z * smoothstep(-8.0, -34.0, p.y) * (0.5 + wisps);
      vec3 light = uFogCol * (0.55 + uFlash * 0.8) + uSunLight * phase * sunAt(p) * uFog.w * 0.42;
      light += uUnder * smoothstep(4.0, -26.0, p.y);
      float keep = exp(-density * dt);
      sum += through * light * (1.0 - keep);
      through *= keep;
    }
    gl_FragColor = vec4(sum, through);
  }
`;

/** Built on demand: post.ts and this file import each other. */
const combineFrag = (): string => /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene;
  uniform sampler2D tDepth;
  uniform sampler2D tFog;
  uniform vec2 uFogTexel;
  uniform float uNear;
  uniform float uFar;
  ${FINITE_GLSL}
  float linear(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
  void main() {
    vec3 col = finite3(texture2D(tScene, vUv).rgb);
    float z = linear(texture2D(tDepth, vUv).r);
    // Smooth the fog without letting it leak across edges.
    vec4 fog = vec4(0.0);
    float total = 0.0;
    for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
      vec2 uv = vUv + (vec2(float(x), float(y)) - 0.5) * uFogTexel;
      float w = exp(-abs(linear(texture2D(tDepth, uv).r) - z) / (0.06 * z + 0.25)) + 1e-4;
      fog += texture2D(tFog, uv) * w;
      total += w;
    }
    fog /= total;
    col = col * fog.a + finite3(fog.rgb);
    // Dozens of glowing effects can pile up on one pixel; ease them toward a ceiling before bloom spreads them.
    float m = max(col.r, max(col.g, col.b));
    if (m > 1.4) col *= (1.4 + 2.2 * (1.0 - exp(-(m - 1.4) / 2.2))) / m;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const quadMaterial = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });

export class UltraScenePass extends Pass {
  scene: THREE.Scene = new THREE.Scene();
  camera: THREE.Camera = new THREE.PerspectiveCamera();
  private readonly target: THREE.WebGLRenderTarget;
  private readonly fogTarget: THREE.WebGLRenderTarget;
  private readonly fog: THREE.ShaderMaterial;
  private readonly combine: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor(samples: number) {
    super();
    this.needsSwap = false;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.fogTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.fog = quadMaterial(FOG_FRAG, {
      tDepth: { value: this.target.depthTexture },
      tShadow: { value: null },
      uHasShadow: { value: 0 },
      uShadowMat: { value: new THREE.Matrix4() },
      uInvProj: { value: new THREE.Matrix4() },
      uCamWorld: { value: new THREE.Matrix4() },
      uCam: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunLight: { value: new THREE.Color() },
      uFogCol: { value: new THREE.Color() },
      uFog: { value: new THREE.Vector4() },
      uUnder: { value: new THREE.Color() },
      uFlash: { value: 0 },
      uTime: { value: 0 },
    });
    this.combine = quadMaterial(combineFrag(), {
      tScene: { value: this.target.texture },
      tDepth: { value: this.target.depthTexture },
      tFog: { value: this.fogTarget.texture },
      uFogTexel: { value: new THREE.Vector2() },
      uNear: { value: 0.1 },
      uFar: { value: 900 },
    });
    this.quad = new FullScreenQuad(this.fog);
  }

  override setSize(w: number, h: number): void {
    const W = Math.max(1, Math.round(w));
    const H = Math.max(1, Math.round(h));
    this.target.setSize(W, H);
    const fw = Math.max(1, Math.ceil(W / 2));
    const fh = Math.max(1, Math.ceil(H / 2));
    this.fogTarget.setSize(fw, fh);
    (this.combine.uniforms.uFogTexel.value as THREE.Vector2).set(1 / fw, 1 / fh);
  }

  override render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const env = this.scene.userData.ultra as UltraEnvironment | undefined;
    const camera = this.camera as THREE.PerspectiveCamera;
    if (!env) {
      renderer.setRenderTarget(read);
      renderer.clear();
      renderer.render(this.scene, camera);
      return;
    }
    env.mirror.render(renderer, this.scene, camera, this.target.width, this.target.height);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, camera);

    const u = this.fog.uniforms;
    env.fogUniforms(u);
    (u.uInvProj.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
    (u.uCamWorld.value as THREE.Matrix4).copy(camera.matrixWorld);
    (u.uCam.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld);
    this.quad.material = this.fog;
    renderer.setRenderTarget(this.fogTarget);
    this.quad.render(renderer);

    this.combine.uniforms.uNear.value = camera.near;
    this.combine.uniforms.uFar.value = camera.far;
    this.quad.material = this.combine;
    renderer.setRenderTarget(read);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.fogTarget.dispose();
    this.fog.dispose();
    this.combine.dispose();
    this.quad.dispose();
  }
}

// ---------------------------------------------------------------------------
// Planar reflection of everything above the arena floor (the plane y = 0).
// ---------------------------------------------------------------------------
const _plane = new THREE.Plane();
const _clip = new THREE.Vector4();
const _q = new THREE.Vector4();
const _look = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _rot = new THREE.Matrix4();

export class PlanarMirror {
  readonly uniforms = { tReflect: { value: null as THREE.Texture | null }, uReflectMat: { value: new THREE.Matrix4() } };
  /** Left out of the mirror image: the floor itself and things the mirror doesn't need. */
  readonly hide: THREE.Object3D[] = [];
  private readonly target: THREE.WebGLRenderTarget;
  private readonly cam = new THREE.PerspectiveCamera();

  constructor() {
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.uniforms.tReflect.value = this.target.texture;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, w: number, h: number): void {
    camera.updateMatrixWorld();
    _pos.setFromMatrixPosition(camera.matrixWorld);
    if (_pos.y <= 0.02) return;
    const tw = Math.max(1, Math.ceil(w / 2));
    const th = Math.max(1, Math.ceil(h / 2));
    if (this.target.width !== tw || this.target.height !== th) this.target.setSize(tw, th);

    const cam = this.cam;
    _rot.extractRotation(camera.matrixWorld);
    _look.set(0, 0, -1).applyMatrix4(_rot).add(_pos);
    cam.position.set(_pos.x, -_pos.y, _pos.z);
    cam.up.set(0, 1, 0).applyMatrix4(_rot);
    cam.up.y *= -1;
    cam.lookAt(_look.x, -_look.y, _look.z);
    cam.near = camera.near;
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    this.uniforms.uReflectMat.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix)
      .multiply(cam.matrixWorldInverse);

    // Oblique near plane: nothing below the floor leaks into the mirror.
    _plane.set(_look.set(0, 1, 0), 0).applyMatrix4(cam.matrixWorldInverse);
    _clip.set(_plane.normal.x, _plane.normal.y, _plane.normal.z, _plane.constant);
    const P = cam.projectionMatrix.elements;
    _q.set((Math.sign(_clip.x) + P[8]) / P[0], (Math.sign(_clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]);
    _clip.multiplyScalar(2 / _clip.dot(_q));
    P[2] = _clip.x;
    P[6] = _clip.y;
    P[10] = _clip.z + 1;
    P[14] = _clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    const was = this.hide.map((o) => o.visible);
    for (const o of this.hide) o.visible = false;
    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.shadowMap.autoUpdate = auto;
    this.hide.forEach((o, i) => (o.visible = was[i]));
  }

  dispose(): void {
    this.target.dispose();
  }
}
