// Renders the interface's thumbnails (every look, helmet, jersey, pants and socks) into one
// sprite sheet per team: public/thumbs/<TEAM>.webp plus public/thumbs/index.json.
//
//   node tools/thumbs.mjs                 all 32 teams (about 5 minutes on software GL)
//   node tools/thumbs.mjs --team BUF,LV   only these; the rest of the index is kept
//   node tools/thumbs.mjs --url http://localhost:5173/   use a Vite that is already running
//
// Run it after changing uniform data, the models or the painters. It is optional: the site shoots
// any thumbnail whose data no longer matches its sheet itself, but that costs the visitor time,
// and it cannot tell when only the 3D models or painters have changed.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith('--') ? [a.slice(2), all[i + 1]] : null)).filter(Boolean));
const OUT = args.out || 'public/thumbs';
const COLS = 6;

let playwright;
for (const base of [process.cwd(), '/opt/node-tools']) {
  try { playwright ??= createRequire(path.join(base, 'package.json'))('playwright'); } catch { /* next */ }
}
if (!playwright) throw new Error('playwright not found (npm i -D playwright, or use /opt/node-tools)');

let server = null;
let url = args.url;
if (!url) {
  const port = 20000 + Math.floor(Math.random() * 30000);
  url = `http://localhost:${port}/`;
  server = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url)).ok) break; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 200));
  }
}

const browser = await playwright.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  fs.mkdirSync(OUT, { recursive: true });
  const indexFile = path.join(OUT, 'index.json');
  const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : {};
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(String(e)));
  // A bare page on the same origin with the site's fonts: only the booth runs, not the stage
  const fonts = [...(await (await fetch(url)).text()).matchAll(/<link rel="stylesheet" href="https:\/\/fonts[^>]*>/g)].map((m) => m[0]).join('');
  await page.route('**/thumbs-booth.html', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html>${fonts}` }));
  await page.route('**/public/thumbs/**', (r) => r.fulfill({ status: 404 }));
  await page.goto(`${url}thumbs-booth.html`, { waitUntil: 'load' });
  await page.evaluate(async () => { await (await import('/src/three/fonts.js')).fontsReady(); });
  const ids = args.team ? args.team.split(',') : await page.evaluate(async () => (await import('/src/data/teams.js')).TEAMS.map((t) => t.id));
  let bytes = 0;
  for (const id of ids) {
    const { data, entries } = await page.evaluate(async ([id, COLS]) => {
      const { TEAM_BY_ID } = await import('/src/data/teams.js');
      const { shootTeam } = await import('/src/ui/thumbs.js');
      const shots = await shootTeam(TEAM_BY_ID[id]);
      // looks on the first rows (taller cells), pieces below
      const cell = { w: Math.max(...shots.map((s) => s.w)) };
      const entries = {};
      let x = 0, y = 0, rowH = 0, col = 0;
      const place = [];
      for (const s of shots) {
        if (col === COLS || (rowH && s.h !== rowH)) { y += rowH; x = 0; col = 0; rowH = 0; }
        place.push([s, x, y]);
        entries[s.id] = [x, y, s.w, s.h, s.print];
        x += cell.w; col++; rowH = Math.max(rowH, s.h);
      }
      const c = document.createElement('canvas');
      c.width = cell.w * COLS; c.height = y + rowH;
      const ctx = c.getContext('2d');
      for (const [s, px, py] of place) ctx.drawImage(s.src, px, py);
      return { data: c.toDataURL('image/webp', 0.86), entries };
    }, [id, COLS]);
    const buf = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
    fs.writeFileSync(path.join(OUT, `${id}.webp`), buf);
    index[id] = entries;
    bytes += buf.length;
    console.log(`${id}  ${Object.keys(entries).length} thumbnails, ${(buf.length / 1024).toFixed(0)} KB`);
    // written per team, so an interrupted run keeps what it has
    fs.writeFileSync(indexFile, `${JSON.stringify(index)}\n`);
  }
  console.log(`${(bytes / 1024 / 1024).toFixed(1)} MB in ${OUT}`);
} finally {
  await browser.close();
  if (server) try { process.kill(-server.pid); } catch { /* gone */ }
}
