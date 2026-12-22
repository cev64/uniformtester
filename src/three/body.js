// Materials of the player outside the uniform cloth: skin, gloves, sweatbands, cleats, eye black.
import * as THREE from 'three';
import { partShader } from './fabric.js';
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
    roughness: 0.56, specularIntensity: 0.55, sheen: 0.2, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.32, 0.16, 0.1),
    clearcoat: 0.09, clearcoatRoughness: 0.45, normalMap, normalScale: new THREE.Vector2(0.3, 0.3),
  }, {
    uniforms: { uWrap: { value: new THREE.Vector3(0.38, 0.16, 0.09) } },
    key: 'skin',
    hook: (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', `uniform vec3 uWrap;\n${WRAP}`)
        // skin in the shade of the helmet and collar keeps some red
        .replace('reflectedLight.indirectDiffuse *= vPart.r;', 'reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), vec3( vPart.r ), vec3( 0.8, 1.0, 1.05 ) );');
    },
  });
}

// ─── gloves ───────────────────────────────────────────────────────────
// Receiver gloves: knit back, tacky silicone palm in a contrast colour, a cuff
// with a strap. Part data: g = palm, b = 0 shell, .35 cuff, 1 strap.
export function gloveMaterial(knitNormal) {
  const u = { uPalm: { value: new THREE.Color('#222') }, uTrim: { value: new THREE.Color('#222') } };
  return partMaterial({ roughness: 0.72, sheen: 0.4, sheenRoughness: 0.5, normalMap: knitNormal, normalScale: new THREE.Vector2(0.4, 0.4) }, {
    uniforms: u, key: 'glove',
    maps: /* glsl */`
	float palm = smoothstep( 0.44, 0.56, vPart.g );
	float strap = smoothstep( 0.8, 0.9, vPart.b );
	vec3 mapN = texture2D( normalMap, vNormalMapUv * 9.0 ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale * ( 1.0 - 0.85 * palm );
	// the stitched edge where palm and back meet
	float edge = 1.0 - smoothstep( 0.0, 0.16, abs( vPart.g - 0.5 ) );
	normal = normalize( tbn * mapN );
	diffuseColor.rgb = mix( diffuseColor.rgb, uPalm, palm );
	diffuseColor.rgb = mix( diffuseColor.rgb, uTrim, strap );
	diffuseColor.rgb *= 1.0 - 0.35 * edge * step( vPart.b, 0.1 );
	roughnessFactor = mix( roughnessFactor, 0.42, palm );
	roughnessFactor = mix( roughnessFactor, 0.5, strap );
`,
    hook: (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>\nuniform vec3 uPalm; uniform vec3 uTrim;'); },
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
