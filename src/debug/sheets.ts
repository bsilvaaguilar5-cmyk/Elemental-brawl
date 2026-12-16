// Debug views opened by URL flags (?iconsheet, ?portraits). ?posesheet lives in posesheet.ts.

/** Debug view: every ability icon in one grid (open with ?iconsheet). */
export async function iconSheet(): Promise<void> {
  const { ROSTER } = await import('../characters/registry');
  const { abilityIcon, comboIcon, heavyVariantIcon } = await import('../ui/abilityIcons');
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
}

/** Debug view: every fighter's menu portrait (open with ?portraits). */
export async function portraitSheet(): Promise<void> {
  const { ROSTER } = await import('../characters/registry');
  const { portrait } = await import('../ui/portraits');
  document.getElementById('loading')?.remove();
  const root = document.getElementById('root')!;
  root.style.cssText = 'overflow:auto;padding:16px;background:linear-gradient(#5a6a8a,#2a2a3a);display:flex;flex-wrap:wrap;gap:8px;';
  for (const c of ROSTER) root.insertAdjacentHTML('beforeend', `<img style="width:180px;border:1px solid #fff3" src="${portrait(c)}"/>`);
}
