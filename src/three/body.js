// Materials of the player outside the uniform cloth: skin, gloves, sweatbands, cleats, eye black.
import * as THREE from 'three';
import { partShader, softShade, openRims, GLSL_BLACK } from './fabric.js';
import { makeCanvas } from './paint.js';
import { asset } from '../assets.js';

// A physical material that takes the baked occlusion of the player's meshes
// (see partShader). `maps` replaces <normal_fragment_maps>; `hook(shader)` edits further.
export function partMaterial(params, { maps = null, hook = null, uniforms = {}, key = 'part' } = {}) {
  const mat = new THREE.MeshPhysicalMaterial(params);
  mat.userData.u = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    partShader(shader);
    if (maps) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', maps);
    if (hook) hook(shader);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

// mapN on a surface whose uvs are stretched: both axes made unit length, safe where a sliver has none
const UNIT_TBN = /* glsl */`vec2 tl = inversesqrt( max( vec2( dot( tbn[ 0 ], tbn[ 0 ] ), dot( tbn[ 1 ], tbn[ 1 ] ) ), 1e-5 ) );
	normal = normalize( mat3( tbn[ 0 ] * tl.x, tbn[ 1 ] * tl.y, tbn[ 2 ] ) * mapN );`;

// ─── skin ─────────────────────────────────────────────────────────────
// Cheap subsurface scattering: light wraps past the terminator, red furthest,
// so shadow edges turn warm and soft instead of grey. The oily layer is a second
// highlight broken up by the pore normals.
const WRAP = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
  /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);\s+vec3 irradiance = dotNL \* directLight\.color;/,
  `float rawNL = dot( geometryNormal, directLight.direction );
	float dotNL = saturate( rawNL );
	vec3 irradiance = dotNL * directLight.color;
	vec3 wrapNL = saturate( ( rawNL + uWrap ) / ( 1.0 + uWrap ) );
	vec3 scattered = wrapNL * wrapNL * ( 3.0 - 2.0 * wrapNL ) * 0.9 * directLight.color;`)
  .replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution )', 'reflectedLight.directDiffuse += mix( irradiance, scattered, 0.75 ) * BRDF_Lambert( material.diffuseContribution )');

// The skin's maps (tools/skin_maps.py) hold what its colour is made of: pigment, blood and hair. A tone says
// what each does to the bare skin (a little less saturated than its swatch, which is seen in flat light): `k` pigment, `b` blood (powers of e per unit, by channel), `hair` its colour.
const SKIN_MIX = [
  { color: '#7A4B30', skin: '#6d4b3a', k: [0.66, 0.80, 0.88], b: [0.02, 0.30, 0.30], hair: '#080605', gloss: 1.0 },
  { color: '#4E2F1E', skin: '#4a3125', k: [0.70, 0.82, 0.90], b: [0.00, 0.20, 0.22], hair: '#060504', gloss: 1.15 },
  { color: '#B98563', skin: '#ad8570', k: [0.58, 0.80, 0.96], b: [0.00, 0.26, 0.20], hair: '#1a110b', gloss: 0.9 },
  { color: '#E2B896', skin: '#d6b4a2', k: [0.50, 0.76, 0.94], b: [0.00, 0.30, 0.22], hair: '#2c1d14', gloss: 0.85 },
];
export const SKIN_TONES = SKIN_MIX.map((t) => t.color);   // the swatches shown in the UI

export function setSkinTone(mat, i) {
  const t = SKIN_MIX[i] || SKIN_MIX[0], u = mat.userData.u;
  mat.color.set(t.skin);
  u.uPigment.value.set(...t.k); u.uBlood.value.set(...t.b); u.uHair.value.set(t.hair); u.uGloss.value = t.gloss;
}

export function skinMaterial(tone, relief, grain) {
  return partMaterial({
    roughness: 0.54, specularIntensity: 0.7, clearcoat: 0.32, clearcoatRoughness: 0.36, sheen: 0.10, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.32, 0.16, 0.1),
    map: tone, normalMap: grain, normalScale: new THREE.Vector2(0.34, 0.34),
  }, {
    uniforms: {
      uWrap: { value: new THREE.Vector3(0.30, 0.17, 0.12) }, uRelief: { value: relief }, uGloss: { value: 1 },
      uPigment: { value: new THREE.Vector3() }, uBlood: { value: new THREE.Vector3() }, uHair: { value: new THREE.Color() },
    },
    key: 'skin4',
    hook: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSkP; varying vec3 vSkN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkP = position; vSkN = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vSkP; varying vec3 vSkN; uniform mat3 normalMatrix;
uniform sampler2D uRelief; uniform vec3 uPigment; uniform vec3 uBlood; uniform vec3 uHair; uniform float uGloss;`)
        .replace('#include <map_fragment>', `
	vec3 skT = texture2D( map, vMapUv ).rgb;
	float skHair = skT.b;
	diffuseColor.rgb *= exp( - uPigment * ( skT.r * 2.0 - 1.0 ) - uBlood * ( skT.g * 2.0 - 1.0 ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, uHair, min( 1.0, skHair * 1.15 ) );`)
        // The grain of the skin is laid out on the body itself (three planar projections), so it has one scale
        // everywhere. The face, whose pores are finer, is oilier than the arms.
        .replace('#include <normal_fragment_maps>', `
	vec3 skW = pow( abs( normalize( vSkN ) ), vec3( 4.0 ) ); skW /= skW.x + skW.y + skW.z;
	const mat2 SKG = mat2( 27.0, 19.0, -19.0, 27.0 );   // tiles 3 cm wide, turned so that no row of them lies along the body
	#define GRAIN( uv ) ( texture2D( normalMap, uv ).xyz * 2.0 - 1.0 )
	vec3 gx = GRAIN( SKG * vSkP.zy ) * skW.x, gy = GRAIN( SKG * vSkP.xz ) * skW.y, gz = GRAIN( SKG * vSkP.xy ) * skW.z;
	gx.xy = gx.xy * SKG / 33.0; gy.xy = gy.xy * SKG / 33.0; gz.xy = gz.xy * SKG / 33.0;
	vec3 skB = ( texture2D( uRelief, vMapUv ).rgb - 0.50196 ) * 2.0 + vec3( gy.x + gz.x, gx.y + gz.y, gx.x + gy.y ) * normalScale.x;
	normal = normalize( normal + normalMatrix * skB * faceDirection );
	float skPore = gx.z + gy.z + gz.z;
	roughnessFactor = clamp( roughnessFactor + ( skT.r - 0.5 ) * 0.30 + ( 0.9 - skPore ) * 0.5 + skHair * 0.25, 0.36, 0.95 );`)
        // the film of sweat and oil: a second, sharper highlight, thicker in some places than in others
        .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	material.clearcoat *= uGloss * ( 1.0 - skHair ) * smoothstep( 0.2, 0.75, 1.0 - skT.r ) * smoothstep( 0.35, 0.95, vPart.r );
	material.specularColor *= uGloss * ( 1.0 - 0.6 * skHair ); material.specularColorBlended *= uGloss * ( 1.0 - 0.6 * skHair );`)
        // light spreads under the skin, so no shadow on it is as dark or as sharp as on cloth
        .replace('#include <lights_fragment_begin>', openRims(softShade('0.7'), '0.55 * smoothstep( 0.4, 0.95, vPart.r )'))
        .replace('#include <lights_physical_pars_fragment>', `uniform vec3 uWrap;\n${WRAP}`)
        // skin in the shade of the helmet and collar keeps some red
        .replace('reflectedLight.indirectDiffuse *= vPart.r;', 'reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), vec3( vPart.r ), vec3( 0.8, 1.0, 1.05 ) );');
    },
  });
}

// ─── gear maps ────────────────────────────────────────────────────────
// Baked by tools/gear_maps.py. _n: r, g normal, b the tint of the work (0.5 plain, less in grooves and holes,
// more on thread); _m: masks.
let gear = null;
export function gearMaps() {
  return (gear ||= Promise.all(['glove_n', 'glove_m', 'cleat_n', 'cleat_m'].map(async (k) => {
    const t = await new THREE.TextureLoader().loadAsync(asset(`public/models/${k}.webp`));
    t.flipY = false; t.anisotropy = 8;            // glTF uvs have their origin at the top left
    return [k, t];
  })).then(Object.fromEntries));
}

// Tiling grain of skin, 3 cm across: small flat cells parted by fine lines, with pores where the lines meet.
export function skinGrain() {
  const N = 512, C = 56, P = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) P.push((i + 0.5 + (rnd() - 0.5) * 2.4) / C * N, (j + 0.5 + (rnd() - 0.5) * 2.4) / C * N, 0.75 + rnd() * 0.5);
  const h = new Float32Array(N * N), S = N / C;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ci = Math.floor(x / S), cj = Math.floor(y / S);
    let a = 1e9, b = 1e9, c = 1e9, lift = 0;
    for (let v = cj - 2; v <= cj + 2; v++) for (let u = ci - 2; u <= ci + 2; u++) {
      const k = (((v + C) % C) * C + ((u + C) % C)) * 3;
      let dx = Math.abs(P[k] - x), dy = Math.abs(P[k + 1] - y);
      if (dx > N / 2) dx = N - dx;
      if (dy > N / 2) dy = N - dy;
      const d = Math.hypot(dx, dy);
      if (d < a) { c = b; b = a; a = d; lift = P[k + 2]; } else if (d < b) { c = b; b = d; } else if (d < c) c = d;
    }
    const line = Math.min(1, (b - a) / (S * 0.42)), pore = Math.max(0, 1 - (c - a) / (S * 0.26));
    h[y * N + x] = lift * (1 - (1 - line) ** 2) * 1.5 - pore * 1.6;
  }
  const H = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  const cv = makeCanvas(N, N), ctx = cv.getContext('2d'), img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * 0.9, dy = (H(x, y + 1) - H(x, y - 1)) * 0.9, l = Math.hypot(dx, dy, 1);
    img.data.set([(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (0.5 / l + 0.5) * 255, 255], (y * N + x) * 4);
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ─── eyes ─────────────────────────────────────────────────────────────
// The lids and lashes shade the ball from above and at the corners; without that a perfect glossy ball stares out
// of the helmet. The map is a straight view of the eye's front, so it is looked up by the normal.
export function eyeMaterial(map) {
  return partMaterial({ map, roughness: 0.4, specularIntensity: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.05 }, {
    key: 'eye3',
    hook: (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEyeN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEyeN = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEyeN;')
        .replace('#include <map_fragment>', 'vec3 en = normalize( vEyeN );\n\tdiffuseColor *= texture2D( map, en.xy * 0.5 + 0.5 );')
        .replace('#include <opaque_fragment>', `
	float lid = mix( 0.16, 1.0, smoothstep( 0.42, 0.06, en.y ) ) * mix( 0.45, 1.0, smoothstep( 0.85, 0.35, abs( en.x ) ) ) * mix( 0.7, 1.0, smoothstep( -0.36, -0.2, en.y ) );
	outgoingLight *= lid * 0.8;
#include <opaque_fragment>`);
    },
  });
}

// ─── gloves ───────────────────────────────────────────────────────────
// Receiver gloves: a knit back in the team's colour with moulded ribs, mesh strips between the fingers, a tacky
// silicone palm, a bound cuff with a strap. The shell takes its make-up from the maps; the cuff's uvs are metres * 12.
// Part data: b = 0 shell, .35 cuff, .5 its binding, .8 strap, 1 the strap's tab.
export function gloveMaterial(knitNormal, maps) {
  const u = {
    uPalm: { value: new THREE.Color('#111') }, uTrim: { value: new THREE.Color('#222') }, uTab: { value: new THREE.Color('#fff') },
    uGearN: { value: maps.glove_n }, uGearM: { value: maps.glove_m },
  };
  return partMaterial({ roughness: 0.78, sheen: 0.3, sheenRoughness: 0.5, normalMap: knitNormal, normalScale: new THREE.Vector2(0.5, 0.5) }, {
    uniforms: u, key: 'glove4',
    maps: /* glsl */`
	float shell = 1.0 - step( 0.1, vPart.b ), bind = step( 0.45, vPart.b ) * ( 1.0 - step( 0.65, vPart.b ) );
	float strap = step( 0.65, vPart.b ), tab = smoothstep( 0.88, 0.92, vPart.b ), cuff = ( 1.0 - shell ) * ( 1.0 - bind ) * ( 1.0 - strap );
	vec3 gn = mix( vec3( 0.5 ), texture2D( uGearN, vNormalMapUv ).rgb, shell ), gm = texture2D( uGearM, vNormalMapUv ).rgb * shell;
	float palm = gm.r, strip = gm.g * ( 1.0 - palm );
	vec2 mm = vNormalMapUv * mix( 1000.0 / 12.0, 410.0, shell );
	float px = max( length( fwidth( mm ) ), 1e-4 );
	vec3 mapN = texture2D( normalMap, mm * 0.108 ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale * ( 1.0 - 0.85 * palm ) * ( 1.0 - min( 1.0, 1.2 * gm.b ) ) * ( 1.0 + 0.8 * strip ) * ( 1.0 - 0.5 * tab );
	mapN.xy += ( gn.rg * 2.0 - 1.0 ) * 1.25;
	// ribs: down the elastic cuff, across the binding and the strap's tab
	float rib = mix( mix( mm.x / 2.1, mm.x / 1.5, bind ), mm.x / 2.4, tab ), near = 1.0 - smoothstep( 0.35, 1.1, px );
	mapN.x += sin( rib * 6.2832 ) * ( cuff * 0.34 + bind * 0.28 + tab * 0.4 ) * near;
	${UNIT_TBN}
${GLSL_BLACK}	vec3 cloth = diffuseColor.rgb;
	diffuseColor.rgb = mix( cloth, mix( cloth, uTrim, 0.75 ), max( strip, gm.b ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, uPalm, palm );
	diffuseColor.rgb = mix( diffuseColor.rgb, mix( uTrim, uTrim * 0.55 + uTab * 0.05, tab ), max( strap, bind ) );
	// grooves and holes hold shadow, thread catches light
	diffuseColor.rgb *= mix( 1.0, clamp( gn.b * 2.0, 0.0, 1.0 ), 0.75 );
	diffuseColor.rgb = mix( diffuseColor.rgb, mix( diffuseColor.rgb, uTab, 0.35 ), clamp( gn.b * 2.0 - 1.0, 0.0, 1.0 ) );
	// the strap: stitched along its border
	float se = abs( abs( mm.y ) - 7.8 );
	diffuseColor.rgb = mix( diffuseColor.rgb, uTab, strap * ( 1.0 - tab ) * ( 1.0 - smoothstep( 0.2, 0.45, se ) ) * step( 0.4, fract( mm.x / 2.2 ) ) * near * 0.4 );
	roughnessFactor = mix( roughnessFactor, 0.44, palm );
	roughnessFactor = mix( roughnessFactor, 0.5, max( gm.b, tab ) );
`,
    hook: (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>\nuniform vec3 uPalm; uniform vec3 uTrim; uniform vec3 uTab; uniform sampler2D uGearN; uniform sampler2D uGearM;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	float gl = smoothstep( 0.0, 0.22, dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
	material.sheenColor *= diffuseColor.rgb * mix( 0.2, 1.0, gl ) * ( 1.0 - palm );
	material.specularColor *= mix( 0.6, 1.0, gl ); material.specularColorBlended *= mix( 0.6, 1.0, gl );`);
    },
  });
}

// ─── cleats ───────────────────────────────────────────────────────────
// The other leg's shadow lies as softly on the shoes as on the socks.
export const shoeShade = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', softShade('0.3')); };

// The upper: a ribbed knit with welded film over the toe, the heel and the eyestay, and the swoosh in the same film.
// Its uvs run once along each half of the shoe (about 345 mm) and once up from the plate (about 62 mm).
export function cleatMaterial(knitNormal, maps) {
  const u = { uSwoosh: { value: new THREE.Color('#fff') }, uFilm: { value: new THREE.Color('#222') }, uGearN: { value: maps.cleat_n }, uGearM: { value: maps.cleat_m } };
  return partMaterial({ roughness: 0.74, sheen: 0.25, sheenRoughness: 0.5, normalMap: knitNormal, normalScale: new THREE.Vector2(0.5, 0.5) }, {
    uniforms: u, key: 'cleat1',
    maps: /* glsl */`
	vec3 gn = texture2D( uGearN, vNormalMapUv ).rgb, gm = texture2D( uGearM, vNormalMapUv ).rgb;
	float film = max( gm.r, gm.g );
	vec3 mapN = texture2D( normalMap, vNormalMapUv * vec2( 345.0, 62.0 ) * 0.13 ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale * ( 1.0 - 0.8 * film );
	mapN.xy += ( gn.rg * 2.0 - 1.0 ) * 1.3;
	${UNIT_TBN}
	vec3 yarn = diffuseColor.rgb * mix( 0.70, 1.04, gm.b );
	diffuseColor.rgb = mix( mix( yarn, uFilm, gm.g ), uSwoosh, gm.r );
	diffuseColor.rgb *= clamp( gn.b * 2.0, 0.0, 1.0 );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.5 ), 0.16 * clamp( gn.b * 2.0 - 1.0, 0.0, 1.0 ) );
	roughnessFactor = mix( roughnessFactor, 0.5, film );
`,
    hook: (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>\nuniform vec3 uSwoosh; uniform vec3 uFilm; uniform sampler2D uGearN; uniform sampler2D uGearM;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	material.sheenColor *= diffuseColor.rgb * ( 1.0 - film );
	float cl = mix( 0.24, 0.5, smoothstep( 0.0, 0.2, dot( diffuseColor.rgb, vec3( 0.333 ) ) ) );
	material.specularColor *= cl; material.specularColorBlended *= cl; material.specularF90 *= 2.0 * cl;`);
      shoeShade(shader);
    },
  });
}

// ─── terry ────────────────────────────────────────────────────────────
// Looped towelling for the sweatbands: a dense field of small tufts.
let terryTex = null;
export function terryNormal() {
  if (terryTex) return terryTex;
  const N = 256, h = new Float32Array(N * N);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const G = 26;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const cx = ((i + 0.5 + (j % 2) * 0.5 + (rnd() - 0.5) * 0.35) / G) * N, cy = ((j + 0.5 + (rnd() - 0.5) * 0.35) / G) * N;
    const r = (0.62 + rnd() * 0.16) * (N / G), a = 0.75 + rnd() * 0.25;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d < 1) { const k = ((y + N) % N) * N + ((x + N) % N); h[k] = Math.max(h[k], a * Math.sqrt(1 - d * d)); }
    }
  }
  const c = makeCanvas(N, N), ctx = c.getContext('2d'), img = ctx.createImageData(N, N);
  const H = (x, y) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * 2.2, dy = (H(x, y + 1) - H(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1), o = (y * N + x) * 4;
    img.data.set([(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (0.5 / l + 0.5) * 255, 255], o);
  }
  ctx.putImageData(img, 0, 0);
  terryTex = new THREE.CanvasTexture(c);
  terryTex.wrapS = terryTex.wrapT = THREE.RepeatWrapping;
  return terryTex;
}

// The sweatband: towelling between two ribbed welts (part data g). Its uvs are 50 mm round and 54 mm across.
export function wristbandMaterial() {
  const terry = terryNormal();
  return partMaterial({ color: '#f2f2f0', roughness: 0.95, sheen: 0.8, sheenRoughness: 0.7, sheenColor: new THREE.Color(0.6, 0.6, 0.6), normalMap: terry }, {
    key: 'terry1',
    maps: /* glsl */`
	float welt = step( 0.5, vPart.g ), px = fwidth( vNormalMapUv.x ) * 50.0;
	vec3 mapN = texture2D( normalMap, vNormalMapUv * vec2( 2.6, 2.8 ) ).xyz * 2.0 - 1.0;
	mapN.xy *= 1.1 * ( 1.0 - welt );
	float rib = vNormalMapUv.x * 50.0 / 1.7 * 6.2832, near = 1.0 - smoothstep( 0.4, 1.0, px );
	mapN.x += sin( rib ) * 0.55 * welt * near;
	${UNIT_TBN}
	diffuseColor.rgb *= 1.0 - welt * near * 0.22 * smoothstep( 0.2, 1.0, - cos( rib ) );
`,
  });
}

// ─── eye black ────────────────────────────────────────────────────────
// A grease stick swipe: dense in the middle, ragged and thin where it lifts off.
export function eyeblackAlpha() {
  const W = 256, H = 112, c = makeCanvas(W, H), ctx = c.getContext('2d'), img = ctx.createImageData(W, H);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rows = Array.from({ length: H }, () => [rnd(), rnd(), rnd()]);
  const row = (y, k) => { const f = y / 7, i = Math.floor(f), t = f - i; return rows[i % H][k] * (1 - t) + rows[(i + 1) % H][k] * t; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H;
    const l = 0.13 + 0.05 * row(y, 0), r = 0.9 - 0.13 * row(y, 1) ** 1.5;
    const half = 0.3 * (1 - 0.22 * u) * Math.min(1, ((u - 0.08) * 6) ** 0.5 || 0);
    const s = (a, b, t) => { const q = Math.min(1, Math.max(0, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
    let a = s(l - 0.05, l + 0.05, u) * (1 - s(r - 0.1, r + 0.05, u)) * (1 - s(half - 0.06, half + 0.05, Math.abs(v - 0.5)));
    a *= 0.9 + 0.1 * rnd() - 0.22 * row(y * 1.7 % H, 2) * s(0.45, 0.95, u);
    img.data.set([Math.max(0, a) * 255, Math.max(0, a) * 255, Math.max(0, a) * 255, 255], (y * W + x) * 4);
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = false;
  return t;
}
