import * as THREE from 'three';
import type { StageDef } from '../../world/stages';

/** Uniforms every Ultra environment shader shares (one object, updated once per frame). */
export interface EnvUniforms {
  [name: string]: THREE.IUniform;
  uTime: { value: number };
  uFlash: { value: number };
  uSkyTop: { value: THREE.Color };
  uSkyMid: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uSkyBelow: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uSunCol: { value: THREE.Color };
  uSunLight: { value: THREE.Color };
  uHemiSky: { value: THREE.Color };
  uHemiGround: { value: THREE.Color };
}

export function createEnv(stage: StageDef): EnvUniforms {
  const S = stage.sky;
  const L = stage.light;
  const amb = new THREE.Color(0xffffff).multiplyScalar(L.ambient * Math.PI);
  return {
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uSkyTop: { value: new THREE.Color(S.top) },
    uSkyMid: { value: new THREE.Color(S.mid) },
    uSkyHorizon: { value: new THREE.Color(S.horizon) },
    uSkyBelow: { value: new THREE.Color(S.below) },
    uSunDir: { value: S.sunDir.clone() },
    uSunCol: { value: new THREE.Color(S.sun) },
    // Same light the arena gets, in the units these shaders use.
    uSunLight: { value: new THREE.Color(L.sun).multiplyScalar(L.sunI * 1.15) },
    uHemiSky: { value: new THREE.Color(L.sky).multiplyScalar(L.hemi).add(amb.clone().multiplyScalar(0.32)) },
    uHemiGround: { value: new THREE.Color(L.ground).multiplyScalar(L.hemi).add(amb.clone().multiplyScalar(0.32)) },
  };
}
