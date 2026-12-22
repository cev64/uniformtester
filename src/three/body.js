// Materials of the player outside the uniform cloth: skin, gloves, sweatbands, cleats, eye black.
import * as THREE from 'three';
import { partShader, GLSL_BLACK } from './fabric.js';
import { makeCanvas } from './paint.js';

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

// ─── gloves ───────────────────────────────────────────────────────────
// Receiver gloves: a knit back in the team's colour, a tacky printed palm, a cuff with a strap.
// Part data: g = 0.5 on the seam between back and palm, more on the palm; b = 0 shell, .35 cuff, .8 strap, 1 tab.
export function gloveMaterial(knitNormal) {
  const u = { uPalm: { value: new THREE.Color('#111') }, uTrim: { value: new THREE.Color('#222') }, uTab: { value: new THREE.Color('#fff') } };
  return partMaterial({ roughness: 0.74, sheen: 0.3, sheenRoughness: 0.5, normalMap: knitNormal, normalScale: new THREE.Vector2(0.4, 0.4) }, {
    uniforms: u, key: 'glove3',
    maps: /* glsl */`
	float pw = max( fwidth( vPart.g ) * 0.75, 1e-4 );
	float shell = 1.0 - step( 0.1, vPart.b );
	float palm = smoothstep( 0.5 - pw, 0.5 + pw, vPart.g ) * shell;
	float strap = step( 0.65, vPart.b ), tab = smoothstep( 0.88, 0.92, vPart.b );
	// distance from the seam in millimetres, from the mask's slope over the surface
	float slope = length( vec2( dFdx( vPart.g ), dFdy( vPart.g ) ) ) / max( length( vec2( length( dFdx( vViewPosition ) ), length( dFdy( vViewPosition ) ) ) ), 1e-7 );
	float seamD = ( vPart.g - 0.5 ) / max( slope, 1.0 ) * 1000.0;
	vec2 mm = vNormalMapUv / 12.0 * 1000.0;
	float px = max( length( fwidth( mm ) ), 1e-4 );
	vec3 mapN = texture2D( normalMap, vNormalMapUv * 9.0 ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale * ( 1.0 - palm ) * ( 1.0 - 0.5 * strap );
	// the grip: raised chevrons printed over the palm
	float gr = abs( fract( ( mm.y + abs( fract( mm.x / 9.0 ) - 0.5 ) * 9.0 ) / 3.2 ) - 0.5 ) * 2.0;
	float grip = smoothstep( 0.45, 0.62, gr ) * palm * ( 1.0 - smoothstep( 0.5, 1.6, px ) );
	normal = normalize( tbn * mapN );
${GLSL_BLACK}	diffuseColor.rgb = mix( diffuseColor.rgb, uPalm * mix( 1.0, 0.80, grip ), palm );
	diffuseColor.rgb = mix( diffuseColor.rgb, mix( uTrim, uTab, tab ), strap );
${GLSL_BLACK}	// overlocked seam: a groove at the join and one row of stitches on the back
	float vis = ( 1.0 - smoothstep( 0.4, 1.4, px ) ) * shell;
	diffuseColor.rgb *= 1.0 - 0.55 * ( 1.0 - smoothstep( 0.25, 0.7 + px, abs( seamD ) ) ) * shell;
	float st = ( 1.0 - smoothstep( 0.22, 0.42, abs( seamD + 1.7 ) ) ) * step( 0.35, fract( ( mm.x + mm.y ) / 2.4 ) ) * vis;
	diffuseColor.rgb = mix( diffuseColor.rgb, uTab, st * 0.45 );
	// webbing: stitched border of the strap
	float se = abs( abs( mm.y ) - 7.8 );
	diffuseColor.rgb = mix( diffuseColor.rgb, uTab, strap * ( 1.0 - tab ) * ( 1.0 - smoothstep( 0.2, 0.45, se ) ) * step( 0.4, fract( mm.x / 2.2 ) ) * ( 1.0 - smoothstep( 0.4, 1.4, px ) ) * 0.5 );
	roughnessFactor = mix( roughnessFactor, mix( 0.46, 0.34, grip ), palm );
	roughnessFactor = mix( roughnessFactor, 0.55, strap );
`,
    hook: (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>\nuniform vec3 uPalm; uniform vec3 uTrim; uniform vec3 uTab;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	float gl = smoothstep( 0.0, 0.22, dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) );
	material.sheenColor *= diffuseColor.rgb * mix( 0.2, 1.0, gl ) * ( 1.0 - palm );
	material.specularColor *= mix( 0.6, 1.0, gl ); material.specularColorBlended *= mix( 0.6, 1.0, gl );`);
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
