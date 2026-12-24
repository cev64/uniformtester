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
  (`KC_LH.png`, the Chiefs' Lamar Hunt patch, and `TG_patch.webp`, the Thanksgiving patch, are the user's own: keep them).

## 2. State

Latest round: proportions, against body-survey data and photos of players on the field. Longer neck, lower shoulders
and knees, a higher jersey hem, shorter forearms, slimmer arms and calves, a flat pad deck, short sleeves, pants that end higher, an upright
stance with the weight over the feet, and a helmet worn level, clear of the collar.
Before that: realism of the player and the cloth. Sculpted arms and hands, new skin maps, eyes and lids; pinhole knit,
mesh side panels, thread and stitched layered numbers; solved folds with a fold map (`folds.webp`); new gloves, cleats and
wristbands; a harder key with a soft shadow, a rebuilt helmet lining and facemask. The whole model was rebuilt.
Before that: digits, names, wordmarks, patches and collars of every team checked against photos; collars
rebuilt as the real Vapor F.U.S.E. band; the Super Bowl patch; no loss of sharpness in motion.
Then the Thanksgiving patch: the patch slot (`sb` in the state) is Off, Super Bowl or Thanksgiving, for every team, on either
side. Its id is `TG`, in links too (`:TG.left`); `player.patch.game` remembers the last Super Bowl picked.
Before that: the player, cloth, helmet, stage and interface. The README describes how each part works;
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
- **Shoulder numbers** read from the player's side, tops toward the neck: the first digit is in front on the left shoulder, the last on the right.
- **LV shoulder numbers** are on the sleeves. The CHI Rivalries patch reads "GHS" with a tall centre H. Both are right.
- **Directional sleeve logos** need `sleeveLogoFaces`, or one arm points backwards.
- **Wordmarks from artwork** default to embroidery; twill stitching is too coarse for small letters.
- Phrases printed inside the collar are hidden by the neck on a dressed player, as in life.

- **Chest sizes are relative to the NFL shield**, 0.03 m wide in the model: measure a mark in a straight-on photo as a
  multiple of the shield. Chest numbers are 0.23 m high.
- **Decals are pulled toward the camera** (`userData.pull` in `player.js`), so anything solid lying on the jersey, like
  the Super Bowl patch, must draw after them (`transparent: true` and a higher `renderOrder`).
- **Collar and yoke** come from `tools/build_collar.mjs`; `build_player.py` alone leaves the old collar in.
- **Light**: `EXPOSURE` and the lit side of the cloth are matched to the team colours; to change the mood, change the ratio
  of the key (`stage.js`) to the panels (`stage-env.js`), then compare chest colours with the last build. The two rims cast
  no shadow: baked occlusion (vertex colours, also in `helmet.glb`) keeps them out of the helmet and the folds.
- **The fill** on the shaded side is a `HemisphereLight` (`stage.js`): diffuse only, so white pants stay white and black
  stays black. Lifting the panels in `stage-env.js` instead turns black cloth grey.
- **New materials need `openRims()`** (`fabric.js`) or the two unshadowed rims leak into armholes and creases as pale
  patches and specks.
- **Rebuilding the player**: `tools/build_player.py` runs in cached stages (`body, fields, pants, jersey, folds, arms`);
  `--redo STAGE` redoes one and what follows. Commit `player.glb`, `player.json` and `folds.webp` together: they only fit
  each other. The part of the sock in the shoe is cut at a share of the sock's rows (`S['rows']`); a fixed row once swallowed
  the Chiefs' stripes, so after touching socks look at KC, CLE and CHI.
- **The arms are sculpted, the wristband is fitted to the plain arm**: `skin()` presses the skin in under the band.
- **Proportions**: the weights are `EXTRA` in `player_body.py`; `python3 tools/measure_body.py <cache>` prints the body next to
  the survey's figures. How the helmet sits is `WEAR` in `helmet.js`; the cup and straps stay on the chin (`toChin`).
  Sleeves can't get much shorter than `SLEEVE_LEN`: the cuff stripes, the swoosh and the shoulder number need the room.
- `simplify_player.mjs` locks borders that must stay whole; if an edge comes out nicked, look there first.
- The Browns 1946, Packers and most throwbacks have their own digit sets: check `font` before changing a team's digits.

## 5. Open

**Artwork nobody could source** (never draw it: ask the user for a file, then add it to `public/logos`)
- CLE 1946 orange end bands; TEN "WE" tag; IND "C".
- BAL's sleeve crest is a drawn stand-in with a square top.

**Known gaps**
- The realism round was judged by eye and against general reference, not against dated photos (Wikimedia refused requests).
- With the helmet off (`shoot.mjs --bare 1` only) the back of the head shows a paler strip where the skin map is cut.
- DEN "5280" on the pants stripe, GB ear-hole stitching, one-game and captain patches are not modelled.
- MIN Winter Warrior wordmark and the script bumpers (JAX "Duuuval") use a similar font.
- HOU Rivalries inside-collar text is all blue (really red and blue); the
  Broncos label triangle, the Titans tag's star layout and the LAR Midnight stitch lines are missing or simplified.
- The Super Bowl XLIX artwork is softer than the others.
- PIT 1933 front number sits slightly high (height is set in `player.js`).
- A digit-only text tag in a number font loses its background: give it `font: 'plate'`.

**Digits not seen in a photo** (built from the same set's other digits): NYG 0, DAL 6, CHI 0 and 6, NO 0, 6 and 8, SF 0 and 8,
BUF 3, NE 7, CIN 0, KC 0; the sets of DEN Midnight Navy, NYJ Gotham, DET throwback and MIN Winter Warrior.

**Collars without a clear photo:** BUF red, MIA 1966 aqua, CLE 1946, DEN Orange Crush, LV silver numbers, GB 1923; weak
evidence for MIA aqua, DEN navy, LV white, HOU Rivalries and red, IND Nights, LAC gold.

**Not proven by a photo:** the back of the SEA throwback helmet, HOU H-Town pants and bumper, DEN navy pants, MIN winter look, DET throwback details,
MIA Dark Water pants stripe width, the exact NYJ Gotham cloth colour, NYJ Stealth helmet logo colours, plain white
bumpers on some alternates, some rear helmet number colours, and the far ends of the traced MIN horn, PHI wing and
BUF streak, which the source sheets hide.

**Not tested here:** frame rate on a real GPU, a real phone, Safari, Firefox, a screen reader.
