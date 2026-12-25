// Watches the frame rate on phones and lowers the graphics quality one step at a
// time until the game runs smoothly. Stops for good once the player picks a
// quality in Settings.
import type { App } from '../core/app';
import { settings, type Quality } from '../core/settings';

const TARGET_FPS = 48;
/** Seconds of play measured before each decision, after a short settling time. */
const WINDOW = 4;
const SETTLE = 2;
const LOWER: Partial<Record<Quality, Quality>> = { ultra: 'high', high: 'medium', medium: 'low' };

export class AutoQuality {
  private t = -SETTLE;
  private frames = 0;

  constructor(private app: App) {}

  update(dt: number): void {
    // Loading hitches and a hidden page say nothing about speed.
    if (!settings.get('autoQuality') || dt > 0.4 || this.app.state === 'paused') {
      this.t = -SETTLE;
      this.frames = 0;
      return;
    }
    this.t += dt;
    if (this.t < 0) return;
    this.frames++;
    if (this.t < WINDOW) return;
    const fps = this.frames / this.t;
    this.t = -SETTLE;
    this.frames = 0;
    if (fps >= TARGET_FPS) return;
    const next = LOWER[settings.get('quality')];
    if (next) settings.set('quality', next);
    else if (settings.get('bloom')) settings.set('bloom', false);
    else return;
    this.app.applySettings();
  }
}
