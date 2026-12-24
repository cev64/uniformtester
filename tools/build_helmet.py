"""
Builds the Riddell SpeedFlex helmet (public/models/helmet.glb + helmet.json).

Everything is sized around the player's head (tools/build_player.py): the
origin is the centre of the head at eye level, x to the player's left, -y
forward, z up, metres. The web app parks the helmet there (src/three/player.js).

Where the shape comes from
  The form was measured from six studio photos of real SpeedFlex helmets
  (front, 3/4 and side): the cameras were solved from ~35 landmarks seen in
  several photos, the shell's form was fitted to the silhouettes, and the vents,
  creases, clips and facemask bars were traced in the photos and projected back
  into 3D. The numbers below are the result (about 1-2 mm accurate).

How it is built (numpy / scipy; Blender only for its 2D Delaunay)
  * base(): one smooth closed-form surface (no cage, no facets).
  * disp(): the sculpted features (vent scoops, crown band, rear ledge, clip
    pocket) as a smooth displacement of that surface.
  * Openings are smooth closed outlines. The surface is triangulated between
    them in a conformal chart of the sphere, so every edge follows its outline
    exactly, then each edge is rolled over with a real radius and walled in.
  * Normals are the derivative of the finished surface, never averaged from
    triangles, so reflections stay clean whatever the triangulation is.
  * All loose parts (pads, bumpers, clips, straps, buckles) are patches on, or
    sweeps along, the same surface.

Occlusion (COLOR_0) is ray cast for every vertex among all these parts and a stand-in for the head.

UVs on the shell: an equidistant chart centred on the crown (see chart_uv). The
painter in src/three/helmet.js draws stripes and patterns in it; the chart's
constants and the centre-line radius go along in the GLB's scene extras.

Materials: shell, liner, pad, jawpad, mask, clip, clippad, button, screw,
hardware (black plastic), ratchet, bumper, backplate, cup, cuppad, strap.
Facemasks are one mesh per style: M2BD_Mask, M2EG_Mask, M3BD_Mask.

Run:  python3 tools/build_helmet.py --out /tmp/uniformlab-model [--head head.npz]
  --head: optional {v, i} arrays of the head mesh in helmet coordinates; the
  pads and the chin cup were fitted to it once and the result is baked in below.
"""
import argparse, json, math, os, struct, sys, time
import numpy as np
from scipy.spatial import cKDTree
from scipy.special import sph_harm_y
import bpy  # noqa: F401  (provides mathutils)
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--draft', action='store_true', help='coarse mesh, for quick looks')
args = ap.parse_args()
os.makedirs(args.out, exist_ok=True)
_T0 = time.time()
A = np.array
RNG = np.random.default_rng(5)
K = 2.4 if args.draft else 1.55     # mesh size factor (1 = 150k triangles)


def tick(msg):
    print(f'[{time.time() - _T0:6.1f}s] {msg}', flush=True)


def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def S5(a, b, x):
    """C2 smoothstep"""
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * t * (t * (6 * t - 15) + 10)


# ─── base surface: radius from CEN along a direction ───────────────────
# Upper part: a superellipsoid plus low-order spherical harmonics fitted to the
# photo silhouettes. Below the ears it blends into flat-sided jaw extensions.
CEN = A([0.0, 0.0189, 0.00175])
FIT = json.loads(r'''{"S": 0.83, "prior": [0.14971, 0.20024, 0.17011, 0.167, 0.17467, 1.9528, 1.91687, -0.01641, -0.12886], "c": [0.000724, 0.005048, 0.002323, 0.006728, -0.002354, -0.004051, 0.002813, -0.00088, -0.002685, -0.010956, 0.000179, -0.000811, 0.001265, -0.001788, -0.00272], "low": [0.118, 0.16916, 0.13, 0.2259, 3.2, 2.0, 0.0, 2.0], "modes": [[0, 0], [1, -1], [1, 1], [2, -2], [2, 0], [2, 2], [3, -3], [3, -1], [3, 1], [3, 3], [4, -4], [4, -2], [4, 0], [4, 2], [4, 4]]}''')
_PR, _SH, _LOW, _MODES = A(FIT['prior']), A(FIT['c']), A(FIT['low']), FIT['modes']


def _s3(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def base_r(o):
    x, y, z = o.T
    ax, ayf, ayb, azt, azb, ex, ez, tap, slope = _PR
    ay = ayf + (ayb - ayf) * S5(-.75, .75, y)
    az = azb + (azt - azb) * S5(-.75, .75, z)
    a = ax * (1 - tap * _s3(0, -1, z)) * (1 - slope * _s3(0, -1, y))
    rxy = (np.abs(x / a) ** ex + np.abs(y / ay) ** ex) ** (1 / ex)
    hi = (rxy ** ez + np.abs(z / az) ** ez) ** (-1 / ez)
    th, ph = np.arccos(np.clip(x, -1, 1)), np.arctan2(z, y)
    for (l, m), c in zip(_MODES, _SH):
        Y = sph_harm_y(l, abs(m), th, ph)
        hi = hi + c * (Y.real if m >= 0 else Y.imag) * (1.414 if m else 1)
    hi = hi * FIT['S']
    ax, ayf, ayb, az, ef, ez, tf, eb = _LOW
    ay = ayf + (ayb - ayf) * S5(-.8, .8, y)
    e = ef + (eb - ef) * S5(-.7, .7, y)
    rxy = (np.abs(x / ax) ** e + np.abs(y / ay) ** e) ** (1 / e)
    lo = (rxy ** ez + np.abs(z / az) ** ez) ** (-1 / ez)
    w = S5(.08, -.62, z)
    return hi * (1 - w) + lo * w


def base(o):
    return CEN + o * base_r(o)[:, None]


def dirs(p):
    return unit(np.atleast_2d(np.asarray(p, float)) - CEN)


# ─── charts of the direction sphere ────────────────────────────────────
# centred on the crown, tilted back so brow and nape are about equally far
TILT = math.radians(20)
C0 = A([0, math.sin(TILT), math.cos(TILT)])        # chart centre
CF = A([0, -math.cos(TILT), math.sin(TILT)])       # chart "up": toward the brow
CX = A([1.0, 0, 0])
THMAX = math.radians(140)


def stereo(o):
    """conformal chart for meshing"""
    k = 2 / (1 + o @ C0)
    return np.stack([o @ CX * k, o @ CF * k], 1)


def unstereo(q):
    s = (q ** 2).sum(1) / 4
    c = (1 - s) / (1 + s)
    k = (1 + c) / 2
    return q[:, :1] * k[:, None] * CX + q[:, 1:] * k[:, None] * CF + c[:, None] * C0


def chart_uv(o):
    """equidistant chart for painting: distance from (.5, .5) = angle from the
    crown axis; +v = back in glTF's v-down convention, u = player's left"""
    th = np.arccos(np.clip(o @ C0, -1, 1))
    a, b = o @ CX, o @ CF
    n = np.maximum(np.hypot(a, b), 1e-12)
    r = th / THMAX * .5
    return np.stack([.5 + r * a / n, .5 - r * b / n], 1)


# ─── curves ────────────────────────────────────────────────────────────
def poly_len(P):
    return np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]


def resample(P, step=None, n=None, closed=False):
    P = np.asarray(P, float)
    if closed:
        P = np.vstack([P, P[:1]])
    L = poly_len(P)
    n = n or max(2 if not closed else 8, int(round(L[-1] / step)) + (0 if closed else 1))
    s = np.linspace(0, L[-1], n, endpoint=not closed)
    return np.stack([np.interp(s, L, P[:, k]) for k in range(P.shape[1])], 1)


def spline(P, step=.001, closed=False):
    """centripetal Catmull-Rom through the points, evenly resampled"""
    P = np.asarray(P, float)
    E = np.vstack([P[-1:], P, P[:2]]) if closed else np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(len(E) - 3):
        p0, p1, p2, p3 = E[i:i + 4]
        t0 = 0.0
        t1 = t0 + max(np.linalg.norm(p1 - p0), 1e-9) ** .5
        t2 = t1 + max(np.linalg.norm(p2 - p1), 1e-9) ** .5
        t3 = t2 + max(np.linalg.norm(p3 - p2), 1e-9) ** .5
        t = np.linspace(t1, t2, 24, endpoint=False)[:, None]
        a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
        a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
        a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
        b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
        b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
        out.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    Q = np.vstack(out if closed else out + [P[-1:]])
    return resample(Q, step, closed=closed)


def round_corners(P, R, closed=True, step=.0004):
    """polygon with every corner replaced by a tangent arc-like blend that
    starts R[i] from the corner (works in 3D)"""
    P = np.asarray(P, float)
    n = len(P)
    R = np.broadcast_to(np.asarray(R, float), (n,))
    out = []
    for i in range(n):
        if not closed and i in (0, n - 1):
            out.append(P[i:i + 1])
            continue
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        la, lc = np.linalg.norm(a - b), np.linalg.norm(c - b)
        t = min(R[i], la * .48, lc * .48)
        p0, p1 = b + (a - b) / la * t, b + (c - b) / lc * t
        s = np.linspace(0, 1, 13)[:, None]
        # a cubic close to a circular arc for ordinary corner angles
        h = .62
        q0, q1 = p0 + (b - p0) * h, p1 + (b - p1) * h
        out.append((1 - s) ** 3 * p0 + 3 * (1 - s) ** 2 * s * q0 + 3 * (1 - s) * s ** 2 * q1 + s ** 3 * p1)
    return resample(np.vstack(out), step, closed=closed)


def on_base(P):
    return base(dirs(P))


def mirror(P):
    return np.asarray(P, float)[::-1] * A([-1, 1, 1])


def both(P):
    """half outline (first and last point near x = 0) → the whole, symmetric loop"""
    P = np.asarray(P, float)
    return np.vstack([P, mirror(P)])


class Polyline:
    """distance queries against a dense polyline"""

    def __init__(self, P, closed=False):
        self.P = np.asarray(P, float)
        self.closed = closed
        self.tree = cKDTree(self.P)
        self.Q = stereo(dirs(self.P))

    def query(self, p, q, reach=np.inf):
        """distance, side (+ = left of the direction of travel, seen from outside), parameter 0..1"""
        n = len(self.P)
        d, i = self.tree.query(p, distance_upper_bound=reach)
        ok = np.isfinite(d)
        D, side, t = np.full(len(p), np.inf), np.ones(len(p)), np.zeros(len(p))
        if not ok.any():
            return D, side, t
        i, p, q = i[ok], p[ok], q[ok]
        best, bt, bs = np.full(len(p), np.inf), np.zeros(len(p)), np.ones(len(p))
        for k in (-1, 0):
            a, b = i + k, i + k + 1
            if self.closed:
                a, b = a % n, b % n
                good = np.ones(len(i), bool)
            else:
                good = (a >= 0) & (b < n)
                a, b = np.clip(a, 0, n - 1), np.clip(b, 0, n - 1)
            pa, ab = self.P[a], self.P[b] - self.P[a]
            u = np.clip(((p - pa) * ab).sum(1) / np.maximum((ab ** 2).sum(1), 1e-18), 0, 1)
            dd = np.where(good, np.linalg.norm(p - pa - ab * u[:, None], axis=1), np.inf)
            qa, qab = self.Q[a], self.Q[b] - self.Q[a]
            cr = qab[:, 0] * (q[:, 1] - qa[:, 1]) - qab[:, 1] * (q[:, 0] - qa[:, 0])
            m = dd < best
            best = np.where(m, dd, best); bt = np.where(m, (a + u) / max(n - 1, 1), bt); bs = np.where(m, np.sign(cr), bs)
        D[ok], side[ok], t[ok] = best, bs, bt
        return D, side, t


# ─── sculpted creases ──────────────────────────────────────────────────
# Each crease is a line on the shell with a high and a low side: the surface
# drops by h within `w` of the line on the low side and climbs back over `fade`.
class Crease:
    def __init__(self, P, low, h, w, fade, ends=(.12, .12)):
        self.line = Polyline(on_base(spline(P, .0008)))
        self.low, self.h, self.w, self.fade, self.ends = low, h, w, fade, ends

    def __call__(self, p, q):
        d, side, t = self.line.query(p, q, self.w + self.fade)
        s = np.where(np.isfinite(d), d * side * self.low, -1)
        e0, e1 = self.ends
        h = self.h * (S5(0, e0, t) if e0 else 1) * (S5(1, 1 - e1, t) if e1 else 1)
        f = 1 - S5(0, self.fade, s - self.w) if self.fade < 1 else 1
        return np.where(s > 0, -h * S5(0, self.w, s) * f, 0)


def mir_crease(P, low, *a, **k):
    return [Crease(P, low, *a, **k), Crease(A(P) * A([-1, 1, 1]), -low, *a, **k)]


# vent outlines (player's left side), traced; the first run of points is the high lip
VENTS = {
    'brow': dict(P=[(.0785, -.0730, .0790), (.0915, -.0620, .0685), (.1035, -.0345, .0655), (.0890, -.0700, .0652), (.0775, -.0775, .0745)],
                 R=[.0016, .004, .0003, .0035, .0022]),
    'crown': dict(P=[(.0608, .0045, .1218), (.0628, .0160, .1195), (.0646, .0270, .1172), (.0662, .0370, .1148), (.0672, .0440, .1130),
                     (.0712, .0375, .1112), (.0688, .0255, .1150), (.0652, .0135, .1185)],
                  R=[.0004, .004, .004, .004, .0012, .002, .005, .005]),
    'rear': dict(P=[(.0702, .0860, .0888), (.0718, .0980, .0765), (.0737, .1100, .0612), (.0752, .1128, .0550), (.0800, .1095, .0515),
                    (.0893, .1005, .0462), (.0888, .0975, .0525), (.0837, .0945, .0648), (.0782, .0903, .0757)],
                 R=[.0006, .006, .004, .003, .003, .0018, .003, .005, .005]),
    'jaw': dict(P=[(.1160, -.0245, -.0465), (.1170, -.0185, -.0418), (.1185, .0020, -.0383), (.1185, .0260, -.0353), (.1155, .0372, -.0437),
                   (.1130, .0030, -.0618), (.1135, -.0030, -.0595)],
                R=[.0018, .004, .006, .0045, .003, .003, .004]),
    'back': dict(P=[(.0790, .1245, -.0122), (.0700, .1335, -.0102), (.0540, .1440, -.0100), (.0530, .1440, -.0172), (.0650, .1360, -.0160)],
                 R=[.0006, .004, .002, .0025, .006]),
}
class Dent:
    """soft hollow along a line: h deep on the line, gone at distance w"""

    def __init__(self, P, h, w):
        self.line, self.h, self.w = Polyline(on_base(spline(P, .001))), h, w

    def __call__(self, p, q):
        d, _, _ = self.line.query(p, q, self.w)
        return np.where(np.isfinite(d), -self.h * (1 - S5(0, self.w, np.minimum(d, self.w))), 0)


class Facet:
    """The bevelled recess a vent sits in: a flat facet that slopes down to the
    opening, wide on one side of the vent's axis and narrow on the other, with a
    crisp but rounded fold at its outer edge."""

    def __init__(self, vent, sx):
        axis, low, self.wl, self.hl, self.wh, self.hh, self.ends = FACETS[vent]
        m, v = A([sx, 1, 1]), VENTS[vent]
        self.line = Polyline(on_base(round_corners(A(v['P']), A(v['R']), step=.0006) * m), closed=True)
        self.axis = Polyline(on_base(spline(axis, .001) * m))
        self.sign = 1
        self.sign = np.sign(self._side(on_base(A([low]) * m))[0][0])

    def _side(self, p):
        d, side, t = self.axis.query(p, stereo(dirs(p)))
        return d * side * self.sign, t

    def width(self, p):
        s, t = self._side(p)
        g = S5(-.0055, .0055, s)
        a, b, c, d = self.ends            # the recess fades in and out along the axis
        k = S5(a, b, t) * S5(d, c, t)
        return self.wh + (self.wl - self.wh) * g, (self.hh + (self.hl - self.hh) * g) * k

    def __call__(self, p, q):
        out = np.zeros(len(p))
        d, _, _ = self.line.query(p, q, self.wl * 1.3)
        k = np.isfinite(d)
        if k.any():
            w, h = self.width(p[k])
            x = 1 - np.where(inside(q[k], [self.line.Q]), 0, d[k]) / w
            e = .16                       # half width of the rounded fold
            out[k] = -h * np.where(x > e, x, np.where(x < -e, 0, (np.clip(x, -e, e) + e) ** 2 / (4 * e)))
        return out

    def rows(self, step):
        P = self.line.P
        s = unit(np.cross(np.roll(P, -1, 0) - np.roll(P, 1, 0), dirs(P)))
        if inside(stereo(dirs(P + s * .0004)), [self.line.Q]).mean() > .5:
            s = -s
        for f in (.5, .84, 1, 1.16):
            X = P + s * .002
            for _ in range(6):
                X = P + s * (self.width(X)[0] * f)[:, None]
            X = on_base(X)
            d, _, _ = self.line.query(X, stereo(dirs(X)))
            X = X[(d > self.width(X)[0] * f * .93) & (d > .0016)]
            yield on_base(resample(X, step))


# vent: axis (through the opening and on past both ends), a point on the wide side,
# width and depth there, width and depth on the other side
FACETS = {
    'brow': ([(.0640, -.0960, .0830), (.0780, -.0752, .0768), (.0903, -.0660, .0668), (.1035, -.0345, .0655), (.1085, -.0120, .0640), (.1110, .0120, .0620)],
             (.1000, -.0600, .0560), .0088, .0034, .0042, .0009, (.02, .17, .50, .78)),
    'crown': ([(.0570, -.0150, .1255), (.0612, .0055, .1212), (.0640, .0150, .1187), (.0667, .0262, .1161), (.0690, .0380, .1128), (.0705, .0600, .1030)],
              (.0780, .0200, .1050), .0060, .0020, .0036, .0007, (.04, .28, .60, .86)),
    'rear': ([(.0660, .0690, .1040), (.0708, .0868, .0880), (.0750, .0942, .0762), (.0787, .1022, .0632), (.0815, .1065, .0535), (.0840, .1150, .0330)],
             (.0600, .1130, .0700), .0080, .0028, .0040, .0008, (.10, .42, .62, .92)),
    'back': ([(.0950, .1050, -.0135), (.0790, .1245, -.0124), (.0675, .1345, -.0131), (.0540, .1440, -.0136), (.0380, .1520, -.0138)],
             (.0650, .1330, -.0300), .0050, .0018, .0032, .0006, (.08, .34, .60, .92)),
}


def mir_dent(P, *a):
    return [Dent(P, *a), Dent(A(P) * A([-1, 1, 1]), *a)]


_LEDGE = [(.1165, .0450, -.0260), (.1120, .0700, -.0180), (.1000, .0980, -.0100), (.0820, .1230, -.0040), (.0650, .1390, .0005), (.0300, .1570, .0050)]
CREASES = [
    *[Facet(k, sx) for k in FACETS for sx in (1, -1)],
    # raised crown band from behind the Flex panel to the rear ledge
    *mir_crease([(.0430, -.0560, .1180), (.0470, -.0300, .1270), (.0500, -.0050, .1290), (.0515, .0200, .1260), (.0530, .0450, .1190), (.0550, .0700, .1070),
                 (.0565, .0920, .0900), (.0575, .1090, .0720), (.0575, .1240, .0500), (.0565, .1340, .0280), (.0550, .1410, .0100)],
                -1, .0027, .0075, .055, ends=(.25, .10)),
    # ledge across the back, dipping toward the ears
    Crease(np.vstack([A(_LEDGE), [(0, .1605, .0060)], A(_LEDGE[::-1]) * A([-1, 1, 1])]), 1, .0040, .0055, .060, ends=(.20, .20)),
    # the recessed pocket the facemask frame and its clips sit in
    *mir_crease([(.0790, -.1050, .0330), (.0950, -.0840, .0325), (.1075, -.0610, .0320), (.1165, -.0310, .0308), (.1185, -.0240, .0265), (.1212, -.0185, .0150), (.1215, -.0155, .0030),
                 (.1210, -.0175, -.0095), (.1170, -.0400, -.0195), (.1125, -.0570, -.0310), (.1095, -.0620, -.0450), (.1080, -.0640, -.0600), (.1050, -.0620, -.0800), (.1000, -.0560, -.1050), (.0960, -.0520, -.1250)],
                1, .0030, .0046, .080, ends=(.10, 0)),
]
# a hollow under the jaw vent
CREASES += mir_dent([(.1140, -.0140, -.0560), (.1130, .0030, -.0640), (.1150, .0250, -.0540)], .0012, .024)


def disp(p, q):
    d = np.zeros(len(p))
    for c in CREASES:
        d = d + c(p, q)
    return d


def surface(q, extra=None):
    """finished shell point for chart positions q"""
    o = unstereo(q)
    b = base(o)
    d = disp(b, q)
    if extra is not None:
        d = d + extra(b, q)
    return b + o * d[:, None]


def normals(q, f=surface, h=.0012):
    """outward normals from central differences in the (conformal) chart"""
    ex, ey = A([h, 0]), A([0, h])
    du, dv = f(q + ex) - f(q - ex), f(q + ey) - f(q - ey)
    n = unit(np.cross(du, dv))
    return n * np.sign((n * unstereo(q)).sum(1))[:, None]


# ─── meshing ───────────────────────────────────────────────────────────
def inside(q, loops):
    """even-odd point-in-polygon against closed chart loops"""
    r = np.zeros(len(q), bool)
    for L in loops:
        x0, y0 = L[:, 0], L[:, 1]
        x1, y1 = np.roll(x0, -1), np.roll(y0, -1)
        for s in range(0, len(q), 4000):
            px, py = q[s:s + 4000, 0][:, None], q[s:s + 4000, 1][:, None]
            c = ((y0 > py) != (y1 > py)) & (px < (x1 - x0) * (py - y0) / np.where(y1 == y0, 1e-18, y1 - y0) + x0)
            r[s:s + 4000] ^= (c.sum(1) & 1).astype(bool)
    return r


def triangulate(loops, lines=(), rings=(), hmax=.0045, grow=.28, hmin=.0011, f=surface):
    """triangles between closed chart loops (even-odd), with the open chart lines
    and closed chart rings kept as edges; element size grows away from them"""
    hmax *= K
    feats = np.vstack([f(np.vstack(x)) for x in (loops, lines, rings) if len(x)])
    tree = cKDTree(feats)
    fixed = np.vstack(list(loops) + list(lines) + list(rings))
    # local size at a feature point = spacing of its own polyline
    sp = []
    for L, cl in [(l, True) for l in loops] + [(l, False) for l in lines] + [(l, True) for l in rings]:
        P = f(L)
        e = np.linalg.norm(np.roll(P, -1, 0) - P, axis=1)
        if not cl:
            e[-1] = e[-2]
        sp.append(e)
    sp = np.maximum(np.concatenate(sp), hmin)

    def size(P):
        d, i = tree.query(P, k=6)
        return np.minimum((sp[i] + grow * d).min(1), hmax)

    lo, hi = np.vstack(loops).min(0), np.vstack(loops).max(0)
    # dart throwing with a hash grid
    area = (hi - lo).prod()
    pts, cell, grid = [], hmin * .8, {}
    P_all, Q_all, H_all = [], [], []
    for rnd in range(14):
        q = lo + RNG.random((60000 if rnd < 9 else 90000, 2)) * (hi - lo)
        # even density on the surface rather than in the chart
        w = 1 / (1 + (q ** 2).sum(1) / 4) ** 2
        q = q[RNG.random(len(q)) < w / w.max()]
        q = q[inside(q, loops)]
        P = f(q)
        H = size(P)
        d, _ = tree.query(P)
        k = d > H * .8
        q, P, H = q[k], P[k], H[k]
        if P_all:
            T = cKDTree(np.vstack(P_all))
            d, i = T.query(P)
            k = d > H * .82
            q, P, H = q[k], P[k], H[k]
        # thin the batch itself: visit in random order, drop close neighbours
        T = cKDTree(P)
        keep = np.ones(len(P), bool)
        nb = T.query_ball_point(P, H * .82)
        for i, js in enumerate(nb):
            if keep[i]:
                for j in js:
                    if j != i:
                        keep[j] = False
        q, P, H = q[keep], P[keep], H[keep]
        Q_all.append(q); P_all.append(P)
        if len(q) < 40:
            break
    free = np.vstack(Q_all)

    def cdt(free):
        V = np.vstack([fixed, free])
        E, o = [], 0
        for L in loops:
            n = len(L); E += [(o + i, o + (i + 1) % n) for i in range(n)]; o += n
        for L in lines:
            n = len(L); E += [(o + i, o + i + 1) for i in range(n - 1)]; o += n
        for L in rings:
            n = len(L); E += [(o + i, o + (i + 1) % n) for i in range(n)]; o += n
        v, _, faces, orig, _, _ = delaunay_2d_cdt([Vector(x) for x in V], E, [], 0, 1e-9)
        v = A([tuple(x) for x in v]); F = A([tuple(x) for x in faces])
        idx = A([o_[0] if o_ else -1 for o_ in orig])
        return v, F, idx

    for it in range(3):            # a few relaxation passes for even triangles
        v, F, idx = cdt(free)
        F = F[inside(v[F].mean(1), loops)]
        W = np.zeros(len(v)); Sx = np.zeros((len(v), 2))
        for a, b in ((0, 1), (1, 2), (2, 0)):
            for s, t in ((a, b), (b, a)):
                np.add.at(Sx, F[:, s], v[F[:, t]]); np.add.at(W, F[:, s], 1)
        nf = len(fixed)
        mv = (idx >= nf) & (W > 0)
        new = free.copy()
        new[idx[mv] - nf] = v[mv] * .4 + (Sx[mv] / W[mv][:, None]) * .6
        free = new[inside(new, loops)]
    v, F, idx = cdt(free)
    F = F[inside(v[F].mean(1), loops)]
    # orient outward (counter-clockwise in the chart, which is seen from outside)
    a, b, c = v[F[:, 0]], v[F[:, 1]], v[F[:, 2]]
    cw = np.cross(np.c_[b - a, np.zeros(len(a))], np.c_[c - a, np.zeros(len(a))])[:, 2] < 0
    F[cw] = F[cw][:, ::-1]
    F = F if HAND > 0 else F[:, ::-1]
    used = np.unique(F)
    m = np.full(len(v), -1); m[used] = np.arange(len(used))
    # index of every loop vertex in the result
    back = {int(i): int(m[k]) for k, i in enumerate(idx) if i >= 0 and m[k] >= 0}
    lid, o = [], 0
    for L in loops:
        lid.append(A([back.get(o + i, -1) for i in range(len(L))])); o += len(L)
    return v[used], m[F], lid


# is the chart (x: CX, y: CF) right-handed seen from outside?
HAND = np.sign(np.cross(CX, CF) @ C0)

MESH = {}            # name → material → list of (V, N, UV, F)


def add(name, mat, V, N, F, UV=None):
    V, N, F = np.asarray(V, float), np.asarray(N, float), np.asarray(F, int)
    if UV is None:
        UV = np.zeros((len(V), 2))
    MESH.setdefault((name, mat), []).append((V, N, np.asarray(UV, float), F))


def add_both(name, mat, V, N, F, UV=None):
    add(name, mat, V, N, F, UV)
    m = A([-1, 1, 1])
    add(name, mat, np.asarray(V) * m, np.asarray(N) * m, np.asarray(F)[:, ::-1], UV)


def grid_faces(n, m, wrap_n=False, wrap_m=False):
    F = []
    for i in range(n if wrap_n else n - 1):
        for j in range(m if wrap_m else m - 1):
            a, b = i * m + j, ((i + 1) % n) * m + j
            c, d = ((i + 1) % n) * m + (j + 1) % m, i * m + (j + 1) % m
            F += [(a, b, c), (a, c, d)]
    return A(F)


def fix_winding(V, N, F):
    """make triangle winding agree with the vertex normals"""
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    bad = (fn * N[F].sum(1)).sum(1) < 0
    F = F.copy(); F[bad] = F[bad][:, ::-1]
    return F


def chart_offset(q, r, f=surface):
    """move a closed chart loop outward (away from its interior) by r metres"""
    P = f(q)
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    n = unstereo(q)
    s = unit(np.cross(T, n))
    c = q.mean(0)
    # orientation: a small step along s must leave the polygon
    area = .5 * np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])
    s = s * (1 if area * HAND > 0 else -1)
    out = stereo(dirs(P + s * r))
    return out


def edge_ring(q, P, N, holeside, r, wall, bev=3):
    """Roll the boundary over with radius r and run a wall inwards. holeside:
    unit in-surface vectors pointing into the opening. Returns strips (V, N, F)
    whose first row coincides with the boundary."""
    rows, nrm = [], []
    for b in np.linspace(0, math.pi / 2, bev):
        rows.append(P + holeside * (r * math.sin(b)) - N * (r * (1 - math.cos(b))))
        nrm.append(N * math.cos(b) + holeside * math.sin(b))
    for d in [wall]:
        rows.append(P + holeside * r - N * d)
        nrm.append(holeside)
    n = len(P); m = len(rows)
    V = np.stack(rows, 1).reshape(-1, 3); Nn = np.stack(nrm, 1).reshape(-1, 3)
    F = grid_faces(n, m, wrap_n=True)
    return V, Nn, fix_winding(V, Nn, F), n, m


def into_hole(q, P, N, sign):
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    s = unit(np.cross(T, N))
    area = .5 * np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1])
    s = s * (1 if area * HAND > 0 else -1)      # points out of the polygon
    s = s * sign
    return unit(s - N * (s * N).sum(1, keepdims=True))


# ─── the shell ─────────────────────────────────────────────────────────
WALL = .0044
EDGE_R = .0013

# Flex panel: centre line of the gap (left half), from the hook at the crown
# round the panel to the middle of its lower edge
GAP = [(.0265, -.0250, .1345), (.0315, -.0245, .1335), (.0370, -.0275, .1310), (.0490, -.0445, .1200), (.0528, -.0560, .1125), (.0500, -.0670, .1065), (.0408, -.0960, .0880), (.0330, -.1010, .0852), (.0150, -.1068, .0838), (.0, -.1082, .0834)]
GAP_R = [0, .0035, .004, .010, .0085, .008, .013, .010, .008, .008]
_g = round_corners(np.vstack([A(GAP), mirror(GAP)[1:]]), A(GAP_R + GAP_R[-2::-1]), closed=False, step=.0005)
_g = on_base(resample(_g, .0006))


def gap_outline():
    """closed outline of the slot around its centre line: 2.8 mm at the sides,
    5 mm along the bottom, rounded ends"""
    q = stereo(dirs(_g))
    P = _g
    T = np.gradient(P, axis=0)
    s = unit(np.cross(T, dirs(P)))
    L = poly_len(P); t = L / L[-1]
    hw = .00135 + .0012 * S5(.33, .43, t) * S5(.67, .57, t)
    a, b = P + s * hw[:, None], P - s * hw[:, None]
    def cap(i, d):
        c, e = P[i], unit(T[i]) * d
        k = np.linspace(0, math.pi, 9)[1:-1]
        return c, e, k
    c, e, k = cap(-1, 1)
    end = c + np.outer(np.cos(k), a[-1] - c) + np.outer(np.sin(k), e * hw[-1])
    c, e, k = cap(0, -1)
    beg = c + np.outer(np.cos(k), b[0] - c) + np.outer(np.sin(k), e * hw[0])
    return np.vstack([a, end, b[::-1], beg])


# Shell edge, left half, from the middle of the brow round the face opening and
# jaw to the middle of the nape
FACE = [(0, -.1400, .0335), (.0300, -.1340, .0335), (.0500, -.1230, .0325), (.0770, -.1060, .0268), (.0985, -.0830, .0188), (.1030, -.0775, .0140), (.1060, -.0735, .0020), (.1095, -.0660, -.0165),
        (.1095, -.0665, -.0250), (.1060, -.0770, -.0400), (.0990, -.0920, -.0560), (.0905, -.1050, -.0690), (.0872, -.1085, -.0775), (.0872, -.1050, -.0880), (.0868, -.0900, -.1100), (.0900, -.0790, -.1155),
        (.0955, -.0585, -.1175), (.0980, -.0440, -.1160), (.1010, -.0300, -.1110), (.1025, -.0100, -.1110), (.1030, .0080, -.1090), (.1050, .0380, -.0985), (.1015, .0620, -.0990), (.0900, .0860, -.1015),
        (.0600, .1140, -.1030), (.0300, .1260, -.1035), (0, .1300, -.1035)]
FACE_R = [0, .012, .012, .012, .010, .006, .012, .010, .010, .014, .014, .010, .008, .010, .012, .012, .014, .014, .012, .014, .014, .012, .014, .02, .02, .02, 0]


def closed_half(P, R, step):
    P = A(P); R = A(R, float)
    Q = np.vstack([P, mirror(P)[1:-1]]); RR = np.r_[R, R[::-1][1:-1]]
    Q = np.roll(Q, 0, 0)
    return on_base(round_corners(Q, np.maximum(RR, .004), closed=True, step=step))


def build_shell():
    loops, kinds = [], []
    outer = stereo(dirs(closed_half(FACE, FACE_R, .0018 * K)))
    outer = chart_offset(outer, -.0016)
    loops.append(outer); kinds.append(('edge', .0016, -1))
    g = stereo(dirs(on_base(resample(gap_outline(), .0012 * K, closed=True))))
    loops.append(chart_offset(g, .0014)); kinds.append(('gap', .0014, -1))
    for name, v in VENTS.items():
        P = on_base(round_corners(A(v['P']), A(v['R']), step=.0009 * K))
        for sx in (1, -1):
            q = stereo(dirs(P * A([sx, 1, 1])))
            loops.append(chart_offset(q, EDGE_R)); kinds.append(('vent', EDGE_R, -1))
    # crease rows: vertices along the crest, mid slope and foot of every crease
    lines, rows = [], []
    for c in CREASES:
        if isinstance(c, Dent):
            continue
        if isinstance(c, Facet):
            rows += [(L, c) for L in c.rows(.0015 * K)]
            continue
        st = float(np.clip(c.w * .5, .0010, .0028)) * K
        P = c.line.P
        T = np.gradient(P, axis=0)
        s = unit(np.cross(T, dirs(P)))
        want = c.low
        qq, pp = stereo(dirs(P + s * .001)), P + s * .001
        _, sd, _ = c.line.query(on_base(pp), qq)
        s = s * (np.median(sd) * c.low)
        for off in (0, .5, 1) if c.w < .004 else (0, .25, .5, .75, 1):
            rows.append((on_base(resample(P + s * (c.w * off), st)), c))
    for L, c in rows:
            q = stereo(dirs(L))
            # keep only the parts well inside the shell and clear of the openings
            ok = inside(q, [loops[0]])
            for l, (kind, r, _) in zip(loops[1:], kinds[1:]):
                ok &= ~inside(q, [l])
            for l in loops:
                d, _ = cKDTree(surface(l)).query(surface(q))
                ok &= d > .0009
            run = []
            for i in range(len(q)):
                if ok[i]:
                    run.append(q[i])
                if (not ok[i] or i == len(q) - 1) and run:
                    if len(run) > 3:
                        lines.append(A(run))
                    run = []
    # rows of different creases that nearly touch would force slivers: thin them
    kept, tree = [], None
    for L in sorted(lines, key=len, reverse=True):
        P = surface(L)
        if tree is not None:
            d, _ = tree.query(P)
            m = d > .0011
            segs, run = [], []
            for i in range(len(L)):
                if m[i]:
                    run.append(L[i])
                if (not m[i] or i == len(L) - 1) and run:
                    if len(run) > 3:
                        segs.append(A(run))
                    run = []
        else:
            segs = [L]
        for s_ in segs:
            kept.append(s_)
        if kept:
            tree = cKDTree(np.vstack([surface(x) for x in kept]))
    tick(f'shell outlines: {sum(map(len, loops))} loop, {sum(map(len, kept))} crease vertices')
    q, F, lid = triangulate(loops, kept)
    P, N = surface(q), normals(q)
    UV = chart_uv(unstereo(q))
    add('Shell', 'shell', P, N, fix_winding(P, N, F), UV)
    tick(f'shell: {len(q)} vertices, {len(F)} triangles')
    for (kind, r, _), L in zip(kinds, loops):
        P, N = surface(L), normals(L)
        sign = 1 if kind == 'edge' else -1
        t = into_hole(L, P, N, sign)
        V, Nn, Fr, n, m = edge_ring(L, P, N, t, r, WALL)
        uv = np.repeat(chart_uv(unstereo(L)), m, axis=0)
        add('ShellEdge', 'shell', V, Nn, Fr, uv)
        # dark return behind the painted wall, down to the liner
        a = V.reshape(n, m, 3)[:, -1]
        depth = .010
        W = np.stack([a, a - N * (depth - WALL)], 1).reshape(-1, 3)
        Wn = np.repeat(t, 2, axis=0)
        add('Liner', 'liner', W, Wn, fix_winding(W, Wn, grid_faces(n, 2, wrap_n=True)))
    return loops


# ─── generic parts on the surface ──────────────────────────────────────
def patch(outline, height, mat, name, r=.0011, spacing=.004, uv=None, h_fd=.0009, skirt=.0006, both_sides=False, step=.0016, seat=None, rings=()):
    """a part sitting on the shell: `outline` is a closed 3D loop, `height(p, d)`
    the thickness above the shell for a point p at distance d from the rim. The
    rim is rounded with radius r and walled down to the shell (skirt = how far
    below its surface the wall ends). seat: None follows the sculpted shell, a
    number is a constant offset from the smooth base surface under it."""
    ground = surface if seat is None else (lambda q: base(unstereo(q)) + unstereo(q) * seat)
    q0 = stereo(dirs(resample(on_base(outline), step * K, closed=True)))
    qi = chart_offset(q0, -r)
    line = Polyline(base(unstereo(qi)), closed=True)

    def f(q):
        o = unstereo(q)
        b = base(o)
        d, _, _ = line.query(b, q)
        return ground(q) + o * height(b, np.where(inside(q, [qi]), d, 0))[:, None]

    q, F, lid = triangulate([qi], hmax=spacing, hmin=step * .8 * K, grow=.4, f=f, rings=rings)
    P = f(q)
    N = normals(q, f, h=h_fd)
    go = add_both if both_sides else add
    go(name, mat, P, N, fix_winding(P, N, F), uv(P) if uv else None)
    P, o = f(qi), unstereo(qi)
    # normals on the rim itself: take them a little inside, where f is smooth
    N = normals(chart_offset(qi, -.0012), f, h=h_fd)
    t = into_hole(qi, P, N, 1)
    depth = np.maximum(((P - ground(qi)) * o).sum(1).max() + skirt, r * 1.2)
    V, Nn, Fr, n, m = edge_ring(qi, P, N, t, r, depth)
    # the wall follows the shell's own normal down
    go(name, mat, V, Nn, Fr, uv(V) if uv else None)


def crown(T, w, k=.7):
    """thickness k*T at the rim, swelling to T at distance w inside it"""
    return lambda p, d: T * (k + (1 - k) * (1 - (1 - np.minimum(d / w, 1)) ** 2))


def frame_at(p, n, along):
    n = unit(n); x = unit(along - n * (along @ n)); y = np.cross(n, x)
    return x, y, n


def lathe(name, mat, prof, at, n, seg=16, both_sides=True):
    """profile [(r, h), ...] (outer edge at the foot → centre) turned about n at `at`; creases where points repeat"""
    x, y, z = frame_at(at, n, A([.3, .5, 1.0]))
    V, N, F = [], [], []
    prof = A(prof, float)
    for (r0, h0), (r1, h1) in zip(prof[:-1], prof[1:]):
        e = A([r1 - r0, h1 - h0]); L = np.hypot(*e)
        if L < 1e-9:
            continue
        nr, nh = e[1] / L, -e[0] / L
        o = len(V)
        for k in range(seg):
            a = 2 * math.pi * k / seg
            c = x * math.cos(a) + y * math.sin(a)
            V += [at + c * r0 + z * h0, at + c * r1 + z * h1]
            N += [c * nr + z * nh] * 2
        for k in range(seg):
            a, b = o + 2 * k, o + 2 * ((k + 1) % seg)
            F += [(a, b, b + 1), (a, b + 1, a + 1)]
    V, N, F = A(V), A(N), A(F)
    (add_both if both_sides else add)(name, mat, V, N, fix_winding(V, N, F))


def box(name, mat, c, x, y, z, size, both_sides=True):
    x, y, z = unit(x), unit(y), unit(z)
    V, N, F = [], [], []
    for ax, s in [(0, 1), (0, -1), (1, 1), (1, -1), (2, 1), (2, -1)]:
        e = [x * size[0] / 2, y * size[1] / 2, z * size[2] / 2]
        n = [x, y, z][ax] * s
        u, w = e[(ax + 1) % 3], e[(ax + 2) % 3]
        o = len(V)
        V += [c + e[ax] * s + u * i + w * j for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        N += [n] * 4
        F += [(o, o + 1, o + 2), (o, o + 2, o + 3)]
    V, N, F = A(V), A(N), A(F)
    (add_both if both_sides else add)(name, mat, V, N, fix_winding(V, N, F))


def sweep(P, turn=12, far=.012, closed=False):
    """the points of a dense curve worth a ring: one per `turn` degrees or `far` metres"""
    P = np.asarray(P, float)
    T = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else unit(np.gradient(P, axis=0))
    keep, L = [0], poly_len(P)
    for i in range(1, len(P)):
        if L[i] - L[keep[-1]] >= far or T[i] @ T[keep[-1]] < math.cos(math.radians(turn)):
            keep.append(i)
    if not closed and keep[-1] != len(P) - 1:
        keep[-1 if len(keep) > 1 and L[-1] - L[keep[-1]] < .001 else len(keep):] = [len(P) - 1]
    return P[keep]


def tube(name, mat, P, r, sides=10, caps=False, closed=False, both_sides=False, stretch=None, foot=None):
    """round bar along P (N x 3); r is a radius or one per point; stretch (N x 3)
    lengthens the section along a direction: the weld fillets on another bar.
    foot (N x 3) then drapes the section over that bar"""
    P = np.asarray(P, float); n = len(P)
    r = np.broadcast_to(np.asarray(r, float), (n,))
    T = unit(np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else unit(np.gradient(P, axis=0))
    u = np.zeros((n, 3)); u[0] = unit(np.cross(T[0], A([.31, .2, .93])))
    for i in range(1, n):
        v = u[i - 1] - T[i] * (u[i - 1] @ T[i]); u[i] = unit(v)
    if closed:       # spread the leftover twist
        v = u[-1] - T[0] * (u[-1] @ T[0]); v = unit(v)
        ang = math.atan2(np.cross(v, u[0]) @ T[0], v @ u[0])
        for i in range(n):
            a = ang * i / n; w = np.cross(T[i], u[i]); u[i] = u[i] * math.cos(a) + w * math.sin(a)
    w = np.cross(T, u)
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    nn = u[:, None] * np.cos(a)[None, :, None] + w[:, None] * np.sin(a)[None, :, None]
    dr = np.gradient(r) / np.maximum(np.linalg.norm(np.gradient(P, axis=0), axis=1), 1e-9)
    N = unit(nn - T[:, None] * dr[:, None, None])
    V = P[:, None] + nn * r[:, None, None]
    if stretch is not None:
        l = np.linalg.norm(stretch, axis=1); D = stretch / np.maximum(l, 1e-9)[:, None]
        V = V + D[:, None] * ((nn * D[:, None]).sum(-1) * (l * r)[:, None])[..., None]
        b = (nn * np.cross(T, D)[:, None]).sum(-1)
        V = V + foot[:, None] * (r[:, None] * (1 - np.sqrt(np.clip(1 - b ** 2, 0, 1))))[..., None]
        g = np.cross(np.gradient(V, axis=0), np.roll(V, -1, 1) - np.roll(V, 1, 1))
        N = unit(g * np.sign((g * nn).sum(-1))[..., None])
    V, N = V.reshape(-1, 3), N.reshape(-1, 3)
    F = grid_faces(n, sides, wrap_n=closed, wrap_m=True)
    go = add_both if both_sides else add
    go(name, mat, V, N, fix_winding(V, N, F))
    if caps:
        for i, s in ((0, -1), (-1, 1)):
            rows, nr = [], []
            for b in np.linspace(0, math.pi / 2, 3):
                rows.append(P[i] + (nn[i] * math.cos(b)) * r[i] + T[i] * s * math.sin(b) * r[i] * .8)
                nr.append(nn[i] * math.cos(b) + T[i] * s * math.sin(b))
            V, N = np.vstack(rows), np.vstack(nr)
            go(name, mat, V, N, fix_winding(V, N, grid_faces(3, sides, wrap_m=True)))


def ribbon(name, mat, P, N, width, thick, both_sides=True, r=.0007, uvscale=None, sub=1):
    """flat webbing: centre line P (its underside), surface normals N"""
    P, N = np.asarray(P, float), unit(N); n = len(P)
    T = unit(np.gradient(P, axis=0))
    B = unit(np.cross(N, T)); N = np.cross(T, B)
    width = np.broadcast_to(np.asarray(width, float), (n,))
    # cross-section: rounded rectangle, from the lower left edge round the top
    sec, sn = [], []
    for (cx, cy), a0 in (((-1, 1), math.pi), ((1, 1), math.pi / 2), ((1, 0), 0), ((-1, 0), -math.pi / 2)):
        for a in np.linspace(a0, a0 - math.pi / 2, 3 if cy else 2):
            sec.append((cx, cy, math.cos(a) * r, math.sin(a) * r)); sn.append((math.cos(a), math.sin(a)))
    m = len(sec)
    V = np.zeros((n, m, 3)); Nn = np.zeros((n, m, 3))
    for j, ((cx, cy, ex, ey), (nx, ny)) in enumerate(zip(sec, sn)):
        xx = cx * (width / 2 - r) + ex
        yy = cy * (thick - 2 * r) + r + ey
        V[:, j] = P + B * xx[:, None] + N * yy
        Nn[:, j] = B * nx + N * ny
    L = poly_len(P)
    UV = np.zeros((n, m, 2)); UV[..., 0] = A([s[0] * .5 + .5 for s in sec])[None]; UV[..., 1] = L[:, None]
    V, Nn, UV = V.reshape(-1, 3), Nn.reshape(-1, 3), UV.reshape(-1, 2)
    go = add_both if both_sides else add
    go(name, mat, V, Nn, fix_winding(V, Nn, grid_faces(n, m, wrap_m=True)), UV)
    for i, s in ((0, -1), (n - 1, 1)):          # end faces
        o = i * m
        F = A([(0, k, k + 1) for k in range(1, m - 1)])
        go(name, mat, V[o:o + m], np.tile(T[i] * s, (m, 1)), fix_winding(V[o:o + m], np.tile(T[i] * s, (m, 1)), F), UV[o:o + m])


# ─── inside: liner and pads ────────────────────────────────────────────
DEPTH = .013
# measured on the player's head (tools/build_player.py), in mm
_CY = np.arange(-110, -29, 10) / 1000
_CZ = A([.02, 0, -.02, -.04, -.06, -.08, -.10, -.12])
_CHEEK = A([[20, 34, 49, 56, 61, 63, 64, 66, 68], [20, 34, 46, 57, 63, 66, 67, 68, 69], [18, 30, 42, 54, 61, 65, 68, 69, 71], [18, 28, 43, 55, 61, 64, 66, 68, 69],
            [18, 28, 41, 50, 55, 59, 61, 64, 66], [18, 27, 38, 45, 50, 54, 58, 61, 63], [16, 24, 33, 39, 44, 48, 52, 54, 56], [10, 16, 24, 30, 34, 37, 40, 43, 48]]) / 1000


def cheek_x(y, z):
    r = A([np.interp(y, _CY, row) for row in _CHEEK])
    return float(np.interp(-z, -_CZ, r))


def shell_x(y, z):
    lo, hi = 0.0, .16
    for _ in range(40):
        m = (lo + hi) / 2
        d = A([m, y, z]) - CEN
        r = np.linalg.norm(d)
        lo, hi = (m, hi) if r < base_r((d / r)[None])[0] else (lo, m)
    return lo


def loft(name, mat, rings, both_sides=False, cap=True, uv=None):
    """closed rings (n, m, 3) → smooth tube with its own normals"""
    R = np.asarray(rings, float); n, m, _ = R.shape
    if cap:            # close the ends with a small rounding
        def end(r, inward):
            c = r.mean(0)
            return [c + (r - c) * (1 - .16 * (1 - math.cos(b))) + inward * (.0022 * math.sin(b)) for b in np.linspace(0, math.pi / 2, 4)[1:]]
        d0, d1 = unit(R[0].mean(0) - R[1].mean(0)), unit(R[-1].mean(0) - R[-2].mean(0))
        R = np.concatenate([A(end(R[0], d0))[::-1], R, A(end(R[-1], d1))]); n = len(R)
    du = np.gradient(R, axis=0); dv = np.roll(R, -1, 1) - np.roll(R, 1, 1)
    N = unit(np.cross(du, dv))
    c = R.mean(1, keepdims=True)
    if ((R - c) * N).sum() < 0:
        N = -N
    V, Nn = R.reshape(-1, 3), N.reshape(-1, 3)
    (add_both if both_sides else add)(name, mat, V, Nn, fix_winding(V, Nn, grid_faces(n, m, wrap_m=True)))
    if cap:
        for r, d in ((R[0], unit(R[0].mean(0) - R[3].mean(0))), (R[-1], unit(R[-1].mean(0) - R[-4].mean(0)))):
            v = np.vstack([r, r.mean(0)]); nn = np.tile(d, (m + 1, 1))
            f = A([(k, (k + 1) % m, m) for k in range(m)])
            (add_both if both_sides else add)(name, mat, v, nn, fix_winding(v, nn, f))


def rrect(w0, w1, h0, h1, r, k=3):
    """rounded rectangle loop [w0,w1] x [h0,h1]"""
    out = []
    for (cx, cy), a0 in (((w1 - r, h1 - r), 0), ((w0 + r, h1 - r), 90), ((w0 + r, h0 + r), 180), ((w1 - r, h0 + r), 270)):
        for a in np.radians(np.linspace(a0, a0 + 90, k)):
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return A(out)


def build_inside(loops):
    f = lambda q: base(unstereo(q)) - unstereo(q) * DEPTH
    q, F, _ = triangulate([resample(chart_offset(loops[0], .0012), n=150, closed=True)], hmax=.013, hmin=.005, f=f)
    P = f(q); N = -normals(q, f)
    add('Liner', 'liner', P, N, fix_winding(P, N, F))

    # brow pad: fills the space between the shell and the forehead
    head = lambda az: np.interp(abs(math.degrees(az)), [0, 10, 20, 30, 40, 50, 60, 70], A([101, 101, 100, 96, 88, 81, 75, 73]) / 1000)
    rings = []
    for az in np.radians(np.linspace(-66, 66, 25)):
        d = A([math.sin(az), -math.cos(az), 0])
        x, z0 = d * .13, .0365
        out = np.linalg.norm(base(dirs(A([d[0] * .135, d[1] * .135, .05])))[0][:2]) - .0065
        ring = rrect(head(az) + .0012, out, z0 - .002, z0 + .036, .006)
        # lean back with the shell
        rings.append([d * (r - max(z - z0, 0) * .28) + A([0, 0, z]) for r, z in ring])
    loft('Pads', 'pad', rings)

    # jaw pads: white hard side against the shell, dark cushion against the cheek
    zs = np.linspace(.031, -.108, 21)
    yf = lambda z: np.interp(-z, [-.034, -.012, .0, .02, .04, .06, .08, .10, .115], [-.0700, -.0620, -.0550, -.0490, -.0590, -.0760, -.0850, -.0760, -.0600])
    k = np.ones(5) / 5
    fr = np.convolve(np.pad([yf(z) for z in zs], 2, mode='edge'), k, 'valid')
    hard, soft = [], []
    for z, y0 in zip(zs, fr):
        y1 = y0 + .046
        xo = min(shell_x(y, z) for y in (y0, y0 + .012, y1 - .008, y1)) - .0085
        xi = max(cheek_x(y0 + .008, z), cheek_x(y1 - .010, z) - .004) + .0025
        mid = xi + (xo - xi) * .24
        hard.append([(x, y, z) for y, x in rrect(y0, y1, mid, xo, .0055)])
        soft.append([(x, y, z) for y, x in rrect(y0 + .0045, y1 - .003, xi, mid + .004, .0065)])
    loft('Pads', 'jawpad', hard, both_sides=True)
    loft('Pads', 'pad', soft, both_sides=True)

    # nape pad
    rings = []
    for az in np.radians(np.linspace(-58, 58, 33)):
        d = A([math.sin(az), math.cos(az), 0])
        ring = []
        for r, z in rrect(0, 1, -.099, -.050, .0055):
            i = math.hypot(.082 * d[0], .097 * d[1])
            o = np.linalg.norm((base(dirs(CEN + A([d[0] * .12, d[1] * .12, z - CEN[2]])))[0])[:2]) - .010
            t = (r - .0) / 1.0
            ring.append(d * (i + (o - i) * t) + A([0, 0, z]))
        rings.append(ring)
    loft('Pads', 'pad', rings)


# ─── outside parts ─────────────────────────────────────────────────────
def surf_at(p):
    q = stereo(dirs(p))
    return surface(q)[0], normals(q)[0]


def local(p, along):
    """tangent frame on the shell: P, x (along), y, n"""
    P, n = surf_at(p)
    x = unit(A(along, float) - n * (A(along, float) @ n))
    return P, x, np.cross(n, x), n


def on_tangent(fr, pts, R, closed=True):
    P, x, y, n = fr
    L = P + np.outer(A(pts)[:, 0], x) + np.outer(A(pts)[:, 1], y)
    return round_corners(L, R, closed=closed)


def build_bumpers():
    # front nameplate, wrapping just under the brow
    half = [(0, -.1390, .0303), (.0490, -.1250, .0298), (.0502, -.1220, .0400), (.0440, -.1175, .0560), (.0355, -.1150, .0705), (0, -.1165, .0742)]
    lo, up = .0298, .0742
    uv = lambda P: np.stack([.5 + .5 * np.arctan2(P[:, 0], -(P[:, 1] + .02)) / .455, 1 - np.clip((P[:, 2] - lo) / (up - lo), 0, 1)], 1)
    P = np.vstack([A(half), mirror(half)[1:-1]])
    R = A([.01, .006, .010, .012, .012, .01]); R = np.r_[R, R[::-1][1:-1]]
    patch(round_corners(P, R), crown(.0056, .014, .5), 'bumper', 'Nameplate', r=.0014, spacing=.005, uv=uv, skirt=.002)
    # rear bumper: grows out of the lower edge, pointed at the sides
    half = [(0, .1420, -.0690), (.0350, .1330, -.0705), (.0680, .1130, -.0750), (.0880, .0930, -.0800), (.1000, .0700, -.0870), (.1060, .0370, -.0965),
            (.1040, .0420, -.1035), (.0950, .0720, -.1055), (.0740, .1000, -.1060), (.0400, .1230, -.1065), (0, .1310, -.1068)]
    P = np.vstack([A(half), mirror(half)[1:-1]])
    R = A([.02, .02, .02, .02, .02, .003, .006, .02, .02, .02, .02]); R = np.r_[R, R[::-1][1:-1]]

    def h(p, d):
        t = np.clip((-.066 - p[:, 2]) / .04, 0, 1)
        side = 1 - .45 * S5(.055, .106, np.abs(p[:, 0]))
        return crown(1, .008, .8)(p, d) * (.0030 + .0040 * t * t) * side

    uv = lambda P: np.stack([.5 + .5 * np.arctan2(-P[:, 0], P[:, 1] - .0) / 1.25, 1 - np.clip((P[:, 2] + .107) / .038, 0, 1)], 1)
    patch(round_corners(P, R), h, 'backplate', 'RearBumper', r=.0016, spacing=.005, uv=uv, skirt=.003)


def screw(p, n, r=.0042, h=.0016, slot=True, mat='screw', name='Hardware', both_sides=True):
    lathe(name, mat, [(r, 0), (r, h * .55), (r * .82, h), (r * .82, h), (0, h * 1.06)], p, n, 20, both_sides)
    if slot:
        x, y, z = frame_at(p, n, A([.4, .6, .5]))
        for a in ((x, y), (y, x)):
            box(name, 'liner', p + z * (h * 1.03), a[0], a[1], z, (r * 1.15, r * .26, .0003), both_sides)


def build_hardware(bars):
    # upper strap guide with its screw
    fr = local((.1222, -.0085, .0110), (.0, .42, -.91))
    P, x, y, n = fr
    out = on_tangent(fr, [(-.0215, -.0072), (-.0215, .0072), (.0140, .0088), (.0220, .0060), (.0220, -.0060), (.0140, -.0088)], [.005, .005, .010, .006, .006, .010])

    # its window: a rounded slot sunk into the block, the slope held by rings of vertices
    slot = stereo(dirs(resample(on_base(on_tangent(fr, [(-.0170, -.0046), (-.0170, .0046), (.0078, .0046), (.0078, -.0046)], [.0026] * 4)), .0011, closed=True)))
    lip = Polyline(base(unstereo(slot)), closed=True)

    def h(p, d):
        q = stereo(dirs(p))
        s_ = np.where(inside(q, [slot]), lip.query(p, q)[0], 0)
        return crown(.0072, .004, .8)(p, d) - .0026 * S5(0, .0020, s_)

    rings = [slot] + [chart_offset(slot, -r_) for r_ in (.0005, .0010, .0015, .0020)]
    patch(out, h, 'hardware', 'Hardware', r=.0012, spacing=.0022, both_sides=True, step=.0009, seat=0, skirt=.003, rings=rings)
    sp = P + x * .0135; sp, sn = surf_at(sp)
    screw(sp + sn * .0070, sn, .0042)

    # jaw plug, and the two inflation ports on the centre line
    p, m = surf_at((.1090, -.0365, -.0755))
    lathe('Hardware', 'hardware', [(.0082, -.0005), (.0082, .0010), (.0074, .0017), (.0074, .0017), (.0052, .0017), (.0052, .0008), (0, .0008)], p, m, 24)
    a, b, c = frame_at(p, m, A([.2, .7, -.5]))
    box('Hardware', 'liner', p + c * .0010, a, b, c, (.0088, .0014, .0006))
    for nm, y_, z_ in (('PortTop', .0480, .1330), ('PortBack', .1520, .0440)):
        p, m = surf_at((0, y_, z_))
        lathe(nm, 'hardware', [(.0050, -.0005), (.0050, .0006), (.0043, .0010), (.0018, .0010), (.0018, -.0004), (0, -.0004)], p, m, 16, both_sides=False)

    # facemask clips: clear blocks from the snap button to the frame bar
    for bt in ((.1197, -.0525, .0033), (.1035, -.0822, -.0890)):
        p0, _ = surf_at(bt)
        i = np.argmin(np.linalg.norm(bars['frame'] - p0, axis=1) + 1e3 * (np.abs(bars['frame'][:, 0]) < .05))
        near = bars['frame'][max(0, i - 40):i + 40]
        if bt[2] > -.05:                    # the upright part behind the button
            near = near[(near[:, 1] > -.034) & (np.abs(near[:, 2] - .002) < .012)]
        else:
            near = near[(near[:, 2] < -.088) & (near[:, 2] > -.106) & (near[:, 1] > -.078)]
        bar = near.mean(0)
        fr = local(bt, bar - p0)
        P, x, y, n = fr
        reach = (bar - P) @ x
        o = unit(bar - CEN); hb = np.linalg.norm(bar - CEN) - np.linalg.norm(surf_at(bar)[0] - CEN)
        print(f'   clip: bar {reach * 1000:.1f} mm from the button, {hb * 1000:.1f} mm above the shell')
        e = reach + .0055
        out = on_tangent(fr, [(-.0098, -.0062), (-.0098, .0062), (-.0040, .0108), (e - .002, .0104), (e, .0085), (e, -.0085), (e - .002, -.0104), (-.0040, -.0108)],
                         [.004, .004, .005, .003, .002, .002, .003, .005])
        top = max(hb + .0044, .0050) + .0004

        def h(p, d, P=P, x=x, y=y, reach=reach, top=top):
            u = (p - P) @ x
            base_h = .0060 + (top - .0060) * S5(reach - .010, reach - .003, u)
            return crown(1, .003, .86)(p, d) * base_h

        patch(out, h, 'clip', 'Clips', r=.0012, spacing=.0016, both_sides=True, step=.0009, seat=-.0024)
        w = reach - .0052
        pad = on_tangent(fr, [(-.0084, -.0054), (-.0084, .0054), (-.0034, .0094), (w, .0094), (w, -.0094), (-.0034, -.0094)], [.004, .004, .005, .002, .002, .005])
        patch(pad, lambda p, d: np.full(len(p), .0030), 'clippad', 'Clips', r=.0008, spacing=.006, both_sides=True, step=.0016, seat=-.0024)
        lathe('Clips', 'button', [(.0064, .0048), (.0064, .0064), (.0056, .0073), (.0040, .0073), (.0034, .0062), (.0034, .0062), (0, .0062)], P, n, 20)
        lathe('Clips', 'screw', [(.0020, .0062), (.0020, .0068), (0, .0068)], P, n, 6)


# ─── facemask ──────────────────────────────────────────────────────────
BAR = .0034
MASK = json.loads(r"""{"top": [[-0.0002, -0.1468, 0.0529], [0.0509, -0.1348, 0.0494], [0.0884, -0.1119, 0.0376], [0.107, -0.0894, 0.0282]], "upper": [[0.1068, -0.0894, 0.0285], [0.1128, -0.0593, 0.0262], [0.1248, -0.0364, 0.0235], [0.1221, -0.0297, 0.0104], [0.1249, -0.0297, -0.0064], [0.1216, -0.0408, -0.012], [0.1144, -0.0592, -0.0177], [0.107, -0.0718, -0.0366], [0.1078, -0.0801, -0.0499]], "lower": [[0.1075, -0.0799, -0.0495], [0.106, -0.0743, -0.0668], [0.106, -0.0682, -0.0843], [0.104, -0.064, -0.0981], [0.101, -0.0761, -0.1051], [0.0965, -0.0904, -0.1105], [0.0871, -0.1073, -0.1094], [0.071, -0.1215, -0.1131], [0.0565, -0.1478, -0.1161], [0.0294, -0.1728, -0.1213], [-0.0002, -0.1763, -0.1231]], "eye": [[-0.0001, -0.1558, 0.0415], [0.0434, -0.1481, 0.0365], [0.0873, -0.1205, 0.0249], [0.1063, -0.0942, 0.0124]], "nose": [[-0.0001, -0.1848, -0.0328], [0.0228, -0.1796, -0.0338], [0.0458, -0.173, -0.0328], [0.0664, -0.139, -0.0407], [0.0904, -0.1048, -0.0451], [0.1082, -0.0801, -0.0499]], "post": [[0.1058, -0.0939, 0.0127], [0.0972, -0.097, -0.0161], [0.0916, -0.1033, -0.0454], [0.0861, -0.1073, -0.0646], [0.0777, -0.1132, -0.0895], [0.0712, -0.121, -0.1134]], "stub": [[0.086, -0.1075, -0.0651], [0.1011, -0.0935, -0.0658], [0.1064, -0.0735, -0.0696]], "lowv": [[0.0444, -0.1738, -0.0326], [0.0405, -0.178, -0.063], [0.0349, -0.1775, -0.0953], [0.0295, -0.1732, -0.1218]]}""")


def build_mask():
    M = {k: A(v, float) for k, v in MASK.items()}
    for k in ('top', 'eye', 'nose'):
        M[k][0, 0] = 0
    M['lower'][-1, 0] = 0
    # the frame is one closed bar: brow → temples → jaw → chin
    half = np.vstack([M['top'], M['upper'][1:], M['lower'][1:]])
    loop = np.vstack([half, mirror(half)[1:-1]])
    frame = sweep(spline(loop, .0008, closed=True), closed=True)
    tube('MALL_Frame', 'mask', frame, BAR, closed=True)
    dense = {'frame': spline(loop, .001, closed=True)}

    def bar(style, P, to, r=BAR, both_sides=False):
        """a bar welded at both ends: snap the ends to the bars in `to` and flare them"""
        P = A(P, float).copy()
        for e, t in ((0, to[0]), (-1, to[1])):
            if t:
                T = dense[t]; P[e] = T[np.argmin(np.linalg.norm(T - P[e], axis=1))]
        F_ = spline(P, .0005); LF = poly_len(F_)
        L = LF[cKDTree(F_).query(sweep(F_))[1]]
        # extra rings where the weld flares, starting at the skin of the other bar
        w = A([.0031, .0038, .0048, .0060, .0078])
        near = lambda s: ((s > 0) & (s < .0090) & bool(to[0])) | ((s < LF[-1]) & (s > LF[-1] - .0090) & bool(to[1]))
        s = np.unique(np.r_[L[~near(L)], w if to[0] else [], LF[-1] - w if to[1] else []])
        s = s[(s >= 0) & (s <= LF[-1])]
        C = np.stack([np.interp(s, LF, F_[:, k]) for k in range(3)], 1)
        E, G = np.zeros_like(C), np.zeros_like(C)
        for t, e, d, up in ((to[0], P[0], s, unit(P[0] - F_[8])), (to[1], P[-1], LF[-1] - s, unit(P[-1] - F_[-9]))):
            if t:
                T = dense[t]; i = np.argmin(np.linalg.norm(T - e, axis=1))
                along = unit(T[min(i + 3, len(T) - 1)] - T[max(i - 3, 0)])
                E += along * (.24 * (d > .002) * np.clip(1 - (d - .0034) / .0044, 0, 1) ** 2.2 * (d < .0078))[:, None]
                G += up * np.clip(1 - (d - .0034) / .0044, 0, 1)[:, None] ** 1.5 * (d > .002)[:, None]
        R = np.full(len(s), r)
        # the hidden ends are drawn in so they never show past the bar they sit on
        for t, k in ((to[0], 0), (to[1], -1)):
            if t:
                R[k] *= .94
        tube(f'{style}_Bar', 'mask', C, R, both_sides=both_sides, stretch=E, foot=G)
        return spline(P, .001)

    def full(style, key, H, to):
        P = np.vstack([mirror(H), A(H)[1:]])
        dense[key] = bar(style, P, (to, to))

    full('MALL', 'eye', M['eye'], None)
    # uprights from the brow corner through the eye bar down to the jaw
    post = np.vstack([M['top'][-1], M['post']])
    dense['post'] = bar('MALL', post, ('frame', 'frame'), both_sides=True)
    full('MALL', 'nose', M['nose'], 'frame')
    bar('MALL', M['stub'], ('post', 'frame'), both_sides=True)
    bar('MALL', [M['top'][0], (M['top'][0] + M['eye'][0]) / 2 + A([0, -.0008, 0]), M['eye'][0]], ('frame', 'eye'))
    lv = M['lowv']
    bar('MALL', lv, ('nose', 'frame'), both_sides=True)
    # 2EG: two more uprights across the eyes
    e = dense['eye'][np.argmin(np.abs(dense['eye'][:, 0] - .0560))]
    k = dense['nose'][np.argmin(np.abs(dense['nose'][:, 0] - .0500))]
    bar('M2EG', [e, (e + k) / 2 + A([.0015, -.0030, 0]), k], ('eye', 'nose'), both_sides=True)
    # 3BD: a second nose bar just under the first and a centre upright
    H = M['nose'] + A([0, 0, -.0150]) + np.outer(np.linspace(0, 1, len(M['nose'])) ** 2, A([-.0010, .0010, .0010]))
    H = np.vstack([H[:-1], [dense['frame'][np.argmin(np.linalg.norm(dense['frame'] - (H[-1] + A([0, 0, .001])), axis=1))]]])
    full('M3BD', 'nose2', H, 'frame')
    c0, c1 = M['nose'][0], M['lower'][-1]
    m = [c0 + (c1 - c0) * t + A([0, -.0075 * math.sin(math.pi * t), 0]) for t in (.33, .66)]
    bar('M3BD', [c0, *m, c1], ('nose', 'frame'))
    return dense


# ─── chin cup and straps ───────────────────────────────────────────────
CUP_C = A([0, -.052, -.112])


def cup_point(az, el, off=0.0):
    d = np.stack([np.sin(az) * np.cos(el), -np.cos(az) * np.cos(el), np.sin(el)], -1)
    ax = np.where(d[..., 2] > 0, .050, .028)
    e = 2.45
    r = (np.abs(d[..., 0] / .046) ** e + np.abs(d[..., 1] / .064) ** e + np.abs(d[..., 2] / ax) ** e) ** (-1 / e)
    return CUP_C + d * (r + off)[..., None]


def build_chin():
    n, m = 33, 19
    s, t = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, m), indexing='ij')
    # tighten the spacing at the rim so its rounding is smooth
    ease = lambda v: np.sin(v * math.pi / 2) * .55 + v * .45
    s, t = ease(s), ease(t)
    S_, T_ = s * np.sqrt(1 - t * t * .34), t * np.sqrt(1 - s * s * .42)

    def shell(off, scale, dome_w):
        def f(S_, T_, rim):
            az = S_ * math.radians(66) * scale
            el = math.radians(-22) + T_ * math.radians(40) * scale + math.radians(6) * np.abs(S_) ** 2 * np.clip(T_, 0, 1)
            return cup_point(az, el, off * rim)
        rim = np.sqrt(np.clip(1 - np.clip(1 - (1 - np.maximum(np.abs(s), np.abs(t))) / dome_w, 0, 1) ** 2, 0, 1))
        P = f(S_, T_, rim)
        N = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
        if ((P - CUP_C) * N).sum() < 0:
            N = -N
        return P, N

    P, N = shell(.0030, 1.0, .07)
    ix = np.maximum(np.abs(s), np.abs(t))
    # a pressed channel across the cup where the straps cross
    V, Nn = P.reshape(-1, 3), N.reshape(-1, 3)
    uv = np.stack([s * .5 + .5, .5 - t * .5], -1).reshape(-1, 2)
    add('ChinCup', 'cup', V, Nn, fix_winding(V, Nn, grid_faces(n, m)), uv)
    P2, N2 = shell(-.0045, .965, .10)
    V, Nn = P2.reshape(-1, 3), -N2.reshape(-1, 3)
    add('ChinCup', 'cuppad', V, Nn, fix_winding(V, Nn, grid_faces(n, m)), uv)
    # rim between hard cup and cushion
    def rim_loop(Q):
        return np.vstack([Q[:-1, 0], Q[-1, :-1], Q[::-1, -1][:-1], Q[0, ::-1][:-1]])
    a, b = rim_loop(P), rim_loop(P2)
    nr = unit(a - a.mean(0))
    for x, y, mat in ((a, a * .45 + b * .55, 'cup'), (a * .45 + b * .55, b, 'cuppad')):
        V = np.stack([x, y], 1).reshape(-1, 3); Nn = np.repeat(nr, 2, 0)
        add('ChinCup', mat, V, Nn, fix_winding(V, Nn, grid_faces(len(a), 2, wrap_n=True)))

    lift = lambda pts, h: [surf_at(p)[0] + surf_at(p)[1] * h for p in pts]
    nor = lambda P, fn: A([fn(p) for p in P])
    out_n = lambda p: surf_at(p)[1]

    # upper webbing: cup → out through the notch of the opening → strap guide → loose tail
    a, b = cup_point(A(math.radians(52)), A(math.radians(4)), -.0010), A([.1045, -.0745, -.0345])
    free = [a, *[a + (b - a) * t + A([.004, -.006, -.002]) * math.sin(math.pi * t) for t in (.25, .5, .75)], b]
    on = lift([(.1125, -.0600, -.0215), (.1170, -.0450, -.0135), (.1205, -.0290, -.0050)], .0016)
    on += lift([(.1222, -.0125, .0065), (.1230, .0010, .0155), (.1215, .0130, .0236), (.1205, .0220, .0292)], .0018)
    C = sweep(spline(np.vstack([free, on]), .0010), 7, .009)
    nn = []
    L = poly_len(C)
    d, j = cKDTree(C).query(A(on[0]))
    for i, p in enumerate(C):
        w = float(S5(L[j] - .030, L[j] + .004, L[i]))
        nn.append(unit(out_n(p) * w + unit(A([p[0], p[1] + .030, 0])) * (1 - w)))
    # rounded free end
    r_ = .0165 / 2
    s_ = np.unique(np.r_[L[L < L[-1] - r_], L[-1] - r_ * (1 - np.sin(np.linspace(0, math.pi / 2, 9)))])
    at = lambda M: np.stack([np.interp(s_, L, M[:, k]) for k in range(3)], 1)
    w_ = .0165 * np.sqrt(np.clip(1 - np.clip(1 - (L[-1] - s_) / r_, 0, 1) ** 2, .02, 1))
    ribbon('Straps', 'strap', at(C), at(A(nn)), w_, .0016)

    # lower strap: cup → under the jaw → buckle
    a = cup_point(A(math.radians(38)), A(math.radians(-40)), -.0030)
    path = [a, a + A([.0220, .0100, .0000]), (.0740, -.0600, -.1290), (.0900, -.0440, -.1270), (.1000, -.0290, -.1200)] + lift([(.1035, -.0170, -.1090), (.1050, -.0070, -.1010)], .0022)
    C = sweep(spline(A([np.asarray(p, float) for p in path]), .0010), 7, .009)
    L = poly_len(C); nn = []
    for i, p in enumerate(C):
        w = float(S5(L[-1] - .050, L[-1] - .012, L[i]))
        nn.append(unit(out_n(p) * w + unit(A([.35, -.25, -.90])) * (1 - w)))
    ribbon('Straps', 'strap', C, A(nn), .0165, .0016)
    # little keepers where the webbing meets the cup
    # ratchet strip with its teeth, anchor pod and buckle
    way = [tuple(A((.1050, -.0070, -.1010)) * (1 - t) + A((.1085, .0580, -.0635)) * t) for t in np.linspace(0, 1, 7)]
    flat = lambda p, h: base(dirs(p))[0] + dirs(p)[0] * h
    C = spline(A([flat(p, .0016) for p in way]), .0008)
    L = poly_len(C)
    ribbon('Straps', 'ratchet', C, nor(C, out_n), .0125, .0021)
    for s_ in np.arange(.016, L[-1] - .008, .0033):
        p = A([np.interp(s_, L, C[:, k]) for k in range(3)]); q_ = A([np.interp(s_ + .001, L, C[:, k]) for k in range(3)])
        n_ = out_n(p); t_ = unit(q_ - p)
        box('Straps', 'ratchet', p + n_ * .0024, t_, np.cross(n_, t_), n_, (.0017, .0092, .0014))
    fr = local((.1090, .0540, -.0655), A(way[-1]) - A(way[-2]))
    pod = on_tangent(fr, [(-.0130, -.0082), (-.0130, .0082), (.0060, .0095), (.0165, .0040), (.0165, -.0040), (.0060, -.0095)], [.002, .002, .008, .005, .005, .008])
    patch(pod, crown(.0070, .0055, .5), 'hardware', 'Hardware', step=.0010, spacing=.0020, both_sides=True)
    p, m_ = surf_at(fr[0] + fr[1] * .006)
    screw(p + m_ * .0068, m_, .0036, .0010)
    fr = local((.1060, -.0030, -.0980), A(way[1]) - A(way[0]))
    bk = on_tangent(fr, [(-.0125, -.0100), (-.0125, .0100), (.0125, .0100), (.0125, -.0100)], [.004, .004, .003, .003])
    patch(bk, crown(.0074, .0040, .8), 'hardware', 'Hardware', step=.0010, spacing=.0020, both_sides=True)
    p, m_ = surf_at(fr[0] - fr[1] * .002)
    lever = [(p + fr[1] * u + m_ * (.0072 + .0022 * math.sin((u + .010) / .020 * math.pi) + .10 * max(u, 0) * .4)) for u in np.linspace(-.0105, .0135, 9)]
    ribbon('Hardware', 'hardware', A(lever), nor(lever, out_n), .0150, .0024, r=.0011)


# ─── occlusion ─────────────────────────────────────────────────────────
def head_stand_in(n=28, m=18):
    """an egg where the head is and a neck under it: enough to darken what lies between them and the shell"""
    a, b = np.meshgrid(np.linspace(0, 2 * math.pi, n, endpoint=False), np.linspace(0, math.pi, m), indexing='ij')
    d = np.stack([np.sin(b) * np.sin(a), np.sin(b) * np.cos(a), np.cos(b)], -1)
    egg = d * A([.074, .094, .118]) + A([0, .004, -.012])
    h = np.linspace(-.06, -.24, m)[None, :, None]
    neck = np.concatenate([.060 * np.sin(a)[..., None], .062 * np.cos(a)[..., None] + .030, np.broadcast_to(h, a.shape + (1,))], -1)
    F = grid_faces(n, m, wrap_n=True)
    return [(egg.reshape(-1, 3), F), (neck.reshape(-1, 3), F)]


class Occluders:
    """Everything worn on the head, for the light that gets lost between shell, pads and face."""
    def __init__(self, reach=.11, rays=72):
        V, F, o = [], [], 0
        extra = [(v, f) for (name, _), parts in MESH.items() if name[:4] not in ('M2EG', 'M3BD') for v, n, u, f in parts]
        for v, f in extra + head_stand_in():
            V.append(v); F.append(f + o); o += len(v)
        self.tree = BVHTree.FromPolygons(np.vstack(V).tolist(), np.vstack(F).tolist())
        i = np.arange(rays) + .5
        r, t = np.sqrt(i / rays), i * math.pi * (3 - math.sqrt(5))
        self.dirs = np.stack([r * np.cos(t), r * np.sin(t), np.sqrt(1 - i / rays)], 1)     # cosine-weighted
        self.reach = reach

    def __call__(self, V, N):
        out = np.ones(len(V))
        cast, R = self.tree.ray_cast, self.reach
        for k, (v, n) in enumerate(zip(V, N)):
            x = unit(np.cross(n, [0, 0, 1.0] if abs(n[2]) < .9 else [1.0, 0, 0]))
            D = self.dirs @ np.stack([x, np.cross(n, x), n])
            p, lost = Vector(v + n * .0007), 0.0
            for d in D.tolist():
                hit = cast(p, d, R)[3]
                if hit is not None:
                    lost += 1 - (hit / R) ** 2 * .6
            out[k] = 1 - lost / len(D)
        return out


# ─── export ────────────────────────────────────────────────────────────
def write_glb(path, extras):
    """plain GLB writer: one node per mesh name + material, y up"""
    buf, views, accs, meshes, nodes, mats = bytearray(), [], [], [], [], []

    def acc(a, ctype, kind, target, mm=False, norm=False):
        while len(buf) % 4:
            buf.append(0)
        b = a.tobytes()
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=len(b), target=target))
        buf.extend(b)
        d = dict(bufferView=len(views) - 1, componentType=ctype, count=len(a), type=kind)
        if mm:
            d.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        if norm:
            d['normalized'] = True
        accs.append(d)
        return len(accs) - 1

    occlusion = Occluders()
    # every facemask style is one mesh: the bars they share plus its own
    common = MESH.pop(('MALL_Frame', 'mask')) + MESH.pop(('MALL_Bar', 'mask'))
    for st in ('2BD', '2EG', '3BD'):
        MESH[(f'M{st}_Mask', 'mask')] = common + MESH.pop((f'M{st}_Bar', 'mask'), [])

    for (name, mat), parts in sorted(MESH.items()):
        V, N, U, F, o = [], [], [], [], 0
        for v, n, u, f in parts:
            V.append(v); N.append(unit(n)); U.append(u); F.append(f + o); o += len(v)
        V, N, U, F = map(np.vstack, (V, N, U, F))
        # weld identical vertices
        key = np.round(np.hstack([V * 1e6, N * 1e3, U * 1e5])).astype(np.int64)
        _, i, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        V, N, U, F = V[i], N[i], U[i], inv.ravel()[F]
        F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
        if mat not in mats:
            mats.append(mat)
        ao = np.round(np.clip(occlusion(V, N), 0, 1) * 255).astype(np.uint8)
        yup = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1).astype('<f4')
        prim = dict(attributes=dict(POSITION=acc(yup(V), 5126, 'VEC3', 34962, True), NORMAL=acc(yup(N), 5126, 'VEC3', 34962)),
                    indices=acc(F.ravel().astype('<u4'), 5125, 'SCALAR', 34963), material=mats.index(mat))
        if np.ptp(U) > 0:
            prim['attributes']['TEXCOORD_0'] = acc(U.astype('<f4'), 5126, 'VEC2', 34962)
        # red = occlusion
        prim['attributes']['COLOR_0'] = acc(np.stack([ao, ao, ao, np.full_like(ao, 255)], 1), 5121, 'VEC4', 34962, norm=True)
        full = f'{name}__{mat}'
        meshes.append(dict(name=full, primitives=[prim])); nodes.append(dict(name=full, mesh=len(meshes) - 1))
        print(f'   {full:28s} {len(V):7d} v {len(F):7d} f')
    while len(buf) % 4:
        buf.append(0)
    doc = dict(asset=dict(version='2.0', generator='build_helmet.py'), scene=0,
               scenes=[dict(nodes=list(range(len(nodes))), extras=extras)], nodes=nodes, meshes=meshes,
               materials=[dict(name=m, pbrMetallicRoughness=dict(metallicFactor=0, roughnessFactor=.4)) for m in mats],
               accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(buf))])
    j = json.dumps(doc).encode(); j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(buf)))
        fh.write(struct.pack('<II', len(j), 0x4E4F534A) + j)
        fh.write(struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))


def write_weave(path, n=128):
    """tangent-space normal map of nylon webbing: one strap width square, with
    a chevron weave and a flat selvedge on both sides"""
    import zlib
    y, x = np.mgrid[0:n, 0:n] / n
    yarn = np.abs(np.sin(np.pi * 16 * x))                          # warp yarns along the strap
    zig = np.abs(((x * 4) % 1) - .5) * 2
    weft = np.sin(2 * np.pi * (y * 12 + zig))
    e = np.minimum(x, 1 - x)
    h = (.6 * yarn + .5 * weft * yarn) * np.clip((e - .03) / .03, 0, 1) + .8 * np.clip(e / .03, 0, 1)
    gx = np.gradient(h, axis=1) * n / 32
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * n / 32
    N = unit(np.stack([-gx, gy, np.full_like(h, 2.2)], -1))
    px = np.round((N * .5 + .5) * 255).astype(np.uint8)
    raw = b''.join(b'\0' + r.tobytes() for r in px)
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    with open(path, 'wb') as fh:
        fh.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 2, 0, 0, 0))
                 + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


# ─── run ───────────────────────────────────────────────────────────────
bars = build_mask(); tick('facemask')
build_hardware(bars); tick('hardware')
build_bumpers(); tick('bumpers')
build_chin(); tick('chin strap')
loops = build_shell()
build_inside(loops); tick('inside')

# radius of the shell along its centre line, by angle from the chart centre
# (0 = crown axis, + toward the brow): lets the painter work in real centimetres
CL = [[round(a, 1), round(float(np.linalg.norm(base((C0 * math.cos(math.radians(a)) + CF * math.sin(math.radians(a)))[None])[0] - CEN)), 5)]
      for a in np.arange(-130, 121, 5.0)]
META = dict(origin='head centre at eye level, z up, metres', brow_z=.0335, center=CEN.tolist(), tilt=math.degrees(TILT), thmax=math.degrees(THMAX),
            nfl_decal=[-.040, .149, -.030], centerline_r=CL)
json.dump(META, open(os.path.join(args.out, 'helmet.json'), 'w'), indent=1)
write_glb(os.path.join(args.out, 'helmet.glb'), dict(helmet=META))
write_weave(os.path.join(args.out, 'helmet_detail.png'))
tick('done')
