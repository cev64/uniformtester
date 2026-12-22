"""Trace the helmet-only marks (Eagles wing, Vikings horn, Rams horn, Bills streak) from the Commons uniform sheets.

    python3 research/trace_helmet_marks.py [KEY ...]      writes public/logos/<KEY>.png

These marks exist only on the helmets of the sheets in research/uniforms (1500 px wide), about
130 px long. Per mark: crop, split the anti-aliased pixels into the sheet's flat colours, take the
outline of every colour region at sub-pixel accuracy, smooth it between its corners, and fill the
outlines at high resolution. Nothing is added except where the sheet hides the mark behind the
facemask or a rivet, or ends it at the edge of the side view; those parts are the lists TIP to KELLY_IN
below (positions on the sheet). LAR_horn is drawn from curves placed on the real helmet instead.
"""
import json, os, sys, warnings
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from skimage import measure

warnings.filterwarnings('ignore')
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'logos')
K = 10            # upsampling for the outlines
A = np.array


def sheet(team):
    im = Image.open(os.path.join(HERE, 'uniforms', team + '.png')).convert('RGBA')
    w = Image.new('RGBA', im.size, (255, 255, 255, 255)); w.alpha_composite(im)
    return np.asarray(w.convert('RGB')).astype(float)


def unmix(px, cols):
    """share of each flat colour in every pixel (least squares, shares >= 0 and sum 1)"""
    from itertools import combinations
    C = A(cols, float); h, w, _ = px.shape; X = px.reshape(-1, 3)
    best = np.full(len(X), np.inf); share = np.zeros((len(X), len(C)))
    for i in range(len(C)):
        e = ((X - C[i]) ** 2).sum(1); k = e < best
        best[k] = e[k]; share[k] = 0; share[k, i] = 1
    for i, j in combinations(range(len(C)), 2):       # an edge pixel is a mix of two neighbours
        d = C[j] - C[i]; t = np.clip(((X - C[i]) @ d) / (d @ d), 0, 1)
        e = ((X - C[i] - t[:, None] * d) ** 2).sum(1) + 30; k = e < best
        best[k] = e[k]; share[k] = 0; share[k, i] = 1 - t[k]; share[k, j] = t[k]
    return share.reshape(h, w, -1)


def outlines(cov, minarea=3.0, turn=42, sigma=.35):
    """closed smooth outlines (x, y in pixels) of the area where cov > .5"""
    c = np.pad(ndimage.gaussian_filter(cov, sigma), 2)
    up = ndimage.zoom(c, K, order=3, grid_mode=True, mode='nearest')
    out = []
    for q in measure.find_contours(up, .5):
        q = (q[:, ::-1] + .5) / K - 2
        if np.linalg.norm(q[0] - q[-1]) > .3: continue
        q = q[:-1]
        x, y = q.T
        if abs((x * np.roll(y, -1) - y * np.roll(x, -1)).sum()) / 2 < minarea: continue
        out.append(smooth(q, turn))
    return out


def smooth(q, turn, step=.12, reach=1.3, sig=1.5):
    """gaussian smoothing along the curve, cut at the corners so tips stay sharp"""
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([q, q[:1]]), axis=0), axis=1))]
    n = max(24, int(L[-1] / step)); s = np.linspace(0, L[-1], n, endpoint=False)
    p = np.stack([np.interp(s, L, np.r_[q[:, k], q[0, k]]) for k in (0, 1)], 1)
    m = max(1, int(reach / step))
    f, b = np.roll(p, -m, 0) - p, p - np.roll(p, m, 0)
    a = np.degrees(np.abs(np.arctan2(f[:, 0] * b[:, 1] - f[:, 1] * b[:, 0], (f * b).sum(1))))
    peak = (a > turn) & (a == ndimage.maximum_filter1d(a, 2 * m + 1, mode='wrap'))
    cut = np.where(peak)[0]
    if not len(cut):
        return ndimage.gaussian_filter1d(p, sig / step, axis=0, mode='wrap')
    out = []
    for i, j in zip(cut, np.r_[cut[1:], cut[0] + n]):
        seg = p[np.arange(i, j + 1) % n]
        if len(seg) < 5: out.append(seg[:-1]); continue
        # odd reflection keeps both ends where they are
        w = min(sig / step, len(seg) / 5)
        ref = np.vstack([2 * seg[0] - seg[1:][::-1], seg, 2 * seg[-1] - seg[:-1][::-1]])
        out.append(ndimage.gaussian_filter1d(ref, w, axis=0)[len(seg) - 1:2 * len(seg) - 2])
    return np.vstack(out)


# ---- the marks ------------------------------------------------------------------------------
# research/helmet_marks.json holds, per mark, the point of the shell its decal is centred on
# (`at`, as in SPOTS in src/three/helmet.js) and how the sheet's flat side view unrolls onto
# the shell: a cubic map from sheet pixels to metres on the decal, fitted to the positions of
# the same corners on real helmets. LAR and BUF carry their outlines directly, in metres: LAR's are
# curves placed on the real helmet, BUF's (the 2026 "Charge" helmet) come off the sheet by laying its
# side view onto the side of the shell and running the streak on to the centre line at the back.
FIT = json.load(open(os.path.join(HERE, 'helmet_marks.json')))
PX = 1536         # canvas width

# the part of the side view that belongs to the mark: clear of the helmet's outline and facemask
KEEP = {
    'PHI': [(119.5, 58), (124, 47), (140, 30), (170, 22), (205, 22), (228, 20), (238.6, 24.6), (243, 32), (243, 45), (205, 78), (165, 92), (152.5, 85), (147.5, 79.5), (141.5, 74), (140, 73.2), (119.5, 72.8)],
    'MIN': [(97, 40), (103, 26), (118, 18), (140, 18), (165, 29.3), (178, 30.1), (183.5, 30.3), (183.5, 45), (160, 56), (128, 71), (112, 70), (99, 58)],
}
TIP = (199, 27.3)      # the horn's two edges run on to a tip that lies round the back
# the wing runs on under the facemask and the nameplate to the edge of the helmet: its two
# bands at the front, and the dark band's arch over the brow, as they continue on the helmet
ARCH = [(158, 75.1), (155, 72.4), (152.1, 72.0), (148.6, 73.1), (145.2, 75.9), (143.2, 78), (141.6, 80), (140, 83), (139, 88), (143, 88), (145.2, 80.4), (146.75, 78.3), (149, 76.4), (151.8, 75.7), (154.6, 75.9), (157, 77.6)]
UNDER = [(158, 76), (152, 73.5), (145, 78), (141, 84), (139, 89), (147.5, 89), (148.2, 82), (149.8, 80), (152, 79.2), (154, 79.3), (155.3, 80.4), (158, 81.5)]
FRONT = [(153, 73.6), (147, 76.6), (143.4, 80.6), (142, 84), (141, 90), (108, 90), (108, 69), (118, 65), (130, 61.5), (145, 60)]
BAND = [(122, 61.7), (122, 65.8), (115, 69), (108, 71.6), (108, 66.9), (115, 64.7), (119, 63.1)]
EDGE = [(122, 57.6), (122, 64), (108, 70), (108, 62.8), (115, 60.7), (119, 59.2)]
KELLY = [(158, 80), (157, 83), (152, 87), (148, 92), (138, 92), (140, 78), (153, 74)]
KELLY_EDGE = [(122, 60.4), (122, 66), (108, 72), (108, 66), (115, 63.4)]
KELLY_IN = [(152, 70), (151.5, 78), (150, 82), (147, 86), (144, 92), (108, 92), (108, 70), (115, 67.3), (122, 64.5), (130, 62.3), (145, 60)]

MARKS = {
    # key: (sheet, x offset of this helmet, colours: shell first, layers bottom up: (fill, colour numbers))
    'PHI_wing': ('PHI', 0, ['#004851', '#FFFFFF', '#161616', '#B9C9D2'], [('#FFFFFF', (1, 2, 3)), ('#B9C9D2', (3,)), ('#161616', (2,))]),
    'PHI_wing_kelly': ('PHI', 1113, ['#2A8B4E', '#FFFFFF', '#D2D2D2', '#000000'], [('#FFFFFF', (1, 2)), ('#C9CCCE', (2,))]),
    'MIN_horn': ('MIN', 0, ['#4F2683', '#FFFFFF', '#000000', '#FFC82F'], [('#0E0E10', (1, 2, 3)), ('#FFC62F', (3,)), ('#FFFFFF', (1,))]),
    # the winter helmet (x 611) wears the same artwork in purple and grey: recoloured at run time
    'MIN_horn_classic': ('MIN', 919, ['#341264', '#FFFFFF', '#F2B411'], [('#F5B616', (2,)), ('#FFFFFF', (1,))]),
    'MIN_horn_riv': ('MIN', 1226, ['#3C2A55', '#FFFFFF', '#A68A4A'], [('#A6854A', (2,)), ('#F6F2E6', (1,))]),
    'LAR_horn': ('LAR', 0, None, None),
    'BUF_charge': ('BUF', 0, None, None),
}


def warp(fit, q):
    x, y = ((np.asarray(q, float) - fit['centre']) / 60).T
    B = np.stack([x ** i * y ** j for i in range(4) for j in range(4 - i)], 1)
    return B @ A(fit['warp'])


def hexrgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def curve(P, n=400):
    from scipy.interpolate import splprep, splev
    t, _ = splprep(A(P).T, s=0, k=3)
    return np.stack(splev(np.linspace(0, 1, n), t), 1)


def shapes(key):
    """[(colour, outlines, solids), ...] bottom up, in metres on the decal"""
    team, dx, cols, order = MARKS[key]
    fit = FIT[team]
    if team == 'LAR':
        return [('#FFD100', [], [np.vstack([curve(c) for c in fit[k]]) for k in ('band', 'horn')])]
    if team == 'BUF':
        return [('#FFFFFF', [], [A(fit['white'])]), ('#C60C30', [], [A(fit['red'])])]
    x0, y0, x1, y1 = {'PHI': (108, 8, 250, 95), 'MIN': (92, 12, 200, 80)}[team]
    sh = unmix(sheet(team)[y0:y1, x0 + dx:x1 + dx], [hexrgb(c) for c in cols])
    S = 8
    keep = Image.new('L', ((x1 - x0) * S, (y1 - y0) * S))
    ImageDraw.Draw(keep).polygon([((x - x0) * S, (y - y0) * S) for x, y in KEEP[team]], fill=1)
    keep = np.asarray(keep, float).reshape(y1 - y0, S, x1 - x0, S).mean((1, 3))
    sh = np.where((keep < .5)[..., None], np.eye(len(cols))[0], sh)
    out = []
    for n, (col, idx) in enumerate(order):
        raw = [q + [x0, y0] for q in outlines(sh[..., list(idx)].sum(-1))]
        if key == 'PHI_wing':
            solid = [FRONT, UNDER, EDGE] if n == 0 else [ARCH, BAND] if n == 2 else []
        elif key == 'PHI_wing_kelly':
            solid = [KELLY_IN, KELLY, KELLY_EDGE] if n == 0 else [KELLY_IN]
        else:                                         # MIN: the horn and, at home, its dark outline
            solid = [tail(raw)] if n == len(order) - 1 or col == '#0E0E10' else []
        lines = [warp(fit, q) for q in raw]
        out.append((col, lines, [warp(fit, resample(q)) for q in solid]))
    return out


def tail(lines, x=180.5, dx=3):
    """both edges of the horn carried on from x to the tip, leaving in their own direction"""
    q = max(lines, key=len); out = []
    for end in (min, max):
        at = lambda u: end(q[np.abs(q[:, 0] - u) < .25][:, 1])
        p, m = A([x, at(x)]), A([dx, at(x) - at(x - dx)]) / dx
        L = TIP[0] - x; t = np.linspace(0, 1, 40)[:, None]
        e = A([L, -L * (.62 if end is min else 1.05)])
        out.append((2 * t ** 3 - 3 * t ** 2 + 1) * p + (t ** 3 - 2 * t ** 2 + t) * m * L + (3 * t ** 2 - 2 * t ** 3) * A(TIP) + (t ** 3 - t ** 2) * e)
    return np.vstack([out[0], out[1][::-1]])


def resample(q, step=.3):
    q = np.vstack([q, q[:1]]).astype(float)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    s = np.arange(0, L[-1], step)
    return np.stack([np.interp(s, L, q[:, k]) for k in (0, 1)], 1)


def render(key):
    """the decal seen from outside on the player's right (front to the right), centred on `at`"""
    sh = shapes(key)
    ext = np.abs(np.vstack([q for _, a, b in sh for q in a + b])).max(0) * 1.004
    k = PX * 2 / (2 * ext[0]); w, h = PX * 2, int(round(ext[1] * k)) * 2
    im = np.zeros((h, w, 3), np.uint8); alpha = np.zeros((h, w), bool)

    def mask(q):
        m = Image.new('1', (w, h)); ImageDraw.Draw(m).polygon([(w / 2 + x * k, h / 2 - y * k) for x, y in q], fill=1)
        return np.asarray(m)
    for col, lines, solid in sh:
        m = np.zeros((h, w), bool)
        for q in lines: m ^= mask(q)
        for q in solid: m |= mask(q)
        m = ndimage.gaussian_filter(np.pad(m, 9).astype(np.float32), 3.5)[9:-9, 9:-9] > .5     # soften the joins
        im[m] = hexrgb(col); alpha |= m
    # colour runs on under the transparent part, so edges blend without a fringe
    i = ndimage.distance_transform_edt(~alpha, return_distances=False, return_indices=True)
    im = im[tuple(i)]
    rgb = im.reshape(h // 2, 2, w // 2, 2, 3).astype(float).mean((1, 3))
    a = alpha.reshape(h // 2, 2, w // 2, 2).astype(float).mean((1, 3))
    return Image.fromarray(np.dstack([rgb, a * 255]).round().astype(np.uint8), 'RGBA'), 2 * ext[0]


if __name__ == '__main__':
    for key in sys.argv[1:] or MARKS:
        im, size = render(key)
        im.quantize(255, method=2).save(os.path.join(OUT, key + '.png'), optimize=True)
        print(f"{key}: {im.size}, {size:.3f} m wide, at {FIT[MARKS[key][0]]['at']}")
