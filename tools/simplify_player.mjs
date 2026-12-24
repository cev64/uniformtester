// Brings the player's mesh down to its triangle budget: node tools/simplify_player.mjs in.glb out.glb
// The cloth is solved on a fine mesh. Here each part is simplified with its normals, occlusion and UVs in
// the error measure, and the vertices that stay keep the fine mesh's normals, so the folds still shade
// as they were solved and stripes and seams don't shift.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';

const BUDGET = {   // triangles
  jersey: 55000, sleeve: 15000, collar: 3600, pants: 34000, socks: 9000, skin: 30000, glove: 18000, wristband: 2800,
  cleat: 12500, sole: 7000, stud: 3600, lace: 7200, cleatknit: 3000, eyeblack: 500, eye: 700,
};

const [, , src, dst] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
await MeshoptSimplifier.ready;
let before = 0, after = 0;
// Where two parts are sewn together (sleeve to torso, collar to neck) they share their border points. Those are
// kept: simplified each on its own, the borders would no longer match and the light behind shows through.
const at = (a, i) => { const e = a.getElement(i, []); return e.map((x) => Math.round(x * 1e6)).join(); };
const owners = new Map();
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const a = prim.getAttribute('POSITION');
  for (let i = 0; i < a.getCount(); i++) { const k = at(a, i), o = owners.get(k); if (!o) owners.set(k, prim); else if (o !== prim) owners.set(k, 'shared'); }
}
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const idx = Uint32Array.from(prim.getIndices().getArray()), n = idx.length / 3;
  const name = prim.getMaterial()?.getName().split('.')[0], want = BUDGET[name] ?? n;
  before += n;
  if (want >= n) { after += n; continue; }
  const get = (s) => prim.getAttribute(s), P = Float32Array.from(get('POSITION').getArray()), nv = P.length / 3;
  // attributes in the error: [semantic, components used, weight]
  const A = [['NORMAL', 3, 0.6], ['TEXCOORD_0', 2, 1.6], ['COLOR_0', 3, 0.35]].filter(([s]) => get(s));
  const stride = A.reduce((a, [, k]) => a + k, 0), attr = new Float32Array(nv * stride);
  let o = 0; const weights = [], el = [];
  for (const [s, k, w] of A) {
    const a = get(s);
    for (let i = 0; i < nv; i++) { a.getElement(i, el); for (let c = 0; c < k; c++) attr[i * stride + o + c] = el[c]; }
    for (let c = 0; c < k; c++) weights.push(w);
    o += k;
  }
  // the sleeve's hem stays whole too: a trim a few millimetres wide is drawn along it
  const hem = prim.getMaterial()?.getName().startsWith('sleeve') ? get('TEXCOORD_0') : null;
  // and so does the line where a wristband closes, or the edge is nicked there
  const close = name === 'wristband' ? get('TEXCOORD_0') : null, shut = (i) => { const u = close.getElement(i, el)[0]; return u < 1e-4 || u > 3.9999; };
  const lock = Uint8Array.from({ length: nv }, (_, i) => (owners.get(at(get('POSITION'), i)) === 'shared' || (hem && hem.getElement(i, el)[1] > 0.93) || (close && shut(i)) ? 1 : 0));
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, attr, stride, weights, lock, want * 3, 1, name === 'skin' ? ['Regularize'] : []);   // on bare skin a sliver shows as a scratch
  // A few slivers in tight folds are turned over against their own shading normals. The cloth is drawn from both
  // sides and lights a back face with its normal reversed, so they'd show as bright dots: turn them round.
  const N = get('NORMAL'), pt = (v) => P.subarray(v * 3, v * 3 + 3); let turned = 0;
  for (let t = 0; N && t < out.length; t += 3) {
    const [a, b, c] = [pt(out[t]), pt(out[t + 1]), pt(out[t + 2])], u = [0, 1, 2].map((k) => b[k] - a[k]), w = [0, 1, 2].map((k) => c[k] - a[k]);
    const g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    let d = 0;
    for (let q = 0; q < 3; q++) { N.getElement(out[t + q], el); d += g[0] * el[0] + g[1] * el[1] + g[2] * el[2]; }
    if (d < 0) { [out[t + 1], out[t + 2]] = [out[t + 2], out[t + 1]]; turned++; }
  }
  // drop the vertices no longer used
  const map = new Int32Array(nv).fill(-1), keep = [];
  const I = out.map((v) => (map[v] < 0 ? (map[v] = keep.push(v) - 1) : map[v]));
  for (const s of prim.listSemantics()) {
    const a = get(s), k = a.getElementSize(), old = a.getArray(), arr = new old.constructor(keep.length * k);
    keep.forEach((v, i) => { for (let c = 0; c < k; c++) arr[i * k + c] = old[v * k + c]; });
    prim.setAttribute(s, a.clone().setArray(arr));
    if (a.listParents().length <= 1) a.dispose();
  }
  prim.setIndices(prim.getIndices().clone().setArray(Uint32Array.from(I)));
  after += I.length / 3;
  console.log(`  ${mesh.getName().padEnd(10)} ${n} -> ${I.length / 3}, ${lock.reduce((x, y) => x + y, 0)} seam points kept, ${turned} turned`);
}
console.log(`triangles ${before} -> ${after}`);
await io.write(dst, doc);
