// Action-pose cutouts of every fighter for the menus: each rig is posed mid-strike,
// framed automatically and rendered once to a transparent image.
import * as THREE from 'three';
import { AnimController, type AnimName } from '../render/anims';
import { ELEMENT_COLORS } from '../render/vfx';
import type { CharacterDef } from '../characters/types';
import type { CharId } from '../combat/types';

/** Signature pose per fighter: a strike frozen at its most dynamic moment. */
const POSES: Partial<Record<CharId, { anim: AnimName; k: number; yaw: number }>> = {
  vesta: { anim: 'uppercut', k: 0.75, yaw: -0.55 },
  nerissa: { anim: 'palm', k: 0.8, yaw: -0.6 },
  gorran: { anim: 'heavyPunch', k: 0.8, yaw: -0.5 },
  juno: { anim: 'risingKnee', k: 0.7, yaw: -0.65 },
  tamsin: { anim: 'kick', k: 0.8, yaw: -0.7 },
  halvard: { anim: 'shoulder', k: 0.8, yaw: -0.55 },
  vesper: { anim: 'clawSwipe', k: 0.75, yaw: -0.6 },
  briar: { anim: 'hammerFist', k: 0.7, yaw: -0.5 },
  paragon: { anim: 'dashPunch', k: 0.8, yaw: -0.5 },
  kaelen: { anim: 'dashPunch', k: 0.7, yaw: -0.75 },
  sora: { anim: 'castTwo', k: 0.8, yaw: -0.5 },
  magnus: { anim: 'hammerFist', k: 0.75, yaw: -0.45 },
  zephyrine: { anim: 'castForward', k: 0.8, yaw: -0.6 },
  mateo: { anim: 'heavyPunch', k: 0.8, yaw: -0.55 },
};

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let rim: THREE.DirectionalLight | null = null;
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
const cache = new Map<string, string>();

function setup(): void {
  const canvas = document.createElement('canvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff0e0, 0x4a3a5a, 1.5));
  const key = new THREE.DirectionalLight(0xfff4e4, 2.4);
  key.position.set(-3, 5, 5);
  scene.add(key);
  rim = new THREE.DirectionalLight(0xffffff, 2.2);
  rim.position.set(4, 3, -4);
  scene.add(rim);
}

/** Transparent cutout of a fighter mid-strike (data URL, cached). */
export function portrait(def: CharacterDef, w = 360, h = 440): string {
  const key = `${def.id}-${def.rev ?? 0}-${w}x${h}`;
  const hit = cache.get(key);
  if (hit) return hit;
  if (!renderer) setup();
  const r = renderer!;
  const sc = scene!;
  rim!.color.setHex(ELEMENT_COLORS[def.element].light);
  const rig = def.buildRig(false);
  const holder = new THREE.Group();
  holder.add(rig.root);
  sc.add(holder);
  const pose = POSES[def.id] ?? { anim: def.m1[3].anim, k: 0.75, yaw: -0.5 };
  holder.rotation.y = pose.yaw;
  const anim = new AnimController(rig);
  // Settle the damped blend onto the frozen strike frame.
  for (let i = 0; i < 40; i++) {
    anim.update(1 / 30, {
      state: 'move',
      stunKind: 'hit',
      speed: 0,
      sprinting: false,
      grounded: true,
      vy: 0,
      blocking: false,
      hovering: false,
      stateTime: i / 30,
      move: { anim: pose.anim, phase: 'active', progress: pose.k },
      victory: false,
    });
    rig.update(1 / 30);
  }
  holder.updateMatrixWorld(true);
  // Frame the body: fit the bounding box into the view with a little headroom.
  const box = new THREE.Box3().setFromObject(rig.root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  camera.aspect = w / h;
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const fitH = (size.y * 1.04) / 2 / Math.tan(fov / 2);
  const fitW = (Math.max(size.x, size.z) * 1.04) / 2 / Math.tan(fov / 2) / camera.aspect;
  const dist = Math.max(fitH, fitW) + size.z * 0.5;
  // Slightly low, heroic angle.
  camera.position.set(center.x, center.y - size.y * 0.12, center.z + dist);
  camera.lookAt(center.x, center.y - size.y * 0.02, center.z);
  camera.updateProjectionMatrix();
  r.setSize(w, h, false);
  r.render(sc, camera);
  const url = r.domElement.toDataURL('image/png');
  sc.remove(holder);
  rig.dispose();
  cache.set(key, url);
  return url;
}
