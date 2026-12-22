"""Minimal GLB writer for numpy meshes, and Blender mesh → numpy arrays. Input is z up facing -y
(Blender), output y up facing +z (glTF). uv v runs up and is flipped to glTF's convention here."""
import json, struct
import numpy as np


def write_glb(path, meshes):
    J = {'asset': {'version': '2.0', 'generator': 'uniform-lab'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [],
         'materials': [], 'accessors': [], 'bufferViews': [], 'buffers': []}
    blob = bytearray()
    def view(a, comp, typ, target, norm=False, minmax=False):
        while len(blob) % 4:
            blob.append(0)
        J['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, 'target': target})
        blob.extend(a.tobytes())
        acc = {'bufferView': len(J['bufferViews']) - 1, 'componentType': comp, 'count': len(a) if typ != 'SCALAR' else a.size, 'type': typ}
        if norm: acc['normalized'] = True
        if minmax: acc['min'], acc['max'] = [float(x) for x in a.min(0)], [float(x) for x in a.max(0)]
        J['accessors'].append(acc)
        return len(J['accessors']) - 1
    B2T = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1).astype(np.float32)
    flip = lambda u: np.stack([u[:, 0], 1 - u[:, 1]], 1).astype(np.float32)
    for m in meshes:
        at = {'POSITION': view(B2T(m['P']), 5126, 'VEC3', 34962, minmax=True), 'NORMAL': view(B2T(m['N']), 5126, 'VEC3', 34962)}
        at['TEXCOORD_0'] = view(flip(m['uv']), 5126, 'VEC2', 34962)
        if m.get('uv1') is not None:
            at['TEXCOORD_1'] = view(flip(m['uv1']), 5126, 'VEC2', 34962)
        c = np.concatenate([np.clip(m['color'], 0, 1), np.ones((len(m['P']), 1))], 1)
        at['COLOR_0'] = view(np.round(c * 255).astype(np.uint8), 5121, 'VEC4', 34962, norm=True)
        idx = view(m['T'].astype(np.uint32).ravel(), 5125, 'SCALAR', 34963)
        J['materials'].append({'name': m['material'], 'pbrMetallicRoughness': {}})
        J['meshes'].append({'name': m['name'], 'primitives': [{'attributes': at, 'indices': idx, 'material': len(J['materials']) - 1}]})
        J['nodes'].append({'name': m['name'], 'mesh': len(J['meshes']) - 1})
        J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
    while len(blob) % 4:
        blob.append(0)
    J['buffers'] = [{'byteLength': len(blob)}]
    j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)))
        f.write(struct.pack('<II', len(j), 0x4E4F534A) + j)
        f.write(struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))


def mesh_arrays(ob, material=None, no_uv=()):
    """a Blender object (modifiers applied) → one dict per material, vertices split where normals or uvs differ"""
    import bpy
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    me.calc_loop_triangles()
    nl = len(me.loops)
    P = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
    mw = np.array(ob.matrix_world)
    P = P @ mw[:3, :3].T + mw[:3, 3]
    N = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3) @ mw[:3, :3].T
    vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
    uv = np.zeros(nl * 2, np.float32)
    if me.uv_layers:
        me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    nt = len(me.loop_triangles)
    T = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', T); T = T.reshape(-1, 3)
    mi = np.empty(nt, np.int32); me.loop_triangles.foreach_get('material_index', mi)
    out = []
    for k in np.unique(mi):
        name = material or ob.material_slots[k].material.name.split('.')[0]
        uk = uv * 0 if name in no_uv else uv
        t = T[mi == k]; l = t.ravel()
        key = np.concatenate([vi[l, None], np.round(N[l] * 60), np.round(uk[l] * 2e4)], 1).astype(np.int64)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        s = l[first]
        out.append(dict(name=name, material=name, P=P[vi[s]].astype(float), N=N[s].astype(float), uv=uk[s].astype(float), T=inv.reshape(-1, 3)))
    ob.to_mesh_clear()
    return out
