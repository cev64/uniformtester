// Sews the collars onto the finished player: node tools/build_collar.mjs [player.glb player.json]
//
// Replaces the collar meshes in the model (every other part is written back bit for bit) and meta.collar.
//   collar      Nike Vapor F.U.S.E.: one flat band of even width all round the neck, its front closed by a
//               V-shaped insert; the arms and the insert are one surface, the seams between them are drawn
//   collarknit  the older game jersey: a narrower rib-knit band whose stripes run on through the point of the V
//
// The band starts from the neckline (NECK), which stands up round the neck, and comes to lie on the torso's own
// cloth, over the edge of its neck hole. Each half is laid out as a flat strip: s = cm along the neckline from
// the point of the V, t = cm across from the neck edge. The strips run on past the V (s < 0) and are cut where
// they meet on the centre line, so nothing is stretched there.
//
// uv0: u = (s + ext) / len, both halves alike; v = the strip of the canvas (0 its top):
//   the face from t = -PAD to width + PAD, below it the lining, from the fold down inside the neck
// meta.collar[type] = { width, ext, len, pad, lining, rows } in cm (rows = height of the canvas), tip: height of the outer point,
//   inner: height of the inner point (m), level: s on the outer edge at the height of the inner point (cm)
// meta.collar: yoke, tack, yokes: seams of the torso that go with it, as [u, v] of its map
import fs from 'node:fs';
import { NodeIO, Accessor } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const [, , GLB = 'public/models/player.glb', META = 'public/models/player.json'] = process.argv;
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(GLB), meta = JSON.parse(fs.readFileSync(META, 'utf8'));

// ─── vectors ──────────────────────────────────────────────────────────
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(...a);
const unit = (a) => mul(a, 1 / (len(a) || 1));
const mix = (a, b, t) => add(mul(a, 1 - t), b, t);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const table = (T, x) => {                                      // [[x, y], ...] with smooth steps
  let i = 1; while (i < T.length - 1 && x > T[i][0]) i++;
  const [xa, ya] = T[i - 1], [xb, yb] = T[i]; return ya + (yb - ya) * ss(xa, xb, x);
};

// ─── the torso's cloth round the neck ─────────────────────────────────
const node = (name) => doc.getRoot().listNodes().find((n) => n.getMesh()?.listPrimitives()[0]?.getMaterial()?.getName() === name);
function triangles(name, keep) {
  const n = node(name), M = n.getWorldMatrix(), out = [];
  for (const p of n.getMesh().listPrimitives()) {
    const P = p.getAttribute('POSITION'), T = p.getAttribute('TEXCOORD_0'), N = p.getAttribute('NORMAL'), I = p.getIndices().getArray(), e = [];
    const at = (i) => { P.getElement(i, e); const [x, y, z] = e; return [0, 1, 2].map((k) => M[k] * x + M[4 + k] * y + M[8 + k] * z + M[12 + k]); };
    const tx = (i) => { T.getElement(i, e); return e.slice(0, 2); };
    const nr = (i) => { N.getElement(i, e); return e.slice(0, 3); };
    for (let t = 0; t < I.length; t += 3) {
      const q = [I[t], I[t + 1], I[t + 2]], p3 = q.map(at);
      if (p3.some(keep)) out.push({ p: p3, n: q.map(nr), uv: q.map(tx), lo: [0, 1, 2].map((k) => Math.min(...p3.map((v) => v[k]))), hi: [0, 1, 2].map((k) => Math.max(...p3.map((v) => v[k]))) });
    }
  }
  return out;
}
// (only what faces out: under the V the drape folds slack cloth back in, out of sight)
const allCloth = triangles('jersey', (p) => p[1] > 1.5 && Math.abs(p[0]) < 0.19), cloth = allCloth.filter((t) => {
  const g = cross(sub(t.p[1], t.p[0]), sub(t.p[2], t.p[0])), m = mul(add(add(t.p[0], t.p[1]), t.p[2]), 1 / 3);
  return dot(g, add(unit([m[0], 0, m[2]]), [0, 0.6, 0])) > 0;
});
// open edges of the cloth: the neck hole
const key = (p) => p.map((v) => Math.round(v * 2e4)).join(), edges = new Map();
for (const t of cloth) for (let k = 0; k < 3; k++) { const id = [key(t.p[k]), key(t.p[(k + 1) % 3])].sort().join('|'); edges.set(id, (edges.get(id) || 0) + 1); }

const CURL = 0.003;
const rimPts = new Set(); for (const [id, n] of edges) if (n === 1) id.split('|').forEach((k) => rimPts.add(k));
// The last millimetres of the cloth curl in round the edge of the hole. The band spans that curl, it doesn't follow it.
const rimAt = [...rimPts].map((k) => k.split(',').map((v) => v / 2e4)).filter((p) => p[1] > 1.55);
const lie = cloth.filter((t) => { const m = mul(add(add(t.p[0], t.p[1]), t.p[2]), 1 / 3); return !rimAt.some((p) => len(sub(p, m)) < CURL); });
const lieRim = new Set(); { const e = new Map(); for (const t of lie) for (let k = 0; k < 3; k++) { const id = [key(t.p[k]), key(t.p[(k + 1) % 3])].sort().join('|'); e.set(id, (e.get(id) || 0) + 1); } edges.clear(); for (const [id, n] of e) { edges.set(id, n); if (n === 1) id.split('|').forEach((k) => lieRim.add(k)); } }
const CELL = 0.01, cells = new Map(), cellOf = (v) => Math.floor(v / CELL);
for (const t of lie) for (let x = cellOf(t.lo[0]); x <= cellOf(t.hi[0]); x++) for (let y = cellOf(t.lo[1]); y <= cellOf(t.hi[1]); y++) for (let z = cellOf(t.lo[2]); z <= cellOf(t.hi[2]); z++) {
  const id = `${x},${y},${z}`; if (!cells.has(id)) cells.set(id, []); cells.get(id).push(t);
}
function around(p) {                                            // the triangles that can hold the nearest point
  const [x, y, z] = p.map(cellOf);
  for (let r = 1; r < 6; r++) {
    const S = new Set();
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) for (const t of cells.get(`${x + i},${y + j},${z + k}`) || []) S.add(t);
    if (S.size) return S;
  }
  return lie;
}

// nearest point of the cloth: { q, n: smooth normal, h: height over it, free: past an open edge }
function nearest(p) {
  let best = Infinity, r = null;
  for (const t of around(p)) {
    let b = 0;
    for (let k = 0; k < 3; k++) { const d = Math.max(t.lo[k] - p[k], p[k] - t.hi[k], 0); b += d * d; }
    if (b >= best) continue;
    const [a, B, c] = t.p, ab = sub(B, a), ac = sub(c, a), ap = sub(p, a);
    // closest point of a triangle (Ericson)
    const d1 = dot(ab, ap), d2 = dot(ac, ap), bp = sub(p, B), d3 = dot(ab, bp), d4 = dot(ac, bp), cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
    const va = d3 * d6 - d5 * d4, vb = d5 * d2 - d1 * d6, vc = d1 * d4 - d3 * d2;
    let v, w;
    if (d1 <= 0 && d2 <= 0) [v, w] = [0, 0];
    else if (d3 >= 0 && d4 <= d3) [v, w] = [1, 0];
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) [v, w] = [d1 / (d1 - d3), 0];
    else if (d6 >= 0 && d5 <= d6) [v, w] = [0, 1];
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) [v, w] = [0, d2 / (d2 - d6)];
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const k = (d4 - d3) / (d4 - d3 + (d5 - d6)); [v, w] = [1 - k, k]; } else { const k = 1 / (va + vb + vc); [v, w] = [vb * k, vc * k]; }
    const q = add(add(a, ab, v), ac, w), d = len(sub(p, q)) ** 2;
    if (d < best) {
      best = d; const u = 1 - v - w, B3 = [u, v, w];
      const zero = [0, 1, 2].filter((k) => B3[k] < 1e-6);
      let free = false;                                         // on the rim, and pulling away from it sideways
      for (const k of zero) { const e = [key(t.p[(k + 1) % 3]), key(t.p[(k + 2) % 3])].sort().join('|'); if (edges.get(e) === 1) free = true; }
      if (zero.length === 2) { if (lieRim.has(key(t.p[[0, 1, 2].find((k) => !zero.includes(k))]))) free = true; }
      r = { q, n: unit(add(add(mul(t.n[0], u), t.n[1], v), t.n[2], w)), free };
    }
  }
  const d = sub(p, r.q); r.h = dot(d, r.n);
  r.free = r.free && len(add(d, r.n, -r.h)) > 2e-4;
  return r;
}

// how far the cloth stands above a point, along n (within 8 mm)
function above(p, n) {
  let best = 0;
  for (const t of allCloth) {
    if ([0, 1, 2].some((k) => t.lo[k] > p[k] + 0.008 || t.hi[k] < p[k] - 0.008)) continue;
    const [a, b, c] = t.p, e1 = sub(b, a), e2 = sub(c, a), h = cross(n, e2), d = dot(e1, h); if (Math.abs(d) < 1e-14) continue;
    const s0 = sub(p, a), u = dot(s0, h) / d, q = cross(s0, e1), v = dot(n, q) / d; if (u < 0 || v < 0 || u + v > 1) continue;
    const l = dot(e2, q) / d; if (l > best && l < 0.008) best = l;
  }
  return best;
}

// ─── the neckline ─────────────────────────────────────────────────────
// Left half of the neck edge from the point of the V to the centre back, and a point 1.6 cm out from it across the
// band: where a taut collar runs over the pads and round the neck. It was drawn on a player whose neck hole was
// HOLE, and moves with the neck hole of this one: [distance from the axis, height] every 15 degrees, front to back.
const HOLE = [
  [0.1356, 1.6076], [0.1299, 1.6230], [0.1139, 1.6506], [0.1008, 1.6730], [0.0977, 1.6910], [0.1019, 1.7067], [0.1083, 1.7221],
  [0.1148, 1.7311], [0.1171, 1.7304], [0.1127, 1.7228], [0.1016, 1.7167], [0.0919, 1.7137], [0.0880, 1.7126],
];
const AX = 0.03, NH = 13;
function neckHole() {
  const q = [...rimPts].map((k) => k.split(',').map((v) => v / 2e4)).filter((p) => p[1] > 1.5 && Math.hypot(p[0], p[2] - AX) < 0.17).map(([x, y, z]) => [Math.atan2(Math.abs(x), z - AX), Math.hypot(x, z - AX), y]);
  return Array.from({ length: NH }, (_, i) => {                 // a line fitted to the rim either side of the angle
    const a = (i / (NH - 1)) * Math.PI, near = q.filter((p) => Math.abs(p[0] - a) < 0.16), mid = [1, 2].map((c) => near.map((p) => p[c]).sort((x, y) => x - y)[near.length >> 1]);
    // (loose edges elsewhere in the cloth lie well off the rim)
    const w = q.map((p) => (Math.hypot(p[1] - mid[0], p[2] - mid[1]) < 0.02 ? Math.exp(-(((p[0] - a) / 0.1) ** 2)) : 0)), W = w.reduce((x, y) => x + y, 0), m = q.reduce((x, p, k) => x + p[0] * w[k], 0) / W;
    return [1, 2].map((c) => { const v = q.reduce((x, p, k) => x + p[c] * w[k], 0) / W; let n = 0, d = 1e-9; q.forEach((p, k) => { n += w[k] * (p[0] - m) * (p[c] - v); d += w[k] * (p[0] - m) ** 2; }); return +(v + (n / d) * (a - m)).toFixed(4); });
  });
}
const here = neckHole(), shift = here.map((h, i) => h.map((v, k) => v - (HOLE[i] || h)[k]));
console.log('neck hole moved (mm, out/up, front to back)', shift.map((m) => m.map((v) => (v * 1e3).toFixed(0)).join('/')).join(' '));
if (process.env.HOLE) { console.log(JSON.stringify(here)); process.exit(); }
const front0 = shift[0][1], back0 = shift[NH - 1][1];
const follow = ([x, y, z]) => {
  const a = Math.atan2(Math.abs(x), z - AX), f = clamp((a / Math.PI) * (NH - 1), 0, NH - 1.001), i = f | 0, [dr, dy] = mix([...shift[i], 0], [...shift[i + 1], 0], f - i), r = Math.hypot(x, z - AX), k = (r + dr) / r;
  return [x * k, y + dy, AX + (z - AX) * k];
};
const NECK = [
  [[-0.0019, 1.6177, 0.1628], [0.0098, 1.6135, 0.1686]], [[0.0102, 1.6298, 0.1512], [0.0229, 1.6239, 0.1576]],
  [[0.0196, 1.6409, 0.1410], [0.0330, 1.6358, 0.1470]], [[0.0283, 1.6521, 0.1302], [0.0419, 1.6474, 0.1350]],
  [[0.0359, 1.6633, 0.1192], [0.0497, 1.6587, 0.1222]], [[0.0431, 1.6755, 0.1092], [0.0563, 1.6701, 0.1095]],
  [[0.0506, 1.6889, 0.1007], [0.0626, 1.6815, 0.0985]], [[0.0598, 1.7011, 0.0918], [0.0695, 1.6914, 0.0891]],
  [[0.0700, 1.7117, 0.0817], [0.0782, 1.7004, 0.0787]], [[0.0793, 1.7212, 0.0694], [0.0871, 1.7090, 0.0664]],
  [[0.0871, 1.7295, 0.0556], [0.0950, 1.7175, 0.0528]], [[0.0921, 1.7376, 0.0403], [0.1012, 1.7269, 0.0370]],
  [[0.0938, 1.7451, 0.0240], [0.1033, 1.7351, 0.0206]], [[0.0928, 1.7497, 0.0069], [0.1030, 1.7396, 0.0043]],
  [[0.0892, 1.7500, -0.0111], [0.1000, 1.7402, -0.0131]], [[0.0817, 1.7474, -0.0273], [0.0914, 1.7369, -0.0319]],
  [[0.0691, 1.7448, -0.0402], [0.0752, 1.7323, -0.0465]], [[0.0531, 1.7428, -0.0483], [0.0559, 1.7287, -0.0540]],
  [[0.0355, 1.7414, -0.0526], [0.0368, 1.7265, -0.0568]], [[0.0176, 1.7405, -0.0546], [0.0185, 1.7252, -0.0575]],
  [[0, 1.7401, -0.0551], [0, 1.7246, -0.0576]],
].map((st) => st.map(follow));
const smoothRow = (P, n, fix) => {                              // even out a polyline, ends handled by `fix`
  for (let it = 0; it < n; it++) { const Q = P.map((p, i) => (i && i < P.length - 1 ? mix(p, mul(add(P[i - 1], P[i + 1]), 0.5), 0.5) : p)); fix?.(Q); P = Q; }
  return P;
};
function resample(P, n) {
  const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + len(sub(P[i], P[i - 1])));
  const at = (d) => { let i = 1; while (i < P.length - 1 && L[i] < d) i++; return mix(P[i - 1], P[i], (d - L[i - 1]) / (L[i] - L[i - 1])); };
  return { P: Array.from({ length: n }, (_, i) => at((L.at(-1) * i) / (n - 1))), L: L.at(-1), at };
}

// ─── one collar ───────────────────────────────────────────────────────
const CM = 0.01, OFF = 0.0014;                                  // the band's face over the cloth
function build({ width, raise, columns, rows, lining }) {
  const W = width * CM;
  // the neck edge, moved up (away from the chest) by `raise` metres
  const half = NECK.map(([a, b], i) => add(a, unit(sub(b, a)), -table(raise, i / (NECK.length - 1))));
  const out0 = NECK.map(([a, b]) => unit(sub(b, a)));
  // cut or carry on to the centre line at the front
  while (half.length > 2 && half[1][0] <= 0) { half.shift(); out0.shift(); }
  { const [a, b] = half, k = -a[0] / (b[0] - a[0]); half[0] = [0, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  const n = 161;
  const c = smoothRow(resample(half, n).P, 60, (Q) => { Q.at(-1)[1] = Q.at(-2)[1]; Q.at(-1)[2] = Q.at(-2)[2]; Q.at(-1)[0] = 0; });
  const R = resample(c, n), L = R.L, ds = L / (n - 1);
  const o = resample(out0, n).P;
  const T0 = unit(sub(R.P[8], R.P[0]));
  // a regular grid over the flat strip: s from -EX to L, t from 0 to W
  const EX = 2.3 * W, ne = Math.ceil(EX / ds), NS = ne + n, NT = 13, dt = W / (NT - 1);
  const G = [];
  for (let i = 0; i < NS; i++) {
    const s = i - ne, base = s < 0 ? add(R.P[0], T0, s * ds) : R.P[s];
    const T = s < 6 ? T0 : unit(sub(R.P[Math.min(n - 1, s + 1)], R.P[s - 1]));
    let d = o[clamp(s, 2, n - 1)]; d = unit(add(d, T, -dot(d, T)));
    if (s === n - 1) { d[0] = 0; d = unit(d); }
    const row = [base]; let p = base;
    for (let j = 1; j < NT; j++) {
      let q = add(p, d, dt); const h = nearest(q);
      if (!h.free) { q = add(q, h.n, OFF - h.h); d = unit(mix(d, unit(sub(q, p)), 0.6)); d = unit(add(d, T, -dot(d, T))); q = add(p, unit(sub(q, p)), dt); }
      row.push(q); p = q;
    }
    G.push(row);
  }
  // taut and even: smooth both ways, keep it on the cloth and the neck edge where it is
  const mir = (p) => [-p[0], p[1], p[2]];
  for (let it = 0; it < 90; it++) {
    const Q = G.map((r) => r.slice());
    for (let i = 0; i < NS; i++) for (let j = 1; j < NT; j++) {
      const a = i ? G[i - 1][j] : null, b = i < NS - 1 ? G[i + 1][j] : mir(G[i - 1][j]);
      let p = G[i][j];
      if (a) p = mix(p, mul(add(a, b), 0.5), 0.5);
      if (j < NT - 1) p = mix(p, mul(add(G[i][j - 1], G[i][j + 1]), 0.5), 0.25);
      Q[i][j] = p;
    }
    for (let i = 0; i < NS; i++) {
      for (let j = 1; j < NT; j++) {
        if (it % 6 === 5 || it > 84) {
          const h = nearest(Q[i][j]);
          if (!h.free) { const low = OFF - h.h; if (low > 0 || j > NT - 4) Q[i][j] = add(Q[i][j], h.n, low * (low > 0 ? 1 : 0.7)); }
        }
        // the width stays what it is
        const d = sub(Q[i][j], Q[i][j - 1]), l = len(d); Q[i][j] = add(Q[i][j - 1], d, dt / l);
      }
      if (i === NS - 1) for (const p of Q[i]) p[0] = 0;
    }
    G.splice(0, NS, ...Q);
  }
  const at = (s, t) => {                                        // bilinear on the grid (metres)
    const x = clamp(s / ds + ne, 0, NS - 1.0001), y = clamp(t / dt, 0, NT - 1.0001), i = x | 0, j = y | 0;
    return mix(mix(G[i][j], G[i + 1][j], x - i), mix(G[i][j + 1], G[i + 1][j + 1], x - i), y - j);
  };
  const norm = (s, t) => { const e = 0.0012; return unit(cross(sub(at(s, Math.min(W, t + e)), at(s, Math.max(0, t - e))), sub(at(s + e, t), at(s - e, t)))); };
  const sign = norm(L / 2, W / 2)[1] > 0 ? 1 : -1;
  // where the strip meets the centre line, for each t
  const cut = (t) => { let a = -EX, b = 0.4 * W; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; at(m, t)[0] < 0 ? (a = m) : (b = m); } return (a + b) / 2; };
  const ext = -cut(W) / CM;
  let level = 0; { let a = -EX, b = 12 * CM; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; at(m, W)[1] < at(0, 0)[1] ? (a = m) : (b = m); } level = (a + b) / 2 / CM; }

  // the section: [t, height over the face, v, occlusion]; the face, a soft fold at the neck edge, the lining inside
  const PAD = 0.3, V = (t) => t / CM + PAD, VL = (t) => width + 3 * PAD + t / CM, H = width + 4 * PAD + lining;
  const TH = 0.0021, sec = [];
  for (let k = 0; k <= 2; k++) { const t = lining * CM * (1 - k / 2) + 0.0012 * (k / 2); sec.push([t, -TH, VL(t), 0.42 + 0.2 * (k / 2)]); }
  sec.push([-0.0006, -TH * 0.75, V(-0.0024), 0.75], [-0.0011, -TH * 0.3, V(-0.0012), 0.9], [0.0002, 0, V(0.0002), 1]);
  for (let k = 1; k <= rows; k++) sec.push([0.0002 + ((W - 0.0012) * k) / rows, 0, V(0.0002 + ((W - 0.0012) * k) / rows), 1]);
  sec.push([W, -OFF * 0.45, V(W), 0.86], [W + 0.0003, -OFF * 1.4, V(W + 0.001), 0.7]);

  const P = [], N = [], UV = [], C = [], I = [], S = columns, bl = 0.09;
  const nr = sec.length;
  // columns closer together round the V, where the outer edge turns
  const S0 = Array.from({ length: S }, (_, k) => { const x = k / (S - 1); return L * (0.45 * x + 0.55 * x * x); });
  const pts = sec.map(([t, h]) => S0.map((s) => {
    const tt = clamp(t, 0, W), sx = s + cut(tt) * Math.max(0, 1 - s / bl) ** 1.5;
    const nn = mul(norm(sx, tt), sign), over = t < 0 ? t : t > W ? t - W : 0;
    let p = add(at(sx, tt), nn, h);
    if (over) p = add(p, unit(sub(at(sx, Math.min(W, tt + 1e-3)), at(sx, Math.max(0, tt - 1e-3)))), over);
    if (s === 0) p[0] = 0; if (s === L) p[0] = 0;
    return { p, s: sx };
  }));
  // normals of the finished section
  const nrm = pts.map((r, i) => r.map((q, k) => {
    const a = pts[Math.max(0, i - 1)][k].p, b = pts[Math.min(nr - 1, i + 1)][k].p;
    const l = k ? r[k - 1].p : mir(r[1].p), g = k < S - 1 ? r[k + 1].p : mir(r[S - 2].p);
    const x = mul(cross(sub(b, a), sub(g, l)), sign); if (k === 0 || k === S - 1) x[0] = 0;
    return unit(x);
  }));
  for (const side of [1, -1]) {
    const off = P.length / 3;
    pts.forEach((r, i) => r.forEach((q, k) => {
      P.push(q.p[0] * side, q.p[1], q.p[2]); N.push(nrm[i][k][0] * side, nrm[i][k][1], nrm[i][k][2]);
      UV.push((q.s / CM + ext) / (L / CM + ext), sec[i][2] / H); C.push(sec[i][3], 0, 0, 1);
    }));
    for (let i = 0; i < nr - 1; i++) for (let k = 0; k < S - 1; k++) {
      const a = off + i * S + k, b = a + 1, c2 = a + S, d = c2 + 1;
      const f = (side > 0) === (sign > 0) ? [a, c2, b, b, c2, d] : [a, b, c2, b, d, c2];
      I.push(...f);
    }
  }
  const q = (x) => Math.round(x * 1e4) / 1e4;
  // poking through? cloth standing out of the face, seen along its normal
  let low = 0;
  for (let i = 5; i < 5 + rows; i++) for (let k = 0; k < S - 1; k++) for (const f of [0, 0.5]) {
    const n4 = [nrm[i][k], nrm[i + 1][k], nrm[i][k + 1], nrm[i + 1][k + 1]], p4 = [pts[i][k].p, pts[i + 1][k].p, pts[i][k + 1].p, pts[i + 1][k + 1].p];
    low = Math.max(low, f ? above(mix(p4[1], p4[2], f), unit(add(n4[1], n4[2]))) : above(p4[0], n4[0]));
  }
  console.log(`width ${width} cm, neckline ${(2 * L * 100).toFixed(1)} cm, V ${(ext).toFixed(2)} cm on, inner ${q(at(0, 0)[1])}, tip ${q(at(cut(W), W)[1])}, ${I.length / 3} triangles, cloth stands out of the face by ${(low * 1000).toFixed(2)} mm at most`);
  return { P, N, UV, C, I, meta: { width, ext: q(ext), len: q(L / CM + ext), pad: PAD, lining, rows: q(H), inner: q(at(0, 0)[1]), level: q(level), tip: q(at(cut(W), W)[1]) } };
}

const TYPES = {
  collar: { width: 3.7, raise: [[0, 0.0040], [0.3, 0.0025], [0.6, 0.0045], [0.8, 0.0070], [1, 0.0080]], columns: 74, rows: 5, lining: 3.5 },
  collarknit: { width: 3.0, raise: [[0, 0.0005], [0.3, 0.0005], [0.6, 0.0008], [1, 0.0015]], columns: 70, rows: 4, lining: 2.85 },
};

// ─── write ────────────────────────────────────────────────────────────
const root = doc.getRoot(), buffer = root.listBuffers()[0], ref = node('jersey'), scene = root.listScenes()[0];
const [k] = ref.getScale(), t0 = ref.getTranslation();         // the model's own quantization
for (const name of Object.keys(TYPES)) {
  const old = node(name);
  if (old) { const m = old.getMesh(); for (const p of m.listPrimitives()) { for (const a of [...p.listAttributes(), p.getIndices()]) a.dispose(); p.dispose(); } m.dispose(); old.dispose(); }
  const b = build(TYPES[name]);
  const acc = (type, arr, norm = true) => doc.createAccessor().setBuffer(buffer).setType(type).setArray(arr).setNormalized(norm);
  const P = Int16Array.from(b.P, (v, i) => Math.round(((v - t0[i % 3]) / k) * 32767));
  const UV = Uint16Array.from(b.UV, (v) => Math.round(clamp(v) * 65535));
  const mat = root.listMaterials().find((m) => m.getName() === name) || doc.createMaterial(name);
  const prim = doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', Uint16Array.from(b.I), false))
    .setAttribute('POSITION', acc('VEC3', P)).setAttribute('NORMAL', acc('VEC3', Int8Array.from(b.N, (v) => Math.round(v * 127))))
    .setAttribute('TEXCOORD_0', acc('VEC2', UV)).setAttribute('COLOR_0', acc('VEC4', Uint8Array.from(b.C, (v) => Math.round(v * 255))));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)).setScale([k, k, k]).setTranslation(t0));
  (meta.collar[name === 'collar' ? 'fuse' : 'knit'] = b.meta);
}
// the seams of the jersey that go with it, as [u, v] of the torso's map: the front yoke, a wide V whose point lies
// under the collar's, and the bar tack at the collar's point
const front = (x, y) => {
  let best = null;
  for (const t of cloth) {
    if (x < t.lo[0] || x > t.hi[0] || y < t.lo[1] || y > t.hi[1]) continue;
    const [a, b, c] = t.p, d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    const v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d, w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d;
    if (!(v >= 0 && w >= 0 && v + w <= 1)) continue;
    const z = a[2] + (b[2] - a[2]) * v + (c[2] - a[2]) * w;
    if (z > 0 && (!best || z > best.z)) best = { z, uv: [0, 1].map((k) => Math.round((t.uv[0][k] + (t.uv[1][k] - t.uv[0][k]) * v + (t.uv[2][k] - t.uv[0][k]) * w) * 1e4) / 1e4) };
  }
  return best?.uv;
};
const { tip } = meta.collar.fuse;
meta.collar.yoke = [];
for (let x = -0.185; x < 0.186; x += 0.005) { const q = front(x, tip - 0.018 + 0.3 * Math.abs(x)); if (q) meta.collar.yoke.push(q); }
meta.collar.tack = front(0, tip - 0.0035);
// level yokes: the same line at a range of heights, 1 cm apart
const TOP = +(1.63 + front0).toFixed(4);
meta.collar.yokes = { top: TOP, step: 0.01, rows: [] };
for (let r = 0; r < 9; r++) { const row = []; for (let x = -0.185; x < 0.186; x += 0.01) row.push(front(x, TOP - r * 0.01) || 0); meta.collar.yokes.rows.push(row); }
meta.collar.seam = +(1.7141 + back0).toFixed(4);                                         // the back neck seam the names hang from (m)
fs.writeFileSync(META, JSON.stringify(meta, null, 1) + '\n');
await io.write(GLB, doc);
console.log(`${GLB} ${(fs.statSync(GLB).size / 1024).toFixed(0)} KB`);
