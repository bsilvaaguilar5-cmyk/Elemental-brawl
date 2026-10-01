import './style.css';
import { initPhysics } from './world/physics';
import { settings } from './core/settings';
import { App, type AutoTest } from './core/app';
import type { CharId } from './combat/types';
import type { Difficulty } from './config/characters';

function parseAutoTest(): AutoTest | null {
  const q = new URLSearchParams(location.search);
  const mode = q.get('autotest');
  if (!mode) return null;
  return {
    mode: (mode as AutoTest['mode']) || 'ffa',
    char: (q.get('char') as CharId) || 'vesta',
    bots: Number(q.get('bots') || 3),
    ko: Number(q.get('ko') || 3),
    difficulty: (q.get('difficulty') as Difficulty) || 'hard',
    speed: Number(q.get('speed') || 1),
    opponent: (q.get('opp') as CharId) || null,
    norender: q.get('norender') === '1',
  };
}

async function boot(): Promise<void> {
  const loading = document.getElementById('loading');
  try {
    await Promise.all([initPhysics(), settings.load()]);
    const app = new App(document.getElementById('root')!, parseAutoTest());
    // Exposed for automated tests and debugging.
    (window as unknown as { app: App; ebSettings: typeof settings }).app = app;
    (window as unknown as { ebSettings: typeof settings }).ebSettings = settings;
    app.start();
    loading?.classList.add('done');
    setTimeout(() => loading?.remove(), 600);
  } catch (err) {
    console.error(err);
    if (loading) loading.innerHTML = `<div class="err">Failed to start: ${(err as Error).message}</div>`;
  }
}

boot();
