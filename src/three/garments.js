// Painters for the sculpted player model's garments.
//
// UV layouts come from tools/build_player.py:
//   jersey torso: u around the body (0.5 = front centre, seam at the back), v up the torso
//   sleeve:       u around the arm (0.5 = outer side), v from the hem (0) to the shoulder top (1)
//   pants/socks:  u around the leg (0.5 = outer side), v from the hem (0) up
// player.json gives each region's length and circumference so everything is
// drawn in real centimetres. Canvas y runs top-down, so row = (1 - v) * H.

import { makeCanvas, rng, stripeTotal, strokeStripes, drawLettering, wedge, spots, grain, shade, luminance } from './paint.js';
import { paintTorsoConstruction } from './fabric.js';
import { NUMBER_FONTS, fontCss } from './fonts.js';
import { signedDistance, grow, cpuCanvas, alphaOf, maskCanvas } from './sdf.js';
import { seamBands, shoulderClaws, wingBand, collarPanel, shoulderShapes, neckFlecks, braid, fxStrip, hasFx, weave, legPiece, heather, frost, speckle, paintTexels } from './graphics.js';

const circAt = (region, v) => {
  const c = region.circumference;
  const f = Math.min(1, Math.max(0, v)) * (c.length - 1);
  const i = Math.floor(f);
  return c[i] + (c[Math.min(c.length - 1, i + 1)] - c[i]) * (f - i);
};

// ─── jersey torso ──────────────────────────────────────────────────────

// Cloth in the collar colour carried on round the front of the collar band and down to a point under the V,
// where the shield sits (Jets, Bills Nickel City): [colour, cm at the side, cm below the V]
function neckPanel(ctx, W, H, surf, uv, [c, w, d = w * 2]) {
  const pos = surf.positions('jersey', W, H), yV = surf.frame().yV;
  const rgb = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)), soft = 0.05;
  // the collar's outer edge on the cloth, in cm: one half, the other is its mirror image (from 2 cm above the V:
  // lower down the edge runs along the cut in the cloth)
  const E = uv.slice(0, uv.length >> 1).map(([u, v]) => {
    const i = Math.round((1 - v) * (H - 1)) * W + Math.min(W - 1, Math.round(u * W));
    return [Math.abs(pos[i * 3]) * 100, pos[i * 3 + 1] * 100, pos[i * 3 + 2] * 100];
  }).filter((p) => p[1] > yV * 100 + 2);
  // the collar's outer edge climbs 1.26 per run beside the V; the point's sides meet the offset edge 7 cm out
  const X = 7, s = (1.26 * X - Math.hypot(1, 1.26) * w + d) / X, zBack = Math.min(...E.map((p) => p[2]));
  paintTexels(ctx, W, H, (i) => {
    const x = Math.abs(pos[i * 3]) * 100, py = pos[i * 3 + 1] * 100, pz = pos[i * 3 + 2] * 100, y = py - yV * 100;
    if (Number.isNaN(x) || y < -d - 1 || x > 16 || pz < zBack - w) return null;
    let q = pz > 0 && x < X ? (y + d - s * x) / Math.hypot(1, s) : -1;       // cm inside the edge
    if (q < soft) {
      let m = Infinity;
      for (let j = 1; j < E.length; j++) {
        const a = E[j - 1], b = E[j], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l = bx * bx + by * by + bz * bz;
        const t = l ? Math.min(1, Math.max(0, ((x - a[0]) * bx + (py - a[1]) * by + (pz - a[2]) * bz) / l)) : 0;
        m = Math.min(m, (x - a[0] - t * bx) ** 2 + (py - a[1] - t * by) ** 2 + (pz - a[2] - t * bz) ** 2);
      }
      // closing up toward the back of the neck
      q = Math.max(q, w * Math.min(1, Math.max(0, (pz - zBack) / 3)) - Math.sqrt(m));
    }
    return q > -soft ? [...rgb, Math.min(1, (q + soft) / soft / 2)] : null;
  });
}

// Steelers 1933: a wide V from the shoulders to a point under the collar, vertical bars hanging from it down to a
// level line, and a block across the top of each shoulder. The back is plain. Laid out in the player's space.
//   { c, v: [cm from the collar's V to the inside of the point, rise per run of the arms, width of the arms, cm],
//     bars: [[inner edge, outer edge, top] cm from the centre line; top = cm below the collar's V (default: from the V band)],
//     end: cm below the collar's V where the bars stop, block: [inner, outer, front, back] cm from the centre / the shoulder ridge }
function vbars(ctx, W, H, pos, f, circ, { c, v: [dv, rise, vw], bars, end, block }) {
  const rgb = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)), k = Math.hypot(1, rise), soft = 0.06;
  const cover = (d) => Math.min(1, Math.max(0, d / soft / 2 + 0.5));            // d: cm inside the edge
  paintTexels(ctx, W, H, (i) => {
    const X = pos[i * 3], z = pos[i * 3 + 2] * 100;
    if (Number.isNaN(X)) return null;
    const x = Math.abs(X) * 100, down = (f.yV - pos[i * 3 + 1]) * 100;             // cm below the collar's V
    let a = 0;
    if (block && down < -2) a = Math.min(cover(x - block[0]), cover(block[1] - x), cover(block[2] - z), cover(z + block[3]));
    const u = (i % W) / W;
    if (u > 0.25 && u < 0.75 && z > (block ? block[2] - 0.6 : 0)) {
      const inner = (down - (dv - rise * x)) / k, arm = Math.min(cover(inner), cover(vw - inner));
      a = Math.max(a, arm);
      const s = Math.abs(u - 0.5) * circ;
      for (const [b0, b1, top] of bars) {
        a = Math.max(a, Math.min(cover(s - b0), cover(b1 - s), cover(end - down), top == null ? cover(inner - vw / 2) : cover(down - top)));
      }
    }
    return a > 0 ? [...rgb, a] : null;
  });
}

// surf (all jersey painters): the model's Surface (surface.js), for graphics that follow the body
export function paintTorso(jersey, meta, surf = null) {
  const W = 2048, H = 1024;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const R = meta.regions.jersey;
  const pxPerCmY = H / (R.length * 100);
  ctx.fillStyle = jersey.base;
  ctx.fillRect(0, 0, W, H);
  const cmX = (circAt(R, 0.6) * 100) / W, cmY = 1 / pxPerCmY;
  if (jersey.heather) heather(ctx, W, H, jersey.heather, cmX, cmY);

  const p = jersey.panels || {};
  if (p.vbars && surf) vbars(ctx, W, H, surf.positions('jersey', W, H), surf.frame(), circAt(R, 0.45) * 100, p.vbars);
  if (p.yoke) {
    // shoulder yoke: colour everything above a line across the chest and back
    // [colour, cm from the top, cm the centre front drops below that, 'v' | 'curve', cm from the top on the back]:
    // straight or curved to the centre
    const [col, fromTopCm, vDepthCm = 0, shape = 'v', backCm = fromTopCm] = [].concat(p.yoke);
    const y = fromTopCm * pxPerCmY, yb = backCm * pxPerCmY;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(W, 0); ctx.lineTo(W, yb); ctx.lineTo(W * 0.76, yb); ctx.lineTo(W * 0.74, y);
    if (shape === 'curve') {
      const d = y + vDepthCm * pxPerCmY;
      ctx.bezierCurveTo(W * 0.66, y, W * 0.6, d, W * 0.5, d);
      ctx.bezierCurveTo(W * 0.4, d, W * 0.34, y, W * 0.26, y);
    } else {
      ctx.lineTo(W * 0.5 + W * 0.12, y);
      ctx.lineTo(W * 0.5, y + vDepthCm * pxPerCmY);
      ctx.lineTo(W * 0.5 - W * 0.12, y);
    }
    ctx.lineTo(W * 0.26, y); ctx.lineTo(W * 0.24, yb); ctx.lineTo(0, yb);
    ctx.fill();
  }
  if (p.raglan) {
    // a band along each raglan seam, from the collar over the front (and back)
    // of the shoulder down to the armpit (Panthers), with an optional edge line
    const [col, wCm, edge] = p.raglan;
    const gs = meta.ground_shift || 0, z0 = meta.jersey.z0 + gs, z1 = meta.jersey.z1 + gs;
    const V = (z) => (z - z0) / (z1 - z0);
    const sh = meta.joints['upperarm01.L'];
    const top = V(meta.constants.neck_z - 0.03), bot = V(sh[2] - 0.09);
    // [u at the collar, u at the armpit] for the front and back of the player's left side
    const lines = [[0.572, 0.672], [0.885, 0.8]];
    const wPx = (cm, v) => (cm / (circAt(R, v) * 100)) * W;
    for (const [ua, ub] of lines) {
      for (const mirror of [false, true]) {
        const pts = [[ua, top], [(ua + ub) / 2 + (ub - ua) * 0.08, (top + bot) / 2], [ub, bot]]
          .map(([u, v]) => [(mirror ? 1 - u : u) * W, (1 - v) * H]);
        const draw = (width, color) => {
          ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'butt';
          ctx.beginPath(); ctx.moveTo(...pts[0]); ctx.quadraticCurveTo(...pts[1], ...pts[2]); ctx.stroke();
        };
        if (edge) draw(wPx(wCm + edge[1] * 2, 0.8), edge[0]);
        draw(wPx(wCm, 0.8), col);
      }
    }
  }
  if (p.sides) {
    // side panels running from the hem to the armpit
    const [col, wCm] = [].concat(p.sides, 8).slice(0, 2);
    for (const u of [0.25, 0.75]) {
      for (let y = 0; y < H; y += 4) {
        const v = 1 - y / H;
        if (v > 0.72) continue;
        const w = (wCm / (circAt(R, v) * 100)) * W;
        ctx.fillStyle = col;
        ctx.fillRect(u * W - w / 2, y, w, 4);
      }
    }
  }
  if (jersey.pattern?.t === 'spots') spots(ctx, W, H, jersey.pattern.c, 11);
  if (p.neck && surf && meta.collar?.front_uv) neckPanel(ctx, W, H, surf, meta.collar.front_uv, p.neck);
  if (jersey.pattern?.t === 'speckle') speckle(ctx, W, H, jersey.pattern, cmX, cmY, 11);
  if (jersey.fade) {
    // colour fading down from the shoulders (e.g. Bills Cold Front)
    const g = ctx.createLinearGradient(0, 0, 0, jersey.fade.cm * pxPerCmY);
    g.addColorStop(0, jersey.fade.c); g.addColorStop(0.25, jersey.fade.c); g.addColorStop(1, jersey.fade.c + '00');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, jersey.fade.cm * pxPerCmY);
  }
  if (jersey.frost) {
    // frosted yoke, thinning out down the chest
    const cm = jersey.frost.cm ?? 24;
    frost(ctx, W, H, jersey.frost, cmX, cmY, (x, y) => 1.15 - (y * cmY) / cm);
  }
  if (jersey.flecks && surf) neckFlecks(ctx, W, H, surf.neckField('jersey', W, H), jersey.flecks);
  if (jersey.sleeve?.pattern?.t === 'tiger' && surf) shoulderClaws(ctx, W, H, surf.sleeveField(W, H, 'jersey'), jersey.sleeve.pattern);
  if (p.wing && surf) wingBand(ctx, W, H, surf.positions('jersey', W, H), surf.frame(), p.wing, (q) => surf.matchLeft(q));
  if (jersey.collarPanel && surf) {
    collarPanel(ctx, W, H, surf.positions('jersey', W, H), surf.neckField('jersey', W, H),
      { c: [].concat(jersey.collar || []).at(-1)?.[0] || jersey.base, ...jersey.collarPanel });
  }
  if (p.shapes && surf) shoulderShapes(ctx, W, H, surf.positions('jersey', W, H), surf.frame(), p, (q) => surf.matchLeft(q));
  if (jersey.collarInsert && surf) {
    // the triangular mesh insert under the V in its own colour, the shield sewn on it (Eagles, Packers Rivalries):
    // colour | [colour, cm its point is below the V]
    const [col, down = 4.7] = [].concat(jersey.collarInsert);
    shoulderShapes(ctx, W, H, surf.positions('jersey', W, H), surf.frame(), { back: 99, shapes: [[col, [[-1, -down], [0, -down], [4.9, 2.3], [4.6, 6.6], [-1, 6.6]]]] });
  }
  // seams, cover stitching and the mesh insert under the collar
  paintTorsoConstruction(ctx, meta, W, H, jersey.base, shade, luminance(jersey.base));
  grain(ctx, W, H, 0.03, 3);
  return c;
}

// ─── sleeves ───────────────────────────────────────────────────────────

export function paintSleeveTex(jersey, meta, surf = null) {
  const W = 1024, H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const R = meta.regions.sleeve;
  const Lcm = R.length * 100;
  const pxPerCmY = H / Lcm;
  const rowCm = (cm) => H - cm * pxPerCmY;          // cm measured up from the hem
  const sl = jersey.sleeve || {};
  const base = sl.cap || jersey.base;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  const cmX = (circAt(R, 0.4) * 100) / W, cmY = 1 / pxPerCmY;
  if (jersey.heather) heather(ctx, W, H, jersey.heather, cmX, cmY, 8);
  if (jersey.pattern?.t === 'spots') spots(ctx, W, H, jersey.pattern.c, 5);
  if (jersey.pattern?.t === 'speckle') speckle(ctx, W, H, jersey.pattern, cmX, cmY, 5);
  if (jersey.frost) frost(ctx, W, H, jersey.frost, cmX, cmY, (x, y) => 1.1 - (y / H) * 0.75, 4);
  if (jersey.fade) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, jersey.fade.c); g.addColorStop(1, jersey.fade.c + '40');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (sl.top) {
    // upper part of the sleeve in another colour (shoulder panels)
    ctx.fillStyle = sl.top[0];
    ctx.fillRect(0, 0, W, rowCm(sl.top[1]));
    if (sl.top[2]) {
      // halftone fade: dots of the top colour shrinking over top[2] cm below its edge (Rams Midnight)
      const step = 0.42 * pxPerCmY, y0 = rowCm(sl.top[1]), y1 = rowCm(sl.top[1] - sl.top[2]);
      for (let y = y0 + step / 2, row = 0; y < y1; y += step * 0.87, row++) {
        const r = (step * 0.62) * (1 - (y - y0) / (y1 - y0)) ** 1.2;
        if (r < 0.6) break;
        for (let x = (row % 2) * step / 2; x < W + step; x += step) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  }

  if (sl.pattern?.t === 'feathers') {
    // feather chevrons over the shoulder cap (Seahawks Rivalries)
    ctx.strokeStyle = sl.pattern.c; ctx.lineWidth = 0.45 * pxPerCmY;
    const step = 2.6 * pxPerCmY;
    for (let y = 0; y < H * 0.55; y += step * 0.7) {
      for (let x = ((y / step) % 2) * step / 2; x < W; x += step) {
        ctx.beginPath(); ctx.moveTo(x - step * 0.35, y); ctx.lineTo(x, y + step * 0.35); ctx.lineTo(x + step * 0.35, y); ctx.stroke();
      }
    }
  }
  if (sl.pattern?.t === 'diamondplate') {
    // basket weave of paired dashes, each pair turned a quarter from its neighbours
    // (Jets Gotham City FC sleeves); cell = cm per pair
    const { c: col, cell = 2.1 } = sl.pattern;
    const circ = circAt(R, 0.4) * 100, n = 2 * Math.round(circ / cell / 2), cw = W / n, ch = cell * pxPerCmY;
    ctx.fillStyle = col;
    const dash = (x, y, w, h) => { ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, Math.min(w, h) * 0.3); ctx.fill(); };
    for (let j = 0; j * ch < H + ch; j++) {
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * cw, y = H - (j + 0.5) * ch;
        for (const k of [-0.24, 0.24]) {
          if ((i + j) % 2) dash(x + k * cw, y, cw * 0.22, ch * 0.84);
          else dash(x, y + k * ch, cw * 0.84, ch * 0.22);
        }
      }
    }
  }
  if (sl.fin) {
    // a fin on the outside and back of the sleeve (Dolphins Dark Water): level round the back, its top edge
    // curving down to the hem at the front, with an accent stripe that runs to a point on the front of the arm.
    // { c, top: colour above the stripe, stripe, h: [fin, stripe centre, stripe width], from } in cm above the hem
    const { c: col, top = col, stripe, h: [fh, sh, sw] = [8.4, 5.4, 1.3], from: f0 = 1 } = sl.fin;
    const arc = (h, a) => (u) => (u <= 0.5 ? h : h * Math.sqrt(Math.max(0, 1 - ((u - 0.5) / a) ** 2)));
    const body = arc(fh - f0, 0.37), mid = arc(sh - f0, 0.33);
    const half = (u) => (sw / 2) * Math.min(1, Math.max(0, (0.72 - u) / 0.2));
    const fill = (color, hi, lo, u1) => {
      ctx.fillStyle = color; ctx.beginPath();
      for (let i = 0; i <= 120; i++) { const u = (u1 * i) / 120; ctx.lineTo(u * W, rowCm(f0 + hi(u))); }
      for (let i = 120; i >= 0; i--) { const u = (u1 * i) / 120; ctx.lineTo(u * W, rowCm(f0 + lo(u))); }
      ctx.fill();
    };
    fill(top, body, () => 0, 0.87);
    fill(col, mid, () => 0, 0.83);
    if (stripe) fill(stripe, (u) => mid(u) + half(u), (u) => mid(u) - half(u), 0.72);
  }

  if (sl.knot) {
    // Norse knotwork band (Vikings Rivalries): { c, rail: [[colour, cm], ...], h: cm between the rails,
    // from: cm above the hem }. The braid is broken on the outside of the arm, where one rail
    // sweeps from the top to the bottom over the other
    const { c: kc, rail = [], h: kh = 4.4, from: kf = 1.5 } = sl.knot;
    const rw = stripeTotal(rail), total = kh + 2 * rw, circ = circAt(R, (kf + total / 2) / Lcm) * 100, ppc = 30;
    const strip = makeCanvas(Math.round(circ * ppc), Math.round((total + 0.4) * ppc)), g = strip.getContext('2d');
    g.scale(ppc, ppc); g.translate(0, 0.2);
    const y0 = rw / 2, y1 = total - rw / 2, xc = circ / 2, reach = 4.2;
    const s = (dir) => (q) => {
      // dir 1: top on the left to bottom on the right
      const a = dir > 0 ? y0 : y1, b = dir > 0 ? y1 : y0;
      q.moveTo(-1, a); q.lineTo(xc - reach, a);
      q.bezierCurveTo(xc - reach * 0.3, a, xc + reach * 0.3, b, xc + reach, b); q.lineTo(circ + 1, b);
    };
    const pc = (x0, x1) => braid(g, x0, x1, total / 2, kh * 0.86, { c: kc, gap: base, line: 0.46, pitch: kh * 1.75 });
    pc(-kh * 2, xc - reach * 0.62); pc(xc + reach * 0.62, circ + kh * 2);
    strokeStripes(g, s(-1), rail, 1, base);
    // the crossing rail lies over the other with a hairline of cloth either side of it
    g.save(); g.beginPath(); g.rect(xc - reach * 0.8, -0.2, reach * 1.6, total + 0.4); g.clip();
    g.beginPath(); s(1)(g); g.strokeStyle = base; g.lineWidth = rw + 0.5; g.stroke(); g.restore();
    strokeStripes(g, s(1), rail, 1, base);
    ctx.drawImage(strip, 0, rowCm(kf + total + 0.2), W, (total + 0.4) * pxPerCmY);
  }
  if (sl.vbars) {
    // vertical bars on the outside of the sleeve rising from the hem (Bears Rivalries)
    const { stripes: vb, len = 9 } = sl.vbars;
    const circ = circAt(R, 0.2) * 100, pxPerCmX = W / circ;
    let x = W / 2 - (stripeTotal(vb) / 2) * pxPerCmX;
    for (const [col, w] of vb) {
      if (col) { ctx.fillStyle = col; ctx.fillRect(x, H - len * pxPerCmY, w * pxPerCmX, len * pxPerCmY); }
      x += w * pxPerCmX;
    }
  }

  if (sl.wedge) {
    // a band that swells behind the arm into a horn-shaped wedge, rising to a point at the back of the
    // armhole seam (Vikings): [colour, cm above the hem, band height, cm it rises above the band]
    const [col, wf, wh, rise = 5] = sl.wedge;
    ctx.fillStyle = col; ctx.fillRect(0, rowCm(wf + wh), W, wh * pxPerCmY);
    if (surf) {
      const pos = surf.positions('sleeve', W, H), f = surf.frame(), yb = surf.sleevePoint((wf + wh) / 100)?.y ?? f.yh + (wf + wh) / 100;
      const xs = f.arm[0] - 0.005, rgb = [1, 3, 5].map((k) => parseInt(col.slice(k, k + 2), 16)), low = rowCm(wf + wh / 2);
      paintTexels(ctx, W, H, (i) => {
        if (i / W > low || !(pos[i * 3 + 2] < f.zo)) return null;
        const t = Math.min(1, Math.max(0, (f.xo - pos[i * 3]) / (f.xo - xs)));
        const d = yb + (rise / 100) * Math.pow(t, 1.7) - pos[i * 3 + 1];      // metres below the curve
        return d > -0.0005 ? [...rgb, Math.min(1, d / 0.001 + 0.5)] : null;
      });
    }
  }

  // Stripes at the hem
  const from = sl.from ?? 2.5;
  if (sl.stripes) {
    let y = rowCm(from);
    for (const st of sl.stripes) {
      const [col, w, fx] = st, h = w * pxPerCmY;
      if (fx) ctx.drawImage(fxStrip(st, circAt(R, from / Lcm) * 100), 0, y - h, W, h);
      else if (col) { ctx.fillStyle = col; ctx.fillRect(0, y - h, W, h); }
      y -= h;
    }
  }

  if (jersey.sleeveText?.bg) {
    // cloth behind the sleeve letters, so they interrupt the stripe they sit in (Bears GSH)
    const st = jersey.sleeveText, [bgCol, bgW, bgH] = Array.isArray(st.bg) ? st.bg : [st.bg, 8, 4];
    const w = bgW / ((circAt(R, (st.at ?? 6) / Lcm) * 100) / W);
    ctx.fillStyle = bgCol === true ? base : bgCol;
    ctx.fillRect(W / 2 - w / 2, rowCm((st.at ?? 6) + bgH / 2), w, bgH * pxPerCmY);
  }

  // Shoulder loop: a ring round the top of the arm that reads as a UCLA stripe
  if (jersey.loop) {
    const at = jersey.loopAt ?? (Lcm - 7);
    const total = stripeTotal(jersey.loop);
    if (jersey.loopPattern === 'bolt') {
      const amp = 2.4 * pxPerCmY, y = rowCm(at);
      strokeStripes(ctx, (g) => {
        g.moveTo(-20, y + amp);
        for (let k = 0; k <= 6; k++) g.lineTo((k / 6) * W, y + (k % 2 ? -amp : amp));
      }, jersey.loop, pxPerCmY, base, 'butt', 'miter');
    } else if (jersey.loopPattern === 'horn') {
      // Rams: a horn that sweeps over the shoulder and thins toward the back
      ctx.fillStyle = jersey.loop[0][0];
      ctx.beginPath();
      const y0 = rowCm(at), w = total * pxPerCmY;
      for (let x = 0; x <= W; x += 8) {
        const t = x / W;
        const thick = w * (0.25 + 0.9 * Math.sin(Math.PI * t) ** 2);
        const yy = y0 - Math.sin(Math.PI * t) * w * 0.35;
        x ? ctx.lineTo(x, yy - thick / 2) : ctx.moveTo(x, yy - thick / 2);
      }
      for (let x = W; x >= 0; x -= 8) {
        const t = x / W;
        const thick = w * (0.25 + 0.9 * Math.sin(Math.PI * t) ** 2);
        const yy = y0 - Math.sin(Math.PI * t) * w * 0.35;
        ctx.lineTo(x, yy + thick / 2);
      }
      ctx.fill();
    } else {
      // loopWeave: { c, i, cell }: a 2x2 twill carbon-fibre weave over loop stripe i (default the
      // widest), tows highlighted in c, cells `cell` cm (default 0.3)
      const lw = jersey.loopWeave;
      const wi = lw ? (lw.i ?? jersey.loop.reduce((b, s, k, a) => (s[1] > a[b][1] ? k : b), 0)) : -1;
      let y = rowCm(at - total / 2);
      jersey.loop.forEach(([col, w], k) => {
        const h = w * pxPerCmY;
        if (col) { ctx.fillStyle = col; ctx.fillRect(0, y - h, W, h); }
        if (k === wi) {
          weave(ctx, 0, y - h, W, h, lw.c || '#3A3D42', Math.max(3, (lw.cell || 0.3) * pxPerCmY));
        }
        y -= h;
      });
    }
  }

  if (jersey.loop && jersey.sweep?.t === 'bullhorn') {
    // Texans bullhorn: the loop band runs round the back and sides; on the front of the sleeve
    // (u: 0.5 outer side, ~0.8 front, 1.0 inner side) both its edges sweep up into a horn point
    // and the loop's `line` colour follows the top edge as a thin crescent. Below the horn the
    // front is plain. Painted in the sleeve's own UV space, so band and horn are one shape.
    // Shape in [a, cm]: a = fraction of the way round from the outer side, cm above the hem.
    const sw = jersey.sweep, loop = jersey.loop;
    const at = jersey.loopAt ?? (Lcm - 7), total = stripeTotal(loop);
    const top = at + total / 2, bot = at - total / 2;
    const [tipA, tipUp] = sw.tip || [0.36, 8];
    const T = [tipA, top + tipUp];
    const circ = circAt(R, at / Lcm) * 100;              // cm round the arm at the band
    const quad = (a, c, b, n = 48) => Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, u = 1 - t;
      return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
    });
    // both edges leave the band level (top early, bottom later) and curve up to the tip
    const uA = 0.04, lA = 0.15;
    const upper = quad([uA, top], [uA + (tipA - uA) * 0.6, top], T);
    const lower = quad([lA, bot], [lA + (tipA - lA) * 0.85, bot], T);
    const X = (a) => (0.5 + a) * W;
    const poly = (a, b) => {
      ctx.beginPath();
      a.forEach(([x, y]) => ctx.lineTo(X(x), rowCm(y)));
      for (let i = b.length - 1; i >= 0; i--) ctx.lineTo(X(b[i][0]), rowCm(b[i][1]));
      ctx.closePath(); ctx.fill();
    };
    // the band stops where the bottom edge leaves it (the horn covers the rect's left edge)
    ctx.fillStyle = base;
    ctx.fillRect(X(lA), rowCm(top) - 1, X(0.5) - X(lA), rowCm(bot) - rowCm(top) + 2);
    ctx.fillStyle = sw.c || loop[0][0];
    poly(upper, [[uA, bot], ...lower]);
    if (sw.line) {
      // the line keeps its band distance below the top edge, closing up as the horn narrows;
      // offsets are worked in cm (a * circ) so the line keeps its width round the curve
      let acc = 0, lf = null;
      for (let i = loop.length - 1; i >= 0; i--) {
        const [c, w] = loop[i];
        if (c === sw.line && !lf) lf = [acc, acc + w];
        acc += w;
      }
      if (lf) {
        const cm = (q) => [q[0] * circ, q[1]], back = ([x, y]) => [x / circ, y];
        const U = upper.map(cm), Lo = lower.map(cm), n = U.length;
        const edge = (d) => U.map((u, i) => {
          const a = U[Math.max(0, i - 1)], b = U[Math.min(n - 1, i + 1)];
          let nx = b[1] - a[1], ny = -(b[0] - a[0]);
          const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
          if (ny > 0) { nx = -nx; ny = -ny; }           // point down, toward the lower edge
          const th = Math.hypot(Lo[i][0] - u[0], Lo[i][1] - u[1]);
          const k = d * Math.min(1, th / total);
          return back([u[0] + nx * k, u[1] + ny * k]);
        });
        ctx.fillStyle = sw.line;
        poly([[0.02, top - lf[0]], ...edge(lf[0])], [[0.02, top - lf[1]], ...edge(lf[1])]);
      }
    }
  }

  if (sl.textBand) {
    // lettering wrapped round the sleeve inside the stripes (Cardinals)
    const { s: text, c: col, at = 4.8, h = 2.4 } = sl.textBand;
    const circ = circAt(R, 0.15) * 100, pxPerCmX = W / circ;
    // the sleeve UVs run u backwards round the arm, so draw it mirrored to read left to right
    ctx.save(); ctx.translate(W, 0); ctx.scale(-1, 1);
    drawLettering(ctx, text, W / 2, rowCm(at), h * pxPerCmY, pxPerCmX / pxPerCmY, [col], 'squareSans', 0, 0, 0.12);
    ctx.restore();
  }

  const claws = sl.pattern?.t === 'tiger' && surf;
  if (claws) shoulderClaws(ctx, W, H, surf.sleeveField(W, H), sl.pattern);
  if (jersey.panels?.wing && surf) wingBand(ctx, W, H, surf.positions('sleeve', W, H), surf.frame(), jersey.panels.wing);
  if (jersey.panels?.shapes && surf) shoulderShapes(ctx, W, H, surf.positions('sleeve', W, H), surf.frame(), jersey.panels);
  if (jersey.seam && surf) seamBands(ctx, W, H, surf.sleeveField(W, H), jersey.seam);
  if (jersey.flecks && surf) neckFlecks(ctx, W, H, surf.neckField('sleeve', W, H), jersey.flecks);

  // hem binding: a shade darker than whatever is there, so stripes that start at the hem reach the edge
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, H - 0.8 * pxPerCmY, W, 0.8 * pxPerCmY);
  grain(ctx, W, H, 0.03, 9);
  return c;
}

// ─── pants ─────────────────────────────────────────────────────────────

// Claws of the Bengals pants panel. Each is a closed outline of smooth runs with corners between them;
// x 0 (back edge) to 78 (front edge), y 0 (top) to 331 (hem).
const PANTS_CLAWS = [
  [[19, 6, 30, 8, 40, 13, 55, 21, 65, 25, 78, 28], [78, 51, 70, 48, 60, 42, 50, 34, 40, 26, 30, 17, 19, 6]],
  [[0, 0, 13, 16, 25, 28, 38, 41, 50, 54, 62, 65, 78, 78], [78, 102, 60, 91, 38, 80, 12, 69, 0, 66], [0, 47, 10, 50, 20, 55, 32, 61], [32, 61, 27, 53, 20, 46, 10, 36, 0, 28]],
  [[0, 79, 15, 90, 35, 107, 55, 127, 70, 145, 78, 154], [78, 187, 60, 175, 45, 158, 30, 138, 15, 116, 0, 104]],
  [[0, 133, 10, 141, 25, 156, 40, 171, 60, 189, 78, 199], [78, 215, 60, 206, 47, 197, 39, 190], [39, 190, 43, 202, 50, 217, 62, 230, 78, 242], [78, 255, 60, 243, 40, 226, 25, 206, 14, 186, 0, 173]],
  [[0, 192, 10, 210, 25, 227, 45, 243, 63, 257, 72, 266, 78, 276], [78, 298, 60, 282, 40, 263, 22, 244, 8, 221, 0, 192]],
  [[21, 263, 28, 274, 40, 284, 55, 293, 78, 303], [78, 331, 60, 320, 42, 304, 30, 286, 21, 263]],
];

// Chargers bolt, outer edge: [cm from the side seam (+ toward the front), v up the leg]. Teeth on the back edge point up,
// teeth on the front edge point down, and the tail runs out to a long point above the knee
const BOLT = [[-1.0, 0.935], [1.3, 0.935], [1.75, 0.66], [2.9, 0.555], [1.35, 0.592], [2.7, 0.35], [0.75, 0.415], [-0.5, 0.05],
  [-0.95, 0.24], [-1.15, 0.45], [-2.9, 0.565], [-1.0, 0.525], [-3.0, 0.775], [-1.0, 0.735]];

export function paintPantsTex(pants, meta) {
  const W = 1024, H = 1024;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const R = meta.regions.pants;
  const Lcm = R.length * 100;
  const pxPerCmY = H / Lcm;
  ctx.fillStyle = pants.base;
  ctx.fillRect(0, 0, W, H);
  const cx = W / 2; // outer side of each leg

  const stripeRow = (stripes, y, h, v, offsetCm = 0) => {
    const circ = circAt(R, v) * 100;
    const pxPerCmX = W / circ;
    let x = cx - (stripeTotal(stripes) / 2 - offsetCm) * pxPerCmX;
    for (const [col, w] of stripes) {
      const ww = w * pxPerCmX;
      if (col) { ctx.fillStyle = col; ctx.fillRect(x, y, ww + 0.5, h); }
      x += ww;
    }
  };

  // cm round the leg from the side seam (+ = toward the front) and height, to canvas pixels
  const leg = { Lcm, X: (cm, v) => cx + (cm * W) / (circAt(R, v) * 100), Y: (v) => (1 - v) * H };
  const cmX = (circAt(R, 0.6) * 100) / W;
  if (pants.heather) heather(ctx, W, H, pants.heather, cmX, 1 / pxPerCmY, 12);

  const pat = pants.pattern?.t;
  if (pat === 'spots') spots(ctx, W, H, pants.pattern.c, 17);
  if (pat === 'speckle') speckle(ctx, W, H, pants.pattern, cmX, 1 / pxPerCmY, 17);
  if (pat === 'tiger') {
    // Bengals: a straight-sided panel down the outside of the leg, from below the waistband to the hem, filled
    // with claws that sweep down toward the front and run off its edges. o: outline
    const { c: col, o: line, w: pw = 11, from = 5 } = pants.pattern, h = pw / 2, ky = (Lcm - from - 1.2) / 331;
    const P = (x, y) => { const c = from + y * ky, v = 1 - c / Lcm; return [leg.X((x / 78 - 0.5) * pw, v), c * pxPerCmY]; };
    const claw = (runs) => {
      ctx.beginPath();
      for (const run of runs) {
        const q = []; for (let i = 0; i < run.length; i += 2) q.push([run[i], run[i + 1]]);
        for (let i = 0; i < q.length - 1; i++) {
          const [p0, p1, p2, p3] = [q[i - 1] || q[i], q[i], q[i + 1], q[i + 2] || q[i + 1]];
          for (let n = 0; n <= 8; n++) {
            const t = n / 8, t2 = t * t, t3 = t2 * t;
            const at = (k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3);
            ctx.lineTo(...P(at(0), at(1)));
          }
        }
      }
      ctx.closePath();
    };
    ctx.save();
    ctx.lineJoin = 'round';
    for (const runs of PANTS_CLAWS) {
      claw(runs); ctx.fillStyle = col; ctx.fill();
      if (line) { ctx.strokeStyle = line; ctx.lineWidth = 0.32 * pxPerCmY; ctx.stroke(); }
    }
    ctx.restore();
  } else if (pat === 'bolt') {
    // Chargers: a long, thin lightning bolt down the outside of the leg, from just under the waist
    // to above the knee: a slanted blunt top, zigzags, a long point. Outlines grow round it: i (inline, next to
    // the fill) then o (outer).
    const { c: fill, i: inline, o: outline, pts = BOLT, bw = 1.45 } = pants.pattern;
    const wCm = 12, ppc = 22, sw = wCm * ppc, shh = Math.round(Lcm * ppc);
    const shape = cpuCanvas(sw, shh), g = shape.getContext('2d');
    g.beginPath();
    for (const [x, v] of pts) g.lineTo((x * bw + wCm / 2) * ppc, (1 - v) * shh);
    g.closePath(); g.fill();
    // the points are the outer edge; each colour inside it is the shape shrunk, so the points stay long and sharp
    const sd = signedDistance(alphaOf(shape), sw, shh), strip = cpuCanvas(sw, shh), q = strip.getContext('2d');
    let r = 0;
    for (const [col, w] of [[outline, 0.42], [inline, 0.36], [fill, 0]]) {
      if (!col) continue;
      const m = maskCanvas(grow(sd, -r * ppc), sw, shh), t = m.getContext('2d');
      t.globalCompositeOperation = 'source-in'; t.fillStyle = col; t.fillRect(0, 0, sw, shh);
      q.drawImage(m, 0, 0); r += w;
    }
    ctx.imageSmoothingQuality = 'high';
    for (let y = 0; y < H; y += 2) {
      const v = 1 - (y + 1) / H, x0 = leg.X(-wCm / 2, v);
      ctx.drawImage(strip, 0, (y / H) * shh, sw, (2 / H) * shh, x0, y, leg.X(wCm / 2, v) - x0, 2.4);
    }
  }
  if (pat === 'feather') {
    // a column of feather chevrons down the side seam (Seahawks)
    const { c: col, w = 2.2, gap = 3, band } = pants.pattern;
    if (band) {
      // a solid band notched by feathers of the pants colour: 0.27 of the band is left as a margin either
      // side, each notch 2 cm tall with a V cut 60% deep into its top, one every 2.9 cm
      legPiece(ctx, { stripe: [[band, w]], start: 1, stop: 0 }, leg);
      ctx.fillStyle = col;
      for (let yCm = 3.6; yCm < Lcm; yCm += 2.9) {
        const hw = w * 0.23, P = (x, y) => [leg.X(x, 1 - y / Lcm), y * pxPerCmY];
        ctx.beginPath();
        ctx.moveTo(...P(-hw, yCm)); ctx.lineTo(...P(0, yCm + 1.2)); ctx.lineTo(...P(hw, yCm));
        ctx.lineTo(...P(hw, yCm + 1.1)); ctx.quadraticCurveTo(...P(hw * 0.9, yCm + 1.7), ...P(0, yCm + 2)); ctx.quadraticCurveTo(...P(-hw * 0.9, yCm + 1.7), ...P(-hw, yCm + 1.1));
        ctx.closePath(); ctx.fill();
      }
    } else
    for (let yCm = 3; yCm < Lcm - 1; yCm += gap) {
      const v = 1 - yCm / Lcm, y = yCm * pxPerCmY;
      const pxPerCmX = W / (circAt(R, v) * 100);
      const hw = (w / 2) * pxPerCmX, d = 1.3 * pxPerCmY, t = 0.7 * pxPerCmY;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(cx - hw, y); ctx.lineTo(cx, y + d); ctx.lineTo(cx + hw, y);
      ctx.lineTo(cx + hw, y + t); ctx.lineTo(cx, y + d + t); ctx.lineTo(cx - hw, y + t);
      ctx.closePath(); ctx.fill();
    }
  }
  if (pat !== 'tiger' && pat !== 'bolt' && pants.stripe && (pants.stripeCut || hasFx(pants.stripe))) {
    // slanted ends or patterned bands: the same stripe as a free-ended piece
    const [t0, t1] = pants.stripeTaper || [1, 1], a = pants.stripeStart ?? 1, z = pants.stripeStop ?? 0.02;
    legPiece(ctx, { stripe: pants.stripe, start: a, stop: z, taper: [t1 + (t0 - t1) * a, t1 + (t0 - t1) * z], cut: pants.stripeCut || [0, 0] }, leg);
  } else if (pat !== 'tiger' && pat !== 'bolt' && pants.stripe) {
    // stripes run from the waistband down to the hem, drawn row by row so the
    // width stays true while the leg narrows toward the knee. stripeTaper
    // [atWaist, atHem] scales the widths for stripes that flare down the leg.
    const stopV = pants.stripeStop ?? 0.02;
    const startV = pants.stripeStart ?? 1;         // e.g. 0.8: stripe begins below the hip
    const [t0, t1] = pants.stripeTaper || [1, 1];
    for (let y = 0; y < H; y += 3) {
      const v = 1 - y / H;
      if (v < stopV) break;
      if (v > startV) continue;
      const k = t1 + (t0 - t1) * v;
      stripeRow(k === 1 ? pants.stripe : pants.stripe.map(([c, w]) => [c, w * k]), y, 3, v);
    }
  }
  // a second stripe group with its own length and slanted lower end (Broncos), and any other free-ended pieces
  if (pants.band) legPiece(ctx, { start: 1, stop: 0.6, cut: [0, 1.2], ...pants.band }, leg);
  for (const q of pants.pieces || []) legPiece(ctx, q, leg);
  if (pants.flecks) {
    // columns of slim upright flecks beside the side seam (Seahawks Rivalries): n columns `gap` cm apart
    // running back from `at` cm, staggered, each fleck `len` cm of every `pitch`, leaning back a little
    const { c: fc, n = 5, at = -0.6, gap = 0.95, len = 2.3, pitch = 3.1, w: fw = 0.42 } = pants.flecks;
    const cols = [].concat(fc);
    for (let k = 0; k < n; k++) for (let y = 3.4 + (((k * 2) % 5) / 5) * pitch, j = 0; y < Lcm - 1.5; y += pitch, j++) {
      const L = len * (1 - k * 0.09), x = at - k * gap, lean = 0.28;
      const P = (dx, dy) => [leg.X(x + dx, 1 - (y + dy) / Lcm), (y + dy) * pxPerCmY];
      const g = ctx.createLinearGradient(...P(0, 0), ...P(0, L));
      cols.forEach((q, m) => g.addColorStop(cols.length > 1 ? m / (cols.length - 1) : 0, cols[(m + j + k) % cols.length]));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(...P(-lean, 0)); ctx.quadraticCurveTo(...P(fw, L / 2), ...P(lean, L)); ctx.quadraticCurveTo(...P(-fw, L / 2), ...P(-lean, 0));
      ctx.fill();
    }
  }
  if (pants.fade) {
    // colour fading in toward the side seams (e.g. Bills Cold Front)
    const pxPerCmX = W / (circAt(R, 0.5) * 100);
    const w = pants.fade.cm * pxPerCmX;
    for (const dir of [-1, 1]) {
      const g = ctx.createLinearGradient(cx, 0, cx + dir * w, 0);
      g.addColorStop(0, pants.fade.c); g.addColorStop(1, pants.fade.c + '00');
      ctx.fillStyle = g;
      ctx.fillRect(Math.min(cx, cx + dir * w), 0, w, H);
    }
  }
  if (pants.frost) {
    const cm = pants.frost.cm ?? 9;
    frost(ctx, W, H, pants.frost, cmX, 1 / pxPerCmY, (x, y) => 1.1 - Math.abs(x - cx) / (W / (circAt(R, 1 - y / H) * 100)) / cm, 15);
  }
  // waistband and knee hem
  ctx.fillStyle = shade(pants.base, -0.16);
  ctx.fillRect(0, 0, W, 3.2 * pxPerCmY);
  ctx.fillStyle = shade(pants.base, -0.1);
  ctx.fillRect(0, H - 1.2 * pxPerCmY, W, 1.2 * pxPerCmY);
  if (pants.kneeBand) {
    // a contrast elastic across the back of the knee hem: [colour, cm high, cm wide]
    const [col, kh = 2.4, kw = 15] = pants.kneeBand;
    const circ = circAt(R, 0.02) * 100, xb = W * 0.25, hw = ((kw / 2) * W) / circ;
    ctx.fillStyle = col; ctx.fillRect(xb - hw, H - kh * pxPerCmY, 2 * hw, kh * pxPerCmY);
  }
  grain(ctx, W, H, 0.025, 13);
  return c;
}

// ─── socks ─────────────────────────────────────────────────────────────

export function paintSocksTex(socks, meta) {
  const W = 512, H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const R = meta.regions.socks;
  const Lcm = R.length * 100;
  const pxPerCmY = H / Lcm;
  ctx.fillStyle = socks.base;
  ctx.fillRect(0, 0, W, H);
  if (socks.lower) {
    // e.g. Browns: striped top, white lower
    const [col, fromTopCm] = socks.lower;
    ctx.fillStyle = col;
    ctx.fillRect(0, fromTopCm * pxPerCmY, W, H);
  }
  // the top ~6 cm hide under the pants
  let y = (socks.stripesFrom ?? 9) * pxPerCmY;
  for (const [col, w] of socks.stripes || []) {
    const h = w * pxPerCmY;
    if (col) { ctx.fillStyle = col; ctx.fillRect(0, y, W, h); }
    y += h;
  }
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = '#000';
  for (let x = 0; x < W; x += 6) ctx.fillRect(x, 0, 2, H);
  ctx.restore();
  return c;
}

// ─── decal canvases ────────────────────────────────────────────────────

// Lettering as a stack of layer masks (outer outline, inner outline, face),
// like numeralLayers, so it can be built as twill or pressed film.
// Outline widths are fractions of the cap height.
//   tracking: extra space between letters (fraction of the font size)
//   arch: vertical arch, the rise of the middle letters as a fraction of the
//         cap height (letters stay upright, the baseline bends; < 0 sags)
//   scaleX: horizontal scale of the letters (condense / extend a font)
//   skew: shear for italics (x per y)
//   bg: a rounded patch behind the lettering (neck-tag labels); bgW / bgH: its least width / height (x cap height),
//       bgR: corner radius (fraction of its height), border: a line round it
//   shadow: { color, dx, dy } drop shadow, offsets as fractions of the cap height
//   fillPattern: painter for the letter faces (numeralPattern)
export function letteringLayers(text, colors, font, { o1 = 0.055, o2 = 0.045, tracking = 0.02, px = 256, skew = null, bg = null, bar = null, arch = 0, scaleX = 1,
  shadow = null, fillPattern = null, bgW = 0, bgH = 0, bgR = 0.18, border = null } = {}) {
  const f = NUMBER_FONTS[font] || NUMBER_FONTS.block;
  const [fill, c1, c2] = colors;
  const w1 = c1 ? o1 * px : 0, w2 = c2 ? o2 * px : 0;
  const k = skew ?? f.skew ?? 0;
  const sx = scaleX * (f.scaleX || 1);
  // size the font so the cap height of this text is `px`
  const probe = makeCanvas(8, 8).getContext('2d');
  probe.font = fontCss(font, 100);
  const m = probe.measureText(text);
  const capH = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || 72;
  const size = (100 * px) / capH;
  probe.font = fontCss(font, size);
  const track = (tracking + (f.tracking || 0)) * size;
  const chars = [...text];
  const adv = chars.map((ch) => probe.measureText(ch).width + track);
  const whole = probe.measureText(text).width + track * chars.length;
  const totalW = (arch ? adv.reduce((s, x) => s + x, 0) : whole) * sx;
  const rise = Math.abs(arch) * px;
  // a nameplate bar needs room round the letters
  const sh = shadow ? { dx: shadow.dx * px, dy: shadow.dy * px } : { dx: 0, dy: 0 };
  const pad = Math.ceil(Math.max(w1 + w2 + Math.max(Math.abs(sh.dx), Math.abs(sh.dy)) + px * 0.12 + Math.abs(k) * px * 0.5, bar ? px * 0.35 : 0, bgH ? (bgH * 1.25 - 1) * px / 2 : 0));
  const side = Math.max(0, Math.ceil((bgW * px - totalW - Math.abs(k) * px - pad * 1.2) / 2));
  const W = Math.ceil(totalW + Math.abs(k) * px + (pad + side) * 2), H = Math.ceil(px + rise + pad * 2);
  const asc = (m.actualBoundingBoxAscent / capH) * px;
  const baseY = pad + (arch > 0 ? rise : 0) + asc;

  const draw = (ctx, strokeW) => {
    ctx.save();
    ctx.font = fontCss(font, size);
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#000'; ctx.strokeStyle = '#000'; ctx.lineWidth = strokeW * 2;
    const put = (str, x, y) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sx, 1);
      if (k) ctx.transform(1, 0, k, 1, 0, 0);
      if (strokeW) ctx.strokeText(str, 0, 0);
      ctx.fillText(str, 0, 0);
      ctx.restore();
    };
    const x0 = pad + side + Math.max(0, k) * px;
    if (!arch) {
      ctx.textAlign = 'left';
      if ('letterSpacing' in ctx) ctx.letterSpacing = `${track}px`;
      put(text, x0, baseY);
    } else {
      ctx.textAlign = 'center';
      let x = 0;
      chars.forEach((ch, i) => {
        const cx = x + adv[i] / 2;
        const t = (cx / (totalW / sx)) * 2 - 1;          // -1 .. 1 across the plate
        put(ch, x0 + cx * sx, baseY - arch * px * (1 - t * t));
        x += adv[i];
      });
    }
    ctx.restore();
  };
  // the face is set in the font; outlines grow from it like stacked twill
  const faceC = cpuCanvas(W, H);
  draw(faceC.getContext('2d'), 0);
  const a0 = alphaOf(faceC);
  const sd = (w1 || w2 || fillPattern) ? signedDistance(a0, W, H) : null;
  const layers = [];
  if (bg) {
    const c = cpuCanvas(W, H);
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    const r = H * bgR;
    const box = (q, m) => { q.beginPath(); q.roundRect ? q.roundRect(pad * 0.4 + m, H * 0.1 + m, W - pad * 0.8 - 2 * m, H * 0.8 - 2 * m, r) : q.rect(pad * 0.4 + m, H * 0.1 + m, W - pad * 0.8 - 2 * m, H * 0.8 - 2 * m); };
    box(g, 0); g.fill();
    let face = null;
    if (border) {
      face = cpuCanvas(W, H);
      const q = face.getContext('2d');
      q.fillStyle = border; box(q, 0); q.fill();
      q.fillStyle = bg; box(q, H * 0.05); q.fill();
    }
    layers.push({ mask: c, color: bg, ...(face ? { face } : {}) });
  }
  if (bar) {
    // a separate nameplate strip sewn on behind the letters: thin, square-ish
    // corners, barely any shadow (it's the same cloth as the jersey)
    const c = cpuCanvas(W, H);
    const g = c.getContext('2d');
    g.fillStyle = '#000';
    // a snug strip: ~0.15 x the letter height above and below (about 8 mm), so it ends well above the
    // number, and ~0.3 x at the ends
    const x0 = Math.max(0, pad - px * 0.3), y0 = Math.max(0, pad - px * 0.15), r = px * 0.05;
    g.beginPath();
    g.roundRect ? g.roundRect(x0, y0, W - 2 * x0, H - 2 * y0, r) : g.rect(x0, y0, W - 2 * x0, H - 2 * y0);
    g.fill();
    // (thin relief and contact shadow, a fine thread a shade off the bar colour)
    layers.push({ mask: c, color: bar, thick: 0.1, halo: 0.12, stitch: 'straight', stitchW: 0.6, thread: shade(bar, luminance(bar) > 0.55 ? -0.07 : 0.1) });
  }
  const offset = (r) => { const o = new Float32Array(W * H); for (let i = 0; i < W * H; i++) o[i] = sd[i] - r; return o; };
  const outer = sd && (w1 || w2) ? grow(sd, w1 + w2) : a0;
  if (shadow) {
    const a = new Float32Array(W * H), dx = Math.round(sh.dx), dy = Math.round(sh.dy);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x1 = x - dx, y1 = y - dy;
      if (x1 >= 0 && y1 >= 0 && x1 < W && y1 < H) a[y * W + x] = outer[y1 * W + x1];
    }
    layers.push({ alpha: a, mask: maskCanvas(a, W, H), color: shadow.color });
  }
  if (w2) layers.push({ alpha: outer, sd: offset(w1 + w2), mask: maskCanvas(outer, W, H), color: c2 });
  if (w1) { const a = grow(sd, w1); layers.push({ alpha: a, sd: offset(w1), mask: maskCanvas(a, W, H), color: c1 }); }
  let face = null;
  if (fillPattern) {
    face = cpuCanvas(W, H);
    const g = face.getContext('2d');
    g.drawImage(faceC, 0, 0);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = fill; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    fillPattern(g, W, H, px, sd);
  }
  layers.push({ alpha: a0, sd: sd || undefined, mask: faceC, color: fill, ...(face ? { face } : {}) });
  // inkW: width of the letters with their outlines, without the padding (nameplate width cap)
  return { layers, W, H, aspect: W / H, inkHeight: px / H, px, inkW: W - 2 * (pad + side) + 2 * (w1 + w2) };
}

// Flattened lettering canvas (kept for callers that just want the picture).
export function letteringCanvas(text, colors, font, opts = {}) {
  const L = letteringLayers(text, colors, font, opts);
  const out = makeCanvas(L.W, L.H);
  const ctx = out.getContext('2d');
  for (const l of L.layers) {
    const t = makeCanvas(L.W, L.H);
    const g = t.getContext('2d');
    if (l.face) g.drawImage(l.face, 0, 0);
    else {
      g.drawImage(l.mask, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = l.color; g.fillRect(0, 0, L.W, L.H);
    }
    ctx.drawImage(t, 0, 0);
  }
  return { canvas: out, aspect: L.aspect, inkHeight: L.inkHeight, layers: L.layers, px: L.px };
}

export function eyeCanvas() {
  const W = 256, H = 128;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#efe9e2';
  ctx.fillRect(0, 0, W, H);
  // iris and pupil around the forward pole (top rows)
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.3);
  g.addColorStop(0, '#0b0806'); g.addColorStop(0.35, '#0b0806'); g.addColorStop(0.4, '#3b2415'); g.addColorStop(0.9, '#5a3a22'); g.addColorStop(1, '#2a1a10');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H * 0.3);
  return c;
}

// The Nike swoosh (24-unit artwork), pointing right; mirror for the other side.
const SWOOSH = 'M24 7.8L6.442 15.276c-1.456.616-2.679.925-3.668.925-1.12 0-1.933-.392-2.437-1.177-.317-.504-.41-1.143-.28-1.918.13-.775.476-1.6 1.036-2.478.467-.71 1.232-1.643 2.297-2.8a6.122 6.122 0 00-.784 1.848c-.28 1.195-.028 2.072.756 2.632.373.261.886.392 1.54.392.522 0 1.11-.084 1.764-.252L24 7.8z';
export function swooshCanvas(color, px = 256, { mirror = false } = {}) {
  // artwork spans x 0..24, y 7.8..16.2
  const s = (px * 2) / 26, pad = px * 0.04;
  const c = makeCanvas(px * 2 + pad * 2, Math.ceil(8.6 * s + pad * 2));
  const ctx = c.getContext('2d');
  ctx.translate(pad, pad - 7.7 * s);
  if (mirror) { ctx.translate(24 * s, 0); ctx.scale(-1, 1); }
  ctx.scale(s, s);
  ctx.fillStyle = color;
  if (typeof Path2D !== 'undefined') ctx.fill(new Path2D(SWOOSH));
  return c;
}

// A logo on a woven label (back-collar tags): { bg, border, pad: cloth round the mark (fraction of its height) }
export function tagCanvas(img, { bg, border = null, pad = 0.22 }, px = 200) {
  const m = px * pad, w = px * (img.width / img.height), c = makeCanvas(Math.round(w + 2.4 * m), Math.round(px + 2 * m)), ctx = c.getContext('2d');
  const box = (d) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(d, d, c.width - 2 * d, c.height - 2 * d, px * 0.08) : ctx.rect(d, d, c.width - 2 * d, c.height - 2 * d); ctx.fill(); };
  if (border) { ctx.fillStyle = border; box(0); }
  ctx.fillStyle = bg; box(border ? px * 0.05 : 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (c.width - w) / 2, m, w, px);
  return c;
}

// Jock tag: the woven satin label at the front hem of every Nike Vapor
// F.U.S.E. jersey: NFL shield, NFLPA mark, the "engineered to the exact
// specifications of championship players" line and the swoosh, light on black.
export function jockTagCanvas(shieldImg, { size = null, bg = '#121314', fg = '#D9DBDE', px = 128 } = {}) {
  const H = px, W = Math.round(px * 3.4);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const r = H * 0.1;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(1, 1, W - 2, H - 2, r) : ctx.rect(1, 1, W - 2, H - 2);
  ctx.fill();
  // woven border
  ctx.strokeStyle = fg; ctx.globalAlpha = 0.35; ctx.lineWidth = H * 0.03;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(H * 0.07, H * 0.07, W - H * 0.14, H - H * 0.14, r * 0.6) : ctx.rect(H * 0.07, H * 0.07, W - H * 0.14, H - H * 0.14);
  ctx.stroke();
  ctx.globalAlpha = 1;
  let x = H * 0.18;
  if (shieldImg) {
    const h = H * 0.66, w = h * (shieldImg.width / shieldImg.height);
    ctx.drawImage(shieldImg, x, (H - h) / 2, w, h);
    x += w + H * 0.14;
  }
  // NFLPA: a small shield outline with the letters
  ctx.strokeStyle = fg; ctx.lineWidth = H * 0.035; ctx.fillStyle = fg;
  const sw0 = H * 0.5, sh0 = H * 0.6, sy = (H - sh0) / 2;
  ctx.beginPath();
  ctx.moveTo(x, sy); ctx.lineTo(x + sw0, sy); ctx.lineTo(x + sw0, sy + sh0 * 0.6);
  ctx.quadraticCurveTo(x + sw0, sy + sh0 * 0.9, x + sw0 / 2, sy + sh0);
  ctx.quadraticCurveTo(x, sy + sh0 * 0.9, x, sy + sh0 * 0.6); ctx.closePath(); ctx.stroke();
  ctx.font = `700 ${Math.round(H * 0.13)}px "Saira Condensed", "Arial Narrow", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('NFLPA', x + sw0 / 2, sy + sh0 * 0.42);
  x += sw0 + H * 0.16;
  // the small print
  ctx.textAlign = 'left';
  ctx.font = `600 ${Math.round(H * 0.12)}px "Saira Condensed", "Arial Narrow", sans-serif`;
  const lines = size ? ['ENGINEERED TO THE', 'EXACT SPECIFICATIONS', `SIZE ${size}`] : ['ENGINEERED TO THE', 'EXACT SPECIFICATIONS', 'OF CHAMPIONSHIP PLAYERS'];
  lines.forEach((t, i) => ctx.fillText(t, x, H * (0.3 + i * 0.2)));
  // swoosh at the right
  const sw = swooshCanvas(fg, 64);
  const swW = H * 0.75;
  ctx.drawImage(sw, W - swW - H * 0.16, H * 0.5 - (swW * sw.height / sw.width) / 2, swW, swW * (sw.height / sw.width));
  // satin weave
  ctx.globalAlpha = 0.1; ctx.fillStyle = '#000';
  for (let y = 0; y < H; y += 2) ctx.fillRect(0, y, W, 1);
  ctx.globalAlpha = 1;
  return c;
}

// ─── knit collar band ─────────────────────────────────────────────────
// u runs around the neckline, v across the band (0 = rolled neck edge, 1 = outer edge).
export function paintCollar(jersey, meta) {
  const W = 1024, H = 64;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const wCm = (meta.collar?.width || 0.03) * 100;
  const bands = Array.isArray(jersey.collar) ? jersey.collar
    : [[jersey.collar || jersey.base, wCm]];
  // Bands are listed from the neck edge outward. On the collar mesh the canvas's top row is the
  // OUTER edge (tools/build_player.py), so distances from the neck are measured from the bottom.
  const v0 = 0.05, v1 = 0.92;
  const total = Math.max(wCm, bands.reduce((a, [, w]) => a + w, 0));
  const yAt = (cm) => H - (v0 + (cm / total) * (v1 - v0)) * H;
  // anything past the last band is jersey colour; the rolled neck edge continues the first band
  ctx.fillStyle = jersey.panels?.neck?.[0] || jersey.base;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = bands[0][0] || jersey.base;
  ctx.fillRect(0, yAt(0), W, H - yAt(0));
  let acc = 0;
  for (const [col, w] of bands) {
    ctx.fillStyle = col || jersey.base;
    ctx.fillRect(0, yAt(acc + w), W, yAt(acc) - yAt(acc + w) + 0.5);
    acc += w;
  }
  // a collar insert is sewn straight to the band, so no jersey colour shows between them
  if (jersey.collarInsert) {
    ctx.fillStyle = bands[bands.length - 1][0] || jersey.base;
    ctx.fillRect(0, 0, W, yAt(acc) + 0.5);
  }
  if (jersey.collarStop) {
    // the bands end short of the V (and of the centre back): { v: cm, back: cm, c, cut }, the gap filled with the
    // jersey colour or c; the cut leans `cut` cm across the band (default 0.8)
    const { v = 0, back = 0, c: fill = jersey.base, cut = 0.8 } = jersey.collarStop;
    const per = (meta.collar?.perimeter || 0.7455) * 100, vu = meta.collar?.v_point_u ?? 0.5, px = W / per;
    ctx.fillStyle = fill;
    for (const [u, d] of [[vu, v], [vu + 0.5, back], [vu - 0.5, back]]) {
      if (!d) continue;
      // bottom of the canvas = neck edge
      ctx.beginPath();
      ctx.moveTo(u * W - (d - cut / 2) * px, H); ctx.lineTo(u * W + (d - cut / 2) * px, H);
      ctx.lineTo(u * W + (d + cut / 2) * px, 0); ctx.lineTo(u * W - (d + cut / 2) * px, 0);
      ctx.fill();
    }
  }
  if (jersey.feathers) {
    // Ravens collar: the back half solid, breaking up at the front into slashes that root on the band's outer
    // edge and point down to the V: { c } or a colour
    const col = jersey.feathers.c || jersey.feathers, n = 5, pitch = 2.3, s0 = 5.4;
    const per = (meta.collar?.perimeter || 0.7081) * 100, vu = meta.collar?.v_point_u ?? 0.5;
    ctx.fillStyle = col;
    for (const side of [-1, 1]) {
      const P = (sCm, d) => [(vu + (side * sCm) / per) * W, yAt(d)], out = wCm + 0.2;
      for (let k = 0; k < n; k++) {
        const s = s0 + k * pitch, tip = 1.25 - k * 0.14, len = 3 + k * 0.45;
        ctx.beginPath();
        ctx.moveTo(...P(s, tip));
        ctx.quadraticCurveTo(...P(s + len * 0.5, tip + (out - tip) * 0.35), ...P(s + len, out));
        ctx.lineTo(...P(s + len + 1.95, out));
        ctx.quadraticCurveTo(...P(s + len * 0.8, tip + (out - tip) * 0.25), ...P(s, tip));
        ctx.fill();
      }
      const s = s0 + n * pitch;
      ctx.beginPath();
      ctx.moveTo(...P(s, 0.55)); ctx.quadraticCurveTo(...P(s + 2.6, 1.1), ...P(s + 5.2, out));
      ctx.lineTo(...P(per / 2 + 0.2, out)); ctx.lineTo((vu + (side * (per / 2 + 0.2)) / per) * W, H); ctx.lineTo((vu + (side * (s + 3)) / per) * W, H);
      ctx.quadraticCurveTo(...P(s + 1.5, 0.35), ...P(s, 0.55));
      ctx.fill();
    }
  }
  if (jersey.collarStars) {
    // small stars set into the front of the collar either side of the V (Patriots Nor'easter)
    const { c: col, n = 3 } = jersey.collarStars;
    const vu = meta.collar?.v_point_u ?? 0.5;
    ctx.fillStyle = col;
    for (const side of [-1, 1]) {
      for (let k = 0; k < n; k++) {
        const u = vu + side * (0.05 + k * 0.065);
        const x = u * W, y = H * 0.52, R = H * 0.3;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? R * 0.42 : R;
          i ? ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        ctx.fill();
      }
    }
  }
  if (jersey.collarFeathers) {
    // small feathers set into the front of the collar either side of the V, in
    // pairs that form chevrons pointing down to the V (Seahawks: 12 a side)
    const { c: col, n = 6 } = jersey.collarFeathers;
    const vu = meta.collar?.v_point_u ?? 0.5;
    const per = (meta.collar?.perimeter || 0.77) * 100;
    const pu = W / per, pv = H / wCm;                 // px per cm along / across the band
    ctx.fillStyle = col;
    for (const side of [-1, 1]) {
      for (let k = 0; k < n; k++) {
        const ax = (vu + side * (2.4 + k * 1.2) / per) * W, ay = H * 0.52;   // chevron point, nearest the V
        for (const s of [-1, 1]) {
          // one feather: a slim leaf from the point back and out toward the band edge
          const tx = ax + side * 1.05 * pu, ty = ay + s * 0.72 * pv;
          const mx = (ax + tx) / 2, my = (ay + ty) / 2;
          const dx = (tx - ax) / pu, dy = (ty - ay) / pv, l = Math.hypot(dx, dy);
          const nx = (-dy / l) * 0.21 * pu, ny = (dx / l) * 0.21 * pv;   // half-width 2 mm
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo(mx + nx, my + ny, tx, ty);
          ctx.quadraticCurveTo(mx - nx, my - ny, ax, ay);
          ctx.fill();
        }
      }
    }
  }
  // knit ribs
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#000';
  for (let x = 0; x < W; x += 4) ctx.fillRect(x, 0, 1.5, H);
  ctx.globalAlpha = 1;
  return c;
}
