// ============================================================================
// Combo trials (Training Room, N to cycle): a fixed route of air-combat techs
// to land in one combo. Every fighter shares them, since the techs come from
// the universal basic string, heavy variants and movement.
// ============================================================================

/** Combat events the trials (and the tutorial) listen for. */
export type TechId =
  | 'm1' // grounded basic hit
  | 'uppercut' // fourth basic hit holding jump
  | 'launcher' // any other launcher (Heavy Strike, launcher skills)
  | 'airHit' // basic hit with both fighters airborne
  | 'airSkill' // ability hit with both fighters airborne
  | 'skyLaunch' // fourth basic hit in the air holding jump
  | 'meteor' // fourth basic hit in the air: Meteor Spike
  | 'hammer' // heavy in the air: Hammer Spike
  | 'risingKnee' // heavy out of a dash
  | 'skyChase' // jump after a launch
  | 'perfect' // Perfect Impact
  | 'bounce'; // the target bounced off the floor

export interface TrialStep {
  tech: TechId | TechId[];
  label: string;
}

export interface Trial {
  id: string;
  name: string;
  desc: string;
  steps: TrialStep[];
}

const S = (tech: TechId | TechId[], label: string): TrialStep => ({ tech, label });
const M1 = S('m1', 'Basic hit');
const UP = S('uppercut', 'Uppercut (hold Jump on the 4th hit)');
const AIR = S('airHit', 'Air hit');
const SPIKE = S(['meteor', 'hammer'], 'Spike them (4th air hit or Heavy in the air)');

export const TRIALS: Trial[] = [
  { id: 'launch', name: 'Launch & Follow', desc: 'Three basic hits, hold Jump on the fourth to uppercut, then keep hitting in the air.', steps: [M1, M1, M1, UP, AIR, AIR] },
  { id: 'meteor', name: 'Meteor Drop', desc: 'Uppercut, three air hits, and the fourth air hit spikes them off the floor.', steps: [UP, AIR, AIR, AIR, S('meteor', 'Meteor Spike'), S('bounce', 'Floor bounce')] },
  { id: 'chase', name: 'Sky Chase', desc: 'Launch with Heavy, press Jump to leap after them, hit them in the air, then Heavy again for a Hammer Spike.', steps: [S('launcher', 'Heavy launcher'), S('skyChase', 'Sky Chase (Jump)'), AIR, S('hammer', 'Hammer Spike (Heavy in the air)')] },
  { id: 'knee', name: 'Knee Lift', desc: 'Dash in and press Heavy for a Rising Knee, follow them up and spike them.', steps: [S('risingKnee', 'Rising Knee (Dash, then Heavy)'), AIR, AIR, SPIKE] },
  { id: 'skill', name: 'Skill Juggle', desc: 'Uppercut, then land an ability while you are both in the air, then spike them.', steps: [UP, S('airSkill', 'Ability hit in the air'), SPIKE] },
  { id: 'rhythm', name: 'Perfect Rhythm', desc: 'Land three Perfect Impacts in one combo: press each hit right as the last one lands (no mashing).', steps: [S('perfect', 'Perfect Impact'), S('perfect', 'Perfect Impact'), S('perfect', 'Perfect Impact')] },
  { id: 'sky', name: 'Stairway', desc: 'Uppercut, three air hits, hold Jump on the fourth for a Sky Launch, chase them with Jump and spike them.', steps: [UP, AIR, AIR, AIR, S('skyLaunch', 'Sky Launch (hold Jump)'), S('skyChase', 'Sky Chase (Jump)'), SPIKE] },
];

export function stepMatches(step: TrialStep, tech: TechId): boolean {
  return Array.isArray(step.tech) ? step.tech.includes(tech) : step.tech === tech;
}
