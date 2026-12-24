"""
Paints the athlete's skin: skin_tone.webp and skin_relief.webp, laid out as in player_arms.py.

  python3 tools/skin_maps.py --cache <build_player's cache> --photo <MakeHuman skin photo> --out public/models

skin_tone holds what skin colour is made of rather than a colour, so one map serves every tone (skinMaterial in
body.js turns it into one): red = pigment and shade, green = blood under the skin, blue = hair, each .5 / .5 / 0
where nothing is special. skin_relief is the fine relief (veins, creases, lip and lid lines) as the change of
the surface normal, in the model's own axes. The face's colouring comes from a MakeHuman CC0 skin photo
(young_caucasian_male2 in the system assets pack); the rest is painted here in three dimensions on the body.
Run it again after changing player_arms.py or the face.
"""
import argparse, math, os, pickle
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.interpolate import make_interp_spline
from scipy.spatial import cKDTree
import bpy
import player_arms as pa
import player_cloth as pc
import player_garments as pg
import player_parts as pp
from player_cloth import ss

ap = argparse.ArgumentParser()
ap.add_argument('--cache', required=True)
ap.add_argument('--photo', required=True)
ap.add_argument('--out', default='public/models')
args = ap.parse_args()
Image.MAX_IMAGE_PIXELS = None
load = lambda n: pickle.load(open(os.path.join(args.cache, n + '.pkl'), 'rb'))
B = load('body'); B['verts'], B['arms'] = load('arms'); R = pg.Rig(B['J'])
S, H = pa.ATLAS, pa.ATLAS // 2
rng = np.random.default_rng(12)
pig, blood, hair = np.zeros((S, S)), np.zeros((S, S)), np.zeros((S, S))
bump = np.zeros((S, S, 3)); done = np.zeros((S, S), bool)
RELIEF = 1.25                       # range of the relief map: normal change = (rgb - .5) * RELIEF * 2 (body.js)


def noise(P, size, seed, stretch=(1, 1, 1)):
    """smooth noise over space, about -1..1, `size` metres from one blob to the next"""
    g = np.random.default_rng(seed).normal(size=(48, 48, 48)); g = ndimage.gaussian_filter(g, 0.7, mode='wrap'); g /= g.std() * 2
    X = (P * np.asarray(stretch) / size).reshape(-1, 3).T
    return ndimage.map_coordinates(g, X, order=1, mode='grid-wrap').reshape(P.shape[:-1])


def relief(P, h, wrap=False):
    """how the normal of the surface P[y, x] turns when it is raised by h"""
    pad = lambda a: np.concatenate([a[:, -2:], a, a[:, :2]], 1) if wrap else a
    P, h = pad(P), pad(h)
    n = lambda X: (lambda c: c / np.maximum(np.linalg.norm(c, axis=-1, keepdims=True), 1e-12))(np.cross(np.gradient(X, axis=0), np.gradient(X, axis=1)))
    N = n(P); d = n(P + N * h[..., None]) - N
    return (d[:, 2:-2] if wrap else d), (N[:, 2:-2] if wrap else N)


def strokes(img, a, b, val, width):
    """soft hairs from a to b (pixels), drawn at 4 x"""
    from PIL import ImageDraw
    K = 4; im = Image.new('L', (img.shape[1] * K, img.shape[0] * K)); d = ImageDraw.Draw(im)
    for p, q, v in zip(a * K, b * K, val):
        d.line([tuple(p), tuple(q)], fill=int(v * 255), width=max(1, round(width * K)))
    np.maximum(img, np.asarray(im.resize((img.shape[1], img.shape[0]), Image.BOX), float) / 255, out=img)


def dots(shape, xy, val, r):
    """small soft spots at xy (pixels)"""
    a = np.zeros(shape); ij = np.clip(xy[:, ::-1].astype(int), 0, np.array(shape) - 1); np.maximum.at(a, (ij[:, 0], ij[:, 1]), val)
    return ndimage.gaussian_filter(a, r) * 2 * np.pi * r * r


# ─── arms ─────────────────────────────────────────────────────────────
# veins: (distance along the arm in metres from the shoulder, or from the elbow for 'f'; angle in degrees, 0 = outside,
# 90 = front, 180 = inside, 270 = back), then half width and height in mm
VEINS = [
    ([('f', .29, 96), ('f', .23, 74), ('f', .17, 62), ('f', .11, 66), ('f', .05, 74), ('u', .285, 66), ('u', .24, 44), ('u', .19, 36), ('u', .13, 34), ('u', .07, 40)], 1.9, 1.05),
    ([('f', .27, 40), ('f', .21, 34), ('f', .15, 28), ('f', .10, 40), ('f', .055, 72)], 1.6, .8),
    ([('f', .055, 73), ('f', .025, 94), ('u', .30, 118), ('u', .27, 140)], 1.9, .7),
    ([('f', .25, 124), ('f', .18, 116), ('f', .11, 120), ('f', .06, 108), ('f', .025, 95)], 1.6, .5),
    ([('f', .26, 205), ('f', .19, 186), ('f', .12, 172), ('f', .05, 158), ('u', .285, 146), ('u', .23, 158), ('u', .16, 165)], 1.9, .6),
    ([('f', .02, 96), ('u', .285, 90), ('u', .245, 84), ('u', .205, 92), ('u', .165, 82), ('u', .125, 76), ('u', .09, 66)], 1.6, .9),
    ([('u', .205, 92), ('u', .18, 108), ('u', .15, 112)], 1.2, .55),
    ([('f', .21, 34), ('f', .185, 8), ('f', .15, 352), ('f', .11, 345)], 1.3, .6),
    ([('f', .17, 62), ('f', .145, 84), ('f', .11, 96), ('f', .08, 112)], 1.2, .55),
    ([('f', .25, 330), ('f', .215, 345), ('f', .19, 5)], 1.2, .5),
]


def paint_arm(s):
    arm = B['arms'][s]; x0 = 0 if s == 'L' else H
    ts = pa.ARM_T[0] + (np.arange(H) + 0.5) / H * (pa.ARM_T[1] - pa.ARM_T[0]); q = (np.arange(H) + 0.5) / H
    P, _, A = arm.strip(ts, q); T = np.broadcast_to(ts[:, None], A.shape); deg = np.degrees(A); el = arm.L1
    near = lambda d0: np.abs((deg - d0 + 180) % 360 - 180)
    h, p, b, f = (np.zeros((H, H)) for _ in range(4))
    # veins: the nearest point of the drawn paths, which wander a little
    pts, prof = [], []
    r2 = np.random.default_rng(3 if s == 'L' else 8)
    for path, w, up in VEINS:
        t = np.array([v + (el if k == 'f' else 0) for k, v, _ in path]); a = np.unwrap(np.radians([v for *_, v in path]))
        a = a + np.radians(r2.uniform(-7, 7)) + np.radians(r2.uniform(-5, 5, len(a)))
        k = np.linspace(0, len(t) - 1, 500); i = np.arange(len(t))
        sp = lambda y: make_interp_spline(i, y, k=min(3, len(i) - 1))(k)
        t, a = sp(t), sp(a)
        l = np.linspace(0, 1, 500); wob = sum(r2.uniform(.4, 1) / n * np.sin(2 * np.pi * n * l + r2.uniform(0, 6)) for n in (2, 3, 6))
        a = a + wob * 0.0030 / 0.045
        c, _, o, fr = arm.frame(t); X = c + (o * np.cos(a)[:, None] + fr * np.sin(a)[:, None]) * arm.at(t, a % (2 * np.pi))[:, None]
        k = np.minimum(1, np.minimum(l, 1 - l) * 9) * (0.62 + 0.38 * np.sin(l * 13 + r2.uniform(0, 6)))
        pts.append(X); prof.append(np.stack([np.full(500, w), up * k], 1))
    pts, prof = np.concatenate(pts), np.concatenate(prof)
    d, i = cKDTree(pts).query(P.reshape(-1, 3), distance_upper_bound=0.02); i = np.minimum(i, len(pts) - 1); d = np.minimum(d, 0.02)
    w, up = prof[i, 0] / 1000, prof[i, 1]
    vein = (up * np.exp(-(d / w) ** 2)).reshape(H, H); wide = (up * np.exp(-(d / (2.1 * w)) ** 2)).reshape(H, H)
    h += vein * 0.00085; b -= 0.10 * wide; p += 0.035 * wide
    # fibres of the muscles showing through the thin skin
    along = (T / 0.085, deg / 7.5)
    g = ndimage.gaussian_filter(rng.normal(size=(40, 48)), 0.6, mode='wrap'); g /= g.std() * 2
    fib = ndimage.map_coordinates(g, [along[0] * 6 % 40, along[1] + 1.2 * np.sin(T * 30)], order=3, mode='grid-wrap')
    h += 0.00016 * fib * ss(0, 1, 0.5 + noise(P, 0.05, 1))
    # creases: the fold in front of the elbow, wrinkled loose skin over its point
    for dt, k, amp, half in ((-0.004, 1.0, 0.6, 50), (0.011, 0.4, 0.22, 34)):
        line = el + dt + 0.007 * k * np.cos(np.radians(near(92)) * 1.4) + 0.0026 * noise(P, 0.014, 5)
        c = np.exp(-((T - line) / 0.0013) ** 2) * (1 - ss(half * 0.35, half, near(92))); h -= 0.001 * amp * c; p += 0.07 * c; b += 0.12 * c
    pt = arm.frame(np.array([el]))[0][0]; back = (1 - ss(14, 44, near(272))) * np.exp(-((T - el + 0.006) / 0.017) ** 2)
    y = (T - el) / 0.0058 + 1.3 * noise(P, 0.015, 9) + 0.5 * noise(P, 0.005, 13) + 0.0009 * near(272) ** 1.6
    fold = np.abs((y % 1) - 0.5) * 2; h -= 0.00034 * back * (0.6 + 0.4 * noise(P, 0.007, 14)) * np.exp(-((1 - fold) / 0.24) ** 2); p += 0.09 * back * np.exp(-((1 - fold) / 0.3) ** 2)
    p += 0.12 * back; b += 0.28 * back
    # colour: tanned outside, paler inside, blotches, freckles, a few moles
    p += 0.11 * np.cos(np.radians(deg - 350)) + 0.05 * ss(0.12, 0.45, T) - 0.02
    p += 0.030 * noise(P, 0.034, 2) + 0.040 * noise(P, 0.011, 3) + 0.050 * noise(P, 0.0042, 4)
    b += 0.06 * noise(P, 0.028, 6) + 0.07 * noise(P, 0.009, 7) + 0.09 * noise(P, 0.0035, 8) + 0.10 * ss(el, el + 0.25, T)
    # the hollows between the muscles are a shade darker, their bellies catch more light
    rad = arm.at(T.ravel(), A.ravel()).reshape(H, H); px = np.array([(ts[1] - ts[0]), 0.4 / H])
    wide = sum(ndimage.gaussian_filter(rad, r / px, mode=('nearest', 'wrap')) - rad for r in (0.006, 0.013)); p += np.clip(0.19 * np.tanh(wide / 0.0028), None, 0.10)         # (more than this reads as a bruise)
    n = 420; fi, fj = rng.integers(0, H, n), rng.integers(0, H, n); keep = rng.random(n) < 0.35 + 0.65 * (np.cos(A[fi, fj]) > 0)
    size = rng.gamma(4, 0.00022, n); dark = rng.uniform(0.05, 0.22, n); size[:4], dark[:4], keep[:4] = 0.0015, 0.75, True
    d, i = cKDTree(P[fi[keep], fj[keep]]).query(P.reshape(-1, 3), distance_upper_bound=0.006); i = np.minimum(i, keep.sum() - 1)
    p += (dark[keep][i] * np.exp(-(np.minimum(d, 1) / size[keep][i]) ** 2)).reshape(H, H)
    # hair of the forearm: thin, lying toward the hand and the little finger
    n = 6000; t = el - 0.05 + rng.random(n) * 0.31; a = rng.random(n); ok = rng.random(n) < (0.22 + 0.78 * ss(-0.5, 0.5, np.cos(2 * np.pi * (a if s == 'L' else 1 - a) + np.pi + np.radians(20)))) * ss(el - 0.05, el + 0.05, t)
    t, a = t[ok], a[ok]; ln = rng.uniform(0.006, 0.013, len(t)); lean = rng.normal(-0.55 if s == 'L' else 0.55, 0.28, len(t))
    y0, x_ = (t - ts[0]) / (ts[1] - ts[0]), a * H; mm = 1 / (ts[1] - ts[0])
    strokes(f, np.stack([x_, y0], 1), np.stack([x_ + ln * mm * lean * 1.2, y0 + ln * mm], 1), rng.uniform(0.2, 0.68, len(t)), 0.45)
    # the follicles show as fine reddish points
    n = 52000; g = dots((H, H), rng.random((n, 2)) * H, rng.uniform(0.3, 1, n), 0.8); p += 0.14 * g; b += 0.12 * g; h -= 0.00003 * g
    p += 0.055 * noise(P, 0.0015, 15); b += 0.09 * noise(P, 0.0018, 16)
    # follicles: the grain of skin seen close
    h += 0.00005 * noise(P, 0.0022, 10) + 0.00008 * noise(P, 0.0055, 11)
    return x0, P, h, p, b, f


for s in 'LR':
    x0, P, h, p, b, f = paint_arm(s); w = np.s_[:H, x0:x0 + H]
    d, N = relief(P, h, wrap=True); c = P - B['arms'][s].frame(pa.ARM_T[0] + (np.arange(H) + 0.5) / H * (pa.ARM_T[1] - pa.ARM_T[0]))[0][:, None]
    if np.einsum('...k,...k', N, c).mean() < 0: d, _ = relief(P, -h, wrap=True); d = -d
    # skin in a groove is a little darker, on a ridge a little lighter
    q = ndimage.gaussian_filter(h, 4, mode=('nearest', 'wrap')) - h; p = p + np.clip(q / 0.0006, -0.10, 0.22)
    pig[w], blood[w], hair[w], bump[w], done[w] = p, b, f, d, True

# ─── head and neck ────────────────────────────────────────────────────
m = pp.skin(R, B)[0]; Pv, Nv, Uv, Tv = m['P'], m['N'], m['uv'], m['T']
px = np.stack([Uv[:, 0] * S, (1 - Uv[:, 1]) * S], 1)
buf = np.zeros((S, S, 6)); cov = np.zeros((S, S), np.uint8)
order = np.argsort(-np.linalg.norm(Pv[Tv].mean(1) - [0, Pv[:, 1].min(), Pv[:, 2].mean()], axis=1))
pc._raster(Tv[order], px[Tv[order]], np.concatenate([Pv, Nv], 1)[Tv[order]], S, S, buf, cov)
on = cov > 0; on[:H] = False
i = ndimage.distance_transform_edt(~on, return_distances=False, return_indices=True); buf = buf[i[0], i[1]]
P, N = buf[H:, :, :3], buf[H:, :, 3:]; on = on[H:]
eye = {s: np.array(R.J[f'eye.{s}']['head']) for s in 'LR'}; ez = (eye['L'][2] + eye['R'][2]) / 2
face = (np.arange(S) < pa.FACE_W + 4)[None] & (P[..., 2] > R.SHZ)
X, Y, Z = P[..., 0], P[..., 1], P[..., 2] - ez; ax = np.abs(X)
h = np.zeros((H, S)); f = np.zeros((H, S))
p = 0.030 * noise(P, 0.030, 2) + 0.035 * noise(P, 0.010, 3) + 0.05 * noise(P, 0.0035, 4)
b = 0.06 * noise(P, 0.026, 6) + 0.08 * noise(P, 0.008, 7) + 0.09 * noise(P, 0.003, 8)
# the photo, as pigment and blood relative to its own average
im = Image.open(args.photo).convert('RGB'); W0, H0 = im.size; u, v, w, l = pa.FACE
im = im.crop((round(u * W0), round(v * H0), round((u + w) * W0), round((v + l) * H0))).transpose(Image.TRANSPOSE).resize((pa.FACE_W, H), Image.LANCZOS)
lin = (np.asarray(im, float) / 255) ** 2.2; cheek = (Z < -0.02) & (Z > -0.06) & (ax > 0.03) & (ax < 0.05) & (Y < -0.08) & on
lr = -np.log(np.maximum(lin, 0.004) / lin[cheek[:, :pa.FACE_W]].mean(0))
K = np.array([[0.55, 0.85, 1.1], [-0.05, 0.62, 0.46]]); q = lr @ np.linalg.pinv(K)
pw = ss(-0.155, -0.105, Z)[:, :pa.FACE_W]
bag = np.exp(-((ax - 0.031) / 0.015) ** 2 - ((Z + 0.015) / 0.008) ** 2)[:, :pa.FACE_W]; q[..., 0] -= 0.75 * bag * np.maximum(ndimage.gaussian_filter(q[..., 0], 4), 0)
detail = q[..., 0] - ndimage.gaussian_filter(q[..., 0], 5)
p[:, :pa.FACE_W] += pw * np.clip(q[..., 0], -0.3, 1.6) * 0.7; b[:, :pa.FACE_W] += pw * np.clip(q[..., 1], -0.15, 1.0) * 0.6
h[:, :pa.FACE_W] -= pw * np.clip(detail, -0.15, 0.15) * 0.0005
# blood in the nose, cheeks and ears, a tanned forehead
spot = lambda x, z, r: np.exp(-(((ax - x) ** 2 + (Z - z) ** 2) / r ** 2)) * (Y < eye['L'][1] + 0.05)
b += 0.24 * spot(0, -0.043, 0.016) + 0.20 * spot(0.043, -0.035, 0.022) + 0.08 * spot(0.02, 0.05, 0.04)
b += 0.35 * ss(0.066, 0.075, ax) * (np.abs(Z + 0.02) < 0.05)
p += 0.06 * spot(0, 0.055, 0.05) - 0.05 * ss(-0.07, -0.13, Z)
# lines: brow, corner of the eye, cheek fold, neck
def line(pts, w, d, both=True):
    global h, p
    pts = np.array(pts); k = np.linspace(0, len(pts) - 1, 200); c = np.stack([np.interp(k, np.arange(len(pts)), ndimage.gaussian_filter1d(pts[:, j], 0.4, mode='nearest')) for j in (0, 1)], 1)
    dist, i = cKDTree(c).query(np.stack([ax if both else X, Z], -1).reshape(-1, 2), distance_upper_bound=0.012); i = np.minimum(i, 199)
    e = np.minimum(1, np.minimum(k, k[-1] - k) * 1.6)[i]; g = (e * np.exp(-(np.minimum(dist, 1) / w) ** 2)).reshape(X.shape) * (Y < eye['L'][1] + 0.035)
    h = h - d * g; p = p + 170 * d * g
wob = lambda: rng.normal(0, 0.0006)
for z0, a_ in ((0.043, .00016), (0.053, .00020), (0.063, .00016)):
    line([(x, z0 + wob() + 0.004 * math.sin(x * 28 + 0.6)) for x in np.linspace(0, 0.048, 9)], 0.0011, a_)
for dz in (-0.005, 0.0, 0.006):
    line([(0.0475 + 0.0035 * j, -0.004 + dz * (0.35 + 0.33 * j) + wob()) for j in range(4)], 0.0007, .00022)
line([(0.0185, -0.043), (0.0235, -0.050), (0.0275, -0.059), (0.0295, -0.068)], 0.0021, .00055)
line([(0.018, -0.0125), (0.024, -0.0175), (0.032, -0.0195), (0.041, -0.0170)], 0.0012, .00030)
line([(0.006, 0.0185), (0.0065, 0.0245), (0.0085, 0.029)], 0.0011, .00028)
# lids: a wet pink rim, the lashes' dark roots along it, shade in the fold above
for s, sg in pg.SG.items():
    E = np.array(R.J[f'eye.{s}']['head']); xs, hi, lo = pp.lid_line(Pv, Tv, E, sg); o, up = (X - E[0]) * sg, P[..., 2] - E[2]
    front = (Y < E[1] - 0.004) & (np.abs(o) < 0.03) & (np.abs(up) < 0.03); q2 = np.stack([o, up], -1)[front]
    d1, d2 = np.full(X.shape, 1.0), np.full(X.shape, 1.0)
    d1[front], d2[front] = (cKDTree(np.stack([np.linspace(xs[0], xs[-1], 400), np.interp(np.linspace(xs[0], xs[-1], 400), xs, z)], 1)).query(q2)[0] for z in (hi, lo))
    inner = ss(-0.0155, -0.010, o); f = np.maximum(f, (1 - ss(0.0003, 0.0013, d1)) * 0.9 * inner); f = np.maximum(f, (1 - ss(0.0003, 0.0010, d2)) * 0.32 * inner)
    b += 0.40 * (1 - ss(0.0005, 0.0018, np.minimum(d1 * 1.6, d2)))
    k = np.exp(-((o - 0.001) / 0.014) ** 2 - ((up + 0.0140) / 0.0060) ** 2); p += 0.03 * k; b += 0.22 * k + 0.10 * np.exp(-(d1 / 0.0040) ** 2) * (up > 0)
# hair: brows, and the beard a day after shaving
tree_ok = on & face; ij = np.argwhere(tree_ok); Pp = P[tree_ok]; T2 = cKDTree(Pp)
def uv_at(Q):
    d, i = T2.query(Q); return ij[i][:, ::-1].astype(float) + 0.5, d, i
for s, sg in pg.SG.items():
    n = 760; t = rng.random(n) ** 0.95; off = (rng.random(n) + rng.random(n) - 1) * 0.55
    x = eye[s][0] + sg * (-0.0155 + 0.0390 * t); th = 0.0080 * (1 - 0.70 * t) * (0.55 + 0.45 * ss(0, .22, t))
    z = eye[s][2] + 0.0152 + 0.0044 * np.sin(np.pi * np.minimum(1, t * 1.15)) - 0.0050 * t * t
    front = Pp[:, 1] < eye[s][1] + 0.02; T1 = cKDTree(Pp[front][:, [0, 2]]); I1 = ij[front]
    ang = np.radians(74 - 66 * np.minimum(1, t * 1.7) + rng.normal(0, 9, n)) * np.where(off > 0.18, 0.4, 1); ln = rng.uniform(0.0040, 0.0078, n) * (1 - 0.3 * t)
    a = np.stack([x, z + off * th], 1); e = a + np.stack([sg * np.cos(ang), np.sin(ang) * np.where(off > 0.22, -0.2, 1)], 1) * ln[:, None]
    A_, E_ = (I1[T1.query(k)[1]][:, ::-1] + 0.5 for k in (a, e)); g = np.zeros((H, S))
    strokes(g, A_, E_, rng.uniform(0.75, 1, n) * (1 - 0.15 * t) * (0.6 + 0.4 * ss(0, 0.12, t)), 1.0); g = np.maximum(g, 0.62 * ndimage.gaussian_filter(g, 3)); f = np.maximum(f, g)
    h += 0.00018 * ndimage.gaussian_filter(g, 1)
jaw = ss(-0.048, -0.062, Z) * ss(-0.122, -0.098, Z) * ss(0.030, -0.030, Y - eye['L'][1] - 0.035) * (1 - 0.55 * np.exp(-((ax - 0.040) / 0.012) ** 2 - ((Z + 0.058) / 0.012) ** 2))
side = np.exp(-((ax - 0.071) / 0.012) ** 2) * ss(0.012, -0.012, Z) * ss(-0.10, -0.06, Z) * (np.abs(Y - eye['L'][1] - 0.055) < 0.035)
lips = np.zeros((H, S)); lips[:, :pa.FACE_W] = ss(0.35, 0.65, ndimage.gaussian_filter(q[..., 1], 3)) * (np.abs(X[:, :pa.FACE_W]) < 0.03) * (Z[:, :pa.FACE_W] < -0.055)
beard = np.clip(jaw + side, 0, 1) * (1 - lips) * face * on
n = 60000; k = rng.choice(len(Pp), n, p=beard[tree_ok] / beard[tree_ok].sum()); a = ij[k][:, ::-1] + rng.random((n, 2)); e = a + rng.normal(0, 1, (n, 2)) * [1.6, 1.6] + [0, 0.4]
g = np.zeros((H, S)); strokes(g, a, e, rng.uniform(0.35, 0.95, n) * np.sqrt(beard[tree_ok][k]), 0.42); g = np.maximum(g * 0.8, 0.16 * beard * (0.8 + 0.4 * noise(P, 0.012, 21))); f = np.maximum(f, g)
h += 0.00004 * ndimage.gaussian_filter(g, 0.6) + 0.00006 * noise(P, 0.0016, 22) * face + 0.00007 * noise(P, 0.005, 23)
# pores, widest on the nose and the cheeks beside it
n = 90000; g = dots((H, S), rng.random((n, 2)) * [S, H], rng.uniform(0.2, 1, n), 0.75) * face * (1 - lips) * (0.45 + 0.75 * spot(0.012, -0.036, 0.024) + 0.2 * noise(P, 0.02, 25)); p += 0.17 * g; b += 0.12 * g; h -= 0.00006 * g
p += 0.045 * noise(P, 0.0013, 26); b += 0.07 * noise(P, 0.0016, 27)
# lips: fine upright folds
h += 0.00012 * lips * noise(P, 0.0016, 24, (1, .25, .25))
d, Nn = relief(P, h)
if np.einsum('...k,...k', Nn[on], N[on]).mean() < 0: d, _ = relief(P, -h); d = -d
edge = ndimage.binary_erosion(on, iterations=2); d[~edge] = 0; d[:, pa.FACE_W + 4:] = 0           # the strip at the base of the neck is too coarse for relief
w = np.s_[H:]; pig[w], blood[w], hair[w], bump[w], done[w] = p, b, f, d, on

# ─── out ──────────────────────────────────────────────────────────────
i = ndimage.distance_transform_edt(~done, return_distances=False, return_indices=True)
g8 = lambda a: np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)
tone = np.stack([g8(0.5 + 0.5 * pig), g8(0.5 + 0.5 * blood), g8(hair)], -1)[i[0], i[1]]
bump = np.stack([bump[..., 0], bump[..., 2], -bump[..., 1]], -1)                  # the model's axes: y up, z to the front
hair_corner = np.s_[-14:, -14:]; tone[hair_corner] = (128, 128, 255)           # for the lashes
rel = g8(0.5 + bump / (2 * RELIEF))[i[0], i[1]]
for name, a, ql in (('skin_tone', tone, 82), ('skin_relief', rel, 82)):
    path = os.path.join(args.out, name + '.webp'); Image.fromarray(a).save(path, quality=ql, method=6)
    print(path, os.path.getsize(path) // 1024, 'KB')
