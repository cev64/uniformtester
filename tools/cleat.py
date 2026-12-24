"""
The cleats: a low Nike speed shoe (Vapor Edge family) built round the player's own foot.

Local frame, metres: x from the back of the heel to the toe, y to the outside of the foot, z up from the turf.
The upper is cut like the real thing: an outer and an inner half, each a sheet between the feather line, where it
meets the plate, and its top line, which runs round the collar, down the edge of the eyestay, round the vamp point
and out along the ridge of the toe box. a = 0..1 along the sheet from heel to toe, v = 0..1 from the plate to the
top line; the same two are the sheet's uvs, so one map (gear_maps.py, relief() below) serves all four halves.

  cleat      the two halves with their turned edges
  sole       the plate, its rand climbing the heel, the toe and above each stud
  stud       chevron studs round the forefoot and four at the heel
  cleatknit  the tongue
  lace       flat laces through six pairs of eyelets, a tied bow, the heel's pull tab
  socks      the player's own sock from the ankle down into the shoe
"""
import math
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.interpolate import PchipInterpolator, CubicSpline
import player_cloth as pc
from player_cloth import ss
from player_garments import SG, unit

HEEL = 0.012                          # the shoe stands out behind the heel
OUTER = [(0, 0), (.0007, .0070), (.0055, .0170), (.018, .0275), (.045, .0335), (.085, .0390), (.13, .0530), (.175, .0685), (.212, .0750), (.243, .0735), (.270, .0635), (.291, .0465), (.3045, .0285), (.3098, .0160), (.3105, .0080)]
INNER = [(0, 0), (.0007, -.0070), (.0055, -.0170), (.018, -.0275), (.045, -.0325), (.085, -.0310), (.13, -.0275), (.175, -.0300), (.212, -.0345), (.243, -.0345), (.270, -.0300), (.291, -.0205), (.3045, -.0080), (.3098, .0020), (.3105, .0080)]
FEATHER = [(0, .0290), (.04, .0270), (.12, .0290), (.20, .0250), (.245, .0245), (.28, .0275), (.3105, .0330)]      # height of the feather line
BOTTOM = [(0, .0190), (.03, .0150), (.10, .0165), (.14, .0170), (.20, .0135), (.245, .0135), (.28, .0170), (.3105, .0240)]   # and of the underside
CROWN = [(.12, .1330), (.145, .1235), (.165, .1130), (.185, .1020), (.205, .0915), (.225, .0820), (.245, .0740), (.262, .0680), (.276, .0625), (.288, .0560), (.300, .0465)]
RIDGE = [(.12, .0060), (.16, .0070), (.20, .0080), (.24, .0085), (.28, .0085), (.31, .0080)]                      # its line over the foot
VAMP, THROAT = 0.217, 0.143           # x of the eyestay's round end and of its top
STAY = 0.0135                         # half the gap between the eyestays
EYES = 6
KNOT_A = [0, .20, .40, .665, .86, 1]                           # matching points of the feather line and the top line
fn = lambda tab: PchipInterpolator(*np.array(tab).T, extrapolate=True)
feather, bottom, crown, ridge = (fn(t) for t in (FEATHER, BOTTOM, CROWN, RIDGE))
bell = lambda x, w: np.exp(-(x / w) ** 2)


def curve(P, n=400):
    """a smooth line through points, as a function of its length in metres"""
    P = np.asarray(P, float); t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1) ** 0.5)])
    X = CubicSpline(t, P)(np.linspace(0, t[-1], n)); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))])
    return (lambda s: np.stack([np.interp(s, L, X[:, k]) for k in range(X.shape[1])], -1)), L, X


def ray(f, o, d, r0=0.0, r1=0.13, n=120):
    """distance along d at which rays from o leave the foot for the last time"""
    t = np.linspace(r0, r1, n); P = o[:, None] + d[:, None] * t[None, :, None]
    v = f(P.reshape(-1, 3)).reshape(len(o), n); i = np.array([np.where(q < 0)[0].max(initial=0) for q in v]); i = np.minimum(i, n - 2); k = np.arange(len(o))
    a, b = v[k, i], v[k, i + 1]; return t[i] + (t[1] - t[0]) * np.clip(-a / np.where(np.abs(b - a) < 1e-9, 1, b - a), 0, 1)


class Foot:
    """the foot in the shoe's frame, and the way back"""
    def __init__(self, V, N, ank, sg, ground):
        low = V[V[:, 2] < ank[2] - 0.02]; h, t = low[low[:, 1].argmax()], low[low[:, 1].argmin()]
        ax = unit(np.array([t[0] - h[0], t[1] - h[1], 0])); lat = np.array([-ax[1], ax[0], 0]); lat = lat * np.sign(lat[0] * sg)
        self.M = np.stack([ax, lat, [0, 0, 1]]); self.o = np.array([h[0], h[1], ground]) - ax * HEEL; self.flip = np.linalg.det(self.M) < 0
        P = self.into(V); k = P[:, 2] < 0.27; P = P[k]
        # the middle of the heel is the shoe's centre line
        q = P[(P[:, 2] < 0.07) & (P[:, 0] < 0.05)]; dy = (q[:, 1].min() + q[:, 1].max()) / 2; self.o = self.o + lat * dy; P[:, 1] -= dy
        self.f = pc.mesh_field(P, N[k] @ self.M.T, (-0.03, -0.075, 0.0), (0.34, 0.11, 0.25), 0.0025).blur(0.002)
        self.top = P

    def into(self, P): return (P - self.o) @ self.M.T
    def out(self, P): return P @ self.M + self.o


def top_line(F, side):
    """the upper's top edge on one side, from the heel to the toe, with the lengths of its marks"""
    c = np.array([0.066, 0.003]); th = np.radians(np.array([0, 14, 30, 50, 72, 95, 118, 138, 152]))
    z = np.array([.1010, .0995, .0935, .0845, .0785, .0785, .0870, .1005, .1140])
    d = np.stack([-np.cos(th), side * np.sin(th), 0 * th], 1); o = np.stack([c[0] + 0 * th, c[1] + 0 * th, z], 1)
    r = ray(F.f, o, d) + np.array([.0058, .0058, .0062, .0068, .0072, .0072, .0066, .0060, .0052]); col = o + d * r[:, None]
    x = np.array([.157, .172, .187, .201, .2105, .2155]); w = STAY * np.array([1.22, 1.10, 1.02, .93, .66, .34])
    stay = np.stack([x, ridge(x) + side * w, crown(x) - 7.0 * w * w], 1)
    x = np.array([VAMP, .222, .235, .250, .265, .277, .286]); rid = np.stack([x, ridge(x), crown(x)], 1)
    f, L, X = curve(np.concatenate([col, stay, rid]), 900)
    at = lambda p: L[np.linalg.norm(X - p, axis=1).argmin()]
    return f, [0, at(col[4]), at(col[-1]), at(rid[0]), at(rid[4]), L[-1]]


class Half:
    """one half of the upper: P(a, v)"""
    def __init__(self, F, side):
        self.side = side; E = np.array(OUTER if side > 0 else INNER); f, L, X = curve(E)
        at = lambda x: L[np.abs(X[:, 0] - x).argmin()]
        self.low, self.top = f, None; self.ls = PchipInterpolator(KNOT_A, [0, at(.072), at(.128), at(.213), at(.280), L[-1]])
        self.top, m = top_line(F, side); self.ts = PchipInterpolator(KNOT_A, m)

    def feather(self, a):
        q = self.low(self.ls(a)); t = np.gradient(q, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
        return np.column_stack([q, feather(q[:, 0])]), np.column_stack([t[:, 1], -t[:, 0], 0 * a]) * -self.side   # point, outward

    def __call__(self, a, v):
        """a (n), v (m) → (m, n, 3)"""
        B, out = self.feather(a); T = self.top(self.ts(a)); H = T[:, 2] - B[:, 2]
        g = lambda *k: PchipInterpolator(KNOT_A, k)(a)[:, None]
        inw = T - B; inw[:, 2] = 0; wide = np.linalg.norm(inw, axis=1, keepdims=True); dirn = np.where(wide > 1e-6, -inw / np.maximum(wide, 1e-6), out)
        dirn = unit_(dirn + out * 0.35)
        up = np.array([0, 0, 1.0]); h = H[:, None]
        P1 = B + up * h * g(.42, .45, .40, .42, .46, .50) + out * g(.0045, .0045, .0100, .0085, .0070, .0050)
        # over the vamp and the toe the sheet leaves the ridge along the ridge's own slope, so the halves meet without a crease
        go = dirn * wide * g(0, 0, .30, .56, .60, .72); slope = (crown(T[:, 0] + .001) - crown(T[:, 0] - .001)) / .002; f = ss(.58, .70, a)[:, None]
        P2 = T + go + out * g(.0035, .0010, 0, 0, 0, 0) - up * h * g(.34, .36, .22, .035, .02, .0) * (1 - .6 * f) + up * (go[:, 0] * slope)[:, None] * f
        v = np.asarray(v)[:, None, None]
        return (1 - v) ** 3 * B + 3 * v * (1 - v) ** 2 * P1 + 3 * v * v * (1 - v) * P2 + v ** 3 * T


def unit_(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def grid_normals(P, wrap=False):
    dv = np.gradient(P, axis=0); du = np.gradient(P, axis=1)
    if wrap:
        du = (np.roll(P, -1, 1) - np.roll(P, 1, 1)) / 2
    return unit_(np.cross(du, dv))


def quads(m, n, wrap=False):
    i = np.arange(m * n).reshape(m, n)
    if wrap:
        i = np.concatenate([i, i[:, :1]], 1)
    return np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)


def tris(Q):
    return np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])


# ─── the make-up of the upper, in millimetres on the flat pattern ─────
class Pattern:
    """for points (a, v) of a half: along = mm from the heel, up = mm from the plate, edge = mm down from the top line,
    te = mm along the top line, body = the 3D point"""
    def __init__(self, half, a, v, n=512, m=128):
        A, W = np.linspace(0, 1, n), np.linspace(0, 1, m); P = half(A, W) * 1e3
        up = np.concatenate([np.zeros((1, n)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2), 0)])
        al = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[int(m * .35)], axis=0), axis=1))])
        T = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[-1], axis=0), axis=1))])
        i = a * (n - 1); j = v * (m - 1); i0 = np.minimum(i.astype(int), n - 2); j0 = np.minimum(j.astype(int), m - 2); fi, fj = i - i0, j - j0
        bi = lambda G: ((G[j0, i0].T * (1 - fi) + G[j0, i0 + 1].T * fi) * (1 - fj) + (G[j0 + 1, i0].T * (1 - fi) + G[j0 + 1, i0 + 1].T * fi) * fj).T
        self.a, self.v = a, v; self.up = bi(up); self.along = np.interp(a, A, al); self.edge = np.interp(a, A, up[-1]) - self.up; self.te = np.interp(a, A, T)
        self.len = al[-1]; self.body = bi(P); self.t = (np.interp(KNOT_A[2], A, T), np.interp(KNOT_A[3], A, T))


def rand_height(a):
    """how far the plate's rand climbs the upper (mm)"""
    r = PchipInterpolator([0, .08, .17, .27, .55, .78, .92, 1], [17, 15, 8, 4.5, 4.0, 5.0, 8.0, 9.5])(a)
    for s in STUD_A:
        r = r + 1.8 * bell(a - s, .013)
    return r


STUD_A = (.545, .645, .745, .845)


def eyelets(half):
    """(a, v) of the eyelets: 5.5 mm in from the edge of the stay"""
    a = np.linspace(.418, .625, EYES); A = np.repeat(a, 200); W = np.tile(np.linspace(0.5, 1, 200), EYES)
    e = Pattern(half, A, W).edge.reshape(EYES, 200)
    return a, np.array([np.interp(-5.6, -q, np.linspace(.5, 1, 200)) for q in e])


def eye_marks(half, eyes):
    """the eyelets along the top line, for relief()"""
    P = half(np.linspace(0, 1, 512), [1.0])[0] * 1e3; return np.interp(eyes[0], np.linspace(0, 1, 512), np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]))


def relief(p, swoosh, eyes):
    """height (mm), tint, and the masks of film and tone; swoosh: its mask at these points"""
    a, up, ed, al = p.a, p.up, p.edge, p.along; x, y, z = p.body.T
    m1 = lambda q: np.abs(q % 1 - 0.5) * 2; h = np.zeros(len(a)); t0, t1 = p.t; front = ss(.38, .95, a)
    # knit: fine ribs that sweep down from the eyestay and forward along the foot, bolder toward the toe
    flow = up * 0.80 + 7.5 * np.sin(al / 46 + 0.5) + 0.0011 * (al - 150) ** 2 * 0.5
    ribs = ss(.25, .75, 1 - m1(flow / 3.1)) * (0.55 + 0.45 * ss(.1, .5, m1((al + 0.6 * up) / 5.2))); amp = 0.10 + 0.24 * front
    # overlays of thin film: round the toe, over the heel counter, down the eyestay
    toe = al - (p.len - 34 - 0.16 * up + 5 * np.sin(up / 14)); heel = np.minimum(62 - 0.62 * up - al, 58 - up + 0.12 * al)
    stay = 10.5 + 5 * bell(p.te - t0, 14) - np.hypot(ed, np.maximum(p.te - t1, 0)); stay = np.minimum(stay, (p.te - t0 + 15 - .012 * (ed - 4) ** 2) * .8)
    film = np.maximum.reduce([np.minimum(toe, 60), heel, stay]); on = ss(-.35, .35, film)
    h += ribs * amp * (1 - on) + 0.42 * on - 0.12 * bell(film + .9, .6)
    # a stitched line follows the inside of the overlays and the collar
    thread = np.zeros(len(a)); line = al + 0.7 * up
    for d in (film - 2.0, np.where(a < KNOT_A[2] - .03, ed - 6.5, 9)):
        s = bell(d, .38) * ss(.2, .45, m1(line / 2.3)); h += 0.16 * s - 0.16 * bell(d, .9); thread = np.maximum(thread, s)
    # the padded collar bulges between its edge and that line; the vamp creases where the foot bends
    h += 0.7 * bell(ed - 2.5, 3.2) * (a < KNOT_A[2])
    for c, k, w in ((.655, .5, 1.5), (.690, .65, 1.8), (.725, .4, 1.4)):
        e = (a - c + 0.045 * (1 - p.v) ** 2 * (1 if c < .7 else -.6)) * 330 + 1.2 * np.sin(up / 9 + 40 * c)
        h += ss(.38, .72, p.v) * k * (0.45 * bell(np.abs(e) - 2.4 * w, w) - bell(e, w))
    dark = np.zeros(len(a))
    for e in eyes:
        d = np.hypot(p.te - e, ed - 5.6); h += 0.35 * bell(d - 3.1, .8) - 1.2 * (1 - ss(1.7, 2.4, d)); dark = np.maximum(dark, 1 - ss(1.6, 2.3, d))
    # perforations on the quarter behind the toe, along the ribs
    r = np.floor(up / 4.2); du = ((al + 2.3 * (r % 2)) / 4.6 % 1 - .5) * 4.6; dv = (up / 4.2 - r - .5) * 4.2
    size = 0.85 * ss(p.len - 118, p.len - 100, al) * (1 - ss(p.len - 62, p.len - 48, al)) * ss(8, 14, up) * (1 - ss(30, 42, up)); hole = (1 - ss(size - .3, size + .2, np.hypot(du, dv))) * (size > .3) * (1 - on)
    h -= .3 * hole; dark = np.maximum(dark, .8 * hole)
    h = h * (1 - .75 * swoosh) + .30 * swoosh                          # the swoosh is a welded film: it bridges the ribs
    tone = np.clip(0.5 + 0.5 * (ribs - .5) * (0.5 + 0.5 * front) - 0.35 * front * (1 - on), 0, 1)
    return h, 0.5 + 0.42 * thread - 0.5 * dark, on, tone


# ─── building ─────────────────────────────────────────────────────────
def part(mat, P, N, uv, Q, **k):
    return dict(name=mat, material=mat, P=P.reshape(-1, 3), N=N.reshape(-1, 3), uv=uv.reshape(-1, 2), T=tris(Q), **k)


def surface(half, a, v):
    """points and outward normals of a half on a grid"""
    P = half(a, v); n = grid_normals(P) * half.side * -1
    if (n[len(v) // 3, len(a) // 2] * [0, half.side, .2]).sum() < 0:
        n = -n
    return P, n


def uppers(F, halves, na=150, nv=44):
    a = np.linspace(0, 1, na); v = np.linspace(0, 1, nv) ** 0.95; G = []
    for h in halves:
        P, n = surface(h, a, v)
        # flex creases and the swell of the toe box and the collar are in the mesh as well
        e = lambda c, w: bell((a - c)[None] * 330 + 9 * (1 - v[:, None]) ** 2, w)
        d = -0.9 * e(.672, 2.6) + .45 * e(.655, 3) + .45 * e(.69, 3) - .6 * e(.715, 2.4); P = P + n * (d * ss(.45, .8, v)[:, None] * 1e-3)[..., None]
        # and round the collar it keeps clear of the sock (lower down the sock gives way, see sock_foot)
        out = np.minimum(np.maximum(0, .0042 - F.f(P.reshape(-1, 3))), .003).reshape(nv, na) * ss(.55, .8, v)[:, None] * (1 - ss(.42, .5, a))
        G.append(P + n * gaussian_filter(out, (4, 7))[..., None])
    # both halves sewn together: the toe is blocked smooth over the last, and the normals run on across the seams
    r = a >= KNOT_A[3]
    for at in (np.s_[-1, r], np.s_[:, -1], np.s_[:, 0]):
        G[0][at] = G[1][at] = (G[0][at] + G[1][at]) / 2
    X = np.concatenate([g.reshape(-1, 3) for g in G]); _, first, inv = np.unique(np.round(X * 2e4).astype(int), axis=0, return_index=True, return_inverse=True)
    q = np.concatenate([quads(nv, na), quads(nv, na)[:, ::-1] + nv * na]); W = X[first]; q = inv[q]; q = q[(np.diff(np.sort(q, 1), axis=1) > 0).all(1)]
    f = np.full(len(W), 0.); np.maximum.at(f, inv, np.tile((ss(.80, .92, a)[None] * ss(.12, .35, v)[:, None]).ravel(), 2))
    W = W + (pc.smooth(W, q, 40, .5, fixed=np.where(f <= 0)[0]) - W) * f[:, None]; n = pc.normals(W, q); X, n = W[inv].reshape(2, nv, na, 3), n[inv].reshape(2, nv, na, 3)
    return [turned(h, X[i], n[i] * np.sign((n[i, nv // 3, na // 2] * [0, h.side, .2]).sum()), a, v) for i, h in enumerate(halves)]


def turned(half, P, n, a, v):
    """a half with its top edge rolled in: thick and soft round the collar, thin along the eyestay"""
    nv, na = len(v), len(a)
    t = unit_(P[-1] - P[-2]); nT = n[-1]; rr = np.interp(a, [0, .34, .42, 1], [.0032, .0030, .0010, .0008]); rr[a > KNOT_A[3]] = 0
    roll = [P[-1] + t * (rr * np.sin(f))[:, None] - nT * (rr * (1 - np.cos(f)))[:, None] for f in np.radians([35, 75, 115, 155, 180])]
    roll += [roll[-1] - t * k - nT * .0003 for k in (.004, .013)]; rn = [unit_(t * np.sin(f) + nT * np.cos(f)) for f in np.radians([35, 75, 115, 155, 180])]; rn += [-nT, -nT]
    P2 = np.concatenate([P, np.stack(roll)]); n2 = np.concatenate([n, np.stack(rn)]); m = len(P2)
    uv = np.stack([np.tile(a, (m, 1)), np.tile(np.concatenate([v, 1 - .003 * np.arange(1, 8)])[:, None], (1, na))], -1)
    Q = quads(m, na); col, row = Q[:, 0] % na, Q[:, 0] // na; Q = Q[(row < nv - 1) | (a[np.minimum(col + 1, na - 1)] <= KNOT_A[3])]
    return part('cleat', P2, n2, uv, Q)


def plate(half, na=150):
    a = np.linspace(0, 1, na); B, out = half.feather(a); vv = np.linspace(0, .6, 60); P, n = surface(half, a, vv)
    up = np.concatenate([np.zeros((1, na)), np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2), 0)]) * 1e3; r = rand_height(a); rows = []
    def on(h, off):                                          # a point h mm up the upper, off mm proud of it
        q = np.empty((na, 3))
        for i in range(na):
            k = np.interp(h[i], up[:, i], np.arange(60)); k0 = min(int(k), 58); f = k - k0
            q[i] = P[k0, i] * (1 - f) + P[k0 + 1, i] * f + (n[k0, i] * (1 - f) + n[k0 + 1, i] * f) * off * 1e-3
        return q
    rows += [on(r + .5, -.8), on(r + .2, .5), on(r - .5, 1.25), on(r - 1.6, 1.6), on(r * .55, 1.9), on(r * .2, 1.7)]
    x = B[:, 0]; zb = bottom(x); H = B[:, 2] - zb; z = lambda f: np.column_stack([0 * a, 0 * a, -H * f]); w = np.array([1, 1, 0])
    cen = np.column_stack([x, 0.45 * (np.interp(x, *np.array(OUTER).T) + np.interp(x, *np.array(INNER).T)), zb])
    cen[:, 0] = np.clip(x, .02, .292); inn = unit_(((cen - B) * w))
    rows += [B + out * .0021 + z(.12), B + out * .0013 + z(.30), B + out * .0016 + z(.62), B + out * .0002 + z(.86), B + inn * .0035 + z(.99), B + inn * .008 + z(1.02)]
    edge = rows[-1]
    rows += [edge + (cen - edge) * f * w + [0, 0, .0016 * math.sin(math.pi * f)] for f in (.35, .7, 1.0)]
    G = np.stack(rows); nn = grid_normals(G); nn = nn * np.sign((nn[4, na // 2] * out[na // 2]).sum())
    uv = np.stack([np.tile(a, (len(G), 1)), np.tile(np.arange(len(G))[:, None] / len(G), (1, na))], -1)
    return part('sole', G, nn, uv, quads(len(G), na))


def stud(c, d, ln, wd, tip, chev=1.0):
    """a chevron post with crisp faces and a small bevel at the tip: c = its place under the plate, d = the outline's direction"""
    nrm = np.array([d[1], -d[0], 0]); base = c[2] + .002; H = base - tip
    pr = np.array([(-1, .10), (-.55, -.45 * chev - .1), (0, -.95), (.55, -.45 * chev - .1), (1, .10), (.80, .95), (0, .50 * chev + .45 * (1 - chev) + .1), (-.80, .95)]) * [ln / 2, wd / 2]
    ring = lambda k, z: np.array([c + d * p[0] * k + nrm * p[1] * k for p in pr]) * [1, 1, 0] + [0, 0, z]
    R = [ring(1.34, base), ring(1.10, base - H * .16), ring(.98, base - H * .34), ring(.80, tip + .0011), ring(.70, tip)]
    V, N = [], []
    for lo, hi in zip(R, R[1:]):
        for i in range(8):
            j = (i + 1) % 8; q = np.array([lo[i], lo[j], hi[j], hi[i]]); k = np.cross(q[1] - q[0], q[3] - q[0]); k = unit(k); k = k if k @ ((q.mean(0) - c) * [1, 1, 0]) > 0 or abs(k[2]) > .9 else -k
            V.append(q); N.append(np.tile(k, (4, 1)))
    m = R[-1].mean(0)
    for i in range(0, 8):
        q = np.array([R[-1][i], R[-1][(i + 1) % 8], m, m]); V.append(q); N.append(np.tile([0, 0, -1.0], (4, 1)))
    V, N = np.concatenate(V), np.concatenate(N); return V, N, np.arange(len(V)).reshape(-1, 4)


def studs(halves):
    V, N, Q, k = [], [], [], 0
    def add(h, a, inset, ln, wd, turn=0, chev=1.0):
        nonlocal k
        e = np.array([a - .004, a, a + .004]); B, out = h.feather(e); d = unit((B[2] - B[0]) * [1, 1, 0]); c = B[1] - out[1] * inset; c[2] = bottom(c[0])
        t = math.radians(turn) * h.side; d = np.array([d[0] * math.cos(t) - d[1] * math.sin(t), d[0] * math.sin(t) + d[1] * math.cos(t), 0]) * -h.side
        v, n, q = stud(c, d, ln, wd, -.0012, chev); V.append(v); N.append(n); Q.append(q + k); k += len(v)
    for h in halves:
        for a in STUD_A:
            add(h, a, .0095, .0165, .0105)
        add(h, .075, .0125, .0190, .0125); add(h, .215, .0100, .0175, .0110)
    add(halves[0], .985, .016, .0150, .0100)
    P = np.concatenate(V); return part('stud', P, np.concatenate(N), P[:, :2] * 40, np.concatenate(Q))


def tongue_line(sock):
    """the tongue's middle line, from under the vamp up over the instep and along the front of the sock"""
    z = np.array([.128, .135, .142, .148]); P = sock['P'].reshape(-1, 3); q = P[np.abs(P[:, 1] - .005) < .009]
    top = np.column_stack([[q[np.abs(q[:, 2] - h) < .004, 0].max() for h in z] + np.array([.0056, .0058, .0062, .0072]), 0 * z + .005, z])
    x = np.array([.228, .212, .196, .180, .164, .150]); low = np.column_stack([x, ridge(x), crown(x) - .0042])
    return curve(np.concatenate([low, top[1:]]), 300)


def tongue(sock, n=70, m=21):
    f, L, _ = tongue_line(sock); s = np.linspace(0, L[-1], n); C = f(s); t = unit_(np.gradient(C, axis=0)); nr = unit_(np.cross(t, [0, 1.0, 0])); nr = nr * np.sign(nr[:, :1] + nr[:, 2:3])
    hw = np.interp(s / L[-1], [0, .5, .8, 1], [.018, .021, .0225, .0215]); w = np.linspace(-1, 1, m)
    rows = []
    for i in range(n):
        y = w * hw[i]; e = s[i] / L[-1]; drop = (9.0 + 7.0 * ss(.55, .85, e)) * y * y; pad = .0022 * (1 - w ** 4) * (1 - .55 * ss(.6, .72, e) * bell((L[-1] - s[i]) * 1e3 % 8.5 - 4.2, 1.3))
        # the corners of the free end are rounded off
        back = .009 * ss(.45, 1, np.abs(w)) ** 2 * ss(L[-1] - .03, L[-1], s[i])
        rows.append(f(s[i] - back) + np.array([0, 1.0, 0]) * y[:, None] + nr[i] * (pad - drop)[:, None])
    G = np.stack(rows); nn = grid_normals(G); nn = nn * np.sign(nn[n // 2, m // 2, 2]); th = .0042
    # a rolled edge down both sides and over the top
    side = lambda j, k: [G[:, j] + np.array([0, k * .0009, 0]) - nn[:, j] * th * .4, G[:, j] - nn[:, j] * th]
    G2 = np.concatenate([np.stack(side(0, -1)[::-1], 1), G, np.stack(side(-1, 1), 1)], 1)
    last = G2[-1]; mid = last * [1, 0, 1] + G[-1, m // 2] * [0, 1, 0]; nl = nn[-1, m // 2]; tt = t[-1]
    G2 = np.concatenate([G2, [mid + (last - mid) * k + tt * u - nl * d for k, u, d in ((1, .0010, .0009), (.99, .0009, .0024), (.93, -.003, .0034), (.80, -.010, .0036))]])
    N2 = grid_normals(G2); N2 = N2 * np.sign(N2[n // 2, m // 2, 2])
    uv = np.stack([np.tile(np.linspace(-.024, .024, m + 4), (n + 4, 1)), np.tile(np.concatenate([s, s[-1] + np.arange(1, 5) * .001])[:, None], (1, m + 4))], -1) * 40
    return part('cleatknit', G2, N2, uv, quads(n + 4, m + 4)), (f, L)


def ribbon(path, nrm, wide, thick=.0011, cap=True):
    """a flat lace along a path, nrm = the way its face looks"""
    P = np.asarray(path, float); t = unit_(np.gradient(P, axis=0)); n = unit_(nrm - t * (nrm * t).sum(1, keepdims=True)); b = np.cross(t, n); wide = np.broadcast_to(wide, len(P))
    sec = np.array([(-.5, 0), (-.44, .5), (-.2, .72), (.2, .72), (.44, .5), (.5, 0), (.44, -.5), (-.44, -.5)]); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    G = np.stack([P + b * (x * wide)[:, None] + n * y * thick for x, y in sec], 1)
    Nn = np.stack([unit_(b * nx + n * ny) for nx, ny in ((-1, 0), (-.55, .85), (-.1, 1), (.1, 1), (.55, .85), (1, 0), (.4, -.9), (-.4, -.9))], 1)
    uv = np.stack([np.tile(sec[:, 0] * .006, (len(P), 1)), np.tile(L[:, None], (1, 8))], -1) * 40
    Q = quads(len(P), 8, wrap=True); g = G.reshape(-1, 3)
    k = np.cross(g[Q[0, 1]] - g[Q[0, 0]], g[Q[0, 3]] - g[Q[0, 0]]); Q = Q if k @ Nn.reshape(-1, 3)[Q[0, 0]] > 0 else Q[:, ::-1]
    if cap:
        e = np.arange(8); c = np.array([[e[0], e[1], e[6], e[7]], [e[1], e[2], e[3], e[4]], [e[1], e[4], e[5], e[6]]]); z = (len(P) - 1) * 8; Q = np.concatenate([Q, c[:, ::-1], c + z])
    return part('lace', G, Nn, uv, Q)


def bez(p, n):
    p = np.array(p, float); t = np.linspace(0, 1, n)[:, None]; k = len(p) - 1
    return sum(math.comb(k, i) * t ** i * (1 - t) ** (k - i) * p[i] for i in range(k + 1))


def laces(halves, tg):
    out = []; E = {}
    for h in halves:
        a, v = eyelets(h); P, n = [], []
        for ea, ev in zip(a, v):
            q, m = surface(h, np.array([ea - .004, ea, ea + .004]), np.array([ev - .02, ev, ev + .02])); P.append(q[1, 1]); n.append(m[1, 1])
        E[h.side] = np.array(P), np.array(n)
    up = np.array([0, 0, 1.0]); mid = lambda i, j, k: (E[1][0][i] + E[-1][0][j]) / 2 + up * k
    def cross(i, j, side, lift):                             # from eyelet i on one side over the tongue to eyelet j on the other
        A, nA = E[side][0][i], E[side][1][i]; D, nD = E[-side][0][j], E[-side][1][j]
        o = unit(D - A); return ribbon(bez([A - nA * .0022 - o * .0006, A + nA * .0026, A + o * .006 + nA * .0030, (A + D) / 2 + up * (.0046 + lift), D - o * .006 + nD * .0030, D + nD * .0026, D - nD * .0022 + o * .0006], 15),
                                       np.linspace(0, 1, 15)[:, None] * (nD - nA) + nA + up * .6, .0066)
    out.append(cross(EYES - 1, EYES - 1, 1, -.0014))         # the straight bar over the toe end
    for i in range(EYES - 1):
        out += [cross(i, i + 1, 1, .0010 * (i % 2)), cross(i, i + 1, -1, .0010 * ((i + 1) % 2))]
    # the bow: a knot on the tongue above the top pair, two loops falling to the sides, two tails with their tips
    f, L = tg; s0 = L[-1] * .70; K = f(s0); t = unit(f(s0 + .004) - f(s0 - .004)); nk = unit(np.cross(t, [0, 1.0, 0])); nk = nk * np.sign(nk[0] + nk[2]); K = K + nk * .0052; y = np.array([0, 1.0, 0])
    for sd in (1, -1):
        A, nA = E[sd][0][0], E[sd][1][0]
        out.append(ribbon(bez([A - nA * .002, A + nA * .003, A * .4 + K * .6 + nk * .001, K - nk * .001], 9), np.linspace(0, 1, 9)[:, None] * (nk - nA) + nA, .0062))
        drop = lambda u, w, k: K + y * sd * u - t * w + nk * k
        out.append(ribbon(bez([drop(.001, 0, .0005), drop(.012, -.007, .007), drop(.030, -.002, .007), drop(.039, .012, -.006), drop(.030, .019, -.007), drop(.014, .010, .0005), drop(.001, .001, 0)], 24),
                          nk + y * sd * np.linspace(.1, .9, 24)[:, None] * .6, np.interp(np.linspace(0, 1, 24), [0, .2, .8, 1], [.0042, .0060, .0060, .0042])))
        k = .85 if sd < 0 else 1
        out.append(ribbon(bez([drop(.001, .001, 0), drop(.007, .008, .0045), drop(.017 * k, .021, .002), drop(.024 * k, .036, -.0035), drop(.027 * k, .048 * k, -.009)], 15),
                          nk + y * sd * .35 + 0 * np.zeros((15, 1)), np.interp(np.linspace(0, 1, 15), [0, .15, .86, .9, 1], [.0042, .0058, .0056, .0026, .0024])))
    out.append(ribbon(bez([K - t * .0052 - nk * .0022, K - t * .0042 + nk * .0034, K + t * .0042 + nk * .0034, K + t * .0052 - nk * .0022], 9), np.linspace(-1, 1, 9)[:, None] * t + nk * .8, .0076, .0016))
    # the pull tab: a loop of webbing at the back of the heel
    T = halves[0].top(0.0); T = np.array([T[0], (halves[0].top(0.)[1] + halves[1].top(0.)[1]) / 2, T[2]]); b = np.array([-1.0, 0, 0])
    p = [T + b * o * 1e-3 + up * h * 1e-3 for h, o in ((-17, .2), (-14, 1.0), (-7, 1.9), (0, 2.2), (6, 2.0), (10, .6), (11, -1.8), (9, -4.0), (3, -5.2), (-4, -5.6))]
    g, l, _ = curve(p, 200); q = g(np.linspace(0, l[-1], 22)); tt = np.gradient(q, axis=0); out.append(ribbon(q, np.column_stack([tt[:, 2] * -1, 0 * tt[:, 0], tt[:, 0]]) , .0105, .0009))
    return out


def sock_foot(F, halves, ring, ring_n, uv0, scale, rows=22):
    """the player's sock on from its last ring (M + 1 points, the last = the first): round the ankle and into the shoe"""
    M = len(ring) - 1; c0 = ring[:-1].mean(0); u = np.arange(M + 1) / M; k = np.linspace(0, 1, rows) ; R = [ring]
    dd = unit_((ring - c0) * [1, 1, 0]); c1 = np.array([.070, .004, .068]); r0 = np.linalg.norm((ring - c0) * [1, 1, 0], axis=1)
    hold = ray(F.f, np.tile(c0, (M + 1, 1)), dd); ease = r0 - hold
    # the collar's height all round: below it the sock draws in, out of the way of the shoe
    T = np.concatenate([h.top(h.ts(np.linspace(0, KNOT_A[2], 60))) for h in halves]); az = lambda p: np.arctan2(p[:, 1] - .003, p[:, 0] - .066); o = np.argsort(az(T))
    rim = lambda p: np.interp(az(p), az(T)[o], T[o, 2], period=2 * np.pi)
    for t in k[1:]:
        c = c0 + (c1 - c0) * t; tilt = math.radians(34) * ss(.1, 1, t); d = np.stack([dd[:, 0] * math.cos(tilt), dd[:, 1], dd[:, 0] * math.sin(tilt)], 1)
        r = ray(F.f, np.tile(c, (M + 1, 1)), d, 0, .16); f = np.fft.rfft(r[:-1]); f *= np.exp(-(np.arange(len(f)) / 11.0) ** 2); r = np.fft.irfft(f, M); r = np.append(r, r[0])
        thick = ease * (1 - ss(0, .35, t)) + .0021 * ss(0, .35, t)
        # the knit gathers in front, where the ankle bends
        g = .0011 * bell(dd[:, 0] - 1, .55) * math.sin(t * 34) * ss(.05, .2, t) * (1 - ss(.55, .8, t)); p = c + d * (r + thick + g)[:, None]; R.append(p - d * (.0110 * ss(.002, .013, rim(p) - p[:, 2]))[:, None])
    G = np.stack(R); n = grid_normals(G); q = np.gradient(G[:, :-1], axis=1); nn = unit_(np.cross((np.roll(G[:, :-1], -1, 1) - np.roll(G[:, :-1], 1, 1)), np.gradient(G[:, :-1], axis=0)))
    nn = nn * np.sign((nn[3, 0] * dd[0]).sum()); n = np.concatenate([nn, nn[:, :1]], 1)
    f = (1 - ss(0, .12, k))[:, None, None]; n = unit_(n * (1 - f) + ring_n * f)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(G, axis=0), axis=2).mean(1))]); uv = np.stack([np.tile(u, (rows, 1)), np.maximum(uv0[1] - L[:, None] / uv0[2], .004) + 0 * u], -1)
    return part('socks', G, n, uv, quads(rows, M + 1), uv1=(np.stack([np.tile(u * .36, (rows, 1)), uv0[1] * uv0[2] - L[:, None] + 0 * u], -1) / scale).reshape(-1, 2))


def build_cleat(s, V, N, ank, ring, uv0, scale, ground):
    """V, N: the fine leg mesh of side s; ring: the points, normals and shade of the sock's last kept row, uv0 = (its row, its v, the sock's length)"""
    F = Foot(V, N, ank, SG[s], ground); H = [Half(F, 1), Half(F, -1)]
    parts = uppers(F, H) + [plate(h) for h in H] + [studs(H)]
    sock = sock_foot(F, H, F.into(ring[0]), ring[1] @ F.M.T, uv0, scale); tg, line = tongue(sock); parts += [tg, sock] + laces(H, line)
    # contact shadows inside the shoe itself: under the laces, along the tongue, where the sock goes in
    used = [np.unique(p['T']) for p in parts]
    f = pc.mesh_field(np.concatenate([p['P'][u] for p, u in zip(parts, used)]), np.concatenate([p['N'][u] for p, u in zip(parts, used)]), (-.02, -.06, 0), (.33, .1, .22), .0022)
    for p in parts:
        ao = pc.ambient_occlusion(p['P'], p['N'], f, tmax=.03); ao = np.clip(ao * 1.12, .25, 1) ** (1 if p['material'] == 'socks' else 1.6)
        if p['material'] == 'socks':
            k = ss(0, .35, np.linspace(0, 1, len(ao) // len(ring[2])))[:, None]; ao = (ao.reshape(len(k), -1) * k + ring[2] * (1 - k)).ravel()
        p['color'] = np.stack([ao, 0 * ao, 0 * ao], 1)
        T = p['T']; g = np.cross(p['P'][T[:, 1]] - p['P'][T[:, 0]], p['P'][T[:, 2]] - p['P'][T[:, 0]]); T = np.where((np.einsum('ij,ij->i', g, p['N'][T].sum(1)) < 0)[:, None], T[:, ::-1], T)
        T = T[np.linalg.norm(g, axis=1) > 1e-12]
        p['T'] = T[:, ::-1] if F.flip else T; p['P'] = F.out(p['P']); p['N'] = p['N'] @ F.M
    return parts
