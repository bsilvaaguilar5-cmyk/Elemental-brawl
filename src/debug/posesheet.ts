// Debug view (open with ?posesheet): every attack animation at its anticipation,
// strike and follow-through keys, plus the movement clips mid-way.
import * as THREE from 'three';
import { AnimController, ATTACK_ANIMS, CLIP_DUR, type AnimInput, type AnimName, type ClipName } from '../render/anims';
import { ROSTER } from '../characters/registry';

export function poseSheet(): void {
  document.getElementById('loading')?.remove();
  const q = new URLSearchParams(location.search);
  const charId = q.get('char') ?? 'vesta';
  const def = ROSTER.find((c) => c.id === charId) ?? ROSTER[0];
  const filter = q.get('anims');
  const anims = (filter ? filter.split(',') : Object.keys(ATTACK_ANIMS)) as AnimName[];
  const clips = (q.get('clips') ?? 'dashF,dashB,dashL,airDash,doubleJump,slide,landRoll,escape,kipUp').split(',').filter(Boolean) as ClipName[];
  const cols = 4;
  const cellW = 150;
  const cellH = 170;
  const rows = anims.length + Math.ceil(clips.length / cols);
  const W = cellW * cols;
  const H = cellH * rows;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(W, H);
  renderer.setScissorTest(true);
  document.body.style.margin = '0';
  document.body.style.background = '#2a1a2e';
  const root = document.getElementById('root')!;
  root.style.cssText = 'position:relative;height:auto;overflow:visible';
  document.documentElement.style.overflow = 'auto';
  document.body.style.overflow = 'auto';
  document.body.style.height = 'auto';
  root.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x664466, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  const cam = new THREE.PerspectiveCamera(35, cellW / cellH, 0.1, 50);
  // Side-ish view so flips and kicks read clearly.
  cam.position.set(4.6, 1.6, 3.2);
  cam.lookAt(0, 1.0, 0);
  const rig = def.buildRig(false);
  scene.add(rig.root);
  const anim = new AnimController(rig);
  const label = (x: number, y: number, txt: string) => {
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;left:${x + 4}px;top:${y + 2}px;font:700 11px sans-serif;color:#fff;text-shadow:0 1px 2px #000`;
    d.textContent = txt;
    root.appendChild(d);
  };
  const base: AnimInput = { state: 'free', stunKind: 'hit', speed: 0, sprinting: false, grounded: true, vy: 0, blocking: false, hovering: false, stateTime: 0, move: null, victory: false };
  const settle = (inp: AnimInput) => {
    anim.snap({});
    for (let i = 0; i < 40; i++) anim.update(1 / 60, inp);
  };
  const draw = (cx: number, cy: number) => {
    const y = H - (cy + 1) * cellH;
    renderer.setViewport(cx * cellW, y, cellW, cellH);
    renderer.setScissor(cx * cellW, y, cellW, cellH);
    renderer.setClearColor(cx % 2 === cy % 2 ? 0x3a2a40 : 0x33253a);
    renderer.clear();
    renderer.render(scene, cam);
  };
  const su = 0.12;
  const ac = 0.1;
  const el = 0.25;
  anims.forEach((name, r) => {
    const keys: [string, AnimInput['move']][] = [
      ['antic', { anim: name, phase: 'startup', progress: 1, t: su, startup: su, active: ac, endlag: el }],
      ['strike', { anim: name, phase: 'active', progress: 0.6, t: su + ac * 0.6, startup: su, active: ac, endlag: el }],
      ['follow', { anim: name, phase: 'endlag', progress: 0.3, t: su + ac + el * 0.3, startup: su, active: ac, endlag: el }],
      ['acro mid', { anim: name, phase: 'endlag', progress: 0.05, t: su + ac * 0.5 + el * 0.1, startup: su, active: ac, endlag: el }],
    ];
    keys.forEach(([k, mv], c) => {
      settle({ ...base, state: 'move', move: mv });
      draw(c, r);
      label(c * cellW, r * cellH, `${name} · ${k}`);
    });
  });
  clips.forEach((name, i) => {
    const r = anims.length + Math.floor(i / cols);
    const c = i % cols;
    settle({ ...base, state: name === 'slide' || name.startsWith('dash') ? 'dash' : 'free', grounded: name !== 'doubleJump' && name !== 'airDash', clip: { name, t: CLIP_DUR[name] * 0.5 } });
    draw(c, r);
    label(c * cellW, r * cellH, `clip ${name}`);
  });
  document.title = 'POSESHEET_DONE';
}
