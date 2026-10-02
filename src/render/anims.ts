import { JOINTS, type JointName, type Pose, type Rig, type Vec3T } from './rig';
import { damp } from '../core/math';

export type AnimName =
  | 'jabL'
  | 'jabR'
  | 'hook'
  | 'kick'
  | 'uppercut'
  | 'dashPunch'
  | 'castForward'
  | 'castTwo'
  | 'castUp'
  | 'castDown'
  | 'stomp'
  | 'spin'
  | 'slam'
  | 'whip'
  | 'throw'
  | 'counter'
  | 'summon'
  | 'blink'
  | 'awaken'
  | 'airDash'
  | 'knee';

interface AttackAnim {
  windup: Pose;
  strike: Pose;
  spin?: boolean;
}

const sym = (l: Vec3T): Vec3T => [l[0], -l[1], -l[2]];

function both(pose: Pose, shoulder: Vec3T, elbow: Vec3T): Pose {
  pose.shoulderL = shoulder;
  pose.shoulderR = sym(shoulder);
  pose.elbowL = elbow;
  pose.elbowR = sym(elbow);
  return pose;
}

const crouchLegs: Pose = { hipL: [-0.9, 0, 0.1], kneeL: [1.3, 0, 0], hipR: [-0.4, 0, -0.1], kneeR: [1.1, 0, 0], hipsY: -0.3 };

export const ATTACK_ANIMS: Record<AnimName, AttackAnim> = {
  jabL: {
    windup: { shoulderL: [-1.0, 0, 0.2], elbowL: [-2.2, 0, 0], spine: [0.1, 0.5, 0] },
    strike: { shoulderL: [-1.62, 0, -0.08], elbowL: [-0.08, 0, 0], spine: [0.18, -0.3, 0], shoulderR: [-0.8, 0, -0.3], elbowR: [-2.0, 0, 0] },
  },
  jabR: {
    windup: { shoulderR: [-1.0, 0, -0.2], elbowR: [-2.2, 0, 0], spine: [0.1, -0.5, 0] },
    strike: { shoulderR: [-1.62, 0, 0.08], elbowR: [-0.08, 0, 0], spine: [0.18, 0.4, 0], shoulderL: [-0.8, 0, 0.3], elbowL: [-2.0, 0, 0] },
  },
  hook: {
    windup: { shoulderL: [-1.2, 0, 1.0], elbowL: [-1.5, 0, 0], spine: [0.1, 0.75, 0] },
    strike: { shoulderL: [-1.5, 0, -0.35], elbowL: [-1.3, 0, 0], spine: [0.15, -0.7, 0], shoulderR: [-0.7, 0, -0.3], elbowR: [-2.0, 0, 0] },
  },
  kick: {
    windup: { hipR: [-1.3, 0, 0], kneeR: [1.9, 0, 0], spine: [-0.1, 0, 0], hipsY: -0.05, shoulderL: [-0.6, 0, 0.5], shoulderR: [-0.2, 0, -0.6] },
    strike: {
      hipR: [-1.75, 0, -0.1],
      kneeR: [0.05, 0, 0],
      footR: [-0.4, 0, 0],
      spine: [-0.4, 0.3, 0],
      shoulderL: [-0.6, 0, 0.7],
      shoulderR: [0.3, 0, -0.7],
      hipL: [0.15, 0, 0],
      kneeL: [0.25, 0, 0],
    },
  },
  knee: {
    windup: { hipL: [-0.6, 0, 0], kneeL: [1.6, 0, 0], shoulderL: [-1.4, 0, 0.4], shoulderR: [-1.4, 0, -0.4], elbowL: [-1.5, 0, 0], elbowR: [-1.5, 0, 0] },
    strike: { hipL: [-1.9, 0, 0], kneeL: [2.2, 0, 0], spine: [0.35, 0, 0], shoulderL: [-1.1, 0, -0.2], shoulderR: [-1.1, 0, 0.2], elbowL: [-1.2, 0, 0], elbowR: [-1.2, 0, 0], hipsY: 0.08 },
  },
  uppercut: {
    windup: { ...crouchLegs, hipsY: -0.25, spine: [0.45, -0.3, 0], shoulderR: [0.4, 0, -0.2], elbowR: [-1.6, 0, 0] },
    strike: {
      hipsY: 0.08,
      spine: [-0.35, 0.3, 0],
      shoulderR: [-3.0, 0, 0.1],
      elbowR: [-0.4, 0, 0],
      shoulderL: [-0.6, 0, 0.4],
      elbowL: [-1.6, 0, 0],
      hipL: [-0.2, 0, 0],
      kneeL: [0.2, 0, 0],
      hipR: [0.3, 0, 0],
      kneeR: [0.5, 0, 0],
    },
  },
  dashPunch: {
    windup: { spine: [0.3, 0.5, 0], shoulderR: [0.3, 0, -0.2], elbowR: [-1.8, 0, 0], hipsY: -0.1 },
    strike: {
      spine: [0.55, -0.2, 0],
      shoulderR: [-1.6, 0, 0.05],
      elbowR: [0, 0, 0],
      shoulderL: [0.5, 0, 0.3],
      elbowL: [-0.6, 0, 0],
      hipL: [-1.0, 0, 0],
      kneeL: [0.9, 0, 0],
      hipR: [0.6, 0, 0],
      kneeR: [0.4, 0, 0],
      hipsY: -0.1,
    },
  },
  castForward: {
    windup: { shoulderR: [-0.6, 0, -0.6], elbowR: [-2.0, 0, 0], spine: [0, -0.5, 0] },
    strike: { shoulderR: [-1.57, 0, 0.12], elbowR: [-0.05, 0, 0], spine: [0.1, 0.45, 0], shoulderL: [-0.5, 0, 0.4], elbowL: [-1.2, 0, 0] },
  },
  castTwo: {
    windup: both({ spine: [-0.15, 0, 0], hipsY: -0.08 }, [-0.6, 0, 0.2], [-2.2, 0, 0]),
    strike: both(
      { spine: [0.25, 0, 0], hipL: [-0.6, 0, 0], kneeL: [0.6, 0, 0], hipR: [0.35, 0, 0], kneeR: [0.2, 0, 0], hipsY: -0.12 },
      [-1.5, 0, -0.15],
      [-0.1, 0, 0],
    ),
  },
  castUp: {
    windup: both({ ...crouchLegs, hipsY: -0.2 }, [-0.3, 0, 0.3], [-1.5, 0, 0]),
    strike: both({ spine: [-0.25, 0, 0], neck: [-0.4, 0, 0] }, [-3.0, 0, 0.35], [-0.2, 0, 0]),
  },
  castDown: {
    windup: both({ spine: [-0.25, 0, 0] }, [-2.8, 0, 0.3], [-0.4, 0, 0]),
    strike: both({ ...crouchLegs, spine: [0.7, 0, 0], hipsY: -0.35 }, [-0.9, 0, 0.15], [-0.2, 0, 0]),
  },
  stomp: {
    windup: both({ hipL: [-1.6, 0, 0], kneeL: [1.6, 0, 0], spine: [-0.1, 0, 0], hipsY: 0.05 }, [-0.3, 0, 0.8], [-0.8, 0, 0]),
    strike: both(
      { hipL: [-0.3, 0, 0], kneeL: [0.5, 0, 0], hipR: [0.3, 0, 0], kneeR: [0.6, 0, 0], hipsY: -0.25, spine: [0.3, 0, 0] },
      [-0.5, 0, 0.9],
      [-1.0, 0, 0],
    ),
  },
  spin: {
    windup: both({ spine: [0, 0.8, 0] }, [-1.4, 0, 1.2], [-0.2, 0, 0]),
    strike: both({ spine: [0.1, 0, 0] }, [-1.5, 0, 1.3], [-0.1, 0, 0]),
    spin: true,
  },
  slam: {
    windup: both({ spine: [-0.35, 0, 0] }, [-3.0, 0, 0.2], [-1.2, 0, 0]),
    strike: both({ ...crouchLegs, spine: [0.6, 0, 0], hipsY: -0.25 }, [-1.2, 0, -0.1], [-0.2, 0, 0]),
  },
  whip: {
    windup: { shoulderR: [-1.4, 0, 0.9], elbowR: [-0.8, 0, 0], spine: [0, 0.7, 0] },
    strike: { shoulderR: [-1.5, 0, -1.3], elbowR: [-0.1, 0, 0], spine: [0.1, -0.7, 0], shoulderL: [-0.6, 0, 0.5], elbowL: [-1.4, 0, 0] },
  },
  throw: {
    windup: both({ spine: [-0.4, 0, 0], hipsY: -0.05 }, [-2.9, 0, 0.3], [-1.4, 0, 0]),
    strike: both({ spine: [0.5, 0, 0], hipsY: -0.1, hipL: [-0.7, 0, 0], kneeL: [0.7, 0, 0] }, [-1.3, 0, 0.1], [-0.2, 0, 0]),
  },
  counter: {
    windup: both({ spine: [0.05, 0, 0], hipsY: -0.18, hipL: [-0.5, 0, 0], kneeL: [0.8, 0, 0], hipR: [0.3, 0, 0], kneeR: [0.6, 0, 0] }, [-1.2, 0, -0.5], [-1.6, 0, 0]),
    strike: both({ spine: [0.1, 0, 0], hipsY: -0.2, hipL: [-0.5, 0, 0], kneeL: [0.9, 0, 0], hipR: [0.3, 0, 0], kneeR: [0.7, 0, 0] }, [-1.3, 0, -0.6], [-1.7, 0, 0]),
  },
  summon: {
    windup: both({ spine: [0.3, 0, 0], hipsY: -0.15 }, [-0.4, 0, 0.4], [-1.8, 0, 0]),
    strike: both({ spine: [-0.3, 0, 0], neck: [-0.5, 0, 0] }, [-1.0, 0, 1.3], [-0.3, 0, 0]),
  },
  blink: {
    windup: both({ spine: [0.5, 0, 0], hipsY: -0.12 }, [0.6, 0, 0.3], [-0.4, 0, 0]),
    strike: both({ spine: [0.3, 0, 0], hipsY: -0.05 }, [0.4, 0, 0.2], [-0.3, 0, 0]),
  },
  airDash: {
    windup: both({ spine: [0.6, 0, 0], hipL: [-0.9, 0, 0], kneeL: [1.2, 0, 0], hipR: [0.4, 0, 0], kneeR: [0.6, 0, 0] }, [0.9, 0, 0.3], [-0.3, 0, 0]),
    strike: both({ spine: [0.7, 0, 0], hipL: [-0.9, 0, 0], kneeL: [1.2, 0, 0], hipR: [0.4, 0, 0], kneeR: [0.6, 0, 0] }, [1.0, 0, 0.3], [-0.2, 0, 0]),
  },
  awaken: {
    windup: both({ ...crouchLegs, spine: [0.45, 0, 0], hipsY: -0.3 }, [0.2, 0, 0.3], [-2.0, 0, 0]),
    strike: both({ spine: [-0.4, 0, 0], neck: [-0.5, 0, 0], hipsY: 0.05 }, [-0.6, 0, 1.5], [-0.2, 0, 0]),
  },
};

export interface AnimInput {
  state: 'free' | 'move' | 'dash' | 'stun' | 'ragdoll' | 'getup' | 'dead';
  stunKind: string;
  speed: number;
  sprinting: boolean;
  /** Superhero flight pose (body horizontal, fist forward). */
  flying?: boolean;
  grounded: boolean;
  vy: number;
  blocking: boolean;
  hovering: boolean;
  stateTime: number;
  move: { anim: AnimName; phase: 'startup' | 'active' | 'endlag'; progress: number } | null;
  victory: boolean;
}

const tmpPose: Record<JointName, Vec3T> = {} as Record<JointName, Vec3T>;

export class AnimController {
  private runPhase = 0;
  private spinAngle = 0;
  constructor(private rig: Rig) {}

  update(dt: number, a: AnimInput): void {
    const rig = this.rig;
    const t = rig.time;
    let rate = 14;
    let hipsY = 0;
    let hipsZ = 0;
    for (const j of JOINTS) tmpPose[j] = [0, 0, 0];
    const set = (p: Pose) => {
      for (const j of JOINTS) {
        const v = p[j];
        if (v) tmpPose[j] = [v[0], v[1], v[2]];
      }
      if (p.hipsY !== undefined) hipsY = p.hipsY;
      if (p.hipsZ !== undefined) hipsZ = p.hipsZ;
    };

    // ---- Locomotion base -------------------------------------------------
    if (a.state === 'ragdoll' || a.state === 'dead') {
      const k = Math.max(0.25, 1 - a.stateTime * 0.45);
      set({
        spine: [Math.sin(t * 4.1) * 0.35 * k, Math.sin(t * 3.3) * 0.3 * k, 0],
        neck: [Math.sin(t * 5.7) * 0.5 * k, 0, Math.sin(t * 4.3) * 0.3 * k],
        shoulderL: [-1.2 + Math.sin(t * 7.3 + 1) * 1.1 * k, 0, 1.1 + Math.sin(t * 5.1) * 0.6 * k],
        shoulderR: [-1.0 + Math.sin(t * 6.1 + 2) * 1.1 * k, 0, -1.1 - Math.sin(t * 5.9) * 0.6 * k],
        elbowL: [-0.5 + Math.sin(t * 9.1) * 0.5 * k, 0, 0],
        elbowR: [-0.5 + Math.sin(t * 8.3 + 1) * 0.5 * k, 0, 0],
        hipL: [-0.5 + Math.sin(t * 6.3) * 0.8 * k, 0, 0.25],
        hipR: [-0.3 + Math.sin(t * 5.2 + 1.5) * 0.8 * k, 0, -0.25],
        kneeL: [0.7 + Math.sin(t * 8.1) * 0.5 * k, 0, 0],
        kneeR: [0.6 + Math.sin(t * 7.7 + 2) * 0.5 * k, 0, 0],
      });
      rate = 10;
    } else if (a.state === 'getup') {
      set({ ...both({ spine: [0.55, 0, 0] }, [-0.5, 0, 0.5], [-1.2, 0, 0]), hipL: [-1.3, 0, 0.1], kneeL: [1.6, 0, 0], hipR: [-0.7, 0, -0.1], kneeR: [1.5, 0, 0] });
      hipsY = -0.4;
      rate = 12;
    } else if (a.state === 'stun') {
      if (a.stunKind === 'frozen' || a.stunKind === 'counter' || a.stunKind === 'trapped') {
        rate = 0; // hold current pose
      } else if (a.stunKind === 'guardbreak') {
        set(both({ spine: [-0.45, 0, 0], neck: [-0.5, 0, 0], hipsY: -0.1 }, [-0.2, 0, 1.3], [-0.4, 0, 0]));
      } else {
        const w = Math.sin(t * 20) * 0.05;
        set(both({ spine: [-0.35 + w, 0, 0.12], neck: [-0.35, 0, 0], hipsY: -0.06 }, [-0.3, 0, 0.7], [-0.6, 0, 0]));
        rate = 20;
      }
    } else if (a.victory) {
      set({
        spine: [-0.1, 0, 0],
        neck: [-0.25, 0, 0],
        shoulderR: [-2.9, 0, -0.25],
        elbowR: [-0.3, 0, 0],
        shoulderL: [-0.3, 0, 0.4],
        elbowL: [-1.8, 0, 0],
        hipL: [-0.2, 0, 0.1],
        hipR: [0.1, 0, -0.1],
      });
      hipsY = Math.abs(Math.sin(t * 5)) * 0.12;
    } else if (a.blocking) {
      set({
        ...both({ spine: [0.25, 0, 0] }, [-1.35, 0, -0.55], [-1.9, 0, 0]),
        hipL: [-0.5, 0, 0.1],
        kneeL: [0.8, 0, 0],
        hipR: [0.2, 0, -0.1],
        kneeR: [0.6, 0, 0],
      });
      hipsY = -0.14;
      rate = 22;
    } else if (a.flying) {
      const s = Math.sin(t * 9) * 0.05;
      set({
        hips: [1.35, 0, 0],
        spine: [0.1, 0, 0],
        neck: [-0.9, 0, 0],
        shoulderR: [-3.05, 0, 0.12],
        elbowR: [-0.1, 0, 0],
        shoulderL: [0.35, 0, 0.25],
        elbowL: [-0.4, 0, 0],
        hipL: [0.15 + s, 0, 0.05],
        hipR: [0.05 - s, 0, -0.05],
        kneeL: [0.25, 0, 0],
        kneeR: [0.15, 0, 0],
        footL: [0.6, 0, 0],
        footR: [0.6, 0, 0],
      });
      hipsY = 0.1;
      rate = 10;
    } else if (a.hovering) {
      const s = Math.sin(t * 3);
      set({
        ...both({ spine: [0.15, 0, 0] }, [-0.5, 0, 0.5], [-0.8, 0, 0]),
        hipL: [-0.5 + s * 0.1, 0, 0.1],
        kneeL: [0.9, 0, 0],
        hipR: [-0.2 - s * 0.1, 0, -0.1],
        kneeR: [0.7, 0, 0],
      });
    } else if (a.state === 'dash') {
      set({ ...ATTACK_ANIMS.airDash.strike });
      rate = 24;
    } else if (!a.grounded) {
      if (a.vy > 1) {
        set({
          ...both({ spine: [0.1, 0, 0] }, [-0.5, 0, 0.6], [-0.9, 0, 0]),
          hipL: [-0.9, 0, 0],
          kneeL: [1.3, 0, 0],
          hipR: [-0.2, 0, 0],
          kneeR: [0.6, 0, 0],
        });
      } else {
        set({
          ...both({ spine: [-0.05, 0, 0] }, [-0.3, 0, 0.9], [-0.5, 0, 0]),
          hipL: [-0.4, 0, 0.1],
          kneeL: [0.5, 0, 0],
          hipR: [0.1, 0, -0.1],
          kneeR: [0.4, 0, 0],
        });
      }
      rate = 10;
    } else if (a.speed > 0.6) {
      const sprint = a.sprinting && a.speed > 7;
      this.runPhase += dt * (sprint ? 13.5 : 11) * Math.min(1.25, a.speed / 7);
      const s = Math.sin(this.runPhase);
      const c = Math.cos(this.runPhase);
      const amp = sprint ? 1.05 : 0.8;
      set({
        spine: [sprint ? 0.42 : 0.22, s * 0.12, 0],
        neck: [sprint ? -0.25 : -0.1, 0, 0],
        shoulderL: [s * amp * (sprint ? 1.1 : 0.9) - 0.2, 0, 0.15],
        shoulderR: [-s * amp * (sprint ? 1.1 : 0.9) - 0.2, 0, -0.15],
        elbowL: [-1.2, 0, 0],
        elbowR: [-1.2, 0, 0],
        hipL: [-s * amp, 0, 0.04],
        hipR: [s * amp, 0, -0.04],
        kneeL: [Math.max(0, c) * 1.3 + 0.15, 0, 0],
        kneeR: [Math.max(0, -c) * 1.3 + 0.15, 0, 0],
        footL: [0.2 * s, 0, 0],
        footR: [-0.2 * s, 0, 0],
      });
      hipsY = -0.04 + Math.abs(c) * 0.07;
      rate = 18;
    } else {
      const br = Math.sin(t * 2.2);
      set({
        spine: [0.12 + br * 0.025, 0.25, 0],
        neck: [-0.05, -0.22, 0],
        shoulderL: [-0.9 + br * 0.04, 0, 0.25],
        elbowL: [-1.7, 0, 0],
        shoulderR: [-0.7 + br * 0.04, 0, -0.3],
        elbowR: [-1.9, 0, 0],
        hipL: [-0.35, 0.1, 0.08],
        kneeL: [0.45, 0, 0],
        hipR: [0.2, -0.2, -0.08],
        kneeR: [0.35, 0, 0],
        footL: [-0.1, 0, 0],
      });
      hipsY = -0.07 + br * 0.01;
    }

    // ---- Attack overlay --------------------------------------------------
    let rootSpin = 0;
    if (a.move && a.state === 'move') {
      const anim = ATTACK_ANIMS[a.move.anim];
      if (a.move.phase === 'startup') {
        set(anim.windup);
        rate = 20;
      } else if (a.move.phase === 'active') {
        set(anim.strike);
        rate = 34;
        if (anim.spin) rootSpin = a.move.progress * Math.PI * 2;
      } else {
        if (a.move.progress < 0.45) set(anim.strike);
        rate = 12;
      }
    }
    this.spinAngle = rootSpin;
    rig.root.rotation.y = this.spinAngle;

    // ---- Blend -------------------------------------------------------------
    if (rate > 0) {
      const k = damp(rate, dt);
      for (const j of JOINTS) {
        const r = rig.rot[j];
        const tp = tmpPose[j];
        r.x += (tp[0] - r.x) * k;
        r.y += (tp[1] - r.y) * k;
        r.z += (tp[2] - r.z) * k;
      }
      rig.hipsY += (hipsY - rig.hipsY) * k;
      rig.hipsZ += (hipsZ - rig.hipsZ) * k;
    }
    rig.applyPose();
  }

  /** Snap straight to a pose (used by previews). */
  snap(p: Pose): void {
    for (const j of JOINTS) {
      const v = p[j] || [0, 0, 0];
      this.rig.rot[j].set(v[0], v[1], v[2]);
    }
    this.rig.hipsY = p.hipsY || 0;
    this.rig.applyPose();
  }
}
