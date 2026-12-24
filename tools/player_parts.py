"""The smaller parts of the player: collar, hem facings, socks, gloves, wristbands, eye black, skin."""
import math
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import player_cloth as pc
import player_garments as pg
from player_cloth import ss
from player_garments import SG, unit, lerp
from glb import mesh_arrays


def grid(P, closed=False, flip=False):
    """quads of a (rows, cols, 3) vertex grid"""
    r, c = P.shape[:2]
    i = np.arange(r * c).reshape(r, c)
    if closed:
        i = np.concatenate([i, i[:, :1]], 1)
    Q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    return Q[:, ::-1] if flip else Q


def quad_t(Q):
    return np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])


def outward(P, Q, ref):
    """flip the winding if the normals point toward the reference points"""
    n = pc.normals(P, Q)
    return Q if np.einsum('ij,ij->i', n, P - ref).mean() > 0 else Q[:, ::-1]


# ─── hems ─────────────────────────────────────────────────────────────
def hem_facing(mat, X, N, Q, ring, prev, uv_v=0.0, depth=0.02, thick=0.0026, up=()):
    """the cloth turned back inside a hem: a rounded lip, thick across, and a strip up the inside. up: the rings of the
    cloth above the hem; the strip then lies along it instead of straight up, which would come out through a gathered hem"""
    ptr, adj = pc.neighbours(Q, len(X))
    A = lambda v: set(adj[ptr[v]:ptr[v + 1]].tolist())
    loop, rise = [], []
    m = len(ring)
    for i in range(m):
        a, b = int(ring[i]), int(ring[(i + 1) % m]); d0 = X[prev[i]] - X[a]; d1 = X[prev[(i + 1) % m]] - X[b]
        loop += [a, (A(a) & A(b)).pop()]; rise += [d0, d0 + d1]
    p, n = X[loop], N[loop]
    d = np.array(rise); d -= n * np.einsum('ij,ij->i', d, n)[:, None]; d /= np.linalg.norm(d, axis=1, keepdims=True)
    top = p - n * thick + d * depth
    if len(up):
        C = np.stack([np.stack([X[g] - N[g] * thick, (X[g] + X[np.roll(g, -1)] - (N[g] + N[np.roll(g, -1)]) * thick) / 2], 1).reshape(-1, 3) for g in (ring, *up)])
        L = np.concatenate([np.zeros((1, len(loop))), np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=2), 0)])
        top = np.stack([[np.interp(depth, L[:, i], C[:, i, k]) for k in range(3)] for i in range(len(loop))])
    rows = np.stack([p, p - n * 0.35 * thick - d * 0.0008, p - n * 0.85 * thick + d * 0.0003, top])
    Q2 = grid(rows, closed=True); V = rows.reshape(-1, 3)
    M = len(loop); u = np.tile(np.arange(M) / M, 4); k = np.repeat(np.arange(4), M)
    nn = pc.normals(V, Q2)
    if np.einsum('ij,ij->i', nn[M:2 * M], n).mean() < 0 and np.einsum('ij,ij->i', nn[M:2 * M], -d).mean() < 0:
        Q2 = Q2[:, ::-1]; nn = -nn
    nn[:M] = n
    return dict(name=mat, material=mat, P=V, N=nn, uv=np.stack([u, 0.004 + 0 * u + uv_v], 1), uv1=np.stack([u * 0.4, k * 0.01], 1),
                color=np.stack([np.array([1, 0.92, 0.7, 0.4])[k], 0 * u, 0 * u], 1), T=quad_t(Q2))


# ─── collar ───────────────────────────────────────────────────────────
PROFILE = [(0.35, -0.0022), (0.04, -0.0024), (-0.012, -0.0010), (-0.012, 0.0008), (0.02, 0.0022), (0.07, 0.0027), (0.3, 0.0027), (0.6, 0.0027),
           (0.88, 0.0026), (0.965, 0.0021), (1.02, 0.0004), (1.02, -0.0012)]


def collar_mesh(C, K=118, ME=9):
    """an even knit band round the neck opening, folded at the neck edge and mitred at the point of the V"""
    L, E = C['L'], C['s_ext']
    s = np.concatenate([np.linspace(-E, 0, ME, endpoint=False), np.linspace(0, L, K)])
    T, H = np.array(PROFILE).T
    rows = []
    for t, h in zip(T, H):
        te = np.maximum(t, np.where(s < 0, -s / E, -9))
        hh = np.where(te > t + 1e-9, np.interp(te, T[4:], H[4:]), h)
        rows.append((pg.collar_points(C, s, te, hh), te))
    P = np.stack([r[0] for r in rows]); te = np.stack([r[1] for r in rows])
    R_, S_ = P.shape[:2]
    Q = grid(P); V = P.reshape(-1, 3)
    # drop the collapsed quads of the mitre
    a = V[Q]; area = np.linalg.norm(np.cross(a[:, 2] - a[:, 0], a[:, 3] - a[:, 1]), axis=1)
    Q = Q[area > 1e-10]
    n = pc.normals(V, Q); mid = n.reshape(R_, S_, 3)[6]
    _, sn = C['field'].grad(P[6])
    if (mid * sn).sum() < 0:
        Q = Q[:, ::-1]; n = -n
    n = n.reshape(R_, S_, 3); n[:, -1, 0] = 0; n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
    # the collapsed points take the normal of the band where they sit
    for r in range(R_):
        c = te[r] > T[r] + 1e-9
        n[r, c] = n[6, np.minimum(np.where(c)[0], ME)]
    n = n.reshape(-1, 3)
    v = np.clip(0.08 + 0.87 * te, 0.05, 0.97); v[:3] = 0.05
    u = np.tile(0.5 + s / (2 * L), (R_, 1))
    uv = np.stack([u, v], -1).reshape(-1, 2)
    m1 = np.array([-1, 1, 1])
    T_ = quad_t(Q); k = len(V)
    out = dict(name='collar', material='collar', P=np.concatenate([V, V * m1]), N=np.concatenate([n, n * m1]),
               uv=np.concatenate([uv, uv * [-1, 1] + [1, 0]]), T=np.concatenate([T_, T_[:, ::-1] + k]))
    return out, 2 * L, pg.collar_outer(C)


# ─── socks ────────────────────────────────────────────────────────────
# (place down the leg, height, spread and middle round the leg, lean) of a sock's slack rolls
SLACK = [(0.775, 0.0010, 0.8, -1.2, 0.012), (0.815, 0.0016, 1.1, 0.9, -0.010), (0.850, 0.0021, 1.2, -2.0, 0.010), (0.884, 0.0025, 1.3, 1.5, 0.008),
         (0.915, 0.0023, 1.1, -1.3, -0.007)]


def socks(R, B, pants_hem, NR=130, M=80, INTO=8):
    """Knit socks, skin tight: the leg's own section with the shin's edge and the hollows beside the Achilles tendon
    drawn a little, a little slack bunched at the ankle, and INTO rows that go on down inside the shoe."""
    V, Q, A, N = hi_body(B); out = {}; Ls = []
    leg = A['leg'] > 0.5
    f = pc.mesh_field(V[leg], N[leg], (-0.36, -0.36, 0.02), (0.36, 0.16, 0.74), 0.004)
    for s, sg in SG.items():
        knee, ax, lat, fr, KA = pg.leg_frame(R, s); top = R.KNEE[s] + ax * (pants_hem - 0.05)
        bot_t = (R.ANK[s][2] + 0.027 - top[2]) / ax[2]
        a = (np.arange(M) / M - 0.5) * 2 * np.pi               # u - .5, + = front
        d = np.cos(a)[:, None] * lat + np.sin(a)[:, None] * fr
        jj = np.arange(NR + INTO + 1) / NR; h = jj * bot_t; t = (h + pants_hem - 0.05) / KA
        g = lambda y: np.interp(t, pg.LEG_T, y) / 1e3
        cen = top + h[:, None] * ax + ((g(pg.LEG_OUT) - g(pg.LEG_IN)) / 2)[:, None] * lat + ((g(pg.LEG_SHIN) - g(pg.LEG_CALF)) / 2)[:, None] * fr
        r = np.stack([pg._ray(f, np.tile(c, (M, 1)), d, 0.0, 0.12) for c in cen])
        r = np.where(t[:, None] > 0.93, np.minimum(r, r[np.argmin(np.abs(t - 0.93))] + (t[:, None] - 0.93) * KA * 0.45), r)      # the instep is the shoe's
        for ax_, n_ in ((1, 3), (0, 8)):                         # even out the facets of the field
            p = np.pad(r, [(n_ * 2, n_ * 2), (0, 0)] if ax_ == 0 else [(0, 0), (n_ * 2, n_ * 2)], 'edge' if ax_ == 0 else 'wrap')
            w = np.exp(-np.linspace(-2, 2, 4 * n_ + 1) ** 2); w /= w.sum()
            r = np.apply_along_axis(lambda x: np.convolve(x, w, 'valid'), ax_, p)
        T = t[:, None]; win = lambda a0, a1, b0, b1: ss(a0, a1, T) * (1 - ss(b0, b1, T))
        ang = lambda c, w: np.exp(-(((a - c + np.pi) % (2 * np.pi) - np.pi) / w) ** 2)[None]
        F, K = np.pi / 2 - 0.12, -np.pi / 2                      # the shin's edge sits a little to the inside
        r = r + 0.0018 * win(0.10, 0.22, 0.66, 0.86) * (ang(F, 0.20) - 0.7 * ang(F - 0.62, 0.34) - 0.5 * ang(F + 0.62, 0.34))
        r = r + win(0.62, 0.78, 0.97, 1.05) * (0.0012 * ang(K, 0.30) - 0.0030 * (ang(K - 0.85, 0.34) + ang(K + 0.85, 0.34)))
        r = r - 0.0016 * win(0.10, 0.24, 0.40, 0.56) * ang(K + 0.08, 0.16)        # between the two heads of the calf
        # it bunches a little over the shoe: slack rolls that lean and run out part of the way round, with a sharp valley under each
        for c, k, w, at, lean in SLACK:
            q = (T - c - lean * np.sin(a - at)[None]) / 0.0115
            r = r + k * (0.25 + 0.75 * ang(at + (sg < 0) * 0.7, w)) * (np.exp(-np.where(q < 0, q / 1.5, q) ** 2) - 0.8 * np.exp(-((q - 1.5) / 0.55) ** 2))
        r = r + 0.0022 - 0.0030 * (1 - ss(0.100, 0.135, jj))[:, None] - (0.0034 * ss(0.978, 0.996, jj) + 0.0040 * ss(0.995, 1 + INTO / NR, jj))[:, None]
        P = cen[:, None] + d[None] * r[:, :, None]
        X = P.reshape(-1, 3); Q = outward(X, grid(P, closed=True), np.repeat(cen, M, 0)); N = pc.normals(X, Q)
        # open the tube at the inside of the leg (u = 0 / 1)
        g = lambda A: np.concatenate([A.reshape(len(jj), M, -1), A.reshape(len(jj), M, -1)[:, :1]], 1)
        X2, N2 = g(X), g(N); L = np.linalg.norm(ax * bot_t)
        u = np.tile(np.arange(M + 1) / M, (len(jj), 1)); v = np.tile(np.maximum(1 - jj, 0)[:, None], (1, M + 1))
        circ = np.linalg.norm(np.diff(X2, axis=1), axis=2).sum(1)[:NR + 1]
        Q2 = grid(X2, flip=not np.allclose(Q[0], grid(P, closed=True)[0]))
        out[s] = dict(name='socks', material='socks', P=X2.reshape(-1, 3), N=N2.reshape(-1, 3), uv=np.stack([u, v], -1).reshape(-1, 2),
                      uv1=np.stack([u * 0.36, (1 - jj)[:, None] * L + 0 * u], -1).reshape(-1, 2) / 0.6, T=quad_t(Q2))
        Ls.append((L, circ))
    out.update(rv=1 - np.arange(NR + 1) / NR, rc=Ls[0][1], length=Ls[0][0], scale=0.6)
    return out


# ─── arms ─────────────────────────────────────────────────────────────
_hi = {}


def hi_body(B, levels=2):
    if levels not in _hi:
        V, Q, A = pg.catmull(B['verts'], B['faces'], levels, {k: B[k] for k in ('arm', 'leg', 'head', 'hand')})
        _hi[levels] = (V, Q, A, pc.normals(V, Q))
    return _hi[levels]


def arm_field(R, B, s):
    V, Q, A, N = hi_body(B)
    m = (A['arm'] > 0.4) & (V[:, 0] * SG[s] > 0) & (np.linalg.norm(V - R.WR[s], axis=1) < 0.24)
    lo = V[m].min(0) - 0.03; hi = V[m].max(0) + 0.03
    return pc.mesh_field(V[m], N[m], lo, hi, 0.003)


def arm_frame(R, s):
    ax = R.FORE[s]
    a = unit(np.array([SG[s], 0, 0]) - ax * ax[0] * SG[s])
    return ax, a, np.cross(ax, a)


def tube(R, field, s, ts, hs, M=72, smooth=2, blur=0.0, phase=0.0):
    """a band round the wrist: rings at ts (metres along the forearm from the wrist joint), hs off the skin"""
    ax, a, b = arm_frame(R, s)
    th = np.arange(M) / M * 2 * np.pi + phase
    d = np.cos(th)[:, None] * a + np.sin(th)[:, None] * b
    P = np.empty((len(ts), M, 3))
    for j, (t, h) in enumerate(zip(ts, hs)):
        c = R.WR[s] + ax * t
        r = pg._ray(field, np.tile(c, (M, 1)), d, 0.0, 0.08)
        F = np.fft.rfft(r); F[1:] *= np.exp(-(np.arange(1, len(F)) / (5.0 if not blur else blur)) ** 2); r = np.fft.irfft(F, M)
        P[j] = c + d * (r + h)[:, None]
    ctr = np.repeat((R.WR[s] + ax * np.array(ts)[:, None]), M, 0)
    return P, ctr, d, th


def palm(R, s):
    J = R.J; g = lambda n, e='head': np.array(J[f'{n}.{s}'][e])
    f = unit(g('finger3-1') - R.WR[s]); x = unit(g('finger2-1') - g('finger5-1'))
    n = unit(np.cross(f, x)); curl = g('finger3-3', 'tail') - g('finger3-1')
    return (n if n @ curl > 0 else -n), f, x


def seg_dist(P, a, b):
    d = b - a; t = np.clip((P - a) @ d / (d @ d), 0, 1)
    return np.linalg.norm(P - a - t[:, None] * d, axis=1)


def palm_side(R, s, P, N):
    """how far the surface faces the palm side, -1..1, measured against the bone it lies on, so on a curled
    finger the line between palm and back runs down the middle of its sides"""
    J = R.J; g = lambda n, e='head': np.array(J[f'{n}.{s}'][e])
    pn, fd, xd = palm(R, s); D, M = [], []
    for f in (2, 3, 4, 5):
        D.append(seg_dist(P, lerp(R.WR[s], g(f'finger{f}-1'), 0.12), g(f'finger{f}-1'))); M.append(pn)
        prev = pn
        for k in (1, 2, 3):
            a, b = g(f'finger{f}-{k}'), g(f'finger{f}-{k}', 'tail')
            n = unit(np.cross(unit(b - a), xd)); n = n if n @ prev > 0 else -n
            D.append(seg_dist(P, a, b)); M.append(n); prev = n
    tip = g('finger2-2')
    for k in (1, 2, 3):
        a, b = g(f'finger1-{k}'), g(f'finger1-{k}', 'tail'); d = unit(b - a)
        n = unit(tip - (a + b) / 2) + 0.7 * pn; n = unit(n - d * (n @ d))
        D.append(seg_dist(P, a, b)); M.append(n)
    D, M = np.array(D), np.array(M)
    w = np.exp(-(D - D.min(0)) / 0.0035); w /= w.sum(0)
    n = w.T @ M; n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    return np.einsum('ij,ij->i', N, n)


def gloves(R, B):
    """receiver gloves: a skin-tight shell with a tacky palm and a wrist cuff closed by a strap.
    Masks: g = 0.5 on the palm's edge, more on the palm; b = .35 cuff, .8 strap, 1 the strap's pull tab"""
    out = []
    V, Q, A, N = hi_body(B, 2)
    for s, sg in SG.items():
        ax, a, b = arm_frame(R, s); pn, fd, xd = palm(R, s)
        side = V[:, 0] * sg > 0
        t = (V - R.WR[s]) @ ax
        m = (A['arm'] > 0.4) & side & (t > -0.012) & (np.linalg.norm(V - R.WR[s], axis=1) < 0.24)
        f = Q[m[Q].all(1)]
        used, inv = np.unique(f, return_inverse=True); f = inv.reshape(-1, 4)
        P = V[used]; n0 = N[used]
        # the nails and tendons disappear under the glove
        P = pc.smooth(P, f, 8, 0.5, mu=-0.42) + n0 * 0.0014
        n = pc.normals(P, f)
        along = (P - R.WR[s]) @ fd; across = (P - R.WR[s]) @ xd
        ptr, adj = pc.neighbours(f, len(P)); row = np.repeat(np.arange(len(P)), np.diff(ptr))
        nn = pc.normals(pc.smooth(P, f, 6, 0.5), f)
        pm = np.minimum(palm_side(R, s, P, nn) - 0.08, (along - 0.014) * 22)
        for _ in range(10):
            pm = 0.35 * pm + 0.65 * np.bincount(row, pm[adj], len(P)) / np.maximum(np.diff(ptr), 1)
        out.append(dict(name='glove', material='glove', P=P, N=n, uv=np.stack([across, along], 1) * 12, T=quad_t(f),
                        mask=(np.clip(0.5 + 0.5 * pm, 0, 1), 0 * pm)))
        # cuff
        fld = arm_field(R, B, s)
        ts = [-0.0385, -0.0405, -0.0412, -0.0405, -0.0385, -0.034, -0.026, -0.018, -0.010, -0.002, 0.005, 0.0075, 0.008]
        hs = [0.0004, 0.0008, 0.0018, 0.0029, 0.0033, 0.0031, 0.0029, 0.0028, 0.0028, 0.0028, 0.0027, 0.0021, 0.0008]
        G, ctr, d, th = tube(R, fld, s, ts, hs)
        q = grid(G, closed=True); C = G.reshape(-1, 3); q = outward(C, q, ctr)
        M = G.shape[1]; uu = np.tile(np.arange(M) / M * 2.4, (len(ts), 1)); vv = np.tile(np.array(ts)[:, None] * 12, (1, M))
        out.append(dict(name='glove', material='glove', P=C, N=pc.normals(C, q), uv=np.stack([uu, vv], -1).reshape(-1, 2), T=quad_t(q),
                        mask=(0 * C[:, 0], 0 * C[:, 0] + 0.35)))
        # the strap: 2 cm of webbing out of the cuff at the inside of the wrist, round the thumb side and
        # stuck down flat on the back, ending in a rounded tab
        back = math.atan2(-pn @ b, -pn @ a); mid = -0.0195; half = 0.0098; rad = 0.031
        a0, a1 = -2.75, 0.55
        an = np.concatenate([np.linspace(a0, a1 - 0.36, 34), a1 - 0.36 * (1 - np.linspace(0, 1, 15)[1:]) ** 1.6])
        tt = np.array([-1, -0.985, -0.93, -0.8, -0.4, 0, 0.4, 0.8, 0.93, 0.985, 1])
        S = np.empty((len(tt), len(an), 3))
        for i, q_ in enumerate(an):
            e = np.clip(1 - (a1 - q_) * rad / 0.0085, 0, 1)                # into the rounded end
            w = half * (1 - e ** 2.6) ** (1 / 2.6)
            rim = min(1.0, (a1 - q_) * rad / 0.0011)
            x = ((back + sg * q_ - th[0]) % (2 * np.pi)) / (2 * np.pi) * M; i0 = int(x) % M; fr_ = x - int(x)
            for j, k in enumerate(tt):
                tq = mid + k * w
                col = lambda c: np.array([np.interp(tq, ts[4:11], G[4:11, c, e_]) for e_ in range(3)])
                p = lerp(col(i0), col((i0 + 1) % M), fr_)
                h = 0.0019 * min(rim, 1 if w < 1e-6 else min(1.0, (1 - abs(k)) * w / 0.0008)) ** 0.5
                S[j, i] = p + unit(p - (R.WR[s] + ax * tq)) * (h - 0.0001)
        q = grid(S); C2 = S.reshape(-1, 3); q = outward(C2, q, np.repeat(R.WR[s][None] + ax * mid, len(C2), 0))
        ar = V_area(C2, q); q = q[ar > 1e-11]
        uv = np.stack([np.tile(an * rad * 12, (len(tt), 1)), np.tile(tt[:, None] * half * 12, (1, len(an)))], -1).reshape(-1, 2)
        tab = np.tile(np.where((a1 - an) * rad < 0.0125, 1.0, 0.8), len(tt))
        out.append(dict(name='glove', material='glove', P=C2, N=pc.normals(C2, q), uv=uv, T=quad_t(q), mask=(0 * C2[:, 0], tab)))
    return out


def V_area(V, Q):
    a = V[Q]
    return np.linalg.norm(np.cross(a[:, 2] - a[:, 0], a[:, 3] - a[:, 1]), axis=1)


def hand_back(R, B, s):
    """the middle of the back of the hand, its outward direction and the direction of the fingers"""
    pn, fd, xd = palm(R, s); k = np.array(R.J[f'finger3-1.{s}']['head'])
    return lerp(R.WR[s], k, 0.62), -pn, fd


def wristbands(R, field, B):
    """terry sweatbands: thick towelling, full in the middle and rolling in softly at both edges, not quite even"""
    out = []; rng = np.random.default_rng(4)
    for s in 'LR':
        fld = arm_field(R, B, s); t0, t1 = -0.112, -0.060
        x = np.concatenate([[0.012, 0.004, 0.0], 0.5 - 0.5 * np.cos(np.linspace(0.32, np.pi - 0.32, 13)), [1.0, 0.996, 0.988]])
        f = np.clip(1 - np.abs(2 * np.clip(x, 0, 1) - 1) ** 3.2, 0, 1) ** 0.42
        ts = t0 + (t1 - t0) * x; hs = 0.0016 + 0.0042 * f; hs[[0, -1]] = 0.0002; hs[[1, -2]] = 0.0010
        G, ctr, d, th = tube(R, fld, s, ts, hs, M=80, blur=3.5)
        c = ctr.reshape(G.shape); r = G - c; k = np.zeros((len(ts), len(th)))
        for m in (2, 3, 5, 7):                              # squeezed a little here and there, the edges lean
            k += rng.uniform(.4, 1) / m * np.sin(m * th[None] + rng.uniform(0, 6) + rng.uniform(-1.5, 1.5) * x[:, None])
        G = c + r * (1 + 0.012 * k * (0.35 + 0.65 * f[:, None]))[..., None]
        G += (R.FORE[s] * 0.0011)[None, None] * (np.sin(2 * th + rng.uniform(0, 6)) + 0.6 * np.sin(3 * th + rng.uniform(0, 6)))[None, :, None]
        C = G.reshape(-1, 3); q = grid(G, closed=True); q = outward(C, q, ctr); n = pc.normals(C, q)
        M = G.shape[1]
        G2 = np.concatenate([G, G[:, :1]], 1); N2 = n.reshape(len(ts), M, 3); N2 = np.concatenate([N2, N2[:, :1]], 1)
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(G, axis=0), axis=2).mean(1))])
        uv = np.stack([np.tile(np.arange(M + 1) / M * 4, (len(ts), 1)), np.tile(L[:, None] / 0.054, (1, M + 1))], -1).reshape(-1, 2)
        q2 = grid(G2); q2 = outward(G2.reshape(-1, 3), q2, np.concatenate([c, c[:, :1]], 1).reshape(-1, 3))
        out.append(dict(name='wristband', material='wristband', P=G2.reshape(-1, 3), N=N2.reshape(-1, 3), uv=uv, T=quad_t(q2)))
    return out


# ─── face ─────────────────────────────────────────────────────────────
def eyeblack(R, B):
    """a patch over each cheekbone, painted by an alpha map in the app"""
    V, Q, A, N = hi_body(B, 1)
    m = (A['head'] > 0.3)[Q].any(1) & (V[Q][:, :, 1].mean(1) < -0.05)
    bvh = BVHTree.FromPolygons([Vector(p) for p in V], Q[m].tolist())
    out = []
    for s, sg in SG.items():
        E = np.array(R.J[f'eye.{s}']['head']); cx, cz = E[0] + sg * 0.005, E[2] - 0.0275
        nx, nz = 30, 14
        G = np.empty((nz, nx, 3))
        for j in range(nz):
            for i in range(nx):
                u, v = i / (nx - 1) * 2 - 1, j / (nz - 1) * 2 - 1
                x, z = cx + u * 0.021, cz + v * 0.009 - 0.0035 * u * u - 0.0012 * u * sg
                h = bvh.ray_cast(Vector((x, E[1] - 0.2, z)), Vector((0, 1, 0)), 0.4)
                G[j, i] = np.array(h[0]) if h[0] is not None else (x, E[1], z)
        C = G.reshape(-1, 3); q = grid(G); q = outward(C, q, np.repeat([[cx, 0.2, cz]], len(C), 0)); n = pc.normals(C, q)
        uv = np.stack(np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, nz)), -1).reshape(-1, 2)
        if sg < 0:
            uv[:, 0] = 1 - uv[:, 0]
        out.append(dict(name='eyeblack', material='eyeblack', P=C + n * 0.0004, N=n, uv=uv, T=quad_t(q)))
    return out


def skin(R, B, C):
    """the visible skin: head, neck and upper chest inside the collar, arms from the sleeve to the glove"""
    me = bpy.data.meshes.new('Body')
    V = B['verts'].copy(); F = B['faces']
    me.from_pydata(V.tolist(), [], F.tolist())
    uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', B['uv'].astype(np.float32).ravel())
    ob = bpy.data.objects.new('Body', me); bpy.context.collection.objects.link(ob)
    ob.data.materials.append(bpy.data.materials.new('skin')); me.shade_smooth()
    md = ob.modifiers.new('S', 'SUBSURF'); md.levels = md.render_levels = 1
    m = mesh_arrays(ob, 'skin')[0]
    P = m['P']; keep = np.zeros(len(P), bool)
    from scipy.spatial import cKDTree
    hv, _, ha, _ = hi_body(B, 1)
    arm = ha['arm'][cKDTree(hv).query(P)[1]] > 0.3
    top = (P[:, 2] > R.SHZ - 0.055) & (np.abs(P[:, 0]) < 0.125)
    keep |= top
    for s, sg in SG.items():
        t = (P - R.SH[s]) @ R.ARM[s]; w = (P - R.WR[s]) @ R.FORE[s]
        keep |= arm & (P[:, 0] * sg > 0) & (t > pg.SLEEVE_LEN - 0.05) & (w < 0.0)
    T = m['T'][keep[m['T']].all(1)]
    u, inv = np.unique(T, return_inverse=True)
    m.update(P=P[u], N=m['N'][u], uv=m['uv'][u], T=inv.reshape(-1, 3))
    bpy.data.objects.remove(ob)
    return m
