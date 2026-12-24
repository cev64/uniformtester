"""
Bakes the detail maps of the gloves and the cleats:  python3 tools/gear_maps.py --mh <makehuman/data> [--only glove|cleat]

  public/models/glove_n.webp   r, g normal; b 0.5 plain, less in grooves and holes, more on the stitching's thread
  public/models/glove_m.webp   r palm, g strips between the fingers, b moulded ribs
  public/models/cleat_n.webp, cleat_m.webp   the same for the shoe's upper (see cleat.py)

The maps hang on the uv layout and on the hand's rest pose, not on the player's pose: run this again only when
glove.py, cleat.py or the MakeHuman hand change.
"""
import argparse, os, sys
import numpy as np
import numba as nb
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import player_body, player_cloth as pc, glove

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models')


@nb.njit(cache=True)
def raster(uv, A, n):
    """triangles uv (m, 3, 2) in pixels, corner data A (m, 3, k) → image (n, n, k) and coverage"""
    I = np.zeros((n, n, A.shape[2])); C = np.zeros((n, n), np.bool_)
    for t in range(len(uv)):
        (ax, ay), (bx, by), (cx, cy) = uv[t]
        det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(det) < 1e-12:
            continue
        for y in range(max(0, int(min(ay, by, cy) - .5)), min(n, int(max(ay, by, cy) + 1.5))):
            for x in range(max(0, int(min(ax, bx, cx) - .5)), min(n, int(max(ax, bx, cx) + 1.5))):
                px, py = x + .5 - ax, y + .5 - ay
                v = (px * (cy - ay) - (cx - ax) * py) / det; w = ((bx - ax) * py - px * (by - ay)) / det; u = 1 - v - w
                if min(u, v, w) >= -1e-3:
                    C[y, x] = True
                    I[y, x] = u * A[t, 0] + v * A[t, 1] + w * A[t, 2]
    return I, C


def spread(I, C):
    """colours run on past the edges of the islands"""
    i = ndimage.distance_transform_edt(~C, return_distances=False, return_indices=True)
    return I[tuple(i)]


def normal_map(H, mm, strength=1.0):
    """height (mm) → tangent-space normal; mm = millimetres per pixel (the image runs down, v up)"""
    gy, gx = np.gradient(H); n = np.stack([-gx / mm * strength, gy / mm * strength, np.ones_like(H)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def save(name, I, q):
    I = np.round(np.clip(I, 0, 1) * 255).astype(np.uint8); p = os.path.join(OUT, name)
    Image.fromarray(I).save(p, quality=q, method=6); print(name, I.shape, os.path.getsize(p) // 1024, 'KB')


def bake_glove(mh, n=1024, over=2):
    pose, player_body._pose = player_body._pose, lambda rig: None
    B = player_body.build_body(mh); player_body._pose = pose
    _, X, Q, U = glove.hand_mesh(B, 'L', 3)
    N = pc.normals(pc.smooth(X, Q, 24, 0.5), Q); m = n * over
    T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]); u = np.concatenate([U[:, [0, 1, 2]], U[:, [0, 2, 3]]])
    I, C = raster(np.stack([u[..., 0] * m, (1 - u[..., 1]) * m], -1), np.concatenate([X, N], 1)[T], m)
    # evaluated per pixel, a little past the islands' edges
    I = spread(I, C); near = ndimage.distance_transform_edt(~C) < 14 * over; k = np.where(near)
    P, N = I[k][:, :3], I[k][:, 3:]; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    q = glove.rest_at(B, 'L', P, N)
    def img(a, bg=0.):
        O = np.full((m, m), float(bg)); O[k] = a; return O
    e = lambda ax: np.linalg.norm(np.gradient(I[..., :3], axis=ax), axis=-1) * 1e3
    fill = lambda A: ndimage.gaussian_filter(np.where(C, A, 0), 6) / np.maximum(ndimage.gaussian_filter(C.astype(float), 6), 1e-6)
    mm = np.clip(fill(np.sqrt(e(0) * e(1))), 0.05, 2)                       # millimetres per pixel
    print('mm per texel', np.round(np.percentile(mm[C], [5, 50, 95]) * over, 2))
    def true(d):                                                            # a field's own slope makes it a distance
        D = img(d, -9); g = np.hypot(*np.gradient(ndimage.gaussian_filter(D, 2))) / mm
        return D[k] / np.clip(fill(np.where(np.abs(D) < 6, g, 1)), 0.2, 2.5)[k]
    pd, fd, bd = (true(d) for d in glove.panels(q))
    h, thread, rib, hole = glove.relief(q, pd, bd); H = img(h); nm = normal_map(H, mm)
    tint = 0.5 + 0.45 * img(thread) - np.clip(ndimage.gaussian_filter(H, 5) - H, 0, 0.5) * 1.1 - 0.35 * img(hole)
    half = lambda A: A.reshape(n, over, n, over, -1).mean((1, 3))
    save('glove_n.webp', half(np.dstack([nm[..., :2] * 0.5 + 0.5, tint])), 88)
    soft = lambda d: np.clip(0.5 + d / 1.0, 0, 1)
    save('glove_m.webp', half(np.dstack([img(soft(pd)), img(soft(fd)), img(rib)])), 86)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--mh', required=True); ap.add_argument('--only', default='glove,cleat'); a = ap.parse_args()
    if 'glove' in a.only:
        bake_glove(a.mh)
