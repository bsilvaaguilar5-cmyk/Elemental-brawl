// Skill-combination icons (one per combo move id). They wear a gold combo frame.
import { type Pt, W, INK, T, rrect, fist, flame, drop, bolt, rock, shard, arrow, curve, shield, funnel, snowflake, swirl, ground, crack, ellipse, person, eye, wing, crescentMoon, leaf, flower, magnet, blot, FIG, acroFig, type Draw } from './pen';

export const GOLD = '#ffd24a';
export const RAINBOW6 = ['#ff4a4a', '#ff9a2a', '#ffe14a', '#5ae05a', '#4ab0ff', '#8a5aff'];
export const COMBO_ICONS: Record<string, Draw> = {
  // Ferra
  lodestarDrop: (P) => {
    ground(P, 0.88);
    P.stroke([[-0.85, -0.6], [-0.4, -0.75], [0.05, -0.55]], P.accent, 0.06);
    acroFig(P, 0.2, -0.1, 0.5, 2.4, FIG.dive);
    person(P, 0.35, 0.65, 0.28);
    P.burst(0.35, 0.82, 0.08, 0.22, 6, W);
  },
  shrapnelNova: (P) => {
    P.burst(0, 0.05, 0.28, 0.6, 8, P.accent);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      shard(P, Math.cos(a) * 0.78, 0.05 + Math.sin(a) * 0.78, 0.15, a, W);
    }
    arrow(P, [0, 0.5], [0, -0.55], W, 0.08, 0.18);
  },
  recallStrike: (P) => {
    magnet(P, 0.55, 0.05, 0.5, Math.PI / 2, W);
    person(P, -0.2, 0.1, 0.45, P.accent);
    P.speedLines(-0.6, -0.1, 0.4, 3, 0.2, Math.PI);
  },
  // Calla
  upwardFlourish: (P) => {
    swirl(P, 0, 0.1, 0.75, 1.6, '#1a1428');
    acroFig(P, 0, -0.1, 0.42, 0.2, FIG.uppercut, P.accent);
    arrow(P, [0.72, 0.6], [0.72, -0.6], W, 0.08, 0.18);
  },
  serpentPool: (P) => {
    blot(P, 0, 0.45, 0.7);
    const pts: Pt[] = [];
    for (let i = 0; i <= 20; i++) {
      const k = i / 20;
      pts.push([-0.6 + k * 1.1, -0.55 + Math.sin(k * Math.PI * 2) * 0.18 + k * 0.6]);
    }
    P.stroke(pts, '#1a1428', 0.16);
    P.circle(0.5, 0.05, 0.08, P.accent, 0.03);
    person(P, 0.05, 0.25, 0.32, P.accent);
  },
  dragThePaint: (P) => {
    P.stroke([[-0.95, 0.6], [-0.3, 0.5], [0.3, 0.6], [0.9, 0.45]], '#1a1428', 0.22);
    P.stroke([[-0.85, 0.2], [-0.2, 0.1], [0.4, 0.2]], P.accent, 0.08);
    person(P, 0.55, -0.15, 0.4);
    P.speedLines(-0.4, -0.35, 0.45, 3, 0.16, Math.PI);
  },
  // Vesta
  phoenixDrop: (P) => {
    ground(P, 0.88);
    wing(P, -0.1, -0.35, 0.55, -1, P.accent);
    wing(P, 0.1, -0.35, 0.55, 1, P.accent);
    acroFig(P, 0, -0.2, 0.55, 0.2, FIG.axe);
    arrow(P, [0.42, 0.05], [0.42, 0.7], W, 0.09, 0.2);
    P.burst(0.42, 0.82, 0.08, 0.2, 6, P.accent);
  },
  infernoRave: (P) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      flame(P, Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.2, a + Math.PI / 2, i % 2 ? W : P.accent);
    }
    acroFig(P, 0, 0.02, 0.55, -0.3, FIG.kick);
  },
  solarFlare: (P) => {
    ground(P, 0.86);
    P.circle(0, -0.55, 0.3, '#fff2b0', 0.1);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      P.stroke([[Math.cos(a) * 0.38, -0.55 + Math.sin(a) * 0.38], [Math.cos(a) * 0.5, -0.55 + Math.sin(a) * 0.5]], P.accent, 0.07);
    }
    swirl(P, 0, 0.35, 0.42, 1.4, P.accent);
    acroFig(P, 0, 0.25, 0.45, 0, FIG.uppercut);
  },
  // Nerissa
  maelstromLash: (P) => {
    swirl(P, 0, 0, 0.9, 2.2, P.accent);
    person(P, 0, 0.12, 0.5);
    drop(P, 0.7, -0.6, 0.16, 0.6, W);
  },
  undertowSnap: (P) => {
    P.stroke(curve(0.1, -0.2, 0.7, Math.PI * 0.1, Math.PI * 0.9), P.accent, 0.08);
    acroFig(P, -0.35, 0.05, 0.55, 0, FIG.uppercut);
    person(P, 0.45, 0.25, 0.42);
    arrow(P, [0.8, -0.35], [0.25, -0.35], W, 0.08, 0.18);
  },
  geyserSpring: (P) => {
    ground(P, 0.9);
    P.ink([[-0.35, 0.9], [-0.2, 0.1], [0.2, 0.1], [0.35, 0.9]], P.accent);
    for (const x of [-0.25, 0, 0.25]) drop(P, x, 0.1 - Math.abs(x) * 0.5, 0.14, 0, W);
    acroFig(P, 0.05, -0.45, 0.48, -1.7, FIG.bicycle);
  },
  // Gorran
  summitSplash: (P) => {
    ground(P, 0.86);
    P.ink([[-0.9, 0.86], [-0.45, -0.15], [-0.2, 0.25], [0.05, 0.86]], '#9a8a78');
    acroFig(P, 0.35, -0.35, 0.55, Math.PI / 2, FIG.split);
    person(P, 0.4, 0.62, 0.32, P.accent);
  },
  boulderRoll: (P) => {
    ground(P, 0.86);
    rock(P, 0.15, 0.18, 0.62, 0.4, P.accent);
    acroFig(P, 0.15, 0.18, 0.32, 1.2, FIG.tuck);
    P.speedLines(-0.6, 0.15, 0.32, 3, 0.25, Math.PI);
  },
  mountainDriver: (P) => {
    ground(P, 0.86);
    crack(P, 0.1, 0.86, 0.8);
    person(P, 0.1, 0.38, 0.5);
    acroFig(P, 0.1, -0.35, 0.48, Math.PI, FIG.hand, P.accent);
    arrow(P, [0.75, -0.6], [0.75, 0.5], W, 0.09, 0.2);
  },
  // Juno
  skyfallRave: (P) => {
    P.ring(0.05, -0.25, 0.5, P.accent, 0.06, -0.3, 4.2);
    acroFig(P, 0.05, -0.28, 0.48, 0.5, FIG.kick);
    bolt(P, 0.05, 0.55, 0.38, 0, P.accent);
    ground(P, 0.9);
  },
  reboundKnee: (P) => {
    arrow(P, [-0.85, 0.6], [-0.25, 0.1], W, 0.08, 0.18);
    arrow(P, [-0.25, 0.1], [0.35, -0.6], P.accent, 0.08, 0.18);
    acroFig(P, 0.3, -0.25, 0.5, -0.4, { armL: [1.2, 1.2], armR: [1.4, 1.1], legL: [1.9, -2.3], legR: [-0.2, 0.4] });
    P.burst(-0.25, 0.1, 0.08, 0.2, 6, P.accent);
  },
  chainOverload: (P) => {
    for (const [x, y] of [[-0.6, 0.45], [0, -0.35], [0.6, 0.4]] as Pt[]) person(P, x, y, 0.34, P.accent);
    P.stroke([[-0.6, 0.3], [-0.3, 0.1], [-0.15, -0.15], [0, -0.45]], W, 0.07);
    P.stroke([[0, -0.45], [0.2, -0.1], [0.4, 0.05], [0.6, 0.25]], W, 0.07);
    bolt(P, 0.7, -0.6, 0.22, 0.3, W);
  },
  // Tamsin
  skyCyclone: (P) => {
    funnel(P, 0, 0.05, 0.85, 'rgba(255,255,255,0.85)');
    acroFig(P, 0, -0.55, 0.4, 0.4, FIG.kick, P.accent);
    person(P, -0.6, -0.15, 0.25);
    person(P, 0.62, 0.05, 0.25);
  },
  falconDive: (P) => {
    ground(P, 0.88);
    wing(P, -0.25, -0.45, 0.45, -1, W);
    acroFig(P, 0.05, -0.15, 0.55, 2.4, FIG.dive, P.accent);
    swirl(P, 0.35, 0.55, 0.28, 1.4, W);
  },
  twisterLaunch: (P) => {
    funnel(P, 0, 0.1, 0.9, P.accent);
    for (const x of [-0.45, 0.45]) arrow(P, [x, 0.3], [x, -0.75], W, 0.08, 0.18);
    acroFig(P, 0, -0.62, 0.32, 0, FIG.split);
  },
  // Halvard
  mirrorSpire: (P) => {
    ground(P, 0.88);
    P.ink([[-0.75, 0.88], [-0.6, -0.4], [-0.45, 0.88]], '#dff6ff');
    snowflake(P, 0.4, 0.5, 0.32, W);
    person(P, 0.4, 0.5, 0.36, P.accent);
    acroFig(P, -0.05, -0.5, 0.42, 1.2, FIG.axe);
  },
  icebergSuplex: (P) => {
    ground(P, 0.88);
    P.ink([[-0.75, 0.88], [-0.55, 0.35], [-0.1, 0.4], [0.05, 0.88]], '#dff6ff');
    acroFig(P, 0.25, 0.05, 0.55, -2.4, FIG.grab, P.accent);
    P.ring(0.05, 0.05, 0.62, W, 0.06, Math.PI * 1.1, Math.PI * 1.9);
  },
  glacierRam: (P) => {
    shield(P, -0.25, 0.05, 0.6, P.accent);
    P.ink(rrect(T(0.55, 0.15, 1), -0.25, -0.3, 0.5, 0.6, 0.06), '#dff6ff');
    crack(P, 0.55, 0.12, 0.45);
    P.speedLines(-0.75, -0.3, 0.35, 3, 0.25, Math.PI);
  },
  // Vesper
  backstabFrenzy: (P) => {
    person(P, 0.25, 0.1, 0.55);
    for (let i = 0; i < 3; i++) P.stroke([[-0.85 + i * 0.12, -0.6 + i * 0.35], [-0.25 + i * 0.12, -0.2 + i * 0.35]], P.accent, 0.1);
    P.ring(0.25, 0.1, 0.72, W, 0.06, Math.PI * 0.6, Math.PI * 1.4);
  },
  eclipseFlip: (P) => {
    P.circle(0.15, -0.15, 0.6, '#1a0e24', 0.12);
    P.ring(0.15, -0.15, 0.6, P.accent, 0.06, 0, Math.PI * 2);
    acroFig(P, 0, 0.1, 0.56, -1.6, FIG.bicycle);
  },
  moonfallSwap: (P) => {
    ground(P, 0.88);
    crescentMoon(P, -0.35, -0.55, 0.35, P.accent, 0.4);
    acroFig(P, 0.2, -0.3, 0.45, 0.3, FIG.axe);
    person(P, 0.25, 0.55, 0.3, P.accent);
    P.stroke([[-0.75, 0.55], [-0.45, 0.2], [-0.15, 0.4], [0.05, 0.05]], W, 0.05);
  },
  // Briar
  vineCyclone: (P) => {
    for (let i = 0; i < 4; i++) P.stroke(curve(0, 0.15, 0.4 + i * 0.13, Math.PI * (0.2 + i * 0.4), Math.PI * (0.9 + i * 0.4)), i % 2 ? P.accent : W, 0.07);
    acroFig(P, 0, 0.35, 0.5, Math.PI / 2, FIG.windmill);
    leaf(P, 0.75, -0.6, 0.18, 0.5, P.accent);
  },
  slingKick: (P) => {
    P.stroke([[-0.9, -0.7], [-0.5, -0.35], [-0.1, -0.15]], '#8a5a32', 0.09);
    acroFig(P, 0.15, 0, 0.55, -0.15, { armL: [-2.6, 0], armR: [-2.4, 0], legL: [1.5, 0], legR: [1.65, 0] });
    leaf(P, -0.55, 0.55, 0.2, -0.5, P.accent);
    P.speedLines(-0.5, 0.25, 0.3, 2, 0.25, Math.PI);
  },
  brambleStorm: (P) => {
    P.circle(0, 0, 0.32, P.accent, 0.1);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      P.ink([[Math.cos(a) * 0.4, Math.sin(a) * 0.4], [Math.cos(a + 0.12) * 0.92, Math.sin(a + 0.12) * 0.92], [Math.cos(a + 0.25) * 0.45, Math.sin(a + 0.25) * 0.45]], '#8a5a32', 0.08);
    }
    flower(P, 0, 0, 0.18);
  },
  // Orion
  meteorBarrage: (P) => {
    ground(P, 0.88);
    for (const [x, y] of [[-0.45, -0.55], [0.0, -0.25], [-0.5, 0.05], [0.05, 0.3]] as Pt[]) fist(P, x, y, 0.28, Math.PI / 4, W);
    P.burst(0.45, 0.72, 0.1, 0.24, 7, P.accent);
    arrow(P, [0.35, -0.6], [0.5, 0.45], P.accent, 0.08, 0.18);
  },
  reboundRocket: (P) => {
    ground(P, 0.86);
    crack(P, -0.3, 0.86, 0.6);
    fist(P, 0.15, -0.15, 0.5, -Math.PI / 2, P.accent);
    P.ring(0.15, -0.1, 0.42, W, 0.06, Math.PI * 0.2, Math.PI * 0.8);
    P.ring(0.15, 0.25, 0.42, W, 0.06, Math.PI * 0.2, Math.PI * 0.8);
    P.speedLines(0.15, 0.6, 0.3, 3, 0.18, Math.PI / 2);
  },
  pointBlankGaze: (P) => {
    eye(P, -0.45, -0.1, 0.32);
    P.stroke([[-0.15, -0.15], [0.9, -0.35]], P.accent, 0.16);
    P.stroke([[-0.15, -0.05], [0.9, 0.15]], P.accent, 0.16);
    P.burst(0.72, -0.1, 0.1, 0.28, 8, '#fff2b0');
  },
  // Kaelen
  phaseLance: (P) => {
    P.ring(-0.55, 0.15, 0.3, P.accent, 0.07, 0, Math.PI * 2);
    P.stroke([[-0.3, 0.05], [0.85, -0.25]], W, 0.14);
    P.ink([[0.85, -0.25], [0.55, -0.42], [0.62, -0.08]], P.accent, 0.08);
    for (let i = 0; i < 3; i++) P.ring(0.2 + i * 0.2, -0.12 - i * 0.05, 0.18, P.accent, 0.05, 0, Math.PI * 2);
  },
  fluxPinwheel: (P) => {
    P.ring(0, 0.1, 0.8, P.accent, 0.08, 0, Math.PI * 2);
    for (let i = 0; i < 4; i++) arrow(P, [Math.cos(i * 1.57) * 0.95, 0.1 + Math.sin(i * 1.57) * 0.95], [Math.cos(i * 1.57) * 0.62, 0.1 + Math.sin(i * 1.57) * 0.62], W, 0.06, 0.14);
    acroFig(P, 0, 0.12, 0.45, Math.PI / 2, FIG.split);
  },
  quantumFlip: (P) => {
    person(P, -0.4, 0.25, 0.42, 'rgba(255,255,255,0.45)');
    acroFig(P, 0.35, -0.15, 0.5, -0.9, FIG.kick, P.accent);
    P.stroke([[-0.4, -0.25], [-0.15, -0.5], [0.1, -0.35], [0.3, -0.65]], W, 0.06);
  },
  // Sora
  sonicRebound: (P) => {
    ground(P, 0.86);
    acroFig(P, -0.35, 0.2, 0.5, Math.PI, FIG.hand);
    for (let i = 0; i < 3; i++) P.ring(0.35 + i * 0.16, -0.05, 0.25 + i * 0.12, i === 1 ? P.accent : W, 0.06, -1, 1);
    shield(P, 0.75, 0.45, 0.22, '#9a8aa8');
  },
  feedbackShriek: (P) => {
    P.circle(-0.5, 0, 0.26, W, 0.1);
    P.ink([[-0.3, -0.08], [-0.1, 0], [-0.3, 0.08]], INK, 0.04);
    for (let i = 0; i < 4; i++) P.ring(-0.35, 0, 0.35 + i * 0.18, i % 2 ? P.accent : W, 0.07, -0.7, 0.7);
    bolt(P, 0.7, -0.55, 0.18, 0.2, P.accent);
  },
  machChase: (P) => {
    for (let i = 0; i < 3; i++) P.ring(-0.5 + i * 0.25, 0, 0.5 - i * 0.08, i === 0 ? P.accent : W, 0.06, -1.1, 1.1);
    acroFig(P, 0.45, 0, 0.45, 1.25, FIG.dive, P.accent);
    P.burst(0.82, 0.05, 0.06, 0.16, 6, W);
  },
  // Magnus
  shatterLance: (P) => {
    P.stroke([[-0.85, 0.5], [0.15, -0.1]], W, 0.12);
    P.ink([[0.15, -0.1], [-0.05, -0.32], [0.3, -0.25]], P.accent, 0.08);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      shard(P, 0.45 + Math.cos(a) * 0.4, -0.2 + Math.sin(a) * 0.4, 0.18, a, i % 2 ? P.accent : W);
    }
  },
  prismComet: (P) => {
    ground(P, 0.88);
    shield(P, 0.15, 0.1, 0.42, P.accent);
    P.speedLines(-0.35, -0.55, 0.45, 3, 0.22, -Math.PI * 0.72);
    P.burst(0.2, 0.8, 0.1, 0.26, 7, W);
  },
  vaultingLance: (P) => {
    ground(P, 0.88);
    P.stroke([[-0.75, 0.88], [0.1, -0.55]], W, 0.1);
    acroFig(P, 0.25, -0.55, 0.4, 1.1, FIG.tuck, P.accent);
    P.ink([[0.6, 0.88], [0.45, 0.4], [0.75, 0.45]], P.accent, 0.08);
  },
  // Zephyrine
  accretionDisc: (P) => {
    ellipse(P, 0, 0.05, 0.9, 0.35, P.accent, 0.1);
    ellipse(P, 0, 0.05, 0.6, 0.22, W, 0.07);
    P.circle(0, 0.05, 0.16, '#1a0e24', 0.1);
    acroFig(P, 0, -0.35, 0.36, 0.3, FIG.kick);
  },
  slingshotMeteor: (P) => {
    ellipse(P, -0.3, 0.45, 0.5, 0.18, W, 0.06);
    P.stroke(curve(0.15, 0.1, 0.7, Math.PI * 1.0, Math.PI * 1.7), P.accent, 0.08);
    acroFig(P, 0.55, -0.35, 0.36, 2.4, FIG.dive, P.accent);
    P.burst(-0.3, 0.45, 0.06, 0.16, 6, W);
  },
  riftOrbit: (P) => {
    P.ink([[-0.75, -0.6], [-0.55, 0], [-0.75, 0.6], [-0.85, 0]], '#1a0e24', 0.1);
    P.ring(-0.72, 0, 0.36, P.accent, 0.05, -1.4, 1.4);
    ellipse(P, 0.3, 0.1, 0.55, 0.22, W, 0.06);
    P.circle(0.3, 0.1, 0.16, P.accent, 0.08);
    acroFig(P, 0.75, -0.1, 0.3, -0.4, FIG.kick);
  },
  // Mateo
  doubleRainbow: (P) => {
    RAINBOW6.forEach((c, i) => P.stroke(curve(0, 0.7, 0.92 - i * 0.07, Math.PI, Math.PI * 2), c, 0.06));
    RAINBOW6.forEach((c, i) => P.stroke(curve(0, 0.7, 0.45 - i * 0.05, Math.PI, Math.PI * 2), c, 0.04));
    acroFig(P, 0, -0.05, 0.36, -0.3, FIG.kick);
  },
  prismShiftDash: (P) => {
    RAINBOW6.forEach((c, i) => P.stroke([[-0.9, -0.35 + i * 0.12], [0.1, -0.35 + i * 0.12]], c, 0.07));
    acroFig(P, 0.45, 0, 0.5, 0.2, FIG.punch);
    P.circle(-0.6, -0.65, 0.16, W, 0.08);
  },
  spudSpike: (P) => {
    ground(P, 0.88);
    P.ink([[-0.25, -0.75], [0.3, -0.85], [0.6, -0.55], [0.4, -0.25], [-0.15, -0.25], [-0.4, -0.5]], '#d8a83a');
    acroFig(P, -0.25, 0.15, 0.42, 0.4, FIG.axe);
    person(P, 0.4, 0.55, 0.28, P.accent);
  },
};

/** Every combo move that has a hand-drawn icon (tests). */
export const COMBO_ICON_IDS = Object.keys(COMBO_ICONS);
