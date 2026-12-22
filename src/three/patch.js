// The Super Bowl patch on the chest.

// The place of the patch on either side of the chest, in the coordinates teams.js uses for chest art:
// metres across from the middle, and down from the base of the neck. Marks a jersey already has there:
const SLOT = { x0: 0.07, x1: 0.17, y0: 0.07, y1: 0.19 };

// Every mark a jersey wears on the chest beside the number: { x (+ = the player's left), y, w }
export function chestMarks(jersey) {
  const out = [], [x, y] = jersey.chestLogoAt || [0.11, 0.16];
  if (jersey.chestLogo) out.push({ x, y, w: jersey.chestLogoSize || 0.07, key: 'chestLogo' });
  if (jersey.chestPatch) out.push({ x, y, w: jersey.chestLogoSize || 0.075, key: 'chestPatch' });
  for (const [i, q] of (jersey.chestPatches || []).entries()) {
    const at = q.at || [-0.11, 0.16];
    out.push({ x: at[0], y: at[1], w: q.size || (q.img ? 0.07 : 0.075), key: `chestPatches.${i}` });
  }
  if (jersey.word?.at === 'left') out.push({ x: 0.12, y: 0.14, w: 0.08, key: 'word' });
  return out;
}

// Which sides of the chest (the player's left and right) already have something where the patch goes.
export function patchClash(jersey) {
  const taken = (s) => chestMarks(jersey).some((m) => {
    if (m.w < 0.03) return false;   // small stars and the like
    const x = m.x * s, r = m.w / 2;
    return x > 0.03 && x + r > SLOT.x0 && x - r < SLOT.x1 && m.y + r * 0.5 > SLOT.y0 && m.y - r * 0.5 < SLOT.y1;
  });
  return { left: taken(1), right: taken(-1) };
}
