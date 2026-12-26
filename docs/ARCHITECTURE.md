# Architecture

Elemental Brawl is a Vite + TypeScript game: Three.js draws it, Rapier runs the physics and Electron wraps
it as a desktop app. This page maps the code so you can find where a change belongs.

## Folder map

```
src/
  main.ts                  entry: reads URL flags, loads physics + settings, starts the App
  styles/                  every stylesheet, numbered in cascade order (index.ts imports them)
  config/characters.ts     every balance number: health, speeds, frame data, cooldowns, damage, AI difficulty
  characters/
    <name>/model.ts        a fighter's 3D model (built from rig parts)
    <name>/index.ts        a fighter's kit: skills, awakening, ultimate, combos, hooks
    registry.ts            the roster list; add new fighters here
    types.ts               CharacterDef / MoveDef / ComboDef shapes
    shared.ts  kitfx.ts    helpers shared by kits (combo linking, tethers, palettes)
    skins.ts               unlockable skins
  combat/
    fighter.ts             the Fighter: state machine, movement, attacks, hits, statuses
    melee.ts  common.ts    shared moves (basic string, heavy, throw, acrobatics)
    actions.ts             ability builders kits compose from
    projectiles.ts         moving hitboxes; fxmesh.ts caches their meshes
    combat.ts              hit resolution, reactions, knockback
    attackFx.ts            strike visuals (slashes, sparks)
    types.ts               ids and attack/status types
  render/                  toon shading, rig + animation (rig.ts, anims.ts), VFX (vfx.ts, fx2.ts,
                           gpuParticles.ts), auras, camera, sky, post-processing
    ultra/                 the Ultra quality setting: index.ts (builds and disposes it all), look.ts (art
                           direction per stage), textures.ts (baked tiling textures), terrain.ts, water.ts,
                           foliage.ts, surfaces.ts (floor and prop materials), softShadows.ts, skin.ts,
                           pipeline.ts (mirror and fog passes), governor.ts (automatic resolution)
  world/                   physics, stages, arena, dome, props, hazards, weather
  game/                    match flow (match.ts, modes.ts), Arcade, Versus, items, mutators,
                           tutorial, trials, progress/achievements, shop, photo mode, announcer
  ai/bot.ts                bot brains
  ui/
    menus.ts               every menu screen (hub, fighter select, settings, results, combo list...)
    hud.ts                 in-match HUD
    theme.ts               accent colour that follows the previewed fighter
    abilityIcons/          ability icons: pen.ts (drawing toolkit), fighters.ts (one recipe per
                           fighter slot), combos.ts (combo icons), index.ts (render + cache)
    icons.ts               element glyphs and type colours
    portraits.ts preview.ts  menu portraits and the 3D preview pedestal
    nav.ts dualsense.ts    keyboard/pad menu navigation, controller drawing
  core/                    App, input (keyboard, pads, touch, per-player sources), viewport (page size), audio, settings, profile data
  mobile/                  phone build only: on-screen controls, automatic quality, start-up
  debug/                   URL-flag debug views (?iconsheet, ?portraits, ?posesheet)
mobile/                    files served beside the phone build: web app manifest, icon, offline worker
electron/                  main process + preload (settings persistence, fullscreen, quit)
scripts/                   app icon generator and the macOS packaging pipeline
docs/                      ROSTER.md (every move), ARCHITECTURE.md (this page), CHANGELOG.md
.github/workflows/         release.yml builds the Mac app and publishes it to GitHub Releases
```

## Where new code goes

| Change | Put it in |
| --- | --- |
| A balance number | `src/config/characters.ts`; kits read numbers from there |
| A new fighter | copy a `src/characters/<name>/` folder, add numbers in `config/characters.ts`, list it in `registry.ts`, draw its icons in `ui/abilityIcons/fighters.ts`, add a row set to `docs/ROSTER.md` |
| A new skill combination | the fighter's `index.ts` (`linkCombos`) plus an icon in `ui/abilityIcons/combos.ts` |
| A move everyone shares | `combat/melee.ts` or `combat/common.ts` |
| A new visual effect | `render/vfx.ts` (meshes, shaders), `render/fx2.ts` (stars, slashes, decals) or `render/gpuParticles.ts` |
| Ultra scenery for a stage | an entry in `render/ultra/look.ts`; the other files read it |
| A new game mode or rule | `game/` (a new file per mode), wired through `game/modes.ts` and `game/match.ts` |
| A new stage | `world/stages.ts`, with props in `world/props.ts` and hazards in `world/hazards.ts` |
| A new menu screen | a `build<Name>()` method in `ui/menus.ts` and its `ScreenId` |
| New styles | the matching numbered file in `src/styles/`; a new area gets the next number and a line in `styles/index.ts` |
| Anything only phones need | `src/mobile/` and `styles/13-touch.css`; check `touch.enabled` in shared code. Read the page size from `core/viewport.ts`, never from `window` |
| An achievement | `game/progress.ts`, and update the count in the README |
| A debug view | `src/debug/` behind a URL flag checked in `main.ts` |

## Shader rule

Clamp the base of every `pow()` in a fragment shader: `pow(max(1.0 - x, 0.0), n)`. With antialiasing, values
interpolated across a triangle can land slightly outside their range at its edge, and `pow()` of a negative number
is an invalid pixel that bloom spreads over the screen. `finite3()` in `render/post.ts` is the safety net.

## Testing hooks

- `npx tsc --noEmit -p .` typechecks; `npm run build` bundles.
- `?autotest=ffa&char=vesta&bots=3&speed=4&norender=1` runs a bot-only match (see `parseAutoTest` in
  `main.ts`); `window.app` and `window.ebSettings` are exposed for scripted checks.
- Phone version: `npm run dev:mobile`, then `?touch` on a computer. Sizes in `vw` / `vh` follow the scaled page there.
- `?iconsheet` shows every ability icon, `?portraits` every portrait, `?posesheet` every pose.

## Ultra graphics

Everything in `render/ultra/` exists only while Quality is Ultra. `Match.applyUltra()` builds it when a match starts
or the setting changes, hides the classic scenery it replaces, and puts that back on the way out, so the lower
settings never pay for it. It is display only: collision still uses the plain arena shapes.
