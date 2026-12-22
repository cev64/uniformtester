// Nameplate letters drawn as geometry, like the numbers in numerals.js.
//
// NFL names are cut from the same few kinds of letter: block capitals with clipped corners (most teams), the same with
// round corners (Jets, Bengals, Panthers), and varsity slabs (Cowboys, Giants, Commanders, Eagles). Each set below is one
// skeleton per kind plus the proportions measured on photos of real jerseys: 1 unit = letter height, y up.
//
// Long names are condensed by narrowing the letters, not by squeezing the picture: stems lose less weight than the
// letters lose width, as on the condensed alphabets the equipment staff use.

import { cpuCanvas, alphaOf, signedDistance, grow, maskCanvas } from './sdf.js';
import { trace, growMitred } from './outline.js';
import { shade, luminance } from './paint.js';

// W: width of an O (other letters follow, see RATIO); sv / sh: vertical / horizontal stroke; m: waist height;
// c: outer corner; ci: counter corner; t: corner of the stroke ends; kind: 'chamfer' | 'round';
// hook: length of the stroke ends of C G J S; gap: space between letters; slant: x per y;
// apex: flat top of the A and foot of the V (x sv); mv: how far the middle of the M hangs above the foot;
// lean: how far the leg of the R leans out; dw: strokes of the W (x sv); blade: stroke ends cut to a point (Texans); w: { M: 0.6 } widths of single letters (units);
// slab: { l, h, spur, br }: feet reach l beyond the stem, h thick; spur: length of the tips on the arms of E F L T Z and the beaks of
// C G S; br: bracket (curved fill between foot and stem).
const BASE = { W: 0.46, sv: 0.14, sh: 0.13, m: 0.52, c: 0.1, ci: 0.03, t: 0, kind: 'chamfer', hook: 0.17, gap: 0.1, slant: 0, apex: 1.3, mv: 0.12, lean: 0.03, dw: 0.8, blade: 0 };

export const LETTER_STYLES = {
  // plain athletic block for throwbacks and one-offs without a set of their own
  blockPlate: { W: 0.44, sv: 0.14, sh: 0.13, c: 0.09, ci: 0.02, gap: 0.08 },
  // ── AFC East + North ──
  billsPlate: { W: 0.44, sv: 0.145, sh: 0.13, c: 0.105, ci: 0.035, gap: 0.07 },
  dolphinsPlate: { W: 0.47, sv: 0.145, sh: 0.135, c: 0.11, ci: 0.03, gap: 0.1 },
  patriotsPlate: { W: 0.48, sv: 0.16, sh: 0.15, c: 0.07, ci: 0, gap: 0.08 },
  jetsPlate: { kind: 'round', W: 0.41, sv: 0.155, sh: 0.135, c: 0.16, ci: 0.06, gap: 0.08 },
  jetsBlockPlate: { W: 0.44, sv: 0.15, sh: 0.135, c: 0.09, ci: 0.02, gap: 0.075 },
  ravensPlate: { W: 0.45, sv: 0.145, sh: 0.135, c: 0.115, ci: 0.035, gap: 0.07 },
  bengalsPlate: { kind: 'round', W: 0.5, sv: 0.155, sh: 0.14, c: 0.24, ci: 0.1, gap: 0.09 },
  brownsPlate: { W: 0.49, sv: 0.185, sh: 0.17, c: 0.11, ci: 0.03, gap: 0.055 },
  steelersPlate: { kind: 'round', W: 0.47, sv: 0.15, sh: 0.135, c: 0.2, ci: 0.08, gap: 0.075 },
  steelersBlockPlate: { W: 0.46, sv: 0.16, sh: 0.145, c: 0.08, ci: 0.02, gap: 0.075 },
  // ── AFC South + West ──
  coltsPlate: { W: 0.48, sv: 0.135, sh: 0.125, c: 0.12, ci: 0.03, gap: 0.075 },
  texansPlate: { W: 0.41, sv: 0.135, sh: 0.125, c: 0.065, ci: 0.02, gap: 0.07, blade: 0.05, hook: 0.18 },
  texansRoadPlate: { W: 0.49, sv: 0.16, sh: 0.145, c: 0.05, ci: 0, gap: 0.075 },
  jaguarsPlate: { W: 0.5, sv: 0.155, sh: 0.14, c: 0.085, ci: 0.02, gap: 0.075 },
  titansPlate: { kind: 'round', W: 0.44, sv: 0.12, sh: 0.075, c: 0.2, ci: 0.12, gap: 0.05, slab: { l: 0.045, h: 0.06, spur: 0.09, br: 0.05 } },
  broncosPlate: { W: 0.5, sv: 0.16, sh: 0.14, c: 0.1, ci: 0.03, gap: 0.05 },
  chiefsPlate: { W: 0.42, sv: 0.135, sh: 0.13, c: 0.08, ci: 0, gap: 0.15 },
  raidersPlate: { W: 0.41, sv: 0.12, sh: 0.115, c: 0.075, ci: 0.015, gap: 0.09 },
  raidersSlabPlate: { W: 0.42, sv: 0.12, sh: 0.1, c: 0.1, ci: 0.04, gap: 0.06, slab: { l: 0.05, h: 0.085, spur: 0.1 } },
  chargersPlate: { W: 0.45, sv: 0.15, sh: 0.135, c: 0.065, ci: 0.02, gap: 0.075, slant: 0.18, w: { E: 0.4, F: 0.38, L: 0.37 } },
  // ── NFC East + North ──
  cowboysPlate: { W: 0.51, sv: 0.135, sh: 0.1, c: 0.12, ci: 0.05, gap: 0.045, slab: { l: 0.055, h: 0.085, spur: 0.1 } },
  giantsPlate: { W: 0.45, sv: 0.15, sh: 0.14, c: 0.09, ci: 0.02, gap: 0.065 },
  giantsLegacyPlate: { W: 0.48, sv: 0.14, sh: 0.105, c: 0.1, ci: 0.04, gap: 0.055, slab: { l: 0.05, h: 0.09, spur: 0.1 } },
  eaglesPlate: { kind: 'round', W: 0.51, sv: 0.16, sh: 0.095, c: 0.22, ci: 0.12, gap: 0.11, slab: { l: 0.055, h: 0.075, spur: 0.1 } },
  eaglesKellyPlate: { W: 0.42, sv: 0.13, sh: 0.125, c: 0.09, ci: 0.02, gap: 0.11 },
  commandersPlate: { W: 0.48, sv: 0.12, sh: 0.1, c: 0.1, ci: 0.04, gap: 0.075, slab: { l: 0.055, h: 0.09, spur: 0.09 } },
  bearsPlate: { W: 0.45, sv: 0.14, sh: 0.125, c: 0.08, ci: 0.02, gap: 0.15 },
  bearsRivPlate: { W: 0.42, sv: 0.13, sh: 0.12, c: 0.08, ci: 0.02, gap: 0.08 },
  lionsPlate: { W: 0.47, sv: 0.145, sh: 0.135, c: 0.08, ci: 0.02, gap: 0.065 },
  vikingsPlate: { W: 0.48, sv: 0.16, sh: 0.145, c: 0.065, ci: 0.02, gap: 0.065 },
  packersPlate: { W: 0.45, sv: 0.14, sh: 0.135, c: 0.1, ci: 0.02, gap: 0.075 },
  // ── NFC South + West ──
  falconsPlate: { W: 0.45, sv: 0.14, sh: 0.13, c: 0.06, ci: 0.02, gap: 0.085 },
  panthersPlate: { W: 0.44, sv: 0.14, sh: 0.125, c: 0.085, ci: 0.02, gap: 0.14 },
  saintsPlate: { kind: 'round', W: 0.45, sv: 0.155, sh: 0.13, c: 0.21, ci: 0.09, gap: 0.14, mc: 0.6 },
  bucsPlate: { W: 0.46, sv: 0.14, sh: 0.135, c: 0.09, ci: 0.03, gap: 0.08 },
  cardinalsPlate: { W: 0.49, sv: 0.155, sh: 0.145, c: 0.075, ci: 0.02, gap: 0.06 },
  ninersPlate: { W: 0.45, sv: 0.16, sh: 0.12, c: 0.095, ci: 0.04, gap: 0.075, slab: { l: 0.05, h: 0.105, spur: 0.09 } },
  ramsPlate: { kind: 'round', W: 0.48, sv: 0.16, sh: 0.135, c: 0.2, ci: 0.08, gap: 0.075 },
  seahawksPlate: { W: 0.49, sv: 0.155, sh: 0.14, c: 0.09, ci: 0.02, gap: 0.075 },
  seahawksTbPlate: { kind: 'round', W: 0.4, sv: 0.125, sh: 0.11, c: 0.19, ci: 0.07, gap: 0.08 },
};

const RATIO = { A: 1.1, B: 1, C: 1, D: 1, E: 0.88, F: 0.85, G: 1, H: 1, J: 0.92, K: 1.06, L: 0.82, M: 1.28, N: 1.05, O: 1, P: 0.97, Q: 1, R: 1, S: 1, T: 0.94, U: 1, V: 1.06, W: 1.5, X: 1.06, Y: 1.06, Z: 0.92 };
const PAIRS = { AV: -0.06, VA: -0.06, AW: -0.05, WA: -0.05, AY: -0.07, YA: -0.07, AT: -0.05, TA: -0.05, LT: -0.05, LY: -0.05, LV: -0.05, FA: -0.04, PA: -0.04 };

// ─── shapes ────────────────────────────────────────────────────────────

// Closed polygon of [x, y, cut?] points: each corner is clipped or rounded by its cut
function shape(pts, kind) {
  const n = pts.length;
  // all the same way round, so that overlapping shapes add up in one fill
  if (pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * p[1], 0) < 0) pts = pts.slice().reverse();
  const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  return (g) => {
    pts.forEach((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], la = len(p, a), lb = len(p, b);
      // two cuts on one edge share it
      const fit = (l, q) => ((p[2] || 0) + (q[2] || 0) > l ? (l * p[2]) / (p[2] + (q[2] || 0)) : p[2] || 0);
      const r = p[2] ? Math.min(fit(la, a), fit(lb, b)) : 0;
      if (r < 1e-4) { i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); return; }
      const s = [p[0] + ((a[0] - p[0]) * r) / la, p[1] + ((a[1] - p[1]) * r) / la], e = [p[0] + ((b[0] - p[0]) * r) / lb, p[1] + ((b[1] - p[1]) * r) / lb];
      i ? g.lineTo(...s) : g.moveTo(...s);
      if (kind === 'round') g.bezierCurveTo(s[0] + (p[0] - s[0]) * 0.5523, s[1] + (p[1] - s[1]) * 0.5523, e[0] + (p[0] - e[0]) * 0.5523, e[1] + (p[1] - e[1]) * 0.5523, ...e);
      else g.lineTo(...e);
    });
    g.closePath();
  };
}

// One letter → { ops: [[+1 | -1, draw], ...], width }
function letter(ch, S, narrow = 1) {
  const W = (S.w?.[ch] ?? S.W * (RATIO[ch] || 1)) * narrow;
  const sv = S.sv * Math.pow(narrow, 0.7), { sh, m, c, ci, t, kind: k, hook } = S;
  const ops = [], B = S.slab, cb = B ? 0 : c;   // cb: the corner a slab's beak hangs on is square
  const P = (...p) => ops.push([1, shape(p, k)]), X = (...p) => ops.push([-1, shape(p, k)]);
  const box = (x0, y0, x1, y1) => P([x0, y0], [x1, y0], [x1, y1], [x0, y1]);
  const l = B ? B.l * narrow : 0, h = B ? B.h : 0, spur = B ? B.spur : 0, br = B?.br || 0;
  // the curve between a stem's edge x and a slab's face y1, on side s
  const bracket = (g, x, s, y1, y2) => {
    const d = Math.min(l, br), a = [x + s * d, y1], b = [x, y2], q = [x - s * 0.01, y1];
    if (s * (y2 - y1) > 0) { g.moveTo(...a); g.quadraticCurveTo(x, y1, ...b); g.lineTo(...q); } else { g.moveTo(...b); g.quadraticCurveTo(x, y1, ...a); g.lineTo(...q); }
    g.closePath();
  };
  // A slab across the end of a stem x0..x1 at the foot (dir 1) or head (dir -1); L / R: which sides reach out
  const foot = (x0, x1, y, dir, L = 1, R = 1) => {
    if (!B) return;
    const a = x0 - l * L, b = x1 + l * R, y1 = y + dir * h, y2 = y + dir * (h + br);
    box(a, Math.min(y, y1), b, Math.max(y, y1));
    if (br) ops.push([1, (g) => {
      if (L === 1) { bracket(g, x0, -1, y1, y2); }
      if (R === 1) { bracket(g, x1, 1, y1, y2); }
    }]);
  };
  const bl = S.blade;
  const bw = B ? (B.beak ?? 0.6) * sv : 0;   // width of the tips and beaks
  const yu = m + sh / 2, yl = m - sh / 2, hU = Math.min(hook, (1 - sh - yu) * 0.62), hL = Math.min(hook, (yl - sh) * 0.62);
  // stem with slabs at both ends, left edge x
  const stem = (x, head = [1, 1], base = [1, 1], w = sv) => {
    box(x, 0, x + w, 1);
    if (head) foot(x, x + w, 1, -1, ...head);
    if (base) foot(x, x + w, 0, 1, ...base);
  };
  const beak = (x0, x1, y, dir, len) => { if (B) box(x0, Math.min(y, y + dir * len), x1, Math.max(y, y + dir * len)); };
  const x0 = l;   // stems start a slab's reach in from the left edge
  let w = W;
  switch (ch) {
    case 'I': w = sv + 2 * l; stem(x0); break;
    case 'O': case 'Q': {
      P([0, 0, c], [W, 0, c], [W, 1, c], [0, 1, c]);
      X([sv, sh, ci], [W - sv, sh, ci], [W - sv, 1 - sh, ci], [sv, 1 - sh, ci]);
      if (ch === 'Q') P([W * 0.5, 0.24], [W * 0.5 + sv * 0.8, 0.24], [W + sv * 0.35, -0.03], [W + sv * 0.35 - sv * 1.05, -0.03]);
      break;
    }
    case 'C': case 'G': {
      const g = ch === 'G', gy = S.gy ?? m - 0.01;   // top of the G's bar
      if (g) P([0, 1, c], [W, 1, cb], [W, 1 - sh - hook + bl, t], [W - sv, 1 - sh - hook - bl, t], [W - sv, 1 - sh, ci], [sv, 1 - sh, ci], [sv, sh, ci], [W - sv, sh, ci], [W - sv, gy - sh], [W * 0.52, gy - sh], [W * 0.52, gy], [W, gy], [W, 0, cb], [0, 0, c]);
      else P([0, 1, c], [W, 1, cb], [W, 1 - sh - hook + bl, t], [W - sv, 1 - sh - hook - bl, t], [W - sv, 1 - sh, ci], [sv, 1 - sh, ci], [sv, sh, ci], [W - sv, sh, ci], [W - sv, sh + hook + bl, t], [W, sh + hook - bl, t], [W, 0, c], [0, 0, c]);
      beak(W - bw, W, 1, -1, sh + hook + spur * 0.4);
      if (g) foot(W - sv, W, gy, -1, 0, 0.6);
      break;
    }
    case 'S': {
      const d = S.ds ?? 0;   // the spine slopes down to the right by d
      P([0, 1, c], [W, 1, cb], [W, 1 - sh - hU + bl, t], [W - sv, 1 - sh - hU - bl, t], [W - sv, 1 - sh, ci], [sv, 1 - sh, ci], [sv, yu + d, ci], [W, yu - d, c], [W, 0, c], [0, 0, cb], [0, sh + hL - bl, t], [sv, sh + hL + bl, t], [sv, sh, ci], [W - sv, sh, ci], [W - sv, yl - d, ci], [0, yl + d, c]);
      beak(W - bw, W, 1, -1, sh + hU + spur * 0.4); beak(0, bw, 0, 1, sh + hL + spur * 0.4);
      break;
    }
    case 'D':
      w = W + l;
      P([x0, 0], [w, 0, c], [w, 1, c], [x0, 1]);
      X([x0 + sv, sh], [w - sv, sh, ci], [w - sv, 1 - sh, ci], [x0 + sv, 1 - sh]);
      if (B) { box(0, 0, x0 + sv, sh); box(0, 1 - sh, x0 + sv, 1); }
      break;
    case 'B': case 'P': case 'R': {
      w = W + l;
      const wt = w - (ch === 'B' ? S.topIn || 0 : 0), pm = ch === 'B' ? m : S.pm ?? m - 0.03, pu = pm + sh / 2, pl = pm - sh / 2;
      P([x0, pl], [wt, pl, c], [wt, 1, c], [x0, 1]);
      box(x0, 0, x0 + sv, 1);
      if (ch === 'B') P([x0, 0], [w, 0, c], [w, pu, c], [x0, pu]);
      if (ch === 'R') {
        if (S.rleg === 'diag') P([w - sv * 2.1, pl + 0.01], [w - sv * 0.95, pl + 0.01], [w + sv * 0.12, 0], [w - sv * 1.03, 0]);
        else {
          // the leg starts like the lower bowl of a B, then runs down, leaning out by lean
          const o = S.lean, q = pl - c * 0.75;
          P([x0, pl], [x0, pu], [w - o, pu, c], [w - o, q], [w, 0], [w - sv, 0], [w - sv - o, q], [w - sv - o, pl, ci]);
        }
        foot(w - sv, w, 0, 1, 0.45, B?.rfoot ?? 0.7); if (B) w += l * (B.rfoot ?? 0.7);
      }
      X([x0 + sv, pu], [wt - sv, pu, ci], [wt - sv, 1 - sh, ci], [x0 + sv, 1 - sh]);
      if (ch === 'B') X([x0 + sv, sh], [w - sv, sh, ci], [w - sv, pl, ci], [x0 + sv, pl]);
      if (B) { box(0, 1 - sh, x0 + sv, 1); if (ch === 'B') box(0, 0, x0 + sv, sh); else foot(x0, x0 + sv, 0, 1); }
      break;
    }
    case 'E': case 'F': case 'L': {
      w = W + l;
      stem(x0);
      if (ch !== 'L') {
        if (bl) P([x0, 1 - sh], [w - bl * 1.3, 1 - sh], [w, 1], [x0, 1]); else box(x0, 1 - sh, w, 1);
        beak(w - bw, w, 1, -1, sh + spur);
        const mw = x0 + sv + (w - x0 - sv) * (S.mid ?? (B ? 0.62 : 0.8));
        box(x0, yl + 0.01, mw, yu + 0.01); if (bl) P([x0, yu], [mw, yu], [mw, yu + 0.01 + bl * 0.8], [mw - sv * 0.6, yu]);
        if (B) box(mw - bw * 0.8, yl + 0.01 - spur * 0.55, mw, yu + 0.01 + spur * 0.55);
      }
      if (ch !== 'F') { if (bl) P([x0, 0], [w - bl, 0], [w, sh + bl * 0.9], [w - bl * 1.6, sh], [x0, sh]); else box(x0, 0, w, sh); beak(w - bw, w, 0, 1, sh + spur); }
      break;
    }
    case 'T':
      box((W - sv) / 2, 0, (W + sv) / 2, 1); if (bl) P([bl, 1 - sh], [W - bl, 1 - sh], [W, 1], [0, 1]); else box(0, 1 - sh, W, 1);
      foot((W - sv) / 2, (W + sv) / 2, 0, 1);
      beak(0, bw, 1, -1, sh + spur); beak(W - bw, W, 1, -1, sh + spur);
      break;
    case 'H': {
      w = W + 2 * l;
      stem(x0); stem(w - l - sv); box(x0, yl, w - l, yu);
      break;
    }
    case 'U': case 'J': {
      const j = ch === 'J', o = j ? 0 : l;
      w = W + (j ? l : 2 * l);
      const a = j ? 0 : x0, b = j ? w - l : w - l, jh = S.jhook ?? hook;
      if (j) P([0, 0, c], [b, 0, c], [b, 1], [b - sv, 1], [b - sv, sh, ci], [sv, sh, ci], [sv, sh + jh + bl, t], [0, sh + jh - bl, t]);
      else P([a, 0, c], [b, 0, c], [b, 1], [b - sv, 1], [b - sv, sh, ci], [a + sv, sh, ci], [a + sv, 1], [a, 1]);
      foot(b - sv, b, 1, -1); if (!j) foot(a, a + sv, 1, -1);
      if (o < 0) w = 0;
      break;
    }
    case 'N': {
      w = W + 2 * l; const a = x0, b = w - l, d = S.nd ?? sv * 1.12;
      const nv = S.nv ?? sv;
      box(a, 0, a + nv, 1); box(b - nv, 0, b, 1);
      P([a, 1], [a + d, 1], [b, 0], [b - d, 0]);
      foot(a, a + nv, 0, 1); foot(b - nv, b, 1, -1); if (B) foot(a, a + nv, 1, -1, 1, 0);
      break;
    }
    case 'M': {
      w = W + 2 * l; const a = x0, b = w - l, cx = w / 2, d = S.md ?? sv * 1.05, f = d * 0.95, v = S.mv, nv = S.nv ?? sv;
      box(a, 0, a + nv, 1); box(b - nv, 0, b, 1);
      const run = (cx - f / 2 - a) / (1 - v), yv = 1 - (cx - a - d) / run;
      P([a, 1], [a + d, 1], [cx, yv], [b - d, 1], [b, 1], [cx + f / 2, v], [cx - f / 2, v]);
      foot(a, a + nv, 0, 1); foot(b - nv, b, 0, 1); if (B) { foot(a, a + nv, 1, -1, 1, 0); foot(b - nv, b, 1, -1, 0, 1); }
      break;
    }
    case 'A': case 'V': case 'W': {
      const up = ch === 'A', top = up ? 0 : 1, y = (q) => (up ? q : 1 - q);
      const one = (o, ww, hw) => {
        // a wedge: legs hw wide measured across, flat tip ap wide
        const ap = Math.min(ww * 0.5, hw * S.apex), L = (ww - ap) / 2, q = Math.min((ww - 2 * hw) / (2 * L), 1 - sh * 0.55);
        const tip = ww / 2 - (hw + q * L);   // half the flat inside the tip, 0 when it's sharp
        P([o, y(0)], [o + hw, y(0)], [o + hw + q * L, y(q)], [o + ww - hw - q * L, y(q)], [o + ww - hw, y(0)], [o + ww, y(0)], [o + (ww + ap) / 2, y(1)], [o + (ww - ap) / 2, y(1)]);
        return { L, q, tip };
      };
      const dv = S.dv ?? sv * 1.08;
      w = W + 2 * l * (B ? 0.8 : 0);
      const o = (w - W) / 2;
      if (ch === 'W') {
        const hw = sv * S.dw, ww = (W + hw) / 2;
        one(o, ww, hw); one(o + W - ww, ww, hw);
        foot(o, o + hw, 1, -1, 0.8, 0.6); foot(o + W - hw, o + W, 1, -1, 0.6, 0.8);
        if (B) foot(o + ww - hw, o + ww, 1, -1, 0.3, 0.3);
      } else {
        const g = one(o, W, dv);
        if (up) { const cb = S.cb ?? 0.2, i = g.L * (cb + sh / 2); box(o + dv * 0.5 + i, cb, o + W - dv * 0.5 - i, cb + sh * 0.95); }
        foot(o, o + dv, top, up ? 1 : -1, 0.8, 0.7); foot(o + W - dv, o + W, top, up ? 1 : -1, 0.7, 0.8);
      }
      break;
    }
    case 'X': case 'Y': case 'K': {
      const d = (S.dv ?? sv * 1.08) * 1.04;
      if (ch === 'X') {
        w = W + (B ? l : 0); const o = (w - W) / 2;
        P([o, 1], [o + d, 1], [o + W, 0], [o + W - d, 0]); P([o + W - d, 1], [o + W, 1], [o + d, 0], [o, 0]);
        for (const [y, s] of [[1, -1], [0, 1]]) { foot(o, o + d, y, s, 0.5, 0.5); foot(o + W - d, o + W, y, s, 0.5, 0.5); }
      } else if (ch === 'Y') {
        w = W + (B ? l : 0); const o = (w - W) / 2, cx = w / 2, q = S.yq ?? 0.42;
        P([o, 1], [o + d, 1], [cx + sv / 2, q], [cx + sv / 2, q - 0.06], [cx - sv / 2, q - 0.06], [cx - sv / 2, q]);
        P([o + W, 1], [o + W - d, 1], [cx - sv / 2, q], [cx - sv / 2, q - 0.06], [cx + sv / 2, q - 0.06], [cx + sv / 2, q]);
        box(cx - sv / 2, 0, cx + sv / 2, q);
        foot(cx - sv / 2, cx + sv / 2, 0, 1); foot(o, o + d, 1, -1, 0.5, 0.5); foot(o + W - d, o + W, 1, -1, 0.5, 0.5);
      } else {
        w = W + l + (B ? l * 0.7 : 0); const b = x0 + W, kd = d * 1.06;
        stem(x0);
        P([b - kd, 1], [b, 1], [x0 + sv, 0.36], [x0 + sv, 0.58]);
        const kx = x0 + sv + (b - x0 - sv) * 0.12, ky = 0.36 + (0.64 * (kx - x0 - sv)) / (b - x0 - sv);
        P([kx, ky + 0.02], [kx + kd * 0.62, ky + 0.02 + (0.64 * kd * 0.62) / (b - x0 - sv)], [b, 0], [b - kd, 0]);
        foot(b - kd, b, 1, -1, 0.5, 0.5); foot(b - kd, b, 0, 1, 0.5, 0.7);
      }
      break;
    }
    case 'Z': {
      const d = sv * 1.3;
      box(0, 1 - sh, W, 1); box(0, 0, W, sh);
      P([W - d, 1 - sh + 0.005], [W, 1 - sh + 0.005], [W, 1 - sh], [d, sh], [0, sh], [0, sh - 0.005]);
      beak(0, bw, 1, -1, sh + spur); beak(W - bw, W, 0, 1, sh + spur);
      break;
    }
    case '-': w = W * 0.62; box(0, yl, w, yu); break;
    case '.': case ',': w = sv; box(0, 0, sv, Math.max(sh, sv * 0.95)); break;
    case '!': w = sv; P([0, 1], [w, 1], [w * 0.8, 0.32], [w * 0.2, 0.32]); P([0, 0], [w, 0], [w, 0.18], [0, 0.18]); break;
    case "'": w = sv * 0.95; P([0, 1], [w, 1], [w * 0.8, 0.7], [w * 0.2, 0.7]); break;
    case ' ': w = S.space ?? 0.3 * narrow + 0.02; break;
    default: return null;
  }
  return { ops, width: w };
}

// Accents, drawn above (or below) the capital: [x across the letter 0..1, draws in units about that point]
const MARKS = {
  '\u0301': [[-0.05, 1.05], [0.03, 1.05], [0.13, 1.2], [0.0, 1.2]], '\u0300': [[0.05, 1.05], [-0.03, 1.05], [-0.13, 1.2], [0.0, 1.2]],
  '\u0308': null, '\u0303': [[-0.16, 1.06], [-0.05, 1.12], [0.05, 1.06], [0.16, 1.12], [0.16, 1.2], [0.05, 1.14], [-0.05, 1.2], [-0.16, 1.14]],
  '\u0302': [[-0.14, 1.05], [-0.04, 1.05], [0, 1.1], [0.04, 1.05], [0.14, 1.05], [0.05, 1.19], [-0.05, 1.19]], '\u030C': [[-0.14, 1.19], [-0.04, 1.19], [0, 1.14], [0.04, 1.19], [0.14, 1.19], [0.05, 1.05], [-0.05, 1.05]],
  '\u0327': [[-0.04, 0.01], [0.05, 0.01], [0.09, -0.14], [-0.07, -0.14], [-0.07, -0.08], [0, -0.08]],
};

// Text → glyphs. Mc / Mac-style prefixes keep their small letters: MCMILLAN is cut McMILLAN on the plate.
function glyphsOf(text, S, narrow) {
  let s = String(text).normalize('NFD').replace(/[\u2018\u2019`]/g, "'").replace(/\u00df/g, 'SS').replace(/[\u00d8\u00f8]/g, 'O').replace(/[\u0110\u0111]/g, 'D').replace(/[\u0141\u0142]/g, 'L').replace(/[\u00c6\u00e6]/g, 'AE');
  s = s.toUpperCase().replace(/(^|[\s-])MC(?=[A-Z]{3})/g, '$1Mc');
  const out = [];
  for (const ch of s) {
    if (/[\u0300-\u036f]/.test(ch)) {
      const G = out[out.length - 1], q = MARKS[ch], x = G ? G.width / 2 : 0;
      if (!G || q === undefined) continue;
      if (q) G.ops.push([1, shape(q.map(([a, b]) => [a + x, b]), 'chamfer')]);
      else for (const o of [-0.09, 0.09]) G.ops.push([1, shape([[x + o - 0.045, 1.06], [x + o + 0.045, 1.06], [x + o + 0.045, 1.16], [x + o - 0.045, 1.16]], 'chamfer')]);
      if (ch !== '\u0327') G.top = 1.22; else G.low = -0.15;
      continue;
    }
    const small = ch === 'c';
    // the small c is its own cut: lower, with nearly the full stroke
    const k = S.mc ?? 0.7, L = letter(ch.toUpperCase(), small ? { ...S, W: S.W * 1.12, sv: (S.sv * 0.85) / k, sh: (S.sh * 0.8) / k, c: Math.min(S.c * 0.9 / k, S.W * 0.56), hook: S.hook * 0.5 } : S, narrow);
    if (!L) continue;
    if (small) { L.scale = k; L.width *= k; L.lift = S.mcUp ? 1 - k : 0; }
    L.ch = ch.toUpperCase();
    out.push(L);
  }
  return out;
}

// outlines never touch: the space between letters stays at least minGap
function layout(text, S, narrow, tracking, minGap = 0) {
  const G = glyphsOf(text, S, narrow), gap = Math.max(minGap, (S.gap + tracking) * Math.pow(narrow, 0.4));
  let x = 0;
  G.forEach((g, i) => {
    g.x = x; x += g.width;
    const n = G[i + 1];
    if (n) x += g.ch === ' ' || n.ch === ' ' ? 0.02 : gap + (PAIRS[g.ch + n.ch] || 0) * (S.pair ?? 1);
  });
  return { G, width: x };
}

export const letterStyle = (key) => (LETTER_STYLES[key] ? { ...BASE, ...LETTER_STYLES[key] } : null);

/**
 * A name as twill layers, like numeralLayers. o1 / o2: outline widths as fractions of the letter height; maxW: widest the
 * letters may be with their outlines (letter heights): longer names are set in narrower letters; arch: rise of the middle;
 * bar: cloth colour: the sewn strip under the name shows only as its stitched edge, a shade off the cloth.
 */
export function plateLayers(text, colors, key, { o1 = 0.05, o2 = 0.045, tracking = 0, px = 256, arch = 0, scaleX = 1, maxW = 0, shadow = null, fillPattern = null, bar = null } = {}) {
  const S = letterStyle(key), [fill, c1, c2] = colors;
  const w1 = c1 ? o1 : 0, w2 = c2 ? o2 : 0, edge = w1 + w2, lean = Math.abs(S.slant), air = edge ? 2 * edge + 0.035 : 0;
  let k = scaleX, L = layout(text, S, k, tracking, air);
  if (!L.G.length) return null;
  const room = maxW - 2 * edge - lean;
  if (maxW && L.width > room) {
    let lo = 0.3, hi = k;
    for (let i = 0; i < 18; i++) { const q = (lo + hi) / 2; if (layout(text, S, q, tracking, air).width > room) hi = q; else lo = q; }
    k = lo; L = layout(text, S, k, tracking, air);
  }
  const rise = Math.abs(arch), up = Math.max(1, ...L.G.map((g) => g.top || 1)) - 1;
  const sh = shadow ? { dx: shadow.dx * px, dy: shadow.dy * px } : { dx: 0, dy: 0 };
  const barX = 0.3, barY = 0.24;
  const pad = Math.ceil((edge + up + 0.08) * px + Math.max(Math.abs(sh.dx), Math.abs(sh.dy)) + (bar ? barX * px : 0) + lean * px * 0.1);
  const W = Math.ceil((L.width + lean) * px + 2 * pad), H = Math.ceil((1 + rise) * px + 2 * pad), base = pad + (arch > 0 ? rise * px : 0) + px;
  const mask = cpuCanvas(W, H), one = cpuCanvas(W, H), g = one.getContext('2d'), mg = mask.getContext('2d');
  for (const q of L.G) {
    const mid = q.x + q.width / 2, u = (mid / L.width) * 2 - 1;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    g.translate(pad + (S.slant < 0 ? lean * px : 0) + mid * px, base - arch * (1 - u * u) * px);
    if (arch) g.rotate((4 * arch * u) / L.width);
    g.scale(px, -px);
    if (S.slant) g.transform(1, 0, S.slant, 1, 0, 0);
    g.translate(-q.width / 2, q.lift || 0);
    if (q.scale) g.scale(q.scale, q.scale);
    // shapes in a row are filled as one path: separate fills would thicken the antialiased edges they share
    q.ops.forEach(([op, draw], i) => {
      if (!i || q.ops[i - 1][0] !== op) { g.globalCompositeOperation = op > 0 ? 'source-over' : 'destination-out'; g.beginPath(); }
      draw(g);
      if (q.ops[i + 1]?.[0] !== op) g.fill();
    });
    g.globalCompositeOperation = 'source-over';
    mg.drawImage(one, 0, 0);
  }
  const loops = trace(alphaOf(mask), W, H), a0 = growMitred(loops, W, H), sd = signedDistance(a0, W, H);
  const layers = [], grown = (r) => (S.join === 'round' ? grow(sd, r * px) : growMitred(loops, W, H, r * px, 2.2));
  if (bar) {
    const c = cpuCanvas(W, H), b = c.getContext('2d'), x = pad - barX * px, y = pad - barY * px;
    b.lineWidth = Math.max(1, px * 0.022); b.globalAlpha = 0.55; b.strokeRect(x, y, W - 2 * x, H - 2 * y);
    layers.push({ mask: c, color: shade(bar, luminance(bar) > 0.55 ? -0.1 : 0.12), thick: 0.05, halo: 0, stitch: false });
  }
  const outer = edge ? grown(edge) : a0;
  if (shadow) {
    const a = new Float32Array(W * H), dx = Math.round(sh.dx), dy = Math.round(sh.dy);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const x1 = x - dx, y1 = y - dy; if (x1 >= 0 && y1 >= 0 && x1 < W && y1 < H) a[y * W + x] = outer[y1 * W + x1]; }
    layers.push({ alpha: a, mask: maskCanvas(a, W, H), color: shadow.color });
  }
  if (w2) layers.push({ alpha: outer, sd: signedDistance(outer, W, H), mask: maskCanvas(outer, W, H), color: c2 });
  if (w1) { const a = grown(w1); layers.push({ alpha: a, sd: signedDistance(a, W, H), mask: maskCanvas(a, W, H), color: c1 }); }
  const top = maskCanvas(a0, W, H);
  let face = null;
  if (fillPattern) {
    face = cpuCanvas(W, H);
    const f = face.getContext('2d');
    f.drawImage(top, 0, 0); f.globalCompositeOperation = 'source-in'; f.fillStyle = fill; f.fillRect(0, 0, W, H); f.globalCompositeOperation = 'source-over';
    fillPattern(f, W, H, px, sd);
  }
  layers.push({ alpha: a0, sd, mask: top, color: fill, ...(face ? { face } : {}) });
  return { layers, W, H, aspect: W / H, inkHeight: px / H, px, inkW: (L.width + lean + 2 * edge) * px, narrow: k };
}
