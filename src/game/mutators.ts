// ============================================================================
// Match mutators: optional rule twists picked in Custom Match. They fold into
// one set of multipliers that fighters, hazards and the match read.
// ============================================================================

export type MutatorId = 'lowgrav' | 'turbo' | 'giants' | 'glass' | 'regen' | 'meterrush' | 'bighead' | 'frenzy';

export const MUTATORS: { id: MutatorId; name: string; desc: string }[] = [
  { id: 'lowgrav', name: 'Low Gravity', desc: 'Floaty jumps and long juggles.' },
  { id: 'turbo', name: 'Turbo', desc: 'Everyone runs faster and cooldowns recharge in half the time.' },
  { id: 'glass', name: 'Glass Cannon', desc: 'All damage is doubled.' },
  { id: 'regen', name: 'Regeneration', desc: 'Fighters heal when they avoid damage for a few seconds.' },
  { id: 'meterrush', name: 'Meter Rush', desc: 'Start with a full meter; it refills twice as fast.' },
  { id: 'giants', name: 'Giants', desc: 'Everyone is bigger and heavier.' },
  { id: 'bighead', name: 'Big Heads', desc: 'Exactly what it sounds like.' },
  { id: 'frenzy', name: 'Hazard Frenzy', desc: 'Stage hazards strike twice as often.' },
];

export class MatchMods {
  readonly ids: Set<MutatorId>;
  speed = 1;
  cooldown = 1;
  damage = 1;
  meter = 1;
  gravity = 1;
  /** HP per second once a fighter has gone untouched for `regenDelay` seconds. */
  regen = 0;
  regenDelay = 3;
  size = 1;
  weight = 1;
  head = 1;
  hazardRate = 1;
  startMeter = 0;

  constructor(ids: readonly MutatorId[] = []) {
    this.ids = new Set(ids);
    const on = (id: MutatorId) => this.ids.has(id);
    if (on('lowgrav')) this.gravity = 0.5;
    if (on('turbo')) {
      this.speed = 1.25;
      this.cooldown = 0.5;
    }
    if (on('glass')) this.damage = 2;
    if (on('regen')) this.regen = 3;
    if (on('meterrush')) {
      this.meter = 2;
      this.startMeter = 100;
    }
    if (on('giants')) {
      this.size = 1.35;
      this.weight = 1.35;
    }
    if (on('bighead')) this.head = 1.75;
    if (on('frenzy')) this.hazardRate = 2;
  }

  has(id: MutatorId): boolean {
    return this.ids.has(id);
  }
}
