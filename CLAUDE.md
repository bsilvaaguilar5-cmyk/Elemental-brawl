# Elemental Brawl: notes for upgrades

Read `docs/ARCHITECTURE.md` first: it maps every folder and says where new code goes.

## Rules

- Keep files focused. When a file passes about 1,500 lines, split it into a folder with an `index.ts` so
  existing imports keep working (see `src/ui/abilityIcons/`).
- Balance numbers live in `src/config/characters.ts`, never inline in kits.
- Styles go in the matching numbered file in `src/styles/`; later files win ties, so order matters.
- Every ability, awakening, ultimate and combo has its own unique icon.
- Names, characters and moves are original. Do not borrow names, characters or terms from existing games
  or anime.
- Never write a model identifier into the repository.

## Upgrade checklist

1. Make the change in the folder `docs/ARCHITECTURE.md` points to.
2. `npx tsc --noEmit -p .` and `npm run build` must both pass.
3. Run a bot match (`?autotest=ffa&speed=4`) and open the screens you touched; check the console is clean.
4. Update `README.md` (player-facing guide), `docs/ROSTER.md` (moves) and `docs/CHANGELOG.md`.
5. Bump `version` in `package.json` and `package-lock.json` (the hub shows it).
6. Commit on the working branch, push, then dispatch `.github/workflows/release.yml` with the version
   (`linux_publish=true`) so the Mac app lands on GitHub Releases.
