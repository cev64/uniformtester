// Where each texel of a garment texture sits on the body.
//
// Some graphics follow the garment, not its UV layout: bands along the armhole seam, flecks in
// rings round the neck. Baking the mesh's positions into its UV space lets the texture painters
// (garments.js) draw those from real distances on whatever body is loaded, so they stay put when the
// model or its UVs change. Metres in the player's space: +x the player's left, +y up, +z the front.

import { Matrix4, Vector3 } from 'three';

// Position map of a region: Float32 [x, y, z] per texel, NaN where no cloth maps to it.
// keep(centroid) picks which triangles to bake (e.g. the left sleeve; the right one mirrors it).
function bake(meshes, W, H, keep = () => true) {
  const pos = new Float32Array(W * H * 3).fill(NaN);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), m = new Vector3();
  // linings and turned-under edges share the UVs of the cloth over them but are wound the other way: they go in
  // first and the outside of the cloth over them
  let wind = 0, under = null;
  for (const pass of [0, 1, 2]) for (const mesh of meshes) {
    const g = mesh.geometry, P = g.attributes.position, T = g.attributes.uv, I = g.index;
    if (!T) continue;
    const n = I ? I.count : P.count;
    for (let t = 0; t < n; t += 3) {
      const [i, j, k] = [0, 1, 2].map((q) => (I ? I.getX(t + q) : t + q));
      a.fromBufferAttribute(P, i).applyMatrix4(mesh.matrix);
      b.fromBufferAttribute(P, j).applyMatrix4(mesh.matrix);
      c.fromBufferAttribute(P, k).applyMatrix4(mesh.matrix);
      m.copy(a).add(b).add(c).divideScalar(3);
      if (!keep(m)) continue;
      const x0 = T.getX(i) * W, y0 = T.getY(i) * H, x1 = T.getX(j) * W, y1 = T.getY(j) * H, x2 = T.getX(k) * W, y2 = T.getY(k) * H;
      const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(det) < 1e-9) continue;
      if (!pass) { wind += Math.sign(det); continue; }
      if ((det * wind > 0) !== (pass === 2)) continue;
      const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2) - 1)), xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2) + 1));
      const ya = Math.max(0, Math.floor(Math.min(y0, y1, y2) - 1)), yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2) + 1));
      // a texel just outside the triangle is still filled (once), so the edges bleed
      const slack = 1.2 * Math.max(Math.hypot(x1 - x0, y1 - y0), Math.hypot(x2 - x0, y2 - y0), Math.hypot(x2 - x1, y2 - y1)) / Math.abs(det);
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
        const px = x + 0.5 - x0, py = y + 0.5 - y0;
        const v = (px * (y2 - y0) - (x2 - x0) * py) / det, w = ((x1 - x0) * py - px * (y1 - y0)) / det, u = 1 - v - w;
        const low = Math.min(u, v, w);
        const q = (y * W + x) * 3;
        if (low < 0 && (low < -slack || (!Number.isNaN(pos[q]) && !(pass === 2 && under?.[y * W + x])))) continue;
        (under ||= new Uint8Array(W * H))[y * W + x] = pass === 1 ? 1 : 0;
        pos[q] = a.x * u + b.x * v + c.x * w; pos[q + 1] = a.y * u + b.y * v + c.y * w; pos[q + 2] = a.z * u + b.z * v + c.z * w;
      }
    }
  }
  return pos;
}

// Gives texels no cloth maps to the position of the nearest one that has cloth, so nothing shows through at the
// edges and thin gaps of the UV layout.
function spread(pos, W, H) {
  let q = [];
  for (let i = 0; i < W * H; i++) if (!Number.isNaN(pos[i * 3])) q.push(i);
  if (!q.length) return pos;
  while (q.length) {
    const next = [];
    for (const i of q) {
      const x = i % W, y = (i / W) | 0;
      for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y ? i - W : -1, y < H - 1 ? i + W : -1]) {
        if (j < 0 || !Number.isNaN(pos[j * 3])) continue;
        pos[j * 3] = pos[i * 3]; pos[j * 3 + 1] = pos[i * 3 + 1]; pos[j * 3 + 2] = pos[i * 3 + 2];
        next.push(j);
      }
    }
    q = next;
  }
  return pos;
}

// Open edges of a mesh (one triangle only), as points about every `step` metres.
function rim(meshes, keep, step = 0.006) {
  const v = new Vector3(), edges = new Map();
  for (const mesh of meshes) {
    const g = mesh.geometry, P = g.attributes.position, T = g.attributes.uv, I = g.index;
    const at = (i) => { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrix); return [v.x, v.y, v.z, T ? T.getY(i) : 0]; };
    const key = (p) => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
    const n = I ? I.count : P.count;
    for (let t = 0; t < n; t += 3) {
      const q = [0, 1, 2].map((k) => at(I ? I.getX(t + k) : t + k)), ks = q.map(key);
      for (let k = 0; k < 3; k++) {
        const e = [ks[k], ks[(k + 1) % 3]];
        if (e[0] === e[1]) continue;
        const id = e.sort().join('|');
        const r = edges.get(id);
        if (r) r.n++; else edges.set(id, { n: 1, a: q[k], b: q[(k + 1) % 3] });
      }
    }
  }
  const pts = [];
  for (const { n, a, b } of edges.values()) {
    if (n !== 1 || !keep(a, b)) continue;
    const L = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), m = Math.max(1, Math.ceil(L / step));
    for (let i = 0; i < m; i++) pts.push([0, 1, 2].map((q) => a[q] + ((b[q] - a[q]) * (i + 0.5)) / m));
  }
  return pts;
}

// Bilinear enlargement of a field with n channels, channel 1 an angle in degrees. Texels next to a jump take the
// nearest value.
function enlarge(f, w, h, n, W, H) {
  const out = new Float32Array(W * H * n);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(h - 1, Math.max(0, ((y + 0.5) * h) / H - 0.5)), y0 = Math.min(h - 2, fy | 0), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(w - 1, Math.max(0, ((x + 0.5) * w) / W - 0.5)), x0 = Math.min(w - 2, fx | 0), tx = fx - x0;
      const a = (y0 * w + x0) * n, b = a + n, c = a + w * n, d = c + n, o = (y * W + x) * n;
      const near = ty < 0.5 ? (tx < 0.5 ? a : b) : tx < 0.5 ? c : d;
      const lo = Math.min(f[a], f[b], f[c], f[d]), hi = Math.max(f[a], f[b], f[c], f[d]);
      if (!(hi - lo < 4)) { for (let k = 0; k < n; k++) out[o + k] = f[near + k]; continue; }
      for (let k = 0; k < n; k++) {
        const base = f[near + k], v = (i) => { let q = f[i + k]; if (k === 1) q += q - base > 180 ? -360 : q - base < -180 ? 360 : 0; return q; };
        let r = (v(a) * (1 - tx) + v(b) * tx) * (1 - ty) + (v(c) * (1 - tx) + v(d) * tx) * ty;
        if (k === 1) r = r > 180 ? r - 360 : r < -180 ? r + 360 : r;
        out[o + k] = r;
      }
    }
  }
  return out;
}

export class Surface {
  // root: the player's group; positions are in its space, whatever its own transform is
  constructor(meshes, meta, root) {
    this.meta = meta; this.memo = new Map();
    const inv = new Matrix4();
    root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
    this.meshes = Object.fromEntries(Object.entries(meshes).map(([k, list]) => [k, list.map((m) => ({ geometry: m.geometry, matrix: new Matrix4().multiplyMatrices(inv, m.matrixWorld) }))]));
  }

  get(key, make) {
    if (!this.memo.has(key)) this.memo.set(key, make());
    return this.memo.get(key);
  }

  // region: 'sleeve' (the player's left; the right mirrors it) or 'jersey'
  positions(region, W, H) {
    return this.get(`p${region}${W}x${H}`, () => spread(bake(this.meshes[region] || [], W, H, region === 'sleeve' ? (m) => m.x > 0 : undefined), W, H));
  }

  // The outside of a sleeve (side: +1 the player's left) `m` metres of cloth above the hem.
  sleevePoint(m, side = 1) {
    const { meta, W = 64, H = 256 } = this;
    const pos = this.positions('sleeve', W, H), y = Math.round((1 - m / (meta?.regions?.sleeve?.length || 0.2458)) * H);
    const q = (Math.min(H - 1, Math.max(0, y)) * W + W / 2) * 3;
    return Number.isNaN(pos[q]) ? null : new Vector3(side * pos[q], pos[q + 1], pos[q + 2]);
  }

  // Landmarks for graphics laid out in the player's own space (metres): the V of the neck, the armhole's centre,
  // the outermost point of the left sleeve and the height of its hem there.
  frame() {
    return this.get('frame', () => {
      const m = this.meta || {}, gs = m.ground_shift || 0, W = 64, H = 128, pos = this.positions('sleeve', W, H);
      const vV = m.collar?.front_uv ? Math.min(...m.collar.front_uv.map(([, v]) => v)) : 0.82;
      const z0 = (m.jersey?.z0 ?? 0.95) + gs, z1 = (m.jersey?.z1 ?? 1.6) + gs;
      let xo = 0, zo = 0, yo = 0;
      for (let i = 0; i < W * H; i++) if (pos[i * 3] > xo) { xo = pos[i * 3]; yo = pos[i * 3 + 1]; zo = pos[i * 3 + 2]; }
      const q = ((H - 2) * W + W / 2) * 3;
      return { yV: z0 + vV * (z1 - z0), arm: this.armhole().c, xo, yo, zo, yh: pos[q + 1] };
    });
  }

  // The armhole seam of a sleeve (side: +1 the player's left): its open edge away from the hem. The right one is
  // given mirrored, as the pose is not quite symmetrical.
  armhole(side = 1) {
    return this.get(`armhole${side}`, () => {
      const pts = rim(this.meshes.sleeve || [], (a, b) => a[0] * side > 0 && !(a[3] > 0.97 && b[3] > 0.97));
      if (side < 0) for (const p of pts) p[0] = -p[0];
      const c = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / (pts.length || 1));
      return { pts, c };
    });
  }

  // The pose isn't quite symmetrical, but both sleeves share one texture. Moves a mirrored point p [x > 0, y, z] of the
  // right half of the torso so that its armhole seam lands on the left one; nothing moves at the centre line.
  matchLeft(p) {
    const N = 72, T = this.get('matchLeft', () => {
      const ring = (side) => {
        const { pts, c } = this.armhole(side), bins = Array.from({ length: N }, () => [0, 0, 0, 0]);
        for (const q of pts) {
          const b = bins[Math.floor((Math.atan2(q[2] - c[2], q[1] - c[1]) / (2 * Math.PI) + 1.5) * N) % N];
          for (let k = 0; k < 3; k++) b[k] += q[k]; b[3]++;
        }
        const at = (i) => { for (let d = 0; d < N; d++) for (const s of [d, -d]) { const b = bins[(i + s + N) % N]; if (b[3]) return b.slice(0, 3).map((v) => v / b[3]); } return c; };
        return { c, pts: bins.map((_, i) => at(i)) };
      };
      return { L: ring(1), R: ring(-1) };
    });
    const u = (Math.atan2(p[2] - T.R.c[2], p[1] - T.R.c[1]) / (2 * Math.PI) + 1.5) * N - 0.5, i = Math.floor(u), f = u - i, a = i % N, b = (i + 1) % N;
    const mix = (S, k) => S.pts[a][k] * (1 - f) + S.pts[b][k] * f, s = Math.min(1, Math.max(0, p[0] / mix(T.R, 0))), w = s * s * (3 - 2 * s);
    return p.map((v, k) => v + (mix(T.L, k) - mix(T.R, k)) * w);
  }

  // For each sleeve texel: [cm from the armhole seam, angle of the nearest seam point round the
  // armhole in degrees: 0 the top of the shoulder, 90 the front, -90 the back, 180 the armpit].
  // region 'jersey' gives the same on the torso, distances negative and blank beyond 15 cm (both sides alike).
  sleeveField(W, H, region = 'sleeve') {
    if (W * H > 140000) return this.get(`sf${region}${W}x${H}`, () => { const w = W >> 2, h = H >> 2; return enlarge(this.sleeveField(w, h, region), w, h, 2, W, H); });
    return this.get(`sf${region}${W}x${H}`, () => {
      const pos = this.positions(region, W, H), torso = region === 'jersey', far = torso ? 0.0225 : Infinity;
      const out = new Float32Array(W * H * 2).fill(NaN);
      const sides = [1, -1].map((side) => {
        const { pts, c } = this.armhole(torso ? side : 1);
        return { pts, ang: pts.map((p) => (Math.atan2(p[2] - c[2], p[1] - c[1]) * 180) / Math.PI) };
      });
      if (!sides[0].pts.length || !sides[1].pts.length) return out;
      for (let i = 0; i < W * H; i++) {
        const x = torso ? Math.abs(pos[i * 3]) : pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        if (Number.isNaN(x)) continue;
        const { pts, ang } = sides[pos[i * 3] < 0 ? 1 : 0];
        // a soft nearest point: the angle is averaged over the closest stretch of seam so it runs smoothly
        let d0 = Infinity;
        for (const p of pts) { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; if (d < d0) d0 = d; }
        if (d0 > far) continue;
        const r = Math.sqrt(d0), soft = 0.004 + r * 0.12;
        let sx = 0, sy = 0;
        for (let k = 0; k < pts.length; k++) {
          const p = pts[k], d = Math.sqrt((p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2) - r;
          if (d > soft * 4) continue;
          const w = Math.exp(-d / soft);
          sx += Math.cos((ang[k] * Math.PI) / 180) * w; sy += Math.sin((ang[k] * Math.PI) / 180) * w;
        }
        out[i * 2] = torso ? -r * 100 : r * 100; out[i * 2 + 1] = (Math.atan2(sy, sx) * 180) / Math.PI;
      }
      return out;
    });
  }

  // For each texel of a region: [cm from the collar, angle round the neck in degrees: 0 the front, 90 the
  // player's left, 180 the back, cm from the neck's axis].
  neckField(region, W, H) {
    if (W * H > 140000) return this.get(`nf${region}${W}x${H}`, () => { const w = W >> 2, h = H >> 2; return enlarge(this.neckField(region, w, h), w, h, 3, W, H); });
    return this.get(`nf${region}${W}x${H}`, () => {
      const pos = this.positions(region, W, H);
      const v = new Vector3(), pts = [], all = [];
      for (const m of this.meshes.collar || []) {
        const P = m.geometry.attributes.position, n = Math.max(1, Math.floor(P.count / 260));
        for (let i = 0; i < P.count; i++) {
          const p = v.fromBufferAttribute(P, i).applyMatrix4(m.matrix).toArray();
          all.push(p); if (i % n === 0) pts.push(p);
        }
      }
      const out = new Float32Array(W * H * 3).fill(NaN);
      if (!pts.length) return out;
      const cz = pts.reduce((s, p) => s + p[2], 0) / pts.length;
      for (let i = 0; i < W * H; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        if (Number.isNaN(x)) continue;
        let d0 = Infinity;
        for (const p of pts) { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; if (d < d0) d0 = d; }
        // close to the collar the coarse points would leave a scalloped edge: measure to all of them
        if (d0 < 0.0036) for (const p of all) { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; if (d < d0) d0 = d; }
        out[i * 3] = Math.sqrt(d0) * 100; out[i * 3 + 1] = (Math.atan2(x, z - cz) * 180) / Math.PI; out[i * 3 + 2] = Math.hypot(x, z - cz) * 100;
      }
      return out;
    });
  }
}
