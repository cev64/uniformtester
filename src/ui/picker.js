// Full-screen team select: both conferences on one screen, type to search.
import { h, icon, setText } from './dom.js';
import { palette } from './color.js';
import { setLogo } from './logo.js';
import { TEAMS } from '../data/teams.js';

const CONFS = ['AFC', 'NFC'];
const DIVS = ['East', 'North', 'South', 'West'];

export function createPicker(act) {
  const title = h('h2', { id: 'teams-title' });
  const search = h('input', { id: 'team-search', type: 'search', placeholder: 'Type a team or city', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Search teams', 'aria-controls': 'team-board' });
  const count = h('p', { class: 'sr', role: 'status' });
  const cells = new Map();

  const cell = (t) => {
    const p = palette(t);
    const img = h('img', { alt: '', draggable: 'false' });
    const tag = h('span', { class: 'team-tag' });
    const b = h('button', {
      class: 'team', type: 'button', 'data-team': t.id, style: { '--fill': p.fill, '--on-fill': p.onFill, '--accent': p.accent },
      onclick: () => choose(t.id),
    }, h('span', { class: 'team-logo' }, img), h('span', { class: 'team-text' }, h('span', { class: 'team-city', text: t.city }), h('span', { class: 'team-name', text: t.name })), tag);
    cells.set(t.id, { b, img, tag, t, hay: `${t.city} ${t.name} ${t.id} ${t.conf} ${t.div}`.toLowerCase() });
    return b;
  };

  const board = h('div', { class: 'board', id: 'team-board' }, CONFS.map((conf) =>
    h('section', { class: 'conf', 'aria-label': conf }, h('h3', { class: 'conf-name', text: conf }),
      DIVS.map((div) => h('div', { class: 'division', role: 'group', 'aria-label': `${conf} ${div}` },
        h('h4', { text: div, 'data-conf': conf }), TEAMS.filter((t) => t.conf === conf && t.div === div).map(cell))))));
  const none = h('p', { class: 'none', hidden: true, text: 'No team matches that.' });

  const el = h('dialog', { class: 'picker', 'aria-labelledby': 'teams-title' },
    h('header', { class: 'picker-head' }, title,
      h('label', { class: 'search' }, icon('search'), search),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => el.close() }, icon('close'))),
    count, board, none);

  let current = null;
  const visible = () => [...cells.values()].filter((c) => !c.b.classList.contains('out'));

  function filter() {
    const q = search.value.trim().toLowerCase();
    const words = q.split(/\s+/);
    // match the start of a word, so "ra" finds the Raiders, Rams and Ravens and nothing else
    for (const c of cells.values()) {
      const parts = c.hay.split(' ');
      const hit = !q || c.hay.startsWith(q) || words.every((w) => parts.some((p) => p.startsWith(w)));
      c.b.classList.toggle('out', !hit);
      c.b.tabIndex = hit ? 0 : -1;
      c.b.toggleAttribute('disabled', !hit);
    }
    const hits = visible();
    el.classList.toggle('searching', Boolean(q));
    for (const d of board.querySelectorAll('.division, .conf')) d.classList.toggle('empty', !d.querySelector('.team:not(.out)'));
    for (const c of cells.values()) c.b.classList.toggle('first', Boolean(q) && c === hits[0]);
    none.hidden = hits.length > 0;
    setText(count, q ? `${hits.length} ${hits.length === 1 ? 'team' : 'teams'}` : '');
  }

  function choose(id) { el.close(); act.setTeam(current.side, id); }

  // Nearest visible team in a direction, by position on screen
  function move(from, key) {
    const a = from.getBoundingClientRect();
    const horiz = key === 'ArrowLeft' || key === 'ArrowRight';
    const sign = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
    let best = null, score = Infinity;
    for (const { b } of visible()) {
      if (b === from) continue;
      const r = b.getBoundingClientRect();
      const dx = (r.left + r.width / 2) - (a.left + a.width / 2), dy = (r.top + r.height / 2) - (a.top + a.height / 2);
      const along = sign * (horiz ? dx : dy), across = Math.abs(horiz ? dy : dx);
      if (along < 8) continue;
      const s = along + across * 4;
      if (s < score) { score = s; best = b; }
    }
    if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
    return best;
  }

  search.addEventListener('input', filter);
  el.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const onTeam = e.target.classList.contains('team');
    if (e.key.startsWith('Arrow')) {
      if (onTeam) { e.preventDefault(); if (!move(e.target, e.key) && e.key === 'ArrowUp') search.focus(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); visible()[0]?.b.focus(); }
    } else if (e.key === 'Enter' && e.target === search) {
      e.preventDefault();
      const first = visible()[0];
      if (first && search.value.trim()) choose(first.t.id);
    } else if (e.key === 'Escape' && e.target === search && search.value) {
      e.preventDefault(); search.value = ''; filter();
    } else if (onTeam && (/^[a-z0-9]$/i.test(e.key) || e.key === 'Backspace') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // keep typing from anywhere
      search.focus();
    }
  });
  el.addEventListener('close', () => current?.back?.focus?.());

  function open(state, side) {
    const other = state.mode === 'matchup' ? state.sides[1 - side].team : null;
    current = { side, back: document.activeElement };
    setText(title, state.mode === 'matchup' ? (side ? 'Home team' : 'Away team') : 'Choose a team');
    for (const { b, img, tag, t } of cells.values()) {
      setLogo(img, t.id);
      const mine = t.id === state.sides[side].team;
      b.toggleAttribute('aria-current', mine);
      if (mine) b.setAttribute('aria-current', 'true');
      setText(tag, mine ? 'Current' : t.id === other ? (side ? 'Away' : 'Home') : '');
    }
    search.value = '';
    filter();
    el.showModal();
    // On a touch screen the keyboard would cover the board: focus the current team instead
    if (matchMedia('(pointer: coarse)').matches) cells.get(state.sides[side].team).b.focus({ preventScroll: true });
    else search.focus();
  }

  return { el, open };
}
