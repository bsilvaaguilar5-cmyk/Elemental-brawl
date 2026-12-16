// Vector toolkit for ability icons: the Pen (in a [-1, 1] space, inked with a
// dark outline for the chunky toy look) and reusable shapes (fists, flames,
// figures...). Recipes in fighters.ts and combos.ts draw with these.

export type IconSlot = 'skill1' | 'skill2' | 'skill3' | 'skill4' | 'heavy' | 'grab' | 'evasive' | 'ultimate' | 'awaken' | 'dash';

export type Pt = [number, number];
export const W = '#fffaf0';
export const INK = '#1a0e14';

export class Pen {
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

export function toPath(pts: Pt[]): Path2D {
  const p = new Path2D();
  pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}

/** Local -> icon space transform. */
export function T(x: number, y: number, s: number, rot = 0): (px: number, py: number) => Pt {
  const c = Math.cos(rot);
  const sn = Math.sin(rot);
  return (px, py) => [x + (px * c - py * sn) * s, y + (px * sn + py * c) * s];
}

export function rrect(t: (x: number, y: number) => Pt, x0: number, y0: number, w: number, h: number, r: number): Pt[] {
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
export function fist(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  P.ink(rrect(t, -0.95, -0.28, 0.5, 0.56, 0.1), fill); // wrist / cuff
  P.ink(rrect(t, -0.55, -0.48, 1.05, 0.96, 0.24), fill);
  P.ink(rrect(t, -0.5, 0.02, 0.62, 0.38, 0.16), fill); // thumb
  for (const ky of [-0.24, 0.0, 0.24]) P.detail([t(0.2, ky), t(0.44, ky)], 0.06);
}

export function flame(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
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

export function drop(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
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

export function bolt(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  P.ink([t(0.15, -1), t(-0.55, 0.12), t(-0.05, 0.12), t(-0.25, 1), t(0.6, -0.22), t(0.1, -0.22), t(0.35, -1)], fill);
}

export function rock(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  P.ink([t(-0.8, 0.1), t(-0.55, -0.6), t(0.1, -0.85), t(0.75, -0.45), t(0.85, 0.25), t(0.35, 0.8), t(-0.45, 0.7)], fill);
  P.detail([t(-0.3, -0.2), t(0.1, 0.05), t(0.05, 0.4)], 0.06);
}

export function shard(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  P.ink([t(1, 0), t(0.1, -0.3), t(-1, 0), t(0.1, 0.3)], fill);
  P.detail([t(0.9, 0), t(-0.8, 0)], 0.05);
}

export function cloud(P: Pen, x: number, y: number, s: number, fill = W): void {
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

export function arrow(P: Pen, a: Pt, b: Pt, color = W, lw = 0.12, head = 0.28): void {
  P.stroke([a, b], color, lw);
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const l: Pt = [b[0] - Math.cos(ang - 0.55) * head, b[1] - Math.sin(ang - 0.55) * head];
  const r: Pt = [b[0] - Math.cos(ang + 0.55) * head, b[1] - Math.sin(ang + 0.55) * head];
  P.ink([b, l, r], color, 0.1);
}

export function curve(cx: number, cy: number, r: number, a0: number, a1: number, n = 24): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

export function shield(P: Pen, x: number, y: number, s: number, fill = W): void {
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

export function funnel(P: Pen, x: number, y: number, s: number, fill = W): void {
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

export function snowflake(P: Pen, x: number, y: number, s: number, color = W): void {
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

export function swirl(P: Pen, x: number, y: number, s: number, turns = 1.6, color = W): void {
  const pts: Pt[] = [];
  for (let i = 0; i <= 50; i++) {
    const k = i / 50;
    const a = k * turns * Math.PI * 2;
    const r = (0.12 + k * 0.88) * s;
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  P.stroke(pts, color, 0.12);
}

export function ground(P: Pen, y: number, x0 = -0.95, x1 = 0.95, color = W): void {
  P.stroke(
    [
      [x0, y],
      [x1, y],
    ],
    color,
    0.1,
  );
}

export function crack(P: Pen, x: number, y: number, s: number): void {
  P.detail([
    [x - 0.5 * s, y],
    [x - 0.2 * s, y + 0.15 * s],
    [x, y - 0.05 * s],
    [x + 0.25 * s, y + 0.18 * s],
    [x + 0.55 * s, y],
  ]);
}

export function ellipse(P: Pen, x: number, y: number, rx: number, ry: number, color = W, lw = 0.08): void {
  const pts: Pt[] = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    pts.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]);
  }
  P.stroke(pts, color, lw);
}

export function person(P: Pen, x: number, y: number, s: number, fill = W): void {
  P.circle(x, y - 0.55 * s, 0.22 * s, fill, 0.1);
  const t = T(x, y, s);
  P.ink(rrect(t, -0.28, -0.32, 0.56, 0.62, 0.12), fill, 0.1);
  P.ink(rrect(t, -0.24, 0.26, 0.2, 0.5, 0.08), fill, 0.1);
  P.ink(rrect(t, 0.04, 0.26, 0.2, 0.5, 0.08), fill, 0.1);
}

export function eye(P: Pen, x: number, y: number, s: number): void {
  const p = new Path2D();
  p.moveTo(x - s, y);
  p.quadraticCurveTo(x, y - s * 0.75, x + s, y);
  p.quadraticCurveTo(x, y + s * 0.75, x - s, y);
  P.ink(p, W);
  P.circle(x + s * 0.1, y, s * 0.36, P.accent, 0.1);
  P.circle(x + s * 0.12, y, s * 0.14, INK, 0.02);
}

export function wing(P: Pen, x: number, y: number, s: number, dir: 1 | -1, fill = W): void {
  const t = T(x, y, s);
  const pts: Pt[] = [t(0, 0), t(dir * 0.3, -0.7), t(dir * 1, -0.85), t(dir * 0.85, -0.4), t(dir * 1, -0.2), t(dir * 0.75, 0.1), t(dir * 0.85, 0.35), t(dir * 0.35, 0.3)];
  P.ink(pts, fill);
  P.detail([t(dir * 0.25, -0.15), t(dir * 0.75, -0.55)], 0.05);
  P.detail([t(dir * 0.3, 0.05), t(dir * 0.75, -0.1)], 0.05);
}

export function crescentMoon(P: Pen, x: number, y: number, r: number, fill = W, rot = 0): void {
  const p = new Path2D();
  p.arc(x, y, r, rot + Math.PI * 0.3, rot + Math.PI * 1.7, false);
  p.arc(x + Math.cos(rot) * r * 0.45, y + Math.sin(rot) * r * 0.45, r * 0.8, rot + Math.PI * 1.5, rot + Math.PI * 0.5, true);
  p.closePath();
  P.ink(p, fill);
}

export function leaf(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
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

export function thorn(P: Pen, x: number, y: number, w: number, h: number, fill = '#8a5a32'): void {
  P.ink([[x - w, y], [x + w * 0.15, y - h], [x + w, y]], fill, 0.1);
}

export function flower(P: Pen, x: number, y: number, s: number, petal = '#ff9ad0', core = '#ffe27a'): void {
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    P.circle(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.42, petal, 0.1);
  }
  P.circle(x, y, s * 0.32, core, 0.1);
}

/** Horseshoe magnet (opening points along `rot`, 0 = up). */
export function magnet(P: Pen, x: number, y: number, s: number, rot = 0, fill = W): void {
  const t = T(x, y, s, rot);
  const arc = curve(0, 0.1, 0.42, 0, Math.PI).map(([px, py]) => t(px, py));
  P.stroke([t(-0.42, -0.55), ...arc.reverse(), t(0.42, -0.55)], fill, 0.24 * s);
  P.ink([t(-0.55, -0.78), t(-0.29, -0.78), t(-0.29, -0.5), t(-0.55, -0.5)], '#ff5a4a', 0.08);
  P.ink([t(0.29, -0.78), t(0.55, -0.78), t(0.55, -0.5), t(0.29, -0.5)], W, 0.08);
}

/** Calligraphy brush: handle with a pointed ink tip (pointing along `rot`, 0 = down). */
export function brush(P: Pen, x: number, y: number, s: number, rot = 0, tip = '#1a1428'): void {
  const t = T(x, y, s, rot);
  P.stroke([t(0, -0.9), t(0, 0.2)], '#8a3a2a', 0.12 * s + 0.02);
  P.ink([t(-0.1, 0.2), t(0.1, 0.2), t(0.1, 0.3), t(-0.1, 0.3)], '#d8b04a', 0.06);
  P.ink([t(-0.13, 0.3), t(0.13, 0.3), t(0, 0.85)], tip, 0.08);
}

/** A splat of ink. */
export function blot(P: Pen, x: number, y: number, s: number, fill = '#1a1428'): void {
  const pts: Pt[] = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r = s * (i % 2 ? 0.62 : 1) * (0.85 + ((i * 37) % 10) / 40);
    pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  P.ink(pts, fill, 0.08);
}

/** Limb as [angle, bend]: 0 points down, +PI/2 points forward (+x). */
export type Limb = [number, number];
interface Fig {
  armL: Limb;
  armR: Limb;
  legL: Limb;
  legR: Limb;
}

/** Acrobatic poses for the posed figure. */
export const FIG = {
  axe: { armL: [2.3, 0.3], armR: [-2.0, -0.3], legL: [-0.15, 0.25], legR: [2.9, 0] },
  kick: { armL: [-0.9, -0.8], armR: [0.6, 1.2], legL: [-0.3, 0.45], legR: [1.65, 0] },
  tuck: { armL: [1.2, 1.4], armR: [1.4, 1.2], legL: [1.6, -2.2], legR: [1.9, -2.3] },
  split: { armL: [2.5, 0], armR: [-2.5, 0], legL: [-1.5, 0], legR: [1.5, 0] },
  dive: { armL: [-2.5, 0.2], armR: [-2.2, 0.2], legL: [0.3, 0.4], legR: [1.1, 0] },
  punch: { armL: [-0.6, 1.6], armR: [1.57, 0], legL: [-0.5, 0.5], legR: [0.5, 0.25] },
  hand: { armL: [2.95, 0], armR: [3.1, 0], legL: [-0.3, 0.2], legR: [0.3, 0.2] },
  uppercut: { armL: [0.6, 1.4], armR: [2.9, 0], legL: [-0.3, 0.6], legR: [0.4, 0.1] },
  bicycle: { armL: [-1.4, 0], armR: [1.4, 0.3], legL: [0.4, 0.9], legR: [3.0, 0] },
  windmill: { armL: [0.25, 0], armR: [-0.25, 0], legL: [-2.0, 0], legR: [2.0, 0] },
  grab: { armL: [1.4, 0.2], armR: [1.7, -0.2], legL: [-0.4, 0.4], legR: [0.5, 0.2] },
} satisfies Record<string, Fig>;

/** A posed figure (facing +x) for acrobatic icons. */
export function acroFig(P: Pen, x: number, y: number, s: number, rot: number, fig: Fig, fill = W): void {
  const t = T(x, y, s, rot);
  const hip: Pt = [0, 0.18];
  const neck: Pt = [0, -0.38];
  const seg = 0.34;
  const limb = (o: Pt, [a, b]: Limb, w: number) => {
    const k: Pt = [o[0] + Math.sin(a) * seg, o[1] + Math.cos(a) * seg];
    const e: Pt = [k[0] + Math.sin(a + b) * seg, k[1] + Math.cos(a + b) * seg];
    P.stroke([t(o[0], o[1]), t(k[0], k[1]), t(e[0], e[1])], fill, w * s);
  };
  limb(neck, fig.armL, 0.13);
  limb(hip, fig.legL, 0.17);
  P.stroke([t(hip[0], hip[1]), t(neck[0], neck[1])], fill, 0.28 * s);
  limb(hip, fig.legR, 0.17);
  limb(neck, fig.armR, 0.13);
  const h = t(0, -0.64);
  P.circle(h[0], h[1], 0.19 * s, fill, 0.1);
}

export type Draw = (P: Pen) => void;
