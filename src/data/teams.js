// NFL uniform closet data, 2026 season.
//
// Sources: each team's current uniform sheet on Wikipedia / Wikimedia Commons
// (research/uniforms/*.png, CC BY / CC BY-SA 4.0, not CC0), team announcements for 2026 debuts, and
// back-of-jersey conventions (nameplate, back-collar tags) from team sites.
//
// Units: stripe widths are centimetres on the real garment, listed edge to
// edge; `null` is a gap in the base colour. `debut: 'YYYY-MM-DD'` marks a
// piece or look announced for a date; before then the UI flags it as not yet worn.
//
// Jersey fields
//   num: [fill, outline, outer outline]      font: number font key
//   collar: colour | [[colour, cm], ...] bands from the neck edge outward | { type, front, c, bands, insert, stop, taper, back,
//             rib, lining, yoke }: see src/three/collar.js. Default: the F.U.S.E. collar in the jersey's colour
//   tv: 'shoulder' | 'sleeve' | null         TV numbers
//   tvNum: [fill, outline, outer] TV number colours when they differ from num (default num's first two)
//   tvO: [outline, outer] widths as fractions of the digit height (default [0.06, 0.05])
//   tvPattern: fill pattern of the TV numbers (default numPattern; false = plain)
//   tvH: TV number height in metres (default 0.085 shoulder, 0.08 sleeve)
//   tvUp: sleeve numbers only: cm of cloth between the hem and the foot of the figures (default 2.8, or 1.4 above the
//             cuff stripes)
//   sleeve: { cap, top: [colour, cmFromHem, fadeCm], stripes, from, pattern }
//             top[2] (optional): the top colour breaks up into halftone dots over that many cm
//             below its edge (Rams Midnight cap)
//             pattern: { t: 'tiger' | 'feathers' | 'diamondplate', c } (diamondplate: basket weave of dashes, cell = cm); tiger claws (Bengals) run from the torso over
//             the shoulder; claws: [[cm from the seam, front angle, back angle, cm wide], ...] overrides them
//             knot: { c, rail: [[colour, cm], ...], h, from } braided band between two rails that cross over on the
//             outside of the arm: h = cm between the rails, from = cm above the hem (Vikings Rivalries)
//             fin: { c, top, stripe, h: [fin, stripe centre, stripe width], from } cm above the hem: a panel level round the
//             back of the sleeve, curving down to the hem at the front, with an accent stripe (Dolphins Dark Water)
//   Stripe entries (sleeve.stripes, pants.stripe, band and pieces) may take a third value, [colour, cm, fx]:
//             '#hex' street tiles with grout of that colour; { t: 'dots', c, r, step, rows } holes or studs;
//             { t: 'weave', c, cell } carbon twill; { t: 'knot', c } braid; { t: 'lines', c, n, w } fine lines;
//             { t: 'diamonds', c, w } crossed fine lines; { t: 'teeth', c, side } sawtooth edge (graphics.js)
//   seam: { bands: [[colour, cm], ...], taper, back, spike, smooth }: bands along the armhole on the sleeve side, listed
//             from the seam out, widths as at the top of the shoulder (Panthers, Broncos). taper: [[angle, k], ...]
//             width factor round the armhole (0 = top, 90 = front, 180 = armpit); back: the same behind (default
//             taper); smooth: cm the edges are rounded over (wide bands); spike: { at, k, lean, grow }: past that angle at the front the last band steps in to k of its width
//   flecks: { c: [colours], ring, from, to, len: [near, far], w, front, back } slim flecks in rings round the neck over
//             torso and sleeves (cm; front / back: degrees either side of the centre lines left plain) (Seahawks Rivalries)
//   heather: { c, amt } marled yarn in a second colour over torso and sleeves (Colts Nights)
//   frost: { c, c2, cm } icy haze and crystals from the shoulders down, gone after cm (Bills Cold Front)
//   loop / loopPattern / loopAt: stripes around the top of the arm (UCLA, horns, bolts)
//   loopWeave: { c, i, cell }: carbon-fibre twill weave over loop stripe i (default the widest),
//             tows highlighted in c (default '#3A3D42'), cell size in cm (default 0.3) (DET Concrete caps)
//   shoulder: decal on each shoulder (drawn mark { t: 'star'|'bolt'|'bars'|'peak'|... } or { img }).
//             size: decal width in metres (default 0.1). at: where it sits on the pad cap:
//             'front' (default; down the front of the shoulder from the cap toward the armpit),
//             'top' (crown of the cap like shoulder TV numbers, vertical axis running front to back),
//             'outer' (outside of the upper sleeve under the cap), 'cuff' (outside of the sleeve at
//             the hem, the mark's outer edge toward the hem). along: how far down the arm an
//             'outer' mark sits (0 = shoulder joint, 1 = elbow); lift: upward tilt of its projection
//             (default 0.12; higher wraps it over the top of the cap); minDot (default 0.2): lower
//             lets it run onto more steeply angled cloth.
//             t: 'sleevehorn' (Rams 2026 horn curl round the swoosh): fill, line (thin ridge line in
//             the top limb, the sleeve colour on the real jerseys), lineW (default 0.022 of size),
//             weight (thickness, default 1), outline / outlineW (optional edge).
//   seamArt: { img, arc, half, front, back, at, w } curved artwork (a public/logos key, recolours allowed) laid along
//             the armhole seam over the cap of the shoulder, front to back (Chargers bolt). arc: [x, y, r] the circle its
//             centre line is drawn on, in fractions of its width; half: degrees of that circle from the top to an end;
//             front / back: angles round the armhole (0 top, 90 front) where its right and left ends lie; at: cm from
//             the seam to its centre line (or [[angle, cm], ...]); w: cm its full width measures (sets the thickness)
//   panels: { yoke, sides, vbars, wing, shapes }  word: chest wordmark
//             yoke: [colour, cm from the top, cm the centre front drops, 'v' (default) | 'curve', cm from the top on the back]
//             vbars: Steelers 1933 front: a V with bars hanging from it, see vbars() in garments.js
//             wing: [band, accent] Seahawks wing panel: a band across the chest at the V that sweeps
//             over the shoulder and round the outside of the sleeve to a point behind it, plus an accent
//             half dome above it (painted from the cloth's own position; accent optional)
//             shapes: [[colour, [[x, y], ...], { c, cell }], ...] flat shapes on the front of both shoulders: x cm out from
//             the centre line, y cm above the point of the V, optional carbon twill; back: cm above the V where they end behind (Lions Rivalries)
//   collarStars: { c, at: [cm from the V, ...] } small stars on the collar (Patriots)
//   feathers: colour: the back of the collar solid, breaking into slashes that point down to the V at the front (Ravens)
//   collarFeathers: { c, n = 6 } chevrons of small feathers on the collar either side of the V (Seahawks)
//   chestLogo / sleeveLogo / centerLogo: logo image keys (public/logos)
//   chestLogoAt: [across, down] metres: chest logo / chestPatch centre, across toward the player's
//             left from the centre line and down from the neck joint; default [0.11, 0.16].
//   chestLogoSize: chest logo / patch width in metres (default 0.07 logo, 0.075 patch).
//   chestPatches: [{ img | drawn mark (t: 'text' | 'football' | ...), at: [across, down], size }, ...] any further
//             patches, placed like chestLogoAt (default size 0.07 image, 0.075 drawn)
//   chestPatch t: 'text': bg.shape 'oval' | 'lens' (pointed oval) | 'circle' | ..., h: letter height (fraction of the size)
//   chestPatch t: 'football': s, fill, text, textStroke, stroke, font; seam: true: laces on an arced seam (Bears 89)
//   sleeveLogoSize: sleeve logo width in metres (default 0.075).
//   sleeveLogoFaces: 'left' | 'right', the way directional artwork points; it is then mirrored on one arm so it faces
//                    forward on both. Leave off for lettering and symmetrical marks.
//   tvAt: [outward, forward] in metres, moves the shoulder TV numbers (default [-0.016, 0.02])
//   sleeveLogoAt / sleevePatchAt: height of the mark's centre in cm above the sleeve hem (default: upper arm)
//   neckTag: text on the back of the collar ({ s, c, bg, font, style, h, at }), or a logo tag
//             { img: logo key, w: width in metres (default 0.05), style } (outside only).
//             h: letter height in metres (default 0.016, 0.012 over 12 characters).
//             at: omitted = printed on the outside just under the back neck seam (real only for
//             BUF, LAR, WAS, HOU logo tags: research/backs.md); an outside tag pushes the nameplate
//             down. With bg an image tag sits on a label of that colour. border: line round the label;
//             w / stripH: least label width / height in metres (a lettered strip, Ravens); round: corner radius (fraction of its height, default 0.18).
//             on: 'collar' puts an outside label on the collar band itself instead of under it.
//             neckTag may be a list, e.g. a logo outside and a phrase inside. 'inside' = printed on the inner back neck (most phrase tags; seen from the front
//             through the neck opening, if at all). 'hidden' = not drawn.
//
// Back of the jersey (defaults from research/backs.md; all optional per jersey):
//   Layout, top down: back neck seam (neckY - 0.03 on the model) → nameplate top at 0.10 x the
//   back number height → name letters (plateH) → gap 0.07 x number height → back number
//   (heights to the outer edge of the outlines; the engine uses 0.08 / 0.09 x H, which reads as
//   0.10 / 0.07 in the `back` view because the upper back slopes).
//   numBack: [fill, outline, outer outline] back number colours when they differ from the front
//             (PIT 1933 throwback: white front, black back). Also the default nameplate colour.
//   numBackH: back number height in metres, default 0.25 (10 in).
//   plateAt: nameplate top below the back neck seam in metres (default 0.08 x the number's outer height,
//             or below an outside neckTag). The number follows the plate.
//   plateMaxW: widest the name may be, in metres (default 0.295, a little more than a two-digit number);
//             longer names are condensed with plateScaleX, as on real jerseys.
//   numBackMaxW: widest the back number may be with its outlines, in metres (default 1.05 x its
//              outer height); wider numbers are condensed so they stay inside the back panel.
//   numMaxW: the same cap for the front number (default 1.05 x its outer height), so wide sets
//              (88 in a wide font) never crowd the chest.
//   plateText: fixed nameplate lettering in place of the player's name (e.g. 'FALCONS').
//   backShoulder: { shapes: [[colour, [[x, y], ...], round], ...], out, lift } shoulder graphics seen
//             from behind (the front projections stop at the sides). Polygons for the player's left
//             shoulder (mirrored), x = metres out from the spine, y = metres above the shoulder joint:
//             the cap top is about y 0.09 at x 0.18 and y 0.06 at x 0.29, the sleeve's outer edge
//             x 0.33 at y 0. round = corner radius (m). Projected from behind, tilted out (`out`,
//             default 0.45) and up (`lift`, default 0.35) so it wraps the cap and the outer sleeve.
//
// Optional jersey fields for the cloth renderer (all have defaults):
//   numStyle: 'twill' | 'pressed'   how numbers, name and wordmark are applied.
//              'twill' = sewn tackle twill (layered cloth, zig-zag stitched
//              edges, matte); 'pressed' = heat-applied film (flat, thin edge,
//              slightly glossy, knit shows through). Also 'embroidered' |
//              'print'. Default 'twill', or 'pressed' when numPattern is set.
//   The plate* keys below are set from src/data/nameplates.js for every jersey; values written here are dropped.
//   plateFont: font key (src/three/fonts.js) for the nameplate; default
//              follows the numeral style (letterFont). `plate` is an alias.
//   plateArch: vertical arch of the nameplate as a fraction of the letter
//              height (0.25 = middle letters ride 25% higher); default 0.
//   plateTracking: letter spacing (fraction of font size), default 0.05.
//   plateScaleX: horizontal scale of the name letters, default 1.
//   plateH: name letter height in metres, default 0.055 (about 0.21 x the back number's outer height).
//   plateColor / plateOutline: name fill (default num[0]) / [outline, outer].
//   plateO: [outline, outer] widths as fractions of the letter height (default [0.07, 0.05]).
//   plateStyle: finish of the name letters, default numStyle.
//   plateBar: true: a separate sewn-on nameplate strip, always in the jersey colour (the same cloth),
//              snug round the letters, with a fine lock stitch at its edge.
//   sleeveText: { L, R, c: [fill, outline], font, h }: letters on the outside of each sleeve;
//              h = letter height in metres (default 0.065); at = cm of their centre above the hem (default: upper
//              arm); bg: true or a colour, or [colour, w, h] in cm: cloth behind the letters, so they interrupt the
//              stripe they sit in (Bears GSH)
//   word.img: image wordmark instead of text, a public/logos key ('KEY' or
//              'KEY@#hex' for a one-colour version); word.h = its height in
//              metres (default 0.045) or word.w = width. word.style = finish
//              (default 'twill', 'pressed' when numStyle is 'pressed').
//              Text wordmarks also take word.arch and word.scaleX.
//   swoosh: sleeve swoosh colour, or false; default white on dark jerseys,
//              the number colour on light ones.
//   swooshUp: how far up the shoulder the swoosh sits (tilt, default 0.35, or 0.95 = up on the
//             cap, over sleeve TV numbers)
//   sweep: { t: 'raglan', c, edge } | { t: 'horn', c }: shoulder graphic across the
//              torso/sleeve seam (Panthers raglan panel, Rams horn).
//              lift: upward tilt of the projection (default 0.12; higher lays it over the shoulder top).
//              { t: 'stripes', bands: [[colour, cm], ...], front, back, cut, lift, out }: a group of
//              parallel stripes (bands listed from the neck side out) that comes up the front along the
//              sleeve seam, over the top of the shoulder pad and down the back (Patriots). Each half's
//              centre line is [x0, x1, y1] in metres (x out from the centre line, y above the shoulder
//              joint, as in backShoulder): vertical over the pad top at x0, curving to its end at
//              [x1, y1]; defaults front [0.205, 0.165, -0.09], back [0.205, 0.17, -0.03]. The ends are cut
//              along a line rising outward by `cut` (m per m, default 0.25). Projected from the front and
//              from behind with upward tilt `lift` (default 0.35) and outward tilt `out` (default 0);
//              replaces a `loop`. A jersey with its own backShoulder shares that projection.
//              { t: 'bullhorn', line, from }: Texans sleeve stripe: the jersey's `loop` bands (listed from the hem
//              up, starting `from` cm above it, default 4.5) round the outside and back of the sleeve; on the front
//              both edges curve up into a horn point at the armhole, the `line` colour thinning out inside it
//   jockTag: true or { size, bg, fg } opts in to the woven tag at the lower left
//              front; off by default (a tucked game jersey hides it).
// numPattern (faces of the numbers; also works with font-drawn numbers, as does numShadow):
//   { t: 'dots' | 'feathers' | 'lines' | 'spots' | 'gradient', c, ... } as before; jersey / pants pattern also takes
//   { t: 'speckle', c, per }: fine splatter, per = specks per 10 cm2 (Cardinals Rivalries);
//   { t: 'perf', c, shape: 'tri' | 'dot', step, r, margin, fade, ends: 'both' } perforations clear of the edge, larger
//             toward the foot (Broncos); { t: 'bevel', c, d, light } chiselled facets, c = the shaded side, d = facet
//             width (fraction of the height, default to the ridge) (Vikings Rivalries, Ravens);
//   { t: 'engrave', c, step, w, margin, slope } banknote lines (Packers Stock Certificate); { t: 'text', s, c, sheen, step }
//             foil with a small repeated figure (Seahawks Rivalries); { t: 'weave', c, step } carbon (Lions Concrete)
// Optional pants fields: swoosh (colour of the hip swoosh), hipStyle (finish
//   of the hip logos, default 'pressed').
//   Round the leg, cm run from the side seam, + toward the front; stripes are listed back to front.
//   stripeStart / stripeStop: ends of the stripe up the leg (1 = waist, 0 = knee hem); stripeTaper: [k at waist, k at hem];
//   stripeCut: [top, bottom] cm the end is higher at the front edge than at the back edge (Texans, Colts Anvil)
//   band: { stripe, stop, cut } a second stripe group with its own end (Broncos)
//   pieces: [{ stripe, at, edge: 'back' | 'front', start, stop, taper: [k at start, k at stop], cut }, ...] free-ended
//             pieces: at = cm of the centre, or of the given edge (Ravens, Lions Concrete)
//   flecks: { c, n, at, gap, len, pitch, w } staggered columns of upright flecks behind the side seam (Seahawks Rivalries)
//   kneeBand: [colour, cm high, cm wide] contrast elastic across the back of the knee (Jaguars)
//   heather / frost: as on the jersey (frost.cm = reach either side of the side seam)
//   pattern t: 'bolt': c, i (inline), o (outer line), bw (width factor) (Chargers); 'tiger': c, o (outline), w (panel, cm), from (cm below the waist) (Bengals);
//             'feather': c, w, band: a solid band of colour `band` with feather notches in c (Seahawks)
// Logo keys (anywhere a public/logos key is accepted: helmets, sleeves, chest, tags, wordmarks):
//   'KEY'                              the artwork as it is
//   'KEY@#hex' | 'KEY@white'           one-colour silhouette
//   'KEY@#from>#to,#from>none'         colour by colour: each of the artwork's colours is swapped ('none' =
//             transparent) and its linework kept; '#from' only has to be near the artwork's colour, and
//             '#from~>#to' takes only the islands of that colour that don't touch the mark's rim
//   any of them + '/#hex' or '/#hex:0.02'   an outline round the result (width as a fraction of the mark's
//             longer side, default 0.03); repeat for a second line outside it. 'KEY@/#hex' only outlines.
//   A helmet logo may instead be { img: 'KEY', recolor: { '#from': '#to' }, tint, outline: ['#hex', 0.02] }.
// Helmet logo: { img: key, faces: 'left'|'right' } uses the real team mark;
// `faces` says which way it points so it can face forward on both sides.
// Helmet logo size (decal width in metres) and at ([up, back] on the shell)
//   apply to image and drawn marks alike.
// Helmet nameplate: { bg, fg, text } colours the front bumper; text replaces 'Riddell'.
//   nameplate.rear: { bg, fg, text } colours the rear bumper; text replaces the moulded SPEEDFLEX.
// Helmet rearLogo: { img | t, size, up }: a mark at the back centre of the shell above the rear
//   bumper and NFL shield; size = width in metres (default 0.06), up = aim tilt (default 0).
// Helmet logo t: 'bullhorn' (Texans Battle Red horn): fill, line (the thin inner crescent).
// Helmet logo t: 'text' also takes scaleX (letter width), shift: [front, down] (mark units),
//   star (colour) with starAt: [front, down, radius] (mark units; default centred, 0.08).
// Helmet stripe entries may take a third value, [colour, cm, grout]: the stripe is tiled with
//   grout lines of that colour across it every 1.25 cm (Texans Rivalries street tiles).
import { applyNameplates } from './nameplates.js';

const W = '#FFFFFF';
const K = '#0E0F11';

const sym = (...s) => [...s, ...s.slice(0, -1).reverse()];
const rep = (c, w, gap, n, g = null) => Array.from({ length: n * 2 - 1 }, (_, i) => (i % 2 ? [g, gap] : [c, w]));
const talon = (c) => [[c, 0.8], [null, 0.6], [c, 0.8], [null, 0.6], [c, 0.8]];
const strings = (band, str, n = 6) => [[band, 0.6], ...rep(str, 0.25, 0.35, n, band), [band, 0.6]];
// number sets traced from photos (NFC South, NFC West): shown at their real width (58 is about 1.4 times as wide as tall)
// instead of condensed to the default caps; the back number gives up 1 cm of height for it
const trueWidth = (j) => ({ numMaxW: 0.335, numBackMaxW: 0.325, numBackH: 0.24, ...j });

// shoulder stripes over the pad (Patriots, Jets Classic and Gotham): the ends chosen so that the halves projected from the
// front and from behind have the same curve where they meet
const SWEEP = { t: 'stripes', front: [0.205, 0.171, -0.09], back: [0.205, 0.165, -0.03] };

export const TEAMS = [
  // ───────────────────────────── AFC EAST ─────────────────────────────
  (() => {
    const R = '#00338D', RED = '#C60C30', NAVY = '#0C2340', GRAY = '#919195', GRAY2 = '#6E6D74';
    const logo = { img: 'BUF', faces: 'left', size: 0.14, at: [0.46, 0.22] };
    // cloth shades, matched to 2026 game photos; the helmets keep the brand values above
    const RC = '#0531A0', REDC = '#CE0F28';
    return {
      id: 'BUF', city: 'Buffalo', name: 'Bills', conf: 'AFC', div: 'East',
      colors: [R, RED, W], font: 'bills',
      helmets: [
        { id: 'white', nameplate: { bg: W, img: 'BUF', rear: { bg: W, fg: '#00338D', text: 'BILLS', img: 'BUF_word@#00338D' } }, name: 'White', tag: 'Primary', shell: W, finish: 'gloss', mask: W, stripe: sym([R, 0.8], [RED, 2.8]), stripeWidth: [[0.12, 1.25], [0.72, 0.7]], logo },
        { id: 'red', nameplate: { bg: W, fg: R, text: ' ', rear: { bg: W, fg: R, text: 'BILLS', img: `BUF_word@${R}` } }, name: 'Red', tag: 'Alternate', shell: RED, finish: 'gloss', mask: W, stripe: sym([W, 1.0], [null, 1.0], [R, 1.4]), logo: { ...logo, img: 'BUF@/#FFFFFF:0.02' } },
        { id: 'charge', nameplate: { bg: W, fg: RED, text: ' ', rear: { bg: W, fg: '#C60C30', text: 'BILLS', img: 'BUF_word@#C60C30' } }, name: '"The Charge"', tag: 'New 2026', debut: '2026-09-27', shell: R, finish: 'metallic', mask: R, stripe: null,
          logo: { img: 'BUF_charge' } },
        { id: 'coldfront', nameplate: { bg: W, fg: R, text: ' ', rear: { bg: W, fg: R, text: 'BILLS', img: `BUF_word@${R}` } }, name: 'Cold Front', tag: 'Rivalries', shell: W, finish: 'gloss', mask: W, stripe: null,
          logo: { img: 'BUF@#A9B0B8/#00338D:0.018', faces: 'right', size: 0.14, at: [0.46, 0.22] } },
      ],
      jerseys: [
        { id: 'royal', name: 'Royal Blue', tag: 'Home', numStyle: 'twill', base: RC, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.077, wordPos: 0.62, num: [W, REDC, NAVY], numO: [0.034, 0.016], tvO: [0.035, 0.025], plateBar: true, tv: 'shoulder', word: { img: 'BUF_word@white', h: 0.02, style: 'embroidered' }, plateFont: 'condensed', neckTag: { img: 'BUF', w: 0.055 },
          collar: { bands: [[NAVY, 0.3], [REDC, 0.85], [W, 1.95]], lining: W }, sleeve: { stripes: sym([NAVY, 0.15], [REDC, 0.85], [W, 1.8], [REDC, 0.85], [NAVY, 0.15], [null, 1.9]), from: 1.8 } },
        { id: 'white', name: 'White', tag: 'Road', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.077, wordPos: 0.62, num: [RC, REDC, NAVY], numO: [0.034, 0.016], tvO: [0.035, 0.025], plateBar: true, tv: 'shoulder', word: { img: 'BUF_word@#00338D', h: 0.02, style: 'embroidered' }, plateFont: 'condensed', neckTag: { img: 'BUF', w: 0.055 },
          collar: { bands: [[REDC, 0.9], [NAVY, 0.25], [RC, 1.7]], lining: RC }, sleeve: { stripes: sym([REDC, 0.85], [NAVY, 0.2], [RC, 1.7], [NAVY, 0.2], [REDC, 0.85], [null, 1.8]), from: 1.8 } },
        { id: 'red', name: 'Red', tag: 'Alternate', numStyle: 'twill', base: REDC, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.077, wordPos: 0.62, num: [W, RC], tv: 'shoulder', word: { img: 'BUF_word@white', h: 0.02, style: 'embroidered' }, plateFont: 'condensed',
          sleeve: { stripes: sym([RC, 0.35], [W, 1.3], [RC, 0.35], [REDC, 0.7]), from: 2 } },
        { id: 'coldfront', name: 'Cold Front', tag: 'Rivalries', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.06, wordPos: 0.6, num: ['#C2C7CC', RC], numO: [0.04, 0], plateBar: true, tv: 'shoulder', word: { img: 'BUF_city', w: 0.117, style: 'embroidered' },
          frost: { c: '#8D98A5', cm: 15 }, collar: { yoke: 4 }, neckTag: { s: 'BILLS MAFIA', c: RC, at: 'inside' }, sleeveLogo: 'BUF@#00338D>#B9C0C8,#C60C3D>#A3ACB5,#FFFFFF>#00338D/#00338D:0.014/#B9C0C8:0.014', sleeveLogoFaces: 'right', sleeveLogoAt: 6.5, sleeveLogoSize: 0.1, swoosh: RC, plateColor: RC },
        { id: 'nickel', name: 'Nickel City', tag: 'New 2026', debut: '2026-09-27', numStyle: 'twill', base: GRAY, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.045, num: [RC, W, REDC], numO: [0.024, 0.015], tv: 'shoulder',
          collar: RC, neckTag: { s: 'GO BILLS', c: W, at: 'inside' }, chestLogo: 'BUF', chestLogoAt: [0.118, 0.133], chestLogoSize: 0.078, plateColor: W, swoosh: W, sleeve: { stripes: sym([GRAY2, 0.3], [null, 0.4], [GRAY2, 1.0], [null, 0.4], [GRAY2, 0.3], [null, 1.3]), from: 2 } },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, stripe: sym([NAVY, 0.2], [RC, 2], [REDC, 2.6]), hipLogo: 'BUF', swoosh: RC },
        { id: 'royal', name: 'Royal Blue', base: RC, stripe: sym([W, 2], [REDC, 2.7]), hipLogo: 'BUF', swoosh: W },
        { id: 'ice', name: 'Cold Front', tag: 'Rivalries', base: W, stripe: null, frost: { c: '#A9B4C0', cm: 9 }, swoosh: RC, belt: '#E6E8EB' },
        { id: 'gray', name: 'Nickel City Gray', tag: 'New 2026', debut: '2026-09-27', base: GRAY, stripe: sym([GRAY2, 0.5], [null, 1.5], [GRAY2, 2.8]), hipLogo: 'BUF', swoosh: W, belt: '#85888B' },
      ],
      socks: [
        { id: 'royal', name: 'Royal', base: RC },
        { id: 'red', name: 'Red', base: REDC },
        { id: 'white', name: 'White', base: W },
      ],
      looks: [
        { name: 'Home', h: 'white', j: 'royal', p: 'white', s: 'royal', status: 'worn', note: 'Sep 17 vs DET (first game in the new Highmark Stadium), Oct 4 vs NE, Nov 1 vs BAL' },
        { name: 'Home (Red Helmet)', h: 'red', j: 'royal', p: 'white', s: 'red', status: 'worn', note: 'Dec 19 vs CHI' },
        { name: 'All Royal', h: 'white', j: 'royal', p: 'royal', s: 'royal', status: 'worn', note: 'Sep 13 at HOU' },
        { name: 'Thanksgiving', h: 'white', j: 'royal', p: 'royal', s: 'white', status: 'worn', note: 'Nov 26 vs KC' },
        { name: 'Road (All White)', h: 'white', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Oct 12 at LAR, Nov 15 at NYJ, Dec 13 at GB' },
        { name: 'Road (Royal Socks)', h: 'white', j: 'white', p: 'white', s: 'royal', status: 'worn', note: 'Nov 9 at MIN' },
        { name: 'Road (Royal Pants)', h: 'white', j: 'white', p: 'royal', s: 'royal', status: 'worn', note: 'Dec 6 at NE' },
        { name: 'Road (Royal Pants, White Socks)', h: 'white', j: 'white', p: 'royal', s: 'white', status: 'worn', note: 'Oct 18 at LV' },
        { name: 'Cold Front', h: 'coldfront', j: 'coldfront', p: 'ice', s: 'white', status: 'worn', note: 'Rivalries set; Nov 22 vs MIA' },
        { name: 'Nickel City', h: 'charge', j: 'nickel', p: 'gray', s: 'royal', debut: '2026-09-27', note: 'Sep 27 vs LAC' },
        { name: 'Christmas Road', h: 'red', j: 'white', p: 'white', s: 'red', debut: '2026-12-25', note: 'Red helmet with road whites, Dec 25 at DEN' },
        { name: 'Red Alternate', h: 'white', j: 'red', p: 'white', s: 'red', status: 'worn', note: 'Not yet worn in 2026; scheduled Jan 10 vs NYJ' },
      ],
    };
  })(),

  (() => {
    const AQUA = '#008E97', OR = '#FC4C02', DARK = '#121827', TBAQ = '#03758D';
    const logo = { img: 'MIA', faces: 'right', size: 0.15, at: [0.46, 0.26] };
    return {
      id: 'MIA', city: 'Miami', name: 'Dolphins', conf: 'AFC', div: 'East',
      colors: [AQUA, OR, '#005778'], font: 'round',
      helmets: [
        { id: 'white', nameplate: { bg: W, fg: OR, text: 'MIAMI', img: `MIA_word_city@${OR}`, rear: { bg: W, fg: AQUA, text: 'Dolphins', img: `MIA_word_name@${AQUA}` } }, name: 'White', tag: 'Primary', shell: W, finish: 'gloss', mask: W, stripe: sym([OR, 0.6], [AQUA, 2.0]), logo },
        { id: 'dark', nameplate: { bg: W, fg: OR, text: 'MIAMI', img: `MIA_word_city@${OR}`, rear: { bg: W, fg: AQUA, text: 'Dolphins', img: `MIA_word_name@${AQUA}` } }, name: 'Dark Water', tag: 'Rivalries', shell: '#1B1E2A', finish: 'matte', mask: '#12141F', stripe: sym([OR, 0.5], [AQUA, 2.0]), logo: { ...logo, img: 'MIA@#008E97>#0E111C,#FFFFFF>#008E97' } },
        { id: 'throwback', name: '1966 Throwback', tag: 'Throwback', shell: W, finish: 'gloss', mask: '#A9ACB0', stripe: sym([TBAQ, 1.0], [null, 0.6], [OR, 1.6]), logo: { img: 'MIA_tb', faces: 'left', size: 0.12, at: [0.4, 0.26] } },
      ],
      jerseys: [
        { id: 'aqua', name: 'Aqua', tag: 'Home', numStyle: 'twill', base: AQUA, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.064, wordPos: 0.5, num: [W, OR], numO: [0.033, 0], tvO: [0.04, 0], font: 'dolphins', tv: 'shoulder', word: { img: 'MIA_word_name@white', h: 0.028, style: 'embroidered' },
          plateOutline: [OR], plateO: [0.035], neckTag: { s: 'MIAMI', c: OR, at: 'inside' }, sleeveLogo: 'MIA', sleeveLogoFaces: 'right', sleeveLogoAt: 6.6, sleeveLogoSize: 0.085, swoosh: OR },
        { id: 'white', name: 'White', tag: 'Road', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.064, wordPos: 0.5, num: [AQUA, OR], numO: [0.033, 0], tvO: [0.04, 0], font: 'dolphins', tv: 'shoulder', word: { img: 'MIA_word_name', h: 0.028, style: 'embroidered' },
          plateOutline: [OR], plateO: [0.035], neckTag: { s: 'MIAMI', c: OR, at: 'inside' }, sleeveLogo: 'MIA', sleeveLogoFaces: 'right', sleeveLogoAt: 6.6, sleeveLogoSize: 0.085, swoosh: OR },
        { id: 'darkwater', name: 'Dark Water', tag: 'Rivalries', numStyle: 'twill', base: DARK, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.077, wordPos: 0.62, num: ['#4A8C88'], numPattern: { t: 'bevel', c: '#00B0C1', d: 0.055 }, plateColor: OR, font: 'dolphins', tv: 'shoulder',
          // MIAMI in orange over an offset aqua layer
          word: { img: 'MIA_word_city@#FC4C02/#19A3AC:0.011:0.012', h: 0.0187, style: 'embroidered' },
          collar: { bands: [[OR, 1.6]], rib: false, lining: OR }, neckTag: { s: 'GO FINS!', c: W, at: 'inside' }, sleeve: { fin: { c: AQUA, top: '#0B7A88', stripe: OR } }, swoosh: OR },
        { id: 'tbaqua', name: '1966 Aqua', tag: 'Throwback', numStyle: 'twill', base: AQUA, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.048, num: [W, OR], numO: [0.038, 0], tvO: [0.045, 0], font: 'dolphinsTb', tv: 'shoulder', swoosh: OR,
          sleeve: { stripes: sym([W, 1.6], [OR, 1.6], [W, 2.2]), from: 1.4 } },
        { id: 'tbwhite', name: '1966 White', tag: 'Throwback', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.048, num: [AQUA, OR], numO: [0.038, 0], tvO: [0.045, 0], font: 'dolphinsTb', tv: 'shoulder', swoosh: OR,
          sleeve: { stripes: sym([AQUA, 1.6], [W, 0.3], [OR, 1.55], [W, 0.3], [AQUA, 2.9]), from: 0.9 } },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, stripe: [[OR, 0.8], [AQUA, 4.4], [OR, 0.8]], swoosh: OR },
        { id: 'aqua', name: 'Aqua', base: AQUA, stripe: [[OR, 0.8], [W, 4.4], [OR, 0.8]], swoosh: OR },
        { id: 'black', name: 'Dark Water', tag: 'Rivalries', base: DARK, stripe: null, pieces: [{ stripe: [[AQUA, 4.2], [OR, 1.1], ['#0B7A88', 2]], at: -3.4, edge: 'back', start: 0.86, stop: 0, taper: [0, 1] }], swoosh: OR, belt: '#101218' },
        { id: 'tbwhite', name: '1966 White', tag: 'Throwback', base: W, stripe: sym([AQUA, 1.7], [OR, 1.7]), swoosh: OR },
      ],
      socks: [
        { id: 'aqua', name: 'Aqua', base: AQUA },
        { id: 'black', name: 'Black', base: DARK },
        { id: 'tbwhite', name: 'Throwback White', base: AQUA, stripes: [[W, 0.9], [OR, 1.6], [W, 0.8], [AQUA, 1.4], [W, 0.9], [OR, 1.6], [W, 0.8]], stripesFrom: 11, lower: [W, 21] },
      ],
      looks: [
        { name: 'Home', h: 'white', j: 'aqua', p: 'white', s: 'aqua', status: 'worn', note: 'Oct 25 at NYJ' },
        { name: 'All Aqua', h: 'white', j: 'aqua', p: 'aqua', s: 'aqua', status: 'worn', note: 'Nov 22 at BUF' },
        { name: 'White', h: 'white', j: 'white', p: 'white', s: 'aqua', status: 'worn', note: 'Home and road; most recently Dec 6 at DEN' },
        { name: 'Road', h: 'white', j: 'white', p: 'aqua', s: 'aqua', status: 'worn', note: 'Home and road; most recently Dec 20 at GB' },
        { name: '1966 White', h: 'throwback', j: 'tbwhite', p: 'tbwhite', s: 'tbwhite', status: 'worn', note: 'Dec 13 vs CHI' },
        { name: '1966 Aqua', h: 'throwback', j: 'tbaqua', p: 'tbwhite', s: 'tbwhite', status: 'worn', note: 'Not worn in 2026' },
        { name: 'Dark Water', h: 'dark', j: 'darkwater', p: 'black', s: 'black', status: 'worn', note: 'Rivalries set, first worn 2025; scheduled Jan 3 vs BUF' },
      ],
    };
  })(),

  (() => {
    const NAVY = '#002244', RED = '#C60C30', SIL = '#C0C4C8', STORM = '#4C5D81', STORM2 = '#47587E', BLUE = '#1F49A6';
    // cloth shades, matched to 2026 game photos; the helmets keep the brand values above
    const REDC = '#CE0E1D';
    return {
      id: 'NE', city: 'New England', name: 'Patriots', conf: 'AFC', div: 'East',
      colors: [NAVY, RED, SIL], font: 'patriots',
      helmets: [
        { id: 'silver', nameplate: { bg: '#C6CACE', fg: NAVY, text: 'PATRIOTS', img: `NE_word@${NAVY}`, rear: { bg: '#C6CACE', fg: NAVY, text: 'PATRIOTS', img: `NE_word@${NAVY}` } }, name: 'Silver', tag: 'Primary', shell: '#C6CACE', finish: 'metallic', mask: RED, stripe: null, logo: { img: 'NE', faces: 'right', size: 0.15, at: [0.46, 0.3] } },
        { id: 'white', nameplate: { bg: W, fg: RED, text: 'PATRIOTS', img: `NE_word@${RED}`, rear: { bg: W, fg: RED, text: 'NEW ENGLAND' } }, name: "Nor'easter White", tag: 'Rivalries', shell: W, finish: 'gloss', mask: '#C6CACE', stripe: null, logo: { img: 'NE@#002244>#4A5E86,#C60C30>#B4BBC2,#B0B7BC>#D5DADF', faces: 'right', size: 0.15, at: [0.46, 0.3] } },
        { id: 'pat', nameplate: { bg: W, fg: RED, text: 'PATRIOTS', img: `NE_word@${RED}`, rear: { bg: W, fg: RED, text: 'PATRIOTS', img: `NE_word@${RED}` } }, name: 'Pat Patriot', tag: 'Throwback', shell: W, finish: 'gloss', mask: W, stripe: sym([RED, 1.6], [null, 0.35], [BLUE, 1.6]), logo: { img: 'NE_pat', faces: 'left', size: 0.13, at: [0.5, 0.3] } },
      ],
      jerseys: [
        { id: 'navy', name: 'Navy', tag: 'Home', numStyle: 'twill', base: NAVY, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.069, wordPos: 0.55, num: [W, SIL, REDC], numO: [0.019, 0.015], word: { img: 'NE_word@white', h: 0.0187, style: 'embroidered' }, chestPatches: [{ img: 'NE@/#FFFFFF:0.02', at: [-0.003, 0.2055], size: 0.034 }], neckTag: { s: 'WE ARE ALL PATRIOTS', c: REDC, font: 'condensed', at: 'inside' }, plateFont: 'heavyBlock', plateBar: true, collar: { yoke: 2.4 },
          sleeveLogo: 'NE', sleeveLogoFaces: 'right', sleeveLogoAt: 6.6, sleeveLogoSize: 0.098, sweep: { ...SWEEP, bands: [[REDC, 3], [W, 3], [REDC, 3]] } },
        { id: 'white', name: 'White', tag: 'Road', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.069, wordPos: 0.55, num: [NAVY, SIL, REDC], numO: [0.019, 0.015], word: { img: 'NE_word@#002244', h: 0.0187, style: 'embroidered' }, chestPatches: [{ img: 'NE@/#FFFFFF:0.02', at: [-0.003, 0.2055], size: 0.034 }], neckTag: { s: 'WE ARE ALL PATRIOTS', c: NAVY, font: 'condensed', at: 'inside' }, plateFont: 'heavyBlock', collar: { yoke: 2.4 },
          sleeveLogo: 'NE', sleeveLogoFaces: 'right', sleeveLogoAt: 6.6, sleeveLogoSize: 0.098, sweep: { ...SWEEP, bands: [[REDC, 3], [NAVY, 3], [REDC, 3]] } },
        { id: 'noreaster', name: "Nor'easter", tag: 'Rivalries', numStyle: 'twill', base: STORM, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.036, num: [W, NAVY], numO: [0.03, 0], numShadow: { color: NAVY, dx: -0.03, dy: 0.02 },
          numPattern: { t: 'perf', c: '#46526B', step: 0.027, r: 0.22, margin: 0.035, fade: -1 }, collar: { lining: REDC }, collarStars: { c: REDC, at: [7.4, 16] }, neckTag: { s: 'We Are All Patriots', c: W, font: 'script', at: 'inside' }, swoosh: REDC,
          sleeveLogo: 'NE_mono', sleeveLogoAt: 6.8, sleeveLogoSize: 0.095, sweep: { ...SWEEP, bands: [[SIL, 3.4], [NAVY, 2.2], [SIL, 3.4]] } },
        { id: 'red', name: 'Pat Patriot Red', tag: 'Throwback', numStyle: 'twill', base: REDC, swooshUp: 0.75, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.036, num: [W, BLUE], numO: [0.022, 0], tvO: [0.04, 0], font: 'patPatriot', tv: 'sleeve', collar: { yoke: 1.4 },
          sweep: { ...SWEEP, bands: [[W, 2.3], [BLUE, 3], [W, 2.3]] } },
      ],
      pants: [
        { id: 'silver', name: 'Silver', base: SIL, stripe: sym([REDC, 2.8], [NAVY, 2.8]), swoosh: NAVY },
        { id: 'navy', name: 'Navy', base: NAVY, stripe: sym([REDC, 2.8], [W, 2.8]), swoosh: W },
        { id: 'plainwhite', name: 'White', base: W, stripe: sym([REDC, 2.8], [NAVY, 2.8]), swoosh: NAVY },
        { id: 'white', name: "Nor'easter White", tag: 'Rivalries', base: W, stripe: sym([SIL, 1.0], [NAVY, 4.4]), stripeStart: 0.62, stripeTaper: [0, 1.2], swoosh: REDC },
        { id: 'tbwhite', name: 'Throwback White', tag: 'Throwback', base: W, stripe: sym([REDC, 2], [null, 0.8], [BLUE, 2]), swoosh: BLUE },
      ],
      socks: [
        { id: 'navy', name: 'Navy', base: NAVY },
        { id: 'white', name: 'White', base: W },
        { id: 'storm', name: 'Storm', base: STORM2 },
        { id: 'tb', name: 'Throwback White', base: W, stripes: [[REDC, 1], [W, 0.6], [BLUE, 1], [W, 0.6], [REDC, 1]], stripesFrom: 27 },
      ],
      looks: [
        { name: 'Home', h: 'silver', j: 'navy', p: 'navy', s: 'navy', status: 'worn', note: 'Oct 18 vs NYJ, Nov 8 vs GB' },
        { name: 'Home (Silver Pants)', h: 'silver', j: 'navy', p: 'silver', s: 'navy', status: 'worn', note: 'Sep 20 vs PIT, Nov 1 at MIA' },
        { name: 'Road (Navy Pants)', h: 'silver', j: 'white', p: 'navy', s: 'white', status: 'worn', note: 'Sep 9 at SEA, Nov 29 at LAC, Dec 21 at KC' },
        { name: 'Road (Silver Pants)', h: 'silver', j: 'white', p: 'silver', s: 'white', status: 'worn', note: 'Oct 4 at BUF, Nov 15 vs DET in Munich' },
        { name: 'Road (All White)', h: 'silver', j: 'white', p: 'plainwhite', s: 'white', status: 'worn', note: 'Sep 27 at JAX, Oct 22 at CHI' },
        { name: "Nor'easter", h: 'white', j: 'noreaster', p: 'white', s: 'storm', status: 'worn', note: 'Rivalries set; Dec 6 vs BUF' },
        { name: 'Pat Patriot', h: 'pat', j: 'red', p: 'tbwhite', s: 'tb', status: 'worn', note: 'Oct 11 vs LV and Dec 10 vs MIN' },
      ],
    };
  })(),

  (() => {
    const G = '#125740', CG = '#0F6239', K2 = '#101010', GOTHAM = '#474B3D', GCAP = '#25272B', GR = '#B4B6B1';
    const logo = { img: 'NYJ_word', size: 0.15, at: [0.46, 0.3] };
    // Classic cloth, matched to 2026 game photos; the helmet keeps the value above
    const CGC = '#0B6046';
    return {
      id: 'NYJ', city: 'New York', name: 'Jets', conf: 'AFC', div: 'East',
      colors: [G, W, K2], font: 'jets',
      helmets: [
        { id: 'green', nameplate: { bg: W, fg: G, text: 'NY', rear: { bg: W, fg: G, text: 'NEW YORK' } }, name: 'Legacy Green', tag: 'Primary', shell: G, finish: 'metallic', mask: W, stripe: null, logo: { ...logo, img: 'NYJ_word@white' } },
        { id: 'white', nameplate: { bg: W, fg: G, text: 'NY', rear: { bg: W, fg: G, text: 'NEW YORK' } }, name: 'White Out', tag: 'New 2026', debut: '2026-09-20', shell: W, finish: 'gloss', mask: W, stripe: [[G, 2.4]], logo },
        { id: 'black', nameplate: { bg: W, fg: G, text: 'NY', rear: { bg: W, fg: G, text: 'NEW YORK' } }, name: 'Stealth Black', tag: 'Alternate', shell: K2, finish: 'matte', mask: G, stripe: null, logo },
        { id: 'classic', nameplate: { bg: W, fg: CG, text: 'JETS', img: `NYJ_word_plain@${CG}`, rear: { bg: W, fg: CG, text: 'NEW YORK' } }, name: 'Classic', tag: 'Throwback', shell: W, finish: 'gloss', mask: '#BFC2C5', stripe: sym([CG, 1.9], [null, 1.9]), logo: { img: 'NYJ_classic', size: 0.12, at: [0.46, 0.3] } },
        { id: 'gotham', name: 'Gotham Black', tag: 'Rivalries', shell: '#1C1D1E', finish: 'matte', mask: K2, stripe: [['#2C2D31', 2.4]], logo: { ...logo, img: 'NYJ_word@#C4C3BE' } },
      ],
      jerseys: [
        { id: 'green', name: 'Legacy Green', tag: 'Home', numStyle: 'twill', base: G, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.045, num: [W], plateFont: 'squareBlock', tv: 'shoulder', collar: W,
          sleeve: { stripes: [[W, 3.4], [null, 2.4], [W, 3.4]], from: 1.4 } },
        { id: 'white', name: 'Spotlight White', tag: 'Road', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.045, num: [G], plateFont: 'squareBlock', tv: 'shoulder', collar: G,
          sleeve: { stripes: [[G, 3.4], [null, 2.4], [G, 3.4]], from: 1.4 } },
        { id: 'black', name: 'Stealth Black', tag: 'Alternate', numStyle: 'twill', base: K2, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.036, num: [W, G], numO: [0.022, 0], tvO: [0.035, 0], plateFont: 'squareBlock', tv: 'shoulder', collar: G,
          sleeve: { stripes: [[G, 3.4], [null, 2.4], [G, 3.4]], from: 1.4 } },
        { id: 'classic', name: 'Classic', tag: 'Throwback', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.045, num: [CGC], font: 'jetsClassic', plateFont: 'squareBlock', tv: 'sleeve', tvNum: [W], swoosh: W, collar: { yoke: 0.3 }, sleeve: { cap: CGC },
          sweep: { ...SWEEP, bands: [[CGC, 3], [W, 3], [CGC, 3]], cut: 0 } },
        { id: 'gotham', name: 'Gotham City FC', tag: 'Rivalries', numStyle: 'twill', base: GOTHAM, numMaxW: 0.35, numBackMaxW: 0.325, num: ['#DAD9D4', '#9A9C96'], numO: [0.035, 0], font: 'gotham', plateFont: 'roundBlock', tv: 'sleeve', chestLogo: 'NYJ_plane', neckTag: { s: 'Gotham City Football', c: '#B4B6A8', font: 'blackletter', at: 'inside' }, swoosh: W,
          sleeve: { cap: GCAP, pattern: { t: 'diamondplate', c: '#4A5243' } }, sweep: { ...SWEEP, bands: sym([GCAP, 3], [GR, 3]), cut: 0 } },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, stripe: [[G, 6.5]], stripeTaper: [0.8, 1.15], swoosh: G },
        { id: 'green', name: 'Green', base: G, stripe: [[W, 6.5]], stripeTaper: [0.8, 1.15], swoosh: W },
        { id: 'black', name: 'Black', base: K2, stripe: [[G, 6.5]], stripeTaper: [0.8, 1.15], swoosh: W },
        { id: 'classic', name: 'Classic White', tag: 'Throwback', base: W, stripe: sym([CGC, 2.5], [null, 2.5]), swoosh: CGC },
        { id: 'gotham', name: 'Gotham', tag: 'Rivalries', base: GOTHAM, stripe: sym([GCAP, 2.5], [GR, 2.7]), swoosh: W, belt: '#232624' },
      ],
      socks: [
        { id: 'green', name: 'Green', base: G },
        { id: 'white', name: 'White', base: W },
        { id: 'black', name: 'Black', base: K2 },
        { id: 'classic', name: 'Classic', base: W, stripes: [[CGC, 1.6], [null, 1], [CGC, 1.6]], stripesFrom: 20 },
      ],
      looks: [
        { name: 'Home', h: 'green', j: 'green', p: 'green', s: 'green', status: 'worn', note: 'Nov 1 vs LV, Nov 29 at MIA, Dec 20 at ARI' },
        { name: 'Home (White Pants)', h: 'green', j: 'green', p: 'white', s: 'green', status: 'worn', note: 'Oct 11 vs CLE, Dec 13 vs DEN' },
        { name: 'Road', h: 'green', j: 'white', p: 'green', s: 'white', status: 'worn', note: 'Sep 13 at TEN, Sep 27 at DET, Oct 18 at NE, Nov 22 at LAC' },
        { name: 'Road (Green Socks)', h: 'green', j: 'white', p: 'green', s: 'green', status: 'worn', note: 'Oct 4 at CHI, Nov 8 at KC' },
        { name: 'White Out', h: 'white', j: 'white', p: 'white', s: 'white', debut: '2026-09-20', note: 'Home opener, Sep 20 vs GB' },
        { name: 'Stealth', h: 'black', j: 'black', p: 'black', s: 'black', status: 'worn', note: 'Nov 15 vs BUF' },
        { name: 'Classic', h: 'classic', j: 'classic', p: 'classic', s: 'classic', status: 'worn', note: 'Oct 25 vs MIA' },
        { name: 'Gotham City FC', h: 'gotham', j: 'gotham', p: 'gotham', s: 'black', status: 'worn', note: 'Rivalries set, first worn 2025; scheduled Dec 27 vs NE' },
      ],
    };
  })(),

  // ───────────────────────────── AFC NORTH ─────────────────────────────
  (() => {
    const P = '#321C70', MID = '#1A0E3D', GOLD = '#B8923A', MP = '#4B2AA0';
    // lettering on the panel sewn in at the back of the collar
    const strip = (s, c) => ({ s, c, on: 'collar', font: 'roman', h: 0.0095, tracking: 0.1 });
    // the pants stripe: a short block at the hip, then a second piece set further forward that runs to a point above the knee
    // (a thin darker line down the back edge of both; the front edge of the long one curves in)
    const slash = (c, line = MID) => ({ pieces: [
      { stripe: [[line, 0.5], [c, 3.7]], at: 0.6, edge: 'front', start: 1, stop: 0.865, cut: [0, 1.2] },
      { stripe: [[line, 0.5], [c, 4.1]], at: 0.2, edge: 'back', start: 0.85, stop: 0.5, taper: [1, 0.86], cut: [1.2, 0] },
      { stripe: [[line, 0.5], [c, 4.1]], at: 0.2, edge: 'back', start: 0.501, stop: 0.12, taper: [0.86, 0] },
    ] });
    const logo = { img: 'BAL', left: 'BAL_left', faces: 'right', size: 0.15, at: [0.46, 0.3] };
    // cloth shade, matched to 2026 game photos; the helmets keep the brand value above
    const PC = '#402B75';
    return {
      id: 'BAL', city: 'Baltimore', name: 'Ravens', conf: 'AFC', div: 'North',
      colors: [P, K, GOLD], font: 'ravens',
      helmets: [
        { id: 'black', nameplate: { bg: W, fg: '#B8942F', text: 'RAVENS', img: 'BAL_word_name', rear: { bg: W, fg: '#B8942F', text: 'RAVENS', img: 'BAL_word_name@#B8942F' } }, name: 'Black', tag: 'Primary', shell: '#0B0B0C', finish: 'gloss', mask: K, stripe: [['#4A35A8', 1.4], [null, 1.4], ['#4A35A8', 1.4]], stripeSpan: [0.5, 0.73], stripeWidth: [[0.5, 0], [0.62, 1]], logo },
        { id: 'rising', nameplate: { bg: W, fg: '#B8942F', text: 'RAVENS', img: 'BAL_word_name', rear: { bg: W, fg: '#B8942F', text: 'RAVENS', img: 'BAL_word_name@#B8942F' } }, name: 'Purple Rising', tag: 'Alternate', shell: '#34177A', finish: 'satin', mask: GOLD, stripe: [[GOLD, 1.4], [null, 1.4], [GOLD, 1.4]], stripeSpan: [0.5, 0.73], stripeWidth: [[0.5, 0], [0.62, 1]], logo: { ...logo, img: 'BAL_purple', left: 'BAL_purple_left' } },
        { id: 'darkness', nameplate: { bg: W, fg: '#7A1420', text: 'RAVENS', img: 'BAL_word_name@#7A1420', rear: { bg: W, fg: '#7A1420', text: 'RAVENS', img: 'BAL_word_name@#7A1420' } }, name: 'Darkness', tag: 'New 2026', debut: '2026-11-16', shell: '#2C2D31', finish: 'matte', mask: K, stripe: [['#050506', 1.4], [null, 1.4], ['#050506', 1.4]], stripeSpan: [0.5, 0.73], stripeWidth: [[0.5, 0], [0.62, 1]], logo: { img: 'BAL_dark', size: 0.1, at: [0.46, 0.3] } },
      ],
      jerseys: [
        { id: 'purple', name: 'Purple', tag: 'Home · New 2026', numStyle: 'twill', base: PC, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.085, wordPos: 0.7, num: [W, '#6E5494', K], numO: [0.018, 0.014], tvO: [0.03, 0.025], tv: 'shoulder', word: { img: 'BAL_word_name@white', h: 0.019, style: 'embroidered' },
          plateFont: 'condensed', plateBar: true, plateColor: W, neckTag: [strip('BALTIMORE', '#0A0A0C'), { s: 'PLAY LIKE A RAVEN', c: W, font: 'roman', at: 'inside' }],
          collar: { back: { c: ['#7C5C9C', '#5A5AA2', '#4C68A6'], w: [5, 5.4] } }, feathers: K, sleevePatchAt: 6.8, sleevePatch: { t: 'mdshield' }, sleeve: { stripes: [[K, 2]], from: 0 } },
        { id: 'white', name: 'White', tag: 'Road · New 2026', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.085, wordPos: 0.7, num: [PC, '#6E5494', K], numO: [0.022, 0.014], tv: 'shoulder', word: { s: 'BALTIMORE', c: '#101014', font: 'roman', h: 0.0144, tracking: 0.03, scaleX: 1.25 },
          plateFont: 'condensed', plateBar: true, plateColor: K, neckTag: [strip('RAVENS', W), { s: 'PLAY LIKE A RAVEN', c: PC, font: 'roman', at: 'inside' }],
          collar: { back: { c: PC, w: [5, 5.4] } }, feathers: PC, sleevePatchAt: 6.8, sleevePatch: { t: 'mdshield' }, sleeve: { stripes: [[PC, 2]], from: 0 } },
        { id: 'rising', name: 'Purple Rising', tag: 'Alternate · Updated', debut: '2026-11-05', numStyle: 'twill', base: PC, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.08, wordPos: 0.74, num: [GOLD, '#4A2F86', W], numO: [0.014, 0.022], tv: 'shoulder', word: { img: 'BAL_word_name@#B8923A', h: 0.019, style: 'embroidered' },
          plateFont: 'condensed', plateBar: true, plateColor: W, neckTag: [strip('BALTIMORE', GOLD), { s: 'PURPLE RISING', c: GOLD, font: 'blackletter', at: 'inside' }], swoosh: W,
          collar: { back: { w: [5, 5.4] } }, sleevePatchAt: 6.8, sleevePatch: { t: 'mdshield', band: '#2A1762', edge: GOLD, text: GOLD, a: '#2A1762', b: GOLD, c: '#2A1762', d: GOLD } },
        { id: 'darkness', name: 'Darkness', tag: 'New 2026', debut: '2026-11-16', numStyle: 'twill', base: '#0A0A0B', numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.09, wordPos: 0.65, num: [W, '#5B3AAE', '#2C1660'], numO: [0.02, 0.014], tv: 'shoulder', word: { img: 'BAL_word_name@white', h: 0.019, style: 'embroidered' },
          plateFont: 'condensed', plateBar: true, plateColor: W, neckTag: [strip('BALTIMORE', '#24104F'), { s: 'DARKNESS THERE AND NOTHING MORE', c: MP, font: 'condensed', h: 0.009, at: 'inside' }], swoosh: W,
          collar: { back: { c: ['#7B4FA6', '#5348A0', '#3F5CA6'], w: [5, 5.4] } }, feathers: '#50348F', sleevePatchAt: 6.8, sleevePatch: { t: 'mdshield', band: '#17171A', edge: '#8E9096', text: '#B4B6BC', a: '#17171A', b: '#8E9096', c: '#3A3B40', d: '#8E9096' }, sleeve: { stripes: [[MP, 2]], from: 0 } },
      ],
      pants: [
        { id: 'white', name: 'White', tag: 'New 2026', base: W, ...slash(PC), swoosh: PC },
        { id: 'purple', name: 'Purple', tag: 'New 2026', base: PC, ...slash(K), swoosh: W },
        { id: 'goldstripe', name: 'Purple (Gold Stripe)', tag: 'New 2026', base: PC, ...slash(GOLD), swoosh: W },
        { id: 'black', name: 'Black', tag: 'New 2026', base: '#0A0A0B', ...slash(MP), swoosh: W },
      ],
      socks: [
        { id: 'white', name: 'White', base: W },
        { id: 'purple', name: 'Purple', base: PC },
        { id: 'black', name: 'Black', base: '#0A0A0B' },
      ],
      looks: [
        { name: 'Home', h: 'black', j: 'purple', p: 'white', s: 'purple', status: 'worn', note: 'Oct 4 vs TEN, Dec 13 vs TB' },
        { name: 'All Purple', h: 'black', j: 'purple', p: 'purple', s: 'purple', status: 'worn', note: 'Oct 25 vs CIN' },
        { name: 'Purple over Black', h: 'black', j: 'purple', p: 'black', s: 'black', status: 'worn', note: 'Sep 27 vs DAL in Rio de Janeiro' },
        { name: 'Road', h: 'black', j: 'white', p: 'purple', s: 'white', status: 'worn', note: 'Oct 11 at ATL, Nov 22 at CAR, Dec 20 at PIT' },
        { name: 'Road (Black Pants)', h: 'black', j: 'white', p: 'black', s: 'black', status: 'worn', note: 'Oct 18 at CLE, Nov 29 at HOU' },
        { name: 'Road (Black Pants, White Socks)', h: 'black', j: 'white', p: 'black', s: 'white', status: 'worn', note: 'Sep 13 at IND' },
        { name: 'Road (All White)', h: 'black', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Nov 1 at BUF' },
        { name: 'White Noise', h: 'rising', j: 'white', p: 'white', s: 'white', debut: '2026-09-20', note: 'Purple helmet with road whites, Sep 20 vs NO' },
        { name: 'Purple Rising', h: 'rising', j: 'rising', p: 'goldstripe', s: 'purple', debut: '2026-11-05', note: 'Nov 5 vs JAX' },
        { name: 'Darkness Falls', h: 'darkness', j: 'darkness', p: 'black', s: 'black', debut: '2026-11-16', note: 'Nov 16 vs LAC' },
      ],
    };
  })(),

  (() => {
    const OR = '#FB4F14', BK = '#0B0B0B';
    // cloth shade, matched to 2026 game photos; the helmets keep the brand value above
    const ORC = '#FC5A10';
    return {
      id: 'CIN', city: 'Cincinnati', name: 'Bengals', conf: 'AFC', div: 'North',
      colors: [OR, BK, W], font: 'bengals',
      helmets: [
        { id: 'tiger', nameplate: { bg: W, img: 'CIN', rear: { bg: W, fg: BK, text: 'BENGALS', img: `CIN_word_name@${BK}` } }, name: 'Tiger Stripe', tag: 'Primary', shell: '#FC5A10', finish: 'gloss', mask: BK, pattern: { t: 'tiger', c: BK }, logo: { t: 'none' } },
        { id: 'white', nameplate: { bg: W, img: 'CIN', rear: { bg: W, fg: BK, text: 'BENGALS', img: `CIN_word_name@${BK}` } }, name: 'White Bengal', tag: 'Alternate', shell: W, finish: 'gloss', mask: BK, pattern: { t: 'tiger', c: BK }, logo: { t: 'none' } },
      ],
      jerseys: [
        { id: 'black', name: 'Black', tag: 'Home', numStyle: 'twill', swooshUp: 0.14, base: BK, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.055, wordPos: 0.52, num: [W, ORC], numO: [0.024, 0], collar: { yoke: 2 }, neckTag: { s: 'Paul Brown', c: ORC, font: 'script', at: 'inside' }, word: { img: 'CIN_word_name@#FC5A10', h: 0.0178, style: 'embroidered' }, sleeve: { pattern: { t: 'tiger', c: ORC } } },
        { id: 'white', name: 'White', tag: 'Road', numStyle: 'twill', swooshUp: 0.14, base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.055, wordPos: 0.52, num: [BK, ORC], numO: [0.024, 0], collar: { yoke: 2 }, neckTag: { s: 'Paul Brown', c: BK, font: 'script', at: 'inside' }, word: { img: 'CIN_word_name@#FC5A10', h: 0.0178, style: 'embroidered' }, sleeve: { pattern: { t: 'tiger', c: BK } }, swoosh: ORC },
        { id: 'orange', name: 'Orange', tag: 'Alternate', numStyle: 'twill', swooshUp: 0.14, base: ORC, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.055, wordPos: 0.52, num: [W, BK], numO: [0.018, 0], collar: { yoke: 2 }, neckTag: { s: 'Paul Brown', c: BK, font: 'script', at: 'inside' }, word: { img: 'CIN_word_name@#0B0B0B', h: 0.0178, style: 'embroidered' }, sleeve: { pattern: { t: 'tiger', c: BK } }, swoosh: W },
      ],
      pants: [
        { id: 'white', name: 'White (Orange Stripes)', base: W, pattern: { t: 'tiger', c: ORC, o: BK }, swoosh: BK },
        { id: 'whiteblack', name: 'White (Black Stripes)', base: W, pattern: { t: 'tiger', c: BK }, swoosh: ORC },
        { id: 'black', name: 'Black', base: BK, pattern: { t: 'tiger', c: ORC }, swoosh: W },
        { id: 'orange', name: 'Orange', base: ORC, pattern: { t: 'tiger', c: BK }, swoosh: W },
      ],
      socks: [
        { id: 'orange', name: 'Orange', base: ORC },
        { id: 'white', name: 'White', base: W },
        { id: 'black', name: 'Black', base: BK },
      ],
      looks: [
        { name: 'Home', h: 'tiger', j: 'black', p: 'white', s: 'black', status: 'worn', note: 'Nov 1 vs TEN' },
        { name: 'All Black', h: 'tiger', j: 'black', p: 'black', s: 'orange', status: 'worn', note: 'Oct 4 vs JAX' },
        { name: 'Black over Orange', h: 'tiger', j: 'black', p: 'orange', s: 'black', status: 'worn', note: 'Nov 29 vs NO' },
        { name: 'Orange over White', h: 'tiger', j: 'orange', p: 'white', s: 'orange', status: 'worn', note: 'Home opener, Sep 13 vs TB' },
        { name: 'Orange over White (White Socks)', h: 'tiger', j: 'orange', p: 'white', s: 'white', status: 'worn', note: 'Oct 11 at MIA' },
        { name: 'Orange over Black', h: 'tiger', j: 'orange', p: 'black', s: 'orange', status: 'worn', note: 'Dec 13 vs KC' },
        { name: 'Road', h: 'tiger', j: 'white', p: 'whiteblack', s: 'black', status: 'worn', note: 'Sep 20 at HOU, Oct 25 at BAL, Nov 23 at WAS, Dec 20 at CAR' },
        { name: 'Road (Black Pants)', h: 'tiger', j: 'white', p: 'black', s: 'white', status: 'worn', note: 'Sep 27 at PIT, Dec 6 at CLE' },
        { name: 'Road (Orange Pants)', h: 'tiger', j: 'white', p: 'orange', s: 'white', status: 'worn', note: 'Nov 8 vs ATL in Madrid' },
        { name: 'White Bengal', h: 'white', j: 'white', p: 'whiteblack', s: 'white', status: 'worn', note: 'Nov 15 vs PIT; scheduled again Dec 31 vs BAL' },
      ],
    };
  })(),

  (() => {
    const BR = '#31221A', OR = '#FF3C00';
    // cloth shades, matched to 2026 game photos; the helmets keep the brand values above
    const ORC = '#FF6212';
    return {
      id: 'CLE', city: 'Cleveland', name: 'Browns', conf: 'AFC', div: 'North',
      colors: [BR, OR, W], font: 'browns',
      helmets: [
        { id: 'orange', nameplate: { bg: W, fg: '#111111', text: 'BROWNS', img: 'CLE_word_name@#111111', rear: { bg: W, fg: '#111111', text: 'CLEVELAND', img: 'CLE_word_city@#111111' } }, name: 'Orange', tag: 'Primary', shell: '#FF6212', finish: 'gloss', mask: W, stripe: sym([BR, 2.1], [W, 2.1]), logo: { t: 'none' } },
        { id: 'brown', nameplate: { bg: W, fg: '#111111', text: 'BROWNS', img: 'CLE_word_name@#111111', rear: { bg: W, fg: '#111111', text: 'CLEVELAND', img: 'CLE_word_city@#111111' } }, name: 'Alpha Dawg', tag: 'Alternate', shell: BR, finish: 'matte', mask: BR, stripe: sym([OR, 2.1], [BR, 2.1]), logo: { t: 'none' } },
        { id: 'white', name: 'White', tag: 'Throwback', shell: W, finish: 'gloss', mask: BR, stripe: sym([OR, 1.8], [BR, 2.6]), logo: { t: 'none' } },
      ],
      jerseys: [
        { id: 'brown', name: 'Brown', tag: 'Home', numStyle: 'twill', base: BR, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.044, num: [W], tv: 'shoulder', neckTag: { s: '=1946=', c: ORC, at: 'inside' }, swoosh: ORC,
          sleeve: { stripes: rep(W, 2.1, 2.1, 3, ORC), from: 0.7 } },
        { id: 'white', name: 'White', tag: 'Road', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.044, num: [BR], tv: 'shoulder', neckTag: { s: '=1946=', c: ORC, at: 'inside' }, swoosh: ORC,
          sleeve: { stripes: rep(BR, 2.1, 2.1, 3, ORC), from: 0.7 } },
        { id: 'alpha', name: 'Brown Alternate', tag: 'Alternate', numStyle: 'twill', base: BR, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.044, num: [ORC], tv: 'shoulder', neckTag: { s: '=1946=', c: ORC, at: 'inside' }, swoosh: ORC },
        { id: 'throwback', name: '1946 White', tag: 'Throwback', numStyle: 'twill', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.028, num: [BR, ORC], numO: [0.022, 0], numShadow: { color: ORC, dx: -0.045, dy: 0.04, block: true }, font: 'browns46', neckTag: { s: '=1946=', c: ORC, at: 'inside' }, swoosh: ORC,
          chestPatch: { t: 'football', s: '1946', fill: '#F6F3EC', text: BR }, chestLogoAt: [0.106, 0.14], chestLogoSize: 0.086, sleeve: { stripes: [...rep(BR, 2.1, 1.5, 3, ORC)], from: 1 } },
      ],
      pants: [
        { id: 'orange', name: 'Orange', base: ORC, stripe: sym([BR, 2], [W, 2]), swoosh: W },
        { id: 'brown', name: 'Brown', base: BR, swoosh: ORC },
        { id: 'white', name: 'White', base: W, stripe: sym([ORC, 2], [BR, 2]), swoosh: ORC },
      ],
      socks: [
        { id: 'brown', name: 'Brown Striped', base: BR, stripes: [...rep(W, 1.7, 1.7, 3, ORC), [BR, 1.4]], stripesFrom: 20, lower: [W, 25] },
        { id: 'white', name: 'White Striped', base: W, stripes: rep(BR, 1.3, 1.3, 3, ORC), stripesFrom: 23.5 },
        { id: 'plainbrown', name: 'Brown', base: BR },
      ],
      looks: [
        { name: 'Home', h: 'orange', j: 'brown', p: 'orange', s: 'brown', status: 'worn', note: 'Sep 27 vs CAR, Oct 18 vs BAL, Dec 6 vs CIN' },
        { name: 'Home (White Pants)', h: 'orange', j: 'brown', p: 'white', s: 'brown', status: 'worn', note: 'Sep 20 at TB, Dec 13 vs ATL' },
        { name: 'Road (All White)', h: 'orange', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Sep 13 at JAX, Oct 11 at NYJ' },
        { name: 'Road (Brown Pants)', h: 'orange', j: 'white', p: 'brown', s: 'white', status: 'worn', note: 'Oct 25 at TEN, Nov 8 at NO, Dec 20 at NYG' },
        { name: 'Road (Orange Pants)', h: 'orange', j: 'white', p: 'orange', s: 'white', status: 'worn', note: 'Nov 1 at PIT' },
        { name: 'Alpha Dawg (All Brown)', h: 'brown', j: 'alpha', p: 'brown', s: 'plainbrown', status: 'worn', note: 'Oct 1 vs PIT, Nov 15 vs HOU, Nov 29 vs LV' },
        { name: '1946 Throwback', h: 'white', j: 'throwback', p: 'white', s: 'white', status: 'worn', note: 'Not worn in 2026' },
      ],
    };
  })(),

  (() => {
    const GOLD = '#FFB612', BK = '#101820', KHAKI = '#C4B283';
    // cloth gold, matched to 2026 game photos; the helmets keep the brand value above
    const GC = '#FFC110';
    const steel = { img: 'PIT', size: 0.095, side: 'right', at: [0.46, 0.32] };
    // Sleeve: a wide gold band with a white and a gold band on both sides of it, black lines between them all
    // (2026 game photos; the lower set shows on full sleeves and folds under on tailored ones). Gold for white on Color Rush.
    const sleeve = (mid) => sym([BK, 0.5], [GC, 1.5], [BK, 0.5], [mid, 1.1], [BK, 0.5], [GC, 3.7]);
    return {
      id: 'PIT', city: 'Pittsburgh', name: 'Steelers', conf: 'AFC', div: 'North',
      colors: [BK, GOLD, W], font: 'steelers',
      helmets: [
        { id: 'black', nameplate: { bg: W, fg: '#101010', text: 'Steelers', img: 'PIT_word@#101010', rear: { bg: W, fg: '#101010', text: 'Steelers', img: 'PIT_word@#101010' } }, name: 'Black', tag: 'Primary', shell: BK, finish: 'gloss', mask: K, stripe: [['#FFC110', 2.4]], logo: steel, numbers: W },
        { id: 'gold1933', nameplate: { bg: W, fg: '#101010', text: 'Steelers', img: 'PIT_word@#101010', rear: { bg: W, fg: '#101010', text: 'Steelers', img: 'PIT_word@#101010' } }, name: '1933 Gold', tag: 'Throwback', shell: '#FFC110', finish: 'gloss', mask: '#B4B8BA', stripe: [[BK, 2.4]], logo: steel },
      ],
      jerseys: [
        { id: 'black', name: 'Black', tag: 'Home', base: BK, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.043, num: [W], numStyle: 'twill', tv: 'shoulder', chestLogo: 'PIT', chestLogoSize: 0.075, chestLogoAt: [0.125, 0.143], sleeve: { stripes: sleeve(W), from: 0 },
          plateBar: true, plateColor: GC },
        { id: 'white', name: 'White', tag: 'Road', base: W, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.043, num: [BK], numStyle: 'twill', tv: 'shoulder', chestLogo: 'PIT', chestLogoSize: 0.075, chestLogoAt: [0.125, 0.143], sleeve: { stripes: sleeve(W), from: 0 },
          plateColor: GC, plateOutline: [BK], plateO: [0.04, 0] },
        { id: 'rush', name: 'Color Rush', tag: 'Color Rush', base: BK, numMaxW: 0.35, numBackMaxW: 0.325, numGap: 0.05, num: [GC], numStyle: 'twill', font: 'steelersRush', tv: 'shoulder', chestLogo: 'PIT', chestLogoSize: 0.075, chestLogoAt: [0.125, 0.143], swoosh: GC,
          sleeve: { stripes: sleeve(GC), from: 0 }, plateBar: true },
        { id: 'y1933', name: '1933', tag: 'Throwback', base: GC, numMaxW: 0.35, numBackMaxW: 0.325, num: [W, BK], numBack: [BK], plateColor: BK, swoosh: BK, numO: [0.035, 0], numStyle: 'twill', font: 'steelersRush', collar: { yoke: false }, numGap: 0.06, chestLogo: 'PIT_crest', chestLogoSize: 0.092, chestLogoAt: [0.13, 0.143],
          panels: { vbars: { c: BK, v: [5, 1.12, 5.4], bars: [[0.9, 5.9], [8, 12.8], [15, 19.5, 21.5]], end: 43, block: [8.5, 18.5, 2, 6] } } },
      ],
      pants: [
        { id: 'gold', name: 'Gold', base: GC, stripe: [[BK, 9]], swoosh: BK },
        { id: 'black', name: 'Black', base: BK, stripe: [[GC, 9]], swoosh: GC },
        { id: 'khaki', name: '1933 Khaki', tag: 'Throwback', base: KHAKI, swoosh: BK },
      ],
      socks: [
        { id: 'black', name: 'Black', base: BK },
        { id: 'gold', name: 'Gold', base: GC },
      ],
      looks: [
        { name: 'Home', h: 'black', j: 'black', p: 'gold', s: 'black', status: 'worn', note: 'Most recently Dec 20 vs BAL' },
        { name: 'Road', h: 'black', j: 'white', p: 'gold', s: 'black', status: 'worn', note: 'Sep 20 at NE, Oct 1 at CLE, Nov 22 at PHI, Dec 14 at JAX' },
        { name: 'Road (Black Pants)', h: 'black', j: 'white', p: 'black', s: 'black', status: 'worn', note: 'Oct 25 vs NO in Paris' },
        { name: 'Color Rush', h: 'black', j: 'rush', p: 'black', s: 'black', status: 'worn', note: 'Nov 27 vs DEN' },
        { name: '1933 Throwback', h: 'gold1933', j: 'y1933', p: 'khaki', s: 'gold', status: 'worn', note: 'Dec 6 vs HOU' },
      ],
    };
  })(),

  // ───────────────────────────── AFC SOUTH ─────────────────────────────
  (() => {
    const WIDE = { numMaxW: 0.35, numBackMaxW: 0.4, numBackH: 0.23, numGap: 0.049, wordPos: 0.6 };   // the figures keep their real width: two of them fill the chest, as in game photos
    const NAVY = '#031825', RED = '#EB0028', LB = '#0A79CF';
    const logo = { img: 'HOU', faces: 'right', size: 0.14 };
    // chest wordmark: the club's wide squared sans, small, above the number
    // blackletter "H" helmet mark, typeset (not the logo artwork): wide H, red star off its front
    const H = { t: 'text', s: 'H', font: 'blackletter', scaleX: 1.3, shift: [-0.05, 0.02], star: RED, starAt: [0.27, -0.05, 0.065], size: 0.21, at: [0.52, 0.36] };
    // pants panel: a wide band toward the back of the leg with a narrow accent in front of it, from just
    // below the hip bull to the hem, its top edge sloping down to the front (2026 game photos: about a third of the thigh as seen from the side)
    const panel = (c, c2) => ({ stripe: [[c, 4.8], [c2, 1.3]], stripeStart: 0.8, stripeCut: [-1.3, 0], hipLogo: 'HOU' });
    const inTown = { s: 'H-TOWN', c: LB, font: 'squareBlock', at: 'inside' };   // printed inside the back collar
    const bull = { img: 'HOU', w: 0.028 };
    // Rivalries bull: white, H-Town Blue linework, red star, thin red edge
    const RIV = 'HOU@#021018>#FFFFFF,#FFFFFF~>#EA0028,#FFFFFF>#0A79CF,#EA0028>#FFFFFF/#EA0028:0.012';
    // sleeve stripe of the white and red jerseys, from the hem up (2026 game photos)
    const horn = { loop: [[NAVY, 3.4], [RED, 1.3], [NAVY, 2.2]], sweep: { t: 'bullhorn', line: RED, from: 2.5 } };
    // small round perforations in the navy and blue numbers
    const DOT = (c) => ({ t: 'perf', shape: 'dot', c, step: 0.05, r: 0.1, fade: -0.5 });
    // memorial oval on the right chest of every jersey but the Rivalries one
    const memorial = { chestPatches: [{ t: 'text', s: 'RCM·JSM', fill: W, font: 'block', scaleX: 0.92, bg: { shape: 'oval', fill: K, stroke: W, rim: K }, at: [-0.138, 0.1], size: 0.066 },
      { img: 'HOU_25', at: [0.14, 0.096], size: 0.069 }] };   // 25th season patch, worn all 2026
    const WORDS = { TEXANS: ['HOU_name26', 0.128], HOUSTON: ['HOU_city26', 0.165], 'H-TOWN': ['HOU_htown', 0.148] };
    const TXN = (s, c) => ({ img: `${WORDS[s][0]}@${c}`, w: WORDS[s][1], style: 'embroidered' });
    return {
      id: 'HOU', city: 'Houston', name: 'Texans', conf: 'AFC', div: 'South',
      colors: [NAVY, RED, LB], font: 'texans',
      helmets: [
        { id: 'navy', nameplate: { bg: W, fg: '#0B1B2B', text: 'TEXANS', img: 'HOU_word_name@#0B1B2B', rear: { bg: W, fg: '#0B1B2B', text: 'HOUSTON', img: 'HOU_word_city@#0B1B2B' } }, name: 'Deep Steel Blue', tag: 'Primary', shell: NAVY, finish: 'gloss', mask: NAVY, stripe: null, logo,
          rearLogo: { ...H, fill: RED, star: null, size: 0.055 } },
        // candy red shell and mask
        { id: 'red', nameplate: { bg: W, fg: RED, text: 'TEXANS', img: `HOU_word_name@${RED}`, rear: { bg: W, fg: RED, text: 'HOUSTON', img: `HOU_word_city@${RED}` } }, name: 'Battle Red', tag: 'Alternate', shell: '#D2001F', finish: 'metallic', mask: '#D2001F', maskFinish: 'metallic', rearLogo: { img: 'HOU@#031825', size: 0.04 }, stripe: null, logo: { t: 'bullhorn', fill: NAVY, line: RED, size: 0.21 } },
        { id: 'htown', name: 'H-Town', tag: 'Alternate', shell: NAVY, finish: 'gloss', mask: NAVY, stripe: null,
          logo: { ...H, fill: LB, stroke: NAVY, stroke2: RED } },
        // Liberty White shell; centre stripe: Battle Red between two tiled H-Town Blue strips;
        // chrome H-Town Blue mask; street-tile "H-TOWN" on the front bumper
        { id: 'riv', name: 'Rivalries White', tag: 'New 2026', debut: '2026-11-19', shell: W, finish: 'gloss', mask: LB, maskFinish: 'metallic',
          stripe: [[LB, 1, W], [W, 0.25], [RED, 2.8], [W, 0.25], [LB, 1, W]], nameplate: { bg: W, fg: LB, text: 'H-TOWN', rear: { bg: W, fg: LB, text: 'TEXANS', img: `HOU_word_name@${LB}` } }, rearLogo: { img: RIV, size: 0.045 },
          // old-English H with its star; not mirrored: the star is at the right of the H on both sides
          logo: { img: 'HOU_H', size: 0.118, at: [0.46, 0.26] } },
      ],
      jerseys: [
        { id: 'navy', name: 'Deep Steel Blue', tag: 'Home', base: NAVY, ...memorial, ...WIDE, sleeveLogoFaces: 'right', sleeveLogoSize: 0.082, sleeveLogoAt: 6.3, num: [W, RED], numO: [0.027, 0], numStyle: 'twill', tv: 'shoulder', tvAt: [-0.018, 0.024], word: TXN('TEXANS', RED), neckTag: [{ s: 'HOUSTON', c: RED, font: 'squareBlock', h: 0.0095, on: 'collar' }, inTown], plateColor: RED, plateBar: true, plateH: 0.062,
          // red at the neck edge, a white line outside it, then navy; a navy panel at the back
          collar: { bands: [[RED, 1.5], [W, 0.6]], back: { w: [5.3, 5.6] } }, sleeveLogo: 'HOU' },
        { id: 'white', name: 'Liberty White', tag: 'Road', base: W, ...memorial, ...WIDE, num: [NAVY, RED], numO: [0.027, 0], numPattern: DOT('#C4CAD2'), numStyle: 'twill', word: TXN('HOUSTON', RED), neckTag: [bull, inTown], plateH: 0.062, swoosh: NAVY, ...horn },
        { id: 'red', name: 'Battle Red', tag: 'Alternate', base: RED, ...memorial, ...WIDE, num: [NAVY, W], numO: [0.027, 0], numPattern: DOT('#8A1428'), numStyle: 'twill', word: TXN('TEXANS', W), neckTag: [bull, inTown], plateH: 0.062, swoosh: NAVY, ...horn },
        { id: 'htown', name: 'H-Town Navy', tag: 'Alternate', base: NAVY, ...memorial, ...WIDE, sleeveLogoFaces: 'right', sleeveLogoSize: 0.082, sleeveLogoAt: 6.3, num: [RED, LB], numO: [0.027, 0], numStyle: 'twill', word: TXN('H-TOWN', LB), plateH: 0.062, collar: { bands: [[RED, 3.7]], taper: { from: 5.9, full: 17 }, back: { w: [5, 5.9] }, rib: false, lining: RED, yoke: 0.6 }, neckTag: { s: 'HOUSTON', c: LB, font: 'squareBlock', at: 'inside' }, sleeveLogo: 'HOU@#021018>#031825,#FFFFFF>#0A79CF,#EA0028>#031825', swoosh: RED },
        { id: 'riv', name: 'Rivalries White', tag: 'New 2026', debut: '2026-11-19', base: '#F5F6F7', ...WIDE, chestLogoSize: 0.076, chestPatches: [{ img: `HOU_25@#040E18>${LB}`, at: [-0.128, 0.132], size: 0.07 }], chestLogoAt: [0.128, 0.138], num: [LB, '#0A64AE'], numO: [0.028, 0], tvO: [0.03, 0], font: 'texansRiv', numStyle: 'pressed', tv: 'shoulder', tvAt: [-0.018, 0.024], word: { s: '' }, chestLogo: RIV, swoosh: LB, plateH: 0.062, plateAt: 0.062, neckTag: [{ s: 'HOUSTON', c: LB, font: 'squareBlock', at: 'inside' }, { img: 'HOU_H', w: 0.042 }],
          // wide red band between two street-tile blue strips (tiled like the helmet stripe)
          collar: { bands: [[LB, 0.75, { cell: 1.2, gap: W }], [RED, 2], [LB, 0.95, { cell: 1.2, gap: W }]], taper: { from: 5.9, full: 17 }, back: { w: [4.6, 5.2] }, rib: false }, sleeve: { stripes: [[LB, 1, W], [W, 0.2], [RED, 3.3], [W, 0.2], [LB, 1, W]], from: 1.6 } },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, ...panel(NAVY, RED), swoosh: NAVY },
        { id: 'navy', name: 'Deep Steel Blue', base: NAVY, ...panel(RED, W), swoosh: W },
        { id: 'red', name: 'Battle Red', base: RED, ...panel(NAVY, W), swoosh: NAVY },
        { id: 'htown', name: 'H-Town Navy', base: NAVY, ...panel(RED, LB), swoosh: RED },
        { id: 'riv', name: 'Rivalries White', base: W, stripe: [[LB, 1, W], [W, 0.2], [RED, 3.1], [W, 0.2], [LB, 1, W]], stripeStop: 0.34, stripeCut: [0, -5], swoosh: LB },
      ],
      socks: [
        { id: 'navy', name: 'Navy', base: NAVY },
        { id: 'white', name: 'White', base: W },
        { id: 'red', name: 'Red', base: RED },
      ],
      looks: [
        { name: 'Home', h: 'navy', j: 'navy', p: 'white', s: 'navy', status: 'worn' },
        { name: 'Road', h: 'navy', j: 'white', p: 'navy', s: 'navy', status: 'worn', note: 'Sep 27 at IND, Dec 13 at WAS' },
        { name: 'All White', h: 'navy', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Sep 13 vs BUF and four road games' },
        { name: 'All Navy', h: 'navy', j: 'navy', p: 'navy', s: 'navy', status: 'worn', note: 'Nov 29 vs BAL' },
        { name: 'Battle Red', h: 'red', j: 'red', p: 'red', s: 'red', status: 'worn', note: 'Oct 25 vs NYG' },
        { name: 'H-Town', h: 'htown', j: 'htown', p: 'htown', s: 'navy', debut: '2027-01-10', note: 'Jan 10 vs TEN' },
        { name: 'Rivalries', h: 'riv', j: 'riv', p: 'riv', s: 'white', debut: '2026-11-19', note: 'Nov 19 vs IND' },
      ],
    };
  })(),

  (() => {
    const WIDE = { numMaxW: 0.35, numBackMaxW: 0.4, numGap: 0.035 };   // the figures keep their real width: two of them fill the chest, as in game photos
    const B = '#0A3A8F', NIGHT = '#143FB4', GRAY = '#A2AAAD', ANV = '#42464E', BK = '#0E0E0F';
    // the helmet's double blue stripe repeats on the pants: two equal stripes with an equal gap, waist to hem
    const twin = (c) => [[c, 2.9], [null, 2.2], [c, 2.9]];
    const COLTS = { bg: W, fg: '#002C5F', text: 'COLTS', img: 'IND_word@#002C5F', rear: { bg: W, fg: '#002C5F', text: 'COLTS', img: 'IND_word@#002C5F' } };
    // the two UCLA stripes over each shoulder: bars running front to back (edged in `edge` when given)
    const ucla = (c, edge, more) => {
      const one = edge ? [[edge, 0.025], [c, 0.064], [edge, 0.025]] : [[c, 0.106]];
      return { t: 'bars', stripes: [...one, [null, 0.08], ...one, [null, 0.034]], size: 0.26, skew: -0.06, len: 0.98, at: 'top', minDot: -0.1, ...more };
    };
    return {
      id: 'IND', city: 'Indianapolis', name: 'Colts', conf: 'AFC', div: 'South',
      colors: [B, W, GRAY], font: 'colts',
      helmets: [
        { id: 'white', nameplate: COLTS, name: 'White', tag: 'Primary', shell: W, finish: 'gloss', mask: '#B9BDC1', stripe: [[B, 2.4]], logo: { img: 'IND', size: 0.12, at: [0.46, 0.32] }, rearNumber: { c: B, split: true } },
        { id: 'nights', nameplate: COLTS, name: 'Indiana Nights', tag: 'Alternate', shell: BK, finish: 'gloss', mask: BK, stripe: [[W, 0.3], [NIGHT, 2.4], [W, 0.3]], logo: { img: 'IND@#013369>#143FB4', size: 0.12, at: [0.46, 0.32] }, rearNumber: { c: W, split: true } },
        { id: 'anvil', nameplate: { ...COLTS, text: 'INDY', img: null }, name: 'Anvil Metallic Blue', tag: 'Rivalries · New', debut: '2026-09-27', shell: '#0F3AA6', finish: 'metallic', mask: BK, stripe: [[BK, 2.4]],
          logo: { img: 'IND@#013369>#C3C7CB,#FFFFFF>none', size: 0.12, at: [0.46, 0.32] }, rearNumber: { c: W, split: true } },
      ],
      jerseys: [
        // two UCLA stripes over each shoulder, TV numbers on the outside of the sleeves, plain same-colour V collar
        { id: 'blue', name: 'Blue', tag: 'Home', base: B, ...WIDE, num: [W], numStyle: 'twill', tv: 'sleeve', tvUp: 3, swooshUp: 0.72, shoulder: ucla(W) },
        { id: 'white', name: 'White', tag: 'Road', base: W, ...WIDE, num: [B], numStyle: 'twill', tv: 'sleeve', tvUp: 3, swooshUp: 0.72, swoosh: '#10131A', shoulder: ucla(B) },
        // heathered blue; black collar and hem bands, one thin white stripe running out along the top of each shoulder from the collar
        { id: 'nights', name: 'Indiana Nights', tag: 'Alternate', base: NIGHT, heather: { c: '#0C2C8C', amt: 0.55 }, ...WIDE, num: [W, BK], numStyle: 'twill', numO: [0.03, 0], tv: 'sleeve', collar: BK, sleeve: { stripes: [[BK, 3]], from: 0 },
          shoulder: { t: 'bars', across: true, stripes: [[W, 0.1]], size: 0.27, len: 0.614, off: 0.062, at: 'top' } },
        // anthracite: each shoulder stripe is royal blue edged in gloss black with nail holes between the two; a silver horseshoe on each sleeve instead
        // of TV numbers; white nameplate; "FOR THE SHOE" inside the back collar
        { id: 'anvil', name: 'Anvil Strike', tag: 'Rivalries · New', debut: '2026-09-27', base: ANV, ...WIDE, font: 'coltsWide', num: ['#1440B4', W, BK], numO: [0.02, 0.022], numStyle: 'pressed', tv: null, sleeveLogo: 'IND@#013369>#DDE1E5,#FFFFFF>#15171B', sleeveLogoSize: 0.08, sleeveLogoAt: 6.3, plateColor: W, plateBar: true,
          collar: { lining: '#1440B4' }, neckTag: { s: 'FOR THE SHOE', c: W, font: 'slab', at: 'inside' },
          shoulder: ucla('#1440B4', BK, { dots: [-0.3, 0, 0.3].map((y) => [-0.02, y, 0.02, BK]) }) },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, stripe: twin(B), swoosh: B },
        { id: 'blue', name: 'Indiana Nights Blue', tag: 'Alternate', base: NIGHT, heather: { c: '#0C2C8C', amt: 0.55 }, stripe: twin(W), swoosh: W },
        { id: 'anvil', name: 'Anvil', base: ANV, stripe: [[BK, 0.9], ['#1440B4', 4, { t: 'dots', c: BK, r: 0.2, step: 5, rows: [0.18, 0.82] }], [BK, 0.9]], stripeStop: 0.3, stripeCut: [0, 3.5], swoosh: W },
      ],
      socks: [
        { id: 'blue', name: 'Blue', base: B },
        { id: 'nights', name: 'Indiana Nights Blue', base: NIGHT },
        { id: 'white', name: 'White', base: W },
        { id: 'anvil', name: 'Anvil', base: '#343841' },
      ],
      looks: [
        { name: 'Home', h: 'white', j: 'blue', p: 'white', s: 'blue', status: 'worn' },
        { name: 'Road', h: 'white', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Also the Nov 8 home White Out vs DAL' },
        { name: 'Indiana Nights', h: 'nights', j: 'nights', p: 'blue', s: 'nights', debut: '2026-12-26', note: 'Dec 26 vs CIN' },
        { name: 'Anvil Strike', h: 'anvil', j: 'anvil', p: 'anvil', s: 'anvil', debut: '2026-09-27', note: 'Sep 27 vs HOU' },
      ],
    };
  })(),

  (() => {
    const WIDE = { numMaxW: 0.35, numBackMaxW: 0.4, numBackH: 0.23, numGap: 0.05 };   // the figures keep their real width: two of them fill the chest, as in game photos
    const T = '#006778', BK = '#101820', GOLD = '#D7A22A', VEGAS = '#D9C58A', ALB = '#F1EADA';
    const logo = { img: 'JAX', faces: 'right', size: 0.14, at: [0.42, 0.3] };
    // collar: a strip on the outer half at the sides of the neck, running to a point on the outer edge toward the V, a plain panel
    // at the back; pants: a contrast elastic crosses the back of the knee
    const sides = (c, inner = [null, 1.3]) => ({ collar: { bands: [inner, [c, 3.35 - inner[1]]], taper: { to: 'edge', from: 6, full: 19 }, back: { w: [5.7, 6.4] }, rib: false } });
    const SLV = 3.4; // cm of black (or teal) cuff on the sleeve, measured up from the hem
    return {
      id: 'JAX', city: 'Jacksonville', name: 'Jaguars', conf: 'AFC', div: 'South',
      colors: [T, BK, GOLD], font: 'jaguars',
      helmets: [
        { id: 'black', nameplate: { bg: W, fg: '#006778', text: 'JAX', rear: { bg: W, fg: '#006778', text: 'JAGUARS', img: 'JAX_word_name@#006778' } }, name: 'Black', tag: 'Primary', shell: BK, finish: 'gloss', mask: BK, stripe: null, logo },
        { id: 'white', name: 'White', tag: 'Alternate', shell: W, finish: 'gloss', mask: BK, stripe: null, logo },
        { id: 'teal', nameplate: { bg: W, fg: BK, text: '904', rear: { bg: W, fg: BK, text: 'Duuuval', font: 'script' } }, name: 'Rivalries Teal', tag: 'New 2026', debut: '2026-11-01', shell: T, finish: 'gloss', mask: '#B8954A', stripe: null, logo: { ...logo, img: 'JAX@#D7A22A>#F1ECE0,#9F792C>#C9C3B4,#000000>#22383C,#006778>#0A8A9C' } },
        { id: 'prowler', nameplate: { bg: W, fg: BK, text: 'JAGUARS', img: `JAX_word_name@${BK}`, rear: { bg: W, fg: '#006778', text: 'JAGUARS', img: 'JAX_word_name@#006778' } }, name: 'Prowler Black', tag: 'Throwback', shell: BK, finish: 'gloss', mask: BK, stripe: null, logo: { img: 'JAX_tb', faces: 'left', size: 0.13, at: [0.42, 0.3] } },
      ],
      jerseys: [
        // inner collar band in the body colour, black outside it; black sleeve cuffs; jaguar head on the player's left chest
        { id: 'teal', name: 'Teal', tag: 'Home', base: T, ...WIDE, chestLogoAt: [0.13, 0.142], chestLogoSize: 0.076, num: [W], plateFont: 'roundSans', numStyle: 'twill', tv: 'shoulder', tvAt: [-0.018, 0.024], chestLogo: 'JAX', ...sides(BK), sleeve: { stripes: [[BK, SLV]], from: 0 } },
        { id: 'white', name: 'White', tag: 'Road', base: W, ...WIDE, chestLogoAt: [0.13, 0.142], chestLogoSize: 0.076, num: [BK], plateFont: 'roundSans', numStyle: 'twill', tv: 'shoulder', tvAt: [-0.018, 0.024], chestLogo: 'JAX', swoosh: T, ...sides(BK), sleeve: { stripes: [[BK, SLV]], from: 0 } },
        { id: 'black', name: 'Black', tag: 'Alternate', base: BK, ...WIDE, chestLogoAt: [0.13, 0.142], chestLogoSize: 0.076, num: [W], plateFont: 'roundSans', numStyle: 'twill', tv: 'shoulder', tvAt: [-0.018, 0.024], chestLogo: 'JAX', swoosh: T, ...sides(T), sleeve: { stripes: [[T, SLV]], from: 0 } },
        { id: 'prowler', name: 'Prowler Teal', tag: 'Throwback', base: T, ...WIDE, numGap: 0.04, num: [W, VEGAS, BK], numStyle: 'twill', numO: [0.022, 0.021], font: 'jagsClassic', plateFont: 'squareSans', plateOutline: [VEGAS, BK], tv: 'shoulder', tvAt: [-0.018, 0.024], collar: BK,
          sleeveLogo: 'JAX_prowl', sleeveLogoFaces: 'left', sleeveLogoSize: 0.125, sleeveLogoAt: 6.2, sleeve: { stripes: [[BK, 1.8], [VEGAS, 2.1]], from: 0 } },
        { id: 'riv', name: 'Rivalries Alabaster', tag: 'New 2026', debut: '2026-11-01', base: ALB, ...WIDE, numGap: 0.085, wordPos: 0.55, num: [BK, VEGAS], numO: [0.014, 0], numShadow: { color: '#0A8A9C', dx: 0.045, dy: 0.04 }, numStyle: 'pressed', font: 'jagsRiv', plateFont: 'squareSans', plateColor: BK, plateOutline: [VEGAS], plateO: [0.03, 0], tv: null, numPattern: { t: 'spots', c: '#2A2C2A' }, word: { img: 'JAX_script@#101820/#D9C58A:0.014', w: 0.15, style: 'embroidered' }, swoosh: T, neckTag: [{ s: "Since '95", c: BK, font: 'script', h: 0.014, on: 'collar' }, { s: 'Bold City', c: BK, font: 'script', at: 'inside' }],
          // no TV numbers; the head faces right on both arms, just under the swoosh; a thin black cuff
          ...sides(BK, [T, 1.65]), sleeveLogo: 'JAX@#D7A22A>#F1ECE0,#9F792C>#C9C3B4,#006778>#0A8A9C/#FFFFFF:0.012', sleeveLogoSize: 0.082, sleeveLogoAt: 6.2, sleeve: { stripes: [[BK, 1.7]], from: 0 } },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, kneeBand: [T], swoosh: T },
        { id: 'teal', name: 'Teal', base: T, kneeBand: [BK], swoosh: W },
        { id: 'black', name: 'Black', base: BK, kneeBand: [T], swoosh: T },
        { id: 'prowler', name: 'Prowler White', tag: 'Throwback', base: W, stripe: [[BK, 1.7], [VEGAS, 0.35], [T, 1.8], [VEGAS, 0.35], [BK, 1.7]], swoosh: T },
        { id: 'riv', name: 'Rivalries Black', base: BK, stripe: [[VEGAS, 0.7], ['#0A8A9C', 3.8], [VEGAS, 0.7]], pattern: { t: 'spots', c: '#3B3C3E' }, swoosh: T },
      ],
      socks: [
        { id: 'teal', name: 'Teal', base: T },
        { id: 'black', name: 'Black', base: BK },
        { id: 'alabaster', name: 'Alabaster', base: ALB },
        { id: 'white', name: 'White', base: W },
      ],
      looks: [
        { name: 'Home', h: 'black', j: 'teal', p: 'white', s: 'white', status: 'worn', note: 'Sep 13 opener' },
        { name: 'Teal / Black', h: 'black', j: 'teal', p: 'black', s: 'black', status: 'worn', note: 'Oct 11, Oct 18; teal socks Nov 29' },
        { name: 'All Teal', h: 'black', j: 'teal', p: 'teal', s: 'white', status: 'worn', note: 'Dec 6 at CHI' },
        { name: 'Road', h: 'black', j: 'white', p: 'white', s: 'black', status: 'worn' },
        { name: 'White / Black', h: 'black', j: 'white', p: 'black', s: 'black', status: 'worn', note: 'Nov 15, Nov 22, Dec 20' },
        { name: 'Alternate', h: 'white', j: 'black', p: 'black', s: 'black', note: 'Not worn so far in 2026' },
        { name: 'Prowler', h: 'prowler', j: 'prowler', p: 'prowler', s: 'black', status: 'worn', note: 'Sep 27 vs NE, Dec 14 vs PIT' },
        { name: 'Rivalries', h: 'teal', j: 'riv', p: 'riv', s: 'alabaster', debut: '2026-11-01', note: 'Nov 1 vs IND; first teal helmet' },
      ],
    };
  })(),

  (() => {
    const WIDE = { numMaxW: 0.35, numBackMaxW: 0.4, numGap: 0.085, wordPos: 0.63 };   // the figures keep their real width: two of them fill the chest, as in game photos
    const LB = '#4B92DB', RED = '#C8102E', NAVY = '#0C2340';
    // the guitar-string stripe, the same on helmet, sleeves and pants: red | white | a Titans Blue band with
    // six navy strings | white | red (k scales it; the helmet's is narrower)
    const guitar = (k = 1) => sym([RED, 0.55], [W, 0.6], [NAVY, 0.3], [LB, 0.75], [NAVY, 0.12], [LB, 0.75], [NAVY, 0.12], [LB, 0.75]).map(([c, w]) => [c, +(w * k).toFixed(3)]);
    // Music City: light blue | white | navy band with light blue strings | white | light blue
    const neon = (k = 1) => [[LB, 0.4], [W, 0.65], [NAVY, 0.4], ...rep(LB, 0.28, 0.4, 6, NAVY), [NAVY, 0.4], [W, 0.65], [LB, 0.4]].map(([c, w]) => [c, +(w * k).toFixed(3)]);
    // square woven tag folded over the back collar: "WE" inside, three stars outside
    const tag = (bg, c, we = c) => { const t = { c, bg, font: 'plate', h: 0.0075, w: 0.034, stripH: 0.03, round: 0.05 }; return [{ ...t, s: '★ ★ ★', on: 'collar' }, { ...t, s: 'WE', c: we, font: 'slab', stripH: 0.026, at: 'inside' }]; };
    // the names are a little heavier than the face: an edge of the same colour
    const name = (c) => ({ plateFont: 'titansPlate', plateColor: c, plateOutline: [c], plateO: [0.022, 0] });
    // a cluster of three small stars on each side of the torso, near the side seam (all three jerseys, 2026 photos)
    const triStar = (fill) => [-1, 1].flatMap((s) => [[-0.0095, 0], [0.0095, 0.002], [-0.001, 0.0155]].map(([x, y]) => ({ t: 'star', fill, at: [s * 0.176 + x, 0.27 + y], size: 0.015 })));
    return {
      id: 'TEN', city: 'Tennessee', name: 'Titans', conf: 'AFC', div: 'South',
      colors: [LB, RED, NAVY], font: 'titans',
      helmets: [
        { id: 'white', nameplate: { bg: W, fg: '#0C2340', text: 'TITANS', img: 'TEN_word', rear: { bg: W, fg: '#0C2340', text: 'TENNESSEE' } }, name: 'White', tag: 'Primary · New 2026', shell: W, finish: 'gloss', mask: W, stripe: guitar(0.82), logo: { img: 'TEN', size: 0.125, at: [0.46, 0.34] } },
        { id: 'blue', nameplate: { bg: W, fg: '#0C2340', text: 'Titans', font: 'script', rear: { bg: W, fg: '#0C2340', text: 'Tennessee', font: 'script' } }, name: 'Music City Blue', tag: 'Rivalries · New', debut: '2026-11-15', shell: LB, finish: 'gloss', mask: '#0A1526', stripe: [[NAVY, 0.4], [W, 0.6], [NAVY, 0.5], ...rep(LB, 0.1, 0.5, 4, NAVY), [NAVY, 0.5], [W, 0.6], [NAVY, 0.4]], logo: { img: 'TEN@#4495D2>#0C2340,#D50A0A>#0C2340', size: 0.125, at: [0.46, 0.34] } },
      ],
      jerseys: [
        { id: 'blue', name: 'Titans Blue', tag: 'Home · New 2026', base: LB, ...WIDE, num: [W, RED], numO: [0.024, 0], numStyle: 'twill', tv: 'shoulder', tvAt: [-0.026, 0.028], word: { img: 'TEN_name26', w: 0.117, style: 'embroidered' }, swoosh: NAVY, ...name(W), neckTag: tag(NAVY, LB), chestPatches: triStar(NAVY), sleeve: { stripes: guitar(), from: 2.2 } },
        { id: 'white', name: 'White', tag: 'Road · New 2026', base: W, ...WIDE, num: [LB, RED], numO: [0.024, 0], numStyle: 'twill', tv: 'shoulder', tvAt: [-0.026, 0.028], word: { img: 'TEN_city26', w: 0.166, style: 'embroidered' }, swoosh: NAVY, ...name(LB), neckTag: tag(NAVY, LB), chestPatches: triStar(NAVY), sleeve: { stripes: guitar(), from: 2.2 } },
        { id: 'music', name: 'Music City', tag: 'Rivalries · New', debut: '2026-11-15', base: NAVY, ...WIDE, num: [LB], font: 'titansNeon', numStyle: 'pressed', numShadow: { color: NAVY, edge: '#C9D3DE', edgeW: 0.007, dx: 0.032, dy: 0.016 }, tv: 'shoulder', tvAt: [-0.026, 0.028], word: { img: 'TEN_music', w: 0.162, style: 'embroidered' }, chestPatches: triStar(LB), ...name(W), neckTag: tag(LB, NAVY, W),
          sleeve: { stripes: neon(), from: 2.6 } },
      ],
      pants: [
        { id: 'white', name: 'White', tag: 'New 2026', base: W, stripe: guitar(1.05), swoosh: NAVY },
        { id: 'blue', name: 'Titans Blue', tag: 'New 2026', base: LB, stripe: guitar(1.05), swoosh: NAVY },
        { id: 'navy', name: 'Navy', tag: 'Rivalries', debut: '2026-11-15', base: NAVY, stripe: [[LB, 0.5], [W, 0.75], [NAVY, 0.7], ...rep(LB, 0.12, 0.7, 5, NAVY), [NAVY, 0.7], [W, 0.75], [LB, 0.5]], swoosh: W },
      ],
      socks: [
        { id: 'blue', name: 'Titans Blue', base: LB },
        { id: 'white', name: 'White', base: W },
      ],
      looks: [
        { name: 'Home', h: 'white', j: 'blue', p: 'white', s: 'blue', status: 'worn' },
        { name: 'Road', h: 'white', j: 'white', p: 'blue', s: 'white', status: 'worn' },
        { name: 'All White', h: 'white', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Sep 27, Dec 13 at DET' },
        { name: 'All Blue', h: 'white', j: 'blue', p: 'blue', s: 'white', status: 'worn', note: 'Nov 22 at DAL' },
        { name: 'Music City', h: 'blue', j: 'music', p: 'navy', s: 'blue', debut: '2026-11-15', note: 'Nov 15 vs JAX' },
      ],
    };
  })(),

  // ───────────────────────────── AFC WEST ─────────────────────────────
  (() => {
    const WIDE = { numMaxW: 0.35, numBackMaxW: 0.4, numBackH: 0.23, numGap: 0.056, wordPos: 0.7 };   // the figures keep their real width: two of them fill the chest, as in game photos
    const OR = '#FB4F14', NAVY = '#0A2343', RB = '#1542A5';
    const BUMP = { bg: W, fg: '#FB4F14', text: '5280', rear: { bg: W, fg: '#FB4F14', text: 'BRONCOS' } };
    // a full-length stripe with a second, equal band tight behind it that runs only over the upper thigh and
    // ends in a slanted cut (2026 game photos: the short band is toward the back of the leg)
    const peakStripe = (long, short) => ({ stripe: [[null, 3], [long, 3.4]], band: { stripe: [[short, 3], [null, 3.4]], stop: 0.57, cut: [0, 2.4] } });
    const logo = { img: 'DEN', faces: 'right', size: 0.15, at: [0.46, 0.3] };
    const DW = (c) => ({ img: `DEN_word_name@${c}`, h: 0.014, style: 'embroidered' });
    // the coloured collar band stops short of the V
    // memorial circle worn since week 13
    const memorial = { chestPatches: [{ t: 'text', s: 'JC', fill: K, font: 'block', bg: { shape: 'circle', fill: W, stroke: K }, at: [0.118, 0.152], size: 0.047 }] };
    // BRONCOS and COUNTRY either side of a small blue label folded over the back, 5280 down its inside
    const LABEL = { bg: '#1F55C4', w: 0.011 };
    const TAG = [{ s: 'BRONCOS     COUNTRY', c: W, font: 'condensed', at: 'inside' }, ...[...'5280'].map((d, i) => ({ ...LABEL, s: d, c: W, font: 'plate', h: 0.0042, stripH: 0.0057, round: 0, up: 0.002 - i * 0.0055, at: 'inside' })), { ...LABEL, h: 0.0095, up: 0.0135, on: 'collar' }];
    // shoulder patch out on the round of the shoulder: a cap in one colour (swoosh on it) over a contrasting band, both
    // widest on the outside and running out to a point toward the armpit; one spike of jersey colour cuts into the band
    const peak = (cap, band) => ({ seam: { bands: [[null, 5.4], [cap, 5], [band, 6.6]], taper: [[0, 1], [45, 0.88], [85, 0.66], [104, 0.4], [113, 0]], back: [[0, 1], [50, 0.88], [95, 0.62], [130, 0]], smooth: 3, spike: { at: 10, k: 0.42, lean: -4, grow: 0.4, over: 70 } }, swooshUp: 1.2 });
    // rows of small holes, wide apart at the head of the figure and close together at the foot
    const PERF = (c) => ({ numPattern: { t: 'perf', rows: [0.14, 0.015], dot: 0.0062, step: 0.039, shape: 'tri', c } });
    return {
      id: 'DEN', city: 'Denver', name: 'Broncos', conf: 'AFC', div: 'West',
      colors: [OR, NAVY, W], font: 'broncos',
      helmets: [
        // satin metallic shells (club release, April 2024)
        { id: 'navy', nameplate: BUMP, name: 'Midnight Navy', tag: 'Primary', shell: NAVY, finish: 'satin', mask: NAVY, pattern: { t: 'triangles', c: OR }, logo, rearNumber: { c: W } },
        { id: 'white', nameplate: BUMP, name: 'Snowcapped White', tag: 'Alternate', shell: W, finish: 'satin', mask: W, pattern: { t: 'triangles', c: NAVY }, logo, rearNumber: { c: NAVY, outline: OR } },
        { id: 'crush', name: 'Orange Crush Blue', tag: 'Throwback', shell: '#0B53C8', finish: 'gloss', mask: W, stripe: sym([W, 1], [OR, 2]),
          logo: { img: 'DEN_tb', size: 0.11, at: [0.46, 0.3] } },
      ],
      jerseys: [
        // BRONCOS in the club's wordmark above the number, a wedge-and-spike graphic on each shoulder, three triangles beside the number,
        // BRONCOS | COUNTRY tag inside the back collar
        { id: 'orange', name: 'Sunset Orange', tag: 'Home', base: OR, ...WIDE, num: [W, NAVY], plateScaleX: 0.9, ...PERF('#F39A74'), ...memorial, numStyle: 'twill', numO: [0.03, 0], numMarks: { c: NAVY, n: 3, at: [0.178, 0.094], gap: 0.031, size: 0.012 }, word: DW(NAVY), neckTag: TAG, plateBar: true,
          collar: { bands: [[NAVY, 1]], rib: false, lining: NAVY }, ...peak(W, NAVY), swoosh: NAVY },
        { id: 'white', name: 'Summit White', tag: 'Road', base: W, ...WIDE, num: [NAVY, OR], plateScaleX: 0.9, ...PERF('#DDE2EA'), ...memorial, numStyle: 'twill', numO: [0.03, 0], numMarks: { c: OR, n: 3, at: [0.178, 0.094], gap: 0.031, size: 0.012 }, word: DW(OR), neckTag: TAG,
          collar: { bands: [[OR, 1]], rib: false, lining: OR }, ...peak(OR, NAVY), swoosh: NAVY },
        { id: 'navy', name: 'Midnight Navy', tag: 'Alternate', base: NAVY, ...WIDE, num: [W, OR], plateScaleX: 0.9, ...PERF('#8E99AE'), ...memorial, numStyle: 'twill', numO: [0.03, 0], numMarks: { c: OR, n: 3, at: [0.178, 0.094], gap: 0.031, size: 0.012 }, word: DW(OR), neckTag: TAG,
          collar: { bands: [[OR, 1]], rib: false, lining: OR }, ...peak(OR, W), swoosh: W },
        { id: 'crush', name: 'Orange Crush', tag: 'Throwback', base: OR, ...WIDE, numGap: 0.045, num: [W, RB], numO: [0.028, 0], numStyle: 'twill', font: 'crush', tv: 'shoulder', neckTag: { s: 'BRONCOS COUNTRY', c: W, font: 'condensed', at: 'inside' },
          sleeve: { stripes: [[RB, 1.8], [null, 0.6], [W, 1.5], [null, 0.6], [RB, 1.8]], from: 2.5 }, swoosh: W },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, ...peakStripe(NAVY, OR), swoosh: NAVY },
        { id: 'orange', name: 'Orange', base: OR, ...peakStripe(NAVY, W), swoosh: NAVY },
        { id: 'navy', name: 'Navy', base: NAVY, ...peakStripe(W, OR), swoosh: W },
        { id: 'crush', name: 'Orange Crush White', tag: 'Throwback', base: W, stripe: [[OR, 1.6], [RB, 2.2], [OR, 1.6]], swoosh: RB },
      ],
      socks: [
        { id: 'orange', name: 'Orange', base: OR },
        { id: 'white', name: 'White', base: W },
        { id: 'navy', name: 'Navy', base: NAVY },
        // royal top, three orange and white hoops between royal ones, white foot
        { id: 'crush', name: 'Orange Crush', base: RB, stripes: [...[0, 1, 2].flatMap((i) => [[W, 0.4], [OR, 0.9], [W, 0.4], [RB, i < 2 ? 1 : 1.5]])], stripesFrom: 12, lower: [W, 20.5] },
      ],
      looks: [
        { name: 'Home', h: 'navy', j: 'orange', p: 'white', s: 'orange', status: 'worn' },
        { name: 'All Orange', h: 'navy', j: 'orange', p: 'orange', s: 'navy', status: 'worn', note: 'Dec 6 vs MIA' },
        { name: 'Road', h: 'navy', j: 'white', p: 'navy', s: 'white', status: 'worn', note: 'Oct 4 at SF, Nov 8 at CAR' },
        { name: 'Road / Orange Pants', h: 'navy', j: 'white', p: 'orange', s: 'white', status: 'worn', note: 'Nov 27 at PIT' },
        { name: 'All White', h: 'navy', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Oct 11 at LAC, Dec 20 at LV' },
        { name: 'Snowcapped', h: 'white', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Sep 14 opener at KC' },
        { name: 'Midnight Navy', h: 'navy', j: 'navy', p: 'navy', s: 'navy', status: 'worn', note: 'Sep 27 vs LAR' },
        { name: 'White Helmet / Navy', h: 'white', j: 'navy', p: 'navy', s: 'navy', debut: '2026-12-25', note: 'Christmas vs BUF; pants not announced' },
        { name: 'Orange Crush', h: 'crush', j: 'crush', p: 'crush', s: 'crush', status: 'worn', note: 'Oct 15 vs SEA; next Jan 10 vs LAC' },
      ],
    };
  })(),

  (() => {
    const WIDE = { numMaxW: 0.35, numBackMaxW: 0.4, numGap: 0.045 };   // the figures keep their real width: two of them fill the chest, as in game photos
    const R = '#E31837', GOLD = '#FFB81C';
    return {
      id: 'KC', city: 'Kansas City', name: 'Chiefs', conf: 'AFC', div: 'West',
      colors: [R, GOLD, W], font: 'chiefs',
      helmets: [
        { id: 'red', nameplate: { bg: W, fg: '#E31837', text: ' ', rear: { bg: W, fg: '#E31837', text: ' ' } }, name: 'Red', tag: 'Primary', shell: R, finish: 'gloss', mask: W, stripe: null, logo: { img: 'KC', size: 0.14, at: [0.46, 0.22] } },
      ],
      jerseys: [
        { id: 'red', name: 'Red', tag: 'Home', base: R, ...WIDE, num: [W, GOLD], plateOutline: [GOLD], chestLogo: 'KC_LH', chestLogoAt: [0.12, 0.146], chestLogoSize: 0.071, numStyle: 'twill', numO: [0.029, 0], tv: 'shoulder', tvAt: [-0.018, 0.024], sleeve: { stripes: [[W, 1.3], [GOLD, 1.6], [W, 1.3]], from: 2 } },
        { id: 'white', name: 'White', tag: 'Road', base: W, ...WIDE, num: [R, GOLD], plateOutline: [GOLD], chestLogo: 'KC_LH', chestLogoAt: [0.12, 0.146], chestLogoSize: 0.071, numStyle: 'twill', numO: [0.029, 0], tv: 'shoulder', tvAt: [-0.018, 0.024], sleeve: { stripes: [[R, 1.3], [GOLD, 1.6], [R, 1.3]], from: 2 } },
      ],
      pants: [
        // waist to hem, centred on the side seam: red | gold | red, and with a white band outside each red on the red pants
        // (2026 game photos: equal bands, about a quarter of the thigh in all)
        { id: 'white', name: 'White', base: W, stripe: [[R, 1.6], [GOLD, 1.6], [R, 1.6]], swoosh: R },
        { id: 'red', name: 'Red', base: R, stripe: [[W, 1.3], [R, 1.2], [GOLD, 1.4], [R, 1.2], [W, 1.3]], swoosh: W },
      ],
      socks: [
        // bands low on the leg: white / gold / white / red over a white foot
        { id: 'red', name: 'Red', base: R, stripes: [[W, 0.9], [GOLD, 2], [W, 0.9], [R, 0.9]], stripesFrom: 36, lower: [W, 40.7] },
        { id: 'white', name: 'White', base: W, stripes: [[R, 0.9], [GOLD, 2], [R, 0.9]], stripesFrom: 36 },
      ],
      looks: [
        { name: 'Home', h: 'red', j: 'red', p: 'white', s: 'red', status: 'worn', note: 'Every 2026 home game so far' },
        { name: 'Road', h: 'red', j: 'white', p: 'red', s: 'white', status: 'worn' },
        { name: 'All Red', h: 'red', j: 'red', p: 'red', s: 'red', note: 'Not worn so far in 2026' },
        { name: 'All White', h: 'red', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Oct 25 at SEA' },
      ],
    };
  })(),

  (() => {
    const WIDE = { numMaxW: 0.35, numBackMaxW: 0.4, numGap: 0.037 };   // the figures keep their real width: two of them fill the chest, as in game photos
    // Raiders silver is a metallic grey (Pantone 877); it reads as a mid light grey under stadium light
    const SIL = '#A9B0B4', SILP = '#B3B9BD', BK = '#000000';
    return {
      id: 'LV', city: 'Las Vegas', name: 'Raiders', conf: 'AFC', div: 'West',
      colors: [BK, SIL, W], font: 'raiders',
      helmets: [
        // silver metallic shell, one black centre stripe, shield on both sides, grey mask (no second shell announced for 2026)
        { id: 'silver', nameplate: { bg: W, fg: '#000000', text: 'RAIDERS', img: 'LV_word@#000000', rear: { bg: W, fg: '#000000', text: 'RAIDERS', img: 'LV_word@#000000' } }, name: 'Silver', tag: 'Primary', shell: SIL, finish: 'metallic', mask: '#858C92', stripe: [[BK, 2.5]], logo: { img: 'LV', size: 0.12, at: [0.5, 0.34] }, rearNumber: { c: BK, split: true } },
      ],
      jerseys: [
        // plain same-colour V collar, no sleeve stripes or sleeve logos; large TV numbers on the outside of each
        // sleeve with the swoosh above them (2026 game photos, weeks 5, 12 and 14).
        // Sewn tackle twill numbers (Vapor F.U.S.E. Elite; stitched edges visible in 2025 game photos).
        { id: 'black', name: 'Black', tag: 'Home', base: BK, ...WIDE, num: [SIL], tv: 'sleeve', tvH: 0.1, tvUp: 3, numStyle: 'twill', swoosh: '#C9CED1', plateColor: '#C3C9CD', plateFont: 'condensed' },
        { id: 'white', name: 'White', tag: 'Road', base: W, ...WIDE, num: [BK, SIL], numO: [0.022, 0], tv: 'sleeve', tvO: [0.022, 0], tvH: 0.1, tvUp: 3, numStyle: 'twill', swoosh: BK, plateColor: BK, plateFont: 'condensed' },
        // 1970 classic: silver numbers edged in black on white, black slab-serif name
        { id: 'classic', name: 'Silver Numbers', tag: 'Throwback', base: W, ...WIDE, num: [SIL, BK], numO: [0.03, 0], tv: 'sleeve', tvO: [0.04, 0], tvH: 0.1, tvUp: 3, numStyle: 'twill', swoosh: BK, plateColor: BK, plateFont: 'collegeSlab' },
      ],
      pants: [
        { id: 'silver', name: 'Silver', base: SILP, stripe: [[BK, 3.2]], swoosh: BK },
      ],
      socks: [
        { id: 'black', name: 'Black', base: BK },
      ],
      looks: [
        { name: 'Home', h: 'silver', j: 'black', p: 'silver', s: 'black', status: 'worn' },
        { name: 'Road', h: 'silver', j: 'white', p: 'silver', s: 'black', status: 'worn' },
        { name: 'Classic Silver Numbers', h: 'silver', j: 'classic', p: 'silver', s: 'black', status: 'worn', note: 'Oct 11 at NE' },
      ],
    };
  })(),

  (() => {
    const WIDE = { numMaxW: 0.35, numBackMaxW: 0.4, numBackH: 0.23, numGap: 0.058 };   // the figures keep their real width: two of them fill the chest, as in game photos
    const PB = '#0080C6', GOLD = '#FFC20E', NAVY = '#0B1F4D';
    // one arched bolt over each shoulder cap, outside the armhole seam: long points down the front and the back,
    // swoosh under it (2026 game photos). The art's own thin outer line takes the jersey colour, gold on the navy
    const bolt = (paint) => ({ seamArt: { img: 'LAC@' + paint, arc: [0.5, 0.655, 0.546], half: 63, front: 116, back: 108, at: 6.4, w: 35 }, swooshUp: -0.06 });
    return {
      id: 'LAC', city: 'Los Angeles', name: 'Chargers', conf: 'AFC', div: 'West',
      colors: [PB, GOLD, NAVY], font: 'chargers',
      helmets: [
        { id: 'white', nameplate: { bg: W, fg: '#0080C6', text: 'LA', rear: { bg: W, fg: '#0080C6', text: 'CHARGERS' } }, name: 'White', tag: 'Primary', shell: W, finish: 'gloss', mask: GOLD, stripe: null, logo: { img: 'LAC', faces: 'right', size: 0.16, at: [0.55, 0.2] }, numbers: PB, numAt: [0.0, 0.5] },
        { id: 'navy', nameplate: { bg: W, fg: '#0B1F4D', text: 'LA', rear: { bg: W, fg: '#0B1F4D', text: 'CHARGERS' } }, name: 'Navy', tag: 'Alternate', shell: NAVY, finish: 'gloss', mask: '#0A142E', stripe: null, logo: { img: 'LAC@#FFC20E>#FFFFFF,#0080C6>#0B1F4D,#FFFFFF>#FFC20E', faces: 'right', size: 0.16, at: [0.55, 0.2] }, numbers: W, numAt: [0.0, 0.5] },
      ],
      jerseys: [
        { id: 'powder', name: 'Powder Blue', tag: 'Home', base: PB, ...WIDE, num: [W, GOLD], numO: [0.024, 0], numStyle: 'twill', plateArch: 0.1, neckTag: { s: 'BOLT UP', c: W, bg: PB, font: 'italic', at: 'inside' }, ...bolt('#0080C6>#FFFFFF,#FFFFFF>#0080C6') },
        { id: 'white', name: 'White', tag: 'Road', base: W, ...WIDE, num: [PB, GOLD], numO: [0.024, 0], numStyle: 'twill', plateArch: 0.1, neckTag: { s: 'BOLT UP', c: PB, font: 'italic', at: 'inside' }, ...bolt('#0080C6>#0080C6') },
        { id: 'gold', name: 'Charger Power Gold', tag: 'Alternate', base: GOLD, swoosh: PB, ...WIDE, num: [W, PB], numO: [0.024, 0], numStyle: 'twill', plateArch: 0.1, plateColor: PB, neckTag: { s: 'CHARGER POWER', c: PB, font: 'italic', at: 'inside' }, ...bolt('#FFC20E>#FFFFFF,#FFFFFF>#FFC20E') },
        { id: 'navy', name: 'Super Chargers Navy', tag: 'Alternate', base: NAVY, ...WIDE, num: [W, NAVY, GOLD], numO: [0.009, 0.021], numStyle: 'twill', plateArch: 0.1, neckTag: { s: 'SUPERCHARGERS', c: W, font: 'italic', at: 'inside' }, ...bolt('#FFC20E>#FFFFFF,#0080C6>#0B1F4D,#FFFFFF>#FFC20E') },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, pattern: { t: 'bolt', c: GOLD, o: PB }, swoosh: PB },
        { id: 'powder', name: 'Powder Blue', base: PB, pattern: { t: 'bolt', c: GOLD, o: W }, swoosh: W },
        { id: 'gold', name: 'Gold', base: GOLD, pattern: { t: 'bolt', c: W, o: PB }, swoosh: PB },
        { id: 'navy', name: 'Navy', base: NAVY, pattern: { t: 'bolt', c: W, i: NAVY, o: GOLD }, swoosh: W },
      ],
      socks: [
        { id: 'powder', name: 'Powder Blue', base: PB },
        { id: 'white', name: 'White', base: W },
        { id: 'gold', name: 'Gold', base: GOLD },
        { id: 'navy', name: 'Navy', base: NAVY },
      ],
      looks: [
        { name: 'Home', h: 'white', j: 'powder', p: 'white', s: 'powder', status: 'worn', note: 'Sep 13 opener' },
        { name: 'Powder / Gold', h: 'white', j: 'powder', p: 'gold', s: 'powder', status: 'worn', note: 'Sep 20, Dec 17 vs SF' },
        { name: 'All Powder', h: 'white', j: 'powder', p: 'powder', s: 'white', status: 'worn', note: 'Oct 11, Nov 22' },
        { name: 'All White', h: 'white', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Sep 27' },
        { name: 'Road', h: 'white', j: 'white', p: 'white', s: 'powder', status: 'worn', note: 'Nov 1, Dec 13 at LV' },
        { name: 'Road / Powder Pants', h: 'white', j: 'white', p: 'powder', s: 'powder', status: 'worn', note: 'Oct 4; white socks Nov 16 at BAL' },
        { name: 'Road / Gold Pants', h: 'white', j: 'white', p: 'gold', s: 'powder', status: 'worn', note: 'Oct 18' },
        { name: 'Charger Power (All Gold)', h: 'white', j: 'gold', p: 'gold', s: 'gold', note: 'Not worn so far in 2026' },
        { name: 'Charger Power / White Pants', h: 'white', j: 'gold', p: 'white', s: 'gold', status: 'worn', note: 'Dec 6 at TB' },
        { name: 'Super Chargers', h: 'navy', j: 'navy', p: 'navy', s: 'navy', status: 'worn', note: 'Nov 8, Nov 29; next Jan 3' },
      ],
    };
  })(),

  // ───────────────────────────── NFC EAST ─────────────────────────────
  (() => {
    // pants stripes sit on the side seam, which is ~1.5 cm behind the front-view silhouette: nudge them forward
    const fwd = (s) => s && [[null, 3], ...s];
    const NAVY = '#041E42', ROY = '#003594', SB = '#9CA7AE', GR = '#B4B8BC', MASK = '#A3ABB1', RED = '#C41E3A';
    const logo = { img: 'DAL', size: 0.13, at: [0.45, 0.18] };
    const bumper = (fg) => ({ bg: W, fg, text: 'COWBOYS', img: `DAL_word@${fg}`, rear: { bg: W, fg, text: 'COWBOYS', img: `DAL_word@${fg}` } });
    // navy / white / navy down the middle of the shell, the white about half as wide again
    const crown = sym([NAVY, 1.6], [W, 2.4]);
    // home sleeve: two broad royal bands, each with a hairline black edge
    const royalBand = [[K, 0.25], [ROY, 2.6], [K, 0.25]];
    return {
      id: 'DAL', city: 'Dallas', name: 'Cowboys', conf: 'NFC', div: 'East',
      colors: [NAVY, SB, W], font: 'cowboys',
      helmets: [
        { id: 'silver', nameplate: bumper(NAVY), name: 'Metallic Silver-Blue', tag: 'Primary', shell: SB, finish: 'metallic', mask: MASK, stripe: crown, logo },
        { id: 'veterans', nameplate: bumper(NAVY), name: 'Red, White and Blue Stripe', tag: 'Salute to Service', shell: SB, finish: 'metallic', mask: MASK, stripe: [[NAVY, 1.6], [W, 2.4], [RED, 1.6]], logo },
        { id: 'white', nameplate: bumper(NAVY), name: 'White', tag: 'Alternate', shell: W, finish: 'gloss', mask: W, stripe: crown, logo },
        { id: 'tb', nameplate: { bg: W, fg: W, text: ' ', rear: { bg: W, fg: W, text: ' ' } }, name: '1960s White', tag: 'Throwback', shell: W, finish: 'gloss', mask: MASK, stripe: crown, logo: { ...logo, img: 'DAL@#041E42' } },
      ],
      jerseys: [
        { id: 'white', name: 'White', tag: 'Home', base: W, numGap: 0.042, num: [ROY], numStyle: 'twill', tv: 'shoulder', plateFont: 'collegeSlab', sleeve: { stripes: [...royalBand, [null, 1.8], ...royalBand], from: 1.6 } },
        { id: 'navy', name: 'Navy', tag: 'Road', base: NAVY, numGap: 0.062, wordPos: 0.6, num: [W, NAVY, W], numO: [0.03, 0.025], numStyle: 'twill', tv: 'shoulder', plateFont: 'collegeSlab',
          word: { img: 'DAL_word@#041E42/#FFFFFF:0.014', h: 0.021 },
          collar: [[null, 0.55], [W, 0.35], [GR, 1.35], [W, 0.35]], sleeve: { stripes: [[W, 0.9], [GR, 1.7], [W, 0.9]], from: 2.2 }, shoulder: { img: 'DAL', at: 'outer', size: 0.085 } },
        { id: 'arctic', name: 'Arctic Cowboy', tag: 'Color Rush', base: W, swooshUp: 0.6, num: [NAVY, W, NAVY], numO: [0.03, 0.025], tvNum: [W, NAVY, W], numStyle: 'pressed', tv: 'sleeve', plateFont: 'collegeSlab', sleeve: { cap: NAVY, top: [NAVY, 0] }, swoosh: W, shoulder: { img: 'DAL', at: 'top', size: 0.11 } },
        // white shoulders: straight across the back, open to the navy collar in front
        { id: '60s', name: '1960s', tag: 'Throwback', base: NAVY, swooshUp: 0.6, numGap: 0.034, num: [W], tvNum: [NAVY], numStyle: 'twill', tv: 'sleeve', plateFont: 'collegeSlab', plateColor: NAVY, panels: { yoke: [W, 15.5, -15.5, 'curve', 14] }, sleeve: { cap: W, stripes: [[NAVY, 1.5]], from: 0 }, tvUp: 3, swoosh: NAVY, shoulder: { t: 'star', fill: NAVY, size: 0.09, at: 'top' } },
      ],
      pants: [
        { id: 'silver', name: 'Silver-Green', base: '#A9C7CF', stripe: fwd(sym([ROY, 2.3], [W, 2.5])), swoosh: ROY },
        { id: 'gray', name: 'Silver', base: '#C9CCCF', stripe: fwd(sym([NAVY, 2.3], [W, 2.5])), swoosh: NAVY },
        { id: 'white', name: 'White', base: W, stripe: fwd(sym([NAVY, 2.4], [W, 2.8])), swoosh: NAVY },
        { id: 'arctic', name: 'Arctic White', tag: 'Color Rush', base: W, stripe: fwd(sym([NAVY, 2.4], ['#C3C7CB', 2.8])), swoosh: NAVY },
      ],
      socks: [
        { id: 'royal', name: 'Royal', base: ROY, lower: [W, 31] },
        { id: 'navy', name: 'Navy', base: NAVY, lower: [W, 31] },
        { id: 'white', name: 'White', base: W },
        { id: 'tb', name: 'Throwback Navy', base: NAVY, stripes: rep(W, 1.9, 1.9, 2), stripesFrom: 29 },
      ],
      looks: [
        { name: 'Home', h: 'silver', j: 'white', p: 'silver', s: 'royal', status: 'worn' },
        { name: 'Road', h: 'silver', j: 'navy', p: 'gray', s: 'navy', status: 'worn', note: 'Oct 4 at HOU, Nov 8 at IND' },
        { name: 'Arctic Cowboy', h: 'white', j: 'arctic', p: 'arctic', s: 'white', status: 'worn', note: 'Sep 20 vs WAS, Oct 26 at PHI, Dec 27 vs JAX' },
        { name: '1960s Thanksgiving', h: 'tb', j: '60s', p: 'white', s: 'tb', status: 'worn', note: 'Nov 26 vs PHI' },
        { name: 'White Helmet / Navy', h: 'white', j: 'navy', p: 'white', s: 'white', status: 'worn', note: 'Dec 20 at LAR' },
        { name: 'Salute to Service', h: 'veterans', j: 'white', p: 'silver', s: 'royal', status: 'worn', note: 'Red, white and navy helmet stripe, Nov 15 vs SF' },
      ],
    };
  })(),

  (() => {
    // pants stripes sit on the side seam, which is ~1.5 cm behind the front-view silhouette: nudge them forward
    const fwd = (s) => s && [[null, 3], ...s];
    const B = '#12307F', RED = '#B31329', ROY = '#0A3DA5', NAVY = '#0A1433', GR = '#B5B9BC', SCAR = '#D3202F';
    // black oval memorial patch, left chest, on every jersey since Sep 27
    const memorial = { chestPatch: { t: 'text', s: 'EA', fill: W, font: 'clarendon', h: 0.27, bg: { shape: 'lens', fill: K, stroke: W } }, chestLogoSize: 0.077, chestLogoAt: [0.13, 0.122] };
    // thin / broad / thin stripe group (road sleeves and road pants)
    const road = (thin, gap, broad) => sym([RED, thin], [null, gap], [RED, broad]);
    return {
      id: 'NYG', city: 'New York', name: 'Giants', conf: 'NFC', div: 'East',
      colors: [B, RED, GR], font: 'giants',
      helmets: [
        { id: 'blue', nameplate: { bg: W, img: 'NYG', rear: { bg: W, fg: B, text: ' ' } }, name: 'Blue', tag: 'Primary', shell: '#123C8C', finish: 'metallic', mask: GR, stripe: [[RED, 2.6]], logo: { img: 'NYG@white', size: 0.11, at: [0.44, 0.27] }, numbers: W },
        { id: 'legacy', nameplate: { bg: W, fg: ROY, text: 'GIANTS', rear: { bg: W, fg: ROY, text: ' ' } }, name: 'Legacy', tag: 'Throwback', shell: NAVY, finish: 'gloss', mask: W, stripe: [[SCAR, 2.6]],
          logo: { img: 'NYG_word@white', size: 0.14, at: [0.46, 0.27] }, numbers: W },
      ],
      jerseys: [
        { id: 'blue', name: 'Blue', tag: 'Home', base: B, numGap: 0.112, wordPos: 0.72, num: [W], numStyle: 'twill', tv: 'shoulder', word: { img: 'NYG@white', h: 0.026 }, ...memorial },
        { id: 'white', name: 'White', tag: 'Road', base: W, numGap: 0.112, wordPos: 0.72, num: [RED], numStyle: 'twill', tv: 'shoulder', word: { img: 'NYG@#B31329', h: 0.026 }, sleeve: { stripes: road(0.9, 0.9, 4), from: 1.4 }, ...memorial },
        { id: 'vintage', name: 'Vintage White', tag: 'Color Rush', base: W, font: 'giantsLegacy', numGap: 0.1, wordPos: 0.6, num: [ROY, SCAR], numO: [0.03, 0], numStyle: 'pressed', tv: 'sleeve', tvH: 0.076, swooshUp: 1.8, word: { img: 'NYG@#0A3DA5', h: 0.026 }, plateFont: 'collegeSlab', swoosh: ROY,
          collar: { front: 'gusset', bands: [[ROY, 0.8], [SCAR, 0.8], [ROY, 0.8]], yoke: 'straight' }, sleeve: { stripes: sym([ROY, 2.1], [SCAR, 2.1]), from: 0 }, ...memorial },
        { id: 'legacy', name: 'Legacy Blue', tag: 'Throwback', base: ROY, font: 'giantsLegacy', numGap: 0.03, num: [W, SCAR], numO: [0.03, 0], numStyle: 'twill', tv: 'sleeve', tvH: 0.076, swooshUp: 1.8, plateFont: 'collegeSlab', neckTag: { s: 'ONCE A GIANT, ALWAYS A GIANT', c: W, at: 'inside' },
          collar: { front: 'gusset', bands: [[SCAR, 0.8], [W, 0.8], [SCAR, 0.8]], yoke: 'straight' }, sleeve: { stripes: sym([SCAR, 1.9], [W, 1.9]), from: 0 }, ...memorial },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, stripe: fwd(sym([B, 1.5], ['#D8DCDD', 1.5], [RED, 1.5])), swoosh: B },
        { id: 'whitered', name: 'White (Red Stripes)', base: W, stripe: fwd(road(0.9, 0.9, 4)), swoosh: B },
        { id: 'legacy', name: 'Legacy White', tag: 'Throwback', base: W, stripe: fwd(sym([ROY, 2.6], [SCAR, 2.6])), swoosh: ROY },
      ],
      socks: [
        { id: 'blue', name: 'Blue', base: B },
        { id: 'red', name: 'Red', base: RED },
        { id: 'white', name: 'White', base: W },
        { id: 'legacy', name: 'Legacy Blue', base: ROY },
      ],
      looks: [
        { name: 'Home', h: 'blue', j: 'blue', p: 'white', s: 'blue', status: 'worn' },
        { name: 'Road', h: 'blue', j: 'white', p: 'whitered', s: 'red', status: 'worn' },
        { name: 'Vintage White', h: 'legacy', j: 'vintage', p: 'legacy', s: 'white', status: 'worn', note: 'Nov 8 at PHI, Nov 12 vs WAS' },
        { name: 'Legacy', h: 'legacy', j: 'legacy', p: 'legacy', s: 'legacy', status: 'worn', note: 'Super Bowl XXI 40th: Oct 4 and Dec 6' },
      ],
    };
  })(),

  (() => {
    // pants stripes sit on the side seam, which is ~1.5 cm behind the front-view silhouette: nudge them forward
    const fwd = (s) => s && [[null, 3], ...s];
    const MG = '#004C54', SIL = '#A5ACAF', KG = '#087A3B', BK = '#0B0B0B', CHAR = '#3B4043';
    const bumper = { bg: W, fg: '#000000', text: 'EAGLES', img: 'PHI_word_wing', rear: { bg: W, fg: '#000000', text: 'EAGLES', img: 'PHI_word@#000000' } };
    // figures: fill, a dark grey hairline, a border all round that falls away to the lower right
    const GREY = '#6E6B6D', drop = (color) => ({ color, dx: 0.028, dy: 0.022 });
    const eaglesJersey = { numStyle: 'twill', numO: [0.014, 0.024], tvO: [0.018, 0.03], plateFont: 'clarendon', plateArch: 0.05, plateTracking: 0.06, tv: 'shoulder', sleeveLogo: 'PHI', sleeveLogoFaces: 'left', sleeveLogoSize: 0.114, sleeveLogoAt: 6.1 };
    return {
      id: 'PHI', city: 'Philadelphia', name: 'Eagles', conf: 'NFC', div: 'East',
      colors: [MG, SIL, BK], font: 'eagles',
      helmets: [
        { id: 'green', nameplate: bumper, name: 'Midnight Green', tag: 'Primary', shell: MG, finish: 'metallic', mask: BK, stripe: null, logo: { img: 'PHI_wing' } },
        { id: 'black', nameplate: bumper, name: 'Black', tag: 'Alternate', shell: BK, finish: 'gloss', mask: BK, stripe: null, logo: { img: 'PHI_wing' } },
        { id: 'kelly', nameplate: { bg: W, fg: KG, text: ' ', rear: { bg: W, fg: KG, text: ' ' } }, name: 'Kelly Green', tag: 'Throwback', shell: KG, finish: 'gloss', mask: '#AEB2B6', stripe: null, logo: { img: 'PHI_wing_kelly' } },
      ],
      jerseys: [
        { id: 'green', name: 'Midnight Green', tag: 'Home', base: MG, numGap: 0.08, wordPos: 0.55, num: [W, GREY, BK], tvNum: [W, GREY, BK], numShadow: drop(BK), ...eaglesJersey,
          word: { img: 'PHI_word@#FFFFFF/#0B0B0B:0.022', h: 0.026 }, collar: BK, sleeve: { stripes: [[BK, 2.4]], from: 0 } },
        { id: 'white', name: 'White', tag: 'Road', base: W, numGap: 0.08, wordPos: 0.55, num: [MG, GREY, BK], tvNum: [MG, GREY, BK], numShadow: drop(BK), ...eaglesJersey, plateOutline: [BK], swoosh: BK,
          word: { img: 'PHI_word@#FFFFFF/#0B0B0B:0.022', h: 0.026 }, collar: BK, sleeve: { stripes: [[BK, 2.4]], from: 0 } },
        { id: 'black', name: 'Black', tag: 'Alternate', base: BK, numGap: 0.08, wordPos: 0.55, num: [W, GREY, '#00666E'], tvNum: [W, GREY, '#00666E'], numShadow: drop('#00666E'), ...eaglesJersey,
          word: { img: 'PHI_word@#FFFFFF', h: 0.021 }, collar: MG, sleeve: { stripes: [[MG, 2.4]], from: 0 } },
        { id: 'kelly', name: 'Kelly Green', tag: 'Throwback', base: KG, num: [W, BK], numO: [0.035, 0], numStyle: 'twill', font: 'eaglesKelly', plateFont: 'condensed', tv: 'shoulder', sleeveLogo: 'PHI_eagle', sleeveLogoFaces: 'left', sleeveLogoSize: 0.115, sleeveLogoAt: 6.5 },
      ],
      // back of the leg first: the black band always leads (front of the leg) except on the black pants, where white leads
      pants: [
        { id: 'white', name: 'White', base: W, stripe: fwd([[MG, 2], [CHAR, 0.5], [BK, 3]]), swoosh: BK },
        { id: 'green', name: 'Midnight Green', base: MG, stripe: fwd([[CHAR, 1.7], [W, 0.45], [BK, 3]]), swoosh: W },
        { id: 'black', name: 'Black', base: BK, stripe: fwd([[MG, 2], [SIL, 0.4], [W, 2.9]]), swoosh: W },
        { id: 'silver', name: 'Kelly Silver', tag: 'Throwback', base: '#CDD0D2', stripe: fwd(sym([KG, 2.4], [BK, 0.3], [W, 1.9])), swoosh: KG },
      ],
      socks: [
        { id: 'white', name: 'White', base: W },
        { id: 'black', name: 'Black', base: BK },
        { id: 'green', name: 'Midnight Green', base: MG },
        { id: 'kelly', name: 'Kelly Stripes', base: W, stripes: [[BK, 0.2], [KG, 1.9], [BK, 0.2], [null, 1.6], [BK, 0.2], [KG, 1.9], [BK, 0.2]], stripesFrom: 31 },
      ],
      looks: [
        { name: 'Home', h: 'green', j: 'green', p: 'white', s: 'white', status: 'worn' },
        { name: 'Road', h: 'green', j: 'white', p: 'green', s: 'white', status: 'worn', note: 'Sep 28 at CHI, Nov 1 at WAS, Nov 26 at DAL' },
        { name: 'Road All White', h: 'green', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Sep 20 at TEN, Oct 11 in London, Dec 6 at ARI' },
        { name: 'All Black', h: 'black', j: 'black', p: 'black', s: 'black', status: 'worn', note: 'Dec 19 vs SEA' },
        { name: 'Kelly Green', h: 'kelly', j: 'kelly', p: 'silver', s: 'kelly', status: 'worn', note: 'Nov 8 vs NYG, Dec 24 vs HOU' },
      ],
    };
  })(),

  (() => {
    // pants stripes sit on the side seam, which is ~1.5 cm behind the front-view silhouette: nudge them forward
    const fwd = (s) => s && [[null, 3], ...s];
    const BUR = '#6A141B', GOLD = '#FFB612', BK = '#0B0B0B';
    // 2026 redesign: Super Bowl-era burgundy and white as the primaries, solid
    // block numerals with a gold outline, two-colour cuffs and two-stripe pants.
    // Pants stripe widths run from the back of the leg to the front.
    const sides = (front, back) => fwd([[back, 4], [front, 4]]);
    // cuff bands from the hem up
    const cuff = (hem, above, w = 1.4) => ({ stripes: [[hem, w], [above, w]], from: 0 });
    const bumper = { bg: W, fg: BUR, text: ' ', rear: { bg: W, fg: BUR, text: ' ' } };
    const jersey = { numO: [0.03, 0], numStyle: 'twill', tv: 'sleeve', tvUp: 3.8, plateFont: 'collegeSlab', plateOutline: [] };
    return {
      id: 'WAS', city: 'Washington', name: 'Commanders', conf: 'NFC', div: 'East',
      colors: [BUR, GOLD, W], font: 'commanders',
      helmets: [
        { id: 'burgundy', nameplate: bumper, name: 'Burgundy', tag: 'Primary · New 2026', shell: BUR, finish: 'gloss', mask: GOLD, stripe: sym([W, 1.3], [null, 0.45], [GOLD, 1.7]), logo: { img: 'WAS@#5A1414>#FFB612,#FFB612>none', size: 0.12, at: [0.42, 0.28] } },
        // the W carries a gold spear through it
        { id: 'black', nameplate: bumper, name: 'Hail Raiser Black', tag: 'New 2026', shell: BK, finish: 'matte', mask: BK, stripe: sym([BUR, 1.6], [null, 0.45], [GOLD, 1.7]),
          logo: { img: 'WAS', spear: GOLD, size: 0.115, at: [0.42, 0.28] } },
      ],
      jerseys: [
        { id: 'burgundy', name: 'Burgundy', tag: 'Home · New 2026', base: BUR, num: [W, GOLD], ...jersey, plateBar: true, sleeve: cuff(GOLD, W) },
        { id: 'white', name: 'White', tag: 'Road · New 2026', base: W, num: [BUR, GOLD], ...jersey, plateBar: true, collar: BUR, sleeve: cuff(GOLD, BUR) },
        { id: 'hail', name: 'Hail Raiser', tag: 'New 2026', base: BK, num: ['#7E1420', GOLD], ...jersey, plateBar: true, plateColor: GOLD, swoosh: GOLD, sleeve: cuff('#7E1420', GOLD, 1.7) },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, stripe: sides(BUR, GOLD), swoosh: BUR },
        { id: 'burgundy', name: 'Burgundy', base: BUR, stripe: sides(GOLD, W), swoosh: W },
        { id: 'gold', name: 'Gold', base: GOLD, stripe: sides(BUR, W), swoosh: BUR },
        { id: 'black', name: 'Hail Raiser Black', tag: 'New 2026', base: BK, stripe: sides(GOLD, '#7E1420'), swoosh: GOLD },
      ],
      socks: [
        { id: 'burgundy', name: 'Burgundy', base: BUR },
        { id: 'white', name: 'White Striped', base: W, stripes: [[BUR, 2.2], [GOLD, 2.2]], stripesFrom: 27 },
        { id: 'black', name: 'Black', base: BK },
      ],
      looks: [
        { name: 'Home', h: 'burgundy', j: 'burgundy', p: 'white', s: 'burgundy', status: 'worn', note: 'Sep 20 at DAL, Oct 4 in London' },
        { name: 'Home All Burgundy', h: 'burgundy', j: 'burgundy', p: 'burgundy', s: 'burgundy', status: 'worn', note: 'Sep 27, Nov 12 at NYG, Dec 13 vs HOU' },
        { name: 'Home Gold Pants', h: 'burgundy', j: 'burgundy', p: 'gold', s: 'burgundy', status: 'worn', note: 'Nov 1 vs PHI, Nov 8' },
        { name: 'Road', h: 'burgundy', j: 'white', p: 'burgundy', s: 'white', status: 'worn', note: 'Oct 11 vs NYG, Nov 29' },
        { name: 'Road Gold Pants', h: 'burgundy', j: 'white', p: 'gold', s: 'white', status: 'worn', note: 'Oct 19, Dec 6' },
        { name: 'Road All White', h: 'burgundy', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Sep 13 at PHI' },
        { name: 'Hail Raiser', h: 'black', j: 'hail', p: 'black', s: 'black', status: 'worn', note: 'Nov 23 vs CIN, Dec 20 vs ATL' },
      ],
    };
  })(),

  // ───────────────────────────── NFC NORTH ─────────────────────────────
  (() => {
    // pants stripes sit on the side seam, which is ~1.5 cm behind the front-view silhouette: nudge them forward
    const fwd = (s) => s && [[null, 3], ...s];
    const NAVY = '#0B162A', OR = '#E64100';
    const triple = (a, wa, gap, b = a) => [...a.map(([c, w]) => [c, w * wa]), [null, gap], ...b.map(([c, w]) => [c, w * wa]), [null, gap], ...a.map(([c, w]) => [c, w * wa])];
    // dark cloth: three orange stripes, each with a hairline white edge; white cloth: navy / orange / navy
    const edged = (c, e) => [[e, 0.16], [c, 1], [e, 0.16]];
    const navyHem = { stripes: triple(edged(OR, W), 1.9, 1), from: 2 };
    const whiteHem = { stripes: triple([[NAVY, 1]], 2.2, 1.4, [[OR, 1]]), from: 2 };
    // the "GSH" (George Stanley Halas) memorial letters on the player's left sleeve
    const gsh = (c) => ({ L: 'GSH', R: '', c, font: 'roundBlock', h: 0.056, at: 6.8, bg: [true, 9.6, 5] });
    // football-shaped "89" memorial patch, left chest, on every jersey since Oct 18
    const memorial = { chestPatch: { t: 'football', s: '89', fill: NAVY, text: W, textStroke: OR, seam: true, stroke: OR, font: 'roundBlock' }, chestLogoSize: 0.077, chestLogoAt: [0.117, 0.147] };
    return {
      id: 'CHI', city: 'Chicago', name: 'Bears', conf: 'NFC', div: 'North',
      colors: [NAVY, OR, W], font: 'bears',
      helmets: [
        { id: 'navy', nameplate: { bg: W, fg: OR, text: 'BEARS', img: `CHI_word@${OR}`, rear: { bg: W, fg: OR, text: 'BEARS', img: `CHI_word@${OR}` } }, name: 'Navy', tag: 'Primary', shell: NAVY, finish: 'gloss', mask: NAVY, stripe: null, logo: { img: 'CHI', size: 0.12, at: [0.46, 0.22] } },
        // the C is navy with a white outline; four red Chicago stars on the rear bumper
        { id: 'orange', nameplate: { bg: W, fg: NAVY, text: 'BEARS', img: `CHI_word@${NAVY}`, rear: { bg: W, stars: { n: 4, c: '#C8102E', points: 6 } } }, name: 'Orange', tag: 'Rivalries', shell: OR, finish: 'gloss', mask: NAVY, stripe: null, logo: { img: 'CHI@#C83803>#0B162A,#0B162A>#FFFFFF', size: 0.12, at: [0.46, 0.22] } },
        { id: 'throwback', nameplate: { bg: W, fg: NAVY, text: ' ', rear: { bg: W, fg: NAVY, text: ' ' } }, name: '1936 Navy', tag: 'Throwback', shell: NAVY, finish: 'gloss', mask: NAVY, stripe: rep(OR, 2.6, 2.6, 3), stripeGap: [[0.72, 1], [0.45, 1.9], [0.12, 0]], rearText: { s: 'GSH', c: W, outline: OR, font: 'collegeSlab' }, logo: { t: 'none' } },
      ],
      jerseys: [
        { id: 'navy', name: 'Navy', tag: 'Home', base: NAVY, numGap: 0.042, num: [W, OR], numO: [0.03, 0], numStyle: 'twill', tv: 'shoulder', plateOutline: [OR], sleeve: navyHem, sleeveText: gsh([W, OR]), ...memorial },
        { id: 'white', name: 'White', tag: 'Road', base: W, numGap: 0.042, num: [NAVY, OR], numO: [0.03, 0], numStyle: 'twill', tv: 'shoulder', plateOutline: [OR], sleeve: whiteHem, sleeveText: gsh([NAVY, OR]), ...memorial },
        { id: 'orange', name: 'Orange', tag: 'Alternate', base: OR, numGap: 0.042, num: [W, NAVY], numO: [0.03, 0], numStyle: 'twill', tv: 'shoulder', plateOutline: [NAVY], sleeve: { ...navyHem, stripes: triple(edged(NAVY, W), 1.9, 1) }, sleeveText: gsh([W, NAVY]) },
        // navy and orange bars over the shoulder tops, navy / orange / navy rings on the sleeves
        { id: 'throwback', name: '1936', tag: 'Throwback', base: W, numGap: 0.06, num: [NAVY], numStyle: 'twill', font: 'bears36', plateFont: 'roundSans', swoosh: NAVY, sleeve: whiteHem,
          sweep: { t: 'stripes', bands: [[NAVY, 1.8], [W, 1.1], [OR, 1.8], [W, 1.1], [NAVY, 1.8], [W, 1.1], [OR, 1.8]], front: [0.18, 0.175, 0.005], back: [0.18, 0.18, 0.02], cut: -0.3 }, ...memorial },
        { id: 'monsters', name: 'Monsters Rivalries', tag: 'Rivalries · New', debut: '2026-12-25', base: NAVY, numGap: 0.03, num: [OR, W], numO: [0.035, 0], numStyle: 'pressed', font: 'bears36', plateFont: 'block', plateColor: W, plateBar: true, swoosh: OR,
          neckTag: { s: 'MONSTERS OF THE MIDWAY', c: OR, at: 'inside' },
          chestLogo: 'CHI_GHS', chestLogoSize: 0.107, chestLogoAt: [0.136, 0.147],
          // three orange bars edged white rising out of an orange cuff
          sleeve: { stripes: [[OR, 2]], from: 0, vbars: { stripes: triple([[W, 0.35], [OR, 1], [W, 0.35]], 1.7, 1.3), len: 9.5 } } },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, stripe: fwd(sym([NAVY, 2.6], [OR, 2.6])), swoosh: NAVY },
        { id: 'navy', name: 'Navy', base: NAVY, stripe: fwd(sym([OR, 2.6], [W, 2.6])), swoosh: W },
        { id: 'navytb', name: 'Navy (No Stripe)', tag: 'Throwback', base: NAVY, stripe: null, swoosh: W },
        { id: 'orange', name: 'Orange', tag: 'Rivalries · New', debut: '2026-12-25', base: OR, stripe: fwd(sym([NAVY, 2.9], [W, 2.2])), swoosh: NAVY },
      ],
      socks: [
        { id: 'navy', name: 'Navy', base: NAVY, stripes: triple(edged(OR, W), 1.1, 0.7), stripesFrom: 31 },
        { id: 'white', name: 'White', base: W, stripes: triple([[NAVY, 1]], 1.4, 1, [[OR, 1]]), stripesFrom: 31 },
        { id: 'orange', name: 'Orange', base: OR, stripes: triple(edged(NAVY, W), 1.1, 0.7), stripesFrom: 31 },
        { id: 'monsters', name: 'Navy (Orange Stripes)', tag: 'Rivalries · New', debut: '2026-12-25', base: NAVY, stripes: rep(OR, 1.6, 1.5, 3), stripesFrom: 21 },
        { id: 'hoops', name: 'Hooped', tag: 'Throwback', base: NAVY, stripes: rep(OR, 1.9, 1.8, 11), stripesFrom: 3 },
      ],
      looks: [
        { name: 'Home', h: 'navy', j: 'navy', p: 'white', s: 'navy', status: 'worn' },
        { name: 'Road', h: 'navy', j: 'white', p: 'navy', s: 'white', status: 'worn' },
        { name: 'Orange Alternate', h: 'orange', j: 'orange', p: 'white', s: 'orange', status: 'worn', note: 'Earlier seasons; not worn in 2026 so far' },
        { name: '1936 Throwback', h: 'throwback', j: 'throwback', p: 'navytb', s: 'hoops', status: 'worn', note: 'Dec 6 vs JAX' },
        { name: 'Monsters Rivalries', h: 'orange', j: 'monsters', p: 'orange', s: 'monsters', debut: '2026-12-25', note: 'Christmas vs GB' },
      ],
    };
  })(),

  (() => {
    // pants stripes sit on the side seam, which is ~1.5 cm behind the front-view silhouette: nudge them forward
    const fwd = (s) => s && [[null, 3], ...s];
    const HB = '#0076B6', SIL = '#B0B7BC', BK = '#0D0D0D', CON = '#D4D6D6', LSIL = '#D6DADD';
    // two wide bands split and edged by thin lines, with a hairline of the band colour outside them
    const pair = (band, line, w, l, hair) => [[hair, 0.25], [line, l], [band, w], [line, l * 1.5], [band, w], [line, l], [hair, 0.25]];
    // football-shaped "MFF" memorial patch, left chest, on the blue and white jerseys since Dec 6
    const memorial = (text) => ({ chestPatch: { t: 'football', s: 'MFF', fill: SIL, text, stroke: text, font: 'heavyBlock' }, chestLogoSize: 0.073, chestLogoAt: [0.108, 0.147] });
    return {
      id: 'DET', city: 'Detroit', name: 'Lions', conf: 'NFC', div: 'North',
      colors: [HB, SIL, BK], font: 'lions',
      helmets: [
        { id: 'silver', nameplate: { bg: W, fg: HB, text: 'LIONS', img: `DET_word@${HB}`, rear: { bg: W, fg: HB, text: 'DETROIT' } }, name: 'Silver', tag: 'Primary', shell: '#BCC2C6', finish: 'metallic', mask: HB, stripe: sym([HB, 0.25], [W, 0.45], [HB, 2.1], [W, 0.55]), logo: { img: 'DET', faces: 'right', size: 0.15, at: [0.46, 0.22] } },
        // black lion and split black stripe, both edged in silver
        { id: 'blue', nameplate: { bg: W, fg: BK, text: 'DETROIT', rear: { bg: W, fg: BK, text: 'LIONS', img: `DET_word@${BK}` } }, name: 'Honolulu Blue', tag: 'Alternate', shell: HB, finish: 'satin', mask: BK, stripe: sym([BK, 0.25], [SIL, 0.35], [BK, 2.1], [SIL, 0.5]), logo: { img: 'DET@#0076B6>#0D0D0D,#FFFFFF>#B0B7BC', faces: 'right', size: 0.15, at: [0.46, 0.22] } },
        { id: 'throwback', nameplate: { bg: W, fg: HB, text: ' ', rear: { bg: W, fg: HB, text: ' ' } }, name: 'Throwback Silver', tag: 'Throwback', shell: '#BCC2C6', finish: 'metallic', mask: '#C4C8CB', stripe: null, logo: { t: 'none' } },
      ],
      jerseys: [
        { id: 'blue', name: 'Honolulu Blue', tag: 'Home', base: HB, numMaxW: 0.32, numBackMaxW: 0.35, num: [W, SIL], numO: [0.025, 0], numStyle: 'twill', tv: 'shoulder', plateOutline: [], plateBar: true, swoosh: W,
          neckTag: { s: 'ONE PRIDE', c: SIL, at: 'inside' }, sleeve: { stripes: pair('#CBCFD3', W, 2.7, 0.4, null), from: 1.8 }, ...memorial(HB) },
        { id: 'white', name: 'White', tag: 'Road', base: W, numMaxW: 0.32, numBackMaxW: 0.35, numGap: 0.1, wordPos: 0.63, num: [HB, SIL], numO: [0.025, 0], numStyle: 'twill', tv: 'shoulder', plateOutline: [], swoosh: HB, word: { img: 'DET_city26', w: 0.175, style: 'embroidered' },
          neckTag: { s: '313', c: HB, at: 'inside' }, sleeve: { stripes: pair(HB, W, 2.7, 0.4, HB), from: 1.8 }, ...memorial(HB) },
        { id: 'black', name: 'Black', tag: 'Alternate', base: BK, numMaxW: 0.32, numBackMaxW: 0.35, numGap: 0.075, wordPos: 0.66, num: [HB, SIL], numO: [0.03, 0], numStyle: 'twill', tv: 'shoulder', plateColor: '#E4E7EA', plateOutline: [], swoosh: '#E4E7EA', word: { img: 'DET_word@#0076B6', h: 0.03 },
          neckTag: { s: 'MOTOR CITY', c: HB, at: 'inside' }, sleeve: { stripes: pair(HB, LSIL, 2.7, 0.4, HB), from: 1.8 } },
        { id: 'throwback', name: 'Throwback', tag: 'Throwback', base: HB, num: [SIL], numStyle: 'twill', font: 'chiefs' },
        // carbon-weave slash down the front of each shoulder with a blue wedge outside it, thin blue neck edge
        { id: 'concrete', name: 'Concrete Rivalries', tag: 'Rivalries · New', debut: '2026-11-01', base: CON, numMaxW: 0.32, numBackMaxW: 0.35, numGap: 0.1, wordPos: 0.6, num: ['#202225', HB], numO: [0.042, 0], font: 'lionsItalic', numPattern: { t: 'weave', c: '#3E4248' }, tv: null, plateColor: '#202225', plateOutline: [], swoosh: HB, collar: { bands: [[HB, 0.85]], rib: false, lining: HB }, word: { img: 'DET_city26', w: 0.175, style: 'embroidered' },
          neckTag: { s: 'DEFEND THE DEN', c: '#C9CDD0', at: 'inside' },
          panels: { back: 6.5, shapes: [[HB, [[29, 16], [23.4, 8], [22.6, 3.6], [16.6, 2.2], [24, 16]]], ['#1F2125', [[25.7, 16], [15.1, -0.4], [10.4, -3.4], [11.4, -0.4], [22.3, 16]], { c: '#4A4F55', cell: 0.28 }]] } },
      ],
      pants: [
        { id: 'blue', name: 'Honolulu Blue', base: HB, swoosh: W },
        { id: 'white', name: 'White', base: W, swoosh: HB },
        { id: 'black', name: 'Black', base: BK, swoosh: '#E4E7EA' },
        { id: 'silver', name: 'Silver', tag: 'New 2026', base: '#C6CAD0', stripe: fwd(sym([HB, 0.3], [W, 0.5], [HB, 3.1], [W, 0.6])), swoosh: HB },
        { id: 'throwback', name: 'Plain Silver', tag: 'Throwback', base: '#C9CCCE', stripe: null, swoosh: HB },
        // carbon stripe starts below the hip and widens to the knee, with a blue wedge in front of it over the last third
        { id: 'concrete', name: 'Concrete', tag: 'Rivalries', debut: '2026-11-01', base: '#D6D8D8', pieces: [{ stripe: [['#26292D', 4.6, { t: 'weave', c: '#44484E', cell: 0.28 }]], at: 1.5, start: 0.8, stop: 0, taper: [0.2, 1], cut: [1, 0] },
            { stripe: [[HB, 3.6]], at: 3.2, edge: 'back', start: 0.36, stop: 0, taper: [0, 1] }], swoosh: HB },
      ],
      socks: [
        { id: 'blue', name: 'Blue', base: HB },
        { id: 'white', name: 'White', base: W },
        { id: 'black', name: 'Black', base: BK },
      ],
      looks: [
        { name: 'Home', h: 'silver', j: 'blue', p: 'blue', s: 'blue', status: 'worn', note: 'Sep 13, Nov 8, Dec 13' },
        { name: 'Home Silver Pants', h: 'silver', j: 'blue', p: 'silver', s: 'blue', status: 'worn', note: 'Sep 27, Nov 15 in Munich, Thanksgiving vs CHI' },
        { name: 'Road', h: 'silver', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Sep 17, Oct 4, Dec 6' },
        { name: 'Road Silver Pants', h: 'silver', j: 'white', p: 'silver', s: 'white', status: 'worn', note: 'Oct 11, Dec 20 at MIN' },
        { name: 'All Black', h: 'blue', j: 'black', p: 'black', s: 'black', status: 'worn', note: 'Oct 25 vs GB, Nov 22 vs TB' },
        { name: 'Throwback', h: 'throwback', j: 'throwback', p: 'throwback', s: 'blue', status: 'worn', note: 'Past Thanksgivings; not worn in 2026' },
        { name: 'Concrete Rivalries', h: 'blue', j: 'concrete', p: 'concrete', s: 'black', debut: '2026-11-01', note: 'Nov 1 vs MIN' },
      ],
    };
  })(),

  (() => {
    // pants stripes sit on the side seam, which is ~1.5 cm behind the front-view silhouette: nudge them forward
    const fwd = (s) => s && [[null, 3], ...s];
    const G = '#203731', GOLD = '#FFB612', DS = '#2B4139', ALB = '#EFE6CC', NAVY = '#101F3E', RUST = '#8C592B', OG = '#DA9732';
    // two wide sleeve bands and a narrower one between them, with a hairline of the jersey colour between them
    const bands = (a, b, w = 3, gap = 0.3, m = 1.8) => ({ stripes: [[a, w], [null, gap], [b, m], [null, gap], [a, w]], from: 2.4 });
    return {
      id: 'GB', city: 'Green Bay', name: 'Packers', conf: 'NFC', div: 'North',
      colors: [G, GOLD, W], font: 'packers',
      helmets: [
        { id: 'gold', nameplate: { bg: W, fg: G, text: 'PACKERS', img: `GB_word@${G}`, rear: { bg: W, fg: G, text: 'PACKERS', img: `GB_word@${G}` } }, name: 'Gold', tag: 'Primary', shell: GOLD, finish: 'gloss', mask: G, stripe: sym([G, 1.6], [W, 2]), logo: { img: 'GB', size: 0.115, at: [0.46, 0.22] } },
        // leather-look shell with lighter stitched strips over the crown
        { id: 'leather', nameplate: { bg: W, fg: '#18191B', text: 'PACKERS', img: 'GB_word@#18191B', rear: { bg: W, fg: '#18191B', text: 'PACKERS', img: 'GB_word@#18191B' } }, name: '1923 Leather', tag: 'Throwback · New', debut: '2026-12-13', shell: '#4C332C', finish: 'satin', mask: '#141A2A', stripe: null, pattern: { t: 'leather', c: '#5E3A24' }, logo: { t: 'none' } },
        // cream shell; green G outlined in gold; green / gold / green stripe with a small monogram at the back
        { id: 'alabaster', nameplate: { bg: W, fg: DS, text: 'PACKERS', img: `GB_word@${DS}`, rear: { bg: W, fg: DS, text: 'PACKERS', img: `GB_word@${DS}` } }, name: 'Alabaster', tag: 'Rivalries · New', debut: '2026-10-11', shell: ALB, finish: 'matte', mask: '#1F3730', stripe: sym(['#1F3730', 1.6], [GOLD, 1.6]), logo: { img: 'GB@#FFFFFF>#EFE6CC,#203731>#1F3730', size: 0.115, at: [0.46, 0.22] } },
      ],
      jerseys: [
        { id: 'green', name: 'Green', tag: 'Home', base: G, num: [W], numStyle: 'twill', tv: 'shoulder', swoosh: W, collar: { type: 'knit', yoke: 4.4, bands: [[GOLD, 0.78], [G, 0.28], [W, 0.88], [G, 0.28], [GOLD, 0.78]] }, sleeve: bands(GOLD, W) },
        { id: 'white', name: 'White', tag: 'Road', base: W, num: [G], numStyle: 'twill', tv: 'shoulder', swoosh: G, collar: { type: 'knit', yoke: 4.4, bands: [[G, 0.78], [W, 0.28], [GOLD, 0.88], [W, 0.28], [G, 0.78]] }, sleeve: bands(G, GOLD) },
        { id: 'y1923', name: '1923', tag: 'Throwback · New', debut: '2026-12-13', base: NAVY, num: [OG], numStyle: 'twill', font: 'packers23', swoosh: OG, sleeve: { stripes: rep(OG, 1.15, 1.75, 3), from: 3.6 } },
        // gold flared-serif name, cream engraved numbers, GB monogram on the left chest
        { id: 'riv', name: 'Stock Certificate', tag: 'Rivalries · New', debut: '2026-10-11', base: DS, num: [ALB, GOLD], numO: [0.035, 0], numStyle: 'twill', font: 'packersRiv', numPattern: { t: 'engrave', c: '#E3BE62' }, tv: 'shoulder', plateFont: 'packersRivPlate', plateColor: GOLD, plateOutline: [], swoosh: GOLD,
          neckTag: { s: 'Making history since 1919', c: GOLD, at: 'inside' },
          collar: { c: ALB, bands: [[ALB, 1.15], [DS, 0.33], [GOLD, 0.8], [DS, 0.33]], lining: DS }, chestLogo: `GB_mono@#F2C744>${GOLD}/#14291F:0.03`, chestLogoSize: 0.083, chestLogoAt: [0.11, 0.13], // sawtooth edges either side of the engraved gold band
          sleeve: { stripes: [[ALB, 3, { t: 'teeth', c: DS, side: 1 }], [DS, 0.3], [GOLD, 1.9, { t: 'diamonds', c: '#C98A1A' }], [DS, 0.3], [ALB, 3, { t: 'teeth', c: DS }]], from: 2.2 } },
      ],
      pants: [
        { id: 'gold', name: 'Gold', base: GOLD, stripe: fwd(sym([G, 2.8], [W, 2.6])), swoosh: G },
        { id: 'rust', name: '1923 Brown', tag: 'Throwback', debut: '2026-12-13', base: RUST, stripe: null, swoosh: NAVY },
        { id: 'alabaster', name: 'Alabaster', tag: 'Rivalries', debut: '2026-10-11', base: ALB, stripe: fwd([[DS, 2.8], [GOLD, 2.1, { t: 'diamonds', c: '#C98A1A' }], [DS, 2.8]]), swoosh: DS },
      ],
      socks: [
        { id: 'green', name: 'Green', base: G },
        { id: 'white', name: 'White', base: W },
        { id: 'navy', name: '1923 Navy', base: NAVY },
        { id: 'ds', name: 'Rivalries Green', base: DS },
      ],
      looks: [
        { name: 'Home', h: 'gold', j: 'green', p: 'gold', s: 'green', status: 'worn' },
        { name: 'Road', h: 'gold', j: 'white', p: 'gold', s: 'white', status: 'worn' },
        { name: 'Stock Certificate', h: 'alabaster', j: 'riv', p: 'alabaster', s: 'ds', debut: '2026-10-11', note: 'Rivalries, Oct 11 vs CHI' },
        { name: '1923 Throwback', h: 'leather', j: 'y1923', p: 'rust', s: 'navy', debut: '2026-12-13', note: 'Dec 13 vs BUF, hand-painted leather-look helmet' },
      ],
    };
  })(),

  (() => {
    // pants stripes sit on the side seam, which is ~1.5 cm behind the front-view silhouette: nudge them forward
    const fwd = (s) => s && [[null, 3], ...s];
    const P = '#4F2683', GOLD = '#FFC62F', DP = '#2F2050', DKP = '#2A1552', TP = '#42217A', GR = '#C4C8CB', CR = '#F1EBD8', BR = '#A6854A';
    const rail2 = [[BR, 0.35], [CR, 0.65], [BR, 0.35]];
    const rail = [[BR, 0.45], [CR, 0.75], [BR, 0.45]];
    return {
      id: 'MIN', city: 'Minnesota', name: 'Vikings', conf: 'NFC', div: 'North',
      colors: [P, GOLD, W], font: 'vikings',
      helmets: [
        { id: 'purple', nameplate: { bg: W, fg: P, text: 'VIKINGS', img: `MIN_word@${P}`, rear: { bg: W, fg: P, text: 'VIKINGS', img: `MIN_word@${P}` } }, name: 'Purple', tag: 'Primary', shell: P, finish: 'matte', mask: K, stripe: null, logo: { img: 'MIN_horn' } },
        { id: 'winter', nameplate: { bg: W, fg: '#A9AEB2', text: ' ', rear: { bg: W, fg: '#A9AEB2', text: ' ' } }, name: 'Winter Warrior', tag: 'Alternate', shell: W, finish: 'gloss', mask: '#C0C4C8', stripe: [[GR, 1.8]], logo: { img: `MIN_horn@#0E0E10>${P},#FFC62F>#C0C4C8` } },
        { id: 'classic', nameplate: { bg: W, fg: TP, text: ' ', rear: { bg: W, fg: TP, text: ' ' } }, name: 'Purple People Eater', tag: 'Throwback', shell: TP, finish: 'matte', mask: '#C0C4C8', stripe: null, logo: { img: 'MIN_horn_classic' } },
        // knotwork stripe between cream rails edged in bronze, closing to a point; SKOL in Younger Futhark runes on the bumper
        { id: 'riv', nameplate: { bg: W, fg: '#18191B', text: 'SKOL', img: 'MIN_runes', rear: { bg: W, fg: '#18191B', text: 'VIKINGS', font: 'condensed' } }, name: 'Rivalries', tag: 'New 2026', debut: '2026-12-20', shell: DP, finish: 'satin', mask: BR, stripe: [...rail2, [DP, 2.3, { t: 'knot', c: BR }], ...rail2], stripeSpan: [0.1, 0.668], stripeTip: 3, logo: { img: 'MIN_horn_riv' } },
      ],
      jerseys: [
        // the upper sleeve band swells behind the arm into a horn-shaped wedge
        { id: 'purple', name: 'Purple', tag: 'Home', base: P, numGap: 0.086, wordPos: 0.56, numMaxW: 0.32, numBackMaxW: 0.35, num: [W], numStyle: 'twill', tv: 'shoulder', word: { img: 'MIN_word@#FFC62F', h: 0.038 }, plateArch: 0.1, plateOutline: [], plateBar: true, swoosh: W,
          sleeve: { stripes: [[GOLD, 2.4]], from: 2.6, wedge: [W, 5.35, 2.5] } },
        { id: 'white', name: 'White', tag: 'Road', base: W, numGap: 0.086, wordPos: 0.56, numMaxW: 0.32, numBackMaxW: 0.35, num: [P], numStyle: 'twill', tv: 'shoulder', word: { img: 'MIN_word@#4F2683', h: 0.038 }, plateArch: 0.1, plateBar: true, swoosh: P,
          sleeve: { stripes: [[GOLD, 2.4]], from: 2.6, wedge: [P, 5.35, 2.5] } },
        { id: 'winter', name: 'Winter Warrior', tag: 'Alternate', base: W, numGap: 0.086, wordPos: 0.56, numMaxW: 0.32, numBackMaxW: 0.35, num: [P, '#C0C4C8'], numO: [0.02, 0], numShadow: { color: '#B9BEC3', dx: 0.04, dy: 0.04 }, numStyle: 'pressed', word: { s: 'VIKINGS', c: '#A9AEB2', font: 'condensed', h: 0.0265, tracking: 0.05, style: 'embroidered' }, plateOutline: [], swoosh: P,
          neckTag: { s: 'SKOL VIKINGS', c: GR, at: 'inside' }, sleeve: { stripes: [[GR, 1.7], [P, 0.7]], from: 2.6, wedge: [GR, 5, 2.2] } },
        { id: 'classic', name: 'Purple People Eater', tag: 'Throwback', base: TP, num: [W, GOLD], numO: [0.035, 0], numStyle: 'twill', font: 'vikingsClassic', tv: 'shoulder', plateColor: W, plateOutline: [], swoosh: W,
          // thin / wide / thin white bands, each edged in gold
          sleeve: { stripes: [[GOLD, 0.4], [W, 0.9], [GOLD, 0.4], [null, 0.8], [GOLD, 0.4], [W, 2.9], [GOLD, 0.4], [null, 0.8], [GOLD, 0.4], [W, 0.9], [GOLD, 0.4]], from: 1.6 } },
        { id: 'riv', name: 'Rivalries Deep Purple', tag: 'Rivalries · New', debut: '2026-12-20', base: DP, font: 'vikingsRiv', numGap: 0.081, wordPos: 0.6, num: ['#F6F2E8', BR], numO: [0.032, 0], numPattern: { t: 'bevel', c: '#E4DDCA' }, numStyle: 'twill', word: { img: 'MIN_word_riv', w: 0.09 }, plateColor: CR, plateOutline: [], plateBar: true, swoosh: CR,
          // bronze braid between cream rails that cross over on the outside of the arm
          sleeve: { knot: { c: BR, rail, h: 4.6, from: 2.2 } } },
      ],
      pants: [
        { id: 'white', name: 'White', base: W, stripe: fwd([[P, 3.2], [GOLD, 1.3], [P, 0.8]]), swoosh: P },
        { id: 'purple', name: 'Purple', base: P, stripe: fwd([[W, 3.2], [DKP, 0.8], [GOLD, 1.5], [DKP, 0.8]]), swoosh: W },
        { id: 'winter', name: 'Winter White', base: W, stripe: fwd([[GR, 3.2], [P, 1.3], [GR, 0.8]]), swoosh: P },
        { id: 'classic', name: 'Throwback White', tag: 'Throwback', base: W, stripe: fwd(sym([TP, 1.4], [GOLD, 3])), swoosh: TP },
        // the stripe closes in a rounded end just above the knee
        { id: 'riv', name: 'Rivalries Purple', debut: '2026-12-20', base: DP, stripe: fwd([...rail2, [DP, 2.6, { t: 'knot', c: BR }], ...rail2]), stripeStop: 0.1, swoosh: CR },
      ],
      socks: [
        { id: 'purple', name: 'Purple', base: P },
        { id: 'white', name: 'White', base: W },
        { id: 'deep', name: 'Throwback Purple', base: TP },
        { id: 'riv', name: 'Rivalries Purple', tag: 'New 2026', debut: '2026-12-20', base: DP },
      ],
      looks: [
        { name: 'Home', h: 'purple', j: 'purple', p: 'white', s: 'white', status: 'worn', note: 'Sep 27 at TB, Oct 4 vs MIA, Dec 6 vs CAR' },
        { name: 'Home Purple Socks', h: 'purple', j: 'purple', p: 'white', s: 'purple', status: 'worn', note: 'Oct 25, Nov 9' },
        { name: 'Home All Purple', h: 'purple', j: 'purple', p: 'purple', s: 'purple', status: 'worn', note: 'Nov 1 at DET, Nov 29 vs ATL' },
        { name: 'Road', h: 'purple', j: 'white', p: 'purple', s: 'white', status: 'worn', note: 'Sep 20, Oct 11, Nov 15, Dec 10' },
        { name: 'Road All White', h: 'purple', j: 'white', p: 'white', s: 'purple', status: 'worn', note: 'Nov 22 vs SF in Mexico City' },
        { name: 'Winter Warrior', h: 'winter', j: 'winter', p: 'winter', s: 'white', status: 'worn', note: 'Scheduled again Dec 26 vs WAS' },
        { name: 'Purple People Eater', h: 'classic', j: 'classic', p: 'classic', s: 'deep', status: 'worn', note: 'Opener vs GB, Sep 13' },
        { name: 'Rivalries', h: 'riv', j: 'riv', p: 'riv', s: 'riv', debut: '2026-12-20', note: 'Dec 20 vs DET' },
      ],
    };
  })(),

  // ───────────────────────────── NFC SOUTH ─────────────────────────────
  (() => {
    const R = '#A81526', BK = '#0B0B0C', SIL = '#A5ACAF';
    // 2026 stripe: silver | white | black | red | black | white | silver (red + black from the 1966 original, silver added)
    // (proportions from the club's macro photo of the stripe, uniforms.atlantafalcons.com)
    const stripe26 = [[SIL, 0.85], [W, 0.7], [BK, 1.4], [R, 1.4], [BK, 1.4], [W, 0.7], [SIL, 0.85]];
    // throwback red (helmet shell, number edges): a brighter, warmer red than the 2026 jersey cloth in the Dec 6 game photos
    const TR = '#BE1220', TG = '#C9B074';
    return {
      id: 'ATL', city: 'Atlanta', name: 'Falcons', conf: 'NFC', div: 'South',
      colors: [R, BK, SIL], font: 'falcons',
      helmets: [
        // low-gloss black shell, plain silver facemask (replaces the satin black / brushed nickel of 2020-25)
        { id: 'black', nameplate: { bg: W, fg: '#000000', text: 'ATL', rear: { bg: W, fg: '#000000', text: 'FALCONS', img: 'ATL_word_name@#000000' } }, name: 'Black', tag: 'Primary', shell: BK, finish: 'matte', mask: SIL, stripe: null, logo: { img: 'ATL', faces: 'right', size: 0.15, at: [0.46, 0.22] } },
        // 1966 throwback: red shell, black centre stripe flanked by white then old gold, silver mask, blank white bumpers
        { id: 'red', nameplate: { bg: W, fg: '#000000', text: ' ', rear: { bg: W, fg: '#000000', text: ' ' } }, name: '1966 Red', tag: 'Throwback', shell: TR, finish: 'gloss', mask: SIL, stripe: sym([TG, 0.8], [W, 1.3], [BK, 2.6]), logo: { img: 'ATL_tb', faces: 'left', size: 0.11, at: [0.46, 0.24] } },
      ],
      jerseys: [
        { id: 'red', name: 'Red', tag: 'Home · New 2026', base: R, numGap: 0.07, wordPos: 0.7, num: [W, BK], numO: [0.03, 0], tv: 'shoulder',
          numStyle: 'twill', word: { img: 'ATL_word_name@#FFFFFF', w: 0.125 },
          neckTag: { s: 'DIRTY BIRDS', c: W, font: 'squareBlock', at: 'inside' }, sleeveLogo: 'ATL', sleeveLogoFaces: 'right', sleeveLogoAt: 6, swoosh: W,
          plateFont: 'falconsPlate', plateTracking: 0.04 },
        { id: 'white', name: 'White', tag: 'Road · New 2026', base: W, numGap: 0.07, wordPos: 0.7, num: [R, BK], numO: [0.03, 0], tv: 'shoulder',
          numStyle: 'twill', word: { img: 'ATL_word_city@#0B0B0C', w: 0.125 },
          neckTag: { s: 'DIRTY BIRDS', c: R, font: 'squareBlock', at: 'inside' }, sleeveLogo: 'ATL', sleeveLogoFaces: 'right', sleeveLogoAt: 6, swoosh: R,
          plateFont: 'falconsPlate', plateTracking: 0.04 },
        { id: 'y1966', name: '1966 Black', tag: 'Throwback', base: BK, numGap: 0.034, num: [W, TR], numO: [0.028, 0], font: 'falcons66', numStyle: 'twill', tv: 'shoulder', plateOutline: [TR], sleeveLogo: 'ATL_tb', sleeveLogoFaces: 'left', sleeveLogoAt: 6.2, sleeveLogoSize: 0.08, swoosh: W },
      ].map(trueWidth),
      pants: [
        { id: 'white', name: 'White', tag: 'New 2026', base: W, stripe: stripe26, swoosh: R },
        { id: 'black', name: 'Black', tag: 'New 2026', base: BK, stripe: stripe26, swoosh: W },
        { id: 'tb', name: '1966 White', tag: 'Throwback', base: W, stripe: sym([BK, 1], [TR, 3.1]), swoosh: BK },
      ],
      socks: [
        { id: 'red', name: 'Red', base: R },
        { id: 'white', name: 'White', base: W },
        { id: 'black', name: 'Black', base: BK },
        // 1966 throwback socks as worn Oct 25 and Dec 6: black, with a white / black / red band just above the ankle over a white foot
        { id: 'tb', name: 'Throwback', base: BK, stripes: [[W, 1.3], [BK, 0.9], [TR, 3]], stripesFrom: 31, lower: [W, 36.2] },
      ],
      looks: [
        { name: 'Home', h: 'black', j: 'red', p: 'white', s: 'red', status: 'worn', sAlt: ['white', 'black'], note: 'Sep 20 vs CAR, Oct 5 at NO, Nov 1 at TB; white socks Oct 18 vs CHI, black socks Nov 8 vs CIN in Madrid' },
        { name: 'Red Over Black', h: 'black', j: 'red', p: 'black', s: 'red', status: 'worn', sAlt: ['black'], note: 'Nov 15 vs KC; black socks Oct 11 vs BAL' },
        { name: 'Road', h: 'black', j: 'white', p: 'black', s: 'white', status: 'worn', sAlt: ['black'], note: 'Sep 24 at GB, Dec 13 at CLE; black socks Dec 20 at WAS' },
        { name: 'Road (White Pants)', h: 'black', j: 'white', p: 'white', s: 'white', status: 'worn', sAlt: ['black'], note: 'Sep 13 at PIT; black socks Nov 29 at MIN' },
        { name: '1966 Throwback', h: 'red', j: 'y1966', p: 'tb', s: 'tb', status: 'worn', note: 'Oct 25 vs SF, Dec 6 vs DET' },
      ],
    };
  })(),

  (() => {
    // INK: the jersey and pants black, neutral in photos (the helmet and trim keep the brand's blue-black)
    const BLUE = '#0085CA', BK = '#101820', INK = '#111113', SIL = '#B4B6B7';
    const logo = { img: 'CAR', faces: 'right', size: 0.15, at: [0.36, 0.2] };
    // helmet: a pair of stripes either side of a shell-coloured gap (Dec 13 and Dec 20 2026 game photos);
    // on the real shell they flare apart into points on the back vents
    const pair = (...s) => [...s, [null, 1.6], ...[...s].reverse()];
    // band along the armhole: widest on the shoulder, narrowing to the underarm front and back
    const loop = (c, edge) => ({ seam: { bands: [[edge, 0.9], [c, 3.3], [edge, 1.1]], taper: [[0, 1], [60, 0.85], [120, 0.45], [170, 0.12]] }, tvAt: [-0.073, 0.02], tvH: 0.044 });
    // pants stripe: wide at the hip, narrowing to about half at the knee, thin edges
    const side = (c, edge) => ({ stripe: sym([edge, 0.8], [c, 6.2]), stripeTaper: [1.1, 0.55] });
    return {
      id: 'CAR', city: 'Carolina', name: 'Panthers', conf: 'NFC', div: 'South',
      colors: [BLUE, BK, SIL], font: 'panthers',
      helmets: [
        // metallic silver flake shell; two black stripes with process-blue edges, black mask
        { id: 'silver', nameplate: { bg: W, fg: '#0085CA', text: 'CAROLINA', img: 'CAR_word_city@#0085CA', rear: { bg: W, fg: '#0085CA', text: 'PANTHERS', img: 'CAR_word_name@#0085CA' } }, name: 'Silver', tag: 'Primary', shell: '#C4C6C8', finish: 'metallic', mask: BK, stripe: pair([BLUE, 0.25], [BK, 1.6], [BLUE, 0.25]), stripeGap: [[0.72, 1], [0.12, 2.2]], stripeWidth: [[0.72, 1], [0.35, 1], [0.12, 0]], logo },
        // satin black shell, two plain process-blue stripes
        { id: 'black', nameplate: { bg: W, fg: '#0085CA', text: 'CAROLINA', img: 'CAR_word_city@#0085CA', rear: { bg: W, fg: '#0085CA', text: 'PANTHERS', img: 'CAR_word_name@#0085CA' } }, name: 'Black', tag: 'Alternate', shell: BK, finish: 'matte', mask: BK, stripe: pair([BLUE, 1.9]), stripeGap: [[0.72, 1], [0.12, 2.2]], stripeWidth: [[0.72, 1], [0.35, 1], [0.12, 0]], logo: { ...logo, img: 'CAR@#000000>none' } },
      ],
      jerseys: [
        { id: 'black', name: 'Black', tag: 'Home', base: INK, numGap: 0.038, num: [W, BLUE], numO: [0.024, 0], numStyle: 'twill', tv: 'shoulder', collar: BLUE, neckTag: { s: 'KEEP POUNDING', c: INK, at: 'inside' }, plateBar: true, plateOutline: [BLUE], sleeveLogo: 'CAR@#000000>none', sleeveLogoFaces: 'right', sleeveLogoSize: 0.112, sleeveLogoAt: 6.3, swoosh: W,
          ...loop(BLUE, SIL), sleeve: { cap: INK } },
        { id: 'white', name: 'White', tag: 'Road', base: W, num: [INK, BLUE], numGap: 0.038, numO: [0.024, 0], numStyle: 'twill', tv: 'shoulder', collar: INK, neckTag: { s: 'KEEP POUNDING', c: BLUE, at: 'inside' }, plateBar: true, plateOutline: [BLUE], sleeveLogo: 'CAR', sleeveLogoFaces: 'right', sleeveLogoSize: 0.112, sleeveLogoAt: 6.3, swoosh: INK,
          ...loop(BLUE, INK) },
        { id: 'blue', name: 'Process Blue', tag: 'Alternate', base: BLUE, numGap: 0.038, num: [W, INK], numO: [0.024, 0], numStyle: 'twill', tv: 'shoulder', collar: INK, neckTag: { s: 'KEEP POUNDING', c: BLUE, at: 'inside' }, plateBar: true, plateOutline: [INK], sleeveLogo: 'CAR', sleeveLogoFaces: 'right', sleeveLogoSize: 0.112, sleeveLogoAt: 6.3, swoosh: W,
          ...loop(INK, SIL) },
      ].map(trueWidth),
      pants: [
        { id: 'white', name: 'White', base: W, ...side(BLUE, INK), swoosh: INK },
        // light grey stretch cloth, not a metallic knit
        { id: 'silver', name: 'Silver', base: '#CDCFD0', finish: 'cloth', ...side(BLUE, INK), swoosh: INK },
        { id: 'blue', name: 'Process Blue', base: BLUE, ...side(INK, SIL), swoosh: W },
        { id: 'black', name: 'Black', base: INK, ...side(BLUE, SIL), swoosh: W },
      ],
      socks: [
        { id: 'black', name: 'Black', base: INK },
        { id: 'white', name: 'White', base: W },
        { id: 'blue', name: 'Process Blue', base: BLUE },
      ],
      looks: [
        { name: 'Home', h: 'silver', j: 'black', p: 'silver', s: 'black', status: 'worn', note: 'Nov 22 vs BAL, Dec 20 vs CIN' },
        { name: 'Road', h: 'silver', j: 'white', p: 'white', s: 'black', status: 'worn', sAlt: ['white', 'blue'], note: 'Sep 20 at ATL; blue socks Oct 29 at GB, white socks Nov 15 at NO' },
        { name: 'White Over Black', h: 'silver', j: 'white', p: 'black', s: 'black', status: 'worn', note: 'Oct 18 at PHI, Dec 6 at MIN' },
        { name: 'White Over Blue', h: 'silver', j: 'white', p: 'blue', s: 'white', status: 'worn', note: 'Sep 27 at CLE' },
        { name: 'All White (Black Helmet)', h: 'black', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Nov 30 at TB' },
        { name: 'All Black', h: 'black', j: 'black', p: 'black', s: 'black', status: 'worn', note: 'Oct 4 vs DET' },
        { name: 'Black (Silver Helmet)', h: 'silver', j: 'black', p: 'black', s: 'black', status: 'worn', note: 'Nov 8 vs DEN' },
        { name: 'Blue Over Black', h: 'black', j: 'blue', p: 'black', s: 'black', status: 'worn', note: 'Sep 13 vs CHI, Oct 25 vs TB' },
        { name: 'All Process Blue', h: 'black', j: 'blue', p: 'blue', s: 'black', status: 'worn', note: 'Dec 13 vs NO' },
      ],
    };
  })(),

  (() => {
    // GOLD: helmet and trim; CLOTH: the paler gold of the jersey, pants and number cloth; RG: the deep Color Rush gold
    const GOLD = '#D3BC8D', CLOTH = '#E3D5B2', BK = '#101820', RG = '#B5892B';
    const fleurBlack = 'NO@#101820';
    // on white and gold cloth: black petals inside the white keyline and the black outer edge
    const fleurInk = 'NO@#D3BC8D>#101820';
    // names are straight, tightly condensed heavy letters with a thin edge in the number's outline colour (RATTLER, OLAVE, RUMPH II, Dec 2026)
    const saintsPlate = { plateFont: 'saintsPlate', plateBar: true };
    // 60th season patch, worn on the left chest of every jersey in 2026
    const sixty = { chestPatches: [{ img: 'NO_60', at: [0.108, 0.142], size: 0.049 }] };
    const bumper = { bg: W, fg: '#101820', text: 'SAINTS', img: 'NO_word@#101820', rear: { bg: W, fg: '#101820', text: 'NEW ORLEANS' } };
    return {
      id: 'NO', city: 'New Orleans', name: 'Saints', conf: 'NFC', div: 'South',
      colors: [GOLD, BK, W], font: 'saints',
      helmets: [
        // metallic old gold, black fleur-de-lis with a white keyline; white centre stripe between two black ones
        { id: 'gold', nameplate: bumper, name: 'Old Gold', tag: 'Primary', shell: '#C4B189', finish: 'metallic', mask: BK, stripe: sym([BK, 1.5], [W, 1.9]), logo: { img: 'NO@#D3BC8D>#101820', size: 0.11, at: [0.5, 0.2] } },
        // gloss black shell with a band of gold dots over the crown, gold fleur edged in white
        { id: 'black', nameplate: bumper, name: 'Black', tag: 'Alternate', shell: BK, finish: 'gloss', mask: BK, stripe: null, pattern: { t: 'halftone', c: GOLD, along: true }, logo: { img: 'NO', size: 0.11, at: [0.5, 0.2] } },
        // Color Rush white shell: gold facemask, broad gold centre stripe set off from its black edges by white
        { id: 'white', nameplate: bumper, name: 'White', tag: 'Color Rush', shell: W, finish: 'gloss', mask: '#A9843A', stripe: sym([BK, 0.9], [null, 0.35], ['#C9AC68', 3.3]), logo: { img: 'NO', size: 0.11, at: [0.5, 0.2] } },
      ],
      jerseys: [
        { id: 'black', name: 'Black', tag: 'Home', base: BK, num: [CLOTH, W], numGap: 0.04, numO: [0.022, 0], numStyle: 'twill', tv: 'shoulder', collar: CLOTH, ...saintsPlate, ...sixty, plateOutline: [W], sleeveLogo: 'NO', sleeveLogoSize: 0.053, sleeveLogoAt: 6.6, swoosh: W },
        { id: 'white', name: 'White', tag: 'Road', base: W, num: [BK, GOLD], numGap: 0.046, numO: [0.028, 0], numStyle: 'twill', tv: 'shoulder', collar: BK, ...saintsPlate, ...sixty, plateOutline: [GOLD], sleeveLogo: fleurInk, sleeveLogoSize: 0.053, sleeveLogoAt: 6.6, swoosh: BK },
        { id: 'gold', name: 'Gold', tag: 'Alternate', base: CLOTH, numGap: 0.034, num: [BK, W], numO: [0.018, 0], numStyle: 'twill', tv: 'shoulder', collar: BK, ...saintsPlate, ...sixty, plateOutline: [W], sleeveLogo: fleurInk, sleeveLogoSize: 0.053, sleeveLogoAt: 6.6, swoosh: BK,
          sleeve: { stripes: [[BK, 1.2]], from: 0 } },
        // Color Rush: gold numbers edged in black, five broad black / gold bars under the swoosh, plain white collar
        { id: 'rush', name: 'Color Rush White', tag: 'Color Rush', base: W, num: [RG, BK], numGap: 0.05, numO: [0.045, 0], font: 'saintsRush', numStyle: 'twill', tv: 'shoulder', swoosh: BK, ...saintsPlate, ...sixty, plateColor: BK, plateOutline: [],
          sleeve: { stripes: [[BK, 1.8], [RG, 1.8], [BK, 1.8], [RG, 1.8], [BK, 1.8]], from: 1 } },
      ].map(trueWidth),
      pants: [
        { id: 'black', name: 'Black', base: BK, hipLogo: 'NO', swoosh: CLOTH },
        { id: 'gold', name: 'Old Gold', base: CLOTH, stripe: [[BK, 6.5]], hipLogo: 'NO', swoosh: BK },
        { id: 'plain', name: 'White', base: W, hipLogo: fleurInk, swoosh: BK },
        { id: 'white', name: 'Color Rush White', tag: 'Color Rush', base: W, stripe: [[BK, 2.2], [RG, 2.1], [BK, 2.2]], hipLogo: 'NO', swoosh: BK },
      ],
      socks: [
        { id: 'black', name: 'Black', base: BK },
        { id: 'white', name: 'White', base: W },
      ],
      looks: [
        { name: 'Home', h: 'gold', j: 'black', p: 'black', s: 'black', status: 'worn', note: 'Sep 20 at BAL, Sep 27 vs LV, Oct 11 vs MIN, Dec 6 vs GB' },
        { name: 'Black Over Gold', h: 'gold', j: 'black', p: 'gold', s: 'black', status: 'worn', note: 'Oct 25 vs PIT in Paris' },
        { name: 'Road', h: 'gold', j: 'white', p: 'gold', s: 'black', status: 'worn', note: 'Oct 5 vs ATL, Dec 20 at TB' },
        { name: 'White Over Black', h: 'gold', j: 'white', p: 'black', s: 'black', status: 'worn', note: 'Sep 13 at DET, Dec 13 at CAR' },
        { name: 'All White', h: 'gold', j: 'white', p: 'plain', s: 'white', status: 'worn', note: 'Nov 22 at CHI' },
        { name: 'All Gold', h: 'black', j: 'gold', p: 'gold', s: 'black', status: 'worn', note: 'Nov 8 vs CLE' },
        { name: 'All Black', h: 'black', j: 'black', p: 'black', s: 'black', status: 'worn', note: 'Nov 15 vs CAR' },
        { name: 'Color Rush', h: 'white', j: 'rush', p: 'white', s: 'white', status: 'worn', note: 'Oct 18 at NYG, Nov 29 at CIN; next Dec 27 vs ARI' },
      ],
    };
  })(),

  (() => {
    const R = '#BE1522', PEW = '#34302B', BK = '#0A0A08', OR = '#FF7900';
    // HOT: the reddish orange of the jersey hairlines and pants stripe (the brand orange is only on the logo)
    const HOT = '#F0601E';
    // Creamsicle throwback inks
    const TR = '#C8102E', TO = '#F8864A', TM = '#F0963A';
    // pants stripe: red with hairline orange edges between black bands
    const side = sym([BK, 1.5], [HOT, 0.45], [R, 2.5]);
    // chest wordmark: the red letter layer of the BUCCANEERS wordmark, tinted flat (the jersey lettering is one colour)
    const word = (c) => ({ img: `TB_word_name@${c}`, w: 0.125 });
    return {
      id: 'TB', city: 'Tampa Bay', name: 'Buccaneers', conf: 'NFC', div: 'South',
      colors: [R, PEW, OR], font: 'bucs',
      helmets: [
        { id: 'pewter', nameplate: { bg: W, fg: '#D50A0A', text: 'BUCS', rear: { bg: W, fg: '#D50A0A', text: 'BUCCANEERS', img: 'TB_word_name@#D50A0A' } }, name: 'Pewter', tag: 'Primary', shell: PEW, finish: 'metallic', mask: BK, stripe: null, logo: { img: 'TB', faces: 'right', size: 0.15, at: [0.46, 0.22] } },
        { id: 'creamsicle', nameplate: { bg: W, fg: TR, text: ' ', rear: { bg: W, fg: TR, text: 'BUCCANEERS', img: `TB_word_name@${TR}` } }, name: 'Creamsicle White', tag: 'Throwback', shell: W, finish: 'gloss', mask: TM, stripe: sym([TR, 1.3], [TM, 2.4]),
          logo: { img: 'TB_tb', faces: 'left', size: 0.14, at: [0.5, 0.28] } },
      ],
      jerseys: [
        // black piping at the neck edge, black sleeve cuffs, white numbers edged in orange then black
        { id: 'red', name: 'Red', tag: 'Home', base: R, num: [W, HOT, BK], numGap: 0.077, wordPos: 0.55, tvNum: [W, BK], numO: [0.02, 0.045], numStyle: 'twill', tv: 'shoulder', word: word(BK), sleeveLogo: 'TB_ship', sleeveLogoFaces: 'right', sleeveLogoAt: 6, sleeveLogoSize: 0.08, swooshUp: 0.6, swoosh: W,
          collar: { front: 'gusset', bands: [[BK, 1.1]], yoke: 'straight' }, sleeve: { stripes: [[BK, 2.4]], from: 0 } },
        { id: 'white', name: 'White', tag: 'Road', base: W, num: [R, HOT, BK], numGap: 0.077, wordPos: 0.55, tvNum: [R, BK], numO: [0.02, 0.045], numStyle: 'twill', tv: 'shoulder', plateColor: BK, word: word(BK), sleeveLogo: 'TB_ship', sleeveLogoFaces: 'right', sleeveLogoAt: 6, sleeveLogoSize: 0.08, swooshUp: 0.6, swoosh: R,
          collar: { front: 'gusset', bands: [[BK, 1.1]], yoke: 'straight' }, sleeve: { stripes: [[BK, 2.4]], from: 0 } },
        { id: 'pewter', name: 'Pewter', tag: 'Alternate', debut: '2026-12-20', base: PEW, numGap: 0.068, wordPos: 0.62, num: [W, R], numO: [0.03, 0], font: 'bucsPewter', numStyle: 'twill', tv: 'shoulder', word: word(R), sleeveLogo: 'TB_ship_red', sleeveLogoFaces: 'right', sleeveLogoAt: 6, sleeveLogoSize: 0.08, swooshUp: 0.6, swoosh: R,
          collar: { front: 'gusset', bands: [[R, 1.1]], yoke: 'straight' }, sleeve: { stripes: [[R, 2.4]], from: 0 } },
        { id: 'creamwhite', name: 'Creamsicle White', tag: 'Throwback', debut: '2026-12-06', base: W, numGap: 0.05, num: [TO, TR], numO: [0.022, 0], numStyle: 'twill', font: 'bucsCream', plateOutline: [TR], tv: 'sleeve', swoosh: TR,
          neckTag: { s: 'HEY! HEY! TAMPA BAY!', c: TO, font: 'slab', at: 'inside' }, sleeve: { stripes: sym([TR, 1.1], [TO, 2]), from: 0 } },
      ].map(trueWidth),
      pants: [
        { id: 'white', name: 'White', base: W, stripe: side, swoosh: R },
        { id: 'pewter', name: 'Pewter', base: PEW, stripe: side, swoosh: R },
        { id: 'pewteralt', name: 'Pewter (Red/White)', base: PEW, stripe: sym([R, 2.2], [W, 2.6]), stripeTaper: [1.1, 0.85], swoosh: R },
        { id: 'creamsicle', name: 'Creamsicle White', tag: 'Throwback', base: W, stripe: sym([TR, 1.1], [TO, 2.2]), swoosh: TR },
      ],
      socks: [
        { id: 'black', name: 'Black', base: BK },
        { id: 'pewter', name: 'Pewter', base: PEW },
        // one red / orange / red band just above the ankle
        { id: 'cream', name: 'Throwback', base: W, stripes: sym([TR, 0.9], [TO, 1.9]), stripesFrom: 31 },
      ],
      looks: [
        { name: 'Home', h: 'pewter', j: 'red', p: 'pewter', s: 'black', status: 'worn', note: 'Nov 30 vs CAR' },
        { name: 'Red Over White', h: 'pewter', j: 'red', p: 'white', s: 'black', status: 'worn', note: 'Oct 8 at DAL' },
        { name: 'Road', h: 'pewter', j: 'white', p: 'pewter', s: 'black', status: 'worn', note: 'Sep 13 at CIN, Sep 27 vs MIN, Oct 25 at CAR, Nov 1 vs ATL, Nov 8 at CHI, Dec 13 at BAL' },
        { name: 'All White', h: 'pewter', j: 'white', p: 'white', s: 'black', status: 'worn', note: 'Sep 20 vs CLE, Oct 4 vs GB, Oct 18 vs PIT, Nov 22 at DET' },
        { name: 'All Pewter', h: 'pewter', j: 'pewter', p: 'pewteralt', s: 'pewter', status: 'worn', note: 'Dec 20 vs NO' },
        { name: 'Creamsicle Road', h: 'creamsicle', j: 'creamwhite', p: 'creamsicle', s: 'cream', status: 'worn', note: 'Dec 6 vs LAC' },
      ],
    };
  })(),

  // ───────────────────────────── NFC WEST ─────────────────────────────
  (() => {
    const R = '#9B1A28', BK = '#101010', SAND = '#F1E2CE', OR = '#E8702A', GR = '#A5ACAF', SV = '#CBCDD0';
    // Rivalries inks: a brighter red with a copper drop shadow
    const RR = '#A81430';
    const logo = { img: 'ARI', faces: 'right', size: 0.155, at: [0.42, 0.22] };
    // silver "CARDINALS" band wrapped round the sleeve, one red stripe above and one below (Dec 20 and Oct 11 2026 photos)
    const cuff = (mid, text) => ({ sleeve: { stripes: sym([R, 0.9], [null, 0.7], [mid, 2.9]), from: 1 }, sleeveLogo: `ARI_word_name@${text}`, sleeveLogoSize: 0.112, sleeveLogoAt: 4.05 });
    // pants: wide silver stripe between two thin red ones
    const side = (mid) => sym([R, 0.7], [null, 0.8], [mid, 2.3]);
    // names: tall, chamfered athletic block in one colour, on a sewn bar under the cardinal head
    const name = { plateFont: 'cardinalsPlate', plateBar: true };
    const spots = { t: 'speckle', c: '#806B55', per: 5.5 };   // sandstorm splatter: fine brown specks
    // the number twill is perforated all over with small round holes (game-worn jersey, Nov 2026)
    const perf = (c) => ({ t: 'perf', c, shape: 'dot', step: 0.044, r: 0.13, margin: 0.008, fade: -1 });
    return {
      id: 'ARI', city: 'Arizona', name: 'Cardinals', conf: 'NFC', div: 'West',
      colors: [R, BK, W], font: 'cardinals',
      helmets: [
        { id: 'white', nameplate: { bg: W, fg: '#97233F', text: 'CARDINALS', img: 'ARI_word_name@#97233F', rear: { bg: W, fg: '#97233F', text: 'CARDINALS', img: 'ARI_word_name@#97233F' } }, name: 'White', tag: 'Primary', shell: W, finish: 'gloss', mask: GR, stripe: null, logo, rearNumber: { c: '#97233F', split: true, h: 0.029 } },
        { id: 'sand', nameplate: { bg: '#EFE4D2', fg: RR, text: 'ARIZONA' }, name: 'Desert Sand', tag: 'Rivalries', shell: '#EADCC6', finish: 'matte', mask: RR, stripe: null, logo: { ...logo, img: 'ARI@#97233F>#A81430,#000000>#EADCC6,#FFB612>#E8702A,#FFFFFF>#A81430/#A81430:0.012' } },
        { id: 'black', nameplate: { bg: W, fg: BK, text: 'ARIZONA' }, name: 'Black', tag: 'Alternate', shell: BK, finish: 'gloss', mask: BK, stripe: null, logo },
      ],
      jerseys: [
        { id: 'red', name: 'Cardinal Red', tag: 'Home', base: R, num: [W, GR], numGap: 0.087, wordPos: 0.57, numO: [0.028, 0], numPattern: perf('#7E1A30'), numStyle: 'twill', tv: 'shoulder', swoosh: W, ...name,
          word: { img: 'ARI_word_city@#FFFFFF', h: 0.0405 }, neckTag: [{ img: 'ARI@#97233F>#FFFFFF,#000000>#97233F,#FFB612>#FFFFFF,#FFFFFF>#97233F/#FFFFFF:0.012', w: 0.036 }, { s: 'PROTECT THE NEST', c: W, at: 'inside' }] },
        { id: 'white', name: 'White', tag: 'Road', base: W, numGap: 0.062, num: [R, BK], numO: [0.028, 0], numPattern: perf('#4C0F1C'), numStyle: 'twill', swoosh: R, ...name, neckTag: [{ img: 'ARI', w: 0.036 }, { s: 'BIRD GANG', c: R, at: 'inside' }], ...cuff(SV, BK) },
        { id: 'black', name: 'Black', tag: 'Alternate', base: BK, num: [R, '#DADCDE'], numGap: 0.062, numO: [0.028, 0], numPattern: perf('#2A0A12'), numStyle: 'twill', swoosh: W, ...name, neckTag: [{ img: 'ARI@#000000>#0E0F11,#FFB612>#97233F,#FFFFFF>#0E0F11/#97233F:0.012', w: 0.036 }, { s: 'BIRD GANG', c: R, at: 'inside' }], ...cuff('#DADCDE', BK) },
        // Rivalries: sandstorm-speckled jersey, red numbers with a copper shadow down and to the left, a state-shaped Arizona flag in the jersey's inks on the sleeves (Sep 20 2026 photos)
        { id: 'desert', name: 'Desert Rivalries', tag: 'Rivalries', base: SAND, num: [RR], numGap: 0.062, wordPos: 0.72, font: 'cardinalsDesert', numShadow: { color: OR, dx: -0.05, dy: 0.045 }, numStyle: 'twill', swoosh: RR, ...name,
          word: { img: 'ARI_word_city@#A81430', h: 0.018 }, pattern: spots, sleevePatch: { t: 'azflag', sky: '#8E1526', ray: OR, ground: '#1E1715', star: OR, state: OR }, sleevePatchAt: 6.1, neckTag: { img: 'ARI@#97233F>#A81430,#000000>#EADCC6,#FFB612>#E8702A,#FFFFFF>#A81430/#A81430:0.012', w: 0.036 } },
      ].map(trueWidth),
      pants: [
        { id: 'red', name: 'Red', base: R, swoosh: W },
        { id: 'white', name: 'White', base: W, stripe: side(SV), swoosh: R },
        { id: 'black', name: 'Black', base: BK, stripe: side('#DADCDE'), swoosh: W },
        { id: 'sand', name: 'Desert Sand', tag: 'Rivalries', base: SAND, stripe: [[RR, 3.2], [OR, 1.2]], pattern: spots, swoosh: RR },
      ],
      socks: [
        { id: 'red', name: 'Red', base: R },
        { id: 'white', name: 'White', base: W },
        { id: 'black', name: 'Black', base: BK },
        { id: 'riv', name: 'Rivalries Red', tag: 'Rivalries', base: RR },
      ],
      looks: [
        { name: 'All Red', h: 'white', j: 'red', p: 'red', s: 'red', status: 'worn', note: 'Oct 25 vs DEN, Nov 1 at DAL, Nov 15 at LAR, Dec 6 vs PHI; next Dec 27 at NO' },
        { name: 'All White', h: 'white', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Seven games, home and road; last Dec 20 vs NYJ' },
        { name: 'All Black', h: 'black', j: 'black', p: 'black', s: 'black', status: 'worn', note: 'Oct 11 vs DET, Nov 29 vs WAS' },
        { name: 'Rivalries', h: 'sand', j: 'desert', p: 'sand', s: 'riv', status: 'worn', note: 'Sep 20 vs SEA' },
      ],
    };
  })(),

  (() => {
    const ROY = '#003594', SOL = '#FFD100', BK = '#0B0B0B';
    // horn sleeve: the sleeve in one colour (cap) with the horn curling round it in the other.
    // Royal and Midnight jerseys: royal sleeve, Sol horn. White jersey: Sol sleeve, royal horn.
    // Every 2026 horn carries a thin ridge line in the sleeve colour inside its top limb.
    // The horn starts as a point at the front of the armpit, widens up the armhole and over the shoulder (seam),
    // and curls down the back and round under the swoosh (sleevehorn).
    const armhole = (c) => ({ bands: [[c, 5.4]], taper: [[0, 1], [35, 0.95], [80, 0.6], [108, 0.22], [119, 0]], back: [[0, 1], [30, 0.75], [68, 0.1], [74, 0]] });
    const rams = (cap, horn, sleeve = { cap, top: [cap, 0] }, weight = 1.1) => ({ sleeve, seam: armhole(horn), shoulder: { t: 'sleevehorn', fill: horn, line: cap, weight, at: 'outer', along: 0.02, lift: 0.4, minDot: 0.05, size: 0.25 } });
    // 2026: a Sol "LA" monogram on a royal tab sits over the back of the collar
    const neck = { img: 'LAR', w: 0.03, bg: ROY, on: 'collar' };
    const bumper = { bg: W, fg: ROY, text: 'RAMS', rear: { bg: W, fg: ROY, text: 'LOS ANGELES' } };
    return {
      id: 'LAR', city: 'Los Angeles', name: 'Rams', conf: 'NFC', div: 'West',
      colors: [ROY, SOL, W], font: 'rams',
      helmets: [
        { id: 'royal', nameplate: bumper, name: 'Royal Horns', tag: 'Primary', shell: ROY, finish: 'gloss', mask: ROY, stripe: null, logo: { img: `LAR_horn@${SOL}` } },
        { id: 'black', name: 'Midnight Black', tag: 'Rivalries', shell: BK, finish: 'gloss', mask: BK, stripe: null, logo: { img: `LAR_horn@${SOL}` } },
        { id: 'fearsome', nameplate: bumper, name: 'Fearsome White Horns', tag: 'New 2026', debut: '2026-11-25', shell: ROY, finish: 'gloss', mask: W, stripe: null, logo: { img: `LAR_horn@${W}` } },
      ],
      jerseys: [
        // 2026 refresh: solid (gradient-free) numbers, no chest tag, horn sleeves on both primaries
        { id: 'royal', name: 'Royal', tag: 'Home · Updated 2026', base: ROY, numGap: 0.034, num: [SOL], numStyle: 'pressed', neckTag: neck, swoosh: W, collar: { yoke: 1.8 }, ...rams(ROY, SOL) },
        { id: 'white', name: 'White', tag: 'Road · Updated 2026', base: W, numGap: 0.042, num: [ROY], numStyle: 'pressed', plateBar: true, neckTag: neck, swoosh: ROY, collar: { yoke: 1.8 }, ...rams(SOL, ROY) },
        { id: 'midnight', name: 'Midnight Mode', tag: 'Rivalries', base: BK, num: [W, ROY], numGap: 0.036, numO: [0.02, 0], numPattern: { t: 'dots', c: '#C9CED6', step: 0.035, r: 0.18 }, swoosh: W,
          collar: { yoke: 1.8 }, neckTag: [{ ...neck, bg: BK }, { s: 'Rams  House', c: W, font: 'script', at: 'inside' }],
          // black sleeve with a royal cap that breaks up into halftone dots below the horn; the
          // 2025 Rivalries horn has a broader top limb than the 2026 primaries
          ...rams(ROY, SOL, { cap: BK, top: [ROY, 9, 6] }, 1.2) },
        // Fearsome Foursome tribute: TV numbers on the sleeves, black names
        { id: 'fearsome', name: 'Fearsome White', tag: 'New 2026', debut: '2026-11-25', base: W, num: [ROY, BK], numGap: 0.025, numO: [0.02, 0], font: 'ramsFearsome', numStyle: 'twill', tv: 'sleeve', swoosh: BK,
          plateColor: BK, plateOutline: [], plateFont: 'falconsPlate', plateBar: true, neckTag: { ...neck, img: 'LAR@#FFD100>#FFFFFF' },
          // royal crescent along each armhole, widest over the shoulder, a point at the armpit front and back (Nov 25 2026 photos)
          seam: { bands: [[ROY, 5.6]], taper: [[0, 1], [40, 0.92], [90, 0.55], [138, 0.08], [144, 0]] } },
        // 1951 championship tribute: a broad royal satin sleeve band between two thin ones on a Sol jersey
        { id: 'sol', name: 'Classic Sol', tag: '75th Anniversary', base: SOL, numGap: 0.04, num: [ROY], font: 'ramsSol', numStyle: 'twill', plateFont: 'falconsPlate', plateBar: true, neckTag: neck, swoosh: ROY, sleeve: { stripes: sym([ROY, 0.9], [null, 0.5], [ROY, 3.1]), from: 1 } },
      ].map(trueWidth),
      pants: [
        // two-colour side stripes: the thin colour sits in front of the wide one (Nov 1 and Dec 20 2026 photos)
        { id: 'sol', name: 'Sol', base: SOL, stripe: [[ROY, 3.2], [W, 1.4]], swoosh: ROY },
        { id: 'white', name: 'White', tag: 'New 2026', base: W, stripe: [[ROY, 3.2], [SOL, 1.4]], swoosh: ROY },
        { id: 'royal', name: 'Royal', base: ROY, stripe: [[SOL, 3.2], [W, 1.4]], swoosh: W },
        { id: 'black', name: 'Midnight', tag: 'Rivalries', base: BK, stripe: [[ROY, 3.1], [SOL, 1.2]], swoosh: W },
        { id: 'fearsome', name: 'Fearsome White', debut: '2026-11-25', base: W, stripe: [[ROY, 4.4], [BK, 0.4]], swoosh: BK },
        { id: 'classic', name: 'Classic Sol White', tag: '75th Anniversary', base: W, stripe: sym([ROY, 1.1], [SOL, 2.5]), swoosh: ROY },
      ],
      socks: [
        { id: 'royal', name: 'Royal', base: ROY },
        { id: 'white', name: 'White', base: W },
        { id: 'black', name: 'Black', base: BK },
      ],
      looks: [
        { name: 'Home', h: 'royal', j: 'royal', p: 'sol', s: 'royal', status: 'worn', note: 'Sep 10 vs SF in Melbourne, Oct 12 vs BUF, Oct 18 vs ARI, Nov 1 vs LAC' },
        { name: 'White Over Royal', h: 'royal', j: 'white', p: 'royal', s: 'royal', status: 'worn', note: 'Oct 4 at PHI, Oct 25 at LV, Nov 8 at WAS, Dec 13 at SF' },
        { name: 'All White', h: 'royal', j: 'white', p: 'white', s: 'white', status: 'worn', note: 'Sep 27 at DEN, Nov 15 vs ARI, Dec 20 vs DAL' },
        { name: 'Classic Sol', h: 'royal', j: 'sol', p: 'classic', s: 'white', status: 'worn', note: 'Sep 21 vs NYG, Dec 3 vs KC' },
        { name: 'Fearsome White', h: 'fearsome', j: 'fearsome', p: 'fearsome', s: 'white', status: 'worn', note: 'Nov 25 vs GB (Thanksgiving Eve)' },
        { name: 'Midnight Mode', h: 'black', j: 'midnight', p: 'black', s: 'black', status: 'worn', note: 'Rivalries set from 2025; next Dec 25 at SEA' },
      ],
    };
  })(),

  (() => {
    // GOLD: trim; CLOTH: the pants' warmer matte gold as it photographs
    const SC = '#AA0000', GOLD = '#B3995D', CLOTH = '#C49E62', BK = '#0B0B0B';
    const logo = { img: 'SF', size: 0.14, at: [0.46, 0.2] };
    // three equal sleeve stripes on every jersey (Nov 15 to Dec 17 2026 game photos)
    const three = (c) => ({ stripes: rep(c, 1.4, 1, 3), from: 2.2 });
    // helmet: white centre stripe between two red ones
    const crown = sym([SC, 1.3], [W, 2]);
    const bumper = (fg, rear = '49ERS') => ({ bg: W, fg, text: '49ERS', rear: { bg: W, fg: SC, text: rear } });
    // names: flat bold slab-serif capitals, straight, one colour, on a sewn bar
    const name = { plateFont: 'ninersPlate', plateArch: 0, plateBar: true };
    // the chest 49ERS is a small ornate western serif, about a quarter of the number's width; the logo PNG is a different, outlined mark, so it is typeset
    const word = (c) => ({ img: `SF_word_name26@${c}`, w: 0.081, style: 'embroidered' });
    // 80th season patch, worn on the left chest of every jersey in 2026
    const eighty = { chestPatches: [{ img: 'SF_80', at: [0.12, 0.146], size: 0.068 }] };
    // 1994 numbers: thin black edge and a black drop shadow down and to the right
    const shadow = (c) => ({ num: [c, BK], numO: [0.02, 0], numShadow: { color: BK, dx: 0.045, dy: 0.03 }, numStyle: 'twill', font: 'niners94' });
    return {
      id: 'SF', city: 'San Francisco', name: '49ers', conf: 'NFC', div: 'West',
      colors: [SC, GOLD, BK], font: 'niners',
      helmets: [
        { id: 'gold', nameplate: { ...bumper(SC), img: 'SF' }, name: 'Metallic Gold', tag: 'Primary', shell: '#B8935A', finish: 'metallic', mask: '#A9AEB3', stripe: crown, logo },
        // satin black shell, two red stripes with black between, gold mask
        { id: 'black', nameplate: { ...bumper(GOLD), rear: { bg: W, fg: SC, text: 'Faithful', font: 'script' } }, name: 'Faithful Black', tag: 'Rivalries', shell: BK, finish: 'matte', mask: GOLD, stripe: sym([SC, 1.3], [null, 1.9]), logo },
        { id: 'tb94', nameplate: { ...bumper(SC), img: 'SF' }, name: '1994 Gold', tag: 'Throwback', shell: '#B8935A', finish: 'metallic', mask: '#A9AEB3', stripe: crown, logo: { ...logo, size: 0.15 } },
      ],
      jerseys: [
        { id: 'scarlet', name: 'Scarlet', tag: 'Home', base: SC, numGap: 0.095, wordPos: 0.74, num: [W], ...name, ...eighty, numStyle: 'twill', tv: 'shoulder', word: word('#FFFFFF'), swoosh: W, sleeve: three(W) },
        { id: 'white', name: 'White', tag: 'Road', base: W, num: [SC], numGap: 0.095, wordPos: 0.74, ...name, ...eighty, numStyle: 'twill', tv: 'shoulder', word: word(SC), swoosh: SC, sleeve: three(SC) },
        // Rivalries: red western numerals edged in gold with a gold drop shadow, plain gold names
        { id: 'faithful', name: 'Faithful (All Black)', tag: 'Rivalries', base: BK, num: [SC, GOLD], numGap: 0.11, wordPos: 0.7, numO: [0.02, 0], numShadow: { color: GOLD, dx: 0.045, dy: 0.045 }, font: 'ninersFaithful', ...name, plateColor: GOLD, plateOutline: [], ...eighty, numStyle: 'twill', tv: 'shoulder', word: { img: 'SF_faithful', w: 0.081, style: 'embroidered' },
          neckTag: { s: 'FAITHFUL TO THE BAY', c: GOLD, at: 'inside' }, swoosh: GOLD, sleeve: three(SC) },
        { id: 'tb94', name: '1994 Scarlet', tag: 'Throwback', base: SC, numGap: 0.045, ...shadow(W), ...name, ...eighty, plateOutline: [], swoosh: W, sleeve: three(W) },
        { id: 'tb94w', name: '1994 White', tag: 'Throwback · New', debut: '2026-12-17', base: W, numGap: 0.045, ...shadow(SC), ...name, ...eighty, plateOutline: [], swoosh: SC, sleeve: three(SC) },
      ].map(trueWidth),
      pants: [
        { id: 'gold', name: 'Gold', base: CLOTH, finish: 'cloth', stripe: sym([SC, 1.15], [W, 2]), swoosh: W },
        { id: 'black', name: 'Black', tag: 'Rivalries', base: BK, stripe: sym([SC, 1.25], [null, 1.75]), swoosh: GOLD },
        { id: 'tbwhite', name: '1994 White', tag: 'Throwback', base: W, stripe: sym([SC, 1.25], [BK, 1.75]), swoosh: SC },
      ],
      socks: [
        { id: 'red', name: 'Scarlet', base: SC },
        { id: 'white', name: 'White', base: W },
        { id: 'black', name: 'Black', base: BK },
      ],
      looks: [
        { name: 'Home', h: 'gold', j: 'scarlet', p: 'gold', s: 'red', status: 'worn', note: 'Six home games, plus Nov 22 vs MIN in Mexico City' },
        { name: 'Road', h: 'gold', j: 'white', p: 'gold', s: 'white', status: 'worn', note: 'Sep 10 vs LAR in Melbourne, Oct 11 at SEA, Oct 25 at ATL, Dec 6 at NYG' },
        { name: 'Faithful', h: 'black', j: 'faithful', p: 'black', s: 'black', status: 'worn', note: 'Rivalries set; Dec 13 vs LAR' },
        { name: '1994 Home', h: 'tb94', j: 'tb94', p: 'tbwhite', s: 'red', status: 'worn', note: 'Nov 15 at DAL; next Jan 3 vs PHI' },
        { name: '1994 Road', h: 'tb94', j: 'tb94w', p: 'tbwhite', s: 'white', status: 'worn', note: 'Dec 17 at LAC, the first white 1994 set' },
      ],
    };
  })(),

  (() => {
    // SILVER: the light grey of the 2026 numbers, wing panel and grey pants; PALE: the bluer Rivalries grey
    const NAVY = '#002244', G = '#69BE28', WG = '#A5ACAF', SILVER = '#C2C6C9', PALE = '#C6D0D8', ROY = '#1E4DB7', TG = '#0E8329', DEEP = '#2C5E4E';
    const logo = { img: 'SEA', faces: 'right', size: 0.15, at: [0.44, 0.2] };
    // small SEAHAWKS wordmark on the wing panel over the player's left chest, one colour (about 8 cm wide in game photos);
    // the shoulder numbers sit on the plain cloth between the collar and the panel
    const panelWord = (c) => ({ chestPatches: [{ img: `SEA_word_name@${c}`, at: [0.126, 0.095], size: 0.09 }], tvAt: [-0.043, 0.02], tvH: 0.076 });
    // a strip down each side of the collar from the shoulder to halfway to the V, with chevrons in the jersey colour cut out of it
    const feathered = (base, c) => ({ collar: { bands: [[base, 1], [c, 1.5]], stop: { v: 7.5, back: 20 }, rib: false, yoke: 2.8 }, collarFeathers: { c: base, n: 12 } });
    const tag12 = { s: '12', c: W, font: 'plate', bg: NAVY, border: G, at: 'inside' };
    // names: plain condensed block capitals with no outline
    const name = (c) => ({ plateFont: 'seahawksPlate', plateColor: c, plateOutline: [] });
    // pants side band: feather notches in the pants colour cut out of a 2.2 cm band (edges, spine and V ribs in the band colour)
    const feathers = (c, cloth) => ({ pattern: { t: 'feather', c: cloth, band: c, w: 2.2 } });
    return {
      id: 'SEA', city: 'Seattle', name: 'Seahawks', conf: 'NFC', div: 'West',
      colors: [NAVY, G, WG], font: 'seahawks',
      helmets: [
        // the crown carries only a tone-on-tone feather print that widens toward the front, no coloured stripe
        { id: 'navy', nameplate: { bg: W, fg: NAVY, text: 'SEAHAWKS', img: `SEA_word_name@${NAVY}`, rear: { bg: W, fg: NAVY, text: 'SEATTLE' } }, name: 'Navy', tag: 'Primary', shell: NAVY, finish: 'metallic', mask: NAVY, stripe: null, pattern: { t: 'feathers', c: '#5A7290', front: 9, back: 5 }, logo },
        // Rivalries: iridescent green chrome shell, dark green mask
        { id: 'chrome', nameplate: { bg: W, fg: NAVY, text: 'SEAHAWKS', img: `SEA_word_name@${NAVY}`, rear: { bg: W, fg: '#0F3A3C', text: '12 AS ONE' } }, name: 'Rivalries Green', tag: 'Rivalries', shell: '#12464A', finish: 'chrome', mask: '#0F3A3C', stripe: null, logo: { ...logo, img: 'SEA@#002244>none,#A5ACAF>none,#69BE28>none,#FFFFFF>#B9C0C4' } },
        // 1983-2001 plain silver shell, royal facemask, no centre stripe
        { id: 'silver', nameplate: { bg: W, fg: NAVY, text: 'Seahawks', rear: { bg: W, fg: NAVY, text: 'Seahawks' } }, name: '90s Silver', tag: 'Throwback', shell: '#BFC3C6', finish: 'metallic', mask: ROY, stripe: null, logo: { img: `SEA_90_helmet@#102F82>${ROY},#398245>${TG}`, faces: 'right' } },
      ],
      jerseys: [
        // feather strips on the V collar, "12" tag at the neck; the wing panel crosses the
        // chest at the V (wordmark on it) and sweeps down the front of each sleeve, with an accent wedge at the
        // outer sleeve end (the swoosh sits on it); TV numbers on the shoulder tops above it
        { id: 'navy', name: 'College Navy', tag: 'Home', base: NAVY, num: [SILVER, G], numGap: 0.045, numO: [0.027, 0], tvNum: [SILVER], tvPattern: false, numPattern: { t: 'feathers', c: '#ABB1B5' }, ...name(SILVER), tv: 'shoulder', ...panelWord(NAVY), swoosh: NAVY,
          neckTag: tag12, ...feathered(NAVY, G), panels: { wing: [SILVER, G] } },
        { id: 'white', name: 'White', tag: 'Road', base: W, num: [NAVY, G], numGap: 0.036, numO: [0.027, 0], tvNum: [NAVY], tvPattern: false, numPattern: { t: 'feathers', c: '#243D6E' }, ...name(NAVY), tv: 'shoulder', ...panelWord(W), swoosh: G,
          neckTag: tag12, ...feathered(W, NAVY), panels: { wing: [NAVY, NAVY] } },
        { id: 'green', name: 'Action Green', tag: 'Alternate', base: G, num: [NAVY, W], numGap: 0.042, numO: [0.027, 0], tvNum: [NAVY], tvPattern: false, numPattern: { t: 'feathers', c: '#243D6E' }, ...name(NAVY), tv: 'shoulder', ...panelWord(W), swoosh: W,
          neckTag: tag12, ...feathered(G, NAVY), panels: { wing: [NAVY, NAVY] } },
        // Rivalries: iridescent green numbers edged navy, green soundwave flecks over the shoulders, navy line
        // inside a grey collar, navy cuffs, "12" tag on the back of the collar, no TV numbers
        { id: 'wolf', name: 'Wolf Grey Rivalries', tag: 'Rivalries', base: PALE, numGap: 0.089, wordPos: 0.7, num: [DEEP, NAVY], numO: [0.027, 0], numPattern: { t: 'text', s: '12', c: '#1C4540', sheen: '#7FA886' }, ...name(NAVY),
          word: { img: 'SEA_word_name@#002244', h: 0.0165 }, swoosh: NAVY, neckTag: { s: '12', c: W, bg: '#1F5B41', font: 'plate', on: 'collar' }, collar: { bands: [[PALE, 0.45], [NAVY, 1]], yoke: 6.5 }, flecks: { c: ['#1C4436', DEEP, '#17362F'], len: [5, 1.4], back: 30 }, sleeve: { stripes: [[NAVY, 2]], from: 0 } },
        // collar trim from the neck edge: white, green, white. The real sleeve is a 1983 head running into green and white bands;
        // no sourced art for it, so today's head stands in, in the throwback colours
        { id: 'royal', name: '90s Royal', tag: 'Throwback', base: ROY, numGap: 0.055, num: [W], font: 'seahawks90s', numStyle: 'twill', tv: 'shoulder', swoosh: W, collar: [[null, 0.6], [W, 0.38], [TG, 0.8], [W, 0.38]], sleeve: { stripes: [[W, 0.3], [TG, 2.36], [W, 0.36], [ROY, 2.35], [W, 0.3]], from: 2.8, art: { img: `SEA_90@#102F82>${ROY},#398245>${TG}`, at: 4.92, w: 12.8 } } },
      ].map(trueWidth),
      pants: [
        { id: 'navy', name: 'Navy', base: NAVY, ...feathers(G, NAVY), swoosh: G },
        { id: 'gray', name: 'Wolf Grey', base: SILVER, finish: 'cloth', ...feathers(NAVY, SILVER), swoosh: NAVY },
        { id: 'white', name: 'White', base: W, ...feathers(NAVY, W), swoosh: NAVY },
        { id: 'green', name: 'Action Green', base: G, ...feathers(NAVY, G), swoosh: NAVY },
        // navy stripe at the front of the side seam, green soundwave flecks behind it
        { id: 'riv', name: 'Rivalries Grey', tag: 'Rivalries', base: PALE, finish: 'cloth', stripe: [[null, 1.2], [NAVY, 1.2]], flecks: { c: ['#1C4436', DEEP] }, swoosh: NAVY },
        { id: 'tb', name: '90s Silver', tag: 'Throwback', base: '#C4C7CA', finish: 'cloth', stripe: sym([TG, 1.75], [W, 0.4], [ROY, 1.4]), swoosh: ROY },
      ],
      socks: [
        { id: 'navy', name: 'Navy', base: NAVY },
        { id: 'white', name: 'White', base: W },
        { id: 'green', name: 'Action Green', base: G },
        { id: 'royal', name: 'Royal', base: ROY, lower: [W, 35] },
      ],
      looks: [
        { name: 'Home', h: 'navy', j: 'navy', p: 'navy', s: 'navy', status: 'worn', note: 'Sep 9 vs NE, Oct 4 vs LAC, Nov 8 vs ARI, Dec 13 vs NYG' },
        { name: 'Navy over Grey', h: 'navy', j: 'navy', p: 'gray', s: 'navy', status: 'worn', note: 'Sep 20 at ARI, Oct 11 vs SF, Nov 2 vs CHI' },
        { name: 'White over Navy', h: 'navy', j: 'white', p: 'navy', s: 'navy', sAlt: ['white'], status: 'worn', note: 'Dec 19 at PHI; Nov 29 at SF with white socks' },
        { name: 'All White', h: 'navy', j: 'white', p: 'white', s: 'white', sAlt: ['navy'], status: 'worn', note: 'Sep 27 at WAS; Nov 15 at LV with navy socks' },
        { name: '90s Throwback', h: 'silver', j: 'royal', p: 'tb', s: 'royal', status: 'worn', note: 'Oct 15 at DEN, Oct 25 vs KC, Dec 7 vs DAL' },
        { name: 'Wolf Grey Rivalries', h: 'chrome', j: 'wolf', p: 'riv', s: 'navy', status: 'worn', note: 'Debuted Dec 18, 2025 vs LAR; next on Christmas night vs LAR' },
        { name: 'Action Green', h: 'navy', j: 'green', p: 'green', s: 'green', status: 'worn', note: 'Earlier seasons; not worn so far in 2026' },
      ],
    };
  })(),
];

applyNameplates(TEAMS); // names on the backs: src/data/nameplates.js

export const TEAM_BY_ID = Object.fromEntries(TEAMS.map((t) => [t.id, t]));

export const DIVISIONS = ['AFC East', 'AFC North', 'AFC South', 'AFC West', 'NFC East', 'NFC North', 'NFC South', 'NFC West'];
