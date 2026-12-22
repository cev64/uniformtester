// Brings the player's mesh down to its triangle budget: node tools/simplify_player.mjs in.glb out.glb
// The cloth is solved on a fine mesh. Here each part is simplified with its normals, occlusion and UVs in
// the error measure, and the vertices that stay keep the fine mesh's normals, so the folds still shade
// as they were solved and stripes and seams don't shift.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';

const BUDGET = {   // triangles
  jersey: 42000, sleeve: 13000, collar: 3600, pants: 27000, socks: 9000, skin: 18000, glove: 14000, wristband: 1800,
  cleat: 9000, sole: 6000, stud: 3600, lace: 3200, cleatknit: 3600, eyeblack: 500, eye: 700,
};

const [, , src, dst] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
await MeshoptSimplifier.ready;
let before = 0, after = 0;
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const idx = Uint32Array.from(prim.getIndices().getArray()), n = idx.length / 3;
  const want = BUDGET[prim.getMaterial()?.getName().split('.')[0]] ?? n;
  before += n;
  if (want >= n) { after += n; continue; }
  const get = (s) => prim.getAttribute(s), P = Float32Array.from(get('POSITION').getArray()), nv = P.length / 3;
  // attributes in the error: [semantic, components used, weight]
  const A = [['NORMAL', 3, 0.6], ['TEXCOORD_0', 2, 1.0], ['COLOR_0', 3, 0.35]].filter(([s]) => get(s));
  const stride = A.reduce((a, [, k]) => a + k, 0), attr = new Float32Array(nv * stride);
  let o = 0; const weights = [], el = [];
  for (const [s, k, w] of A) {
    const a = get(s);
    for (let i = 0; i < nv; i++) { a.getElement(i, el); for (let c = 0; c < k; c++) attr[i * stride + o + c] = el[c]; }
    for (let c = 0; c < k; c++) weights.push(w);
    o += k;
  }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, attr, stride, weights, null, want * 3, 1);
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
  console.log(`  ${mesh.getName().padEnd(10)} ${n} -> ${I.length / 3}`);
}
console.log(`triangles ${before} -> ${after}`);
await io.write(dst, doc);
