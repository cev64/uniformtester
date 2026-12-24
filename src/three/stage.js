import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Player } from './player.js';
import { buildEnvironment } from './stage-env.js';
import { StageSet } from './stage-set.js';
import { StagePost, untone } from './stage-post.js';
import { softShadows, TAPS } from './stage-shadow.js';
import { LEVELS, STILL, RES, quality, guessLevel, FrameWatch } from './stage-quality.js';

// ─── cameras ──────────────────────────────────────────────────────────
//
// A view is theta (0 = facing the player, + = his left), phi (from straight
// up), target and r. r says how much of the player fills the frame: the
// height you would see from r metres through a 28° lens. The camera itself is
// a longer 20° lens standing further back. `w` is the width (m) that has to
// stay in frame on narrow viewports.

const FOV = 20;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const REF = Math.tan(THREE.MathUtils.degToRad(14));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const BODY = { r: 4.75, target: V(0, 0.965, 0), w: 1.22 };

export const VIEWS = {
  front: { theta: 0, phi: 1.52, ...BODY },
  side: { theta: Math.PI / 2, phi: 1.52, ...BODY, w: 0.95 },
  back: { theta: Math.PI, phi: 1.52, ...BODY },
  three: { theta: 0.58, phi: 1.5, ...BODY },
  helmet: { theta: 0.72, phi: 1.47, r: 1.12, target: V(0, 1.735, 0.03), w: 0.44 },
  helmetside: { theta: Math.PI / 2, phi: 1.52, r: 1.12, target: V(0, 1.735, 0.05), w: 0.46 },
  chest: { theta: 0.22, phi: 1.5, r: 1.95, target: V(0, 1.36, 0), w: 0.8 },
  shoulder: { theta: 1.0, phi: 1.24, r: 1.45, target: V(0.13, 1.47, 0), w: 0.55 },
  feet: { theta: 0.66, phi: 1.36, r: 1.35, target: V(0, 0.17, 0.02), w: 0.56 },
};

export const PAGE = '#0a0b0d';
const EXPOSURE = 1.28;
const RIM = new THREE.Color(0xedf3ff), RIM_L = 6.4, RIM_R = 5.2;

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const shortest = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const NO_SHADOW = {
  player: ['eye', 'eyeblack', 'lace', 'stud', 'cleatknit', 'wristband'],
  helmet: ['button', 'clipscrew', 'screw', 'buckle', 'cuppad', 'trim', 'backplate', 'bumper', 'strap', 'pad', 'liner', 'browpad'],
};

// All stages on the page. Two visible side by side pair up into one set.
const LIVE = new Set();

// One self-contained 3D viewport: renderer, lights, set, player, camera.
//
// The camera orbits the player, and the `rig` (lights, environment, set) turns
// with it. On screen the set therefore stands still and the player turns, as
// on a turntable: every side of the uniform gets the same lighting, and two
// stages keep showing one continuous stadium whichever way each player faces.
export class Stage {
  constructor(container, { mirrorStart = false } = {}) {
    this.container = container;
    this.mirrored = mirrorStart;
    if (!LIVE.size) quality.level = guessLevel();

    // the picture is finished in stage-post.js, which has its own antialiasing
    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.autoUpdate = false;     // the pose is fixed: redraw only when the light or outfit moves
    renderer.setClearColor(PAGE, 1);
    renderer.domElement.style.background = PAGE;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;
    this.env = buildEnvironment(renderer);
    scene.environment = this.env.texture;
    scene.environmentIntensity = 1.0;

    this.buildLights();
    const base = untone(PAGE, EXPOSURE);
    this.set = new StageSet(renderer, { base });
    scene.add(this.set.mesh);
    this.post = new StagePost(renderer, { page: PAGE, exposure: EXPOSURE });

    this.player = new Player(renderer);
    this.player.group.visible = false;   // shown once dressed (setUniform)
    scene.add(this.player.group);

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
    this.camera = camera;
    const controls = new OrbitControls(camera, renderer.domElement);
    // Zoom toward whatever is under the cursor (helmet, numbers, cleats...),
    // right-drag / two-finger drag pans. The orbit target is kept inside the
    // player's bounding box and the camera above the floor (see clampView).
    controls.zoomToCursor = true;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.85;
    controls.minDistance = 0.5;
    controls.maxDistance = 24;      // a phone with the options pulled all the way up needs this much
    controls.maxPolarAngle = Math.PI * 0.55;
    controls.addEventListener('start', () => {
      this.tween = null;
      this.view = null;
      this.held = true;
      this.bounds = this.playerBounds();
      this.wake();
      this.onInteract?.();
    });
    controls.addEventListener('end', () => { this.held = false; this.spinWait = 0.9; this.wake(); });
    this.controls = controls;

    this.size = { w: 0, h: 0 };
    this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
    this.insetsTo = { ...this.insets };
    this.shear = 0;
    this.peer = null;
    this.spin = { on: false, speed: 0 };
    this.spinWait = 0;
    this.pulse = { t: 1, v: 0 };
    this.tween = null;
    this.outfit = 0;          // bumps when shadows and occlusion have to be redone
    this.baked = -1;
    this.watch = new FrameWatch();
    this.onQuality = () => this.wake();
    quality.listeners.add(this.onQuality);

    LIVE.add(this);
    this.setView(VIEWS.three, true);

    this.resizeObserver = new ResizeObserver(() => { this.resize(); if (this._running) this.draw(); });
    this.resizeObserver.observe(container);
    this.resize();
    this.onVisible = () => { if (!document.hidden) this.wake(); };
    document.addEventListener('visibilitychange', this.onVisible);

    this.player.ready?.then(() => { this.outfit++; this.wake(1500); });
    this.player.helmet.ready?.then(() => { this.outfit++; this.wake(1500); });

    this.timer = new THREE.Timer();
    this.raf = 0;
    this.awake = 0;
    this._running = true;
    this.wake(1500);
  }

  buildLights() {
    // Positions are in the rig frame: +z toward the camera, +x screen right.
    const rig = this.rig = new THREE.Group();
    this.scene.add(rig);
    const dir = (color, intensity, x, y, z, ty = 1.0) => {
      const l = new THREE.DirectionalLight(color, intensity);
      l.position.set(x, y, z);
      l.target.position.set(0, ty, 0);
      rig.add(l, l.target);
      return l;
    };
    // The key comes from high front right, low enough to rake across the
    // cloth and bring out folds, seams and the thickness of the twill.
    const key = this.key = dir(0xfffdfa, 5.3, 3.4, 4.0, 2.75);
    softShadows(this.renderer, key);
    // Two hard lights from the floodlight banks behind: a clean edge that
    // lifts black uniforms off the black background.
    this.rimL = dir(RIM, RIM_L, -3.3, 3.0, -3.0);
    this.rimR = dir(RIM, RIM_R, 3.5, 2.6, -3.0);
    // What the lit field throws back: diffuse only, so white cloth stays white in the shade and black stays black.
    this.scene.add(new THREE.HemisphereLight(0xf6f8ff, 0xb4b2b0, 0.75));
  }

  // ─── public controls ────────────────────────────────────────────────

  // Whether the stage animates by itself. With `running = false` nothing is
  // drawn until frame() is called, always at full quality and with every
  // transition already finished, so screenshots are reproducible.
  get running() { return this._running; }
  set running(on) {
    this._running = !!on;
    if (on) this.wake(500);
    else { cancelAnimationFrame(this.raf); this.raf = 0; }
  }

  setView(v, instant = false) {
    this.view = v;
    const target = v.target.isVector3 ? v.target.clone() : V(...v.target);
    const theta = this.facing(v.theta);
    const go = { theta, phi: v.phi, r: this.distanceFor(v), target };
    if (instant || !this._running || reducedMotion()) {
      this.tween = null;
      this.place(go);
      this.controls.update();
      this.wake();
      return;
    }
    const s = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    const from = { theta: s.theta, phi: s.phi, r: s.radius, target: this.controls.target.clone() };
    const turn = shortest(theta - from.theta);
    // farther moves take a little longer
    const far = Math.abs(turn) / Math.PI + Math.abs(Math.log(go.r / from.r)) * 0.35;
    this.tween = { from, turn, to: go, t: 0, time: 0.7 + 0.45 * Math.min(1, far) };
    this.bounds = null;
    // no leftover spin from an earlier flick of the mouse
    this.controls._sphericalDelta?.set(0, 0, 0);
    this.controls._panOffset?.set(0, 0, 0);
    this.wake();
  }

  // A turntable with some weight to it: eases in, and coasts to a stop.
  setAutoRotate(on) { this.spin.on = !!on; if (on) this.spinWait = 0; this.wake(); }

  // Area of the canvas covered by floating UI, in CSS px. The player is
  // framed in, and centred on, what is left.
  setInsets({ top = 0, right = 0, bottom = 0, left = 0 } = {}) {
    const to = { top, right, bottom, left };
    if (Object.keys(to).every((k) => to[k] === this.insetsTo[k])) return;
    this.insetsTo = to;
    if (!this._running || !this.drawnOnce || reducedMotion()) { this.insets = { ...to }; this.layout(); this.refit(true); } else this.refit(false);
    for (const s of LIVE) { s.layout(); s.wake(); }
  }

  // Tints the haze and ribbon boards behind the player with team colours.
  setBackdrop(colors) {
    this.backdropSet = true;
    this.set.setBackdrop(colors, !this._running || !this.drawnOnce);
    for (const s of LIVE) s.wake();
  }

  setUniform(team, sel, player) {
    // only an actual change of clothes gets the light sweep, not a new number or skin tone
    const look = [team.id, sel.h, sel.j, sel.p, sel.s].join('|');
    const changed = this.look && this.look !== look;
    this.look = look;
    this.lookTeam = team;
    if (!this.backdropSet) this.set.setBackdrop({ primary: team.colors?.[0], secondary: team.colors?.[1] }, !this.drawnOnce);
    this.wake(900);
    // nobody sees a half-dressed player: he stays hidden until the first uniform is fully on
    const done = Promise.resolve(this.player.ready).then(() => this.player.setUniform(team, sel, player)).then(() => {
      if (look === this.look) this.player.group.visible = true;
      this.outfit++;
      if (changed && look === this.look) this.flash();
      this.wake(900);
      return this.player.helmet.ready;
    }).then(() => { this.outfit++; this.wake(900); });
    this.dressed = done;
    return done;
  }

  // Highlights glide across the player while the floodlights swell for a moment.
  flash() {
    if (!this._running || reducedMotion()) return;
    if (this.pulse.t < 0.25) return;      // already sweeping
    this.pulse = { t: 0, v: 0 };
    this.wake();
  }

  // PNG data URL of the current view, optionally at another size. The two
  // halves of a matchup, taken at the same size, join into one picture.
  snapshot({ width, height } = {}) {
    const live = this.size;
    const w = Math.round(width || live.w || 1200), h = Math.round(height || live.h || 1500);
    if (!(width || height) || !live.w) {
      this.draw({ still: true });
      return this.renderer.domElement.toDataURL('image/png');
    }
    // While the picture is taken both stages of a pair stand at the new size, moved by the same factor.
    const pair = this.peer ? [this, this.peer] : [this];
    const keep = pair.map((s) => ({ s, size: s.size, insets: s.insets, to: s.insetsTo, pos: s.camera.position.clone(), shear: s.shear, bankX: s.bankX }));
    const scale = Math.max(...pair.map((s) => s.snapshotScale(w / h)));
    for (const s of pair) {
      s.size = { w, h };
      s.insets = s.insetsTo = { top: 0, right: 0, bottom: 0, left: 0 };
      s.camera.position.sub(s.controls.target).multiplyScalar(scale).add(s.controls.target);
      s.camera.position.y = Math.max(0.045, s.camera.position.y);
      s.project();
      s.stand(this.peer ? (s.side * w) / 2 : 0, this.peer ? w : w / 2);
    }
    this.draw({ still: true, ratio: 1 });
    const url = this.renderer.domElement.toDataURL('image/png');
    for (const k of keep) {
      Object.assign(k.s, { size: k.size, insets: k.insets, insetsTo: k.to, shear: k.shear, bankX: k.bankX });
      k.s.camera.position.copy(k.pos);
      k.s.project();
    }
    this.draw({ still: true });
    return url;
  }

  // How much further back a picture of this shape has to stand to show the
  // part of the player that is in the free area now, without any UI over it.
  snapshotScale(aspect) {
    const f = this.free(), { h } = this.size;
    const d = this.camera.position.distanceTo(this.controls.target);
    const subject = (this.view?.w ?? BODY.w) / (2 * TAN * d);      // his width as a share of the frame height
    return Math.max(f.h / h, Math.min(f.w / h, subject) / aspect);
  }

  dispose() {
    this.running = false;
    LIVE.delete(this);
    quality.listeners.delete(this.onQuality);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.player.disposeUniform();
    this.set.dispose();
    this.post.dispose();
    this.env.dispose();
    this.key.shadow.map?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    for (const s of LIVE) { s.layout(); s.wake(); }
  }

  // ─── framing ────────────────────────────────────────────────────────

  // the part of the canvas not covered by UI (never less than a third of it)
  free(insets = this.insets) {
    const { w, h } = this.size;
    let { top, right, bottom, left } = insets;
    const kx = Math.min(1, (w * 0.66) / Math.max(1, left + right)), ky = Math.min(1, (h * 0.66) / Math.max(1, top + bottom));
    left *= kx; right *= kx; top *= ky; bottom *= ky;
    return { w: w - left - right, h: h - top - bottom, dx: (left - right) / 2, dy: (top - bottom) / 2 };
  }

  // camera distance at which a view fills the free area
  distanceFor(v) {
    const { h } = this.size;
    if (!h) return (v.r * REF) / TAN;
    const f = this.free(this.insetsTo);
    const H = 2 * v.r * REF;
    // in a narrow column (a matchup on a phone) the player may come closer to its edges
    const W = v.w === BODY.w && this.size.w < h * 0.45 ? 0.96 : v.w ?? H * 0.46;
    // with UI above and below there is no need for as much headroom
    const crowded = 1 - 0.07 * Math.min(1, (1 - f.h / h) * 4);
    return Math.max((H * crowded * h) / f.h, (W * h) / f.w) / (2 * TAN);
  }

  // In a matchup the players turn toward each other: the one on the left faces right.
  facing(theta) {
    if (!this.peer) return theta;
    const s = this.side < 0 ? -1 : 1;
    const a = Math.abs(shortest(theta));
    if (a < 0.1) return s * 0.24;
    if (a > Math.PI - 0.1) return s * (Math.PI - 0.24);
    return s * (a > 0.4 && a < 0.65 ? 0.5 : a);
  }

  place({ theta, phi, r, target }) {
    this.camera.position.setFromSphericalCoords(r, phi, theta).add(target);
    this.controls.target.copy(target);
    this.camera.lookAt(target);
  }

  // re-frame the current preset after the canvas, its insets or the pairing changed
  refit(instant) {
    if (!this.view) return;
    if (this.tween && !instant) { Object.assign(this.tween.to, { r: this.distanceFor(this.view) }); this.wake(); return; }
    const s = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    const r = this.distanceFor(this.view);
    if (instant) { this.camera.position.sub(this.controls.target).multiplyScalar(r / s.radius).add(this.controls.target); this.controls.update(); return; }
    if (Math.abs(r / s.radius - 1) < 1e-3) return;
    const at = { theta: s.theta, phi: s.phi, target: this.controls.target.clone() };
    this.tween = { from: { ...at, r: s.radius }, turn: 0, to: { ...at, r }, t: 0, time: 0.45 };
    this.wake();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) {
      this.size = { w: 0, h: 0 };
      for (const s of LIVE) if (s !== this) { s.layout(); s.wake(); }
      return;
    }
    if (w === this.size.w && h === this.size.h) { this.layout(); this.wake(); return; }
    this.size = { w, h };
    this.layout();
    this.refit(true);
    for (const s of LIVE) if (s !== this) { s.layout(); s.wake(); }
    this.wake();
  }

  // projection for the canvas and the UI over it
  project() {
    const { w, h } = this.size, f = this.free();
    this.camera.aspect = w / h;
    this.camera.fov = FOV;
    if (f.dx || f.dy) this.camera.setViewOffset(w, h, -f.dx, -f.dy, w, h);
    else if (this.camera.view) this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  // Where this player stands in the set: `offset` px from the middle of the
  // picture, which reaches `reach` px from there to its edge.
  stand(offset, reach) {
    const { h } = this.size;
    this.shear = offset / (h / 2 / TAN);
    // floodlight banks near the edges of the picture, as seen in the full-body views
    this.bankX = THREE.MathUtils.clamp((reach / (h / 2)) * TAN * (this.distanceFor(VIEWS.front) + 15) * 0.70, 2.0, 8.0);
  }

  // Projection, and the pairing with a stage next to this one.
  layout() {
    const { w, h } = this.size;
    if (!w || !h) { this.peer = null; return; }
    this.project();
    const f = this.free();
    const was = this.peer ? this.side : 0;
    this.peer = null;
    const box = this.container.getBoundingClientRect();
    for (const o of LIVE) {
      if (o === this || !o.size.w) continue;
      const b = o.container.getBoundingClientRect();
      const overlap = Math.min(box.bottom, b.bottom) - Math.max(box.top, b.top);
      const gap = Math.max(b.left - box.right, box.left - b.right);
      if (b.width && overlap > 0.8 * Math.min(box.height, b.height) && gap > -4 && gap < 40) { this.peer = o; this.side = box.left < b.left ? -1 : 1; }
    }
    // where the shared camera would be: midway between the two players
    this.screenX = box.left + w / 2 + f.dx;
    let offset = 0, reach = f.w / 2;
    if (this.peer) {
      const g = this.peer.free(), b = this.peer.container.getBoundingClientRect();
      const other = b.left + this.peer.size.w / 2 + g.dx;
      offset = (this.screenX - other) / 2;
      reach = Math.abs(this.screenX - other);
    }
    this.stand(offset, reach);
    // a new pairing starts from matching cameras, whatever the user was looking at before
    if (was !== (this.peer ? this.side : 0)) {
      const v = this.view || (this.peer ? VIEWS.three : null);
      if (v) this.setView(v, !this.drawnOnce);
    }
  }

  // The player's box (with a little margin); a fixed box until the model loads.
  playerBounds() {
    const b = new THREE.Box3();
    if (this.player.loaded) b.setFromObject(this.player.group);
    if (b.isEmpty() || b.max.y < 1) b.set(V(-0.45, 0, -0.35), V(0.45, 1.95, 0.35));
    b.min.y = Math.max(b.min.y, 0.03);
    return b.expandByScalar(0.03);
  }

  // Keep the orbit target on the player and the camera above the floor.
  clampView() {
    if (!this.bounds) return;
    const t = this.controls.target, cam = this.camera.position;
    const c = t.clone().clamp(this.bounds.min, this.bounds.max);
    if (!c.equals(t)) { cam.add(c.clone().sub(t)); t.copy(c); }
    if (cam.y < 0.045) cam.y = 0.045;
  }

  // ─── the loop ───────────────────────────────────────────────────────

  // Draw for at least `ms` more. The loop stops by itself once nothing moves.
  wake(ms = 250) {
    this.awake = Math.max(this.awake || 0, performance.now() + ms);
    if (this.raf || !this._running) return;
    this.lastTime = 0;
    this.raf = requestAnimationFrame((t) => this.loop(t));
  }

  loop(now) {
    this.raf = 0;
    if (!this._running) return;
    if (!this.size.w || document.hidden) return;       // hidden: wakes again on resize / visibility
    const dt = this.lastTime ? Math.min(0.1, (now - this.lastTime) / 1000) : 1 / 60;
    const moving = this.step(dt);
    const busy = moving || this.held || performance.now() < this.awake;
    if (busy) {
      if (this.lastTime) this.watch.tick(now - this.lastTime); else this.watch.reset();
      this.lastTime = now;
      this.draw();
      this.raf = requestAnimationFrame((t) => this.loop(t));
    } else {
      this.lastTime = 0;
      if (!this.stillDrawn) this.draw({ still: true });
    }
  }

  // Advances every animation by dt seconds; true while something still moves.
  step(dt) {
    let moving = false;
    const cam = this.camera, ctl = this.controls;
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + dt / tw.time);
      const e = ease(tw.t), a = tw.from, b = tw.to;
      // along an arc around the player rather than cutting through him
      this.place({ theta: a.theta + tw.turn * e, phi: a.phi + (b.phi - a.phi) * e, r: a.r * (b.r / a.r) ** e, target: a.target.clone().lerp(b.target, e) });
      if (tw.t >= 1) this.tween = null;
      moving = true;
    }
    // turntable
    this.spinWait = Math.max(0, this.spinWait - dt);
    const goal = this.spin.on && !this.held && !this.tween && !this.spinWait ? 0.42 : 0;
    this.spin.speed += (goal - this.spin.speed) * (1 - Math.exp(-dt / (this.held ? 0.08 : 0.55)));
    if (!goal && Math.abs(this.spin.speed) < 0.004) this.spin.speed = 0;
    if (this.spin.speed) {
      const up = V(0, 1, 0), da = this.spin.speed * dt;
      cam.position.applyAxisAngle(up, da);
      ctl.target.applyAxisAngle(up, da);
      moving = true;
    }
    if (this.spin.on) moving = true;
    if (ctl.update(dt)) moving = true;
    if (!this.tween) this.clampView();

    // insets glide with the UI panels
    const I = this.insets, to = this.insetsTo;
    let gap = 0;
    const k = 1 - Math.exp(-dt / 0.11);
    for (const s of ['top', 'right', 'bottom', 'left']) { I[s] += (to[s] - I[s]) * k; gap = Math.max(gap, Math.abs(to[s] - I[s])); }
    if (gap > 0) {
      if (gap < 0.3) Object.assign(I, to);
      this.layout();
      this.peer?.layout();
      this.peer?.wake();
      moving = true;
    }
    if (this.set.stepTint(dt, false)) { moving = true; this.peer?.wake(); }
    if (this.pulse.t < 1) {
      this.pulse.t = Math.min(1, this.pulse.t + dt / 0.95);
      moving = true;
    }
    return moving;
  }

  // One frame, drawn by hand (see `running`).
  frame() {
    if (this._running) { this.draw(); return; }
    this.tween = null;
    this.pulse.t = 1;
    this.spin.speed = 0;
    this.insets = { ...this.insetsTo };
    this.controls.update();
    this.clampView();
    const worn = this.player.pending?.[0];      // dressed directly by a script: tint for that team
    if (worn?.colors && worn !== this.wornTeam) { this.wornTeam = worn; if (this.lookTeam !== worn) this.set.setBackdrop({ primary: worn.colors[0], secondary: worn.colors[1] }); }
    this.set.stepTint(0, true);
    this.outfit++;          // the outfit may have been changed behind our back
    this.draw({ still: true });
  }

  draw({ still = false, ratio = null } = {}) {
    const { w, h } = this.size;
    if (!w || !h) return;
    const r = this.renderer;
    const q = still ? STILL : LEVELS[quality.level];
    const pr = ratio ?? q.scale * Math.min(window.devicePixelRatio || 1, RES.dpr, Math.sqrt(RES.pixels / (w * h)));
    const pw = Math.max(1, Math.round(w * pr)), ph = Math.max(1, Math.round(h * pr));
    if (r.domElement.width !== pw || r.domElement.height !== ph) {
      r.setPixelRatio(1);
      r.setSize(pw, ph, false);
    }
    if (this.lastQ !== q) { this.post.trim(q); this.lastQ = q; }
    r.transmissionResolutionScale = q.transmission;
    this.key.shadow.radius = still ? TAPS.still : TAPS.moving[quality.level];

    // the rig follows the camera around the player
    const az = this.controls.getAzimuthalAngle();
    this.camera.updateMatrixWorld();
    const p = this.pulse.t < 1 ? Math.sin(Math.PI * this.pulse.t) ** 2 : 0;
    this.rig.rotation.y = az;
    this.rig.updateMatrixWorld(true);
    // during a change of clothes the reflections sweep across him and the rims flare
    const sweep = this.pulse.t < 1 ? (1 - ease(this.pulse.t)) * -1.15 : 0;
    this.scene.environmentRotation.y = az + sweep;
    this.rimL.intensity = RIM_L * (1 + 0.9 * p);
    this.rimR.intensity = RIM_R * (1 + 0.9 * p);
    // the coloured haze behind him spills a little into the edge light
    const haze = this.set.tint.a, peak = Math.max(haze.r, haze.g, haze.b, 1e-3);
    this.rimL.color.setRGB(haze.r / peak, haze.g / peak, haze.b / peak).lerp(RIM, 0.86);
    this.rimR.color.copy(this.rimL.color);

    this.prune(still);
    const shadowKey = `${az.toFixed(4)}|${this.outfit}`;
    // while he turns on a slower device, every other frame reuses the last shadow map
    this.odd = !this.odd;
    if (shadowKey !== this.shadowKey && (still || quality.level < 1 || this.odd)) { this.shadowKey = shadowKey; r.shadowMap.needsUpdate = true; }
    if (this.player.loaded && this.baked !== this.outfit) {
      this.baked = this.outfit;
      this.scene.updateMatrixWorld();
      this.set.bakeOcclusion(this.scene);
    }

    const local = this.camera.position.clone().applyMatrix4(new THREE.Matrix4().copy(this.rig.matrixWorld).invert());
    let spots = new THREE.Vector4(this.shear * local.z, 0, 0, 0), peerTint = null;
    if (this.peer) {
      const o = this.peer, oz = o.camera.position.distanceTo(V(0, o.camera.position.y, 0));
      spots.y = o.shear * oz;
      peerTint = o.set.tint;
    }
    // looking down at the shoes, or from the side of the frame, there is floor to reflect in
    const reflect = q.reflect > 0 && this.player.loaded && this.player.group.visible && this.set.reflectionInView(this.camera);
    if (reflect) this.set.renderReflection(this.scene, this.camera, this.player, pw, ph, q.reflect);
    this.set.update({ camera: this.camera, rig: this.rig, key: this.key, shear: this.shear, spots, peerTint, pulse: p, bankX: this.bankX, reflect });
    this.post.key.copy(this.key.position).normalize().transformDirection(this.rig.matrixWorld).transformDirection(this.camera.matrixWorldInverse);
    this.frameEdges();
    this.post.render(this.scene, this.camera, pw, ph, q);
    this.drawnOnce = true;
    this.stillDrawn = still;
    // the neighbour draws part of this player's light, and opens or closes the seam between them
    const t = this.set.tint.a, shared = [this.controls.getDistance(), this.camera.position.y, this.shear, t.r, t.g, t.b].map((x) => x.toFixed(3)).join();
    if (shared !== this.shared) { this.shared = shared; this.peer?.wake(80); }
  }

  // Leaves out work nobody can see.
  prune(still) {
    const { player } = this, { helmet } = player;
    // shadows: only parts with an outline of their own (the rest sit flat on, or inside, a bigger caster)
    if (this.pruned !== this.outfit && player.loaded && helmet.loaded) {
      this.pruned = this.outfit;
      for (const [parts, names] of [[player.meshes, NO_SHADOW.player], [helmet.parts, NO_SHADOW.helmet]]) {
        for (const k of names) for (const o of parts?.[k] || []) o.castShadow = false;
      }
      this.glass = Object.values(helmet.mats || {}).filter((m) => m.transmission > 0 || m.userData.glass);
    }
    // see-through plastic: refraction redraws the whole player, so it is kept for a still close-up
    const near = still && this.camera.position.distanceTo(helmet.group.position) < 3;
    for (const m of this.glass || []) {
      m.userData.glass ||= { transmission: m.transmission, opacity: m.opacity };
      const g = m.userData.glass, on = near ? g.transmission : 0;
      if (m.transmission !== on) { m.transmission = on; m.opacity = near ? g.opacity : g.opacity * (1 - 0.55 * g.transmission); }
    }
  }

  // Fades to the page colour. In a matchup the shared edge stays open unless
  // the two cameras differ (one zoomed in), when the seam is melted instead.
  frameEdges() {
    const F = this.post.m.final.uniforms;
    let l = 0, r = 0;
    const wl = 0.11, wr = 0.11;
    if (this.peer) {
      const a = this.camera.position, b = this.peer.camera.position;
      const da = this.controls.getDistance(), db = this.peer.controls.getDistance();
      const off = Math.min(1, Math.abs(Math.log(da / db)) * 2.5 + Math.abs(a.y - b.y) * 0.9 + Math.abs(this.controls.getPolarAngle() - this.peer.controls.getPolarAngle()) * 3);
      if (this.side < 0) r = off; else l = off;
    }
    F.uEdge.value.set(wl, wr, 0.13, 0.08);
    F.uEdgeAmt.value.set(l, r, 0.6, 0.5);
  }
}
