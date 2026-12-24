import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Renders the scene to an HDR multisampled buffer, then finishes the picture:
// ambient occlusion from the depth buffer (where the body, facemask and cloth
// meet), a little bloom on real highlights, and one last pass that applies the
// tone curve, fades the frame's edges into the page colour and dithers.

// ── tone curve ──
// Colour-true: straight through the mid tones so team colours land on their
// hex, then a long shoulder on the brightest channel that keeps the hue, so
// white cloth holds its folds instead of clipping.
const TONE = { start: 0.50, white: 0.34, toe: 0.85, grey: 0.72, desat: 0.08 };
const TONE_GLSL = /* glsl */`
vec3 toneMap(vec3 c) {
  c = max(c, 0.0);
  float x = min(c.r, min(c.g, c.b)), peak = max(c.r, max(c.g, c.b));
  // Take off part of the surface haze (the 4 % every dielectric reflects), which otherwise washes colours
  // out. On black and grey that same light is all there is to show the shape, so most of it stays.
  float sat = (peak - x) / max(peak, 1e-4);
  float toe = ${TONE.toe} * mix(${TONE.grey}, 1.0, smoothstep(0.10, 0.35, sat)) + 0.13 * smoothstep(0.80, 0.95, sat);
  float off = toe * (x < 0.08 ? x - 6.25 * x * x : 0.04);
  c -= off; peak -= off;
  // the whiter the cloth, the sooner the shoulder begins
  float start = mix(${TONE.start.toFixed(2)}, ${TONE.white.toFixed(2)}, smoothstep(0.5, 0.9, min(c.r, min(c.g, c.b)) / max(peak, 1e-4)));
  if (peak < start) return c;
  float d = 1.0 - start, np = 1.0 - d * d / (peak + d - start);
  c *= np / peak;
  return mix(c, vec3(np), 1.0 - 1.0 / (${TONE.desat.toFixed(2)} * (peak - np) + 1.0));
}`;

// Scene-linear value that the curve turns into `hex` (dark colours only)
export function untone(hex, exposure = 1) {
  const want = new THREE.Color(hex), c = want.clone();
  for (let i = 0; i < 40; i++) {
    const x = Math.min(c.r, c.g, c.b), peak = Math.max(c.r, c.g, c.b);
    const { lerp, smoothstep } = THREE.MathUtils, sat = (peak - x) / Math.max(peak, 1e-4);
    const toe = TONE.toe * lerp(TONE.grey, 1, smoothstep(sat, 0.10, 0.35)) + 0.13 * smoothstep(sat, 0.80, 0.95);
    const off = toe * (x - 6.25 * x * x);
    c.setRGB(want.r + off, want.g + off, want.b + off);
  }
  return c.multiplyScalar(1 / exposure);
}

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const AO_FRAG = /* glsl */`
varying vec2 vUv;
uniform highp sampler2D uDepth;
uniform mat4 uProjInv;
uniform vec2 uTexel;            // of the depth buffer
uniform float uScale;           // uv height of 1 m at 1 m
uniform float uAspect;
uniform vec3 uKey;              // toward the key light, view space
const float RADIUS = 0.17;
vec3 at(vec2 uv) {
  vec4 v = uProjInv * vec4(vec3(uv, texture2D(uDepth, uv).r) * 2.0 - 1.0, 1.0);
  return v.xyz / v.w;
}
void main() {
  float d = texture2D(uDepth, vUv).r;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
  vec3 P = at(vUv);
  // normal from whichever neighbours lie on the same surface
  vec3 l = P - at(vUv - vec2(uTexel.x, 0.0)), r = at(vUv + vec2(uTexel.x, 0.0)) - P;
  vec3 b = P - at(vUv - vec2(0.0, uTexel.y)), t = at(vUv + vec2(0.0, uTexel.y)) - P;
  vec3 N = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
  float R = RADIUS * uScale / -P.z;
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float ign2 = fract(52.9829189 * fract(dot(gl_FragCoord.yx + 17.0, vec2(0.06711056, 0.00583715))));
  float occ = 0.0;
  for (int i = 0; i < 14; i++) {
    float f = (float(i) + ign2) / 14.0;
    float a = float(i) * 2.39996323 + ign * 6.2831853;
    vec2 o = vec2(cos(a) / uAspect, sin(a)) * R * (0.03 + 0.97 * f * f);
    vec3 v = at(vUv + o) - P;
    float dd = dot(v, v);
    float fall = max(0.0, 1.0 - dd / (RADIUS * RADIUS));
    // what stands between here and the key counts for more than what is behind it: folds get a lit and a dark side
    float len = sqrt(dd + 1e-6), side = 0.65 + 0.9 * max(0.0, dot(v, uKey) / len);
    occ += fall * side * max(0.0, dot(v, N) / len - 0.08);
  }
  float ao = clamp(1.0 - occ / 14.0 * 2.9, 0.0, 1.0);
  gl_FragColor = vec4(ao, -P.z / 20.0, 0.0, 1.0);
}`;

const AO_BLUR_FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uStep;
void main() {
  vec2 c = texture2D(uTex, vUv).rg;
  float s = c.r, w = 1.0;
  for (int i = -3; i <= 3; i++) {
    if (i == 0) continue;
    vec2 q = texture2D(uTex, vUv + uStep * float(i)).rg;
    float k = exp(-float(i * i) * 0.12) * max(0.0, 1.0 - abs(q.g - c.g) * 20.0 / 0.05);
    s += q.r * k; w += k;
  }
  gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
}`;

const BRIGHT_FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uExposure; uniform float uFirst;
vec3 s(vec2 o) {
  vec3 c = texture2D(uTex, vUv + o * uTexel).rgb;
  if (uFirst > 0.5) {
    c = min(c * uExposure, vec3(12.0));
    float l = max(c.r, max(c.g, c.b));
    c *= smoothstep(1.2, 2.8, l);                // cloth never blooms, only lamps and glints
    c /= 1.0 + 0.15 * l;
  }
  return c;
}
void main() {
  vec3 c = s(vec2(0.0)) * 0.25;
  c += (s(vec2(1.0, 1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, -1.0))) * 0.125;
  c += (s(vec2(2.0, 0.0)) + s(vec2(-2.0, 0.0)) + s(vec2(0.0, 2.0)) + s(vec2(0.0, -2.0))) * 0.0625;
  gl_FragColor = vec4(c, 1.0);
}`;
const UP_FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D uTex; uniform sampler2D uAdd; uniform vec2 uTexel; uniform float uMix;
void main() {
  vec3 c = texture2D(uTex, vUv).rgb * 4.0;
  c += (texture2D(uTex, vUv + uTexel * vec2(1.0, 0.0)).rgb + texture2D(uTex, vUv - uTexel * vec2(1.0, 0.0)).rgb + texture2D(uTex, vUv + uTexel * vec2(0.0, 1.0)).rgb + texture2D(uTex, vUv - uTexel * vec2(0.0, 1.0)).rgb) * 2.0;
  c += texture2D(uTex, vUv + uTexel).rgb + texture2D(uTex, vUv - uTexel).rgb + texture2D(uTex, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(uTex, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  gl_FragColor = vec4(c / 16.0 * uMix + texture2D(uAdd, vUv).rgb, 1.0);
}`;

const FINAL_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D uTex, uAO, uBloom;
uniform float uExposure, uAOOn, uBloomOn;
uniform vec3 uPage;                  // linear page colour
uniform vec4 uEdge;                  // fade widths: left, right, bottom, top (fraction of the frame)
uniform vec4 uEdgeAmt;
${TONE_GLSL}
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float fade(float x, float w) { return w <= 0.0 ? 0.0 : pow(1.0 - smoothstep(0.0, w, x), 1.5); }
void main() {
  vec3 c = texture2D(uTex, vUv).rgb;
  if (uAOOn > 0.5) {
    float ao = texture2D(uAO, vUv).r;
    // light bounces between folds of the same colour: occluded bright cloth keeps its hue
    vec3 a = clamp(c, 0.0, 0.9);
    vec3 multi = max(vec3(ao), ((ao * (2.0404 * a - 0.3324) + (-4.7951 * a + 0.6417)) * ao + (2.7552 * a + 0.6903)) * ao);
    c *= mix(vec3(1.0), multi, 0.92);
  }
  c *= uExposure;
  if (uBloomOn > 0.5) c += texture2D(uBloom, vUv).rgb * 0.055;
  c = toneMap(c);
  float e = max(max(fade(vUv.x, uEdge.x) * uEdgeAmt.x, fade(1.0 - vUv.x, uEdge.y) * uEdgeAmt.y),
                max(fade(vUv.y, uEdge.z) * uEdgeAmt.z, fade(1.0 - vUv.y, uEdge.w) * uEdgeAmt.w));
  c = mix(c, uPage, clamp(e, 0.0, 1.0));
  c = toSRGB(c);
  // half a code value of triangular noise: no banding in the dark gradients
  vec3 n = fract(vec3(52.9829189, 41.7352, 63.1031) * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 n2 = fract(vec3(52.9829189, 41.7352, 63.1031) * fract(dot(gl_FragCoord.yx + 5.588, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(c + (n - n2) / 255.0 * 0.75, 1.0);
}`;

export class StagePost {
  constructor(renderer, { page, exposure }) {
    this.renderer = renderer;
    this.exposure = exposure;
    this.quad = new FullScreenQuad();
    const mk = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    const V2 = () => ({ value: new THREE.Vector2() }), T = () => ({ value: null });
    this.m = {
      ao: mk(AO_FRAG, { uDepth: T(), uProjInv: { value: new THREE.Matrix4() }, uTexel: V2(), uScale: { value: 1 }, uAspect: { value: 1 }, uKey: { value: this.key = new THREE.Vector3(0, 0, 1) } }),
      aoBlur: mk(AO_BLUR_FRAG, { uTex: T(), uStep: V2() }),
      down: mk(BRIGHT_FRAG, { uTex: T(), uTexel: V2(), uExposure: { value: 1 }, uFirst: { value: 0 } }),
      up: mk(UP_FRAG, { uTex: T(), uAdd: T(), uTexel: V2(), uMix: { value: 1 } }),
      final: mk(FINAL_FRAG, { uTex: T(), uAO: T(), uBloom: T(), uExposure: { value: exposure }, uAOOn: { value: 0 }, uBloomOn: { value: 0 },
        uPage: { value: new THREE.Color(page) }, uEdge: { value: new THREE.Vector4() }, uEdgeAmt: { value: new THREE.Vector4() } }),
    };
    this.targets = {};
  }

  // (re)allocates a buffer only when its size or format changes
  target(name, w, h, opts = {}) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    let t = this.targets[name];
    const key = JSON.stringify(opts);
    if (t && t.userKey !== key) { t.depthTexture?.dispose(); t.dispose(); t = null; }
    if (!t) {
      const { depth, ...o } = opts;
      t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
      if (depth) t.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      t.userKey = key;
      this.targets[name] = t;
    } else if (t.width !== w || t.height !== h) t.setSize(w, h);
    return t;
  }

  pass(mat, to) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  render(scene, camera, w, h, q) {
    const r = this.renderer, M = this.m;
    const main = this.target('main', w, h, { samples: q.samples, depthBuffer: true, depth: q.ao });
    r.setRenderTarget(main);
    r.render(scene, camera);

    const F = M.final.uniforms;
    F.uTex.value = main.texture;
    F.uExposure.value = this.exposure;
    F.uAOOn.value = q.ao ? 1 : 0;
    if (q.ao) {
      const aw = w / 2, ah = h / 2;
      const a = this.target('ao1', aw, ah), b = this.target('ao2', aw, ah);
      const U = M.ao.uniforms;
      U.uDepth.value = main.depthTexture;
      U.uProjInv.value.copy(camera.projectionMatrixInverse);
      U.uTexel.value.set(1 / main.width, 1 / main.height);
      U.uScale.value = camera.projectionMatrix.elements[5] / 2;
      U.uAspect.value = w / h;
      this.pass(M.ao, a);
      M.aoBlur.uniforms.uTex.value = a.texture; M.aoBlur.uniforms.uStep.value.set(1 / a.width, 0); this.pass(M.aoBlur, b);
      M.aoBlur.uniforms.uTex.value = b.texture; M.aoBlur.uniforms.uStep.value.set(0, 1 / a.height); this.pass(M.aoBlur, a);
      F.uAO.value = a.texture;
    }
    F.uBloomOn.value = q.bloom ? 1 : 0;
    if (q.bloom) {
      const L = [];
      let src = main;
      for (let i = 0; i < 5; i++) {
        const t = this.target(`d${i}`, w >> (i + 2), h >> (i + 2));
        const U = M.down.uniforms;
        U.uTex.value = src.texture;
        U.uTexel.value.set(1 / src.width, 1 / src.height).multiplyScalar(i ? 1 : 1.5);
        U.uFirst.value = i ? 0 : 1;
        U.uExposure.value = this.exposure;
        this.pass(M.down, t);
        L.push(t); src = t;
      }
      for (let i = 3; i >= 0; i--) {
        const t = this.target(`u${i}`, L[i].width, L[i].height);
        const U = M.up.uniforms;
        U.uTex.value = src.texture; U.uAdd.value = L[i].texture;
        U.uTexel.value.set(1 / src.width, 1 / src.height);
        U.uMix.value = 1.0;
        this.pass(M.up, t);
        src = t;
      }
      F.uBloom.value = src.texture;
    }
    this.pass(M.final, null);
  }

  // drop the optional buffers a lower quality level does not need
  trim(q) {
    for (const [k, t] of Object.entries(this.targets)) {
      if ((k.startsWith('ao') && !q.ao) || (/^[du]\d/.test(k) && !q.bloom)) { t.dispose(); delete this.targets[k]; }
    }
  }

  dispose() {
    for (const t of Object.values(this.targets)) { t.depthTexture?.dispose(); t.dispose(); }
    for (const m of Object.values(this.m)) m.dispose();
  }
}
