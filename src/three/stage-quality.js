// Rendering quality, chosen at run time.
//
// The page starts at a level guessed from the device, times real frames while
// something is moving, and steps down when they are slow. A frame that will
// stay on screen (nothing moving) is always drawn at the top level, as are the
// manual frames taken with `stage.running = false`.

// frames that will be looked at rather than animated
export const STILL = { dpr: 2, pixels: 7e6, samples: 4, ao: true, bloom: true, reflect: 0.5, transmission: 0.6 };

export const LEVELS = [
  { dpr: 2, pixels: 3.4e6, samples: 4, ao: true, bloom: true, reflect: 0.5, transmission: 0.5 },
  { dpr: 1.5, pixels: 2.4e6, samples: 4, ao: true, bloom: true, reflect: 0.4, transmission: 0.35 },
  { dpr: 1.25, pixels: 1.5e6, samples: 4, ao: false, bloom: true, reflect: 0.33, transmission: 0.25 },
  { dpr: 1, pixels: 0.8e6, samples: 2, ao: false, bloom: false, reflect: 0, transmission: 0.2 },
];

// shared by all stages: two of them on a page compete for the same GPU
export const quality = {
  level: 0,
  listeners: new Set(),
  set(l) {
    l = Math.max(0, Math.min(LEVELS.length - 1, l));
    if (l === this.level) return;
    this.level = l;
    for (const f of this.listeners) f();
  },
};

export function guessLevel() {
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
  const touch = matchMedia?.('(pointer: coarse)').matches;
  if (mem <= 2 || cores <= 2) return 2;
  return touch || mem <= 4 ? 1 : 0;
}

// Watches the time between consecutive animated frames.
export class FrameWatch {
  constructor() { this.reset(); this.ups = 0; }
  reset() { this.n = 0; this.sum = 0; this.skip = 6; }     // the first frames after a change compile shaders and allocate
  // dt in ms between two frames that both drew something
  tick(dt) {
    if (dt > 350) {
      // once is a stall (tab switch, texture painting); again and again is a very slow GPU
      const stalls = (this.stalls || 0) + 1;
      this.reset();
      this.stalls = stalls;
      if (stalls >= 4) { this.stalls = 0; quality.set(quality.level + 2); }
      return;
    }
    this.stalls = 0;
    if (this.skip-- > 0) return;
    this.sum += dt;
    if (++this.n < 24 && this.sum < 900) return;
    const avg = this.sum / this.n;
    this.reset();
    if (avg > 45 && quality.level < LEVELS.length - 1) { this.skip = 10; quality.set(quality.level + 2); }
    else if (avg > 21 && quality.level < LEVELS.length - 1) { this.skip = 10; quality.set(quality.level + 1); }
    // one cautious try at going back up, so a passing hiccup is not permanent
    else if (avg < 12.5 && quality.level > 0 && this.ups < 1 && ++this.good > 8) { this.ups++; this.good = 0; quality.set(quality.level - 1); }
    else if (avg >= 12.5) this.good = 0;
  }
  good = 0;
}
