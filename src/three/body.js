// Materials of the player outside the uniform cloth: skin, gloves, sweatbands, cleats, eye black.
import * as THREE from 'three';
import { partShader, softShade, GLSL_BLACK } from './fabric.js';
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

export function skinMaterial(normalMap) {
  return partMaterial({
    roughness: 0.66, specularIntensity: 0.42, sheen: 0.12, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.32, 0.16, 0.1),
    normalMap, normalScale: new THREE.Vector2(0.55, 0.55),
  }, {
    uniforms: { uWrap: { value: new THREE.Vector3(0.38, 0.16, 0.09) } },
    key: 'skin3',
    hook: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSkP; varying vec3 vSkN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkP = position; vSkN = normal;');
      shader.fragmentShader = shader.fragmentShader
        // Pores and mottling are laid out on the body itself (three planar projections), because the
        // UV islands of the arms meet along the forearm and any pattern in UV space breaks there. Skin is
        // never evenly oily or evenly coloured: patches of a few centimetres, then a finer mottle.
        .replace('#include <common>', '#include <common>\nvarying vec3 vSkP; varying vec3 vSkN; uniform mat3 normalMatrix;')
        .replace('#include <normal_fragment_maps>', `
	vec3 skW = pow( abs( normalize( vSkN ) ), vec3( 4.0 ) ); skW /= skW.x + skW.y + skW.z;
	#define SKIN( s ) ( texture2D( normalMap, vSkP.zy * s ).xyz * skW.x + texture2D( normalMap, vSkP.xz * s ).xyz * skW.y + texture2D( normalMap, vSkP.xy * s ).xyz * skW.z )
	vec3 skA = SKIN( 1.3 ), skB = SKIN( 5.7 ), skC = SKIN( 24.0 );
	float mA = ( skA.x + skA.y - 1.0 ) * 1.6, mB = ( skB.x + skB.y - 1.0 ) * 1.2;
	vec2 px = ( texture2D( normalMap, vSkP.zy * 24.0 ).xy - 0.5 ) * skW.x, py = ( texture2D( normalMap, vSkP.xz * 24.0 ).xy - 0.5 ) * skW.y, pz = ( texture2D( normalMap, vSkP.xy * 24.0 ).xy - 0.5 ) * skW.z;
	vec3 bumpO = vec3( py.x + pz.x, px.y + pz.y, px.x + py.y );
	normal = normalize( normal + normalMatrix * bumpO * normalScale.x * faceDirection );
	roughnessFactor = clamp( roughnessFactor + mA * 0.16 + mB * 0.12, 0.45, 0.92 );
	diffuseColor.rgb *= vec3( 1.0 ) + mA * vec3( 0.05, 0.07, 0.08 ) + mB * vec3( 0.03, 0.045, 0.05 );`)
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
	material.specularColor *= mix( 1.0, 0.55, film ); material.specularColorBlended *= mix( 1.0, 0.55, film );`);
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
