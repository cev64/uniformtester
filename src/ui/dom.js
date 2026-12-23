// Tiny DOM helpers. Views are built once and then updated in place, so focus
// and scroll position survive every change.

export const $ = (sel, el = document) => el.querySelector(sel);

// h('button', { class: 'x', onclick: fn, 'aria-label': '…' }, 'text', node, …)
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}

export const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };

// 20 px line icons on a 1.6 px stroke with square ends
const PATHS = {
  prev: 'M12.5 4 6.5 10l6 6',
  next: 'm7.5 4 6 6-6 6',
  close: 'm4.5 4.5 11 11m0-11-11 11',
  search: 'M13 13l4.5 4.5M14.5 8.75a5.75 5.75 0 1 1-11.5 0 5.75 5.75 0 0 1 11.5 0Z',
  teams: 'M3.5 3.5h5v5h-5Zm8 0h5v5h-5Zm-8 8h5v5h-5Zm8 0h5v5h-5Z',
  swap: 'M3 7h13l-3.5-3.5M17 13H4l3.5 3.5',
  shuffle: 'M2.5 5.5H6l7.5 9h4m0 0-2.5-2.5m2.5 2.5L15 17M2.5 14.5H6l2-2.4m3.5-4.2 2-2.4h4m0 0L15 3m2.5 2.5L15 8',
  save: 'M10 3v10m0 0 4-4m-4 4L6 9M3.5 16.5h13',
  link: 'M8.5 11.5a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5L10 5m1.5 3.500a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5L10 15',
  spin: 'M16.5 10a6.5 6.5 0 1 1-2-4.700M16.5 2.500v3.500H13',
  info: 'M10 9v5.500M10 5.500v1.600M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  more: 'M3.5 10h1m5 0h1m5 0h1',
  view: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Zm8 2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
};

export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', PATHS[name]);
  svg.append(p);
  return svg;
}
