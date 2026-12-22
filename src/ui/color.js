// Team colour on a near-black interface. Some primaries are navy, black, white
// or pale, so every use goes through here:
//   accent    a line or text colour that reads on the base (at least 4.5:1),
//             keeping the team's hue
//   fill      a solid block colour: the true primary when the block can be
//             seen against the base, otherwise the accent
//   onFill    black or white ink for text on that block

export const BASE = '#0a0b0d';

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function toOklch(hex) {
  const [r, g, b] = hexToRgb(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(a, bb), Math.atan2(bb, a)];
}

function fromOklch([L, C, H]) {
  const a = C * Math.cos(H), b = C * Math.sin(H);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return toHex([
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => gam(Math.min(1, Math.max(0, v)))));
}

export function relLum(hex) {
  const [r, g, b] = hexToRgb(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [x, y] = [relLum(a), relLum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

function legible(hex, min) {
  let [L, C, H] = toOklch(hex);
  let out = hex;
  while (contrast(out, BASE) < min && L < 0.98) { L += 0.01; out = fromOklch([L, Math.min(C, 0.19), H]); }
  return out;
}

const cache = new Map();
export function palette(team) {
  if (cache.has(team.id)) return cache.get(team.id);
  const colored = (c) => toOklch(c)[1] > 0.045;
  const usable = team.colors.filter((c) => toOklch(c)[0] < 0.97);
  // Primary first. A black or near-black primary (Raiders, Saints, Steelers) hands over to the
  // team's next colour: gold, silver, whatever it is known by.
  // Dark reds and browns turn muddy when lifted, so they need more lightness to qualify.
  const strong = (c) => { const [L, , H] = toOklch(c); return L > (H > -0.6 && H < 1.2 ? 0.36 : 0.27); };
  const lead = usable.find((c) => colored(c) && strong(c))
    || usable.find((c) => contrast(c, BASE) > 3) || usable.find(colored) || team.colors[0];
  const accent = legible(lead, 4.5);
  const fill = contrast(lead, BASE) >= 1.7 ? lead : legible(lead, 2.4);
  const onFill = contrast(fill, '#ffffff') >= 4.5 || contrast(fill, '#ffffff') >= contrast(fill, BASE) ? '#ffffff' : BASE;
  const p = { accent, fill, onFill };
  cache.set(team.id, p);
  return p;
}

export function applyPalette(el, team) {
  const p = palette(team);
  el.style.setProperty('--accent', p.accent);
  el.style.setProperty('--fill', p.fill);
  el.style.setProperty('--on-fill', p.onFill);
}
