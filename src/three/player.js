import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { paintFabricNormal, paintLogo, shade, luminance } from './paint.js';
import { paintTorso, paintSleeveTex, paintPantsTex, paintSocksTex, letteringLayers, eyeCanvas, swooshCanvas, jockTagCanvas, tagCanvas } from './garments.js';
import { collarSpec, yokeCut, paintCollar, collarDetail, collarZones } from './collar.js';
import { fabricMaterial, setFabric, torsoDetail, torsoZones, sleeveDetail, sleeveZones, pantsDetail, pantsZones, sockZones, partShader, softShade } from './fabric.js';
import { castRay, patchNormal, projectDecal } from './project.js';
import { partMaterial, skinMaterial, gloveMaterial, terryNormal, eyeblackAlpha } from './body.js';
import { buildApplique, imageApplique } from './applique.js';
import { Helmet } from './helmet.js';
import { loadLogo, logoKey } from './logos.js';
import { Surface } from './surface.js';
import { numeralLayers, numeralStyle, numeralPattern } from './numerals.js';
import { letterFont } from './fonts.js';
import { letterStyle, plateLayers } from './letters.js';
import { addPatch, loadPatchArt, patchLayout } from './patch.js';
import { asset, loadGLB, loadJSON } from '../assets.js';

// The player: a sculpted athlete (tools/build_player.py → public/models/player.glb)
// dressed with painted garments and decals for numbers, names and logos.

// Photographic skin (MakeHuman CC0 textures) with a tint for in-between tones.
// SKIN_TONES are the swatch colours shown in the UI.
export const SKIN_TONES = ['#7A4B30', '#4E2F1E', '#B98563', '#E2B896'];
const SKIN = [
  { tex: 'dark', tint: '#ffffff' },
  { tex: 'dark', tint: '#9c8a7e' },
  { tex: 'light', tint: '#c9a080' },
  { tex: 'light', tint: '#ffffff' },
];
const skinTex = {};
function skinTexture(kind, aniso) {
  if (!skinTex[kind]) {
    // `ready` resolves when the photo is in (or failed): untextured skin renders jet black
    let done; const ready = new Promise((r) => { done = r; });
    const t = new THREE.TextureLoader().load(asset(`public/models/skin_${kind}.jpg`), () => done(), undefined, () => done());
    t.userData.ready = ready;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso;
    t.flipY = false;   // glTF UVs have their origin at the top left
    skinTex[kind] = t;
  }
  return skinTex[kind];
}
// Tiling skin micro-normal: pores and fine creases from layered periodic
// value noise, repeated many times over the MakeHuman UV layout.
let skinNormalTex = null;
function skinNormal() {
  if (skinNormalTex) return skinNormalTex;
  const N = 256;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const h = new Float32Array(N * N);
  for (const [cells, amp] of [[64, 0.55], [32, 0.3], [16, 0.15]]) {
    const g = Array.from({ length: cells * cells }, rnd);
    const at = (i, j) => g[((j + cells) % cells) * cells + ((i + cells) % cells)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = (x / N) * cells, fy = (y / N) * cells;
      const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
      const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const a = at(i, j) + (at(i + 1, j) - at(i, j)) * su;
      const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
      h[y * N + x] += (a + (b - a) * sv) * amp;
    }
  }
  // pores: small pits
  for (let k = 0; k < 2600; k++) {
    const x = Math.floor(rnd() * N), y = Math.floor(rnd() * N);
    h[y * N + x] -= 0.5;
  }
  const c = document.createElement('canvas'); c.width = c.height = N;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(N, N);
  const H = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * 1.5, dy = (H(x, y + 1) - H(x, y - 1)) * 1.5;
    const l = Math.hypot(dx, dy, 1);
    const o = (y * N + x) * 4;
    img.data[o] = (-dx / l * 0.5 + 0.5) * 255;
    img.data[o + 1] = (-dy / l * 0.5 + 0.5) * 255;
    img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255;
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  skinNormalTex = new THREE.CanvasTexture(c);
  skinNormalTex.wrapS = skinNormalTex.wrapT = THREE.RepeatWrapping;
  skinNormalTex.flipY = false;
  return skinNormalTex;
}

const MODEL_URL = 'public/models/player.glb';
const META_URL = 'public/models/player.json';

// Blender (z-up, facing -y) → three.js (y-up, facing +z)
const B2T = ([x, y, z]) => new THREE.Vector3(x, z, -y);

let fabricNormal = null;
function getFabricNormal() {
  if (!fabricNormal) {
    fabricNormal = new THREE.CanvasTexture(paintFabricNormal());
    fabricNormal.wrapS = fabricNormal.wrapT = THREE.RepeatWrapping;
  }
  return fabricNormal;
}

// Garment cloth: see fabric.js. cm = real size of the UV square, so the
// knit is drawn at its true scale on every garment.
function fabric(opts) {
  return fabricMaterial(opts);
}

const ALBEDO = '#EAEAEA';

// Appliqué finishes: the micro weave and sheen of each kind of decal.
const FINISH = {
  twill: { micro: ['tackle'], microStrength: 1.1, roughness: 0.68, specularIntensity: 0.8, anisotropy: 0.6, anisotropyRotation: Math.PI / 4, sheen: 0.4, sheenRoughness: 0.5, cavity: 0.7, uneven: 0.2 },
  pressed: { micro: ['knit'], microStrength: 0.22, roughness: 0.42, sheen: 0, clearcoat: 0.2, clearcoatRoughness: 0.45, cavity: 0.2, uneven: 0.12 },
  embroidered: { micro: ['satin'], microStrength: 1.2, roughness: 0.55, specularIntensity: 0.6, anisotropy: 0.5, anisotropyRotation: Math.PI / 6, sheen: 0.25, sheenRoughness: 0.4, cavity: 1, uneven: 0.15 },
  print: { micro: ['stretch'], microStrength: 0.7, roughness: 0.78, sheen: 0.45, cavity: 0.6, uneven: 0.35 },
};

// Game pants (Nike Vapor): nylon/spandex stretch twill. A broad, soft sheen
// at grazing angles from the yarns, a weak and wide specular lobe (no
// plastic hot spot), the diagonal twill visible up close. The sheen is tinted
// by the dye; silver (metallic) pants keep a little more lustre.
const PANTS_FINISH = {
  cloth: { microStrength: 1.0, cavity: 0.8, roughness: 0.8, specularIntensity: 0.4, sheen: 0.4, sheenRoughness: 0.7 },
  metallic: { microStrength: 0.9, cavity: 0.7, roughness: 0.66, specularIntensity: 0.65, sheen: 0.7, sheenRoughness: 0.55 },
};
const isMetallicPants = (p) => {
  if (p.finish) return p.finish === 'metallic';
  const hsl = new THREE.Color(p.base).getHSL({});
  return hsl.s < 0.2 && hsl.l > 0.55 && hsl.l < 0.86;
};

// Built appliqués are cached: repainting the same uniform is instant.
const appliqueCache = new Map();
function cached(key, make) {
  if (appliqueCache.has(key)) {
    const v = appliqueCache.get(key);
    appliqueCache.delete(key); appliqueCache.set(key, v);
    return v;
  }
  const v = make();
  appliqueCache.set(key, v);
  if (appliqueCache.size > 56) appliqueCache.delete(appliqueCache.keys().next().value);
  return v;
}

// a tiling normal map at its own repeat (for materials outside fabric())
function repeatNormal(base, repeat) {
  const n = base.clone();
  n.wrapS = n.wrapT = THREE.RepeatWrapping;
  n.repeat.set(repeat[0], repeat[1]);
  n.needsUpdate = true;
  return n;
}

// Optional gear modelled as separate meshes (by material name) and whether
// each is shown by default. Toggle with player.setAccessory(name, on).
export const ACCESSORIES = { wristband: true, eyeblack: true };

function tex(canvas, aniso) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.flipY = false;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// A group of parallel stripes along a curve, for sweep { t: 'stripes' } (Patriots shoulder stripes).
// Drawn in one side's view metres through P ([x, y] → canvas px). The centre line rises vertically
// over the shoulder top at x0 (from far above, so the front and back halves meet on the top of the
// pad) and curves down to its end at [x1, y1]; bands ([colour, cm], inside out) are laid across it
// and cut along a line through the end rising outward by `cut` (m per m), like the sleeve seam.
// Above `crest` (view height just below the top of the pad) it runs straight up, so that both halves are at
// x0 where they meet.
function stripeGroup(ctx, P, [x0, x1, y1], top, bands, cut = 0.25, crest = null) {
  const tot = bands.reduce((a, [, w]) => a + w, 0) / 100;
  // (a group that ends just past the crest still has to run downwards, or its bands swap sides)
  const T = [x0, crest === null ? top : Math.max(crest, y1 + 0.02)], K = [x0, Math.min(y1 + (top - y1) * 0.45, (T[1] + y1) / 2)], E = [x1 + (x1 - x0) * 0.15, y1 - 0.03];
  const at = (t, off) => {
    const u = 1 - t, p = [u * u * T[0] + 2 * u * t * K[0] + t * t * E[0], u * u * T[1] + 2 * u * t * K[1] + t * t * E[1]];
    const d = [2 * u * (K[0] - T[0]) + 2 * t * (E[0] - K[0]), 2 * u * (K[1] - T[1]) + 2 * t * (E[1] - K[1])];
    const l = Math.hypot(...d) || 1;
    return P([p[0] - (d[1] / l) * off, p[1] + (d[0] / l) * off]);
  };
  const above = (off) => P([x0 + off, top + 0.05]);
  ctx.save();
  ctx.beginPath();   // keep what lies above the cut through the end point
  const [ax, ay] = P([x1 - 1, y1 - cut]), [bx, by] = P([x1 + 1, y1 + cut]), [cx, cy] = P([x1 + 1, top + 1]), [dx, dy] = P([x1 - 1, top + 1]);
  ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx, cy); ctx.lineTo(dx, dy); ctx.closePath();
  ctx.clip();
  let o = -tot / 2;
  for (const [col, w] of bands) {
    const a = o, b = o + w / 100 + 0.0008;   // a hair of overlap hides seams between bands
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(...above(a));
    for (let i = 0; i <= 48; i++) ctx.lineTo(...at(i / 48, a));
    for (let i = 48; i >= 0; i--) ctx.lineTo(...at(i / 48, b));
    ctx.lineTo(...above(b));
    ctx.closePath(); ctx.fill();
    o += w / 100;
  }
  ctx.restore();
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
let modelPromise = null;
function loadModel() {
  if (!modelPromise) {
    modelPromise = Promise.all([
      loadGLB(loader, MODEL_URL),
      loadJSON(META_URL),
    ]);
  }
  return modelPromise;
}

// the image mirrored left to right
function flipped(img) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(img, 0, 0);
  return c;
}

// Decals win the depth test by the same real distance (userData.pull, metres toward the camera) near and far. A fixed offset in
// depth units is a tenth of a millimetre close up, and the shirt then showed as specks where a fold turns edge-on
const _c = new THREE.Vector3();
function pull(renderer, scene, camera, geometry, material) {
  if (!camera.isPerspectiveCamera) return;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const z = Math.max(camera.near, -_c.copy(geometry.boundingSphere.center).applyMatrix4(this.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z);
  material.polygonOffsetUnits = -this.userData.pull * ((camera.near * camera.far) / (camera.far - camera.near) / (z * z)) * 2 ** 24;
}

export class Player {
  constructor(renderer) {
    this.renderer = renderer;
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.group = new THREE.Group();
    this.textures = [];
    this.decals = [];
    this.loaded = false;
    this.helmet = new Helmet();
    this.group.add(this.helmet.group);
    this.ready = loadModel().then(([gltf, meta]) => this.install(gltf.scene.clone(true), meta));
  }

  install(root, meta) {
    this.meta = meta;
    const A = this.aniso;
    const pat = meta.pattern;
    const knitN = (r) => repeatNormal(getFabricNormal(), r);
    // the shadow the other leg casts is shown as softly on the shoes as on the socks
    const SHOE = { key: 'shoe', hook: (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', softShade('0.3')); } };
    this.cuts = new Map();                                     // construction maps, by cut
    this.mats = {
      // Vapor body knit, perforated side panels, smooth stretch sleeves. The folds are in the mesh;
      // the maps add only construction: seams, hems, panels
      jersey: fabric({ micro: ['knit', 'perf'], pattern: pat.jersey, seams: true, macro: this.cutMap(torsoDetail, { y: 'v', tack: true }), zone: this.cutMap(torsoZones, { y: 'v', tack: true }),
        microStrength: 0.7, cavity: 0.75, smooth: 0.8, smoothGloss: 0.05, roughness: 0.82, specularIntensity: 0.8, sheen: 0.45, uneven: 0.35, aniso: A }),
      collar: this.collarCloth('fuse', { micro: ['stretch', 'insertMesh'], microStrength: 0.6, cavity: 0.6, perfRough: 0.1 }),
      collarknit: this.collarCloth('knit', { micro: ['collarRib'], microStrength: 0.8, cavity: 0.5 }),
      sleeve: fabric({ micro: ['stretch'], pattern: pat.sleeve, seams: true, macro: sleeveDetail(meta, A), zone: sleeveZones(meta, A),
        microStrength: 0.9, cavity: 0.8, smooth: 0.3, smoothGloss: 0, roughness: 0.78, sheen: 0.45, uneven: 0.35, aniso: A }),
      // game pants: satin stretch twill (finish set per pants in setUniform)
      pants: fabric({ micro: ['pantsTwill'], cm: [54, meta.regions.pants.length * 100], shade: [0.35, 1], seams: true, macro: pantsDetail(meta, A), zone: pantsZones(meta, A), ...PANTS_FINISH.cloth, uneven: 0.35, aniso: A }),
      socks: fabric({ micro: ['rib'], pattern: pat.socks, shade: [0.3, 0.3], zone: sockZones(meta), smooth: 0.5, smoothGloss: 0, microStrength: 1.4, cavity: 0.9, roughness: 0.92, specularIntensity: 0.7, sheen: 0.3, aniso: A }),
      skin: skinMaterial(skinNormal()),
      // synthetic knit upper: soft sheen rather than a patent-leather shine
      cleat: partMaterial({ roughness: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.45, sheen: 0.25, sheenRoughness: 0.5, normalMap: knitN([2.5, 2.5]), normalScale: new THREE.Vector2(0.22, 0.22) }, SHOE),
      sole: partMaterial({ roughness: 0.38, metalness: 0.15, clearcoat: 0.3, clearcoatRoughness: 0.4 }, SHOE),
      // molded TPU studs: a little glossier than the plate
      stud: partMaterial({ roughness: 0.3, clearcoat: 0.45, clearcoatRoughness: 0.3 }),
      // round laces and pull loops: matte braided cord
      lace: partMaterial({ roughness: 0.88, sheen: 0.5, sheenRoughness: 0.6 }, SHOE),
      // knit sock collar of the cleat (sheen colour set per uniform from the cleat colour)
      cleatknit: partMaterial({ roughness: 0.9, sheen: 0.5, sheenRoughness: 0.55, normalMap: knitN([2, 1]), normalScale: new THREE.Vector2(0.8, 0.8) }, SHOE),
      glove: gloveMaterial(knitN([1, 1])),
      eye: new THREE.MeshPhysicalMaterial({ roughness: 0.08, clearcoat: 1, map: tex(eyeCanvas(), this.aniso) }),
      wristband: partMaterial({ color: '#f2f2f0', roughness: 0.95, sheen: 0.8, sheenRoughness: 0.7, sheenColor: new THREE.Color(0.6, 0.6, 0.6), normalMap: repeatNormal(terryNormal(), [3, 1.6]), normalScale: new THREE.Vector2(1, 1) }),
      eyeblack: new THREE.MeshPhysicalMaterial({ color: '#0b0b0c', roughness: 0.62, transparent: true, depthWrite: false, alphaMap: eyeblackAlpha(), polygonOffset: true, polygonOffsetFactor: -2 }),
    };
    this.meshes = {};
    root.traverse((o) => {
      if (!o.isMesh) return;
      const key = o.material.name.split('.')[0];
      if (this.mats[key]) o.material = this.mats[key];
      o.castShadow = key !== 'eyeblack';
      o.receiveShadow = true;
      (this.meshes[key] ||= []).push(o);
    });
    for (const [k, on] of Object.entries(ACCESSORIES)) this.setAccessory(k, on);
    this.group.add(root);

    // Joints (three.js space)
    this.J = Object.fromEntries(Object.entries(meta.joints).map(([k, v]) => [k, B2T(v)]));
    // helmet: brow just above the eyes, shell centred over the skull
    const eyes = this.J['eye.L'].clone().add(this.J['eye.R']).multiplyScalar(0.5);
    this.helmet.group.position.set(0, eyes.y + 0.004, eyes.z - 0.078);
    this.loaded = true;
    if (this.pending) this.setUniform(...this.pending);
  }

  // the construction map of one cut of the torso or the collar; the last few are kept
  cutMap(make, cut) {
    const key = make.name + JSON.stringify(cut), t = this.cuts.get(key) || make(this.meta, cut, this.aniso);
    this.cuts.delete(key); this.cuts.set(key, t);
    if (this.cuts.size > 16) { const [old, x] = this.cuts.entries().next().value; x.dispose(); this.cuts.delete(old); }
    return t;
  }

  collarCloth(type, opts) {
    const { len, rows } = this.meta.collar[type];
    return fabric({ cm: [len, rows], macro: this.cutMap(collarDetail, { type }), zone: this.cutMap(collarZones, { type }), aniso: this.aniso, roughness: 0.8, sheen: 0.4, smooth: 0.55, smoothGloss: 0.04, ...opts });
  }

  setAccessory(name, on) {
    for (const m of this.meshes?.[name] || []) m.visible = !!on;
  }

  disposeUniform() {
    for (const t of this.textures) t.dispose();
    this.textures = [];
    const mats = new Set();
    for (const d of this.decals) { d.geometry.dispose(); mats.add(d.material); d.parent?.remove(d); }
    for (const m of mats) m.dispose();
    this.decals = [];
  }

  async setUniform(team, sel, player) {
    this.pending = [team, sel, player];
    if (!this.loaded) return;
    const token = (this.token = Symbol('uniform'));
    const helmet = team.helmets.find((x) => x.id === sel.h) || team.helmets[0];
    const jersey = team.jerseys.find((x) => x.id === sel.j) || team.jerseys[0];
    const pants = team.pants.find((x) => x.id === sel.p) || team.pants[0];
    const socks = team.socks.find((x) => x.id === sel.s) || team.socks[0];

    // Logos load asynchronously; fetch them before tearing down the current look
    const logoKeys = [jersey.chestLogo, jersey.sleeveLogo, jersey.sleeve?.art?.img, jersey.centerLogo, jersey.shoulder?.img, jersey.seamArt?.img, jersey.word?.img, pants.hipLogo, 'NFL_shield',
      ...[jersey.neckTag, jersey.chestPatches].flat().map((q) => q?.img)].map(logoKey).filter(Boolean);
    const logos = Object.fromEntries(await Promise.all(logoKeys.map(async (k) => [k, await loadLogo(k)])));
    // the chosen patch (a Super Bowl's or the Thanksgiving one): { id, side: 'left' | 'right' } (the player's own side) or null
    const patchArt = player.patch ? await loadPatchArt(player.patch) : null;
    await skinTexture((SKIN[player.skin ?? 0] || SKIN[0]).tex, this.aniso).userData.ready;
    if (token !== this.token) return;

    this.disposeUniform();
    const T = (c) => { const t = tex(c, this.aniso); this.textures.push(t); return t; };
    const m = this.mats, meta = this.meta;

    // where the cloth sits on the body, for graphics that follow the armhole or the neck
    this.surface ||= new Surface(this.meshes, meta, this.group);
    m.jersey.map = T(paintTorso(jersey, meta, this.surface));
    m.sleeve.map = T(paintSleeveTex(jersey, meta, this.surface, logos));
    m.pants.map = T(paintPantsTex(pants, meta));
    m.socks.map = T(paintSocksTex(socks, meta, pants.base));
    {
      const metallic = isMetallicPants(pants), f = PANTS_FINISH[metallic ? 'metallic' : 'cloth'];
      for (const k of ['roughness', 'specularIntensity', 'sheen', 'sheenRoughness']) m.pants[k] = f[k];
      setFabric(m.pants, f);
      // neutral here: the shader dyes the sheen with the colour of the cloth at each point (fabric.js)
      const base = new THREE.Color(pants.base);
      m.pants.sheenColor.setScalar(metallic ? 0.6 : 0.4 * Math.max(0.35, base.r, base.g, base.b));
    }
    // cloth never reflects all the light: keep whites a touch below 1 so shading reads on them
    for (const k of ['jersey', 'sleeve', 'pants', 'socks']) { m[k].color.set(ALBEDO); m[k].needsUpdate = true; }

    // the collar this jersey has: the F.U.S.E. band with its insert, or the older rib-knit one
    const collar = collarSpec(jersey), cm = collar.type === 'knit' ? 'collarknit' : 'collar';
    for (const k of ['collar', 'collarknit']) for (const o of this.meshes[k] || []) o.visible = k === cm;
    this.collar = this.meshes[cm] || [];
    m[cm].map = T(paintCollar(jersey, meta));
    m[cm].color.set(ALBEDO);
    if (cm === 'collar') setFabric(m.collar, { micro: [collar.rib ? 'collarRib' : 'stretch', 'insertMesh'] });
    // its seams, and the yoke the jersey is cut with
    const { type, front } = collar;
    m[cm].normalMap = this.cutMap(collarDetail, { type, front, back: collar.back?.w });
    m[cm].userData.fabric.uZone.value = this.cutMap(collarZones, { type, front });
    m[cm].needsUpdate = true;
    const cut = yokeCut(jersey, meta);
    m.jersey.normalMap = this.cutMap(torsoDetail, cut);
    m.jersey.userData.fabric.uZone.value = this.cutMap(torsoZones, cut);

    const sk = SKIN[player.skin ?? 0] || SKIN[0];
    m.skin.map = skinTexture(sk.tex, this.aniso);
    m.skin.color.set(sk.tint);
    m.skin.needsUpdate = true;
    const glove = player.gloves === 'white' ? '#F4F4F4' : player.gloves === 'black' ? '#141414' : jersey.base;
    m.glove.color.set(glove);
    // white palm on dark gloves, black on light and bright ones; the pull tab and stitching match it
    const L = luminance(glove), light = L > 0.35;
    const accent = L < 0.09 ? '#E9EAEB' : '#101113';
    const G = m.glove.userData.u;
    G.uPalm.value.set(accent);
    G.uTrim.value.set(light ? shade(glove, -0.12) : L < 0.02 ? '#26272A' : shade(glove, 0.12));
    G.uTab.value.set(L > 0.6 ? '#101113' : '#F1F1F1');
    const cleat = player.cleats === 'auto'
      ? (luminance(socks.base) > 0.5 ? '#F2F2F2' : '#151515')
      : player.cleats === 'white' ? '#F2F2F2' : player.cleats === 'black' ? '#151515' : team.colors[0];
    m.cleat.color.set(cleat);
    // light cleats get a silver plate (as Nike's white Vapors), dark ones a near-black plate
    m.sole.color.set(luminance(cleat) > 0.5 ? '#B9BCC1' : '#1E1F21');
    m.stud.color.set(luminance(cleat) > 0.5 ? '#A9ACB2' : '#18191B');
    m.cleat.sheenColor.set(cleat); m.cleat.clearcoat = luminance(cleat) < 0.5 ? 0.1 : 0.18;
    // laces and the knit sock collar are dyed to match the upper: their sheen
    // follows the cleat colour (a fixed grey sheen washed black knit out to grey)
    const dark = luminance(cleat) < 0.5;
    for (const k of ['lace', 'cleatknit']) {
      m[k].color.set(cleat);
      m[k].sheenColor.set(cleat).lerp(new THREE.Color(1, 1, 1), dark ? 0.06 : 0);
    }

    this.placeDecals(team, jersey, pants, player, logos, cleat, patchArt);
    // resolves once the helmet is painted too (after its own model has loaded)
    await this.helmet.ready;
    if (token !== this.token) return;
    await this.helmet.set(helmet, { ...player, font: helmet.numFont || jersey.font || team.font });
  }

  // ─── decals ─────────────────────────────────────────────────────────

  // everything here is in the group's own space, so placement doesn't depend on where the player stands
  raycast(meshes, origin, dir) {
    return castRay(meshes, this.group, origin, dir);
  }

  // Projects a decal onto the meshes at a hit. With `finish` (an appliqué
  // style) the decal gets the cloth material for that finish and `normal`
  // as its relief map; otherwise a plain printed material.
  // `axis` projects along a fixed world direction instead of the hit face's normal; `order` is the renderOrder.
  // `inside` draws on the inner face of the cloth (seen through the neck opening): the decal is
  // oriented along `axis` but kept on triangles facing the other way, and rendered back-side.
  decal(meshes, hit, width, height, texture, { up = new THREE.Vector3(0, 1, 0), depth = 0.18, rough = 0.6, minDot = 0.35, finish = null, normal = null, axis = null, order = 2, inside = false, cut = null, wrap = 0 } = {}) {
    if (!hit || !texture) return;
    // aimed along the cloth's mean direction under the decal, not one fold's
    const n = axis ? axis.clone().normalize() : patchNormal(meshes, this.group, hit, Math.max(0.02, Math.min(width, height) * 0.5));
    // upright marks project level: aimed down a sloping chest or back, lines of text would sag into it
    if (!axis && up.y === 1 && Math.abs(n.y) < 0.6) { n.y *= 0.15; n.normalize(); }
    const X = new THREE.Vector3().crossVectors(up, n).normalize(), Y = new THREE.Vector3().crossVectors(n, X);
    const F = FINISH[finish] || null;
    // no slope-scaled offset: it has no limit where the cloth turns edge-on, and pulled the back number
    // through the sleeve in front of it as a line of specks. projectDecal lifts the decal off the cloth instead
    const common = { map: texture, color: F ? ALBEDO : '#ffffff', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -120 };
    const mat = F
      ? fabricMaterial({ ...F, ...common, macro: normal, macroScale: 1, cm: [width * 100, height * 100], side: inside ? THREE.BackSide : THREE.FrontSide, aniso: this.aniso })
      : new THREE.MeshPhysicalMaterial({ ...common, roughness: rough, sheen: 0.2, side: inside ? THREE.BackSide : THREE.FrontSide });
    let used = false;
    for (const mesh of meshes) {
      const geo = projectDecal(mesh, this.group, hit.point, X, Y, n, new THREE.Vector3(width, height, depth), inside ? n.clone().negate() : n, minDot, cut, wrap);
      if (!geo) continue;
      const d = new THREE.Mesh(geo, mat);
      used = true;
      d.renderOrder = order;
      d.receiveShadow = true;
      // numbers lie over the deep folds of the shirt; small marks need little, and the text inside the collar none
      if (!inside) { d.userData.pull = height > 0.1 ? 0.014 : 0.002; d.onBeforeRender = pull; }
      this.group.add(d);
      this.decals.push(d);
    }
    if (!used) mat.dispose();
  }

  // An appliqué built by applique.js → textures, tracked for disposal
  appliqueTextures(built) {
    const map = new THREE.CanvasTexture(built.color);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = this.aniso;
    const normal = new THREE.CanvasTexture(built.normal);
    normal.colorSpace = THREE.NoColorSpace;
    normal.anisotropy = this.aniso;
    this.textures.push(map, normal);
    return { map, normal };
  }

  // Numbers and letters. style: 'twill' | 'pressed' | 'embroidered' | 'print'
  lettering(meshes, hit, text, heightM, colors, font, opts = {}) {
    if (!text || !hit) return;
    const style = opts.style || 'twill';
    const isNum = !!numeralStyle(font) && /^\d+$/.test(text);
    const key = JSON.stringify([text, heightM, colors, font, style, isNum, { ...opts, up: null, fillPattern: !!opts.fillPattern }]);
    const built = cached(key, () => {
      // ~2.6 px per mm keeps zig-zag stitches resolvable at close range
      const px = Math.round(Math.min(600, Math.max(160, heightM * 1000 * 2.6)));
      const lf = numeralStyle(font) ? letterFont(font) : font;
      // drawn letter sets condense themselves to maxW and keep their stems; digits in a name fall to a web font
      const L = (isNum && numeralLayers(text, colors, font, { ...opts, px }))
        || (letterStyle(lf) && !/\d/.test(text) && plateLayers(text, colors, lf, { ...opts, maxW: (opts.maxW || 0) / heightM, px }))
        || letteringLayers(text, colors, lf, { ...opts, px });
      const res = buildApplique(L.layers, { style, pxPerMm: L.px / (heightM * 1000) });
      return { ...res, aspect: L.aspect, inkHeight: L.inkHeight, inkAspect: L.inkW ? L.inkW / L.px : null };
    });
    // maxW: cap on the letters' width in metres; wider text is condensed (scaleX), as real nameplates are
    const wide = opts.maxW && built.inkAspect ? built.inkAspect * heightM : 0;
    if (wide > opts.maxW * 1.01) {
      return this.lettering(meshes, hit, text, heightM, colors, font, { ...opts, maxW: 0, scaleX: (opts.scaleX || 1) * (opts.maxW / wide) * 0.985 });
    }
    const { map, normal } = this.appliqueTextures(built);
    const h = heightM / (built.inkHeight || 0.7);
    // numerals are drawn at their natural width, so a condensing scaleX is applied to the decal
    const sx = isNum ? (opts.scaleX || 1) : 1;
    this.decal(meshes, hit, h * built.aspect * sx, h, map, { ...opts, finish: style, normal });
  }

  // Logo artwork as a patch: embroidered by default. Sized by width, or by
  // height with opts.heightM.
  image(meshes, hit, widthM, texture, opts = {}) {
    if (!texture?.image || !hit) return;
    const img = texture.image;
    const style = opts.style || 'embroidered';
    const a = img.width / img.height;
    const wM = opts.heightM ? opts.heightM * a : widthM, hM = wM / a;
    const key = `img|${texture.uuid}|${style}|${Math.round(wM * 1000)}${opts.mirror ? '|m' : ''}`;
    const built = cached(key, () => imageApplique(opts.mirror ? flipped(img) : img, { style, pxPerMm: img.width / (wM * 1000), maxPx: wM > 0.12 ? 1024 : 512 }));
    const { map, normal } = this.appliqueTextures(built);
    const [px, py] = built.padFrac;
    this.decal(meshes, hit, wM / (1 - 2 * px), hM / (1 - 2 * py), map, { ...opts, finish: style, normal });
  }

  // A drawn canvas (swoosh, jock tag, patches) as an appliqué
  canvasDecal(meshes, hit, widthM, canvas, opts = {}) {
    if (!hit || !canvas) return;
    const style = opts.style || 'embroidered';
    const make = () => imageApplique(canvas, { style, pxPerMm: canvas.width / (widthM * 1000), maxPx: 512 });
    const built = opts.key ? cached(`cv|${opts.key}|${style}|${widthM}`, make) : make();
    const { map, normal } = this.appliqueTextures(built);
    const [px, py] = built.padFrac;
    const hM = (widthM * canvas.height) / canvas.width;
    this.decal(meshes, hit, widthM / (1 - 2 * px), hM / (1 - 2 * py), map, { ...opts, finish: style, normal });
  }

  // The outermost point of the sleeves: how far the shoulders reach (x) and where along the depth (z)
  sleeveReach(sleeves) {
    if (this._reach) return this._reach;
    let x = 0, z = 0, w = 0;
    const v = new THREE.Vector3();
    for (const pass of [0, 1]) for (const m of sleeves) {
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); this.group.worldToLocal(v);
        if (!pass) x = Math.max(x, Math.abs(v.x));
        else if (Math.abs(v.x) > x - 0.004) { z += v.z; w++; }
      }
    }
    return (this._reach = { x, z: w ? z / w : 0 });
  }

  // Shoulder sweeps that cross the torso/sleeve seam, drawn per side in front-view world metres
  // (+x = the player's left) and projected from the front, angled out so they reach the outer sleeve:
  //   { t: 'raglan', c, edge }: a tapered panel along the raglan seam from the collar to the underarm (Panthers)
  //   { t: 'horn', c }: a horn from the collar over the cap, curling down the outer sleeve to a point (Rams)
  //   { t: 'stripes', bands, front, back, cut, lift, out }: a stripe group over the shoulder (Patriots),
  //     front and back halves meeting on the pad top (stripeGroup; the back half in backShoulderPanel)
  //   lift (either): upward tilt of the projection (default 0.12); higher lays it over the top of the shoulder
  //   ({ t: 'bullhorn' } is painted into the sleeve texture with the loop band: garments.js)
  sweepPanel(spec, torso, sleeves) {
    if (spec.t === 'bullhorn') return;
    const sh = this.J['upperarm01.L'], neckY = this.J.neck01.y;
    const v = new THREE.Vector3(), hem = [];
    for (const m of sleeves) {
      const p = m.geometry.attributes.position, uv = m.geometry.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        if (uv.getY(i) < 0.97) continue;
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        if (v.x > 0) hem.push(v.clone());
      }
    }
    if (!hem.length) return;
    const zc = hem.reduce((a, q) => a + q.z, 0) / hem.length;
    const fr = hem.filter((q) => q.z >= zc);
    const xi = Math.min(...fr.map((q) => q.x)), xo = Math.max(...fr.map((q) => q.x));
    const yh = fr.reduce((a, q) => a + q.y, 0) / fr.length;
    const stripes = spec.t === 'stripes';
    const x0 = 0.03, x1 = xo + 0.07, yT = stripes ? sh.y + 0.22 : neckY + 0.02, yB = yh - 0.04, ppm = 2600;
    for (const sx of [1, -1]) {
      const W = Math.round((x1 - x0) * ppm), H = Math.round((yT - yB) * ppm);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      // left-side metres → canvas pixels (mirrored for the right side)
      const P = ([x, y]) => [(sx > 0 ? x - x0 : x1 - x) * ppm, (yT - y) * ppm];
      let ridge = null;
      const M = (q) => ctx.moveTo(...P(q)), L = (q) => ctx.lineTo(...P(q)), Q = (k, q) => ctx.quadraticCurveTo(...P(k), ...P(q));
      if (spec.t === 'raglan') {
        const C = [0.125, neckY - 0.035], A = [xi + 0.004, yh + 0.004];
        const d = [A[0] - C[0], A[1] - C[1]], len = Math.hypot(...d), n = [-d[1] / len, d[0] / len];
        const at = (t, off) => [C[0] + d[0] * t + n[0] * off, C[1] + d[1] * t + n[1] * off];
        const shape = (grow) => {
          ctx.beginPath();
          M(at(0, -grow)); Q(at(0.5, -0.008 - grow), at(1, -grow * 0.5));
          L(at(1.02, 0.004 + grow)); Q(at(0.45, 0.032 + grow), at(0, 0.058 + grow));
          ctx.closePath(); ctx.fill();
        };
        if (spec.edge) { ctx.fillStyle = spec.edge; shape(0.005); }
        ctx.fillStyle = spec.c; shape(0);
      } else if (stripes) {
        const [a, b, c] = spec.front || [0.205, 0.165, -0.09];
        ridge = this.shoulderCrest(torso, sleeves, sx * a, spec.lift ?? 0.35, 1, (yT + yB) / 2, 0.05);
        stripeGroup(ctx, P, [a, b, sh.y + c], yT, spec.bands, spec.cut, ridge.view);
      } else if (spec.t === 'horn') {
        ctx.fillStyle = spec.c;
        ctx.beginPath();
        M([0.13, neckY - 0.025]);
        Q([sh.x + 0.03, sh.y + 0.07], [xo + 0.012, sh.y - 0.015]);
        Q([xo + 0.026, yh + 0.04], [xo - 0.012, yh + 0.01]);
        Q([xo - 0.012, sh.y - 0.03], [0.19, neckY - 0.06]);
        Q([0.145, neckY - 0.045], [0.13, neckY - 0.025]);
        ctx.closePath(); ctx.fill();
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.aniso;
      this.textures.push(t);
      const hit = { point: new THREE.Vector3(sx * (x0 + x1) / 2, (yT + yB) / 2, 0.05) };
      this.decal([...torso, ...sleeves], hit, x1 - x0, yT - yB, t,
        { axis: new THREE.Vector3(sx * (stripes ? spec.out ?? 0 : spec.t === 'horn' ? 0.6 : 0.35), spec.lift ?? (stripes ? 0.35 : 0.12), 1), depth: 0.5, finish: 'print', minDot: 0.12, order: 1, cut: ridge && [new THREE.Vector3(0, 0, 1), ridge.z] });
    }
  }

  // The top of the shoulder at x: its depth z, and how high it shows in a decal projected from the front
  // (dir 1) or behind (-1) with this upward tilt and centre. A little is taken off the height, as the
  // shoulder falls away across the width of a stripe group.
  shoulderCrest(torso, sleeves, x, lift, dir, cy, cz) {
    let y = -Infinity, z = 0;
    for (let k = -14; k <= 14; k++) {
      const hit = this.raycast([...torso, ...sleeves], new THREE.Vector3(x, 3, k * 0.005), new THREE.Vector3(0, -1, 0));
      if (hit && hit.point.y > y) { y = hit.point.y; z = hit.point.z; }
    }
    const l = Math.hypot(lift, 1);   // the view's up axis: (0, 1, -lift * dir) / l
    return { z, view: cy + ((y - cy) - lift * dir * (z - cz)) / l - 0.018 };
  }

  // Shoulder graphics seen from behind, drawn per side in back-view world metres and projected
  // from behind, tilted out and up so they wrap over the pad cap and the outside of the sleeve.
  // jersey.backShoulder: { shapes: [[colour, [[x, y], ...], round], ...], out, lift }
  //   x: metres out from the spine, y: metres above the shoulder joint (upperarm01; the top of the
  //   cap is about +0.09 at x 0.18 and +0.06 at x 0.29, the sleeve's outer edge is x 0.33 at y 0);
  //   the player's left shoulder, mirrored for the right. round: corner radius in metres.
  //   (written for shoulders that reach 0.33; x is scaled to the model's own reach)
  backShoulderPanel(jersey, torso, sleeves) {
    const sh = this.J['upperarm01.L'];
    let spec = jersey.backShoulder;
    const stripes = jersey.sweep?.t === 'stripes' ? jersey.sweep : null;
    const reach = this.sleeveReach(sleeves).x / 0.33;
    if (!spec && stripes) spec = { shapes: [], out: stripes.out ?? 0, lift: stripes.lift ?? 0.35 };
    const x0 = 0.1, x1 = 0.42, yT = sh.y + 0.16, yB = sh.y - 0.14, ppm = 2600;
    const W = Math.round((x1 - x0) * ppm), H = Math.round((yT - yB) * ppm);
    for (const sx of [1, -1]) {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d');
      // seen from behind the decal's +u runs toward world -x: the left shoulder's outer end is at u = 0
      const at = (k) => ([x, y]) => [(sx > 0 ? x1 - x * k : x * k - x0) * ppm, (yT - sh.y - y) * ppm], P = at(reach);
      // stripes stay in true metres, as their front half does, or the two would not meet on the pad top
      const b = stripes && (stripes.back || [0.205, 0.17, -0.03]);
      const ridge = b && this.shoulderCrest(torso, sleeves, sx * b[0], spec.lift ?? 0.35, -1, (yT + yB) / 2, -0.05);
      if (stripes) stripeGroup(ctx, at(1), b, yT - sh.y, stripes.bands, stripes.cut, ridge.view - sh.y);
      for (const [col, pts, r = 0] of spec.shapes) {
        ctx.fillStyle = col;
        ctx.beginPath();
        const Q = pts.map(P), n = Q.length, rad = r * ppm;
        for (let i = 0; i < n; i++) {
          const a = Q[(i + n - 1) % n], b = Q[i], d = Q[(i + 1) % n];
          if (!rad) { ctx[i ? 'lineTo' : 'moveTo'](...b); continue; }
          const k1 = Math.min(rad, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
          const k2 = Math.min(rad, Math.hypot(d[0] - b[0], d[1] - b[1]) / 2) / (Math.hypot(d[0] - b[0], d[1] - b[1]) || 1);
          ctx[i ? 'lineTo' : 'moveTo'](b[0] + (a[0] - b[0]) * k1, b[1] + (a[1] - b[1]) * k1);
          ctx.quadraticCurveTo(...b, b[0] + (d[0] - b[0]) * k2, b[1] + (d[1] - b[1]) * k2);
        }
        ctx.closePath(); ctx.fill();
      }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.aniso;
      this.textures.push(t);
      const hit = { point: new THREE.Vector3(sx * (x0 + x1) / 2, (yT + yB) / 2, -0.05) };
      this.decal([...torso, ...sleeves], hit, x1 - x0, yT - yB, t,
        { axis: new THREE.Vector3(sx * (spec.out ?? 0.45), spec.lift ?? 0.35, -1), depth: 0.5, finish: 'print', minDot: 0.12, order: 1, cut: ridge && [new THREE.Vector3(0, 0, -1), -ridge.z] });
    }
  }

  placeDecals(team, jersey, pants, player, logos, cleatColor, patchArt = null) {
    this.group.updateMatrixWorld(true);
    const torso = this.meshes.jersey || [];
    const sleeves = this.meshes.sleeve || [];
    const collar = this.collar || [];
    const pantsM = this.meshes.pants || [];
    const cleats = this.meshes.cleat || [];
    const meta = this.meta;
    const neckY = this.J.neck01.y;
    const font = jersey.font || team.font;
    const num = String(player.number ?? '');
    const colors = jersey.num;
    // tackle twill unless the set is heat-pressed (the default for printed/patterned numbers)
    const numStyle = jersey.numStyle || (jersey.numPattern ? 'pressed' : 'twill');
    const patchStyle = numStyle === 'pressed' ? 'pressed' : 'twill';
    // small artwork on the chest is satin embroidery: zigzag stitches would be as coarse as its letters
    const markStyle = numStyle === 'pressed' ? 'pressed' : 'embroidered';
    const front = (y, x = 0) => this.raycast(torso, new THREE.Vector3(x, y, 0.6), new THREE.Vector3(0, 0, -1));
    const back = (y, x = 0) => this.raycast(torso, new THREE.Vector3(x, y, -0.6), new THREE.Vector3(0, 0, 1));

    // the point of the V-neck, from the collar's neckline in UV space
    const gs = meta.ground_shift || 0, z0 = meta.jersey.z0 + gs, z1 = meta.jersey.z1 + gs;
    const vV = meta.collar?.front_uv ? Math.min(...meta.collar.front_uv.map(([, v]) => v)) : null;
    const yV = vV != null ? z0 + vV * (z1 - z0) : neckY - 0.08;

    if (jersey.sweep) this.sweepPanel(jersey.sweep, torso, sleeves);

    // Front: wordmark, number, NFL shield at the collar V
    const w = jersey.word;
    // shield, wordmark and number stack under the V with even gaps; the number drops when the word needs the room
    const top = (w && w.at !== 'left') || jersey.centerLogo;
    const frontH = jersey.numH || 0.23, shieldBot = yV - 0.042, shieldFoot = yV - 0.026, numHalf = frontH / 2 + (frontH / 2) * ((jersey.numO?.[0] ?? 0.05) + (jersey.numO?.[1] ?? 0.045));
    const wt = w?.img && logos[logoKey(w.img)]?.image, wordH = !w ? 0 : wt ? w.h || (w.w ? w.w * wt.height / wt.width : 0.045) : (w.h || 0.034);
    const word = w && w.at !== 'left';
    // numGap: shield to the top of the number (m); wordPos: where the wordmark sits in that gap (0 top, 1 bottom)
    const numY = jersey.numGap != null ? shieldFoot - jersey.numGap - numHalf
      : Math.min(neckY - (top ? 0.21 : 0.19) - frontH / 2, word ? shieldBot - 0.009 - wordH - 0.011 - numHalf : Infinity);
    const wordY = THREE.MathUtils.lerp(jersey.numGap != null ? shieldFoot : shieldBot, numY + numHalf, jersey.wordPos ?? 0.5);
    // the patch: beside the shield, clear of the number below it. The jersey's own marks on that side
    // make room for it: spot(key, x, y) is where a mark goes, or null when it is left off
    let patch = null;
    if (patchArt) {
      const { size } = patchArt, numTop = numY + numHalf;
      const pic = (q) => logos[logoKey(q)]?.image;
      patch = patchLayout(jersey, player.patch.side, size, neckY - Math.max(yV - 0.028, numTop + 0.01 + size[1] / 2), neckY - numTop, (key) => {
        const t = key === 'word' ? wt : pic(key === 'chestLogo' ? jersey.chestLogo : jersey.chestPatches?.[key.split('.')[1]]?.img);
        return t ? t.width / t.height : key === 'word' ? 0.08 / wordH : 1;
      }, word && [(wt ? (wordH * wt.width) / wt.height : wordH * (w.script ? 0.4 : 0.8 + (w.tracking ?? 0.12)) * (w.scaleX || 1) * (w.s || '').length) / 2, neckY - wordY - wordH / 2]);
      addPatch(this, torso, front(neckY - patch.y, patch.x), patchArt);
    }
    const spot = (key, x, y) => (patch && key in patch.at ? patch.at[key] : [x, y]);
    const wordAt = w?.at === 'left' ? spot('word', 0.12, 0.14) : [0, neckY - wordY];
    if (w && wordAt) {
      const at = front(neckY - wordAt[1], wordAt[0]);
      if (w.img) {
        // image wordmark from public/logos, sized by its height (or width) in metres
        const t = logos[logoKey(w.img)];
        if (t?.image) {
          const a = t.image.width / t.image.height;
          const hM = w.h || (w.w ? w.w / a : 0.045);
          this.image(torso, at, hM * a, t, { style: w.style || markStyle });
        }
      } else {
        this.lettering(torso, at, w.s, w.h || 0.034, [w.c, w.o].filter(Boolean), w.script ? 'script' : (w.font || font),
          { tracking: w.script ? 0 : (w.tracking ?? 0.12), o1: 0.08, skew: w.italic ? -0.2 : null, arch: w.arch || 0, scaleX: w.scaleX || 1, style: w.style || numStyle });
      }
    }
    const numOpts = {
      o1: jersey.numO?.[0] ?? 0.05, o2: jersey.numO?.[1] ?? 0.045, shadow: jersey.numShadow || null,
      fillPattern: numeralPattern(jersey.numPattern), patternKey: jersey.numPattern ? JSON.stringify(jersey.numPattern) : null, style: numStyle,
    };
    // Front width cap, like the back's (numBackMaxW): wide sets (88 in a wide font) are condensed to
    // numMaxW, default 1.05 x the number's outer height, so they never crowd the chest.
    const frontOut = frontH * ((colors[1] ? numOpts.o1 : 0) + (colors[2] ? numOpts.o2 : 0));
    const wide = numeralStyle(font)?.frontW || 1;
    this.lettering(torso, front(numY), num, frontH, colors, font,
      { ...numOpts, wide, maxW: jersey.numMaxW ?? (wide > 1 ? 1.3 : 1.05) * (frontH + 2 * frontOut) });
    if (jersey.centerLogo) this.image(torso, front(neckY - 0.17), 0.06, logos[logoKey(jersey.centerLogo)], { style: markStyle });
    if (jersey.numMarks) {
      // small arrowhead triangles stacked either side of the front number (Broncos)
      const { c, n = 3, at = [0.165, 0.03], gap = 0.028, size = 0.016 } = jersey.numMarks;   // at: [across, up from the middle of the number]
      const tri = document.createElement('canvas'); tri.width = tri.height = 64;
      const tctx = tri.getContext('2d'); tctx.fillStyle = c;
      tctx.beginPath(); tctx.moveTo(32, 6); tctx.lineTo(58, 56); tctx.lineTo(6, 56); tctx.fill();
      const y0 = numY;
      for (const sx of [-1, 1]) for (let k = 0; k < n; k++) {
        this.canvasDecal(torso, front(y0 + at[1] - k * gap, sx * at[0]), size, tri, { style: patchStyle, key: `tri${c}` });
      }
    }
    // NFL shield: on the insert of the F.U.S.E. collar, or over the point of the knit collar's stripes
    if (logos.NFL_shield) {
      const sw = 0.03, a = logos.NFL_shield.image.width / logos.NFL_shield.image.height;
      const type = collarSpec(jersey).type, { inner, tip } = meta.collar[type], onC = type === 'fuse';
      const y = onC ? (inner + tip) / 2 + 0.0018 : inner - 0.0072 - sw / a / 2;
      this.image(onC ? collar : [...torso, ...collar], this.raycast([...torso, ...collar], new THREE.Vector3(0, y, 0.6), new THREE.Vector3(0, 0, -1)), sw, logos.NFL_shield, { style: 'embroidered', depth: 0.06, minDot: 0 });
    }
    // chest patch sits on the player's left chest (viewer's right)
    // chestLogoAt: [across toward the player's left, down from neckY] in metres; chestLogoSize: width
    const markAt = jersey.chestLogoAt || [0.11, 0.16], logoAt = spot('chestLogo', ...markAt), drawnAt = spot('chestPatch', ...markAt);
    if (jersey.chestLogo && logoAt) this.image(torso, front(neckY - logoAt[1], logoAt[0]), jersey.chestLogoSize || 0.07, logos[logoKey(jersey.chestLogo)]);
    if (jersey.chestPatch && drawnAt) {
      // drawn patch on the player's left chest (e.g. the Browns' 1946 football)
      const c = paintLogo(jersey.chestPatch, 'right');
      if (c) this.canvasDecal(torso, front(neckY - drawnAt[1], drawnAt[0]), jersey.chestLogoSize || 0.075, c, { key: JSON.stringify(jersey.chestPatch) });
    }
    // swoosh on the back of each glove, reading up the hand from the fingers
    for (const side of ['L', 'R']) {
      const h = meta.hands?.[side], glove = this.meshes.glove || [];
      if (!h || !glove.length) continue;
      const n = B2T(h.out), f = B2T(h.fingers), at = B2T(h.back);
      const hit = this.raycast(glove, at.clone().addScaledVector(n, 0.12), n.clone().negate());
      if (!hit) continue;
      const c = '#' + this.mats.glove.userData.u.uTab.value.getHexString();
      const up = new THREE.Vector3().crossVectors(f, n).multiplyScalar(side === 'L' ? 1 : -1);
      this.canvasDecal(glove, hit, 0.040, swooshCanvas(c, 256, { mirror: side === 'R' }), { style: 'print', up, depth: 0.04, minDot: 0.2, key: `gsw${c}${side}` });
    }
    // chestPatches: any number of further patches, each { img | drawn mark (t: ...), at: [across, down], size }
    for (const [i, q] of (jersey.chestPatches || []).entries()) {
      const at = spot(`chestPatches.${i}`, ...(q.at || [-0.11, 0.16]));
      if (!at) continue;
      const hit = front(neckY - at[1], at[0]);
      if (q.img) this.image(torso, hit, q.size || 0.07, logos[logoKey(q.img)], q.style ? { style: q.style } : {});
      else { const c = paintLogo(q, 'right'); if (c) this.canvasDecal(torso, hit, q.size || 0.075, c, { key: JSON.stringify(q) }); }
    }
    // Jock tag: the woven label on the front hem, just left of centre (the
    // player's left). A game jersey is tucked, so the tag sits under the pants
    // and isn't seen: it's drawn only when a jersey opts in (jockTag: true or
    // { size, bg, fg }), placed where it peeks out above the belt.
    if (jersey.jockTag && logos.NFL_shield) {
      const jt = jersey.jockTag || {};
      const bg = jt.bg || '#121314', fg = jt.fg || '#D9DBDE';
      const c = jockTagCanvas(logos.NFL_shield.image, { size: jt.size || null, bg, fg });
      this.canvasDecal(torso, front(meta.constants.waist + 0.022, 0.055), 0.07, c, { style: 'print', key: `jock${jt.size}${bg}${fg}` });
    }

    // Back layout, measured from straight-on photos (research/backs.md) as fractions of the back
    // number height H (outer edge of its outlines): name top 0.10 H below the back neck seam, name
    // letters 0.21 H (0.055 m caps with a 0.25 m number plus outlines), name bottom to number top
    // 0.07 H. The seam (foot of the back collar band seen from behind) is probed on the model, once.
    // The offsets below (0.08 H,
    // 0.09 H) are what lands on 0.10 H and 0.07 H in the `back` view: the upper back slopes, so
    // decals there read shorter than they are.
    const [seam, collarFoot, collarTop] = this.surface.get(`backCollar${collar[0]?.name}`, () => {
      const ys = [];
      for (let y = neckY - 0.06; y < neckY + 0.08; y += 0.002) if (this.raycast(collar, new THREE.Vector3(0, y, -0.6), new THREE.Vector3(0, 0, 1))?.point.z < 0) ys.push(y);
      return ys.length > 2 ? [meta.collar.seam, ys[0], ys[ys.length - 1]] : [neckY, neckY, neckY + 0.02];
    });
    const numH = jersey.numBackH || 0.25, plateH = jersey.plateH || 0.055;
    const backColors = jersey.numBack || colors;
    const tags = [jersey.neckTag].flat().filter(Boolean);
    const tag = tags.find((q) => !q.at && q.on !== 'collar'), tagOut = !!tag;
    // Back collar tags (one, or a list). Default: on the outside just under the seam (real only for BUF, LAR, WAS, HOU);
    // at: 'inside' prints it on the inner back neck (most phrase tags); at: 'hidden' leaves it off.
    // on: 'collar' sews a tag (text or logo) on the band itself; up = metres above its usual place there or inside.
    // A tag with only bg, w and h is a plain label.
    const onCollar = (up = 0) => this.raycast(collar, new THREE.Vector3(0, (collarFoot + collarTop) / 2 + up, -0.6), new THREE.Vector3(0, 0, 1));
    for (const q of tags) {
      if (q.at === 'hidden') continue;
      if (q.img && !q.at) {
        // a logo tag (e.g. the Bills' buffalo): an image key, w = width in metres (default 0.05); with bg it sits on a
        // label of that colour
        const t = logos[logoKey(q.img)], tw = q.w || 0.05, onC = q.on === 'collar', meshes = onC ? collar : torso;
        const place = (h) => (onC ? onCollar() : back(seam - 0.006 - h / 2));
        if (t?.image && q.bg) {
          const c = tagCanvas(t.image, q);
          this.canvasDecal(meshes, place(tw * c.height / c.width), tw, c, { style: q.style || 'embroidered', key: JSON.stringify(q) });
        } else if (t?.image) this.image(meshes, place(tw * t.image.height / t.image.width), tw, t, { style: q.style || 'embroidered' });
      } else if (q.bg && !q.s) {
        const c = document.createElement('canvas'); c.width = 64; c.height = Math.round(64 * q.h / q.w);
        const g = c.getContext('2d'); g.fillStyle = q.bg; g.fillRect(0, 0, c.width, c.height);
        this.canvasDecal(collar, onCollar(q.up), q.w, c, { style: 'pressed', key: JSON.stringify(q) });
      } else if (q.s) {
        const th = q.h || (q.s.length > 12 ? 0.012 : 0.016);
        const lopts = { tracking: q.tracking ?? 0.08, bg: q.bg || null, border: q.border || null, bgW: q.w ? q.w / th : 0, bgH: q.stripH ? q.stripH / th : 0, bgR: q.round ?? 0.18, style: q.style || 'pressed' };
        if (!q.at && q.on === 'collar') this.lettering(collar, onCollar(q.up), q.s, th, [q.c], q.font || 'block', lopts);
        else if (!q.at) this.lettering(torso, back(seam - 0.006 - (q.stripH || th) / 2), q.s, th, [q.c], q.font || 'block', lopts);
        else if (q.at === 'inside') {
          // on the lining at the back of the neck, aimed at from inside it and reading from the front
          const hit = this.raycast(collar, new THREE.Vector3(0, collarTop - 0.004 - (q.stripH || th) / 2 + (q.up || 0), 0), new THREE.Vector3(0, 0, -1));
          this.lettering(collar, hit, q.s, th, [q.c], q.font || 'block', { ...lopts, axis: new THREE.Vector3(0, 0, 1), depth: 0.05, maxW: 0.092 });
        }
      }
    }

    // Back: nameplate and number. plateAt = name top below the seam (m); an outside tag pushes it down.
    const plate = jersey.plateFont || jersey.plate || (font === 'script' ? 'plate' : letterFont(font));
    const arch = jersey.plateArch || 0;
    // the ratios are to the outer edges: add the outline widths (fractions of the letter height)
    const numOut = numH * ((backColors[1] ? numOpts.o1 : 0) + (backColors[2] ? numOpts.o2 : 0));
    const Hout = numH + 2 * numOut;
    const [plO1, plO2] = [jersey.plateO?.[0] ?? 0.045, jersey.plateO?.[1] ?? 0.045];
    const plOut = plateH * ((jersey.plateOutline?.[0] ? plO1 : 0) + (jersey.plateOutline?.[1] ? plO2 : 0));
    const tagH = tag?.img ? (tag.w || 0.05) * 0.6 : (tag?.stripH || tag?.h || 0.016);
    const plateTop = seam - plOut - (jersey.plateAt ?? (tagOut ? Math.max(0.08 * Hout, tagH + 0.022) : 0.08 * Hout));
    const plateBot = plateTop - plateH * (1 + Math.max(0, arch));
    // plateText: fixed nameplate lettering that replaces the player's name (ATL 2026 "FALCONS")
    const plateName = jersey.plateText ?? player.name;
    if (plateName) {
      this.lettering(torso, back((plateTop + plateBot) / 2), plateName.toUpperCase(), plateH,
        [jersey.plateColor || backColors[0], ...(jersey.plateOutline || [])], plate,
        { tracking: jersey.plateTracking ?? (letterStyle(plate) ? 0 : 0.05), arch, scaleX: jersey.plateScaleX || 1, maxW: jersey.plateMaxW ?? 0.295,
          fillPattern: numeralPattern(jersey.platePattern), patternKey: jersey.platePattern ? JSON.stringify(jersey.platePattern) : null, o1: plO1, o2: plO2, style: jersey.plateStyle || numStyle,
          bar: jersey.plateBar === false || !letterStyle(plate) ? null : jersey.base });
    }
    const numTop = plateBot - plOut - 0.09 * Hout - numOut;
    // Width cap: real two-digit backs are about as wide as they are tall (MAHOMES 15: 0.94 H, WILLIAMS 18:
    // 0.88 H). Wider sets (88 in a wide team font) would fill the back to the armholes and run off the
    // torso panel at the seam, so they are condensed to numBackMaxW (default 1.05 x the outer height).
    const numMaxW = jersey.numBackMaxW ?? 1.05 * Hout;
    this.lettering(torso, back(numTop - numH / 2), num, numH, backColors, font, { ...numOpts, maxW: numMaxW });
    if (jersey.backShoulder || jersey.sweep?.t === 'stripes') this.backShoulderPanel(jersey, torso, sleeves);

    // TV numbers: on top of the shoulders, or on the outside of the sleeves
    // tvNum: their own [fill, outline, outer]; tvO: outline widths; tvPattern: fill pattern (false = plain);
    // tvAt: [outward, forward] in metres from the top of the shoulder, default [0, 0.02] (negative = toward the neck / back)
    // tvH: height (m); sleeve numbers: tvUp = cm of cloth between the hem and the foot of the figures
    const tvColors = jersey.tvNum || colors.slice(0, 2);
    const tvPat = jersey.tvPattern === undefined ? jersey.numPattern : jersey.tvPattern || null;
    const tvOpts = { ...numOpts, o1: jersey.tvO?.[0] ?? 0.06, o2: jersey.tvO?.[1] ?? (tvColors[2] ? 0.05 : 0), fillPattern: numeralPattern(tvPat), patternKey: tvPat ? JSON.stringify(tvPat) : null };
    for (const s of ['L', 'R']) {
      const sh = this.J[`upperarm01.${s}`];
      const el = this.J[`lowerarm01.${s}`];
      const sx = Math.sign(sh.x);
      // a point on the outside of this sleeve `cm` above the hem, or `lerp` of the way from shoulder to elbow
      const sleeveAt = (cm, lerp) => {
        const p = (cm != null && this.surface.sleevePoint(cm / 100, sx)) || sh.clone().lerp(el, lerp);
        return this.raycast(sleeves, new THREE.Vector3(p.x + sx * 0.4, p.y, p.z), new THREE.Vector3(-sx, 0, 0));
      };
      if (jersey.tv === 'shoulder') {
        // on the crown of the pad cap, which slopes down and out from the neck: aim from above and outside.
        // They read from the player's side, the tops of the figures toward the neck: the first digit is in
        // front on the left shoulder and the last on the right
        const d = new THREE.Vector3(sx * 0.45, 1, 0).normalize();
        const [tvOut, tvFwd] = jersey.tvAt || [0, 0.02];
        const crown = sh.clone().add(new THREE.Vector3(sx * (0.005 + tvOut), 0.07, tvFwd));
        const hit = this.raycast([...sleeves, ...torso], crown.clone().add(d.clone().multiplyScalar(0.6)), d.clone().negate());
        this.lettering([...sleeves, ...torso], hit, num, jersey.tvH || 0.085, tvColors, font, { ...tvOpts, up: new THREE.Vector3(-sx, 0, 0), minDot: 0.2 });
      } else if (jersey.tv === 'sleeve') {
        // default: a finger's width above the cuff stripes, or 4 cm up a plain sleeve
        const h = jersey.tvH || 0.08, sl = jersey.sleeve;
        const cuff = sl?.stripes ? (sl.from || 0) + sl.stripes.reduce((a, [, w]) => a + w, 0) + 1.4 : 0;
        this.lettering(sleeves, sleeveAt((jersey.tvUp ?? Math.max(4, cuff)) + h * 50, 0.28), num, h, tvColors, font, { ...tvOpts, minDot: 0.2 });
      }
      if (jersey.shoulder) {
        // shoulder graphic (bolts, stars, UCLA bars, peaks); `at` picks where it sits on the rounded pad cap:
        //   'front' (default): down the front of the shoulder from the cap to the armpit, upright
        //   'top':   on the crown of the cap like the shoulder TV numbers, its vertical axis running front to back
        //   'outer': on the outside of the upper sleeve under the cap, upright; `lift` tilts the
        //            projection up (default 0.12) so a mark can wrap over the top of the cap, and
        //            `minDot` (default 0.2) lets it run onto more steeply angled cloth
        //   'cuff':  on the outside of the sleeve at the hem, the mark's outer edge toward the hem
        const sp = jersey.shoulder;
        const where = sp.at || 'front';
        const V = (x, y, z) => new THREE.Vector3(x, y, z);
        let at, dir, up = V(0, 1, 0), facing = sx > 0 ? 'right' : 'left';
        if (where === 'top') {
          at = sh.clone().add(V(sx * 0.005, 0.07, 0)); dir = V(sx * 0.45, 1, 0); up = V(0, 0, -1);
        } else if (where === 'outer') {
          at = sh.clone().lerp(el, sp.along ?? 0.2); dir = V(sx, sp.lift ?? 0.12, 0.2);
        } else if (where === 'cuff') {
          // the decal's +x runs down the arm with the 'left' artwork on the left arm, so the outer edge meets the hem
          at = sh.clone().lerp(el, 0.25); dir = V(sx, 0, 0.25); up = V(0, 0, 1); facing = sx > 0 ? 'left' : 'right';
        } else {
          at = sh.clone().add(V(-sx * 0.035, -0.005, 0)); dir = V(sx * 0.25, 0.45, 1);
        }
        dir.normalize();
        const meshes = [...sleeves, ...torso];
        const hit = this.raycast(meshes, at.clone().add(dir.clone().multiplyScalar(0.6)), dir.clone().negate());
        const size = sp.size || 0.1;
        const opts = { depth: where === 'top' ? 0.2 : where === 'outer' ? 0.26 : 0.14, style: patchStyle, up, minDot: sp.minDot ?? 0.2, wrap: sp.t === 'sleevehorn' ? 0.095 : 0 };
        if (sp.img && logos[logoKey(sp.img)]) this.image(meshes, hit, size, logos[logoKey(sp.img)], opts);
        else {
          const c = paintLogo(sp, facing);
          if (c) this.canvasDecal(meshes, hit, size, c, { ...opts, key: JSON.stringify(sp) + sx });
        }
      }
      if (jersey.sleeveText) {
        // letters on the outside of each sleeve (e.g. "N" and "E" on the Patriots Nor'easter)
        const st = jersey.sleeveText;
        const hit = sleeveAt(st.at, 0.2);
        this.lettering(sleeves, hit, sx > 0 ? st.L : st.R, st.h || 0.065, st.c, st.font || 'slab', { o1: 0.08, style: numStyle });
      }
      if (jersey.sleevePatch) {
        // drawn patch on the outside of each sleeve (state flags, shields)
        const c = paintLogo(jersey.sleevePatch, sx > 0 ? 'left' : 'right');
        const hit = sleeveAt(jersey.sleevePatchAt, 0.18);
        if (c) this.canvasDecal(sleeves, hit, 0.075, c, { key: JSON.stringify(jersey.sleevePatch) + sx });
      }
      if (jersey.sleeveLogo) {
        // sleeveLogoFaces: which way the artwork points; it is mirrored on the arm where it would point backwards
        // (seen from outside, forward is to the left on the player's left arm and to the right on his right arm)
        const mirror = jersey.sleeveLogoFaces === (sx > 0 ? 'right' : 'left');
        this.image(sleeves, sleeveAt(jersey.sleeveLogoAt, 0.18), jersey.sleeveLogoSize || 0.075, logos[logoKey(jersey.sleeveLogo)], { mirror });
      }
      // Nike swoosh on each sleeve: the hook leads at the front and the tail sweeps back, on both arms
      if (jersey.swoosh !== false) {
        const col = jersey.swoosh || (luminance(jersey.base) > 0.55 ? (colors[0] || '#111111') : '#FFFFFF');
        const p = sh.clone().lerp(el, 0.02).add(new THREE.Vector3(0, 0.015, 0.01));
        const dir = new THREE.Vector3(sx * 0.9, jersey.swooshUp ?? (jersey.tv === 'sleeve' ? 0.95 : 0.35), 0.3).normalize();
        const hit = this.raycast(sleeves, p.clone().add(dir.clone().multiplyScalar(0.4)), dir.clone().negate());
        this.canvasDecal(sleeves, hit, 0.058, swooshCanvas(col, 192, { mirror: sx < 0 }), { style: 'embroidered', key: `sw${col}${sx}`, minDot: 0.2 });
      }
    }

    // Pants: NFL shield on the player's right hip, swoosh on the left, team logos on the hip sides
    const hipL = this.J['upperleg01.L'], hipR = this.J['upperleg01.R'];
    const hipY = this.meta.constants.waist - 0.078;   // just below the bloused jersey
    this.image(pantsM, this.raycast(pantsM, new THREE.Vector3(hipR.x - 0.02, hipY, 0.6), new THREE.Vector3(0, 0, -1)), 0.03, logos.NFL_shield, { style: 'embroidered' });
    const swc = pants.swoosh || shade(pants.base, luminance(pants.base) > 0.5 ? -0.75 : 0.8);
    this.canvasDecal(pantsM, this.raycast(pantsM, new THREE.Vector3(hipL.x + 0.02, hipY, 0.6), new THREE.Vector3(0, 0, -1)), 0.06,
      swooshCanvas(swc, 192), { style: 'embroidered', key: `psw${swc}` });
    if (pants.hipLogo && logos[logoKey(pants.hipLogo)]) {
      for (const h of [hipL, hipR]) {
        const sx = Math.sign(h.x);
        const hit = this.raycast(pantsM, new THREE.Vector3(sx * 0.6, hipY + 0.02, h.z), new THREE.Vector3(-sx, 0, 0));
        this.image(pantsM, hit, 0.07, logos[logoKey(pants.hipLogo)], { style: pants.hipStyle || 'pressed' });
      }
    }

    // Cleats: a contrasting swoosh on the outside of each shoe. On a Nike
    // Vapor the lateral swoosh is ~14 cm long (about 45% of the outsole): the
    // hook sits low at the midfoot just above the plate, leading toward the
    // toe, and the tail sweeps back and up toward the heel counter. The
    // artwork is mirrored on the right shoe so it reads that way on both feet.
    const csCol = luminance(cleatColor) > 0.5 ? '#161616' : '#f2f2f2';
    const studs = this.meshes.stud || [];
    const v = new THREE.Vector3();
    for (const s of ['L', 'R']) {
      const sx = Math.sign(this.J[`foot.${s}`].x);
      // heel, toe and turf of this shoe from its vertices (the feet toe out a little)
      let heel = null, toe = null, turf = Infinity;
      for (const mesh of [...cleats, ...studs]) {
        const pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          if (Math.sign(v.x) !== sx) continue;
          turf = Math.min(turf, v.y);
          if (!cleats.includes(mesh)) continue;
          if (!heel || v.z < heel.z) heel = v.clone();
          if (!toe || v.z > toe.z) toe = v.clone();
        }
      }
      if (!heel) continue;
      const fwd = new THREE.Vector3(toe.x - heel.x, 0, toe.z - heel.z);
      const len = fwd.length();
      fwd.normalize();
      const out = new THREE.Vector3(fwd.z, 0, -fwd.x);   // lateral side
      if (out.x * sx < 0) out.negate();
      const artLen = 0.45 * len;                 // tip of the tail to the front of the hook
      const canvas = swooshCanvas(csCol, 256, { mirror: sx < 0 });
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.aniso; this.textures.push(t);
      // the artwork spans 24/26 of the canvas's 2.08 × px width (see swooshCanvas)
      const wM = artLen / ((2 * 24 / 26) / 2.08), hM = wM * canvas.height / canvas.width;
      // centre ~36% of the way from the heel, hook ~1 cm above the plate lip
      const at = heel.clone().addScaledVector(fwd, 0.36 * len);
      at.y = turf + 0.033 + hM / 2;
      const hit = this.raycast(cleats, at.clone().addScaledVector(out, 0.4), out.clone().negate());
      this.decal(cleats, hit, wM, hM, t, { minDot: 0.15, depth: 0.08 });
    }
  }
}
