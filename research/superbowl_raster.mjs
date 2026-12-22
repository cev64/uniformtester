// Rasterizes the Super Bowl SVGs in a browser (transparent, long side 1400 px): see superbowl_logos.py.
//   node research/superbowl_raster.mjs <cache folder>
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const C = path.resolve(process.argv[2] || 'research/logos_src/superbowl');
let pw;
for (const base of [process.cwd(), '/opt/node-tools']) {
  try { pw ??= createRequire(path.join(base, 'package.json'))('playwright'); } catch { /* next */ }
}
fs.mkdirSync(path.join(C, 'big'), { recursive: true });
const info = JSON.parse(fs.readFileSync(path.join(C, 'info.json'))), files = JSON.parse(fs.readFileSync(path.join(C, 'files.json')));
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1500 } });
for (const f of fs.readdirSync(path.join(C, 'src'))) {
  const id = f.split('.')[0], ext = f.slice(id.length + 1), out = path.join(C, 'big', `${id}.png`);
  if (!['svg', 'png'].includes(ext) || fs.existsSync(out)) continue;
  if (ext === 'png') { fs.copyFileSync(path.join(C, 'src', f), out); continue; }
  const [w, h] = info[files[id]].size, k = 1400 / Math.max(w, h), W = Math.round(w * k), H = Math.round(h * k);
  fs.writeFileSync(path.join(C, 'page.html'), `<body style="margin:0;background:transparent"><img src="src/${f}" style="display:block;width:${W}px;height:${H}px">`);
  await page.goto(`file://${C}/page.html`);
  await page.waitForFunction(() => document.images[0].complete);
  if (!await page.evaluate(() => document.images[0].naturalWidth)) { console.log(`${f} is not a picture (an error page?): fetch it again`); continue; }
  await page.screenshot({ path: out, omitBackground: true, clip: { x: 0, y: 0, width: W, height: H } });
}
await browser.close();
