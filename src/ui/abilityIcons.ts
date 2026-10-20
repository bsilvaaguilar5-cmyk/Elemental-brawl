// Hand-drawn (in code) icons for every ability of every character.
// Each icon is composed from a small vector toolkit in a [-1, 1] coordinate
// space, inked with a dark outline for the chunky toy look.
import type { CharacterDef } from '../characters/types';
import type { AttackType, BaseCharId, ElementId } from '../combat/types';
import { ELEMENT_COLORS } from '../render/vfx';
import { hexToCss } from '../core/math';
import { drawElementGlyph, TYPE_COLORS } from './icons';

export type IconSlot = 'skill1' | 'skill2' | 'skill3' | 'skill4' | 'heavy' | 'grab' | 'evasive' | 'ultimate' | 'awaken' | 'dash';

type Pt = [number, number];
const W = '#fffaf0';
const INK = '#1a0e14';

class Pen {
  constructor(
    readonly g: CanvasRenderingContext2D,
    readonly accent: string,
    readonly main: string,
  ) {}

  /** Outline then fill a closed shape. */
  ink(pts: Pt[] | Path2D, fill = W, lw = 0.14): void {
    const g = this.g;
    const p = Array.isArray(pts) ? toPath(pts) : pts;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.lineWidth = lw;
    g.strokeStyle = INK;
    g.stroke(p);
    g.fillStyle = fill;
    g.fill(p);
  }

  /** Thick inked stroke (outline pass, then color pass). */
  stroke(pts: Pt[], color = W, lw = 0.13, closed = false): void {
    const g = this.g;
    const p = new Path2D();
    pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    if (closed) p.closePath();
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = INK;
    g.lineWidth = lw + 0.12;
    g.stroke(p);
    g.strokeStyle = color;
    g.lineWidth = lw;
    g.stroke(p);
  }

  /** Thin dark detail line (no outline). */
  detail(pts: Pt[], lw = 0.07): void {
    const g = this.g;
    const p = new Path2D();
    pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    g.strokeStyle = INK;
    g.lineWidth = lw;
    g.lineCap = 'round';
    g.stroke(p);
  }

  circle(x: number, y: number, r: number, fill = W, lw = 0.14): void {
    const p = new Path2D();
    p.arc(x, y, r, 0, Math.PI * 2);
    this.ink(p, fill, lw);
  }

  ring(x: number, y: number, r: number, color = W, lw = 0.1, a0 = 0, a1 = Math.PI * 2): void {
    const pts: Pt[] = [];
    for (let i = 0; i <= 32; i++) {
      const a = a0 + ((a1 - a0) * i) / 32;
      pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    this.stroke(pts, color, lw);
  }

  speedLines(x: number, y: number, len: number, n: number, gap: number, angle = Math.PI, color = W): void {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * gap;
      const ox = x - s * o;
      const oy = y + c * o;
      const l = len * (i % 2 ? 0.7 : 1);
      this.stroke(
        [
          [ox, oy],
          [ox + c * l, oy + s * l],
        ],
        color,
        0.08,
      );
    }
  }

  burst(x: number, y: number, r1: number, r2: number, n = 8, fill = W, rot = 0): void {
    const pts: Pt[] = [];
    for (let i = 0; i < n * 2; i++) {
      const a = rot + (i / (n * 2)) * Math.PI * 2;
      const r = i % 2 ? r1 : r2;
      pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    this.ink(pts, fill);
  }
}

function toPath(pts: Pt[]): Path2D {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}

/** Local -> icon space transform. */
function T(x: number, y: number, s: number, rot = 0): (px: number, py: number) => Pt {
  const c = Math.cos(rot);
  const sn = Math.sin(rot);
  return (px, py) => [x + (px * c - py * sn) * s, y + (px * sn + py * c) * s];
}

function rrect(t: (x: number, y: number) => Pt, x0: number, y0: number, w: number, h: number, r: number): Pt[] {
  const pts: Pt[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 5; i++) {
      const a = a0 + (i / 5) * (Math.PI / 2);
      pts.push(t(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
    }
  };
  corner(x0 + w - r, y0 + r, -Math.PI / 2);
  corner(x0 + w - r, y0 + h - r, 0);
  corner(x0 + r, y0 + h - r, Math.PI / 2);
  corner(x0 + r, y0 + r, Math.PI);
  return pts;
}

// ---------------------------------------------------------------------------
// Toolkit shapes
// ---------------------------------------------------------------------------
/** Cartoon fist, knuckles pointing along +x (rotate to aim). */
function fist(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  P.ink(rrect(t, -0.95, -0.28, 0.5, 0.56, 0.1), fill); // wrist / cuff
  P.ink(rrect(t, -0.55, -0.48, 1.05, 0.96, 0.24), fill);
  P.ink(rrect(t, -0.5, 0.02, 0.62, 0.38, 0.16), fill); // thumb
  for (const ky of [-0.24, 0.0, 0.24]) P.detail([t(0.2, ky), t(0.44, ky)], 0.06);
}

function flame(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  const p = new Path2D();
  const m = (a: Pt) => p.moveTo(a[0], a[1]);
  const q = (c: Pt, e: Pt) => p.quadraticCurveTo(c[0], c[1], e[0], e[1]);
  m(t(0, -1));
  q(t(0.65, -0.35), t(0.55, 0.3));
  q(t(0.45, 0.85), t(0, 0.85));
  q(t(-0.45, 0.85), t(-0.55, 0.3));
  q(t(-0.6, -0.1), t(-0.3, -0.45));
  q(t(-0.1, -0.2), t(-0.08, -0.05));
  q(t(-0.1, -0.6), t(0, -1));
  p.closePath();
  P.ink(p, fill);
}

function drop(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  const p = new Path2D();
  const a = t(0, -1);
  p.moveTo(a[0], a[1]);
  const c1 = t(0.75, 0.1);
  const e1 = t(0, 0.85);
  p.quadraticCurveTo(c1[0], c1[1] + 0.0, e1[0], e1[1]);
  const c2 = t(-0.75, 0.1);
  p.quadraticCurveTo(c2[0], c2[1], a[0], a[1]);
  P.ink(p, fill);
}

function bolt(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  P.ink([t(0.15, -1), t(-0.55, 0.12), t(-0.05, 0.12), t(-0.25, 1), t(0.6, -0.22), t(0.1, -0.22), t(0.35, -1)], fill);
}

function rock(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  P.ink([t(-0.8, 0.1), t(-0.55, -0.6), t(0.1, -0.85), t(0.75, -0.45), t(0.85, 0.25), t(0.35, 0.8), t(-0.45, 0.7)], fill);
  P.detail([t(-0.3, -0.2), t(0.1, 0.05), t(0.05, 0.4)], 0.06);
}

function shard(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  P.ink([t(1, 0), t(0.1, -0.3), t(-1, 0), t(0.1, 0.3)], fill);
  P.detail([t(0.9, 0), t(-0.8, 0)], 0.05);
}

function cloud(P: Pen, x: number, y: number, s: number, fill = W): void {
  const p = new Path2D();
  const blobs: [number, number, number][] = [
    [-0.5, 0.1, 0.38],
    [0, -0.15, 0.5],
    [0.5, 0.08, 0.4],
    [0.05, 0.2, 0.42],
  ];
  for (const [bx, by, br] of blobs) {
    p.moveTo(x + (bx + br) * s, y + by * s);
    p.arc(x + bx * s, y + by * s, br * s, 0, Math.PI * 2);
  }
  const g = P.g;
  g.lineWidth = 0.14;
  g.strokeStyle = INK;
  g.stroke(p);
  g.fillStyle = fill;
  g.fill(p, 'nonzero');
}

function arrow(P: Pen, a: Pt, b: Pt, color = W, lw = 0.12, head = 0.28): void {
  P.stroke([a, b], color, lw);
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const l: Pt = [b[0] - Math.cos(ang - 0.55) * head, b[1] - Math.sin(ang - 0.55) * head];
  const r: Pt = [b[0] - Math.cos(ang + 0.55) * head, b[1] - Math.sin(ang + 0.55) * head];
  P.ink([b, l, r], color, 0.1);
}

function curve(cx: number, cy: number, r: number, a0: number, a1: number, n = 24): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function shield(P: Pen, x: number, y: number, s: number, fill = W): void {
  const t = T(x, y, s);
  const p = new Path2D();
  const a = t(0, -0.95);
  p.moveTo(a[0], a[1]);
  for (const pt of [t(0.75, -0.65), t(0.72, 0.05)]) p.lineTo(pt[0], pt[1]);
  const c = t(0.6, 0.65);
  const e = t(0, 0.98);
  p.quadraticCurveTo(c[0], c[1], e[0], e[1]);
  const c2 = t(-0.6, 0.65);
  const e2 = t(-0.72, 0.05);
  p.quadraticCurveTo(c2[0], c2[1], e2[0], e2[1]);
  const l = t(-0.75, -0.65);
  p.lineTo(l[0], l[1]);
  p.closePath();
  P.ink(p, fill);
}

function funnel(P: Pen, x: number, y: number, s: number, fill = W): void {
  const g = P.g;
  for (let i = 0; i < 5; i++) {
    const k = i / 4;
    const w = (0.95 - k * 0.7) * s;
    const yy = y + (-0.75 + k * 1.35) * s;
    const p = new Path2D();
    p.ellipse(x + Math.sin(i * 1.3) * 0.08 * s, yy, w, 0.17 * s, 0, 0, Math.PI * 2);
    g.lineWidth = 0.12;
    g.strokeStyle = INK;
    g.stroke(p);
    g.fillStyle = fill;
    g.fill(p);
  }
}

function snowflake(P: Pen, x: number, y: number, s: number, color = W): void {
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    P.stroke(
      [
        [x, y],
        [x + c * s, y + sn * s],
      ],
      color,
      0.1,
    );
    const bx = x + c * s * 0.55;
    const by = y + sn * s * 0.55;
    P.stroke(
      [
        [bx + Math.cos(a + 0.9) * s * 0.28, by + Math.sin(a + 0.9) * s * 0.28],
        [bx, by],
        [bx + Math.cos(a - 0.9) * s * 0.28, by + Math.sin(a - 0.9) * s * 0.28],
      ],
      color,
      0.08,
    );
  }
}

function swirl(P: Pen, x: number, y: number, s: number, turns = 1.6, color = W): void {
  const pts: Pt[] = [];
  for (let i = 0; i <= 50; i++) {
    const k = i / 50;
    const a = k * turns * Math.PI * 2;
    const r = (0.12 + k * 0.88) * s;
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  P.stroke(pts, color, 0.12);
}

function ground(P: Pen, y: number, x0 = -0.95, x1 = 0.95, color = W): void {
  P.stroke(
    [
      [x0, y],
      [x1, y],
    ],
    color,
    0.1,
  );
}

function crack(P: Pen, x: number, y: number, s: number): void {
  P.detail([
    [x - 0.5 * s, y],
    [x - 0.2 * s, y + 0.15 * s],
    [x, y - 0.05 * s],
    [x + 0.25 * s, y + 0.18 * s],
    [x + 0.55 * s, y],
  ]);
}

function ellipse(P: Pen, x: number, y: number, rx: number, ry: number, color = W, lw = 0.08): void {
  const pts: Pt[] = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    pts.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]);
  }
  P.stroke(pts, color, lw);
}

function person(P: Pen, x: number, y: number, s: number, fill = W): void {
  P.circle(x, y - 0.55 * s, 0.22 * s, fill, 0.1);
  const t = T(x, y, s);
  P.ink(rrect(t, -0.28, -0.32, 0.56, 0.62, 0.12), fill, 0.1);
  P.ink(rrect(t, -0.24, 0.26, 0.2, 0.5, 0.08), fill, 0.1);
  P.ink(rrect(t, 0.04, 0.26, 0.2, 0.5, 0.08), fill, 0.1);
}

function eye(P: Pen, x: number, y: number, s: number): void {
  const p = new Path2D();
  p.moveTo(x - s, y);
  p.quadraticCurveTo(x, y - s * 0.75, x + s, y);
  p.quadraticCurveTo(x, y + s * 0.75, x - s, y);
  P.ink(p, W);
  P.circle(x + s * 0.1, y, s * 0.36, P.accent, 0.1);
  P.circle(x + s * 0.12, y, s * 0.14, INK, 0.02);
}

function wing(P: Pen, x: number, y: number, s: number, dir: 1 | -1, fill = W): void {
  const t = T(x, y, s);
  const pts: Pt[] = [t(0, 0), t(dir * 0.3, -0.7), t(dir * 1, -0.85), t(dir * 0.85, -0.4), t(dir * 1, -0.2), t(dir * 0.75, 0.1), t(dir * 0.85, 0.35), t(dir * 0.35, 0.3)];
  P.ink(pts, fill);
  P.detail([t(dir * 0.25, -0.15), t(dir * 0.75, -0.55)], 0.05);
  P.detail([t(dir * 0.3, 0.05), t(dir * 0.75, -0.1)], 0.05);
}

function crescentMoon(P: Pen, x: number, y: number, r: number, fill = W, rot = 0): void {
  const p = new Path2D();
  p.arc(x, y, r, rot + Math.PI * 0.3, rot + Math.PI * 1.7, false);
  p.arc(x + Math.cos(rot) * r * 0.45, y + Math.sin(rot) * r * 0.45, r * 0.8, rot + Math.PI * 1.5, rot + Math.PI * 0.5, true);
  p.closePath();
  P.ink(p, fill);
}

function leaf(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  const p = new Path2D();
  const a = t(-1, 0);
  const b = t(1, 0);
  const c1 = t(-0.2, -0.75);
  const c2 = t(-0.2, 0.75);
  p.moveTo(a[0], a[1]);
  p.quadraticCurveTo(c1[0], c1[1], b[0], b[1]);
  p.quadraticCurveTo(c2[0], c2[1], a[0], a[1]);
  P.ink(p, fill, 0.1);
  P.detail([t(-0.85, 0), t(0.8, 0)], 0.05);
}

function thorn(P: Pen, x: number, y: number, w: number, h: number, fill = '#8a5a32'): void {
  P.ink([[x - w, y], [x + w * 0.15, y - h], [x + w, y]], fill, 0.1);
}

function flower(P: Pen, x: number, y: number, s: number, petal = '#ff9ad0', core = '#ffe27a'): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    P.circle(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.42, petal, 0.1);
  }
  P.circle(x, y, s * 0.32, core, 0.1);
}

// ---------------------------------------------------------------------------
// Icon recipes, per character & slot
// ---------------------------------------------------------------------------
type Draw = (P: Pen) => void;

const dashIcon: Draw = (P) => {
  // Boot with speed lines
  const t = T(0.2, 0.1, 0.85);
  P.ink([t(-0.4, -0.8), t(0.15, -0.8), t(0.15, 0.05), t(0.8, 0.2), t(0.85, 0.55), t(-0.45, 0.55)], W);
  P.detail([t(-0.42, 0.38), t(0.83, 0.38)], 0.06);
  P.speedLines(-0.35, 0.05, 0.6, 3, 0.32, Math.PI);
};

const i0 = (o: number): string => (o === 0 ? W : '#c9a8ff');

/** Heavy Strike: an uppercut smashing through a guard. */
const heavyIcon: Draw = (P) => {
  shield(P, -0.35, 0.2, 0.55, '#9a8aa8');
  P.detail([[-0.55, -0.15], [-0.32, 0.15], [-0.48, 0.4], [-0.25, 0.65]], 0.08);
  fist(P, 0.25, -0.1, 0.6, -Math.PI / 2 + 0.35, P.accent);
  P.burst(0.38, -0.72, 0.1, 0.24, 6, W);
};

/** Grab: an open hand reaching to seize. */
const grabIcon: Draw = (P) => {
  P.ink(rrect(T(0, 0.1, 1), -0.42, -0.05, 0.84, 0.72, 0.2), W);
  for (const x of [-0.3, -0.06, 0.18]) P.stroke([[x, 0.05], [x - 0.04, -0.72]], W, 0.16);
  P.stroke([[0.36, 0.25], [0.74, -0.2]], W, 0.16);
  P.ring(0, 0.25, 0.92, P.accent, 0.07, Math.PI * 0.15, Math.PI * 0.85);
};

/** Evasive: burst out of a combo. */
const evasiveIcon: Draw = (P) => {
  P.burst(0, 0, 0.45, 0.92, 10, P.accent);
  person(P, 0, 0.12, 0.62);
  arrow(P, [0.15, 0.1], [0.9, -0.55], W, 0.09, 0.2);
};

const ICONS: Record<BaseCharId, Partial<Record<IconSlot, Draw>>> = {
  vesta: {
    skill1: (P) => {
      for (let i = 0; i < 3; i++) flame(P, -0.55 - i * 0.12, -0.35 + i * 0.35, 0.3 + (i === 1 ? 0.06 : 0), -Math.PI / 2, P.accent);
      fist(P, 0.22, 0, 0.62);
    },
    skill2: (P) => {
      flame(P, 0, 0.15, 0.85, 0, P.accent);
      fist(P, 0, 0.0, 0.5, -Math.PI / 2);
      arrow(P, [0.72, 0.6], [0.72, -0.6], W, 0.1, 0.22);
    },
    skill3: (P) => {
      // Blaze Barrage: a volley of burning fists
      flame(P, -0.55, 0.05, 0.75, Math.PI / 2, P.accent);
      fist(P, 0.05, -0.5, 0.42, 0);
      fist(P, 0.32, 0.02, 0.46, 0);
      fist(P, 0.02, 0.52, 0.42, 0);
      P.speedLines(-0.55, -0.5, 0.35, 1, 0.3, Math.PI);
      P.speedLines(-0.55, 0.52, 0.35, 1, 0.3, Math.PI);
    },
    skill4: (P) => {
      // Flame Wheel: a burning cartwheel rolling forward
      ground(P, 0.88);
      P.ring(0.15, 0.08, 0.6, P.accent, 0.16);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        flame(P, 0.15 + Math.cos(a) * 0.62, 0.08 + Math.sin(a) * 0.62, 0.2, a + Math.PI / 2, i % 2 ? W : P.accent);
      }
      P.ink([[0.15, -0.2], [0.35, 0.08], [0.15, 0.36], [-0.05, 0.08]], W, 0.1);
      P.speedLines(-0.62, 0.1, 0.3, 3, 0.3, Math.PI);
    },
    ultimate: (P) => {
      // Supernova: a sun exploding outward in rings of fire
      P.ring(0, 0, 0.94, P.accent, 0.06, 0.2, 1.4);
      P.ring(0, 0, 0.94, P.accent, 0.06, 2.3, 3.6);
      P.ring(0, 0, 0.94, P.accent, 0.06, 4.4, 5.7);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        flame(P, Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.22, a + Math.PI / 2, i % 2 ? W : P.accent);
      }
      P.circle(0, 0, 0.36, '#fff2b0', 0.12);
      P.circle(0, 0, 0.15, W, 0.06);
    },
    awaken: (P) => {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        flame(P, Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.22, a + Math.PI / 2, P.accent);
      }
      flame(P, 0, 0.05, 0.5);
    },
  },
  nerissa: {
    skill1: (P) => {
      const pts: Pt[] = [];
      for (let i = 0; i <= 24; i++) pts.push([0.85 - i * 0.065, Math.sin(i / 2.2) * 0.18]);
      P.stroke(pts, W, 0.1);
      P.stroke(curve(-0.72, 0.3, 0.3, -Math.PI / 2, Math.PI * 0.7), W, 0.12);
      arrow(P, [0.1, -0.55], [-0.55, -0.55], P.accent, 0.1, 0.22);
      drop(P, 0.8, 0.0, 0.2, 0, P.accent);
    },
    skill2: (P) => {
      const pts: Pt[] = [];
      for (let i = 0; i <= 30; i++) {
        const k = i / 30;
        pts.push([-0.85 + k * 1.6, Math.sin(k * Math.PI * 2.2) * 0.45 * (1 - k * 0.3)]);
      }
      P.stroke(pts, W, 0.16);
      drop(P, 0.8, -0.05, 0.22, Math.PI / 2, P.accent);
    },
    skill3: (P) => {
      // Undertow Kick: a low surf slide under an attack passing overhead
      ground(P, 0.75);
      const t = T(0.2, 0.42, 0.62, 0);
      P.ink([t(-0.4, -0.8), t(0.15, -0.8), t(0.15, 0.05), t(0.8, 0.2), t(0.85, 0.55), t(-0.45, 0.55)], W);
      P.stroke(curve(-0.5, 0.35, 0.36, Math.PI * 0.15, Math.PI * 1.55), P.accent, 0.14);
      drop(P, -0.15, 0.55, 0.13, 0, P.accent);
      arrow(P, [-0.85, -0.55], [0.85, -0.55], W, 0.08, 0.2);
      P.detail([[-0.6, -0.3], [0.6, -0.3]], 0.04);
    },
    skill4: (P) => {
      // Still Water: a bubble barrier drinking incoming blows
      P.circle(0, 0.05, 0.6, P.accent + '99', 0.12);
      P.ring(0, 0.05, 0.42, W, 0.05, Math.PI * 1.1, Math.PI * 1.5);
      for (const a of [0.4, 2.5, 4.3]) arrow(P, [Math.cos(a) * 1.02, 0.05 + Math.sin(a) * 1.02], [Math.cos(a) * 0.72, 0.05 + Math.sin(a) * 0.72], W, 0.07, 0.16);
      drop(P, 0, 0.08, 0.3, 0, W);
    },
    ultimate: (P) => {
      ground(P, 0.8);
      P.ink(rrect(T(0, 0, 1), -0.28, -0.35, 0.56, 1.15, 0.12), W);
      for (const [x, y, s] of [
        [-0.35, -0.6, 0.2],
        [0.0, -0.8, 0.24],
        [0.38, -0.58, 0.2],
        [-0.6, -0.3, 0.14],
        [0.62, -0.28, 0.14],
      ] as [number, number, number][])
        drop(P, x, y, s, 0, P.accent);
    },
    awaken: (P) => {
      swirl(P, 0, 0, 0.9, 2.2, W);
      drop(P, 0, 0, 0.22, 0, P.accent);
    },
  },
  gorran: {
    skill1: (P) => {
      const t = T(0.2, 0, 0.85);
      P.ink([t(-0.6, -0.7), t(0.55, -0.45), t(0.95, 0.1), t(0.5, 0.6), t(-0.6, 0.65)], W);
      P.detail([t(-0.2, -0.4), t(0.3, -0.1), t(0.1, 0.35)], 0.06);
      P.speedLines(-0.6, 0.0, 0.45, 3, 0.35, Math.PI, P.accent);
    },
    skill2: (P) => {
      // Quake Wave: a stomp sends a shockwave rolling along the floor
      ground(P, 0.8);
      const t = T(-0.5, 0.2, 0.55);
      P.ink([t(-0.45, -0.95), t(0.1, -0.95), t(0.1, 0.0), t(0.75, 0.15), t(0.8, 0.6), t(-0.5, 0.6)], W);
      for (const r of [0.5, 0.8, 1.1]) P.stroke(curve(-0.3, 0.8, r, -Math.PI * 0.42, -Math.PI * 0.06, 10), P.accent, 0.09);
      rock(P, 0.55, 0.42, 0.15, 0.3);
      rock(P, 0.8, 0.12, 0.11, -0.5);
    },
    skill3: (P) => {
      // Rock Bottom: hoist overhead and slam down
      ground(P, 0.82);
      crack(P, 0, 0.82, 1);
      person(P, 0.1, -0.35, 0.55);
      P.ink(rrect(T(0, 0, 1), -0.7, 0.05, 0.4, 0.55, 0.12), P.accent, 0.1);
      P.ink(rrect(T(0, 0, 1), 0.3, 0.05, 0.4, 0.55, 0.12), P.accent, 0.1);
      arrow(P, [-0.6, -0.75], [-0.6, -0.15], W, 0.1, 0.2);
      arrow(P, [0.75, -0.75], [0.75, -0.15], W, 0.1, 0.2);
    },
    skill4: (P) => {
      shield(P, 0, 0, 0.9);
      P.ink([[-0.48, 0.42], [-0.12, -0.35], [0.05, -0.05], [0.22, -0.48], [0.5, 0.42]], P.accent, 0.1);
    },
    ultimate: (P) => {
      // Avalanche: a mountain falling from the sky onto a marked spot
      ground(P, 0.86);
      ellipse(P, 0, 0.86, 0.75, 0.16, P.accent, 0.07);
      rock(P, 0, -0.18, 0.6, 0.3, P.accent);
      P.speedLines(0, -0.92, 0.28, 3, 0.36, -Math.PI / 2);
      crack(P, -0.55, 0.86, 0.45);
      crack(P, 0.55, 0.86, 0.45);
    },
    awaken: (P) => {
      P.ink([[0, 0.85], [-0.85, -0.05], [-0.6, -0.65], [-0.2, -0.75], [0, -0.45], [0.2, -0.75], [0.6, -0.65], [0.85, -0.05]], P.accent);
      P.detail([[-0.15, -0.45], [0.05, -0.05], [-0.1, 0.25], [0.1, 0.5]], 0.07);
    },
  },
  juno: {
    skill1: (P) => {
      // Arc Dash: a lightning path pinballing through three targets
      const pts: Pt[] = [[-0.85, 0.6], [-0.38, -0.42], [0.12, 0.45], [0.72, -0.52]];
      P.stroke(pts, P.accent, 0.12);
      P.stroke(pts, W, 0.04);
      for (const [x, y] of pts.slice(1)) P.circle(x, y, 0.17, W, 0.08);
      bolt(P, -0.72, 0.62, 0.2, 0.5, P.accent);
    },
    skill2: (P) => {
      // Overload Palm: a charged palm wrapped in rings of current
      for (const r of [0.95, 0.76]) P.ring(0, 0.05, r, P.accent, 0.05);
      P.ink(rrect(T(0, 0, 1), -0.38, -0.3, 0.76, 0.8, 0.24), W);
      for (const x of [-0.26, -0.09, 0.08, 0.25]) P.stroke([[x, -0.25], [x, -0.62]], W, 0.13);
      bolt(P, 0, 0.12, 0.34, 0.2, P.accent);
    },
    skill3: (P) => {
      // Thunder Knee: a rising knee wrapped in lightning
      const t = T(0.05, 0.15, 0.9, -0.5);
      P.ink(rrect(t, -0.25, -0.85, 0.42, 0.95, 0.16), W);
      P.ink(rrect(t, -0.2, 0.0, 0.85, 0.42, 0.16), W);
      bolt(P, -0.55, -0.15, 0.42, 0.2, P.accent);
      bolt(P, 0.62, -0.45, 0.32, -0.3, P.accent);
      arrow(P, [0.6, 0.85], [0.6, 0.1], W, 0.08, 0.18);
    },
    skill4: (P) => {
      // Volt Flurry: blurred jabs crackling with current
      for (const [x, y, s] of [[-0.35, -0.5, 0.38], [0.2, -0.1, 0.44], [-0.3, 0.45, 0.38]] as [number, number, number][]) fist(P, x, y, s, 0);
      bolt(P, 0.62, -0.55, 0.28, 0.4, P.accent);
      bolt(P, 0.68, 0.48, 0.26, -0.4, P.accent);
      P.speedLines(-0.72, -0.1, 0.3, 3, 0.45, Math.PI);
    },
    ultimate: (P) => {
      // Thunderhead: a storm cloud raining bolts over everything
      cloud(P, 0, -0.45, 0.78, '#5a5470');
      for (const x of [-0.5, 0, 0.5]) bolt(P, x, 0.42, 0.36, 0, x === 0 ? W : P.accent);
    },
    awaken: (P) => {
      P.ink(rrect(T(0, 0.05, 1), -0.42, -0.7, 0.84, 1.45, 0.1), W);
      P.ink(rrect(T(0, 0.05, 1), -0.16, -0.85, 0.32, 0.16, 0.04), W, 0.1);
      bolt(P, 0, 0.05, 0.48, 0, P.accent);
    },
  },
  tamsin: {
    skill1: (P) => {
      const chev = (x: number, c: string) =>
        P.stroke(
          [
            [x - 0.25, -0.55],
            [x + 0.2, 0],
            [x - 0.25, 0.55],
          ],
          c,
          0.16,
        );
      chev(-0.15, W);
      chev(0.4, P.accent);
      P.speedLines(-0.55, 0, 0.35, 3, 0.3, Math.PI);
    },
    skill2: (P) => {
      for (const x of [-0.5, 0, 0.5]) {
        const pts: Pt[] = [];
        for (let i = 0; i <= 16; i++) {
          const k = i / 16;
          pts.push([x + Math.sin(k * Math.PI * 1.5) * 0.18, 0.8 - k * 1.3]);
        }
        P.stroke(pts, x === 0 ? P.accent : W, 0.1);
        arrow(P, pts[pts.length - 2], [x + Math.sin(Math.PI * 1.5) * 0.18, -0.65], x === 0 ? P.accent : W, 0.1, 0.22);
      }
    },
    skill3: (P) => {
      funnel(P, 0, 0, 0.9, W);
      for (const [x, y] of [
        [-0.8, -0.4],
        [0.78, 0.0],
        [-0.65, 0.5],
      ] as Pt[])
        P.circle(x, y, 0.07, P.accent, 0.05);
    },
    skill4: (P) => {
      // Downburst: a column of wind slammed straight down
      ground(P, 0.86);
      for (const x of [-0.36, 0, 0.36]) arrow(P, [x, -0.62], [x, 0.52], x === 0 ? P.accent : W, 0.1, 0.22);
      P.burst(0, 0.86, 0.12, 0.32, 7, P.accent);
      arrow(P, [0.76, -0.1], [0.76, -0.82], W, 0.07, 0.16);
    },
    ultimate: (P) => {
      funnel(P, 0, 0.05, 1.0, W);
      arrow(P, [0.85, 0.7], [0.85, -0.4], P.accent, 0.09, 0.2);
      arrow(P, [-0.85, 0.7], [-0.85, -0.4], P.accent, 0.09, 0.2);
    },
    awaken: (P) => {
      wing(P, -0.08, 0.1, 0.9, -1, W);
      wing(P, 0.08, 0.1, 0.9, 1, W);
      P.circle(0, 0.15, 0.14, P.accent, 0.08);
    },
  },
  halvard: {
    skill1: (P) => {
      // Shield Bash: an ice shield shoving forward
      shield(P, -0.28, 0, 0.82, P.accent);
      snowflake(P, -0.28, -0.04, 0.3);
      P.burst(0.55, 0, 0.16, 0.4, 8, W);
      arrow(P, [0.3, -0.66], [0.9, -0.66], W, 0.08, 0.18);
      arrow(P, [0.3, 0.66], [0.9, 0.66], W, 0.08, 0.18);
    },
    skill2: (P) => {
      ground(P, 0.75);
      P.ink([[-0.25, 0.75], [0.0, -0.9], [0.28, 0.75]], W);
      P.ink([[-0.75, 0.75], [-0.48, -0.25], [-0.25, 0.75]], P.accent);
      P.ink([[0.28, 0.75], [0.55, -0.15], [0.8, 0.75]], P.accent);
    },
    skill3: (P) => {
      // Glacial Lock: a frozen enemy kicked like a bowling ball
      ground(P, 0.82);
      P.ink(rrect(T(0, 0, 1), -0.6, -0.4, 0.86, 1.12, 0.1), P.accent + 'cc');
      person(P, -0.17, 0.22, 0.42, W);
      P.speedLines(-0.78, 0.2, 0.28, 3, 0.3, Math.PI);
      for (const [x, r] of [[0.55, 0.35], [0.82, -0.25]] as Pt[]) P.ink(rrect(T(x, 0.42, 1, r), -0.08, -0.32, 0.16, 0.64, 0.06), W, 0.08);
    },
    skill4: (P) => {
      const pts: Pt[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        pts.push([Math.cos(a) * 0.85, Math.sin(a) * 0.85]);
      }
      P.ink(pts, P.accent + 'cc');
      P.stroke([[-0.35, -0.3], [-0.05, -0.55]], W, 0.08);
      P.stroke([[-0.45, 0.0], [0.15, -0.5]], W, 0.06);
      arrow(P, [0.2, 0.3], [-0.45, 0.3], W, 0.09, 0.2);
    },
    ultimate: (P) => {
      // Blizzard Prison: a dome of ice freezing everyone inside
      ground(P, 0.72);
      const dome = new Path2D();
      dome.arc(0, 0.72, 0.92, Math.PI, 0);
      dome.closePath();
      P.ink(dome, P.accent + 'aa');
      P.detail([[-0.65, 0.72], [-0.32, 0.0]], 0.05);
      P.detail([[0.32, 0.0], [0.65, 0.72]], 0.05);
      snowflake(P, 0, 0.2, 0.3);
      person(P, -0.48, 0.48, 0.26);
      person(P, 0.48, 0.48, 0.26);
    },
    awaken: (P) => {
      P.ring(0, 0, 0.88, P.accent, 0.08);
      snowflake(P, 0, 0, 0.66);
    },
  },
  vesper: {
    skill1: (P) => {
      // Shadow Swap: two figures trading places through the dark
      person(P, -0.52, 0.25, 0.6, '#2e2244');
      person(P, 0.52, 0.25, 0.6, W);
      const top = curve(0, 0.0, 0.55, Math.PI * 1.15, Math.PI * 1.85, 12);
      P.stroke(top, P.accent, 0.09);
      arrow(P, top[top.length - 2], top[top.length - 1], P.accent, 0.09, 0.2);
      const bot = curve(0, 0.2, 0.55, Math.PI * 0.15, Math.PI * 0.85, 12);
      P.stroke(bot, P.accent, 0.09);
      arrow(P, bot[bot.length - 2], bot[bot.length - 1], P.accent, 0.09, 0.2);
    },
    skill2: (P) => {
      // Night Rend: three shadow claws tearing past
      crescentMoon(P, 0.45, -0.5, 0.32, P.accent, Math.PI);
      for (const o of [-0.38, 0, 0.38]) {
        const pts: Pt[] = [];
        for (let i = 0; i <= 12; i++) {
          const k = i / 12;
          pts.push([-0.75 + k * 1.45 + o * 0.3, 0.7 - k * 1.25 + o]);
        }
        P.stroke(pts, i0(o), 0.14 - Math.abs(o) * 0.08);
      }
    },
    skill3: (P) => {
      const pool = new Path2D();
      pool.ellipse(0, 0.6, 0.9, 0.26, 0, 0, Math.PI * 2);
      P.ink(pool, '#2a1650');
      for (const [x, h, r] of [[-0.55, 0.85, -0.3], [-0.15, 1.2, -0.1], [0.25, 1.05, 0.15], [0.6, 0.75, 0.35]] as [number, number, number][]) {
        const t = T(x, 0.6, 1, r);
        P.ink([t(-0.1, 0), t(-0.04, -h), t(0.02, -h * 0.82), t(0.1, 0)], '#3a2a5a', 0.1);
        P.ink([t(-0.04, -h), t(0.02, -h * 0.82), t(0.06, -h * 0.98)], P.accent, 0.06);
      }
    },
    skill4: (P) => {
      crescentMoon(P, -0.1, 0, 0.8, P.accent, 0);
      arrow(P, [0.75, -0.55], [0.5, 0.55], W, 0.1, 0.22);
    },
    ultimate: (P) => {
      const glow = new Path2D();
      glow.arc(0, 0, 0.78, 0, Math.PI * 2);
      P.ink(glow, P.accent, 0.12);
      P.circle(0, 0, 0.6, '#0a0612', 0.1);
      const ring = new Path2D();
      ring.ellipse(0, 0, 0.98, 0.26, -0.35, 0, Math.PI * 2);
      P.g.lineWidth = 0.1;
      P.g.strokeStyle = INK;
      P.g.stroke(ring);
      P.g.lineWidth = 0.05;
      P.g.strokeStyle = W;
      P.g.stroke(ring);
    },
    awaken: (P) => {
      P.ring(0, 0, 0.88, P.accent, 0.08);
      P.burst(0, 0, 0.45, 0.72, 12, P.accent);
      P.circle(0.06, -0.04, 0.42, '#0a0612', 0.1);
    },
  },
  briar: {
    skill1: (P) => {
      // Grapple Vine: a vine hook hauling Briar across the arena
      const pts: Pt[] = [];
      for (let i = 0; i <= 20; i++) {
        const k = i / 20;
        pts.push([-0.55 + k * 1.3, 0.3 - k * 0.68 + Math.sin(k * Math.PI * 3) * 0.07]);
      }
      P.stroke(pts, '#6e4a26', 0.1);
      leaf(P, 0.0, -0.05, 0.16, 0.6, P.accent);
      leaf(P, 0.36, -0.24, 0.14, -0.4, P.accent);
      P.stroke(curve(0.8, -0.24, 0.17, -Math.PI * 0.5, Math.PI * 0.9), W, 0.1);
      person(P, -0.64, 0.45, 0.5);
      arrow(P, [-0.86, -0.25], [-0.32, -0.66], W, 0.07, 0.16);
    },
    skill2: (P) => {
      ground(P, 0.75);
      [0.25, 0.35, 0.48, 0.62, 0.78].forEach((h, i) => thorn(P, -0.75 + i * 0.36, 0.75, 0.16, h * 1.25));
      arrow(P, [-0.85, -0.65], [0.6, -0.65], P.accent, 0.1, 0.22);
    },
    skill3: (P) => {
      person(P, 0, -0.05, 0.75, W);
      for (const s of [-1, 1]) {
        P.stroke([[s * 0.7, 0.85], [s * 0.55, 0.3], [s * 0.15, 0.05], [s * -0.1, 0.25]], '#8a5a32', 0.13);
        P.stroke([[s * 0.45, 0.85], [s * 0.35, 0.5], [s * 0.05, 0.42]], '#6e4a26', 0.1);
      }
      leaf(P, 0.62, 0.32, 0.18, 0.5, P.accent);
    },
    skill4: (P) => {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const t = T(0, 0, 1, a);
        P.ink([t(0.62, -0.13), t(1.0, 0), t(0.62, 0.13)], '#8a5a32', 0.08);
      }
      shield(P, 0, 0, 0.72, '#7a5636');
      leaf(P, 0, 0, 0.35, -0.8, P.accent);
    },
    ultimate: (P) => {
      P.ink([[-0.2, 0.85], [-0.12, 0.0], [0.12, 0.0], [0.2, 0.85]], '#6e4a2a', 0.1);
      P.stroke([[-0.2, 0.85], [-0.6, 0.95]], '#6e4a2a', 0.1);
      P.stroke([[0.2, 0.85], [0.62, 0.95]], '#6e4a2a', 0.1);
      cloud(P, 0, -0.3, 0.85, '#5ab842');
      for (const [x, y] of [[-0.4, -0.35], [0.35, -0.5], [0.1, -0.05]] as Pt[]) P.circle(x, y, 0.1, '#ff9ad0', 0.06);
    },
    awaken: (P) => {
      P.ring(0, 0, 0.88, P.accent, 0.08);
      flower(P, 0, 0, 0.55);
    },
  },
  paragon: {
    skill1: (P) => {
      P.speedLines(-0.35, 0, 0.6, 4, 0.26, Math.PI, P.accent);
      P.ring(0.78, 0, 0.42, P.accent, 0.06, -1.1, 1.1);
      fist(P, 0.25, 0, 0.62);
    },
    skill2: (P) => {
      for (const dy of [-0.18, 0.18]) {
        P.stroke(
          [
            [-0.2, -0.05 + dy * 0.6],
            [0.95, dy * 2.2],
          ],
          P.accent,
          0.14,
        );
      }
      eye(P, -0.45, -0.05, 0.45);
    },
    skill3: (P) => {
      fist(P, -0.1, -0.45, 0.42);
      fist(P, 0.25, 0.05, 0.45);
      fist(P, -0.15, 0.5, 0.42);
      P.burst(0.78, -0.4, 0.07, 0.2, 6, P.accent);
      P.burst(0.82, 0.45, 0.07, 0.2, 6, P.accent);
    },
    skill4: (P) => {
      ground(P, 0.65);
      P.burst(0, 0.65, 0.2, 0.55, 10, P.accent);
      crack(P, -0.55, 0.85, 0.5);
      crack(P, 0.55, 0.85, 0.5);
      fist(P, 0, -0.2, 0.55, Math.PI / 2);
      P.speedLines(0, -0.9, 0.3, 3, 0.3, -Math.PI / 2);
    },
    ultimate: (P) => {
      for (const r of [0.6, 0.85, 1.1]) P.ring(-0.35, 0, r, P.accent, 0.07, -0.8, 0.8);
      fist(P, -0.35, 0, 0.62);
    },
    awaken: (P) => {
      P.burst(0, 0, 0.42, 0.95, 8, P.accent);
      P.burst(0, 0, 0.22, 0.5, 8, W, Math.PI / 8);
    },
  },
  kaelen: {
    skill1: (P) => {
      // Phase Blink: a ghost left behind, three Flux charges above
      person(P, -0.5, 0.25, 0.55, '#5a3a7a');
      person(P, 0.5, 0.25, 0.55, W);
      P.speedLines(-0.1, 0.25, 0.3, 3, 0.22, Math.PI, P.accent);
      for (let i = 0; i < 3; i++) P.ink([[-0.4 + i * 0.4, -0.95], [-0.28 + i * 0.4, -0.78], [-0.4 + i * 0.4, -0.61], [-0.52 + i * 0.4, -0.78]], P.accent, 0.08);
    },
    skill2: (P) => {
      // Plasma Snare: two floating nodes linked by a fence beam
      ground(P, 0.85);
      const zig: Pt[] = [];
      for (let i = 0; i <= 8; i++) zig.push([-0.55 + i * 0.1375, -0.05 + (i % 2 ? -0.12 : 0.12)]);
      P.stroke(zig, P.accent, 0.08);
      for (const x of [-0.6, 0.6]) {
        P.ring(x, -0.05, 0.32, P.accent, 0.05);
        P.circle(x, -0.05, 0.2, W, 0.1);
        P.detail([[x, 0.25], [x, 0.65]], 0.04);
      }
    },
    skill3: (P) => {
      // Ion Lance: a bolt piercing straight through two figures
      person(P, -0.15, 0.2, 0.45, '#5a3a7a');
      person(P, 0.3, 0.2, 0.45, '#5a3a7a');
      arrow(P, [-0.92, 0.0], [0.92, 0.0], P.accent, 0.14, 0.3);
      P.stroke([[-0.92, 0.0], [0.6, 0.0]], W, 0.05);
    },
    skill4: (P) => {
      // Flux Rupture: a node detonating, dragging everything inward
      P.burst(0, 0, 0.28, 0.6, 10, P.accent);
      P.circle(0, 0, 0.2, W, 0.08);
      for (const a of [0.4, 1.95, 3.5, 5.05]) arrow(P, [Math.cos(a) * 1.0, Math.sin(a) * 1.0], [Math.cos(a) * 0.68, Math.sin(a) * 0.68], W, 0.07, 0.16);
    },
    ultimate: (P) => {
      // Supercollider: two orbs converging on a pinned target
      person(P, 0, 0.15, 0.55, W);
      for (const s of [-1, 1]) {
        P.circle(s * 0.78, -0.1, 0.2, P.accent, 0.1);
        arrow(P, [s * 0.55, -0.1], [s * 0.25, -0.1], P.accent, 0.08, 0.16);
      }
      P.burst(0, -0.1, 0.1, 0.28, 8, '#ffffff');
    },
    awaken: (P) => {
      // Overclock: charges spinning around a hot core
      P.ring(0, 0, 0.78, P.accent, 0.08);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
        P.ink([[Math.cos(a) * 0.78, Math.sin(a) * 0.78 - 0.16], [Math.cos(a) * 0.78 + 0.12, Math.sin(a) * 0.78], [Math.cos(a) * 0.78, Math.sin(a) * 0.78 + 0.16], [Math.cos(a) * 0.78 - 0.12, Math.sin(a) * 0.78]], W, 0.08);
      }
      P.burst(0, 0, 0.2, 0.42, 6, P.accent);
    },
  },
  sora: {
    skill1: (P) => {
      // Sonic Boom: a widening wall of sound shoving a figure away
      for (const [r, c] of [[0.35, W], [0.62, P.accent], [0.9, W]] as [number, string][]) P.stroke(curve(-0.75, 0.1, r, -0.75, 0.75, 12), c, 0.1);
      person(P, 0.62, 0.25, 0.42, '#2a5a6a');
      arrow(P, [0.35, -0.65], [0.88, -0.65], W, 0.07, 0.16);
    },
    skill2: (P) => {
      // Silence Shriek: a shout crossed out
      const t = T(-0.2, 0, 1);
      P.ink([t(-0.55, -0.2), t(-0.25, -0.2), t(0.15, -0.5), t(0.15, 0.5), t(-0.25, 0.2), t(-0.55, 0.2)], W);
      for (const r of [0.35, 0.55]) P.stroke(curve(0.0, 0, r, -0.6, 0.6, 8), P.accent, 0.07);
      P.ring(0, 0, 0.88, '#ff5a6a', 0.1);
      P.stroke([[-0.62, 0.62], [0.62, -0.62]], '#ff5a6a', 0.1);
    },
    skill3: (P) => {
      // Resonant Strike: a tuned palm cracking a shield
      shield(P, 0.3, 0.05, 0.7, '#9fb8c8');
      P.detail([[0.3, -0.55], [0.18, -0.1], [0.42, 0.15], [0.25, 0.6]], 0.08);
      P.ink(rrect(T(-0.45, 0.05, 1, 0), -0.28, -0.3, 0.5, 0.6, 0.18), W);
      for (const r of [0.5, 0.7]) P.stroke(curve(-0.15, 0.05, r, -0.6, 0.6, 8), P.accent, 0.06);
    },
    skill4: (P) => {
      // Doppler Dash: a blur trailing delayed booms
      person(P, 0.6, 0.15, 0.5);
      const g = P.g;
      g.setLineDash([0.12, 0.1]);
      P.stroke([[-0.9, 0.15], [0.3, 0.15]], W, 0.05);
      g.setLineDash([]);
      for (const x of [-0.65, -0.2]) P.burst(x, 0.15, 0.1, 0.26, 7, P.accent);
    },
    ultimate: (P) => {
      // Crescendo: four swelling pulses under a music note
      ground(P, 0.82);
      for (const r of [0.3, 0.5, 0.7, 0.9]) P.stroke(curve(0, 0.82, r, Math.PI, Math.PI * 2, 16), r === 0.9 ? W : P.accent, 0.07);
      P.circle(-0.12, 0.25, 0.12, W, 0.08);
      P.stroke([[-0.02, 0.25], [-0.02, -0.25], [0.2, -0.15]], W, 0.07);
    },
    awaken: (P) => {
      // Fortissimo: a double note inside a beat ring
      P.ring(0, 0, 0.82, P.accent, 0.08);
      P.circle(-0.28, 0.32, 0.15, W, 0.08);
      P.circle(0.22, 0.22, 0.15, W, 0.08);
      P.stroke([[-0.15, 0.32], [-0.15, -0.38], [0.35, -0.48], [0.35, 0.22]], W, 0.08);
    },
  },
  magnus: {
    skill1: (P) => {
      // Prism Aegis: a hex shell bouncing a projectile back
      const hex: Pt[] = [];
      for (let i = 0; i < 6; i++) hex.push([Math.cos((i / 6) * Math.PI * 2) * 0.6 - 0.2, Math.sin((i / 6) * Math.PI * 2) * 0.6]);
      P.ink(hex, P.accent + 'aa');
      P.detail([[-0.5, -0.5], [0.1, 0.5]], 0.04);
      P.circle(0.75, -0.55, 0.12, W, 0.07);
      arrow(P, [0.45, -0.2], [0.85, -0.5], W, 0.07, 0.16);
      arrow(P, [0.85, 0.5], [0.45, 0.2], W, 0.07, 0.16);
    },
    skill2: (P) => {
      // Quartz Catapult: a crystal lobbed in an arc
      ground(P, 0.82);
      const g = P.g;
      g.setLineDash([0.1, 0.08]);
      P.stroke(curve(0, 0.82, 0.78, Math.PI * 1.05, Math.PI * 1.95, 14), W, 0.05);
      g.setLineDash([]);
      P.ink([[0.05, -0.62], [0.25, -0.35], [0.05, -0.08], [-0.15, -0.35]], P.accent);
      P.burst(0.72, 0.82, 0.1, 0.3, 7, P.accent);
    },
    skill3: (P) => {
      // Mirror Shards: crystal armor blasting outward
      for (let i = 0; i < 8; i++) shard(P, Math.cos((i / 8) * Math.PI * 2) * 0.62, Math.sin((i / 8) * Math.PI * 2) * 0.62, 0.26, (i / 8) * Math.PI * 2, i % 2 ? W : P.accent);
      P.ink([[0, -0.3], [0.24, 0], [0, 0.3], [-0.24, 0]], W);
    },
    skill4: (P) => {
      // Crystal Lance: a spear piercing an armor plate
      P.ink(rrect(T(0.45, 0, 1), -0.12, -0.6, 0.24, 1.2, 0.06), '#9a8aa8');
      P.detail([[0.4, -0.2], [0.5, 0.1]], 0.05);
      shard(P, 0.0, 0, 0.9, 0, P.accent);
    },
    ultimate: (P) => {
      // Titanform: towering over a normal-sized fighter
      ground(P, 0.88);
      person(P, -0.18, 0.12, 1.15, P.accent);
      person(P, 0.62, 0.62, 0.38, W);
      arrow(P, [0.62, -0.1], [0.62, -0.75], W, 0.07, 0.16);
    },
    awaken: (P) => {
      // Geode Heart: a gem in a ring
      P.ring(0, 0, 0.82, P.accent, 0.08);
      P.ink([[0, -0.55], [0.42, -0.1], [0, 0.55], [-0.42, -0.1]], W);
      P.detail([[-0.42, -0.1], [0.42, -0.1]], 0.05);
      P.detail([[0, -0.55], [0, 0.55]], 0.04);
    },
  },
  zephyrine: {
    skill1: (P) => {
      // Gravity Well: a vortex dragging things inward
      swirl(P, 0, 0, 0.62, 1.8, P.accent);
      P.circle(0, 0, 0.13, '#120d20', 0.08);
      for (const a of [0.8, 2.9, 4.9]) arrow(P, [Math.cos(a) * 1.0, Math.sin(a) * 1.0], [Math.cos(a) * 0.74, Math.sin(a) * 0.74], W, 0.07, 0.15);
    },
    skill2: (P) => {
      // Void Dive: up into the sky, then a dive bomb
      ground(P, 0.86);
      arrow(P, [-0.6, 0.7], [-0.6, -0.65], W, 0.08, 0.18);
      P.stroke(curve(-0.05, -0.55, 0.55, Math.PI, Math.PI * 1.5, 10).reverse(), P.accent, 0.08);
      arrow(P, [0.5, -0.55], [0.55, 0.65], P.accent, 0.1, 0.22);
      P.burst(0.55, 0.86, 0.1, 0.3, 7, P.accent);
    },
    skill3: (P) => {
      // Gravity Crush: a weight slamming a flyer into the floor
      ground(P, 0.86);
      P.ink(rrect(T(0, -0.6, 1), -0.32, -0.25, 0.64, 0.4, 0.08), '#3a2a5a');
      P.detail([[-0.15, -0.6], [0.15, -0.6]], 0.06);
      person(P, 0, 0.35, 0.42, W);
      for (const x of [-0.6, 0.6]) arrow(P, [x, -0.5], [x, 0.6], P.accent, 0.08, 0.18);
    },
    skill4: (P) => {
      // Rift Recall: a portal with a return arrow
      const ring = new Path2D();
      ring.ellipse(-0.45, 0.2, 0.22, 0.55, 0, 0, Math.PI * 2);
      P.ink(ring, '#120d20');
      P.g.lineWidth = 0.06;
      P.g.strokeStyle = P.accent;
      P.g.stroke(ring);
      const back = curve(0.15, 0.0, 0.55, -Math.PI * 0.1, -Math.PI * 0.95, 12);
      P.stroke(back, W, 0.08);
      arrow(P, back[back.length - 2], back[back.length - 1], W, 0.08, 0.18);
      person(P, 0.62, 0.35, 0.4, W);
    },
    ultimate: (P) => {
      // Collapse: a singularity swallowing everyone around it
      swirl(P, 0, 0, 0.9, 1.2, P.accent);
      P.circle(0, 0, 0.32, '#0a0612', 0.12);
      for (const a of [0.3, 2.4, 4.4]) person(P, Math.cos(a) * 0.72, Math.sin(a) * 0.72 + 0.1, 0.24, W);
    },
    awaken: (P) => {
      // Event Horizon: a dark sun ringed with orbiting shards
      P.ring(0, 0, 0.84, P.accent, 0.07);
      P.circle(0, 0, 0.45, '#120d20', 0.12);
      P.ring(0, 0, 0.45, W, 0.04, 0.2, 2.2);
      for (let i = 0; i < 4; i++) P.circle(Math.cos(i * 1.57 + 0.4) * 0.84, Math.sin(i * 1.57 + 0.4) * 0.84, 0.08, W, 0.05);
    },
  },
  mateo: {
    skill1: (P) => {
      // Rainbow Dash: a fist riding a rainbow
      ['#ff4a4a', '#ff9a2a', '#ffe14a', '#5ae05a', '#4ab0ff', '#8a5aff'].forEach((c, i) => P.stroke([[-0.95, -0.35 + i * 0.13], [0.0, -0.35 + i * 0.13]], c, 0.09));
      fist(P, 0.35, 0, 0.58);
    },
    skill2: (P) => {
      // Prism Cannon: white light in, seven colours out
      P.stroke([[-0.95, 0.05], [-0.35, 0.05]], W, 0.1);
      ['#ff4a4a', '#ff9a2a', '#ffe14a', '#5ae05a', '#4ab0ff', '#8a5aff', '#ff7ab0'].forEach((c, i) => P.stroke([[0.15, 0.05], [0.95, -0.6 + i * 0.2]], c, 0.07));
      P.ink([[-0.15, -0.55], [0.3, 0.45], [-0.6, 0.45]], '#e8f4ff');
    },
    skill3: (P) => {
      // Element Shift: the six-colour wheel turning
      ['#ff4a4a', '#4ab0ff', '#ffe14a', '#bff0ff', '#5ae05a', '#8a5aff'].forEach((c, i) => {
        const a0 = (i / 6) * Math.PI * 2;
        const a1 = ((i + 1) / 6) * Math.PI * 2;
        const p = new Path2D();
        p.moveTo(0, 0);
        p.arc(0, 0, 0.62, a0, a1);
        p.closePath();
        P.ink(p, c, 0.08);
      });
      const r = curve(0, 0, 0.88, -0.4, 1.2, 10);
      P.stroke(r, W, 0.07);
      arrow(P, r[r.length - 2], r[r.length - 1], W, 0.07, 0.16);
    },
    skill4: (P) => {
      // Spud Meteor: a golden potato bouncing through
      ground(P, 0.86);
      const g = P.g;
      g.setLineDash([0.08, 0.08]);
      P.stroke(curve(0.35, 0.86, 0.45, Math.PI, Math.PI * 2, 10), W, 0.05);
      g.setLineDash([]);
      const pot = new Path2D();
      pot.ellipse(-0.3, -0.15, 0.48, 0.34, -0.5, 0, Math.PI * 2);
      P.ink(pot, '#e0b040');
      for (const [x, y] of [[-0.45, -0.25], [-0.2, 0.0], [-0.1, -0.3]] as Pt[]) P.circle(x, y, 0.045, '#8a6020', 0.03);
      P.speedLines(-0.55, -0.55, 0.3, 3, 0.18, -Math.PI * 0.72, P.accent);
    },
    ultimate: (P) => {
      // Infinite Spectrum: every colour around one white beam
      ['#ff4a4a', '#ff9a2a', '#ffe14a', '#5ae05a', '#4ab0ff', '#8a5aff'].forEach((c, i) => {
        const a = (i / 6) * Math.PI * 2;
        P.ink([[Math.cos(a - 0.2) * 0.4, Math.sin(a - 0.2) * 0.4], [Math.cos(a) * 0.95, Math.sin(a) * 0.95], [Math.cos(a + 0.2) * 0.4, Math.sin(a + 0.2) * 0.4]], c, 0.08);
      });
      P.circle(0, 0, 0.32, W, 0.1);
    },
    awaken: (P) => {
      // Full Spectrum: rainbow rings
      ['#8a5aff', '#4ab0ff', '#5ae05a', '#ffe14a', '#ff9a2a', '#ff4a4a'].forEach((c, i) => P.ring(0, 0, 0.3 + i * 0.11, c, 0.07));
    },
  },
};


// ---------------------------------------------------------------------------
// Forge abilities (creator-only, drawn in the owner's element colours)
// ---------------------------------------------------------------------------
/** A glowing orb of the owner's element. */
function elOrb(P: Pen, x: number, y: number, r: number): void {
  P.circle(x, y, r, P.accent, 0.12);
  P.circle(x - r * 0.3, y - r * 0.3, r * 0.28, W, 0.04);
}

const FORGE_ICONS: Record<string, Draw> = {
  f_bolt: (P) => {
    fist(P, -0.5, 0.25, 0.42, -0.35);
    P.speedLines(-0.05, -0.12, 0.45, 3, 0.2, Math.PI - 0.35, P.accent);
    elOrb(P, 0.5, -0.32, 0.34);
  },
  f_volley: (P) => {
    for (let i = 0; i < 5; i++) {
      const a = -1.25 + i * 0.32;
      const x = -0.7 + Math.cos(a) * 1.35;
      const y = 0.75 + Math.sin(a) * 1.35;
      P.stroke([[-0.7, 0.75], [-0.7 + Math.cos(a) * 0.9, 0.75 + Math.sin(a) * 0.9]], P.accent, 0.05);
      elOrb(P, x, y, 0.16);
    }
    P.circle(-0.7, 0.75, 0.2, W, 0.1);
  },
  f_wave: (P) => {
    ground(P, 0.78);
    const crest: Pt[] = [];
    for (let i = 0; i <= 24; i++) {
      const k = i / 24;
      crest.push([-0.85 + k * 1.5, 0.7 - Math.sin(k * Math.PI) * 0.75 * k]);
    }
    crest.push([0.65, 0.7]);
    P.ink(crest, P.accent);
    P.ink([[0.35, -0.12], [0.62, -0.32], [0.6, 0.0]], W, 0.08);
    arrow(P, [0.55, 0.45], [0.95, 0.45], W, 0.09, 0.18);
  },
  f_orbit: (P) => {
    ellipse(P, 0, 0.12, 0.9, 0.38, P.accent, 0.07);
    person(P, 0, 0.0, 0.6);
    elOrb(P, -0.82, 0.22, 0.17);
    elOrb(P, 0.78, -0.02, 0.17);
    elOrb(P, 0.18, 0.5, 0.17);
  },
  f_surge: (P) => {
    P.ink([[-0.95, 0.18], [0.1, -0.08], [0.1, 0.32], [-0.95, 0.42]], P.accent, 0.1);
    P.burst(-0.62, 0.3, 0.1, 0.22, 6, W);
    P.burst(-0.25, 0.22, 0.1, 0.24, 6, W);
    fist(P, 0.45, 0.12, 0.5);
  },
  f_flash: (P) => {
    P.g.globalAlpha = 0.45;
    person(P, -0.55, 0.1, 0.62);
    P.g.globalAlpha = 1;
    P.stroke([[-0.3, -0.35], [-0.05, -0.05], [0.05, -0.3], [0.3, 0.0]], P.accent, 0.08);
    fist(P, 0.45, 0.32, 0.42, Math.PI);
    P.burst(0.45, -0.45, 0.08, 0.2, 5, P.accent);
  },
  f_comet: (P) => {
    ground(P, 0.82);
    P.burst(0.45, 0.72, 0.12, 0.3, 7, P.accent);
    for (let i = 0; i < 3; i++) P.stroke([[-0.85 + i * 0.12, -0.85 + i * 0.22], [0.1 + i * 0.05, 0.15 + i * 0.05]], i === 1 ? W : P.accent, 0.11 - i * 0.02);
    elOrb(P, 0.32, 0.42, 0.3);
  },
  f_nova: (P) => {
    P.ring(0, 0, 0.88, P.accent, 0.07);
    P.ring(0, 0, 0.62, W, 0.06);
    P.burst(0, 0, 0.18, 0.42, 8, P.accent);
    P.circle(0, 0, 0.14, W, 0.08);
  },
  f_pillar: (P) => {
    ground(P, 0.82);
    P.ink(rrect(T(0, 0, 1), -0.32, -0.25, 0.64, 1.07, 0.08), P.accent);
    P.detail([[-0.12, 0.0], [-0.12, 0.6]], 0.05);
    P.detail([[0.12, -0.1], [0.12, 0.5]], 0.05);
    person(P, 0.1, -0.68, 0.38);
    arrow(P, [-0.62, 0.35], [-0.62, -0.5], W, 0.08, 0.16);
  },
  f_spiral: (P) => {
    swirl(P, 0.05, 0.15, 0.72, 2.1, P.accent);
    arrow(P, [0.05, 0.35], [0.05, -0.85], W, 0.1, 0.22);
  },
  f_chain: (P) => {
    fist(P, -0.62, 0.3, 0.36, -0.5);
    for (let i = 0; i < 4; i++) ellipse(P, -0.25 + i * 0.25, 0.08 - i * 0.14, 0.12, 0.07, i % 2 ? W : P.accent, 0.06);
    P.stroke([[0.68, -0.48], [0.82, -0.62], [0.82, -0.28], [0.62, -0.18]], P.accent, 0.09);
    arrow(P, [0.55, 0.55], [0.0, 0.55], W, 0.08, 0.16);
  },
  f_suplex: (P) => {
    ground(P, 0.8);
    P.stroke(curve(0, 0.5, 0.7, Math.PI * 0.05, -Math.PI * 1.05).map(([x, y]) => [x, y] as Pt), P.accent, 0.1);
    arrow(P, [-0.63, 0.18], [-0.7, 0.55], P.accent, 0.1, 0.2);
    person(P, 0.0, -0.35, 0.42);
    P.burst(-0.62, 0.72, 0.08, 0.24, 7, W);
  },
  f_barrage: (P) => {
    P.burst(0, 0, 0.32, 0.62, 10, P.accent);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      fist(P, Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.3, a);
    }
  },
  f_breaker: (P) => {
    P.ink([[-0.85, -0.55], [-0.5, -0.75], [-0.45, -0.2], [-0.8, 0.0]], '#9a8aa8', 0.1);
    P.ink([[-0.75, 0.25], [-0.4, 0.05], [-0.35, 0.55], [-0.7, 0.75]], '#9a8aa8', 0.1);
    fist(P, 0.18, 0.0, 0.58, Math.PI);
    for (const [x, y] of [[-0.25, -0.5], [-0.15, 0.55], [-0.45, 0.35]] as Pt[]) P.stroke([[x, y], [x - 0.18, y + (y > 0 ? 0.15 : -0.15)]], P.accent, 0.07);
  },
  f_mirror: (P) => {
    P.ink(rrect(T(0, 0, 1), 0.2, -0.85, 0.45, 1.7, 0.1), P.accent);
    P.detail([[0.32, -0.6], [0.5, -0.3]], 0.05);
    P.detail([[0.32, -0.2], [0.42, -0.05]], 0.05);
    arrow(P, [-0.85, -0.45], [0.1, 0.0], W, 0.08, 0.16);
    arrow(P, [0.1, 0.05], [-0.8, 0.55], P.accent, 0.08, 0.18);
  },
  f_vortex: (P) => {
    swirl(P, 0, 0, 0.6, 1.8, P.accent);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      arrow(P, [Math.cos(a) * 0.98, Math.sin(a) * 0.98], [Math.cos(a) * 0.72, Math.sin(a) * 0.72], W, 0.07, 0.14);
    }
  },
  f_barrier: (P) => {
    ground(P, 0.8);
    const dome: Pt[] = curve(0, 0.8, 0.85, Math.PI, Math.PI * 2);
    P.ink(dome, P.accent, 0.12);
    person(P, 0, 0.32, 0.5);
    for (const [x, y] of [[-0.45, 0.25], [0.45, 0.25], [0, -0.25]] as Pt[]) P.detail([[x - 0.1, y], [x, y - 0.1], [x + 0.1, y]], 0.04);
  },
  f_cry: (P) => {
    person(P, -0.45, 0.15, 0.7);
    for (let i = 0; i < 3; i++) P.ring(-0.2, -0.25, 0.35 + i * 0.25, i === 1 ? W : P.accent, 0.07, -0.7, 0.7);
    P.ink(rrect(T(0, 0, 1), 0.62, -0.92, 0.18, 0.5, 0.06), P.accent, 0.08);
    P.circle(0.71, -0.24, 0.09, P.accent, 0.08);
  },
  f_bloom: (P) => {
    const h = new Path2D();
    h.moveTo(0, 0.78);
    h.bezierCurveTo(-0.95, 0.12, -0.72, -0.78, 0, -0.32);
    h.bezierCurveTo(0.72, -0.78, 0.95, 0.12, 0, 0.78);
    P.ink(h, P.accent);
    P.stroke([[0, -0.15], [0, 0.4]], W, 0.12);
    P.stroke([[-0.27, 0.12], [0.27, 0.12]], W, 0.12);
    leaf(P, 0.72, -0.62, 0.22, -0.6, '#8ad86a');
    leaf(P, -0.72, -0.62, 0.22, -2.5, '#8ad86a');
  },
  f_afterimage: (P) => {
    P.g.globalAlpha = 0.5;
    person(P, -0.4, 0.15, 0.66, P.accent);
    P.g.globalAlpha = 1;
    P.burst(-0.4, 0.15, 0.15, 0.36, 7, W);
    P.stroke(curve(0.35, 0.15, 0.45, Math.PI * 1.1, Math.PI * 1.9), P.accent, 0.08);
    person(P, 0.65, 0.2, 0.4);
  },
  f_beam: (P) => {
    fist(P, -0.65, 0.05, 0.36, 0);
    P.ink([[-0.35, -0.22], [0.95, -0.32], [0.95, 0.42], [-0.35, 0.32]], P.accent, 0.1);
    P.stroke([[-0.3, 0.05], [0.92, 0.05]], W, 0.1);
    P.burst(0.85, 0.05, 0.12, 0.3, 6, W);
  },
  // ---- Ultimates -------------------------------------------------------------
  u_cataclysm: (P) => {
    P.ink(curve(0, 1.75, 1.15, Math.PI * 1.15, Math.PI * 1.85).concat([[0.95, 1.2], [-0.95, 1.2]]), '#9a8aa8', 0.12);
    for (let i = 0; i < 4; i++) flame(P, -0.55 + i * 0.12, -0.6 + i * 0.12, 0.2, -Math.PI * 0.75, i % 2 ? W : P.accent);
    elOrb(P, 0.2, 0.0, 0.38);
    P.burst(0.25, 0.62, 0.15, 0.36, 9, P.accent);
  },
  u_tempest: (P) => {
    cloud(P, 0, -0.55, 0.85, '#c8c8d8');
    bolt(P, -0.45, 0.35, 0.32, 0.2, P.accent);
    bolt(P, 0.1, 0.42, 0.38, 0, W);
    bolt(P, 0.6, 0.32, 0.3, -0.2, P.accent);
  },
  u_thousand: (P) => {
    P.burst(0, 0, 0.22, 0.45, 8, W);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 - Math.PI / 2;
      fist(P, -Math.cos(a) * 0.72, -Math.sin(a) * 0.72, 0.26, a, i % 2 ? W : P.accent);
    }
  },
  u_finalBeam: (P) => {
    P.circle(-0.6, 0.05, 0.42, P.accent, 0.12);
    P.circle(-0.6, 0.05, 0.22, W, 0.08);
    P.ink([[-0.3, -0.42], [1.05, -0.62], [1.05, 0.72], [-0.3, 0.52]], P.accent, 0.12);
    P.ink([[-0.3, -0.15], [1.05, -0.22], [1.05, 0.32], [-0.3, 0.25]], W, 0.08);
  },
};

// ---------------------------------------------------------------------------
const cache = new Map<string, string>();

function typeOf(def: CharacterDef, slot: IconSlot): AttackType | null {
  if (slot.startsWith('skill')) return def.skills[Number(slot.slice(5)) - 1]?.type ?? null;
  if (slot === 'heavy') return def.heavy?.type ?? null;
  if (slot === 'grab') return 'GRAB';
  if (slot === 'ultimate') return def.ultimate.type;
  return null;
}

/** Unique icon for a character's ability slot (data URL, cached). */
export function abilityIcon(def: CharacterDef, slot: IconSlot, size = 96): string {
  // Custom fighters draw each borrowed ability's original icon in their own colours.
  const from = def.iconFrom?.[slot];
  const draw =
    slot === 'dash' ? dashIcon : slot === 'heavy' ? heavyIcon : slot === 'grab' ? grabIcon : slot === 'evasive' ? evasiveIcon : from ? (from.char === 'forge' ? FORGE_ICONS[from.slot] : ICONS[from.char]?.[from.slot]) : ICONS[def.id as BaseCharId]?.[slot];
  return renderIcon(`${def.id}-${def.rev ?? 0}-${slot}-${size}`, def.element, slot, typeOf(def, slot), draw, size, from?.char === 'forge');
}

/** Icon for a Forge ability by move id, drawn in an element (ability library). */
export function forgeIcon(id: string, element: ElementId, type: AttackType, ult: boolean, size = 96): string {
  return renderIcon(`forge-${id}-${element}-${size}`, element, ult ? 'ultimate' : 'skill1', type, FORGE_ICONS[id], size, true);
}

function renderIcon(key: string, element: ElementId, slot: IconSlot, type: AttackType | null, draw: Draw | undefined, size: number, badge = false): string {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const col = ELEMENT_COLORS[element];
  const round = slot === 'awaken';
  // Tile background
  const grd = g.createLinearGradient(0, 0, size, size);
  grd.addColorStop(0, hexToCss(col.main));
  grd.addColorStop(1, hexToCss(col.dark));
  g.fillStyle = grd;
  g.beginPath();
  if (round) g.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  else g.roundRect(2, 2, size - 4, size - 4, size * 0.18);
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.13)';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(size * 0.75, 0);
  g.lineTo(0, size * 0.75);
  g.closePath();
  g.fill();
  if (slot === 'ultimate') {
    // Radiating rays mark the ultimate.
    g.translate(size / 2, size / 2);
    g.fillStyle = 'rgba(255,240,180,0.18)';
    for (let i = 0; i < 12; i++) {
      g.rotate(Math.PI / 6);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(size, -size * 0.12);
      g.lineTo(size, size * 0.12);
      g.fill();
    }
  }
  g.restore();
  // Glyph
  g.save();
  g.translate(size / 2, size / 2);
  g.scale(size * 0.36, size * 0.36);
  const pen = new Pen(g, hexToCss(col.light), hexToCss(col.main));
  if (draw) draw(pen);
  else {
    g.scale(0.9, 0.9);
    drawElementGlyph(g, element, '#fffaf0');
  }
  g.restore();
  // Forge abilities wear a small badge of the element they were forged in.
  if (badge) {
    g.save();
    g.translate(size * 0.2, size * 0.2);
    g.fillStyle = INK;
    g.beginPath();
    g.arc(0, 0, size * 0.13, 0, Math.PI * 2);
    g.fill();
    g.scale(size * 0.085, size * 0.085);
    drawElementGlyph(g, element, hexToCss(col.light));
    g.restore();
  }
  // Attack-type stripe
  if (type && !round) {
    g.fillStyle = TYPE_COLORS[type];
    g.beginPath();
    g.roundRect(size * 0.12, size - size * 0.13, size * 0.76, size * 0.07, size * 0.03);
    g.fill();
  }
  // Ink border
  g.strokeStyle = INK;
  g.lineWidth = size * 0.05;
  g.beginPath();
  if (round) g.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
  else g.roundRect(2, 2, size - 4, size - 4, size * 0.18);
  g.stroke();
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}
