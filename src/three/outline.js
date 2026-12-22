// Outlines for cut twill: numbers and letters are cut with sharp corners, and each layer under the face repeats
// them. Growing a shape by distance rounds every outside corner, so the edge is traced as polygons instead and
// stroked with mitred joins; curves stay curves.

import { cpuCanvas, alphaOf } from './sdf.js';

// Closed polygons [[x, y], ...] round the 0.5 iso-line of an alpha field (canvas pixel coordinates).
export function trace(a, W, H) {
  const next = new Int32Array(2 * W * H).fill(-1);
  const at = (x, y) => a[y * W + x] >= 0.5;
  // edge ids: 2i = from pixel i to its right-hand neighbour, 2i + 1 = to the one below
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const i = y * W + x;
    const c = (at(x, y) ? 1 : 0) | (at(x + 1, y) ? 2 : 0) | (at(x + 1, y + 1) ? 4 : 0) | (at(x, y + 1) ? 8 : 0);
    if (!c || c === 15) continue;
    const T = 2 * i, R = 2 * (i + 1) + 1, B = 2 * (i + W), L = 2 * i + 1;
    // each crossing leads on with the inside on the same hand
    switch (c) {
      case 1: next[T] = L; break;
      case 2: next[R] = T; break;
      case 3: next[R] = L; break;
      case 4: next[B] = R; break;
      case 5: next[T] = L; next[B] = R; break;
      case 6: next[B] = T; break;
      case 7: next[B] = L; break;
      case 8: next[L] = B; break;
      case 9: next[T] = B; break;
      case 10: next[R] = T; next[L] = B; break;
      case 11: next[R] = B; break;
      case 12: next[L] = R; break;
      case 13: next[T] = R; break;
      default: next[L] = T;
    }
  }
  const point = (e) => {
    const i = e >> 1, x = i % W, y = (i / W) | 0, j = e & 1 ? i + W : i + 1;
    const t = (0.5 - a[i]) / (a[j] - a[i]);
    return e & 1 ? [x + 0.5, y + 0.5 + t] : [x + 0.5 + t, y + 0.5];
  };
  const loops = [];
  for (let s = 0; s < next.length; s++) {
    if (next[s] < 0) continue;
    const pts = [];
    let e = s;
    while (next[e] >= 0) { pts.push(point(e)); const n = next[e]; next[e] = -1; e = n; }
    if (pts.length > 7) loops.push(sharpen(simplify(pts, 0.12)));
  }
  return loops;
}

function simplify(p, tol) {
  const n = p.length, keep = new Uint8Array(n);
  // split the loop at its two farthest-apart extremes, then Douglas-Peucker on both halves
  let a = 0, b = 0, best = -1;
  for (let i = 0; i < n; i++) if (p[i][0] + p[i][1] < p[a][0] + p[a][1]) a = i;
  for (let i = 0; i < n; i++) { const d = Math.hypot(p[i][0] - p[a][0], p[i][1] - p[a][1]); if (d > best) { best = d; b = i; } }
  keep[a] = keep[b] = 1;
  const stack = [[a, b < a ? b + n : b], [b, a < b ? a + n : a]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const A = p[i % n], B = p[j % n], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1;
    let m = -1, md = tol;
    for (let k = i + 1; k < j; k++) {
      const q = p[k % n], d = Math.abs((q[0] - A[0]) * dy - (q[1] - A[1]) * dx) / l;
      if (d > md) { md = d; m = k; }
    }
    if (m > 0) { keep[m % n] = 1; stack.push([i, m], [m, j]); }
  }
  return p.filter((_, i) => keep[i]);
}

// Antialiasing clips a sharp corner into a sliver or two of edge, a couple of pixels in all: put the corner back
function sharpen(p) {
  const n = p.length, len = p.map((a, i) => Math.hypot(p[(i + 1) % n][0] - a[0], p[(i + 1) % n][1] - a[1]));
  const s = len.findIndex((l) => l > 3);   // start on a long edge, so that no run of slivers wraps round
  if (s < 0) return p;
  const out = [];
  for (let k = 1; k <= n; k++) {
    const i = (s + k) % n;
    let run = 0, m = 0;
    while (m < 5 && len[(i + m) % n] <= 3) { run += len[(i + m) % n]; m++; }
    const A = p[(i + n - 1) % n], B = p[i], C = p[(i + m) % n], E = p[(i + m + 1) % n];
    const u = [B[0] - A[0], B[1] - A[1]], v = [E[0] - C[0], E[1] - C[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), cr = u[0] * v[1] - u[1] * v[0];
    if (m && run <= 3.2 && k + m <= n && lu > 3 && lv > 3 && Math.abs(cr) > 0.3 * lu * lv) {
      const t = ((C[0] - B[0]) * v[1] - (C[1] - B[1]) * v[0]) / cr, x = B[0] + u[0] * t, y = B[1] + u[1] * t;
      if (Math.hypot(x - (B[0] + C[0]) / 2, y - (B[1] + C[1]) / 2) < 3) { out.push([x, y]); k += m; continue; }
    }
    out.push(B);
  }
  return out;
}

// Alpha (W x H) of the traced shape grown by r px with mitred corners
export function growMitred(loops, W, H, r = 0, limit = 3) {
  const c = cpuCanvas(W, H), g = c.getContext('2d');
  g.beginPath();
  for (const p of loops) { p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
  g.fill('evenodd');
  if (r > 0) {
    g.lineJoin = 'miter'; g.miterLimit = limit; g.lineWidth = 2 * r;
    g.stroke();
  }
  return alphaOf(c);
}

// ─── SVG path data → box ───────────────────────────────────────────────

// [minX, minY, maxX, maxY] of path data (all commands, absolute or relative)
export function pathBox(d) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const add = (x, y) => { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); };
  const need = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
  let x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, prev = '';
  const bez = (p) => {
    for (let k = 0; k <= 24; k++) {
      const t = k / 24, u = 1 - t;
      if (p.length === 6) add(u * u * p[0] + 2 * u * t * p[2] + t * t * p[4], u * u * p[1] + 2 * u * t * p[3] + t * t * p[5]);
      else add(u ** 3 * p[0] + 3 * u * u * t * p[2] + 3 * u * t * t * p[4] + t ** 3 * p[6], u ** 3 * p[1] + 3 * u * u * t * p[3] + 3 * u * t * t * p[5] + t ** 3 * p[7]);
    }
  };
  for (const m of d.matchAll(/([a-df-zA-DF-Z])([^a-df-zA-DF-Z]*)/g)) {
    let C = m[1].toUpperCase();
    const rel = m[1] !== C, N = need[C];
    const v = [];
    // numbers one at a time: they need no separators, and an arc's two flags are single digits
    for (let r = m[2]; ;) {
      const q = r.match(C === 'A' && (v.length % 7 === 3 || v.length % 7 === 4) ? /^[\s,]*([01])/ : /^[\s,]*([-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?)/i);
      if (!q) break;
      v.push(Number(q[1])); r = r.slice(q[0].length);
    }
    if (C === 'Z') { x = sx; y = sy; prev = C; continue; }
    for (let i = 0; i + N <= v.length; i += N) {
      const a = v.slice(i, i + N), ox = rel ? x : 0, oy = rel ? y : 0, x0 = x, y0 = y;
      if (C === 'H') x = a[0] + ox; else if (C === 'V') y = a[0] + oy; else { x = a[N - 2] + ox; y = a[N - 1] + oy; }
      if (C === 'C') { bez([x0, y0, a[0] + ox, a[1] + oy, a[2] + ox, a[3] + oy, x, y]); cx = a[2] + ox; cy = a[3] + oy; }
      else if (C === 'S') { const c = 'CS'.includes(prev) && prev; bez([x0, y0, c ? 2 * x0 - cx : x0, c ? 2 * y0 - cy : y0, a[0] + ox, a[1] + oy, x, y]); cx = a[0] + ox; cy = a[1] + oy; }
      else if (C === 'Q') { bez([x0, y0, a[0] + ox, a[1] + oy, x, y]); cx = a[0] + ox; cy = a[1] + oy; }
      else if (C === 'T') { const c = 'QT'.includes(prev) && prev; cx = c ? 2 * x0 - cx : x0; cy = c ? 2 * y0 - cy : y0; bez([x0, y0, cx, cy, x, y]); }
      else if (C === 'A') arcPoints(x0, y0, ...a.slice(0, 5), x, y).forEach((p) => add(...p));
      else add(x, y);
      if (C === 'M') { sx = x; sy = y; C = 'L'; }
      prev = C;
    }
  }
  return box;
}

function arcPoints(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
  if (!rx || !ry) return [[x2, y2]];
  const p = (phi * Math.PI) / 180, c = Math.cos(p), s = Math.sin(p);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, X = c * dx + s * dy, Y = -s * dx + c * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const L = (X * X) / (rx * rx) + (Y * Y) / (ry * ry);
  if (L > 1) { rx *= Math.sqrt(L); ry *= Math.sqrt(L); }
  const den = rx * rx * Y * Y + ry * ry * X * X;
  const q = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / (den || 1)));
  const Cx = (q * rx * Y) / ry, Cy = (-q * ry * X) / rx;
  const cx = c * Cx - s * Cy + (x1 + x2) / 2, cy = s * Cx + c * Cy + (y1 + y2) / 2;
  const t0 = Math.atan2((Y - Cy) / ry, (X - Cx) / rx);
  let dt = Math.atan2((-Y - Cy) / ry, (-X - Cx) / rx) - t0;
  if (fs && dt < 0) dt += 2 * Math.PI; if (!fs && dt > 0) dt -= 2 * Math.PI;
  return Array.from({ length: 33 }, (_, k) => {
    const t = t0 + (dt * k) / 32, ex = rx * Math.cos(t), ey = ry * Math.sin(t);
    return [c * ex - s * ey + cx, s * ex + c * ey + cy];
  });
}
