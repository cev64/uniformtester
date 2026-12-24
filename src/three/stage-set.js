import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// The set: a blacked-out stadium at night. Polished dark floor with yard lines
// and hash marks, haze in the team's colour, the bowl's ribbon boards and two
// banks of floodlights far behind the player, out of focus.
//
// Everything is one full-screen shader that intersects the view ray with the
// floor and a far backdrop, so there is no geometry to end in a hard edge and
// lines are filtered analytically. It works in the rig frame (see Stage): the
// set stays put on screen while the player turns.
//
// Two stages side by side form one set. `uShear` turns each stage's rays into
// those of a single camera standing between the players, so the floor lines,
// vanishing point, haze and lights run through the seam (see Stage.layout).

const AREA = 2.6;        // metres of floor covered by the baked occlusion map
const MAP = 512;

// Tileable noise: R soft clouds, G mid grain, B fine grain
function noiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  let s = 1234567;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const layer = (cells) => {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    return (x, y) => {
      const fx = (x / size) * cells, fy = (y / size) * cells;
      const x0 = Math.floor(fx), y0 = Math.floor(fy);
      const tx = fx - x0, ty = fy - y0, ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
      const at = (i, j) => g[((j % cells) * cells) + (i % cells)];
      return (at(x0, y0) * (1 - ux) + at(x0 + 1, y0) * ux) * (1 - uy) + (at(x0, y0 + 1) * (1 - ux) + at(x0 + 1, y0 + 1) * ux) * uy;
    };
  };
  const fbm = (cells, n) => {
    const ls = Array.from({ length: n }, (_, i) => layer(cells << i));
    return (x, y) => { let v = 0, a = 0.5, t = 0; for (const l of ls) { v += a * l(x, y); t += a; a *= 0.5; } return v / t; };
  };
  const r = fbm(4, 5), g = fbm(16, 4), b = fbm(64, 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = r(x, y) * 255; data[i + 1] = g(x, y) * 255; data[i + 2] = b(x, y) * 255; data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

const SET_VERT = /* glsl */`
uniform mat4 uProjInv;
varying vec3 vRay;
void main() {
  gl_Position = vec4(position.xy, 1.0, 1.0);
  vec4 v = uProjInv * vec4(position.xy, 1.0, 1.0);
  vRay = v.xyz / -v.z;          // view-space ray with unit forward component
}`;

const SET_FRAG = /* glsl */`
#include <common>
varying vec3 vRay;
uniform mat3 uCamRot;           // view → rig rotation
uniform vec3 uCam;              // camera in the rig frame (player at the origin)
uniform float uShear;
uniform vec4 uSpots;            // x of this player and of his neighbour in the set, z of both cameras
uniform vec3 uTintA, uTintA2, uTintB, uTintB2;
uniform float uHasB;
uniform float uPulse;
uniform float uBankX;
uniform float uDetail;
uniform float uGain;
uniform sampler2D uNoise;
uniform sampler2D uOcc;         // R: floor sky visibility under the player, G: height of the body above
uniform sampler2D uReflect;
uniform mat4 uReflectMat;
uniform float uReflectOn;
uniform vec2 uReflectSize;
uniform highp sampler2D uShadow;
uniform mat4 uShadowMat;
uniform mat3 uRigRot;           // rig → world
uniform vec3 uKeyDir;           // rig frame
uniform vec3 uBase;

float gauss(float x, float s) { return exp(-(x * x) / (2.0 * s * s)); }

// one bank of lamps, out of focus. p: position on the backdrop relative to the bank's centre
vec3 bank(vec2 p, float blur) {
  p.y += p.x * 0.06;
  vec2 cell = vec2(0.36, 0.34);
  vec2 g = p / cell + vec2(3.0, 1.5);
  vec2 id = floor(g);
  vec2 f = (fract(g) - 0.5) * cell;
  float inside = step(0.0, id.x) * step(id.x, 5.0) * step(0.0, id.y) * step(id.y, 2.0);
  float vary = 0.5 + 0.65 * fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
  float r = length(f);
  float disc = (smoothstep(0.170, 0.035, r) * 1.5 + exp(-r * r * 260.0) * 5.0);
  float sharp = inside * disc * vary * vary * step(blur, 0.01);
  vec2 q = max(abs(p) - vec2(0.95, 0.40), 0.0);
  float d = length(q);
  float halo = exp(-d * 2.2) * 0.26 + exp(-d * 0.75) * 0.075 * (1.0 - blur) + blur * gauss(p.x, 0.42) * gauss(p.y, 2.6) * 0.5;
  return vec3(0.93, 0.97, 1.0) * (sharp * 1.25 + halo * 0.42 + (1.0 - blur) * exp(-abs(p.y) * 5.0) * exp(-abs(p.x) * 0.55) * 0.05);
}

// shafts of light falling from a bank through the haze
float shafts(vec2 p, float side) {
  float d = length(p);
  float a = atan(-p.x * side, -p.y);          // 0 = straight down, positive = toward the middle
  float n = texture2D(uNoise, vec2(a * 0.42 + side * 0.13, 0.31)).g * 0.75 + texture2D(uNoise, vec2(a * 1.3, 0.77)).g * 0.25;
  float fan = smoothstep(-0.5, 0.05, a) * smoothstep(1.5, 0.7, a);
  return fan * smoothstep(0.34, 0.74, n) * exp(-d * 0.24) * smoothstep(0.3, 1.8, d);
}

// The far side of the stadium. X, Y in metres on a plane behind the player.
vec3 backdrop(vec2 P, float blur) {
  float y = max(P.y, 0.0);
  vec3 c = uBase;
  float cloud = texture2D(uNoise, P * vec2(0.021, 0.035) + 0.2).r;
  float cloud2 = texture2D(uNoise, P * vec2(0.05, 0.09) + 0.6).r;
  float haze = 0.55 + 0.9 * (cloud * 0.6 + cloud2 * 0.4 - 0.2);

  // lit haze over the field, strongest low down, taking the team's colour behind each player
  float low = exp(-y * 0.34);
  vec2 qa = vec2(P.x - uSpots.x * 2.1, P.y - 2.2), qb = vec2(P.x - uSpots.y * 2.1, P.y - 2.2);
  float ga = exp(-dot(qa * vec2(0.23, 0.30), qa * vec2(0.23, 0.30)));
  float gb = exp(-dot(qb * vec2(0.23, 0.30), qb * vec2(0.23, 0.30))) * uHasB;
  c += vec3(0.80, 0.90, 1.0) * low * 0.0075 * haze;
  c += (uTintA * ga + uTintB * gb) * (0.070 + 0.11 * uPulse) * haze;

  // the bowl: two ribbon boards curving up toward the ends, faint stands between them
  float bow = P.x * P.x * 0.0065;
  float soft = 1.0 + blur * 14.0;
  float seg = 0.62 + 0.38 * smoothstep(0.35, 0.6, texture2D(uNoise, vec2(P.x * 0.035, 0.12)).r);
  float mixAB = uHasB * smoothstep(-2.2, 2.2, (P.x - 0.5 * (uSpots.x + uSpots.y)) * sign(uSpots.y - uSpots.x + 1e-4));
  vec3 rib1 = mix(uTintA, uTintB, mixAB), rib2 = mix(uTintA2, uTintB2, mixAB);
  float r1 = gauss(P.y - 1.42 - bow, 0.045 * soft) / soft, h1 = gauss(P.y - 1.42 - bow, 0.32);
  float r2 = gauss(P.y - 2.62 - bow * 1.6, 0.038 * soft) / soft, h2 = gauss(P.y - 2.62 - bow * 1.6, 0.30);
  float ends = 0.35 + 0.65 * smoothstep(0.6, 5.0, abs(P.x - uSpots.x) * mix(1.0, 0.0, uHasB) + 5.0 * uHasB);
  c += rib1 * (r1 * 0.55 * seg + h1 * 0.040) * ends;
  c += rib2 * (r2 * 0.38 * seg + h2 * 0.028) * ends;
  float stands = smoothstep(1.45, 1.8, P.y - bow) * smoothstep(9.0, 3.0, P.y);
  // people in the stands: a dim grain in rows, and a few phones held up
  float row = 0.6 + 0.4 * sin((P.y - bow) * 24.0);
  float crowd = texture2D(uNoise, P * vec2(1.1, 1.7)).b * row;
  c += vec3(0.75, 0.86, 1.0) * stands * crowd * 0.0065 * (1.0 - blur);
  vec2 pc = vec2(P.x, P.y - bow) * vec2(3.1, 3.6), pid = floor(pc);
  vec2 rnd = fract(sin(vec2(dot(pid, vec2(127.1, 311.7)), dot(pid, vec2(269.5, 183.3)))) * 43758.5453);
  float phone = smoothstep(0.13, 0.05, length(fract(pc) - 0.25 - 0.5 * rnd)) * step(0.90, fract(rnd.x * 7.3 + rnd.y * 3.1));
  c += vec3(0.8, 0.9, 1.0) * stands * phone * (0.02 + 0.05 * rnd.y) * (1.0 - blur);

  // floodlights
  float bx = uBankX;
  vec2 L = P - vec2(-bx, 3.72), R = P - vec2(bx, 3.72);
  c += (bank(L, blur) + bank(vec2(-R.x, R.y), blur)) * (1.0 + 0.6 * uPulse);
  c += vec3(0.86, 0.93, 1.0) * (shafts(L, -1.0) + shafts(R, 1.0)) * 0.020 * haze * (1.0 + 1.5 * uPulse) * (1.0 - blur);
  return c;
}

vec3 backdropAlong(vec3 o, vec3 d, float blur) {
  float t = (-15.0 - o.z) / min(d.z, -0.02);
  return backdrop((o + d * t).xy, blur);
}

float lineAA(float d, float half_, float w) { return clamp((half_ - abs(d)) / max(w, 1e-5) + 0.5, 0.0, 1.0) * min(1.0, 2.0 * half_ / max(w, 1e-5)); }

float keyShadow(vec3 p) {
  vec4 q = uShadowMat * vec4(uRigRot * p, 1.0);
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 1.0;
  float phi = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  // the half shadow opens with distance from the feet, as the part of him that throws it is higher up
  float R = 0.003 + 0.030 * smoothstep(0.05, 1.5, length(p.xz)), s = 0.0;
  for (int i = 0; i < 14; i++) {
    float r = sqrt((float(i) + 0.5) / 14.0), a = float(i) * 2.39996323 + phi;
    s += step(q.z - 0.0012, texture2D(uShadow, q.xy + vec2(cos(a), sin(a)) * r * R).r);
  }
  return s / 14.0;
}

vec3 floorColor(vec3 p, vec3 s, vec3 rd, vec3 rds, float t) {
  vec3 v = normalize(rd);
  float cosT = max(-v.y, 0.0);
  float w = fwidth(s.z), wx = fwidth(s.x);
  float dist = length(s.xz - vec2(uSpots.x, 0.0));

  // surface: sealed black resin, slightly cloudy, with fine grit up close
  float clouds = texture2D(uNoise, s.xz * 0.19).r * 0.6 + texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * s.xz * 0.57).r * 0.4;
  float grit = texture2D(uNoise, s.xz * 2.3).g;
  float fine = texture2D(uNoise, mat2(0.6, 0.8, -0.8, 0.6) * s.xz * 9.0).b;
  float rough = clamp(0.30 + 0.55 * (clouds - 0.3) + 0.25 * (grit - 0.5), 0.1, 0.9);
  vec3 alb = vec3(0.020, 0.0212, 0.023) * (0.65 + 0.7 * clouds) * (0.8 + 0.4 * grit) * (0.82 + 0.36 * fine);

  // field markings: yard lines every 5 yd (one just behind the heels), hash marks every yard
  float zl = s.z + 0.42;
  float k5 = zl - 4.572 * floor(zl / 4.572 + 0.5);
  float line = lineAA(k5, 0.051, w);
  float k1 = zl - 0.9144 * floor(zl / 0.9144 + 0.5);
  float hx = abs(abs(s.x) - 2.82);
  float hash = lineAA(k1, 0.045, w) * smoothstep(0.30 + wx, 0.30 - wx, hx) * step(0.1, abs(k5));
  float wear = smoothstep(0.24, 0.50, texture2D(uNoise, s.xz * vec2(0.9, 1.6)).g * 0.65 + fine * 0.35);
  float paint = max(line, hash * 0.85) * mix(0.72, 1.0, wear) * uGain;
  alb = mix(alb, vec3(0.42, 0.43, 0.44), paint * 0.86);

  // light: a soft pool around each player, the key's shadow, occlusion under the body
  vec2 da = (s.xz - vec2(uSpots.x, 0.15)) * vec2(0.62, 0.40), db = (s.xz - vec2(uSpots.y, 0.15)) * vec2(0.62, 0.40);
  float pool = exp(-dot(da, da)) + uHasB * exp(-dot(db, db));
  float edge = smoothstep(${(AREA / 2).toFixed(2)}, ${(AREA / 2 - 0.25).toFixed(2)}, max(abs(p.x), abs(p.z)));
  vec2 pw = (uRigRot * p).xz;
  vec2 occ = texture2D(uOcc, pw / ${AREA.toFixed(1)} + 0.5).rg;
  float ao = mix(1.0, occ.r, edge);
  // the shadow ends before it would reach the neighbour's half of the picture
  float far_ = mix(1.25, min(1.25, 0.48 * abs(uSpots.x - uSpots.y)), uHasB);
  float sh = mix(1.0, keyShadow(p), smoothstep(far_, far_ * 0.28, length(p.xz)));
  vec3 lit = vec3(1.0, 0.985, 0.96) * pool * (1.55 * sh + 0.55 * ao) * ao + vec3(0.05, 0.055, 0.06) * ao;
  lit += (uTintA * exp(-dot(da, da) * 0.5) + uTintB * uHasB * exp(-dot(db, db) * 0.5)) * 0.35 * ao;
  vec3 c = alb * lit;

  // reflections: Fresnel, softened by the surface
  float F = 0.035 + 0.965 * pow(1.0 - cosT, 5.0);
  float kr = F * mix(0.62, 0.34, rough) * mix(1.0, 0.45, paint);
  vec3 r = vec3(rds.x, -rds.y, rds.z);
  r.x += (grit - 0.5) * 0.02;
  vec3 mir = backdropAlong(s, r, 0.72);
  float occR = mix(0.12, 1.0, ao);
  if (uReflectOn > 0.5) {
    vec4 q = uReflectMat * vec4(uRigRot * p, 1.0);
    vec2 uv = q.xy / q.w + vec2(grit - 0.5, fine - 0.5) * 0.0035;
    // the reflected point is about this high above the floor: the higher, the more it is smeared
    float h = clamp((p.z - 0.05) * cosT / max(0.12, sqrt(1.0 - cosT * cosT)), 0.0, 1.2);
    float spread = (0.004 + 0.085 * h) * (0.6 + 0.9 * rough) / max(t, 0.4) * 5.0;
    vec4 acc = vec4(0.0);
    float tw = 0.0;
    float lod = clamp(log2(max(spread * uReflectSize.y * 0.45, 1.0)), 0.0, 5.0);
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    for (int i = 0; i < 9; i++) {
      float f = (float(i) - 4.0 + jit * 0.8) / 4.0;
      float g = exp(-f * f * 1.8);
      acc += textureLod(uReflect, uv + vec2(0.0, f * spread), lod) * g;
      tw += g;
    }
    acc /= tw;
    acc *= smoothstep(0.62, 0.06, h);
    mir = mix(mir * occR, acc.rgb / max(acc.a, 1e-3), clamp(acc.a, 0.0, 1.0));
  } else mir *= occR;
  c += mir * kr;

  // sheen of the overhead lights on the resin
  c += vec3(0.9, 0.95, 1.0) * F * (1.0 - rough) * 0.030 * pool * ao * sh;
  return c;
}

void main() {
  vec3 rd = uCamRot * vRay;
  vec3 rds = rd; rds.x += uShear;
  vec3 col;
  vec3 far = backdropAlong(uCam, vec3(rds.xy, min(rds.z, -0.15)), 0.0);
  if (rd.y < -1e-4) {
    float t = uCam.y / -rd.y;
    vec3 p = uCam + rd * t, s = uCam + rds * t;
    vec3 f = floorColor(p, s, rd, rds, t);
    float fog = 1.0 - exp(-pow(max(0.0, -p.z - 0.6) / 7.5, 1.6));
    fog = max(fog, smoothstep(-11.0, -15.0, p.z));
    col = mix(f, far, fog);        // the haze in front of the far side is the far side's own light
  } else col = far;
  col = uBase + (col - uBase) * mix(0.55, 1.0, smoothstep(0.0, 0.10, max(col.r, max(col.g, col.b))));   // deep, clean blacks around him
  gl_FragColor = vec4(col, 1.0);
}`;

// Visible part of the sky at each floor point: march outward over the height
// of the body above the floor and keep the lowest angle at which it blocks.
const OCC_FRAG = /* glsl */`
uniform sampler2D uHeight;
varying vec2 vUv;
void main() {
  float sum = 0.0;
  for (int a = 0; a < 20; a++) {
    float an = (float(a) + 0.5) / 20.0 * 6.2831853;
    vec2 d = vec2(cos(an), sin(an));
    float m = 50.0;                       // tangent of the lowest blocked elevation
    for (int i = 0; i < 18; i++) {
      float r = 0.004 * pow(1.36, float(i));
      vec2 uv = vUv + d * r / ${AREA.toFixed(1)};
      float h = texture2D(uHeight, uv).r;
      if (h < 5.0) m = min(m, max(h - 0.002, 0.0) / r);
    }
    sum += m * m / (1.0 + m * m);         // sin² of that angle = visible share of the cosine-weighted sky
  }
  gl_FragColor = vec4(sum / 20.0, texture2D(uHeight, vUv).r, 0.0, 1.0);
}`;
const BLUR_FRAG = /* glsl */`
uniform sampler2D uTex; uniform vec2 uStep; varying vec2 vUv;
void main() {
  vec4 c = texture2D(uTex, vUv) * 0.2270270270;
  c += (texture2D(uTex, vUv + uStep * 1.3846153846) + texture2D(uTex, vUv - uStep * 1.3846153846)) * 0.3162162162;
  c += (texture2D(uTex, vUv + uStep * 3.2307692308) + texture2D(uTex, vUv - uStep * 3.2307692308)) * 0.0702702703;
  gl_FragColor = c;
}`;
const QUAD_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// The light behind the player in a team's colour: same hue, brightness evened
// out so navy and gold glow alike; black, silver and white teams get cool white.
function glow(hex, fallback = 0x9fb4cc) {
  const c = new THREE.Color(hex);
  const hsl = c.getHSL({}, THREE.SRGBColorSpace);
  if (hsl.s < 0.14 || hsl.l < 0.045 || hsl.l > 0.94) c.set(fallback);
  else c.setHSL(hsl.h, Math.min(0.92, hsl.s), THREE.MathUtils.clamp(hsl.l, 0.42, 0.62), THREE.SRGBColorSpace);
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return c.multiplyScalar(0.30 / Math.max(0.12, Math.sqrt(l) * 0.55 + l * 0.45));
}

export class StageSet {
  constructor(renderer, { base }) {
    this.renderer = renderer;
    this.noise = noiseTexture();
    this.quad = new FullScreenQuad();
    const mapOpts = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false };
    this.height = new THREE.WebGLRenderTarget(MAP, MAP, { ...mapOpts, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.occ = new THREE.WebGLRenderTarget(MAP, MAP, mapOpts);
    this.occ2 = new THREE.WebGLRenderTarget(MAP, MAP, mapOpts);
    this.reflect = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.reflectCam = new THREE.PerspectiveCamera();
    this.reflectCam.matrixAutoUpdate = false;

    // starts fully open: no body, no occlusion
    renderer.setRenderTarget(this.occ);
    const old = renderer.getClearColor(new THREE.Color()), oldA = renderer.getClearAlpha();
    renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.setClearColor(old, oldA);
    renderer.setRenderTarget(null);

    const tint = () => new THREE.Color(0.1, 0.12, 0.15);
    this.uniforms = {
      uProjInv: { value: new THREE.Matrix4() }, uCamRot: { value: new THREE.Matrix3() }, uCam: { value: new THREE.Vector3() },
      uShear: { value: 0 }, uSpots: { value: new THREE.Vector4() },
      uTintA: { value: tint() }, uTintA2: { value: tint() }, uTintB: { value: tint() }, uTintB2: { value: tint() },
      uHasB: { value: 0 }, uPulse: { value: 0 }, uBankX: { value: 4.6 }, uDetail: { value: 1 }, uGain: { value: 1 },
      uNoise: { value: this.noise }, uOcc: { value: this.occ.texture },
      uReflect: { value: this.reflect.texture }, uReflectMat: { value: new THREE.Matrix4() }, uReflectOn: { value: 0 }, uReflectSize: { value: new THREE.Vector2(1, 1) },
      uShadow: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uRigRot: { value: new THREE.Matrix3() }, uKeyDir: { value: new THREE.Vector3() },
      uBase: { value: new THREE.Color().copy(base) },
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SET_VERT, fragmentShader: SET_FRAG, depthWrite: false, depthTest: true, toneMapped: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;      // last of the opaques: covered pixels cost nothing
    this.tint = { a: tint(), a2: tint(), toA: tint(), toA2: tint() };
    this.setBackdrop({}, true);
  }

  setBackdrop({ primary, secondary } = {}, instant = false) {
    const p = glow(primary || '#5f7690'), s = glow(secondary || primary || '#8496a8');
    this.tint.toA.copy(p);
    this.tint.toA2.copy(s);
    if (instant) { this.tint.a.copy(p); this.tint.a2.copy(s); }
  }

  // eases the tint toward the last setBackdrop; true while it is still moving
  stepTint(dt, instant) {
    const { a, a2, toA, toA2 } = this.tint;
    const gap = Math.max(...['r', 'g', 'b'].map((k) => Math.max(Math.abs(a[k] - toA[k]), Math.abs(a2[k] - toA2[k]))));
    if (gap === 0) return false;
    if (instant || gap < 0.002) { a.copy(toA); a2.copy(toA2); return true; }
    const k = 1 - Math.exp(-dt / 0.16);
    a.lerp(toA, k); a2.lerp(toA2, k);
    return true;
  }

  // Bakes how much sky each floor point sees past the player's body. The pose
  // is fixed, so this runs once per outfit rather than every frame.
  bakeOcclusion(scene) {
    const r = this.renderer;
    if (!this.occMats) {
      this.occMats = {
        height: new THREE.ShaderMaterial({
          side: THREE.DoubleSide,
          vertexShader: 'varying float vY; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
          fragmentShader: 'varying float vY; void main(){ gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }',
        }),
        occ: new THREE.ShaderMaterial({ uniforms: { uHeight: { value: this.height.texture } }, vertexShader: QUAD_VERT, fragmentShader: OCC_FRAG, depthTest: false, depthWrite: false }),
        blur: new THREE.ShaderMaterial({ uniforms: { uTex: { value: null }, uStep: { value: new THREE.Vector2() } }, vertexShader: QUAD_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false }),
      };
      // seen from below, laid out so that u = x and v = z
      const cam = new THREE.OrthographicCamera(-AREA / 2, AREA / 2, AREA / 2, -AREA / 2, 0, 2.2);
      cam.position.set(0, -0.05, 0);
      cam.up.set(0, 0, 1);
      cam.lookAt(0, 1, 0);
      cam.updateMatrixWorld();
      this.occCam = cam;
    }
    const M = this.occMats;
    const autoShadow = r.shadowMap.enabled;
    const old = r.getClearColor(new THREE.Color()), oldA = r.getClearAlpha();
    r.shadowMap.enabled = false;
    this.mesh.visible = false;
    scene.overrideMaterial = M.height;
    r.setRenderTarget(this.height);
    r.setClearColor(new THREE.Color(9, 9, 9), 1);
    r.clear();
    r.render(scene, this.occCam);
    scene.overrideMaterial = null;
    this.mesh.visible = true;
    const pass = (mat, to) => { this.quad.material = mat; r.setRenderTarget(to); this.quad.render(r); };
    pass(M.occ, this.occ2);
    M.blur.uniforms.uTex.value = this.occ2.texture; M.blur.uniforms.uStep.value.set(1.2 / MAP, 0); pass(M.blur, this.occ);
    M.blur.uniforms.uTex.value = this.occ.texture; M.blur.uniforms.uStep.value.set(0, 1.2 / MAP); pass(M.blur, this.occ2);
    [this.occ, this.occ2] = [this.occ2, this.occ];
    this.uniforms.uOcc.value = this.occ.texture;
    r.setRenderTarget(null);
    r.setClearColor(old, oldA);
    r.shadowMap.enabled = autoShadow;
  }

  // Is any of the floor that mirrors the player in the frame?
  reflectionInView(camera) {
    const v = new THREE.Vector3();
    camera.updateMatrixWorld();
    // the mirror image of him from the knees down, which is all the floor shows
    for (const y of [0, -0.45]) for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) {
      v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      if (v.z > -0.1) return true;
      v.applyMatrix4(camera.projectionMatrix);
      if (v.y > -1 && v.y < 1.2) return true;
    }
    return false;
  }

  // The player mirrored in the floor: only the parts low enough to show, at a
  // fraction of the resolution (the floor blurs it anyway).
  renderReflection(scene, camera, player, w, h, scale) {
    const r = this.renderer;
    const rw = Math.max(8, Math.round(w * scale)), rh = Math.max(8, Math.round(h * scale));
    if (this.reflect.width !== rw || this.reflect.height !== rh) this.reflect.setSize(rw, rh);
    const cam = this.reflectCam;
    const flip = (v) => { v.y = -v.y; return v; };
    const pos = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const fwd = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld);
    flip(pos); flip(fwd); flip(up);
    cam.position.copy(pos);
    cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, pos.clone().add(fwd), up));
    cam.updateMatrix();
    cam.updateMatrixWorld(true);
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrix.elements[8] *= -1;    // the mirror image is flipped left to right
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    const hidden = [];
    for (const o of this.highParts(player)) if (o.visible) { o.visible = false; hidden.push(o); }
    this.mesh.visible = false;
    const old = r.getClearColor(new THREE.Color()), oldA = r.getClearAlpha();
    // the shadow map waits for the main pass, when the whole player is there to cast it
    const shadows = r.shadowMap.needsUpdate;
    r.shadowMap.needsUpdate = this.uniforms.uShadow.value ? false : shadows;     // (the very first frame has none yet)
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.reflect);
    r.clear();
    r.render(scene, cam);
    r.shadowMap.needsUpdate = shadows;
    r.setRenderTarget(null);
    r.setClearColor(old, oldA);
    this.mesh.visible = true;
    for (const o of hidden) o.visible = true;

    const U = this.uniforms;
    U.uReflectMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    U.uReflectSize.value.set(rw, rh);
  }

  // meshes that never appear in the floor's reflection
  highParts(player) {
    if (this.high?.stamp === player.decals?.length && this.high.token === player.token) return this.high.list;
    const list = [], box = new THREE.Box3();
    if (player.helmet) list.push(player.helmet.group);
    player.group.traverse((o) => {
      if (!o.isMesh) return;
      let p = o; while (p) { if (p === player.helmet?.group) return; p = p.parent; }
      box.setFromObject(o);
      if (box.min.y > 0.42 || player.meshes?.lace?.includes(o)) list.push(o);
    });
    this.high = { list, stamp: player.decals?.length, token: player.token };
    return list;
  }

  // called right before drawing
  update({ camera, rig, key, shear, spots, peerTint, pulse, bankX, reflect }) {
    const U = this.uniforms;
    U.uProjInv.value.copy(camera.projectionMatrixInverse);
    const inv = new THREE.Matrix4().copy(rig.matrixWorld).invert();
    U.uCamRot.value.setFromMatrix4(inv.clone().multiply(camera.matrixWorld));
    U.uCam.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv);
    U.uRigRot.value.setFromMatrix4(rig.matrixWorld);
    U.uKeyDir.value.copy(key.position).normalize();
    U.uShear.value = shear;
    U.uSpots.value.copy(spots);
    U.uTintA.value.copy(this.tint.a); U.uTintA2.value.copy(this.tint.a2);
    U.uHasB.value = peerTint ? 1 : 0;
    if (peerTint) { U.uTintB.value.copy(peerTint.a); U.uTintB2.value.copy(peerTint.a2); }
    U.uPulse.value = pulse;
    U.uBankX.value = bankX;
    U.uReflectOn.value = reflect ? 1 : 0;
    this.mesh.onBeforeRender = () => {
      U.uShadow.value = key.shadow.map?.depthTexture || null;
      U.uShadowMat.value.copy(key.shadow.matrix);
      this.mesh.material.uniformsNeedUpdate = true;
    };
  }

  dispose() {
    for (const t of [this.height, this.occ, this.occ2, this.reflect, this.noise]) t.dispose();
    for (const m of Object.values(this.occMats || {})) m.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
