import { h, icon } from './dom.js';

const KEYS = [
  ['Up, Down', 'Move between uniform, helmet, jersey, pants, socks, patch and player'],
  ['Left, Right', 'Previous or next option'],
  ['[ and ]', 'Previous or next team'],
  ['X', 'Edit the other side of the matchup'],
  ['T', 'Open team select'],
  ['R', 'Random pieces'],
  ['V', 'Next camera angle'],
  ['S', 'Turntable'],
  ['M', 'Matchup or single team'],
];

export function createAbout() {
  const el = h('dialog', { class: 'about', 'aria-labelledby': 'about-title' },
    h('header', {}, h('h2', { id: 'about-title', text: 'About Uniform Lab' }),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: () => el.close() }, icon('close'))),
    h('div', { class: 'about-body' },
      h('div', {},
        h('p', { text: 'Every helmet, jersey, pair of pants and sock set the 32 teams have for the 2026 season, on one 3D player.' }),
        h('p', { text: 'Uniforms are built from each team’s 2026 uniform sheet on Wikipedia and Wikimedia Commons (CC BY and CC BY-SA 4.0), plus team announcements.' }),
        h('p', { text: '“Worn in a game” means the combination is in our game-day records. “Debuts” means the team has announced it for that date. Anything else is a fantasy combination.' }),
        h('p', { text: 'An unofficial fan project, not affiliated with the NFL or its teams. Team names and logos are trademarks of their owners.' })),
      h('div', { class: 'keys' }, h('h3', { text: 'Keyboard' }),
        h('dl', {}, KEYS.map(([k, what]) => h('div', {}, h('dt', { text: k }), h('dd', { text: what })))))));
  // a click on the backdrop closes
  el.addEventListener('click', (e) => { if (e.target === el) el.close(); });
  el.addEventListener('keydown', (e) => e.stopPropagation());
  return { el, open: () => el.showModal() };
}
