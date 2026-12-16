// Icon recipes for every fighter's ability slots, plus the shared moves
// (dash, heavy, grab, evasive). One entry per fighter; each slot is unique.
import type { BaseCharId } from '../../combat/types';
import { type IconSlot, type Pt, W, INK, T, rrect, fist, flame, drop, bolt, rock, shard, cloud, arrow, curve, shield, funnel, snowflake, swirl, ground, crack, ellipse, person, eye, wing, crescentMoon, leaf, thorn, flower, magnet, brush, blot, FIG, acroFig, type Draw } from './pen';

export const dashIcon: Draw = (P) => {
  // Boot with speed lines
  const t = T(0.2, 0.1, 0.85);
  P.ink([t(-0.4, -0.8), t(0.15, -0.8), t(0.15, 0.05), t(0.8, 0.2), t(0.85, 0.55), t(-0.45, 0.55)], W);
  P.detail([t(-0.42, 0.38), t(0.83, 0.38)], 0.06);
  P.speedLines(-0.35, 0.05, 0.6, 3, 0.32, Math.PI);
};

export const i0 = (o: number): string => (o === 0 ? W : '#c9a8ff');

/** Heavy Strike: an uppercut smashing through a guard. */
export const heavyIcon: Draw = (P) => {
  shield(P, -0.35, 0.2, 0.55, '#9a8aa8');
  P.detail([[-0.55, -0.15], [-0.32, 0.15], [-0.48, 0.4], [-0.25, 0.65]], 0.08);
  fist(P, 0.25, -0.1, 0.6, -Math.PI / 2 + 0.35, P.accent);
  P.burst(0.38, -0.72, 0.1, 0.24, 6, W);
};

/** Rising Knee: a flying knee driving up under a target, launch arrow above. */
export const risingKneeIcon: Draw = (P) => {
  acroFig(P, -0.2, 0.25, 0.85, -0.35, { armL: [-0.9, -0.6], armR: [-2.4, 0.2], legL: [0.1, 0.4], legR: [1.9, -2.0] });
  P.burst(0.3, -0.12, 0.08, 0.22, 6, P.accent);
  arrow(P, [0.55, 0.1], [0.55, -0.82], P.accent, 0.12, 0.26);
  P.speedLines(-0.55, 0.75, 0.4, 3, 0.18, Math.PI / 2);
};

/** Hammer Spike: two clasped fists swung down, a crater below. */
export const hammerSpikeIcon: Draw = (P) => {
  fist(P, -0.12, -0.38, 0.48, Math.PI / 2 + 0.25, W);
  fist(P, 0.18, -0.3, 0.48, Math.PI / 2 - 0.15, P.accent);
  arrow(P, [0.05, 0.05], [0.05, 0.62], P.accent, 0.12, 0.26);
  ground(P, 0.78);
  crack(P, 0.05, 0.8, 0.5);
  P.burst(0.05, 0.72, 0.1, 0.26, 7, W);
};

/** Grab: an open hand reaching to seize. */
export const grabIcon: Draw = (P) => {
  P.ink(rrect(T(0, 0.1, 1), -0.42, -0.05, 0.84, 0.72, 0.2), W);
  for (const x of [-0.3, -0.06, 0.18]) P.stroke([[x, 0.05], [x - 0.04, -0.72]], W, 0.16);
  P.stroke([[0.36, 0.25], [0.74, -0.2]], W, 0.16);
  P.ring(0, 0.25, 0.92, P.accent, 0.07, Math.PI * 0.15, Math.PI * 0.85);
};

/** Evasive: burst out of a combo. */
export const evasiveIcon: Draw = (P) => {
  P.burst(0, 0, 0.45, 0.92, 10, P.accent);
  person(P, 0, 0.12, 0.62);
  arrow(P, [0.15, 0.1], [0.9, -0.55], W, 0.09, 0.2);
};

export const ICONS: Record<BaseCharId, Partial<Record<IconSlot, Draw>>> = {
  vesta: {
    skill1: (P) => {
      // Meteor Heel: a front flip coming down heel-first in flame
      ground(P, 0.86);
      P.burst(0.1, 0.78, 0.12, 0.3, 7, P.accent);
      P.ring(-0.05, -0.2, 0.62, W, 0.06, Math.PI * 1.05, Math.PI * 1.75);
      acroFig(P, 0, -0.15, 0.62, 0.35, FIG.axe);
      flame(P, 0.22, 0.42, 0.3, Math.PI, P.accent);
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
      // Breaker Handspring: hands down, feet up, springing back
      ground(P, 0.84);
      acroFig(P, 0.05, 0.08, 0.7, Math.PI, FIG.hand);
      arrow(P, [0.75, -0.55], [-0.35, -0.85], W, 0.09, 0.2);
      drop(P, -0.65, 0.35, 0.18, 0, P.accent);
      drop(P, 0.68, 0.45, 0.14, 0, P.accent);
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
      // Moonsault Press: a backflip body splash onto a cracked floor
      ground(P, 0.86);
      crack(P, 0, 0.86, 0.9);
      P.ring(0, -0.1, 0.72, W, 0.06, Math.PI * 1.15, Math.PI * 1.9);
      acroFig(P, 0.05, -0.15, 0.68, -2.3, FIG.tuck);
      rock(P, -0.62, 0.62, 0.18, 0.3, P.accent);
      rock(P, 0.66, 0.6, 0.16, 1, P.accent);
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
      // Storm Scissors: a front flip with the legs split around a bolt
      P.ring(0, 0, 0.82, P.accent, 0.06, -0.4, 1.4);
      acroFig(P, 0, 0, 0.7, 0.7, FIG.split);
      bolt(P, 0.5, 0.45, 0.32, 0.3, P.accent);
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
      // Pillar Vault: an ice pillar catapulting him into a flip
      ground(P, 0.88);
      P.ink([[-0.6, 0.88], [-0.48, 0.05], [-0.3, -0.1], [-0.15, 0.08], [-0.05, 0.88]], '#dff6ff');
      P.ink([[-0.15, 0.88], [-0.05, 0.4], [0.1, 0.3], [0.2, 0.88]], P.accent);
      acroFig(P, 0.35, -0.45, 0.52, 1.0, FIG.tuck);
      P.ring(0.1, -0.15, 0.5, W, 0.05, Math.PI * 1.2, Math.PI * 1.95);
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
      // Crescent Flip: an overhead bicycle kick trailing a shadow crescent
      crescentMoon(P, 0.1, -0.15, 0.78, P.accent, -2.2);
      acroFig(P, -0.05, 0.1, 0.62, -1.6, FIG.bicycle);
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
      // Thorn Pinwheel: a breakdance windmill with thorns flying off
      ground(P, 0.82);
      P.ring(0, 0.2, 0.78, P.accent, 0.06, Math.PI * 1.05, Math.PI * 1.95);
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (1.1 + i * 0.2);
        thorn(P, Math.cos(a) * 0.85, 0.2 + Math.sin(a) * 0.85, 0.09, 0.18);
      }
      acroFig(P, 0, 0.45, 0.62, Math.PI / 2, FIG.windmill);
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
      // Sonic Somersault: a flip kicking a crescent of sound off the heel
      acroFig(P, -0.35, 0.05, 0.6, 0.9, FIG.kick);
      for (let i = 0; i < 3; i++) P.ring(0.05 + i * 0.22, 0, 0.42 + i * 0.12, i === 1 ? P.accent : W, 0.07, -0.9, 0.9);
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
      // Geode Cannonball: a crystal ball crashing down
      ground(P, 0.86);
      P.ink([[0, -0.55], [0.48, -0.2], [0.45, 0.32], [0, 0.6], [-0.45, 0.32], [-0.48, -0.2]], P.accent);
      P.detail([[0, -0.55], [0, 0.6]], 0.05);
      P.detail([[-0.48, -0.2], [0.45, 0.32]], 0.05);
      P.detail([[0.48, -0.2], [-0.45, 0.32]], 0.05);
      P.speedLines(-0.55, -0.75, 0.4, 3, 0.25, -Math.PI * 0.7);
      shard(P, -0.72, 0.7, 0.22, -0.5, W);
      shard(P, 0.72, 0.7, 0.22, 0.5, W);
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
      // Orbit Kick: circling a target, kicking from every side
      ellipse(P, 0, 0.1, 0.85, 0.32, W, 0.07);
      P.circle(0, 0.1, 0.22, P.accent, 0.1);
      acroFig(P, 0.62, -0.05, 0.46, -0.4, FIG.kick);
      arrow(P, [-0.6, 0.32], [-0.85, 0.05], W, 0.08, 0.18);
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
  ferra: {
    skill1: (P) => {
      // Lodestone Yank: a magnet reeling a figure in along a tether
      magnet(P, -0.5, 0.05, 0.75, -Math.PI / 2, W);
      P.stroke([[-0.05, 0.05], [0.25, -0.05], [0.45, 0.08]], P.accent, 0.06);
      person(P, 0.6, 0.15, 0.42);
      arrow(P, [0.75, -0.6], [0.05, -0.6], P.accent, 0.08, 0.2);
    },
    skill2: (P) => {
      // Scrap Cyclone: bolts and plates whirling around a figure
      P.ring(0, 0.05, 0.72, P.accent, 0.07, 0.2, Math.PI * 1.3);
      P.ring(0, 0.05, 0.72, W, 0.05, Math.PI * 1.45, Math.PI * 1.95);
      person(P, 0, 0.12, 0.5);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        shard(P, Math.cos(a) * 0.72, 0.05 + Math.sin(a) * 0.72, 0.17, a, i % 2 ? W : '#c8d4e4');
      }
    },
    skill3: (P) => {
      // Repulsor Pulse: a shockwave pushing arrows outward from the magnet
      P.ring(0, 0, 0.55, P.accent, 0.08);
      P.ring(0, 0, 0.85, W, 0.05, 0.3, 2.8);
      P.ring(0, 0, 0.85, W, 0.05, 3.4, 5.9);
      magnet(P, 0, 0.1, 0.5, Math.PI, W);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        arrow(P, [Math.cos(a) * 0.55, Math.sin(a) * 0.55], [Math.cos(a) * 0.92, Math.sin(a) * 0.92], W, 0.07, 0.16);
      }
    },
    skill4: (P) => {
      // Railspike Drop: a steel spike driven into the ground
      ground(P, 0.82);
      P.ink([[-0.14, -0.85], [0.14, -0.85], [0.14, 0.3], [0, 0.78], [-0.14, 0.3]], '#c8d4e4', 0.1);
      P.detail([[0, -0.75], [0, 0.4]], 0.05);
      crack(P, 0, 0.84, 0.6);
      P.burst(0, 0.78, 0.12, 0.34, 7, P.accent);
    },
    ultimate: (P) => {
      // Magnetar Crush: figures pulled together into a crushing core
      P.circle(0, -0.1, 0.32, '#c8d4e4', 0.12);
      P.burst(0, -0.1, 0.32, 0.55, 9, P.accent);
      for (const [x, y, r] of [[-0.7, 0.45, 0.5], [0.7, 0.45, -0.5], [0, 0.85, 0]] as [number, number, number][]) {
        person(P, x, y, 0.28);
        arrow(P, [x * 0.8, y * 0.7], [x * 0.35, y * 0.2 - 0.05], W, 0.06, 0.14);
        void r;
      }
    },
    awaken: (P) => {
      magnet(P, 0, 0.05, 0.75, 0, W);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        shard(P, Math.cos(a) * 0.78, Math.sin(a) * 0.78, 0.14, a, P.accent);
      }
    },
  },
  calla: {
    skill1: (P) => {
      // Brush Dash: a figure streaking past with a painted stroke behind
      P.stroke([[-0.9, 0.55], [-0.4, 0.4], [0.1, 0.48], [0.5, 0.35]], '#1a1428', 0.2);
      for (const x of [-0.6, -0.1, 0.3]) P.circle(x, 0.43, 0.06, P.accent, 0.04);
      person(P, 0.5, -0.05, 0.46);
      P.speedLines(-0.35, -0.2, 0.5, 3, 0.18, Math.PI);
    },
    skill2: (P) => {
      // Ink Serpent: a painted snake slithering toward a target
      const pts: Pt[] = [];
      for (let i = 0; i <= 26; i++) {
        const k = i / 26;
        pts.push([-0.85 + k * 1.5, Math.sin(k * Math.PI * 2.4) * 0.32 * (1 - k * 0.4)]);
      }
      P.stroke(pts, '#1a1428', 0.2);
      P.circle(0.68, 0.0, 0.2, '#1a1428', 0.08);
      P.circle(0.74, -0.06, 0.05, P.accent, 0.02);
      P.ink([[0.86, 0.04], [0.98, -0.02], [0.92, 0.1]], P.accent, 0.04);
    },
    skill3: (P) => {
      // Splash Canvas: a pool of ink with drops landing in it
      ellipse(P, 0, 0.5, 0.8, 0.26, W, 0.06);
      blot(P, 0, 0.5, 0.55);
      for (const [x, y] of [[-0.45, -0.3], [0.1, -0.6], [0.5, -0.2]] as Pt[]) drop(P, x, y, 0.2, 0, '#1a1428');
      P.circle(0.3, 0.45, 0.07, P.accent, 0.03);
    },
    skill4: (P) => {
      // Grand Stroke: a rising brush arc launching a figure
      P.stroke(curve(-0.1, 0.55, 0.9, Math.PI * 1.05, Math.PI * 1.55), '#1a1428', 0.22);
      brush(P, -0.55, 0.1, 0.55, Math.PI * 0.85);
      person(P, 0.45, -0.35, 0.34);
      arrow(P, [0.75, 0.4], [0.75, -0.55], W, 0.08, 0.18);
    },
    ultimate: (P) => {
      // Masterpiece: a great red seal stamped in a ring of ink
      P.ring(0, 0, 0.88, '#1a1428', 0.14);
      P.ink(rrect(T(0, 0, 1), -0.42, -0.42, 0.84, 0.84, 0.08), P.accent, 0.1);
      P.detail([[-0.22, -0.22], [0.22, -0.22], [0.22, 0.22]], 0.08);
      P.detail([[-0.22, 0.02], [0.05, 0.02], [0.05, 0.22], [-0.22, 0.22]], 0.08);
    },
    awaken: (P) => {
      brush(P, 0, -0.05, 0.75, Math.PI * 0.2);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        blot(P, Math.cos(a) * 0.76, Math.sin(a) * 0.76, 0.12, i % 2 ? P.accent : '#1a1428');
      }
    },
  },
  mateo: {
    skill1: (P) => {
      // Rainbow Dash: a fist riding a rainbow
      ['#ff4a4a', '#ff9a2a', '#ffe14a', '#5ae05a', '#4ab0ff', '#8a5aff'].forEach((c, i) => P.stroke([[-0.95, -0.35 + i * 0.13], [0.0, -0.35 + i * 0.13]], c, 0.09));
      fist(P, 0.35, 0, 0.58);
    },
    skill2: (P) => {
      // Rainbow Rave: a spinning kick storm in every colour
      ['#ff4a4a', '#ff9a2a', '#ffe14a', '#5ae05a', '#4ab0ff', '#8a5aff'].forEach((c, i) => P.ring(0, 0, 0.88 - i * 0.07, c, 0.05, -0.6 + i * 0.15, 2.4 + i * 0.15));
      acroFig(P, 0, 0.05, 0.55, -0.25, FIG.kick);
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
