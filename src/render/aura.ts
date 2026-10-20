// ============================================================================
// Character auras: a self-contained sprite-particle system that lives on a
// fighter's rig. Because it is part of the model, the same aura shows on the
// creator pedestal, on fighter select, on portraits and in matches.
//
// Particles are simulated on the CPU in the rig's frame with its yaw removed,
// so they never spin with the fighter, and are dragged back by the fighter's
// own motion (per style), which leaves natural trails when running.
// ============================================================================
import * as THREE from 'three';
import type { Rig } from './rig';

export type AuraStyle =
  | 'none'
  | 'embers'
  | 'flames'
  | 'sparks'
  | 'storm'
  | 'swirl'
  | 'orbs'
  | 'wisps'
  | 'petals'
  | 'leaves'
  | 'bubbles'
  | 'pixels'
  | 'stars'
  | 'snow'
  | 'smoke'
  | 'hearts'
  | 'runes'
  | 'notes'
  | 'void'
  | 'prism'
  | 'shards';
export type AuraSource = 'body' | 'feet' | 'hands' | 'head' | 'back';
export type AuraGround = 'none' | 'ring' | 'circle' | 'burst' | 'pool' | 'cracks' | 'hex';

export interface AuraOpts {
  style: AuraStyle;
  color: number;
  color2: number;
  /** 0..1: how many particles. */
  density: number;
  /** -1..1 around the style's natural size. */
  size: number;
  /** -1..1 around the style's natural speed. */
  speed: number;
  source: AuraSource;
  ground: AuraGround;
}

// ---------------------------------------------------------------------------
// Sprite atlas (4 x 4 white shapes, tinted per particle)
// ---------------------------------------------------------------------------
const CELL = { dot: 0, sparkle: 1, pixel: 2, petal: 3, ring: 4, flame: 5, snow: 6, heart: 7, runeA: 8, runeB: 9, note: 10, smoke: 11, shard: 12, leaf: 13, star: 14, bolt: 15 } as const;

let atlasTex: THREE.CanvasTexture | null = null;

function atlas(): THREE.CanvasTexture {
  if (atlasTex) return atlasTex;
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S * 4;
  const g = c.getContext('2d')!;
  const cell = (i: number, draw: (g: CanvasRenderingContext2D) => void) => {
    g.save();
    g.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2);
    g.scale(S / 2, S / 2);
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    draw(g);
    g.restore();
  };
  const soft = (g: CanvasRenderingContext2D, r: number, core = 0.25) => {
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(core, 'rgba(255,255,255,0.85)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
  };
  const poly = (g: CanvasRenderingContext2D, pts: [number, number][]) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  };
  cell(CELL.dot, (g) => soft(g, 0.95));
  cell(CELL.sparkle, (g) => {
    soft(g, 0.45, 0.1);
    for (const [w, h] of [[0.12, 0.95], [0.95, 0.12]]) poly(g, [[0, -h], [w, 0], [0, h], [-w, 0]]);
  });
  cell(CELL.pixel, (g) => g.fillRect(-0.62, -0.62, 1.24, 1.24));
  cell(CELL.petal, (g) => {
    g.beginPath();
    g.moveTo(0, -0.85);
    g.bezierCurveTo(0.75, -0.4, 0.55, 0.6, 0, 0.85);
    g.bezierCurveTo(-0.55, 0.6, -0.75, -0.4, 0, -0.85);
    g.fill();
  });
  cell(CELL.ring, (g) => {
    g.lineWidth = 0.14;
    g.beginPath();
    g.arc(0, 0, 0.75, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 0.25;
    g.beginPath();
    g.arc(0, 0, 0.7, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(-0.3, -0.3, 0.14, 0, Math.PI * 2);
    g.fill();
  });
  cell(CELL.flame, (g) => {
    const grd = g.createRadialGradient(0, 0.3, 0, 0, 0.2, 0.85);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.5, 'rgba(255,255,255,0.7)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(0, -0.95);
    g.bezierCurveTo(0.35, -0.4, 0.8, 0.1, 0.55, 0.6);
    g.bezierCurveTo(0.35, 0.95, -0.35, 0.95, -0.55, 0.6);
    g.bezierCurveTo(-0.8, 0.1, -0.35, -0.4, 0, -0.95);
    g.fill();
  });
  cell(CELL.snow, (g) => {
    g.lineWidth = 0.12;
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i / 6) * Math.PI * 2);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -0.85);
      g.moveTo(0, -0.5);
      g.lineTo(0.22, -0.68);
      g.moveTo(0, -0.5);
      g.lineTo(-0.22, -0.68);
      g.stroke();
      g.restore();
    }
  });
  cell(CELL.heart, (g) => {
    g.beginPath();
    g.moveTo(0, 0.8);
    g.bezierCurveTo(-0.95, 0.15, -0.75, -0.75, 0, -0.32);
    g.bezierCurveTo(0.75, -0.75, 0.95, 0.15, 0, 0.8);
    g.fill();
  });
  cell(CELL.runeA, (g) => {
    g.lineWidth = 0.13;
    g.beginPath();
    g.arc(0, 0, 0.78, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(0, -0.55);
    g.lineTo(0.45, 0.35);
    g.lineTo(-0.45, 0.35);
    g.closePath();
    g.moveTo(0, -0.55);
    g.lineTo(0, 0.6);
    g.stroke();
  });
  cell(CELL.runeB, (g) => {
    g.lineWidth = 0.13;
    g.beginPath();
    g.moveTo(0, -0.85);
    g.lineTo(0.6, 0);
    g.lineTo(0, 0.85);
    g.lineTo(-0.6, 0);
    g.closePath();
    g.moveTo(-0.3, -0.3);
    g.lineTo(0.3, 0.3);
    g.moveTo(0.3, -0.3);
    g.lineTo(-0.3, 0.3);
    g.stroke();
  });
  cell(CELL.note, (g) => {
    g.beginPath();
    g.ellipse(-0.25, 0.5, 0.3, 0.22, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillRect(-0.02, -0.8, 0.13, 1.3);
    poly(g, [[0.05, -0.8], [0.6, -0.5], [0.6, -0.25], [0.05, -0.55]]);
  });
  cell(CELL.smoke, (g) => {
    for (const [x, y, r] of [[-0.3, 0.15, 0.55], [0.3, 0.1, 0.55], [0, -0.25, 0.6], [0, 0.3, 0.5]] as const) {
      g.save();
      g.translate(x, y);
      g.globalAlpha = 0.6;
      soft(g, r, 0.4);
      g.restore();
    }
  });
  cell(CELL.shard, (g) => poly(g, [[0, -0.95], [0.32, 0], [0, 0.95], [-0.32, 0]]));
  cell(CELL.leaf, (g) => {
    g.beginPath();
    g.moveTo(0, -0.9);
    g.quadraticCurveTo(0.75, -0.2, 0, 0.9);
    g.quadraticCurveTo(-0.75, -0.2, 0, -0.9);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    g.lineWidth = 0.08;
    g.beginPath();
    g.moveTo(0, -0.7);
    g.lineTo(0, 0.75);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
  });
  cell(CELL.star, (g) => {
    const pts: [number, number][] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const r = i % 2 ? 0.38 : 0.92;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    poly(g, pts);
  });
  cell(CELL.bolt, (g) => poly(g, [[0.15, -0.95], [0.45, -0.95], [0.1, -0.15], [0.42, -0.15], [-0.25, 0.95], [-0.05, 0.1], [-0.4, 0.1]]));
  atlasTex = new THREE.CanvasTexture(c);
  atlasTex.colorSpace = THREE.NoColorSpace;
  return atlasTex;
}

// ---------------------------------------------------------------------------
// Ground decals
// ---------------------------------------------------------------------------
const groundTex = new Map<AuraGround, THREE.CanvasTexture>();

function groundTexture(kind: AuraGround): THREE.CanvasTexture {
  const hit = groundTex.get(kind);
  if (hit) return hit;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(S / 2, S / 2);
  g.scale(S / 2, S / 2);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineCap = 'round';
  const ring = (r: number, w: number, a = 1) => {
    g.globalAlpha = a;
    g.lineWidth = w;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
  };
  switch (kind) {
    case 'ring':
      ring(0.9, 0.06);
      ring(0.78, 0.025, 0.7);
      for (let i = 0; i < 24; i++) {
        g.save();
        g.rotate((i / 24) * Math.PI * 2);
        g.fillRect(-0.012, -0.98, 0.024, i % 3 ? 0.05 : 0.1);
        g.restore();
      }
      break;
    case 'circle': {
      ring(0.92, 0.04);
      ring(0.7, 0.03);
      ring(0.4, 0.025, 0.8);
      g.lineWidth = 0.025;
      for (let k = 0; k < 2; k++) {
        g.beginPath();
        for (let i = 0; i <= 3; i++) {
          const a = -Math.PI / 2 + (i / 3) * Math.PI * 2 + k * Math.PI;
          i ? g.lineTo(Math.cos(a) * 0.7, Math.sin(a) * 0.7) : g.moveTo(Math.cos(a) * 0.7, Math.sin(a) * 0.7);
        }
        g.stroke();
      }
      g.font = '0.11px serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const glyphs = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊ';
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        g.save();
        g.rotate(a);
        g.translate(0, -0.81);
        g.fillText(glyphs[i], 0, 0);
        g.restore();
      }
      break;
    }
    case 'burst':
      for (let i = 0; i < 16; i++) {
        g.save();
        g.rotate((i / 16) * Math.PI * 2);
        g.globalAlpha = i % 2 ? 0.55 : 1;
        g.beginPath();
        g.moveTo(-0.05, -0.2);
        g.lineTo(0, i % 2 ? -0.7 : -0.98);
        g.lineTo(0.05, -0.2);
        g.fill();
        g.restore();
      }
      ring(0.22, 0.05);
      break;
    case 'pool': {
      const grd = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      grd.addColorStop(0, 'rgba(255,255,255,0.9)');
      grd.addColorStop(0.55, 'rgba(255,255,255,0.45)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.beginPath();
      g.arc(0, 0, 1, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'cracks': {
      g.lineWidth = 0.035;
      let seed = 7;
      const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
      for (let i = 0; i < 9; i++) {
        let a = (i / 9) * Math.PI * 2 + rnd() * 0.4;
        let x = Math.cos(a) * 0.12;
        let y = Math.sin(a) * 0.12;
        g.beginPath();
        g.moveTo(x, y);
        for (let s = 0; s < 6; s++) {
          a += (rnd() - 0.5) * 0.9;
          const l = 0.12 + rnd() * 0.06;
          x += Math.cos(a) * l;
          y += Math.sin(a) * l;
          g.lineTo(x, y);
        }
        g.globalAlpha = 0.9;
        g.stroke();
      }
      g.globalAlpha = 1;
      ring(0.1, 0.06);
      break;
    }
    case 'hex': {
      g.lineWidth = 0.022;
      const hex = (cx: number, cy: number, r: number) => {
        g.beginPath();
        for (let i = 0; i <= 6; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
          i ? g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        g.stroke();
      };
      for (let q = -4; q <= 4; q++) {
        for (let r = -4; r <= 4; r++) {
          const x = (q + r / 2) * 0.2;
          const y = r * 0.173;
          const d = Math.hypot(x, y);
          if (d > 0.9) continue;
          g.globalAlpha = 1 - d * 0.9;
          hex(x, y, 0.1);
        }
      }
      g.globalAlpha = 1;
      ring(0.95, 0.03);
      break;
    }
    default:
      break;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  groundTex.set(kind, t);
  return t;
}

// ---------------------------------------------------------------------------
// Particle styles
// ---------------------------------------------------------------------------
interface P {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  size1: number;
  rot: number;
  rotV: number;
  cell: number;
  mix: number;
  seed: number;
  /** Orbit: anchor index, angle, angular speed, radius, height offset. */
  anchor: number;
  ang: number;
  w: number;
  rad: number;
  h: number;
  /** 0 = free (world-trailing) particle, 1 = rides along with the fighter. */
  follow: number;
  orbit: boolean;
}

interface Ctx {
  /** Anchors in aura space: body, handL, handR, head, feet, back. */
  A: THREE.Vector3[];
  R: number;
  H: number;
  speed: number;
  t: number;
  awake: boolean;
  /** Fighter's horizontal facing in aura space (unit). */
  fx: number;
  fz: number;
}

const ANCHOR = { body: 0, handL: 1, handR: 2, head: 3, feet: 4, back: 5 } as const;

interface StyleDef {
  /** Particles per second at density 0.5. */
  rate: number;
  additive: boolean;
  glow?: number;
  /** Fade-in / fade-out fractions of life. */
  fade?: [number, number];
  flicker?: number;
  /** Colour moves from color to color2 over the particle's life. */
  mixOverLife?: boolean;
  /** Initialise a particle (position already placed at the source). */
  spawn(p: P, c: Ctx): void;
  /** Extra forces per frame. */
  update?(p: P, dt: number, c: Ctx): void;
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pickCell = (...cells: number[]) => cells[Math.floor(Math.random() * cells.length)];

function orbitAround(p: P, c: Ctx, anchor: number, rad: [number, number], w: [number, number], h: [number, number]): void {
  p.orbit = true;
  p.anchor = anchor;
  p.ang = Math.random() * Math.PI * 2;
  p.rad = rnd(rad[0], rad[1]) * (anchor === ANCHOR.body || anchor === ANCHOR.feet ? c.R / 0.6 : 1);
  p.w = rnd(w[0], w[1]) * (Math.random() < 0.15 ? -1 : 1) * c.speed;
  p.h = rnd(h[0], h[1]);
}

const STYLES: Record<Exclude<AuraStyle, 'none'>, StyleDef> = {
  embers: {
    rate: 30,
    additive: true,
    mixOverLife: true,
    flicker: 0.5,
    spawn(p, c) {
      p.vx = rnd(-0.2, 0.2);
      p.vz = rnd(-0.2, 0.2);
      p.vy = rnd(0.6, 1.4) * c.speed;
      p.life = rnd(0.9, 1.6);
      p.size = rnd(0.05, 0.1);
      p.size1 = 0.4;
      p.cell = CELL.dot;
    },
    update(p, dt, c) {
      p.vx += Math.sin(c.t * 3 + p.seed * 9) * dt * 0.8;
      p.vz += Math.cos(c.t * 2.6 + p.seed * 7) * dt * 0.8;
    },
  },
  flames: {
    rate: 60,
    additive: true,
    mixOverLife: true,
    fade: [0.1, 0.6],
    spawn(p, c) {
      p.vx = rnd(-0.15, 0.15);
      p.vz = rnd(-0.15, 0.15);
      p.vy = rnd(1.1, 2.0) * c.speed;
      p.life = rnd(0.35, 0.65);
      p.size = rnd(0.2, 0.34);
      p.size1 = 0.25;
      p.cell = CELL.flame;
      p.follow = 0.35;
    },
  },
  sparks: {
    rate: 40,
    additive: true,
    flicker: 0.8,
    fade: [0.05, 0.5],
    spawn(p, c) {
      const a = Math.random() * Math.PI * 2;
      const s = rnd(1.5, 3.2) * c.speed;
      p.vx = Math.cos(a) * s;
      p.vz = Math.sin(a) * s;
      p.vy = rnd(-1, 2.5) * c.speed;
      p.life = rnd(0.12, 0.3);
      p.size = rnd(0.07, 0.12);
      p.size1 = 0.3;
      p.rot = Math.random() * 6;
      p.cell = CELL.sparkle;
      p.mix = Math.random() < 0.5 ? 0 : 1;
      p.follow = 0.6;
    },
    update(p, dt) {
      p.vy -= 6 * dt;
    },
  },
  storm: {
    rate: 22,
    additive: true,
    glow: 1.8,
    flicker: 1,
    fade: [0, 0.3],
    spawn(p) {
      p.life = rnd(0.07, 0.16);
      p.size = rnd(0.28, 0.46);
      p.size1 = 1;
      p.rot = rnd(-0.8, 0.8) + (Math.random() < 0.5 ? Math.PI : 0);
      p.cell = Math.random() < 0.65 ? CELL.bolt : CELL.sparkle;
      p.mix = Math.random() < 0.6 ? 0 : 1;
      p.follow = 1;
    },
  },
  swirl: {
    rate: 34,
    additive: true,
    mixOverLife: true,
    spawn(p, c) {
      orbitAround(p, c, ANCHOR.body, [0.55, 0.75], [2.4, 3.8], [-0.9, -0.5]);
      p.vy = rnd(0.5, 0.9) * c.speed;
      p.life = rnd(1.4, 2.0);
      p.size = rnd(0.06, 0.1);
      p.size1 = 0.5;
      p.cell = CELL.dot;
    },
  },
  orbs: {
    rate: 70,
    additive: true,
    fade: [0.1, 0.9],
    mixOverLife: true,
    // The orbs themselves are persistent; these are their comet tails.
    spawn(p) {
      p.life = rnd(0.25, 0.45);
      p.size = rnd(0.06, 0.1);
      p.size1 = 0.2;
      p.cell = CELL.dot;
    },
  },
  wisps: {
    rate: 10,
    additive: true,
    fade: [0.3, 0.4],
    spawn(p, c) {
      p.vx = rnd(-0.3, 0.3);
      p.vz = rnd(-0.3, 0.3);
      p.vy = rnd(0.1, 0.4) * c.speed;
      p.life = rnd(1.8, 2.8);
      p.size = rnd(0.16, 0.26);
      p.size1 = 0.6;
      p.cell = CELL.dot;
      p.mix = Math.random();
      p.follow = 0.5;
    },
    update(p, dt, c) {
      const s = c.speed * 1.4;
      p.vx += Math.sin(c.t * 1.3 + p.seed * 11) * dt * s;
      p.vz += Math.cos(c.t * 1.1 + p.seed * 13) * dt * s;
      p.vy += Math.sin(c.t * 0.9 + p.seed * 5) * dt * 0.4;
      p.vx *= 1 - dt * 0.6;
      p.vz *= 1 - dt * 0.6;
    },
  },
  petals: {
    rate: 12,
    additive: false,
    fade: [0.1, 0.25],
    spawn(p, c) {
      p.y = c.A[ANCHOR.head].y + rnd(0.2, 0.6);
      p.vx = rnd(-0.3, 0.3);
      p.vz = rnd(-0.3, 0.3);
      p.vy = rnd(-0.5, -0.25) * c.speed;
      p.life = rnd(2.2, 3.2);
      p.size = rnd(0.1, 0.15);
      p.size1 = 1;
      p.rot = Math.random() * 6;
      p.rotV = rnd(-3, 3);
      p.cell = CELL.petal;
      p.mix = Math.random() < 0.7 ? 0 : 1;
    },
    update(p, dt, c) {
      p.vx += Math.sin(c.t * 2 + p.seed * 9) * dt * 1.2;
      p.vz += Math.cos(c.t * 1.7 + p.seed * 7) * dt * 1.2;
      p.vx *= 1 - dt;
      p.vz *= 1 - dt;
    },
  },
  leaves: {
    rate: 14,
    additive: false,
    fade: [0.15, 0.3],
    spawn(p, c) {
      orbitAround(p, c, ANCHOR.body, [0.7, 1.0], [1.4, 2.2], [-0.8, 0.6]);
      p.vy = rnd(0.1, 0.35) * c.speed;
      p.life = rnd(1.6, 2.4);
      p.size = rnd(0.12, 0.16);
      p.size1 = 0.8;
      p.rot = Math.random() * 6;
      p.rotV = rnd(-4, 4);
      p.cell = CELL.leaf;
      p.mix = Math.random() < 0.6 ? 0 : 1;
    },
  },
  bubbles: {
    rate: 12,
    additive: true,
    glow: 1.1,
    fade: [0.15, 0.08],
    spawn(p, c) {
      p.vx = rnd(-0.1, 0.1);
      p.vz = rnd(-0.1, 0.1);
      p.vy = rnd(0.35, 0.7) * c.speed;
      p.life = rnd(1.4, 2.2);
      p.size = rnd(0.08, 0.16);
      p.size1 = 1.6;
      p.cell = CELL.ring;
      p.mix = Math.random() < 0.7 ? 0 : 1;
    },
    update(p, dt, c) {
      p.vx += Math.sin(c.t * 4 + p.seed * 9) * dt * 0.6;
    },
  },
  pixels: {
    rate: 26,
    additive: true,
    flicker: 1,
    fade: [0, 0.2],
    spawn(p, c) {
      const q = 0.12;
      p.x = Math.round(p.x / q) * q;
      p.y = Math.round(p.y / q) * q;
      p.z = Math.round(p.z / q) * q;
      p.vy = Math.random() < 0.5 ? rnd(0.2, 0.5) * c.speed : 0;
      p.life = rnd(0.5, 1.1);
      p.size = rnd(0.07, 0.1);
      p.size1 = 1;
      p.cell = CELL.pixel;
      p.mix = Math.random() < 0.5 ? 0 : 1;
      p.follow = 0.7;
    },
  },
  stars: {
    rate: 14,
    additive: true,
    fade: [0.25, 0.4],
    spawn(p, c) {
      p.vx = rnd(-0.1, 0.1);
      p.vz = rnd(-0.1, 0.1);
      p.vy = rnd(0.05, 0.25) * c.speed;
      p.life = rnd(1.2, 2);
      p.size = rnd(0.09, 0.16);
      p.size1 = 0.7;
      p.rot = Math.random() * 6;
      p.rotV = rnd(-1, 1);
      p.cell = pickCell(CELL.star, CELL.sparkle, CELL.sparkle);
      p.mix = Math.random() < 0.55 ? 0 : 1;
      p.follow = 0.6;
    },
    update(p, _dt, c) {
      p.size1 = 0.7 + Math.sin(c.t * 9 + p.seed * 20) * 0.3;
    },
  },
  snow: {
    rate: 16,
    additive: true,
    glow: 1.15,
    fade: [0.15, 0.3],
    spawn(p, c) {
      p.y = c.A[ANCHOR.head].y + rnd(0.1, 0.5);
      p.vx = rnd(-0.2, 0.2);
      p.vz = rnd(-0.2, 0.2);
      p.vy = rnd(-0.6, -0.3) * c.speed;
      p.life = rnd(2, 3);
      p.size = rnd(0.08, 0.13);
      p.size1 = 1;
      p.rot = Math.random() * 6;
      p.rotV = rnd(-1.2, 1.2);
      p.cell = Math.random() < 0.7 ? CELL.snow : CELL.dot;
      p.mix = Math.random() < 0.7 ? 0 : 1;
    },
    update(p, dt, c) {
      p.vx += Math.sin(c.t * 1.5 + p.seed * 9) * dt * 0.5;
      p.vx *= 1 - dt * 0.8;
    },
  },
  smoke: {
    rate: 16,
    additive: false,
    fade: [0.2, 0.55],
    mixOverLife: true,
    spawn(p, c) {
      p.vx = rnd(-0.15, 0.15);
      p.vz = rnd(-0.15, 0.15);
      p.vy = rnd(0.35, 0.7) * c.speed;
      p.life = rnd(1.4, 2.2);
      p.size = rnd(0.25, 0.4);
      p.size1 = 2.2;
      p.rot = Math.random() * 6;
      p.rotV = rnd(-0.6, 0.6);
      p.cell = CELL.smoke;
    },
  },
  hearts: {
    rate: 8,
    additive: true,
    fade: [0.15, 0.35],
    spawn(p, c) {
      p.vx = rnd(-0.2, 0.2);
      p.vz = rnd(-0.2, 0.2);
      p.vy = rnd(0.4, 0.8) * c.speed;
      p.life = rnd(1.2, 1.8);
      p.size = rnd(0.12, 0.18);
      p.size1 = 1.1;
      p.cell = CELL.heart;
      p.mix = Math.random() < 0.7 ? 0 : 1;
    },
    update(p, dt, c) {
      p.vx += Math.sin(c.t * 3 + p.seed * 9) * dt * 0.7;
      p.rot = Math.sin(c.t * 4 + p.seed * 6) * 0.3;
    },
  },
  runes: {
    rate: 6,
    additive: true,
    glow: 1.7,
    fade: [0.25, 0.3],
    spawn(p, c) {
      orbitAround(p, c, ANCHOR.body, [0.85, 0.95], [0.7, 1.0], [-0.15, 0.25]);
      p.w = Math.abs(p.w);
      p.vy = 0;
      p.life = rnd(2.4, 3.4);
      p.size = rnd(0.2, 0.26);
      p.size1 = 1;
      p.cell = Math.random() < 0.5 ? CELL.runeA : CELL.runeB;
      p.mix = Math.random() < 0.6 ? 0 : 1;
    },
  },
  notes: {
    rate: 9,
    additive: true,
    fade: [0.15, 0.35],
    spawn(p, c) {
      const a = Math.random() * Math.PI * 2;
      p.vx = Math.cos(a) * 0.4;
      p.vz = Math.sin(a) * 0.4;
      p.vy = rnd(0.4, 0.8) * c.speed;
      p.life = rnd(1.1, 1.7);
      p.size = rnd(0.14, 0.2);
      p.size1 = 1;
      p.cell = CELL.note;
      p.mix = Math.random() < 0.6 ? 0 : 1;
    },
    update(p, _dt, c) {
      p.rot = Math.sin(c.t * 5 + p.seed * 8) * 0.35;
    },
  },
  void: {
    rate: 40,
    additive: true,
    mixOverLife: true,
    fade: [0.3, 0.15],
    spawn(p, c) {
      // Spawn far out and fall inward toward the source.
      const a = Math.random() * Math.PI * 2;
      const r = rnd(1.1, 1.6) * (c.R / 0.6);
      p.x += Math.cos(a) * r;
      p.z += Math.sin(a) * r;
      p.y += rnd(-0.3, 0.6);
      p.life = rnd(0.6, 0.9);
      p.size = rnd(0.07, 0.12);
      p.size1 = 0.2;
      p.cell = Math.random() < 0.7 ? CELL.dot : CELL.shard;
      p.anchor = ANCHOR.body;
      p.follow = 1;
    },
    update(p, dt, c) {
      const a = c.A[p.anchor];
      const dx = a.x - p.x;
      const dy = a.y + 0.2 - p.y;
      const dz = a.z - p.z;
      const k = 6 * c.speed;
      p.vx += (dx * k - dz * 2) * dt;
      p.vy += dy * k * 0.5 * dt;
      p.vz += (dz * k + dx * 2) * dt;
      p.vx *= 1 - dt * 2;
      p.vy *= 1 - dt * 2;
      p.vz *= 1 - dt * 2;
    },
  },
  prism: {
    rate: 34,
    additive: true,
    spawn(p, c) {
      orbitAround(p, c, ANCHOR.body, [0.5, 0.8], [1.8, 3.2], [-0.9, -0.4]);
      p.vy = rnd(0.5, 1) * c.speed;
      p.life = rnd(1.2, 1.8);
      p.size = rnd(0.07, 0.12);
      p.size1 = 0.4;
      p.cell = Math.random() < 0.5 ? CELL.sparkle : CELL.dot;
      p.rot = Math.random() * 6;
    },
  },
  shards: {
    rate: 14,
    additive: true,
    glow: 1.6,
    fade: [0.2, 0.3],
    spawn(p, c) {
      orbitAround(p, c, ANCHOR.body, [0.65, 0.9], [1.0, 1.8], [-0.6, 0.5]);
      p.vy = rnd(-0.05, 0.1);
      p.life = rnd(1.6, 2.4);
      p.size = rnd(0.12, 0.2);
      p.size1 = 1;
      p.rot = rnd(-0.4, 0.4);
      p.rotV = rnd(-0.5, 0.5);
      p.cell = CELL.shard;
      p.mix = Math.random() < 0.6 ? 0 : 1;
    },
  },
};

/** Labels and a sprite cell for the picker. */
export const AURA_STYLES: [AuraStyle, string, string][] = [
  ['none', 'None', 'No aura'],
  ['embers', 'Embers', 'Drifting sparks that cool as they rise'],
  ['flames', 'Flames', 'A wreath of fire licking upward'],
  ['sparks', 'Sparks', 'Crackling bursts that spit outward'],
  ['storm', 'Storm', 'Lightning flickers all over your body'],
  ['swirl', 'Swirl', 'A rising spiral of light'],
  ['orbs', 'Orbs', 'Glowing orbs circle you, trailing comet tails'],
  ['wisps', 'Wisps', 'Big soft spirit lights that wander'],
  ['petals', 'Petals', 'Blossoms falling around you'],
  ['leaves', 'Leaves', 'Leaves caught in a whirlwind'],
  ['bubbles', 'Bubbles', 'Floating bubbles that grow and pop'],
  ['pixels', 'Pixels', 'Blinking digital bits'],
  ['stars', 'Stardust', 'Twinkling stars'],
  ['snow', 'Snowfall', 'Snowflakes drifting down'],
  ['smoke', 'Smoke', 'Rolling clouds of smoke'],
  ['hearts', 'Hearts', 'Floating hearts'],
  ['runes', 'Runes', 'Glowing glyphs orbit your waist'],
  ['notes', 'Music', 'Notes drift away from you'],
  ['void', 'Void pull', 'Matter is dragged into you'],
  ['prism', 'Prism', 'A rainbow spiral of light'],
  ['shards', 'Shards', 'Crystal shards orbit you'],
];
export const AURA_SOURCES: [AuraSource, string][] = [
  ['body', 'Whole body'],
  ['feet', 'Feet'],
  ['hands', 'Fists'],
  ['head', 'Head'],
  ['back', 'Back'],
];
export const AURA_GROUNDS: [AuraGround, string][] = [
  ['none', 'None'],
  ['ring', 'Glow ring'],
  ['circle', 'Rune circle'],
  ['burst', 'Starburst'],
  ['pool', 'Light pool'],
  ['cracks', 'Cracks'],
  ['hex', 'Hex grid'],
];

// ---------------------------------------------------------------------------
const VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;
  attribute float aRot;
  attribute float aCell;
  uniform float uViewH;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vRot;
  varying float vCell;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uScale * uViewH * projectionMatrix[1][1] * 0.5 / max(0.05, -mv.z);
    vColor = aColor;
    vAlpha = aAlpha;
    vRot = aRot;
    vCell = aCell;
  }
`;

const FRAG = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uGlow;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vRot;
  varying float vCell;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float c = cos(vRot);
    float s = sin(vRot);
    uv = mat2(c, -s, s, c) * uv + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) discard;
    vec2 cell = vec2(mod(vCell, 4.0), floor(vCell / 4.0));
    vec2 auv = vec2((cell.x + uv.x) / 4.0, 1.0 - (cell.y + uv.y) / 4.0);
    float a = texture2D(uAtlas, auv).a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * uGlow, a);
    #include <colorspace_fragment>
  }
`;

const CAP = 320;
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qi = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _v4 = new THREE.Vector4();
const _f = new THREE.Vector3();
const _cc = new THREE.Color();

/** Attach an aura to a rig (no-op for 'none' with no ground decal). */
export function attachAura(rig: Rig, o: AuraOpts): void {
  if (o.style === 'none' && o.ground === 'none') return;
  const group = new THREE.Group();
  group.name = 'aura';
  rig.root.add(group);
  const b = rig.build;
  const H = rig.hipHeight + 0.12 + b.torsoH + b.headH + 0.1;
  const R = Math.max(b.torsoW, b.pelvisW) / 2 + 0.28;
  const restBodyY = rig.hipHeight + 0.35;
  const def = o.style === 'none' ? null : STYLES[o.style];
  const densityK = 0.3 + o.density * 1.7;
  // Slightly oversized by default so auras read at gameplay camera distance.
  const sizeK = (1 + o.size * 0.45) * 1.25;
  const speedK = 1 + o.speed * 0.5;
  const c0 = new THREE.Color(o.color);
  const c1 = new THREE.Color(o.color2);
  const ctx: Ctx = { A: Array.from({ length: 6 }, () => new THREE.Vector3()), R, H, speed: speedK, t: 0, awake: false, fx: 0, fz: 1 };
  const parts: P[] = [];
  const orbs: { ang: number; w: number; rad: number; h: number; tilt: number }[] = [];
  if (o.style === 'orbs') {
    const n = 2 + Math.round(o.density * 4);
    for (let i = 0; i < n; i++) orbs.push({ ang: (i / n) * Math.PI * 2, w: (1.6 + Math.random() * 0.6) * speedK, rad: R * 1.35 + (i % 2) * 0.15, h: (i % 3) * 0.25 - 0.2, tilt: (Math.random() - 0.5) * 0.9 });
  }

  // ---- Points mesh ---------------------------------------------------------
  let points: THREE.Points | null = null;
  let mat: THREE.ShaderMaterial | null = null;
  const pos = new Float32Array(CAP * 3);
  const col = new Float32Array(CAP * 3);
  const size = new Float32Array(CAP);
  const alpha = new Float32Array(CAP);
  const rot = new Float32Array(CAP);
  const cell = new Float32Array(CAP);
  const geo = new THREE.BufferGeometry();
  if (def) {
    const attr = (name: string, arr: Float32Array, n: number) => {
      const a = new THREE.BufferAttribute(arr, n);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
    };
    attr('position', pos, 3);
    attr('aColor', col, 3);
    attr('aSize', size, 1);
    attr('aAlpha', alpha, 1);
    attr('aRot', rot, 1);
    attr('aCell', cell, 1);
    geo.setDrawRange(0, 0);
    mat = new THREE.ShaderMaterial({
      uniforms: { uAtlas: { value: atlas() }, uViewH: { value: 720 }, uScale: { value: 1 }, uGlow: { value: def.glow ?? (def.additive ? 1.45 : 1) } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      blending: def.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    const u = mat.uniforms;
    points.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(_v4);
      u.uViewH.value = _v4.w || 720;
    };
    group.add(points);
  }

  // ---- Ground decal ----------------------------------------------------------
  let ground: THREE.Mesh | null = null;
  let groundMat: THREE.MeshBasicMaterial | null = null;
  if (o.ground !== 'none') {
    groundMat = new THREE.MeshBasicMaterial({ map: groundTexture(o.ground), color: new THREE.Color(o.color).lerp(new THREE.Color(o.color2), 0.25).multiplyScalar(1.3), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const r = R * (o.ground === 'pool' ? 2.3 : 2.1);
    ground = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = 0.03;
    ground.renderOrder = 4;
    group.add(ground);
  }
  rig.onDispose(() => {
    mat?.dispose();
    groundMat?.dispose();
  });

  // ---- Simulation --------------------------------------------------------------
  const lastW = new THREE.Vector3();
  let haveLast = false;
  let acc = 0;
  let worldScale = 1;
  const toLocal = (wp: THREE.Vector3, out: THREE.Vector3) => out.copy(wp).sub(lastW).divideScalar(worldScale);

  const anchors = () => {
    const A = ctx.A;
    rig.worldPos('hips', _w);
    toLocal(_w, A[ANCHOR.body]).y += 0.35;
    toLocal(rig.worldPos('handL', _w), A[ANCHOR.handL]);
    toLocal(rig.worldPos('handR', _w), A[ANCHOR.handR]);
    toLocal(rig.worldPos('neck', _w), A[ANCHOR.head]).y += b.headH * 0.7 + 0.1;
    toLocal(rig.worldPos('footL', _w), _f);
    toLocal(rig.worldPos('footR', _w), A[ANCHOR.feet]).add(_f).multiplyScalar(0.5);
    A[ANCHOR.feet].y = Math.max(0, A[ANCHOR.feet].y - 0.1);
    toLocal(rig.worldPos('spine', _w), A[ANCHOR.back]);
    A[ANCHOR.back].y += b.torsoH * 0.7;
    A[ANCHOR.back].x -= ctx.fx * (b.torsoD / 2 + 0.18);
    A[ANCHOR.back].z -= ctx.fz * (b.torsoD / 2 + 0.18);
  };

  const place = (p: P) => {
    const A = ctx.A;
    const ang = Math.random() * Math.PI * 2;
    let r: number;
    let base: THREE.Vector3;
    switch (o.source) {
      case 'feet':
        base = A[ANCHOR.feet];
        r = rnd(0.15, R);
        p.x = base.x + Math.cos(ang) * r;
        p.z = base.z + Math.sin(ang) * r;
        p.y = base.y + rnd(0, 0.25);
        p.anchor = ANCHOR.feet;
        break;
      case 'hands':
        p.anchor = Math.random() < 0.5 ? ANCHOR.handL : ANCHOR.handR;
        base = A[p.anchor];
        r = rnd(0, 0.16);
        p.x = base.x + Math.cos(ang) * r;
        p.z = base.z + Math.sin(ang) * r;
        p.y = base.y + rnd(-0.12, 0.12);
        break;
      case 'head':
        base = A[ANCHOR.head];
        r = rnd(0.1, 0.36);
        p.x = base.x + Math.cos(ang) * r;
        p.z = base.z + Math.sin(ang) * r;
        p.y = base.y + rnd(-0.05, 0.2);
        p.anchor = ANCHOR.head;
        break;
      case 'back':
        base = A[ANCHOR.back];
        p.x = base.x + rnd(-0.3, 0.3) * Math.abs(ctx.fz) + rnd(-0.08, 0.08);
        p.z = base.z + rnd(-0.3, 0.3) * Math.abs(ctx.fx) + rnd(-0.08, 0.08);
        p.y = base.y + rnd(-0.25, 0.25);
        p.anchor = ANCHOR.back;
        break;
      default:
        base = A[ANCHOR.body];
        r = rnd(R * 0.55, R * 1.05);
        p.x = base.x + Math.cos(ang) * r;
        p.z = base.z + Math.sin(ang) * r;
        p.y = rnd(0.12, H) + (base.y - restBodyY);
        p.anchor = ANCHOR.body;
        break;
    }
  };

  const spawn = () => {
    if (!def || parts.length >= CAP - orbs.length) return;
    const p: P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1, size: 0.1, size1: 1, rot: 0, rotV: 0, cell: 0, mix: 0, seed: Math.random(), anchor: 0, ang: 0, w: 0, rad: 0, h: 0, follow: 0, orbit: false };
    place(p);
    def.spawn(p, ctx);
    if (p.orbit && o.source !== 'body') {
      // Orbit the chosen source instead of the body (smaller rings).
      p.anchor = o.source === 'hands' ? (Math.random() < 0.5 ? ANCHOR.handL : ANCHOR.handR) : ANCHOR[o.source];
      p.rad *= o.source === 'feet' ? 1 : 0.45;
      p.h = o.source === 'feet' ? rnd(0, 0.3) : rnd(-0.15, 0.15);
    }
    if (o.style === 'orbs' && orbs.length) {
      const ob = orbs[Math.floor(Math.random() * orbs.length)];
      orbPos(ob, _w);
      p.x = _w.x + rnd(-0.03, 0.03);
      p.y = _w.y + rnd(-0.03, 0.03);
      p.z = _w.z + rnd(-0.03, 0.03);
      p.follow = 0;
    }
    p.life /= Math.sqrt(speedK);
    parts.push(p);
  };

  const orbAnchor = () => (o.source === 'body' || o.source === 'back' ? ANCHOR.body : o.source === 'hands' ? ANCHOR.body : ANCHOR[o.source]);
  const orbPos = (ob: (typeof orbs)[number], out: THREE.Vector3) => {
    const a = ctx.A[orbAnchor()];
    const r = o.source === 'head' ? ob.rad * 0.6 : ob.rad;
    return out.set(a.x + Math.cos(ob.ang) * r, a.y + ob.h + Math.sin(ob.ang) * ob.tilt * r, a.z + Math.sin(ob.ang) * r);
  };

  const step = (dt: number) => {
    // Remove the fighter's yaw (and the pedestal spin) so particles stay put in the world.
    rig.root.getWorldQuaternion(_q);
    group.quaternion.copy(_qi.copy(_q).invert());
    rig.root.getWorldScale(_s);
    worldScale = _s.x || 1;
    group.getWorldPosition(_w);
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(_q);
    const fl = Math.hypot(facing.x, facing.z) || 1;
    ctx.fx = facing.x / fl;
    ctx.fz = facing.z / fl;
    // The fighter moved: drag free particles back so they trail behind.
    let dx = 0;
    let dy = 0;
    let dz = 0;
    if (haveLast) {
      dx = (_w.x - lastW.x) / worldScale;
      dy = (_w.y - lastW.y) / worldScale;
      dz = (_w.z - lastW.z) / worldScale;
      if (dx * dx + dy * dy + dz * dz > 6) dx = dy = dz = 0;
    }
    lastW.copy(_w);
    haveLast = true;
    ctx.t += dt;
    ctx.awake = rig.awake;
    anchors();
    if (def) {
      const rate = def.rate * densityK * (ctx.awake ? 2.2 : 1);
      acc += rate * dt;
      let n = Math.min(40, Math.floor(acc));
      acc -= n;
      while (n-- > 0) spawn();
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) {
        parts[i] = parts[parts.length - 1];
        parts.pop();
        continue;
      }
      def!.update?.(p, dt, ctx);
      p.rot += p.rotV * dt;
      if (p.orbit) {
        p.ang += p.w * dt;
        p.h += p.vy * dt;
        const a = ctx.A[p.anchor];
        p.x = a.x + Math.cos(p.ang) * p.rad;
        p.y = a.y + p.h;
        p.z = a.z + Math.sin(p.ang) * p.rad;
      } else {
        const lag = 1 - p.follow;
        p.x += p.vx * dt - dx * lag;
        p.y += p.vy * dt - dy * lag;
        p.z += p.vz * dt - dz * lag;
      }
    }
    for (const ob of orbs) ob.ang += ob.w * dt;
    // Ground decal
    if (ground && groundMat) {
      const f = ctx.A[ANCHOR.feet];
      ground.position.set(f.x, 0.03, f.z);
      const spin = o.ground === 'pool' ? 0 : o.ground === 'cracks' ? 0.05 : o.ground === 'hex' ? 0.15 : 0.5;
      ground.rotation.z += spin * speedK * dt;
      const pulse = 1 + Math.sin(ctx.t * 3) * 0.04;
      ground.scale.setScalar(pulse * (ctx.awake ? 1.18 : 1));
      const air = Math.min(1, Math.abs(rig.motion.vy) / 4);
      groundMat.opacity = (o.ground === 'pool' ? 0.55 : 0.85) * (ctx.awake ? 1.25 : 1) * (1 - air);
    }
  };

  const write = () => {
    if (!def) return;
    const fade = def.fade ?? [0.2, 0.4];
    const sK = sizeK * (ctx.awake ? 1.25 : 1);
    let n = 0;
    for (const ob of orbs) {
      orbPos(ob, _w);
      pos[n * 3] = _w.x;
      pos[n * 3 + 1] = _w.y;
      pos[n * 3 + 2] = _w.z;
      _cc.copy(c0).lerp(c1, 0.15);
      col[n * 3] = _cc.r * 1.3;
      col[n * 3 + 1] = _cc.g * 1.3;
      col[n * 3 + 2] = _cc.b * 1.3;
      size[n] = 0.26 * sK * (1 + Math.sin(ctx.t * 6 + ob.ang) * 0.08);
      alpha[n] = 1;
      rot[n] = 0;
      cell[n] = CELL.dot;
      n++;
    }
    for (const p of parts) {
      if (n >= CAP) break;
      const k = p.age / p.life;
      let a = Math.min(1, k / Math.max(0.001, fade[0])) * Math.min(1, (1 - k) / Math.max(0.001, fade[1]));
      if (def.flicker) a *= 1 - def.flicker * 0.5 + Math.sin(ctx.t * 37 + p.seed * 50) * def.flicker * 0.5;
      pos[n * 3] = p.x;
      pos[n * 3 + 1] = p.y;
      pos[n * 3 + 2] = p.z;
      if (o.style === 'prism') _cc.setHSL((p.seed + ctx.t * 0.25 + k * 0.3) % 1, 1, 0.6);
      else _cc.copy(c0).lerp(c1, def.mixOverLife ? k : p.mix);
      col[n * 3] = _cc.r;
      col[n * 3 + 1] = _cc.g;
      col[n * 3 + 2] = _cc.b;
      size[n] = p.size * sK * (1 + (p.size1 - 1) * k);
      alpha[n] = Math.max(0, a);
      rot[n] = p.rot;
      cell[n] = p.cell;
      n++;
    }
    geo.setDrawRange(0, n);
    for (const name of ['position', 'aColor', 'aSize', 'aAlpha', 'aRot', 'aCell']) (geo.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
    if (mat) mat.uniforms.uScale.value = worldScale;
  };

  // Pre-warm so the aura is already full when the fighter appears.
  for (let i = 0; i < 50; i++) step(1 / 30);
  write();
  rig.onUpdate((dt) => {
    if (dt <= 0) return;
    step(Math.min(dt, 1 / 20));
    if (rig.root.visible) write();
  });
}
