import { viewport } from '../core/viewport';
import * as THREE from 'three';
import { setAccent } from './theme';
import { setRigSkin, type SkinId } from '../characters/skins';
import { AnimController, type AnimInput, type AnimName } from '../render/anims';
import { ELEMENT_COLORS } from '../render/vfx';
import { toonMaterial, outlineMaterial, addOutlineNormals } from '../render/toon';
import type { Rig } from '../render/rig';
import type { CharacterDef } from '../characters/types';
import { ContactShadow } from '../render/contact';

/** Length of a showcased move in the preview (seconds). */
const SHOW_DUR = 0.95;

/**
 * A showcased move at overall progress k (0..1), with real phase timings so
 * flips and cartwheels finish their full turn instead of stalling upside down.
 */
function showMove(anim: AnimName, k: number): NonNullable<AnimInput['move']> {
  const su = SHOW_DUR * 0.3;
  const ac = SHOW_DUR * 0.18;
  const el = SHOW_DUR - su - ac;
  const t = k * SHOW_DUR;
  const phase = t < su ? 'startup' : t < su + ac ? 'active' : 'endlag';
  const progress = phase === 'startup' ? t / su : phase === 'active' ? (t - su) / ac : (t - su - ac) / el;
  return { anim, phase, progress: Math.min(1, progress), t, startup: su, active: ac, endlag: el };
}

/** Small standalone renderer showing a rotating character on a pedestal. */
export class CharacterPreview {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private holder = new THREE.Group();
  private rig: Rig | null = null;
  private anim: AnimController | null = null;
  private ring: THREE.Mesh;
  private ringMat: THREE.MeshBasicMaterial;
  private t = 0;
  private showT = 0;
  private showIdx = 0;
  private showcase: AnimName[] = [];
  private yaw = 0;
  private dragging = false;
  private lastX = 0;
  private running = false;
  private raf = 0;
  private last = 0;
  private particles: THREE.Points;
  private pVel: Float32Array;
  /** What the figure does between showcase moves. */
  pose: 'showcase' | 'idle' | 'victory' | 'run' | 'block' = 'showcase';
  private oneShot: { anim: AnimName; t: number } | null = null;
  private camDist = 7.2;
  private camY = 1.0;
  private wantDist = 7.2;
  private wantY = 1.0;
  private awakenedOn = false;
  /** Turntable rotation (off: the figure holds the angle it was dragged to). */
  spin = true;
  private def: CharacterDef | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'preview-canvas';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(new THREE.HemisphereLight(0xffe0c0, 0x5a3a6a, 1.4));
    const key = new THREE.DirectionalLight(0xfff0d8, 2.2);
    key.position.set(3, 5, 4);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xff9a6a, 1.6);
    rim.position.set(-4, 3, -4);
    this.scene.add(rim);
    this.scene.add(this.holder);
    // Pedestal
    const ped = new THREE.CylinderGeometry(1.3, 1.45, 0.4, 8).toNonIndexed();
    ped.computeVertexNormals();
    addOutlineNormals(ped);
    const pm = new THREE.Mesh(ped, toonMaterial(0x6a5458));
    pm.position.y = -0.2;
    pm.add(new THREE.Mesh(ped, outlineMaterial(0x140a10, 0.03)));
    this.scene.add(pm);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.32, 48), this.ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.01;
    this.scene.add(this.ring);
    const contact = new ContactShadow(0.7, 0.6);
    contact.place(0, 0, 0, 0);
    this.scene.add(contact.mesh);
    // Floating motes
    const n = 60;
    const pos = new Float32Array(n * 3);
    this.pVel = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 3;
      pos[i * 3 + 1] = Math.random() * 3;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 3;
      this.pVel[i] = 0.2 + Math.random() * 0.5;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.particles = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.06, color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.scene.add(this.particles);
    this.camera.position.set(0, 1.5, 7.2);
    this.camera.lookAt(0, 1.0, 0);
    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastX = viewport.toPage(e.clientX, e.clientY).x;
    });
    window.addEventListener('pointerup', () => (this.dragging = false));
    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.yaw += (viewport.toPage(e.clientX, e.clientY).x - this.lastX) * 0.01;
      this.lastX = viewport.toPage(e.clientX, e.clientY).x;
    });
  }

  setCharacter(def: CharacterDef, skin: SkinId = 'classic'): void {
    setAccent(def.element);
    if (this.rig) {
      this.holder.remove(this.rig.root);
      this.rig.dispose();
    }
    setRigSkin(skin === 'classic' || skin === 'rival' ? null : skin);
    try {
      this.rig = def.buildRig(skin === 'rival');
    } finally {
      setRigSkin(null);
    }
    this.holder.add(this.rig.root);
    this.anim = new AnimController(this.rig);
    const ec = ELEMENT_COLORS[def.element];
    this.ringMat.color.setHex(ec.light);
    (this.particles.material as THREE.PointsMaterial).color.setHex(ec.light);
    this.showcase = [def.m1[0].anim, def.m1[1].anim, ...def.skills.map((s) => s.anim), def.m1[3].anim];
    this.showIdx = 0;
    this.showT = 1.2;
    this.def = def;
    this.rig.setAwakened(this.awakenedOn, ec.light);
  }

  /** Play one attack animation right away (ability preview). */
  play(anim: AnimName): void {
    this.oneShot = { anim, t: 0 };
  }

  /** 0 = full body, 1 = face close-up. */
  private baseDist = 7.2;
  private baseY = 1.0;
  private zoom = 0;

  setZoom(z: number): void {
    this.zoom = z;
    this.wantDist = this.baseDist - z * (this.baseDist - 2.6);
    this.wantY = this.baseY + z * (1.75 - this.baseY);
  }

  /** Pull the default camera in or out (close-ups and wide shots). */
  setFraming(dist: number, y: number): void {
    this.baseDist = this.camDist = dist;
    this.baseY = this.camY = y;
    this.setZoom(this.zoom);
  }

  setAwakened(on: boolean): void {
    this.awakenedOn = on;
    if (this.rig && this.def) this.rig.setAwakened(on, ELEMENT_COLORS[this.def.element].light);
  }

  setMoteColor(hex: number): void {
    (this.particles.material as THREE.PointsMaterial).color.setHex(hex);
  }

  /** Show or hide the pedestal's ambient motes (hidden while an aura is on). */
  setMotes(on: boolean): void {
    this.particles.visible = on;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const loop = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.frame(dt);
    };
    loop();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private frame(dt: number): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === 0 || h === 0) return;
    if (this.canvas.width !== Math.floor(w * this.renderer.getPixelRatio()) || this.canvas.height !== Math.floor(h * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.t += dt;
    this.camDist += (this.wantDist - this.camDist) * Math.min(1, dt * 6);
    this.camY += (this.wantY - this.camY) * Math.min(1, dt * 6);
    this.camera.position.set(0, this.camY + 0.5, this.camDist);
    this.camera.lookAt(0, this.camY, 0);
    if (!this.dragging && this.spin) this.yaw += dt * 0.5;
    this.holder.rotation.y = this.yaw;
    this.ring.scale.setScalar(1 + Math.sin(this.t * 3) * 0.03);
    const pos = this.particles.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + this.pVel[i] * dt;
      if (y > 3) y = 0;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    if (this.rig && this.anim) {
      this.rig.motion.facing = this.yaw;
      this.rig.update(dt);
      this.showT -= dt;
      let move: AnimInput['move'] = null;
      // Every few seconds, play a showcase attack.
      const cycle = this.pose === 'showcase' ? this.showT : SHOW_DUR + 1;
      if (this.oneShot) {
        this.oneShot.t += dt;
        const k = this.oneShot.t / SHOW_DUR;
        if (k >= 1) this.oneShot = null;
        else move = showMove(this.oneShot.anim, k);
      } else if (cycle < SHOW_DUR && cycle > 0) {
        move = showMove(this.showcase[this.showIdx % this.showcase.length], 1 - cycle / SHOW_DUR);
      } else if (cycle <= 0) {
        this.showT = 2.6;
        this.showIdx++;
      }
      this.anim.update(dt, {
        state: move ? 'move' : 'free',
        stunKind: 'hit',
        speed: !move && this.pose === 'run' ? 8 : 0,
        sprinting: false,
        grounded: true,
        vy: 0,
        blocking: !move && this.pose === 'block',
        hovering: false,
        stateTime: this.t,
        move,
        victory: !move && this.pose === 'victory',
      });
    }
    this.renderer.render(this.scene, this.camera);
  }
}
