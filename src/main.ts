import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/archivo/wdth-italic.css';
import './styles';
import { initPhysics } from './world/physics';
import { settings } from './core/settings';
import { App, type AutoTest } from './core/app';
import type { CharId } from './combat/types';
import type { StageId } from './world/stages';
import type { MutatorId } from './game/mutators';
import type { Difficulty } from './config/characters';

function parseAutoTest(): AutoTest | null {
  const q = new URLSearchParams(location.search);
  const mode = q.get('autotest');
  if (!mode) return null;
  return {
    mode: (mode as AutoTest['mode']) || 'ffa',
    char: (q.get('char') as CharId) || 'vesta',
    step: Number(q.get('step') || 0),
    bots: Number(q.get('bots') || 3),
    ko: Number(q.get('ko') || 3),
    difficulty: (q.get('difficulty') as Difficulty) || 'hard',
    speed: Number(q.get('speed') || 1),
    opponent: (q.get('opp') as CharId) || null,
    norender: q.get('norender') === '1',
    stage: (q.get('stage') as StageId) || undefined,
    hazards: q.get('hazards') !== '0',
    rules: mode === 'versus' ? { rule: (q.get('rule') as 'kos' | 'stock' | 'koth') || 'kos', teams: Number(q.get('teams') || 2), fighters: Number(q.get('fighters') || 6), goal: Number(q.get('goal') || 10), timeLimit: Number(q.get('time') || 0) } : undefined,
    items: (q.get('items') as 'off' | 'low' | 'normal' | 'high') || undefined,
    mutators: q.get('mut') ? (q.get('mut')!.split(',') as MutatorId[]) : undefined,
  };
}

async function boot(): Promise<void> {
  if (new URLSearchParams(location.search).has('iconsheet')) {
    await (await import('./debug/sheets')).iconSheet();
    return;
  }
  if (new URLSearchParams(location.search).has('portraits')) {
    await (await import('./debug/sheets')).portraitSheet();
    return;
  }
  if (new URLSearchParams(location.search).has('posesheet')) {
    (await import('./debug/posesheet')).poseSheet();
    return;
  }
  const loading = document.getElementById('loading');
  try {
    await Promise.all([initPhysics(), settings.load()]);
    const mobile = __MOBILE__ ? await import('./mobile') : null;
    const onTouch = mobile?.isTouchDevice() ?? false;
    if (onTouch) mobile!.prepareTouch();
    const app = new App(document.getElementById('root')!, parseAutoTest());
    // Exposed for automated tests and debugging.
    (window as unknown as { app: App; ebSettings: typeof settings }).app = app;
    (window as unknown as { ebSettings: typeof settings }).ebSettings = settings;
    app.start();
    if (onTouch) mobile!.startTouch(app);
    loading?.classList.add('done');
    setTimeout(() => loading?.remove(), 600);
  } catch (err) {
    console.error(err);
    if (loading) loading.innerHTML = `<div class="err">Failed to start: ${(err as Error).message}</div>`;
  }
}

boot();
