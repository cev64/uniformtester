// Garment graphics shared by the texture painters in garments.js: bands that follow the armhole
// seam, flecks in rings round the neck, patterned stripe fills, free-ended stripes, cloth effects.
// Everything is sized in real centimetres.

import { makeCanvas, rng, stripeTotal } from './paint.js';

const hex = (c) => {
  const h = c.replace('#', '');
  const f = h.length === 3 ? [...h].map((x) => x + x).join('') : h;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16));
};
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// value at `x` of a list of [x, value] knots, eased between them
function knots(list, x) {
  if (x <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) {
    const [x1, v1] = list[i], [x0, v0] = list[i - 1];
    if (x <= x1) { const t = (x - x0) / (x1 - x0 || 1); return v0 + (v1 - v0) * t * t * (3 - 2 * t); }
  }
  return list[list.length - 1][1];
}

// Per-texel paint over a canvas. put(i) returns [r, g, b, alpha] or null.
export function paintTexels(ctx, W, H, put) {
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < W * H; i++) {
    const c = put(i);
    if (!c || c[3] <= 0) continue;
    const a = c[3] > 1 ? 1 : c[3], q = i * 4;
    for (let k = 0; k < 3; k++) d[q + k] += (c[k] - d[q + k]) * a;
  }
  ctx.putImageData(img, 0, 0);
}

// Bands running along the armhole seam on the sleeve side (Panthers loop, Broncos peaks).
//   spec: { bands: [[colour, cm], ...] from the seam out, widths at the top of the shoulder,
//     taper: [[angle, k], ...] width factor by angle round the armhole (0 = top, 90 = front, 180 = armpit),
//     back: the same for the back half (default: taper),
//     spike: { at, k, lean }: from this angle round the front the outer edge steps in to k of its
//       width, leaving one spike of jersey colour; lean: degrees per cm the step leans (default 6) }
export function seamBands(ctx, W, H, field, spec) {
  const total = stripeTotal(spec.bands), n = spec.bands.length;
  const cols = spec.bands.map(([c]) => (c ? hex(c) : null));
  const front = spec.taper || [[0, 1], [180, 0.35]], back = spec.back || front;
  const edges = []; let acc = 0;
  for (const [, w] of spec.bands) { edges.push([acc, acc + w]); acc += w; }
  const sp = spec.spike, soft = 0.05;
  paintTexels(ctx, W, H, (i) => {
    const s = field[i * 2], a = field[i * 2 + 1];
    if (!(s < total * 1.4)) return null;
    const k = a >= 0 ? knots(front, a) : knots(back, -a);
    if (k <= 0.02) return null;
    const t = s / k;                                   // cm across the bands at full width
    if (t > total + soft * 2) return null;
    let r = 0, g = 0, b = 0, al = 0;
    for (let j = 0; j < n; j++) {
      if (!cols[j]) continue;
      let hi = edges[j][1];
      const lo = edges[j][0];
      if (j === n - 1 && sp) {
        // past the spike the last band is narrower; the step leans so the spike points up the shoulder
        const step = clamp01((a - (sp.at - (s - total * 0.5) * (sp.lean ?? 6))) / 1.5 + 0.5);
        const inner = lo + (hi - lo) * (sp.k + (sp.grow ?? 0.35) * clamp01((a - sp.at) / 45));
        hi += (Math.min(hi, inner) - hi) * step;
      }
      const cov = clamp01((hi - t) / soft / 2 + 0.5) - (j ? clamp01((lo - t) / soft / 2 + 0.5) : 0);
      if (cov <= 0) continue;
      const [cr, cg, cb] = cols[j];
      r += cr * cov; g += cg * cov; b += cb * cov; al += cov;
    }
    return al > 0 ? [r / al, g / al, b / al, al] : null;
  });
}

// Claw stripes over each shoulder, running from the front across the armhole seam to the back (Bengals).
//   spec: { c, o, claws: [[s, front, back, w], ...] }: s = cm from the seam at the top of the shoulder (+ down the
//     arm, - toward the neck), front / back = angle round the armhole where its points lie, w = widest, cm;
//     lean: cm it drifts toward the neck over 90 degrees at the front, and away from it at the back
const CLAWS = [[-2.6, 74, -58, 2.9], [2.9, 66, -66, 3], [7.2, 58, -62, 2.8], [10.8, 44, -50, 2]];
export function shoulderClaws(ctx, W, H, field, { c, claws = CLAWS, lean = 3.4 }) {
  const [r, g, b] = hex(c), soft = 0.06;
  // straight over the top of the shoulder, where the front and back panels of the torso meet and share texels
  const over = (a) => Math.sign(a) * Math.max(0, Math.abs(a) - 24) * 1.3;
  paintTexels(ctx, W, H, (i) => {
    const s = field[i * 2], a = field[i * 2 + 1];
    if (!(Math.abs(s) < 20)) return null;
    let cov = 0;
    for (const [s0, f, k, w] of claws) {
      const m = (f + k) / 2, u = (a - m) / ((f - k) / 2);
      if (Math.abs(u) >= 1) continue;
      // fullest a little behind the front point, running out long and thin
      const t = (u + 1) / 2, hw = (w / 2) * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.92)), 0.8);
      const d = Math.abs(s - (s0 - (lean * over(a)) / 90 + 1.1 * over(a) * over(a) / 4000));
      cov = Math.max(cov, clamp01((hw - d) / soft / 2 + 0.5) * clamp01(hw / 0.05));
    }
    return cov > 0 ? [r, g, b, cov] : null;
  });
}

// Seahawks wing: a band from the V across the chest and the front of the shoulder, round the outside of the
// sleeve above the hem to a point behind it, and a half dome of the accent colour above it on the outer shoulder,
// parallel to the band. Laid out in the player's space (pos: Surface.positions, f: Surface.frame), so torso and
// sleeve, front and back always meet.
// match: Surface.matchLeft, which lines the right half of the torso up with the shared sleeve.
export function wingBand(ctx, W, H, pos, f, [band, accent], match = null) {
  const B = hex(band), A = accent ? hex(accent) : null, cm = 0.01, soft = 0.05 * cm;
  const yT = f.yV + 0.052, w0 = 0.055, w1 = 0.05, y0 = yT - w0 / 2, y1 = f.yh + 0.052;   // centre heights on the chest and at the outer sleeve
  const xa = f.arm[0] - 0.05, span = f.xo - xa, ease = (t) => t * t * (3 - 2 * t);
  const line = (x, front) => {
    const t = clamp01((x - xa) / span);
    if (front) return { y: y0 + (y1 - y0) * ease(t), w: w0 + (w1 - w0) * t, k: Math.hypot(1, ((y1 - y0) * 6 * t * (1 - t)) / span) };
    const q = clamp01((f.xo - x) / 0.085);                      // behind: rises a little and closes to a point
    return { y: y1 + 0.03 * q * q, w: w1 * (1 - Math.pow(q, 1.6)), k: 1 };
  };
  paintTexels(ctx, W, H, (i) => {
    let x = Math.abs(pos[i * 3]), y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    if (Number.isNaN(x)) return null;
    if (pos[i * 3] < 0 && match) [x, y, z] = match([x, y, z]);
    const fr = z >= f.zo || x < f.arm[0] - 0.02 && z > 0;
    if (!fr && x < f.xo - 0.12) return null;
    const { y: yc, w, k } = line(x, fr), hw = (w / 2) * k;
    // the inner end is cut parallel to the sides of the V
    const vee = clamp01((x - (0.036 + Math.max(0, y - (yT - w0)) * 0.62)) / soft / 2 + 0.5);
    let cov = clamp01((hw - Math.abs(y - yc)) / soft / 2 + 0.5) * vee * clamp01(w / 0.002);
    if (cov > 0) return [B[0], B[1], B[2], cov];
    if (!A) return null;
    const low = yc + Math.max(w, fr ? 0 : w1 * 0.8) / 2 * k + 0.013 * k, tip = fr ? f.arm[0] - 0.012 : f.xo - 0.1;
    const t = clamp01((x - tip) / (f.xo - tip));
    // the top edge runs over the shoulder from front to back without a step where the two halves meet
    const crest = (front) => {
      const l = line(x, front), e = front ? f.arm[0] - 0.012 : f.xo - 0.1, s = clamp01((x - e) / (f.xo - e));
      return l.y + (Math.max(l.w, front ? 0 : w1 * 0.8) / 2 + 0.013) * l.k + 0.096 * Math.pow(s, 0.62);
    };
    const m = clamp01((z - f.zo) / 0.1 + 0.5), top = m <= 0 || m >= 1 ? crest(m >= 1) : crest(false) + (crest(true) - crest(false)) * ease(m);
    cov = clamp01((y - low) / soft / 2 + 0.5) * clamp01((top - y) / soft / 2 + 0.5) * clamp01(t * 40);
    return cov > 0 ? [A[0], A[1], A[2], cov] : null;
  });
}

// The flat front panel sewn under the knit collar band, coming to a point below the V where the NFL shield
// sits on it (Panthers, Saints).
//   spec: { c, w: [cm at the V, cm at the shoulders] (2.4, 1.2) }
//   field: Surface.neckField of the same region (cm from the collar, angle round the neck)
export function collarPanel(ctx, W, H, pos, field, spec) {
  const C = hex(spec.c), [w0, w1] = spec.w || [2.4, 1.2], soft = 0.05;
  // the collar's edge on the cloth: its lowest point and how fast it opens above that
  let y0 = Infinity, sx = 0, n = 0;
  const edge = (i) => field[i * 3] < 0.4 && pos[i * 3 + 2] > 0;
  for (let i = 0; i < W * H; i++) if (edge(i) && pos[i * 3 + 1] < y0) y0 = pos[i * 3 + 1];
  for (let i = 0; i < W * H; i++) if (edge(i) && Math.abs(pos[i * 3 + 1] - y0 - 0.045) < 0.003) { sx += Math.abs(pos[i * 3]); n++; }
  if (!n) return;
  const k = sx / n / 0.045, q = Math.hypot(1, k);
  paintTexels(ctx, W, H, (i) => {
    const a = Math.abs(field[i * 3 + 1]);
    if (!(field[i * 3] < w0 * 2.5) || a > 104 || pos[i * 3 + 2] < -0.04) return null;
    const up = pos[i * 3 + 1] - y0, t = clamp01((up - 0.02) / 0.03);
    // near the V the edges run on as straight lines, so they meet in a point instead of an arc
    const line = ((Math.abs(pos[i * 3]) - k * up) / q) * 100;
    const s = line + (field[i * 3] - line) * t;
    const w = (w0 + (w1 - w0) * clamp01(a / 80)) * clamp01((104 - a) / 14);
    return [C[0], C[1], C[2], clamp01((w - s) / soft / 2 + 0.5)];
  });
}

// Flat shapes on the front of the shoulders, laid out as seen from the front so they cross the armhole seam unbroken
// and run on over the top of the shoulder (Lions Rivalries slashes).
//   spec: { shapes: [[colour, [[x, y], ...], weave], ...], back }
//     x: cm out from the centre line, y: cm above the point of the V; both sides alike. weave: { c, cell cm }
//     twill over the shape. back: how far down behind the shoulder top they end (cm above the V, default 7)
// match: as for wingBand.
export function shoulderShapes(ctx, W, H, pos, f, { shapes, back = 7 }, match = null) {
  const list = shapes.map(([c, pts, tw]) => ({ c: hex(c), pts, tw: tw && { c: hex(tw.c), s: tw.cell || 0.3 } }));
  const top = f.arm[2], soft = 0.05;
  paintTexels(ctx, W, H, (i) => {
    if (Number.isNaN(pos[i * 3])) return null;
    let p = [Math.abs(pos[i * 3]), pos[i * 3 + 1], pos[i * 3 + 2]];
    if (pos[i * 3] < 0 && match) p = match(p);
    const x = p[0] * 100, y = (p[1] - f.yV) * 100, z = p[2];
    if ((z < top && y < back) || y < -20) return null;
    let col = null, al = 0;
    for (const { c, pts, tw } of list) {
      // signed distance to the outline, positive inside
      let d = Infinity, inside = false;
      for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
        const [xa, ya] = pts[a], [xb, yb] = pts[b], ex = xb - xa, ey = yb - ya;
        const t = clamp01(((x - xa) * ex + (y - ya) * ey) / (ex * ex + ey * ey));
        d = Math.min(d, Math.hypot(x - xa - ex * t, y - ya - ey * t));
        if ((ya > y) !== (yb > y) && x < (ex * (y - ya)) / ey + xa) inside = !inside;
      }
      const cov = clamp01((inside ? d : -d) / soft / 2 + 0.5);
      if (!cov) continue;
      let k = c;
      if (tw) {
        const u = x / tw.s, v = (z < top + 0.03 ? z * 100 : y) / tw.s, m = (((Math.floor(u) + Math.floor(v)) % 4) + 4) % 4;
        if (m < 2) { const q = v - Math.floor(v), h = q > 0.2 && q < 0.75 ? 1 : 0.25; k = c.map((n, j) => n + (tw.c[j] - n) * h); }
      }
      col = col ? col.map((n, j) => n + (k[j] - n) * cov) : k;
      al = Math.max(al, cov);
    }
    return col && [col[0], col[1], col[2], al];
  });
}

// Slim lens-shaped flecks in staggered rings round the neck, long near the collar and shrinking to
// dots down the sleeve (Seahawks Rivalries soundwave).
//   spec: { c: [colours], ring: cm between rings (1.25), from: cm of plain cloth at the collar (1.2),
//     to: cm from the collar where they end (26), len: [near, far] cm (4.4, 1.5), w: widest, cm (0.5),
//     front: degrees either side of the centre front left plain (38), back: the same at the back (52) }
export function neckFlecks(ctx, W, H, field, spec) {
  const cols = [].concat(spec.c).map(hex);
  const ring = spec.ring ?? 1.25, from = spec.from ?? 1.2, to = spec.to ?? 26, [l0, l1] = spec.len || [4.4, 1.5], w = spec.w ?? 0.5;
  const f0 = spec.front ?? 38, b0 = spec.back ?? 52;
  const cells = [];
  paintTexels(ctx, W, H, (i) => {
    const d = field[i * 3], ang = field[i * 3 + 1], R = field[i * 3 + 2];
    if (!(d > from - ring && d < to)) return null;
    const aa = Math.abs(ang);
    const row = Math.floor((d - from) / ring);
    if (row < 0) return null;
    const x = (d - from) / ring - row - 0.5;            // -0.5 .. 0.5 across the ring
    const t = clamp01((d - from) / (to - from));
    // each ring holds a whole number of flecks, so they stay evenly staggered all round
    let n = cells[row];
    if (!n) n = cells[row] = Math.max(8, Math.round((2 * Math.PI * (5.5 + from + (row + 0.5) * ring)) / (l0 + (l1 - l0) * Math.sqrt(clamp01((row * ring) / (to - from))))));
    const u = (ang / 360 + 0.5) * n + (row % 2) * 0.5, y = u - Math.floor(u) - 0.5;
    const mid = Math.abs(((Math.floor(u) + 0.5 - (row % 2) * 0.5) / n - 0.5) * 360);
    const grow = clamp01((mid - f0) / 14) * clamp01((180 - b0 - mid) / 14);   // fade out toward the chest and spine
    if (grow <= 0.05 || aa > 180) return null;
    const L = 0.4 * (0.35 + 0.65 * grow), yy = y / L;
    if (Math.abs(yy) >= 1) return null;
    const half = (w / ring / 2) * (0.5 + 0.5 * grow) * (1 - t * 0.25) * (1 - yy * yy);
    const cov = clamp01((half - Math.abs(x)) * ring / 0.05 + 0.5);
    if (cov <= 0) return null;
    // foil: the colours drift along the fleck and from ring to ring
    const p = cols.length > 1 ? (Math.sin(row * 1.7 + mid * 0.09 + yy * 1.1) * 0.5 + 0.5) * (cols.length - 1) : 0;
    const j = Math.min(cols.length - 1, Math.floor(p)), q = cols[Math.min(cols.length - 1, j + 1)], f = p - j, c = cols[j];
    void R;
    return [c[0] + (q[0] - c[0]) * f, c[1] + (q[1] - c[1]) * f, c[2] + (q[2] - c[2]) * f, cov];
  });
}

// Celtic braid of four interlaced strands along the x axis of `ctx`, which is scaled to cm.
// x0..x1, centre line yc, height h; closed pointed ends unless open[start, end].
export function braid(ctx, x0, x1, yc, h, { c, gap, line = null, pitch = null, open = [false, false] }) {
  const lw = line || h * 0.105, A = h / 2 - lw / 2, P = pitch || h * 1.9;
  const n = Math.max(1, Math.round((x1 - x0) / (P / 4))), L = ((x1 - x0) * 4) / n;   // whole quarter turns
  const TAU = Math.PI * 2;
  const env = (x) => {
    const e = P * 0.32;
    const a = open[0] ? 1 : Math.sin((Math.min(1, (x - x0) / e) * Math.PI) / 2), b = open[1] ? 1 : Math.sin((Math.min(1, (x1 - x) / e) * Math.PI) / 2);
    return Math.max(0, Math.min(a, b));
  };
  const Y = (k, x) => {
    const s = Math.sin(TAU * ((x - x0) / L + k / 4));
    return yc + A * env(x) * s * (1.12 - 0.12 * s * s);   // slightly flattened bends
  };
  const seg = (k, a, b, w, col) => {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    ctx.beginPath();
    const m = Math.max(4, Math.ceil((b - a) / (h * 0.03)));
    for (let i = 0; i <= m; i++) { const x = a + ((b - a) * i) / m; i ? ctx.lineTo(x, Y(k, x)) : ctx.moveTo(x, Y(k, x)); }
    ctx.stroke();
  };
  for (let k = 0; k < 4; k++) seg(k, x0, x1, lw, c);
  // over at 0, 3/8 and 5/8 of each strand's own wave, under at the crossings between
  const half = L * 0.05;
  for (let k = 0; k < 4; k++) for (let m = -1; m <= Math.ceil((x1 - x0) / L) + 1; m++) for (const p of [0, 3 / 8, 5 / 8]) {
    const x = x0 + (m + p - k / 4) * L, a = Math.max(x0, x - half), b = Math.min(x1, x + half);
    if (b - a < half) continue;
    seg(k, a, b, lw * 2.1, gap);
    seg(k, a - half * 0.25 < x0 ? x0 : a - half * 0.25, Math.min(x1, b + half * 0.25), lw, c);
  }
}

// ─── patterned stripe fills ────────────────────────────────────────────
// A stripe entry may take a third value, [colour, cm, fx]:
//   '#hex'                          tiled: grout lines of that colour every 1.25 cm (as on helmets)
//   { t: 'dots', c, r, step, rows } round holes or studs, radius r, every step cm; rows: where across the
//                                   stripe they run, as fractions of its width (default [0.5])
//   { t: 'weave', c, cell }         2x2 twill carbon weave, tows in c
//   { t: 'knot', c }                interlaced Celtic braid
//   { t: 'lines', c, n, w }         n fine lines along the stripe, w cm wide
//   { t: 'diamonds', c, w }         crossed fine lines (Packers Stock Certificate gold band)
//   { t: 'teeth', c, side }         a zigzag edge: teeth of colour c, 0.5 cm apart, cut in from side 0 (the first
//                                   edge: the hem side of a sleeve stripe) or 1
// Drawn on a strip canvas w x len cm (length along x), which the callers map onto the cloth.
export const hasFx = (stripes) => (stripes || []).some(([, , fx]) => fx);
export function fxStrip([col, w, fx], len, ppc = 28) {
  const c = makeCanvas(Math.max(2, Math.round(len * ppc)), Math.max(2, Math.round(w * ppc)));
  const ctx = c.getContext('2d');
  if (col) { ctx.fillStyle = col; ctx.fillRect(0, 0, c.width, c.height); }
  ctx.scale(ppc, ppc);
  if (typeof fx === 'string') {
    ctx.fillStyle = fx;
    const g = 0.09, step = 1.25;
    for (let x = step; x < len; x += step) ctx.fillRect(x - g / 2, 0, g, w);
    // a joint runs along wider strips too, so they read as rows of square tiles
    const rows = Math.max(1, Math.round(w / step));
    for (let r = 1; r < rows; r++) ctx.fillRect(0, (r * w) / rows - g / 2, len, g);
  } else if (fx.t === 'dots') {
    ctx.fillStyle = fx.c;
    const r = fx.r ?? 0.18, step = fx.step ?? 1.6;
    for (const f of fx.rows || [0.5]) for (let x = step / 2; x < len; x += step) { ctx.beginPath(); ctx.arc(x, w * f, r, 0, Math.PI * 2); ctx.fill(); }
  } else if (fx.t === 'weave') {
    weave(ctx, 0, 0, len, w, fx.c || '#3A3D42', fx.cell || 0.3);
  } else if (fx.t === 'knot') {
    const h = w * (fx.h ?? 0.86);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, len, w); ctx.clip();
    braid(ctx, -h * 2, len - 0.4, w / 2, h, { c: fx.c, gap: col || fx.bg || '#000000', open: [true, false] });
    ctx.restore();
  } else if (fx.t === 'lines') {
    ctx.fillStyle = fx.c;
    const n = fx.n ?? 4, lw = fx.w ?? 0.1;
    for (let k = 0; k < n; k++) ctx.fillRect(0, ((k + 0.5) * w) / n - lw / 2, len, lw);
  } else if (fx.t === 'diamonds') {
    ctx.strokeStyle = fx.c; ctx.lineWidth = fx.w ?? 0.05;
    const p = 0.62;
    ctx.beginPath();
    for (let x = -w * 2; x < len + w * 2; x += p) for (const s of [-1, 1]) { ctx.moveTo(x, s > 0 ? 0 : w); ctx.lineTo(x + w * 1.6, s > 0 ? w : 0); }
    ctx.stroke();
  } else if (fx.t === 'teeth') {
    // strips are laid with their first edge at the bottom on sleeves
    const p = 0.5, tall = 0.42, y0 = fx.side ? 0 : w, y1 = fx.side ? tall : w - tall;
    ctx.fillStyle = fx.c;
    ctx.beginPath();
    for (let x = 0; x < len; x += p) { ctx.moveTo(x, y0); ctx.lineTo(x + p / 2, y1); ctx.lineTo(x + p, y0); }
    ctx.fill();
  }
  return c;
}

// 2x2 twill: the tow on top alternates direction, shifted one cell a row
export function weave(ctx, x0, y0, w, h, c, s) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
  ctx.fillStyle = c;
  for (let j = 0; j * s < h + s; j++) for (let i = 0; i * s < w + s; i++) {
    const x = x0 + i * s, y = y0 + j * s;
    if ((i + j) % 4 < 2) ctx.fillRect(x, y + s * 0.2, s * 0.94, s * 0.4);
    else ctx.fillRect(x + s * 0.2, y, s * 0.4, s * 0.94);
  }
  ctx.restore();
}

// ─── free-ended leg stripes ────────────────────────────────────────────
// A stripe group down the outside of the leg with its own length, taper and slanted ends.
//   piece: { stripe: [[colour, cm, fx], ...], back to front,
//     at: cm of its centre from the side seam (+ toward the front; default 0),
//     edge: 'back' | 'front': `at` is that edge instead and the taper grows away from it,
//     start, stop: v up the leg (1 = waist, 0 = knee hem), taper: [k at start, k at stop],
//     cut: [top, bottom]: how much higher (cm) the end is at the front edge than at the back edge }
//   g: { X(cm, v), Y(v), Lcm } maps cm round the leg from the side seam, and v, to canvas pixels.
export function legPiece(ctx, piece, g) {
  const { stripe, at = 0, edge = null, start = 1, stop = 0.02, taper = [1, 1], cut = [0, 0] } = piece;
  const total = stripeTotal(stripe);
  const k = (v) => taper[1] + ((taper[0] - taper[1]) * (v - stop)) / (start - stop || 1);
  const left = (v) => (edge === 'back' ? at : edge === 'front' ? at - total * k(v) : at - (total * k(v)) / 2);
  // ends: v at fraction f across the group
  const top = (f) => start + ((f - 0.5) * cut[0]) / g.Lcm, bot = (f) => stop + ((f - 0.5) * cut[1]) / g.Lcm;
  let acc = 0;
  for (const s of stripe) {
    const [col, w, fx] = s, f0 = acc / total, f1 = (acc + w) / total;
    acc += w;
    if (!col && !fx) continue;
    const n = 48, side = (f) => Array.from({ length: n + 1 }, (_, i) => {
      const v = top(f) + ((bot(f) - top(f)) * i) / n;
      return [g.X(left(v) + total * k(v) * f, v), g.Y(v)];
    });
    const A = side(f0), B = side(f1);
    ctx.save();
    ctx.beginPath();
    A.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    for (let i = n; i >= 0; i--) ctx.lineTo(...B[i]);
    ctx.closePath();
    if (col) { ctx.fillStyle = col; ctx.fill(); }
    if (fx) {
      ctx.clip();
      warpStrip(ctx, fxStrip(s, (start - stop) * g.Lcm), (v) => [g.X(left(v) + total * k(v) * f0, v), g.X(left(v) + total * k(v) * f1, v)], start, stop, g.Y);
    }
    ctx.restore();
  }
}

// lays a strip (length along x) down the leg row by row between the edges X(v) → [left, right]
export function warpStrip(ctx, strip, X, start, stop, Y) {
  // turn it so its length runs down
  const c = makeCanvas(strip.height, strip.width), t = c.getContext('2d');
  t.rotate(Math.PI / 2); t.drawImage(strip, 0, -strip.height);
  const y0 = Y(start), y1 = Y(stop), step = 2;
  for (let y = y0; y < y1; y += step) {
    const v = start + ((stop - start) * (y - y0)) / (y1 - y0), [a, b] = X(v);
    if (b - a < 0.3) continue;
    const sy = ((y - y0) / (y1 - y0)) * c.height, sh = Math.min(c.height - sy, (step / (y1 - y0)) * c.height);
    if (sh > 0) ctx.drawImage(c, 0, sy, c.width, sh, a, y, b - a, step + 0.4);
  }
}

// ─── cloth effects ─────────────────────────────────────────────────────
// Heathered yarn: short flecks of a second colour along the knit, denser and lighter at random.
//   { c, amt = 0.5 }; cm per canvas pixel in x and y keep the yarn the same size on every panel
export function heather(ctx, W, H, { c, amt = 0.5 }, cmX, cmY, seed = 5) {
  const r = rng(seed);
  ctx.save();
  ctx.fillStyle = c;
  const len = 0.55 / cmX, th = Math.max(1, 0.05 / cmY);
  const n = Math.min(90000, Math.round((W * cmX * H * cmY * 14 * amt)));
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = (0.12 + r() * 0.3) * amt * 1.6;
    ctx.fillRect(r() * W, r() * H, len * (0.4 + r()), th);
  }
  ctx.restore();
}

// Speckle: fine wind-blown splatter, mostly pinhead specks with the odd ragged blot (Cardinals Rivalries).
//   per: specks per 10 cm2 (3.2)
export function speckle(ctx, W, H, { c, per = 3.2 }, cmX, cmY, seed = 7) {
  const r = rng(seed), n = Math.min(60000, Math.round((W * cmX * H * cmY * per) / 10));
  ctx.save();
  ctx.fillStyle = c;
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = r() * H, big = r(), s = big > 0.985 ? 0.24 + r() * 0.14 : big > 0.85 ? 0.12 + r() * 0.08 : 0.04 + r() * 0.06;   // radius, cm
    ctx.globalAlpha = big > 0.985 ? 0.4 + r() * 0.25 : 0.45 + r() * 0.45;
    ctx.beginPath();
    for (let k = 0, m = big > 0.85 ? 4 : 2; k < m; k++) {
      const a = r() * 6.283, d = k ? s * 0.8 : 0, q = s * (0.55 + r() * 0.5), ex = x + (Math.cos(a) * d) / cmX, ey = y + (Math.sin(a) * d) / cmY;
      ctx.moveTo(ex + q / cmX, ey);
      ctx.ellipse(ex, ey, q / cmX, (q * (0.6 + r() * 0.5)) / cmY, 0, 0, 6.2832);
    }
    ctx.fill();
  }
  ctx.restore();
}

// Frost: a cool haze with fine branching crystals, for the top of a jersey or the sides of the pants.
//   alpha(x, y) in canvas pixels gives how strongly it shows there.
export function frost(ctx, W, H, { c, c2 = '#FFFFFF' }, cmX, cmY, alpha, seed = 9) {
  const r = rng(seed), layer = makeCanvas(W, H), g = layer.getContext('2d');
  // haze: soft cloudy patches, built from value noise a few cm across
  const nx = Math.ceil((W * cmX) / 3) + 2, ny = Math.ceil((H * cmY) / 3) + 2;
  const small = makeCanvas(nx, ny), sg = small.getContext('2d');
  const [cr, cg, cb] = hex(c);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const v = r();
    sg.fillStyle = `rgba(${cr},${cg},${cb},${(0.25 + 0.75 * v).toFixed(3)})`;
    sg.fillRect(x, y, 1, 1);
  }
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, W * (1 + 2 / nx), H * (1 + 2 / ny));
  // crystals: straight needles that branch at 60 degrees
  const grow = (x, y, a, L, w) => {
    const x1 = x + (Math.cos(a) * L) / cmX, y1 = y + (Math.sin(a) * L) / cmY;
    g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y1); g.stroke();
    if (L < 0.35) return;
    for (let t = 0.3; t < 1; t += 0.24 + r() * 0.1) for (const s of [-1, 1]) {
      if (r() < 0.25) continue;
      grow(x + (x1 - x) * t, y + (y1 - y) * t, a + s * (Math.PI / 3 + (r() - 0.5) * 0.25), L * (0.42 - 0.2 * t) * (0.7 + r() * 0.6), w * 0.75);
    }
  };
  const n = Math.min(900, Math.round((W * cmX * H * cmY) / 16));
  for (let i = 0; i < n; i++) {
    g.strokeStyle = r() < 0.6 ? c2 : c; g.globalAlpha = 0.25 + r() * 0.35;
    grow(r() * W, r() * H, r() * Math.PI * 2, 1.4 + r() * 2.6, Math.max(0.8, 0.045 / cmY));
  }
  g.globalAlpha = 1;
  // fade it out
  const im = g.getImageData(0, 0, W, H), d = im.data;
  for (let y = 0, q = 3; y < H; y++) for (let x = 0; x < W; x++, q += 4) d[q] *= clamp01(alpha(x, y));
  g.putImageData(im, 0, 0);
  ctx.drawImage(layer, 0, 0);
}
