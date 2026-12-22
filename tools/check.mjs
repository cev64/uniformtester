// Checks the uniform data: every look refers to existing pieces, every logo key has a file.
//   node tools/check.mjs
import fs from 'node:fs';

const root = new URL('..', import.meta.url);
const { TEAMS } = await import(new URL('src/data/teams.js', root));
const SLOTS = { h: 'helmets', j: 'jerseys', p: 'pants', s: 'socks' };
const problems = [];

for (const t of TEAMS) {
  for (const l of t.looks) {
    for (const [k, list] of Object.entries(SLOTS)) {
      if (!t[list].some((x) => x.id === l[k])) problems.push(`${t.id} "${l.name}": no ${list} "${l[k]}"`);
    }
  }
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string' && (k === 'img' || k === 'left' || /Logo$/.test(k))) {
        const file = v.split('@')[0];
        if (!fs.existsSync(new URL(`public/logos/${file}.png`, root))) problems.push(`${t.id}: no logo file for ${k} "${v}"`);
      } else walk(v);
    }
  };
  walk(t);
}

for (const p of problems) console.log(p);
console.log(`${TEAMS.length} teams, ${TEAMS.reduce((n, t) => n + t.looks.length, 0)} looks, ${problems.length} problems`);
process.exitCode = problems.length ? 1 : 0;
