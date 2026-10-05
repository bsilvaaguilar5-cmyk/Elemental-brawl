// Hand-drawn (in code) icons for every ability of every character.
// Each icon is composed from a small vector toolkit in a [-1, 1] coordinate
// space, inked with a dark outline for the chunky toy look.
import type { CharacterDef } from '../characters/types';
import type { AttackType, CharId } from '../combat/types';
import { ELEMENT_COLORS } from '../render/vfx';
import { hexToCss } from '../core/math';
import { drawElementGlyph, TYPE_COLORS } from './icons';

export type IconSlot = 'skill1' | 'skill2' | 'skill3' | 'skill4' | 'special' | 'ultimate' | 'awaken' | 'dash';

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

const ICONS: Record<CharId, Partial<Record<IconSlot, Draw>>> = {
  vesta: {
    skill1: (P) => {
      for (let i = 0; i < 3; i++) flame(P, -0.55 - i * 0.12, -0.35 + i * 0.35, 0.3 + (i === 1 ? 0.06 : 0), -Math.PI / 2, P.accent);
      fist(P, 0.22, 0, 0.62);
    },
    skill2: (P) => {
      P.ink([[-0.8, 0.35], [0.95, -0.55], [0.95, 0.95]], P.accent, 0.12);
      flame(P, 0.35, 0.05, 0.32, Math.PI / 2 + 0.3);
      flame(P, 0.62, 0.45, 0.26, Math.PI / 2 + 0.1);
      flame(P, 0.62, -0.28, 0.24, Math.PI / 2 + 0.6);
      P.circle(-0.72, 0.35, 0.16);
    },
    skill3: (P) => {
      flame(P, 0, 0.15, 0.85, 0, P.accent);
      fist(P, 0, 0.0, 0.5, -Math.PI / 2);
      arrow(P, [0.72, 0.6], [0.72, -0.6], W, 0.1, 0.22);
    },
    skill4: (P) => {
      const pts: Pt[] = [];
      for (let i = 0; i <= 20; i++) pts.push([-0.8 + i * 0.08, 0.6 - Math.sin(i / 6) * 0.9]);
      P.stroke(pts, P.accent, 0.06);
      flame(P, -0.55, 0.35, 0.2);
      flame(P, -0.1, -0.15, 0.24);
      flame(P, 0.35, -0.3, 0.2);
      flame(P, 0.7, 0.05, 0.24);
      flame(P, 0.25, 0.45, 0.18);
    },
    special: (P) => {
      shield(P, 0, 0, 0.9);
      flame(P, 0, 0.05, 0.48, 0, P.accent);
    },
    ultimate: (P) => {
      for (let i = 0; i < 3; i++) flame(P, 0.35 + i * 0.18, -0.55 - i * 0.12, 0.34 - i * 0.06, Math.PI * 0.78, P.accent);
      rock(P, -0.1, 0.05, 0.42, 0, W);
      P.burst(-0.5, 0.65, 0.18, 0.42, 8, P.accent);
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
      P.circle(0, 0, 0.85, P.accent + '99', 0.12);
      person(P, 0, 0.1, 0.62);
      P.circle(-0.38, -0.42, 0.12, W, 0.05);
    },
    skill4: (P) => {
      const p = new Path2D();
      p.moveTo(-0.95, 0.75);
      p.quadraticCurveTo(-0.6, -0.95, 0.35, -0.75);
      p.quadraticCurveTo(0.9, -0.6, 0.75, -0.15);
      p.quadraticCurveTo(0.4, -0.45, 0.15, -0.15);
      p.quadraticCurveTo(0.0, 0.25, 0.45, 0.4);
      p.lineTo(0.95, 0.75);
      p.closePath();
      P.ink(p, W);
      P.detail([
        [-0.55, 0.45],
        [-0.3, -0.25],
        [0.15, -0.55],
      ]);
      for (const [x, y] of [
        [0.75, -0.5],
        [0.9, -0.25],
      ] as Pt[])
        P.circle(x, y, 0.07, P.accent, 0.05);
    },
    special: (P) => {
      for (const r of [0.35, 0.6, 0.85]) {
        const pts: Pt[] = [];
        for (let i = 0; i <= 32; i++) {
          const a = (i / 32) * Math.PI * 2;
          pts.push([Math.cos(a) * r, 0.55 + Math.sin(a) * r * 0.28]);
        }
        P.stroke(pts, P.accent, 0.06);
      }
      drop(P, 0, -0.2, 0.55);
      arrow(P, [0.55, -0.1], [0.6, -0.8], W, 0.08, 0.2);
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
      const pts: Pt[] = curve(0.1, 0.9, 0.95, Math.PI * 1.02, Math.PI * 1.55);
      for (let i = 0; i < pts.length - 1; i += 3) P.stroke([pts[i], pts[i + 1]], W, 0.08);
      rock(P, 0.38, -0.3, 0.55, 0.3, W);
    },
    skill2: (P) => {
      ground(P, 0.6);
      const t = T(0, -0.05, 0.75);
      P.ink([t(-0.45, -0.95), t(0.1, -0.95), t(0.1, 0.0), t(0.75, 0.15), t(0.8, 0.6), t(-0.5, 0.6)], W);
      for (const s of [-1, 1]) {
        P.stroke(
          [
            [s * 0.65, 0.5],
            [s * 0.92, 0.25],
          ],
          P.accent,
          0.08,
        );
        crack(P, s * 0.5, 0.75, 0.6);
      }
    },
    skill3: (P) => {
      const rows = 3;
      for (let r = 0; r < rows; r++) {
        const y = 0.55 - r * 0.45;
        const off = r % 2 ? 0.28 : 0;
        for (let c = -2; c <= 2; c++) {
          const x = c * 0.56 + off - 0.14;
          if (x < -1 || x > 0.85) continue;
          P.ink(rrect(T(0, 0, 1), x - 0.25, y - 0.2, 0.52, 0.4, 0.06), r === 1 ? P.accent : W, 0.1);
        }
      }
      ground(P, 0.82);
    },
    skill4: (P) => {
      const t = T(0.2, 0, 0.85);
      P.ink([t(-0.6, -0.7), t(0.55, -0.45), t(0.95, 0.1), t(0.5, 0.6), t(-0.6, 0.65)], W);
      P.detail([t(-0.2, -0.4), t(0.3, -0.1), t(0.1, 0.35)], 0.06);
      P.speedLines(-0.6, 0.0, 0.45, 3, 0.35, Math.PI, P.accent);
    },
    special: (P) => {
      shield(P, 0, 0, 0.9);
      P.ink([[-0.48, 0.42], [-0.12, -0.35], [0.05, -0.05], [0.22, -0.48], [0.5, 0.42]], P.accent, 0.1);
    },
    ultimate: (P) => {
      ground(P, 0.85);
      for (const [x, y] of [
        [-0.55, -0.1],
        [0.05, -0.35],
        [0.6, 0.0],
      ] as Pt[]) {
        P.ink(rrect(T(x, y, 1), -0.15, -0.5, 0.3, 0.9, 0.04), W, 0.1);
        P.ink(rrect(T(x, y, 1), -0.22, -0.6, 0.44, 0.14, 0.03), P.accent, 0.08);
        P.stroke(
          [
            [x, y - 0.95],
            [x, y - 0.72],
          ],
          W,
          0.06,
        );
      }
    },
    awaken: (P) => {
      P.ink([[0, 0.85], [-0.85, -0.05], [-0.6, -0.65], [-0.2, -0.75], [0, -0.45], [0.2, -0.75], [0.6, -0.65], [0.85, -0.05]], P.accent);
      P.detail([[-0.15, -0.45], [0.05, -0.05], [-0.1, 0.25], [0.1, 0.5]], 0.07);
    },
  },
  juno: {
    skill1: (P) => {
      const g = P.g;
      g.setLineDash([0.12, 0.1]);
      P.ring(-0.5, -0.1, 0.35, P.accent, 0.08);
      g.setLineDash([]);
      person(P, 0.45, 0.05, 0.75);
      bolt(P, -0.02, -0.55, 0.3, Math.PI / 2);
    },
    skill2: (P) => {
      P.ink([[-0.95, 0.1], [-0.2, -0.25], [-0.15, 0.0], [0.5, -0.2], [0.45, -0.38], [0.95, 0], [0.4, 0.38], [0.44, 0.18], [-0.25, 0.32], [-0.3, 0.12]], W);
      for (const [x, y] of [
        [-0.6, -0.5],
        [0.1, 0.6],
        [-0.75, 0.55],
      ] as Pt[])
        P.burst(x, y, 0.06, 0.16, 4, P.accent);
    },
    skill3: (P) => {
      const link = (x: number, y: number, rot: number) => {
        const t = T(x, y, 0.55, rot);
        const pts = rrect(t, -0.6, -0.32, 1.2, 0.64, 0.3);
        P.stroke([...pts, pts[0]], W, 0.14);
      };
      link(-0.4, 0.25, -0.5);
      link(0.35, -0.2, -0.5);
      bolt(P, 0.0, 0.0, 0.42, 0.4, P.accent);
    },
    skill4: (P) => {
      const pts: Pt[] = [];
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        pts.push([Math.cos(a) * 0.9, 0.3 + Math.sin(a) * 0.45]);
      }
      P.ink(pts, P.accent + '88', 0.1);
      P.stroke([[-0.6, 0.3], [-0.35, 0.05], [-0.15, 0.45], [0.1, 0.1], [0.3, 0.5], [0.55, 0.2]], W, 0.09);
      bolt(P, 0.0, -0.45, 0.42);
    },
    special: (P) => {
      P.stroke([[0, -0.15], [0, 0.35]], W, 0.12);
      P.stroke([[-0.7, 0.35], [0.7, 0.35]], W, 0.12);
      P.stroke([[-0.45, 0.6], [0.45, 0.6]], W, 0.12);
      P.stroke([[-0.2, 0.85], [0.2, 0.85]], W, 0.12);
      bolt(P, 0, -0.55, 0.42, 0, P.accent);
    },
    ultimate: (P) => {
      cloud(P, 0, -0.55, 0.75);
      bolt(P, 0.05, 0.25, 0.65, 0.1, P.accent);
      P.burst(-0.05, 0.85, 0.08, 0.2, 6, W);
    },
    awaken: (P) => {
      P.ink(rrect(T(0, 0.05, 1), -0.42, -0.7, 0.84, 1.45, 0.1), W);
      P.ink(rrect(T(0, 0.05, 1), -0.16, -0.85, 0.32, 0.16, 0.04), W, 0.1);
      bolt(P, 0, 0.05, 0.48, 0, P.accent);
    },
  },
  tamsin: {
    skill1: (P) => {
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
    skill2: (P) => {
      const p = new Path2D();
      p.moveTo(-0.2, -0.95);
      p.quadraticCurveTo(1.0, 0, -0.2, 0.95);
      p.quadraticCurveTo(0.45, 0, -0.2, -0.95);
      P.ink(p, W);
      P.speedLines(-0.4, 0, 0.5, 3, 0.35, Math.PI, P.accent);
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
    special: (P) => {
      P.circle(0.05, 0.1, 0.22, P.accent, 0.1);
      const pts = curve(0.05, 0.1, 0.62, Math.PI * 0.9, Math.PI * 2.55);
      P.stroke(pts, W, 0.12);
      arrow(P, pts[pts.length - 3], pts[pts.length - 1], W, 0.12, 0.26);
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
      P.stroke(
        [
          [-0.8, 0.8],
          [0.25, -0.25],
        ],
        W,
        0.12,
      );
      shard(P, 0.5, -0.5, 0.5, -Math.PI / 4, P.accent);
      P.speedLines(-0.35, 0.35, 0.3, 2, 0.3, Math.PI * 0.75);
    },
    skill2: (P) => {
      P.ink([[-0.95, 0.45], [0, 0.05], [0.95, 0.45], [0, 0.85]], P.accent + 'aa', 0.12);
      snowflake(P, 0, -0.35, 0.45);
      P.stroke([[-0.6, 0.45], [-0.2, 0.5]], W, 0.06);
      P.stroke([[0.15, 0.6], [0.5, 0.55]], W, 0.06);
    },
    skill3: (P) => {
      ground(P, 0.75);
      P.ink([[-0.25, 0.75], [0.0, -0.9], [0.28, 0.75]], W);
      P.ink([[-0.75, 0.75], [-0.48, -0.25], [-0.25, 0.75]], P.accent);
      P.ink([[0.28, 0.75], [0.55, -0.15], [0.8, 0.75]], P.accent);
    },
    skill4: (P) => {
      cloud(P, 0, -0.5, 0.75);
      for (const [x, y] of [
        [-0.5, 0.35],
        [0.05, 0.6],
        [0.55, 0.3],
        [-0.2, 0.85],
      ] as Pt[])
        shard(P, x, y, 0.2, Math.PI / 2, P.accent);
    },
    special: (P) => {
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
      const t = T(0, 0.05, 1);
      P.ink([t(-0.55, -0.35), t(0.05, -0.75), t(0.75, -0.45), t(0.75, 0.45), t(0.15, 0.85), t(-0.55, 0.55)], P.accent + 'cc');
      P.detail([t(-0.55, -0.35), t(0.15, 0.0), t(0.75, -0.45)], 0.06);
      P.detail([t(0.15, 0.0), t(0.15, 0.85)], 0.06);
      snowflake(P, 0.05, 0.25, 0.32);
    },
    awaken: (P) => {
      P.ring(0, 0, 0.88, P.accent, 0.08);
      snowflake(P, 0, 0, 0.66);
    },
  },
  vesper: {
    skill1: (P) => {
      cloud(P, -0.5, 0.25, 0.5, '#3a2a5a');
      person(P, 0.25, 0.12, 0.85, '#2e2244');
      P.stroke(curve(0.25, 0.05, 0.72, -1.1, 1.0), P.accent, 0.12);
      P.speedLines(-0.15, -0.45, 0.4, 2, 0.24, Math.PI * 1.1, P.accent);
    },
    skill2: (P) => {
      for (const [y, c] of [[-0.55, -0.35], [0, 0], [0.55, 0.35]] as Pt[]) {
        P.stroke([[-0.85, y * 1.1], [-0.3, y * 0.7], [0.15, c]], P.accent + '99', 0.1);
        P.circle(0.2 + Math.abs(y) * 0.25, c, 0.24, '#2a1650', 0.1);
        P.circle(0.2 + Math.abs(y) * 0.25, c, 0.1, P.accent, 0.04);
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
      cloud(P, -0.15, 0.35, 0.72, '#3a2a5a');
      cloud(P, 0.35, 0.1, 0.45, '#4a3a6a');
      P.stroke(curve(0, -0.35, 0.45, 0.15, Math.PI - 0.15), W, 0.1);
      for (const x of [-0.3, 0, 0.3]) P.stroke([[x, -0.12], [x * 1.2, 0.05]], W, 0.06);
    },
    special: (P) => {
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
      P.stroke(curve(-0.1, 0.55, 0.75, Math.PI, Math.PI * 1.6), W + 'aa', 0.06);
      for (const x of [0.35, 0.55, 0.75]) thorn(P, x, 0.8, 0.1, 0.3 + (x === 0.55 ? 0.12 : 0));
      P.circle(-0.35, -0.2, 0.38, '#8a6236', 0.12);
      leaf(P, -0.12, -0.62, 0.28, -0.6, P.accent);
      P.circle(-0.4, -0.05, 0.1, '#ff9ad0', 0.06);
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
      flower(P, -0.1, 0.05, 0.62);
      for (const [x, y, r] of [[0.65, -0.65, 0.09], [0.75, 0.3, 0.07], [-0.75, -0.6, 0.07]] as [number, number, number][]) P.burst(x, y, r * 0.5, r * 1.6, 4, '#fff6b0');
      P.stroke([[0.55, 0.65], [0.85, 0.65]], P.accent, 0.08);
      P.stroke([[0.7, 0.5], [0.7, 0.8]], P.accent, 0.08);
    },
    special: (P) => {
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
    special: (P) => {
      P.circle(0, 0, 0.85, P.accent + 'aa');
      P.ring(0, 0, 0.62, W, 0.06);
      fist(P, 0.05, 0, 0.45, -Math.PI / 2);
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
};

// ---------------------------------------------------------------------------
const cache = new Map<string, string>();

function typeOf(def: CharacterDef, slot: IconSlot): AttackType | null {
  if (slot.startsWith('skill')) return def.skills[Number(slot.slice(5)) - 1]?.type ?? null;
  if (slot === 'special') return def.special.type;
  if (slot === 'ultimate') return def.ultimate.type;
  return null;
}

/** Unique icon for a character's ability slot (data URL, cached). */
export function abilityIcon(def: CharacterDef, slot: IconSlot, size = 96): string {
  const key = `${def.id}-${slot}-${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const col = ELEMENT_COLORS[def.element];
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
  const draw = slot === 'dash' ? dashIcon : ICONS[def.id]?.[slot];
  g.save();
  g.translate(size / 2, size / 2);
  g.scale(size * 0.36, size * 0.36);
  const pen = new Pen(g, hexToCss(col.light), hexToCss(col.main));
  if (draw) draw(pen);
  else {
    g.scale(0.9, 0.9);
    drawElementGlyph(g, def.element, '#fffaf0');
  }
  g.restore();
  // Attack-type stripe
  const type = typeOf(def, slot);
  if (type && !round) {
    g.fillStyle = slot === 'special' ? '#ffe066' : TYPE_COLORS[type];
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
