// The dock: the open slot's options as a rail of thumbnails, or the player's
// details. On phones it also carries the slot tabs.
import { h, icon, setText, $ } from './dom.js';
import { applyPalette } from './color.js';
import { thumb, want, itemId } from './thumbs.js';
import { SLOTS, SLOT, GLOVES, CLEATS, CHEST, clean, pieceOf, patchSide } from './state.js';
import { SUPER_BOWLS } from '../data/superbowls.js';
import { PATCH_BY_ID, THANKSGIVING } from '../data/patches.js';
import { asset } from '../assets.js';
import { comboStatus, isUpcoming, lookStatus, fmtDate, findLook } from '../data/status.js';
import { SKIN_TONES } from '../three/player.js';

const SKIN_NAMES = ['Brown', 'Deep brown', 'Tan', 'Light'];

export const VIEW_LIST = [
  ['front', 'Front'], ['three', 'Angle'], ['side', 'Side'], ['back', 'Back'], ['helmet', 'Helmet'], ['feet', 'Cleats'],
];

export function createDock(act) {
  // ── header ──
  const title = h('span', { class: 'dock-title' });
  const picked = h('span', { class: 'dock-picked' });
  const prev = h('button', { class: 'step', type: 'button', 'aria-label': 'Previous option', onclick: () => act.cycleOpen(-1) }, icon('prev'));
  const next = h('button', { class: 'step', type: 'button', 'aria-label': 'Next option', onclick: () => act.cycleOpen(1) }, icon('next'));
  const note = h('span', { class: 'dock-note' });
  const head = h('div', { class: 'dock-now' }, prev, h('div', { class: 'dock-names' }, title, picked, note), next);

  const views = h('div', { class: 'views', role: 'group', 'aria-label': 'Camera' },
    VIEW_LIST.map(([v, label]) => h('button', { type: 'button', 'data-view': v, onclick: () => act.view(v), text: label })),
    h('button', { type: 'button', class: 'spin', 'aria-label': 'Turntable', title: 'Turntable (S)', onclick: () => act.spin() }, icon('spin')));

  // phones and tablets: the two commands worth a thumb, floating over the stage
  const quick = h('div', { class: 'quick' },
    h('button', { class: 'step', type: 'button', 'aria-label': 'Random pieces', onclick: () => act.random() }, icon('shuffle')),
    h('button', { class: 'step', type: 'button', 'aria-label': 'Change camera angle', onclick: () => act.angle() }, icon('view')));

  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Uniform pieces' }, SLOTS.map(({ key, label }) =>
    h('button', { type: 'button', role: 'tab', id: `tab-${key}`, 'aria-controls': 'rail', 'data-slot': key, onclick: () => { if (el.dataset.size === 'min') setSize('strip'); act.openSlot(null, key); }, text: label })));

  const rail = h('div', { class: 'rail', id: 'rail' });
  let strip = rail;      // the part of the rail that scrolls
  const mark = h('span', { class: 'dock-mark', 'aria-hidden': 'true' });
  const grip = h('button', { class: 'grip', type: 'button', 'aria-controls': 'rail', onclick: () => setSize(el.dataset.size === 'strip' ? 'all' : 'strip') });
  const el = h('section', { class: 'dock', 'aria-label': 'Options' }, mark, quick, grip, h('div', { class: 'dock-head' }, head, views), tabs, rail);

  // ── the tray on an upright phone or tablet: only the names, one row of pictures, or all of them ──
  const SIZES = ['min', 'strip', 'all'];
  function setSize(size) {
    el.dataset.size = size;
    grip.setAttribute('aria-expanded', String(size === 'all'));
    grip.setAttribute('aria-label', size === 'min' ? 'Show options' : size === 'all' ? 'Show one row of options' : 'Show all options');
    const on = tiles.find((t) => t.getAttribute('aria-checked') === 'true');
    if (on) reveal(on);
  }
  // pulled up or down by its handle, its heading or its tabs
  let from = null, pulled = false;
  el.addEventListener('pointerdown', (e) => { pulled = false; from = e.target.closest('.grip, .dock-head, .tabs') && document.body.dataset.layout === 'sheet' ? [e.clientX, e.clientY] : null; });
  const release = (e) => {
    if (!from) return;
    const dx = e.clientX - from[0], dy = e.clientY - from[1];
    from = null;
    if (Math.abs(dy) < 28 || Math.abs(dy) < Math.abs(dx) * 1.3) return;
    pulled = true;
    const k = SIZES.indexOf(el.dataset.size) + (dy < 0 ? 1 : -1);
    if (SIZES[k]) setSize(SIZES[k]);
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', () => { from = null; });
  // a pull is not a tap on whatever was under the finger
  el.addEventListener('click', (e) => { if (pulled) { pulled = false; e.stopPropagation(); e.preventDefault(); } }, true);

  // ── rail of options ──
  let shown = '';
  let tiles = [];

  function buildOptions(team, slot) {
    const items = team[slot.list];
    tiles = items.map((item, k) => {
      const canvas = h('canvas', { width: 1, height: 1, 'aria-hidden': 'true' });
      thumb(canvas, team, slot.key, item);
      const note = slot.key === 'look'
        ? (lookStatus(item) === 'announced' && item.debut ? `Debuts ${fmtDate(item.debut)}` : '')
        : isUpcoming(item) ? `Debuts ${fmtDate(item.debut)}` : item.tag || '';
      return h('button', { class: 'tile', type: 'button', role: 'radio', title: item.name, 'data-id': itemId(slot.key, item), onclick: () => act.choose(k) },
        h('span', { class: 'shot' }, canvas), h('span', { class: 'tile-name', text: item.name }), note && h('span', { class: 'tile-note', text: note }));
    });
    rail.className = `rail options ${slot.key === 'look' ? 'looks' : 'pieces'}`;
    rail.setAttribute('role', 'radiogroup');
    rail.setAttribute('aria-label', `${team.name} ${slot.label.toLowerCase()} options`);
    rail.replaceChildren(...tiles);
    strip = rail;
    rail.scrollLeft = rail.scrollTop = 0;
  }

  // ── player details ──
  const number = h('input', { id: 'num', inputmode: 'numeric', maxlength: 2, autocomplete: 'off', placeholder: '00',
    oninput: () => { const v = clean.number(number.value); if (v !== number.value) number.value = v; act.player({ number: v }, 'type'); } });
  const nameIn = h('input', { id: 'plate', maxlength: 14, autocomplete: 'off', spellcheck: 'false', placeholder: 'Name on back',
    onfocus: () => act.peek('back'),
    oninput: () => act.player({ name: clean.name(nameIn.value) }, 'type') });
  number.addEventListener('focus', () => act.peek('jersey'));

  const radios = (label, opts, onpick, cls) => {
    const id = `g-${label.replace(/\W/g, '')}`;
    const group = h('div', { class: `choice ${cls || ''}`, role: 'radiogroup', 'aria-labelledby': id },
      opts.map(([v, text, extra]) => h('button', { type: 'button', role: 'radio', 'data-v': v, onclick: () => onpick(v), ...extra }, text)));
    return { wrap: h('div', { class: 'attr' }, h('span', { class: 'attr-label', id, text: label }), group), group };
  };
  const skin = radios('Skin tone', SKIN_TONES.map((c, k) => [k, '', { 'aria-label': SKIN_NAMES[k] || `Tone ${k + 1}`, title: SKIN_NAMES[k], style: { '--swatch': c } }]), (v) => act.player({ skin: Number(v) }), 'swatches');
  const gloves = radios('Gloves', GLOVES, (v) => act.player({ gloves: v }));
  const cleats = radios('Cleats', CLEATS, (v) => act.player({ cleats: v }));
  const form = [
    h('div', { class: 'attr number' }, h('label', { class: 'attr-label', for: 'num', text: 'Number' }), number),
    h('div', { class: 'attr plate' }, h('label', { class: 'attr-label', for: 'plate', text: 'Name' }), nameIn),
    skin.wrap, gloves.wrap, cleats.wrap,
  ];

  // ── patch: which one, on which side of the chest, and for a Super Bowl which game ──
  let game = SUPER_BOWLS[0].id;      // the one to come back to
  const kinds = radios('Patch', [['off', 'Off'], ['sb', 'Super Bowl'], ['tg', THANKSGIVING.name]],
    (v) => act.patch(v === 'off' ? { on: false } : { on: true, id: v === 'tg' ? THANKSGIVING.id : game }));
  const chest = radios('Side', CHEST.map(([v, text]) => [v, text, { title: `The player's ${v}` }]), (v) => act.patch({ on: true, side: v }));
  const games = h('div', { class: 'games', role: 'radiogroup', 'aria-label': 'Super Bowl' });
  const picture = (p) => h('span', { class: 'shot' }, h('img', { src: asset(p.thumb), alt: '', loading: 'lazy', draggable: 'false' }));
  const single = h('div', { class: 'games one', 'aria-hidden': 'true' }, h('div', { class: 'tile' }, picture(THANKSGIVING), h('span', { class: 'tile-name', text: THANKSGIVING.name })));
  let gameTiles = null;
  function buildPatch() {
    gameTiles ??= SUPER_BOWLS.map((s) => h('button', { class: 'tile', type: 'button', role: 'radio', title: `${s.name}, ${s.year}`, 'data-id': s.id, onclick: () => act.patch({ on: true, id: s.id }) },
      picture(s), h('span', { class: 'tile-name', text: s.id }), h('span', { class: 'tile-note', text: String(s.year) })));
    tiles = gameTiles;
    games.replaceChildren(...tiles);
    rail.className = 'rail patch';
    rail.setAttribute('role', 'group');
    rail.setAttribute('aria-label', 'Patch');
    rail.replaceChildren(h('div', { class: 'patch-set' }, kinds.wrap, chest.wrap), games, single);
    strip = games;
  }

  const check = (group, value) => {
    for (const b of group.children) {
      const on = b.dataset.v === String(value);
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    }
  };

  function buildPlayer() {
    rail.className = 'rail player';
    rail.setAttribute('role', 'group');
    rail.setAttribute('aria-label', 'Player details');
    tiles = [];
    rail.replaceChildren(...form);
  }

  // Arrow keys inside any radio group move and choose, as native radios do
  el.addEventListener('keydown', (e) => {
    const b = e.target.closest('[role=radio]');
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!b || !d || e.shiftKey || (b.classList.contains('tile') && e.key.match(/Up|Down/))) return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...b.parentElement.children];
    const to = all[(all.indexOf(b) + d + all.length) % all.length];
    to.click();
    to.focus();
  });
  tabs.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const k = SLOTS.findIndex((s) => s.key === e.target.dataset.slot);
    const to = tabs.children[(k + d + SLOTS.length) % SLOTS.length];
    to.click(); to.focus();
  });

  // A mouse wheel scrolls the rail sideways
  rail.addEventListener('wheel', (e) => {
    if (strip.scrollWidth <= strip.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    strip.scrollLeft += e.deltaY;
  }, { passive: false });

  // Scroll within the rail only; scrollIntoView would also move the page
  function reveal(tile, smooth) {
    const pad = 48;
    const a = tile.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft, b = a + tile.offsetWidth;
    const left = a - pad < strip.scrollLeft ? a - pad : b + pad > strip.scrollLeft + strip.clientWidth ? b + pad - strip.clientWidth : null;
    // where the options are a grid it scrolls up and down
    const t = tile.getBoundingClientRect().top - strip.getBoundingClientRect().top + strip.scrollTop, u = t + tile.offsetHeight;
    const top = u + 12 < strip.clientHeight ? 0 : t - 12 < strip.scrollTop ? t - 12 : u + 12 > strip.scrollTop + strip.clientHeight ? u + 12 - strip.clientHeight : null;
    if (left != null || top != null) strip.scrollTo({ ...(left != null && { left }), ...(top != null && { top }), behavior: smooth ? 'smooth' : 'auto' });
  }

  function markTile(current, fresh) {
    let hit = null;
    for (const t of tiles) {
      const on = t.dataset.id === current;
      t.setAttribute('aria-checked', String(on));
      t.tabIndex = on ? 0 : -1;
      if (on) hit = t;
    }
    if (!hit && tiles[0]) tiles[0].tabIndex = 0;
    if (hit) reveal(hit, !fresh);
  }

  function update(state, team) {
    const side = state.sides[state.active];
    const slot = SLOT[state.slot];
    const worn = comboStatus(team, side.sel);
    let about = `${worn.label}${worn.detail ? `. ${worn.detail}` : ''}`;
    applyPalette(el, team);
    el.dataset.side = state.active;
    el.dataset.slot = slot.key;

    const key = `${state.active}/${team.id}/${slot.key}`;
    const fresh = key !== shown;
    if (fresh) {
      shown = key;
      if (slot.key === 'player') buildPlayer(); else if (slot.key === 'sb') buildPatch(); else buildOptions(team, slot);
      rail.classList.remove('enter');
      void rail.offsetWidth;
      rail.classList.add('enter');
      if (slot.list) want(team, slot.key);
    }

    for (const t of tabs.children) {
      const on = t.dataset.slot === slot.key;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      // phones: keep the open tab, and a bit of its neighbour, in sight
      if (on && fresh && tabs.scrollWidth > tabs.clientWidth) tabs.scrollTo({ left: t.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - t.offsetWidth) / 2, behavior: 'smooth' });
    }
    for (const b of views.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
    $('.spin', views).setAttribute('aria-pressed', String(state.spin));

    if (slot.key === 'player') {
      const p = side.player;
      if (document.activeElement !== number) number.value = p.number;
      if (document.activeElement !== nameIn) nameIn.value = p.name;
      check(skin.group, p.skin);
      check(gloves.group, p.gloves);
      check(cleats.group, p.cleats);
      about = '';
      setText(title, 'Player');
      setText(picked, [p.number && `#${p.number}`, p.name].filter(Boolean).join(' '));
    } else if (slot.key === 'sb') {
      const { patch } = side.player;
      const kind = !patch.on ? 'off' : patch.id === THANKSGIVING.id ? 'tg' : 'sb', back = games.hidden && kind === 'sb';
      game = patch.game;
      about = patch.on ? `${CHEST.find(([v]) => v === patchSide(team, side))[1]}` : 'Nothing on the chest';
      check(kinds.group, kind);
      check(chest.group, patchSide(team, side));
      rail.classList.toggle('off', !patch.on);
      games.hidden = kind !== 'sb';
      single.hidden = kind !== 'tg';
      markTile(game, fresh || back);
      setText(title, slot.label);
      setText(picked, patch.on ? PATCH_BY_ID[patch.id].name : 'Off');
    } else {
      const look = findLook(team, side.sel);
      const st = comboStatus(team, side.sel);
      const current = slot.key === 'look' ? look?.name : side.sel[slot.key];
      markTile(current, fresh);
      setText(title, slot.label);
      const piece = slot.key === 'look' ? null : pieceOf(team, slot.key, current);
      setText(picked, piece ? piece.name : st.name);
      if (piece?.tag || isUpcoming(piece)) about = [piece.tag, isUpcoming(piece) && `Debuts ${fmtDate(piece.debut)}`].filter(Boolean).join('. ');
    }
    setText(note, about);
    head.classList.toggle('still', slot.key === 'player');
  }

  setSize('strip');

  return { el, update, focusNumber: () => number.focus() };
}
