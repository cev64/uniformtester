"""
The receiver gloves' make-up, worked out on the hand in its rest pose (fingers straight), where distances along and
round each finger are plain. player_parts.gloves() uses it to shape the shell, gear_maps.py to bake the glove's maps.

  hand_mesh(B, s)    the subdivided hand of side s: posed and rest points, quads, uv per corner (one atlas for both hands)
  Rest(J, s)         where a point of the rest hand lies: finger, distance along it, angle to the palm
  shape(q)           height of the broad forms, in metres: knuckles, tendons, bunched cloth (goes into the mesh)
  relief(q)          height of the fine work: seams, creases, moulded ribs (goes into the normal map)
  panels(q)          palm, forchette and trim masks
"""
import numpy as np
import bpy
import player_cloth as pc
from player_cloth import ss
from player_garments import SG, unit, lerp

UV0, UV1, MIRROR = np.array([0.5655, 0.0060]), 0.2, 1.1244     # the left hand's corner of the body's atlas; the right one is its mirror image


def hand_mesh(B, s, levels=2):
    sg = SG[s]; V = B['verts']; F = B['faces']
    # the ring of faces round the wrist goes in too, so that the cut edge is far up the cuff
    near = (V[:, 0] * sg > 0) & (B['arm'] > 0.4) & (np.linalg.norm(V - B['J'][f'wrist.{s}']['head'], axis=1) < 0.26)
    up = (V - B['J'][f'wrist.{s}']['head']) @ unit(B['J'][f'wrist.{s}']['head'] - B['J'][f'lowerarm01.{s}']['head'])
    f = np.where((near & (up > -0.04))[F].all(1))[0]
    ids, inv = np.unique(F[f], return_inverse=True); q = inv.reshape(-1, 4)
    me = bpy.data.meshes.new('h'); me.from_pydata(V[ids].tolist(), [], q.tolist())
    for k in range(3):
        me.attributes.new(f'r{k}', 'FLOAT', 'POINT').data.foreach_set('value', B['rest'][ids, k].astype(np.float32))
    uv = B['uv'][f].copy()
    if s == 'R':
        uv[..., 0] = MIRROR - uv[..., 0]
    me.uv_layers.new(name='uv').data.foreach_set('uv', ((uv - UV0) / UV1).astype(np.float32).ravel())
    ob = bpy.data.objects.new('h', me); bpy.context.collection.objects.link(ob)
    md = ob.modifiers.new('S', 'SUBSURF'); md.levels = md.render_levels = levels
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    n, nl = len(ev.vertices), len(ev.loops)
    P = np.empty(n * 3, np.float32); ev.vertices.foreach_get('co', P)
    Q = np.empty(nl, np.int32); ev.loops.foreach_get('vertex_index', Q)
    U = np.empty(nl * 2, np.float32); ev.uv_layers[0].data.foreach_get('uv', U)
    X = np.empty((3, n), np.float32)
    for k in range(3):
        ev.attributes[f'r{k}'].data.foreach_get('value', X[k])
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    return P.reshape(-1, 3).astype(float), X.T.astype(float), Q.reshape(-1, 4), U.reshape(-1, 4, 2).astype(float)


def _bell(x, w):
    return np.exp(-(x / w) ** 2)


class Rest:
    """coordinates of rest-pose points P with normals N, in millimetres from here on"""
    def __init__(self, J, s, P, N):
        g = lambda n, e='head': np.array(J[f'{n}.{s}'][e]) * 1e3
        P = P * 1e3; wr = g('wrist')
        fd = unit(g('finger3-1') - wr); xd = g('finger2-1') - g('finger5-1'); xd = unit(xd - fd * (xd @ fd))
        pn = np.cross(fd, xd) * SG[s]                       # out of the palm
        self.along, self.across, self.deep = (P - wr) @ fd, (P - wr) @ xd, (P - wr) @ pn
        self.c = -N @ pn                                    # 1 = back of the hand, -1 = palm
        D, S, C, T, self.joints, self.len = [], [], [], [], {}, {}
        for f in (1, 2, 3, 4, 5):
            p = np.array([g(f'finger{f}-{k}') for k in (1, 2, 3)] + [g(f'finger{f}-3', 'tail')])
            L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
            best = np.full(len(P), 1e9); sf = np.zeros(len(P)); ax = np.zeros((len(P), 3))
            for k in range(3):
                d = p[k + 1] - p[k]; l = np.linalg.norm(d); d /= l
                t = (P - p[k]) @ d; tc = np.clip(t, -1e9 if k == 0 else 0, 1e9 if k == 2 else l)
                r = np.linalg.norm(P - p[k] - np.clip(tc, 0, l)[:, None] * d, axis=1)
                m = r < best; best[m] = r[m]; sf[m] = (L[k] + tc)[m]; ax[m] = d
            if f == 1:                                      # the thumb's own palm looks toward the fingers
                n = unit(unit(g('finger2-2') - p[1]) + 0.55 * pn); xf = np.cross(n, unit(p[3] - p[1])) * SG[s]
            else:
                n, xf = pn, xd
            n = n - ax * (ax @ n)[:, None]; n /= np.linalg.norm(n, axis=1, keepdims=True)
            D.append(best); S.append(sf); C.append(-np.einsum('ij,ij->i', N, n)); T.append(N @ xf)
            self.joints[f], self.len[f] = L[1:3], L[3]
        self.d, self.s, self.cf, self.side = np.array(D), np.array(S), np.array(C), np.array(T)
        # which digit a point belongs to; `on` rises from 0 on the hand to 1 on the free part of the digit
        k = np.argmin(self.d + np.array([[4], [0], [0], [0], [0]]), 0); i = np.arange(len(P))
        self.f = k + 1; self.sf = self.s[k, i]; self.cfin = self.cf[k, i]; self.sidef = self.side[k, i]
        root = np.array([26, 9, 11, 9, 6])[k]
        self.on = ss(root, root + 14, self.sf)
        self.back = lerp(self.c, self.cfin, self.on)        # 1 on the back, 0 at the sides, -1 on the palm
        self.P = P
        w = lambda a, b, c, e: np.sin(P @ np.array([a, b, c]) + e)
        self.wob = (w(.13, .21, .08, 0) + w(-.17, .11, .19, 2) + w(.31, -.22, .12, 4)) / 3       # a slow, uneven wander
        self.wob2 = (w(.63, .41, -.38, 1) + w(-.47, .71, .29, 3)) / 2


def shape(q):
    h = np.zeros(len(q.sf)); dors, palm = ss(0.05, 0.75, q.back), ss(0.05, 0.75, -q.back)
    for f in (1, 2, 3, 4, 5):
        m = (q.f == f) * q.on
        for j, x in enumerate(q.joints[f]):
            if f == 1 and j == 0:
                continue
            e = q.sf - x
            h += m * dors * (0.75 * _bell(e, 5.5) - 0.30 * _bell(np.abs(e) - 10.0, 3.5))      # the knuckle under the cloth
            h += m * dors * 0.30 * (_bell(e + 2.6 + 0.7 * q.wob, 1.1) + _bell(e - 1.9 - 0.6 * q.wob, 1.1) - 1.5 * _bell(e + 0.4, 1.0))
            h += m * palm * (0.55 * _bell(np.abs(e + 0.5) - 5.0, 2.6) - 1.05 * _bell(e + 0.5 * q.wob, 1.7))   # the palm folds into the joint
        # the four knuckles of the fist and the tendons that run up to the wrist from them
        if f > 1:
            s = q.s[f - 1]; d = np.abs(q.across - np.interp(q.along, *_tendon(q, f))); up = ss(0.2, 0.85, q.c) * (1 - q.on)
            h += up * (1.0 * _bell(s + 2, 8) * _bell(d, 7) + 0.50 * _bell(d, 2.8) * ss(-62, -30, s) * (1 - ss(-12, -2, s)))
    # cloth bunched at the root of the thumb and above the cuff, and the long folds of the palm
    web = q.along * 0.72 + q.across * 0.70; zone = (1 - q.on) * _bell(q.across - 30, 15) * _bell(q.along - 42, 20) * ss(-0.2, 0.5, q.c)
    h += 0.42 * zone * np.sin(web / 1.45 + 1.8 * q.wob)
    cuff = ss(4, 9, q.along) * (1 - ss(20, 32, q.along)); h += 0.42 * cuff * np.sin(q.along / 1.25 + 2.2 * q.wob + 0.05 * q.across) * (0.6 + 0.4 * q.wob2)
    p = ss(0.2, 0.7, -q.c) * (1 - q.on)
    for a0, k, bow, a in ((78, 0.10, -0.006, 0.9), (62, 0.42, -0.010, 0.9), (44, 1.05, -0.012, 0.7)):
        e = q.along - (a0 + k * q.across * 0.6 + bow * q.across ** 2) + 1.5 * q.wob
        h += p * a * (0.5 * _bell(np.abs(e) - 5, 3) - _bell(e, 1.7))
    return h * 1e-3


def _tendon(q, f):
    """where finger f's tendon lies across the hand, by distance from the wrist"""
    at = q.tend[f]; return [0, at[0]], [at[1] * 0.35, at[1]]


def rest_of(B, s, X, Q):
    return rest_at(B, s, X, pc.normals(pc.smooth(X, Q, 8, 0.5), Q))


def rest_at(B, s, X, N):
    q = Rest(B['rest_J'], s, X, N); J = B['rest_J']
    g = lambda k, e='head': np.array(J[f'{k}.{s}'][e]) * 1e3
    wr = g('wrist'); fd = unit(g('finger3-1') - wr); xd = g('finger2-1') - g('finger5-1'); xd = unit(xd - fd * (xd @ fd))
    q.tend = {f: ((g(f'finger{f}-1') - wr) @ fd, (g(f'finger{f}-1') - wr) @ xd) for f in (2, 3, 4, 5)}
    return q


def panels(q):
    """signed fields, + inside: the palm piece, the strips between the fingers, the back. They run in about millimetres on
    a finger and are only stretched on the hand, so gear_maps.py turns them into true distances"""
    r = 8.5                                                 # a finger's radius turns the angle into millimetres
    # the outer side of the index and of the little finger has one seam, no strip; the strips meet in the webs
    out = np.where(q.f == 2, q.sidef, np.where(q.f == 5, -q.sidef, -1.0)); root = np.array([0, 16, 18, 16, 12])[q.f - 1]
    strip = ss(root - 9, root, q.sf) * (1 - ss(0.0, 0.45, out)) * (q.f > 1)
    a = np.arcsin(np.clip(q.back, -1, 1))                   # + back, - palm
    lo = -0.10 - 0.36 * strip; hi = -0.10 + 0.62 * strip
    pd = np.minimum((lo - a) * r, q.along - 9)
    return pd, np.where(strip > 0.02, np.minimum(a - lo, hi - a) * r, -9), (a - hi) * r


def relief(q, pd, bd):
    """height in millimetres, the thread of the stitching, the moulded ribs and the holes of the mesh"""
    wander = 0.2 * q.wob2; m1 = lambda x, p: np.abs(x / p % 1 - 0.5) * 2        # 1 .. 0 .. 1 over each period
    fine = np.zeros(len(pd)); thread = np.zeros(len(pd)); run = np.where(q.on > 0.3, q.sf, q.along)
    for d in (pd, bd):
        d = np.abs(d + wander); near = d < 5
        fine += near * (-0.55 * _bell(d, 0.5) + 0.22 * _bell(d - 1.5, 0.7))
        st = _bell(d - 1.5, 0.42) * ss(0.25, 0.45, m1(run, 2.6)) * near
        fine += 0.16 * st; thread = np.maximum(thread, st)
    crease = lambda e, w, a: -a * _bell(e, w) + 0.4 * a * _bell(np.abs(e) - 2.2 * w, 1.1 * w)
    for f in (1, 2, 3, 4, 5):
        m = (q.f == f) * q.on
        for x in q.joints[f]:
            e = q.sf - x + 0.9 * q.wob
            for o, a in ((-5.2, .22), (-2.6, .34), (0.0, .42), (2.5, .34), (5.0, .20)):
                fine += m * ss(-0.1, 0.5, q.back) * crease(e - o + 0.5 * q.wob2, 0.55, a)
            for o, a in ((-2.6, .30), (0.3, .55), (3.0, .30)):
                fine += m * ss(-0.1, 0.4, -q.back) * crease(e - o - 0.5 * q.wob2, 0.6, a)
    # moulded ribs on the back of each finger between the joints
    rib = np.zeros(len(pd))
    for f in (2, 3, 4, 5):
        m = (q.f == f) * q.on * ss(0.45, 0.62, q.back); L1, L2 = q.joints[f]; x = np.abs(q.sidef * 8.5)
        for a, b in ((L1 - 17, L1 - 7.5), (L1 + 7, L2 - 6)):
            if b - a > 5:
                y = np.abs(q.sf + 0.55 * x - (a + b) / 2) - (b - a) / 2
                bar = np.minimum(np.minimum(-y, 5.2 - x), np.abs((q.sf + 0.55 * x - a) % 3.4 - 1.7) - 0.45)
                rib = np.maximum(rib, m * ss(-0.1, 0.35, bar))
    # a cap of film over the end of each finger, cut to a point behind the nail
    x = np.abs(q.sidef * 8.5); cap = q.sf - (np.array([q.len[k] for k in (1, 2, 3, 4, 5)])[q.f - 1] - 21 + 0.45 * x)
    fine += 0.25 * ss(-.3, .3, cap) * ss(0, 1, bd); rib = np.maximum(rib, 0.8 * ss(-.3, .3, cap) * ss(-.2, .5, bd))
    # an open mesh: rows of holes down the middle of the hand, smaller toward the edges, and fine ones in the strips
    u, v = q.across, q.along; row = np.floor(v / 2.6); du = ((u + 1.5 * (row % 2)) / 3.0 % 1 - 0.5) * 3.0; dv = (v / 2.6 - row - 0.5) * 2.6
    size = 1.0 * ss(12, 20, v) * (1 - ss(38, 66, v - 0.75 * np.abs(u - 5))) * (1 - ss(20, 38, np.abs(u - 4) + 0.12 * (60 - v))) * ss(0.35, 0.7, q.c) * (1 - q.on)
    hole = (1 - ss(size - 0.35, size + 0.15, np.hypot(du, dv))) * (size > 0.3)
    fine += 0.45 * rib * (cap < -1) - 0.28 * hole
    return fine, thread, rib, hole
