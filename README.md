# Elemental Brawl

A fast, close-range 3D battlegrounds brawler with elemental powers. Fights are built on acrobatic combo
strings and high-speed air combat: uppercut a rival into the sky, leap after them, juggle them with aerial
strings and Meteor Spike them off the floor, with Perfect Impacts for players who hit on the beat. Add flips,
dive kicks, wall kicks and pursuit dashes, blocking, grabs, skill combinations that unleash special variants,
and big knockback finishers that slam rivals into the floor and the arena dome. Sixteen original fighters battle across six arenas, from a sunset sky plaza to a lava caldera and a storm-wracked tower, with stage hazards and items, an Arcade ladder with a final boss, endless Survival, Team Battle, King of the Hill and Stock modes, a Custom Match screen with mutators, a guided tutorial, photo mode, and a progression system with levels, achievements, titles, skins, emotes, daily challenges and a shop.
Every model, texture, icon and sound is generated in code; the project needs zero asset downloads.

Built with **Vite + TypeScript + Three.js + Rapier**, wrapped as a native macOS app with **Electron**.

## Download

Grab the universal macOS build from the [Releases](../../releases) page: a
`Elemental-Brawl-<version>-mac-universal.zip` (double-click it to unzip) or, when it was built on a Mac, a
`Elemental-Brawl-<version>-universal.dmg` (open it). Drag **Elemental Brawl** to Applications.
The app is ad-hoc signed but not notarized, so the first launch needs right-click → **Open**
(on macOS 15+: System Settings → Privacy & Security → **Open Anyway**).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Run in the browser with hot reload (http://localhost:5173) |
| `npm run app` | Build and run inside Electron |
| `npm run dist` | Build the universal macOS app into `release/` (a `.dmg` on macOS, a `.zip` on Linux) |
| `npm run typecheck` | TypeScript check |
| `npm run icon` | Regenerate `build/icon.png` + `build/icon.icns` from code |

`npm run dist` uses electron-builder directly on macOS. On Linux it cross-builds: electron-builder makes both
architectures, `@electron/universal` merges them (needs `lipo` or `llvm-lipo`), `rcodesign` ad-hoc signs, and
`zip -y` packs the app with its symlinks and permissions. (Linux no longer makes a DMG: the only way there is an
ISO 9660 image, and recent macOS fails to copy apps out of those with Finder error -36.)
`.github/workflows/release.yml` (run it manually with a `version` input, or push a `v*` tag) builds the DMG on a macOS runner and publishes it as a GitHub Release; with `linux_publish` it publishes the Linux-built zip instead (for when macOS runners are unavailable).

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
| Ability, then ability | L2 + button, then another | **Skill combination**: the second slot glows gold and unleashes its special variant |
| Q in the air, then left click | ○ in the air, then □ | **Dive Kick** |
| Q right after a launch | ○ right after a launch | **Pursuit Dash** after the launched enemy |
| Space during a landed ability | ✕ during a landed ability | **Jump Cancel**: backflip out of the recovery |
| Space right after a launch | ✕ right after a launch | **Sky Chase**: leap up after the enemy you launched |
| Q, then R | ○, then △ | **Rising Knee**: a launcher out of a dash that lifts you with the target |
| R in the air | △ in the air | **Hammer Spike**: dive and hammer the target into the floor |
| Left click on the beat | □ on the beat | **Perfect Impact**: press each hit right as the last one lands |
| Space next to the dome in mid-air | ✕ next to the dome in mid-air | **Wall Kick** (twice per jump) |
| G | R2 | Awaken when the meter is full; press again while awakened for the Ultimate |
| Shift (or W + W) | L3 | Sprint |
| Middle click / Tab | R3 | Lock-on |
| B | D-pad ↑ | Emote (equip yours in the Shop) |
| C or Ctrl | D-pad ↓ | Crouch (downslam finisher) · fly down as Orion |
| Esc | Options | Pause |

**Finishers:** the 4th hit of the combo knocks back by default. Hold jump for an **uppercut** that launches
the target and carries you up with them, or hold crouch for a **downslam** that spikes them into the floor.
In the air the 4th hit is a **Meteor Spike** (or, holding jump, a **Sky Launch**). A landed basic hit cancels
straight into heavy, grab or any ready ability.

### Air combat

The core loop is launch, chase, juggle, spike:

- **Launch:** the uppercut finisher, Heavy, Rising Knee (heavy out of a dash) and launcher abilities send the
  target up. The uppercut and Rising Knee carry you up alongside them.
- **Chase:** press jump right after a launch for a **Sky Chase**, a homing leap up to the target (it also works
  as a jump cancel out of any hit that landed). Dashing instead still gives the Pursuit Dash.
- **Juggle:** basic hits in the air home in on a juggled target and keep you both floating between hits, so a
  full four-hit string fits in the air; a landed uppercut cancels straight into it. Abilities that hit an
  airborne target while you're airborne hold you up too.
- **Spike:** the 4th air hit is a **Meteor Spike** that slams the target off the floor so they bounce back up
  for more; **Hammer Spike** (heavy in the air) does the same from above. Hold jump on the 4th air hit for a
  **Sky Launch** instead and go again.
- **Perfect Impact:** press each basic hit right as the last one lands (a rhythm, not mashing: a press before
  the current hit lands doesn't count) for a heavy, meter-building blow with its own flash and sound.

Juggles stay fair: air hangs run out after nine air hits, combo scaling cuts damage and hitstun on long
strings, and the target can always Evasive out. Bots use every part of the loop.

**Hitboxes** are capsules: a strike reaches from the attacker's chest along the move's arc, tilting up or down
toward an airborne or downed target, plus the striking limb itself, tested against each fighter's body capsule
(which tips over with a ragdolled body and grows with big bosses). Fast lunges are swept between frames. Turn on
**Settings → Show Hitboxes** (or press **H** in the Training Room) to see them.

The **combo camera** pulls back, tilts up and leans toward the target while you juggle, so both fighters stay
in frame.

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
| Vesta Ashgrove, *The Kindler* | Fire | Rushdown | Heat → Overheat | Meteor Heel, Rising Flame, Blaze Barrage, Flame Wheel | Supernova |
| Nerissa Vale, *The Undertow* | Water | Control | Tide | Riptide, Tide Lash, Breaker Handspring, Still Water | Tidal Crush |
| Gorran Flint, *The Bulwark* | Earth | Tank | Grit | Landslide Charge, Moonsault Press, Rock Bottom, Bedrock | Avalanche |
| Juno Voss, *The Livewire* | Lightning | Speed | Static pips | Arc Dash, Storm Scissors, Thunder Knee, Volt Flurry | Thunderhead |
| Tamsin Reed, *The Crosswind* | Wind | Aerial | Gale | Tailwind, Updraft, Cyclone Kick, Downburst | Tempest Rush |
| Halvard Rime, *The Stillpoint* | Frost | Defender | Glacier Armor | Shield Bash, Pillar Vault, Glacial Lock, Frozen Mirror | Blizzard Prison |
| Vesper Kade, *The Eclipse* | Shadow | Trickster | Umbra | Shadow Swap, Night Rend, Crescent Flip, Fade | Eclipse Execution |
| Briar Thornwood, *The Overgrowth* | Nature | Controller | Growth stages | Grapple Vine, Thorn Pinwheel, Strangle Vine, Thornskin | Worldroot Crush |
| Kaelen Voss, *The Phase Runner* | Plasma | Striker | Flux charges | Phase Blink, Plasma Snare, Ion Lance, Flux Rupture | Supercollider |
| Sora Vance, *The Resonant* | Sound | Disruptor | Tempo (beat) | Sonic Somersault, Silence Shriek, Resonant Strike, Doppler Dash | Crescendo |
| Magnus Golem, *The Prism Bastion* | Crystal | Juggernaut | Crystal Integrity | Prism Aegis, Geode Cannonball, Mirror Shards, Crystal Lance | Titanform |
| Zephyrine Nightshade, *The Gravity Weaver* | Void | Technical | Void | Gravity Well, Void Dive, Orbit Kick, Rift Recall | Collapse |
| Ferra Calloway, *The Lodestar* | Metal | Grappler | Charge | Lodestone Yank, Scrap Cyclone, Repulsor Pulse, Railspike Drop | Magnetar Crush |
| Calla Inkwright, *The Calligrapher* | Ink | Zoner | Inspiration → Masterstroke | Brush Dash, Ink Serpent, Splash Canvas, Grand Stroke | Masterpiece |
| Orion Vance, *The Paragon* | Force | **Overpowered** | Solar | Rocket Punch, Searing Gaze, Piston Barrage, Planet Breaker | Worldbreaker |
| Super Mateo Potato, *The Spectrum* | Prism (all) | **Overpowered** | Element wheel | Rainbow Dash, Rainbow Rave, Element Shift, Spud Meteor | Infinite Spectrum |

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

### Acrobatics and skill combinations

Movement is built for acrobatic, fast-paced fights:

- **Flip jumps:** the double jump flips toward the stick (front flip, backflip or side flip).
- **Dive Kick:** air dash, then attack, to dive heel-first at the target. It spikes airborne enemies, knocks
  grounded ones down and bounces you back up with your air jump and air dash restored.
- **Pursuit Dash:** dash right after launching someone to home in on them through the air and keep the juggle going.
- **Jump Cancel:** jump during the recovery of an ability that hit to backflip straight out of it.
- **Wall Kick:** jump next to the arena dome in mid-air to kick off it (twice per jump, air dash restored).
- Dashes recharge 15% faster than before and air control is tighter.

Eleven abilities were replaced with acrobatic ones (Meteor Heel, Breaker Handspring, Moonsault Press, Storm
Scissors, Pillar Vault, Crescent Flip, Thorn Pinwheel, Sonic Somersault, Geode Cannonball, Orbit Kick and
Rainbow Rave), and many others now flip, corkscrew or spin (Rising Flame's somersault, Rocket Punch's and Ion
Lance's corkscrews, Volt Flurry's spinning kicks, Blaze Barrage's butterfly-kick finisher).

**Skill combinations:** use one skill, then a second one while the first is recovering (or within 0.9 s after it
ends), and the second becomes a **special variant**. Its HUD slot glows gold and shows the combo's own icon while
the combo is ready, and the combo takes over that slot's cooldown. Every fighter has three; the **Combo List**
(main menu → Fighters → Combo List, or the pause menu) lists every fighter's combinations with their keys, plus
the shared acrobatics. Bots use combos, pursuit dashes and dive kicks too.

| Fighter | First ▸ second | Combo |
| --- | --- | --- |
| Vesta | Rising Flame ▸ Meteor Heel | **Phoenix Drop** |
| Vesta | Flame Wheel ▸ Blaze Barrage | **Inferno Rave** |
| Vesta | Meteor Heel ▸ Rising Flame | **Solar Flare** |
| Nerissa | Riptide ▸ Tide Lash | **Maelstrom Lash** |
| Nerissa | Breaker Handspring ▸ Riptide | **Undertow Snap** |
| Nerissa | Still Water ▸ Breaker Handspring | **Geyser Spring** |
| Gorran | Rock Bottom ▸ Moonsault Press | **Summit Splash** |
| Gorran | Bedrock ▸ Landslide Charge | **Boulder Roll** |
| Gorran | Moonsault Press ▸ Rock Bottom | **Mountain Driver** |
| Juno | Thunder Knee ▸ Volt Flurry | **Skyfall Rave** |
| Juno | Arc Dash ▸ Thunder Knee | **Rebound Knee** |
| Juno | Storm Scissors ▸ Arc Dash | **Chain Overload** |
| Tamsin | Updraft ▸ Cyclone Kick | **Sky Cyclone** |
| Tamsin | Tailwind ▸ Downburst | **Falcon Dive** |
| Tamsin | Cyclone Kick ▸ Updraft | **Twister Launch** |
| Halvard | Frozen Mirror ▸ Pillar Vault | **Mirror Spire** |
| Halvard | Pillar Vault ▸ Glacial Lock | **Iceberg Suplex** |
| Halvard | Glacial Lock ▸ Shield Bash | **Glacier Ram** |
| Vesper | Shadow Swap ▸ Night Rend | **Backstab Frenzy** |
| Vesper | Fade ▸ Crescent Flip | **Eclipse Flip** |
| Vesper | Crescent Flip ▸ Shadow Swap | **Moonfall Swap** |
| Briar | Grapple Vine ▸ Thorn Pinwheel | **Vine Cyclone** |
| Briar | Strangle Vine ▸ Grapple Vine | **Sling Kick** |
| Briar | Thornskin ▸ Thorn Pinwheel | **Bramble Storm** |
| Orion | Rocket Punch ▸ Piston Barrage | **Meteor Barrage** |
| Orion | Planet Breaker ▸ Rocket Punch | **Rebound Rocket** |
| Orion | Piston Barrage ▸ Searing Gaze | **Point-Blank Gaze** |
| Kaelen | Phase Blink ▸ Ion Lance | **Phase Lance** |
| Kaelen | Ion Lance ▸ Flux Rupture | **Flux Pinwheel** |
| Kaelen | Flux Rupture ▸ Phase Blink | **Quantum Flip** |
| Sora | Doppler Dash ▸ Resonant Strike | **Sonic Rebound** |
| Sora | Resonant Strike ▸ Silence Shriek | **Feedback Shriek** |
| Sora | Sonic Somersault ▸ Doppler Dash | **Mach Chase** |
| Magnus | Crystal Lance ▸ Mirror Shards | **Shatter Lance** |
| Magnus | Prism Aegis ▸ Geode Cannonball | **Prism Comet** |
| Magnus | Geode Cannonball ▸ Crystal Lance | **Vaulting Lance** |
| Zephyrine | Gravity Well ▸ Orbit Kick | **Accretion Disc** |
| Zephyrine | Orbit Kick ▸ Void Dive | **Slingshot Meteor** |
| Zephyrine | Rift Recall ▸ Orbit Kick | **Rift Orbit** |
| Ferra | Lodestone Yank ▸ Railspike Drop | **Lodestar Drop** |
| Ferra | Scrap Cyclone ▸ Repulsor Pulse | **Shrapnel Nova** |
| Ferra | Railspike Drop ▸ Lodestone Yank | **Recall Strike** |
| Calla | Brush Dash ▸ Grand Stroke | **Upward Flourish** |
| Calla | Ink Serpent ▸ Splash Canvas | **Serpent Pool** |
| Calla | Splash Canvas ▸ Brush Dash | **Drag the Paint** |
| Mateo | Rainbow Dash ▸ Rainbow Rave | **Double Rainbow** |
| Mateo | Element Shift ▸ Rainbow Dash | **Prism Shift Dash** |
| Mateo | Rainbow Rave ▸ Spud Meteor | **Spud Spike** |

Custom fighters unlock a combo whenever they carry both of its skills, including eight Forge pairs built in their
own element: Spiral Ascent ▸ Comet Drop = **Meteor Spiral**, Chain Hook ▸ Element Barrage = **Hook Rush**, Flash Step ▸ Breaker Fist = **Blindside Breaker**, Rising Pillar ▸ Spiral Ascent = **Pillar Rider**, Burst Suplex ▸ Comet Drop = **Suplex Comet**, Afterimage ▸ Surge Dash = **Phantom Surge**, Vortex Snare ▸ Nova Pulse = **Implosion Nova**, Element Bolt ▸ Flash Step = **Bolt Step**.

### Fighter Creator

**Customise → Fighter Creator** (also on the Fighters tab) builds your own fighters across **eight save
slots**. Ten tabs cover every part of the fighter:

- **Identity:** name and title (🎲 rolls either), any of the 13 elements, nine **archetype templates**
  (Speedster, Juggernaut, Zoner, Grappler, Trickster, Controller, Elementalist, Forge Warrior, Guardian), twelve
  **look presets** (Shadow Ninja, Holy Knight, Arch Wizard, Rockstar, Champion, Demon Lord, Seraph, Fox Spirit,
  Cyborg, Wandering Samurai, Grim Reaper, Clockwork Mage) and **Inspired by**, which borrows a roster
  fighter's element, colours and kit as a starting point.
- **Body:** lean, standard or heavy frame, plus sliders for height, bulk, head, arms and legs (bigger
  fighters are heavier to knock away), six fighting styles for the basic combo, and skin tone.
- **Face and Hair:** normal, narrow, big, fierce or glowing eyes, facial hair, markings, masks (including a
  fox mask and a skull), eyewear (goggles, monocle and more), 11 hairstyles, animal ears (cat, fox, bear,
  bunny, pointed) and 15 hats, from caps and crowns to wizard, top and straw hats, headphones and a flower
  crown.
- **Outfit and Gear:** top, trim and gear colours, outfit patterns (stripes, two-tone, open vest, chevron),
  belts (including a title belt and a martial sash), footwear (combat, armored and rocket boots), chest
  emblems, glowing seams, hands (gold rings, boxing mitts, claws...), shoulders, tails that sway as you move
  (cat, fox, dragon, devil, robot) and back items: capes, scarves, energy, feather and bat wings, a jetpack,
  banner, halo ring, sheathed sword, round shield and a spinning clockwork gear. Every colour has curated
  swatches plus hue, vividness and shade sliders.
- **Aura:** 20 particle styles (embers, flames, sparks, storm, swirl, orbs, wisps, petals, leaves, bubbles,
  pixels, stardust, snowfall, smoke, hearts, runes, music, void pull, prism, shards) with two colours,
  density, size and speed sliders, where the particles come from (whole body, feet, fists, head or back) and
  a ground effect under your feet (glow ring, rune circle, starburst, light pool, cracks, hex grid). The aura
  is part of the fighter's model, so it shows live on the creator pedestal, on fighter select and in every
  match, trails behind you as you run and flares up when you Awaken.
- **Moves:** a five-slot loadout and a searchable library filtered by type and by owner. The **Forge** adds
  21 abilities and 4 ultimates found nowhere else. Each one is built in your own element, so its colours,
  effects and status (Burn, Shock, Frostbite...) change with it:
  - Ranged: Element Bolt, Rapid Volley, Ground Wave, Vortex Snare, Chain Hook, Element Beam.
  - Melee: Surge Dash, Flash Step, Comet Drop, Spiral Ascent, Burst Suplex, Element Barrage, Breaker Fist.
  - Area: Nova Pulse, Rising Pillar.
  - Defence and support: Orbit Guard, Mirror Counter, Element Barrier, Battle Cry, Restoring Bloom, Afterimage.
  - Ultimates: Cataclysm, Elemental Tempest, Thousand Fists, Final Beam.
  The 44 roster abilities and 11 roster ultimates are still there to borrow. Picking a move that is already
  equipped swaps the two slots, and the preview plays each move's animation.
- **Stats:** 17 points across Power, Speed, Defense, Vitality and Agility, with a radar chart and the exact
  in-battle numbers.
- **Passive:** one of 18 signature passives: Vampiric, Thorns, Second Wind, Momentum, Glass Cannon, Iron Skin,
  Combo Master, Elemental Edge, Quick Charge, Skywalker, Adrenaline, Executioner, Berserker, Regeneration,
  Counterpunch, Overcharge, Warded and Opener.

The live 3D preview has showcase, idle, run, guard and victory poses, a face zoom, an Awakened toggle and a
spin toggle. **Ctrl+Z / Ctrl+Y** undo and redo, **Ctrl+S** saves, and BACK warns before discarding unsaved
changes. **🎲 Random** rolls everything or just the look, aura, body, moves or stats (left/right picks which).
The **Gallery** shows every slot with its portrait to edit, copy or delete, **Share** exports a code friends
can paste in (older codes still load), and **Test Room** drops you straight into the training room as your
fighter. Saved fighters join the fighter select (marked **YOU**) for every mode, and are kept with your
settings.

### Look and feel (4.1)

- **Interface:** smoked dusk glass over the live arena with hairline edges, blade-cut corners and a streak of
  the fighter's element colour on whatever has focus. The accent follows the fighter you're previewing or
  playing. One typeface, Archivo, bundled with the game, used condensed for names and titles and wide for numbers.
- **Animation:** joints follow their poses through springs, so arms and legs trail the body and settle with a
  little overshoot. Fighters look at their opponent, crouch into strikes and drive their hips through them,
  bounce in their guard, and react to hits by where the blow came from.
- **Abilities:** soft glowing sparks and embers, noise-edged smoke, layered element impacts with impact stars,
  slash arcs on strikes, floor scorches and cracks from slams, energy gathering before abilities fire, and
  rebuilt projectile models (energy orbs, crescent blades, water bubbles, boulders, energy tethers).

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

- **Arcade**: a six-fight ladder across the stages (duels, a two-on-one, a fight against your own shadow)
  that ends with a giant three-phase **Eclipse** boss on the Eclipse Throne. Each fight opens on a VS card
  and is scored on health left, speed, combos and perfects; a lost fight can be continued, at the cost of
  final rank (S to D). The ladder ramps up from the difficulty you pick.
- **Survival**: endless waves with one life. A breather and some health between waves, an Elite boss every
  fifth wave, and foes that hit harder the longer you last. Your best wave is saved.
- **Team Battle**: three on three with bot teammates (no friendly fire), first team to 15 KOs.
- **King of the Hill**: stand in the glowing zone to score; it moves every 30 seconds, and a contested hill
  scores for nobody. Bots play the objective.
- **Stock Battle**: three lives each, last fighter (or team) standing wins; once you are out you spectate a
  teammate.
- **Custom Match**: every Versus rule in one screen: KOs, lives or the hill; up to four teams; 2–8 fighters;
  goal; time limit; bot difficulty; item frequency; and eight mutators (Low Gravity, Turbo, Glass Cannon,
  Regeneration, Meter Rush, Giants, Big Heads, Hazard Frenzy).
- **Free-for-All**: you vs up to 7 bots, first to 10 KOs.
- **1v1 Duel**: best of 3 rounds.
- **Training Room**: infinite-health dummy (idle / block / attack), combo damage, frame data, the hitbox view
  (**H**) and seven **combo trials** (**N** to cycle): Launch & Follow, Meteor Drop, Sky Chase, Knee Lift, Skill
  Juggle, Perfect Rhythm and Stairway. Each lists its route and ticks steps off as they land; clears are saved.
- **Local 1v1**: two players on one screen, split down the middle, best of 3 rounds.
- **Tutorial**: fifteen guided steps on a practice dummy (movement, attacks, heavy, launching and air
  strings, spikes, Perfect Impact, grab, abilities, a skill combination, blocking, Awakening and the
  Ultimate), with the real key or button names.

**Items** drop onto the arena in Versus matches (and Custom Match lets you set how often): Health Orbs, Element
Cores (+50 meter), Swift Boots (haste), Power Gauntlets (+30% damage), Aegis Shells (half damage taken),
Hourglasses (reset cooldowns) and Storm Charms (lightning on the nearest foes). Timed power-ups show next to
your status icons.

**Photo mode** (pause menu) freezes the match under a free camera: drag to look, WASD / Q / E to fly, scroll
to zoom, six filters, and **P** saves a PNG (into Pictures/Elemental Brawl in the desktop app).

The KO that decides a match plays out in slow motion with an orbiting camera shot, and an announcer calls
out first blood, multi-KOs, KO streaks, revenge, shutdowns and long combos (on screen, and spoken with the
system voice unless you switch it off in Settings).

## Stages

Every arena is the same 28 m disc under the dome, each with its own sky, light, floor, props, weather and
hazards. Pick one (or Random) in the fighter-select footer, and switch hazards off there if you prefer.

| Stage | Weather | Hazards |
| --- | --- | --- |
| **Sky Plaza** | Sunset clouds | None |
| **Ember Caldera** | Rising embers | Lava vents mark the floor, then erupt: launch and Burn |
| **Frostfall Lake** | Snow, aurora | Falling icicles (Frostbite); the outer ring is slick ice |
| **Storm Spire** | Rain, lightning | Lightning strikes marked spots (Shocked); wind gusts push everyone |
| **Verdant Ruins** | Fireflies | Bounce mushrooms fling you skyward; healing blossoms bloom |
| **Eclipse Throne** | Violet motes | None (unlocks when you clear Arcade) |

Each stage has its own battle music: tempo, key, chord progression and instruments.

Every hazard is telegraphed before it hits, hits everyone (bots on higher difficulties step out of the
way), and a KO it causes counts for whoever hit the victim last.

## Progression

Your profile (Customise → Profile) keeps lifetime stats, XP and level, 46 achievements, titles and skins.
Every match pays XP for playing, winning, KOs, damage, reactions, skill combinations and long combos, plus
Arcade score and Survival waves; the results screen shows each line, the level bar filling and anything
new you unlocked. Achievements award titles (shown on results) and skins: nine colour schemes (Classic,
Rival, Champion Gold, Eclipse, Glacier, Magma, Wildgrowth, Stormcaller, Prism) that any fighter can wear,
picked under the preview in fighter select.

Every match also pays **Shards**. Three **daily challenges** (new ones at local midnight) pay extra, and the
**Shop** (Customise tab) sells six more skins, eight emotes and titles. Equip an emote there and press **B**
(D-pad ↑) in a match; your fighter also plays it after the winning KO.

The main menu is a tabbed hub (Home, Play, Fighters, Customise) over a live, blurred arena brawl. It works
with the mouse, the keyboard (arrows / Enter / Esc, Q and E for tabs) or a controller (D-pad / ✕ / ○, L1 and
R1 for tabs). On every fighter grid you pick a fighter by clicking it (or Enter / ✕); hovering or moving the
focus only highlights, so the pick never changes on the way to the FIGHT button.

An energy dome covers the arena, so nobody falls off. Fighters launched into it bounce back and take wall-slam
damage, launched fighters that hit the floor hard bounce off a crater, and props shatter when someone is
knocked through them.

Bots come in Easy, Medium and Hard. Ability glow uses an HDR bloom pass, which you can switch off in Settings.

## Graphics

Characters are chunky toy figures built from chamfered, softly shaded parts with faces (eyes with irises and
a glint, mouth, ears), fists with knuckles and thumbs, elbow and knee joints, clothing seams, hems,
toe caps and laces, plus each fighter's own signature details. They are cel shaded with a 4-step ramp, ink
outlines and a rim light that takes on the fighter's element colour while Awakened, and soft contact
shadows ground them on the arena and on the menu pedestals. The frame renders in HDR with bloom, a colour
grade (richer colour, cool shadows, warm highlights) and a soft vignette (the grade and vignette ride on the
bloom pipeline, so switching bloom off turns them off too). Settings → Quality offers Low,
Medium, High and **Ultra** (full Retina resolution and 4096 px shadow maps for strong GPUs).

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
  world/                   physics, stages, arena, props, hazards, weather
  ai/  game/  ui/  core/   bots, modes/match/arcade/tutorial/progress, menus/HUD, app/input/audio/settings
electron/                  main process + preload (settings persistence, fullscreen, quit)
scripts/                   icon generator and macOS build pipeline (DMG / zip)
```

To add another character, copy a character folder, give it numbers in `characters.ts` and list it in `registry.ts`.
A kit can define a `resource` meter (gains, decay and hooks into damage, cooldowns and speed) and an
`absorbHit` hook for barriers and soaks; draw its icons in `src/ui/abilityIcons.ts`.
