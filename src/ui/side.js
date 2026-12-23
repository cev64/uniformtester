// One team's column: who it is, and a line per piece with previous / next.
// Matchup shows two of them, mirrored; single-team mode shows the first.
import { h, icon, setText } from './dom.js';
import { applyPalette } from './color.js';
import { setLogo } from './logo.js';
import { SLOTS, pieceOf } from './state.js';
import { PATCH_BY_ID } from '../data/patches.js';
import { comboStatus } from '../data/status.js';

export function createSide(i, act) {
  const logo = h('img', { class: 'crest', alt: '', draggable: 'false' });
  const role = h('span', { class: 'role', text: i === 0 ? 'Away' : 'Home' });
  const city = h('span', { class: 'city' });
  const name = h('span', { class: 'name' });
  const change = h('button', { class: 'ident', type: 'button', onclick: () => act.openTeams(i) },
    logo, h('span', { class: 'who' }, role, city), name, h('span', { class: 'caret' }));

  const step = (d) => h('button', { class: 'step', type: 'button', 'aria-label': `${i ? 'Home' : 'Away'} side: ${d < 0 ? 'previous' : 'next'} team`, onclick: () => act.cycleTeam(i, d) }, icon(d < 0 ? 'prev' : 'next'));
  const teams = h('div', { class: 'teams' }, step(-1), step(1),
    h('button', { class: 'text-btn', type: 'button', onclick: () => act.openTeams(i), text: 'All teams' }));

  const rows = {};
  const list = h('div', { class: 'rows', role: 'group' }, SLOTS.map(({ key, label, word }) => {
    const value = h('span', { class: 'value' });
    const pick = h('button', { class: 'pick', type: 'button', onclick: () => act.openSlot(i, key) }, h('span', { class: 'label', text: label }), value);
    const cyc = (d) => h('button', { class: 'step', type: 'button', 'aria-label': `${d < 0 ? 'Previous' : 'Next'} ${word}`, onclick: () => act.cycle(i, key, d) }, icon(d < 0 ? 'prev' : 'next'));
    const row = h('div', { class: 'row', 'data-slot': key }, pick, key === 'player' ? null : [cyc(-1), cyc(1)]);
    rows[key] = { row, pick, value };
    return row;
  }));

  const statusLabel = h('strong');
  const statusDetail = h('span');
  const status = h('p', { class: 'status' }, statusLabel, ' ', statusDetail);

  const el = h('section', { class: 'side', 'data-side': i }, change, teams, list, status);
  // Anywhere on the column makes it the side being edited
  el.addEventListener('pointerdown', () => act.activate(i));

  function update(state, team) {
    const side = state.sides[i];
    const active = state.active === i;
    const st = comboStatus(team, side.sel);
    applyPalette(el, team);
    el.classList.toggle('active', active);
    el.setAttribute('aria-label', state.mode === 'matchup' ? `${i ? 'Home' : 'Away'} team, ${team.name}` : team.name);
    setLogo(logo, team.id);
    setText(city, team.city);
    setText(name, team.name);
    change.setAttribute('aria-label', `${team.city} ${team.name}. Change team`);
    list.setAttribute('aria-label', `${team.name} uniform`);
    for (const { key } of SLOTS) {
      const { row, pick, value } = rows[key];
      const p = side.player;
      setText(value, key === 'look' ? st.name
        : key === 'player' ? [p.number && `#${p.number}`, p.name].filter(Boolean).join(' ') || 'No number'
          : key === 'sb' ? (p.patch.on ? PATCH_BY_ID[p.patch.id].name : 'None')
            : pieceOf(team, key, side.sel[key]).name);
      const on = active && state.slot === key;
      row.classList.toggle('on', on);
      pick.setAttribute('aria-pressed', String(on));
    }
    setText(statusLabel, `${st.label}.`);
    setText(statusDetail, st.detail);
    status.title = st.detail;     // long notes are cut short on small screens
  }
  return { el, update };
}

// Rough width of a name in ems of the display face, so long names are set
// smaller instead of running over the player (--len, set in main.js).
const WIDE = { I: 0.23, J: 0.38, L: 0.38, M: 0.62, W: 0.68, 1: 0.32 };
export const nameWidth = (s) => [...s.toUpperCase()].reduce((a, c) => a + (WIDE[c] ?? 0.465), 0);
