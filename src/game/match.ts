import * as THREE from 'three';
import { Physics, SOLID_QUERY } from '../world/physics';
import { ARENA_RADIUS, buildArena, spawnPoints } from '../world/arena';
import { PropManager, stageWoods } from '../world/props';
import { Dome, domeNormal } from '../world/dome';
import { buildSky, type SkyHandle } from '../render/sky';
import { getStage, randomStage, type StageDef, type StageId } from '../world/stages';
import { UltraEnvironment } from '../render/ultra';
import { Weather } from '../world/weather';
import { StageHazards } from '../world/hazards';
import { Announcer } from './announcer';
import { MatchMods, type MutatorId } from './mutators';
import { ItemSystem, type ItemFreq } from './items';
import { EMOTES, equippedEmote } from './shop';
import type { PhotoMode } from './photo';
import { VFX, ELEMENT_COLORS } from '../render/vfx';
import { DebugDraw } from '../render/debugDraw';
import { CameraRig } from '../render/cameraRig';
import { CombatSystem } from '../combat/combat';
import { ProjectileSystem } from '../combat/projectiles';
import { Fighter } from '../combat/fighter';
import { settings } from '../core/settings';
import { input } from '../core/input';
import { disposeObject } from '../render/toon';
import { PlayerController, type LocalPlayer } from './player';
import { BotController } from '../ai/bot';
import { getSource, kbmSource, type InputKind, type KeyLabels } from '../core/sources';
import { createMode, type ModeRules } from './modes';
import type { TechId } from './trials';
import type { App } from '../core/app';
import type { ArcadeFight } from './arcade';
import { setRigSkin, type SkinId } from '../characters/skins';
import type { CharacterDef, ComboDef } from '../characters/types';
import type { MoveDef, CharId, HitSpec } from '../combat/types';
import { GLOBAL, type Difficulty } from '../config/characters';
import { clamp } from '../core/math';
import type { Hud } from '../ui/hud';
import type { Audio } from '../core/audio';

/** A short-lived scripted visual or timer; nothing that can hit anyone lives here. */
export interface Effect {
  /** Return false when finished. */
  update(dt: number): boolean;
  dispose?(): void;
}

export type ModeId = 'ffa' | 'duel' | 'training' | 'couch' | 'attract' | 'arcade' | 'survival' | 'tutorial' | 'versus';

/** Versus rules (Team Battle, Stock, King of the Hill, Custom Match). */
export interface VersusRules {
  rule: 'kos' | 'stock' | 'koth';
  /** 0 = free-for-all; otherwise the number of teams. */
  teams: number;
  /** Fighters in the match, including you. */
  fighters: number;
  /** KOs to win, stocks per fighter, or hill points to win. */
  goal: number;
  /** Seconds (0 = no limit). */
  timeLimit: number;
}

export interface MatchConfig {
  mode: ModeId;
  playerChar: CharId | null;
  botCount: number;
  difficulty: Difficulty;
  koTarget: number;
  /** Duel: fixed opponent character (random if omitted). Couch: player 2's character. */
  opponentChar?: CharId;
  /** Couch: input device for each player. */
  inputs?: [InputKind, InputKind];
  /** Arena (Sky Plaza if omitted; attract mode picks one at random). */
  stage?: StageId;
  /** Stage hazards on (default) or off. */
  hazards?: boolean;
  /** Arcade: the fight on the ladder this match plays, and the difficulty the run started on. */
  arcade?: ArcadeFight;
  arcadeBase?: Difficulty;
  /** Colour scheme for the player's fighter. */
  skin?: SkinId;
  /** Versus mode rules. */
  rules?: VersusRules;
  /** Item drop frequency (off when omitted). */
  items?: ItemFreq;
  mutators?: MutatorId[];
}

/** What the HUD needs to draw one player's slice of the screen. */
export interface HudView {
  camera: THREE.Camera;
  x0: number;
  w: number;
  fighter: Fighter | null;
  keys: KeyLabels | null;
  lock: Fighter | null;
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
  /** Team index in team modes. */
  team?: number;
  taken: number;
  skillCombos: number;
  ringOuts: number;
  ultimates: number;
  wallKicks: number;
  pursuits: number;
  hazardKOs: number;
  items: number;
  perfects: number;
  spikes: number;
  skyChases: number;
  airHits: number;
}

export interface MatchResult {
  mode: ModeId;
  title: string;
  subtitle: string;
  playerWon: boolean;
  rows: FighterResult[];
  arcade?: { won: boolean; score: number; breakdown: [string, number][]; time: number; step?: number; total?: number; continues?: number; final?: boolean; rank?: string | null };
  survival?: { wave: number; cleared: number; kos: number; time: number };
}

const _v = new THREE.Vector3();
/** KO causes that come from the stage itself. */
const HAZARD_CAUSES = new Set(['Lava Vent', 'Icicle', 'Lightning']);

export class Match {
  readonly scene = new THREE.Scene();
  readonly physics: Physics;
  readonly vfx: VFX;
  /** Hitbox view (Settings → Show Hitboxes, or H in the Training Room). */
  readonly debug: DebugDraw;
  readonly props: PropManager;
  readonly dome: Dome;
  readonly camRig: CameraRig;
  readonly combat: CombatSystem;
  readonly projectiles: ProjectileSystem;
  readonly effects: Effect[] = [];
  readonly fighters: Fighter[] = [];
  player: Fighter | null = null;
  /** Free camera while photo mode is open (the match is paused). */
  photo: PhotoMode | null = null;
  /** Camera subject once the player is out of a Stock match. */
  spectate: Fighter | null = null;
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
  private hemi: THREE.HemisphereLight;
  private sky: SkyHandle;
  /** Extra scenery, surfaces and fog while the quality is Ultra. */
  private ultra: UltraEnvironment | null = null;
  readonly stage: StageDef;
  readonly weather: Weather;
  readonly hazards: StageHazards;
  readonly announcer: Announcer;
  readonly mods: MatchMods;
  readonly items: ItemSystem;
  private lastFocus = new THREE.Vector3();
  readonly playerController: PlayerController | null = null;
  /** Humans on this machine (two in couch mode, each with a camera and a screen half). */
  readonly locals: LocalPlayer[] = [];
  private localFocus: THREE.Vector3[] = [];

  constructor(
    readonly app: App,
    readonly cfg: MatchConfig,
  ) {
    const q = settings.profile;
    this.hud = app.hud;
    this.audio = app.audio;
    this.physics = new Physics();
    this.mods = new MatchMods(cfg.mutators);
    const stage = (this.stage = cfg.mode === 'attract' && !cfg.stage ? randomStage() : getStage(cfg.stage));
    this.scene.background = new THREE.Color(stage.fog.color);
    this.scene.fog = new THREE.Fog(stage.fog.color, stage.fog.near, stage.fog.far);

    // Lighting from the stage: sky/ground fill plus one shadow-casting sun.
    const L = stage.light;
    this.hemi = new THREE.HemisphereLight(L.sky, L.ground, L.hemi);
    this.scene.add(this.hemi);
    this.scene.add(new THREE.AmbientLight(0xffffff, L.ambient));
    this.sun = new THREE.DirectionalLight(L.sun, L.sunI);
    this.placeSun(0, 0);
    this.scene.add(this.sun, this.sun.target);
    this.applyQuality();

    this.sky = buildSky(this.scene, q.clouds, stage);
    buildArena(this.scene, this.physics, stage);
    this.dome = new Dome(this.scene, this.physics, stage.dome);
    this.vfx = new VFX(this.scene, q);
    this.debug = new DebugDraw(this.scene);
    this.debug.enabled = settings.get('showHitboxes');
    this.props = new PropManager(this.scene, this.physics, this.vfx, q.chunksPerProp, stage.id);
    this.weather = new Weather(this.scene, stage.weather, q.particleScale);
    this.applyUltra();
    app.audio.setMusicTheme(stage.id);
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
    this.announcer = new Announcer(this);
    this.items = new ItemSystem(this, cfg.items ?? 'off');
    this.hazards = new StageHazards(this, stage, cfg.hazards !== false && cfg.mode !== 'training' && cfg.mode !== 'tutorial');

    if (cfg.mode !== 'attract' && cfg.mode !== 'couch' && cfg.playerChar && !app.autotest) {
      this.playerController = new PlayerController(this);
    }
    this.hud.attach(this);
    this.mode = createMode(this, cfg);
    this.mode.start();
    if (cfg.mode === 'attract') {
      this.camRig.mode = 'orbit';
    } else if (this.locals.length > 1) {
      for (const L of this.locals) L.rig.snapBehind(L.fighter.facing);
    } else if (this.player) {
      this.camRig.snapBehind(this.player.facing);
      if (settings.get('cameraMode') === 'lockon') this.lockTarget = this.combat.nearestEnemy(this.player, 60);
    }
  }

  /** Sun above the stage's sun direction, shadow frustum centred on (x, z). */
  private placeSun(x: number, z: number): void {
    const d = this.stage.sky.sunDir;
    const h = Math.hypot(d.x, d.z) || 1;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + (d.x / h) * 50, 40, z + (d.z / h) * 50);
  }

  /** Builds or removes the Ultra environment to match the quality setting. */
  private applyUltra(): void {
    const on = settings.profile.ultra;
    if (on === !!this.ultra) return;
    if (on) {
      this.ultra = new UltraEnvironment(this.app.renderer, { scene: this.scene, sky: this.sky, sun: this.sun, dome: this.dome.mesh, stage: this.stage, arenaRadius: ARENA_RADIUS, woods: stageWoods(this.stage.id) });
    } else {
      this.ultra?.dispose();
      this.ultra = null;
    }
  }

  applyQuality(): void {
    const q = settings.profile;
    if (this.props) this.applyUltra();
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
      // Ultra reads this as the size of the sun (wider = softer), others as a blur radius.
      this.sun.shadow.radius = q.ultra ? 0.16 : 1;
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
      }
    }
  }

  // ------------------------------------------------------------------------
  spawnFighter(def: CharacterDef, name: string, spawn: THREE.Vector3, alt = false, skin?: SkinId): Fighter {
    setRigSkin(skin && skin !== 'classic' ? skin : null);
    let f: Fighter;
    try {
      f = new Fighter(this, def, name, spawn, alt || skin === 'rival');
    } finally {
      setRigSkin(null);
    }
    this.fighters.push(f);
    f.markSpawned();
    const M = this.mods;
    if (M.size !== 1) f.rig.sizeMult *= M.size;
    if (M.head !== 1) f.rig.joints.neck.scale.setScalar(M.head);
    if (M.startMeter) f.meter = M.startMeter;
    return f;
  }

  /** Couch: register a human player with their own camera, input and screen half. */
  addLocal(f: Fighter, kind: InputKind): LocalPlayer {
    const index = this.locals.length;
    let rig = this.camRig;
    if (index > 0) {
      rig = new CameraRig(this.app.aspect / 2);
      rig.shakeScale = settings.get('screenShake');
      this.camRig.linked.push(rig);
    }
    const L: LocalPlayer = { index, fighter: f, rig, source: getSource(kind), lock: null, view: { x0: 0, w: 1 } };
    this.locals.push(L);
    this.localFocus.push(f.pos.clone());
    const n = this.locals.length;
    this.locals.forEach((l, i) => (l.view = { x0: i / n, w: 1 / n }));
    f.isPlayer = true;
    if (index === 0) this.player = f;
    f.controller = this.app.autotest ? new BotController('hard') : new PlayerController(this, L);
    this.resize(this.app.aspect);
    return L;
  }

  /** Camera + HUD layout for each player view. */
  hudViews(): HudView[] {
    if (this.locals.length > 1) {
      return this.locals.map((L) => ({ camera: L.rig.camera, x0: L.view.x0, w: L.view.w, fighter: L.fighter, keys: L.source.keys, lock: L.lock }));
    }
    return [{ camera: this.camRig.camera, x0: 0, w: 1, fighter: this.player, keys: kbmSource.keys, lock: this.lockTarget }];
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
    if (killer && killer !== victim) {
      killer.stats.kos++;
      if (ringOut) killer.stats.ringOuts++;
      if (HAZARD_CAUSES.has(cause)) killer.stats.hazardKOs++;
    }
    this.hud.killFeed(killer, victim, cause);
    this.audio.play(ringOut ? 'ringout' : 'ko', { pos: victim.pos });
    if (ringOut) this.hud.popup('RING OUT!', victim.pos.clone().setY(Math.max(-2, victim.pos.y)), 0xffffff, 'big');
    const involved = victim.isPlayer || killer?.isPlayer;
    if (involved) {
      if (this.locals.length < 2) this.hud.banner(victim.isPlayer ? 'K.O.' : 'KNOCKOUT!', victim.isPlayer ? 0xff5040 : 0xffd04a, 0.9);
      this.slowmo(0.25, 0.7);
      this.camRig.addTrauma(0.6);
      if (victim.isPlayer) this.hud.flash(0xff2020, 0.35);
    }
    if (this.lockTarget === victim) this.lockTarget = null;
    this.announcer.onKO(victim, killer);
    // Bots sometimes taunt after a KO.
    if (killer && killer !== victim && !killer.isPlayer && !this.locals.some((L) => L.fighter === killer) && Math.random() < 0.15) this.after(0.8, () => this.emote(killer));
    this.mode.onKO(victim, killer);
  }

  /** Play an emote (the equipped one for local players, a free one for bots). */
  emote(f: Fighter, id?: string): void {
    if (!f.alive || (f.state !== 'free' && !f.victory) || !f.grounded) return;
    if (((f.kit.emoteAt as number) ?? -9) > this.time - 1.6) return;
    f.kit.emoteAt = this.time;
    const local = f.isPlayer || this.locals.some((L) => L.fighter === f);
    const e = id ? (EMOTES.find((x) => x.id === id) ?? EMOTES[0]) : local ? equippedEmote() : EMOTES[Math.floor(Math.random() * EMOTES.length)];
    f.playClip(e.clip);
    this.hud.popup(e.say, f.pos.clone().setY(f.pos.y + 1.3), 0xffffff, 'small');
    this.audio.play('uiClick', { pos: f.pos, vol: 0.5, pitch: 0.8 });
  }

  /**
   * The KO that decides the match: an impact flash, a long slow-motion beat
   * and a cinematic orbit around the falling fighter.
   */
  finisher(victim: Fighter, killer: Fighter | null): void {
    const at = victim.chest();
    const ec = killer ? ELEMENT_COLORS[killer.def.element] : ELEMENT_COLORS[victim.def.element];
    this.hud.flash(0xffffff, 0.75);
    this.vfx.flash(at, 0xffffff, 7, 0.22);
    this.vfx.shockwave(at, ec.light, 9, 0.55);
    this.vfx.shockwave(victim.pos.clone().setY(Math.max(0, victim.groundY) + 0.08), ec.main, 12, 0.7);
    this.vfx.ripple(at, 1);
    this.vfx.light(at, ec.light, 220, 0.5);
    this.audio.play('bigExplosion', { pos: victim.pos, vol: 0.8 });
    this.audio.play('ultimate', { vol: 0.6, pitch: 0.7 });
    this.slowmo(0.15, 1.5);
    if (this.locals.length < 2) {
      this.camRig.cinematic(victim.pos, 2.4, this.camRig.yaw);
      this.camRig.addTrauma(0.5);
    }
    this.announcer.priority('FINISH!', 0xffffff);
    // The winner celebrates once the slow motion eases off.
    if (killer && killer !== victim) this.after(0.35, () => this.emote(killer));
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

  /** A skill combination fired: name it, flash and a short slow-mo punch for local players. */
  onSkillCombo(f: Fighter, c: ComboDef): void {
    const ec = ELEMENT_COLORS[f.def.element];
    this.hud.popup(`${c.move.name.toUpperCase()}!`, f.pos.clone().setY(f.pos.y + 0.6), ec.light, 'big');
    this.vfx.shockwave(f.chest(), ec.light, 2.6, 0.25, { normal: f.forward(new THREE.Vector3()) });
    this.vfx.flash(f.chest(), 0xffffff, 2.2, 0.1);
    this.audio.play('recover', { pos: f.pos, pitch: 1.6, vol: 0.55 });
    if (f.isPlayer || this.locals.some((L) => L.fighter === f)) {
      this.slowmo(0.6, 0.1);
      this.camRig.kickFov(4);
    }
    this.rumble(f, 0.4, 0.6, 140);
    this.mode.onSkillCombo?.(f, c);
  }

  /** Kicked off the dome wall: ripple where the feet met it. */
  onWallKick(f: Fighter, n: THREE.Vector3): void {
    f.stats.wallKicks++;
    const at = f.pos.clone().addScaledVector(n, GLOBAL.dome.pad);
    this.dome.ripple(at, ELEMENT_COLORS[f.def.element].light, 0.7);
    this.vfx.burst(at, { count: 10, color: 0xffffff, color2: ELEMENT_COLORS[f.def.element].light, speed: [2, 6], dir: n.clone().negate(), spread: 0.6, life: [0.15, 0.3], size: [0.06, 0.1], shape: 'spark' });
    this.audio.play('jump', { pos: f.pos, pitch: 1.4 });
    this.audio.play('domeHit', { pos: at, vol: 0.4, pitch: 1.3 });
    if (f.isPlayer) this.camRig.kickFov(3);
  }

  /** Pursuit dash toward a launched enemy. */
  onPursuit(f: Fighter, _t: Fighter, sky = false): void {
    f.stats.pursuits++;
    const ec = ELEMENT_COLORS[f.def.element];
    if (sky) {
      // Sky Chase: a ring kicked off the floor (or the air) under the leap.
      f.stats.skyChases++;
      this.vfx.shockwave(f.pos.clone().setY(f.pos.y - 0.8), ec.light, 2.4, 0.25, { opacity: 0.8 });
      this.vfx.burst(f.pos.clone().setY(f.pos.y - 0.8), { count: 10, color: ec.light, color2: 0xffffff, speed: [2, 5], life: [0.2, 0.4], size: [0.06, 0.12], shape: 'spark', flat: true });
      if (f.isPlayer) this.hud.popup('SKY CHASE', f.pos, ec.light, 'small');
      this.tech(f, 'skyChase');
    } else this.vfx.shockwave(f.chest(), ec.light, 2, 0.2, { normal: f.forward(new THREE.Vector3()) });
    if (f.isPlayer) this.camRig.kickFov(6);
  }

  /** An air-combat event for the mode (trials, tutorial). */
  tech(f: Fighter, id: TechId): void {
    this.mode.onTech?.(f, id);
  }

  /** A hit landed: name the air-combat tech it was. Airborne flags are from just before the hit. */
  onHitLanded(att: Fighter, _tgt: Fighter, spec: HitSpec, tgtAir: boolean, attAir: boolean): void {
    if (!this.mode.onTech) return;
    const named: Record<string, TechId> = { Uppercut: 'uppercut', 'Sky Launch': 'skyLaunch', 'Meteor Spike': 'meteor', 'Hammer Spike': 'hammer', 'Rising Knee': 'risingKnee' };
    const n = named[spec.name];
    if (n) this.tech(att, n);
    else if (spec.isM1) this.tech(att, attAir && tgtAir ? 'airHit' : 'm1');
    else {
      if (spec.type === 'LAUNCHER') this.tech(att, 'launcher');
      if (attAir && tgtAir && spec.name !== 'Dive Kick') this.tech(att, 'airSkill');
    }
  }

  /** The airborne enemy `f` is juggling right now (nearest), for the combo camera. */
  juggledBy(f: Fighter): Fighter | null {
    let best: Fighter | null = null;
    let bd = 10;
    for (const e of f.enemies()) {
      if (!e.alive || e.grounded || (e.state !== 'stun' && e.state !== 'ragdoll')) continue;
      if (e.lastAttacker !== f || this.time - e.lastAttackTime > 1.2) continue;
      const d = e.pos.distanceTo(f.pos);
      if (d < bd && e.pos.y > f.groundY + 1.6) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  /** Perfect Impact: a basic hit pressed right on the beat of the last one. */
  onPerfectImpact(f: Fighter, t: Fighter): void {
    f.stats.perfects++;
    f.gainMeter(GLOBAL.air.perfect.meter);
    const ec = ELEMENT_COLORS[f.def.element];
    const at = t.chest();
    const dir = at.clone().sub(f.chest()).normalize();
    this.vfx.flash(at, 0xffffff, 4.2, 0.16);
    this.vfx.shockwave(at, 0xfff2c0, 3.4, 0.3, { normal: dir });
    this.vfx.shockwave(at, ec.light, 2.2, 0.22, { normal: dir, r0: 0.4 });
    this.vfx.burst(at, { count: 26, color: 0xfff6d8, color2: ec.light, speed: [6, 15], dir, spread: 0.55, life: [0.12, 0.3], size: [0.03, 0.07], shape: 'spark', stretch: 5 });
    this.vfx.burst(at, { count: 10, color: ec.main, color2: 0xffffff, speed: [2, 6], life: [0.25, 0.5], size: [0.12, 0.22], shape: 'tetra' });
    this.audio.play('hitHeavy', { pos: at, element: f.def.element, vol: 1.3, pitch: 1.25 });
    this.audio.play('guardbreak', { pos: at, vol: 0.55, pitch: 1.6 });
    this.hud.popup('PERFECT IMPACT', t.pos, 0xffe27a, 'big');
    if (f.isPlayer || t.isPlayer) {
      this.camRig.addTrauma(0.45);
      this.camRig.kickFov(7);
    }
    if (f.isPlayer) this.hud.flash(0xfff2c0, 0.12);
    this.rumble(f, 0.8, 1, 200);
    this.mode.onPerfect?.(f, t);
    this.tech(f, 'perfect');
  }

  onCounterWhiff(f: Fighter): void {
    if (f.isPlayer) this.hud.popup('WHIFF', f.pos, 0x999999, 'small');
  }

  /** A fighter hit the dome: ripple, and a wall slam if they were launched into it. */
  onDomeHit(f: Fighter, speed: number, launched: boolean): void {
    const D = GLOBAL.dome;
    const n = domeNormal(f.pos);
    const at = f.pos.clone().addScaledVector(n, D.pad);
    const slam = launched && speed > D.slamSpeed;
    this.dome.ripple(at, slam ? 0xffffff : ELEMENT_COLORS[f.def.element].light, clamp(speed / 18, 0.35, slam ? 1.6 : 0.8));
    this.audio.play('domeHit', { pos: at, vol: clamp(speed / 20, 0.25, 1.1), pitch: slam ? 0.8 : 1 });
    if (!slam) return;
    this.vfx.flash(at, 0xbff4ff, 2 + speed * 0.05, 0.12);
    this.vfx.burst(at, { count: 16, color: 0xffffff, color2: 0x6fd8ff, speed: [4, 12], dir: n.clone().negate(), spread: 0.7, life: [0.15, 0.4], size: [0.06, 0.12], shape: 'spark', stretch: 3 });
    if (f.isPlayer || f.lastAttacker?.isPlayer) this.camRig.addTrauma(clamp(speed / 60, 0.2, 0.6));
    if (f.alive) {
      const dmg = Math.min(D.slamDamageMax, D.slamDamage + (speed - D.slamSpeed) * D.slamDamagePerSpeed);
      this.combat.dot(f, dmg, f.lastAttacker, 'Wall Slam', true);
      if (speed > D.slamSpeed * 1.8) this.hud.popup('WALL SLAM!', f.pos, 0xbff4ff, 'small');
    }
  }

  private impactCd = new Map<number, number>();
  private debrisBudget = 0;

  /**
   * Rapier contact-force event: launched fighters slamming into the floor,
   * props or each other, and debris clattering, make sounds (and shake) scaled
   * by the actual collision force.
   */
  private onImpact(h1: number, h2: number, force: number): void {
    const I = GLOBAL.impact;
    const now = this.time;
    for (const h of [h1, h2]) {
      const f = this.fighters.find((x) => x.collider.handle === h);
      if (f) {
        const launched = f.state === 'ragdoll' || f.state === 'dead' || (f.state === 'stun' && f.vel.length() > 9);
        if (!launched || (this.impactCd.get(h) ?? -1) > now) continue;
        this.impactCd.set(h, now + I.cooldown);
        const k = clamp(force / I.ref, 0.15, 1.4);
        this.audio.play('thud', { pos: f.pos, vol: 0.35 + k * 0.75, pitch: clamp(1.25 - k * 0.45, 0.7, 1.25) });
        this.vfx.burst(f.pos.clone().setY(f.pos.y - 0.6), { count: Math.round(4 + k * 8), color: 0xf0e6dc, speed: [1.5, 3 + k * 4], life: [0.25, 0.5], size: [0.18, 0.32], sizeEnd: 0.1, shape: 'puff', additive: false, drag: 3 });
        f.rig.squash(-k * 3);
        if (f.isPlayer || f.lastAttacker?.isPlayer) this.camRig.addTrauma(clamp(k * 0.35, 0.05, 0.4));
        continue;
      }
      const vol = this.props.chunkHandles.get(h);
      if (vol !== undefined && this.debrisBudget > 0 && force > 30) {
        this.debrisBudget--;
        const k = clamp(force / 400, 0.1, 1);
        const body = this.physics.world.getCollider(h)?.parent();
        const t = body?.translation();
        this.audio.play('clack', { pos: t ? _v.set(t.x, t.y, t.z) : undefined, vol: 0.15 + k * 0.45, pitch: clamp(1.4 - vol * 6, 0.7, 1.5) });
      }
    }
  }

  /** Burst Cancel feedback (a tiny time dilation sells the cancel). */
  onBurstCancel(f: Fighter): void {
    if (f.isPlayer || this.locals.some((L) => L.fighter === f)) this.slowmo(0.55, 0.12);
    this.rumble(f, 0.5, 0.7, 120);
  }

  /**
   * Ultimate activation: dynamic slow motion, a camera punch-in and a
   * distortion ripple around the user.
   */
  onUltimate(f: Fighter, kind: 'awaken' | 'ultimate'): void {
    const big = kind === 'ultimate';
    if (big) f.stats.ultimates++;
    const near = f.isPlayer || this.locals.some((L) => L.fighter === f) || f.pos.distanceTo(this.cameraFocus()) < 22;
    if (near) this.slowmo(big ? 0.22 : 0.45, big ? 0.65 : 0.35);
    if (near) {
      this.camRig.kickFov(big ? -9 : -5);
      this.camRig.addTrauma(big ? 0.35 : 0.2);
    }
    this.vfx.ripple(f.chest(), big ? 1 : 0.6);
  }

  /** Vibrate the controller of the human playing this fighter, if any. */
  rumble(f: Fighter, strong: number, weak: number, ms: number): void {
    if (this.app.autotest) return;
    if (this.locals.length > 1) {
      this.locals.find((L) => L.fighter === f)?.source.rumble?.(strong, weak, ms);
    } else if (f === this.player) {
      kbmSource.rumble?.(strong, weak, ms);
    }
  }

  /** A launched fighter crashed into the floor: crater, dust, shake and a little damage. */
  onGroundSlam(f: Fighter, speed: number): void {
    const GI = GLOBAL.groundImpact;
    const at = f.pos.clone().setY(Math.max(0, f.groundY) + 0.06);
    const k = clamp(speed / 30, 0.5, 1.4);
    this.vfx.shockwave(at, 0xf0e6dc, 3.2 * k, 0.35, { opacity: 0.85 });
    this.vfx.shockwave(at, 0xffffff, 1.8 * k, 0.22);
    this.vfx.burst(at, { count: Math.round(14 * k), color: 0x9a8a78, color2: 0xd8ccb8, speed: [3, 9], up: 7, gravity: 22, life: [0.4, 0.8], size: [0.12, 0.28], shape: 'tetra', additive: false, radius: 0.8 });
    this.vfx.burst(at, { count: Math.round(10 * k), color: 0xf4ead8, speed: [1.5, 4.5], life: [0.4, 0.8], size: [0.35, 0.6], sizeEnd: 0.15, shape: 'puff', additive: false, drag: 3, flat: true });
    this.audio.play('hitHeavy', { pos: at, vol: clamp(speed / 30, 0.4, 1.1), pitch: 0.7 });
    this.audio.play('land', { pos: at, vol: 1 });
    if (f.isPlayer || f.lastAttacker?.isPlayer) this.camRig.addTrauma(clamp(speed / 55, 0.2, 0.6));
    this.props.breakInRadius(at, 1.6 * k, speed * 0.6);
    this.vfx.decal(at, 1.4 + k * 1.1, 'crack', 0x8a7a64, 4.5);
    if (f.lastAttacker && this.time - f.lastAttackTime < 2) this.tech(f.lastAttacker, 'bounce');
    if (f.alive) {
      const dmg = Math.min(GI.damageMax, GI.damage + (speed - GI.minSpeed) * GI.damagePerSpeed);
      this.combat.dot(f, dmg, f.lastAttacker, 'Ground Slam', true);
      if (speed > GI.popupSpeed) this.hud.popup('GROUND SLAM!', f.pos, 0xf0e6dc, 'small');
    }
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
    this.debrisBudget = Math.min(6, this.debrisBudget + dt * 30);

    // Couch: each player is always locked onto the other.
    for (const L of this.locals) {
      const other = this.locals.find((o) => o !== L)?.fighter ?? null;
      L.lock = other && other.alive ? other : null;
    }
    // Emotes
    if (this.player && this.locals.length < 2 && kbmSource.buffered('emote')) {
      kbmSource.consume('emote');
      this.emote(this.player);
    }
    for (const L of this.locals) {
      if (this.locals.length > 1 && L.source.buffered('emote')) {
        L.source.consume('emote');
        this.emote(L.fighter);
      }
    }
    // Lock-on toggle
    if (this.player && this.locals.length < 2 && kbmSource.buffered('lock')) {
      kbmSource.consume('lock');
      this.toggleLock();
    }
    if (this.lockTarget && (!this.lockTarget.alive || this.lockTarget.hidden || this.lockTarget.pos.distanceTo(this.player?.pos ?? _v) > 45)) {
      this.lockTarget = settings.get('cameraMode') === 'lockon' && this.player ? this.combat.nearestEnemy(this.player, 45) : null;
    }
    if (!this.lockTarget && this.player && this.locals.length < 2 && this.player.alive && settings.get('cameraMode') === 'lockon') {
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
      if (f.isPlayer && this.playerController && this.locals.length < 2) this.playerController.update(f, dt);
      else f.controller?.update(f, dt);
    }
    for (const f of this.fighters) f.update(dt);
    this.projectiles.update(dt);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      if (!this.effects[i].update(dt)) {
        this.effects[i].dispose?.();
        this.effects.splice(i, 1);
      }
    }
    this.hazards.update(dt);
    this.items.update(dt);
    this.physics.step(dt);
    this.physics.drainImpacts((a, b, force) => this.onImpact(a, b, force));
    for (const f of this.fighters) f.postStep(dt);
    this.props.update(dt, (p, r) => this.fighters.some((f) => f.alive && f.pos.distanceTo(p) < r));
    this.mode.update(dt);
    this.announcer.update(rawDt);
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
    this.debug.update(dt, this.fighters);
    if (!draw) return;
    this.vfx.update(dt);
    this.dome.update(dt, this.fighters);
    this.sky.update(rawDt);
    this.ultra?.update(rawDt);
    this.hemi.intensity = this.stage.light.hemi + this.sky.flash * 1.6;
    if (this.locals.length > 1) {
      this.renderSplit(rawDt);
      return;
    }
    // Camera
    let focus: THREE.Vector3 | null = null;
    if (this.player) {
      focus = this.player.body.isEnabled() ? this.player.pos : this.lastFocus;
      if (this.player.pos.y < -6) focus = this.lastFocus;
      else this.lastFocus.copy(this.player.pos);
      if (this.spectate && !this.player.alive && this.spectate.alive) focus = this.spectate.pos;
      if (!this.paused && input.locked && !this.lockTarget) {
        const d = input.takeMouseDelta();
        this.camRig.look(d.dx, d.dy, settings.get('sensitivity'), settings.get('invertY'));
      } else {
        input.takeMouseDelta();
      }
      // Right stick (its speed comes from the stick sensitivity setting).
      if (!this.paused && !this.lockTarget) {
        const p = kbmSource.look(rawDt);
        if (p.dx || p.dy) this.camRig.look(p.dx, p.dy, 1, settings.get('invertY'));
      }
    }
    const lockPos = this.lockTarget && this.player?.alive ? this.lockTarget.pos : null;
    this.camRig.speedFx = this.player ? this.player.flightFx : 0;
    this.camRig.comboTarget = this.player?.alive ? this.juggledBy(this.player)?.pos ?? null : null;
    if (this.photo) this.photo.update(rawDt);
    else
      this.camRig.update(rawDt, focus, lockPos, (o, d, max) => {
        const h = this.physics.castRay(o, d, max, SOLID_QUERY);
        return h ? h.dist : null;
      });
    // Keep the shadow frustum centered on the action.
    const c = focus ?? _v.set(0, 0, 0);
    this.placeSun(c.x * 0.5, c.z * 0.5);
    this.weather.update(dt, this.camRig.camera.position);
    this.hud.update(rawDt);
    void renderer;
    this.app.setRipples(this.vfx.ripples, this.camRig.camera, this.camRig.camera.aspect);
    this.app.renderScene(this.scene, this.camRig.camera);
  }

  private renderSplit(rawDt: number): void {
    const raycast = (o: THREE.Vector3, d: THREE.Vector3, max: number) => {
      const h = this.physics.castRay(o, d, max, SOLID_QUERY);
      return h ? h.dist : null;
    };
    const mid = _v.set(0, 0, 0);
    this.locals.forEach((L, i) => {
      const f = L.fighter;
      const last = this.localFocus[i];
      let focus = last;
      if (f.body.isEnabled() && f.pos.y >= -6) {
        last.copy(f.pos);
        focus = f.pos;
      }
      mid.addScaledVector(focus, 1 / this.locals.length);
      if (!this.paused && !L.lock) {
        const d = L.source.look(rawDt);
        if (d.dx || d.dy) L.rig.look(d.dx, d.dy, 1, settings.get('invertY'));
      }
      L.rig.speedFx = f.flightFx;
      L.rig.update(rawDt, focus, L.lock && f.alive ? L.lock.pos : null, raycast);
    });
    this.placeSun(mid.x * 0.5, mid.z * 0.5);
    this.weather.update(this.paused ? 0 : rawDt, mid);
    this.hud.update(rawDt);
    this.app.renderViews(this.scene, this.locals.map((L) => L.rig.camera), this.vfx.ripples);
  }

  resize(aspect: number): void {
    if (this.locals.length > 1) {
      for (const L of this.locals) L.rig.resize(aspect * L.view.w);
      return;
    }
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
        taken: Math.round(f.stats.taken),
        skillCombos: f.stats.skillCombos,
        ringOuts: f.stats.ringOuts,
        ultimates: f.stats.ultimates,
        wallKicks: f.stats.wallKicks,
        pursuits: f.stats.pursuits,
        hazardKOs: f.stats.hazardKOs,
        items: f.stats.items,
        perfects: f.stats.perfects,
        spikes: f.stats.spikes,
        skyChases: f.stats.skyChases,
        airHits: f.stats.airHits,
      }));
  }

  dispose(): void {
    this.ultra?.dispose();
    this.ultra = null;
    this.photo?.dispose();
    this.debug.dispose();
    this.photo = null;
    this.mode.dispose?.();
    for (const e of this.effects) e.dispose?.();
    this.projectiles.clear();
    for (const f of this.fighters) f.dispose();
    this.props.dispose();
    this.hazards.dispose();
    this.items.dispose();
    this.weather.dispose();
    this.vfx.dispose();
    disposeObject(this.scene);
    this.physics.dispose();
    this.hud.detach();
  }
}
