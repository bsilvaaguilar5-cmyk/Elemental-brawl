import * as THREE from 'three';
import { Physics, SOLID_QUERY } from '../world/physics';
import { buildArena, spawnPoints } from '../world/arena';
import { PropManager } from '../world/props';
import { buildSky, SUN_DIR } from '../render/sky';
import { VFX, ELEMENT_COLORS } from '../render/vfx';
import { CameraRig } from '../render/cameraRig';
import { CombatSystem } from '../combat/combat';
import { ProjectileSystem } from '../combat/projectiles';
import { ZoneSystem, type Effect, type StoneWall } from '../combat/zones';
import { Fighter } from '../combat/fighter';
import { settings } from '../core/settings';
import { input } from '../core/input';
import { disposeObject } from '../render/toon';
import { PlayerController } from './player';
import { createMode, type ModeRules } from './modes';
import type { App } from '../core/app';
import type { CharacterDef } from '../characters/types';
import type { MoveDef, CharId } from '../combat/types';
import type { Difficulty } from '../config/characters';
import type { Hud } from '../ui/hud';
import type { Audio } from '../core/audio';

export type ModeId = 'ffa' | 'duel' | 'training' | 'attract';

export interface MatchConfig {
  mode: ModeId;
  playerChar: CharId | null;
  botCount: number;
  difficulty: Difficulty;
  koTarget: number;
  /** Duel: fixed opponent character (random if omitted). */
  opponentChar?: CharId;
}

export interface FighterResult {
  name: string;
  char: CharacterDef;
  isPlayer: boolean;
  kos: number;
  deaths: number;
  damage: number;
  reactions: number;
  counters: number;
  maxCombo: number;
  winner: boolean;
}

export interface MatchResult {
  mode: ModeId;
  title: string;
  subtitle: string;
  playerWon: boolean;
  rows: FighterResult[];
}

const _v = new THREE.Vector3();

export class Match {
  readonly scene = new THREE.Scene();
  readonly physics: Physics;
  readonly vfx: VFX;
  readonly props: PropManager;
  readonly camRig: CameraRig;
  readonly combat: CombatSystem;
  readonly projectiles: ProjectileSystem;
  readonly zones: ZoneSystem;
  readonly walls: StoneWall[] = [];
  readonly effects: Effect[] = [];
  readonly fighters: Fighter[] = [];
  player: Fighter | null = null;
  lockTarget: Fighter | null = null;
  readonly hud: Hud;
  readonly audio: Audio;
  readonly spawns = spawnPoints(8, 11);
  readonly mode: ModeRules;
  time = 0;
  timeScale = 1;
  private slowT = 0;
  private slowScale = 1;
  paused = false;
  over = false;
  /** Fighters cannot act (countdowns, round transitions). */
  frozen = false;
  private sun: THREE.DirectionalLight;
  private skyUpdate: (dt: number) => void;
  private lastFocus = new THREE.Vector3();
  readonly playerController: PlayerController | null = null;

  constructor(
    readonly app: App,
    readonly cfg: MatchConfig,
  ) {
    const q = settings.profile;
    this.hud = app.hud;
    this.audio = app.audio;
    this.physics = new Physics();
    this.scene.background = new THREE.Color(0xf0a070);
    this.scene.fog = new THREE.Fog(0xf2a77a, 70, 260);

    // Lighting: warm low sun, purple-ish sky fill.
    const hemi = new THREE.HemisphereLight(0xffd6b0, 0x6a4a7a, 1.15);
    this.scene.add(hemi);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    this.sun = new THREE.DirectionalLight(0xffe0b8, 2.4);
    this.sun.position.set(SUN_DIR.x * 50, 40, SUN_DIR.z * 50);
    this.sun.target.position.set(0, 0, 0);
    this.scene.add(this.sun, this.sun.target);
    this.applyQuality();

    this.skyUpdate = buildSky(this.scene, q.clouds).update;
    buildArena(this.scene, this.physics);
    this.vfx = new VFX(this.scene, q);
    this.props = new PropManager(this.scene, this.physics, this.vfx, q.chunksPerProp);
    this.props.onBreak = (_p, at) => {
      this.audio.play('crash', { pos: at });
      const focus = this.cameraFocus();
      const d = at.distanceTo(focus);
      if (d < 16) this.camRig.addTrauma(0.3 * (1 - d / 16));
    };
    this.camRig = new CameraRig(app.aspect);
    this.camRig.shakeScale = settings.get('screenShake');
    this.vfx.camera = this.camRig.camera;
    this.combat = new CombatSystem(this);
    this.projectiles = new ProjectileSystem(this);
    this.zones = new ZoneSystem(this);

    if (cfg.mode !== 'attract' && cfg.playerChar && !app.autotest) {
      this.playerController = new PlayerController(this);
    }
    this.hud.attach(this);
    this.mode = createMode(this, cfg);
    this.mode.start();
    if (cfg.mode === 'attract') {
      this.camRig.mode = 'orbit';
    } else if (this.player) {
      this.camRig.snapBehind(this.player.facing);
      if (settings.get('cameraMode') === 'lockon') this.lockTarget = this.combat.nearestEnemy(this.player, 60);
    }
  }

  applyQuality(): void {
    const q = settings.profile;
    this.sun.castShadow = q.shadows;
    if (q.shadows) {
      const cam = this.sun.shadow.camera;
      cam.left = -34;
      cam.right = 34;
      cam.top = 34;
      cam.bottom = -34;
      cam.near = 1;
      cam.far = 160;
      cam.updateProjectionMatrix();
      this.sun.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.03;
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
      }
    }
  }

  // ------------------------------------------------------------------------
  spawnFighter(def: CharacterDef, name: string, spawn: THREE.Vector3, alt = false): Fighter {
    const f = new Fighter(this, def, name, spawn, alt);
    this.fighters.push(f);
    f.markSpawned();
    return f;
  }

  removeFighter(f: Fighter): void {
    const i = this.fighters.indexOf(f);
    if (i >= 0) this.fighters.splice(i, 1);
    this.physics.world.removeRigidBody(f.body);
    f.dispose();
  }

  addEffect(e: Effect): void {
    this.effects.push(e);
  }

  after(delay: number, fn: () => void): void {
    let t = 0;
    this.effects.push({
      update: (dt) => {
        t += dt;
        if (t >= delay) {
          fn();
          return false;
        }
        return true;
      },
    });
  }

  slowmo(scale: number, duration: number): void {
    this.slowScale = scale;
    this.slowT = Math.max(this.slowT, duration);
  }

  cameraFocus(): THREE.Vector3 {
    if (this.player) return this.player.pos;
    return this.lastFocus;
  }

  /** Farthest spawn point from living fighters. */
  safeSpawn(): THREE.Vector3 {
    let best = this.spawns[0];
    let bestD = -1;
    for (const s of this.spawns) {
      let d = Infinity;
      for (const f of this.fighters) if (f.alive) d = Math.min(d, f.pos.distanceTo(s));
      d += Math.random() * 3;
      if (d > bestD) {
        bestD = d;
        best = s;
      }
    }
    return best.clone();
  }

  // ------------------------------------------------------------------------
  // Hooks used by fighters and combat
  // ------------------------------------------------------------------------
  onKO(victim: Fighter, killer: Fighter | null, cause: string, ringOut: boolean): void {
    victim.respawnTimer = 3;
    if (this.mode.countsKO?.() === false) return;
    victim.stats.deaths++;
    if (killer && killer !== victim) killer.stats.kos++;
    this.hud.killFeed(killer, victim, cause);
    this.audio.play(ringOut ? 'ringout' : 'ko', { pos: victim.pos });
    if (ringOut) this.hud.popup('RING OUT!', victim.pos.clone().setY(Math.max(-2, victim.pos.y)), 0xffffff, 'big');
    const involved = victim.isPlayer || killer?.isPlayer;
    if (involved) {
      this.slowmo(0.25, 0.7);
      this.camRig.addTrauma(0.6);
      if (victim.isPlayer) this.hud.flash(0xff2020, 0.35);
    }
    if (this.lockTarget === victim) this.lockTarget = null;
    this.mode.onKO(victim, killer);
  }

  onAwaken(f: Fighter): void {
    this.hud.awakenBanner(f);
    if (f.isPlayer) this.hud.flash(ELEMENT_COLORS[f.def.element].light, 0.4);
  }

  onDash(f: Fighter): void {
    if (f.isPlayer) this.camRig.kickFov(5);
  }

  onMoveStart(f: Fighter, def: MoveDef): void {
    this.mode.onMoveStart?.(f, def);
  }

  onCounterWhiff(f: Fighter): void {
    if (f.isPlayer) this.hud.popup('WHIFF', f.pos, 0x999999, 'small');
  }

  onPropCrash(f: Fighter, at: THREE.Vector3): void {
    if (f.isPlayer || f.lastAttacker?.isPlayer) this.camRig.addTrauma(0.35);
    void at;
  }

  // ------------------------------------------------------------------------
  // Simulation
  // ------------------------------------------------------------------------
  update(rawDt: number): void {
    if (this.paused) return;
    if (this.slowT > 0) {
      this.slowT -= rawDt;
      this.timeScale = this.slowScale;
    } else {
      this.timeScale += (1 - this.timeScale) * Math.min(1, rawDt * 8);
    }
    const dt = Math.min(rawDt, 1 / 30) * this.timeScale;
    if (dt <= 0) return;
    this.time += dt;

    // Lock-on toggle
    if (this.player && input.buffered('lock')) {
      input.consume('lock');
      this.toggleLock();
    }
    if (this.lockTarget && (!this.lockTarget.alive || this.lockTarget.pos.distanceTo(this.player?.pos ?? _v) > 45)) {
      this.lockTarget = settings.get('cameraMode') === 'lockon' && this.player ? this.combat.nearestEnemy(this.player, 45) : null;
    }
    if (!this.lockTarget && this.player && this.player.alive && settings.get('cameraMode') === 'lockon') {
      this.lockTarget = this.combat.nearestEnemy(this.player, 45);
    }

    for (const f of this.fighters) {
      if (this.frozen) {
        f.intent.move.set(0, 0);
        for (const k in f.intent.press) f.intent.press[k as keyof typeof f.intent.press] = 0;
        f.intent.block = false;
        f.intent.jumpHeld = false;
        f.intent.m1Held = false;
        continue;
      }
      if (f.isPlayer && this.playerController) this.playerController.update(f, dt);
      else f.controller?.update(f, dt);
    }
    this.zones.update(dt);
    for (const f of this.fighters) f.update(dt);
    this.projectiles.update(dt);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      if (!this.effects[i].update(dt)) {
        this.effects[i].dispose?.();
        this.effects.splice(i, 1);
      }
    }
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i];
      w.update(dt);
      if (!w.alive) this.walls.splice(i, 1);
    }
    this.physics.step(dt);
    for (const f of this.fighters) f.postStep(dt);
    this.props.update(dt, (p, r) => this.fighters.some((f) => f.alive && f.pos.distanceTo(p) < r));
    this.mode.update(dt);
  }

  toggleLock(): void {
    if (!this.player) return;
    if (this.lockTarget) {
      // Cycle to the next target, or release if it was the only one.
      const enemies = this.player.enemies().sort((a, b) => a.pos.distanceTo(this.player!.pos) - b.pos.distanceTo(this.player!.pos));
      const i = enemies.indexOf(this.lockTarget);
      const next = enemies[i + 1];
      this.lockTarget = next && next.pos.distanceTo(this.player.pos) < 40 ? next : null;
    } else {
      this.lockTarget = this.combat.aimTarget(this.player, 40, 1.0) ?? this.combat.nearestEnemy(this.player, 40);
    }
    this.audio.play('uiClick', { vol: 0.4 });
  }

  // ------------------------------------------------------------------------
  // Rendering
  // ------------------------------------------------------------------------
  render(rawDt: number, renderer: THREE.WebGLRenderer, draw = true): void {
    const dt = this.paused ? 0 : Math.min(rawDt, 1 / 20) * this.timeScale;
    for (const f of this.fighters) f.syncVisual(dt);
    if (!draw) return;
    this.vfx.update(dt);
    this.skyUpdate(rawDt);
    // Camera
    let focus: THREE.Vector3 | null = null;
    if (this.player) {
      focus = this.player.body.isEnabled() ? this.player.pos : this.lastFocus;
      if (this.player.pos.y < -6) focus = this.lastFocus;
      else this.lastFocus.copy(this.player.pos);
      if (!this.paused && input.locked && !this.lockTarget) {
        const d = input.takeMouseDelta();
        this.camRig.look(d.dx, d.dy, settings.get('sensitivity'), settings.get('invertY'));
      } else {
        input.takeMouseDelta();
      }
    }
    const lockPos = this.lockTarget && this.player?.alive ? this.lockTarget.pos : null;
    this.camRig.update(rawDt, focus, lockPos, (o, d, max) => {
      const h = this.physics.castRay(o, d, max, SOLID_QUERY);
      return h ? h.dist : null;
    });
    // Keep the shadow frustum centered on the action.
    const c = focus ?? _v.set(0, 0, 0);
    this.sun.target.position.set(c.x * 0.5, 0, c.z * 0.5);
    this.sun.position.set(this.sun.target.position.x + SUN_DIR.x * 50, 40, this.sun.target.position.z + SUN_DIR.z * 50);
    this.hud.update(rawDt);
    void renderer;
    this.app.renderScene(this.scene, this.camRig.camera);
  }

  resize(aspect: number): void {
    this.camRig.resize(aspect);
  }

  finish(result: MatchResult): void {
    if (this.over) return;
    this.over = true;
    this.app.onMatchFinished(result);
  }

  results(): FighterResult[] {
    return this.fighters
      .filter((f) => !f.isDummy)
      .map((f) => ({
        name: f.name,
        char: f.def,
        isPlayer: f.isPlayer,
        kos: f.stats.kos,
        deaths: f.stats.deaths,
        damage: Math.round(f.stats.damage),
        reactions: f.stats.reactions,
        counters: f.stats.counters,
        maxCombo: f.stats.maxCombo,
        winner: false,
      }));
  }

  dispose(): void {
    this.projectiles.clear();
    this.zones.clear();
    for (const w of this.walls) w.dispose();
    for (const e of this.effects) e.dispose?.();
    for (const f of this.fighters) f.dispose();
    this.props.dispose();
    this.vfx.dispose();
    disposeObject(this.scene);
    this.physics.dispose();
    this.hud.detach();
  }
}
