import * as THREE from 'three';

// Decals that ride on the cloth. A decal is cut out of the garment's own mesh
// (every triangle inside the projector box, clipped to it), so it follows each
// fold exactly and keeps the cloth's normals and baked occlusion. Everything
// works in the player group's local space, whatever the group's transform is.

const cache = new WeakMap();
const LIFT = 0.0006;

// positions, normals, occlusion and triangles of a mesh in the space of `root`
function meshData(mesh, root) {
  let d = cache.get(mesh);
  if (d) return d;
  const g = mesh.geometry, n = g.attributes.position.count;
  const M = new THREE.Matrix4();
  for (let o = mesh; o && o !== root; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); }
  const NM = new THREE.Matrix3().getNormalMatrix(M);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), F = new Float32Array(n * 2);
  const rect = mesh.material.userData.fabric?.uFoldRect?.value;                  // its place in the fold map
  const v = new THREE.Vector3(), a = g.attributes;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(a.position, i).applyMatrix4(M).toArray(P, i * 3);
    v.fromBufferAttribute(a.normal, i).applyMatrix3(NM).normalize().toArray(N, i * 3);
    if (a.color) v.fromBufferAttribute(a.color, i).toArray(C, i * 3); else C.fill(1, i * 3, i * 3 + 3);
    if (rect && a.uv) { F[i * 2] = rect.x + a.uv.getX(i) * rect.z + C[i * 3 + 2] * (rect.z + 0.0078125); F[i * 2 + 1] = rect.y + a.uv.getY(i) * rect.w; }
  }
  const I = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
  d = { P, N, C, F, I, n };
  cache.set(mesh, d);
  return d;
}

// The cloth's direction with its folds ironed out: normals averaged over about 2 cm. What a decal covers is
// decided by this, or a crease that happens to turn away would leave a slit in the artwork.
function broad(d) {
  if (d.B) return d.B;
  const { P, N, I, n } = d, id = new Uint32Array(n), at = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    if (!at.has(k)) at.set(k, at.size);
    id[i] = at.get(k);
  }
  const m = at.size; let A = new Float32Array(m * 3);
  for (let i = 0; i < n * 3; i++) A[id[(i / 3) | 0] * 3 + (i % 3)] = N[i];
  for (let pass = 0; pass < 8; pass++) {
    const Q = A.slice();
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = id[I[t + e]] * 3, b = id[I[t + (e + 1) % 3]] * 3;
      for (let k = 0; k < 3; k++) { Q[a + k] += A[b + k]; Q[b + k] += A[a + k]; }
    }
    for (let i = 0; i < m * 3; i += 3) { const l = Math.hypot(Q[i], Q[i + 1], Q[i + 2]) || 1; Q[i] /= l; Q[i + 1] /= l; Q[i + 2] /= l; }
    A = Q;
  }
  const B = (d.B = new Float32Array(n * 3));
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) B[i * 3 + k] = A[id[i] * 3 + k];
  return B;
}

// Nearest hit of a ray with the meshes: { point, normal } (normal faces the ray's origin).
export function castRay(meshes, root, origin, dir) {
  const [ox, oy, oz] = origin.toArray(), D = dir.clone().normalize(), dx = D.x, dy = D.y, dz = D.z;
  let best = Infinity, hit = null;
  for (const mesh of meshes) {
    const { P, I } = meshData(mesh, root);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
      const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
      const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (det > -1e-14 && det < 1e-14) continue;
      const tx = ox - P[a], ty = oy - P[a + 1], tz = oz - P[a + 2];
      const u = (tx * px + ty * py + tz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
      const w = (dx * qx + dy * qy + dz * qz) / det;
      if (w < 0 || u + w > 1) continue;
      const s = (e2x * qx + e2y * qy + e2z * qz) / det;
      if (s > 0 && s < best) {
        best = s;
        hit = new THREE.Vector3(e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x).normalize();
      }
    }
  }
  if (!hit) return null;
  if (hit.dot(D) > 0) hit.negate();
  return { point: origin.clone().addScaledVector(D, best), normal: hit };
}

// The cloth's mean direction over a patch of radius r round a hit: a decal is
// aimed by the shape under it, not by the one fold its centre happens to land on.
export function patchNormal(meshes, root, hit, r) {
  const { x, y, z } = hit.point, nx = hit.normal.x, ny = hit.normal.y, nz = hit.normal.z, r2 = r * r;
  const s = new THREE.Vector3();
  for (const mesh of meshes) {
    const { P, N, n } = meshData(mesh, root);
    for (let i = 0; i < n * 3; i += 3) {
      const dx = P[i] - x, dy = P[i + 1] - y, dz = P[i + 2] - z, d = dx * dx + dy * dy + dz * dz;
      if (d > r2 || N[i] * nx + N[i + 1] * ny + N[i + 2] * nz < 0.4) continue;
      const w = 1 - d / r2;
      s.x += N[i] * w; s.y += N[i + 1] * w; s.z += N[i + 2] * w;
    }
  }
  return s.lengthSq() > 1e-6 ? s.normalize() : hit.normal.clone();
}

// The part of `mesh` inside a box (centre, axes X right / Y up / Z out, size w × h × depth) facing `face`,
// as a geometry with uv across the box and the cloth's own normals and occlusion. Null when empty.
// Where the cloth turns away the decal ends on the line where it reaches `minDot`, cut through the
// triangles, not on a ragged row of whole ones; or, with `cut` ([normal, offset]), on that plane.
// `wrap`: lay the decal round a cylinder of this radius along Y behind the centre (a mark that goes round the
// arm) instead of flat along Z.
export function projectDecal(mesh, root, centre, X, Y, Z, size, face, minDot = 0.35, cut = null, wrap = 0) {
  const data = meshData(mesh, root), { P, N, C, F, I, n } = data, B = broad(data);
  const hx = size.x / 2, hy = size.y / 2, hz = size.z / 2;
  const toward = (k, t) => { const s = Math.sin(t), c = Math.cos(t); return B[k] * (Z.x * c + X.x * s) + B[k + 1] * (Z.y * c + X.y * s) + B[k + 2] * (Z.z * c + X.z * s); };
  const L = new Float32Array(n * 3), S = new Float32Array(n), out = new Uint8Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 3) {
    const x = P[k] - centre.x, y = P[k + 1] - centre.y, z = P[k + 2] - centre.z;
    let a = x * X.x + y * X.y + z * X.z, b = x * Y.x + y * Y.y + z * Y.z, c = x * Z.x + y * Z.y + z * Z.z, turn = 0;
    if (wrap) { turn = Math.atan2(a, c + wrap); c = Math.hypot(a, c + wrap) - wrap; a = turn * wrap; }
    L[k] = a; L[k + 1] = b; L[k + 2] = c;
    out[i] = (a < -hx ? 1 : 0) | (a > hx ? 2 : 0) | (b < -hy ? 4 : 0) | (b > hy ? 8 : 0) | (c < -hz ? 16 : 0) | (c > hz ? 32 : 0);
    S[i] = cut ? P[k] * cut[0].x + P[k + 1] * cut[0].y + P[k + 2] * cut[0].z - cut[1] : (wrap ? toward(k, turn) : B[k] * face.x + B[k + 1] * face.y + B[k + 2] * face.z) - minDot;
    if (S[i] < 0) out[i] |= 64;
  }
  // vertex: position, normal, colour, local x y, place in the fold map
  const pos = [], nor = [], col = [], uv = [], fold = [], idx = [], remap = new Map();
  // lifted off the cloth by about the thickness of tackle twill, toward the side it is seen from
  const up = LIFT * (face.dot(Z) < 0 ? -1 : 1);
  const push = (p) => {
    pos.push(p[0] + p[3] * up, p[1] + p[4] * up, p[2] + p[5] * up); nor.push(p[3], p[4], p[5]); col.push(p[6], p[7], p[8]);
    uv.push(p[9] / size.x + 0.5, p[10] / size.y + 0.5); fold.push(p[13], p[14]);
    return pos.length / 3 - 1;
  };
  const vert = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], N[i * 3], N[i * 3 + 1], N[i * 3 + 2], C[i * 3], C[i * 3 + 1], C[i * 3 + 2], L[i * 3], L[i * 3 + 1], -S[i], L[i * 3 + 2], F[i * 2], F[i * 2 + 1]];
  const shared = (i) => { let k = remap.get(i); if (k === undefined) remap.set(i, (k = push(vert(i)))); return k; };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (out[a] & out[b] & out[c]) continue;
    const o = out[a] | out[b] | out[c];
    if (wrap && Math.max(L[a * 3], L[b * 3], L[c * 3]) - Math.min(L[a * 3], L[b * 3], L[c * 3]) > wrap * 3) continue;   // across the back of the cylinder
    const sx = B[a * 3] + B[b * 3] + B[c * 3], sy = B[a * 3 + 1] + B[b * 3 + 1] + B[c * 3 + 1], sz = B[a * 3 + 2] + B[b * 3 + 2] + B[c * 3 + 2];
    if (!wrap && (sx * face.x + sy * face.y + sz * face.z) / (Math.hypot(sx, sy, sz) || 1) < minDot - 0.3) continue;
    if (!o) { idx.push(shared(a), shared(b), shared(c)); continue; }
    let poly = [vert(a), vert(b), vert(c)];
    for (const [k, h, s] of [[9, hx, 1], [9, hx, -1], [10, hy, 1], [10, hy, -1], [11, 0, 1], [12, hz, 1], [12, hz, -1]]) {
      const next = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length], dp = h - p[k] * s, dq = h - q[k] * s;
        if (dp >= 0) next.push(p);
        if (dp >= 0 !== dq >= 0) { const f = dp / (dp - dq); next.push(p.map((v, j) => v + (q[j] - v) * f)); }
      }
      poly = next;
      if (poly.length < 3) break;
    }
    if (poly.length < 3) continue;
    const base = poly.map(push);
    for (let i = 1; i + 1 < base.length; i++) idx.push(base[0], base[i], base[i + 1]);
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('fold', new THREE.Float32BufferAttribute(fold, 2));
  g.setIndex(idx);
  return g;
}
