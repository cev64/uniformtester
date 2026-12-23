import { TEAMS, TEAM_BY_ID } from './data/teams.js';
import { PATCHES, PATCH_BY_ID } from './data/patches.js';
import { SUPER_BOWL_BY_ID } from './data/superbowls.js';
import { comboStatus, findLook } from './data/status.js';
import { Stage } from './three/stage.js';
import { fontsReady } from './three/fonts.js';
import { $, h, icon, setText } from './ui/dom.js';
import { applyPalette } from './ui/color.js';
import { SLOTS, SLOT, loadState, saveState, encode, decode, lookFor, selOf, wearing, patchSide } from './ui/state.js';
import { createSide, nameWidth } from './ui/side.js';
import { createDock, VIEW_LIST } from './ui/dock.js';
import { createPicker } from './ui/picker.js';
import { createAbout } from './ui/about.js';
import { bindControls } from './ui/controls.js';
import { teamLogo } from './ui/logo.js';
import { saveImage, shareLink } from './ui/share.js';
import { SLOT_VIEW, viewFor } from './ui/views.js';
import { setGate, hold } from './ui/thumbs.js';

const debug = new URLSearchParams(location.search).has('debug');
// Three layouts: wide (a column per team, options along the bottom), and for phones and tablets
// sheet (upright: options in a tray at the bottom) and panel (on its side: options in a panel on the right)
const compact = matchMedia('(max-width: 959px), (max-height: 499px), (max-width: 1366px) and (pointer: coarse)');
const lying = matchMedia('(orientation: landscape) and (min-width: 560px)');
const setLayout = () => {
  document.body.dataset.layout = !compact.matches ? 'wide' : lying.matches ? 'panel' : 'sheet';
  document.body.classList.toggle('compact', compact.matches);
};
setLayout();
const state = loadState(!compact.matches);
const stages = [null, null];
const teamOf = (i) => TEAM_BY_ID[state.sides[i].team];
const app = $('#app');

// ─── 3D ───────────────────────────────────────────────────────────────

function ensureStage(i) {
  if (stages[i]) return stages[i];
  const slot = $(`#stage-${i}`);
  try {
    const st = new Stage(slot);
    stages[i] = st;
    if (debug) { window[`__stage${i}`] = st; window.__teams = TEAM_BY_ID; }
    st.onInteract = () => { if (state.view) { state.view = null; dock.update(state, teamOf(state.active)); } };
    st.setAutoRotate(state.spin);
    reframe();
    applyView(i, true);
    whenDressed(st).then(() => slot.parentElement.classList.add('ready'));
    return st;
  } catch (err) {
    console.error(err);
    document.body.classList.add('no-webgl');
    $('#webgl-error').hidden = false;
    return null;
  }
}

async function whenDressed(st) {
  await Promise.all([st.player.ready, st.player.helmet.ready]);
  await st.dressed;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
}

const dirty = new Set();
let dressing = 0;
// Dressing the player takes real work, so a burst of changes is drawn once
function dress(i, delay = 0) {
  dirty.add(i);
  hold();
  clearTimeout(dressing);
  dressing = setTimeout(() => requestAnimationFrame(() => {
    for (const k of dirty) {
      if (k === 1 && state.mode !== 'matchup') continue;
      const st = ensureStage(k);
      const team = teamOf(k);
      st?.setBackdrop?.({ primary: team.colors[0], secondary: team.colors[1] });
      st?.setUniform(team, state.sides[k].sel, wearing(team, state.sides[k]));
    }
    dirty.clear();
  }), delay);
}

function applyView(i, instant) {
  if (state.view) stages[i]?.setView(viewFor(state.view), instant);
}

function setView(v) {
  state.view = v;
  applyView(0);
  if (state.mode === 'matchup') applyView(1);
  dock.update(state, teamOf(state.active));
}

// ─── layout: keep the player clear of the interface ───────────────────

function reframe() {
  const two = state.mode === 'matchup';
  const top = $('.bar').getBoundingClientRect().bottom;
  const dockBox = dock.el.getBoundingClientRect();
  const beside = document.body.dataset.layout === 'panel';
  const right = beside ? dockBox.left : innerWidth;
  for (const i of [0, 1]) {
    const st = stages[i];
    if (!st || (i && !two)) continue;
    const half = $(`.half[data-side="${i}"]`).getBoundingClientRect();
    const side = sides[i].el.getBoundingClientRect();
    const inset = { top, bottom: beside ? 0 : innerHeight - dockBox.top, left: 0, right: Math.max(0, half.right - right) };
    if (compact.matches) inset.top = Math.max(top, side.bottom);
    else if (i) inset.right = half.right - side.left;
    else if (two) inset.left = side.right - half.left;
    else inset.left = side.right * (innerWidth < 1280 ? 1 : 0.62);     // off centre, toward the open side
    for (const k in inset) inset[k] = Math.max(0, Math.round(inset[k]));
    st.setInsets?.(inset);
  }
}

// ─── rendering ────────────────────────────────────────────────────────

function render() {
  app.dataset.mode = state.mode;
  document.body.dataset.mode = state.mode;
  applyPalette(app, teamOf(state.active));
  // both names in a matchup are set at the size the longer one allows
  const names = state.mode === 'matchup' ? [0, 1] : [0];
  app.style.setProperty('--len', Math.max(3.4, ...names.map((i) => nameWidth(teamOf(i).name))).toFixed(2));
  for (const b of document.querySelectorAll('.modes button')) b.setAttribute('aria-checked', String(b.dataset.mode === state.mode));
  for (const i of [0, 1]) {
    sides[i].update(state, teamOf(i));
    applyPalette($(`.half[data-side="${i}"]`), teamOf(i));
  }
  sides[1].el.toggleAttribute('inert', state.mode !== 'matchup');
  dock.update(state, teamOf(state.active));
  document.title = state.mode === 'matchup' ? `${teamOf(0).name} at ${teamOf(1).name} | Uniform Lab` : `${teamOf(0).name} | Uniform Lab`;
  saveState(state);
  requestAnimationFrame(reframe);
}

let said = 0;
function announce(i, text) {
  clearTimeout(said);
  said = setTimeout(() => {
    const st = comboStatus(teamOf(i), state.sides[i].sel);
    setText($('#live'), text || `${teamOf(i).name}: ${st.name}. ${st.label}.`);
  }, 350);
}

let toasting = 0;
function toast(text) {
  if (!text) return;
  const t = $('#toast');
  setText(t, text);
  t.classList.add('in');
  clearTimeout(toasting);
  toasting = setTimeout(() => t.classList.remove('in'), 2200);
}

// ─── actions ──────────────────────────────────────────────────────────

const wrap = (k, n) => ((k % n) + n) % n;

function dressed(i, delay) {
  dress(i, delay);
  render();
  announce(i);
}

const act = {
  activate(i) {
    if (state.mode !== 'matchup' || state.active === i) return;
    state.active = i;
    render();
  },

  openSlot(i, key) {
    if (i != null && state.mode === 'matchup') state.active = i;
    state.slot = key;
    // One team: the camera goes to the piece. A matchup keeps both players in full view.
    if (state.mode === 'single') state.view = SLOT_VIEW[key];
    render();
    if (state.mode === 'single') applyView(0);
  },

  cycleOpen: (d) => act.cycle(state.active, state.slot, d),

  cycle(i, key, d) {
    if (key === 'player') return;
    const moved = state.slot !== key || state.active !== i;
    if (moved) act.openSlot(i, key);
    if (key === 'sb') {
      const { patch } = state.sides[i].player, k = PATCHES.findIndex((s) => s.id === patch.id);
      // the first step puts on the patch that was picked last
      act.patch({ on: true, id: patch.on ? PATCHES[wrap(k + d, PATCHES.length)].id : patch.id }, 90);
      return;
    }
    const team = teamOf(i), side = state.sides[i], list = team[SLOT[key].list];
    const at = key === 'look' ? list.indexOf(findLook(team, side.sel)) : list.findIndex((x) => x.id === side.sel[key]);
    const item = list[at < 0 ? (d > 0 ? 0 : list.length - 1) : wrap(at + d, list.length)];
    side.sel = key === 'look' ? selOf(item) : { ...side.sel, [key]: item.id };
    dressed(i, 90);
  },

  choose(k) {
    const i = state.active, side = state.sides[i], key = state.slot;
    const item = teamOf(i)[SLOT[key].list][k];
    side.sel = key === 'look' ? selOf(item) : { ...side.sel, [key]: item.id };
    dressed(i);
  },

  patch(change, delay = 0) {
    const i = state.active, p = state.sides[i].player;
    p.patch = { ...p.patch, ...change };
    if (SUPER_BOWL_BY_ID[p.patch.id]) p.patch.game = p.patch.id;
    dress(i, delay);
    render();
    announce(i, p.patch.on ? `${PATCH_BY_ID[p.patch.id].name} patch on, ${patchSide(teamOf(i), state.sides[i])} chest` : 'Patch off');
  },

  player(change, typing) {
    const i = state.active;
    Object.assign(state.sides[i].player, change);
    dress(i, typing ? 220 : 0);
    render();
  },

  peek(v) { if (state.mode === 'single') setView(v); },

  setTeam(i, id, delay) {
    if (state.sides[i].team !== id) {
      state.sides[i].team = id;
      state.sides[i].sel = lookFor(TEAM_BY_ID[id], state.mode === 'matchup' && i === 0 ? 'road' : 'home');
    }
    state.active = state.mode === 'matchup' ? i : 0;
    dressed(i, delay);
  },

  cycleTeam(i, d) {
    act.setTeam(i, TEAMS[wrap(TEAMS.indexOf(teamOf(i)) + d, TEAMS.length)].id, 160);
  },

  openTeams(i) {
    if (state.mode === 'matchup') state.active = i;
    render();
    picker.open(state, i);
  },

  mode(mode) {
    if (mode === state.mode) return;
    state.mode = mode;
    if (mode === 'matchup') {
      // The visitors wear their road set unless a look has been put together by hand
      const look = findLook(teamOf(0), state.sides[0].sel);
      if (look && /^home/i.test(look.name)) state.sides[0].sel = lookFor(teamOf(0), 'road');
      state.active = 1;
      state.view = 'three';
      dress(1);
    } else {
      // stay with the team that was being edited
      if (state.active === 1) state.sides.reverse();
      state.active = 0;
      state.view = SLOT_VIEW[state.slot];
    }
    dress(0);
    render();
    requestAnimationFrame(() => {
      stages.forEach((s) => s?.resize());
      applyView(0); if (mode === 'matchup') applyView(1);
      reframe();
    });
  },

  swap() {
    if (state.mode !== 'matchup') return;
    // Each club changes ends and, if it was in a standard set, into the right one for the new end
    const std = [0, 1].map((i) => { const l = findLook(teamOf(i), state.sides[i].sel); return l && /^(home|road)/i.test(l.name); });
    state.sides.reverse(); std.reverse();
    if (std[0]) state.sides[0].sel = lookFor(teamOf(0), 'road');
    if (std[1]) state.sides[1].sel = lookFor(teamOf(1), 'home');
    dress(0); dress(1);
    render();
    announce(0, `${teamOf(0).name} at ${teamOf(1).name}`);
  },

  random() {
    const i = state.active, team = teamOf(i);
    const any = (list) => list[Math.floor(Math.random() * list.length)].id;
    state.sides[i].sel = { h: any(team.helmets), j: any(team.jerseys), p: any(team.pants), s: any(team.socks) };
    dressed(i);
  },

  view: setView,
  angle() {
    const k = VIEW_LIST.findIndex(([v]) => v === state.view);
    setView(VIEW_LIST[wrap(k + 1, VIEW_LIST.length)][0]);
  },
  spin() {
    state.spin = !state.spin;
    stages.forEach((s) => s?.setAutoRotate(state.spin));
    render();
  },

  async save() {
    if (!stages[0]) return;
    toast('Saving image');
    try { await saveImage(state, [teamOf(0), teamOf(1)], stages); } catch (err) { console.error(err); toast('Could not save the image'); }
  },
  async share() {
    const url = location.href.split('#')[0] + encode(state);
    toast(await shareLink(url, document.title));
  },
};

// Commands shared by the keyboard and a gamepad
const commands = {
  row: (d) => act.openSlot(null, SLOTS[wrap(SLOTS.findIndex((s) => s.key === state.slot) + d, SLOTS.length)].key),
  option: (d) => act.cycleOpen(d),
  team: (d) => act.cycleTeam(state.active, d),
  side: () => act.activate(1 - state.active),
  teams: () => act.openTeams(state.active),
  random: act.random, angle: act.angle, spin: act.spin,
  mode: () => act.mode(state.mode === 'matchup' ? 'single' : 'matchup'),
  about: () => about.open(),
};

// ─── build ────────────────────────────────────────────────────────────

const sides = [createSide(0, act), createSide(1, act)];
const dock = createDock(act);
const picker = createPicker(act);
const about = createAbout();
app.append(sides[0].el, sides[1].el, dock.el);
document.body.append(picker.el, about.el);

$('.modes').addEventListener('click', (e) => { const m = e.target.closest('[data-mode]')?.dataset.mode; if (m) act.mode(m); });
$('.tools').append(...[
  ['teams', 'All teams', () => act.openTeams(state.active), 'only-compact'], ['swap', 'Swap sides', act.swap, 'only-matchup'], ['shuffle', 'Shuffle', act.random], ['save', 'Save image', act.save],
  ['link', 'Share', act.share], ['info', 'About', () => about.open()],
].map(([ic, label, fn, cls]) => h('button', { type: 'button', class: `tool ${cls || ''}`, onclick: fn, title: label, 'aria-label': label }, icon(ic), h('span', { text: label }))));

// phones: the tools live behind one button
const more = h('button', { type: 'button', class: 'more', 'aria-label': 'More', 'aria-expanded': 'false', onclick: () => openTools(!$('.tools').classList.contains('open')) }, icon('more'));
$('.tools').before(more);
function openTools(on) { $('.tools').classList.toggle('open', on); more.setAttribute('aria-expanded', String(on)); }
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.tools, .more')) openTools(false); });
$('.tools').addEventListener('click', () => openTools(false));

for (const i of [0, 1]) $(`#stage-${i}`).addEventListener('pointerdown', () => act.activate(i));
bindControls((cmd, arg) => commands[cmd]?.(arg));
swipe();

// On a phone, a sideways flick on the item name goes to the next option
function swipe() {
  let x = null;
  const zone = $('.dock-names');
  zone.addEventListener('pointerdown', (e) => { x = e.clientX; });
  zone.addEventListener('pointerup', (e) => { if (x != null && Math.abs(e.clientX - x) > 40) act.cycleOpen(e.clientX < x ? 1 : -1); x = null; });
}

new ResizeObserver(reframe).observe(dock.el);
for (const q of [compact, lying]) q.addEventListener('change', () => { setLayout(); requestAnimationFrame(() => { stages.forEach((s) => s?.resize()); reframe(); }); });
addEventListener('resize', () => requestAnimationFrame(reframe));
addEventListener('hashchange', () => {
  const linked = decode(location.hash);
  if (!linked) return;
  Object.assign(state, loadState(!compact.matches));
  dress(0); dress(1); render(); setView('three');
});

// Thumbnails that must be shot live wait for the players on stage
setGate(async () => {
  while (!document.querySelector('.half.ready') || stages[0]?.running === false || (state.mode === 'matchup' && !$('.half[data-side="1"].ready'))) {
    if (document.body.classList.contains('no-webgl')) return;
    await new Promise((r) => setTimeout(r, 300));
  }
});

if (state.mode === 'single') state.view = SLOT_VIEW[state.slot];
render();
requestAnimationFrame(() => document.body.classList.add('up'));

fontsReady().then(() => {
  dress(0);
  if (state.mode === 'matchup') dress(1);
});

// Have the team board's logos ready before it is first opened
setTimeout(async () => { for (const t of TEAMS) await teamLogo(t.id); }, 2500);
