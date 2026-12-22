// Flat sheets of the number sets, for comparing them with photos.
//
//   node tools/digits.mjs --style ravens,chiefs --out /tmp/digits.png            0-9 of each style, black on white
//   node tools/digits.mjs --style bengals --text 58 --colors 000,fb4f14 --o1 0.05   any text, with outlines
//   node tools/digits.mjs --style steelers --text 90 --ref back.jpg --box 410,260,330,300 --out cmp.png
//   node tools/digits.mjs --style steelers --text 90 --ref back.jpg --quad 410,262,742,258,746,561,408,566 --out cmp.png
//     Overlay: the photo's number, straightened, with the style's edge drawn over it in magenta, beside the photo alone
//     and the style alone. --box x,y,w,h: the figures' own bounding box in the photo, without outlines; --quad: its
//     corners top left, top right, bottom right, bottom left, for a jersey seen at an angle (the photo is squared up;
//     the box's true proportions are taken as the style's unless --aspect width/height says otherwise).
//     The style is drawn as tall as the box and centred on it, at its own width, so a wrong width or stem shows.
//   --set '{"W":0.5,"tv":0.2}'  try changes to the style without editing numerals.js; --glyphs file.json: { "0": "M...", ... }
//     path data (1 unit = digit height, origin bottom left, y up, even-odd holes), merged into the style's glyphs
//   --plate billsPlate,... in place of --style: a nameplate letter set (letters.js), A-Z or --text NAME; --track / --maxw as in plateLayers
//   --px 400  digit height; --url http://localhost:5173/  use a running Vite (otherwise one is started). In a worktree
//             under .claude/ Vite doesn't watch files: restart it after editing, or leave --url out.
//
// Needs Playwright, like tools/shoot.mjs.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return acc;
}, []));
let chromium;
for (const base of [process.cwd(), '/opt/node-tools']) {
  try { ({ chromium } = createRequire(path.join(base, 'package.json'))('playwright')); break; } catch { /* next */ }
}
if (!chromium) throw new Error('playwright not found');

let url = args.url, server = null;
if (!url) {
  const port = 20000 + Math.floor(Math.random() * 40000);
  server = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true });
  url = `http://localhost:${port}/`;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(url)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 200)); }
}
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(String(e)));
  // any page of the same origin will do: only the modules are used
  await page.goto(new URL('src/three/sdf.js', url).href);
  const ref = args.ref ? `data:image;base64,${fs.readFileSync(args.ref).toString('base64')}` : null;
  const glyphs = args.glyphs ? JSON.parse(fs.readFileSync(args.glyphs, 'utf8')) : null;
  const png = await page.evaluate(async ({ a, ref, glyphs, base }) => {
    const { plateLayers, LETTER_STYLES } = await import(new URL('src/three/letters.js', base).href);
    const { numeralLayers, NUMERAL_STYLES } = await import(new URL('src/three/numerals.js', base).href);
    const px = Number(a.px || 400);
    const canvas = (w, h, bg = '#fff') => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, w, h); return [c, g]; };
    const colors = String(a.colors || '000').split(',').map((c) => '#' + c.replace('#', ''));
    const rows = [];
    const SETS = a.plate ? LETTER_STYLES : NUMERAL_STYLES;
    for (const key of String(a.plate || a.style || 'block').split(',')) {
      if (!SETS[key]) throw new Error('no style ' + key);
      let tmp = key;
      if (a.set || glyphs) {
        tmp = '__try'; const s = SETS[key];
        SETS[tmp] = { ...s, ...(a.set ? JSON.parse(a.set) : {}), glyphs: { ...s.glyphs, ...glyphs } };
      }
      const num = (n) => (a[n] == null ? undefined : Number(a[n]));
      const L = a.plate ? plateLayers(a.text ? String(a.text) : "ABCDEFGHIJKLMNOPQRSTUVWXYZ-.'", colors, tmp, { px, o1: num('o1'), o2: num('o2'), tracking: num('track'), maxW: num('maxw') })
        : numeralLayers(a.text ? String(a.text) : '0123456789', colors, tmp, { px, o1: num('o1'), o2: num('o2') });
      const [c, g] = canvas(L.W, L.H);
      for (const l of L.layers) {
        const [t, q] = canvas(L.W, L.H); q.clearRect(0, 0, L.W, L.H);
        q.drawImage(l.mask, 0, 0); q.globalCompositeOperation = 'source-in'; q.fillStyle = l.color; q.fillRect(0, 0, L.W, L.H);
        g.drawImage(t, 0, 0);
      }
      if (ref) {
        const img = new Image(); img.src = ref; await img.decode();
        const face = L.layers[L.layers.length - 1], y0 = (L.H - px) / 2;
        // ink extent of the face
        let x0 = L.W, x1 = 0;
        for (let i = 0; i < L.W * L.H; i++) if (face.alpha[i] > 0.5) { const x = i % L.W; if (x < x0) x0 = x; if (x > x1) x1 = x; }
        let q;
        if (a.quad) q = a.quad.split(',').map(Number);
        else { const [x, y, w, h] = a.box.split(',').map(Number); q = [x, y, x + w, y, x + w, y + h, x, y + h]; }
        const asp = a.aspect ? Number(a.aspect) : a.quad ? (x1 + 1 - x0) / px : (q[2] - q[0]) / (q[5] - q[1]);
        const bw = asp * px, bx = (x0 + x1 + 1) / 2 - bw / 2;
        // homography from the unit square to the quad
        const [ax, ay, bx1, by1, cx, cy, dx, dy] = q;
        const X1 = bx1 - cx, X2 = dx - cx, X3 = ax - bx1 + cx - dx, Y1 = by1 - cy, Y2 = dy - cy, Y3 = ay - by1 + cy - dy;
        const D = X1 * Y2 - X2 * Y1, G = (X3 * Y2 - X2 * Y3) / D, HH = (X1 * Y3 - X3 * Y1) / D;
        const A = bx1 - ax + G * bx1, B = dx - ax + HH * dx, E = by1 - ay + G * by1, F = dy - ay + HH * dy;
        const [ic, ig] = canvas(img.width, img.height); ig.drawImage(img, 0, 0);
        const src = ig.getImageData(0, 0, img.width, img.height).data;
        const [pc, pg] = canvas(L.W, L.H), out = pg.createImageData(L.W, L.H);
        for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
          const u = (x - bx) / bw, v = (y - y0) / px, w = G * u + HH * v + 1;
          const sx = (A * u + B * v + ax) / w - 0.5, sy = (E * u + F * v + ay) / w - 0.5;
          const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy, o = (y * L.W + x) * 4;
          out.data[o + 3] = 255;
          if (ix < 0 || iy < 0 || ix + 1 >= img.width || iy + 1 >= img.height) continue;
          for (let k = 0; k < 3; k++) {
            const p = (iy * img.width + ix) * 4 + k, r = p + img.width * 4;
            out.data[o + k] = (src[p] * (1 - fx) + src[p + 4] * fx) * (1 - fy) + (src[r] * (1 - fx) + src[r + 4] * fx) * fy;
          }
        }
        pg.putImageData(out, 0, 0);
        const [m, mg] = canvas(L.W * 3 + 20, L.H);
        mg.drawImage(pc, 0, 0); mg.drawImage(pc, L.W + 10, 0); mg.drawImage(c, 2 * L.W + 20, 0);
        const od = mg.getImageData(0, 0, L.W, L.H);
        for (let i = 0; i < L.W * L.H; i++) { const s = Math.abs(face.sd[i]); if (s < 1.6) { od.data[i * 4] = 255; od.data[i * 4 + 1] = 0; od.data[i * 4 + 2] = 255; } }
        mg.putImageData(od, 0, 0);
        rows.push([key, m]);
      } else rows.push([key, c]);
    }
    const W = Math.max(...rows.map((r) => r[1].width)), H = rows.reduce((s, r) => s + r[1].height + 22, 0);
    const [o, g] = canvas(W, H, '#ddd');
    let y = 0;
    for (const [k, c] of rows) { g.fillStyle = '#000'; g.font = '16px sans-serif'; g.fillText(k, 6, y + 17); g.drawImage(c, 0, y + 22); y += c.height + 22; }
    return o.toDataURL('image/png');
  }, { a: args, ref, glyphs, base: url });
  const out = args.out || 'digits.png';
  fs.writeFileSync(out, Buffer.from(png.split(',')[1], 'base64'));
  console.log(out);
} finally {
  await browser.close();
  if (server) try { process.kill(-server.pid); } catch { /* gone */ }
}
