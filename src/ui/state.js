// Application state: what is on screen, saved between visits and shareable as a link.
import { TEAMS, TEAM_BY_ID } from '../data/teams.js';
import { lookStatus, findLook } from '../data/status.js';
import { SUPER_BOWLS, SUPER_BOWL_BY_ID } from '../data/superbowls.js';
import { PATCH_BY_ID } from '../data/patches.js';
import { patchClash } from '../three/patch.js';

const STORE = 'uniform-lab:v2';
const STORE_V1 = 'uniform-lab:v1';

export const SLOTS = [
  { key: 'look', list: 'looks', label: 'Uniform', word: 'uniform' },
  { key: 'h', list: 'helmets', label: 'Helmet', word: 'helmet' },
  { key: 'j', list: 'jerseys', label: 'Jersey', word: 'jersey' },
  { key: 'p', list: 'pants', label: 'Pants', word: 'pants' },
  { key: 's', list: 'socks', label: 'Socks', word: 'socks' },
  { key: 'sb', list: null, label: 'Patch', word: 'patch' },
  { key: 'player', list: null, label: 'Player', word: 'player' },
];
export const SLOT = Object.fromEntries(SLOTS.map((s) => [s.key, s]));

export const GLOVES = [['jersey', 'Match jersey'], ['white', 'White'], ['black', 'Black']];
export const CLEATS = [['auto', 'Match socks'], ['white', 'White'], ['black', 'Black'], ['team', 'Team']];
export const CHEST = [['right', 'Right chest'], ['left', 'Left chest']];     // the player's own right and left, as seen from the front
const SKINS = 4;

export const pieceOf = (team, key, id) => team[SLOT[key].list].find((x) => x.id === id);
export const selOf = (l) => ({ h: l.h, j: l.j, p: l.p, s: l.s });
export const sameSel = (a, b) => a.h === b.h && a.j === b.j && a.p === b.p && a.s === b.s;

// A team's standard home or road look
export function lookFor(team, prefer) {
  const re = prefer === 'road' ? /^road/i : /^home/i;
  return selOf(team.looks.find((x) => re.test(x.name) && lookStatus(x) === 'worn') || team.looks[0]);
}

// The patch: { on, id, side, game }. `id` is a Super Bowl's, or 'TG' for the Thanksgiving patch; `game` is the Super
// Bowl picked last, to come back to. Until a side is picked (null) it goes where the jersey has room.
const cleanPatch = (p) => {
  const id = PATCH_BY_ID[p?.id] ? p.id : SUPER_BOWLS[0].id;
  return {
    on: Boolean(p?.on && PATCH_BY_ID[p.id]),
    id,
    side: p?.side === 'left' || p?.side === 'right' ? p.side : null,
    game: [id, p?.game].find((x) => SUPER_BOWL_BY_ID[x]) || SUPER_BOWLS[0].id,
  };
};
export function patchSide(team, side) {
  const { patch } = side.player;
  if (patch.side) return patch.side;
  const taken = patchClash(pieceOf(team, 'j', side.sel.j));
  return taken.left && !taken.right ? 'right' : 'left';
}
// the player as the stage wants him
export const wearing = (team, side) => {
  const { patch, ...p } = side.player;
  return { ...p, patch: patch.on ? { id: patch.id, side: patchSide(team, side) } : null };
};

const cleanNumber = (n) => String(n ?? '').replace(/\D/g, '').slice(0, 2);
const cleanName = (n) => String(n ?? '').replace(/[^\p{L}\p{N} .'’-]/gu, '').slice(0, 14);
export const clean = { number: cleanNumber, name: cleanName };

function cleanPlayer(p = {}) {
  const one = (v, opts, d) => (opts.some(([x]) => x === v) ? v : d);
  return {
    number: cleanNumber(p.number),
    name: cleanName(p.name),
    skin: Number.isInteger(p.skin) && p.skin >= 0 && p.skin < SKINS ? p.skin : 0,
    gloves: one(p.gloves, GLOVES, 'jersey'),
    cleats: one(p.cleats, CLEATS, 'auto'),
    patch: cleanPatch(p.patch),
  };
}

// Teams and pieces come and go between data updates: anything unknown falls back to the default look.
function cleanSide(x, prefer) {
  const team = TEAM_BY_ID[x?.team];
  if (!team) return null;
  const s = x.sel || {};
  const ok = ['h', 'j', 'p', 's'].every((k) => pieceOf(team, k, s[k]));
  return { team: team.id, sel: ok ? selOf(s) : lookFor(team, prefer), player: cleanPlayer(x.player) };
}

const newSide = (id, prefer, number, skin) =>
  ({ team: id, sel: lookFor(TEAM_BY_ID[id], prefer), player: cleanPlayer({ number, skin }) });

function initial(wide) {
  const pick = () => TEAMS[Math.floor(Math.random() * TEAMS.length)].id;
  const a = pick();
  let b = pick();
  while (b === a) b = pick();
  // The away team wears its road set in a matchup; on a phone the app opens on one team at home
  return {
    mode: wide ? 'matchup' : 'single', active: wide ? 1 : 0, slot: 'look', view: 'three', spin: false,
    sides: [newSide(a, wide ? 'road' : 'home', '12', 0), newSide(b, 'home', '8', 1)],
  };
}

function restore(s, wide) {
  const sides = [cleanSide(s?.sides?.[0], 'road'), cleanSide(s?.sides?.[1], 'home')];
  if (!sides[0] || !sides[1]) return null;
  const mode = s.mode === 'matchup' ? 'matchup' : 'single';
  return {
    ...initial(wide), mode, sides,
    active: mode === 'matchup' && s.active === 1 ? 1 : 0,
    slot: SLOT[s.slot] ? s.slot : 'look',
    spin: Boolean(s.spin),
  };
}

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };

export function loadState(wide) {
  const linked = decode(location.hash);
  // a shared link is a starting point, not a mode: drop it so a reload keeps later changes
  if (linked) history.replaceState(null, '', location.pathname + location.search);
  return restore(linked, wide) || restore(read(STORE), wide) || restore(read(STORE_V1), wide) || initial(wide);
}

export function saveState(s) {
  const { mode, active, slot, spin, sides } = s;
  try { localStorage.setItem(STORE, JSON.stringify({ mode, active, slot, spin, sides })); } catch { /* storage unavailable */ }
}

// ─── links ────────────────────────────────────────────────────────────
// #matchup/BUF:white.white.royal.white:12:ALLEN:0:jersey:auto/KC:…
// with a patch on, `:LX.left` follows (`:LX` when no side was picked), or `:TG.left` for the Thanksgiving patch

export function encode(s) {
  const side = ({ team, sel, player: p }) =>
    [team, [sel.h, sel.j, sel.p, sel.s].map(encodeURIComponent).join('.'), p.number, encodeURIComponent(p.name), p.skin, p.gloves, p.cleats, p.patch.on && [p.patch.id, p.patch.side].filter(Boolean).join('.')].filter((x) => x !== false).join(':');
  const sides = s.mode === 'matchup' ? s.sides : [s.sides[0]];
  return `#${s.mode === 'matchup' ? 'matchup' : 'team'}/${sides.map(side).join('/')}`;
}

export function decode(hash) {
  const m = /^#(matchup|team)\/(.+)$/.exec(hash || '');
  if (!m) return null;
  try {
    const sides = m[2].split('/').map((part) => {
      const [team, sel = '', number, name = '', skin, gloves, cleats, sb = ''] = part.split(':');
      const [id, chest] = sb.split('.');
      const [h, j, p, s] = sel.split('.').map(decodeURIComponent);
      return { team, sel: { h, j, p, s }, player: { number, name: decodeURIComponent(name), skin: Number(skin), gloves, cleats, patch: { on: Boolean(id), id, side: chest } } };
    });
    // a single-team link still needs an opponent waiting in the other slot
    if (sides.length < 2) sides.push({ team: TEAMS.find((t) => t.id !== sides[0].team).id, sel: {}, player: { number: '8', skin: 1 } });
    return { mode: m[1] === 'matchup' ? 'matchup' : 'single', sides };
  } catch { return null; }
}

export { findLook };
