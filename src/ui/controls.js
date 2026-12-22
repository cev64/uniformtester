// Keyboard and gamepad: the same handful of commands from either.
const KEYS = {
  ArrowUp: ['row', -1], ArrowDown: ['row', 1], ArrowLeft: ['option', -1], ArrowRight: ['option', 1],
  '[': ['team', -1], ']': ['team', 1], x: ['side'], t: ['teams'], r: ['random'], v: ['angle'], s: ['spin'], m: ['mode'], '?': ['about'],
};
// Standard mapping: A/B/X/Y 0-3, shoulders 4-5, triggers 6-7, D-pad 12-15
const PAD = { 12: ['row', -1], 13: ['row', 1], 14: ['option', -1], 15: ['option', 1], 4: ['team', -1], 5: ['team', 1], 2: ['side'], 3: ['random'], 9: ['mode'], 11: ['angle'] };

export function bindControls(run) {
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.target.matches?.('input, textarea')) { if (e.key === 'Escape' || e.key === 'Enter') e.target.blur(); return; }
    const cmd = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!cmd) return;
    e.preventDefault();
    run(...cmd);
  });

  const held = {};
  let raf = 0;
  const poll = () => {
    const pad = [...(navigator.getGamepads?.() || [])].find((p) => p?.connected);
    if (!pad) { raf = 0; return; }
    const now = performance.now();
    for (const [i, cmd] of Object.entries(PAD)) {
      if (!pad.buttons[i]?.pressed) { held[i] = 0; continue; }
      // fire on press, then repeat after a pause while held (directions only)
      if (!held[i] || (now > held[i] && Number(i) >= 12)) {
        held[i] = now + (held[i] ? 140 : 420);
        if (!document.querySelector('dialog[open]')) run(...cmd);
      }
    }
    raf = requestAnimationFrame(poll);
  };
  window.addEventListener('gamepadconnected', () => { raf ||= requestAnimationFrame(poll); });
}
