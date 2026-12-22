// The name on the back of every jersey: lettering, colours and outline widths, per team and jersey.
//
// Read off game-worn jersey backs (nflauction.nfl.com) and club game photos; the jersey maker's shop
// photos for the letterforms of looks without a lot. Letter sets: src/three/letters.js.
//
// applyNameplates() replaces every plate* key of a jersey with what is written here:
//   _        applies to all of the team's jerseys, the others to one jersey id
//   font     letter set, c = fill (default: the number's fill), o = [outline, outer], w = their widths as
//            fractions of the letter height (default 0.045 each), h = letter height in metres (default 0.055),
//            arch, track (extra spacing), text (fixed text instead of the player's name), face = fill pattern
//            (as numPattern in teams.js, its step in letter heights)
const W = '#FFFFFF', BK = '#0B0B0B';
export const NAMEPLATES = {
  // ── AFC East ──
  BUF: { _: { font: 'billsPlate' }, coldfront: { c: '#0531A0' }, nickel: { c: W } },
  MIA: { _: { font: 'dolphinsPlate' }, aqua: { o: ['#FC4C02'], w: [0.04] }, white: { o: ['#FC4C02'], w: [0.04] }, darkwater: { c: '#FC4C02' } },
  NE: { _: { font: 'patriotsPlate' }, red: { o: ['#1F49A6'], w: [0.04] } },
  NYJ: { _: { font: 'jetsPlate' }, gotham: { font: 'jetsBlockPlate' } },
  // ── AFC North ──
  BAL: { _: { font: 'ravensPlate', c: W }, white: { c: '#0E0F11' } },
  CIN: { _: { font: 'bengalsPlate' } },
  CLE: { _: { font: 'brownsPlate' } },
  // gold letters on both jerseys, edged black on white
  PIT: { _: { font: 'steelersPlate', c: '#FFC110' }, white: { o: ['#101820'], w: [0.045] }, rush: { font: 'steelersBlockPlate' }, y1933: { font: 'steelersBlockPlate', c: '#101820' } },
  // ── AFC South ──
  // home: stroke ends cut to blades (ANDERSON JR); road and red: a plain block (KIRK, CHUBB)
  HOU: { _: { font: 'texansPlate', h: 0.06 }, navy: { c: '#EB0028' }, white: { font: 'texansRoadPlate' }, red: { font: 'texansRoadPlate' } },
  IND: { _: { font: 'coltsPlate' }, anvil: { c: W } },
  JAX: { _: { font: 'jaguarsPlate' }, prowler: { o: ['#D9C58A', '#101820'], w: [0.035, 0.035] }, riv: { c: '#101820', o: ['#D9C58A'], w: [0.03] } },
  TEN: { _: { font: 'titansPlate', c: W }, white: { c: '#4B92DB' } },
  // ── AFC West ──
  DEN: { _: { font: 'broncosPlate' }, crush: { font: 'blockPlate' } },
  KC: { _: { font: 'chiefsPlate', o: ['#FFB81C'], w: [0.04] } },
  LV: { _: { font: 'raidersPlate' }, black: { c: '#C3C9CD' }, white: { c: '#000000' }, classic: { font: 'raidersSlabPlate', c: '#000000' } },
  LAC: { _: { font: 'chargersPlate' }, gold: { c: '#0080C6' } },
  // ── NFC East ──
  DAL: { _: { font: 'cowboysPlate' }, '60s': { c: '#041E42' } },
  NYG: { _: { font: 'giantsPlate' }, vintage: { font: 'giantsLegacyPlate' }, legacy: { font: 'giantsLegacyPlate' } },
  PHI: { _: { font: 'eaglesPlate', arch: 0.05 }, green: { o: [BK], w: [0.035] }, white: { o: [BK], w: [0.035] }, black: { o: ['#1B7480'], w: [0.035] }, kelly: { font: 'eaglesKellyPlate', arch: 0 } },
  WAS: { _: { font: 'commandersPlate' }, hail: { c: '#FFB612' } },
  // ── NFC North ──
  CHI: { _: { font: 'bearsPlate' }, navy: { o: ['#E64100'], w: [0.045] }, white: { o: ['#E64100'], w: [0.045] }, orange: { o: ['#0B162A'], w: [0.045] },
    throwback: { font: 'blockPlate' }, monsters: { font: 'bearsRivPlate', c: W } },
  DET: { _: { font: 'lionsPlate' }, black: { c: '#E4E7EA' }, concrete: { c: '#202225', face: { t: 'weave', c: '#3E4248', step: 0.065 } } },
  GB: { _: { font: 'packersPlate' }, riv: { font: 'packersRivPlate', c: '#FFB612' } },
  MIN: { _: { font: 'vikingsPlate' }, classic: { font: 'blockPlate' }, riv: { c: '#F1EBD8' } },
  // ── NFC South ──
  ATL: { _: { font: 'falconsPlate' }, y1966: { font: 'blockPlate', o: ['#BE1220'], w: [0.045] } },
  CAR: { _: { font: 'panthersPlate', o: ['#0085CA'], w: [0.05] }, blue: { o: ['#111113'], w: [0.05] } },
  NO: { _: { font: 'saintsPlate', w: [0.045] }, black: { o: [W] }, white: { o: ['#D3BC8D'] }, gold: { o: [W] }, rush: { c: '#101820' } },
  TB: { _: { font: 'bucsPlate' }, white: { c: '#0A0A08' }, creamwhite: { o: ['#C8102E'], w: [0.05] } },
  // ── NFC West ──
  ARI: { _: { font: 'cardinalsPlate' } },
  LAR: { _: { font: 'ramsPlate' }, royal: { c: W }, fearsome: { font: 'blockPlate', c: BK }, sol: { font: 'blockPlate' } },
  SF: { _: { font: 'ninersPlate' }, faithful: { c: '#B3995D' } },
  SEA: { _: { font: 'seahawksPlate' }, navy: { c: '#C2C6C9' }, white: { c: '#002244' }, green: { c: '#002244' }, wolf: { c: '#002244' }, royal: { font: 'seahawksTbPlate' } },
};

export function applyNameplates(teams) {
  for (const t of teams) {
    const N = NAMEPLATES[t.id];
    if (!N) continue;
    for (const j of t.jerseys) {
      for (const k of Object.keys(j)) if (/^plate($|Font|Color|Outline|O|Arch|Tracking|ScaleX|H|Bar|Text|Pattern)$/.test(k)) delete j[k];
      const n = { ...N._, ...N[j.id] };
      j.plateFont = n.font;
      if (n.c) j.plateColor = n.c;
      if (n.o) { j.plateOutline = n.o; j.plateO = n.w || [0.045, 0.045]; }
      if (n.h) j.plateH = n.h;
      if (n.arch) j.plateArch = n.arch;
      if (n.track) j.plateTracking = n.track;
      if (n.text) j.plateText = n.text;
      if (n.face) j.platePattern = n.face;
    }
  }
}
