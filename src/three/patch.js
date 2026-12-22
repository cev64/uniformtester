import * as THREE from 'three';
import { asset } from '../assets.js';
import { SUPER_BOWL_BY_ID } from '../data/superbowls.js';
import { heightToNormal } from './fabric.js';
import { patchNormal, projectDecal } from './project.js';
import { alphaOf, cpuCanvas, signedDistance } from './sdf.js';

// The Super Bowl patch on the chest: moulded, metallized plastic (FiberLok's ChromaFlex, often sold as
// "FlexChrome"), worn in every Super Bowl since XLV. What close-up photos of the real ones show:
//   - a clear, glossy plastic base about 0.5 mm thick, its edge some 3 to 4 mm outside the logo and following
//     it with rounded corners. The jersey shows through it, also between the letters; all you see of it is the
//     bright line along its cut edge and, at the right angle, a white glare
//   - on it the logo, raised about 1 mm with a steep edge, every part of it outlined by a thin silver bead
//   - silver parts are a near mirror: broad light areas with soft gradients and dark breaks, not grey paint;
//     printed dark lines and letters are sunk into it
//   - colours are transparent inks over the same metal: they glow like foil, and each band of colour is
//     embossed as a small ridge that catches the light separately
//   - earlier ones (XLIX to LI in the photos) add engraved texture: fine parallel lines or sand grain
//   - about 70 to 80 mm wide, a little over twice the NFL shield, level with it, some 11 cm to the side
// The artwork is never redrawn: the relief below is worked out from the picture's own colours and edges.

// ─── where it goes ────────────────────────────────────────────────────

// The usual place on either side of the chest, in the coordinates teams.js uses for chest art: metres
// across from the middle, and down from the base of the neck.
const SLOT = { x0: 0.07, x1: 0.17, y0: 0.07, y1: 0.19 };

// Every mark a jersey wears on the chest beside the number: { x (+ = the player's left), y, w }
export function chestMarks(jersey) {
  const out = [], [x, y] = jersey.chestLogoAt || [0.11, 0.16];
  if (jersey.chestLogo) out.push({ x, y, w: jersey.chestLogoSize || 0.07, key: 'chestLogo' });
  if (jersey.chestPatch) out.push({ x, y, w: jersey.chestLogoSize || 0.075, key: 'chestPatch' });
  for (const [i, q] of (jersey.chestPatches || []).entries()) {
    const at = q.at || [-0.11, 0.16];
    out.push({ x: at[0], y: at[1], w: q.size || (q.img ? 0.07 : 0.075), key: `chestPatches.${i}` });
  }
  if (jersey.word?.at === 'left') out.push({ x: 0.12, y: 0.14, w: 0.08, key: 'word' });
  return out;
}

const onSide = (m, s) => {
  const x = m.x * s, r = m.w / 2;
  return x > 0.03 && x + r > SLOT.x0 && x - r < SLOT.x1 && m.y + r * 0.5 > SLOT.y0 && m.y - r * 0.5 < SLOT.y1;
};

// Which sides of the chest (the player's left and right) already have something where the patch goes.
// Stars and other small ornaments don't count.
export function patchClash(jersey) {
  const taken = (s) => chestMarks(jersey).some((m) => m.w >= 0.03 && onSide(m, s));
  return { left: taken(1), right: taken(-1) };
}

// Width and height of the artwork on the jersey, in metres. All logos get about the same area, as the real
// ones do (LIX about 70 x 57 mm, LX about 80 x 53 mm); very long ones are held to the width that fits.
export function patchSize(aspect) {
  const w = Math.min(0.0655 * Math.sqrt(aspect), 0.1);
  return [w, w / aspect];
}

// ─── artwork and relief ───────────────────────────────────────────────

const arts = new Map();
export function loadPatchArt(id) {
  const sb = SUPER_BOWL_BY_ID[id];
  if (!sb) return Promise.resolve(null);
  if (!arts.has(id)) {
    arts.set(id, new Promise((resolve) => {
      new THREE.ImageLoader().load(asset(`public/logos/${sb.img}.webp`), resolve, undefined, () => { arts.delete(id); resolve(null); });
    }));
  }
  return arts.get(id);
}

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// three box blurs: close to a Gaussian of sigma s (px)
function blur(a, W, H, s) {
  const r = Math.max(1, Math.round(s * 0.95)), n = 2 * r + 1;
  let p = a, q = new Float32Array(W * H);
  for (let k = 0; k < 3; k++) {
    for (let y = 0; y < H; y++) {
      let sum = 0; const o = y * W;
      for (let x = -r; x <= r; x++) sum += p[o + Math.min(W - 1, Math.max(0, x))];
      for (let x = 0; x < W; x++) { q[o + x] = sum / n; sum += p[o + Math.min(W - 1, x + r + 1)] - p[o + Math.max(0, x - r)]; }
    }
    if (p === a) p = new Float32Array(W * H);
    for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += q[Math.min(H - 1, Math.max(0, y)) * W + x];
      for (let y = 0; y < H; y++) { p[y * W + x] = sum / n; sum += q[Math.min(H - 1, y + r + 1) * W + x] - q[Math.max(0, y - r) * W + x]; }
    }
  }
  return p;
}

const THICK = 1.0;          // mm, the raised logo over the clear base
const BASE = 0.5;           // mm, the clear base over the cloth
const BEAD = 0.32;          // mm of silver outside the artwork
const LIP = 3.4;            // mm of clear plastic outside that
const PPM = 11;             // relief pixels per mm

// Everything about one logo that doesn't depend on the player: colour, normal and roughness/metalness
// canvases, and the distance fields its two outlines are cut from.
function makeRelief(img, sb, widthM) {
  const mm = widthM * 1000, hmm = (mm * img.height) / img.width;
  const pad = Math.ceil((BEAD + LIP + 1.2) * PPM);
  const w = Math.round(mm * PPM), h = Math.round(hmm * PPM), W = w + 2 * pad, H = h + 2 * pad, N = W * H;
  const c = cpuCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, pad, pad, w, h);
  const px = g.getImageData(0, 0, W, H), d = px.data;
  const a = alphaOf(c), sd = signedDistance(a, W, H);

  // artwork in linear-ish channels; outside it the nearest colours don't matter, the bead is silver
  const lum = new Float32Array(N), sat = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const q = i * 4, r = d[q] / 255, gr = d[q + 1] / 255, b = d[q + 2] / 255, mx = Math.max(r, gr, b), mn = Math.min(r, gr, b);
    lum[i] = a[i] < 0.5 ? 0.8 : 0.3 * r + 0.55 * gr + 0.15 * b;
    sat[i] = a[i] < 0.5 ? 0 : mx > 0.12 ? (mx - mn) / mx : 0;
  }
  // edges between colours: each area enclosed by them becomes a small cushion
  const edge = new Float32Array(N);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (a[i] < 0.5) continue;
    const q = i * 4;
    let e = 0;
    for (let k = 0; k < 3; k++) {
      const dx = d[q + 4 + k] - d[q - 4 + k], dy = d[q + W * 4 + k] - d[q - W * 4 + k];
      e += dx * dx + dy * dy;
    }
    edge[i] = Math.sqrt(e) > 62 ? 1 : 0;
  }
  const dE = signedDistance(edge, W, H);
  const soft = blur(lum, W, H, 0.5 * PPM), fine = blur(lum, W, H, 0.09 * PPM);

  const height = new Float32Array(N), rough = new Uint8ClampedArray(N), metal = new Uint8ClampedArray(N);
  const eng = sb.engrave;
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const grain = eng === 'sand' ? blur(Float32Array.from({ length: N }, rnd), W, H, 0.07 * PPM) : null;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, inside = -sd[i] / PPM, D = inside + BEAD, e = Math.max(0, dE[i]) / PPM;
    // steep moulded edge, the silver bead, then the cushions of the design with the dark lines sunk between them
    let z = 0.55 * Math.sqrt(sstep(0, 0.42, D));
    const silver = 1 - sstep(0.18, 0.42, sat[i]), dark = 1 - sstep(0.12, 0.32, fine[i]);
    if (inside > 0) {
      const cushion = Math.sqrt(Math.min(1, e / 0.42)) * 0.16 + sstep(0, 1.6, e) * 0.10;
      z += sstep(0, 0.12, inside) * 0 + cushion * (1 - 0.7 * dark) + 0.16 * (fine[i] - 0.5) + 0.5 * (soft[i] - 0.5) * silver;
    }
    let r = 0.17 + 0.11 * (1 - silver) + 0.12 * dark;
    if (inside > 0.25 && !dark) {
      if (eng === 'lines' && (sat[i] > 0.2 || !inTrophy(sb, x - pad, y - pad, w, h))) {
        z += 0.03 * Math.sin((y / PPM) * (2 * Math.PI / 0.5)); r += 0.1;
      } else if (grain && silver > 0.5) { z += (grain[i] - 0.5) * 0.5; r += 0.08; }
    }
    height[i] = z * PPM;
    rough[i] = r * 255; metal[i] = 255 * (1 - 0.35 * dark);
  }

  // colours: silver bead round the art; inks a little deeper, as they are when light passes them twice
  const rim = sb.rim === 'black' ? [26, 26, 28] : [226, 229, 233];
  for (let i = 0; i < N; i++) {
    const q = i * 4, al = Math.min(1, a[i] * 1.0), s = sat[i];
    const m = 0.3 * d[q] + 0.55 * d[q + 1] + 0.15 * d[q + 2];
    for (let k = 0; k < 3; k++) {
      let v = d[q + k];
      v = s > 0.25 ? m + (v - m) * 1.12 : v + (255 - v) * 0.10 * sstep(90, 170, v);
      d[q + k] = rim[k] + (v - rim[k]) * al;
    }
    d[q + 3] = 255;
  }
  g.putImageData(px, 0, 0);
  const normal = heightToNormal(height, W, H, { strength: 1, flipY: true });
  const orm = cpuCanvas(W, H), og = orm.getContext('2d'), oi = og.createImageData(W, H);
  for (let i = 0; i < N; i++) { oi.data[i * 4] = 255; oi.data[i * 4 + 1] = rough[i]; oi.data[i * 4 + 2] = metal[i]; oi.data[i * 4 + 3] = 255; }
  og.putImageData(oi, 0, 0);

  // the clear base: the logo grown, with its notches and holes filled and its corners rounded
  const grown = new Float32Array(N), R = (BEAD + LIP + 1.0) * PPM;
  for (let i = 0; i < N; i++) grown[i] = sd[i] < R ? 1 : 0;
  const back = signedDistance(grown, W, H), clear = new Float32Array(N);
  for (let i = 0; i < N; i++) clear[i] = back[i] + 1.0 * PPM;
  return { W, H, ppm: PPM * 1000, color: c, normal, orm, sd, clear: blur(clear, W, H, 0.25 * PPM) };
}

// the trophy stays smooth on patches whose letters are engraved
const inTrophy = (sb, x, y, w, h) => sb.smooth?.some(([x0, y0, x1, y1]) => x > x0 * w && x < x1 * w && y > y0 * h && y < y1 * h);

const reliefs = new Map();
function relief(img, sb, widthM) {
  const r = reliefs.get(sb.id) || makeRelief(img, sb, widthM);
  reliefs.delete(sb.id); reliefs.set(sb.id, r);
  if (reliefs.size > 3) reliefs.delete(reliefs.keys().next().value);
  return r;
}

// ─── geometry ─────────────────────────────────────────────────────────

// How the plastic lies on the chest: a height field over the patch's own plane. It rests on the folds and
// bridges the hollows between them, as a stiff film does. Returns z(x, y) in metres along Z.
function drape(meshes, root, centre, X, Y, Z, w, h) {
  const S = 0.0025, m = 5, nx = Math.ceil(w / S) + 2 * m, ny = Math.ceil(h / S) + 2 * m, x0 = -(nx - 1) * S / 2, y0 = -(ny - 1) * S / 2;
  let a = new Float32Array(nx * ny).fill(-1);
  const p = new THREE.Vector3(), size = new THREE.Vector3((nx + 1) * S, (ny + 1) * S, 0.12);
  for (const mesh of meshes) {
    const geo = projectDecal(mesh, root, centre, X, Y, Z, size, Z, 0.1);
    if (!geo) continue;
    const P = geo.attributes.position, L = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).sub(centre);
      L[i * 3] = (p.dot(X) - x0) / S; L[i * 3 + 1] = (p.dot(Y) - y0) / S; L[i * 3 + 2] = p.dot(Z);
    }
    const I = geo.index.array;
    for (let t = 0; t < I.length; t += 3) {
      const A = I[t] * 3, B = I[t + 1] * 3, C = I[t + 2] * 3;
      const ax = L[A], ay = L[A + 1], bx = L[B] - ax, by = L[B + 1] - ay, cx = L[C] - ax, cy = L[C + 1] - ay, det = bx * cy - by * cx;
      if (Math.abs(det) < 1e-9) continue;
      const xs = [ax, ax + bx, ax + cx], ys = [ay, ay + by, ay + cy];
      for (let j = Math.max(0, Math.ceil(Math.min(...ys))); j <= Math.min(ny - 1, Math.max(...ys)); j++) {
        for (let i = Math.max(0, Math.ceil(Math.min(...xs))); i <= Math.min(nx - 1, Math.max(...xs)); i++) {
          const u = ((i - ax) * cy - (j - ay) * cx) / det, v = (bx * (j - ay) - by * (i - ax)) / det;
          if (u < -1e-4 || v < -1e-4 || u + v > 1.0002) continue;
          const z = L[A + 2] + u * (L[B + 2] - L[A + 2]) + v * (L[C + 2] - L[A + 2]);
          if (z > a[j * nx + i]) a[j * nx + i] = z;
        }
      }
    }
    geo.dispose();
  }
  // cells the cloth doesn't reach take the nearest known height
  for (let k = 0; k < nx + ny; k++) {
    let left = false; const b = a.slice();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (a[j * nx + i] > -0.5) continue;
      let s = 0, n = 0;
      for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const x = i + u, y = j + v;
        if (x >= 0 && y >= 0 && x < nx && y < ny && a[y * nx + x] > -0.5) { s += a[y * nx + x]; n++; }
      }
      if (n) b[j * nx + i] = s / n; else left = true;
    }
    a = b;
    if (!left) break;
  }
  const cloth = a;
  for (let k = 0; k < 10; k++) { a = blur(a, nx, ny, 1.5); for (let i = 0; i < a.length; i++) a[i] = Math.max(a[i], cloth[i]); }
  a = blur(a, nx, ny, 1.2);
  let up = 0;
  for (let j = m; j < ny - m; j++) for (let i = m; i < nx - m; i++) up = Math.max(up, cloth[j * nx + i] - a[j * nx + i]);
  up = Math.min(up, 0.0012) + 0.0004;
  // cubic, so that the reflections run over it without a kink
  const at = (i, j) => a[Math.min(ny - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  const cub = (t) => { const s = 1 - t; return [s * s * s / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (3 * s * s * s - 6 * s * s + 4) / 6, t * t * t / 6]; };
  return (x, y) => {
    const u = (x - x0) / S, v = (y - y0) / S, i = Math.floor(u), j = Math.floor(v), bu = cub(u - i), bv = cub(v - j);
    let z = 0;
    for (let n = 0; n < 4; n++) for (let k = 0; k < 4; k++) z += at(i + k - 1, j + n - 1) * bu[k] * bv[n];
    return z + up;
  };
}

// A piece of plastic cut along field(px) = iso, `top` mm above the drape, with walls down to `foot` mm.
function shell(R, field, iso, top, foot, step, frame) {
  const { W, H, ppm } = R, { centre, X, Y, Z, z } = frame;
  const nx = Math.ceil(W / ppm / step), ny = Math.ceil(H / ppm / step), sx = W / nx, sy = H / ny;
  const F = (px, py) => {
    const x = Math.min(W - 1.001, Math.max(0, px - 0.5)), y = Math.min(H - 1.001, Math.max(0, py - 0.5)), i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * W + i;
    return (field[o] * (1 - u) + field[o + 1] * u) * (1 - v) + (field[o + W] * (1 - u) + field[o + W + 1] * u) * v - iso;
  };
  const pos = [], nor = [], uv = [], idx = [], n = new THREE.Vector3(), E = 0.0008;
  const lx = (px) => (px - W / 2) / ppm, ly = (py) => (H / 2 - py) / ppm;
  const slope = (x, y) => n.copy(Z).addScaledVector(X, -(z(x + E, y) - z(x - E, y)) / (2 * E)).addScaledVector(Y, -(z(x, y + E) - z(x, y - E)) / (2 * E)).normalize();
  const put = (px, py, mm, out) => {
    const x = lx(px), y = ly(py), t = z(x, y) + mm / 1000;
    pos.push(centre.x + X.x * x + Y.x * y + Z.x * t, centre.y + X.y * x + Y.y * y + Z.y * t, centre.z + X.z * x + Y.z * y + Z.z * t);
    slope(x, y);
    if (out) n.multiplyScalar(out[2]).addScaledVector(X, out[0]).addScaledVector(Y, out[1]).normalize();
    nor.push(n.x, n.y, n.z); uv.push(px / W, 1 - py / H);
    return pos.length / 3 - 1;
  };
  const val = new Float32Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) val[j * (nx + 1) + i] = F(i * sx, j * sy);
  const seen = new Map(), key = (k, f) => { let v = seen.get(k); if (v === undefined) seen.set(k, (v = f())); return v; };
  const node = (i, j) => key(j * (nx + 1) + i, () => put(i * sx, j * sy, top));
  const cut = (i, j, k, l) => {      // where the outline crosses the edge from node (i, j) to (k, l)
    if (k < i || l < j) [i, j, k, l] = [k, l, i, j];
    const a = val[j * (nx + 1) + i], b = val[l * (nx + 1) + k], t = a / (a - b), px = (i + (k - i) * t) * sx, py = (j + (l - j) * t) * sy;
    return [`${i},${j},${k > i ? 'h' : 'v'}`, px, py];
  };
  const wall = ([id, px, py]) => key(`w${id}`, () => {
    let gx = F(px + 2, py) - F(px - 2, py), gy = F(px, py - 2) - F(px, py + 2); const l = Math.hypot(gx, gy) || 1; gx /= l; gy /= l;
    const a = put(px, py, top, [gx, gy, 1]); put(px, py, foot, [gx, gy, 0.15]);
    return a;
  });
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]], v = q.map(([x, y]) => val[y * (nx + 1) + x]);
    if (v.every((s) => s > 0)) continue;
    const poly = [], ends = [];
    for (let k = 0; k < 4; k++) {
      const l = (k + 1) % 4;
      if (v[k] <= 0) poly.push(node(...q[k]));
      if (v[k] <= 0 !== v[l] <= 0) {
        const c = cut(...q[k], ...q[l]);
        poly.push(key(c[0], () => put(c[1], c[2], top)));
        ends.push(c);
      }
    }
    for (let k = 1; k + 1 < poly.length; k++) idx.push(poly[0], poly[k], poly[k + 1]);
    for (let k = 0; k + 1 < ends.length; k += 2) {
      // leaving the shape, then coming back into it, in the order of the polygon
      const [s, e] = v[0] <= 0 ? [ends[k], ends[k + 1]] : [ends[(k + 1) % ends.length], ends[(k + 2) % ends.length]];
      const a = wall(s), b = wall(e);
      idx.push(b, a, a + 1, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ─── what the chrome reflects ─────────────────────────────────────────

// The stage is a dark hall: a mirror facing the camera would show mostly black. The patch gets a product
// photographer's room of its own: large bright walls with narrow lamps, dark flags beside them and a dark
// line at the horizon. The frame is that of stage-env.js (+z to the camera) and turns with the camera, so the
// bands run over the relief as the player turns.
const rooms = new WeakMap();
function room(renderer) {
  if (rooms.has(renderer)) return rooms.get(renderer);
  const scene = new THREE.Scene();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 48), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP;
      float band(float x, float c, float w, float s) { return smoothstep(w + s, w, abs(x - c)); }
      void main() {
        vec3 d = normalize(vP);
        float el = degrees(asin(clamp(d.y, -1.0, 1.0))), az = degrees(atan(d.x, d.z)) + 0.30 * el;   // lamps lean a little
        float up = mix(0.62, 1.12, smoothstep(-2.0, 38.0, el)) * mix(1.0, 0.45, smoothstep(50.0, 85.0, el));
        float down = mix(0.10, 0.40, smoothstep(-6.0, -55.0, el));
        float v = mix(down, up, smoothstep(-7.0, -1.0, el));
        float wall = band(el, 25.0, 38.0, 14.0);
        v *= 1.0 - 0.80 * wall * (band(az, 9.0, 3.5, 3.0) + band(az, -27.0, 4.0, 3.5) + band(az, 62.0, 7.0, 5.0) + band(az, -66.0, 8.0, 5.0) + band(az, 122.0, 14.0, 9.0) + band(az, -118.0, 14.0, 9.0));
        v += wall * (2.6 * band(az, 24.0, 4.0, 5.0) + 1.5 * band(az, -11.0, 2.5, 4.0) + 2.4 * band(az, -44.0, 4.5, 5.0) + 4.0 * band(az, 84.0, 5.0, 5.0) + 4.0 * band(az, -88.0, 5.0, 5.0));
        gl_FragColor = vec4(mix(vec3(0.95, 0.98, 1.04), vec3(1.03, 1.0, 0.96), smoothstep(-90.0, 90.0, az)) * v, 1.0);
      }`,
  }));
  scene.add(ball);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0, 0.1, 50, { size: 256 });
  pmrem.dispose(); ball.geometry.dispose(); ball.material.dispose();
  rooms.set(renderer, target);
  return target;
}

// ─── building it ──────────────────────────────────────────────────────

/**
 * The patch at a point of the chest. Adds its meshes to player.decals and its textures to player.textures,
 * which player.js disposes with the rest of the uniform.
 * hit: where its centre lies on the cloth ({ point, normal }); meshes: the cloth it lies on.
 */
export function addPatch(player, meshes, hit, id, img, widthM) {
  const sb = SUPER_BOWL_BY_ID[id];
  if (!hit || !img || !sb) return;
  const R = relief(img, sb, widthM), W = R.W / R.ppm, H = R.H / R.ppm;
  const Z = patchNormal(meshes, player.group, hit, Math.max(W, H) * 0.5);
  const X = new THREE.Vector3(0, 1, 0).cross(Z).normalize(), Y = new THREE.Vector3().crossVectors(Z, X);
  const centre = hit.point.clone();
  const frame = { centre, X, Y, Z, z: drape(meshes, player.group, centre, X, Y, Z, W, H) };

  // the shade it casts on the cloth, seen through the clear plastic too
  const k = 0.25, sw = Math.round(R.W * k), sh = Math.round(R.H * k), sc = cpuCanvas(sw, sh), sg = sc.getContext('2d'), si = sg.createImageData(sw, sh), mm = PPM;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const px = Math.min(R.W - 1, Math.round(x / k)), py = Math.round(y / k), row = Math.min(R.H - 1, Math.max(0, py)) * R.W, upRow = Math.max(0, py - Math.round(0.7 * mm)) * R.W;
    const rim = Math.max(0, R.clear[upRow + px]) / mm, body = Math.max(0, R.sd[upRow + px] / mm - BEAD);
    const edge = Math.min(1, Math.min(x, y, sw - 1 - x, sh - 1 - y) / (0.8 * mm * k));
    si.data[(y * sw + x) * 4 + 3] = 255 * Math.max(0.34 * Math.exp(-rim / 0.7) * (R.clear[row + px] > 0 ? 1 : 0.35), 0.5 * Math.exp(-body / 0.6)) * edge;
  }
  sg.putImageData(si, 0, 0);
  const T = (canvas, srgb, own) => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = player.aniso; (own || player.textures).push(t); return t; };
  player.decal(meshes, hit, W, H, T(sc, true), { axis: Z, depth: 0.12, minDot: 0.1, order: 3 });

  const env = room(player.renderer).texture;
  const add = (geo, mat, order) => {
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = order; m.receiveShadow = true;
    // the room turns with the camera, like the stage's own reflections
    m.onBeforeRender = (_r, scene) => { mat.envMapRotation.copy(scene.environmentRotation); };
    player.group.add(m); player.decals.push(m);
  };
  // the clear base only adds what it reflects to the cloth behind it, and a breath of haze
  const clear = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', roughness: 0.09, metalness: 0, ior: 1.9, envMap: env, envMapIntensity: 1, opacity: 0.045,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  clear.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4(totalSpecular + totalDiffuse * diffuseColor.a, diffuseColor.a);'); };
  add(shell(R, R.clear, 0, BASE, -1.2, 0.0011, frame), clear, 4);

  const chrome = new THREE.MeshPhysicalMaterial({
    map: T(R.color, true), normalMap: T(R.normal), roughness: 1, metalness: 1, envMap: env, envMapIntensity: 1,
    clearcoat: 0.6, clearcoatRoughness: 0.06,
  });
  chrome.roughnessMap = chrome.metalnessMap = T(R.orm);
  add(shell(R, R.sd, BEAD * PPM, BASE + THICK, BASE - 0.1, 0.00055, frame), chrome, 5);
}
