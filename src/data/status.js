// Works out whether a helmet/jersey/pants/socks combination has actually
// been worn, is announced for a future date, or is a fantasy combo.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtDate(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

// A piece (or look) with a debut date in the future has been announced but not worn.
export function isUpcoming(item) {
  return Boolean(item?.debut && item.debut > today());
}

export function pieceBadge(item) {
  if (isUpcoming(item)) return { kind: 'announced', text: `Debuts ${fmtDate(item.debut)}` };
  return null;
}

export function lookStatus(look) {
  if (look.debut) return look.debut > today() ? 'announced' : 'worn';
  return look.status || 'worn';
}

// The documented look a selection matches, or null. A look worn with more than one pair of socks
// lists the others in `sAlt`; those count as the same look.
export function findLook(team, sel) {
  const same = team.looks.filter((l) => l.h === sel.h && l.j === sel.j && l.p === sel.p);
  return same.find((l) => l.s === sel.s) || same.find((l) => l.sAlt?.includes(sel.s)) || null;
}

const LISTS = [['helmet', 'helmets', 'h'], ['jersey', 'jerseys', 'j'], ['pants', 'pants', 'p'], ['socks', 'socks', 's']];
const sentence = (s) => (s ? s.trim().replace(/[.]?$/, '.') : '');

// What a combination is, in plain words.
// Returns { kind: 'worn'|'announced'|'fantasy', look, exact, name, label, detail }
//   look    the documented look it matches (null when there is none)
//   exact   false when only the socks differ from that look
//   name    short name for the combination
//   label   the status in a few words; detail: a sentence or two more, or ''
export function comboStatus(team, sel) {
  const same = findLook(team, sel);
  const near = same || team.looks.find((l) => l.h === sel.h && l.j === sel.j && l.p === sel.p) || null;

  if (near) {
    const exact = Boolean(same);
    const socks = team.socks.find((x) => x.id === near.s);
    const sockNote = exact || !socks ? '' : `The ${near.name} look on record has ${socks.name.toLowerCase()} socks.`;
    const announced = lookStatus(near) === 'announced';
    const dated = announced && near.debut;
    return {
      kind: announced ? 'announced' : 'worn',
      look: near,
      exact,
      name: exact ? near.name : `${near.name}, other socks`,
      label: announced ? (dated ? `Debuts ${fmtDate(near.debut)}` : 'Announced, not worn yet') : exact ? 'Worn in a game' : 'Worn with other socks',
      detail: [sentence(near.note), sockNote].filter(Boolean).join(' '),
    };
  }

  const upcoming = LISTS
    .map(([word, list, k]) => [word, team[list].find((x) => x.id === sel[k])])
    .filter(([, it]) => isUpcoming(it));
  if (upcoming.length) {
    const names = upcoming.map(([word, it]) => `${it.name} ${word} (${fmtDate(it.debut)})`).join(', ');
    return {
      kind: 'announced', look: null, exact: false, name: 'Your mix', label: 'Includes pieces not worn yet',
      detail: `Still to debut: ${names}. This combination isn't on the schedule.`,
    };
  }

  return {
    kind: 'fantasy', look: null, exact: false, name: 'Your mix', label: 'Fantasy combination',
    detail: 'Real pieces, but no game on record with all four together.',
  };
}
