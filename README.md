# Elemental Brawl

A fast, physics-driven 3D arena brawler with elemental powers: short M1 combos, dashes, ragdoll
knockdowns, counters, elemental reactions and a big Awakening ultimate. Seven original fighters battle on a
floating stone plaza above the clouds at sunset. Every model, texture, icon and sound is generated in code;
the project needs zero asset downloads.

Built with **Vite + TypeScript + Three.js + Rapier**, wrapped as a native macOS app with **Electron**.

## Download

Grab the universal macOS installer (`Elemental-Brawl-<version>-universal.dmg`) from the
[Releases](../../releases) page, open it and drag **Elemental Brawl** to Applications.
The app is ad-hoc signed but not notarized, so the first launch needs right-click → **Open**
(on macOS 15+: System Settings → Privacy & Security → **Open Anyway**).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Run in the browser with hot reload (http://localhost:5173) |
| `npm run app` | Build and run inside Electron |
| `npm run dist` | Build the universal macOS `.dmg` into `release/` |
| `npm run typecheck` | TypeScript check |
| `npm run icon` | Regenerate `build/icon.png` + `build/icon.icns` from code |

`npm run dist` uses electron-builder directly on macOS. On Linux it cross-builds: electron-builder makes both
architectures, `@electron/universal` merges them (needs `lipo` or `llvm-lipo`), `rcodesign` ad-hoc signs, and
`xorriso` + [libdmg-hfsplus](https://github.com/fanquake/libdmg-hfsplus) produce the compressed DMG.
`.github/workflows/release.yml` (run it manually with a `version` input, or push a `v*` tag) builds the DMG on a macOS runner and publishes it as a GitHub Release.

## Controls

| Input | Action |
| --- | --- |
| WASD | Move (W + W or Shift to sprint) |
| Space | Jump. As Orion: hold to fly up |
| C or Ctrl | Fly down (Orion) |
| Left click (or E) | M1: 4-hit combo, the 4th hit launches |
| Q | Directional dash. While ragdolled: **Recover** (hold M1 to dash toward the enemy) |
| F (or right click) | Block, which only stops hits from the front |
| 1 2 3 4 | Skills |
| R | Special (counter stance) |
| G | Awaken when the meter is full; press again while awakened for the Ultimate |
| Mouse | Over-the-shoulder camera |
| Middle click / Tab | Lock-on toggle / cycle target |
| Esc | Pause |
| F11 / Ctrl+Cmd+F | Fullscreen |

Trackpad players: set **Camera → Lock-on** in Settings and use **E** for M1.

## The roster

| Fighter | Element | Style | Counter beats |
| --- | --- | --- | --- |
| Vesta Ashgrove, *The Kindler* | Fire | Rushdown | STRIKE, SWARM |
| Nerissa Vale, *The Undertow* | Water | Control | PROJECTILE, BLAST |
| Gorran Flint, *The Bulwark* | Earth | Tank | STRIKE, BLAST |
| Juno Voss, *The Livewire* | Lightning | Speed | PROJECTILE, SWARM |
| Tamsin Reed, *The Crosswind* | Wind | Aerial | STRIKE, ZONE |
| Halvard Rime, *The Stillpoint* | Frost | Zoner | PROJECTILE, ZONE |
| Orion Vance, *The Paragon* | Force | **Overpowered** | STRIKE, PROJECTILE, BLAST |

**Orion Vance** is a deliberately overpowered flying hero built around punches: 150 HP, a heavy-knockback
M1 string, Rocket Punch, Searing Gaze, Piston Barrage, Planet Breaker and the Worldbreaker ultimate. Hold
**Space** to rise, **C/Ctrl** to descend, and sprint while airborne to fly along your aim. He is player-only,
so bots never pick him at random.

Every ability has its own icon. Skill and special cooldowns run 2 seconds longer than in 1.0; dash and
ultimates keep their timings.

**Reactions:** Soaked + Lightning = Conduct · Chilled + Fire = Thaw · Burn + Wind = Flare · Cracked + Earth = Shatter.

## Modes

- **Free-for-All**: you vs up to 7 bots, first to 10 KOs. Ring-outs count.
- **1v1 Duel**: best of 3 rounds.
- **Training Room**: infinite-health dummy (idle / block / attack), combo damage and frame data.

Bots come in Easy, Medium and Hard. Ability glow uses an HDR bloom pass, which you can switch off in Settings.

## Tuning and adding characters

Every gameplay number lives in **`src/config/characters.ts`**: health, speeds, frame data, cooldowns,
damage, status durations, reaction bonuses and AI difficulty.

```
src/
  config/characters.ts     all balance numbers
  characters/<name>/       one folder per fighter (model.ts + index.ts kit)
  characters/registry.ts   roster list (add new fighters here)
  combat/                  shared combat system: fighter, hits, counters, statuses, projectiles, zones
  render/                  toon shading, rig/animation, VFX, camera, sky
  world/                   physics, arena, destructible props
  ai/  game/  ui/  core/   bots, modes/match, menus/HUD, app/input/audio/settings
electron/                  main process + preload (settings persistence, fullscreen, quit)
scripts/                   icon generator and DMG build pipeline
```

To add another character, copy a character folder, give it numbers in `characters.ts` and list it in `registry.ts`.
