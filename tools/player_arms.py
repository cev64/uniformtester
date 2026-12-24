"""
The athlete's arms, sculpted muscle by muscle.

The MakeHuman arm is a smooth tube at any setting of its sliders, so from below the sleeve to the wrist
its surface is replaced: every muscle, tendon and bony point that shows on a lean arm is a chain of
spheres laid out on the bones, and the skin is their soft union. The surface is stored as a radius over
(distance along the arm, angle round it), which also gives the arm its own clean UV strip.

sculpt(B) moves the body's arm vertices onto the new surface and returns {side: Arm}.
"""
import math
import numpy as np
import numba as nb
from scipy import ndimage
from scipy.interpolate import PchipInterpolator
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import player_cloth as pc
import player_garments as pg
from player_cloth import ss
from player_garments import SG

unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)

NT, NA = 260, 240            # samples along and round the arm
T0, T1 = 0.055, 0.640        # stored part of the arm, metres from the shoulder joint along its centre line
SOFT = 0.0042                # how softly one muscle runs into the next (m)
GROOVE = 0.0021              # depth of the grooves left in the skin between muscles (m)

GIRTH = {'u': 0.92, 'f': 0.88}  # the muscles below were drawn for a bigger man

# (bone, fraction along it, lateral mm, anterior mm, radius mm); u = humerus, f = forearm. Hands hang with the
# palm to the thigh, so the thumb side of the forearm is in front and the ulna runs down the back.
MUSCLES = {
    'humerus':      [('u', .20, -4, -5, 40), ('u', .5, -4, -4, 38), ('u', .75, -2, -4, 33), ('u', .92, -2, -6, 32), ('u', 1.0, -2, -6, 34)],
    'biceps long':  [('u', .26, 4, 26, 22), ('u', .40, 6, 34, 28), ('u', .54, 6, 38, 31), ('u', .68, 5, 38, 30), ('u', .80, 3, 33, 23), ('u', .90, 1, 27, 14), ('f', .02, 5, 25, 7)],
    'biceps short': [('u', .26, -24, 18, 20), ('u', .40, -24, 28, 26), ('u', .54, -23, 33, 29), ('u', .68, -19, 34, 28), ('u', .80, -12, 30, 21), ('u', .90, -5, 26, 13), ('f', .02, 3, 24, 7)],
    'brachialis':   [('u', .40, 28, -8, 20), ('u', .52, 31, -5, 22), ('u', .64, 32, -1, 24), ('u', .78, 32, 10, 22), ('u', .91, 25, 14, 19), ('f', .01, 14, 16, 14)],
    'brachialis m': [('u', .66, -33, 8, 15), ('u', .80, -31, 11, 17), ('u', .93, -24, 13, 15)],
    'deltoid':      [('u', .10, 32, 0, 36), ('u', .28, 34, 0, 32), ('u', .40, 36, 2, 25), ('u', .52, 35, 3, 15), ('u', .60, 32, 4, 9)],
    'triceps lat':  [('u', .20, 22, -38, 28), ('u', .34, 30, -40, 30), ('u', .47, 31, -40, 28), ('u', .59, 25, -40, 21), ('u', .70, 16, -38, 12)],
    'triceps long': [('u', .20, -20, -42, 28), ('u', .35, -21, -46, 31), ('u', .50, -21, -46, 30), ('u', .63, -19, -43, 24), ('u', .75, -12, -39, 14)],
    'triceps med':  [('u', .55, -33, -24, 19), ('u', .70, -31, -24, 20), ('u', .84, -27, -22, 16)],
    'triceps low':  [('u', .68, 24, -24, 18), ('u', .82, 26, -20, 17), ('u', .94, 25, -14, 14)],
    'tendon':       [('u', .58, 3, -40, 19), ('u', .74, 2, -39, 16), ('u', .90, -1, -37, 12), ('u', .98, -2, -37, 11)],
    'epicondyles':  [('u', .985, -40, -8, 10), ('u', .985, 0, -8, 20), ('u', .985, 37, -8, 12)],
    'olecranon':    [('u', .965, -3, -39, 11), ('f', .02, -2, -40, 12), ('f', .08, -2, -39, 9)],
    'forearm':      [('f', .00, 0, -4, 35), ('f', .20, 0, -2, 34), ('f', .40, 1, 0, 28), ('f', .60, 2, 0, 24), ('f', .80, 3, 0, 20), ('f', 1.0, 3, 0, 18)],
    'brachiorad':   [('u', .76, 34, 8, 12), ('u', .89, 38, 16, 18), ('f', .02, 37, 20, 22), ('f', .12, 34, 23, 25), ('f', .25, 29, 25, 24), ('f', .37, 24, 27, 19), ('f', .48, 17, 27, 13), ('f', .60, 11, 26, 8), ('f', .80, 7, 28, 6), ('f', 1.0, 6, 27, 6)],
    'ext carpi r':  [('u', .93, 42, 0, 11), ('f', .05, 42, 1, 18), ('f', .16, 41, 3, 21), ('f', .29, 36, 5, 20), ('f', .42, 33, 8, 15), ('f', .55, 26, 12, 10), ('f', .68, 20, 16, 7), ('f', .85, 15, 18, 6), ('f', 1.0, 13, 18, 6)],
    'ext digit':    [('f', .04, 40, -17, 12), ('f', .17, 40, -17, 18), ('f', .31, 35, -15, 19), ('f', .45, 28, -11, 15), ('f', .60, 21, -7, 10), ('f', .80, 17, -5, 6), ('f', 1.0, 15, -4, 6)],
    'ext carpi u':  [('f', .07, 25, -32, 12), ('f', .19, 28, -32, 16), ('f', .33, 24, -30, 15), ('f', .49, 18, -26, 11), ('f', .66, 14, -22, 7), ('f', .85, 12, -20, 6), ('f', 1.0, 11, -18, 6)],
    'anconeus':     [('f', -.02, 24, -29, 11), ('f', .05, 16, -35, 11), ('f', .13, 8, -38, 7)],
    'ulna':         [('f', .05, -2, -37, 11), ('f', .20, -2, -38, 8), ('f', .40, 0, -34, 7), ('f', .60, 2, -29, 7), ('f', .80, 4, -25, 8), ('f', .92, 7, -24, 10)],
    'flex carpi u': [('f', .00, -34, -17, 12), ('f', .14, -31, -26, 19), ('f', .29, -25, -27, 20), ('f', .44, -18, -24, 15), ('f', .60, -12, -21, 10), ('f', .80, -10, -18, 6), ('f', 1.0, -9, -16, 6)],
    'flexors':      [('u', .985, -39, -4, 12), ('f', .10, -37, 2, 20), ('f', .22, -34, 5, 24), ('f', .36, -28, 6, 22), ('f', .50, -20, 6, 17), ('f', .64, -14, 6, 13), ('f', .80, -10, 8, 10), ('f', 1.0, -8, 9, 9)],
    'pronator':     [('u', .97, -34, 5, 12), ('f', .08, -25, 18, 16), ('f', .19, -11, 26, 14), ('f', .30, 4, 28, 9)],
    'radius':       [('f', .58, 4, 16, 12), ('f', .80, 4, 18, 13), ('f', .95, 4, 18, 14)],
}


@nb.njit(cache=True, parallel=True)
def _union(P, A, D, L2, ra, dr, own, n, k):
    """soft union of the muscles: A, D the capsules' starts and vectors, `own` the muscle each belongs to"""
    out = np.empty(len(P))
    for i in nb.prange(len(P)):
        best = np.full(n, 1e9)
        for j in range(len(A)):
            x = P[i, 0] - A[j, 0]; y = P[i, 1] - A[j, 1]; z = P[i, 2] - A[j, 2]
            t = min(max((x * D[j, 0] + y * D[j, 1] + z * D[j, 2]) / L2[j], 0.0), 1.0)
            x -= t * D[j, 0]; y -= t * D[j, 1]; z -= t * D[j, 2]
            d = math.sqrt(x * x + y * y + z * z) - ra[j] - t * dr[j]
            if d < best[own[j]]: best[own[j]] = d
        lo = best.min(); s = 0.0
        for d in best: s += math.exp((lo - d) / k)
        out[i] = lo - k * math.log(s)
    return out


# ─── the skin's texture layout ────────────────────────────────────────
# One square atlas: an unrolled strip for each arm in the upper half, the face in the lower half and beside it
# the base of the neck. uv has v running up, like the rest of the build.
ATLAS = 2048
ARM_T = (0.070, 0.625)                          # the part of the arm the strip covers
FACE = (0.66, 0.22, 0.34, 0.60)                 # the MakeHuman head island: u, distance from the top, width, height
FACE_W, CHEST_X = 1800, 1812
CHEST_Z = (-0.075, 0.115)                       # of the shoulder joints' height


def arm_uv(s, t, turn):
    """turn = angle / 2 pi, cut on the inside of the arm where it faces the ribs"""
    return np.stack([(0.0 if s == 'L' else 0.5) + 0.5 * turn, 1 - 0.5 * (t - ARM_T[0]) / (ARM_T[1] - ARM_T[0])], -1)


def head_uv(uv):
    u, v, w, h = FACE
    return np.stack([((1 - uv[..., 1]) - v) / h * FACE_W / ATLAS, 0.5 - 0.5 * (uv[..., 0] - u) / w], -1)


def on_head(uv):
    return (uv[..., 0] > 0.64) & (uv[..., 1] > 0.12) & (uv[..., 1] < 0.84)


def chest_uv(P, z):
    """round the neck's axis, cut at the back"""
    a = np.arctan2(P[..., 0], 0.02 - P[..., 1]) / (2 * np.pi) + 0.5
    k = (P[..., 2] - z - CHEST_Z[0]) / (CHEST_Z[1] - CHEST_Z[0])
    return np.stack([(CHEST_X + 6 + a * (ATLAS - CHEST_X - 12)) / ATLAS, 0.5 * np.clip(k, 0.02, 0.996)], -1)


class Arm:
    """one arm: its centre line, the frame along it and the skin's radius R[t, angle]"""
    def __init__(self, R, s):
        self.s, sg = s, SG[s]
        S, E, W = R.SH[s], R.EL[s], R.WR[s]; self.L1, self.L2 = np.linalg.norm(E - S), np.linalg.norm(W - E)
        # straight along each bone, rounded over 9 cm on both sides of the elbow
        r = 0.09; u, f = R.ARM[s], R.FORE[s]
        tt = np.linspace(0, self.L1 + self.L2 + 0.02, 700)[:, None]; b = np.clip((tt - self.L1 + r) / (2 * r), 0, 1)
        a = self.L1 - r
        C = np.where(tt < a, S + u * tt, np.where(tt > self.L1 + r, E + f * (tt - self.L1), S + u * a + 2 * r * (u * (b - b * b / 2) + f * (b * b / 2))))
        C = C + (np.array([-sg * 0.006, 0, 0]))[None]                    # the bones lie a little to the outside of the limb
        self.tt, self.C = tt[:, 0], C
        self.X = unit(np.gradient(C, axis=0))
        fwd = np.array([0, -1.0, 0]); self.A = unit(fwd - self.X * (self.X @ fwd)[:, None])
        self.O = np.cross(self.A, self.X); self.O *= np.sign(self.O[:, :1] * sg)
        self.ts = np.linspace(T0, T1, NT); self.th = np.arange(NA) / NA * 2 * np.pi

    def frame(self, t):
        g = lambda M: np.stack([np.interp(t, self.tt, M[:, k]) for k in range(3)], -1)
        return g(self.C), g(self.X), g(self.O), g(self.A)

    def locate(self, P):
        """(t, angle, radius) of points; angle 0 = outside of the arm, 90 = front"""
        t = np.clip((P - self.C[0]) @ unit(self.C[-1] - self.C[0]), 0, self.tt[-1])
        for _ in range(12):
            c, x, o, a = self.frame(t); t = np.clip(t + np.einsum('ij,ij->i', P - c, x), 0, self.tt[-1])
        c, x, o, a = self.frame(t); d = P - c; p, q = np.einsum('ij,ij->i', d, o), np.einsum('ij,ij->i', d, a)
        return t, np.arctan2(q, p) % (2 * np.pi), np.hypot(p, q)

    def dirs(self):
        c, x, o, a = self.frame(self.ts)
        return c, np.cos(self.th)[None, :, None] * o[:, None] + np.sin(self.th)[None, :, None] * a[:, None]

    def at(self, t, th, F=None):
        """bilinear lookup of the radius (or another map on the same grid)"""
        F = self.R if F is None else F
        i = np.clip((t - T0) / (T1 - T0) * (NT - 1), 0, NT - 1.001); j = (th / (2 * np.pi) * NA) % NA
        i0, j0 = i.astype(int), j.astype(int) % NA; u, v = i - i0, j - np.floor(j); j1 = (j0 + 1) % NA
        return (F[i0, j0] * (1 - v) + F[i0, j1] * v) * (1 - u) + (F[i0 + 1, j0] * (1 - v) + F[i0 + 1, j1] * v) * u

    def strip(self, ts, q):
        """the skin as a grid: rings at ts, points at the turns q (0..1, see arm_uv). Returns positions, uv and angles"""
        th = 2 * np.pi * ((q if self.s == 'L' else 1 - q) + 0.5) % (2 * np.pi)          # both strips face the same way
        c, x, o, a = self.frame(ts); T, H = np.meshgrid(ts, th, indexing='ij')
        P = c[:, None] + (np.cos(H)[..., None] * o[:, None] + np.sin(H)[..., None] * a[:, None]) * self.at(T.ravel(), H.ravel()).reshape(T.shape)[..., None]
        return P, arm_uv(self.s, T, np.broadcast_to(q, T.shape)), H

    def muscles(self, R):
        s, sg = self.s, SG[self.s]; A, B, ra, rb, own = [], [], [], [], []
        e = np.array([0, -1.0, 0]); fr = {}
        for k, o, x, L in (('u', R.SH[s], R.ARM[s], self.L1), ('f', R.EL[s], R.FORE[s], self.L2)):
            a = unit(e - x * (x @ e)); l = np.cross(a, x); fr[k] = (o, x, l * np.sign(l[0] * sg), a, L)
        for m, pts in enumerate(MUSCLES.values()):
            P = np.array([fr[b][0] + fr[b][1] * q * fr[b][4] + (fr[b][2] * l + fr[b][3] * a) * GIRTH[b] / 1000 for b, q, l, a, _ in pts])
            r = np.array([p[4] * GIRTH[p[0]] for p in pts]) / 1000
            k = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); q = np.linspace(0, k[-1], 4 * len(pts))
            G = PchipInterpolator(k, np.column_stack([P, r]))(q)
            A.append(G[:-1, :3]); B.append(G[1:, :3]); ra.append(G[:-1, 3]); rb.append(G[1:, 3]); own.append(np.full(len(q) - 1, m))
        A, B, ra, rb, own = map(np.concatenate, (A, B, ra, rb, own)); D = B - A
        return A, D, np.maximum((D * D).sum(1), 1e-12), ra, rb - ra, own, len(MUSCLES)

    def blur(self, F, w):
        """gaussian over the skin, w in metres"""
        G = ndimage.gaussian_filter1d(F, w / (self.ts[1] - self.ts[0]), axis=0, mode='nearest')
        return ndimage.gaussian_filter1d(G, w / (float(F.mean()) * 2 * np.pi / NA), axis=1, mode='wrap')

    def sculpt(self, R, raw):
        """radius of the sculpted skin; `raw` (the MakeHuman arm) takes over under the sleeve and at the wrist"""
        M = self.muscles(R); c, d = self.dirs(); r = np.full((NT, NA), 0.105); o = np.repeat(c[:, None], NA, 1)
        for _ in range(60):
            r = np.maximum(r - 0.8 * _union((o + d * r[..., None]).reshape(-1, 3), *M, SOFT).reshape(r.shape), 0.008)
        # skin and the thin layer of fat under it bridge the grooves between the muscles: none is deeper than GROOVE
        r = self.blur(r, 0.0015)
        for w, g in ((0.007, 0.55), (0.014, 1.0), (0.024, 1.7)):
            d = np.maximum(self.blur(r, w) - r, 0); r = r + d - GROOVE * g * np.tanh(d / (GROOVE * g))
        r = self.blur(r, 0.0021)
        t = self.ts[:, None]
        k = ss(0.085, 0.20, t) * (1 - ss(self.L1 + 0.80 * self.L2, self.L1 + 0.93 * self.L2, t))
        return raw * (1 - k) + r * k


def _raw(arm, V, Q):
    """the MakeHuman surface as a radius map"""
    bvh = BVHTree.FromPolygons([Vector(p) for p in V], Q.tolist())
    c, d = arm.dirs(); r = np.empty((NT, NA))
    for i in range(NT):
        for j in range(NA):
            h = bvh.ray_cast(Vector(c[i] + d[i, j] * 0.13), Vector(-d[i, j]), 0.13)
            r[i, j] = 0.13 - h[3] if h[0] is not None else np.nan
    for j in range(NA):                                                   # the armpit, where the arm is part of the torso
        ok = np.isfinite(r[:, j]) & (r[:, j] < 0.105); r[:, j] = np.interp(np.arange(NT), np.where(ok)[0], r[ok, j])
    return r


def sculpt(B):
    R = pg.Rig(B['J']); V, Q, A = pg.catmull(B['verts'], B['faces'], 2, {'arm': B['arm'], 'hand': B['hand']})
    arms = {}; W = B['verts'].copy()
    for s, sg in SG.items():
        m = (A['arm'] > 0.5) & (V[:, 0] * sg > 0); arm = Arm(R, s)
        raw = _raw(arm, V, Q[m[Q].all(1)])
        arm.R = arm.sculpt(R, raw)
        i = np.where((B['arm'] > 0.5) & (B['verts'][:, 0] * sg > 0))[0]
        t, th, r = arm.locate(B['verts'][i]); ok = (t > T0 + 0.01) & (t < T1 - 0.002) & (r < 0.12)
        i, t, th, r = i[ok], t[ok], th[ok], r[ok]
        c, x, o, a = arm.frame(t)
        k = arm.at(t, th) / arm.at(t, th, raw)
        W[i] = B['verts'][i] + (o * np.cos(th)[:, None] + a * np.sin(th)[:, None]) * (r * (k - 1))[:, None]
        arms[s] = arm
    return W, arms
