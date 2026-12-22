"""
Cloth tools for build_player.py: distance fields of the body and pads, a
position-based cloth solver, pattern flattening and normal/AO baking.

Garments are structured quad meshes laid out like real sewing patterns (front,
back, sleeves). Each is shrink-wrapped over the body and pads to a taut
surface, given rest lengths with real ease (slack where a real garment has
it), then draped with an XPBD solver against the distance field. The drape is
solved on a mesh twice as fine as the exported one, and the difference is baked
to a tangent-space normal map in the pattern's own flat layout.
"""
import math
import numpy as np
import numba as nb
from scipy import ndimage
from scipy.spatial import cKDTree


# ─── distance fields ──────────────────────────────────────────────────

class Field:
    """signed distance on a regular grid (metres; < 0 inside)"""
    def __init__(self, lo, h, d):
        self.lo, self.h, self.d = np.asarray(lo, float), float(h), d.astype(np.float32)

    def __call__(self, P):
        return _sample(self.d, self.lo, self.h, np.asarray(P, float))[0]

    def grad(self, P):
        d, g = _sample(self.d, self.lo, self.h, np.asarray(P, float))
        return d, g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

    def with_data(self, d):
        return Field(self.lo, self.h, d)

    def blur(self, sigma):
        return self.with_data(ndimage.gaussian_filter(self.d, sigma / self.h))

    def coords(self):
        n = self.d.shape
        return np.meshgrid(*[self.lo[k] + self.h * np.arange(n[k]) for k in range(3)], indexing='ij', sparse=True)


@nb.njit(cache=True, parallel=True)
def _sample(D, lo, h, P):
    n = len(P); out = np.empty(n); G = np.empty((n, 3))
    nx, ny, nz = D.shape
    for i in nb.prange(n):
        x = (P[i, 0] - lo[0]) / h; y = (P[i, 1] - lo[1]) / h; z = (P[i, 2] - lo[2]) / h
        x = min(max(x, 0.0), nx - 1.001); y = min(max(y, 0.0), ny - 1.001); z = min(max(z, 0.0), nz - 1.001)
        a, b, c = int(x), int(y), int(z); u, v, w = x - a, y - b, z - c
        c000, c100, c010, c110 = D[a, b, c], D[a + 1, b, c], D[a, b + 1, c], D[a + 1, b + 1, c]
        c001, c101, c011, c111 = D[a, b, c + 1], D[a + 1, b, c + 1], D[a, b + 1, c + 1], D[a + 1, b + 1, c + 1]
        e00 = c000 + (c100 - c000) * u; e10 = c010 + (c110 - c010) * u
        e01 = c001 + (c101 - c001) * u; e11 = c011 + (c111 - c011) * u
        f0 = e00 + (e10 - e00) * v; f1 = e01 + (e11 - e01) * v
        out[i] = f0 + (f1 - f0) * w
        gx0 = (c100 - c000) + ((c110 - c010) - (c100 - c000)) * v
        gx1 = (c101 - c001) + ((c111 - c011) - (c101 - c001)) * v
        G[i, 0] = (gx0 + (gx1 - gx0) * w) / h
        G[i, 1] = ((e10 - e00) + ((e11 - e01) - (e10 - e00)) * w) / h
        G[i, 2] = (f1 - f0) / h
    return out, G


def mesh_field(V, N, lo, hi, h):
    """distance to a densely sampled surface (points V with outward normals N)"""
    lo = np.asarray(lo, float)
    n = np.ceil((np.asarray(hi) - lo) / h).astype(int) + 1
    occ = np.ones(n, bool)
    ix = np.round((V - lo) / h).astype(int)
    ok = ((ix >= 0) & (ix < n)).all(1); ix = ix[ok]
    occ[ix[:, 0], ix[:, 1], ix[:, 2]] = False
    far = ndimage.distance_transform_edt(occ) * h
    near = far < 6 * h
    g = lo + h * np.argwhere(near)
    dist, idx = cKDTree(V).query(g, k=4, workers=2)
    r = g[:, None] - V[idx]
    s = np.einsum('nki,nki->nk', r, N[idx])
    w = 1 / (dist + 1e-4) ** 2
    plane = (s * w).sum(1) / w.sum(1)
    # near the surface the tangent-plane distance is the accurate one; further away use the euclidean distance
    k = np.clip(dist[:, 0] / (2.5 * h), 0, 1)
    d = np.zeros(n)
    d[near] = plane * (1 - k) + np.where(plane > 0, 1, -1) * dist[:, 0] * k
    sg = np.sign(d)
    i = ndimage.distance_transform_edt(~near, return_distances=False, return_indices=True)
    d = np.where(near, d, sg[i[0], i[1], i[2]] * far)
    return Field(lo, h, d)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def implicit_to_distance(F, h):
    """first-order distance of an implicit function sampled on a grid"""
    g = np.gradient(F, h)
    return F / np.maximum(np.sqrt(sum(x * x for x in g)), 1e-6)


# ─── mesh helpers ─────────────────────────────────────────────────────

def tris(Q):
    Q = np.asarray(Q)
    return np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])


def normals(V, Q):
    """area-weighted vertex normals of a quad mesh (from the quad diagonals)"""
    n = np.cross(V[Q[:, 2]] - V[Q[:, 0]], V[Q[:, 3]] - V[Q[:, 1]])
    N = np.zeros_like(V)
    for k in range(4):
        np.add.at(N, Q[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


def quad_edges(Q):
    e = np.concatenate([Q[:, [0, 1]], Q[:, [1, 2]], Q[:, [2, 3]], Q[:, [3, 0]]])
    e = np.sort(e, 1)
    return np.unique(e, axis=0)


def subdivide(Q, n):
    """linear 1 -> 4 split of a quad mesh. Returns (new quads, stencil matrix rows): the first n vertices
    are the originals, then edge midpoints, then face centres; parents[k] lists the 4 weights sources."""
    e = quad_edges(Q)
    key = {(a, b): i for i, (a, b) in enumerate(map(tuple, e))}
    m = np.array([[key[tuple(sorted((q[k], q[(k + 1) % 4])))] for k in range(4)] for q in Q.tolist()]) + n
    c = np.arange(len(Q)) + n + len(e)
    NQ = np.stack([np.stack([Q[:, k], m[:, k], c, m[:, (k + 3) % 4]], 1) for k in range(4)], 1).reshape(-1, 4)
    parents = np.concatenate([np.repeat(np.arange(n)[:, None], 4, 1), np.stack([e[:, 0], e[:, 0], e[:, 1], e[:, 1]], 1), Q])
    return NQ, parents


def neighbours(Q, n):
    """CSR adjacency"""
    e = quad_edges(Q)
    a = np.concatenate([e, e[:, ::-1]])
    a = a[np.lexsort((a[:, 1], a[:, 0]))]
    ptr = np.searchsorted(a[:, 0], np.arange(n + 1))
    return ptr, a[:, 1]


def smooth(V, Q, iters, lam=0.5, fixed=None, mu=None):
    ptr, adj = neighbours(Q, len(V))
    deg = np.maximum(np.diff(ptr), 1)[:, None]
    row = np.repeat(np.arange(len(V)), np.diff(ptr))
    V = V.copy()
    for it in range(iters):
        for f in ((lam,) if mu is None else (lam, mu)):
            S = np.zeros_like(V); np.add.at(S, row, V[adj])
            D = (S / deg - V) * f
            if fixed is not None:
                D[fixed] = 0
            V += D
    return V


# ─── draping ──────────────────────────────────────────────────────────

def cloth_constraints(Q, V0, ease=None, shear=0.35, bend=0.03, weight=None):
    """distance constraints from a quad mesh: edges (stretch), diagonals (shear) and two-ring chords (bend).
    Returns idx (m,2), rest (m), stiff (m)."""
    e = quad_edges(Q)
    d = np.concatenate([Q[:, [0, 2]], Q[:, [1, 3]]])
    # bend chords: opposite edges of a vertex. Two edges at a valence-4 vertex are opposite when no quad holds both.
    ptr, adj = neighbours(Q, len(V0))
    quads_of = {}
    B = []
    qs = [[] for _ in range(len(V0))]
    for qi, q in enumerate(Q.tolist()):
        for v in q:
            qs[v].append(q)
    for v in range(len(V0)):
        nb_ = adj[ptr[v]:ptr[v + 1]]
        if len(nb_) < 3:
            continue
        for i in range(len(nb_)):
            for j in range(i + 1, len(nb_)):
                a, b = nb_[i], nb_[j]
                if any(a in q and b in q for q in qs[v]):
                    continue
                B.append((a, b))
    B = np.array(B)
    idx = np.concatenate([e, d, B])
    rest = np.linalg.norm(V0[idx[:, 0]] - V0[idx[:, 1]], axis=1)
    k = np.concatenate([np.full(len(e), 1.0), np.full(len(d), shear), np.full(len(B), bend)])
    kind = np.concatenate([np.zeros(len(e), int), np.ones(len(d), int), np.full(len(B), 2)])
    return idx, rest, k, kind


@nb.njit(cache=True, fastmath=True)
def _solve(X, P, idx, rest, kpos, kneg, w):
    for c in range(len(idx)):
        a, b = idx[c, 0], idx[c, 1]
        wa, wb = w[a], w[b]
        if wa + wb == 0:
            continue
        dx = P[a, 0] - P[b, 0]; dy = P[a, 1] - P[b, 1]; dz = P[a, 2] - P[b, 2]
        l = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12
        C = l - rest[c]
        s = (kpos[c] if C > 0 else kneg[c]) * C / (l * (wa + wb))
        P[a, 0] -= wa * s * dx; P[a, 1] -= wa * s * dy; P[a, 2] -= wa * s * dz
        P[b, 0] += wb * s * dx; P[b, 1] += wb * s * dy; P[b, 2] += wb * s * dz


def drape(X, idx, rest, k, kind, field, offset, pins=None, pin_target=None, steps=200, iters=12, dt=1 / 60,
          gravity=9.8, damp=0.03, friction=0.3, squash=0.6, offset_fn=None, second=None, seed=0, verbose=True, callback=None):
    """position-based drape. squash: how strongly edges resist getting shorter (cloth buckles instead of
    compressing, so < 1 lets fine folds that the mesh can't hold be absorbed). second: (Field, offset, mask)."""
    X = X.copy(); Vv = np.zeros_like(X); w = np.ones(len(X))
    if pins is not None:
        w[pins] = 0
        P0 = X[pins].copy()
    rng = np.random.default_rng(seed)
    order = rng.permutation(len(idx))
    idx = idx[order].astype(np.int64); rest = rest[order]; k = k[order]; kind = kind[order]
    kneg = np.where(kind == 0, k * squash, np.where(kind == 1, k * 0.5, k))
    off = np.full(len(X), offset) if np.isscalar(offset) else offset
    for s in range(steps):
        Vv *= (1 - damp)
        Vv[:, 2] -= gravity * dt
        P = X + Vv * dt * w[:, None]
        if pins is not None:
            t = min(1.0, (s + 1) / (steps * 0.4))
            P[pins] = P0 + (pin_target - P0) * t if pin_target is not None else P0
        for it in range(iters):
            _solve(X, P, idx, rest, k, kneg, w)
            if it % 3 == 2 or it == iters - 1:
                _collide(P, X, field, off, friction, w)
                if second is not None:
                    _collide(P, X, second[0], second[1], friction, w * second[2])
        Vv = (P - X) / dt
        sp = np.linalg.norm(Vv, axis=1, keepdims=True)
        Vv *= np.minimum(1, 2.0 / np.maximum(sp, 1e-9))
        X = P
        if callback:
            callback(s, X)
    if verbose:
        print('   drape: mean speed %.4f m/s' % sp.mean())
    return X


def _collide(P, X, field, off, mu, w):
    d, g = field.grad(P)
    pen = off - d
    m = (pen > 0) & (w > 0)
    if not m.any():
        return
    n = g[m]
    P[m] += n * pen[m, None]
    # friction: take back part of the tangential motion of this step
    mv = P[m] - X[m]
    t = mv - n * np.einsum('ij,ij->i', mv, n)[:, None]
    P[m] -= t * mu


def shrinkwrap(V, Q, field, offset, iters=300, fixed=None, lam=0.5, edge_w=None):
    """a taut membrane over the field: smooths until the surface is as short as it can be without entering
    the collider (it bridges hollows as stretched cloth does)"""
    ptr, adj = neighbours(Q, len(V))
    row = np.repeat(np.arange(len(V)), np.diff(ptr))
    ew = np.ones(len(adj)) if edge_w is None else edge_w(row, adj)
    deg = np.maximum(np.bincount(row, ew, len(V)), 1e-6)[:, None]
    V = V.copy()
    off = np.full(len(V), offset) if np.isscalar(offset) else offset
    free = np.ones(len(V), bool)
    if fixed is not None:
        free[fixed] = False
    for it in range(iters):
        S = np.stack([np.bincount(row, V[adj, k] * ew, len(V)) for k in range(3)], 1)
        D = (S / deg - V) * lam
        V[free] += D[free]
        for _ in range(2):
            d, g = field.grad(V)
            m = free & (d < off)
            V[m] += g[m] * (off - d)[m, None]
    return V


# ─── flat patterns ────────────────────────────────────────────────────

def flatten(V, Q, uv0, iters=1500, shear=0.6):
    """relax a 2D layout (metres) of a panel until its edges have their 3D lengths"""
    e = quad_edges(Q); d = np.concatenate([Q[:, [0, 2]], Q[:, [1, 3]]])
    idx = np.concatenate([e, d]).astype(np.int64)
    rest = np.linalg.norm(V[idx[:, 0]] - V[idx[:, 1]], axis=1)
    k = np.concatenate([np.full(len(e), 0.8), np.full(len(d), shear)])
    order = np.random.default_rng(1).permutation(len(idx))
    P = np.concatenate([uv0, np.zeros((len(uv0), 1))], 1)
    w = np.ones(len(P))
    for _ in range(iters):
        _solve(P, P, idx[order], rest[order], k[order], k[order], w)
        P[:, 2] = 0
    return P[:, :2]


# ─── baking ───────────────────────────────────────────────────────────

@nb.njit(cache=True)
def _raster(T, uv, A, W, H, out, cov):
    """rasterise per-corner attributes A[t, 3, c] over texture-space triangles uv[t, 3, 2] (pixels)"""
    nc = A.shape[2]
    for t in range(len(uv)):
        x0, y0 = uv[t, 0]; x1, y1 = uv[t, 1]; x2, y2 = uv[t, 2]
        d = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(d) < 1e-9:
            continue
        for y in range(max(0, int(min(y0, y1, y2)) - 1), min(H - 1, int(max(y0, y1, y2)) + 1) + 1):
            for x in range(max(0, int(min(x0, x1, x2)) - 1), min(W - 1, int(max(x0, x1, x2)) + 1) + 1):
                px, py = x + 0.5, y + 0.5
                w1 = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / d
                w2 = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / d
                w0 = 1 - w1 - w2
                if w0 < -1e-4 or w1 < -1e-4 or w2 < -1e-4:
                    continue
                for c in range(nc):
                    out[y, x, c] = w0 * A[t, 0, c] + w1 * A[t, 1, c] + w2 * A[t, 2, c]
                cov[y, x] = 1


def raster(uv_tri, attr_tri, W, H):
    """uv in 0..1 with v up; image row 0 is v = 1"""
    p = uv_tri.copy(); p[..., 0] *= W; p[..., 1] = (1 - p[..., 1]) * H
    out = np.zeros((H, W, attr_tri.shape[2])); cov = np.zeros((H, W), np.uint8)
    _raster(None, p, attr_tri.astype(float), W, H, out, cov)
    return out, cov > 0


def dilate(img, cov):
    """fill the uncovered texels with their nearest covered neighbour"""
    if cov.all():
        return img
    i = ndimage.distance_transform_edt(~cov, return_distances=False, return_indices=True)
    return img[i[0], i[1]]


def corner_tangents(V, T, uv):
    """per-triangle tangent/bitangent (the derivative frame three.js uses: T along +u, B along +v)"""
    e1, e2 = V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]
    d1, d2 = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(np.abs(det) < 1e-14, 1e-14, det)
    t = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]
    b = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None]
    return t, b


@nb.njit(cache=True, parallel=True)
def _ao(P, N, field, lo, h, dirs, tmax, nstep):
    out = np.empty(len(P)); nx, ny, nz = field.shape
    for i in nb.prange(len(P)):
        occ = 0.0; tot = 0.0
        for k in range(len(dirs)):
            c = N[i, 0] * dirs[k, 0] + N[i, 1] * dirs[k, 1] + N[i, 2] * dirs[k, 2]
            if c <= 0.05:
                continue
            tot += c
            for s in range(1, nstep + 1):
                t = 0.006 + tmax * (s / nstep) ** 1.5
                x = (P[i, 0] + dirs[k, 0] * t - lo[0]) / h; y = (P[i, 1] + dirs[k, 1] * t - lo[1]) / h; z = (P[i, 2] + dirs[k, 2] * t - lo[2]) / h
                a, b, cc = int(x), int(y), int(z)
                if a < 0 or b < 0 or cc < 0 or a >= nx - 1 or b >= ny - 1 or cc >= nz - 1:
                    break
                if field[a, b, cc] < -0.002:
                    occ += c * (1 - s / (nstep + 1)) ** 0.5
                    break
        out[i] = 1 - occ / max(tot, 1e-6)
    return out


def ambient_occlusion(P, N, field, tmax=0.18, n=96, nstep=14):
    """hemisphere occlusion of points on a surface by a distance field of the whole dressed body"""
    i = np.arange(n) + 0.5
    ph = np.arccos(1 - 2 * i / n); th = np.pi * (1 + 5 ** 0.5) * i
    dirs = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1)
    return _ao(P + N * 0.002, N, field.d, field.lo, field.h, dirs, tmax, nstep)
