# Changelog

Newest first. Each release is published as a Mac app on the repository's GitHub Releases page.

## 4.4.0

- Ultra graphics rebuilt: displaced mountains, volcanoes and mesas, procedural textures with surface normals,
  instanced alpha-cut foliage and grass, soft shadows, subsurface light on fighters and leaves, planar reflections,
  rippling water and flowing lava, volumetric fog, and emissive details with bloom tuned for each arena.
- Big explosions keep their colour on Ultra instead of burning out to white.
- Ultra lowers its render resolution by itself when the frame rate drops.
- Fixed the black square that could cover the screen on Medium, High and Ultra.
- The Ultra graphics are in the phone version too. Phones still start on Medium and only use Ultra if you pick it.

## 4.3.1

- Fixed the black square that could cover the screen on Medium, High and Ultra graphics, on phones and on the Mac.
  Glow trails could produce an invalid pixel at their edges, and bloom spread it over the picture. The effect
  shaders are corrected, and bloom now ignores invalid pixels from any source.

## 4.3.0

- Phone and tablet version (`npm run build:mobile`): on-screen stick and buttons with live cooldowns, a HUD and menus
  laid out for a small landscape screen, a camera that follows the nearest enemy, automatic graphics quality, and
  pausing when you switch apps. It installs to the Home Screen and starts offline. The Mac app is unchanged.

## 4.2.0

- The Fighter Creator is gone: the creator screen, custom fighters, the Forge ability library and its icons,
  and the Inventor achievement (45 achievements now). Saved creator slots in old settings are dropped on load.
- The Fighters tab tile that opened the creator now opens Combo Trials in the Training Room.
- Code reorganised for easier upgrades: the stylesheet is split into numbered files under `src/styles/`,
  ability icons live in `src/ui/abilityIcons/` (toolkit, per-fighter recipes, combo icons, renderer), debug
  views moved to `src/debug/`, and `docs/ARCHITECTURE.md` plus `CLAUDE.md` describe the layout.

## 4.1.0

- Spring-driven animation and rebuilt ability visuals (impact stars, slash arcs, scorch decals, new
  projectile models).
- New interface theme: smoked glass, blade-cut corners, the previewed fighter's colour as the accent, and
  the bundled Archivo typeface.
- Searing Gaze (Orion) lasts 0.8 s less and gently steers toward the nearest enemy in a 14° cone.
- Softer particles near the camera.

## 4.0.x

- 4.0.1 ships the Linux-built Mac app as a .zip.
- 4.0.0: air combat (Sky Chase, aerial strings, spikes,
  Rising Knee, Hammer Spike, Perfect Impact), combo trials and the combo camera.

## 3.0.0

- Ferra and Calla, Versus modes with teams, items and mutators, the shop, emotes, daily challenges, photo mode
  and per-stage music.

## 2.0.0

- Arcade, Survival, progression, skins, the tutorial, four new stages with hazards and weather, KO cinematics
  and the announcer.

## 1.9.0

- Acrobatic movement, skill combinations and the Combo List.
