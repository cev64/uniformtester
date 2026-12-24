"""
Folds. The drape gives each garment its shape; here it is told where it holds more cloth than it needs and
across which direction (behind the armpits, above the waistband, in the crook of the knee ...), and the same
solver is run again on ever finer meshes, so the excess buckles into creases of its own: a few big ones first,
small ones between them after.

What the exported mesh is too coarse to hold goes into one fold map for the whole uniform: the slope of the
cloth against the mesh's own smoothed normals (r along u, g along v; .5 = none, 1 = SLOPE) and the shade
in the creases (b). ATLAS is where each garment's uv0 lies in it; left sleeves and legs have their own half.
"""
import numpy as np
from scipy import ndimage
import player_cloth as pc
from player_cloth import ss

RAD = 0.17                       # mean radius of the torso: the unrolled sheet is (angle x RAD, height)
SIZE, SLOPE, METRE = 2048, 1.0, 1.4   # texels; the steepest slope held; what the map's width stands for (all garments are close to it)
ATLAS = {'jersey': (0, 0, 2048, 960), 'sleeve': (0, 976, 1016, 448), 'pants': (0, 1440, 1016, 600)}       # x, y, w, h of a garment (or of its right half)


def unroll(P, yc):
    return np.stack([np.arctan2(P[:, 0], -(P[:, 1] - yc)) * RAD, P[:, 2]], 1)


class Noise:
    """smooth noise on a sheet that closes after `per` metres: la, lz = its grain along and up the sheet, mean 0, sd 1"""
    def __init__(self, la, lz, seed, per=2 * np.pi * RAD, n=256):
        r = np.random.default_rng(seed).standard_normal((n, n)); self.per, self.n = per, n
        g = ndimage.gaussian_filter(r, (lz * n / 2, la / per * n / 2), mode='wrap'); self.g = (g - g.mean()) / g.std()

    def __call__(self, A):
        return ndimage.map_coordinates(self.g, [(A[:, 1] % 1) * self.n, A[:, 0] % self.per / self.per * self.n], order=1, mode='grid-wrap')


def constraints(Q, n):
    """edges, diagonals, and the chords across each vertex that has four neighbours (they resist bending)"""
    e = pc.quad_edges(Q); d = np.concatenate([Q[:, [0, 2]], Q[:, [1, 3]]])
    ptr, adj = pc.neighbours(Q, n); v = np.where(np.diff(ptr) == 4)[0].astype(np.int64); nb = adj[ptr[v][:, None] + np.arange(4)]
    side = np.sort(np.stack([np.roll(Q, -1, 1), np.roll(Q, 1, 1)], -1).reshape(-1, 2), 1).astype(np.int64)
    held = np.unique((Q.ravel().astype(np.int64) * n + side[:, 0]) * n + side[:, 1])        # neighbours that share a quad with v
    out = []
    for i in range(4):
        for j in range(i + 1, 4):
            a, b = np.minimum(nb[:, i], nb[:, j]), np.maximum(nb[:, i], nb[:, j]); k = (v * n + a) * n + b
            m = held[np.clip(np.searchsorted(held, k), 0, len(held) - 1)] != k
            out.append(np.stack([a[m], b[m]], 1))
    b = np.concatenate(out)
    return np.concatenate([e, d, b]), np.repeat([0, 1, 2], [len(e), len(d), len(b)])


def buckle(levels, excess, per, field, offset, pinned, second=None, seed=3, log=print):
    """levels: (X, Q, parents) from coarse to fine, all the same surface. excess(P, level) -> the sheet coordinates of
    points and [(amount, (da, dz))]: cloth that is too long by that share along that direction. Returns the last level's points"""
    D = None; rng = np.random.default_rng(seed)
    for l, (X, Q, par, steps, bend) in enumerate(levels):
        n = len(X); idx, kind = constraints(Q, n); i, j = idx.T
        A, ex = excess(X, l); t = A[i] - A[j]
        if per: t[:, 0] = (t[:, 0] + per / 2) % per - per / 2
        t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
        ease = np.zeros(len(idx))
        for q, d in ex:
            d = np.stack(np.broadcast_arrays(*d), 1); d = d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-9); d = (d[i] + d[j]) / 2
            ease += (q[i] + q[j]) / 2 * (d * t).sum(1) ** 2
        rest = np.linalg.norm(X[i] - X[j], axis=1) * (1 + ease); k = np.choose(kind, [1.0, 0.35, bend])
        N = pc.normals(X, Q); pin = pinned(l)
        if D is None:
            Y = X + N * np.where(pin, 0, rng.standard_normal(n) * 1e-3)[:, None]
        else:
            Y = X + np.where(pin[:, None], 0, pc.smooth(D[par].mean(1), Q, 1, 0.5))
        sec = second and (second[0], second[1](l), 1.0 * ~pin)
        Y = pc.drape(Y, idx, rest, k, kind, field, offset, pins=np.where(pin)[0], steps=steps, iters=20, dt=1 / 120, gravity=1.0, damp=0.08, friction=0.3, squash=1.0,
                     second=sec, verbose=False)
        D = Y - X; log('  folds level', l, n, 'points, rms mm', round(float(np.sqrt((np.einsum('ij,ij->i', D, N) ** 2).mean()) * 1e3), 2))
    return Y


def jersey_excess(R, yc, z_waist, sleeve):
    """where a game jersey worn over pads wrinkles: tension out of the armpits, drag from the corners of the pads to the
    waist, creases above the waistband where the trunk bends and the shirt is taken in, and small ones on the sleeves.
    sleeve(level) -> 0 on the body, else the row of the sleeve (0 armhole .. 1 hem) with the side's sign"""
    z_arm, z_pad = R.SHZ - 0.112, R.SHZ - 0.17
    n1, n2, n3, n4 = Noise(.075, .03, 11), Noise(.035, .12, 2), Noise(.05, .05, 8), Noise(.10, .06, 4)

    def body(P):
        A = unroll(P, yc); a, z = A.T; s = np.abs(a); sg = np.where(a > 0, 1.0, -1.0); up = z - z_waist; one = np.ones(len(a)); L = []
        front = s < np.pi / 2 * RAD; e = np.where(front, sg, -sg)                 # e: which way along a the side seam lies
        c = np.where(front, s, np.pi * RAD - s)                                     # distance from the centre front / back
        side = np.exp(-((s - .267) / .080) ** 2); band = ss(.012, .05, up) * (1 - ss(.10, .22, up)); v1, v2, v3, v4 = n1(A), n2(A), n3(A), n4(A)
        # the trunk bends above the waistband: the creases lie level at the sides and sag toward the belly
        L.append((side * band * np.clip(.10 + .07 * v1, 0, .24), (.22 * e, one)))
        L.append(((1 - side) * ss(.03, .07, up) * (1 - ss(.09, .20, up)) * np.clip(.040 + .06 * v1, 0, .16), (-.75 * e * np.clip(c / .12, 0, 1), one)))
        # taken in by the band: upright folds, in clusters, and tight gathers right above it
        L.append((np.clip(.05 + .05 * v2, 0, .18) * (1 - ss(.02, .20, up)) * ss(-.03, .0, up) + .07 * (1 - ss(.01, .05, up)), (one, .25 * v4)))
        # behind, the shirt lies on the shelf over the seat: gathered there as well, it would roll up into ragged lobes
        calm = 1 - .88 * ~front * (1 - ss(.15, .21, c)) * (1 - ss(.10, .17, up)); L = [(q * calm, d) for q, d in L]
        # out of the armpits: slack across the lines that run from there to the number, the shoulder blade and down the side
        for ca, cz, fr in ((.205, z_arm - .012, front), (.330, z_arm - .014, ~front)):
            da, dz = (ca - s if ca < .267 else s - ca), z - cz; r = np.hypot(da, dz) + 1e-6; th = np.arctan2(dz, da)
            w = np.exp(-(r / .125) ** 2) * ss(-1.8, -1.35, th) * (1 - ss(.45, .85, th)) * fr
            L.append((w * np.clip(.10 + .07 * v3, 0, .26), (dz * e, da)))
        # pulled flat between the shoulders: faint level lines in from the armholes
        w = np.exp(-((z - z_arm - .050) / .045) ** 2) * ss(.075, .15, c) * (1 - ss(.235, .262, s)) * front + .8 * np.exp(-((z - z_arm - .060) / .05) ** 2) * ss(.08, .16, c) * ss(.275, .30, s) * ~front
        L.append((w * np.clip(.022 + .035 * v1, 0, .10), (.22 * e, one)))
        # drag from the lower corners of the pads, down and in
        w = np.exp(-((c - .135) / .055) ** 2) * ss(.04, .10, up) * (1 - ss(z_pad - .05, z_pad + .01, z))
        L.append((w * np.clip(.04 + .06 * v2, 0, .18), (one, -.42 * e)))
        # one long pull across the belly, as the hips are turned a little
        w = np.exp(-((up - .115 - .55 * a) / .05) ** 2) * front * (1 - ss(.10, .17, s))
        L.append((w * .05 * one, (-.5 * one, one)))
        # numbers and names lie on two layers of twill, which bridge most of it
        k = 1 - .86 * (1 - ss(.108, .155, c)) * ss(z_pad - .135, z_pad - .100, z)
        return A, [(q * k, d) for q, d in L]

    def arm(P, row, s, sg):
        """sheet: round the arm from its outer side, + toward the front, and up it"""
        ax = R.ARM[s]; q = P - R.SH[s]; t = q @ ax; lat = np.array([sg, 0, 0]) - ax * ax[0] * sg; lat /= np.linalg.norm(lat); fr = np.cross(ax, lat); fr = fr if fr[1] < 0 else -fr
        ph = np.arctan2(q @ fr, q @ lat); A = np.stack([ph * .085 + sg, -t], 1); one = np.ones(len(P)); L = []
        v3 = n3(A)
        L.append((-.035 * one, (0 * one, one)))                                     # a stretch panel: worn taut
        # drawn from the edge of the pad down to the hem at the front and back of the arm
        L.append((ss(.25, .5, row) * (1 - ss(.80, .95, row)) * ss(.5, .9, np.abs(ph)) * np.clip(.012 + .035 * v3, 0, .09), (one, .35 * np.sign(ph))))
        # and out of the armpit, up over the front and back of the arm
        for c in (1.75, -1.75):
            da, dt = np.abs(ph - c) * .085, -t + .075; r = np.hypot(da, dt) + 1e-6
            L.append((np.exp(-(r / .080) ** 2) * ss(0, .12, row) * np.clip(.075 + .05 * v3, 0, .17), (-dt, da * -np.sign(c))))
        return A, L

    def f(P, level):
        w = sleeve(level); A, L = body(P); out = [(q * (w == 0), d) for q, d in L]
        for s, sg in (('L', 1), ('R', -1)):
            m = w * sg > 0; As, Ls = arm(P[m], np.abs(w[m]), s, sg); A[m] = As
            for q, (da, dz) in Ls:
                Q, D, E = np.zeros(len(P)), np.ones(len(P)), np.zeros(len(P)); Q[m], D[m], E[m] = q, da, dz; out.append((Q, (D, E)))
        g = (1.15, 1.35, 1.6)[level]
        return A, [(q * g, d) for q, d in out]
    return f


def pants_excess(R, zc, frame, hem):
    """stretch pants, worn tight: creases fan out of the crotch and under the seat, stack up behind the knee and above
    the knee pad, and the cloth gathers a little into the elastic at the hem"""
    n1, n2, n3 = Noise(.07, .022, 21), Noise(.03, .07, 22), Noise(.05, .05, 23)

    def f(P, level):
        A, ph, up = np.zeros((len(P), 2)), np.zeros(len(P)), np.zeros(len(P))        # up: height over the knee, along the leg
        for s, sg in (('L', 1), ('R', -1)):
            m = P[:, 0] * sg >= 0; q = P[m]; k, ax, lat, fr, _ = frame(R, s); hip = R.HIP[s]
            t = np.clip((q[:, 2] - k[2]) / (hip[2] - k[2]), None, 1)[:, None]
            c = np.where(t > 0, k + (hip - k) * t, k + (k - hip) * [0, 0, 1] * t); d = q - c
            ph[m] = np.arctan2(d @ fr, d @ lat); up[m] = q[:, 2] - k[2]; A[m] = np.stack([ph[m] * .09 + sg * .4, q[:, 2]], 1)
        one = np.ones(len(P)); v1, v2, v3 = n1(A), n2(A), n3(A); z = P[:, 2] - zc; L = []
        front = ss(.1, .5, np.sin(ph)); rear = ss(.1, .5, -np.sin(ph)); inner = ss(1.9, 2.6, np.abs(ph)); knee = lambda a, b: np.exp(-((up - a) / b) ** 2)
        tight = ss(.40, 1.0, np.abs(ph))                                            # the stripe down the outside is a second layer
        sgn = np.where(np.sin(ph) >= 0, 1.0, -1.0)
        # out of the crotch: up over the hip in front, round under the seat behind. e: how far out on the leg, d: its direction in the sheet
        e = (np.pi - np.abs(ph)) * .09; r = np.hypot(e, z) + 1e-6
        fan = np.exp(-(r / .125) ** 2) * ss(-.05, -.01, z + e * .25) * (1 - ss(1.25, 1.5, np.arctan2(z, e)))
        L.append((fan * np.clip(.085 + .05 * v3, 0, .2) * np.where(sgn > 0, 1, 1.15), (z * sgn, e)))
        # the crease where the leg meets the seat, and long drags down the inside of the thigh
        L.append((rear * np.exp(-((z + .035) / .035) ** 2) * np.clip(.05 + .05 * v1, 0, .16), (.35 * one, one)))
        L.append((inner * ss(.10, .18, up) * (1 - ss(-.06, .0, z)) * np.clip(.015 + .04 * v2, 0, .12), (one, .45 * sgn)))
        # behind the knee: a stack of level creases; in front small ones over and under the pad
        L.append((rear * tight * knee(.008, .042) * np.clip(.040 + .035 * v1, 0, .10), (.10 * v3, one)))
        L.append(((1 - rear) * tight * knee(.080, .022) * np.clip(.008 + .018 * v1, 0, .045), (.12 * v3, one)))
        L.append(((1 - .85 * front) * tight * knee(.04, .045) * np.clip(.006 + .018 * v1, 0, .05), (.5 * sgn, one)))
        # the hem
        L.append((ss(-hem + .008, -hem + .020, up) * (1 - ss(-hem + .022, -hem + .055, up)) * np.clip(.035 + .03 * v2, 0, .1), (one, 0 * one)))
        # over the hip bone, down from the belt
        L.append((ss(.03, .07, z) * (1 - ss(.10, .13, z)) * np.clip(.03 * v2, 0, .08), (one, .5 * sgn)))
        g = (.9, 1.0, 1.25)[level]
        return A, [(q * g, d) for q, d in L]
    return f


def refine(X, Q, par0, n0, Q0, it=2):
    """the two levels under a garment's drape (its pattern, the drape itself) and one finer"""
    Q3, par3 = pc.subdivide(Q, len(X))
    return [(X[:n0], Q0, None), (X, Q, par0), (pc.smooth(X[par3].mean(1), Q3, it, 0.5), Q3, par3)]


def each(levels, a):
    """a value of the pattern's points at every level"""
    out = [np.asarray(a, float)]
    for _, _, par in levels[1:]:
        out.append(out[-1][par].mean(1))
    return out


def fold_jersey(JP, X, row, NQ, par, R, yc, gusset, waist, col, body, pants_f, log=print):
    lv = refine(X, NQ, par, JP.n, JP.Q)
    sl, held, pit = np.zeros(JP.n), np.zeros(JP.n), np.zeros(JP.n)
    for s, sg in (('L', 1), ('R', -1)):
        g = JP.sleeve[s]; m = g.shape[1]; q = np.arange(m); q = np.minimum(q, m - q)
        sl[g[1:]] = (sg * np.arange(1, JP.MS + 1) / JP.MS)[:, None]
        pit[g] = 1 - ss(gusset - 3, gusset + 8, q)
        held[g[:, q < gusset - 3]] = 1; held[g[-3:]] = 1                         # the underarm, and the double hem
    sl, held = each(lv, sl), each(lv, held); rows = [row[:JP.n], row, row[lv[2][2]].mean(1)]
    pinned = lambda l: (rows[l] < 4.6) | (held[l] > .5) | (np.bincount(lv[l][1].ravel(), minlength=len(rows[l])) < 3)
    # over the waistband the shirt hangs on the cloth tucked in behind it, not on the edge of the band
    x, y, z = body.coords(); up = z - (waist.z0 + waist.sx * x + waist.sy * (y - yc))
    band = body.with_data(np.minimum(np.maximum(pants_f.d, up) - .0065, body.d - .013 * (1 - ss(-.02, .085, up)) * ss(-.06, -.03, up)))
    Y = buckle([a + b for a, b in zip(lv, ((40, .04), (40, .05), (30, .07)))], jersey_excess(R, yc, waist.z0, lambda l: sl[l]), 2 * np.pi * RAD, col, .0032, pinned,
               second=(band, lambda l: 0.0), log=log)
    # on the sleeves the cloth may stand up but not slide far, least of all by the armpit: the stripes have to stay straight
    B, Q = lv[2][:2]; N = pc.normals(B, Q); out = N * np.einsum('ij,ij->i', Y - B, N)[:, None]; w = ss(0, .15, np.abs(sl[2]))[:, None]
    Y = np.where(w > 0, B + out + (Y - B - out) * (1 - .85 * w), Y); w = w * each(lv, pit)[2][:, None]
    # behind, the solver lets the shirt sink into the small of the back and sag onto the band: hold it near the line it hangs in
    up = B[:, 2] - waist.z(B[:, 0], B[:, 1]); a = np.abs(np.arctan2(B[:, 0], -(B[:, 1] - yc)))
    Y = Y + (B - Y) * (.7 * ss(1.95, 2.45, a) * (1 - ss(.08, .19, up)))[:, None]
    return dict(X=B * w + Y * (1 - w), Q=Q)


def fold_pants(PP, X, NQ, par, R, zc, frame, hem, waist, yc, col, log=print):
    lv = refine(X, NQ, par, PP.n, PP.Q, 1); rows = np.zeros(PP.n)
    for s in 'LR': rows[PP.leg[s][-4:]] = 1
    held = each(lv, rows)
    pinned = lambda l: (held[l] > .4) | (lv[l][0][:, 2] > waist.z(lv[l][0][:, 0], lv[l][0][:, 1]) - .012)
    Y = buckle([a + b for a, b in zip(lv, ((40, .03), (36, .05), (24, .07)))], pants_excess(R, zc, frame, hem), 0, col, .0028, pinned, log=log)
    # tight over the knee and the pad in it: there the cloth keeps only part of what the solver throws up
    X = lv[2][0]; near = np.zeros(len(X))
    for s, sg in (('L', 1), ('R', -1)):
        k, ax, lat, fr, _ = frame(R, s); d = X - k; m = X[:, 0] * sg >= 0; ph = np.arctan2(d @ fr, d @ lat)
        near[m] = (np.exp(-((d[:, 2] - .035) / .085) ** 2) * (.45 + .2 * ss(-.5, .3, np.sin(ph))))[m]
    Y = X + (Y - X) * (1 - near)[:, None]
    return dict(X=Y, Q=lv[2][1])


# ─── the fold map ─────────────────────────────────────────────────────

class Atlas:
    def __init__(self):
        self.img = np.zeros((SIZE, SIZE, 3)); self.img[..., 2] = 1

    def rect(self, name, half=0):
        """a garment's place in the map, 0..1: the uv (v down, as in the file) of its left half is moved across by one width"""
        x, y, w, h = ATLAS[name]
        return np.array([x + half * (w + 16), y, w, h]) / SIZE

    def bake(self, name, half, P, N, Q, uv, F, FQ, fuv, still=None):
        """P, N, Q, uv: the exported mesh (uv per corner); F, FQ, fuv: the fine surface; still: points of the mesh that stay plain"""
        x, y, w, h = ATLAS[name]; x += half * (w + 16); px = lambda t: np.stack([t[..., 0] * w, (1 - t[..., 1]) * h], -1)
        A, B = px(uv), px(fuv); tri = lambda a: np.concatenate([a[:, [0, 1, 2]], a[:, [0, 2, 3]]])
        # how far a texel reaches over the surface, per point
        e1, e2 = P[Q[:, 1]] - P[Q[:, 0]] + P[Q[:, 2]] - P[Q[:, 3]], P[Q[:, 3]] - P[Q[:, 0]] + P[Q[:, 2]] - P[Q[:, 1]]
        a1, a2 = A[:, 1] - A[:, 0] + A[:, 2] - A[:, 3], A[:, 3] - A[:, 0] + A[:, 2] - A[:, 1]
        d = a1[:, 0] * a2[:, 1] - a1[:, 1] * a2[:, 0]; d = np.where(np.abs(d) < 1e-3, 1e-3, d)[:, None]
        T = np.concatenate([(e1 * a2[:, 1:] - e2 * a1[:, 1:]) / d, (e2 * a1[:, :1] - e1 * a2[:, :1]) / d], 1); at = np.zeros((len(P), 6)); k = np.zeros(len(P))
        for c in range(4): np.add.at(at, Q[:, c], T); np.add.at(k, Q[:, c], 1)
        base = np.concatenate([N, at / np.maximum(k, 1)[:, None], (np.zeros(len(P)) if still is None else still)[:, None]], 1)
        S = pc.smooth(F, FQ, 1, 0.5); fine = np.concatenate([pc.normals(S, FQ), crease(S, FQ)[:, None]], 1)
        o1, c1, o2, c2 = np.zeros((h, w, 10)), np.zeros((h, w), np.uint8), np.zeros((h, w, 4)), np.zeros((h, w), np.uint8)
        pc._raster(tri(A), base[tri(Q)], w, h, o1, c1); pc._raster(tri(B), fine[tri(FQ)], w, h, o2, c2)
        ok = (c1 > 0) & (c2 > 0); n, m = o1[ok][:, :3], o2[ok][:, :3]; t = 1 - o1[ok][:, 9]
        p = m / np.maximum(np.einsum('ij,ij->i', m, n), 0.25)[:, None] - n
        out = np.zeros((h, w, 3)); out[..., 2] = 1
        g = lambda a: -np.einsum('ij,ij->i', p, a) * SIZE / METRE * t
        out[ok] = np.stack([g(o1[ok][:, 3:6]), g(o1[ok][:, 6:9]), 1 - (1 - o2[ok][:, 3]) * t], 1)
        i = ndimage.distance_transform_edt(~ok, return_distances=False, return_indices=True); out = out[i[0], i[1]]
        # a margin for the filtering
        q = np.arange(-6, h + 6).clip(0, h - 1); self.img[max(y - 6, 0):y + h + 6, x:x + w] = out[q][max(6 - y, 0):]
        if w < SIZE:
            for r, c in ((slice(max(x - 6, 0), x), 0), (slice(x + w, x + w + 6), -1)): self.img[y:y + h, r] = out[:, [c]]
        print('  fold map', name, half, 'slope p50/99', np.round(np.percentile(np.abs(out[..., :2]), [50, 99]), 2), 'covered', round(float(ok.mean()), 2))

    def save(self, path, quality):
        from PIL import Image
        a = np.concatenate([self.img[..., :2] / SLOPE * .5 + .5, self.img[..., 2:]], 2)
        Image.fromarray((a.clip(0, 1) * 255).round().astype(np.uint8)).save(path, quality=quality, method=6)


def crease(X, Q):
    """1 on open cloth, darker down in a fold: concavity over a few millimetres"""
    ptr, adj = pc.neighbours(Q, len(X)); row = np.repeat(np.arange(len(X)), np.diff(ptr)); k = np.maximum(np.diff(ptr), 1)
    N = pc.normals(pc.smooth(X, Q, 2, 0.5), Q); c = 0
    for it, w in ((0, .25), (3, .35), (9, .4)):
        S = pc.smooth(X, Q, it, 0.5) if it else X; d = S[adj] - S[row]
        a = np.bincount(row, np.einsum('ij,ij->i', d, N[row]) / np.maximum(np.linalg.norm(d, axis=1), 1e-6), len(X)) / k
        c = c + w * a * (1 + it / 3)
    for _ in range(2): c = 0.5 * c + 0.5 * np.bincount(row, c[adj], len(X)) / k
    return np.clip(1 - 3.4 * np.clip(c, 0, 1), 0.35, 1)
