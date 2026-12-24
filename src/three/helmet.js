import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { paintLogo, makeCanvas, stripeTotal, rng, drawLettering } from './paint.js';
import { fxStrip } from './graphics.js';
import { numeralCanvas, numeralStyle } from './numerals.js';
import { asset, loadGLB } from '../assets.js';
import { loadLogo } from './logos.js';

// Riddell SpeedFlex (tools/build_helmet.py → public/models/helmet.glb).
// The shell is painted per team (base colour, stripes, patterns) under a clear
// coat. Logos, numbers and the NFL shield are vinyl decals: they are wrapped
// onto the shell by distance along the surface, stop at the edges of vents and
// panel gaps, and take the shell's own normals, so reflections run through them.
//
// Helmet data used here (src/data/teams.js). Positions `u` run around the shell
// along the centre line: 0.13 rear bumper, 0.25 back, 0.5 crown, 0.72 brow.
//   shell       paint colour
//   finish      'gloss' | 'matte' | 'satin' | 'metallic' | 'chrome'
//               satin: metallic paint under a soft clear, between metallic and matte
//   stripe      [[colour | null, cm, grout?], ...] left to right, true width from
//               bumper to bumper; a third entry tiles the stripe with grout lines
//   stripeSpan  [from, to] in u
//   stripeWidth [[u, k], ...] scales the coloured bands along the shell, each about its own
//               middle (tapers, prongs that end in a point: k = 0)
//   stripeTip   cm over which the stripe closes to a point at its front end; a third entry
//               in stripe may also be a patterned fill of graphics.js, e.g. { t: 'knot', c }
//   stripeGap   [[u, k], ...] the same for the null bands: outer stripes that bow outward,
//               flare or meet
//   pattern     { t: 'triangles' | 'halftone' | 'leather' | 'tiger' | 'feathers', c }
//               halftone along: true = rows of dots front to back over the crown, biggest on
//               the centre line; feathers: tonal print on the crown, front / back = its width
//               in cm at the brow and at the crown
//   mask        facemask colour, null = no mask
//   maskStyle   '2BD' (skill players, default) | '2EG' (eye guards) | '3BD' (lineman cage)
//   maskFinish  'gloss' (powder coat, default) | 'metallic'
//   chinstrap   strap colour (default white, like the stock SpeedFlex strap)
//   cup         chin cup colour (default white)
//   logo        { img | t, size, at, side, faces, spear }: size = width in metres;
//               at = [up, back] offsets of the aim from the ear; also for drawn marks;
//               left = logo key of the artwork for the player's left side, used as it is
//               (marks with a letter, which isn't mirrored with the rest: Ravens);
//               spear = colour of a spear laid through the mark; turn = degrees, front up.
//               Marks listed in SPOTS below use the size, place and turn measured on the
//               real helmet instead of the data's; free: true switches that off
//   numbers, numAt    player number, in this colour: on each side at numAt (like logo.at),
//               or without numAt on the front and back, split by the stripe (PIT, NYG)
//   nameplate   { bg, fg, text } front bumper (default plain white, as the clubs' blank bumpers)
//   nameplate.rear    the same for the rear bumper (default blank, in the front's colour).
//               text ' ' leaves a bumper blank. Either also takes, in place of text,
//               font (a lettering key), img (a logo key) or stars: { n, c, points } (a row of stars)
//   rearText    { s, c, outline, font, h }: small letters over the shield at the back
//   rearLogo    { img | t, size, up }: a mark centred on the back of the shell
//   rearNumber  { c, outline, font, h, up }: the player's number centred on the back of
//               the shell; c = colour, outline = colour or list, h = height in metres
//               (default 0.036), font defaults to the player's; off unless set. split: true puts
//               one digit on each side of the stripe.
//               For both, up tilts the aim (0 = eye level, negative = lower).

const URL = 'public/models/helmet.glb';
const DETAIL_URL = asset('public/models/helmet_detail.png');

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const MASK_STYLES = ['2BD', '2EG', '3BD'];
let modelPromise = null;

// glTF UVs have v down, so canvases map unflipped
function canvasTexture(c, { srgb = true, flipY = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = flipY;
  t.anisotropy = 8;
  return t;
}

// A mark from public/logos; recolouring and outlines are handled by logos.js
const loadMark = (m) => (m?.img ? loadLogo(m.recolor || m.outline ? { img: m.img, recolor: m.recolor, outline: m.outline } : m.img) : null);

// ─── bumpers ───────────────────────────────────────────────────────────

const HEAVY = '"Helvetica Neue", "Arial Black", Arial, "Liberation Sans", sans-serif';

// Heavy upright lettering with capitals `h` px tall, narrowed to fit maxW
function lettering(ctx, text, x, y, h, fill, maxW, spacing) {
  ctx.save();
  ctx.fillStyle = fill;
  const px = h / 0.72;
  ctx.font = `900 ${px}px ${HEAVY}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${px * spacing}px`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const k = Math.min(1, maxW / Math.max(1, ctx.measureText(text).width));
  const ky = Math.max(k, 0.25 + 0.75 * k);             // long names get narrower before they get small
  ctx.translate(x + (px * spacing * k) / 2, y + (h * ky) / 2);
  ctx.scale(k, ky);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function starRow(ctx, { n = 4, c = '#ffffff', points = 5 }, x, y, h, maxW) {
  const step = Math.min(h * 1.5, maxW / n), R = Math.min(h / 2, step * 0.45);
  ctx.fillStyle = c;
  for (let i = 0; i < n; i++) {
    const cx = x + (i - (n - 1) / 2) * step;
    ctx.beginPath();
    for (let k = 0; k < points * 2; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / points, r = k % 2 ? R * (points > 5 ? 0.5 : 0.4) : R;
      ctx.lineTo(cx + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath(); ctx.fill();
  }
}

// one bumper face; `box` = where lettering goes: [x, y, cap height, max width, letter spacing]
function bumperTexture(W, H, spec, img, box) {
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = spec.bg || '#ffffff';
  ctx.fillRect(0, 0, W, H);
  const [x, y, h, maxW, spacing] = box;
  if (img?.image) {
    const wide = img.image.width / img.image.height, tall = wide < 3 ? 1.5 : wide < 4.2 ? 1.35 : 1.1;   // emblem, short or long name
    const k = Math.min((h * tall) / img.image.height, maxW / img.image.width);
    const w = img.image.width * k, hh = img.image.height * k;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img.image, x - w / 2, y - hh / 2, w, hh);
  } else if (spec.stars) starRow(ctx, spec.stars, x, y, h * 1.15, maxW);
  else if (spec.text && spec.font) drawLettering(ctx, spec.text, x, y, h * (spec.font === 'script' ? 1.5 : 1), 1, [spec.fg || '#101010'], spec.font);
  else if (spec.text) lettering(ctx, spec.text, x, y, h, spec.fg || '#101010', maxW, spacing);
  return canvasTexture(c);
}
// Front: 100 x 44 mm, u across, v down. The top bar of the facemask crosses below the lettering.
const frontTexture = (np, img) => bumperTexture(1024, 452, np, img, [512, 113, 96, 700, 0]);
// Rear: 312 x 38 mm, u from left to right as seen from behind
const rearTexture = (np, img) => bumperTexture(2048, 250, np.rear || { bg: np.bg }, img, [1024, 112, 96, 1000, 0.04]);

// The hard chin cup from the front: a raised rim, a plate moulded over the chin, vents in it, and a
// socket on each side where a strap is held. Height in grey; colour is the same picture washed out.
function cupRelief() {
  const W = 512, H = 340, c = makeCanvas(W, H), g = c.getContext('2d');
  const box = (x, y, w, h, r, tone, soft) => {
    g.filter = soft ? `blur(${soft}px)` : 'none';
    g.fillStyle = tone; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill();
  };
  g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, W, H);
  box(34, 30, W - 68, H - 60, 66, '#6e6e6e', 3);            // groove inside the rim
  box(41, 37, W - 82, H - 74, 60, '#a2a2a2', 3);
  box(146, 48, 220, 190, 54, '#d0d0d0', 5);             // plate over the chin
  for (const x of [186, 222, 258, 294, 330]) box(x - 7, 106, 10, 62, 5, '#2a2a2a', 1);
  for (const s of [-1, 1]) for (const [x, y, turn] of [[196, -106, 0.35], [150, 82, -0.5]]) {
    g.save(); g.translate(W / 2 + s * x, H / 2 + y); g.rotate(-s * turn);
    box(-34, -25, 68, 50, 12, '#dcdcdc', 2); box(-24, -15, 48, 30, 6, '#4a4a4a', 1);
    g.restore();
  }
  const height = canvasTexture(c, { srgb: false }), wash = makeCanvas(W, H), k = wash.getContext('2d');
  k.fillStyle = '#ffffff'; k.fillRect(0, 0, W, H);
  k.globalAlpha = 0.16; k.globalCompositeOperation = 'multiply'; k.drawImage(c, 0, 0);
  return { height, colour: canvasTexture(wash) };
}

// Small flag for the back of the shell, opposite the NFL shield
let flagCanvas = null;
function usFlag() {
  if (flagCanvas) return flagCanvas;
  const c = (flagCanvas = makeCanvas(380, 200));
  const ctx = c.getContext('2d');
  for (let i = 0; i < 13; i++) {
    ctx.fillStyle = i % 2 ? '#ffffff' : '#b22234';
    ctx.fillRect(0, (i * 200) / 13, 380, 200 / 13 + 1);
  }
  ctx.fillStyle = '#2b2d5e';
  ctx.fillRect(0, 0, 152, (200 * 7) / 13);
  ctx.fillStyle = '#ffffff';
  for (let r = 0; r < 9; r++) {
    for (let k = 0; k < (r % 2 ? 5 : 6); k++) {
      ctx.beginPath();
      ctx.arc(12.7 + 25.3 * k + (r % 2 ? 12.7 : 0), 10.8 + r * 10.8, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return c;
}

// ─── shell paint ───────────────────────────────────────────────────────
// The shell's UVs are an equidistant chart around an axis through the crown:
// distance from the middle of the canvas is the angle from that axis. Positions
// on the shell are given as `a`, the angle around the ears (0 = crown axis,
// + toward the brow), and `d`, the angle out to either side (+ = player's left).

const RAD = Math.PI / 180;

class ShellPainter {
  constructor(meta, size) {
    this.S = size;
    this.tilt = meta.tilt;
    this.k = size / 2 / meta.thmax;                  // px per degree
    const cl = meta.centerline_r;
    this.radius = (a) => {                           // metres, along the centre line
      if (a <= cl[0][0]) return cl[0][1];
      for (let i = 1; i < cl.length; i++) {
        if (a <= cl[i][0]) {
          const [a0, r0] = cl[i - 1], [a1, r1] = cl[i];
          return r0 + ((r1 - r0) * (a - a0)) / (a1 - a0);
        }
      }
      return cl[cl.length - 1][1];
    };
  }

  span(u) { return (u - 0.5) * 360 + this.tilt; }

  // canvas position of (a, d), degrees
  at(a, d) {
    const ca = Math.cos(a * RAD), sa = Math.sin(a * RAD), cd = Math.cos(d * RAD), sd = Math.sin(d * RAD);
    const x = sd, y = cd * sa;
    const r = (Math.acos(Math.min(1, Math.max(-1, cd * ca))) / RAD) * this.k;
    const n = Math.hypot(x, y) || 1;
    return [this.S / 2 + (r * x) / n, this.S / 2 - (r * y) / n];
  }

  // sideways angle of a point x cm off the centre line
  side(a, cm) { return Math.asin(Math.min(1, Math.max(-1, cm / 100 / this.radius(a)))) / RAD; }

  poly(ctx, pts) {
    ctx.beginPath();
    pts.forEach(([a, d], i) => { const [x, y] = this.at(a, d); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.closePath();
  }

  // band from a0 to a1 between two edges, each cm off the centre line as a function of a
  band(ctx, a0, a1, x0, x1, step = 1.5) {
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step));
    const L = [], R = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      L.push([a, this.side(a, x0(a))]); R.push([a, this.side(a, x1(a))]);
    }
    this.poly(ctx, [...L, ...R.reverse()]);
    ctx.fill();
  }

  // round dot of radius cm
  dot(ctx, a, d, cm) {
    const r = cm / 100 / 0.14 / RAD;
    const pts = [];
    for (let i = 0; i < 14; i++) {
      const t = (i / 14) * Math.PI * 2;
      pts.push([a + (r * Math.cos(t)) / Math.max(0.2, Math.cos(d * RAD)), d + r * Math.sin(t)]);
    }
    this.poly(ctx, pts);
    ctx.fill();
  }

  line(ctx, a0, a1, d) {
    ctx.beginPath();
    for (let a = a0; a <= a1; a += 2) { const [x, y] = this.at(a, d); a === a0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
    ctx.stroke();
  }

  // [[u, k], ...] → smooth function of a (constant beyond the ends)
  profile(keys) {
    if (!keys?.length) return () => 1;
    const K = keys.map(([u, k]) => [this.span(u), k]).sort((p, q) => p[0] - q[0]);
    return (a) => {
      if (a <= K[0][0]) return K[0][1];
      for (let i = 1; i < K.length; i++) {
        if (a <= K[i][0]) {
          const t = (a - K[i - 1][0]) / (K[i][0] - K[i - 1][0]);
          return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * (0.5 - 0.5 * Math.cos(Math.PI * t));
        }
      }
      return K[K.length - 1][1];
    };
  }
}

// Where the clubs lay their marks: width in metres, [up, back] of the aim and the turn in
// degrees (front end up), measured on product photos of the real helmets. These win over
// size and at in the team data, for every colour of the mark; logo.free: true keeps the
// data's own values. The last entry says which way the artwork points.
const SPOTS = {
  ARI: [0.176, 0.52, 0.60, 28, 'right'], ATL: [0.192, 0.53, 0.25, -6, 'right'], BAL: [0.219, 0.72, -0.11, 7, 'right'],
  BAL_purple: [0.210, 0.72, -0.11, 7, 'right'], BAL_dark: [0.125, 0.58, 0.20, 8],
  BUF: [0.203, 0.56, 0.17, 20, 'right'], CAR: [0.229, 0.52, 0.70, 18, 'right'], CHI: [0.115, 0.78, -0.06, 10],
  DAL: [0.156, 0.93, 0.12, 11], DEN: [0.224, 0.63, 0.45, 27, 'right'], DET: [0.188, 0.47, 0.30, 16, 'right'],
  GB: [0.144, 0.63, 0.18, 8], HOU: [0.185, 0.37, 0.34, 12, 'right'], IND: [0.104, 0.62, 0.09, 16],
  JAX: [0.170, 0.58, 0.40, 23, 'right'], KC: [0.154, 0.62, 0.14, 4], LAC: [0.250, 0.85, 0.0, 8, 'right'],
  LV: [0.105, 0.18, 0.08, 6], MIA: [0.164, 0.65, 0.17, -12, 'right'], NE: [0.234, 0.59, 0.63, 29, 'right'],
  NO: [0.113, 0.50, 0.24, 12], NYG: [0.100, 0.48, 0.24, 10], NYJ_word: [0.232, 1.0, 0.22, 14],
  PIT: [0.110, 0.38, 0.29, 8], SEA: [0.199, 0.40, 0.63, 27, 'right'], SEA_90_helmet: [0.165, 0.20, 1.15, 14, 'right'], SF: [0.148, 0.60, 0.06, 6],
  TB: [0.150, 0.51, 0.30, 12, 'right'], WAS: [0.156, 0.67, 0.06, 9],
  // drawn for this shell by research/trace_helmet_marks.py, which prints these numbers
  PHI_wing: [0.327, 0.60, -0.27, 0, 'right'], PHI_wing_kelly: [0.332, 0.60, -0.27, 0, 'right'],
  MIN_horn: [0.216, 0.17, 0.85, 0, 'right'], MIN_horn_classic: [0.214, 0.17, 0.85, 0, 'right'], MIN_horn_riv: [0.214, 0.17, 0.85, 0, 'right'],
  LAR_horn: [0.405, 0.45, 0.25, 0, 'right'], BUF_charge: [0.368, 0.50, 0.42, 0, 'right'],
};

// Tiger stripes, one side, traced on the shell: the front edge from the centre line
// down to the point, then the back edge up again. Points are degrees from the crown
// [sideways, forward]; the other side mirrors them.
const TIGER = [
  [[[0, 78], [19, 74.8], [36.5, 71.8], [47, 69.1], [57, 67.2], [66, 66.3], [75.5, 64]], [[68, 62.6], [61.5, 62], [53.7, 62.4], [44.2, 63.2], [35.2, 64], [22, 65.2], [0, 66]]],
  [[[0, 56], [10.5, 53.8], [24.7, 49.8], [32.7, 47.5], [42.2, 46], [51.3, 45.6], [59.3, 46.2], [68.7, 47.8], [80, 51.4]], [[74.6, 42.8], [65.4, 39.4], [56.6, 38.2], [47.5, 38], [38.4, 39], [27.6, 41.8], [14.5, 46.2], [0, 48]]],
  [[[0, 34], [9, 33.3], [18.7, 31.4], [30.8, 27.3], [40.4, 24.5], [51.1, 22.7], [61.9, 21.8], [73.2, 21.4], [83, 22.4]], [[78.5, 17], [70.3, 13.6], [62, 12.1], [50.8, 12], [41.2, 13.4], [32.2, 16], [20.1, 19.4], [9, 20.8], [0, 21]]],
  [[[0, 2.5], [13.6, 0], [24, -3.8], [39.3, -7.4], [52.2, -10.8], [63.8, -14.4], [76, -18.4], [87, -22.2], [99.5, -25], [110.4, -23], [121, -14]], [[111.6, -31.6], [99.5, -43], [86.2, -47.5], [77, -42], [69, -34.8], [59.7, -27.6], [49.8, -21.2], [38.1, -15.6], [24.5, -11], [13, -7], [0, -5]]],
  [[[0, -25], [14, -26.4], [25.9, -33], [38, -44], [52, -57], [66, -66], [80, -70.5], [94, -67.5]], [[84, -77.5], [68, -80], [50, -73], [36, -61], [23, -47], [11, -39], [0, -37]]],
  [[[0, -58], [14, -61], [27, -71], [40, -84], [55, -95]], [[38, -98], [24, -88], [11, -77], [0, -74]]],
];

const PATTERNS = {
  // Broncos: a line of small arrowheads down the back of the crown
  triangles(P, g) {
    for (let u = 0.2675; u < 0.5; u += 0.022) {        // from the ledge up: the number sits below it
      const a = P.span(u), w = P.side(a, 1.12);
      P.poly(g, [[a + 6.1, 0], [a - 3.7, w], [a - 3.7, -w]]);
      g.fill();
    }
  },
  // dots that grow toward the back of the shell, or (along) toward the centre line
  halftone(P, g, { along }) {
    const step = 4.4, [u0, u1] = along ? [0.1, 0.76] : [0.1, 0.5], out = along ? 46 : 84;
    const n = Math.round(out / (step * 0.866));
    for (let row = -n; row <= n; row++) {
      const d = row * step * 0.866, sa = step / Math.max(0.25, Math.cos(d * RAD));
      for (let a = P.span(u0) + (Math.abs(row) % 2) * sa * 0.5; a < P.span(u1); a += sa) {
        const k = along ? 1 - Math.abs(d) / out : 1 - (a - P.span(0.12)) / (P.span(0.5) - P.span(0.12));
        const r = 0.46 * Math.min(1, Math.max(0, k)) ** 0.8;
        if (r > 0.03) P.dot(g, a, d, r);
      }
    }
  },
  tiger(P, g) {
    for (const [front, back] of TIGER) {
      for (const s of [1, -1]) {
        const at = ([x, y]) => new THREE.Vector2(P.S / 2 + s * x * P.k, P.S / 2 - y * P.k);
        const edge = (pts) => new THREE.SplineCurve(pts.map(at)).getPoints(pts.length * 6);
        const tip = front[front.length - 1];
        g.beginPath();
        [...edge(front), ...edge([tip, ...back])].forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.lineTo(P.S / 2 - s, at(back[back.length - 1]).y); g.lineTo(P.S / 2 - s, at(front[0]).y);   // no seam
        g.closePath();
        g.fill();
      }
    }
  },
  // Seahawks: a tone-on-tone band of paired feathers that narrows over the crown
  feathers(P, g, { front = 9, back = 5 }) {
    const a1 = P.span(0.8), a0 = P.span(0.32), da = 3.3, step = 1.12;
    const half = (a) => (back + ((front - back) * (a - a0)) / (a1 - a0)) / 2;
    g.globalAlpha = 0.34;
    P.band(g, a0, a1, (a) => -half(a), half);
    g.globalAlpha = 0.8;
    for (let a = a1, row = 0; a > a0; a -= da, row++) {
      const n = Math.ceil(half(a) / step);
      for (let i = -n; i <= n; i++) {
        const x = (i + (row % 2) / 2) * step;
        if (Math.abs(x) > half(a) - 0.5) continue;
        for (const s of [1, -1]) {                         // two leaves, tips up and out
          P.poly(g, [[a - 1.5, 0.05], [a - 0.5, 0.42], [a + 1.6, 0.5], [a + 0.7, 0.1]].map(([q, c]) => [q, P.side(a, x + s * c)]));
          g.fill();
        }
      }
    }
    g.globalAlpha = 1;
  },
};

function paintStripe(P, g, helmet, mono) {
  const { stripe } = helmet;
  const [s0, s1] = helmet.stripeSpan || [0.1, 0.73];
  const a0 = P.span(s0), a1 = P.span(s1);
  const fw = P.profile(helmet.stripeWidth), fg = P.profile(helmet.stripeGap);
  // pointed front end: every edge runs parallel to the outer one as it closes to the tip
  const tip = helmet.stripeTip || 0, whole = stripeTotal(stripe) / 2;
  const close = (a, x) => {
    if (!tip) return x;
    const t = ((a1 - a) * RAD * P.radius(a) * 100 - (whole - Math.abs(x)) * 1.7) / tip;
    return t >= 1 ? x : t <= 0 ? 0 : x * (1 - (1 - t) ** 2);
  };
  // Band edges, cm. Every band keeps its place (its middle moves only with the
  // gaps inside it) while its own width is scaled.
  const half = stripeTotal(stripe) / 2;
  let x = -half;
  const L = stripe.map(([col, w]) => { const b = { col, x0: x, x1: x + w }; x += w; return b; });
  // how far gaps between the centre line and `at` push it outward
  const push = (at, k) => {
    let s = 0;
    for (const b of L) {
      if (b.col) continue;
      const lo = Math.max(b.x0, Math.min(0, at)), hi = Math.min(b.x1, Math.max(0, at));
      if (hi > lo) s += (hi - lo) * (k - 1);
    }
    return Math.sign(at) * s;
  };
  stripe.forEach(([col, , grout], i) => {
    if (!col) return;
    const { x0, x1 } = L[i], m = (x0 + x1) / 2;
    const pos = helmet.stripeGap ? (a) => m + push(m, fg(a)) : () => m;
    // solid sets scale as one, about the centre line; bands with gaps about their own middle
    const solid = helmet.stripeWidth && !stripe.some((b) => !b[0]);
    const e0 = solid ? (a) => x0 * fw(a) : (a) => pos(a) - ((x1 - x0) / 2) * fw(a);
    const e1 = solid ? (a) => x1 * fw(a) : (a) => pos(a) + ((x1 - x0) / 2) * fw(a);
    g.fillStyle = mono || col;
    if (tip) P.band(g, a0, a1, (a) => close(a, e0(a)), (a) => close(a, e1(a)), 0.25);
    else P.band(g, a0, a1, e0, e1);
    if (grout?.t && !mono) {
      // a patterned fill, drawn flat as on the cloth and laid on row by row
      const s = [0];
      for (let a = a0; a < a1; a += 0.1) s.push(s[s.length - 1] + 0.1 * RAD * P.radius(a) * 100);
      const end = tip ? (whole - x1) * 1.7 + tip * 0.45 : 0, len = s[s.length - 1] - end, w = x1 - x0;
      const strip = fxStrip([null, w, { ...grout, bg: col }], len, 90);
      const v = makeCanvas(strip.height, strip.width), vg = v.getContext('2d');
      vg.translate(0, strip.width); vg.rotate(-Math.PI / 2); vg.drawImage(strip, 0, 0);
      for (let i = 1; i < s.length && s[i - 1] < len; i++) {
        const a = a0 + i * 0.1, [l, y1] = P.at(a, P.side(a, e0(a))), [r] = P.at(a, P.side(a, e1(a))), y0 = P.at(a - 0.1, 0)[1];
        const h = ((s[i] - s[i - 1]) / len) * v.height;
        g.drawImage(v, 0, v.height - (s[i] / len) * v.height, v.width, h, l, Math.min(y0, y1), r - l, Math.abs(y1 - y0) + 0.7);
      }
    } else if (grout && !mono) {
      // grout lines across the stripe every 1.25 cm
      g.fillStyle = grout;
      for (let a = a0; a < a1;) {
        const da = 0.0125 / P.radius(a) / RAD;
        P.band(g, a, a + da * 0.16, e0, e1);
        a += da;
      }
    }
  });
}

// Packers 1923: a painted leather hat. Eight strips of lighter hide run out from the crown to
// a seam round the head at brow height, all stitched in cream (packers.com photos, Dec 13 2026).
// How far the stripe reaches from the centre line at the back of the shell, at height y (metres)
function stripeEdge({ stripe, stripeGap }, y) {
  if (!stripe) return 0;
  const u = 0.5 + (Math.atan2(y, 0.13) / RAD - 90) / 360, half = stripeTotal(stripe) / 2;
  const K = [...(stripeGap || [[0, 1]])].sort((p, q) => p[0] - q[0]);
  let k = K[0][1];
  for (let i = 1; i < K.length; i++) if (u > K[i - 1][0]) k = K[i - 1][1] + (K[i][1] - K[i - 1][1]) * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (u - K[i - 1][0]) / (K[i][0] - K[i - 1][0]))));
  let x = 0, gaps = 0;
  for (const [c, w] of stripe) { if (!c) gaps += Math.max(0, Math.min(x + w, half) - x); x += w; if (x >= half) break; }
  return (half + gaps * (k - 1)) / 100;
}

function paintLeather(P, g, { c = '#6B4025', stitch = '#D9C6A2', w = 2.7 }) {
  const cm = P.k / 14 / RAD, r = rng(4), R = 13.5, seam = 4.8;
  const at = (t, f) => {                                 // t from the crown, f round from the front, degrees
    const x = Math.sin(t * RAD) * Math.sin(f * RAD), y = Math.sin(t * RAD) * Math.cos(f * RAD), z = Math.cos(t * RAD);
    return P.at(Math.atan2(y, z) / RAD + P.tilt, Math.asin(x) / RAD);
  };
  const path = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
  const low = (f) => Math.acos(seam / (R - 2 * Math.sin(f * RAD) ** 2)) / RAD;   // the head is narrower than long
  const thread = (pts) => {
    path(pts);
    g.setLineDash([]); g.strokeStyle = 'rgba(30,15,8,0.55)'; g.lineWidth = 0.2 * cm; g.stroke();
    g.setLineDash([0.34 * cm, 0.13 * cm]); g.strokeStyle = stitch; g.lineWidth = 0.1 * cm; g.stroke();
    g.setLineDash([]);
  };
  const strip = (f, t0) => {
    const L = [], M = [], n = 40;
    for (let i = 0; i <= n; i++) {
      const t = t0 + ((low(f) - t0) * i) / n, h = (w / 2 / (R * Math.sin(Math.max(t, 1) * RAD))) / RAD;
      L.push([t, -h]); M.push([t, h]);
    }
    const edge = (E, k) => E.map(([t, h]) => at(t, f + h * k));
    path([...edge(L, 1), ...edge(M, 1).reverse()]);
    g.closePath(); g.fillStyle = c; g.fill();
    thread(edge(L, 0.86)); thread(edge(M, 0.86));
  };
  for (const f of [45, 90, 135, 225, 270, 315]) strip(f, 13);
  const half = () => w / 2 + 0.15, x = (k) => (a) => k * half() * 0.88;
  const a0 = P.tilt - low(180), a1 = P.tilt + low(0);
  g.fillStyle = c;
  P.band(g, a0, a1, (a) => -half(a), half);
  for (const k of [-1, 1]) { const E = []; for (let a = a0; a <= a1; a += 1) E.push(P.at(a, P.side(a, x(k)(a)))); thread(E); }
  const ring = [];
  for (let f = 0; f <= 360; f += 3) ring.push(at(low(f), f));
  thread(ring);
  // worn hide: soft mottling and a few dark spots
  for (let i = 0; i < 5000; i++) {
    g.globalAlpha = 0.02 + r() * 0.04;
    g.fillStyle = r() > 0.45 ? '#1E0E07' : '#A9764C';
    g.beginPath();
    g.ellipse(r() * P.S, r() * P.S, 4 + r() * 26, 3 + r() * 14, r() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#1E0E07';
  for (let i = 0; i < 46; i++) { g.globalAlpha = 0.25 + r() * 0.3; g.beginPath(); g.arc(r() * P.S, r() * P.S, (0.08 + r() * 0.17) * cm, 0, Math.PI * 2); g.fill(); }
  g.globalAlpha = 1;
}

// Returns { map, mr }: colour canvas and, for metallic paints, a canvas that
// keeps stripes out of the metal (roughness in G, metalness in B).
function paintShell(helmet, meta, metallic) {
  const { stripe, pattern } = helmet;
  const draw = PATTERNS[pattern?.t];
  if (!stripe && !draw && pattern?.t !== 'leather') return {};
  const P = new ShellPainter(meta, 2048);
  const layer = (base, mono) => {
    const c = makeCanvas(P.S, P.S), g = c.getContext('2d');
    g.fillStyle = base;
    g.fillRect(0, 0, P.S, P.S);
    if (pattern?.t === 'leather' && !mono) paintLeather(P, g, pattern);
    if (draw && !(mono && pattern.t === 'feathers')) { g.fillStyle = mono || pattern.c; draw(P, g, pattern); }
    if (stripe) paintStripe(P, g, helmet, mono);
    return c;
  };
  return { map: layer(helmet.shell, null), mr: metallic ? layer('rgb(255,255,255)', 'rgb(255,190,0)') : null };
}

// ─── paint finishes ────────────────────────────────────────────────────
// gloss: urethane clear over solid colour; matte: flat clear; satin / metallic:
// flake base coat under a soft / glossy clear; chrome: metallised film.
const FINISH = {
  gloss: { roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, flake: 0, peel: 1 },
  matte: { roughness: 0.62, metalness: 0, clearcoat: 0, clearcoatRoughness: 0, flake: 0, peel: 0 },
  satin: { roughness: 0.5, metalness: 0.62, clearcoat: 0.35, clearcoatRoughness: 0.42, flake: 0.05, peel: 0 },
  metallic: { roughness: 0.36, metalness: 0.68, clearcoat: 1, clearcoatRoughness: 0.03, flake: 0.075, peel: 1 },
  chrome: { roughness: 0.09, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.02, flake: 0, peel: 0.6 },
};

// Every material of the helmet is a stock one with a few lines added. All of them take the occlusion baked
// into the model (tools/build_helmet.py), which is what makes the inside dark and seats the face in it.
// The patterns are worked out on the helmet itself (metres), so they need no UVs, and fade before they alias.

// Along a silhouette the interpolated normal tips past the edge and the clear coat
// turns into a mirror for a pixel here and there. Hold it just short of that.
const GRAZE = `
{
  vec3 v = normalize(vViewPosition);
  normal = normalize(normal + v * max(0., .16 - dot(normal, v)));
  #ifdef USE_CLEARCOAT
  clearcoatNormal = normalize(clearcoatNormal + v * max(0., .16 - dot(clearcoatNormal, v)));
  #endif
}`;

const NOISE = `
varying vec3 vShell; varying float vAo;
vec3 hHash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
vec3 hNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hHash(i), hHash(i + vec3(1,0,0)), f.x), mix(hHash(i + vec3(0,1,0)), hHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hHash(i + vec3(0,0,1)), hHash(i + vec3(1,0,1)), f.x), mix(hHash(i + vec3(0,1,1)), hHash(i + vec3(1,1,1)), f.x), f.y), f.z) - .5;
}`;

// The floodlights behind have no shadow map, so occlusion takes most of the direct light away too.
const OCCLUDED = `#include <aomap_fragment>
  float hAo = vAo * vAo * (3. - 2. * vAo);
  reflectedLight.indirectDiffuse *= vAo;
  reflectedLight.indirectSpecular *= hAo;
  reflectedLight.directDiffuse *= mix(1., vAo, .7);
  reflectedLight.directSpecular *= mix(1., hAo, .8);
  #ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= hAo;
  clearcoatSpecularDirect *= mix(1., hAo, .8);
  #endif`;

// edits: pars (declarations), start (first thing), normal, coat (after the clear coat's normal), light (material set up)
function finish(mat, key, { pars = '', start = '', normal = '', coat = '', light = '', map = '#include <map_fragment>' } = {}, uniforms = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float ao; varying vec3 vShell; varying float vAo;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShell = position; vAo = ao;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${NOISE}\n${pars}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${start}`)
      .replace('#include <map_fragment>', map)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nfloat hPx = length(fwidth(vShell));\n${normal}`)
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>\n${coat}${GRAZE}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${light}`)
      .replace('#include <aomap_fragment>', OCCLUDED);
  };
  mat.customProgramCacheKey = () => `helmet-${key}`;
}

const LOOKS = {
  // Sprayed paint: flake in the base coat, orange peel and a slight sag in the clear, and the haze
  // of a helmet that has been worn and buffed. It only shows inside a highlight.
  paint: {
    pars: 'uniform float uFlake, uPeel, uWear;',
    normal: `
if (uFlake > 0.) {
  float k = 1. - smoothstep(.00030, .0011, hPx);
  if (k > 0.) normal = normalize(normal + (hHash(floor(vShell / .00042) + 71.) - .5) * uFlake * 2. * k * metalnessFactor);
}`,
    coat: `
float hWear = 0.;
#ifdef USE_CLEARCOAT
{
  float near = 1. - smoothstep(.0006, .0018, hPx), mid = 1. - smoothstep(.0020, .0060, hPx);
  vec3 soft = hNoise(vShell / .013);
  clearcoatNormal = normalize(clearcoatNormal + (hNoise(vShell / .0026) * .0065 * near + soft * .0075 * mid) * uPeel);
  hWear = uWear * max(0., hNoise(vShell / .055).x + soft.y * .35) * .16;
}
#endif`,
    light: `
#ifdef USE_CLEARCOAT
material.clearcoatRoughness = min(material.clearcoatRoughness + hWear, 1.);
#endif`,
  },
  // vinyl-dipped steel: thick, soft and not quite even
  dipped: {
    coat: `
{
  float k = 1. - smoothstep(.0008, .0030, hPx);
  vec3 run = hNoise(vShell / .0052) * .085 + hNoise(vShell / .0014) * .030;
  normal = normalize(normal + run * k); clearcoatNormal = normalize(clearcoatNormal + run * k);
}`,
  },
  // moulded plastic with a fine spark-eroded grain
  moulded: {
    normal: 'normal = normalize(normal + hNoise(vShell / .00085) * .045 * (1. - smoothstep(.0003, .0011, hPx)));',
  },
  smooth: {},
  // Padding: brushed mesh over foam. Walls seen exactly edge-on are slivers without a usable depth, which
  // flicker through the shell as single light pixels: leave those out.
  soft: {
    start: 'if (abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition))) < .03) discard;',
    normal: `
{
  vec3 w = hNoise(vShell / .0011);
  float k = 1. - smoothstep(.0004, .0016, hPx);
  normal = normalize(normal + (w * .16 + hNoise(vShell / .012) * .10) * k);
  diffuseColor.rgb *= 1. + w.x * .16 * k;
}`,
  },
  // Webbing: dark between the yarns, a line of lockstitch down each side. UVs: u across, v along in strap widths.
  webbing: {
    normal: `
{
  float u = abs(vNormalMapUv.x - .5), mm = vNormalMapUv.y * 16.5, k = 1. - smoothstep(.0005, .0018, hPx);
  diffuseColor.rgb *= mix(1., mix(.62, 1.04, smoothstep(.55, .98, mapN.z)), k);
  float row = 1. - smoothstep(.022, .034, abs(u - .355)), pitch = abs(fract(mm / 3.0) - .5);
  float thread = row * (1. - smoothstep(.36, .42, pitch)), hole = row * smoothstep(.40, .46, pitch);
  diffuseColor.rgb *= mix(1., mix(1., .80, thread) * mix(1., .42, hole), k);
  normal = normalize(normal + normalize(vViewPosition) * thread * .3 * k);
}`,
  },
  // Vinyl: nothing outside the film (mip levels would smear its edge otherwise), and the step of its edge
  // catches the light through the clear coat.
  film: {
    map: 'if (vMapUv.x < 0. || vMapUv.x > 1. || vMapUv.y < 0. || vMapUv.y > 1.) discard;\n#include <map_fragment>',
    coat: `
#ifdef USE_CLEARCOAT
{
  vec2 g = vec2(dFdx(diffuseColor.a), dFdy(diffuseColor.a)) * (1. - smoothstep(.0008, .0022, hPx));
  clearcoatNormal = normalize(clearcoatNormal - vec3(g, 0.) * .35);
}
#endif`,
  },
};

// ─── vinyl ─────────────────────────────────────────────────────────────

// A hair of darker edge where the film meets the paint.
const vinylCache = new WeakMap();
function vinyl(tex) {
  const img = tex?.image;
  if (!img || !img.width) return tex;
  if (vinylCache.has(img)) return vinylCache.get(img);
  const s = Math.min(1, 1536 / Math.max(img.width, img.height));
  const w = Math.max(2, Math.round(img.width * s)), h = Math.max(2, Math.round(img.height * s));
  const pad = 4;
  const c = makeCanvas(w + pad * 2, h + pad * 2);
  const ctx = c.getContext('2d');
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = Math.max(1, w / 450);
  ctx.drawImage(img, pad, pad, w, h);
  ctx.shadowColor = 'transparent';
  ctx.drawImage(img, pad, pad, w, h);
  const t = canvasTexture(c, { flipY: tex.flipY });
  t.colorSpace = tex.colorSpace;
  t.userData.padFrac = [pad / c.width, pad / c.height];
  vinylCache.set(img, t);
  return t;
}

// ─── model ─────────────────────────────────────────────────────────────

// Which material each part of the file is drawn with. Parts that share one become a
// single mesh; the soft and dark parts are told apart by a colour per vertex.
const DRAWN = {
  liner: ['soft', '#0d0e10'], pad: ['soft', '#1a1b1e'], cuppad: ['soft', '#2a2b2e'],
  jawpad: ['soft', '#dfe0df'], clippad: ['soft', '#55585c'], button: ['metal'], screw: ['metal'],
};

// The file's geometry (quantised, with a transform per mesh) as plain floats in
// metres, merged into one mesh per material. Facemasks and the rear port stay on
// their own, they are switched on and off.
// How the helmet is worn. It was modelled tipped back on the head; on a player it sits level: the front edge stays a
// finger above the brows, the crown stands well over the eyes and the back edge clears the collar. The shell with
// everything on it turns about its front edge; the chin cup stays on the chin and the straps stretch between the two.
const WEAR = { pitch: 9, pivot: [0.033, 0.13], shift: [0, 0.006], chin: 0.009 };   // degrees; [up, forward] and up in metres
const WORN = (() => {
  const [y, z] = WEAR.pivot, [dy, dz] = WEAR.shift;
  return new THREE.Matrix4().makeTranslation(0, y + dy, z + dz).multiply(new THREE.Matrix4().makeRotationX((WEAR.pitch * Math.PI) / 180)).multiply(new THREE.Matrix4().makeTranslation(0, -y, -z));
})();
// moves the chin cup and the near end of the straps to the chin, in the helmet's own space
function toChin(P, N) {
  const back = WORN.clone().invert(), p = new THREE.Vector3(), q = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < P.length; i += 3) {
    const w = 1 - THREE.MathUtils.smoothstep(Math.abs(P[i]), 0.05, 0.1); if (!w) continue;
    q.copy(p.fromArray(P, i)); q.y += WEAR.chin; q.applyMatrix4(back);
    m.copy(n.fromArray(N, i)).transformDirection(back);
    p.lerp(q, w).toArray(P, i); n.lerp(m, w).normalize().toArray(N, i);
  }
}

function assemble(root) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3(), sets = new Map();
  let shell = null;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const [name, key] = o.name.split('__');
    const [mat, tint] = DRAWN[key] || [key];
    const g = o.geometry, { position: src, normal: nor, uv, color } = g.attributes, n = src.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), O = new Float32Array(n);
    const nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(src, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3);
      v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize().toArray(N, i * 3);
      if (uv) { U[i * 2] = uv.getX(i); U[i * 2 + 1] = uv.getY(i); }
      O[i] = color.getX(i);
    }
    if (['cup', 'cuppad', 'strap'].includes(key)) toChin(P, N);
    const f = new THREE.BufferGeometry();
    f.setAttribute('position', new THREE.BufferAttribute(P, 3));
    f.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    f.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    f.setAttribute('ao', new THREE.BufferAttribute(O, 1));
    if (tint) {
      const c = new THREE.Color(tint), C = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(C, i * 3);
      f.setAttribute('color', new THREE.BufferAttribute(C, 3));
    }
    f.setIndex(g.index.clone());
    if (name === 'Shell') shell = f;
    const own = /^M\w+_/.test(name) || name === 'PortBack' ? name : mat;
    if (!sets.has(own)) sets.set(own, { mat, list: [] });
    sets.get(own).list.push(f);
  });
  const parts = [];
  for (const [name, { mat, list }] of sets) {
    const geometry = list.length > 1 ? mergeGeometries(list) : list[0];
    geometry.computeBoundingSphere(); geometry.computeBoundingBox();
    parts.push({ name, mat, geometry });
  }
  return { parts, shell };
}

const clearPlastic = { transparent: true, depthWrite: false };

export class Helmet {
  constructor() {
    this.group = new THREE.Group();
    this.decals = [];
    this.textures = [];
    this.paint = { uFlake: { value: 0 }, uPeel: { value: 0 }, uWear: { value: 1.5 } };
    const std = (o) => new THREE.MeshStandardMaterial(o), phys = (o) => new THREE.MeshPhysicalMaterial(o);
    this.mats = {
      shell: phys({ clearcoat: 1, clearcoatRoughness: 0.03, roughness: 0.34 }),
      // liner, pads and the washers under the clips
      soft: std({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
      // steel dipped in vinyl: even colour under a soft gloss
      mask: phys({ roughness: 0.42, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
      // quick-release clips: clear polycarbonate over a grey washer, nickel snap
      clip: phys({ color: '#a7adb3', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06, opacity: 0.7, ...clearPlastic }),
      metal: std({ color: '#c8ccd0', roughness: 0.24, metalness: 1 }),
      hardware: phys({ color: '#121315', roughness: 0.48, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
      ratchet: phys({ color: '#c3cace', roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.15, opacity: 0.8, ...clearPlastic }),
      bumper: phys({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
      backplate: phys({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3 }),
      cup: phys({ color: '#f2f2f2', roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 }),
      strap: std({ color: '#f0f0ee', roughness: 0.82 }),
    };
    const relief = cupRelief();
    Object.assign(this.mats.cup, { bumpMap: relief.height, bumpScale: 1.6, map: relief.colour });
    const look = { shell: 'paint', soft: 'soft', mask: 'dipped', cup: 'moulded', bumper: 'moulded', backplate: 'moulded', hardware: 'moulded', strap: 'webbing' };
    for (const [k, m] of Object.entries(this.mats)) finish(m, look[k] || 'smooth', LOOKS[look[k] || 'smooth'], k === 'shell' ? this.paint : {});
    modelPromise ||= Promise.all([
      loadGLB(loader, URL).then((gltf) => ({ ...assemble(gltf.scene), meta: gltf.scene.userData.helmet })),
      new THREE.TextureLoader().loadAsync(DETAIL_URL).catch(() => null),
    ]);
    this.ready = modelPromise.then(([{ parts, shell, meta }, weave]) => {
      this.meta = meta;
      this.shell = shell;                                // the outer surface alone, for decals
      this.masks = [];
      for (const { name, mat, geometry } of parts) {
        const o = new THREE.Mesh(geometry, this.mats[mat]);
        o.name = name;
        // the big outer shapes are enough for the shadows
        o.castShadow = ['shell', 'mask', 'cup', 'strap'].includes(mat);
        o.receiveShadow = true;
        if (o.material.transparent) o.renderOrder = 3;
        if (mat === 'mask') this.masks.push(o);
        if (name === 'clip') this.clips = o;
        if (name === 'PortBack') this.portBack = o;
        this.group.add(o);
      }
      if (weave) {
        // woven nylon webbing; strap UVs: u across the strap, v metres along it
        weave.flipY = false;
        weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
        weave.repeat.set(1, 1 / 0.0165);
        weave.anisotropy = 8;
        this.mats.strap.normalMap = weave;
        this.mats.strap.normalScale.set(0.9, 0.9);
      }
      this.loaded = true;
      if (this.pending) return this.set(...this.pending);
    });
  }

  // put it on a head: x, y, z = the head's centre at eye level
  wear(x, y, z) {
    new THREE.Matrix4().makeTranslation(x, y, z).multiply(WORN).decompose(this.group.position, this.group.quaternion, this.group.scale);
  }

  clear() {
    for (const d of this.decals) { d.geometry.dispose(); d.material.dispose(); d.parent?.remove(d); }
    this.decals = [];
    for (const t of this.textures) t.dispose();
    this.textures = [];
  }

  canvasDecalTexture(c) {
    const t = canvasTexture(c, { flipY: true });
    this.textures.push(t);
    return t;
  }

  async set(helmet, player) {
    this.pending = [helmet, player];
    if (!this.loaded) return;
    const token = (this.token = Symbol('helmet'));
    const logo = helmet.logo || { t: 'none' };
    const np = helmet.nameplate || {};
    const [img, shield, rimg, front, back, limg] = await Promise.all([
      loadMark(logo), loadLogo('NFL_shield'), loadMark(helmet.rearLogo), loadMark(np), loadMark(np.rear), logo.left ? loadLogo(logo.left) : null,
    ]);
    if (token !== this.token) return;
    this.clear();

    const m = this.mats.shell;
    const fin = FINISH[helmet.finish] ? helmet.finish : 'gloss';
    const F = FINISH[fin];
    Object.assign(m, { roughness: F.roughness, metalness: F.metalness, clearcoat: F.clearcoat, clearcoatRoughness: F.clearcoatRoughness });
    this.paint.uFlake.value = F.flake;
    this.paint.uPeel.value = F.peel;
    const { map, mr } = paintShell(helmet, this.meta, F.metalness > 0);
    const tex = (c, srgb) => { if (!c) return null; const t = canvasTexture(c, { srgb }); this.textures.push(t); return t; };
    m.map = tex(map, true);
    m.metalnessMap = m.roughnessMap = tex(mr, false);
    m.color.set(map ? '#ffffff' : helmet.shell);
    m.needsUpdate = true;

    const hasMask = Boolean(helmet.mask);
    const style = MASK_STYLES.includes(helmet.maskStyle) ? helmet.maskStyle : '2BD';
    this.clips.visible = hasMask;
    for (const o of this.masks) o.visible = hasMask && o.name.startsWith(`M${style}_`);
    const steel = this.mats.mask;
    if (hasMask) steel.color.set(helmet.mask);
    const metal = helmet.maskFinish === 'metallic';
    steel.metalness = metal ? 0.72 : 0;
    steel.roughness = metal ? 0.34 : 0.42;
    steel.clearcoatRoughness = metal ? 0.08 : 0.2;

    this.mats.cup.color.set(helmet.cup || '#f2f2f2');
    this.mats.strap.color.set(helmet.chinstrap || '#f0f0ee');
    for (const [mat, t] of [[this.mats.bumper, frontTexture(np, front)], [this.mats.backplate, rearTexture(np, back)]]) {
      if (mat.map) mat.map.dispose(); else mat.needsUpdate = true;
      mat.map = t;
    }

    // decals lie under the shell's clear coat, over its colour
    const film = {
      roughness: fin === 'matte' ? 0.52 : fin === 'satin' ? 0.45 : 0.34, metalness: 0,
      clearcoat: F.clearcoat, clearcoatRoughness: F.clearcoatRoughness,
    };
    // back of the shell, low: NFL shield on the player's right, flag on the left
    // (above the ledge where the number takes that place), always clear of the stripe
    const tag = helmet.rearNumber?.split ? 0.034 : -0.042, out = Math.max(0.041, stripeEdge(helmet, tag) + 0.021);
    if (shield?.image) this.decal(this.hitAt(-out, tag, -0.15), (0.024 * shield.image.width) / shield.image.height, 0.024, shield, film);
    this.decal(this.hitAt(out, tag, -0.15), 0.03, 0.0158, this.canvasDecalTexture(usFlag()), film);
    this.rear(helmet, rimg, player, film);

    for (const sx of logo.side === 'right' ? [-1] : [1, -1]) {   // the player's right is -x
      // +x side: seen from outside, the front of the helmet is on the viewer's left
      const facing = sx > 0 ? 'left' : 'right';
      if (img?.image) {
        // Marks without a measured spot sit where the data puts them, moved clear of the brow
        // vent and the strap guide (the data was laid out on an earlier shell).
        const spot = logo.free ? null : SPOTS[String(logo.img).split('@')[0]];
        const [up, back] = logo.at || [0.5, 0.08];
        const [w, u, b, turn, faces = logo.faces] = spot || [logo.size || 0.125, up + 0.05, back + 0.08, logo.turn ?? 9];
        const at = this.hitSide(sx, [u, b]), t = turn * -sx;
        const own = sx > 0 && limg?.image ? limg : null, art = own || img;
        this.decal(at, w, (w * art.image.height) / art.image.width, art, film, Boolean(!own && faces && faces !== facing), t);
        if (logo.spear) this.decal(at, w * 1.5, w * 0.75, this.canvasDecalTexture(spearCanvas(logo.spear, facing)), film, false, t);
      } else if (logo.t && logo.t !== 'none') {
        const c = paintLogo(logo, facing);
        if (c) {
          const size = logo.size ?? ({ bolt: 0.17, horseshoe: 0.12, steelmark: 0.085 }[logo.t] || 0.11);
          this.decal(this.hitSide(sx, logo.at), size, size, this.canvasDecalTexture(c), film);
        }
      }
      if (helmet.numbers && helmet.numAt) this.number(this.hitSide(sx, helmet.numAt), player, { c: helmet.numbers, h: 0.045 }, film);
    }
    if (helmet.numbers && !helmet.numAt) this.splitNumbers(helmet, player, film);
  }

  // Marks on the centre of the back, clear of the ledge that crosses it at eye level.
  rear(helmet, img, player, film) {
    const { rearLogo: rl, rearNumber: rn } = helmet;
    let covered = false;
    const aim = (up, h) => {
      let y = (up ?? 0) * 0.16;                         // height of the centre, metres
      const top = 0.012 + h / 2, low = -0.004 - h / 2;  // just above / below the ledge
      if (y < top && y > low) y = (up ?? 0) < -0.1 ? low : top;
      covered ||= Math.abs(y - 0.044) < h / 2 + 0.006;
      return this.hit(0, y / 0.16, -1);
    };
    if (helmet.rearText) {
      const { s: text, c, outline, font, h = 0.016 } = helmet.rearText;
      const k = makeCanvas(1024, 512), g = k.getContext('2d');
      drawLettering(g, text, 512, 256, 250, 1, [c, outline].flat().filter(Boolean), font, 34);
      this.decal(this.hitAt(-stripeEdge(helmet, 0.022) - h * 1.35, 0.022, -0.15), h * (1024 / 250), h * (512 / 250), this.canvasDecalTexture(k), film);
    }
    if (rl) {
      const w = rl.size || 0.06;
      if (img?.image) {
        const h = (w * img.image.height) / img.image.width;
        this.decal(aim(rl.up, h), w, h, img, film);
      } else if (rl.t) {
        const c = paintLogo(rl, 'left');
        if (c) this.decal(aim(rl.up, w), w, w, this.canvasDecalTexture(c), film);
      }
    }
    if (rn?.split) this.splitDigits(helmet, player, { h: 0.04, ...rn }, -0.037, -0.15, film);
    else if (rn) this.number(aim(rn.up ?? -0.3, rn.h || 0.036), player, { h: 0.036, ...rn }, film);
    this.portBack.visible = !covered;
  }

  // Steelers and Giants: the number on the front and the back, one digit on each side of
  // the stripe; a single digit sits on the centre line.
  splitNumbers(helmet, player, film) {
    const digits = String(player?.number ?? '').split(''), h = 0.03, half = helmet.stripe ? stripeTotal(helmet.stripe) / 200 : 0;
    const spec = { c: helmet.numbers, h };
    const low = 0.099, small = { ...spec, h: 0.026 };    // on the crown panel, above its lower lip
    if (digits.length === 1) {
      this.number(this.hitAt(0, low, 0.12), player, small, film);
      this.number(this.hitAt(0, 0.045, -0.16), player, spec, film);
      return;
    }
    digits.forEach((n, i) => {
      const s = i ? 1 : -1;                              // the first digit is on the viewer's left
      this.number(this.hitAt(s * (half + 0.0165), low, 0.12), { ...player, number: n }, small, film);
    });
    this.splitDigits(helmet, player, spec, 0.045, -0.15, film);
    this.portBack.visible = true;
  }

  // one digit on each side of the stripe
  splitDigits(helmet, player, spec, y, z, film) {
    const digits = String(player?.number ?? '').split(''), half = helmet.stripe ? stripeTotal(helmet.stripe) / 200 : 0;
    if (digits.length === 1) { this.number(this.hitAt(0, y, z), player, spec, film); return; }
    digits.forEach((n, i) => {
      const s = (i ? 1 : -1) * Math.sign(z);             // the first digit is on the viewer's left
      this.number(this.hitAt(s * (half + spec.h * 0.55), y, z), { ...player, number: n }, spec, film);
    });
  }

  number(at, player, { c, outline, font, h }, film) {
    const key = font || player?.font;
    const N = numeralCanvas(String(player?.number ?? ''), [c, outline].flat().filter(Boolean), numeralStyle(key) ? key : 'block', { px: 220 });
    if (!N) return;
    const H = h / N.inkHeight;
    this.decal(at, H * N.aspect, H, this.canvasDecalTexture(N.canvas), film);
  }

  // Point on the shell side: at = [up, back] offsets of the aim direction. The
  // default centres a mark about 6 cm above eye level, just behind the ear line.
  hitSide(sx, at = [0.5, 0.08]) { return this.hit(sx, at[0], -at[1]); }

  // The shell point with these x and y; z only says which side it is on.
  hitAt(x, y, z) {
    let p;
    for (let i = 0; i < 4; i++) { p = this.hit(x, y, z); z = p.z; }
    return p;
  }

  // Where a ray from the head centre leaves the shell, helmet space.
  hit(x, y, z) {
    const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(x, y, z).normalize());
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
    let best = null;
    const { position: P } = this.shell.attributes, I = this.shell.index;
    for (let i = 0; i < I.count; i += 3) {
      a.fromBufferAttribute(P, I.getX(i));
      if (a.dot(ray.direction) < 0.06) continue;
      b.fromBufferAttribute(P, I.getX(i + 1)); c.fromBufferAttribute(P, I.getX(i + 2));
      if (ray.intersectTriangle(a, b, c, false, p)) { best = p.clone(); break; }
    }
    if (!best) {                                       // aimed into a vent: nearest shell point
      let d = Infinity;
      for (let i = 0; i < P.count; i++) {
        a.fromBufferAttribute(P, i);
        const e = ray.distanceSqToPoint(a);
        if (e < d) { d = e; best = a.clone(); }
      }
    }
    return best;
  }

  // Wrap a w x h metre film around `at`. Every shell vertex gets the film
  // coordinate of its distance from the centre along the surface, so marks keep
  // their size and shape over the curve instead of being projected flat.
  decal(at, w, h, texture, film, flip = false, turn = 0) {
    if (!at || !texture) return;
    const tex = vinyl(texture);
    if (tex !== texture) {                               // the padded canvas is a little larger
      const [px, py] = tex.userData.padFrac;
      w /= 1 - 2 * px; h /= 1 - 2 * py;
    }
    const reach = Math.hypot(w, h) / 2, near = Math.min(0.06, reach * 0.6);
    const v = new THREE.Vector3(), nv = new THREE.Vector3(), n = new THREE.Vector3();
    // the film sits on the average plane under it, not on the slope of one dent
    const { position: P, normal: N, ao: O } = this.shell.attributes;
    for (let i = 0; i < P.count; i++) {
      const d = v.fromBufferAttribute(P, i).distanceTo(at);
      if (d < near) n.addScaledVector(nv.fromBufferAttribute(N, i), 1 - d / near);
    }
    if (!n.lengthSq()) n.copy(at);
    n.normalize();
    const X = new THREE.Vector3(0, 1, 0).cross(n).normalize(), Y = new THREE.Vector3().crossVectors(n, X);
    if (turn) { X.applyAxisAngle(n, turn * RAD); Y.applyAxisAngle(n, turn * RAD); }
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -3, ...film,
    });
    finish(mat, 'film', LOOKS.film);
    const I = this.shell.index;
    const slot = new Int32Array(P.count).fill(-1);
    const U = new Float32Array(P.count * 2), ok = new Uint8Array(P.count);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).sub(at);
      const c = v.length();
      if (c > reach * 1.1 + 0.012 || nv.fromBufferAttribute(N, i).dot(n) < -0.15) continue;
      const x = v.dot(X), y = v.dot(Y), r = Math.hypot(x, y);
      // chord → arc on the sphere through both points
      const q = Math.acos(Math.min(1, r / Math.max(c, 1e-9)));
      const k = r < 1e-7 ? 1 : (c * (q < 1e-4 ? 1 : q / Math.sin(q))) / r;
      U[i * 2] = 0.5 + ((flip ? -1 : 1) * (x * k)) / w; U[i * 2 + 1] = 0.5 + (y * k) / h;
      ok[i] = 1;
    }
    // Lifted off the shell by the thickness of the film. No slope-scaled depth bias: seen edge-on
    // that would let the decal shine through whatever stands in front of it.
    const LIFT = 3e-4, pos = [], nor = [], uv = [], ao = [], idx = [];
    const use = (i) => {
      if (slot[i] < 0) {
        slot[i] = pos.length / 3;
        pos.push(P.getX(i) + N.getX(i) * LIFT, P.getY(i) + N.getY(i) * LIFT, P.getZ(i) + N.getZ(i) * LIFT);
        nor.push(N.getX(i), N.getY(i), N.getZ(i)); uv.push(U[i * 2], U[i * 2 + 1]); ao.push(O.getX(i));
      }
      return slot[i];
    };
    for (let t = 0; t < I.count; t += 3) {
      const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2);
      if (!(ok[a] && ok[b] && ok[c])) continue;
      const u0 = Math.min(U[a * 2], U[b * 2], U[c * 2]), u1 = Math.max(U[a * 2], U[b * 2], U[c * 2]);
      const v0 = Math.min(U[a * 2 + 1], U[b * 2 + 1], U[c * 2 + 1]), v1 = Math.max(U[a * 2 + 1], U[b * 2 + 1], U[c * 2 + 1]);
      if (u1 < 0 || u0 > 1 || v1 < 0 || v0 > 1) continue;
      idx.push(use(a), use(b), use(c));
    }
    if (!idx.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('ao', new THREE.Float32BufferAttribute(ao, 1));
    geo.setIndex(idx);
    const d = new THREE.Mesh(geo, mat);
    d.renderOrder = 2;
    d.receiveShadow = true;
    this.group.add(d);
    this.decals.push(d);
  }
}

// A spear laid through a mark (Commanders black helmet), point toward the front.
function spearCanvas(color, facing) {
  const c = makeCanvas(1024, 512);
  const g = c.getContext('2d');
  g.translate(512, 256);
  if (facing === 'right') g.scale(-1, 1);
  g.rotate(-0.32);
  g.fillStyle = color;
  g.fillRect(-330, -9, 760, 18);                         // shaft
  g.beginPath();                                         // head
  g.moveTo(-500, 0); g.quadraticCurveTo(-420, -44, -345, -34); g.lineTo(-322, 0); g.lineTo(-345, 34); g.quadraticCurveTo(-420, 44, -500, 0);
  g.fill();
  for (const x of [-312, -286]) g.fillRect(x, -17, 13, 34);
  g.beginPath();                                         // feathers at the tail
  for (const s of [1, -1]) { g.moveTo(360, 0); g.lineTo(410, s * 34); g.lineTo(478, s * 34); g.lineTo(430, 0); }
  g.fill();
  return c;
}
