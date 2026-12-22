// Team logos for a near-black background. Marks whose edge would sink into the
// background (navy, black, dark green…) get a thin white keyline, the way
// clubs draw their own reversed logos. Everything else is left alone.
import { asset } from '../assets.js';
import { relLum } from './color.js';

const cache = new Map();
const SIZE = 256;

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Share of the outline that is too dark to see on the interface
function darkEdge(ctx, w, h) {
  const { data } = ctx.getImageData(0, 0, w, h);
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 200;
  let edge = 0, dark = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x++) {
    if (!solid(x, y) || (solid(x - 2, y) && solid(x + 2, y) && solid(x, y - 2) && solid(x, y + 2))) continue;
    const i = (y * w + x) * 4;
    edge++;
    const hex = `#${[0, 1, 2].map((k) => data[i + k].toString(16).padStart(2, '0')).join('')}`;
    if (relLum(hex) < 0.1) dark++;
  }
  return edge ? dark / edge : 0;
}

async function build(id) {
  const src = asset(`public/logos/${id}.png`);
  const img = await loadImage(src);
  const k = (SIZE - 16) / Math.max(img.width, img.height);
  const w = Math.round(img.width * k), hgt = Math.round(img.height * k), pad = 8;
  const mark = document.createElement('canvas');
  mark.width = w + pad * 2; mark.height = hgt + pad * 2;
  const ctx = mark.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, pad, pad, w, hgt);
  let out = mark;
  if (darkEdge(ctx, mark.width, mark.height) > 0.25) {
    const sil = document.createElement('canvas');
    sil.width = mark.width; sil.height = mark.height;
    const s = sil.getContext('2d');
    s.drawImage(mark, 0, 0);
    s.globalCompositeOperation = 'source-in';
    s.fillStyle = '#fff';
    s.fillRect(0, 0, sil.width, sil.height);
    out = document.createElement('canvas');
    out.width = mark.width; out.height = mark.height;
    const o = out.getContext('2d');
    for (let a = 0; a < 24; a++) o.drawImage(sil, Math.cos(a * Math.PI / 12) * 4.5, Math.sin(a * Math.PI / 12) * 4.5);
    o.drawImage(mark, 0, 0);
  }
  const blob = await new Promise((r) => out.toBlob(r, 'image/png'));
  return { url: URL.createObjectURL(blob), canvas: out };
}

export function teamLogo(id) {
  if (!cache.has(id)) cache.set(id, build(id).catch(() => ({ url: asset(`public/logos/${id}.png`), canvas: null })));
  return cache.get(id);
}

// Point an <img> at a team's logo
export function setLogo(img, id) {
  if (img.dataset.logo === id) return;
  img.dataset.logo = id;
  img.classList.remove('in');
  teamLogo(id).then(({ url }) => { if (img.dataset.logo === id) { img.src = url; img.classList.add('in'); } });
}
