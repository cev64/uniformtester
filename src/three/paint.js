// Canvas painters for every uniform surface.
//
// Each painter works in real-world units: the tube metadata tells it how many
// canvas pixels make up a centimetre around and along the garment, so a 2 cm
// stripe or a 20 cm number comes out the right size on the 3D model.

import { fontCss, NUMBER_FONTS } from './fonts.js';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Deterministic RNG so patterns don't shimmer between repaints
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export const stripeTotal = (stripes) => (stripes || []).reduce((a, [, w]) => a + w, 0);

// Nested strokes: widest band first, each inner band narrower.
// Works for symmetric stripe lists, which is how every stripe set is stored.
export function strokeStripes(ctx, path, stripes, pxPerCm, base, cap = 'butt', join = 'round') {
  if (!stripes?.length) return;
  const n = stripes.length;
  let width = stripeTotal(stripes);
  ctx.save();
  ctx.lineCap = cap; ctx.lineJoin = join;
  for (let k = 0; k < Math.ceil(n / 2); k++) {
    ctx.beginPath(); path(ctx);
    ctx.strokeStyle = stripes[k][0] ?? base;
    ctx.lineWidth = width * pxPerCm;
    ctx.stroke();
    width -= 2 * stripes[k][1];
    if (width <= 0) break;
  }
  ctx.restore();
}

// Horizontal bands stacked from a start row. dir = -1 paints upward.
export function bandsH(ctx, stripes, y, pxPerCm, x0, x1, dir) {
  let cur = y;
  for (const [c, w] of stripes || []) {
    const h = w * pxPerCm;
    if (c) {
      ctx.fillStyle = c;
      if (dir < 0) ctx.fillRect(x0, cur - h, x1 - x0, h);
      else ctx.fillRect(x0, cur, x1 - x0, h);
    }
    cur += dir * h;
  }
  return cur;
}

// Draw something twice when it straddles the u seam
export function wrapped(W, fn) { fn(0); fn(W); fn(-W); }

// ─── numbers & lettering ───────────────────────────────────────────────

const measureCache = new Map();
function glyphMetrics(ctx, fontKey, text) {
  const key = fontKey + '|' + text;
  if (measureCache.has(key)) return measureCache.get(key);
  ctx.save();
  ctx.font = fontCss(fontKey, 100);
  const m = ctx.measureText(text);
  ctx.restore();
  const r = { h: (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || 72, asc: m.actualBoundingBoxAscent || 72, desc: m.actualBoundingBoxDescent || 0 };
  // Don't cache fallback metrics taken before the web font arrived
  if (document.fonts?.check?.(fontCss(fontKey, 100))) measureCache.set(key, r);
  return r;
}

/**
 * Draws outlined text whose cap height is `heightPx`, centred at (cx, cy).
 * sx squashes horizontally to undo the texture's aspect ratio.
 * colors: [fill, outline1?, outline2?]; outlines in px.
 */
export function drawLettering(ctx, text, cx, cy, heightPx, sx, colors, fontKey, o1px = 0, o2px = 0, tracking = 0, skew = null) {
  if (!text) return;
  const f = NUMBER_FONTS[fontKey] || NUMBER_FONTS.block;
  const m = glyphMetrics(ctx, fontKey, text);
  const px = (100 * heightPx) / m.h;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(sx, 1);
  const k = skew ?? f.skew;
  if (k) ctx.transform(1, 0, k, 1, 0, 0);
  ctx.font = fontCss(fontKey, px);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking * px}px`;
  const by = ((m.asc - m.desc) / 2) * (px / 100);
  ctx.lineJoin = 'round';
  const [fill, c1, c2] = colors;
  if (c2) { ctx.strokeStyle = c2; ctx.lineWidth = 2 * (o1px + o2px); ctx.strokeText(text, 0, by); }
  if (c1) { ctx.strokeStyle = c1; ctx.lineWidth = 2 * o1px; ctx.strokeText(text, 0, by); }
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, by);
  ctx.restore();
}

// ─── patterns ──────────────────────────────────────────────────────────

// A tapered, slightly curved claw-like stripe
export function wedge(ctx, x, y, len, width, angle, bend) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const nx = -dy, ny = dx;
  const tipX = x + dx * len + nx * bend, tipY = y + dy * len + ny * bend;
  const midX = x + dx * len * 0.5 + nx * bend * 0.6, midY = y + dy * len * 0.5 + ny * bend * 0.6;
  ctx.beginPath();
  ctx.moveTo(x + nx * width / 2, y + ny * width / 2);
  ctx.quadraticCurveTo(midX + nx * width * 0.35, midY + ny * width * 0.35, tipX, tipY);
  ctx.quadraticCurveTo(midX - nx * width * 0.35, midY - ny * width * 0.35, x - nx * width / 2, y - ny * width / 2);
  ctx.closePath();
  ctx.fill();
}

export function spots(ctx, W, H, color, seed) {
  const r = rng(seed);
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i < 900; i++) {
    ctx.globalAlpha = 0.1 + r() * 0.22;
    const x = r() * W, y = r() * H, s = 2 + r() * 7;
    ctx.beginPath();
    ctx.ellipse(x, y, s * (0.8 + r()), s, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Subtle fabric weave so flat colors don't read as plastic
export function grain(ctx, W, H, strength = 0.035, seed = 7) {
  const r = rng(seed);
  ctx.save();
  for (let i = 0; i < (W * H) / 900; i++) {
    ctx.globalAlpha = strength * r();
    ctx.fillStyle = r() > 0.5 ? '#000' : '#fff';
    ctx.fillRect(r() * W, r() * H, 2, 2);
  }
  ctx.restore();
}

// ─── helmet shell ──────────────────────────────────────────────────────
// Canvas x = around the head (0.25 back, 0.5 crown, 0.75 front)
// Canvas y = side to side (top row = right-hand +x side, middle = centre line)

export const HELMET_R = { x: 0.126, yz: 0.14 };

// Centre-line radius of the shell (m) at u = 0, 1/64, ... 1, from
// tools/build_helmet.py (helmet.json centerline_r). Canvas y is the polar
// angle around the x axis, so a stripe w cm wide spans w / (pi * r * 100) of
// the canvas height at u: this keeps stripes at their real width from the
// nameplate over the crown to the rear bumper.
const HELMET_CL_R = [0.172, 0.1727, 0.1745, 0.1776, 0.1812, 0.1848, 0.1876, 0.1891, 0.1891, 0.1877, 0.1853, 0.1806, 0.1742, 0.1689, 0.1661, 0.1646, 0.164, 0.1639, 0.1637, 0.1629, 0.1618, 0.1603, 0.1585, 0.1567, 0.1549, 0.1532, 0.1517, 0.1504, 0.1492, 0.1481, 0.147, 0.146, 0.1452, 0.1448, 0.1447, 0.1428, 0.143, 0.1433, 0.144, 0.1449, 0.146, 0.1498, 0.1506, 0.1513, 0.1518, 0.1521, 0.1522, 0.152, 0.152, 0.1526, 0.1542, 0.1568, 0.1601, 0.1638, 0.1676, 0.1712, 0.1743, 0.1765, 0.1777, 0.1779, 0.1771, 0.1756, 0.174, 0.1726, 0.172];

function helmetPxPerCm(u, H) {
  const t = (((u % 1) + 1) % 1) * 64;
  const i = Math.min(63, Math.floor(t));
  const r = HELMET_CL_R[i] + (HELMET_CL_R[i + 1] - HELMET_CL_R[i]) * (t - i);
  return H / (Math.PI * r * 100);
}

export function paintHelmet(helmet) {
  const W = 2048, H = 1024;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = helmet.shell;
  ctx.fillRect(0, 0, W, H);

  const pxPerCmX = W / (2 * Math.PI * HELMET_R.yz * 100);
  const pxPerCmY = H / (Math.PI * HELMET_R.x * 100);

  if (helmet.pattern?.t === 'triangles') {
    // Broncos: a line of small arrowheads running down the back of the crown
    ctx.fillStyle = helmet.pattern.c;
    const s = 1.5 * pxPerCmX;
    for (let u = 0.2; u < 0.5; u += 0.022) {
      const x = u * W, y = H / 2;
      ctx.beginPath();
      ctx.moveTo(x + s, y); ctx.lineTo(x - s * 0.6, y - s * 0.75); ctx.lineTo(x - s * 0.6, y + s * 0.75);
      ctx.fill();
    }
  }
  if (helmet.pattern?.t === 'halftone') {
    // dots that grow toward the back of the shell (Saints black alternate)
    ctx.fillStyle = helmet.pattern.c;
    const step = 1.1 * pxPerCmX;
    for (let x = 0.12 * W; x < 0.5 * W; x += step) {
      const k = 1 - (x - 0.12 * W) / (0.38 * W);           // 1 at the back, 0 at the crown
      const r = step * 0.42 * Math.max(0, k) ** 0.8;
      if (r < 0.6) continue;
      for (let y = step / 2 + ((x / step) % 2) * step / 2; y < H; y += step) {
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  if (helmet.pattern?.t === 'leather') {
    // 1920s leather: panel seams running front to back, with stitching
    ctx.strokeStyle = 'rgba(40,22,10,0.8)';
    ctx.lineWidth = 0.35 * pxPerCmY;
    for (const v of [0.2, 0.33, 0.44, 0.5, 0.56, 0.67, 0.8]) {
      ctx.beginPath(); ctx.moveTo(0.1 * W, v * H); ctx.lineTo(0.74 * W, v * H); ctx.stroke();
    }
    ctx.setLineDash([0.5 * pxPerCmX, 0.5 * pxPerCmX]);
    ctx.strokeStyle = 'rgba(230,200,160,0.55)';
    ctx.lineWidth = 0.15 * pxPerCmY;
    for (const v of [0.2, 0.33, 0.44, 0.56, 0.67, 0.8]) {
      ctx.beginPath(); ctx.moveTo(0.1 * W, v * H + 0.5 * pxPerCmY); ctx.lineTo(0.74 * W, v * H + 0.5 * pxPerCmY); ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  if (helmet.finish === 'matte' && (helmet.id === 'leather' || helmet.pattern?.t === 'leather')) {
    const r = rng(4);
    ctx.save();
    for (let i = 0; i < 5000; i++) {
      ctx.globalAlpha = 0.05 + r() * 0.08;
      ctx.fillStyle = r() > 0.5 ? '#2b1a0c' : '#9a7650';
      ctx.fillRect(r() * W, r() * H, 3 + r() * 10, 2);
    }
    ctx.restore();
  }

  if (helmet.stripe) {
    const total = stripeTotal(helmet.stripe);
    // stripeSpan: [start, end] around the shell (0.25 back, 0.5 crown, 0.72 brow).
    // The default runs from under the rear bumper to under the nameplate.
    const [s0, s1] = helmet.stripeSpan || [0.1, 0.725];
    const step = 2;
    for (let x = Math.floor(s0 * W); x < s1 * W; x += step) {
      const k = helmetPxPerCm((x + step / 2) / W, H);
      let y = H / 2 - (total * k) / 2;
      for (const [col, w, grout] of helmet.stripe) {
        const h = w * k;
        if (col) {
          // a third entry tiles the stripe: grout lines of that colour across it every ~1.25 cm
          // (Texans Rivalries street tiles)
          const tile = 1.25 * pxPerCmX, gw = 0.2 * pxPerCmX;
          ctx.fillStyle = grout && (x - s0 * W) % tile < gw ? grout : col;
          ctx.fillRect(x, y, Math.min(step, s1 * W - x), h);
        }
        y += h;
      }
    }
  }

  if (helmet.pattern?.t === 'tiger') {
    ctx.fillStyle = helmet.pattern.c;
    const xs = [0.2, 0.27, 0.34, 0.41, 0.475, 0.54, 0.6, 0.655, 0.7];
    xs.forEach((u, i) => {
      const x = u * W;
      const len = H * (0.34 + 0.08 * Math.sin(i * 1.7));
      const w = W * (0.03 + 0.007 * Math.cos(i * 1.3));
      // stripes sweep backward as they run down each side
      wedge(ctx, x, H / 2 - 4, len, w, -Math.PI / 2 - 0.35, -20);
      wedge(ctx, x, H / 2 + 4, len, w, Math.PI / 2 + 0.35, 20);
    });
  }
  return { canvas: c, pxPerCmX, pxPerCmY };
}

// ─── logos (decals) ────────────────────────────────────────────────────
// facing: which way the front of the helmet points in the decal image.
// Directional marks (horns, wings, bolts) are mirrored; lettering never is.

function starPath(g, cx, cy, R, r, points = 5, rot = -Math.PI / 2) {
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i * Math.PI) / points;
    const rad = i % 2 ? r : R;
    const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
}

function fillStroke(ctx, path, fill, stroke, lw, stroke2, lw2) {
  ctx.lineJoin = 'round';
  if (stroke2) { ctx.beginPath(); path(ctx); ctx.strokeStyle = stroke2; ctx.lineWidth = lw + lw2 * 2; ctx.stroke(); }
  if (stroke) { ctx.beginPath(); path(ctx); ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
  ctx.beginPath(); path(ctx); ctx.fillStyle = fill; ctx.fill();
}

export function paintLogo(logo, facing, size = 512) {
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const S = size, cx = S / 2, cy = S / 2;
  const mirror = facing === 'left';
  const dirX = mirror ? -1 : 1; // +1 means front is to the right

  switch (logo.t) {
    case 'football': {
      // an American football with pointed ends, laces along the top and lettering across it.
      // tall: true: the middle letter fills the ball from laces to bottom, edged in `stroke`, with the first and
      // last letters small beside it, leaning with the ball's ends (Bears "GHS")
      ctx.save();
      ctx.translate(cx, cy);
      const RX = S * 0.46, RY = S * (logo.tall ? 0.38 : logo.seam ? 0.33 : 0.29), edge = logo.stroke || logo.text;
      const fb = (g) => {
        g.moveTo(-RX, 0);
        g.bezierCurveTo(-RX * 0.82, -RY * 0.5, -RX * 0.52, -RY, 0, -RY); g.bezierCurveTo(RX * 0.52, -RY, RX * 0.82, -RY * 0.5, RX, 0);
        g.bezierCurveTo(RX * 0.82, RY * 0.5, RX * 0.52, RY, 0, RY); g.bezierCurveTo(-RX * 0.52, RY, -RX * 0.82, RY * 0.5, -RX, 0); g.closePath();
      };
      fillStroke(ctx, fb, logo.fill, edge, S * (logo.seam ? 0.045 : 0.03));
      ctx.strokeStyle = logo.text; ctx.lineWidth = S * 0.009;
      if (!logo.seam) {
        const lw = logo.tall ? 0.1 : 0.13, ly = -RY * (logo.tall ? 0.88 : 0.86);
        if (!logo.tall) { ctx.beginPath(); ctx.moveTo(-lw * S, ly + S * 0.012); ctx.quadraticCurveTo(0, ly - S * 0.004, lw * S, ly + S * 0.012); ctx.stroke(); }
        for (let i = 0; i < 6; i++) { const x = (-lw + (i * 2 + 1) * (lw / 6)) * S; ctx.beginPath(); ctx.moveTo(x, ly - S * 0.012); ctx.lineTo(x, ly + S * 0.03); ctx.stroke(); }
      } else {
        // seam: true: the seam arcs across the ball under the top edge, the laces standing on its middle
        const ly = -RY * 0.52, lw = 0.13;
        ctx.lineWidth = S * 0.011;
        ctx.beginPath(); ctx.moveTo(-RX * 0.68, -RY * 0.12); ctx.quadraticCurveTo(-RX * 0.4, ly, 0, ly); ctx.quadraticCurveTo(RX * 0.4, ly, RX * 0.68, -RY * 0.12); ctx.stroke();
        for (let i = 0; i < 8; i++) { const x = (-lw + (i * 2 + 1) * (lw / 8)) * S; ctx.beginPath(); ctx.moveTo(x, ly - S * 0.032); ctx.lineTo(x, ly + S * 0.026); ctx.stroke(); }
      }
      ctx.restore();
      const f = logo.font || 'block';
      if (logo.tall && logo.s.length === 3) {
        drawLettering(ctx, logo.s[1], cx, cy + RY * 0.06, RY * 1.5, 1.05, [logo.text, edge], f, S * 0.014);
        for (const [i, k] of [[0, -1], [2, 1]]) {
          // the letter's height follows the ball: tall next to the centre, short toward the point
          ctx.save();
          ctx.translate(cx + k * RX * 0.7, cy + RY * 0.02);
          ctx.transform(1, 0, 0, 1, 0, 0);
          const c2 = makeCanvas(Math.round(RX * 0.5), Math.round(RY * 1.1)), q = c2.getContext('2d');
          drawLettering(q, logo.s[i], c2.width / 2, c2.height / 2, RY * 1.02, 0.52, [logo.text], 'angular');
          for (let x = 0; x < c2.width; x += 2) {
            const t = (x / c2.width - 0.5) * k, h = 1 - (t + 0.5) * 0.42;
            ctx.drawImage(c2, x, 0, 2, c2.height, x - c2.width / 2, (-c2.height / 2) * h, 2.3, c2.height * h);
          }
          ctx.restore();
        }
      } else {
        const n = logo.s.length;
        // textStroke: an outline round the lettering
        drawLettering(ctx, logo.s, cx, cy + RY * (logo.seam ? 0.3 : 0.1), RY * (n > 2 || logo.seam ? 0.92 : 1.1), n > 2 ? 0.92 : 1.05, [logo.text, logo.textStroke], f, logo.textStroke ? S * 0.014 : 0, 0, 0.04);
      }
      break;
    }
    case 'azflag': {
      // Arizona state flag: 13 red and gold rays over blue, copper star. Recoloured versions take sky, ray, ground
      // and star; state: an edge colour cuts the flag to the outline of the state with a sewn border (map
      // coordinates, so it isn't mirrored on either arm)
      const { sky = '#BF0A30', ray = '#FED700', ground = '#002868', star = '#CE5C17', state } = logo;
      const w = S * (state ? 0.78 : 0.9), h = state ? w * 1.186 : w * 2 / 3, x0 = cx - w / 2, y0 = cy - h / 2;
      const outline = (g) => {
        const pts = [[-114.05, 37], [-109.05, 37], [-109.05, 31.33], [-111.07, 31.33], [-114.81, 32.49], [-114.72, 32.72], [-114.47, 32.92], [-114.72, 33.4],
          [-114.52, 33.68], [-114.42, 34.05], [-114.14, 34.3], [-114.4, 34.58], [-114.63, 34.88], [-114.57, 35.15], [-114.7, 35.6], [-114.74, 36.08], [-114.45, 36.16], [-114.05, 36.2]];
        pts.forEach(([lon, lat], i) => g[i ? 'lineTo' : 'moveTo'](x0 + ((lon + 114.81) / 5.76) * w, y0 + ((37 - lat) / 5.67) * h));
        g.closePath();
      };
      ctx.save();
      if (state) fillStroke(ctx, outline, state, state, S * 0.055);
      ctx.beginPath(); if (state) outline(ctx); else ctx.rect(x0, y0, w, h); ctx.clip();
      ctx.fillStyle = ground; ctx.fillRect(x0, y0 + h / 2, w, h / 2);
      for (let i = 0; i < 13; i++) {
        const a0 = Math.PI + (i / 13) * Math.PI, a1 = Math.PI + ((i + 1) / 13) * Math.PI;
        ctx.fillStyle = i % 2 ? ray : sky;
        ctx.beginPath(); ctx.moveTo(cx, y0 + h / 2);
        ctx.lineTo(cx + Math.cos(a0) * w, y0 + h / 2 + Math.sin(a0) * w);
        ctx.lineTo(cx + Math.cos(a1) * w, y0 + h / 2 + Math.sin(a1) * w);
        ctx.fill();
      }
      ctx.fillStyle = star;
      ctx.beginPath(); starPath(ctx, cx, y0 + h / 2, h * (state ? 0.23 : 0.3), h * (state ? 0.09 : 0.12)); ctx.fill();
      ctx.restore();
      break;
    }
    case 'mdshield': {
      // Ravens sleeve shield: Maryland flag quarters under a purple band. Recoloured versions take
      // band, edge, text, a (dark of the quarters), b (light of the bars), c (cross), d (cross field)
      const { band: mdBand = '#241773', edge: mdEdge = '#FFFFFF', text: mdText = '#FFFFFF', a: mdA = '#000', b: mdB = '#FFC72C', c: mdC = '#C8102E', d: mdD = '#FFFFFF' } = logo;
      ctx.save();
      ctx.translate(cx, cy);
      const shield = (g) => {
        g.moveTo(-0.34 * S, -0.42 * S); g.lineTo(0.34 * S, -0.42 * S); g.lineTo(0.34 * S, 0.02 * S);
        g.quadraticCurveTo(0.32 * S, 0.3 * S, 0, 0.46 * S); g.quadraticCurveTo(-0.32 * S, 0.3 * S, -0.34 * S, 0.02 * S); g.closePath();
      };
      fillStroke(ctx, shield, mdBand, mdEdge, S * 0.05);
      ctx.save(); ctx.beginPath(); shield(ctx); ctx.clip();
      const cal = (x, y, w, h) => {
        // Calvert: gold and black vertical bars with a counterchanged diagonal
        const bars = (o) => { for (let i = 0; i < 6; i++) { ctx.fillStyle = (i + o) % 2 ? mdA : mdB; ctx.fillRect(x + (i * w) / 6, y, w / 6 + 1, h); } };
        bars(0);
        ctx.save(); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y); ctx.clip(); bars(1); ctx.restore();
      };
      const cro = (x, y, w, h) => {
        ctx.fillStyle = mdD; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = mdC; ctx.fillRect(x, y + h * 0.4, w, h * 0.2); ctx.fillRect(x + w * 0.4, y, w * 0.2, h);
      };
      const top = -0.12 * S, q = 0.34 * S;
      cal(-q, top, q, 0.3 * S); cro(0, top, q, 0.3 * S); cro(-q, top + 0.3 * S, q, 0.3 * S); cal(0, top + 0.3 * S, q, 0.3 * S);
      ctx.restore();
      drawLettering(ctx, 'RAVENS', 0, -0.27 * S, S * 0.1, 1, [mdText], 'roman', 0, 0, 0.05);
      ctx.restore();
      break;
    }
    case 'star':
      fillStroke(ctx, (g) => starPath(g, cx, cy + S * 0.03, S * 0.44, S * 0.18), logo.fill, logo.stroke, S * 0.04, logo.stroke2, S * 0.02);
      break;
    case 'streak': {
      // Bills "Charge": a long red streak sweeping from the brow (+x, narrow) down to the back,
      // where it is thickest (BUF sheet)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(dirX, 1);
      const path = (g) => {
        g.moveTo(0.5 * S, -0.075 * S);
        g.lineTo(-0.5 * S, -0.05 * S);
        g.lineTo(-0.5 * S, 0.115 * S);
        g.lineTo(0.5 * S, 0.01 * S);
        g.closePath();
      };
      fillStroke(ctx, path, logo.fill, logo.stroke, S * 0.03);
      ctx.restore();
      break;
    }
    case 'bolt': {
      const pts = logo.vertical
        ? [[-0.05, -0.48], [0.14, -0.48], [0.02, -0.12], [0.14, -0.14], [-0.1, 0.48], [-0.02, 0.04], [-0.14, 0.06]]
        : [[-0.46, -0.1], [0.06, -0.2], [0.02, -0.06], [0.46, -0.12], [-0.08, 0.16], [-0.02, 0.02], [-0.46, 0.08]];
      const path = (g) => pts.forEach(([x, y], i) => (i ? g.lineTo(cx + x * S * dirX, cy + y * S) : g.moveTo(cx + x * S * dirX, cy + y * S)));
      fillStroke(ctx, (g) => { path(g); g.closePath(); }, logo.fill, logo.stroke, S * 0.035);
      break;
    }
    case 'bars': {
      // UCLA shoulder stripes (Colts): parallel bars running front to back over
      // the shoulder. stripes: [[colour|null, width as a fraction of the canvas], ...]
      // centred left to right, len = fraction of the canvas height, skew = lean (x per y); across: true turns them to
      // run out along the top of the shoulder, moved `off` (fraction of the canvas) toward the neck
      const total = logo.stripes.reduce((a, [, w]) => a + w, 0);
      const len = logo.len ?? 0.9, sk = logo.skew ?? 0;
      let x = -total / 2;
      ctx.save();
      if (logo.across) { ctx.translate(cx, cy); ctx.rotate(Math.PI / 2); ctx.translate(-cx, -cy + (logo.off ?? 0) * dirX * S); }
      for (const [col, w] of logo.stripes) {
        if (col) {
          ctx.fillStyle = col;
          const x0 = (x * dirX) * S + cx, x1 = ((x + w) * dirX) * S + cx;
          const t = -len / 2 * S, b = len / 2 * S, d = sk * len * S / 2 * dirX;
          ctx.beginPath();
          ctx.moveTo(x0 + d, cy + t); ctx.lineTo(x1 + d, cy + t); ctx.lineTo(x1 - d, cy + b); ctx.lineTo(x0 - d, cy + b);
          ctx.closePath(); ctx.fill();
        }
        x += w;
      }
      for (const [dx, dy, r, col] of logo.dots || []) {   // studs: across, down, radius (fractions of the canvas), colour
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(cx + (dx * dirX - sk * dy * dirX) * S, cy + dy * S, r * S, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'peak': {
      // Broncos shoulder graphic: a wedge of colour over the shoulder with a
      // jagged "mountain" spike under it. Outer edge of the arm is +x for 'right'.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(dirX, 1);
      const P = (pts) => (g) => { pts.forEach(([x, y], i) => (i ? g.lineTo(x * S, y * S) : g.moveTo(x * S, y * S))); g.closePath(); };
      const wedge = P([[0.46, -0.46], [-0.34, -0.46], [-0.1, -0.2], [0.46, 0.1]]);
      fillStroke(ctx, wedge, logo.fill, logo.fill, S * 0.01);
      const sp = logo.spike || logo.stroke || logo.fill;
      fillStroke(ctx, P([[0.46, -0.02], [-0.36, -0.28], [0.46, 0.22]]), sp, sp, S * 0.01);
      fillStroke(ctx, P([[0.46, 0.16], [0.08, 0.16], [0.46, 0.5]]), sp, sp, S * 0.01);
      ctx.restore();
      break;
    }
    case 'wing': {
      // Sweeps from the forehead back over the ear with feather cuts
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(dirX, 1);
      const path = (g) => {
        g.moveTo(0.46 * S, -0.02 * S);
        g.bezierCurveTo(0.2 * S, -0.34 * S, -0.3 * S, -0.36 * S, -0.48 * S, -0.1 * S);
        g.lineTo(-0.3 * S, -0.06 * S);
        g.lineTo(-0.46 * S, 0.06 * S);
        g.lineTo(-0.26 * S, 0.06 * S);
        g.lineTo(-0.38 * S, 0.2 * S);
        g.lineTo(-0.16 * S, 0.14 * S);
        g.lineTo(-0.2 * S, 0.3 * S);
        g.bezierCurveTo(0.02 * S, 0.12 * S, 0.24 * S, 0.02 * S, 0.46 * S, -0.02 * S);
        g.closePath();
      };
      fillStroke(ctx, path, logo.fill, logo.stroke, S * 0.028);
      ctx.restore();
      break;
    }
    case 'horn': {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(dirX, 1);
      const path = (g) => {
        g.moveTo(0.3 * S, 0.2 * S);
        g.bezierCurveTo(0.05 * S, 0.25 * S, -0.28 * S, 0.1 * S, -0.4 * S, -0.3 * S);
        g.bezierCurveTo(-0.18 * S, -0.02 * S, 0.1 * S, 0.02 * S, 0.34 * S, -0.04 * S);
        g.closePath();
      };
      fillStroke(ctx, path, logo.fill, logo.stroke, S * 0.035);
      ctx.restore();
      break;
    }
    case 'sleevehorn': {
      // Rams 2026 sleeve horn: a C-curl on the outside of the shoulder cap, wrapping round the
      // swoosh. Full width along the top of the cap (cut off by the front of the decal, where it
      // runs on over the shoulder), thickest down the back, then round the bottom of the sleeve,
      // tapering to a point under the swoosh; the open side faces the front. A slight spiral:
      // the bottom limb sits a little inside the top one.
      //   weight: thickness multiplier (1 = default); line: colour of the thin ridge line that
      //   runs inside the top limb (the sleeve colour on the real jerseys); lineW: its width
      //   (unit = mark size, default 0.016); outline / outlineW: an optional edge round the horn.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(-dirX * S, -S);          // unit coords, +x toward the front, +y up
      // centreline: a straight run along the top from beyond the front edge, then the spiral
      // from the top (a = pi/2) round the back and bottom to the tip (t = 1)
      const k = logo.weight ?? 1, a0 = Math.PI / 2, a1 = 2 * Math.PI - 0.3, N = 120, lead = 0.62;
      const rad = (t) => 0.36 - 0.06 * Math.max(0, t);
      const wid = (t) => k * 0.2 * (t < 0.3 ? 0.9 + 0.1 * Math.max(0, t / 0.3) : t < 0.55 ? 1 : ((1 - t) / 0.45) ** 0.85);
      // t < 0 is the straight lead-in: x from `lead` back to 0 along y = rad(0)
      const t0 = -0.25;
      const at = (t, off) => {
        if (t < 0) return [lead * (t / t0), rad(0) + off];
        const a = a0 + (a1 - a0) * t, r = rad(t) + off;
        return [r * Math.cos(a), r * Math.sin(a)];
      };
      const T = (i) => t0 + (1 - t0) * (i / N);
      const strip = (g, off, half, i0 = 0, i1 = N) => {
        for (let i = i0; i <= i1; i++) g.lineTo(...at(T(i), off(T(i)) + half(T(i))));
        for (let i = i1; i >= i0; i--) g.lineTo(...at(T(i), off(T(i)) - half(T(i))));
        g.closePath();
      };
      const zero = () => 0;
      if (logo.outline) {
        const ow = logo.outlineW ?? 0.012;
        ctx.fillStyle = logo.outline;
        ctx.beginPath(); strip(ctx, zero, (t) => wid(t) / 2 + ow); ctx.fill();
      }
      ctx.fillStyle = logo.fill;
      ctx.beginPath(); strip(ctx, zero, (t) => wid(t) / 2); ctx.fill();
      if (logo.line) {
        // ridge line: a thin line in the outer part of the top limb, fading out over the back
        const lw = logo.lineW ?? 0.022, tEnd = 0.42;
        const iEnd = Math.round(((tEnd - t0) / (1 - t0)) * N);
        ctx.fillStyle = logo.line;
        ctx.beginPath();
        strip(ctx, (t) => wid(t) * 0.2, (t) => (lw / 2) * Math.min(1, (tEnd - t) / 0.25), 0, iEnd);
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'bullhorn': {
      // Texans Battle Red helmet (2024): a procedural bull horn, not the bull-head logo. A wide
      // crescent whose sharp point is at the top front; it sweeps back and down round the ear and
      // runs forward along the bottom to a broad base, with a thin line (logo.line, the shell
      // colour on the real decal) inside it following the curve. Traced from the club's art.
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(dirX * S * 0.94, S * 0.94);   // unit coords, +x toward the front, +y down
      const smooth = (g, pts, first = true) => {
        // Catmull-Rom through the points
        if (first) g.moveTo(...pts[0]); else g.lineTo(...pts[0]);
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
          g.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
        }
      };
      const tip = [0.16, -0.456];
      const outer = [tip, [-0.025, -0.4], [-0.21, -0.31], [-0.375, -0.175], [-0.444, 0], [-0.41, 0.15], [-0.275, 0.287], [-0.09, 0.375], [0.14, 0.445], [0.36, 0.49]];
      const inner = [[0.44, 0.06], [0.29, 0.038], [0.1, 0], [-0.05, -0.062], [-0.106, -0.137], [-0.094, -0.237], [0, -0.35], tip];
      const body = (g) => { smooth(g, outer); g.lineTo(0.44, 0.06); smooth(g, inner, false); g.closePath(); };
      ctx.fillStyle = logo.fill;
      ctx.beginPath(); body(ctx); ctx.fill();
      if (logo.line) {
        ctx.save();
        ctx.beginPath(); body(ctx); ctx.clip();
        const ltip = [-0.1375, -0.275];
        ctx.fillStyle = logo.line;
        ctx.beginPath();
        smooth(ctx, [ltip, [-0.306, -0.112], [-0.306, 0.012], [-0.237, 0.125], [-0.087, 0.2], [0.1, 0.237], [0.275, 0.25], [0.5, 0.258]]);
        ctx.lineTo(0.5, 0.232);
        smooth(ctx, [[0.5, 0.232], [0.275, 0.225], [0.125, 0.2], [-0.05, 0.15], [-0.2, 0.075], [-0.256, -0.025], [-0.237, -0.15], ltip], false);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      break;
    }
    case 'ramhorn': {
      // Big curling horn that starts at the forehead and wraps the ear
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(dirX, 1);
      ctx.fillStyle = logo.fill;
      ctx.beginPath();
      ctx.moveTo(0.5 * S, -0.3 * S);
      ctx.bezierCurveTo(0.1 * S, -0.5 * S, -0.44 * S, -0.34 * S, -0.4 * S, 0.02 * S);
      ctx.bezierCurveTo(-0.36 * S, 0.36 * S, 0.02 * S, 0.42 * S, 0.1 * S, 0.14 * S);
      ctx.bezierCurveTo(0.14 * S, -0.02 * S, -0.06 * S, -0.08 * S, -0.08 * S, 0.06 * S);
      ctx.bezierCurveTo(-0.1 * S, 0.2 * S, -0.22 * S, 0.14 * S, -0.22 * S, 0.02 * S);
      ctx.bezierCurveTo(-0.22 * S, -0.22 * S, 0.1 * S, -0.3 * S, 0.5 * S, -0.16 * S);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'fleur': {
      ctx.save();
      ctx.translate(cx, cy);
      const f = logo.fill, s = logo.stroke;
      const petal = (g) => {
        g.moveTo(0, -0.44 * S);
        g.bezierCurveTo(0.16 * S, -0.26 * S, 0.12 * S, -0.02 * S, 0, 0.06 * S);
        g.bezierCurveTo(-0.12 * S, -0.02 * S, -0.16 * S, -0.26 * S, 0, -0.44 * S);
      };
      const side = (k) => (g) => {
        g.moveTo(0.04 * S * k, 0.04 * S);
        g.bezierCurveTo(0.2 * S * k, -0.08 * S, 0.44 * S * k, -0.2 * S, 0.34 * S * k, -0.32 * S);
        g.bezierCurveTo(0.46 * S * k, -0.22 * S, 0.42 * S * k, 0.06 * S, 0.12 * S * k, 0.12 * S);
      };
      const band = (g) => { g.rect(-0.2 * S, 0.06 * S, 0.4 * S, 0.08 * S); };
      const foot = (g) => {
        g.moveTo(-0.06 * S, 0.14 * S);
        g.bezierCurveTo(-0.14 * S, 0.3 * S, -0.26 * S, 0.34 * S, -0.3 * S, 0.44 * S);
        g.lineTo(0.3 * S, 0.44 * S);
        g.bezierCurveTo(0.26 * S, 0.34 * S, 0.14 * S, 0.3 * S, 0.06 * S, 0.14 * S);
      };
      for (const p of [petal, side(1), side(-1), foot, band]) fillStroke(ctx, p, f, s, S * 0.03);
      ctx.restore();
      break;
    }
    case 'flag': {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(-dirX, 1); // flag streams toward the back
      ctx.fillStyle = logo.stroke;
      ctx.fillRect(-0.34 * S, -0.42 * S, 0.035 * S, 0.84 * S);
      const path = (g) => {
        g.moveTo(-0.3 * S, -0.4 * S);
        g.bezierCurveTo(-0.05 * S, -0.48 * S, 0.12 * S, -0.3 * S, 0.42 * S, -0.38 * S);
        g.lineTo(0.42 * S, 0.1 * S);
        g.bezierCurveTo(0.12 * S, 0.18 * S, -0.05 * S, 0.0, -0.3 * S, 0.08 * S);
        g.closePath();
      };
      fillStroke(ctx, path, logo.fill, logo.stroke, S * 0.03);
      ctx.fillStyle = '#F4F1E8';
      ctx.beginPath(); ctx.arc(0.05 * S, -0.16 * S, 0.09 * S, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#F4F1E8'; ctx.lineWidth = S * 0.025;
      ctx.beginPath(); ctx.moveTo(-0.1 * S, -0.02 * S); ctx.lineTo(0.2 * S, 0.02 * S); ctx.moveTo(-0.1 * S, 0.02 * S); ctx.lineTo(0.2 * S, -0.02 * S); ctx.stroke();
      ctx.restore();
      break;
    }
    case 'sun': {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(dirX, 1);
      ctx.fillStyle = logo.fill;
      ctx.beginPath(); ctx.arc(0, 0, S * 0.26, 0, Math.PI * 2); ctx.fill();
      if (logo.classic) {
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          ctx.save(); ctx.rotate(a);
          ctx.beginPath(); ctx.moveTo(-0.04 * S, -0.3 * S); ctx.lineTo(0, -0.4 * S); ctx.lineTo(0.04 * S, -0.3 * S); ctx.fill();
          ctx.restore();
        }
      }
      // leaping dolphin arc
      const path = (g) => {
        g.moveTo(-0.42 * S, 0.22 * S);
        g.bezierCurveTo(-0.3 * S, -0.34 * S, 0.3 * S, -0.36 * S, 0.44 * S, 0.02 * S);
        g.bezierCurveTo(0.26 * S, -0.16 * S, -0.12 * S, -0.16 * S, -0.26 * S, 0.24 * S);
        g.closePath();
      };
      fillStroke(ctx, path, logo.ring, logo.stroke, S * 0.02);
      ctx.restore();
      break;
    }
    case 'horseshoe': {
      ctx.save();
      ctx.translate(cx, cy + S * 0.02);
      const path = (g) => {
        g.arc(0, 0, S * 0.36, Math.PI * 0.85, Math.PI * 0.15, true);
        g.lineTo(Math.cos(Math.PI * 0.15) * S * 0.22 + 0.02 * S, Math.sin(Math.PI * 0.15) * S * 0.22);
        g.arc(0, 0, S * 0.22, Math.PI * 0.15, Math.PI * 0.85, false);
        g.closePath();
      };
      ctx.rotate(Math.PI);
      fillStroke(ctx, path, logo.fill, logo.stroke, S * 0.03);
      ctx.fillStyle = logo.stroke || '#FFFFFF';
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (0.22 + (i / 6) * 0.56) + Math.PI;
        ctx.beginPath(); ctx.arc(Math.cos(a) * S * 0.29, -Math.sin(a) * S * 0.29, S * 0.022, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'steelmark': {
      ctx.fillStyle = '#F2F2F2';
      ctx.beginPath(); ctx.arc(cx, cy, S * 0.44, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = S * 0.035; ctx.strokeStyle = '#101820'; ctx.stroke();
      const hypo = (x, y, r, col) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        for (let i = 0; i <= 64; i++) {
          const t = (i / 64) * Math.PI * 2;
          const px = x + r * Math.cos(t) ** 3, py = y + r * Math.sin(t) ** 3;
          i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.fill();
      };
      hypo(cx + S * 0.2, cy - S * 0.17, S * 0.12, '#FFB612');
      hypo(cx + S * 0.28, cy, S * 0.12, '#C60C30');
      hypo(cx + S * 0.2, cy + S * 0.17, S * 0.12, '#00539B');
      drawLettering(ctx, 'Steelers', cx - S * 0.1, cy, S * 0.09, 1, ['#101820'], 'block');
      break;
    }
    case 'text': {
      const bg = logo.bg;
      const font = logo.font || 'block';
      if (bg) {
        ctx.save();
        ctx.translate(cx, cy);
        const shape = (g) => {
          if (bg.shape === 'oval') g.ellipse(0, 0, S * 0.46, S * 0.32, 0, 0, Math.PI * 2);
          else if (bg.shape === 'lens') {
            // an oval drawn to a blunt point at either end (Giants memorial patch)
            g.moveTo(-0.48 * S, 0);
            g.bezierCurveTo(-0.3 * S, -0.38 * S, 0.3 * S, -0.38 * S, 0.48 * S, 0);
            g.bezierCurveTo(0.3 * S, 0.38 * S, -0.3 * S, 0.38 * S, -0.48 * S, 0); g.closePath();
          } else if (bg.shape === 'circle') g.arc(0, 0, S * 0.42, 0, Math.PI * 2);
          else if (bg.shape === 'shield') {
            g.moveTo(-0.36 * S, -0.4 * S); g.lineTo(0.36 * S, -0.4 * S); g.lineTo(0.36 * S, 0.02 * S);
            g.quadraticCurveTo(0.34 * S, 0.3 * S, 0, 0.46 * S);
            g.quadraticCurveTo(-0.34 * S, 0.3 * S, -0.36 * S, 0.02 * S); g.closePath();
          } else if (bg.shape === 'arrowhead') {
            g.moveTo(0.48 * S * dirX, 0);
            g.quadraticCurveTo(0.1 * S * dirX, -0.3 * S, -0.42 * S * dirX, -0.3 * S);
            g.quadraticCurveTo(-0.3 * S * dirX, 0, -0.42 * S * dirX, 0.3 * S);
            g.quadraticCurveTo(0.1 * S * dirX, 0.3 * S, 0.48 * S * dirX, 0);
            g.closePath();
          }
        };
        // bg.rim: a dark edge outside the outline ring
        fillStroke(ctx, shape, bg.fill, bg.stroke, S * 0.035, bg.rim, S * 0.025);
        ctx.restore();
      }
      if (logo.streak) {
        // speed lines trail toward the back of the helmet
        ctx.fillStyle = logo.streak;
        for (let i = 0; i < 3; i++) {
          const y = cy + (i - 1) * S * 0.1 + S * 0.08;
          const x0 = cx - dirX * S * 0.06, x1 = cx - dirX * S * (0.44 - i * 0.05);
          ctx.beginPath();
          ctx.moveTo(x0, y - S * 0.028); ctx.lineTo(x1, y); ctx.lineTo(x0, y + S * 0.028);
          ctx.fill();
        }
      }
      const len = logo.s.length;
      // h: letter height in mark units
      const h = logo.h ? S * logo.h : bg ? (len > 2 ? S * 0.22 : S * 0.42) : (len > 3 ? S * 0.26 : len > 1 ? S * 0.5 : S * 0.66);
      const sx = logo.scaleX ?? (len > 3 && !bg ? 0.62 : len > 3 ? 0.55 : 1);
      // shift: [x toward the front, y down] of the lettering in mark units (room for a star)
      const [tdx, tdy] = logo.shift || [0, 0];
      drawLettering(ctx, logo.s, cx + dirX * S * tdx, cy + S * tdy + (logo.stars ? -S * 0.06 : 0), h, sx,
        [logo.fill, logo.stroke, logo.stroke2], font, S * 0.022, logo.stroke2 ? S * 0.016 : 0);
      if (logo.underline) {
        ctx.fillStyle = logo.underline;
        ctx.fillRect(cx - S * 0.4, cy + h * 0.62, S * 0.8, S * 0.04);
      }
      if (logo.stars) {
        ctx.fillStyle = logo.stars;
        [-1, 0, 1].forEach((k) => { ctx.beginPath(); starPath(ctx, cx + k * S * 0.12, cy + S * 0.25, S * 0.05, S * 0.02); ctx.fill(); });
      }
      if (logo.star) {
        ctx.fillStyle = logo.star;
        // starAt: [x toward the front, y down, outer radius] in mark units (default: centred)
        const [kx, ky, kr] = logo.starAt || [0.02, -0.02, 0.08];
        ctx.beginPath(); starPath(ctx, cx + dirX * S * kx, cy + S * ky, S * kr, S * kr * 0.44); ctx.fill();
      }
      if (logo.spear) {
        ctx.strokeStyle = logo.spear; ctx.lineWidth = S * 0.03;
        ctx.beginPath(); ctx.moveTo(cx - dirX * S * 0.46, cy + S * 0.18); ctx.lineTo(cx + dirX * S * 0.4, cy - S * 0.2); ctx.stroke();
        ctx.fillStyle = logo.spear;
        ctx.beginPath();
        ctx.moveTo(cx + dirX * S * 0.48, cy - S * 0.24);
        ctx.lineTo(cx + dirX * S * 0.34, cy - S * 0.24);
        ctx.lineTo(cx + dirX * S * 0.42, cy - S * 0.12);
        ctx.closePath(); ctx.fill();
      }
      break;
    }
    default:
      return null;
  }
  return c;
}

// ─── ground ────────────────────────────────────────────────────────────

export function paintFabricNormal(size = 128) {
  // Height map of a mesh knit, converted to a tangent-space normal map
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2 * 8, v = (y / size) * Math.PI * 2 * 8;
      h[y * size + x] = Math.sin(u) * Math.sin(v) * 0.5 + Math.sin(u * 2 + v) * 0.15;
    }
  }
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = h[y * size + ((x - 1 + size) % size)], r = h[y * size + ((x + 1) % size)];
      const d = h[((y - 1 + size) % size) * size + x], u = h[((y + 1) % size) * size + x];
      const nx = (l - r) * 1.5, ny = (d - u) * 1.5, nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      img.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// ─── color helpers ─────────────────────────────────────────────────────

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}
