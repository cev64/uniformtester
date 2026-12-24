// Cloth for the uniform: procedural knit textures and the fabric material.
//
// Every garment material samples these on top of its colour map:
//   - a MACRO normal map in the garment's own UV space (seams, hem bindings,
//     puckers) painted at real centimetres from player.json, like the colour
//     maps in garments.js;
//   - one or two tiling MICRO normal maps (e.g. the Vapor body knit and the
//     open mesh of the side panels) repeated at their real size in cm;
//   - a ZONE map in the same UV space: R = second micro weave (mesh panels),
//     G = ambient occlusion (seams), B = smooth stretch panels, A = distance
//     to the nearest seam, from which the shader draws the stitches;
//   - a YARN tile that makes dye, lustre and lie a little uneven.
// Micro maps carry a cavity term in alpha that darkens the pores/holes. Both
// weave and cavity fade into roughness before they are too small to draw.
//
// The same material drives the number/letter/logo decals ('applique' mode):
// macro = the appliqué's own bevel + stitching normal map, micro = tackle
// twill, satin embroidery or the jersey knit showing through a heat press.

import * as THREE from 'three';
import { makeCanvas } from './paint.js';

// ─── height-field helpers ─────────────────────────────────────────────

// Separable box blur, repeated for a near-gaussian falloff.
export function blur(src, W, H, r, passes = 3, wrap = false) {
  r = Math.max(0, Math.round(r));
  if (!r) return Float32Array.from(src);
  let a = Float32Array.from(src), b = new Float32Array(W * H);
  const n = 2 * r + 1;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < H; y++) {
      const row = y * W;
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[row + (wrap ? (k + W) % W : Math.min(W - 1, Math.max(0, k)))];
      for (let x = 0; x < W; x++) {
        b[row + x] = s / n;
        const xo = x - r, xi = x + r + 1;
        s += a[row + (wrap ? (xi % W) : Math.min(W - 1, xi))] - a[row + (wrap ? ((xo + W) % W) : Math.max(0, xo))];
      }
    }
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += b[(wrap ? (k + H) % H : Math.min(H - 1, Math.max(0, k))) * W + x];
      for (let y = 0; y < H; y++) {
        a[y * W + x] = s / n;
        const yo = y - r, yi = y + r + 1;
        s += b[(wrap ? (yi % H) : Math.min(H - 1, yi)) * W + x] - b[(wrap ? ((yo + H) % H) : Math.max(0, yo)) * W + x];
      }
    }
  }
  return a;
}

// Tangent-space normal map from a height field (height in pixels of the map).
// flipY: whether the texture will be uploaded with flipY (canvas row 0 = v 1).
export function heightToNormal(h, W, H, { strength = 1, wrap = false, flipY = false, cavity = null } = {}) {
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const sy = flipY ? 0.5 : -0.5;
  for (let y = 0; y < H; y++) {
    const ya = wrap ? (y - 1 + H) % H : Math.max(0, y - 1), yb = wrap ? (y + 1) % H : Math.min(H - 1, y + 1);
    const r0 = y * W, ra = ya * W, rb = yb * W;
    for (let x = 0; x < W; x++) {
      const xa = x ? x - 1 : (wrap ? W - 1 : 0), xb = x < W - 1 ? x + 1 : (wrap ? 0 : W - 1);
      const nx = -(h[r0 + xb] - h[r0 + xa]) * 0.5 * strength;
      const ny = sy * (h[rb + x] - h[ra + x]) * strength;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const i = (r0 + x) * 4;
      d[i] = (nx * l * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * l * 0.5 + 0.5) * 255;
      d[i + 2] = (l * 0.5 + 0.5) * 255;
      d[i + 3] = cavity ? Math.max(0, Math.min(255, cavity[r0 + x] * 255)) : 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Height field drawn with canvas strokes: 128 grey = 0, white up, black down.
export function heightCanvas(W, H) {
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, W, H);
  return { c, ctx };
}
function readHeight(c, scale = 1) {
  const { width: W, height: H } = c;
  const d = c.getContext('2d').getImageData(0, 0, W, H).data;
  const h = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) h[i] = ((d[i * 4] - 128) / 127) * scale;
  return h;
}

// tileable value noise
function hash(x, y, s) {
  let n = (x * 374761393 + y * 668265263 + s * 1442695041) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const P = (v) => ((v % period) + period) % period;
  const a = hash(P(xi), P(yi), seed), b = hash(P(xi + 1), P(yi), seed);
  const c = hash(P(xi), P(yi + 1), seed), d = hash(P(xi + 1), P(yi + 1), seed);
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ─── micro weaves (tileable, 512 px) ──────────────────────────────────
// Each returns { h, cav } at N×N. Sizes in comments are on the real garment.

const N = 512;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Jersey knit: columns ("wales") of V-shaped loops, each hooked into the one above, with dark gaps between the
// columns. wales, courses: loops across and up the tile; gap: how dark the gaps are
function knit(wales, { courses = wales, gap = 0.5, seed = 1 } = {}) {
  const h = new Float32Array(N * N), cav = new Float32Array(N * N);
  const cw = N / wales, ch = N / courses, ca = Math.cos(0.42), sa = Math.sin(0.42);
  for (let y = 0; y < N; y++) {
    const gy = y / ch, cj = Math.floor(gy), ly = gy - cj - 0.5;
    for (let x = 0; x < N; x++) {
      const gx = x / cw, ci = Math.floor(gx), lx = Math.abs(gx - ci - 0.5);
      // one leg of the V (the other is its mirror image), and those of the loops above and below that lap over it
      let v = 0;
      for (let k = -1; k <= 1; k++) {
        const px = lx - 0.24, py = ly - k, rx = (px * ca - py * sa) / 0.2, ry = (px * sa + py * ca) / 0.78;
        const e = 1 - (rx * rx + ry * ry);
        if (e > 0) v = Math.max(v, Math.sqrt(e) * (1 - 0.22 * (py + 0.5)));
      }
      const yarn = 0.8 + 0.4 * hash(ci, ((cj % courses) + courses) % courses, seed);      // no two loops pulled alike
      h[y * N + x] = v * yarn;
      cav[y * N + x] = 1 - gap * (1 - smooth(v * 2.2));
    }
  }
  return { h, cav };
}

// Holes in staggered rows through a knit. nx, ny: columns and rows across the tile (ny even); r: radius (x tile),
// tall: height to width. Never quite in line, never quite the same size, as cloth on a body is
function pierced({ h, cav }, nx, ny, r, { tall = 1.15, deep = 1.2, dark = 0.08, seed = 21 } = {}) {
  const sx = N / nx, sy = N / ny, R = r * N;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const jx = (hash(i, j, seed) - 0.5) * 0.35 * R, jy = (hash(i, j, seed + 1) - 0.5) * 0.35 * R, q = R * (0.88 + 0.24 * hash(i, j, seed + 2));
    const cx = (i + 0.5 + (j % 2) / 2) * sx + jx, cy = (j + 0.5) * sy + jy, b = Math.ceil(q * tall * 1.6) + 1;
    for (let y = Math.floor(cy) - b; y <= cy + b; y++) for (let x = Math.floor(cx) - b; x <= cx + b; x++) {
      const d = Math.hypot((x - cx) / q, (y - cy) / (q * tall));
      if (d > 1.5) continue;
      const p = ((y % N + N) % N) * N + ((x % N + N) % N), wall = smooth((1.12 - d) / 0.4);
      // the cloth rolls over into the hole, which shows the shade behind it
      h[p] = (h[p] + 0.5 * (1 - Math.abs(d - 1.2) / 0.3 > 0 ? 1 - Math.abs(d - 1.2) / 0.3 : 0)) * (1 - wall) - deep * wall;
      cav[p] = cav[p] * (1 - wall) + dark * wall;
    }
  }
  return { h, cav };
}

// Twill: diagonal ribs. lines: ribs across the tile; dir: slope (integer for tiling)
function twill(lines, { dir = 2, yarn = 0.35, seed = 3, sharp = 1 } = {}) {
  const h = new Float32Array(N * N), cav = new Float32Array(N * N).fill(1);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const t = ((x + y * dir) / N) * lines;
      const f = t - Math.floor(t);
      let v = Math.sin(f * Math.PI) ** sharp;
      // yarn floats: bumps along each rib
      const along = ((x * dir - y) / N) * lines * 1.5;
      v *= 1 - yarn + yarn * (0.5 + 0.5 * Math.cos(along * Math.PI * 2));
      v += (noise(x / 8, y / 8, N / 8, seed) - 0.5) * 0.3;
      h[y * N + x] = v;
      cav[y * N + x] = 0.82 + 0.18 * Math.min(1, v * 1.4);
    }
  }
  return { h, cav };
}

// Rib knit: raised columns (socks, collar), knit loops inside the ribs, the ground knit between them in shade.
function rib(ribs, courses, { deep = 0.42 } = {}) {
  const k = knit(ribs * 3, { gap: 0.3, seed: 9, courses }), h = k.h;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const f = ((x / N) * ribs) % 1, r = smooth(Math.sin(f * Math.PI) * 1.7 - 0.35);
      h[y * N + x] = r * 2.4 + h[y * N + x] * (0.25 + 0.3 * r);
      k.cav[y * N + x] *= 1 - deep * (1 - r);
    }
  }
  return k;
}

// Satin stitch embroidery: tightly packed parallel threads with staggered ends.
function satin(threads) {
  const h = new Float32Array(N * N), cav = new Float32Array(N * N).fill(1);
  const tw = N / threads;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // threads run at 30 degrees (rows advance 1 px in x per 2 px in y)
      const t = (x + y * 2) / tw;
      const ti = Math.floor(t), f = t - ti;
      const len = 0.28;
      const along = ((x * 2 - y) / N) / len + hash(((ti % threads) + threads) % threads, 0, 4);
      const g = along - Math.floor(along);
      const end = Math.min(g, 1 - g) * 12;
      const v = Math.sin(f * Math.PI) ** 0.7 * Math.min(1, end);
      h[y * N + x] = v;
      cav[y * N + x] = 0.6 + 0.4 * v;
    }
  }
  return { h, cav };
}

// pitch: cm between the marks one sees (holes, ribs)
const MICRO_DEFS = {
  // body of the game jersey: a double knit full of pinholes, 0.8 mm loops, holes 0.9 mm wide and 2.3 mm apart; tile = 3.2 cm
  knit: { cm: 3.2, pitch: 0.23, make: () => pierced(knit(40, { gap: 0.45 }), 10, 20, 0.0135, { dark: 0.16 }), strength: 2.6 },
  // side panels: open mesh, 2 mm holes
  perf: { cm: 3.2, pitch: 0.28, make: () => pierced(knit(40, { gap: 0.4, seed: 5 }), 8, 16, 0.029, { deep: 1.8, dark: 0.04, tall: 1.25 }), strength: 2.6 },
  // sleeves: a closer stretch knit, tucked every third loop into a fine grain of dimples 1.7 mm apart
  stretch: { cm: 1.7, pitch: 0.12, make: () => pierced(knit(30, { gap: 0.4, seed: 2 }), 10, 20, 0.024, { deep: 0.35, dark: 0.5, tall: 0.8 }), strength: 2.2 },
  // game pants: stretch twill, 1.1 mm ribs
  pantsTwill: { cm: 2.2, pitch: 0.13, make: () => twill(20, { dir: 1, yarn: 0.45, sharp: 0.9 }), strength: 2.4 },
  // socks: 1x1 rib, 2.7 mm columns
  rib: { cm: 1.6, pitch: 0.27, make: () => rib(6, 24), strength: 1.7 },
  // collar: finer rib, its ribs across the band; the mesh of the F.U.S.E. insert's windows
  collarRib: { cm: 0.8, pitch: 0.13, make: () => rib(6, 14), strength: 1.4 },
  insertMesh: { cm: 1.2, pitch: 0.14, make: () => pierced(knit(24, { gap: 0.4 }), 6, 12, 0.036, { deep: 2, dark: 0.03 }), strength: 2.6 },
  // tackle twill appliqué: 2/1 twill, 0.9 mm ribs, the other diagonal
  tackle: { cm: 1.8, pitch: 0.09, make: () => twill(20, { dir: -1, yarn: 0.4, sharp: 0.9, seed: 7 }), strength: 2.6 },
  // satin-stitch embroidery (logos, the collar shield)
  satin: { cm: 0.8, pitch: 0.07, make: () => satin(12), strength: 2.6 },
};

const microCache = {};
export function microTexture(key, aniso = 8) {
  if (!microCache[key]) {
    const def = MICRO_DEFS[key];
    const { h, cav } = def.make();
    const c = heightToNormal(h, N, N, { strength: def.strength, wrap: true, cavity: cav });
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.flipY = false;
    t.anisotropy = aniso;
    t.colorSpace = THREE.NoColorSpace;
    t.userData.cm = def.cm;
    t.userData.pitch = def.pitch;
    t.userData.mean = cav.reduce((a, v) => a + v, 0) / cav.length;
    microCache[key] = t;
  }
  return microCache[key];
}

// What keeps a square metre of cloth from looking printed: yarn that takes the dye a little unevenly, courses knitted a
// touch tighter than their neighbours, and cloth that never lies dead flat. One tile, YARN_CM across:
//   rg = slope of the surface (waves of 1-5 cm), b = dye (0.5 = the team colour), a = lustre
const YARN_CM = 14.3;
let yarnTex = null;
function yarnTexture() {
  if (yarnTex) return yarnTex;
  const n = 256, d = new Uint8Array(n * n * 4), h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const at = (p, seed, q = p) => noise((x / n) * p, (y / n) * q, Math.max(p, q), seed) - 0.5;
    h[y * n + x] = at(4, 51) + at(9, 52) * 0.55 + at(17, 53) * 0.25;
  }
  const row = Float32Array.from({ length: n }, (_, y) => hash(0, y >> 1, 57) - 0.5);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, i = (y * n + x) * 4, H = (a, b) => h[((b + n) % n) * n + ((a + n) % n)];
    const mott = noise(u * 5, v * 5, 5, 61) + 0.7 * noise(u * 12, v * 12, 12, 62) + 0.6 * noise(u * 34, v * 34, 34, 63) - 1.15;
    // short lengths of thicker yarn along the courses
    const slub = noise(u * 24, y, n, 64) - 0.5;
    d[i] = 127.5 + 127 * Math.max(-1, Math.min(1, (H(x + 1, y) - H(x - 1, y)) * -9));
    d[i + 1] = 127.5 + 127 * Math.max(-1, Math.min(1, (H(x, y + 1) - H(x, y - 1)) * -9));
    d[i + 2] = 127.5 + 100 * Math.max(-1.27, Math.min(1.27, mott * 0.75 + slub * 0.5 + row[y] * 0.35));
    d[i + 3] = 127.5 + 100 * Math.max(-1.27, Math.min(1.27, (noise(u * 7, v * 7, 7, 65) - 0.5) * 1.1 + slub * 0.4 + row[y] * 0.35));
  }
  yarnTex = dataTex(d, n, n, 8);
  yarnTex.wrapT = THREE.RepeatWrapping;
  return yarnTex;
}

function dataTex(d, W, H, aniso) {
  const t = new THREE.DataTexture(d, W, H);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.wrapS = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

let flatNormal = null, neutralZone = null;
function flatNormalTex() {
  if (!flatNormal) {
    flatNormal = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    flatNormal.needsUpdate = true;
  }
  return flatNormal;
}
function neutralZoneTex() {
  if (!neutralZone) {
    neutralZone = new THREE.DataTexture(new Uint8Array([0, 255, 0, 128]), 1, 1);
    neutralZone.needsUpdate = true;
  }
  return neutralZone;
}

// ─── the material ─────────────────────────────────────────────────────

// Baked occlusion (vertex colour, red): folds, under the arms, under the hem.
// It dims the ambient light fully and direct light a little, as contact shadows do.
const FRAG_AO = /* glsl */`
#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= vPart.r;
	reflectedLight.indirectSpecular *= vPart.r;
	reflectedLight.directDiffuse *= mix( 1.0, vPart.r, 0.4 );
	reflectedLight.directSpecular *= mix( 1.0, vPart.r, 0.5 );
#ifdef USE_SHEEN
	sheenSpecularIndirect *= vPart.r;
	sheenSpecularDirect *= mix( 1.0, vPart.r, 0.4 );
#endif
`;

// Adds the per-vertex part data (occlusion, masks) every player mesh carries
// to a material's shader; `pattern` also brings in the flat pattern UVs.
export function partShader(shader, pattern = false) {
  const decl = 'varying vec3 vPart;' + (pattern ? '\nvarying vec2 vPattern;' : '');
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\nattribute vec4 color;\n${pattern ? '#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\n' : ''}${decl}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPart = color.rgb;${pattern ? '\nvPattern = uv1;' : ''}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${pattern ? '#define CLOTH_PATTERN\n' : ''}${decl}`)
    .replace('#include <aomap_fragment>', FRAG_AO);
}

// A team black such as #101820 is black cloth: on a screen patch its blue is a hint, over a whole jersey
// under cool light it reads navy. Navies (HOU #031825, CHI #0B162A) are as dark but clearly more
// coloured, so brightness and colour strength together decide: linear max-min is <= 0.010 for the
// team blacks and >= 0.015 for the navies, times 0.82 for the cloth albedo.
export const GLSL_BLACK = /* glsl */`	{
		float bk = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) );
		vec3 bl = vec3( 0.8 * dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
		float bc = bk - min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, bl, 0.8 * ( 1.0 - smoothstep( 0.013, 0.024, bk ) ) * ( 1.0 - smoothstep( 0.0085, 0.0112, bc ) ) );
	}
`;

// Dyed yarn: the fuzz of the cloth has the colour of the cloth at that spot. One sheen colour for a whole
// garment turned black stripes on gold pants brown and lifted black jerseys to charcoal. Dark dye also
// takes most of the surface reflection.
const FRAG_DYE = /* glsl */`
	float dyeL = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	float dyeK = smoothstep( 0.0, 0.22, dyeL );
${GLSL_BLACK}	// black cloth shows its folds by what little it reflects, so that reflection is kept tight
	roughnessFactor = clamp( roughnessFactor - 0.08 * ( 1.0 - dyeK ), 0.04, 1.0 );
#include <lights_physical_fragment>
	// light that gets into a pore or a hole doesn't come back as a highlight
	float fshine = min( fcav * fcav, 1.5 ) * ( 1.0 + uUneven * 2.0 * ( fyarn.a - 0.5 ) );
#ifdef USE_SHEEN
	material.sheenColor *= mix( diffuseColor.rgb / max( max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ), 0.02 ), vec3( 1.0 ), 0.35 ) * mix( 0.09, 1.0, dyeK ) * fshine;
#endif
	material.specularColor *= mix( 0.6, 1.0, dyeK ) * fshine;
	material.specularColorBlended *= mix( 0.6, 1.0, dyeK ) * fshine;
	material.specularF90 *= mix( 0.38, 1.0, dyeK ) * fshine;
`;

// One leg throws the edge of its shadow straight down the shin of the other, which reads as a crease. `shade`
// lets a garment take less of the shadows cast on it.
export const softShade = (k) => THREE.ShaderChunk.lights_fragment_begin.replace(/(\w+LightShadow)\.shadowIntensity/g, `$1.shadowIntensity * ${k}`);
// The lights behind the player (all but the first) cast no shadows: k says how much of them a spot gets.
export const openRims = (chunk, k) => chunk.replace('getDirectionalLightInfo( directionalLight, directLight );', `$&
		#if UNROLLED_LOOP_INDEX > 0
		directLight.color *= ${k};
		#endif`);
const SHADED = `#ifdef USE_NORMALMAP
	float fshade = mix( uShade.x, uShade.y, smoothstep( 0.0, 0.6, vNormalMapUv.y ) );
#else
	float fshade = 1.0;
#endif
	float fopen = smoothstep( 0.3, 0.85, vPart.r );   // keeps the lights from behind out of armholes and creases
` + openRims(softShade('fshade'), 'fopen');

// Cloth is rough in the large: light goes in between the yarns, so a lit fold is flatter than a painted ball and its
// shaded side falls off sooner (Oren-Nayar, Fujii's form, scaled to keep the brightness of cloth facing the light).
const DIFFUSE = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution )',
  `float clNV = saturate( dot( geometryNormal, geometryViewDir ) ), clNL = saturate( dot( geometryNormal, directLight.direction ) );
	float clS = dot( directLight.direction, geometryViewDir ) - clNL * clNV;
	float clOn = 0.92 + 0.42 * clS / ( clS > 0.0 ? max( max( clNL, clNV ), 0.05 ) : 1.0 );
	reflectedLight.directDiffuse += irradiance * clOn * BRDF_Lambert( material.diffuseContribution )`);

const SEAM_CM = 0.9, ROW_CM = 0.3;                              // reach of the distance field; the rows, from the join
// The two rows of thread beside a seam, drawn from its distance field so that they stay sharp close up:
// fzone.a = 0.5 + closeness / 2 for a seam running across the cloth, 0.5 - closeness / 2 for one running up it.
const FRAG_THREAD = /* glsl */`
	float fsa = fzone.a * 2.0 - 1.0;
	if ( abs( fsa ) > 0.15 ) {
		float fseen = 1.0 - smoothstep( 0.07, 0.22, fpx );
		float frow = abs( ${SEAM_CM.toFixed(2)} * ( 1.0 - abs( fsa ) ) - ${ROW_CM.toFixed(2)} );                    // cm from the thread
		float fs = fract( ( fsa > 0.0 ? fcm.x : fcm.y ) / 0.3 );                               // along a stitch
		float fbead = smoothstep( 0.0, 0.14, fs ) * smoothstep( 1.0, 0.80, fs );
		float fth = ( 1.0 - smoothstep( 0.024 - 0.4 * fpx, 0.024 + 0.6 * fpx, frow ) ) * min( 1.0, 0.055 / fpx ) * fbead * fseen;
		float fpull = exp( - frow * frow * 160.0 ) * ( 1.0 - 0.35 * fbead ) * fseen;             // the cloth is drawn down along the row
		fcav *= mix( 1.0 - 0.30 * fpull, uThread, fth );
		float fbow = ( fs - 0.5 ) * 1.1 * fth;                                                // each stitch arches over the cloth
		fN = normalize( fN + ( fsa > 0.0 ? vec3( fbow, 0.0, 0.0 ) : vec3( 0.0, fbow, 0.0 ) ) );
	}
`;
const FRAG_MAPS = /* glsl */`
#ifdef USE_NORMALMAP_TANGENTSPACE
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale;
	vec4 fzone = texture2D( uZone, vNormalMapUv );
#ifdef CLOTH_PATTERN
	vec2 fcm = vPattern * uCm;
#else
	vec2 fcm = vNormalMapUv * uCm;
#endif
	vec4 fm = texture2D( uMicroA, fcm / uTile.x );
#ifdef TWO_WEAVES
	fm = mix( fm, texture2D( uMicroB, fcm / uTile.y ), fzone.r );
#endif
	// a weave finer than two or three pixels is noise: it fades into its average before it can beat against them
	float fpx = max( length( dFdx( fcm ) ), length( dFdy( fcm ) ) );                          // cm a pixel covers
	float fnear = 1.0 - smoothstep( 0.45, 0.95, fpx / uPitch );
	vec4 fyarn = texture2D( uYarn, fcm / ${YARN_CM.toFixed(1)} );
	vec3 fmN = fm.xyz * 2.0 - 1.0;
	float fsmall = uMicro * ( 1.0 - uSmooth * fzone.b );
	// far away the loops are smaller than a pixel: the averaged normal is short by as much as they scatter, which goes
	// into the roughness instead, so cloth stays matt and doesn't shimmer
	float flen = min( length( fmN ), 1.0 );
	float fscatter = min( ( 1.0 - flen ) / max( flen, 0.3 ) * fsmall * fsmall, 0.35 );
	fmN = normalize( fmN ); fmN.xy *= fnear;
	vec2 fwave = ( fyarn.rg - 0.5 ) * uUneven;
#ifdef CLOTH_PATTERN
	float fdraw = 1.0 - vPart.g;                    // plain cloth where a knot of it would crush the pattern
	// where the drape has squeezed or drawn out the pattern, the weave would show as streaks
	// (fgrain: least and most cm of pattern to a cm of cloth, whichever way it is pulled, from the two metric tensors)
	vec3 fpx3 = dFdx( vViewPosition ), fpy3 = dFdy( vViewPosition );
	vec2 fcx = dFdx( fcm ), fcy = dFdy( fcm );
	float fE = dot( fpx3, fpx3 ), fF = dot( fpx3, fpy3 ), fG = dot( fpy3, fpy3 ), fdet = 1e4 * max( fE * fG - fF * fF, 1e-20 );
	float ftr = 0.5 * ( fG * dot( fcx, fcx ) - 2.0 * fF * dot( fcx, fcy ) + fE * dot( fcy, fcy ) ) / fdet;
	float fcr = fcx.x * fcy.y - fcx.y * fcy.x;
	float froot = sqrt( max( ftr * ftr - fcr * fcr / fdet * 1e-4, 0.0 ) );
	vec2 fgrain = sqrt( max( vec2( ftr - froot, ftr + froot ), 0.0 ) );
	float fplain = min( fdraw, smoothstep( 0.4, 0.62, fgrain.x ) * ( 1.0 - smoothstep( 1.6, 2.2, fgrain.y ) ) );
	mapN.xy *= fdraw; fmN.xy *= fplain; fwave *= fdraw;
#endif
	fmN.xy *= fsmall;
	// whiteout blend of macro and micro detail
	vec3 fN = normalize( vec3( mapN.xy + fmN.xy + fwave, mapN.z * fmN.z ) );
#ifdef CLOTH_PATTERN
	float fdye = uCavity * fplain * fnear;
#else
	float fdye = uCavity * fnear;
#endif
	// the weave's own shade, its average taken out: the cloth as a whole keeps the team colour
	float fcav = mix( 1.0, mix( fm.a / uMean, 1.0, 0.6 * uSmooth * fzone.b ), fdye ) * mix( 1.0, fzone.g, uAO ) * ( 1.0 + uUneven * 0.5 * ( fyarn.b - 0.5 ) );
#ifdef CLOTH_PATTERN
	fcav = mix( 1.0, fcav, fdraw );
#endif
#ifdef SEAMS
${FRAG_THREAD}
#endif
	normal = normalize( tbn * fN );
	diffuseColor.rgb *= fcav;
	roughnessFactor = clamp( roughnessFactor + fzone.r * uPerfRough - fzone.b * uSmoothGloss, 0.04, 1.0 );
	roughnessFactor = min( pow( pow4( roughnessFactor ) + 2.0 * fscatter, 0.25 ), 1.0 );
#endif
`;

// The folds the mesh is too coarse to hold (tools/player_folds.py): one map for the whole uniform, r g = slope of
// the cloth along the map's u and v, b = shade in the creases. A garment finds its part of it by its uv0 and a
// rectangle (color.b picks the left arm's or leg's half); decals bring the place along as an attribute.
export const FOLDS = { value: null };
const foldVertex = (decal) => `#include <begin_vertex>
	vFold = ${decal ? 'fold' : 'uFoldRect.xy + uv * uFoldRect.zw + vec2( color.b * ( uFoldRect.z + 0.0078125 ), 0.0 )'};`;
const FOLD_NORMAL = /* glsl */`
	vec3 fold = texture2D( uFolds, vFold ).rgb;
	{
		float bright = dot( diffuseColor.rgb, vec3( 0.33 ) );   // light bounces about inside the creases of white cloth
		vec3 q0 = dFdx( vViewPosition ), q1 = dFdy( vViewPosition ), r0 = cross( q1, normal ), r1 = cross( normal, q0 );
		vec2 s0 = dFdx( vFold ), s1 = dFdy( vFold ), g = ( fold.rg * 2.0 - 1.0 ) * uFoldK * 1.4 * ( 1.0 - 0.3 * bright );
		float det = dot( q0, r0 );
		if ( abs( det ) > 1e-14 ) normal = normalize( normal + ( r0 * dot( s0, g ) + r1 * dot( s1, g ) ) / det * faceDirection );
	}
`;

/**
 * A cloth material. Options:
 *   micro: [keyA, keyB]   micro weaves (MICRO_DEFS keys); B is used where zone.r = 1
 *   cm: [u, v]            real size of the UV square in cm (sets the weave scale)
 *   pattern: metres       draw the weave in the flat sewing pattern (uv1, a square this size) instead
 *   macro: texture        UV-space normal map (or null for flat)
 *   zone: texture         UV-space zone map (or null)
 *   shade: [at the hem, at v = .6 and up]  how much of the shadows cast on it are shown
 *   seams: the zone map carries the seams' distance field, to draw their thread from
 *   uneven: how far the dye, lustre and lie of the cloth wander
 *   fold: [x, y, w, h]    where its uv square lies in the fold map; 'decal' = the geometry says (attribute fold)
 *   foldK: strength of the folds
 *   microStrength, cavity, ao, smooth, smoothGloss, perfRough
 * plus any MeshPhysicalMaterial parameters.
 */
export function fabricMaterial({
  micro = ['knit', 'perf'], cm = [100, 70], macro = null, zone = null, macroScale = 1,
  microStrength = 0.6, cavity = 0.5, ao = 1, smooth = 0.6, smoothGloss = 0.08, perfRough = 0.06, aniso = 8, pattern = 0,
  shade = [1, 1], seams = false, uneven = 0.25, fold = null, foldK = 1,
  ...params
} = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    roughness: 0.8, metalness: 0, sheen: 0.4, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.22, 0.22, 0.22),
    side: THREE.DoubleSide, ...params,
  });
  mat.normalMap = macro || flatNormalTex();
  mat.normalScale = new THREE.Vector2(macroScale, macroScale);
  const A = microTexture(micro[0], aniso), B = microTexture(micro[1] || micro[0], aniso);
  const U = {
    uMicroA: { value: A }, uMicroB: { value: B }, uZone: { value: zone || neutralZoneTex() },
    uCm: { value: pattern ? new THREE.Vector2(pattern * 100, pattern * 100) : new THREE.Vector2(...cm) }, uTile: { value: new THREE.Vector2(A.userData.cm, B.userData.cm) },
    uMicro: { value: microStrength }, uCavity: { value: cavity }, uAO: { value: ao },
    uSmooth: { value: smooth }, uSmoothGloss: { value: smoothGloss }, uPerfRough: { value: perfRough },
    uShade: { value: new THREE.Vector2(...shade) }, uYarn: { value: yarnTexture() }, uUneven: { value: uneven },
    uMean: { value: A.userData.mean }, uPitch: { value: A.userData.pitch }, uThread: { value: 1.1 },
    ...(fold && { uFolds: FOLDS, uFoldK: { value: foldK }, uFoldRect: { value: new THREE.Vector4(...(fold === 'decal' ? [] : fold)) } }),
  };
  const defs = `${micro[1] ? '#define TWO_WEAVES\n' : ''}${seams ? '#define SEAMS\n' : ''}`;
  mat.userData.fabric = U;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    partShader(shader, !!pattern);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_fragment>', FRAG_DYE)
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>
${defs}uniform sampler2D uMicroA; uniform sampler2D uMicroB; uniform sampler2D uZone; uniform sampler2D uYarn;
uniform vec2 uCm; uniform vec2 uTile;
uniform float uMicro; uniform float uCavity; uniform float uAO; uniform float uSmooth; uniform float uSmoothGloss; uniform float uPerfRough; uniform vec2 uShade; uniform float uUneven; uniform float uMean; uniform float uPitch; uniform float uThread;`)
      .replace('#include <lights_physical_pars_fragment>', DIFFUSE)
      .replace('#include <lights_fragment_begin>', SHADED)
      // at the edge of a fold a sliver of the far side shows while its smooth normal still faces us: turning that one
      // round lights it from nowhere, as a row of bright specks
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ?', '( gl_FrontFacing || dot( vNormal, vViewPosition ) > - 0.15 * length( vViewPosition ) ) ?'))
      .replace('#include <normal_fragment_maps>', FRAG_MAPS);
    if (!fold) return;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vFold; ${fold === 'decal' ? 'attribute vec2 fold;' : 'uniform vec4 uFoldRect;'}`)
      .replace('#include <begin_vertex>', foldVertex(fold === 'decal'));
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFold; uniform sampler2D uFolds; uniform float uFoldK;')
      .replace('normal = normalize( tbn * fN );', `normal = normalize( tbn * fN );${FOLD_NORMAL}`)
      .replace('diffuseColor.rgb *= fcav;', 'diffuseColor.rgb *= mix( fcav * mix( 1.0, fold.b, uFoldK ), 1.0, 0.4 * dot( diffuseColor.rgb, vec3( 0.33 ) ) );');
  };
  mat.customProgramCacheKey = () => `fabric8${pattern ? 'p' : ''}${fold === 'decal' ? 'd' : fold ? 'f' : ''}${defs}`;
  return mat;
}

// Swap the micro weaves / scale of an existing fabric material.
export function setFabric(mat, { micro, cm, microStrength, cavity } = {}) {
  const U = mat.userData.fabric;
  if (!U) return;
  if (micro) {
    const A = microTexture(micro[0]), B = microTexture(micro[1] || micro[0]);
    U.uMicroA.value = A; U.uMicroB.value = B;
    U.uTile.value.set(A.userData.cm, B.userData.cm);
    U.uMean.value = A.userData.mean; U.uPitch.value = A.userData.pitch;
  }
  if (cm) U.uCm.value.set(...cm);
  if (microStrength != null) U.uMicro.value = microStrength;
  if (cavity != null) U.uCavity.value = cavity;
}

// ─── garment construction maps (UV space) ─────────────────────────────

const circAt = (region, v) => {
  const c = region.circumference;
  const f = Math.min(1, Math.max(0, v)) * (c.length - 1);
  const i = Math.floor(f);
  return c[i] + (c[Math.min(c.length - 1, i + 1)] - c[i]) * (f - i);
};

// Seams on a W x H map of a garment. Each is { pts: canvas polyline, across: runs across the cloth, join: false for a hem }.
// kx(row), ky: cm per pixel. Gives every texel within `reach` cm of a seam its distance d and the length s along it, in cm.
function seamField(W, H, kx, ky, seams, reach) {
  const d = new Float32Array(W * H).fill(99), s = new Float32Array(W * H), id = new Uint8Array(W * H);
  seams.forEach(({ pts }, q) => {
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], k = kx(Math.min(H - 1, Math.max(0, (ay + by) / 2)));
      const ux = (bx - ax) * k, uy = (by - ay) * ky, len = Math.hypot(ux, uy) || 1e-6;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - reach / k)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + reach / k));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - reach / ky)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by) + reach / ky));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = (x + 0.5 - ax) * k, py = (y + 0.5 - ay) * ky, t = Math.min(len, Math.max(0, (px * ux + py * uy) / len));
        const e = Math.hypot(px - (ux * t) / len, py - (uy * t) / len), o = y * W + x;
        if (e < d[o]) { d[o] = e; s[o] = run + t + (px * uy > py * ux ? 40 : 0); id[o] = q; }      // each side puckers its own way
      }
      run += len;
    }
  });
  return { d, s, id };
}
const bell = (x, w) => Math.exp(-((x / w) ** 2));

// Relief of the seams (cm) added to a height field: the doubled cloth stands up a little between the rows of thread,
// which draw it down; the join is a groove; and beside it the cloth, eased in as it was sewn, never lies quite flat.
function sewSeams(h, W, H, kx, ky, seams, gain = 1) {
  const F = seamField(W, H, kx, ky, seams, 2);
  for (let i = 0; i < W * H; i++) {
    const d = F.d[i];
    if (d > 2) continue;
    const q = F.s[i], join = seams[F.id[i]].join !== false;
    const wave = (noise(q / 0.62, F.id[i] * 7, 997, 71) - 0.5) + 0.7 * (noise(q / 1.5, F.id[i] * 5, 997, 72) - 0.5);
    h[i] += gain * (0.022 * smooth((0.50 - d) / 0.14) - 0.024 * bell(d - ROW_CM, 0.06) - (join ? 0.032 * bell(d, 0.05) : 0)
      + 0.055 * wave * smooth(d / 0.12) * Math.exp(-Math.max(0, d - ROW_CM) / 0.55) * smooth((2 - d) / 0.6));
  }
}

// The zone map: put(row, col) gives [weave B, smooth]; the shade along the seams and their distance field are added.
function zoneMap(W, H, kx, ky, seams, put, aniso) {
  const F = seamField(W, H, kx, ky, seams, SEAM_CM), out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const d = F.d[i], [b, sm] = put(i), near = d < SEAM_CM ? 1 - d / SEAM_CM : 0, q = seams[F.id[i]];
    out[i * 4] = b * 255; out[i * 4 + 2] = sm * 255;
    out[i * 4 + 1] = 255 * (near && q.join !== false ? 1 - 0.3 * bell(d, 0.16) - 0.08 * bell(d, 0.6) : 1);
    out[i * 4 + 3] = 127.5 + (q?.across ? 127 : -127) * near;
  }
  return dataTex(out, W, H, aniso);
}
const hemLine = (W, H, pxPerCm, cm) => ({ pts: [[0, H - cm * pxPerCm], [W, H - cm * pxPerCm]], across: true, join: false });
const reliefTex = (h, W, H, kx, aniso) => zoneTex(heightToNormal(h, W, H, { strength: 1 / kx, wrap: true }), aniso);

export function heightFinish(hc, W, H, strength, aniso, blurPx = 1, extra = null) {
  let h = readHeight(hc);
  if (blurPx) h = blur(h, W, H, blurPx, 2, true);
  if (extra) extra(h);
  const t = new THREE.CanvasTexture(heightToNormal(h, W, H, { strength, wrap: true }));
  t.flipY = false; t.anisotropy = aniso; t.colorSpace = THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}
export function zoneTex(c, aniso) {
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; t.anisotropy = aniso; t.colorSpace = THREE.NoColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// Torso panel layout shared by the macro, zone and colour maps.
//
// The jersey is cut like the Nike game jersey: a clean one-piece front and
// back, stretch side panels under the arms whose seams curve down from the
// armholes to the hem, set-in sleeves. The uv columns are the pattern's own threads, so the armhole is the
// straight line u = 0.5 +- armU (front) / +- armU round 0 (back).
// Returns canvas-space polylines for a W x H map (row = (1 - v) * H).
export function torsoLayout(meta, W, H) {
  const R = meta.regions.jersey;
  const gs = meta.ground_shift || 0, z0 = meta.jersey.z0 + gs, z1 = meta.jersey.z1 + gs;
  const V = (z) => (z - z0) / (z1 - z0);
  const sh = meta.joints['upperarm01.L'];
  const armU = 22 / 120;                               // JerseyPattern in tools/player_garments.py
  const armpit = V(sh[2] - 0.112);
  const P = (u, v) => [u * W, (1 - v) * H];
  const du = (cm, v) => cm / (circAt(R, v) * 100);
  const line = (pts, n = 24) => {
    // a smooth polyline through control points (Catmull-Rom)
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map((j) => 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  };
  const vV = meta.collar?.front_uv ? Math.min(...meta.collar.front_uv.map(([, v]) => v)) : 0.82;
  const seams = [];          // polylines
  const sides = [];          // side panels as [front seam, back seam]
  for (const s of [-1, 1]) {
    // the sleeve set into the armhole, front and back
    const fu = 0.5 + s * armU, bu = s < 0 ? armU : 1 - armU;
    seams.push([P(fu, armpit - 0.004), P(fu, 1)], [P(bu, armpit - 0.004), P(bu, 1)]);
    // side panel seams: out of the armhole, round toward the side at the waist
    const side = 0.5 + s * 0.25;
    const f = line([P(fu, armpit - 0.004), P(fu + s * 0.006, armpit - 0.08), P(side - s * du(7.2, 0.3), 0.36), P(side - s * du(6.4, 0.05), 0)]);
    const b = line([P(bu, armpit - 0.004), P(bu + (s < 0 ? 0.006 : -0.006), armpit - 0.08), P(side + s * du(7.2, 0.3), 0.36), P(side + s * du(6.4, 0.05), 0)]);
    seams.push(f, b);
    sides.push([f, b]);
  }
  return { V, armU, armpit, seams, sides, vV, P };
}

// The seams that go with the collar, in canvas pixels: the front yoke seam ('v', or level at a height in m: read off the
// model's own table) and the bar tack under the point of the F.U.S.E. collar. cut: yokeCut() of collar.js
function yokeSeam(meta, W, H, cut) {
  const { yoke, yokes, tack } = meta.collar || {};
  let pts = [];
  if (cut.y === 'v') pts = yoke;
  else if (cut.y != null) {
    const r = Math.min(yokes.rows.length - 1.001, Math.max(0, (yokes.top - cut.y) / yokes.step)), i = r | 0, f = r - i;
    pts = yokes.rows[i].map((a, k) => { const b = yokes.rows[i + 1][k]; return a && b ? [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f] : null; }).filter(Boolean);
  }
  const u0 = 0.5 - 22 / 120; pts = pts.filter(([u]) => u > u0 - 0.004 && u < 1 - u0 + 0.004).map(([u, v]) => [u * W, v * H]);
  return { pts: pts.map((p, i) => (i && i < pts.length - 1 ? [p[0], (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4] : p)), tack: cut.tack && [tack[0] * W, tack[1] * H] };
}
// the bar tack: a dense bar of thread with a short leg at either end
const TACK = [[-0.5, 0, 0.5, 0], [-0.32, 0, -0.32, 0.38], [0.32, 0, 0.32, 0.38]];

const CUT = { y: 'v', tack: true };
// everything the maps of the torso need: its size in cm, the seams of this cut
function torsoSewing(meta, W, H, cut) {
  const R = meta.regions.jersey, L = torsoLayout(meta, W, H), Y = yokeSeam(meta, W, H, cut), pxPerCm = H / (R.length * 100);
  const seams = L.seams.map((pts) => ({ pts }));
  if (Y.pts.length) seams.push({ pts: Y.pts, across: true });
  return { L, Y, pxPerCm, seams, kx: (row) => (circAt(R, 1 - row / H) * 100) / W, ky: 1 / pxPerCm };
}

export function torsoDetail(meta, cut = CUT, aniso = 8) {
  const W = 2048, H = 1024, { Y, pxPerCm, seams, kx, ky } = torsoSewing(meta, W, H, cut), h = new Float32Array(W * H);
  sewSeams(h, W, H, kx, ky, [...seams, hemLine(W, H, pxPerCm, 1.7)]);
  if (Y.tack) {
    const k = kx(Y.tack[1]);
    const F = seamField(W, H, kx, ky, TACK.map(([a, b, c, d]) => ({ pts: [[Y.tack[0] + a / k, Y.tack[1] + b / ky], [Y.tack[0] + c / k, Y.tack[1] + d / ky]] })), 0.1);
    for (let i = 0; i < W * H; i++) if (F.d[i] < 0.1) h[i] += 0.05 * smooth((0.1 - F.d[i]) / 0.06);
  }
  return reliefTex(h, W, H, 0.055, aniso);
}

// What the seams do to the colour map: a line of shade where two pieces meet, and the bar tack's thread.
export function paintTorsoConstruction(ctx, meta, W, H, base, shadeFn, lum, cut = CUT) {
  const { Y, pxPerCm, seams } = torsoSewing(meta, W, H, cut);
  ctx.save();
  ctx.strokeStyle = '#000'; ctx.globalAlpha = 0.3; ctx.lineWidth = 0.09 * pxPerCm;
  for (const { pts } of seams) { ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.stroke(); }
  if (Y.tack) {
    ctx.strokeStyle = shadeFn(base, lum > 0.55 ? -0.2 : 0.3); ctx.globalAlpha = lum < 0.3 ? 0.3 : 0.5; ctx.lineWidth = 0.13 * pxPerCm;
    ctx.beginPath();
    for (const [a, b, c, d] of TACK) { ctx.moveTo(Y.tack[0] + a * pxPerCm, Y.tack[1] + b * pxPerCm); ctx.lineTo(Y.tack[0] + c * pxPerCm, Y.tack[1] + d * pxPerCm); }
    ctx.stroke();
  }
  ctx.restore();
}

// The body is the pinhole knit, the side panels open mesh, and the yoke above the chest seam a closer, smoother knit.
export function torsoZones(meta, cut = CUT, aniso = 8) {
  const W = 1024, H = 512, { L, Y, pxPerCm, seams, kx, ky } = torsoSewing(meta, W, H, cut), c = makeCanvas(W, H), ctx = c.getContext('2d');
  const fill = (color, pts) => { ctx.fillStyle = color; ctx.beginPath(); pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); ctx.closePath(); ctx.fill(); };
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  for (const [f, b] of L.sides) fill('rgb(255,0,0)', [...f, ...[...b].reverse()]);
  if (Y.pts.length) fill('rgb(0,0,255)', [...Y.pts, [Y.pts[Y.pts.length - 1][0], 0], [Y.pts[0][0], 0]]);
  const px = ctx.getImageData(0, 0, W, H).data;
  return zoneMap(W, H, kx, ky, [...seams, hemLine(W, H, pxPerCm, 1.7)], (i) => [px[i * 4] / 255, px[i * 4 + 2] / 255], aniso);
}

const sleeveSewing = (meta, W, H) => {
  const R = meta.regions.sleeve, pxPerCm = H / (R.length * 100);
  return [pxPerCm, (row) => (circAt(R, 1 - row / H) * 100) / W, 1 / pxPerCm, [hemLine(W, H, pxPerCm, 1.75)]];
};
export function sleeveDetail(meta, aniso = 8) {
  const W = 1024, H = 512, [pxPerCm, kx, ky, seams] = sleeveSewing(meta, W, H), h = new Float32Array(W * H);
  sewSeams(h, W, H, kx, ky, seams);
  // the turned-up cloth of the hem ends in a step, and its fold is round
  for (let y = 0; y < H; y++) {
    const cm = (H - 0.5 - y) / pxPerCm, v = 0.05 * smooth((2.4 - cm) / 0.18) - 0.09 * smooth((0.35 - cm) / 0.35) ** 2;
    if (v) for (let x = 0; x < W; x++) h[y * W + x] += v;
  }
  return reliefTex(h, W, H, 0.053, aniso);
}
export function sleeveZones(meta, aniso = 8) {
  const W = 512, H = 256, [, kx, ky, seams] = sleeveSewing(meta, W, H);
  return zoneMap(W, H, kx, ky, seams, () => [0, 1], aniso);           // smooth stretch knit everywhere
}

// Pants: waistband, elastic knee hem, inseam (u = 0 / 1) and the outer side seam (u = 0.5, under the stripe)
const WAIST_CM = 3.4;
const pantsSewing = (meta, W, H) => {
  const R = meta.regions.pants, pxPerCm = H / (R.length * 100), y0 = WAIST_CM * pxPerCm;
  const seams = [0, 0.5, 1].map((u) => ({ pts: [[u * W, y0], [u * W, H - 2.4 * pxPerCm]] }));
  seams.push({ pts: [[0, y0], [W, y0]], across: true }, hemLine(W, H, pxPerCm, 1.8));
  return [pxPerCm, (row) => (circAt(R, 1 - row / H) * 100) / W, 1 / pxPerCm, seams];
};
export function pantsDetail(meta, aniso = 8) {
  const W = 1024, H = 1024, [pxPerCm, kx, ky, seams] = pantsSewing(meta, W, H), h = new Float32Array(W * H);
  sewSeams(h, W, H, kx, ky, seams, 0.8);
  for (let y = 0; y < H; y++) {
    const cm = (y + 0.5) / pxPerCm, up = H / pxPerCm - cm, v = 0.03 * smooth((WAIST_CM - cm) / 0.3) + 0.04 * smooth((2.4 - up) / 0.2) - 0.06 * smooth((0.3 - up) / 0.3) ** 2;
    if (v) for (let x = 0; x < W; x++) h[y * W + x] += v;
  }
  return reliefTex(h, W, H, 0.05, aniso);
}
export function pantsZones(meta, aniso = 8) {
  const W = 512, H = 512, [, kx, ky, seams] = pantsSewing(meta, W, H);
  return zoneMap(W, H, kx, ky, seams, () => [0, 0], aniso);
}

// A sock is knitted as a tube and pulled over the leg: where the calf stretches it, the ribs open and flatten.
export function sockZones(meta) {
  const c = meta.regions.socks.circumference, n = 64, lo = Math.min(...c), hi = Math.max(...c), d = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) d.set([0, 255, 255 * ((circAt(meta.regions.socks, 1 - (i + 0.5) / n) - lo) / (hi - lo)), 128], i * 4);
  return dataTex(d, 1, n, 1);
}
