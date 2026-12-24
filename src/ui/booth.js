// The photo booth: renders product shots of single garments and of whole
// looks from the same 3D player the stage uses, so every stripe, number and
// logo in a thumbnail is the real one. One small off-screen renderer, one
// dressing at a time.
import * as THREE from 'three';
import { buildEnvironment } from '../three/stage-env.js';
import { Player } from '../three/player.js';

// Meshes that make up each shot, by the material keys of player.js / helmet.js
const PARTS = {
  j: ['jersey', 'sleeve', 'collar'],
  p: ['pants', 'belt', 'beltloop'],
  s: ['socks', 'cleat', 'cleatknit', 'sole', 'stud', 'lace'],
};

// Camera direction for each shot: yaw and pitch in radians, plus the margin around the subject
const SHOTS = {
  h: { yaw: 1.02, pitch: 0.06, pad: 1.04 },
  j: { yaw: 0.3, pitch: 0.08, pad: 1.03 },
  p: { yaw: 0.98, pitch: 0.02, pad: 1.03 },
  s: { yaw: 0.95, pitch: 0.14, pad: 1.05 },
  look: { yaw: 0.42, pitch: 0.05, pad: 1.02 },
};

export const SIZES = { h: [216, 216], j: [216, 216], p: [216, 216], s: [216, 216], look: [216, 236] };

const FOV = 11;

export class Booth {
  constructor() {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    // the stage's studio, with a softer key and more fill: small pictures have to read at a glance
    scene.environment = buildEnvironment(renderer).texture;
    scene.environmentIntensity = 1.7;
    const light = (hex, k, x, y, z) => {
      const l = new THREE.DirectionalLight(hex, k);
      l.position.set(x, y, z);
      this.rig.add(l);
    };
    this.rig = new THREE.Group();
    scene.add(this.rig);
    light(0xfffdfa, 3.1, 3.1, 3.4, 3.4);
    light(0xf4f7ff, 0.55, -3, 1.2, 3.2);
    light(0xedf3ff, 4.2, -3.5, 2.8, -2.7);
    light(0xedf3ff, 3.4, 3.5, 2.6, -3);
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
    this.player = new Player(renderer);
    scene.add(this.player.group);
  }

  get ready() { return this.player.ready.then(() => this.player.helmet.ready); }

  async dress(team, sel, player) {
    await this.ready;
    await this.player.setUniform(team, sel, player);
    await this.player.helmet.set(...this.player.helmet.pending);
  }

  // Show only the parts of one shot; returns the box that frames it.
  isolate(kind) {
    const p = this.player;
    const all = Object.entries(p.meshes);
    const helmet = p.helmet.group;
    this.hidden = [];
    const hide = (o) => { if (o.visible) { o.visible = false; this.hidden.push(o); } };
    const box = new THREE.Box3();
    if (kind === 'look') {
      // helmet to mid-calf: big enough to read, with the socks still in the picture
      box.setFromObject(p.group);
      box.min.y = 0.3;
      return box;
    }
    if (kind === 'h') {
      for (const [, list] of all) list.forEach(hide);
      p.decals.forEach(hide);
      return box.setFromObject(helmet);
    }
    hide(helmet);
    const keep = new Set(PARTS[kind]);
    for (const [key, list] of all) for (const o of list) { if (!keep.has(key)) hide(o); else if (o.visible) box.expandByObject(o); }
    // decals live beside the garments: keep the ones that sit inside this shot
    const mid = new THREE.Vector3(), grown = box.clone().expandByScalar(0.01), b = new THREE.Box3();
    const waist = p.meta.constants.waist;
    for (const d of p.decals) {
      b.setFromObject(d).getCenter(mid);
      const own = grown.containsPoint(mid) && (kind !== 'j' || mid.y > waist) && (kind !== 'p' || mid.y < waist);
      if (!own) hide(d);
    }
    return box;
  }

  // Render one shot into a new canvas
  shoot(kind) {
    const [w, h] = SIZES[kind];
    const { yaw, pitch, pad } = SHOTS[kind];
    const box = this.isolate(kind);
    const cam = this.camera;
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // fit the box's silhouette from this direction
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const up = new THREE.Vector3().crossVectors(dir, right);
    const c = box.getCenter(new THREE.Vector3());
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
      const x = v.dot(right), y = v.dot(up);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    c.addScaledVector(right, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2);
    const aspect = w / h;
    const half = Math.max((y1 - y0) / 2, (x1 - x0) / 2 / aspect) * pad;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.position.copy(c).addScaledVector(dir, half / Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
    cam.up.set(0, 1, 0);
    cam.lookAt(c);
    // the lamps stand around the camera, as on the stage
    this.rig.rotation.y = this.scene.environmentRotation.y = yaw;
    this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, cam);
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    out.getContext('2d').drawImage(this.renderer.domElement, 0, 0);
    for (const o of this.hidden) o.visible = true;
    this.hidden = [];
    return out;
  }

  dispose() {
    this.player.disposeUniform();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
  }
}
