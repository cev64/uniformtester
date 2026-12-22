import * as THREE from 'three';
import { asset } from '../assets.js';
import { cpuCanvas, alphaOf, signedDistance, grow, maskCanvas } from './sdf.js';

// Team marks from public/logos, optionally recoloured. A logo key is a file name with an
// optional colour spec after '@', usable wherever a key is accepted:
//   KEY@#hex | KEY@white              one-colour silhouette
//   KEY@#from>#to,#from>none          colour by colour: each palette colour of the artwork is swapped
//                                     ('none' = transparent), blends along the edges follow, so linework
//                                     and detail stay. '#from' only has to be near the artwork's colour.
//                                     '#from~>#to' takes only enclosed islands of that colour (parts that
//                                     don't touch the mark's outer rim), e.g. the star in the Texans bull
//   .../#hex | .../#hex:0.03          then an outline round the result, its width a fraction of the
//                                     mark's longer side (default 0.03); repeat for a second, outer line
//   .../#hex:0.01:0.012               a copy of the mark in that colour behind it, moved right and down by those
//                                     fractions of the longer side (offset shadow, e.g. the Dolphins' MIAMI)
// Objects work too: { img: KEY, recolor: { '#from': '#to' }, tint, outline: ['#hex', fraction] }
// (outline may also be a list of such pairs, inner line first); logoKey() turns one into its key.

const OUTLINE_W = 0.03;

export function logoKey(spec) {
  if (!spec || typeof spec === 'string') return spec || null;
  if (!spec.img) return null;
  let key = spec.img;
  const swaps = Object.entries(spec.recolor || {}).map(([a, b]) => `${a}>${b || 'none'}`).join(',');
  const colour = swaps || spec.tint || '';
  const lines = spec.outline ? (Array.isArray(spec.outline) ? (Array.isArray(spec.outline[0]) ? spec.outline : [spec.outline]) : [[spec.outline]]) : [];
  if (colour || lines.length) {
    if (!key.includes('@')) key += '@';
    key += colour;
    for (const [c, w] of lines) key += `/${c}${w ? `:${w}` : ''}`;
  }
  return key;
}

const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (c) => {
  if (c === 'white') c = '#ffffff';
  if (c === 'black') c = '#000000';
  if (/^#[0-9a-f]{3}$/i.test(c)) c = `#${[...c.slice(1)].map((x) => x + x).join('')}`;
  return HEX.test(c) ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : null;
};
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

// The artwork's flat colours: the most common opaque ones that aren't close to a commoner one.
function palette(d) {
  const n = new Map();
  let total = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 250) continue;
    const k = ((d[i] >> 2) << 12) | ((d[i + 1] >> 2) << 6) | (d[i + 2] >> 2);
    const e = n.get(k);
    if (e) { e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; } else n.set(k, [1, d[i], d[i + 1], d[i + 2]]);
    total++;
  }
  const out = [];
  for (const [c, r, g, b] of [...n.values()].sort((a, b) => b[0] - a[0])) {
    if (c < total * 0.002 || out.length >= 10) break;
    const col = [r / c, g / c, b / c];
    if (out.every((q) => dist2(q, col) > 1400)) out.push(col);
  }
  return out;
}

// Swap flat colours. Every pixel is read as a mix of (at most) two palette colours and rebuilt
// from their replacements, so anti-aliased edges take the new colours without fringes.
function recolour(ctx, W, H, swaps) {
  const img = ctx.getImageData(0, 0, W, H), d = img.data;
  const pal = palette(d);
  if (!pal.length) return;
  const nearest = (c) => pal.reduce((b, q, i) => (dist2(q, c) < dist2(pal[b], c) ? i : b), 0);
  const to = pal.map((c) => [...c, 1]);
  const islands = [];
  for (const [from, dest] of swaps) {
    const isle = from.endsWith('~'), src = rgb(isle ? from.slice(0, -1) : from);
    if (!src) continue;
    const c = dest === 'none' ? null : rgb(dest);
    const k = nearest(src), t = c ? [...c, 1] : null;
    // a colour that turns transparent keeps its own hue in the blends next to it
    if (isle) islands.push([k, t || [...pal[k], 0]]); else to[k] = t || [...pal[k], 0];
  }
  const N = W * H;
  // which palette colour each pixel mostly is (for the islands)
  const mark = islands.length ? new Uint8Array(N) : null;
  if (mark) {
    const label = new Uint8Array(N).fill(255);
    const seen = new Map();
    for (let p = 0; p < N; p++) {
      if (d[p * 4 + 3] < 128) continue;
      const q = (d[p * 4] << 16) | (d[p * 4 + 1] << 8) | d[p * 4 + 2];
      let k = seen.get(q);
      if (k === undefined) { k = nearest([d[p * 4], d[p * 4 + 1], d[p * 4 + 2]]); seen.set(q, k); }
      label[p] = k;
    }
    const done = new Uint8Array(N), stack = [];
    islands.forEach(([k], n) => {
      for (let s = 0; s < N; s++) {
        if (done[s] || label[s] !== k) continue;
        const part = [s]; let rim = false;
        done[s] = 1; stack.push(s);
        while (stack.length) {
          const p = stack.pop(), x = p % W;
          for (const q of [x ? p - 1 : -1, x < W - 1 ? p + 1 : -1, p - W, p + W]) {
            if (q < 0 || q >= N || label[q] === 255) { rim = true; continue; }
            if (!done[q] && label[q] === k) { done[q] = 1; stack.push(q); part.push(q); }
          }
        }
        // the island and the blended rim just outside it (specks are left alone)
        if (!rim && part.length > 12) for (const p of part) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const q = p + dy * W + dx; if (q >= 0 && q < N) mark[q] = n + 1;
        }
      }
    });
  }
  const mix = (r, g, b, table) => {
    const p = [r, g, b];
    let best = null, err = Infinity;
    for (let i = 0; i < pal.length; i++) {
      const e = dist2(pal[i], p);
      if (e < err) { err = e; best = [i, i, 0]; }
    }
    if (err > 40) {
      for (let i = 0; i < pal.length; i++) for (let j = i + 1; j < pal.length; j++) {
        const A = pal[i], B = pal[j], L = dist2(A, B);
        const t = Math.min(1, Math.max(0, ((p[0] - A[0]) * (B[0] - A[0]) + (p[1] - A[1]) * (B[1] - A[1]) + (p[2] - A[2]) * (B[2] - A[2])) / L));
        const e = dist2([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t], p) + 12;
        if (e < err) { err = e; best = [i, j, t]; }
      }
    }
    const [i, j, t] = best, A = table[i], B = table[j];
    const a = A[3] + (B[3] - A[3]) * t;
    if (a <= 0) return [0, 0, 0, 0];
    // keep whatever the two-colour reading missed (shading in soft artwork)
    const keep = i === j ? 1 : 0;
    const out = [0, 1, 2].map((k) => {
      const v = (A[k] * A[3] * (1 - t) + B[k] * B[3] * t) / a;
      return Math.min(255, Math.max(0, v + keep * (p[k] - pal[i][k])));
    });
    return [...out, a];
  };
  const tables = [to, ...islands.map((_, n) => to.map((t, k) => (k === islands[n][0] ? islands[n][1] : t)))];
  const memo = tables.map(() => new Map());
  for (let p = 0; p < N; p++) {
    const q = p * 4;
    if (!d[q + 3]) continue;
    const m = mark ? mark[p] : 0, key = (d[q] << 16) | (d[q + 1] << 8) | d[q + 2];
    let c = memo[m].get(key);
    if (!c) { c = mix(d[q], d[q + 1], d[q + 2], tables[m]); memo[m].set(key, c); }
    d[q] = c[0]; d[q + 1] = c[1]; d[q + 2] = c[2]; d[q + 3] *= c[3];
  }
  ctx.putImageData(img, 0, 0);
}

// Artwork over a flat copy of itself in one colour, moved by dx, dy (fractions of the longer side)
function offsetShadow(src, [c, dx, dy]) {
  const side = Math.max(src.width, src.height), k = side < 1024 ? 1024 / side : 1, w = Math.round(src.width * k), h = Math.round(src.height * k);
  const ox = dx * side * k, oy = dy * side * k, W = Math.ceil(w + Math.abs(ox)), H = Math.ceil(h + Math.abs(oy));
  const out = cpuCanvas(W, H), ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, Math.max(0, ox), Math.max(0, oy), w, h);
  ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = c; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(src, Math.max(0, -ox), Math.max(0, -oy), w, h);
  return out;
}

// Artwork with lines grown round its silhouette; the canvas gets just enough margin for them.
function outlined(src, lines) {
  const side = Math.max(src.width, src.height);
  // small artwork is enlarged first so the line comes out smooth
  const k = side < 512 ? 512 / side : Math.min(1, 1024 / side);
  const w = Math.round(src.width * k), h = Math.round(src.height * k);
  const widths = lines.map(([, f]) => f * side * k);
  const pad = Math.ceil(widths.reduce((a, b) => a + b, 0)) + 2;
  const W = w + 2 * pad, H = h + 2 * pad;
  const art = cpuCanvas(W, H);
  const actx = art.getContext('2d');
  actx.imageSmoothingQuality = 'high';
  actx.drawImage(src, pad, pad, w, h);
  const sd = signedDistance(alphaOf(art), W, H);
  const out = cpuCanvas(W, H), ctx = out.getContext('2d');
  let r = widths.reduce((a, b) => a + b, 0);
  for (let i = lines.length - 1; i >= 0; i--) {
    ctx.drawImage(maskCanvas(grow(sd, r), W, H, rgb(lines[i][0]) || [255, 255, 255]), 0, 0);
    r -= widths[i];
  }
  ctx.drawImage(art, 0, 0);
  return out;
}

export function paintLogoSpec(image, spec) {
  const [colour, ...rest] = spec.split('/');
  const parts = rest.map((s) => s.split(':'));
  const lines = parts.filter((q) => q.length < 3).map(([c, w]) => [c, w ? Number(w) : OUTLINE_W]);
  const shadow = parts.find((q) => q.length > 2);
  let c = cpuCanvas(image.width, image.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(image, 0, 0);
  if (colour.includes('>')) recolour(ctx, c.width, c.height, colour.split(',').map((s) => s.split('>')));
  else if (colour) {
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = colour === 'white' ? '#ffffff' : colour;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  if (lines.length) c = outlined(c, lines);
  if (shadow) c = offsetShadow(c, [shadow[0], Number(shadow[1]), Number(shadow[2])]);
  return c;
}

const cache = new Map();
export function loadLogo(spec) {
  const key = logoKey(spec);
  if (!key) return Promise.resolve(null);
  if (!cache.has(key)) {
    const at = key.indexOf('@');
    const file = at < 0 ? key : key.slice(0, at), paint = at < 0 ? '' : key.slice(at + 1);
    cache.set(key, new Promise((resolve) => {
      new THREE.TextureLoader().load(asset(`public/logos/${file}.png`), (t) => {
        if (paint) {
          const c = paintLogoSpec(t.image, paint);
          t.dispose();
          t = new THREE.CanvasTexture(c);
        }
        t.colorSpace = THREE.SRGBColorSpace;
        resolve(t);
      }, undefined, () => resolve(null));
    }));
  }
  return cache.get(key);
}
