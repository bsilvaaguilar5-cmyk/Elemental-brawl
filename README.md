# Elemental Brawl

A fast, close-range 3D battlegrounds brawler with elemental powers. Fights are built on acrobatic combo
strings, directional dashes, blocking, grabs, air juggles and big knockback finishers that slam rivals into the
floor and the arena dome. Fourteen original fighters battle on a floating stone plaza above the clouds at sunset.
Every model, texture, icon and sound is generated in code; the project needs zero asset downloads.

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

| Keyboard + mouse | DualSense | Action |
| --- | --- | --- |
| WASD | Left stick | Move |
| Mouse | Right stick | Camera |
| Left click (or E) | □ | Light attack: 4-hit combo |
| R | △ | Heavy: a guard-breaking launcher |
| T | R1 | Grab: unblockable throw |
| Space | ✕ | Jump, then double jump. As Orion: hold to fly up |
| Q | ○ | Dash: forward lunge, side cartwheel, backflip, air dash. Sprint + dash slides |
| Q while comboed | ○ while comboed | **Evasive**: break out of a combo or grab (long cooldown) |
| F (or right click) | L1 | Block (front only; heavies and grabs break through) |
| 1 2 3 4 | L2 + □ △ ○ ✕ | Abilities 1-4 |
| G | R2 | Awaken when the meter is full; press again while awakened for the Ultimate |
| Shift (or W + W) | L3 | Sprint |
| Middle click / Tab | R3 | Lock-on |
| C or Ctrl | D-pad ↓ | Crouch (downslam finisher) · fly down as Orion |
| Esc | Options | Pause |

**Finishers:** the 4th hit of the combo knocks back by default. Hold jump for an **uppercut** that launches
the target and carries you up after them, or hold crouch (or attack from the air) for a **downslam** that
spikes them into the floor. A landed basic hit cancels straight into heavy, grab or any ready ability.

Plug in a DualSense (USB or Bluetooth) and press any button: menus, the HUD and the controls page switch to
PlayStation glyphs automatically and back to keys when you touch the keyboard. The controller vibrates on hits
taken, heavy hits landed and ultimates. Settings has vibration on/off, stick sensitivity and stick deadzone.

Trackpad players: set **Camera → Lock-on** in Settings and use **E** for M1.

### Local 1v1 (couch)

Two players share one Mac on a split screen. Each camera stays locked on the rival, so nobody needs the mouse.
Pick each player's input on the **Local 1v1** panel (Play tab): the left or right half of the keyboard, or a gamepad.

| Action | P1 keyboard (left) | P2 keyboard (right) | Gamepad |
| --- | --- | --- | --- |
| Move | W A S D | Arrows | Left stick |
| Jump / fly up | Space | K | ✕ |
| Light attack | E | J | □ |
| Heavy | R | H | △ |
| Grab | T | ' | R1 |
| Block | F | ; | L1 |
| Dash / Evasive | Q | L | ○ |
| Abilities 1-4 | 1 2 3 4 | U I O P | L2 + □ △ ○ ✕ |
| Awaken / Ultimate | G | Y | R2 |
| Sprint | Left Shift (or W + W) | M (or ↑ + ↑) | L3 |
| Crouch / fly down | C | N | D-pad ↓ |
| Pause | Esc | Esc | Options |

## The roster

Every fighter has a **unique resource meter**, a **signature status** and five abilities built around its own
mechanic; no two abilities work the same way. The full design sheet, with each ability's role, is in
[`docs/ROSTER.md`](docs/ROSTER.md).

| Fighter | Element | Style | Resource | Abilities | Ultimate |
| --- | --- | --- | --- | --- | --- |
| Vesta Ashgrove, *The Kindler* | Fire | Rushdown | Heat → Overheat | Flare Jab, Rising Flame, Blaze Barrage, Flame Wheel | Supernova |
| Nerissa Vale, *The Undertow* | Water | Control | Tide | Riptide, Tide Lash, Undertow Kick, Still Water | Tidal Crush |
| Gorran Flint, *The Bulwark* | Earth | Tank | Grit | Landslide Charge, Quake Wave, Rock Bottom, Bedrock | Avalanche |
| Juno Voss, *The Livewire* | Lightning | Speed | Static pips | Arc Dash, Overload Palm, Thunder Knee, Volt Flurry | Thunderhead |
| Tamsin Reed, *The Crosswind* | Wind | Aerial | Gale | Tailwind, Updraft, Cyclone Kick, Downburst | Tempest Rush |
| Halvard Rime, *The Stillpoint* | Frost | Defender | Glacier Armor | Shield Bash, Ice Pillar, Glacial Lock, Frozen Mirror | Blizzard Prison |
| Vesper Kade, *The Eclipse* | Shadow | Trickster | Umbra | Shadow Swap, Night Rend, Shadow Grasp, Fade | Eclipse Execution |
| Briar Thornwood, *The Overgrowth* | Nature | Controller | Growth stages | Grapple Vine, Root Eruption, Strangle Vine, Thornskin | Worldroot Crush |
| Kaelen Voss, *The Phase Runner* | Plasma | Striker | Flux charges | Phase Blink, Plasma Snare, Ion Lance, Flux Rupture | Supercollider |
| Sora Vance, *The Resonant* | Sound | Disruptor | Tempo (beat) | Sonic Boom, Silence Shriek, Resonant Strike, Doppler Dash | Crescendo |
| Magnus Golem, *The Prism Bastion* | Crystal | Juggernaut | Crystal Integrity | Prism Aegis, Quartz Catapult, Mirror Shards, Crystal Lance | Titanform |
| Zephyrine Nightshade, *The Gravity Weaver* | Void | Technical | Void | Gravity Well, Void Dive, Gravity Crush, Rift Recall | Collapse |
| Orion Vance, *The Paragon* | Force | **Overpowered** | Solar | Rocket Punch, Searing Gaze, Piston Barrage, Planet Breaker | Worldbreaker |
| Super Mateo Potato, *The Spectrum* | Prism (all) | **Overpowered** | Element wheel | Rainbow Dash, Prism Cannon, Element Shift, Spud Meteor | Infinite Spectrum |

Ability types: **Rush**, **Launcher**, **Grab** (goes through blocks and counters), **Flurry**, **Slam**,
**Counter** (a whiffed counter is punishable), **Beam**, **Projectile** (reflectable by Prism Aegis) and
**Shield** (barriers, absorbs and buffs).

**Statuses:** Burn (stacking damage ticks) · Soaked (extra knockback) · Cracked (extra damage taken) ·
Shocked (next hit stuns; Overload stuns longer) · Chilled (slow) · Frostbite (three stacks freeze solid) ·
Winded (no jumping) · Hexed (half meter gain) · Rooted (no movement) · Silenced (no abilities) ·
Grounded (heavy gravity, no jumping or dashing) · Crystallized (encased; the next hit shatters for bonus
damage) · Ionized (the next hit deals bonus damage).

**Reactions:** Soaked + Lightning = Conduct · Chilled + Fire = Thaw · Burn + Wind = Flare · Cracked + Earth = Shatter.

The **Ultimate meter** fills as you deal and take damage. Full meter → Awaken for a powered-up state; press
again to unleash the ultimate (with slow motion, a camera punch-in and a distortion ripple).

**Orion Vance** and **Super Mateo Potato** are deliberately overpowered flying heroes. Hold **Space** to rise,
**C/Ctrl** to descend, and sprint while airborne to fly along your aim. They are player-only, so bots never
pick them at random. Mateo leaves a rainbow contrail and rotates through six elemental stances.

### Fighter Creator

**Customise → Fighter Creator** (also on the Fighters tab) builds your own fighters across **eight save
slots**. Ten tabs cover every part of the fighter:

- **Identity:** name and title (🎲 rolls either), any of the 13 elements, six **archetype templates**
  (Speedster, Juggernaut, Zoner, Grappler, Trickster, Controller) and **Inspired by**, which borrows a roster
  fighter's element, colours and kit as a starting point.
- **Body:** lean, standard or heavy frame, plus sliders for height, bulk, head, arms and legs (bigger
  fighters are heavier to knock away), six fighting styles for the basic combo, and skin tone.
- **Face, Hair, Outfit, Gear:** eyes (including glowing eyes), facial hair, face markings, masks, eyewear,
  11 hairstyles, hats, chest emblems, glowing element seams, hands, shoulders and back items (capes, scarves,
  energy wings, jetpack, banner, halo ring). Every colour has curated swatches plus hue, vividness and shade
  sliders for any colour.
- **Aura:** particles that drift around you in battle, in any colour.
- **Moves:** a five-slot loadout and a searchable ability library filtered by type and by fighter. Picking a
  move that is already equipped swaps the two slots, and the preview plays each move's animation.
- **Stats:** 17 points across Power, Speed, Defense, Vitality and Agility, with a radar chart and the exact
  in-battle numbers (health, speed, jump, damage dealt and taken, weight, dash recharge, air control).
- **Passive:** one of 12 signature passives such as Vampiric, Thorns, Second Wind, Momentum or Executioner.

The live 3D preview has showcase, idle, run, guard and victory poses, a face zoom and an Awakened toggle.
**Ctrl+Z / Ctrl+Y** undo and redo, **Ctrl+S** saves, and BACK warns before discarding unsaved changes.
**🎲 Random** rolls everything or just the look, body, moves or stats (left/right picks which). The
**Gallery** shows every slot with its portrait to edit, copy or delete, **Share** exports a code friends
can paste in, and **Test Room** drops you straight into the training room as your fighter. Saved fighters
join the fighter select (marked **YOU**) for every mode, and are kept with your settings.

### Combat feel

- **Input buffer:** attack, ability, dash and block presses made during recovery or hit-stop are held and
  fire on the first possible frame.
- **Burst Cancel:** block + dash during a move spends a quarter of the Ultimate meter to cancel its recovery.
- **Combo scaling:** long strings deal a little less damage and leave less hitstun, so juggles end.
- **Procedural animation:** spring-driven squash and stretch, hit flinches, acceleration lean and a
  mesh-jiggle shader on impacts, layered over the animation blend.
- **Impact feedback:** screen shake and camera recoil scale with damage; launched fighters crashing into the
  floor, props and each other make sounds sized by the actual Rapier contact force.
- **VFX:** GPU-instanced particles simulated in the vertex shader, gradient elemental trails, hex-lattice
  shield sparks, swirling vortex shaders and screen-space distortion ripples on ultimates.

## Modes

- **Free-for-All**: you vs up to 7 bots, first to 10 KOs.
- **1v1 Duel**: best of 3 rounds.
- **Training Room**: infinite-health dummy (idle / block / attack), combo damage and frame data.
- **Local 1v1**: two players on one screen, split down the middle, best of 3 rounds.

The main menu is a tabbed hub (Home, Play, Fighters, Customise) over a live, blurred arena brawl. It works
with the mouse, the keyboard (arrows / Enter / Esc, Q and E for tabs) or a controller (D-pad / ✕ / ○, L1 and
R1 for tabs).

An energy dome covers the arena, so nobody falls off. Fighters launched into it bounce back and take wall-slam
damage, launched fighters that hit the floor hard bounce off a crater, and props shatter when someone is
knocked through them.

Bots come in Easy, Medium and Hard. Ability glow uses an HDR bloom pass, which you can switch off in Settings.

## Tuning and adding characters

Every gameplay number lives in **`src/config/characters.ts`**: health, speeds, frame data, cooldowns,
damage, status durations, reaction bonuses and AI difficulty.

```
src/
  config/characters.ts     all balance numbers
  characters/<name>/       one folder per fighter (model.ts + index.ts kit)
  characters/registry.ts   roster list (add new fighters here)
  combat/                  shared combat system: fighter, hits, ability builders, projectiles, statuses
  render/                  toon shading, rig/animation, VFX, camera, sky
  world/                   physics, arena, destructible props
  ai/  game/  ui/  core/   bots, modes/match, menus/HUD, app/input/audio/settings
electron/                  main process + preload (settings persistence, fullscreen, quit)
scripts/                   icon generator and DMG build pipeline
```

To add another character, copy a character folder, give it numbers in `characters.ts` and list it in `registry.ts`.
A kit can define a `resource` meter (gains, decay and hooks into damage, cooldowns and speed) and an
`absorbHit` hook for barriers and soaks; draw its icons in `src/ui/abilityIcons.ts`.
