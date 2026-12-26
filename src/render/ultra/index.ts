import * as THREE from 'three';
import type { StageDef } from '../../world/stages';
import { SHARED } from '../toon';
import type { SkyHandle } from '../sky';
import { createEnv, type EnvUniforms } from './env';
import { ULTRA_LOOK, type UltraLook } from './look';
import { Terrain } from './terrain';
import { Sea, Waterfalls } from './water';
import { CloudSea, Forest, Grass, PlanterCrowns, type ForestPlan } from './foliage';
import { floorSurface, patchMaterial, propSurface } from './surfaces';
import { PlanarMirror } from './pipeline';
import { SKIN_LIGHT } from './skin';

// ============================================================================
// The Ultra environment: everything the highest quality adds to a stage. It is
// built when a match starts on Ultra (or the player switches to it) and taken
// apart again when they switch away, leaving the standard scene untouched.
// Purely visual: it never touches physics, combat or random match state.
// ============================================================================

/** The parts of the standard scene Ultra builds on. */
export interface UltraHost {
  scene: THREE.Scene;
  sky: SkyHandle;
  sun: THREE.DirectionalLight;
  dome: THREE.Object3D;
  stage: StageDef;
  arenaRadius: number;
  /** Wood tones of the stage's props (exact vertex colours). */
  woods: number[];
}

interface Part {
  dispose(): void;
}

export class UltraEnvironment {
  readonly mirror = new PlanarMirror();
  readonly look: UltraLook;
  private readonly env: EnvUniforms;
  private readonly parts: Part[] = [];
  private readonly added: THREE.Object3D[] = [];
  private readonly hidden: THREE.Object3D[] = [];
  private readonly patched: THREE.Material[] = [];
  private readonly fogColor: THREE.Color;
  private readonly fogUnder: THREE.Color;
  private readonly seal: THREE.MeshBasicMaterial;
  private readonly sealColor: THREE.Color;

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly host: UltraHost,
  ) {
    const { scene, stage, sky } = host;
    const look = (this.look = ULTRA_LOOK[stage.id]);
    const env = (this.env = createEnv(stage));
    // Lightning tints the sky; share the live colours so water and haze flash too.
    env.uSkyTop = sky.uniforms.top;
    env.uSkyMid = sky.uniforms.mid;
    this.fogColor = new THREE.Color(look.fog.color);
    this.fogUnder = new THREE.Color(look.fog.under[0]).multiplyScalar(look.fog.under[1]);

    // The stand-in scenery steps aside.
    for (const o of sky.standIns) {
      if (!o.visible) continue;
      o.visible = false;
      this.hidden.push(o);
    }
    sky.uniforms.uDetail.value = 1;

    // Waterfalls get a cliff each, in the same slots volcanoes use.
    const landmarks = sky.falls.length ? sky.falls.map((f) => ({ x: f.x, z: f.z, h: 45, r: 1 })) : sky.volcanoes;
    const terrain = new Terrain(renderer, stage, look, env, landmarks);
    this.add(terrain, terrain.mesh);
    const height = terrain.height.texture;
    const shade = terrain.shade.texture;
    const forest = (plan: Partial<ForestPlan>): void => {
      const F = look.foliage;
      const f = new Forest(look, env, height, shade, { leaf: F.leaf, count: F.forest, scale: F.forestScale, tints: F.crown, r0: look.terrain.inner - 4, r1: 285, low: -999, high: 999, slope: 0.6, squash: 1, ...plan });
      this.add(f, f.mesh);
    };
    const clouds = (n: number): void => {
      const c = new CloudSea(look, env, n);
      this.add(c, c.mesh);
      this.mirror.hide.push(c.mesh);
    };
    const sea = (kind: 'water' | 'lava', level: number, shallow = 0, deep = 0): void => {
      const s = new Sea(renderer, kind, level, { shallow, deep }, look, env, height);
      this.add(s, s.mesh);
      this.mirror.hide.push(s.mesh);
    };
    switch (stage.id) {
      case 'plaza':
        clouds(300);
        forest({ low: -34, slope: 0.74 });
        break;
      case 'caldera':
        sea('lava', -33);
        break;
      case 'frostfall':
        sea('water', -40, 0x3a88a8, 0x06182e);
        forest({ low: -38, high: 24, slope: 0.72, squash: 2.4 });
        break;
      case 'stormspire':
        clouds(280);
        break;
      case 'verdant':
        sea('water', -46, 0x3f8a72, 0x0e3a3c);
        {
          const falls = new Waterfalls(renderer, sky.falls, look, env);
          this.add(falls, falls.group);
        }
        forest({ low: -44, slope: 0.6 });
        forest({ count: 420, scale: 9, r0: 30, r1: 108, low: -40, squash: 0.8, canopy: true });
        break;
      case 'throne':
        clouds(260);
        break;
    }

    const crowns = new PlanterCrowns(scene, look, env);
    this.parts.push(crowns);
    if (look.foliage.grassCount) {
      const grass = new Grass(look, env, host.arenaRadius, stage.id === 'verdant' ? 19 : 22);
      this.add(grass, grass.mesh);
      this.mirror.hide.push(grass.mesh);
    }

    // Existing surfaces.
    const floor = scene.getObjectByName('arena-floor') as THREE.Mesh | undefined;
    if (floor) {
      const mat = floor.material as THREE.Material;
      patchMaterial(mat, 'ultra-floor', floorSurface(renderer, look, env, this.mirror.uniforms, stage.iceFrom));
      this.patched.push(mat);
    }
    const settle = stage.id === 'frostfall' ? { color: 0xf4faff, amount: 0.85 } : stage.id === 'verdant' ? { color: 0x5f9038, amount: 0.5 } : { color: look.floor.dust, amount: 0.25 };
    patchMaterial(SHARED.toonVC, 'ultra-prop', propSurface(renderer, host.woods, settle));
    this.patched.push(SHARED.toonVC);
    for (const name of ['arena-floor', 'arena-base', 'arena-emblem', 'arena-decor', 'arena-under']) {
      const o = scene.getObjectByName(name);
      if (o) this.mirror.hide.push(o);
    }
    this.mirror.hide.push(host.dome);

    // A ring of light around the centre emblem, breathing slowly (it blooms).
    this.sealColor = new THREE.Color(stage.accent);
    this.seal = new THREE.MeshBasicMaterial({ color: this.sealColor, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.62, 3.72, 96).rotateX(-Math.PI / 2), this.seal);
    ring.position.y = 0.022;
    this.add({ dispose: () => (ring.geometry.dispose(), this.seal.dispose()) }, ring);
    this.mirror.hide.push(ring);

    SKIN_LIGHT.value = 1;
    scene.userData.ultra = this;
  }

  private add(part: Part, mesh: THREE.Object3D): void {
    this.parts.push(part);
    this.added.push(mesh);
    this.host.scene.add(mesh);
  }

  update(dt: number): void {
    const t = (this.env.uTime.value += dt);
    this.env.uFlash.value = this.host.sky.flash;
    this.seal.color.copy(this.sealColor).multiplyScalar(1.5 + Math.sin(t * 1.4) * 0.5);
  }

  /** Feeds the volumetric fog pass. */
  fogUniforms(u: Record<string, THREE.IUniform>): void {
    const F = this.look.fog;
    const shadow = this.host.sun.shadow;
    const depth = this.host.sun.castShadow ? (shadow.map?.depthTexture ?? null) : null;
    u.tShadow.value = depth;
    u.uHasShadow.value = depth ? 1 : 0;
    (u.uShadowMat.value as THREE.Matrix4).copy(shadow.matrix);
    // Shafts run along the shadow-casting sun, which stands higher than the painted one.
    (u.uSunDir.value as THREE.Vector3).subVectors(this.host.sun.position, this.host.sun.target.position).normalize();
    (u.uSunLight.value as THREE.Color).copy(this.host.sun.color).multiplyScalar(this.host.sun.intensity);
    (u.uFogCol.value as THREE.Color).copy(this.fogColor);
    (u.uFog.value as THREE.Vector4).set(F.density, F.height, F.deep, F.shafts);
    (u.uUnder.value as THREE.Color).copy(this.fogUnder);
    u.uFlash.value = this.env.uFlash.value;
    u.uTime.value = this.env.uTime.value;
  }

  dispose(): void {
    const { scene, sky } = this.host;
    delete scene.userData.ultra;
    SKIN_LIGHT.value = 0;
    for (const o of this.added) scene.remove(o);
    for (const p of this.parts) p.dispose();
    for (const o of this.hidden) o.visible = true;
    for (const m of this.patched) patchMaterial(m, null);
    sky.uniforms.uDetail.value = 0;
    this.mirror.dispose();
  }
}
