# Uniform Lab

A 3D NFL uniform picker, in the spirit of the team-select screen before a
kickoff. Pick any of the 32 teams, then their 2026 helmets, jerseys, pants and
socks, on a player under stadium lights.

## What it does

- **Matchup**: away against home, side by side on one stage. Each team keeps its
  own column; *Swap sides* flips home and away, *Shuffle* deals a new pairing.
- **Single team**: one player and every uniform piece that team has for 2026,
  including throwbacks and the Nike "Rivalries" alternates.
- **Uniform first, pieces second**: step through whole documented looks, or
  change helmet, jersey, pants and socks one by one. The strip along the bottom
  shows a rendered picture of every option.
- **Combo status**: *Worn* (with the games), *Announced* (flips by itself once
  the debut date passes) or *Fantasy* (real pieces, never worn together).
- **Patch**: any team can wear the Thanksgiving patch or a Super Bowl patch (any of the
  61 logos), one at a time, on the right or left chest. Until a side is picked it goes
  where the jersey has room.
- Own number and name, skin tone, glove and cleat colours, camera angles and a
  turntable. Drag to orbit, scroll or pinch to zoom.
- Works with mouse, touch, keyboard and gamepad. *Save image* exports the
  screen, *Share* copies a link to exactly this matchup.

## Running it

```bash
npm install
npm run dev          # local dev server
npm run build        # static site in dist/ (deploy anywhere); run before every push
npm run build:single # one self-contained HTML file in dist-single/
npm run build:model  # regenerate the player and helmet (see "Model pipeline")
node tools/thumbs.mjs # re-shoot the option pictures after changing data, models or painters
```

GitHub Pages can serve the repository as-is (no build step): `index.html`
loads three.js through an import map and the models from `public/`.

## How it's built

Plain JavaScript + [three.js](https://threejs.org), bundled with Vite.

| File | What's in it |
| --- | --- |
| `src/data/teams.js` | The uniform database: colors, stripes, number fonts, logos and documented looks for all 32 teams |
| `src/data/status.js` | Worn / announced / fantasy logic |
| `src/main.js` | Wires the interface to the stage |
| `src/ui/` | The interface: `state` (selection, saved and shareable), `side` (team column), `dock` (option strip), `picker` (team select), `controls` (keyboard, gamepad), `share`, `color` (team colours that stay readable on black), `thumbs` and `booth` (option pictures) |
| `src/three/stage.js` | Renderer, cameras, controls, matchup rendering |
| `src/three/stage-{set,env,post,quality}.js` | The stadium set, the light the player reflects, ambient occlusion / bloom / film finish, and automatic quality levels |
| `src/three/player.js` | Loads the player, dresses him and places numbers, names and logos |
| `src/three/project.js` | Decals cut from the garment's own mesh, so they follow every fold |
| `src/three/body.js`, `src/three/fabric.js` | Materials: skin, gloves, cleats; knit, twill and rib cloth |
| `src/three/garments.js`, `src/three/graphics.js`, `src/three/paint.js` | Painters for jerseys, sleeves, pants, socks and drawn marks |
| `src/three/surface.js` | Where each texel of a garment sits on the body (stripes at true height) |
| `src/three/numerals.js`, `src/three/fonts.js` | Per-team numeral styles; lettering fonts |
| `src/three/applique.js`, `src/three/sdf.js` | Numbers, letters and logos as twill, pressed film or embroidery |
| `src/three/stage-shadow.js` | The key light's shadow, soft with distance like a softbox's |
| `src/three/helmet.js` | The helmet: paint, finish, stripes, vinyl decals, bumpers |
| `src/three/logos.js` | Loads and recolours team marks |
| `tools/`, `research/` | Model pipeline, screenshot script, logo and reference tooling (below) |

The interface has three layouts, set by `main.js` as `data-layout` on the page: `wide` (computers: a column per team, options along the bottom), and for phones and tablets `sheet` (upright: a tray of options that pulls up and down) and `panel` (on its side: options on the right). In the last two the team is a small chip in the top bar.

- **Player**: an athletic body built in Blender from
  [MakeHuman](https://github.com/makehumancommunity/makehuman) assets (CC0),
  with slim modern shoulder pads under a tucked jersey. The jersey's folds
  (armpit tension, drag lines, gathers at the waist) are modelled, not painted;
  the collar is Nike's flat Vapor F.U.S.E. band with its V insert (or the older
  knit collar for the Packers); gloves, wristbands and Nike Vapor-style cleats
  are separate meshes. About 200k triangles.
- **Helmet**: a Riddell SpeedFlex modelled from product photography: flex panel,
  vents, bumpers, SpeedFlex facemasks (`maskStyle`: `2BD`, `2EG`, `3BD`) on clear
  clips, chin strap, liner and pads. Paint comes as gloss, matte, satin, metallic
  or chrome under a clear coat; logos and numbers are vinyl that wraps the shell.
- **Stage**: a dark stadium lit by floods and ribbon boards in the team's
  colours, with a polished floor. Slow devices give up effects (contact shading,
  reflections, glow), not sharpness: a moving picture is as sharp as a still one
  until even that is too slow (`stage-quality.js`),
  and the picture stops redrawing when nothing moves.
- **Numbers**: `src/three/numerals.js` draws jersey numbers as tackle-twill
  shapes from outlines traced off game-worn jerseys, one digit set per team and
  one more for each throwback or Rivalries jersey that has its own. Outlines
  are stacked and mitred like cut cloth, with block shadows and printed textures
  (Seahawks feathers, Lions carbon fibre, perforated numbers, Jaguars spots).
  Names on the back have drawn letter sets per team as well.
- **Super Bowl patch**: `src/three/patch.js` turns the logo artwork into moulded
  chrome on a clear plastic base (relief, sunk lettering, transparent inks over
  metal, its own reflections); `src/data/superbowls.js` lists the games.
- **Thanksgiving patch**: embroidered cloth, 72 mm wide, in the same place
  (`src/data/patches.js` lists every patch the chest can wear).
- **Uniforms**: stripes, collars, panels (yokes, raglan panels, V-bands,
  fins, sleeve text bands, knotwork, diamond plate) and numbers are painted
  per team at real sizes; logos, the NFL shield and swooshes are projected
  decals.
- **Cloth**: every garment is built like Nike's Vapor F.U.S.E. game gear.
  The jersey has the real panel layout (chest yoke, front and back panel
  seams, back nameplate yoke, side vents, mesh insert under the collar) as
  sewn seams with cover stitching, a fine pinhole knit with open mesh side
  panels and smooth stretch shoulders, all at true scale; pants are
  stretch twill with a stitched waistband under the bloused jersey; socks and
  collar are rib knit. Numbers, names and wordmarks are built as tackle
  twill (stacked cloth layers with zig-zag stitched edges) or heat-pressed
  film (`numStyle`), the shield and swooshes as embroidery, plus the woven
  jock tag (hidden under the tucked pants unless a jersey sets `jockTag`).

## Team data format

Everything the renderer draws comes from `src/data/teams.js`; the header
comment at the top of that file is the full field reference. In short, each
team is `{ id, city, name, conf, div, colors, font, helmets, jerseys, pants,
socks, looks }`. Stripe lists are `[color, widthInCm]` pairs from edge to edge
(`null` = a gap in the base color), and `debut: 'YYYY-MM-DD'` marks any piece
or look announced but not yet worn.

- **Helmets** (`helmets[]`: `id, name, tag, shell, finish, mask, stripe, logo`):
  `finish` is `gloss | matte | satin | metallic | chrome`; `mask` is the facemask
  colour (`null` = no mask) and `maskStyle` picks `2BD | 2EG | 3BD`. `logo` is a
  real mark `{ img, faces: 'left' | 'right' }`, with `size` (m) and `at`
  (`[up, back]` on the shell); `left` names separate artwork for the player's
  left side, for marks with a letter in them (Ravens). `t: 'none'` leaves the
  shell bare. Also `chinstrap`, `cup`, `numbers`/`numAt`,
  `pattern`, and `nameplate: { bg, fg, text }` for the front bumper (documented
  in the header of `src/three/helmet.js`). Stripe entries may carry a third
  value, a grout colour for tiled stripes.
- **Jerseys, front** (`jerseys[]`): `base`, `num: [fill, outline, outer]` with
  `numO` outline widths, `font`, `numStyle` (`twill | pressed | embroidered |
  print`), `numGap` (gap between shield and number), `wordPos` (where the wordmark sits
  in that gap, 0 to 1), `collar` (stripes and seams, documented at the top of
  `src/three/collar.js`), `frost`, `tv` (TV numbers on the `shoulder` or `sleeve`),
  `sleeve` (cap, top colour with optional halftone fade, `stripes`, `from`,
  `pattern`, `wedge` horn, `art`), `loop`/`loopPattern`/`loopAt` arm-top stripes, `panels`
  (`yoke, sides, neck, vbars, wing, shapes`), `sweep` (raglan, horn and bullhorn
  graphics across the sleeve seam), `collarFeathers`, `fade`, `swoosh`,
  `jockTag`, and chest graphics: `word` (text or `img` wordmark),
  `chestLogo`/`chestLogoAt`/`chestLogoSize`, `sleeveLogo`/`sleeveLogoSize`,
  `centerLogo`.
- **Jerseys, back** (all optional, defaults from `research/backs.md`):
  `numBack` and `numBackH`/`numBackMaxW` for the back number; the nameplate
  via `plateFont, plateArch, plateTracking, plateScaleX, plateH, plateAt,
  plateMaxW, plateColor, plateOutline, plateStyle, plateBar`; the back-collar
  `neckTag` (`{ s, c, bg, font, style, h, at }` text or `{ img, w }` logo;
  `at` is omitted for outside, `'inside'` or `'hidden'`).
- **Shoulder and sleeve graphics**: `shoulder` is a decal on each shoulder (a
  drawn mark `{ t: 'star' | 'bolt' | 'bars' | 'peak' | 'sleevehorn' | ... }` or
  `{ img }`, placed with `at: 'front' | 'top' | 'outer' | 'cuff'`, `size`,
  `along`, `lift`, `minDot`); `backShoulder` is the same seen from behind, as
  polygons `{ shapes, out, lift }`.
- **Pants** (`pants[]`): `base`, `stripe` (plus `stripeStart`, `stripeTaper`),
  `hipLogo`, `hipStyle`, `swoosh`, `fade`, `pattern`. **Socks**
  (`socks[]`): `base`, `stripes` with `stripesFrom` (cm from the top of the sock;
  the first 6 cm or so sit under the pants), and
  `lower` (`[colour, cm]`: the colour from there down). Both take `tag` and `debut`.
- **Looks** (`looks[]`): `{ name, h, j, p, s }` reference a helmet, jersey,
  pants and socks `id`; plus `status` (`'worn'` or omitted) or a `debut` date,
  and a free-text `note`. Combinations that match no look are labelled
  Fantasy (`src/data/status.js`).

## Screenshots: `tools/shoot.mjs`

Renders the stage in headless Chromium (software GL, about 30 s per view) so
changes can be reviewed without a browser. It needs Playwright, found in the
project or in `/opt/node-tools`. It starts its own Vite on a free port unless
you pass `--url`, loads the page with `?debug` (which exposes `window.__stage0`
and `window.__teams`) and writes `<out>/<TEAM>_<look>_<view>.png`.

```bash
node tools/shoot.mjs --team PIT,PHI --look Home --views front,chest,back --out /tmp/shots
node tools/shoot.mjs --team PIT --sel white,black,gold,black --number 7 --name SMITH
```

| Option | Meaning |
| --- | --- |
| `--team` | Team ids, comma separated (default `BUF`). Several teams in one call share one browser and are much faster |
| `--look` | Look name from `looks` (default: the team's first look); `all` renders every look |
| `--sel` | `helmetId,jerseyId,pantsId,socksId` to dress a custom combination instead of a look |
| `--views` | Comma-separated views (default `front,three,back,helmet`) |
| `--number`, `--name` | Back number and name (default `12`, `PLAYER`) |
| `--skin` | Skin tone index 0 to 3 (default 0) |
| `--url` | Use an already running dev server (for example `http://localhost:5173/`) |
| `--bare 1` | Helmet off, to see collars |
| `--patch` | `LX:left` (or `LVIII:right`, ...) puts on a Super Bowl patch, `TG:left` the Thanksgiving patch. Anything else is JS run against `window.__teams` before dressing, to try data changes without editing files, e.g. `--patch "__teams.NYJ.jerseys[0].plateArch = 0.3"` |
| `--out` | Output folder (default `shots/`, git-ignored) |

`--w`/`--h` (canvas size, default 900 x 1100) and `--settle` (ms to wait
after dressing, default 1200) also exist. Don't edit files while it renders:
a Vite hot reload can destroy the page context.

Views (the `VIEWS` table in the script):

| Group | Views |
| --- | --- |
| Body | `front`, `three`, `side`, `back` |
| Helmet | `helmet`, `helmetside`, `helmetsideR` (player's right), `helmetfront`, `helmetback` |
| Upper body | `chest`, `backtop`, `shoulder`, `numclose`, `neck`, `sleeve`, `sleeveR`, `backclose`, `side3`, `sideL`, `sideR`, `shouldertop`, `neckback`, `neckin` |
| Lower body | `pants`, `hip`, `feet`, `cleatside`, `cleatsideR`, `cleat34` |

## Data check: `tools/check.mjs`

`node tools/check.mjs` confirms that every look refers to existing pieces and
that every logo key has a file. Run it with `npm run build` before a push.

## Model pipeline

`public/models/` holds `player.glb`, `helmet.glb`, their `player.json` /
`helmet.json` metadata, `helmet_detail.png` (baked bump map), `folds.webp`
(baked creases of the jersey and pants) and the two skin
maps shared by all skin tones: `skin_tone.webp` (pigment, blood and hair) and
`skin_relief.webp` (veins, creases, wrinkles). Rebuilding them is only needed
when the geometry changes.

```bash
pip install bpy      # Blender as a Python module
git clone --depth 1 https://github.com/makehumancommunity/makehuman <dir>   # CC0 body data
MAKEHUMAN_DATA=<dir>/makehuman/data npm run build:model
```

`npm run build:model` (see `package.json`) runs, in order:

1. `tools/build_player.py --mh $MAKEHUMAN_DATA --out /tmp/uniformlab-model`:
   MakeHuman base mesh and macro targets, rigged and posed with relaxed arms;
   generates the shoulder pads, jersey, pants, socks and gloves from the posed
   body, lays out their UVs, adds the cleats and exports `player.glb` +
   `player.json` + `folds.webp`. `MAKEHUMAN_DATA` defaults to `/tmp/mh/makehuman/data`.
2. `tools/build_helmet.py --out /tmp/uniformlab-model`: the SpeedFlex shell,
   facemasks, chin strap and interior; exports `helmet.glb`, `helmet.json` and
   `helmet_detail.png`.
3. `tools/simplify_player.mjs`: reduces the player to about 200k triangles.
4. `gltf-transform meshopt` on both `.glb` files into `public/models/`
   (the app loads them with the meshopt decoder).
5. Copies `player.json`, `folds.webp`, `helmet.json` and `helmet_detail.png` to `public/models/`.
6. `tools/build_collar.mjs`: replaces the collars in `player.glb`. Run it alone
   (`node tools/build_collar.mjs`) after changing only the collar's shape.

Helpers that are not part of that script:

- `tools/player_{body,garments,cloth,folds,parts}.py`: the stages of `build_player.py`.
- `tools/measure_body.py <cache>`: prints the body's measurements next to survey data.
- `tools/cleat.py`: the Nike Vapor-style football cleat (upper, sole plate,
  studs, tongue, laces); `tools/glove.py`: the receiver gloves. Imported by
  `build_player.py`.
- `tools/gear_maps.py --cache <build_player's cache>`: bakes the detail maps of
  the gloves and cleats (`public/models/{glove,cleat}_{n,m}.webp`). Run it after
  changing a relief or the hand mesh.
- `tools/player_arms.py`: sculpts the bare arms muscle by muscle after the
  jersey is draped (stage `arms` of `build_player.py`).
- `tools/skin_maps.py --cache <dir> --photo <skin.png> --out public/models`:
  bakes the two skin maps. `<dir>` is the stage cache of `build_player.py`, the
  photo is a skin from MakeHuman's CC0 system assets
  (`young_lightskinned_male_diffuse2.png`). Run it again after any change to the
  arms or the face: the maps follow the model's shape.
- `tools/preview.py`: Cycles turntable previews of a `.blend` or `.glb`.
- `tools/build_preview.py`: packs `dist-single/` plus models and logos into one
  shareable HTML file (after `npm run build:single`).

## Logos

`public/logos/<KEY>.png` are cleaned renders of Wikimedia artwork (never
redrawn); the data refers to them by key, and `KEY@#hex` tints a one-colour
mark at runtime. A few chest wordmarks that exist nowhere as artwork (Texans,
Titans, Jaguars script, Lions and Bills Rivalries, 49ers, Vikings Rivalries, Bears
GHS) were cut from product photos of the jerseys, and some marks were supplied by
the site's owner; the manifest says which. Scripts in `research/` (Python 3 with Pillow, NumPy, SciPy):

- `download.py`: one-off fetch of the 32 team uniform sheets (to
  `uniforms/`) and the primary logos (to `logos/`), relative to the current directory.
- `logo_tools.py`: shared helpers (Wikipedia/Commons API search and info,
  download and cache of originals in `logos_src/`, rasterising, defringing,
  trimming); its `search` and `info` commands look up files.
- `build_logos.py [KEY ...]`: the job list (key, Wikimedia file, what, where
  it is worn); builds `public/logos/` and writes `logos_manifest.json`.
- `recut_marks.py [KEY ...]`: re-cuts throwback marks (`PHI_tb`, `DEN_tb`,
  `ATL_tb`, `TB_tb`) from the full-size Commons uniform sheets. Nothing is drawn.
- `write_logos_md.py`: generates `research/logos.md` from
  `logos_manifest.json` and the files on disk. To add a logo, add it to the
  manifest (via `build_logos.py`), then regenerate.
- `contact_sheet.py OUT.png [prefix ...]`: contact sheet of the logos on dark
  and light backgrounds.

## Research files

- `research/uniforms/<TEAM>.png`: each team's uniform sheet from Wikimedia
  Commons, which the data was built from. They are **CC BY or CC BY-SA 4.0,
  not CC0** (credit the sheet's Commons page; some older comments in the repo
  still say CC0).
- `research/notes.md`: per-team notes read off the sheets. It **contains
  errors**; trust `src/data/teams.js` and the sheets over it.
- `research/backs.md`: measurements of real jersey backs (nameplate, number,
  neck tag placement) behind the back-of-jersey defaults.
- `research/logos.md`: generated table of every logo with its source, licence
  and colours.

## Licences and attribution

- The body data is [MakeHuman](https://github.com/makehumancommunity/makehuman)
  (CC0), including the skin photo textures.
- Team logos in `public/logos/` come from Wikimedia (Wikipedia and Commons);
  throwback marks were cut from the Commons uniform sheets (CC BY / CC BY-SA 4.0).
  Per-file source and licence are in `research/logos.md`. All marks remain
  trademarks of their owners.

Unofficial fan project, not affiliated with the NFL or its teams. Team names
and logos are trademarks of their owners.
