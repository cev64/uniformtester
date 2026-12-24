// Cloth for the uniform: procedural knit textures and the fabric material.
//
// Every garment material samples three things on top of its colour map:
//   - a MACRO normal map in the garment's own UV space (seams, cover-stitch
//     rows, hem bindings, belt loops) painted at real centimetres from
//     player.json, like the colour maps in garments.js;
//   - two tiling MICRO normal maps (e.g. the Vapor body knit and the
//     laser-perforated mesh) repeated at their real size in cm, blended by
//   - a ZONE map in the same UV space: R = second micro weave (perforated
//     panels), G = ambient occlusion (seams), B = smooth
//     stretch panels (micro relief turned down, a little more sheen).
// Micro maps carry a cavity term in alpha that darkens the pores/holes.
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
export function readHeight(c, scale = 1) {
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

// Jersey knit: columns ("wales") of V-shaped loops with tiny pores between
// them. cells: loops across the tile; pores: pore strength.
function knit(cells, { pores = 0.5, seed = 1, rows = cells } = {}) {
  const h = new Float32Array(N * N), cav = new Float32Array(N * N).fill(1);
  const cw = N / cells, ch = N / rows;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const gx = x / cw, gy = y / ch;
      const ci = Math.floor(gx), cj = Math.floor(gy);
      const lx = gx - ci - 0.5, ly = gy - cj - 0.5;
      // two slanted legs of the loop
      let v = 0;
      for (const s of [-1, 1]) {
        const px = lx - s * 0.22, py = ly;
        const ca = Math.cos(s * 0.5), sa = Math.sin(s * 0.5);
        const rx = (px * ca - py * sa) / 0.2, ry = (px * sa + py * ca) / 0.5;
        v = Math.max(v, 1 - (rx * rx + ry * ry));
      }
      const jitter = noise(gx * 2, gy * 2, cells * 2, seed) * 0.25;
      h[y * N + x] = Math.max(0, v) ** 0.6 * (0.85 + jitter);
      // pores where four loops meet
      const pd = Math.hypot(Math.abs(lx) - 0.5, ly - 0.5 * Math.sign(ly || 1));
      if (pores && pd < 0.18) cav[y * N + x] = 1 - pores * (1 - pd / 0.18);
    }
  }
  return { h, cav };
}

// Laser-perforated mesh: the knit with a staggered grid of round holes.
function perforated(cells, holes, rHole) {
  const { h, cav } = knit(cells, { pores: 0.35, seed: 5 });
  const step = N / holes;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const row = Math.floor(y / step);
      const ox = (row % 2) * step / 2;
      const lx = ((x - ox) % step + step) % step - step / 2, ly = (y % step) - step / 2;
      const d = Math.hypot(lx, ly) / (step * rHole);
      const i = y * N + x;
      if (d < 1.35) {
        // a raised lip round the hole, the hole itself sinks away
        const lip = d > 1 ? (1 - (d - 1) / 0.35) * 0.6 : 0;
        h[i] = d < 1 ? -1.2 * (1 - d * d) : h[i] + lip;
        if (d < 1) cav[i] = Math.min(cav[i], 0.12 + 0.88 * smooth(d));
      }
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

// Rib knit: raised columns (socks, collar), knit loops inside the ribs.
function rib(ribs, loops) {
  const k = knit(ribs * 2, { pores: 0.15, seed: 9, rows: loops });
  const h = k.h;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const t = (x / N) * ribs;
      const f = t - Math.floor(t);
      const r = smooth(Math.abs(Math.sin(f * Math.PI)) * 1.6 - 0.3);
      h[y * N + x] = r * 2.2 + h[y * N + x] * 0.35 * r;
      k.cav[y * N + x] *= 0.72 + 0.28 * r;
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
      cav[y * N + x] = 0.78 + 0.22 * v;
    }
  }
  return { h, cav };
}

const MICRO_DEFS = {
  // Vapor body: fine double knit, ~1 mm loops; tile = 1.6 cm
  knit: { cm: 1.6, make: () => knit(16, { pores: 0.45 }), strength: 3.2 },
  // laser-perforated vent panels: knit + 1.2 mm holes on a 4 mm stagger
  perf: { cm: 2.0, make: () => perforated(16, 4, 0.2), strength: 3.2 },
  // sleeves / shoulder stretch panels: finer, flatter knit
  stretch: { cm: 1.2, make: () => knit(20, { pores: 0.2, seed: 2 }), strength: 2.0 },
  // game pants: stretch twill, ~0.8 mm ribs
  pantsTwill: { cm: 1.2, make: () => twill(14, { dir: 2, yarn: 0.25, sharp: 0.8 }), strength: 2.4 },
  // socks: 2x2 rib, 3 mm columns
  rib: { cm: 1.2, make: () => rib(4, 12), strength: 1.6 },
  // collar: finer 1x1 rib, its ribs across the band; the mesh of the F.U.S.E. insert's windows
  collarRib: { cm: 0.6, make: () => rib(4, 8), strength: 1.4 },
  insertMesh: { cm: 1.2, make: () => perforated(24, 9, 0.38), strength: 3 },
  // tackle twill appliqué: coarse 2/1 twill, the other diagonal
  tackle: { cm: 1.8, make: () => twill(9, { dir: -1, yarn: 0.45, sharp: 1.2, seed: 7 }), strength: 3.0 },
  // satin-stitch embroidery (logos, the collar shield)
  satin: { cm: 0.8, make: () => satin(14), strength: 2.5 },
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
    microCache[key] = t;
  }
  return microCache[key];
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
    neutralZone = new THREE.DataTexture(new Uint8Array([0, 255, 0, 255]), 1, 1);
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
#ifdef USE_SHEEN
	material.sheenColor *= mix( diffuseColor.rgb / max( max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ), 0.02 ), vec3( 1.0 ), 0.35 ) * mix( 0.10, 1.0, dyeK );
#endif
	material.specularColor *= mix( 0.62, 1.0, dyeK );
	material.specularColorBlended *= mix( 0.62, 1.0, dyeK );
	material.specularF90 *= mix( 0.40, 1.0, dyeK );
`;

// One leg throws the edge of its shadow straight down the shin of the other, which reads as a crease. `shade`
// lets a garment take less of the shadows cast on it.
export const softShade = (k) => THREE.ShaderChunk.lights_fragment_begin.replace(/(\w+LightShadow)\.shadowIntensity/g, `$1.shadowIntensity * ${k}`);
const SHADED = `#ifdef USE_NORMALMAP
	float fshade = mix( uShade.x, uShade.y, smoothstep( 0.0, 0.6, vNormalMapUv.y ) );
#else
	float fshade = 1.0;
#endif
` + softShade('fshade');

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
	vec4 fmA = texture2D( uMicroA, fcm / uTile.x );
	vec4 fmB = texture2D( uMicroB, fcm / uTile.y );
	vec4 fm = mix( fmA, fmB, fzone.r );
	vec3 fmN = fm.xyz * 2.0 - 1.0;
#ifdef CLOTH_PATTERN
	float fdraw = 1.0 - vPart.g;                    // plain cloth where a knot of it would crush the pattern
	mapN.xy *= fdraw; fmN.xy *= fdraw;
#endif
	fmN.xy *= uMicro * ( 1.0 - uSmooth * fzone.b );
	// whiteout blend of macro and micro detail
	vec3 fN = normalize( vec3( mapN.xy + fmN.xy, mapN.z * fmN.z ) );
	normal = normalize( tbn * fN );
	float fcav = mix( 1.0, fm.a, uCavity ) * mix( 1.0, fzone.g, uAO );
#ifdef CLOTH_PATTERN
	fcav = mix( 1.0, fcav, fdraw );
#endif
	diffuseColor.rgb *= fcav;
	roughnessFactor = clamp( roughnessFactor + fzone.r * uPerfRough - fzone.b * uSmoothGloss + ( 1.0 - fm.a ) * uCavity * 0.15, 0.04, 1.0 );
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
 *   fold: [x, y, w, h]    where its uv square lies in the fold map; 'decal' = the geometry says (attribute fold)
 *   foldK: strength of the folds
 *   microStrength, cavity, ao, smooth, smoothGloss, perfRough
 * plus any MeshPhysicalMaterial parameters.
 */
export function fabricMaterial({
  micro = ['knit', 'perf'], cm = [100, 70], macro = null, zone = null, macroScale = 1,
  microStrength = 0.6, cavity = 0.5, ao = 1, smooth = 0.6, smoothGloss = 0.08, perfRough = 0.06, aniso = 8, pattern = 0,
  shade = [1, 1], fold = null, foldK = 1,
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
    uShade: { value: new THREE.Vector2(...shade) },
    ...(fold && { uFolds: FOLDS, uFoldK: { value: foldK }, uFoldRect: { value: new THREE.Vector4(...(fold === 'decal' ? [] : fold)) } }),
  };
  mat.userData.fabric = U;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    partShader(shader, !!pattern);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_physical_fragment>', FRAG_DYE)
      .replace('#include <normalmap_pars_fragment>', `#include <normalmap_pars_fragment>
uniform sampler2D uMicroA; uniform sampler2D uMicroB; uniform sampler2D uZone;
uniform vec2 uCm; uniform vec2 uTile;
uniform float uMicro; uniform float uCavity; uniform float uAO; uniform float uSmooth; uniform float uSmoothGloss; uniform float uPerfRough; uniform vec2 uShade;`)
      .replace('#include <lights_fragment_begin>', SHADED)
      .replace('#include <normal_fragment_maps>', FRAG_MAPS);
    if (!fold) return;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vFold; ${fold === 'decal' ? 'attribute vec2 fold;' : 'uniform vec4 uFoldRect;'}`)
      .replace('#include <begin_vertex>', foldVertex(fold === 'decal'));
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFold; uniform sampler2D uFolds; uniform float uFoldK;')
      .replace('normal = normalize( tbn * fN );', `normal = normalize( tbn * fN );${FOLD_NORMAL}`)
      .replace('diffuseColor.rgb *= fcav;', 'diffuseColor.rgb *= mix( fcav * mix( 1.0, fold.b, uFoldK ), 1.0, 0.4 * dot( diffuseColor.rgb, vec3( 0.33 ) ) );');
  };
  mat.customProgramCacheKey = () => `fabric6${pattern ? 'p' : ''}${fold === 'decal' ? 'd' : fold ? 'f' : ''}`;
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

// A sewn seam along a canvas path: the folded seam allowance is a raised
// strip, the join itself a groove, with a row of cover stitches each side.
// pxPerCm: scale; path(g) traces the seam.
function seam(ctx, path, pxPerCm, { rows = 2, gap = 0.55, ridge = 0.9 } = {}) {
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // raised allowance
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = ridge * pxPerCm;
  ctx.beginPath(); path(ctx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = ridge * 0.6 * pxPerCm;
  ctx.beginPath(); path(ctx); ctx.stroke();
  // the join
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineWidth = Math.max(1, 0.1 * pxPerCm);
  ctx.beginPath(); path(ctx); ctx.stroke();
  ctx.restore();
  // stitch rows: drawn as dashes offset from the join (shadowBlur-free offset via lineDash on a wide stroke)
  if (rows) {
    for (const s of rows === 2 ? [-1, 1] : [1]) {
      ctx.save();
      ctx.setLineDash([0.32 * pxPerCm, 0.16 * pxPerCm]);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.lineWidth = Math.max(1, 0.06 * pxPerCm);
      ctx.beginPath();
      ctx.translate(0, 0);
      path(ctx, s * gap * pxPerCm * 0.5);
      ctx.stroke();
      ctx.restore();
    }
  }
}

// polyline helper with a sideways offset (for stitch rows beside a seam)
function polyPath(pts) {
  return (g, off = 0) => {
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      const [xa, ya] = pts[Math.max(0, i - 1)], [xb, yb] = pts[Math.min(pts.length - 1, i + 1)];
      let nx = -(yb - ya), ny = xb - xa;
      const l = Math.hypot(nx, ny) || 1;
      nx /= l; ny /= l;
      const X = x + nx * off, Y = y + ny * off;
      i ? g.lineTo(X, Y) : g.moveTo(X, Y);
    }
  };
}
const curve = (a, b, c, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, s = 1 - t;
  return [s * s * a[0] + 2 * s * t * b[0] + t * t * c[0], s * s * a[1] + 2 * s * t * b[1] + t * t * c[1]];
});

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
  const seams = [];          // [polyline, stitch rows]
  const sides = [];          // side panels as [front seam, back seam]
  for (const s of [-1, 1]) {
    // the sleeve set into the armhole, front and back
    const fu = 0.5 + s * armU, bu = s < 0 ? armU : 1 - armU;
    seams.push([[P(fu, armpit - 0.004), P(fu, 1)], 1], [[P(bu, armpit - 0.004), P(bu, 1)], 1]);
    // side panel seams: out of the armhole, round toward the side at the waist
    const side = 0.5 + s * 0.25;
    const f = line([P(fu, armpit - 0.004), P(fu + s * 0.006, armpit - 0.08), P(side - s * du(7.2, 0.3), 0.36), P(side - s * du(6.4, 0.05), 0)]);
    const b = line([P(bu, armpit - 0.004), P(bu + (s < 0 ? 0.006 : -0.006), armpit - 0.08), P(side + s * du(7.2, 0.3), 0.36), P(side + s * du(6.4, 0.05), 0)]);
    seams.push([f, 2], [b, 2]);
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
function barTack(ctx, [x, y], k) {
  ctx.lineWidth = 0.14 * k;
  ctx.beginPath(); ctx.moveTo(x - 0.5 * k, y); ctx.lineTo(x + 0.5 * k, y); ctx.moveTo(x - 0.3 * k, y); ctx.lineTo(x - 0.3 * k, y + 0.4 * k); ctx.moveTo(x + 0.3 * k, y); ctx.lineTo(x + 0.3 * k, y + 0.4 * k); ctx.stroke();
}

export function torsoDetail(meta, cut = { y: 'v', tack: true }, aniso = 8) {
  const W = 2048, H = 1024;
  const R = meta.regions.jersey;
  const pxPerCm = H / (R.length * 100);
  const L = torsoLayout(meta, W, H);
  const { c: hc, ctx } = heightCanvas(W, H);
  for (const [pts, rows] of L.seams) seam(ctx, polyPath(pts), pxPerCm, { rows });
  const Y = yokeSeam(meta, W, H, cut);
  if (Y.pts.length) seam(ctx, polyPath(Y.pts), pxPerCm, { rows: 2 });
  if (Y.tack) { ctx.strokeStyle = 'rgba(255,255,255,0.5)'; barTack(ctx, Y.tack, pxPerCm); }
  // hem: folded edge with a twin-needle cover stitch
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(0, H - 2.2 * pxPerCm, W, 2.2 * pxPerCm);
  for (const cm of [1.4, 2.0]) {
    ctx.save(); ctx.setLineDash([0.32 * pxPerCm, 0.16 * pxPerCm]);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.08 * pxPerCm;
    ctx.beginPath(); ctx.moveTo(0, H - cm * pxPerCm); ctx.lineTo(W, H - cm * pxPerCm); ctx.stroke(); ctx.restore();
  }
  return heightFinish(hc, W, H, 2.4, aniso, 1);
}

// Thread and panel colour on the jersey's colour map: the cover stitching
// shows as fine lines a shade off the cloth.
export function paintTorsoConstruction(ctx, meta, W, H, base, shadeFn, lum, cut = { y: 'v', tack: true }) {
  const R = meta.regions.jersey;
  const pxPerCm = H / (R.length * 100);
  const L = torsoLayout(meta, W, H);
  const thread = shadeFn(base, lum > 0.55 ? -0.2 : 0.3);
  // stitching
  ctx.save();
  ctx.strokeStyle = thread; ctx.globalAlpha = 0.4;
  ctx.lineWidth = Math.max(1, 0.07 * pxPerCm);
  ctx.setLineDash([0.3 * pxPerCm, 0.14 * pxPerCm]);
  const Y = yokeSeam(meta, W, H, cut);
  for (const [pts, rows] of Y.pts.length ? [...L.seams, [Y.pts, 2]] : L.seams) {
    const path = polyPath(pts);
    ctx.globalAlpha = pts === Y.pts && lum < 0.3 ? 0.18 : 0.4;
    for (const s of rows === 2 ? [-1, 1] : [1]) {
      ctx.beginPath(); path(ctx, s * 0.275 * pxPerCm); ctx.stroke();
    }
  }
  ctx.setLineDash([]);
  if (Y.tack) { ctx.globalAlpha = lum < 0.3 ? 0.22 : 0.4; barTack(ctx, Y.tack, pxPerCm); }
  if (Y.pts.length) {
    // the join itself, a line of shade
    ctx.strokeStyle = '#000'; ctx.globalAlpha = 0.22; ctx.lineWidth = 0.12 * pxPerCm;
    ctx.beginPath(); polyPath(Y.pts)(ctx); ctx.stroke();
  }
  ctx.restore();
}
export function torsoZones(meta, aniso = 8) {
  const W = 1024, H = 512;
  const R = meta.regions.jersey;
  const pxPerCm = H / (R.length * 100);
  const L = torsoLayout(meta, W, H);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgb(0,255,0)';
  ctx.fillRect(0, 0, W, H);
  // R: perforated side panels
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = 'rgb(255,0,0)';
  for (const [f, b] of L.sides) {
    ctx.beginPath();
    f.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    [...b].reverse().forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.closePath(); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  // G: occlusion along seams. The shade under the collar is baked into the mesh: painted here in
  // the flat pattern it would miss the neckline, which the drape pulls off the pattern's middle.
  ctx.globalCompositeOperation = 'multiply';
  ctx.strokeStyle = 'rgb(255,200,255)';
  ctx.lineWidth = 0.6 * pxPerCm;
  for (const [pts] of L.seams) { ctx.beginPath(); polyPath(pts)(ctx); ctx.stroke(); }
  ctx.globalCompositeOperation = 'source-over';
  return zoneTex(c, aniso);
}

export function sleeveDetail(meta, aniso = 8) {
  const W = 1024, H = 512;
  const R = meta.regions.sleeve;
  const pxPerCm = H / (R.length * 100);
  const { c: hc, ctx } = heightCanvas(W, H);
  // hem: turned-back edge and a twin-needle cover stitch
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(0, H - 2.4 * pxPerCm, W, 2.4 * pxPerCm);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(0, H - 0.5 * pxPerCm, W, 0.5 * pxPerCm);
  for (const cm of [1.5, 2.1]) {
    ctx.save(); ctx.setLineDash([0.3 * pxPerCm, 0.15 * pxPerCm]);
    ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.lineWidth = 0.09 * pxPerCm;
    ctx.beginPath(); ctx.moveTo(0, H - cm * pxPerCm); ctx.lineTo(W, H - cm * pxPerCm); ctx.stroke(); ctx.restore();
  }
  return heightFinish(hc, W, H, 2.5, aniso);
}

export function sleeveZones(meta, aniso = 8) {
  const W = 256, H = 128;
  const R = meta.regions.sleeve;
  const pxPerCm = H / (R.length * 100);
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgb(0,255,255)';         // smooth stretch everywhere
  ctx.fillRect(0, 0, W, H);
  // occlusion in the hem fold
  ctx.fillStyle = 'rgb(0,225,255)';
  ctx.fillRect(0, H - 2.4 * pxPerCm, W, 0.35 * pxPerCm);
  return zoneTex(c, aniso);
}

// Pants: waistband with belt loops, knee band, inseam
export function pantsDetail(meta, aniso = 8, loops = [0.3, 0.7]) {
  const W = 1024, H = 1024;
  const R = meta.regions.pants;
  const pxPerCm = H / (R.length * 100);
  const { c: hc, ctx } = heightCanvas(W, H);
  const pxX = (v) => W / (circAt(R, v) * 100);
  // waistband
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(0, 0, W, 3.6 * pxPerCm);
  for (const cm of [0.5, 3.4]) {
    ctx.save(); ctx.setLineDash([0.3 * pxPerCm, 0.15 * pxPerCm]);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.08 * pxPerCm;
    ctx.beginPath(); ctx.moveTo(0, cm * pxPerCm); ctx.lineTo(W, cm * pxPerCm); ctx.stroke(); ctx.restore();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.12 * pxPerCm;
  ctx.beginPath(); ctx.moveTo(0, 3.65 * pxPerCm); ctx.lineTo(W, 3.65 * pxPerCm); ctx.stroke();
  // belt loops: 1.3 cm wide, from the top of the band down 5 cm, stitched at both ends
  const lw = 1.3 * pxX(0.97);
  for (const u of loops) {
    const x = u * W - lw / 2;
    const g = ctx.createLinearGradient(x, 0, x + lw, 0);
    g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(0.2, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.8, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0.35)');
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x - 2, 0, lw + 4, 5.3 * pxPerCm);
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, lw, 5 * pxPerCm);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    for (const cm of [0.6, 4.4]) ctx.fillRect(x + lw * 0.1, cm * pxPerCm, lw * 0.8, 0.12 * pxPerCm);
  }
  // knee band: elastic hem
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(0, H - 2.4 * pxPerCm, W, 2.4 * pxPerCm);
  ctx.save(); ctx.setLineDash([0.3 * pxPerCm, 0.15 * pxPerCm]);
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.08 * pxPerCm;
  for (const cm of [1.8, 2.3]) { ctx.beginPath(); ctx.moveTo(0, H - cm * pxPerCm); ctx.lineTo(W, H - cm * pxPerCm); ctx.stroke(); }
  ctx.restore();
  // inseam (u = 0 / 1) and the outer side seam (u = 0.5, under the stripe)
  for (const u of [0, 0.5, 1]) seam(ctx, (g, off = 0) => { g.moveTo(u * W + off, 4 * pxPerCm); g.lineTo(u * W + off, H - 2.4 * pxPerCm); }, pxPerCm, { rows: 2, gap: 0.6 });
  return heightFinish(hc, W, H, 2.0, aniso, 1);
}
