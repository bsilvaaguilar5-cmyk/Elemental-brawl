import * as THREE from 'three';
import { clamp } from '../core/math';
import type { App } from '../core/app';
import type { Match } from './match';

// ============================================================================
// Photo mode (from the pause menu): the match stays frozen while a free
// camera flies around it. Filters tint the view, P saves a PNG.
// ============================================================================

export const PHOTO_FILTERS: [string, string][] = [
  ['Natural', ''],
  ['Vivid', 'saturate(1.45) contrast(1.08)'],
  ['Noir', 'grayscale(1) contrast(1.35)'],
  ['Sepia', 'sepia(0.85) contrast(1.05)'],
  ['Dream', 'saturate(1.25) brightness(1.08) hue-rotate(-12deg)'],
  ['Retro', 'contrast(1.2) saturate(0.7) hue-rotate(18deg)'],
];

const SPEED = 9;
const LOOK = 0.0045;

export class PhotoMode {
  private keys = new Set<string>();
  private yaw: number;
  private pitch: number;
  private roll = 0;
  private fov: number;
  private pos: THREE.Vector3;
  private filter = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private el: HTMLDivElement;
  private hidden = false;
  private off: (() => void)[] = [];
  /** Called when the player leaves photo mode (Esc or the Back button). */
  onExit: (() => void) | null = null;

  constructor(
    private app: App,
    private m: Match,
  ) {
    const cam = m.camRig.camera;
    const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ');
    this.yaw = e.y;
    this.pitch = e.x;
    this.fov = cam.fov;
    this.pos = cam.position.clone();
    this.el = document.createElement('div');
    this.el.className = 'photo-ui';
    app.ui.appendChild(this.el);
    this.render();
    const on = <K extends keyof WindowEventMap>(t: K, fn: (e: WindowEventMap[K]) => void, target: Window | HTMLElement = window) => {
      target.addEventListener(t, fn as EventListener, { capture: true });
      this.off.push(() => target.removeEventListener(t, fn as EventListener, { capture: true }));
    };
    on('keydown', (e) => {
      this.keys.add(e.code);
      if (/^Digit[1-6]$/.test(e.code)) this.setFilter(Number(e.code.slice(5)) - 1);
      else if (e.code === 'KeyF') this.setFilter((this.filter + 1) % PHOTO_FILTERS.length);
      else if (e.code === 'KeyH') {
        this.hidden = !this.hidden;
        this.el.classList.toggle('hide', this.hidden);
      } else if (e.code === 'KeyP' || e.code === 'Enter') this.capture();
      else if (e.code === 'KeyR') this.roll = 0;
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    on('keyup', (e) => this.keys.delete(e.code));
    on('mousedown', (e) => {
      if ((e.target as HTMLElement).closest?.('.photo-ui button')) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    on('mouseup', () => (this.dragging = false));
    on('mousemove', (e) => {
      if (!this.dragging) return;
      this.yaw -= (e.clientX - this.lastX) * LOOK;
      this.pitch = clamp(this.pitch - (e.clientY - this.lastY) * LOOK, -1.5, 1.5);
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    on('wheel', (e) => {
      this.fov = clamp(this.fov + Math.sign(e.deltaY) * 3, 18, 100);
      this.render();
    });
  }

  private setFilter(i: number): void {
    this.filter = i;
    this.app.canvas.style.filter = PHOTO_FILTERS[i][1];
    this.render();
  }

  private render(): void {
    const btns = PHOTO_FILTERS.map(([n], i) => `<button data-f="${i}" class="${i === this.filter ? 'on' : ''}">${i + 1} ${n}</button>`).join('');
    this.el.innerHTML = `<div class="ph-top"><b>PHOTO MODE</b><span>FOV ${Math.round(this.fov)}°</span></div>
      <div class="ph-filters">${btns}</div>
      <div class="ph-help">Drag to look · WASD move · Q / E down / up · Shift faster · Z / C tilt · Scroll zoom · 1–6 filter · H hide · <b>P save photo</b> · Esc back</div>
      <div class="ph-btns"><button class="save">SAVE PHOTO</button><button class="exit">BACK</button></div>`;
    this.el.querySelectorAll<HTMLButtonElement>('[data-f]').forEach((b) => b.addEventListener('click', () => this.setFilter(Number(b.dataset.f))));
    this.el.querySelector('.save')!.addEventListener('click', () => this.capture());
    this.el.querySelector('.exit')!.addEventListener('click', () => this.onExit?.());
  }

  /** Fly the camera; called by Match.render instead of the follow camera. */
  update(dt: number): void {
    const k = this.keys;
    const sp = SPEED * (k.has('ShiftLeft') || k.has('ShiftRight') ? 2.5 : 1) * dt;
    const fwd = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    if (k.has('KeyW')) this.pos.addScaledVector(fwd, sp);
    if (k.has('KeyS')) this.pos.addScaledVector(fwd, -sp);
    if (k.has('KeyD')) this.pos.addScaledVector(right, sp);
    if (k.has('KeyA')) this.pos.addScaledVector(right, -sp);
    if (k.has('KeyE') || k.has('Space')) this.pos.y += sp;
    if (k.has('KeyQ')) this.pos.y -= sp;
    if (k.has('KeyZ')) this.roll += dt * 0.8;
    if (k.has('KeyC')) this.roll -= dt * 0.8;
    // Stay near the arena.
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > 60) this.pos.multiplyScalar(60 / r);
    this.pos.y = clamp(this.pos.y, -6, 40);
    const cam = this.m.camRig.camera;
    cam.position.copy(this.pos);
    cam.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }

  /** Render one frame and save it (with the current filter baked in) as a PNG. */
  capture(): void {
    const app = this.app;
    const m = this.m;
    this.update(0);
    app.renderScene(m.scene, m.camRig.camera);
    const src = app.canvas;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const g = c.getContext('2d')!;
    g.filter = PHOTO_FILTERS[this.filter][1] || 'none';
    g.drawImage(src, 0, 0);
    c.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const d = new Date();
      a.download = `elemental-brawl-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
    // Shutter flash.
    const flash = document.createElement('div');
    flash.className = 'photo-flash';
    app.ui.appendChild(flash);
    setTimeout(() => flash.remove(), 450);
    app.audio.play('uiClick', { vol: 0.9, pitch: 1.6 });
  }

  dispose(): void {
    for (const f of this.off) f();
    this.el.remove();
    this.app.canvas.style.filter = '';
  }
}
