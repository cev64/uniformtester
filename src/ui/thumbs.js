// Thumbnails of looks and pieces, shot from the 3D player.
//
// `node tools/thumbs.mjs` renders them ahead of time into one sprite sheet per
// team (public/thumbs). A sheet entry carries a fingerprint of the uniform data
// it was shot from; when that no longer matches, or there is no sheet, the
// photo booth renders the piece here instead, in idle moments, and keeps it
// for the rest of the visit.
import { asset, isEmbedded } from '../assets.js';
import { pieceOf } from './state.js';

const PLAYER = { number: '12', name: '', skin: 0, gloves: 'jersey', cleats: 'auto' };
const KINDS = ['h', 'j', 'p', 's'];

const shots = new Map();     // 'BUF/h/white' → { src, x, y, w, h }
const waiting = new Map();   // same key → Set of canvases to paint when it is ready
let wanted = [];             // [{ key, team, kind, item }] most urgent first
let busy = false;
let holdUntil = 0;
let boothPromise = null;
let gate = async () => {};

function hash(s) {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619);
  return (x >>> 0).toString(36);
}

export function fingerprint(team, kind, item) {
  const piece = (k, it) => JSON.stringify([it, k === 'j' ? team.font : 0]);
  return hash(kind === 'look' ? KINDS.map((k) => piece(k, pieceOf(team, k, item[k]))).join() : piece(kind, item));
}

export const itemId = (kind, item) => (kind === 'look' ? item.name : item.id);
const keyOf = (team, kind, item) => `${team.id}/${kind}/${itemId(kind, item)}`;

// ─── sprite sheets ────────────────────────────────────────────────────

let indexPromise = null;
const sheets = new Map();
function loadIndex() {
  indexPromise ??= isEmbedded ? Promise.resolve({})
    : fetch(asset('public/thumbs/index.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return indexPromise;
}

function loadSheet(team) {
  if (!sheets.has(team.id)) {
    sheets.set(team.id, loadIndex().then((index) => new Promise((resolve) => {
      const entries = index[team.id];
      if (!entries) return resolve();
      const src = new Image();
      src.onload = () => {
        for (const kind of ['look', ...KINDS]) {
          for (const item of listOf(team, kind)) {
            const e = entries[`${kind}/${itemId(kind, item)}`];
            if (e && e[4] === fingerprint(team, kind, item)) deliver(keyOf(team, kind, item), { src, x: e[0], y: e[1], w: e[2], h: e[3] });
          }
        }
        resolve();
      };
      src.onerror = () => resolve();
      src.src = asset(`public/thumbs/${team.id}.webp`);
    })));
  }
  return sheets.get(team.id);
}

const listOf = (team, kind) => ({ look: team.looks, h: team.helmets, j: team.jerseys, p: team.pants, s: team.socks }[kind]);

// ─── painting ─────────────────────────────────────────────────────────

function paint(canvas, { src, x, y, w, h }) {
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(src, x, y, w, h, 0, 0, w, h);
  canvas.classList.add('in');
}

function deliver(key, shot) {
  if (shots.has(key)) return;
  shots.set(key, shot);
  for (const c of waiting.get(key) || []) paint(c, shot);
  waiting.delete(key);
}

// Fill `canvas` with a thumbnail now, or as soon as it exists
export function thumb(canvas, team, kind, item) {
  const key = keyOf(team, kind, item);
  if (shots.has(key)) return paint(canvas, shots.get(key));
  if (!waiting.has(key)) waiting.set(key, new Set());
  waiting.get(key).add(canvas);
}

// Say what is on screen: everything for this team, the open slot first
export function want(team, kind) {
  const order = [kind, 'look', ...KINDS].filter((k, i, a) => k !== 'player' && k !== 'sb' && a.indexOf(k) === i);
  wanted = order.flatMap((k) => listOf(team, k).map((item) => ({ key: keyOf(team, k, item), team, kind: k, item })));
  for (const key of waiting.keys()) if (!wanted.some((w) => w.key === key)) waiting.delete(key);
  loadSheet(team).then(pump);
}

// Booth work takes a slice of the main thread: wait until the 3D stage is up
// and the person has paused.
export function setGate(fn) { gate = fn; }
export function hold(ms = 500) { holdUntil = performance.now() + ms; }

const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(r, { timeout: 1500 }) : setTimeout(r, 60)));

async function pump() {
  if (busy) return;
  busy = true;
  try {
    for (;;) {
      const next = wanted.find((w) => !shots.has(w.key));
      if (!next) break;
      await gate();
      const wait = holdUntil - performance.now();
      if (wait > 0) { await new Promise((r) => setTimeout(r, wait)); continue; }
      await idle();
      await shootFor(next);
    }
  } catch (err) {
    console.warn('Thumbnails unavailable:', err);
  } finally { busy = false; }
}

const missing = (team, kind, item) => item && !shots.has(keyOf(team, kind, item));

// One dressing serves several thumbnails: the wanted item plus the next
// missing piece of every other kind.
async function shootFor({ team, kind, item }) {
  boothPromise ??= import('./booth.js').then(({ Booth }) => new Booth());
  const booth = await boothPromise;
  const sel = kind === 'look' ? { h: item.h, j: item.j, p: item.p, s: item.s } : {};
  if (kind !== 'look') {
    for (const k of KINDS) {
      const list = listOf(team, k);
      sel[k] = (k === kind ? item : list.find((x) => missing(team, k, x)) || list[0]).id;
    }
  }
  await booth.dress(team, sel, PLAYER);
  const look = kind === 'look' ? item : team.looks.find((l) => KINDS.every((k) => l[k] === sel[k]));
  const jobs = [['look', look], ...KINDS.map((k) => [k, pieceOf(team, k, sel[k])])];
  for (const [k, it] of jobs) {
    if (!missing(team, k, it)) continue;
    const c = booth.shoot(k);
    deliver(keyOf(team, k, it), { src: c, x: 0, y: 0, w: c.width, h: c.height });
  }
}

// For tools/thumbs.mjs: every thumbnail of a team, shot fresh
export async function shootTeam(team) {
  for (const kind of ['look', ...KINDS]) {
    for (const item of listOf(team, kind)) if (missing(team, kind, item)) await shootFor({ team, kind, item });
  }
  return ['look', ...KINDS].flatMap((kind) => listOf(team, kind).map((item) => ({
    id: `${kind}/${itemId(kind, item)}`, print: fingerprint(team, kind, item), ...shots.get(keyOf(team, kind, item)),
  })));
}
