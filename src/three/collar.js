// The collar: its colours, relief and weave.
//
// Two collars are modelled (tools/build_collar.mjs):
//   'fuse'  Nike Vapor F.U.S.E.: one flat band 3.7 cm wide right round the neck. In front its arms end on a slanted
//           seam and a V-shaped insert closes the collar: mesh windows between welded bars, the NFL shield sewn on it.
//   'knit'  the older game jersey (Packers): a 3 cm rib-knit band, its stripes meeting in the point of the V.
//
// jersey.collar:
//   none            the F.U.S.E. collar in the jersey's own colour
//   colour          the same in one other colour
//   [[colour, cm], ...]   stripes from the neck edge outward, jersey colour past the last one
//   { type, c, bands, insert, stop, rib, lining }
//     c: colour of the band (default the jersey's), bands: stripes on it as above, insert: colour of the V insert (default c),
//     stop: { v, back, c, cut } the stripes end this many cm short of the V and of the centre back, the rest in c (default the
//       band's colour), cut on a slant leaning `cut` cm (0.8),
//     rib: rib-knit arms (default with stripes), lining: colour of the inside
//
// Both halves of a collar share one half of canvas. Everything is laid out in cm: s along the neck edge from the
// point of the V, t across the band from the neck edge.

import { makeCanvas, shade, luminance } from './paint.js';
import { heightCanvas, heightFinish, zoneTex } from './fabric.js';

const PX = 50;                                                  // px per cm of the canvases

export function collarSpec(jersey) {
  const raw = jersey.collar, o = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : Array.isArray(raw) ? { bands: raw } : { c: raw };
  let bands = o.bands || [], c = o.c;
  if (bands.length === 1 && bands[0][1] >= 2) { c ||= bands[0][0]; bands = []; }
  c ||= jersey.base;
  return {
    type: 'fuse', ...o, c, bands,
    insert: o.insert || (jersey.collarInsert ? [].concat(jersey.collarInsert)[0] : c),
    stop: o.stop || jersey.collarStop || null, rib: o.rib ?? (o.type === 'knit' || bands.length > 0), lining: o.lining || c,
  };
}
// the canvas of a collar: size and the way from cm to pixels
function sheet(M) {
  const W = Math.round(M.len * PX), H = Math.round(M.rows * PX), kx = W / M.len, ky = H / M.rows;
  return { W, H, kx, ky, X: (s) => (s + M.ext) * kx, Y: (t) => (t + M.pad) * ky, L: (d) => (M.width + 3 * M.pad + d) * ky };
}

// ─── the insert ───────────────────────────────────────────────────────
// (s, t) outlines measured from photos of the real one: the slanted seam at the end of each arm, and on each side
// three mesh windows, long slivers leaning the same way, the first half hidden by the shield.
const SEAM = [5.6, 4.2];                                        // s at the neck edge and at the outer edge
const WINDOWS = [
  [[-0.75, 0.75], [0.85, 0.72], [-0.75, 1.5], [-1.45, 1.35]],
  [[1.45, 0.75], [4.15, 0.55], [4.1, 0.75], [-0.35, 2.72], [-1.6, 2.85], [-0.75, 1.85]],
  [[0.75, 2.72], [3.65, 1.35], [4.05, 1.3], [3.95, 2.05], [3.25, 2.5], [0.95, 2.9]],
];
const seamAt = (M, t) => SEAM[0] + ((SEAM[1] - SEAM[0]) * t) / M.width;
function insertPath(g, S, M, inset = 0) {
  const a = -M.ext - 1;
  g.beginPath(); g.moveTo(S.X(a), S.Y(-M.pad)); g.lineTo(S.X(seamAt(M, -M.pad) - inset), S.Y(-M.pad));
  g.lineTo(S.X(seamAt(M, M.width + M.pad) - inset), S.Y(M.width + M.pad)); g.lineTo(S.X(a), S.Y(M.width + M.pad)); g.closePath();
}
function windowPath(g, S, pts, r = 0.07) {
  const n = pts.length, P = pts.map(([s, t]) => [S.X(s), S.Y(t)]);
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!i) g.moveTo(...m);
    g.arcTo(...b, ...P[(i + 1) % n], r * PX);
  }
  g.closePath();
}
const line = (g, S, pts, off = 0) => { g.beginPath(); pts.forEach(([s, t], i) => g[i ? 'lineTo' : 'moveTo'](S.X(s) + off, S.Y(t))); };
const stitches = (g, S, pts, wide = 0.055) => { g.save(); g.setLineDash([0.2 * PX, 0.13 * PX]); g.lineWidth = wide * PX; line(g, S, pts); g.stroke(); g.restore(); };

// ─── colour ───────────────────────────────────────────────────────────
export function paintCollar(jersey, metaAll) {
  const spec = collarSpec(jersey), M = metaAll.collar[spec.type], S = sheet(M), { W, H, X, Y } = S;
  const c = makeCanvas(W, H), g = c.getContext('2d');
  const face = Y(M.width + M.pad), fuse = spec.type === 'fuse', E = -M.ext - 1, end = M.len - M.ext + 1;
  g.fillStyle = spec.c; g.fillRect(0, 0, W, H);
  // stripes; the first runs on over the fold at the neck edge, one that reaches the outer edge over that
  let acc = 0;
  spec.bands.forEach(([col, w], i) => {
    const y0 = i ? Y(acc) : 0; acc += w;
    g.fillStyle = col || spec.c; g.fillRect(0, y0, W, (acc > M.width - 0.06 ? face : Y(acc)) - y0);
  });
  if (spec.stop) {
    const { v = 0, back = 0, c: fill = spec.c, cut = 0.8 } = spec.stop, far = M.len - M.ext;
    g.fillStyle = fill;
    const quad = (a, b, d) => { g.beginPath(); g.moveTo(X(a), 0); g.lineTo(X(b), 0); g.lineTo(X(d), face); g.lineTo(X(a), face); g.fill(); };
    if (v) quad(E, v + cut / 2, v - cut / 2);
    if (back) { g.beginPath(); g.moveTo(X(far - back + cut / 2), 0); g.lineTo(X(end), 0); g.lineTo(X(end), face); g.lineTo(X(far - back - cut / 2), face); g.fill(); }
  }
  if (jersey.feathers) slashes(g, S, M, jersey.feathers.c || jersey.feathers);
  if (jersey.collarStars) {
    // small stars set into the front of the collar either side of the V (Patriots Nor'easter)
    const { c: col, n = 3 } = jersey.collarStars; g.fillStyle = col;
    for (let k = 0; k < n; k++) {
      const x = X(7 + k * 4.6), y = Y(M.width / 2), R = 0.8 * PX;
      g.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? R * 0.42 : R; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
      g.fill();
    }
  }
  if (jersey.collarFeathers) feathers(g, S, M, jersey.collarFeathers);
  if (fuse && spec.insert !== spec.c || fuse && (spec.bands.length || jersey.feathers)) { g.fillStyle = spec.insert; insertPath(g, S, M); g.fill(); }
  // the lining, with the taped seam to the body cloth at its foot
  g.fillStyle = spec.lining; g.fillRect(0, S.L(-0.45), W, H);
  g.fillStyle = shade(jersey.base, luminance(jersey.base) > 0.4 ? -0.12 : 0.1); g.fillRect(0, S.L(M.lining - 0.55), W, H);
  // thread, a shade off the cloth it runs in
  const thread = (col) => { g.strokeStyle = shade(col, luminance(col) > 0.5 ? -0.16 : 0.14); g.globalAlpha = 0.55; };
  if (fuse) {
    thread(spec.insert);
    stitches(g, S, [[E, 0.3], [seamAt(M, 0.3) - 0.3, 0.3], [seamAt(M, M.width - 0.32) - 0.3, M.width - 0.32], [E, M.width - 0.32]], 0.05);
    g.globalAlpha = 1;
  }
  return c;
}

// Ravens: the back half of the collar solid, breaking up at the front into slashes that root on the band's outer
// edge and point down to the V
function slashes(g, S, M, col) {
  const { X, Y } = S, n = 6, pitch = 2.35, s0 = 3, out = M.width + 0.2, far = M.len - M.ext + 0.2;
  const P = (s, t) => [X(s), Y(t)];
  g.fillStyle = col;
  for (let k = 0; k < n; k++) {
    const s = s0 + k * pitch, tip = 1.2 - k * 0.12, l = 2.8 + k * 0.4;
    g.beginPath(); g.moveTo(...P(s, tip));
    g.quadraticCurveTo(...P(s + l * 0.5, tip + (out - tip) * 0.35), ...P(s + l, out)); g.lineTo(...P(s + l + 1.95, out));
    g.quadraticCurveTo(...P(s + l * 0.8, tip + (out - tip) * 0.25), ...P(s, tip)); g.fill();
  }
  const s = s0 + n * pitch;
  g.beginPath(); g.moveTo(...P(s, 0.55)); g.quadraticCurveTo(...P(s + 2.6, 1.1), ...P(s + 5.2, out));
  g.lineTo(...P(far, out)); g.lineTo(...P(far, -0.3)); g.lineTo(...P(s + 3, -0.3)); g.quadraticCurveTo(...P(s + 1.5, 0.35), ...P(s, 0.55)); g.fill();
}

// Seahawks: small feathers in pairs, chevrons pointing down to the V
function feathers(g, S, M, { c, n = 6 }) {
  const { X, Y } = S; g.fillStyle = c;
  for (let k = 0; k < n; k++) {
    const a = [6.4 + k * 1.2, M.width / 2];
    for (const q of [-1, 1]) {
      const e = [a[0] + 1.05, a[1] + q * 0.85], m = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2], l = Math.hypot(e[0] - a[0], e[1] - a[1]);
      const nx = (-(e[1] - a[1]) / l) * 0.22, ny = ((e[0] - a[0]) / l) * 0.22;
      g.beginPath(); g.moveTo(X(a[0]), Y(a[1]));
      g.quadraticCurveTo(X(m[0] + nx), Y(m[1] + ny), X(e[0]), Y(e[1])); g.quadraticCurveTo(X(m[0] - nx), Y(m[1] - ny), X(a[0]), Y(a[1])); g.fill();
    }
  }
}

// ─── relief ───────────────────────────────────────────────────────────
const grey = (v) => { const k = Math.round(128 + 127 * v); return `rgb(${k},${k},${k})`; };

export function collarDetail(metaAll, type, aniso = 8) {
  const M = metaAll.collar[type], S = sheet(M), { W, H, X, Y } = S, { c: hc, ctx: g } = heightCanvas(W, H), E = -M.ext - 1, end = M.len - M.ext + 1;
  g.lineJoin = 'round'; g.lineCap = 'butt';
  const stroke = (v, w) => { g.strokeStyle = grey(v); g.lineWidth = w * PX; };
  // the band is a tube of cloth pressed flat: soft along its edges
  const roll = (y0, y1, v0, v1) => { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, grey(v0)); q.addColorStop(1, grey(v1)); g.fillStyle = q; g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)); };
  roll(Y(M.width + M.pad), Y(M.width - 0.22), -0.35, 0);
  if (type === 'fuse') {
    // the body cloth is stitched to it just inside the outer edge
    stroke(-0.3, 0.05); line(g, S, [[E, M.width - 0.26], [end, M.width - 0.26]]); g.stroke();
    // insert: thinner than the arms, which are turned under and sewn down on it
    insertPath(g, S, M); g.save(); g.clip(); g.fillStyle = grey(-0.28); g.fillRect(0, 0, W, Y(M.width + M.pad)); roll(Y(M.width + M.pad), Y(M.width - 0.15), -0.55, -0.28);
    // its hem all round, two rows of stitches
    const hem = [[E, 0.42], [seamAt(M, 0.42) - 0.44, 0.42], [seamAt(M, M.width - 0.46) - 0.44, M.width - 0.46], [E, M.width - 0.46]];
    stroke(-0.45, 0.05); line(g, S, hem); g.stroke();
    g.strokeStyle = grey(-0.62); stitches(g, S, [[E, 0.3], [seamAt(M, 0.3) - 0.3, 0.3], [seamAt(M, M.width - 0.32) - 0.3, M.width - 0.32], [E, M.width - 0.32]]);
    // the windows: a welded bar round each, the mesh lying lower
    for (const w of WINDOWS) {
      stroke(-0.5, 0.36); windowPath(g, S, w); g.stroke();
      stroke(-0.02, 0.25); windowPath(g, S, w); g.stroke();
      stroke(-0.5, 0.07); windowPath(g, S, w); g.stroke();
      g.fillStyle = grey(-0.62); windowPath(g, S, w); g.fill();
    }
    g.restore();
    // the seam: the arm's folded end stands up over the insert
    const sm = [[seamAt(M, -M.pad), -M.pad], [seamAt(M, M.width + M.pad), M.width + M.pad]];
    stroke(0.2, 0.2); line(g, S, sm, 0.1 * PX); g.stroke();
    stroke(-0.75, 0.06); line(g, S, sm, -0.03 * PX); g.stroke();
  } else {
    // ribs are the weave's; a cover stitch holds the band's outer edge
    stroke(-0.35, 0.07); line(g, S, [[E, M.width - 0.12], [end, M.width - 0.12]]); g.stroke();
  }
  // lining: tape over the seam
  g.fillStyle = grey(0.2); g.fillRect(0, S.L(M.lining - 0.55), W, H);
  return heightFinish(hc, W, H, 5, aniso, 1);
}

export function collarZones(metaAll, type, aniso = 8) {
  const M = metaAll.collar[type], S = sheet(M), { W, H } = S, c = makeCanvas(W, H), g = c.getContext('2d');
  g.fillStyle = 'rgb(0,255,0)'; g.fillRect(0, 0, W, H);
  if (type === 'fuse') {
    // the insert's bars are a smooth, tightly woven cloth
    g.fillStyle = 'rgb(0,250,255)'; insertPath(g, S, M); g.fill();
    for (const w of WINDOWS) {
      g.strokeStyle = 'rgb(0,205,255)'; g.lineWidth = 0.34 * PX; windowPath(g, S, w); g.stroke();
      g.strokeStyle = 'rgb(0,250,255)'; g.lineWidth = 0.22 * PX; windowPath(g, S, w); g.stroke();
      g.fillStyle = 'rgb(255,190,0)'; windowPath(g, S, w); g.fill();
    }
    g.strokeStyle = 'rgb(0,95,255)'; g.lineWidth = 0.09 * PX; line(g, S, [[seamAt(M, -M.pad), -M.pad], [seamAt(M, M.width + M.pad), M.width + M.pad]], -0.04 * PX); g.stroke();
  }
  return zoneTex(c, aniso);
}
