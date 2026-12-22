// Jersey numerals drawn as geometry rather than set in a web font.
//
// NFL numbers are cut from tackle twill, not typed, and each team's set is a
// variation on a few shapes: the pro block (squared counters, softened
// corners), round block, chamfered block, condensed round, Futura-like rounds
// and slab-serif varsity. Every digit here is built from rounded (or
// chamfered) rectangles and polygons in a unit box — height 1, y up — so a
// style is just a set of proportions: width, stroke weights, how far the waist
// sits, corner radii, how the 1 and 4 are cut, slant, serifs and notches.
//
// Outlines are made the way twill layers are: the digit mask grown by the
// outline width (so corners follow the digit), stacked under the fill.
//
// A style may instead (or for some digits only) give the real outlines of its
// figures, see `glyphs` below. tools/digits.mjs lays a style over a photo.

import { makeCanvas } from './paint.js';
import { signedDistance, grow, cpuCanvas, alphaOf, maskCanvas } from './sdf.js';
import { trace, growMitred, pathBox } from './outline.js';

// ─── styles ────────────────────────────────────────────────────────────
// W: digit width, th / tv: horizontal / vertical stroke, m: waist height,
// hook: terminal length on 2 3 5 6 9, ro / ri: outer / counter corner radius,
// rt: terminal corner radius, cut: 'round' | 'chamfer', slant (x per y),
// one: { flag, base, bw? (foot width, default tv + 0.2) }, four: 'closed' | 'open', seven: 'diag' | 'stem' | 'foot' (bends to an upright stem on a foot),
// notch: waist notches on 3 and 8, gap: spacing between digits.
// Opt-in (default off): waist: corner radius where the two bowls of 3 and 8 meet (builds them as two
// stacked bowls, pinched at the waist); topIn: the upper bowl of 3 and 8 is this much narrower on each
// side (needs waist); termCut: the 3's terminals are cut on a slant instead of square (0..1, how far
// the cut rises from the outer edge toward the counter).
// glyphs: { 0: 'M... Z M... Z', ... 9: '...' }: the digit's own outline as SVG path data, 1 unit = digit height, origin at
// its bottom left, y UP, holes by even-odd fill. It wins over the parametric digit; missing digits fall back to that.
// frontW: 1.25: width of the figures on the chest against those on the back, both as fractions of their height. Many
// teams cut the 8 in chest digits as wide in inches as the 10 in ones on the back (default 1: the same proportions).
// adv: { 1: 0.4 }: advance widths of glyphs (default: the path's own width, moved to start at x = 0); kern: { 74: -0.03 }:
// extra space between two digits, for both kinds. Glyphs aren't slanted unless slant is set.
// lead: { 0: 'M...', ... }: outlines used instead for the first digit of a two-digit number (Vikings).
// join: 'round' rounds the corners of the outlines (default: cut sharp, following the figure).
const BASE = {
  W: 0.6, th: 0.165, tv: 0.19, m: 0.53, hook: 0.2, ro: 0.1, ri: 0.04, rt: 0.02, cut: 'round',
  slant: 0, one: { flag: 0.16, base: true }, four: 'closed', seven: 'diag', notch: 0.35, gap: 0.08, twoWaist: 0.44,
};

// Titans Music City: the white neon tubes down the middle of each stroke, as on the 2026 game jerseys. One path a
// tube, in digit heights from the foot of the digit, y up.
const OVER = 'C.105 .826 .174 .895 .26 .895C.346 .895 .415 .826 .415 .74', UNDER = 'C.415 .174 .346 .105 .275 .105';
const NEON = {
  0: ['M.245 .105C.174 .105 .105 .174 .105 .26V.74' + OVER + 'V.26' + UNDER],
  1: ['M.09 .8C.15 .8 .2 .83 .225 .895V.2', 'M.1 .105H.36'],
  2: ['M.105 .74' + OVER + 'V.5C.415 .42 .37 .41 .31 .36L.15 .235', 'M.18 .105H.42'],
  3: ['M.105 .74' + OVER + 'V.68C.415 .6 .36 .53 .27 .53', 'M.2 .47H.27C.36 .47 .415 .4 .415 .32V.26C.415 .174 .346 .105 .26 .105C.174 .105 .105 .174 .105 .24'],
  4: ['M.3 .895L.105 .4V.3H.44', 'M.36 .66V.09'],
  5: ['M.4 .895H.105V.52', 'M.115 .47C.17 .55 .415 .6 .415 .4V.26C.415 .174 .346 .105 .26 .105C.174 .105 .105 .174 .105 .24'],
  6: ['M.245 .105C.174 .105 .105 .174 .105 .26V.74' + OVER, 'M.13 .45C.17 .51 .21 .53 .26 .53C.35 .53 .415 .47 .415 .38V.26' + UNDER],
  7: ['M.1 .895H.415V.74C.415 .56 .26 .5 .26 .3V.1'],
  8: ['M.17 .55C.12 .58 .105 .63 .105 .7V.74' + OVER + 'V.7C.415 .52 .105 .52 .105 .32V.26C.105 .174 .174 .105 .245 .105', 'M.35 .47C.4 .43 .415 .38 .415 .32V.26' + UNDER],
  9: ['M.275 .895C.346 .895 .415 .826 .415 .74V.26C.415 .174 .346 .105 .26 .105C.174 .105 .105 .174 .105 .26', 'M.39 .55C.35 .49 .31 .47 .26 .47C.17 .47 .105 .53 .105 .62V.74C.105 .826 .174 .895 .245 .895'],
};

// Digit widths (W) of chiefs, chargers, cowboys, eagles, dolphins, browns, texans, lions, giants, falcons, saints,
// panthers and niners were measured on straight-on back photos (research/backs.md; outer digit width / height, P5 review).
// Round 4: packers (10: 0.84), vikings (18: ~0.94), commanders (13: ~0.78), jaguars (65: 1.13), cardinals (18: ~0.74) narrowed the same way;
// patriots (12: 1.04) and broncos (43: 1.20) already matched their photos. Raiders, titans, seahawks: no full-number photo.
export const NUMERAL_STYLES = {
  // Pro block: Packers, Chiefs, Bills, Cowboys, Giants, Raiders, 49ers, Colts, Bucs, Browns
  block: {},
  // Softer pro block (Patriots, Lions, Colts' rounder cut)
  blockRound: { ro: 0.16, ri: 0.07, rt: 0.04 },
  // Squared, tight corners (Jaguars, Seahawks)
  square: { ro: 0.035, ri: 0.015, rt: 0.01, W: 0.62, one: { flag: 0.14, base: false }, seven: 'stem' },
  // Chamfered block (Jets, Falcons, Commanders)
  chamfer: { cut: 'chamfer', ro: 0.13, ri: 0.05, rt: 0.03, one: { flag: 0.16, base: false } },
  // Chiefs: squared block with clipped corners and a footed 1
  chiefs: { cut: 'chamfer', W: 0.5, tv: 0.18, gap: 0.09, ro: 0.09, ri: 0.035, rt: 0.02, one: { flag: 0.1, base: true, bw: 0.32 } },
  // Cowboys road/Color Rush: square block with a footed 1
  cowboys: { cut: 'chamfer', W: 0.48, th: 0.18, tv: 0.17, ro: 0.08, ri: 0.03, rt: 0.01, one: { flag: 0.12, base: true } },
  // Vikings: wide and heavy with square counters and a footed 1
  vikings: { W: 0.55, th: 0.17, tv: 0.18, ro: 0.15, ri: 0.02, rt: 0.02, notch: 0.4, gap: 0.05, one: { flag: 0.1, base: true, bw: 0.3 } },
  // Rams 2020s: heavy rounded set with a slight lean
  rams: { W: 0.56, th: 0.2, tv: 0.23, ro: 0.22, ri: 0.1, rt: 0.06, slant: 0.07, one: { flag: 0.17, base: false } },
  // Titans 2026 (Oilers lineage): octagonal block, based 1
  titans: { cut: 'chamfer', ro: 0.12, ri: 0.05, rt: 0.02, one: { flag: 0.16, base: true }, seven: 'foot' },
  // Round block: big round bowls, rounded terminals (Dolphins, Chargers, Bengals)
  round: { ro: 0.27, ri: 0.13, rt: 0.07, th: 0.2, tv: 0.21, one: { flag: 0.15, base: false } },
  // Bengals: tall, narrow, oval bowls
  bengals: { W: 0.52, th: 0.16, tv: 0.2, ro: 0.26, ri: 0.15, rt: 0.03, one: { flag: 0.16, base: false } },
  // Chargers: round block set italic
  chargers: { W: 0.48, ro: 0.2, ri: 0.1, rt: 0.05, th: 0.19, tv: 0.165, one: { flag: 0.17, base: false }, slant: 0.17 },
  // Bears: condensed with round corners
  bears: { W: 0.37, th: 0.1, tv: 0.105, ro: 0.185, ri: 0.08, rt: 0.05, hook: 0.14, notch: 0, one: { flag: 0, base: false }, gap: 0.09 },
  // Steelers: Futura-like, fully round bowls
  futura: { W: 0.55, th: 0.19, tv: 0.21, ro: 0.275, ri: 0.18, rt: 0.1, one: { flag: 0.12, base: false }, four: 'open', notch: 0 },
  // Steelers: Futura-like, square terminals, light horizontals, and a lean of about five degrees (2026 game photos:
  // 2, 5, 6, 51).
  steelers: { W: 0.5, th: 0.122, tv: 0.175, ro: 0.245, ri: 0.13, rt: 0.012, slant: 0.085, one: { flag: 0.13, base: false }, four: 'open', notch: 0, gap: 0.06 },
  // Sharp, angular sets with notched waists (Vikings, Titans, Panthers, Broncos, Cardinals)
  angular: { cut: 'chamfer', ro: 0.17, ri: 0.03, rt: 0.02, notch: 0.6, one: { flag: 0.2, base: false }, slant: 0.04 },
  // Eagles: angular, slightly italic
  eagles: { cut: 'chamfer', ro: 0.09, ri: 0.03, rt: 0.02, W: 0.5, th: 0.19, tv: 0.185, slant: 0.04, one: { flag: 0.3, base: true } },
  // Ravens: tall, narrow, angular cuts
  // (Ravens sheet: thick sides, hairline-thin tops and bottoms, elliptical bowls, footed 1 with a long flag)
  // (2026 launch photos: the 8 is two stacked bowls with a pinched waist, the upper one narrower;
  // terminals are cut on a slant)
  ravens: { W: 0.55, th: 0.12, tv: 0.18, ro: 0.27, ri: 0.14, rt: 0.02, notch: 0, hook: 0.2, waist: 0.15, topIn: 0.025, termCut: 0.6, one: { flag: 0.15, base: true } },
  // Italic pro block (Chargers powder-blue era, Bucs throwback)
  italic: { slant: 0.2, ro: 0.1, ri: 0.04 },

  // ── team styles: AFC East + AFC North ──
  // Bills, Dolphins throwbacks: classic octagonal block, every corner clipped, footed 1 (2026 game photos: 17, 22, 94, 0; 18, 34)
  octagon: { cut: 'chamfer', W: 0.5, th: 0.165, tv: 0.18, ro: 0.13, ri: 0.05, rt: 0.012, gap: 0.09, one: { flag: 0.13, base: true, bw: 0.36 } },
  // Jets 2024: chamfered heavy block, octagonal 0, footed 1 with a long flag
  jets: { cut: 'chamfer', W: 0.62, th: 0.2, tv: 0.235, ro: 0.12, ri: 0.04, rt: 0.02, one: { flag: 0.16, base: true } },
  // Jets Gotham City FC: the same block, softened and slightly rough-cut
  gotham: { W: 0.58, th: 0.2, tv: 0.22, ro: 0.2, ri: 0.1, rt: 0.06, slant: 0.03, one: { flag: 0.14, base: false } },
  // Dolphins 2018+: heavy narrow block with small clipped corners, flat-topped 2 and 5, no hook on the 1
  dolphins: { cut: 'chamfer', W: 0.5, th: 0.19, tv: 0.18, ro: 0.13, ri: 0.04, rt: 0.015, one: { flag: 0.15, base: false } },
  // Patriots: pro block with small clipped (chamfered) corners all round
  patriots: { cut: 'chamfer', W: 0.6, th: 0.17, tv: 0.2, ro: 0.1, ri: 0.035, rt: 0.025, one: { flag: 0.17, base: false } },
  // Browns: heavy squared block, tight corners, heavy verticals
  browns: { W: 0.56, th: 0.17, tv: 0.2, ro: 0.06, ri: 0.02, rt: 0.01, hook: 0.18, one: { flag: 0.16, base: false } },

  // ── team styles: AFC South + AFC West ──
  // Colts: heavy block with big clipped outer corners, tiny clipped counters, footed 1
  colts: { cut: 'chamfer', ro: 0.16, ri: 0.03, rt: 0.01, th: 0.175, tv: 0.18, one: { flag: 0.1, base: true } },
  // Broncos: tall, narrow rounded block with a flagged 1
  broncos: { W: 0.54, th: 0.15, tv: 0.17, ro: 0.2, ri: 0.07, rt: 0.04, notch: 0, one: { flag: 0.12, base: false } },
  // Jaguars: squared counters inside clipped outer corners, flagged 1 without a foot
  jaguars: { cut: 'chamfer', W: 0.54, ro: 0.12, ri: 0.0, rt: 0.01, th: 0.17, tv: 0.19, gap: 0.06, one: { flag: 0.12, base: false }, seven: 'stem' },
  // Titans Rivalries (Music City): rounded neon-tube numerals with a white inline stripe in every stroke
  titansNeon: { W: 0.52, th: 0.21, tv: 0.21, ro: 0.26, ri: 0.13, rt: 0.07, notch: 0, one: { flag: 0.14, base: true }, seven: 'foot', inline: { c: '#FFFFFF', w: 0.03, paths: NEON } },
  // Texans 2024+: very heavy block, the 0 has a diagonal cut top-left and a rounded bottom-right corner, flagged 1 without a foot
  texans: { cut: 'chamfer', W: 0.6, th: 0.22, tv: 0.225, ro: 0.1, ri: 0.0, rt: 0.02, notch: 0.4, gap: 0.1, one: { flag: 0.22, base: false }, zero: 'texans' },
  // Texans Rivalries: the same heavy block cut square, no clipped corners
  texansRiv: { W: 0.66, th: 0.2, tv: 0.26, ro: 0.015, ri: 0.0, rt: 0.01, notch: 0.4, gap: 0.08, one: { flag: 0.2, base: false } },
  // Raiders: heavy squared block, clipped outer corners, sharp square counters, footed 1 (2021 and 2025 game photos)
  raiders: { cut: 'chamfer', W: 0.6, th: 0.18, tv: 0.215, ro: 0.11, ri: 0.0, rt: 0.01, one: { flag: 0.17, base: true } },

  // ── team styles: NFC East + NFC North ──
  // Lions Rivalries: chamfered pro block leaning forward ("italicised numerals")
  // Lions 2024+: wide octagonal block, big clipped outer corners, short flag and a heavy foot on the 1
  lions: { cut: 'chamfer', W: 0.58, th: 0.19, tv: 0.19, ro: 0.15, ri: 0.035, rt: 0.02, one: { flag: 0.08, base: true, bw: 0.3 } },
  // Giants: heavy block with clipped outer corners, flagged and footed 1
  giants: { cut: 'chamfer', W: 0.53, th: 0.19, tv: 0.18, ro: 0.1, ri: 0.03, rt: 0.015, one: { flag: 0.14, base: true } },
  // Commanders: octagonal 0 (big chamfers), stepped flag and wide foot on the 1
  commanders: { cut: 'chamfer', W: 0.42, th: 0.15, tv: 0.15, ro: 0.11, ri: 0.03, rt: 0.02, gap: 0.05, one: { flag: 0.1, base: true, bw: 0.3 } },
  // Packers: wide block with clipped corners and a footed 1
  packers: { cut: 'chamfer', W: 0.47, th: 0.15, tv: 0.16, ro: 0.11, ri: 0.03, rt: 0.02, gap: 0.05, one: { flag: 0.08, base: true, bw: 0.3 } },
  lionsItalic: { cut: 'chamfer', ro: 0.12, ri: 0.04, rt: 0.02, slant: 0.2, one: { flag: 0.17, base: true } },

  // ── team styles: NFC South + NFC West ──
  // Falcons 2026 (traced from the club's number-set graphic): upright heavy block, near-square outer corners with tiny
  // chamfers, square counters, flagged 1 with no foot, waist bites on 3 and 8
  falcons: { cut: 'chamfer', W: 0.57, th: 0.17, tv: 0.2, m: 0.5, ro: 0.055, ri: 0.02, rt: 0.03, hook: 0.2, notch: 0.4, twoWaist: 0.42, one: { flag: 0.23, base: false } },
  // Saints: square block with clipped corners (big chamfers on 0 6 8 9) and a footed 1
  saints: { cut: 'chamfer', W: 0.5, th: 0.18, tv: 0.18, ro: 0.15, ri: 0.04, rt: 0.02, one: { flag: 0.17, base: true } },
  // Buccaneers: heavy block with clipped corners, notched 1 foot
  bucs: { cut: 'chamfer', W: 0.6, th: 0.185, tv: 0.215, ro: 0.12, ri: 0.04, rt: 0.02, one: { flag: 0.17, base: true } },
  // Panthers: block with clipped (octagonal) corners on 0 6 8 9, footed flagged 1, narrow rectangular counters
  panthers: { cut: 'chamfer', W: 0.51, th: 0.165, tv: 0.17, ro: 0.13, ri: 0.035, rt: 0.02, one: { flag: 0.17, base: true } },
  // Cardinals: heavy collegiate block, mild clipped corners, footed 1 (traced from the 2025 sheet)
  cardinals: { cut: 'chamfer', W: 0.44, th: 0.17, tv: 0.17, ro: 0.09, ri: 0.03, rt: 0.02, gap: 0.06, one: { flag: 0.08, base: false } },
  // 49ers: clean square-shouldered block, tiny clipped corners, no foot on the 1
  niners: { cut: 'chamfer', W: 0.52, th: 0.2, tv: 0.18, ro: 0.06, ri: 0.02, rt: 0.015, one: { flag: 0.17, base: false } },
  // Seahawks: heavy block with clipped outer corners and square counters
  seahawks: { cut: 'chamfer', W: 0.62, th: 0.19, tv: 0.215, ro: 0.1, ri: 0.015, rt: 0.02, one: { flag: 0.16, base: false } },

};

export function numeralStyle(key) {
  const s = NUMERAL_STYLES[key];
  return s ? { ...BASE, ...s, one: { ...BASE.one, ...(s.one || {}) } } : null;
}

// ─── primitives (glyph units, y up) ────────────────────────────────────

function corner(g, cx, cy, r, a0, a1, kind) {
  if (r <= 0) { g.lineTo(cx, cy); return; }
  if (kind === 'chamfer') {
    g.lineTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
    g.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
  }
}

// rounded / chamfered rectangle; radii [tl, tr, br, bl]
function rrect(x, y, w, h, radii, kind = 'round') {
  const [tl, tr, br, bl] = (Array.isArray(radii) ? radii : [radii, radii, radii, radii])
    .map((r) => Math.max(0, Math.min(r, w / 2, h / 2)));
  return (g) => {
    const x1 = x + w, y1 = y + h;
    if (kind === 'chamfer') {
      g.moveTo(x + bl, y);
      g.lineTo(x1 - br, y); g.lineTo(x1, y + br);
      g.lineTo(x1, y1 - tr); g.lineTo(x1 - tr, y1);
      g.lineTo(x + tl, y1); g.lineTo(x, y1 - tl);
      g.lineTo(x, y + bl); g.closePath();
      return;
    }
    g.moveTo(x + bl, y);
    g.lineTo(x1 - br, y); if (br) g.arc(x1 - br, y + br, br, -Math.PI / 2, 0);
    g.lineTo(x1, y1 - tr); if (tr) g.arc(x1 - tr, y1 - tr, tr, 0, Math.PI / 2);
    g.lineTo(x + tl, y1); if (tl) g.arc(x + tl, y1 - tl, tl, Math.PI / 2, Math.PI);
    g.lineTo(x, y + bl); if (bl) g.arc(x + bl, y + bl, bl, Math.PI, Math.PI * 1.5);
    g.closePath();
  };
}
const rect = (x, y, w, h) => rrect(x, y, w, h, 0);
const poly = (pts) => (g) => { pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };

// ─── digits ────────────────────────────────────────────────────────────
// Each digit is a list of [+/-, shape] operations applied in order, plus its
// advance width.

function digit(d, S, first = false, wide = 1) {
  if (wide !== 1) { const D = digit(d, S, first); return D && { ...D, width: D.width * wide, wide }; }
  const path = (first && S.lead?.[d]) || S.glyphs?.[d];
  if (path) {
    const box = pathBox(path), adv = S.adv?.[d];
    return { path, dx: adv == null ? -box[0] : 0, width: adv ?? box[2] - box[0] };
  }
  const { W, th, tv, m, ro, ri, rt, cut: k } = S;
  // terminals never close more than half of the counter they sit on
  const cu = 1 - th - m - th / 2, cl = m - th / 2 - th;
  const hook = Math.min(S.hook, cu * 0.5), hookL = Math.min(S.hook, cl * 0.5);
  const R = (x, y, w, h, r) => rrect(x, y, w, h, r, k);
  const ops = [];
  const add = (s) => ops.push(['+', s]);
  const sub = (s) => ops.push(['-', s]);
  const e = 0.02; // overshoot so erasers cut cleanly through edges
  const notch = S.notch * tv;
  let width = W;
  // 3 and 8: one rounded block, or (opt-in waist) two stacked bowls pinched where they meet
  const ti = S.waist ? (S.topIn || 0) : 0;
  const body = () => {
    if (!S.waist) { add(R(0, 0, W, 1, ro)); return; }
    const ov = 0.015;
    add(R(0, 0, W, m + ov, [S.waist, S.waist, ro, ro]));
    add(R(ti, m - ov, W - 2 * ti, 1 - m + ov, [ro, ro, S.waist, S.waist]));
  };
  switch (d) {
    case '0':
      if (S.zero === 'texans') {
        // opt-in (Texans): top-left corner cut on the diagonal, bottom-right corner rounded, the others square
        const cutC = ro * 1.5, rr = ro * 2.2;
        add((g) => {
          g.moveTo(0, 0); g.lineTo(W - rr, 0);
          g.arc(W - rr, rr, rr, -Math.PI / 2, 0);
          g.lineTo(W, 1); g.lineTo(cutC, 1); g.lineTo(0, 1 - cutC); g.closePath();
        });
        sub(R(tv, th, W - 2 * tv, 1 - 2 * th, ri));
        break;
      }
      add(R(0, 0, W, 1, ro));
      sub(R(tv, th, W - 2 * tv, 1 - 2 * th, ri));
      break;
    case '1': {
      const { flag, base } = S.one;
      const bw = base ? (S.one.bw ?? tv + 0.2) : 0;
      const xc = Math.max(flag + tv / 2, bw / 2);
      width = Math.max(xc + tv / 2, xc + bw / 2);
      add(R(xc - tv / 2, 0, tv, 1, [0, rt, base ? 0 : rt, base ? 0 : rt]));
      if (flag) add(poly([[xc - tv / 2 + 0.02, 1], [xc - tv / 2, 1], [xc - tv / 2 - flag, 1 - flag * 0.85], [xc - tv / 2 - flag, 1 - flag * 0.85 - th * 0.8], [xc - tv / 2 + 0.02, 1 - th * 1.25]]));
      if (base) add(R(xc - bw / 2, 0, bw, th * 0.85, [rt, rt, rt, rt]));
      break;
    }
    case '2': {
      const w0 = S.twoWaist;
      add(R(0, w0, W, 1 - w0, [ro, ro, 0, 0]));
      sub(R(tv, w0 - e, W - 2 * tv, 1 - th - w0 + e, [ri, ri, 0, 0]));
      sub(rect(-e, w0 - e, tv + 2 * e, 1 - th - Math.min(S.hook, (1 - th - w0) * 0.45) - w0 + e));
      add(poly([[W - tv, w0 + 0.05], [W, w0 + 0.05], [W, w0 - 0.02], [tv * 1.35, th - 0.005], [0, th - 0.005], [0, th + 0.06]]));
      add(R(0, 0, W, th, [0, 0, rt, rt]));
      break;
    }
    case '3':
      body();
      sub(R(tv + ti, m + th / 2, W - 2 * tv - 2 * ti, 1 - th - m - th / 2, ri));
      sub(R(tv, th, W - 2 * tv, m - th / 2 - th, ri));
      if (S.termCut) {
        // slanted terminal cuts: the end hangs lower on the outside than at the counter
        const c = S.termCut, x1 = tv + ti + ri + e;
        const yO = 1 - th - hook * (1 + c / 2), yI = 1 - th - hook * (1 - c);
        sub(poly([[-e, m + th / 2], [x1, m + th / 2], [x1, yI], [tv + ti, yI], [-e, yO - (yI - yO) * (e / (tv + ti))]]));
        const bO = th + hookL * (1 + c / 2), bI = th + hookL * (1 - c);
        sub(poly([[-e, m - th / 2], [x1, m - th / 2], [x1, bI], [tv, bI], [-e, bO + (bO - bI) * (e / tv)]]));
      } else {
        sub(rect(-e, m + th / 2, tv + ri + e, 1 - th - hook - m - th / 2));
        sub(rect(-e, th + hookL, tv + ri + e, m - th / 2 - th - hookL));
      }
      sub(rect(-e, m - th / 2 - e, W * 0.3 + e, th + 2 * e));
      if (notch) sub(poly([[W + e, m + notch], [W - notch, m], [W + e, m - notch]]));
      break;
    case '4': {
      const sx = W - tv - W * 0.1, cb = 0.25;
      add(R(sx, 0, tv, 1, [rt, rt, rt, rt]));
      add(R(0, cb, W, th, [0, rt, rt, rt]));
      if (S.four === 'open') add(R(0, cb, tv, 1 - cb, [rt, rt, 0, 0]));
      else add(poly([[sx, 1], [sx + tv - rt, 1], [tv * 1.3, cb + th - 0.005], [0, cb + th - 0.005], [0, cb + th + 0.04]]));
      break;
    }
    case '5':
      add(R(0, 1 - th, W, th, [rt, rt * 2, rt, 0]));
      add(rect(0, m - th / 2, tv, 1 - m + th / 2));
      add(R(0, 0, W, m + th / 2, [0, ro, ro, ro]));
      sub(R(-e, th, W - tv + e, m - th / 2 - th, [0, ri, ri, 0]));
      add(R(0, th - 0.005, tv, hookL, [rt, rt, 0, 0]));
      break;
    case '6':
    case '9':
      add(R(0, 0, W, 1, ro));
      sub(R(tv, m + th / 2, W - tv + e, 1 - th - m - th / 2, [ri, 0, 0, ri]));
      add(R(W - tv, 1 - th - hook, tv, hook + 0.01, [0, 0, rt, rt]));
      sub(R(tv, th, W - 2 * tv, m - th / 2 - th, ri));
      break;
    case '7':
      add(R(0, 1 - th, W, th, [rt, rt, 0, S.seven === 'foot' ? 0 : rt]));
      if (S.seven === 'stem') add(poly([[W - tv, 1 - th], [W, 1 - th], [W * 0.62 + tv, 0], [W * 0.62, 0]]));
      else if (S.seven === 'foot') {
        const a = W * 0.42;
        add(R(0, 1 - th - 0.09, tv * 0.62, 0.1, [0, 0, 0, rt]));
        add(poly([[W - tv * 1.05, 1 - th + 0.005], [W, 1 - th + 0.005], [W, 1 - th - 0.06], [a + tv, 0.44], [a + tv, 0], [a, 0], [a, 0.4]]));
        add(rect(a - 0.06, 0, tv + 0.12, 0.13));
      } else add(poly([[W - tv * 1.1, 1 - th + 0.005], [W, 1 - th + 0.005], [W, 1 - th - 0.05], [W * 0.34 + tv * 1.12, 0], [W * 0.34, 0]]));
      break;
    case '8':
      body();
      sub(R(tv + ti, m + th / 2, W - 2 * tv - 2 * ti, 1 - th - m - th / 2, ri));
      sub(R(tv, th, W - 2 * tv, m - th / 2 - th, ri));
      if (notch) {
        sub(poly([[-e, m + notch], [notch, m], [-e, m - notch]]));
        sub(poly([[W + e, m + notch], [W - notch, m], [W + e, m - notch]]));
      }
      break;
    default:
      return null;
  }
  return { ops, width, rotate: d === '9' };
}

// ─── rendering ─────────────────────────────────────────────────────────

function drawDigitMask(ctx, D, S, x0, baseY, px) {
  ctx.save();
  ctx.translate(x0, baseY);
  ctx.scale(px, -px);
  if (S.slant) ctx.transform(1, 0, S.slant, 1, 0, 0);
  if (D.wide) ctx.scale(D.wide, 1);
  if (D.rotate) { ctx.translate(D.width / (D.wide || 1), 1); ctx.scale(-1, -1); }
  if (D.path) {
    ctx.translate(D.dx, 0);
    ctx.fill(new Path2D(D.path), 'evenodd');
  } else for (const [op, shape] of D.ops) {
    ctx.globalCompositeOperation = op === '+' ? 'source-over' : 'destination-out';
    ctx.beginPath();
    shape(ctx);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';
}

function tint(mask, color) {
  const c = cpuCanvas(mask.width, mask.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(mask, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/**
 * Renders a number in a numeral style.
 * colors: [fill, outline, outer outline]; o1/o2: outline widths as a fraction
 * of the digit height; shadow: { color, dx, dy } (fractions of height).
 * Returns { canvas, aspect, inkHeight } like letteringCanvas.
 */
// Textures printed into the face of the numbers on some sets
// Chiselled figures: every stroke is cut to a ridge along its middle, and each facet takes the fill (lit) or
// p.c (turned away from the light, which comes from the upper left; p.light: [x, y] toward it). p.d: the facets
// only run this far in from the edge (fraction of the height), leaving a flat face; default: to the ridge.
function bevelFace(ctx, W, H, px, sd, p) {
  if (!sd) return;
  const [lx, ly] = p.light || [-0.55, -0.83], d = p.d ? p.d * px : Infinity;
  // facet direction from the distance field, smoothed so curves shade evenly and corners keep a mitre
  const r = Math.max(1, Math.round(px * 0.006)), v = new Float32Array(W * H).fill(1);
  const at = (x, y) => sd[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = sd[y * W + x];
    if (s > 1.5 || -s > d + 1) continue;
    const gx = at(x + r, y) - at(x - r, y), gy = at(x, y + r) - at(x, y - r), l = Math.hypot(gx, gy) || 1;
    // 1 lit … 0 in shade
    let k = 0.5 + ((gx * lx + gy * ly) / l) * 2.2;
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    if (d !== Infinity) k += (1 - k) * Math.min(1, Math.max(0, -s - d + 0.5));
    v[y * W + x] = 1 - k;
  }
  for (let i = 0; i < W * H; i++) if (sd[i] > 1.5) v[i] = 0; else if (-sd[i] > d + 1) v[i] = 0;
  const h = p.c.replace('#', '');
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.drawImage(maskCanvas(v, W, H, [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))), 0, 0);
  ctx.restore();
}

export function numeralPattern(p) {
  if (!p) return null;
  // sd: signed distance (px) to the edge of the figures, negative inside
  return (ctx, W, H, px, sd = null) => {
    if (p.t === 'bevel') { bevelFace(ctx, W, H, px, sd, p); return; }
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = p.c;
    if (p.t === 'dots') {
      // perforated / dotted face (Patriots Nor'easter, Rams)
      const step = px * (p.step || 0.035), r = step * (p.r || 0.22);
      for (let y = step / 2; y < H; y += step) for (let x = ((y / step) % 2) * step / 2; x < W; x += step) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
    } else if (p.t === 'feathers') {
      // rows of small feather chevrons (Seahawks)
      const step = px * (p.step || 0.07);
      ctx.strokeStyle = p.c; ctx.lineWidth = step * 0.18;
      for (let y = 0, r = 0; y < H + step; y += step * 0.55, r++) {
        for (let x = (r % 2) * step / 2; x < W + step; x += step) {
          ctx.beginPath();
          ctx.moveTo(x - step * 0.3, y - step * 0.18); ctx.lineTo(x, y + step * 0.1); ctx.lineTo(x + step * 0.3, y - step * 0.18);
          ctx.stroke();
        }
      }
    } else if (p.t === 'lines') {
      const step = px * (p.step || 0.05);
      for (let y = 0; y < H; y += step) ctx.fillRect(0, y, W, step * (p.w || 0.35));
    } else if (p.t === 'spots') {
      let s = 7;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 260; i++) {
        const x = rnd() * W, y = rnd() * H, r = px * (0.012 + rnd() * 0.03);
        ctx.globalAlpha = 0.5 + rnd() * 0.5;
        ctx.beginPath(); ctx.ellipse(x, y, r * 1.3, r, rnd() * 3, 0, Math.PI * 2); ctx.fill();
      }
    } else if (p.t === 'perf') {
      // perforated twill: rows of small holes kept clear of the edge, full size at the foot (and the head, with
      // ends: 'both') and shrinking to nothing in between; shape 'tri' = triangles (Broncos), else round
      const step = px * (p.step || 0.042), r0 = step * (p.r || 0.24), m = px * (p.margin ?? 0.03), pad = (H - px) / 2;
      for (let row = 0, y = pad + step; y < H - pad - step / 2; row++, y += step * 0.87) {
        const t = (y - pad) / px, k = p.ends === 'both' ? Math.abs(t * 2 - 1) : t;
        const r = r0 * Math.min(1, Math.max(0, (k - (p.fade ?? 0.15)) / 0.45));
        if (r < 0.35) continue;
        for (let x = (row % 2) * step / 2; x < W; x += step) {
          const q = (y | 0) * W + (x | 0);
          if (sd && sd[q] > -(m + r)) continue;
          ctx.beginPath();
          if (p.shape === 'tri') { ctx.moveTo(x, y - r * 1.25); ctx.lineTo(x + r * 1.15, y + r * 0.8); ctx.lineTo(x - r * 1.15, y + r * 0.8); } else ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (p.t === 'engrave') {
      // banknote engraving: fine wavy lines on the slant, set in from the edge (Packers Stock Certificate)
      const step = px * (p.step || 0.021), lw = step * (p.w || 0.3), m = px * (p.margin ?? 0.03), A = px * 0.012;
      const lay = cpuCanvas(W, H), g = lay.getContext('2d');
      g.strokeStyle = p.c; g.lineWidth = lw;
      for (let y = -W * 0.3; y < H + W * 0.3; y += step) {
        g.beginPath();
        for (let x = 0; x <= W; x += 4) { const yy = y + x * (p.slope ?? 0.28) + A * Math.sin((x / px) * 9 + y / px * 3); x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
        g.stroke();
      }
      if (sd) { g.globalCompositeOperation = 'destination-in'; g.drawImage(maskCanvas(grow(sd, -m), W, H), 0, 0); }
      ctx.drawImage(lay, 0, 0);
    } else if (p.t === 'text') {
      // foil with a small repeated figure (Seahawks Rivalries "12"): c lettering, sheen = a lighter foil colour
      // sweeping across in soft diagonal bands
      if (p.sheen) {
        const g = ctx.createLinearGradient(0, 0, W, H * 0.8);
        for (const [t, a] of [[0, '00'], [0.18, '30'], [0.32, 'cc'], [0.42, '40'], [0.6, '00'], [0.74, '90'], [0.86, '20'], [1, '60']]) g.addColorStop(t, p.sheen + a);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      const step = px * (p.step || 0.06);
      ctx.fillStyle = p.c; ctx.font = `700 ${step * 0.78}px "Saira Condensed", "Arial Narrow", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let row = 0, y = step / 2; y < H; y += step * 0.8, row++) for (let x = (row % 2) * step * 0.45; x < W; x += step * 0.9) ctx.fillText(p.s || '12', x, y);
    } else if (p.t === 'weave') {
      // carbon fibre: 2x2 twill, read as fine diagonal ribs
      const cell = px * (p.step || 0.014);
      for (let j = 0; j * cell < H; j++) for (let i = 0; i * cell < W; i++) {
        if ((i + j) % 4 < 2) ctx.fillRect(i * cell, (j + 0.2) * cell, cell * 0.94, cell * 0.5);
        else { ctx.globalAlpha = 0.35; ctx.fillRect((i + 0.2) * cell, j * cell, cell * 0.5, cell * 0.94); ctx.globalAlpha = 1; }
      }
    } else if (p.t === 'gradient') {
      const g = ctx.createLinearGradient(0, H * 0.2, 0, H * 0.8);
      g.addColorStop(0, p.c + '00'); g.addColorStop(1, p.c);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  };
}

// The number as a stack of twill layers, bottom to top: drop shadow, outer
// outline, inner outline, face. Each layer is an alpha mask the size of the
// final canvas; the face may carry a printed pattern.
export function numeralLayers(text, colors, styleKey, { o1 = 0.05, o2 = 0.045, shadow = null, fillPattern = null, wide = 1, px = 300 } = {}) {
  const S = numeralStyle(styleKey) || numeralStyle('block');
  const chars = [...String(text)].filter((ch) => /\d/.test(ch));
  const digits = chars.map((ch, i) => digit(ch, S, i === 0 && chars.length > 1, wide));
  // space after each digit
  const gaps = chars.map((ch, i) => (i < chars.length - 1 ? S.gap + (S.kern?.[ch + chars[i + 1]] || 0) : 0));
  if (!digits.length) return null;
  const [fill, c1, c2] = colors;
  const w1 = c1 ? o1 * px : 0, w2 = c2 ? o2 * px : 0;
  const sh = shadow ? { dx: shadow.dx * px, dy: shadow.dy * px } : { dx: 0, dy: 0 };
  const pad = Math.ceil(w1 + w2 + Math.abs(sh.dx) + Math.abs(sh.dy) + px * 0.06);
  const adv = digits.reduce((a, D) => a + D.width, 0) + gaps.reduce((a, g) => a + g, 0);
  const slantPad = Math.abs(S.slant) * px;
  const W = Math.ceil(adv * px + slantPad + pad * 2), H = Math.ceil(px + pad * 2);

  let mask = cpuCanvas(W, H);
  const mctx = mask.getContext('2d');
  mctx.fillStyle = '#000';
  let x = pad + (S.slant < 0 ? slantPad : 0);
  const one = cpuCanvas(W, H);
  const octx = one.getContext('2d');
  octx.fillStyle = '#000';
  digits.forEach((D, i) => {
    // each digit on its own layer so one digit's erasers can't bite a neighbour
    octx.clearRect(0, 0, W, H);
    drawDigitMask(octx, D, S, x, pad + px, px);
    mctx.drawImage(one, 0, 0);
    x += (D.width + gaps[i]) * px;
  });

  // outlines are the digit grown by the outline widths, corners cut sharp as on the layer above
  // retrace the face: shapes drawn in pieces leave hairline seams in the alpha where they meet
  const loops = trace(alphaOf(mask), W, H), round = S.join === 'round';
  const a0 = growMitred(loops, W, H), sd = signedDistance(a0, W, H);
  mask = maskCanvas(a0, W, H);
  const layers = [];
  const grown = (r) => (round ? grow(sd, r) : growMitred(loops, W, H, r));
  const aOuter = w1 + w2 ? grown(w1 + w2) : a0;
  if (shadow) {
    const dx = Math.round(sh.dx), dy = Math.round(sh.dy);
    const shift = (from) => {
      const a = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
        const sx = xx - dx, sy = y - dy;
        if (sx >= 0 && sy >= 0 && sx < W && sy < H) a[y * W + xx] = from[sy * W + sx];
      }
      return a;
    };
    const a = shift(aOuter);
    if (shadow.edge) {
      // a hairline round the shadow (Titans Music City): the edge colour under a slightly smaller copy
      layers.push({ alpha: a, mask: maskCanvas(a, W, H), color: shadow.edge });
      const inner = shift(grow(signedDistance(aOuter, W, H), -(shadow.edgeW ?? 0.012) * px));
      layers.push({ alpha: inner, mask: maskCanvas(inner, W, H), color: shadow.color });
    } else layers.push({ alpha: a, mask: maskCanvas(a, W, H), color: shadow.color });
  }
  if (w2) layers.push({ alpha: aOuter, sd: signedDistance(aOuter, W, H), mask: maskCanvas(aOuter, W, H), color: c2 });
  if (w1) { const a = grown(w1); layers.push({ alpha: a, sd: signedDistance(a, W, H), mask: maskCanvas(a, W, H), color: c1 }); }
  const face = tint(mask, fill);
  if (S.inline) {
    // neon-tube numerals: a line of even width w along the middle of each stroke, one path a tube
    const g = face.getContext('2d');
    g.globalCompositeOperation = 'source-atop';
    g.strokeStyle = S.inline.c; g.lineCap = g.lineJoin = 'round';
    x = pad + (S.slant < 0 ? slantPad : 0);
    chars.forEach((ch, i) => {
      g.save();
      g.translate(x, pad + px); g.scale(px, -px); g.lineWidth = S.inline.w;
      for (const d of S.inline.paths[ch] || []) g.stroke(new Path2D(d));
      g.restore();
      x += (digits[i].width + gaps[i]) * px;
    });
  }
  if (fillPattern) fillPattern(face.getContext('2d'), W, H, px, sd);
  layers.push({ alpha: a0, sd, mask, color: fill, face });
  // inkW: width of the digits with their outlines, without the padding (back-number width cap)
  return { layers, W, H, aspect: W / H, inkHeight: px / H, px, inkW: adv * px + slantPad + 2 * (w1 + w2) };
}

export function numeralCanvas(text, colors, styleKey, opts = {}) {
  const L = numeralLayers(text, colors, styleKey, opts);
  if (!L) return null;
  const out = cpuCanvas(L.W, L.H);
  const ctx = out.getContext('2d');
  for (const l of L.layers) ctx.drawImage(l.face || tint(l.mask, l.color), 0, 0);
  return { canvas: out, aspect: L.aspect, inkHeight: L.inkHeight, layers: L.layers, px: L.px };
}
