import * as THREE from 'three';
import { settings } from './settings';
import type { ElementId } from '../render/vfx';

export type Sfx =
  | 'hit'
  | 'hitHeavy'
  | 'swing'
  | 'swingHeavy'
  | 'block'
  | 'guardbreak'
  | 'dash'
  | 'jump'
  | 'land'
  | 'recover'
  | 'counter'
  | 'counterStance'
  | 'explosion'
  | 'bigExplosion'
  | 'fireWhoosh'
  | 'ember'
  | 'charge'
  | 'awaken'
  | 'awakenCharge'
  | 'ultimate'
  | 'reaction'
  | 'ko'
  | 'ringout'
  | 'crash'
  | 'uiClick'
  | 'uiHover'
  | 'uiBack'
  | 'countdown'
  | 'fight'
  | 'victory'
  | 'defeat'
  | 'splash'
  | 'bubble'
  | 'whip'
  | 'rock'
  | 'stomp'
  | 'zap'
  | 'thunder'
  | 'teleport'
  | 'wind'
  | 'ice'
  | 'shatter'
  | 'megaPunch'
  | 'sonicBoom'
  | 'domeHit'
  | 'shade'
  | 'vine'
  | 'bloom'
  | 'thud'
  | 'clack';

/** A stage's battle music: tempo, key, progression and instrument colour. */
export interface MusicTheme {
  bpm: number;
  /** Root note of the progression (Hz). */
  root: number;
  /** Per-bar semitone offsets (8 bars). */
  prog: number[];
  scale: number[];
  lead: OscillatorType;
  leadFilter: number;
  bass: OscillatorType;
  bassFilter: number;
  /** Hi-hat every N steps. */
  hats: 1 | 2;
  /** Sustained pad chord at the start of each bar. */
  pads?: boolean;
  /** High chime notes on off-beats. */
  bells?: boolean;
  /** Low tom fill at the end of each bar. */
  toms?: boolean;
}

export const MUSIC_THEMES: Record<string, MusicTheme> = {
  plaza: { bpm: 132, root: 110, prog: [0, -4, 3, -2, 0, -4, 5, 7], scale: [0, 3, 7, 10, 12, 15, 19], lead: 'square', leadFilter: 2500, bass: 'sawtooth', bassFilter: 700, hats: 2 },
  caldera: { bpm: 140, root: 73.42, prog: [0, 1, 0, -2, 0, 1, 3, 1], scale: [0, 1, 5, 7, 8, 12, 13], lead: 'sawtooth', leadFilter: 1700, bass: 'square', bassFilter: 480, hats: 2, toms: true },
  frostfall: { bpm: 118, root: 82.41, prog: [0, -4, -2, -7, 0, -4, -5, -2], scale: [0, 2, 3, 7, 10, 12, 14], lead: 'triangle', leadFilter: 3200, bass: 'triangle', bassFilter: 600, hats: 2, pads: true, bells: true },
  stormspire: { bpm: 150, root: 69.3, prog: [0, -1, -4, -2, 0, -1, -5, -4], scale: [0, 3, 5, 7, 10, 12, 15], lead: 'square', leadFilter: 3000, bass: 'sawtooth', bassFilter: 900, hats: 1 },
  verdant: { bpm: 124, root: 98, prog: [0, 5, -3, 2, 0, 5, 7, 2], scale: [0, 2, 4, 7, 9, 12, 14], lead: 'triangle', leadFilter: 2800, bass: 'sine', bassFilter: 500, hats: 2, bells: true },
  throne: { bpm: 136, root: 61.74, prog: [0, -4, -2, -5, 0, -4, 1, -1], scale: [0, 2, 3, 7, 8, 11, 12], lead: 'sawtooth', leadFilter: 1400, bass: 'square', bassFilter: 420, hats: 2, pads: true, toms: true },
};

export interface PlayOpts {
  pos?: THREE.Vector3;
  vol?: number;
  element?: ElementId | 'none';
  pitch?: number;
}

const _v = new THREE.Vector3();

export class Audio {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private comp!: DynamicsCompressorNode;
  private noise!: AudioBuffer;
  private voices = 0;
  listener: THREE.Camera | null = null;
  private musicMode: 'none' | 'menu' | 'battle' = 'none';
  private musicTimer = 0;
  private nextNoteTime = 0;
  private step = 0;
  private bar = 0;

  /** Must be called from a user gesture. */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.comp = this.ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.ratio.value = 4;
      this.master = this.ctx.createGain();
      this.sfx = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.sfx.connect(this.comp);
      this.music.connect(this.comp);
      this.comp.connect(this.master);
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyVolumes();
      settings.onChange(() => this.applyVolumes());
      if (this.musicMode !== 'none') this.startScheduler();
    }
    // 'interrupted' is what iOS reports after a call or a trip to another app.
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => undefined);
  }

  /** Silence everything while the game is in the background (phones). */
  setSuspended(on: boolean): void {
    if (on) this.ctx?.suspend().catch(() => undefined);
    else this.ctx?.resume().catch(() => undefined);
  }

  applyVolumes(): void {
    if (!this.ctx) return;
    const s = settings.data;
    this.master.gain.value = s.masterVolume;
    this.sfx.gain.value = s.sfxVolume * 0.9;
    this.music.gain.value = s.musicVolume * 0.32;
  }

  // ------------------------------------------------------------------------
  private env(g: GainNode, t: number, a: number, peak: number, d: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  private out(vol: number, pan: number): AudioNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = vol;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    g.connect(p);
    p.connect(this.sfx);
    return g;
  }

  private tone(dest: AudioNode, type: OscillatorType, f0: number, f1: number, t: number, a: number, d: number, peak: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + d);
    const g = ctx.createGain();
    this.env(g, t, a, peak, d);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + a + d + 0.05);
    this.voices++;
    o.onended = () => this.voices--;
  }

  private noiseBurst(dest: AudioNode, t: number, a: number, d: number, peak: number, filter: BiquadFilterType, f0: number, f1: number, q = 1): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const bf = ctx.createBiquadFilter();
    bf.type = filter;
    bf.Q.value = q;
    bf.frequency.setValueAtTime(f0, t);
    bf.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + a + d);
    const g = ctx.createGain();
    this.env(g, t, a, peak, d);
    s.connect(bf);
    bf.connect(g);
    g.connect(dest);
    s.start(t, Math.random() * 0.5);
    s.stop(t + a + d + 0.05);
    this.voices++;
    s.onended = () => this.voices--;
  }

  play(name: Sfx, o: PlayOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.voices > 48 && !name.startsWith('ui')) return;
    let vol = o.vol ?? 1;
    let pan = 0;
    if (o.pos && this.listener) {
      const cam = this.listener;
      _v.copy(o.pos).applyMatrix4(cam.matrixWorldInverse);
      const dist = _v.length();
      vol *= Math.max(0.12, 1 - dist / 55);
      pan = Math.max(-0.8, Math.min(0.8, _v.x / Math.max(4, dist)));
    }
    const out = this.out(vol, pan);
    const t = ctx.currentTime + 0.005;
    const p = o.pitch ?? 1;
    const r = () => 0.9 + Math.random() * 0.2;
    switch (name) {
      case 'hit':
        this.tone(out, 'sine', 180 * r() * p, 60, t, 0.002, 0.12, 0.7);
        this.noiseBurst(out, t, 0.002, 0.08, 0.6, 'bandpass', 2500, 800, 0.8);
        break;
      case 'hitHeavy':
        this.tone(out, 'sine', 120 * r() * p, 35, t, 0.002, 0.3, 1);
        this.tone(out, 'square', 90 * r(), 40, t, 0.002, 0.12, 0.25);
        this.noiseBurst(out, t, 0.002, 0.22, 0.8, 'lowpass', 3500, 300, 0.7);
        break;
      case 'swing':
        this.noiseBurst(out, t, 0.02, 0.1, 0.25, 'bandpass', 900 * r(), 2600, 2);
        break;
      case 'swingHeavy':
        this.noiseBurst(out, t, 0.04, 0.16, 0.4, 'bandpass', 500 * r(), 1800, 1.5);
        break;
      case 'block':
        this.tone(out, 'triangle', 900 * r(), 500, t, 0.002, 0.12, 0.35);
        this.noiseBurst(out, t, 0.002, 0.06, 0.4, 'highpass', 3000, 2000, 0.7);
        break;
      case 'guardbreak':
        this.tone(out, 'sawtooth', 400, 80, t, 0.002, 0.35, 0.4);
        this.noiseBurst(out, t, 0.002, 0.3, 0.7, 'bandpass', 2000, 400, 1);
        break;
      case 'dash':
        this.noiseBurst(out, t, 0.01, 0.18, 0.4, 'bandpass', 600, 3000, 1.2);
        break;
      case 'jump':
        this.noiseBurst(out, t, 0.005, 0.08, 0.18, 'bandpass', 800, 1500, 1);
        break;
      case 'land':
        this.tone(out, 'sine', 110, 50, t, 0.002, 0.12, 0.5);
        this.noiseBurst(out, t, 0.002, 0.1, 0.3, 'lowpass', 1200, 200, 0.7);
        break;
      case 'recover':
        this.tone(out, 'triangle', 300, 1200, t, 0.01, 0.18, 0.35);
        this.noiseBurst(out, t, 0.01, 0.15, 0.3, 'bandpass', 800, 3000, 1);
        break;
      case 'counterStance':
        this.tone(out, 'sine', 660, 880, t, 0.01, 0.15, 0.2);
        break;
      case 'counter':
        this.tone(out, 'square', 1320, 660, t, 0.002, 0.25, 0.25);
        this.tone(out, 'sine', 220, 55, t, 0.002, 0.4, 0.9);
        this.noiseBurst(out, t, 0.002, 0.3, 0.6, 'bandpass', 4000, 600, 1);
        break;
      case 'explosion':
        this.tone(out, 'sine', 90, 30, t, 0.003, 0.45, 1);
        this.noiseBurst(out, t, 0.003, 0.5, 0.9, 'lowpass', 2500, 120, 0.8);
        break;
      case 'bigExplosion':
        this.tone(out, 'sine', 70, 22, t, 0.005, 0.9, 1.2);
        this.noiseBurst(out, t, 0.005, 1.0, 1.1, 'lowpass', 3000, 80, 0.8);
        this.noiseBurst(out, t + 0.05, 0.01, 0.6, 0.5, 'bandpass', 900, 200, 1);
        break;
      case 'fireWhoosh':
        this.noiseBurst(out, t, 0.04, 0.3, 0.5, 'bandpass', 400, 1800, 0.9);
        this.noiseBurst(out, t, 0.02, 0.25, 0.2, 'highpass', 3000, 5000, 0.5);
        break;
      case 'ember':
        this.tone(out, 'triangle', 1200 * r(), 700, t, 0.002, 0.06, 0.12);
        break;
      case 'charge':
        this.noiseBurst(out, t, 0.15, 0.12, 0.3, 'bandpass', 300, 2000, 2);
        break;
      case 'awakenCharge':
        this.tone(out, 'sawtooth', 80, 320, t, 0.3, 0.1, 0.2);
        this.noiseBurst(out, t, 0.3, 0.1, 0.4, 'bandpass', 200, 3000, 2);
        break;
      case 'awaken':
        this.tone(out, 'sawtooth', 110, 55, t, 0.005, 0.9, 0.35);
        this.tone(out, 'sine', 55, 30, t, 0.005, 1.2, 1);
        this.tone(out, 'triangle', 440, 880, t, 0.01, 0.6, 0.25);
        this.noiseBurst(out, t, 0.005, 1.0, 0.9, 'lowpass', 4000, 150, 0.8);
        break;
      case 'ultimate':
        this.tone(out, 'sawtooth', 220, 440, t, 0.05, 0.5, 0.25);
        this.tone(out, 'sawtooth', 330, 660, t, 0.05, 0.5, 0.2);
        this.noiseBurst(out, t, 0.3, 0.3, 0.4, 'bandpass', 300, 3000, 2);
        break;
      case 'reaction':
        this.tone(out, 'square', 880, 1760, t, 0.005, 0.18, 0.18);
        this.tone(out, 'square', 1320, 2640, t + 0.06, 0.005, 0.2, 0.15);
        this.tone(out, 'sine', 160, 60, t, 0.005, 0.3, 0.6);
        break;
      case 'ko':
        this.tone(out, 'sine', 160, 30, t, 0.005, 0.8, 1.1);
        this.tone(out, 'square', 440, 110, t, 0.005, 0.5, 0.2);
        this.noiseBurst(out, t, 0.005, 0.6, 0.9, 'lowpass', 5000, 100, 0.7);
        break;
      case 'ringout':
        this.tone(out, 'triangle', 900, 120, t, 0.01, 0.9, 0.35);
        this.noiseBurst(out, t, 0.05, 0.6, 0.4, 'bandpass', 2000, 300, 1);
        break;
      case 'thud':
        // Body slamming into something: deep sub thump + dull noise, pitch from force.
        this.tone(out, 'sine', 95 * p * r(), 38, t, 0.002, 0.22, 0.85);
        this.noiseBurst(out, t, 0.002, 0.16, 0.55, 'lowpass', 900 * p, 160, 0.7);
        break;
      case 'clack':
        // Debris knocking about: short woody/stony click.
        this.tone(out, 'triangle', 520 * p * r(), 260, t, 0.001, 0.05, 0.3);
        this.noiseBurst(out, t, 0.001, 0.05, 0.3, 'bandpass', 2400 * p, 900, 1.6);
        break;
      case 'crash':
        this.tone(out, 'sine', 140 * r(), 50, t, 0.002, 0.2, 0.6);
        this.noiseBurst(out, t, 0.002, 0.35, 0.8, 'bandpass', 1400, 300, 0.6);
        this.noiseBurst(out, t + 0.04, 0.002, 0.2, 0.35, 'highpass', 3000, 1500, 0.5);
        break;
      case 'uiClick':
        this.tone(out, 'triangle', 900, 1300, t, 0.002, 0.07, 0.3);
        break;
      case 'uiHover':
        this.tone(out, 'sine', 1300, 1500, t, 0.002, 0.04, 0.1);
        break;
      case 'uiBack':
        this.tone(out, 'triangle', 700, 400, t, 0.002, 0.08, 0.3);
        break;
      case 'countdown':
        this.tone(out, 'square', 660, 660, t, 0.005, 0.18, 0.2);
        break;
      case 'fight':
        this.tone(out, 'square', 880, 880, t, 0.005, 0.35, 0.25);
        this.tone(out, 'square', 1320, 1320, t, 0.005, 0.35, 0.18);
        this.noiseBurst(out, t, 0.005, 0.3, 0.4, 'lowpass', 3000, 300, 0.8);
        break;
      case 'victory':
        [523, 659, 784, 1046].forEach((f, i) => this.tone(out, 'square', f, f, t + i * 0.12, 0.005, 0.3, 0.18));
        break;
      case 'defeat':
        [392, 330, 262, 196].forEach((f, i) => this.tone(out, 'triangle', f, f * 0.98, t + i * 0.16, 0.005, 0.35, 0.25));
        break;
      case 'splash':
        this.tone(out, 'sine', 600 * r(), 150, t, 0.003, 0.15, 0.4);
        this.noiseBurst(out, t, 0.005, 0.3, 0.6, 'bandpass', 1500, 500, 0.8);
        break;
      case 'bubble':
        this.tone(out, 'sine', 300 * r(), 900, t, 0.005, 0.12, 0.4);
        this.tone(out, 'sine', 500 * r(), 1200, t + 0.06, 0.005, 0.1, 0.3);
        break;
      case 'whip':
        this.noiseBurst(out, t, 0.03, 0.08, 0.4, 'bandpass', 1200, 5000, 3);
        this.tone(out, 'sine', 1500, 3000, t + 0.08, 0.002, 0.05, 0.3);
        break;
      case 'rock':
        this.tone(out, 'sine', 80 * r(), 35, t, 0.003, 0.3, 0.9);
        this.noiseBurst(out, t, 0.003, 0.3, 0.6, 'lowpass', 900, 100, 0.8);
        break;
      case 'stomp':
        this.tone(out, 'sine', 60, 25, t, 0.003, 0.5, 1.2);
        this.noiseBurst(out, t, 0.003, 0.45, 0.8, 'lowpass', 700, 60, 0.8);
        break;
      case 'zap':
        this.tone(out, 'square', 2000 * r(), 300, t, 0.001, 0.08, 0.2);
        this.noiseBurst(out, t, 0.001, 0.06, 0.4, 'highpass', 4000, 2000, 0.6);
        break;
      case 'thunder':
        this.tone(out, 'sawtooth', 1200, 60, t, 0.002, 0.25, 0.3);
        this.noiseBurst(out, t, 0.002, 0.7, 1, 'lowpass', 6000, 100, 0.6);
        break;
      case 'teleport':
        this.tone(out, 'square', 400, 2400, t, 0.002, 0.1, 0.18);
        this.noiseBurst(out, t, 0.002, 0.1, 0.3, 'highpass', 3000, 6000, 0.6);
        break;
      case 'wind':
        this.noiseBurst(out, t, 0.08, 0.35, 0.45, 'bandpass', 500, 1600, 2.5);
        break;
      case 'ice':
        this.tone(out, 'sine', 2200 * r(), 1800, t, 0.002, 0.25, 0.25);
        this.tone(out, 'triangle', 3300 * r(), 3000, t + 0.03, 0.002, 0.2, 0.15);
        this.noiseBurst(out, t, 0.002, 0.08, 0.3, 'highpass', 5000, 4000, 0.6);
        break;
      case 'megaPunch':
        // Deep body-blow boom + bright crack + rumble tail.
        this.tone(out, 'sine', 95 * r() * p, 26, t, 0.002, 0.6, 1.5);
        this.tone(out, 'square', 180, 45, t, 0.001, 0.16, 0.4);
        this.noiseBurst(out, t, 0.001, 0.4, 1.1, 'lowpass', 7000, 140, 0.6);
        this.noiseBurst(out, t + 0.01, 0.001, 0.09, 0.7, 'highpass', 5000, 3000, 0.7);
        this.noiseBurst(out, t + 0.05, 0.03, 0.6, 0.35, 'lowpass', 400, 60, 0.8);
        break;
      case 'sonicBoom':
        this.noiseBurst(out, t, 0.02, 0.45, 0.8, 'bandpass', 300, 2600, 1.4);
        this.tone(out, 'sine', 70, 35, t, 0.01, 0.4, 0.8);
        break;
      case 'domeHit':
        // Energy-shield thrum: bright ping over a low hum with a crackle.
        this.tone(out, 'sine', 620 * r() * p, 240, t, 0.002, 0.35, 0.45);
        this.tone(out, 'triangle', 1240 * r() * p, 900, t, 0.002, 0.18, 0.18);
        this.tone(out, 'sine', 110, 70, t, 0.01, 0.45, 0.5);
        this.noiseBurst(out, t, 0.002, 0.18, 0.35, 'bandpass', 3200, 1200, 1.2);
        break;
      case 'shade':
        // Inhaled whoosh dropping into a low growl.
        this.noiseBurst(out, t, 0.06, 0.3, 0.55, 'bandpass', 2400, 300, 1.6);
        this.tone(out, 'sawtooth', 240 * r() * p, 70, t + 0.03, 0.01, 0.3, 0.18);
        this.tone(out, 'sine', 90, 45, t + 0.05, 0.02, 0.35, 0.4);
        break;
      case 'vine':
        // Creaking wood and rustling leaves.
        this.tone(out, 'sawtooth', 110 * r() * p, 150, t, 0.01, 0.22, 0.16);
        this.noiseBurst(out, t, 0.02, 0.28, 0.5, 'bandpass', 900, 2600, 2);
        this.tone(out, 'sine', 70, 40, t, 0.004, 0.25, 0.55);
        break;
      case 'bloom':
        [784, 988, 1175, 1568].forEach((f, i) => this.tone(out, 'sine', f * r() * p, f * 1.01, t + i * 0.05, 0.004, 0.35, 0.14));
        this.noiseBurst(out, t, 0.05, 0.4, 0.15, 'highpass', 5000, 7000, 0.5);
        break;
      case 'shatter':
        for (let i = 0; i < 4; i++) this.tone(out, 'triangle', 1800 + Math.random() * 2400, 1500, t + i * 0.03, 0.001, 0.12, 0.15);
        this.noiseBurst(out, t, 0.002, 0.25, 0.6, 'highpass', 3000, 1500, 0.5);
        break;
    }
    // Element "flavour" layered onto generic hits
    if ((name === 'hit' || name === 'hitHeavy') && o.element && o.element !== 'none') {
      const k = name === 'hitHeavy' ? 1 : 0.6;
      switch (o.element) {
        case 'plasma':
          this.tone(out, 'sawtooth', 900, 1800, t, 0.002, 0.08, 0.14 * k);
          this.tone(out, 'sine', 220, 110, t, 0.002, 0.1, 0.25 * k);
          break;
        case 'sound':
          this.tone(out, 'sine', 660, 640, t, 0.002, 0.22, 0.22 * k);
          this.tone(out, 'sine', 990, 960, t, 0.002, 0.18, 0.14 * k);
          break;
        case 'crystal':
          [2093, 2637, 3136].forEach((f, i) => this.tone(out, 'triangle', f, f * 0.98, t + i * 0.015, 0.001, 0.16, 0.12 * k));
          break;
        case 'void':
          this.tone(out, 'sine', 90, 30, t, 0.004, 0.3, 0.55 * k);
          this.noiseBurst(out, t, 0.02, 0.2, 0.25 * k, 'lowpass', 600, 120, 1);
          break;
        case 'prism':
          [1046, 1318, 1568, 2093].forEach((f, i) => this.tone(out, 'sine', f, f, t + i * 0.02, 0.002, 0.14, 0.1 * k));
          break;
        case 'metal':
          // Anvil clang: inharmonic partials over a short thud.
          [740, 1180, 1710].forEach((f, i) => this.tone(out, 'triangle', f, f * 0.97, t + i * 0.004, 0.001, 0.22 - i * 0.04, 0.16 * k));
          this.tone(out, 'sine', 120, 70, t, 0.002, 0.1, 0.3 * k);
          break;
        case 'ink':
          // Wet brush swish.
          this.noiseBurst(out, t, 0.01, 0.16, 0.3 * k, 'bandpass', 900, 420, 0.9);
          this.tone(out, 'sine', 300, 140, t, 0.004, 0.12, 0.18 * k);
          break;
        case 'fire':
          this.noiseBurst(out, t, 0.005, 0.2, 0.35 * k, 'bandpass', 1800, 900, 0.7);
          break;
        case 'water':
          this.tone(out, 'sine', 500, 160, t, 0.003, 0.12, 0.35 * k);
          break;
        case 'earth':
          this.tone(out, 'sine', 70, 35, t, 0.003, 0.25, 0.6 * k);
          break;
        case 'lightning':
          this.tone(out, 'square', 1800, 250, t, 0.001, 0.07, 0.18 * k);
          break;
        case 'wind':
          this.noiseBurst(out, t, 0.01, 0.15, 0.3 * k, 'bandpass', 2500, 900, 2);
          break;
        case 'frost':
          this.tone(out, 'triangle', 2600, 2000, t, 0.001, 0.15, 0.18 * k);
          break;
        case 'shadow':
          this.noiseBurst(out, t, 0.01, 0.18, 0.35 * k, 'lowpass', 1400, 200, 1);
          this.tone(out, 'sawtooth', 160, 60, t, 0.002, 0.12, 0.12 * k);
          break;
        case 'nature':
          this.noiseBurst(out, t, 0.005, 0.12, 0.3 * k, 'bandpass', 1100, 2600, 2.5);
          this.tone(out, 'triangle', 220, 140, t, 0.002, 0.1, 0.2 * k);
          break;
        case 'force':
          this.tone(out, 'sine', 60, 28, t, 0.002, 0.35, 0.9 * k);
          break;
      }
    }
  }

  // ------------------------------------------------------------------------
  // Procedural music
  // ------------------------------------------------------------------------
  private theme: MusicTheme = MUSIC_THEMES.plaza;

  /** Battle music for a stage (takes effect from the next step). */
  setMusicTheme(stage: string): void {
    this.theme = MUSIC_THEMES[stage] ?? MUSIC_THEMES.plaza;
  }

  setMusic(mode: 'none' | 'menu' | 'battle'): void {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.step = 0;
    this.bar = 0;
    if (this.ctx) this.startScheduler();
  }

  private startScheduler(): void {
    window.clearInterval(this.musicTimer);
    if (!this.ctx || this.musicMode === 'none') return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.schedule(), 30);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || this.musicMode === 'none') return;
    const battle = this.musicMode === 'battle';
    const bpm = battle ? this.theme.bpm : 92;
    const stepDur = 60 / bpm / 4;
    while (this.nextNoteTime < ctx.currentTime + 0.15) {
      this.musicStep(this.step, this.nextNoteTime, battle);
      this.nextNoteTime += stepDur;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar = (this.bar + 1) % 8;
    }
  }

  private mnote(type: OscillatorType, freq: number, t: number, dur: number, vol: number, filterHz?: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (filterHz) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = filterHz;
      o.connect(f);
      f.connect(g);
    } else o.connect(g);
    g.connect(this.music);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private mnoise(t: number, dur: number, vol: number, type: BiquadFilterType, hz: number): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.music);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  private musicStep(step: number, t: number, battle: boolean): void {
    // A minor progression: Am - F - C - G (as semitone offsets from A2)
    const th = battle ? this.theme : MUSIC_THEMES.plaza;
    const prog = th.prog;
    const root = th.root * Math.pow(2, prog[this.bar] / 12);
    const scale = th.scale;
    if (battle) {
      if (th.pads && step === 0) for (const n of [0, scale[2], 12]) this.mnote('triangle', root * 2 * Math.pow(2, n / 12), t, 1.6, 0.035, 1400);
      if (th.bells && step % 4 === 3) this.mnote('sine', root * 8 * Math.pow(2, scale[(step + this.bar) % scale.length] / 12), t, 0.35, 0.03);
      if (th.toms && step >= 13 && this.bar % 2 === 1) {
        const ctx = this.ctx!;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.setValueAtTime(180 - (step - 13) * 30, t);
        o.frequency.exponentialRampToValueAtTime(60, t + 0.15);
        g.gain.setValueAtTime(0.45, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(g);
        g.connect(this.music);
        o.start(t);
        o.stop(t + 0.2);
      }
      if (step % 4 === 0) {
        // kick
        const ctx = this.ctx!;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.setValueAtTime(140, t);
        o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
        g.gain.setValueAtTime(0.9, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        o.connect(g);
        g.connect(this.music);
        o.start(t);
        o.stop(t + 0.2);
      }
      if (step === 4 || step === 12) this.mnoise(t, 0.16, 0.5, 'bandpass', 1800);
      if (step % th.hats === 0) this.mnoise(t, 0.04, th.hats === 1 ? 0.12 : 0.18, 'highpass', 7000);
      // Driving bass on eighths
      if (step % 2 === 0) this.mnote(th.bass, root * (step % 8 === 6 ? 1.5 : 1), t, 0.16, th.bass === 'sine' || th.bass === 'triangle' ? 0.32 : 0.22, th.bassFilter);
      // Arp lead
      if (this.bar % 2 === 1 || step % 2 === 0) {
        const n = scale[(step * 3 + this.bar) % scale.length];
        if (step % 3 !== 2) this.mnote(th.lead, root * 4 * Math.pow(2, n / 12), t, th.lead === 'triangle' ? 0.16 : 0.1, th.lead === 'triangle' ? 0.08 : 0.05, th.leadFilter);
      }
    } else {
      if (step === 0) {
        for (const n of [0, 7, 12, 15]) this.mnote('triangle', root * 2 * Math.pow(2, n / 12), t, 2.4, 0.06, 1200);
        this.mnote('sine', root, t, 2.4, 0.18);
      }
      if (step % 4 === 2) {
        const n = scale[(step + this.bar * 2) % scale.length];
        this.mnote('sine', root * 4 * Math.pow(2, n / 12), t, 0.5, 0.06);
      }
      if (step === 8) this.mnoise(t, 0.3, 0.05, 'bandpass', 4000);
    }
  }
}
