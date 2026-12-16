import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/archivo/wdth-italic.css';
import './style.css';
import './ui/theme.css';
import { initPhysics } from './world/physics';
import { settings } from './core/settings';
import { App, type AutoTest } from './core/app';
import { syncCustomFighters } from './characters/registry';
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

/** Debug view: every ability icon in one grid (open with ?iconsheet). */
async function iconSheet(): Promise<void> {
  const { ROSTER } = await import('./characters/registry');
  const { abilityIcon, comboIcon, comboIconIn, heavyVariantIcon } = await import('./ui/abilityIcons');
  const { forgeCombos } = await import('./characters/custom/forge');
  document.getElementById('loading')?.remove();
  const root = document.getElementById('root')!;
  root.style.cssText = 'overflow:auto;padding:16px;background:#2a1a2e;display:grid;gap:10px;';
  for (const c of ROSTER) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:12px;align-items:center;font:700 13px sans-serif;color:#fff';
    row.innerHTML = `<div style="width:120px">${c.name}</div>`;
    const slots = ['skill1', 'skill2', 'skill3', 'skill4', 'awaken', 'ultimate', 'dash', 'heavy', 'grab', 'evasive'] as const;
    const names = [...c.skills.map((s) => s.name), c.awakening.name, c.ultimate.name, 'Dash', 'Heavy', 'Grab', 'Evasive'];
    slots.forEach((sl, i) => {
      const cell = document.createElement('div');
      cell.style.cssText = 'display:flex;flex-direction:column;align-items:center;width:96px;text-align:center';
      cell.innerHTML = `<img width="80" height="80" src="${abilityIcon(c, sl)}"/><span>${names[i]}</span>`;
      row.appendChild(cell);
    });
    for (const id of ['risingKnee', 'hammerSpike'] as const) {
      const cell = document.createElement('div');
      cell.style.cssText = 'display:flex;flex-direction:column;align-items:center;width:96px;text-align:center';
      cell.innerHTML = `<img width="80" height="80" src="${heavyVariantIcon(c, id)}"/><span>${id === 'risingKnee' ? 'Rising Knee' : 'Hammer Spike'}</span>`;
      row.appendChild(cell);
    }
    for (const cb of c.combos ?? []) {
      const cell = document.createElement('div');
      cell.style.cssText = 'display:flex;flex-direction:column;align-items:center;width:96px;text-align:center;color:#ffd24a';
      cell.innerHTML = `<img width="80" height="80" src="${comboIcon(c, cb.move)}"/><span>${cb.move.name}</span>`;
      row.appendChild(cell);
    }
    root.appendChild(row);
  }
  const forge = document.createElement('div');
  forge.style.cssText = 'display:flex;gap:12px;align-items:center;font:700 13px sans-serif;color:#ffd24a';
  forge.innerHTML = '<div style="width:120px">Forge combos</div>' + forgeCombos('fire').map((cb) => `<div style="display:flex;flex-direction:column;align-items:center;width:96px;text-align:center"><img width="80" height="80" src="${comboIconIn('fire', cb.move)}"/><span>${cb.move.name}</span></div>`).join('');
  root.appendChild(forge);
}

async function boot(): Promise<void> {
  if (new URLSearchParams(location.search).has('iconsheet')) {
    await iconSheet();
    return;
  }
  if (new URLSearchParams(location.search).has('portraits')) {
    const { ROSTER } = await import('./characters/registry');
    const { portrait } = await import('./ui/portraits');
    document.getElementById('loading')?.remove();
    const root = document.getElementById('root')!;
    root.style.cssText = 'overflow:auto;padding:16px;background:linear-gradient(#5a6a8a,#2a2a3a);display:flex;flex-wrap:wrap;gap:8px;';
    for (const c of ROSTER) root.insertAdjacentHTML('beforeend', `<img style="width:180px;border:1px solid #fff3" src="${portrait(c)}"/>`);
    return;
  }
  if (new URLSearchParams(location.search).has('posesheet')) {
    (await import('./debug/posesheet')).poseSheet();
    return;
  }
  const loading = document.getElementById('loading');
  try {
    await Promise.all([initPhysics(), settings.load()]);
    syncCustomFighters(settings.get('customFighters'));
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
