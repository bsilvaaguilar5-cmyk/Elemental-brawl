import type { AttackType, ElementId, StatusId } from '../combat/types';
import { ELEMENT_COLORS } from '../render/vfx';
import { hexToCss } from '../core/math';

const cache = new Map<string, string>();

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')!];
}

/** Draws an element glyph centered at (0,0) with unit radius ~1. */
export function drawElementGlyph(g: CanvasRenderingContext2D, el: ElementId, fill: string, stroke = '#1a0e14', lw = 0.09): void {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.fillStyle = fill;
  g.strokeStyle = stroke;
  g.lineWidth = lw;
  g.beginPath();
  switch (el) {
    case 'fire':
      g.moveTo(0, -0.95);
      g.bezierCurveTo(0.35, -0.5, 0.75, -0.25, 0.7, 0.25);
      g.bezierCurveTo(0.68, 0.7, 0.35, 0.92, 0, 0.92);
      g.bezierCurveTo(-0.35, 0.92, -0.68, 0.7, -0.7, 0.25);
      g.bezierCurveTo(-0.72, -0.1, -0.5, -0.3, -0.42, -0.55);
      g.bezierCurveTo(-0.25, -0.3, -0.15, -0.25, -0.12, -0.15);
      g.bezierCurveTo(-0.1, -0.5, -0.05, -0.75, 0, -0.95);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.fillStyle = 'rgba(255,255,255,0.75)';
      g.moveTo(0, -0.1);
      g.bezierCurveTo(0.25, 0.15, 0.35, 0.35, 0.3, 0.55);
      g.bezierCurveTo(0.25, 0.75, -0.25, 0.75, -0.3, 0.55);
      g.bezierCurveTo(-0.35, 0.35, -0.2, 0.15, 0, -0.1);
      g.fill();
      return;
    case 'water':
      g.moveTo(0, -0.95);
      g.bezierCurveTo(0.3, -0.45, 0.72, -0.05, 0.72, 0.35);
      g.bezierCurveTo(0.72, 0.75, 0.38, 0.95, 0, 0.95);
      g.bezierCurveTo(-0.38, 0.95, -0.72, 0.75, -0.72, 0.35);
      g.bezierCurveTo(-0.72, -0.05, -0.3, -0.45, 0, -0.95);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.strokeStyle = 'rgba(255,255,255,0.85)';
      g.lineWidth = lw * 1.2;
      g.arc(-0.05, 0.35, 0.42, Math.PI * 0.6, Math.PI * 1.05);
      g.stroke();
      return;
    case 'earth':
      g.moveTo(-0.95, 0.75);
      g.lineTo(-0.35, -0.45);
      g.lineTo(-0.1, -0.05);
      g.lineTo(0.25, -0.8);
      g.lineTo(0.95, 0.75);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.moveTo(0.25, -0.8);
      g.lineTo(0.48, -0.32);
      g.lineTo(0.3, -0.4);
      g.lineTo(0.15, -0.25);
      g.lineTo(0.05, -0.38);
      g.closePath();
      g.fill();
      return;
    case 'lightning':
      g.moveTo(0.2, -0.98);
      g.lineTo(-0.55, 0.12);
      g.lineTo(-0.05, 0.12);
      g.lineTo(-0.25, 0.98);
      g.lineTo(0.6, -0.2);
      g.lineTo(0.1, -0.2);
      g.lineTo(0.35, -0.98);
      g.closePath();
      g.fill();
      g.stroke();
      return;
    case 'wind':
      g.fillStyle = 'transparent';
      g.strokeStyle = stroke;
      g.lineWidth = lw * 3.2;
      const swirl = () => {
        g.beginPath();
        g.moveTo(-0.9, -0.35);
        g.lineTo(0.35, -0.35);
        g.arc(0.35, -0.6, 0.25, Math.PI / 2, -Math.PI * 0.9, true);
        g.moveTo(-0.9, 0.05);
        g.lineTo(0.55, 0.05);
        g.arc(0.55, 0.3, 0.25, -Math.PI / 2, Math.PI * 0.9, false);
        g.moveTo(-0.7, 0.45);
        g.lineTo(-0.05, 0.45);
        g.stroke();
      };
      swirl();
      g.strokeStyle = fill;
      g.lineWidth = lw * 1.6;
      swirl();
      return;
    case 'shadow': {
      // Crescent moon with a small four-point star
      g.arc(0, 0, 0.88, Math.PI * 0.35, Math.PI * 1.65, false);
      g.arc(0.38, -0.08, 0.7, Math.PI * 1.45, Math.PI * 0.55, true);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      const sx = 0.5;
      const sy = -0.05;
      g.moveTo(sx, sy - 0.36);
      g.quadraticCurveTo(sx + 0.05, sy - 0.05, sx + 0.3, sy);
      g.quadraticCurveTo(sx + 0.05, sy + 0.05, sx, sy + 0.36);
      g.quadraticCurveTo(sx - 0.05, sy + 0.05, sx - 0.3, sy);
      g.quadraticCurveTo(sx - 0.05, sy - 0.05, sx, sy - 0.36);
      g.fill();
      g.stroke();
      return;
    }
    case 'nature': {
      // Leaf with a center vein
      g.moveTo(-0.62, 0.78);
      g.bezierCurveTo(-0.95, -0.1, -0.2, -0.85, 0.82, -0.88);
      g.bezierCurveTo(0.85, 0.15, 0.2, 0.85, -0.62, 0.78);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.strokeStyle = stroke;
      g.lineWidth = lw * 1.1;
      g.moveTo(-0.85, 0.95);
      g.quadraticCurveTo(0.0, 0.1, 0.62, -0.66);
      for (const [x, y, dx, dy] of [[-0.25, 0.32, -0.22, -0.2], [0.1, -0.08, -0.12, -0.3], [-0.12, 0.2, 0.28, 0.08], [0.22, -0.22, 0.26, 0.04]]) {
        g.moveTo(x, y);
        g.lineTo(x + dx, y + dy);
      }
      g.stroke();
      return;
    }
    case 'plasma': {
      // Atom: a bright core with three crossed energy orbits.
      for (const rot of [0, Math.PI / 3, -Math.PI / 3]) {
        g.save();
        g.rotate(rot);
        g.beginPath();
        g.ellipse(0, 0, 0.92, 0.32, 0, 0, Math.PI * 2);
        g.strokeStyle = stroke;
        g.lineWidth = lw * 2.4;
        g.stroke();
        g.strokeStyle = fill;
        g.lineWidth = lw * 1.1;
        g.stroke();
        g.restore();
      }
      g.beginPath();
      g.arc(0, 0, 0.26, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      return;
    }
    case 'sound': {
      // Speaker cone with radiating arcs.
      g.moveTo(-0.85, -0.22);
      g.lineTo(-0.5, -0.22);
      g.lineTo(-0.1, -0.6);
      g.lineTo(-0.1, 0.6);
      g.lineTo(-0.5, 0.22);
      g.lineTo(-0.85, 0.22);
      g.closePath();
      g.fill();
      g.stroke();
      for (const r of [0.38, 0.66, 0.94]) {
        g.beginPath();
        g.arc(-0.1, 0, r, -0.75, 0.75);
        g.strokeStyle = stroke;
        g.lineWidth = lw * 2.4;
        g.stroke();
        g.strokeStyle = fill;
        g.lineWidth = lw * 1.1;
        g.stroke();
      }
      return;
    }
    case 'crystal': {
      // Faceted gem.
      g.moveTo(0, -0.95);
      g.lineTo(0.62, -0.35);
      g.lineTo(0.42, 0.9);
      g.lineTo(-0.42, 0.9);
      g.lineTo(-0.62, -0.35);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(0, -0.95);
      g.lineTo(0, 0.9);
      g.moveTo(-0.62, -0.35);
      g.lineTo(0.62, -0.35);
      g.moveTo(-0.3, -0.35);
      g.lineTo(0, 0.9);
      g.lineTo(0.3, -0.35);
      g.strokeStyle = stroke;
      g.lineWidth = lw * 0.8;
      g.stroke();
      return;
    }
    case 'void': {
      // Spiral collapsing into a dark core.
      g.beginPath();
      g.arc(0, 0, 0.34, 0, Math.PI * 2);
      g.fillStyle = stroke;
      g.fill();
      for (let arm = 0; arm < 3; arm++) {
        g.beginPath();
        for (let i = 0; i <= 30; i++) {
          const k = i / 30;
          const a = arm * ((Math.PI * 2) / 3) + k * Math.PI * 1.4;
          const r = 0.34 + k * 0.6;
          if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.strokeStyle = stroke;
        g.lineWidth = lw * 2.6;
        g.stroke();
        g.strokeStyle = fill;
        g.lineWidth = lw * 1.2;
        g.stroke();
      }
      return;
    }
    case 'prism': {
      // Triangular prism splitting a beam into a rainbow.
      g.moveTo(0, -0.8);
      g.lineTo(0.62, 0.55);
      g.lineTo(-0.62, 0.55);
      g.closePath();
      g.fill();
      g.stroke();
      const rb = ['#ff4a4a', '#ffa04a', '#ffe84a', '#4aff7a', '#4ac8ff', '#8a5aff'];
      rb.forEach((c, i) => {
        g.beginPath();
        g.moveTo(0.32, 0.0 + i * 0.03);
        g.lineTo(0.95, 0.15 + i * 0.13);
        g.strokeStyle = c;
        g.lineWidth = lw * 1.1;
        g.stroke();
      });
      g.beginPath();
      g.moveTo(-0.95, -0.15);
      g.lineTo(-0.3, 0.02);
      g.strokeStyle = fill;
      g.lineWidth = lw * 1.4;
      g.stroke();
      return;
    }
    case 'metal': {
      // Horseshoe magnet with field lines.
      g.lineWidth = lw * 3.2;
      g.strokeStyle = stroke;
      g.beginPath();
      g.arc(0, -0.05, 0.5, Math.PI, 0, true);
      g.moveTo(-0.5, -0.05);
      g.lineTo(-0.5, -0.7);
      g.moveTo(0.5, -0.05);
      g.lineTo(0.5, -0.7);
      g.stroke();
      g.lineWidth = lw * 2;
      g.strokeStyle = fill;
      g.stroke();
      for (const sx of [-1, 1]) {
        g.fillStyle = sx < 0 ? '#ff5a4a' : fill;
        g.fillRect(sx * 0.5 - 0.13, -0.85, 0.26, 0.22);
        g.strokeStyle = stroke;
        g.lineWidth = lw;
        g.strokeRect(sx * 0.5 - 0.13, -0.85, 0.26, 0.22);
      }
      g.beginPath();
      g.arc(0, -0.72, 0.28, Math.PI * 1.15, Math.PI * 1.85);
      g.strokeStyle = fill;
      g.lineWidth = lw * 0.8;
      g.stroke();
      return;
    }
    case 'ink': {
      // A brush stroke ending in a drip, with a red seal dot.
      g.beginPath();
      g.moveTo(-0.8, 0.45);
      g.quadraticCurveTo(-0.2, -0.7, 0.55, -0.45);
      g.quadraticCurveTo(0.1, -0.2, -0.55, 0.62);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(0.45, -0.1);
      g.quadraticCurveTo(0.72, 0.3, 0.45, 0.5);
      g.quadraticCurveTo(0.18, 0.3, 0.45, -0.1);
      g.fill();
      g.stroke();
      g.beginPath();
      g.arc(-0.4, -0.5, 0.18, 0, Math.PI * 2);
      g.fillStyle = '#d83a4a';
      g.fill();
      g.stroke();
      return;
    }
    case 'force': {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 ? 0.42 : i % 4 === 0 ? 1 : 0.72;
        if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.fill();
      g.stroke();
      return;
    }
    case 'frost': {
      const arm = () => {
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const c = Math.cos(a);
          const s = Math.sin(a);
          g.moveTo(0, 0);
          g.lineTo(c * 0.92, s * 0.92);
          for (const k of [0.45, 0.68]) {
            const bx = c * k;
            const by = s * k;
            const l = 0.22;
            g.moveTo(bx, by);
            g.lineTo(bx + Math.cos(a + 0.8) * l, by + Math.sin(a + 0.8) * l);
            g.moveTo(bx, by);
            g.lineTo(bx + Math.cos(a - 0.8) * l, by + Math.sin(a - 0.8) * l);
          }
        }
      };
      g.strokeStyle = stroke;
      g.lineWidth = lw * 2.6;
      g.beginPath();
      arm();
      g.stroke();
      g.strokeStyle = fill;
      g.lineWidth = lw * 1.2;
      g.beginPath();
      arm();
      g.stroke();
      return;
    }
  }
}

export function elementIcon(el: ElementId, size = 128): string {
  const key = `el-${el}-${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, g] = canvas(size);
  const col = ELEMENT_COLORS[el];
  g.translate(size / 2, size / 2);
  const r = size * 0.47;
  const grd = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
  grd.addColorStop(0, hexToCss(col.light));
  grd.addColorStop(0.55, hexToCss(col.main));
  grd.addColorStop(1, hexToCss(col.dark));
  g.fillStyle = grd;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = size * 0.05;
  g.strokeStyle = '#1a0e14';
  g.stroke();
  g.save();
  g.scale(r * 0.62, r * 0.62);
  drawElementGlyph(g, el, '#fffaf0', '#1a0e14', 0.1);
  g.restore();
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

export const TYPE_COLORS: Record<AttackType, string> = {
  STRIKE: '#ff7a5a',
  RUSH: '#ffb030',
  LAUNCHER: '#5ec8ff',
  GRAB: '#c890ff',
  FLURRY: '#ff5a8c',
  SLAM: '#d8a060',
  COUNTER: '#6ee0a0',
  BEAM: '#ffe066',
  PROJECTILE: '#7affd2',
  SHIELD: '#9fb8ff',
};

function typeGlyph(g: CanvasRenderingContext2D, type: AttackType): void {
  g.fillStyle = '#fffaf0';
  g.strokeStyle = '#fffaf0';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 0.13;
  g.beginPath();
  switch (type) {
    case 'STRIKE':
      // Fist with impact lines
      g.roundRect(-0.45, -0.35, 0.7, 0.62, 0.14);
      g.fill();
      g.fillRect(-0.62, -0.18, 0.2, 0.42);
      g.beginPath();
      g.moveTo(0.42, -0.55);
      g.lineTo(0.72, -0.78);
      g.moveTo(0.5, -0.05);
      g.lineTo(0.85, -0.05);
      g.moveTo(0.42, 0.45);
      g.lineTo(0.72, 0.68);
      g.stroke();
      return;
    case 'RUSH':
      // Arrow with speed lines
      g.moveTo(0.85, 0);
      g.lineTo(0.2, -0.5);
      g.lineTo(0.2, 0.5);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(-0.85, -0.3);
      g.lineTo(0.05, -0.3);
      g.moveTo(-0.6, 0);
      g.lineTo(0.1, 0);
      g.moveTo(-0.85, 0.3);
      g.lineTo(0.05, 0.3);
      g.stroke();
      return;
    case 'LAUNCHER':
      // Up arrow off a ground line
      g.moveTo(0, -0.88);
      g.lineTo(0.5, -0.25);
      g.lineTo(-0.5, -0.25);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(0, -0.3);
      g.lineTo(0, 0.5);
      g.moveTo(-0.75, 0.75);
      g.lineTo(0.75, 0.75);
      g.stroke();
      return;
    case 'GRAB':
      // Open claw
      g.roundRect(-0.42, -0.05, 0.84, 0.7, 0.18);
      g.fill();
      g.beginPath();
      for (const x of [-0.32, -0.08, 0.16]) {
        g.moveTo(x, 0);
        g.lineTo(x - 0.05, -0.72);
      }
      g.moveTo(0.38, 0.15);
      g.lineTo(0.75, -0.3);
      g.stroke();
      return;
    case 'FLURRY':
      // Several fists in a row
      for (const [x, y] of [
        [-0.5, -0.45],
        [0.1, -0.1],
        [-0.45, 0.4],
      ]) {
        g.moveTo(x + 0.26, y);
        g.roundRect(x - 0.22, y - 0.2, 0.44, 0.4, 0.1);
      }
      g.fill();
      g.beginPath();
      g.moveTo(0.45, -0.45);
      g.lineTo(0.85, -0.45);
      g.moveTo(0.5, -0.1);
      g.lineTo(0.85, -0.1);
      g.moveTo(0.05, 0.4);
      g.lineTo(0.85, 0.4);
      g.stroke();
      return;
    case 'SLAM':
      // Down arrow into a cracked ground
      g.moveTo(0, 0.35);
      g.lineTo(0.48, -0.25);
      g.lineTo(-0.48, -0.25);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(0, -0.2);
      g.lineTo(0, -0.88);
      g.moveTo(-0.85, 0.65);
      g.lineTo(-0.3, 0.65);
      g.lineTo(-0.15, 0.85);
      g.moveTo(0.85, 0.65);
      g.lineTo(0.3, 0.65);
      g.lineTo(0.15, 0.85);
      g.stroke();
      return;
    case 'COUNTER':
      // Shield with a return arrow
      g.moveTo(0, -0.85);
      g.lineTo(0.7, -0.55);
      g.quadraticCurveTo(0.65, 0.45, 0, 0.88);
      g.quadraticCurveTo(-0.65, 0.45, -0.7, -0.55);
      g.closePath();
      g.stroke();
      g.beginPath();
      g.moveTo(0.3, -0.15);
      g.lineTo(-0.25, -0.15);
      g.lineTo(-0.25, 0.35);
      g.stroke();
      g.beginPath();
      g.moveTo(0.42, -0.15);
      g.lineTo(0.18, -0.38);
      g.lineTo(0.18, 0.08);
      g.closePath();
      g.fill();
      return;
    case 'BEAM':
      g.arc(-0.45, 0, 0.3, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(-0.15, -0.16);
      g.lineTo(0.88, -0.28);
      g.lineTo(0.88, 0.28);
      g.lineTo(-0.15, 0.16);
      g.closePath();
      g.fill();
      return;
    case 'PROJECTILE':
      // Orb with a comet tail
      g.arc(0.35, 0, 0.36, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(-0.85, -0.32);
      g.lineTo(-0.05, -0.22);
      g.moveTo(-0.95, 0);
      g.lineTo(-0.1, 0);
      g.moveTo(-0.85, 0.32);
      g.lineTo(-0.05, 0.22);
      g.stroke();
      return;
    case 'SHIELD':
      // Hexagon barrier
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        if (i) g.lineTo(Math.cos(a) * 0.8, Math.sin(a) * 0.8);
        else g.moveTo(Math.cos(a) * 0.8, Math.sin(a) * 0.8);
      }
      g.closePath();
      g.stroke();
      g.beginPath();
      g.arc(0, 0, 0.3, 0, Math.PI * 2);
      g.fill();
      return;
  }
}

/** Skill icon: element-tinted tile with an attack-type glyph and element corner badge. */
export function skillIcon(el: ElementId, type: AttackType, variant = 0, size = 96): string {
  const key = `sk-${el}-${type}-${variant}-${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, g] = canvas(size);
  const col = ELEMENT_COLORS[el];
  const grd = g.createLinearGradient(0, 0, size, size);
  grd.addColorStop(0, hexToCss(col.main));
  grd.addColorStop(1, hexToCss(col.dark));
  g.fillStyle = grd;
  g.beginPath();
  g.roundRect(2, 2, size - 4, size - 4, size * 0.18);
  g.fill();
  // Diagonal shine
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(size * 0.7, 0);
  g.lineTo(0, size * 0.7);
  g.closePath();
  g.fill();
  g.save();
  g.translate(size / 2, size / 2);
  g.rotate(variant * 0.35);
  g.scale(size * 0.3, size * 0.3);
  // Dark outline pass for readability
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.6)';
  g.shadowBlur = size * 0.06;
  typeGlyph(g, type);
  g.restore();
  g.restore();
  // Element badge
  g.save();
  g.translate(size * 0.78, size * 0.78);
  g.fillStyle = '#1a0e14';
  g.beginPath();
  g.arc(0, 0, size * 0.15, 0, Math.PI * 2);
  g.fill();
  g.scale(size * 0.1, size * 0.1);
  drawElementGlyph(g, el, hexToCss(col.light), '#1a0e14', 0.08);
  g.restore();
  g.strokeStyle = '#1a0e14';
  g.lineWidth = size * 0.05;
  g.beginPath();
  g.roundRect(2, 2, size - 4, size - 4, size * 0.18);
  g.stroke();
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

export const STATUS_INFO: Record<StatusId, { label: string; color: number; el: ElementId }> = {
  burn: { label: 'Burn', color: 0xff6a2a, el: 'fire' },
  soaked: { label: 'Soaked', color: 0x3ac0e0, el: 'water' },
  cracked: { label: 'Cracked', color: 0xb09070, el: 'earth' },
  shocked: { label: 'Shocked', color: 0xffe02a, el: 'lightning' },
  chilled: { label: 'Chilled', color: 0x8cd0ff, el: 'frost' },
  winded: { label: 'Winded', color: 0x8fe8b0, el: 'wind' },
  hexed: { label: 'Hexed', color: 0x9a5cff, el: 'shadow' },
  rooted: { label: 'Rooted', color: 0x6cc24a, el: 'nature' },
  frostbite: { label: 'Frostbite', color: 0x5aa8e8, el: 'frost' },
  silenced: { label: 'Silenced', color: 0x2ac8a8, el: 'sound' },
  grounded: { label: 'Grounded', color: 0x6a4ad8, el: 'void' },
  crystallized: { label: 'Crystallized', color: 0x9ae0ff, el: 'crystal' },
  ionized: { label: 'Ionized', color: 0xff5ad8, el: 'plasma' },
};

export function statusIcon(s: StatusId, size = 48): string {
  const key = `st-${s}-${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, g] = canvas(size);
  const info = STATUS_INFO[s];
  g.translate(size / 2, size / 2);
  g.fillStyle = hexToCss(info.color);
  g.beginPath();
  g.arc(0, 0, size * 0.46, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = size * 0.07;
  g.strokeStyle = '#1a0e14';
  g.stroke();
  g.scale(size * 0.28, size * 0.28);
  if (s === 'cracked') {
    g.strokeStyle = '#fffaf0';
    g.lineWidth = 0.22;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-0.2, -1);
    g.lineTo(0.15, -0.3);
    g.lineTo(-0.25, 0.2);
    g.lineTo(0.2, 1);
    g.moveTo(0.15, -0.3);
    g.lineTo(0.7, -0.1);
    g.stroke();
  } else {
    drawElementGlyph(g, info.el, '#fffaf0', '#1a0e14', 0.12);
  }
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}

/** Item buff icons (Haste boots, Power fist, Aegis shell): a coloured disc with a white glyph. */
export function buffIcon(id: 'haste' | 'power' | 'aegis', size = 48): string {
  const key = `buff-${id}-${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [c, g] = canvas(size);
  const col = { haste: '#5ae0ff', power: '#ff5a3a', aegis: '#9ab8ff' }[id];
  g.translate(size / 2, size / 2);
  g.fillStyle = col;
  g.beginPath();
  g.arc(0, 0, size * 0.46, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = size * 0.07;
  g.strokeStyle = '#1a0e14';
  g.stroke();
  g.scale(size / 48, size / 48);
  g.fillStyle = '#fffaf0';
  g.strokeStyle = '#1a0e14';
  g.lineWidth = 2;
  g.beginPath();
  if (id === 'haste') {
    // Winged chevrons
    for (const dx of [-7, 3]) {
      g.moveTo(dx - 4, -9);
      g.lineTo(dx + 6, 0);
      g.lineTo(dx - 4, 9);
      g.lineTo(dx, 0);
      g.closePath();
    }
  } else if (id === 'power') {
    // Fist
    g.roundRect(-10, -7, 20, 15, 4);
    g.rect(-12, -2, 5, 8);
  } else {
    // Shield
    g.moveTo(0, -12);
    g.lineTo(10, -7);
    g.quadraticCurveTo(10, 6, 0, 12);
    g.quadraticCurveTo(-10, 6, -10, -7);
    g.closePath();
  }
  g.fill();
  g.stroke();
  const url = c.toDataURL();
  cache.set(key, url);
  return url;
}
