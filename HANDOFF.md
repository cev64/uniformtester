# Uniform Lab: handoff

For the next agent. The older rounds are in git history (`git log -- HANDOFF.md`);
where they disagree with this file, this file wins.

## 1. What the user wants

- It should feel like the **uniform picker in Madden before a game**: a sleek, modern sports look,
  nothing that reads as generated.
- Every team's helmet, jersey, pants and socks match the real 2026 uniforms in every detail.
- The player, collars and shoulders look clean and real. **Pads stay slim**: bulky shoulders were
  called out as wrong for the modern NFL.
- Team logos are never drawn or traced. Only sourced art, or files the user supplies
  (`KC_LH.png`, the Chiefs' Lamar Hunt patch, is the user's own: keep it).

## 2. State

Rebuilt in this round: the player, the cloth and its folds, collars, the helmet, the stage and light,
the interface, and a photo check of all 32 teams. The README describes how each part works;
the header of `src/data/teams.js` documents every data field, `src/three/helmet.js` the helmet's.

Superseded from earlier rounds: the "accepted" helmet and player, the turf, the belt and the towel
(all replaced or removed).

## 3. Working on it

- **Review with your eyes.** Render, put it next to a dated photo, and look at full size: contact sheets
  hide errors. Build first and render the frozen build
  (`npm run build`, `npx vite preview --port PORT`, `tools/shoot.mjs --url http://localhost:PORT/`);
  a dev server reloads mid-shot when files change.
- Several teams in one `shoot.mjs` call (`--team "KC:Road@front+back,DAL:Home@chest"`) are much faster than one call each.
- **Before every push:** `node tools/check.mjs`, `npm run build`, `npm run build:single`.
- **After changing data, models or painters:** `node tools/thumbs.mjs`, and commit `public/thumbs`.
- Pushing to `main` deploys the public site.
- Import only from `three` and `three/addons`: GitHub Pages can serve the source unbuilt through the import map.
- Parallel agents: one git worktree and one preview port each, a clear owner per file, and merge with `--no-ff`.
  In `teams.js` edit only your teams' blocks; in `numerals.js` and `fonts.js` only your group's styles.
  Stop only processes you started (`pkill -f vite` also kills other agents' servers).

## 4. Things that are easy to get wrong

- **Black or navy.** `GLSL_BLACK` in `fabric.js` pulls team blacks (#101820) to neutral but must leave navies
  alone (HOU #031825, CHI #0B162A); it separates them by colour strength, not brightness.
- **Collar bands** run from the neck edge outward in the data.
- **LV shoulder numbers** are on the sleeves. The CHI Rivalries patch reads "GHS" with a tall centre H. Both are right.
- **Directional sleeve logos** need `sleeveLogoFaces`, or one arm points backwards.
- **Wordmarks from artwork** default to embroidery; twill stitching is too coarse for small letters.
- Phrases printed inside the collar are hidden by the neck on a dressed player, as in life.

## 5. Open

**Artwork nobody could source** (never draw it: ask the user for a file, then add it to `public/logos`)
- TB pirate ship; SEA 1983 throwback head; NO 60th, SF 80th and HOU 25th season patches; LAR Thanksgiving patch.
- JAX Prowler cat, GB and NE monograms (NE Nor'easter sleeves use slab letters), TEN "WE" tag, IND "C".
- `PHI_tb` is cut off at its right edge; BAL's sleeve crest is a drawn stand-in with a square top.

**Known gaps**
- DEN "5280" on the pants stripe, GB ear-hole stitching, one-game and captain patches are not modelled.
- MIN Rivalries wordmark and the script bumpers (JAX "Duuuval") use a similar font.
- BUF collar bands end square; photos show a nearly vertical cut.
- PIT 1933 front number sits slightly high (height is set in `player.js`).
- A digit-only text tag in a number font loses its background: give it `font: 'plate'`.

**Not proven by a photo:** HOU H-Town pants and bumper, DEN navy pants, MIN winter look, DET throwback details,
MIA Dark Water pants stripe width, the exact NYJ Gotham cloth colour, NYJ Stealth helmet logo colours, plain white
bumpers on some alternates, some rear helmet number colours, and the far ends of the traced MIN horn, PHI wing and
BUF streak, which the source sheets hide.

**Not tested here:** frame rate on a real GPU, a real phone, Safari, Firefox, a screen reader.
