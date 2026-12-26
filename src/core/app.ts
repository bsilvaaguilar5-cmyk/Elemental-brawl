import * as THREE from 'three';
import { settings } from './settings';
import { input } from './input';
import { device } from './device';
import { touch } from './touch';
import { viewport } from './viewport';
import { kbmSource } from './sources';
import { native } from './native';
import { Audio } from './audio';
import { Hud } from '../ui/hud';
import { Menus } from '../ui/menus';
import { Match, type MatchConfig, type MatchResult, type VersusRules } from '../game/match';
import type { ItemFreq } from '../game/items';
import type { MutatorId } from '../game/mutators';
import { PostFX } from '../render/post';
import { ResolutionGovernor } from '../render/ultra/governor';
import { installSoftShadows } from '../render/ultra/softShadows';
import type { CharId } from '../combat/types';
import type { Difficulty } from '../config/characters';
import type { StageId } from '../world/stages';
import { newArcadeRun, arcadeRank, type ArcadeRun } from '../game/arcade';
import { progress, type Reward } from '../game/progress';
import { PhotoMode } from '../game/photo';

export interface AutoTest {
  mode: 'ffa' | 'duel' | 'training' | 'couch' | 'arcade' | 'survival' | 'versus';
  rules?: VersusRules;
  items?: ItemFreq;
  mutators?: MutatorId[];
  char: CharId;
  /** Arcade: start at this fight (0-based). */
  step: number;
  bots: number;
  ko: number;
  difficulty: Difficulty;
  speed: number;
  opponent: CharId | null;
  norender: boolean;
  stage?: StageId;
  hazards: boolean;
}

type AppState = 'menu' | 'match' | 'paused' | 'results';

export class App {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly ui: HTMLDivElement;
  readonly hud: Hud;
  readonly audio = new Audio();
  readonly menus: Menus;
  match: Match | null = null;
  state: AppState = 'menu';
  private lastCfg: MatchConfig | null = null;
  private last = performance.now();
  private overlay: HTMLDivElement;
  readonly autotest: AutoTest | null;
  frames = 0;
  private post: PostFX | null = null;
  private postKind = '';
  private readonly governor = new ResolutionGovernor();
  private lastQuality = '';
  /** Number of side-by-side views being drawn (2 in couch split-screen). */
  private viewCount = 1;

  constructor(root: HTMLElement, autotest: AutoTest | null) {
    this.autotest = autotest;
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'game';
    root.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    installSoftShadows();
    this.ui = document.createElement('div');
    this.ui.id = 'ui';
    root.appendChild(this.ui);
    this.hud = new Hud(this.ui);
    this.menus = new Menus(this, this.ui);
    this.overlay = document.createElement('div');
    this.overlay.className = 'click-overlay hidden';
    this.overlay.innerHTML = '<div><b>CLICK TO PLAY</b><span>Mouse will be captured · Esc to pause</span></div>';
    this.overlay.addEventListener('click', () => {
      this.audio.unlock();
      input.requestLock();
    });
    this.ui.appendChild(this.overlay);
    input.attach(this.canvas);
    this.applySettings();
    viewport.onChange(() => this.resize());
    this.resize();

    input.onLockChange((locked) => {
      if (this.autotest || this.couch) return;
      if (!locked && this.state === 'match' && this.match && !this.match.over) this.pause();
      this.updateOverlay();
    });
    input.onKey((code) => {
      if (code === 'Escape') this.onEscape();
      if (code === 'F11' && !native.isElectron) {
        const v = !settings.get('fullscreen');
        settings.set('fullscreen', v);
        native.setFullscreen(v);
      }
      if (this.state === 'match' && this.match && !this.match.paused) this.match.mode.onKey?.(code);
    });
    native.onFullscreenChange((v) => settings.set('fullscreen', v));
    device.onChange(() => this.updateOverlay());
    window.addEventListener('pointerdown', () => this.audio.unlock(), { capture: true });
    window.addEventListener('keydown', () => this.audio.unlock(), { capture: true });
    // Phones only allow sound once a tap has ended.
    window.addEventListener('touchend', () => this.audio.unlock(), { capture: true });
  }

  /** Couch split-screen match in progress (no mouse capture). */
  get couch(): boolean {
    return this.match?.cfg.mode === 'couch';
  }

  get aspect(): number {
    return viewport.width / Math.max(1, viewport.height);
  }

  start(): void {
    if (this.autotest) {
      const a = this.autotest;
      if (a.mode === 'arcade') {
        this.startArcade(a.char, a.difficulty, a.step);
      } else this.startMatch({ mode: a.mode, playerChar: a.char, botCount: a.bots, difficulty: a.difficulty, koTarget: a.ko, opponentChar: a.opponent ?? undefined, inputs: a.mode === 'couch' ? ['kbLeft', 'kbRight'] : undefined, stage: a.stage, hazards: a.hazards, rules: a.rules, items: a.items, mutators: a.mutators });
    } else {
      this.startAttract();
      this.menus.show('title');
      this.audio.setMusic('menu');
    }
    const loop = () => {
      requestAnimationFrame(loop);
      const now = performance.now();
      const ms = now - this.last;
      let dt = Math.min(0.1, ms / 1000);
      this.last = now;
      if (this.autotest) dt *= this.autotest.speed;
      this.frame(dt);
      if (settings.profile.ultra && !this.autotest && this.match && this.governor.frame(ms)) this.applyPixelRatio();
    };
    requestAnimationFrame(loop);
  }

  private frame(dt: number): void {
    device.poll();
    // The solo pad is polled every frame (menus too) so a press that starts a
    // match is never replayed as a jump.
    kbmSource.poll();
    if (this.menus.current) this.menus.update(dt);
    const m = this.match;
    if (!m) return;
    this.frames++;
    // Options pauses / resumes a single-player match.
    if (!m.locals.length && kbmSource.pausePressed()) {
      if (this.state === 'match') this.pause();
      else if (this.state === 'paused' && this.menus.current === 'pause') this.resume();
    }
    // Couch inputs: poll pads, Start toggles pause.
    for (const L of m.locals) {
      L.source.poll();
      if (L.source.pausePressed()) {
        if (this.state === 'match') this.pause();
        else if (this.state === 'paused') this.resume();
      }
    }
    if (this.state === 'match' || this.state === 'menu' || this.state === 'results') {
      // Sub-step large frames for stable physics.
      const steps = dt > 1 / 30 ? Math.ceil(dt / (1 / 30)) : 1;
      for (let i = 0; i < steps; i++) m.update(dt / steps);
    }
    this.audio.listener = m.camRig.camera;
    m.render(dt, this.renderer, !this.autotest?.norender);
  }

  private startAttract(): void {
    this.disposeMatch();
    this.setViewCount(1);
    this.match = new Match(this, { mode: 'attract', playerChar: null, botCount: 6, difficulty: 'medium', koTarget: 999 });
    this.hud.show(false);
    input.gameplay = false;
  }

  private disposeMatch(): void {
    if (this.match) {
      this.match.dispose();
      this.match = null;
    }
  }

  /** The Arcade run in progress (null outside Arcade). */
  arcade: ArcadeRun | null = null;

  startArcade(char: CharId, base: Difficulty, step = 0): void {
    this.arcade = newArcadeRun(char, base);
    this.arcade.step = Math.min(step, this.arcade.fights.length - 1);
    this.startMatch(this.arcadeConfig());
  }

  private arcadeConfig(): MatchConfig {
    const run = this.arcade!;
    const F = run.fights[run.step];
    return { mode: 'arcade', playerChar: run.char, botCount: F.foes.length, difficulty: F.difficulty, koTarget: 1, stage: F.stage, hazards: true, arcade: F, arcadeBase: run.base, skin: progress.skinFor(run.char) };
  }

  /** Guided tutorial on Sky Plaza with a practice dummy. */
  startTutorial(char: CharId): void {
    this.startMatch({ mode: 'tutorial', playerChar: char, botCount: 0, difficulty: 'easy', koTarget: 1, stage: 'plaza', hazards: false, skin: progress.skinFor(char) });
  }

  /** Arcade: on to the next rung of the ladder. */
  nextArcade(): void {
    if (!this.arcade) return;
    this.arcade.step = Math.min(this.arcade.step + 1, this.arcade.fights.length - 1);
    this.startMatch(this.arcadeConfig());
  }

  /** Arcade: retry the fight that was just lost (costs rank). */
  continueArcade(): void {
    if (!this.arcade) return;
    this.arcade.continues++;
    this.startMatch(this.arcadeConfig());
  }

  startMatch(cfg: MatchConfig): void {
    this.governor.settle();
    if (cfg.mode !== 'arcade') this.arcade = null;
    this.lastCfg = cfg;
    this.disposeMatch();
    this.menus.hideAll();
    this.setViewCount(cfg.mode === 'couch' ? 2 : 1);
    this.match = new Match(this, cfg);
    this.state = 'match';
    this.hud.show(true);
    input.gameplay = true;
    input.releaseAll();
    if (!this.autotest && !this.couch && !touch.enabled) input.requestLock();
    this.audio.setMusic('battle');
    this.updateOverlay();
  }

  restart(): void {
    if (this.arcade) this.continueArcade();
    else if (this.lastCfg) this.startMatch(this.lastCfg);
  }

  pause(): void {
    if (this.state !== 'match' || !this.match) return;
    this.state = 'paused';
    this.match.paused = true;
    input.gameplay = false;
    input.exitLock();
    this.hud.show(false);
    this.menus.show('pause');
    this.updateOverlay();
  }

  /** Pause-menu photo mode: free camera over the frozen match. */
  enterPhoto(): void {
    const m = this.match;
    if (!m || this.state !== 'paused' || m.photo || m.locals.length > 1) return;
    this.menus.hideAll();
    this.hud.show(false);
    m.photo = new PhotoMode(this, m);
    m.photo.onExit = () => this.exitPhoto();
  }

  exitPhoto(): void {
    const m = this.match;
    if (!m?.photo) return;
    m.photo.dispose();
    m.photo = null;
    this.menus.show('pause');
  }

  resume(): void {
    if (!this.match) return;
    if (this.match.photo) this.exitPhoto();
    this.menus.hideAll();
    this.hud.show(true);
    this.state = 'match';
    this.match.paused = false;
    input.gameplay = true;
    input.releaseAll();
    if (!this.couch && !touch.enabled) input.requestLock();
    this.updateOverlay();
  }

  quitToMenu(): void {
    this.state = 'menu';
    input.exitLock();
    this.startAttract();
    this.menus.show('title');
    this.audio.setMusic('menu');
    this.updateOverlay();
  }

  lastResult: MatchResult | null = null;
  lastReward: Reward | null = null;

  onMatchFinished(r: MatchResult): void {
    const run = this.arcade;
    if (r.mode === 'arcade' && run && r.arcade) {
      const final = run.step >= run.fights.length - 1;
      if (r.arcade.won) {
        run.score += r.arcade.score;
        run.cleared[run.step] = r.arcade.score;
      }
      r.arcade.step = run.step;
      r.arcade.total = run.score;
      r.arcade.continues = run.continues;
      r.arcade.final = final && r.arcade.won;
      r.arcade.rank = r.arcade.final ? arcadeRank(run) : null;
    }
    this.lastResult = r;
    const reward = this.match && this.lastCfg ? progress.record(r, this.lastCfg, this.match.stage.id) : null;
    this.lastReward = reward;
    console.log('MATCH_RESULT ' + JSON.stringify({ title: r.title, subtitle: r.subtitle, rows: r.rows.map((x) => ({ name: x.name, char: x.char.id, kos: x.kos, deaths: x.deaths, damage: x.damage, reactions: x.reactions })), arcade: r.arcade, survival: r.survival, xp: reward?.xp, achievements: reward?.achievements.map((a) => a.id) }));
    document.title = `RESULT ${r.title} | ${r.subtitle}`;
    if (this.autotest) return;
    this.state = 'results';
    input.gameplay = false;
    input.exitLock();
    this.hud.show(false);
    this.menus.showResults(r, reward);
    this.audio.setMusic('menu');
    this.updateOverlay();
  }

  private onEscape(): void {
    if (this.state === 'match') {
      this.pause();
      return;
    }
    if (this.state === 'paused') {
      if (this.match?.photo) {
        this.exitPhoto();
        return;
      }
      if (this.menus.current === 'pause') this.resume();
      else this.menus.show('pause');
      return;
    }
    if ((this.state === 'menu' || this.state === 'results') && this.menus.current) this.menus.back();
  }

  private updateOverlay(): void {
    // Controller and touch players never need the mouse captured.
    const show = !this.autotest && !this.couch && device.current === 'kbm' && !touch.enabled && this.state === 'match' && !!this.match && !this.match.paused && !input.locked;
    this.overlay.classList.toggle('hidden', !show);
  }

  private applyPixelRatio(): void {
    const q = settings.profile;
    const scale = q.ultra ? this.governor.scale : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatioCap) * scale);
    this.resize();
  }

  applySettings(): void {
    const q = settings.profile;
    if (this.lastQuality !== settings.get('quality')) {
      this.lastQuality = settings.get('quality');
      this.governor.reset();
    }
    this.applyPixelRatio();
    // Bloom post-process (rebuilt when the MSAA level changes).
    // Ultra's fog and mirrors need the pipeline even with bloom off.
    if (settings.get('bloom') || q.ultra) {
      const kind = `${q.msaa}${q.ultra}`;
      if (!this.post || this.postKind !== kind) {
        this.post?.dispose();
        this.post = new PostFX(this.renderer, q.msaa, q.ultra);
        this.postKind = kind;
      }
      this.post.bloom.enabled = settings.get('bloom');
      this.post.setStrength(q.bloomStrength);
    } else if (this.post) {
      this.post.dispose();
      this.post = null;
      this.postKind = '';
    }
    // Raw depth feeds Ultra's contact-hardening shadows (render/ultra/softShadows.ts).
    const shadowType = q.ultra ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    const shadowsChanged = this.renderer.shadowMap.enabled !== q.shadows || this.renderer.shadowMap.type !== shadowType;
    this.renderer.shadowMap.enabled = q.shadows;
    this.renderer.shadowMap.type = shadowType;
    if (this.match) {
      this.match.applyQuality();
      this.match.vfx.setScale(q.particleScale);
      this.match.camRig.shakeScale = settings.get('screenShake');
      if (shadowsChanged) {
        this.match.scene.traverse((o) => {
          const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
          if (!mat) return;
          for (const mm of Array.isArray(mat) ? mat : [mat]) mm.needsUpdate = true;
        });
      }
    }
    this.audio.applyVolumes();
    this.resize();
  }

  /** Hand this frame's distortion ripples to the post pipeline (no-op without it). */
  setRipples(ripples: readonly import('../render/vfx').Ripple[], camera: THREE.Camera, aspect: number): void {
    this.post?.setRipples(ripples, camera, aspect);
  }

  /** Draws a frame, through the bloom pipeline when it is enabled. */
  renderScene(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.post) this.post.render(scene, camera);
    else this.renderer.render(scene, camera);
  }

  /** Draws several side-by-side views (couch split-screen), each through bloom when enabled. */
  renderViews(scene: THREE.Scene, cameras: THREE.PerspectiveCamera[], ripples: readonly import('../render/vfx').Ripple[] = []): void {
    if (cameras.length <= 1) {
      if (cameras[0]) {
        this.setRipples(ripples, cameras[0], cameras[0].aspect);
        this.renderScene(scene, cameras[0]);
      }
      return;
    }
    const w = viewport.width;
    const h = viewport.height;
    const vw = w / cameras.length;
    const r = this.renderer;
    // The sun's shadow map doesn't depend on the view, so draw it once per frame.
    const autoShadow = r.shadowMap.autoUpdate;
    r.setScissorTest(true);
    cameras.forEach((cam, i) => {
      if (i > 0) r.shadowMap.autoUpdate = false;
      r.setViewport(i * vw, 0, vw, h);
      r.setScissor(i * vw, 0, vw, h);
      this.setRipples(ripples, cam, cam.aspect);
      this.renderScene(scene, cam);
    });
    r.shadowMap.autoUpdate = autoShadow;
    r.setScissorTest(false);
    r.setViewport(0, 0, w, h);
  }

  private setViewCount(n: number): void {
    if (this.viewCount === n) return;
    this.viewCount = n;
    this.resize();
  }

  private resize(): void {
    const w = viewport.width;
    const h = viewport.height;
    this.renderer.setSize(w, h, false);
    this.post?.setSize(w / this.viewCount, h, this.renderer.getPixelRatio());
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.match?.resize(w / Math.max(1, h));
  }
}
