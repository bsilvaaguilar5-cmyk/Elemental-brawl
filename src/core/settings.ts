import { native } from './native';
import { DEFAULT_PROFILE, sanitizeProfile, type PlayerProfile } from './profileData';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type CameraMode = 'free' | 'lockon';

export interface Settings {
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  quality: Quality;
  /** Phones: lower the quality by itself when the game runs slowly (off once the player picks one). */
  autoQuality: boolean;
  /** The phone defaults (medium quality, lock-on camera) have been applied. */
  touchSetup: boolean;
  sensitivity: number; // 0.2..3
  invertY: boolean;
  cameraMode: CameraMode; // 'lockon' = trackpad friendly
  screenShake: number; // 0..1
  fullscreen: boolean;
  showFps: boolean;
  /** Draw strike capsules and hurtboxes (debug view). */
  showHitboxes: boolean;
  bloom: boolean;
  /** Controller vibration on hits and ultimates. */
  vibration: boolean;
  /** Right-stick camera speed (0.3..3). */
  padSensitivity: number;
  /** Radial stick deadzone (0.05..0.4). */
  padDeadzone: number;
  /** Spoken announcer callouts (system speech voice). */
  announcer: boolean;
  /** Progression: stats, XP, unlocks, equipped cosmetics. */
  profile: PlayerProfile;
}

export const DEFAULT_SETTINGS: Settings = {
  masterVolume: 0.8,
  musicVolume: 0.5,
  sfxVolume: 0.9,
  quality: 'high',
  autoQuality: true,
  touchSetup: false,
  sensitivity: 1,
  invertY: false,
  cameraMode: 'free',
  screenShake: 1,
  fullscreen: false,
  showFps: false,
  showHitboxes: false,
  bloom: true,
  vibration: true,
  padSensitivity: 1,
  padDeadzone: 0.18,
  announcer: true,
  profile: DEFAULT_PROFILE,
};

export interface QualityProfile {
  shadows: boolean;
  shadowMapSize: number;
  pixelRatioCap: number;
  maxParticles: number;
  particleScale: number; // multiplier on burst counts
  chunksPerProp: number;
  clouds: number;
  /** MSAA samples for the HDR render target used by bloom. */
  msaa: number;
  bloomStrength: number;
  /** The Ultra environment and scene pass (src/render/ultra/). */
  ultra: boolean;
}

export const QUALITY: Record<Quality, QualityProfile> = {
  low: { shadows: false, shadowMapSize: 512, pixelRatioCap: 1, maxParticles: 900, particleScale: 0.45, chunksPerProp: 5, clouds: 90, msaa: 0, bloomStrength: 0.5, ultra: false },
  medium: { shadows: true, shadowMapSize: 1024, pixelRatioCap: 1.25, maxParticles: 1800, particleScale: 0.75, chunksPerProp: 8, clouds: 160, msaa: 2, bloomStrength: 0.58, ultra: false },
  high: { shadows: true, shadowMapSize: 2048, pixelRatioCap: 1.5, maxParticles: 3200, particleScale: 1, chunksPerProp: 12, clouds: 240, msaa: 4, bloomStrength: 0.65, ultra: false },
  /** Everything: full Retina resolution, displaced terrain, foliage, mirrors, soft shadows and volumetric fog. For strong GPUs. */
  ultra: { shadows: true, shadowMapSize: 4096, pixelRatioCap: 2, maxParticles: 4200, particleScale: 1.15, chunksPerProp: 14, clouds: 300, msaa: 4, bloomStrength: 0.7, ultra: true },
};

type Listener = (s: Settings) => void;

class SettingsStore {
  data: Settings = { ...DEFAULT_SETTINGS, profile: sanitizeProfile({}) };
  private listeners: Listener[] = [];
  private saveTimer = 0;

  async load(): Promise<void> {
    const raw = await native.loadSettings();
    const merged = { ...DEFAULT_SETTINGS, ...(raw as Partial<Settings>) };
    // Sanitize anything that came from disk.
    merged.masterVolume = num(merged.masterVolume, DEFAULT_SETTINGS.masterVolume, 0, 1);
    merged.musicVolume = num(merged.musicVolume, DEFAULT_SETTINGS.musicVolume, 0, 1);
    merged.sfxVolume = num(merged.sfxVolume, DEFAULT_SETTINGS.sfxVolume, 0, 1);
    merged.sensitivity = num(merged.sensitivity, 1, 0.2, 3);
    merged.screenShake = num(merged.screenShake, 1, 0, 1);
    if (!['low', 'medium', 'high', 'ultra'].includes(merged.quality)) merged.quality = 'high';
    if (!['free', 'lockon'].includes(merged.cameraMode)) merged.cameraMode = 'free';
    merged.autoQuality = merged.autoQuality !== false;
    merged.touchSetup = !!merged.touchSetup;
    merged.invertY = !!merged.invertY;
    merged.fullscreen = !!merged.fullscreen;
    merged.showFps = !!merged.showFps;
    merged.showHitboxes = !!merged.showHitboxes;
    merged.bloom = merged.bloom !== false;
    merged.vibration = merged.vibration !== false;
    merged.announcer = merged.announcer !== false;
    merged.padSensitivity = num(merged.padSensitivity, 1, 0.3, 3);
    merged.padDeadzone = num(merged.padDeadzone, 0.18, 0.05, 0.4);
    // Saves from 4.1 and earlier carry Fighter Creator slots; drop them.
    delete (merged as Partial<Settings> & { customFighters?: unknown }).customFighters;
    merged.profile = sanitizeProfile(merged.profile);
    this.data = merged;
    this.emit();
  }

  get<K extends keyof Settings>(key: K): Settings[K] {
    return this.data[key];
  }

  set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    if (this.data[key] === value) return;
    this.data[key] = value;
    this.emit();
    this.scheduleSave();
  }

  /** Saves after an in-place change to a nested value (the player profile). */
  touch(): void {
    this.emit();
    this.scheduleSave();
  }

  get profile(): QualityProfile {
    return QUALITY[this.data.quality];
  }

  onChange(fn: Listener): void {
    this.listeners.push(fn);
  }

  private emit(): void {
    for (const l of this.listeners) l(this.data);
  }

  private scheduleSave(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => native.saveSettings(this.data), 250);
  }

  saveNow(): void {
    clearTimeout(this.saveTimer);
    native.saveSettings(this.data);
  }
}

function num(v: unknown, def: number, lo: number, hi: number): number {
  const n = typeof v === 'number' && isFinite(v) ? v : def;
  return Math.min(hi, Math.max(lo, n));
}

export const settings = new SettingsStore();
