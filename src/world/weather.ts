import * as THREE from 'three';
import { rand, TAU } from '../core/math';
import type { WeatherKind } from './stages';

// ============================================================================
// Ambient weather: a few hundred CPU-simulated motes kept in a box around the
// camera focus (embers rising, snow drifting, rain streaking, fireflies
// wandering). It owns its buffers, so it never competes with combat effects.
// ============================================================================

const HALF = 26;
const HEIGHT = 22;

function dotTexture(soft: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(soft ? 0.25 : 0.55, 'rgba(255,255,255,0.85)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Weather {
  private obj: THREE.Points | THREE.LineSegments | null = null;
  private pos!: Float32Array;
  private vel!: Float32Array;
  private phase!: Float32Array;
  private n = 0;
  private time = 0;
  private center = new THREE.Vector3();

  constructor(
    private scene: THREE.Scene,
    readonly kind: WeatherKind,
    density: number,
  ) {
    if (kind === 'none') return;
    const base = kind === 'rain' ? 700 : kind === 'snow' ? 650 : kind === 'embers' ? 420 : kind === 'motes' ? 260 : 160;
    this.n = Math.max(40, Math.round(base * density));
    const n = this.n;
    const verts = kind === 'rain' ? n * 2 : n;
    this.pos = new Float32Array(verts * 3);
    this.vel = new Float32Array(n * 3);
    this.phase = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    for (let i = 0; i < n; i++) this.respawn(i, true);
    if (kind === 'rain') {
      const mat = new THREE.LineBasicMaterial({ color: 0xa8c0e0, transparent: true, opacity: 0.55, depthWrite: false });
      this.obj = new THREE.LineSegments(geo, mat);
    } else {
      const colors: Record<Exclude<WeatherKind, 'none' | 'rain'>, number> = { embers: 0xff8a3a, snow: 0xffffff, fireflies: 0xd8ff6a, motes: 0xc88aff };
      const mat = new THREE.PointsMaterial({
        color: new THREE.Color(colors[kind]).multiplyScalar(kind === 'snow' ? 1 : 2.2),
        size: kind === 'snow' ? 0.22 : kind === 'embers' ? 0.16 : 0.32,
        map: dotTexture(kind !== 'snow'),
        transparent: true,
        depthWrite: false,
        blending: kind === 'snow' ? THREE.NormalBlending : THREE.AdditiveBlending,
        toneMapped: kind === 'snow',
      });
      this.obj = new THREE.Points(geo, mat);
    }
    this.obj.frustumCulled = false;
    this.obj.renderOrder = 4;
    scene.add(this.obj);
  }

  private respawn(i: number, anywhere: boolean): void {
    const p = this.pos;
    const v = this.vel;
    const k = this.kind === 'rain' ? i * 6 : i * 3;
    const x = this.center.x + rand(-HALF, HALF);
    const z = this.center.z + rand(-HALF, HALF);
    let y: number;
    switch (this.kind) {
      case 'embers':
      case 'motes':
        y = anywhere ? rand(-2, HEIGHT) : rand(-3, 0);
        v[i * 3] = rand(-0.4, 0.4);
        v[i * 3 + 1] = rand(1.2, 3.2);
        v[i * 3 + 2] = rand(-0.4, 0.4);
        break;
      case 'snow':
        y = anywhere ? rand(0, HEIGHT) : HEIGHT;
        v[i * 3] = rand(-0.4, 0.4);
        v[i * 3 + 1] = -rand(0.8, 1.6);
        v[i * 3 + 2] = rand(-0.4, 0.4);
        break;
      case 'rain':
        y = anywhere ? rand(0, HEIGHT) : HEIGHT;
        v[i * 3] = 2.5;
        v[i * 3 + 1] = -rand(24, 30);
        v[i * 3 + 2] = 1.2;
        break;
      default:
        y = rand(0.5, 6);
        v[i * 3] = rand(-0.6, 0.6);
        v[i * 3 + 1] = rand(-0.2, 0.2);
        v[i * 3 + 2] = rand(-0.6, 0.6);
    }
    this.phase[i] = rand(0, TAU);
    p[k] = x;
    p[k + 1] = y;
    p[k + 2] = z;
    if (this.kind === 'rain') {
      p[k + 3] = x - 0.06;
      p[k + 4] = y + 0.9;
      p[k + 5] = z - 0.03;
    }
  }

  update(dt: number, focus: THREE.Vector3 | null): void {
    if (!this.obj) return;
    this.time += dt;
    if (focus) this.center.lerp(focus, Math.min(1, dt * 2));
    const p = this.pos;
    const v = this.vel;
    const c = this.center;
    const rain = this.kind === 'rain';
    for (let i = 0; i < this.n; i++) {
      const k = rain ? i * 6 : i * 3;
      const ph = this.phase[i];
      let vx = v[i * 3];
      let vz = v[i * 3 + 2];
      if (this.kind === 'snow' || this.kind === 'embers' || this.kind === 'motes') {
        vx += Math.sin(this.time * 1.3 + ph) * 0.5;
        vz += Math.cos(this.time * 1.1 + ph) * 0.5;
      } else if (this.kind === 'fireflies') {
        vx = Math.sin(this.time * 0.7 + ph) * 0.9;
        vz = Math.cos(this.time * 0.5 + ph * 1.7) * 0.9;
        v[i * 3 + 1] = Math.sin(this.time * 0.9 + ph) * 0.4;
      }
      p[k] += vx * dt;
      p[k + 1] += v[i * 3 + 1] * dt;
      p[k + 2] += vz * dt;
      if (rain) {
        p[k + 3] = p[k] - 0.06;
        p[k + 4] = p[k + 1] + 0.9;
        p[k + 5] = p[k + 2] - 0.03;
      }
      const y = p[k + 1];
      const out = Math.abs(p[k] - c.x) > HALF + 2 || Math.abs(p[k + 2] - c.z) > HALF + 2;
      if (out || y < -2 || y > HEIGHT + 2 || (this.kind !== 'snow' && this.kind !== 'rain' && this.kind !== 'fireflies' && y > HEIGHT * 0.8 && Math.random() < dt)) this.respawn(i, out);
    }
    (this.obj.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    if (this.kind === 'fireflies') {
      const m = (this.obj as THREE.Points).material as THREE.PointsMaterial;
      m.opacity = 0.75 + Math.sin(this.time * 3) * 0.25;
    }
  }

  dispose(): void {
    if (!this.obj) return;
    this.scene.remove(this.obj);
    this.obj.geometry.dispose();
    const mat = this.obj.material as THREE.Material & { map?: THREE.Texture | null };
    mat.map?.dispose();
    mat.dispose();
  }
}
