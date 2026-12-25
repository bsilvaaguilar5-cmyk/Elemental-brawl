// Phone and tablet support: only bundled into the mobile build (npm run build:mobile).
import '../styles/13-touch.css';
import type { App } from '../core/app';
import { device } from '../core/device';
import { settings } from '../core/settings';
import { touch } from '../core/touch';
import { viewport } from '../core/viewport';
import { TouchControls } from './controls';
import { AutoQuality } from './autoQuality';

/** Touch screens, or `?touch` to try the phone layout on a computer. */
export function isTouchDevice(): boolean {
  if (new URLSearchParams(location.search).has('touch')) return true;
  return navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches;
}

/** Before the App exists: fit the page to the screen and pick phone defaults. */
export function prepareTouch(): void {
  touch.enabled = true;
  document.documentElement.classList.add('touch');
  device.set('touch');
  viewport.fit();
  if (!settings.get('touchSetup')) {
    settings.set('quality', 'medium');
    settings.set('cameraMode', 'lockon');
    settings.set('touchSetup', true);
  }
}

export function startTouch(app: App): void {
  const controls = new TouchControls(app, app.ui);
  const quality = new AutoQuality(app);
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    controls.update();
    if (!app.autotest) quality.update((now - last) / 1000);
    last = now;
  };
  requestAnimationFrame(loop);

  // Switching apps or locking the phone pauses the match and the sound.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      controls.releaseAll();
      app.pause();
      settings.saveNow();
    }
    app.audio.setSuspended(document.hidden);
  });

  // Keep iOS from zooming or bouncing the page.
  for (const type of ['gesturestart', 'dblclick']) document.addEventListener(type, (e) => e.preventDefault());

  // Android: fill the screen on the first tap (iPhones ignore this; add the game to the Home Screen there).
  window.addEventListener('click', () => {
    if (window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) return;
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);
  }, { once: true });

  if (import.meta.env.PROD) {
    try {
      navigator.serviceWorker?.register('./sw.js').catch(() => undefined);
    } catch {
      /* embedded pages may not have one */
    }
  }
}
