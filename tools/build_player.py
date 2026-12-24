"""
Builds the player model (player.glb + player.json).

  python3 tools/build_player.py --mh <makehuman/data> --out <dir> [--cache <dir>]

  player_body.py      the athlete, posed (MakeHuman CC0 base mesh)
  player_arms.py      his arms, sculpted muscle by muscle, and the skin's texture layout
  player_cloth.py     distance fields, cloth solver, pattern flattening, AO
  player_garments.py  pads, jersey / pants / sock patterns and their drape
  player_parts.py     collar, gloves, wristbands, eye black, socks
  cleat.py, glove.py  the cleats, the gloves' shape and relief (gear_maps.py bakes their detail maps)

Vertex data of every mesh:
  uv0    the layout the painters in src/three/garments.js work in (see below)
  uv1    cloth only: the flat sewing pattern, 0..1 = meta.pattern[mesh] metres;
         the weave is drawn in it at true scale and along the grain
  color  r = ambient occlusion, g / b = part masks (gloves: palm, trim; jersey, sleeve: g = no weave or
         stitching drawn here; sleeve, pants: b = the left half of the fold map)

uv0 conventions (v up, 0 = hem):
  jersey  u round the body: 0/1 centre back, .25 wearer's right side seam, .5 centre front, .75 left;
          v = height, linear from jersey.z0 to jersey.z1 (add ground_shift)
  sleeve  u round the arm: .5 outer side, .75 front, 0/1 underarm; v = distance from the hem / length
          (the underside, folded against the ribs, belongs to the jersey mesh: the side panel carries on up into it)
  pants   u round the leg: .5 outseam, .75 front, 0/1 inseam; v = distance from the hem / length
  socks   the same as pants
  collar  u along the band from the centre back, .5 = the point of the V; v = 0 neck edge .. 1 outer edge
folds.webp (player_folds.py): the creases too fine for the mesh, laid out by uv0; folds[..] = a garment's rectangle in it
regions[..].circumference is the length of the u axis (metres) at 21 heights from the hem up.
"""
import argparse, json, math, os, pickle, sys, time
import numpy as np
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import player_body, player_arms, player_cloth as pc, player_garments as pg, player_parts as pp, cleat as cleat_mod, player_folds
from player_cloth import ss
from glb import write_glb, mesh_arrays

ap = argparse.ArgumentParser()
ap.add_argument('--mh', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--cache', help='keep the drapes here and reuse them (for work on the later stages)')
ap.add_argument('--redo', default='', help='comma separated cache stages to rebuild: body,pants,jersey,folds,arms')
args = ap.parse_args()
os.makedirs(args.out, exist_ok=True)
T0 = time.time()
def log(*a): print('[%5.0fs]' % (time.time() - T0), *a, flush=True)

# each stage is made from the ones before it: rebuilding one rebuilds everything downstream
ORDER = ['body', 'fields', 'pants', 'jersey', 'folds', 'arms']
_redo = {x for x in args.redo.split(',') if x}
assert _redo <= set(ORDER), f'--redo takes {ORDER}'
if _redo:
    _redo = set(ORDER[min(ORDER.index(x) for x in _redo):])
args.redo = ','.join(_redo)


def stage(name, make):
    f = args.cache and os.path.join(args.cache, name + '.pkl')
    if f and os.path.exists(f) and name not in args.redo.split(','):
        return pickle.load(open(f, 'rb'))
    r = make()
    if f:
        os.makedirs(args.cache, exist_ok=True); pickle.dump(r, open(f, 'wb'))
    return r

# ─── body, pads and drapes ────────────────────────────────────────────
B = stage('body', lambda: pg.shape_legs(player_body.build_body(args.mh)))
R = pg.Rig(B['J'])
log('body')
body_f, noarm_f = stage('fields', lambda: pg.make_colliders(B, R))
pads_f = pg.shoulder_pads(R, noarm_f, body_f)
waist = pg.Waist(R)
PP = pg.PantsPattern()
leg_col = pg.leg_pads(R, noarm_f).blur(0.0025)
pants = stage('pants', lambda: pg.pants_drape(R, PP, leg_col, leg_col, waist, log))
pants_N = pc.normals(pants['X'], pants['NQ'])
lo, hi = body_f.lo, body_f.lo + body_f.h * (np.array(body_f.d.shape) - 1)
pants_f = pc.mesh_field(pants['X'], pants_N, lo, hi, body_f.h)
pants_f = pants_f.with_data(np.where(np.abs(pants_f.d) < 0.03, pants_f.d, np.maximum(pants_f.d, 0.03)))
col = body_f.with_data(np.minimum(body_f.d, pads_f.d))
hull = body_f.with_data(pc.smin(body_f.blur(0.008).d, pads_f.d, 0.012)).blur(0.005)
JP = pg.JerseyPattern()
jersey = stage('jersey', lambda: pg.jersey_drape(R, JP, hull, col, body_f, waist, pants_f, log))
log('drapes')
# the arms get their muscles after the drape: under the sleeve they stay as they were, so the jersey doesn't change with them
B['verts'], B['arms'] = stage('arms', lambda: player_arms.sculpt(B))


def fold_all():
    X, row = pg.jersey_base(JP, jersey, R, col, noarm_f, pads_f, pants_f, waist)

    PX = pc.smooth(pants['X'], pants['NQ'], 3, 0.45, mu=-0.47)
    # the legs end in a thin elastic band that grips below the knee; the cloth gathers a little above it
    for s in 'LR':
        k, ax, *_ = pg.leg_frame(R, s); up = pg.PANTS_HEM - (PX - k) @ ax
        i = np.where((PX[:, 0] * pg.SG[s] > 0) & (up < 0.05))[0]; h = up[i]
        d, g = noarm_f.grad(PX[i]); g = g - (g @ ax)[:, None] * ax; g /= np.linalg.norm(g, axis=1, keepdims=True)
        want = 0.0036 - 0.0008 * np.exp(-((h - 0.013) / 0.0028) ** 2) + 0.0030 * np.exp(-((h - 0.027) / 0.010) ** 2)
        PX[i] += g * ((want - d) * (1 - ss(0.022, 0.048, h)))[:, None]
    return {'pants': player_folds.fold_pants(PP, PX, pants['NQ'], pants['par'], R, pants['zc'], pg.leg_frame, pg.PANTS_HEM, waist, pg.YC, leg_col, log),
            'jersey': player_folds.fold_jersey(JP, X, row, jersey['NQ'], jersey['par'], R, pg.YC, pg.GUSSET, waist, col, body_f, pants_f, log)}


folds = stage('folds', fold_all); atlas = player_folds.Atlas()
log('folds')

meshes = []          # dicts: name, material, P, N, uv, uv1, color, T
meta = {'regions': {}, 'pattern': {}}

def soften(a, Q, it=3, lo=0.42):
    """even out occlusion over the surface; the sharp end of the range belongs to real contact"""
    ptr, adj = pc.neighbours(Q, len(a)); row = np.repeat(np.arange(len(a)), np.diff(ptr))
    a = np.clip(a, lo, 1)
    for _ in range(it):
        a = 0.4 * a + 0.6 * np.bincount(row, a[adj], len(a)) / np.maximum(np.diff(ptr), 1)
    return a


def even(a, m=81):
    """the same for a sock's grid of m columns (the last repeats the first)"""
    a = np.clip(a, 0.45, 1).reshape(-1, m)[:, :-1]; n = len(a)
    for _ in range(14):
        a = 0.3 * a + 0.35 * (np.roll(a, 1, 1) + np.roll(a, -1, 1)); a = 0.4 * a + 0.3 * (a[np.maximum(np.arange(n) - 1, 0)] + a[np.minimum(np.arange(n) + 1, n - 1)])
    return np.concatenate([a, a[:, :1]], 1).ravel()


# ─── occlusion field of the dressed body ──────────────────────────────
# the mesh carries the folds it can hold; the rest goes into the fold map
JX = pc.smooth(folds['jersey']['X'], folds['jersey']['Q'], 4, 0.5)[:len(jersey['X3'])]
# evened out like that the cloth can sink into the skin where the arm meets the ribs: lift it off again
_near = np.min([np.linalg.norm(JX - JX[JP.loop[s][0]], axis=1) for s in 'LR'], 0) < .07
_ptr, _adj = pc.neighbours(jersey['NQ'], len(JX)); _r = np.repeat(np.arange(len(JX)), np.diff(_ptr)); _n = np.maximum(np.diff(_ptr), 1)[:, None]
for _ in range(24):
    d, g = body_f.grad(JX); push = g * (np.clip(.0024 - d, 0, .0015) * _near)[:, None]
    JX = JX + .5 * push + .5 * np.stack([np.bincount(_r, push[_adj, k], len(JX)) for k in range(3)], 1) / _n
PX = pc.smooth(folds['pants']['X'], folds['pants']['Q'], 3, 0.5)[:len(pants['X'])]
JN, PN = pc.normals(JX, jersey['NQ']), pc.normals(PX, pants['NQ'])
# Where the sleeve's hem, its fold and the armhole all run together the cloth is a small knot: shaded evenly, and
# marked (colour g) to be drawn plain, without the weave and stitching that would be crushed into spikes there.
plain = np.zeros(len(JX))
for s in 'LR':
    g = JP.sleeve[s]; m = g.shape[1]
    for p, r0, r1 in ((g[-1, pg.GUSSET], .016, .042), (g[-1, m - pg.GUSSET], .012, .034), (g[0, JP.__class__.U], .012, .034), (g[0, m - JP.__class__.U], .012, .034)):
        plain = np.maximum(plain, 1 - ss(r0, r1, np.linalg.norm(JX - JX[p], axis=1)))
for _ in range(10):
    _a = np.stack([np.bincount(_r, JN[_adj, k], len(JX)) for k in range(3)], 1) / _n
    JN = JN + (_a - JN) * (0.8 * plain)[:, None]; JN /= np.maximum(np.linalg.norm(JN, axis=1, keepdims=True), 1e-9)
# Seen almost edge on, the pants' waist can win over the jersey a few millimetres outside it (white dots in the
# small of the back), so the part tucked in, which never shows, is drawn in by up to 7 mm.
turn = lambda X: np.degrees(np.arctan2(X[:, 0], -X[:, 1])) % 360
low = JX[JX[:, 2] < waist.z0 + .1]; hem_at = np.array([low[np.abs((turn(low) - a + 180) % 360 - 180) < 3, 2].min() for a in range(360)])
tuck = np.clip((PX[:, 2] - hem_at[turn(PX).astype(int) % 360] - .012) / .018, 0, 1); tuck = tuck * tuck * (3 - 2 * tuck)
PX = PX - PN * [1, 1, 0] * (.007 * tuck)[:, None]
log('pants tucked in', int((tuck > 0).sum()), 'points')
BV, BQ, BA = pg.catmull(B['verts'], B['faces'], 1, {k: B[k] for k in ('arm', 'leg', 'head', 'hand')})
BN = pc.normals(BV, BQ)
AO_LO, AO_HI = np.array([-0.5, -0.45, 0.0]), np.array([0.5, 0.3, 2.05])
_h = 0.008
_bf = pc.mesh_field(BV, BN, AO_LO, AO_HI, _h)
def _shell(P, N, r=0.03):
    f = pc.mesh_field(P, N, AO_LO, AO_HI, _h).d
    return np.where(np.abs(f) < r, f, 0.03)
AO = _bf.with_data(np.minimum.reduce([_bf.d, _shell(JX, JN), _shell(PX, PN)]))
def occlusion(P, N, tmax=0.16):
    return pc.ambient_occlusion(P, N, AO, tmax=tmax)
log('occlusion field')


def cavity(P, N, Q, k=1.0):
    """fine-scale occlusion in the folds from the surface's concavity"""
    ptr, adj = pc.neighbours(Q, len(P)); row = np.repeat(np.arange(len(P)), np.diff(ptr))
    d = P[adj] - P[row]; l = np.linalg.norm(d, axis=1)
    c = np.bincount(row, np.einsum('ij,ij->i', d, N[row]) / np.maximum(l, 1e-6), len(P)) / np.maximum(np.diff(ptr), 1)
    for _ in range(2):
        c = 0.5 * c + 0.5 * np.bincount(row, c[adj], len(P)) / np.maximum(np.diff(ptr), 1)
    return np.clip(1 - k * np.clip(c, 0, 1), 0.35, 1)


def fine_corners(U):
    """per-corner values of the split faces from the coarse ones"""
    U = np.asarray(U, float); m = (U + np.roll(U, -1, axis=1)) / 2; c = U.mean(1)
    return np.stack([np.stack([U[:, k], m[:, k], c, m[:, (k + 3) % 4]], 1) for k in range(4)], 1).reshape((-1, 4) + U.shape[2:])


def weld(P, N, Q, uv, uv1, color, half):
    """faces with per-corner uvs → an indexed triangle mesh. half: per face, the half of the fold map it uses (colour b)"""
    half = np.repeat(np.broadcast_to(half, len(Q)), 4)[:, None]
    key = np.concatenate([Q.reshape(-1, 1), half, np.round(uv.reshape(-1, 2) * 1e5), np.round(uv1.reshape(-1, 2) * 1e5)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    v = Q.ravel()[first]
    I = inv.reshape(-1, 4)
    return dict(P=P[v], N=N[v], uv=uv.reshape(-1, 2)[first], uv1=uv1.reshape(-1, 2)[first], color=np.concatenate([color[v][:, :2], half[first]], 1),
                T=np.concatenate([I[:, [0, 1, 2]], I[:, [0, 2, 3]]]))


def pattern_layout(W, Q, panel, U, v, groups, circ, gap=0.02):
    """flat sewing pattern of each panel (metres), the panels of a mesh side by side. Returns per-corner
    coordinates scaled to 0..1 and {mesh: scale}"""
    out = np.zeros((len(Q), 4, 2)); scale = {}
    for name, panels in groups.items():
        x0 = 0; top = 0
        for p in panels:
            f = np.where(panel == p)[0]
            q = Q[f]; key = np.stack([q.ravel(), np.round(U[f].ravel() * 1e5).astype(np.int64)], 1)
            uq, inv = np.unique(key, axis=0, return_inverse=True); q2 = inv.reshape(-1, 4)
            u = uq[:, 1] / 1e5; vv = v[uq[:, 0]]
            F = pc.flatten(W[uq[:, 0]], q2, np.stack([u * circ[name][0], vv * circ[name][1]], 1), iters=700)
            F -= F.min(0); F[:, 0] += x0
            out[f] = F[q2]; x0 = F[:, 0].max() + gap; top = max(top, F[:, 1].max())
        s = max(x0, top)
        for p in panels:
            out[panel == p] /= s
        scale[name] = round(float(s), 5)
    return out, scale


def region(key, v, circ, length):
    """circ sampled at heights v → 21 values"""
    o = np.argsort(v)
    meta['regions'][key] = {'length': round(float(length), 4),
                            'circumference': [round(float(x), 4) for x in np.interp(np.linspace(0, 1, 21), np.asarray(v)[o], np.asarray(circ)[o])]}


# ─── jersey ───────────────────────────────────────────────────────────
W = jersey['W']; NC = JP.NC
z0 = float(W[JP.low[0], 2].min()); z1 = float(R.NECK[2] + 0.06)
vz = (W[:, 2] - z0) / (z1 - z0)
vs = np.zeros(JP.n); LS = {}
seg = lambda P: np.linalg.norm(np.diff(P, axis=0), axis=-1)
for s in 'LR':
    g = JP.sleeve[s]
    d = seg(JX[g])                                      # (MS, m)
    up = np.concatenate([np.cumsum(d[::-1], 0)[::-1], np.zeros((1, g.shape[1]))])      # distance from the hem
    # evened out from column to column between the gusset's folds, so a stripe runs clean into the armpit
    a = up[:, pg.GUSSET:1 - pg.GUSSET]
    for _ in range(12):
        b = np.concatenate([2 * a[:, :1] - a[:, 1:2], a, 2 * a[:, -1:] - a[:, -2:-1]], 1); a = 0.5 * a + 0.25 * (b[:, :-2] + b[:, 2:])
    up[:, pg.GUSSET:1 - pg.GUSSET] = a; LS[s] = up
SLEN = max(LS[s][0].max() for s in 'LR')
# v is the distance from the hem. The sleeve is much shorter under the arm than over the shoulder: there the
# scale is drawn in smoothly, so a stripe set higher than that length closes round the arm instead of being cut
for s in 'LR':
    k = np.maximum(1, 0.80 * SLEN / LS[s][0]); f = np.fft.rfft(k); f *= np.exp(-(np.arange(len(f)) / 7.0) ** 2)
    LS[s] = np.minimum(LS[s] * np.maximum(np.fft.irfft(f, len(k)), 1), SLEN)
    print('  sleeve', s, 'length under the arm', round(float((LS[s][0] / k).min()), 4), 'over', round(float(SLEN), 4))
corner_v = np.zeros((len(JP.Q), 4))
torso = JP.panel < 2
corner_v[torso] = vz[JP.Q[torso]]
# the back panel runs over the crest of the shoulder to its seam on the front slope: by height alone that strip
# would share its texels with the back just behind the crest, so v runs on past the crest by the cloth's length
_vb = vz.copy()
for _k in np.where(np.abs(np.arange(2 * JP.H + 1) - JP.H) >= JP.KN)[0]:
    _c = JP.back[:, _k]; _t = int(vz[_c].argmax())
    _vb[_c[_t:]] = vz[_c[_t]] + np.concatenate([[0], np.cumsum(seg(W[_c[_t:]]))]) / (z1 - z0)
corner_v[JP.panel == 1] = _vb[JP.Q[JP.panel == 1]]
print('  highest v on the back panel', round(float(corner_v[JP.panel == 1].max()), 3))
for s, p in (('L', 2), ('R', 3)):
    vv = np.zeros(JP.n); vv[JP.sleeve[s].ravel()] = (LS[s] / SLEN).ravel()
    corner_v[JP.panel == p] = vv[JP.Q[JP.panel == p]]
# The solver lets the chest slide up to 2.7 cm to one side. The threads of the front and back are renumbered so that u = .5
# (and 0) runs down the middle; the side panels and the armholes keep theirs.
def centred(row_ids, u_of, mid):
    x = W[row_ids, 0]; k = np.argsort(x); return np.interp(0.0, x[k], u_of[k]) - mid
_h = JP.H / NC; du = np.zeros((2, JP.n)); _k = np.arange(-JP.H, JP.H + 1); _w = lambda k: (1 - np.clip(np.abs(k) / JP.H, 0, 1) ** 2) ** 2
for side, rows, mid, sgn in ((0, [JP.low[j, NC // 2 + _k] for j in range(JP.JA)] + list(JP.front), 0.5, 1), (1, [JP.low[j, (-_k) % NC] for j in range(JP.JA)] + list(JP.back), 0.0, -1)):
    off = np.array([centred(r[JP.H - 6:JP.H + 7], mid + sgn * _k[JP.H - 6:JP.H + 7] / NC, mid) for r in rows])
    off = np.convolve(np.pad(off, 2, 'edge'), [.1, .2, .4, .2, .1], 'valid'); off[-1] = 0
    for r, o in zip(rows, off): du[side, r] = -o * _w(_k) / _w(o * NC)
    print('  centre line moved, cm', 'front' if side == 0 else 'back', np.round(off[::12] * 105, 1))
for side in (0, 1):
    f = JP.panel == side; JP.U[f] = JP.U[f] + du[side][JP.Q[f]]
# The underside of the sleeve lies folded against the ribs: stripes that run on round it come out again as a scrap of
# striped cloth beside the armpit. Between the two folds it is made part of the side panel under the arm, which
# carries on up into it (u between the armholes, v = height).
jersey_U, flat_U, panel = JP.U.copy(), JP.U.copy(), JP.panel.copy(); _m = JP.sleeve['L'].shape[1]
for s, p in (('L', 2), ('R', 3)):
    f = np.where(JP.panel == p)[0]; r, q = np.divmod(np.arange(len(f)), _m)
    in_ = (q < pg.GUSSET) | (q >= _m - pg.GUSSET); f, r, q = f[in_], r[in_], q[in_]; panel[f] = p + 2
    cq = np.stack([q, q + 1, q + 1, q], 1); cr = np.stack([r, r, r + 1, r + 1], 1)
    if s == 'L': cq, cr = cq[:, ::-1], cr[:, ::-1]
    k = np.where(cq > _m / 2, cq - _m, cq); flat_U[f] = 0.5 - k / _m             # columns from the middle of the underarm, + = front
    # away from the armhole at true scale, or its seam would be smeared across the cloth beside it
    d = W[JP.sleeve[s]]; d = np.concatenate([np.zeros((1, _m)), np.cumsum(seg(d), 0)])[cr, cq % _m]
    k = np.clip(k, -pg.JerseyPattern.U, pg.JerseyPattern.U) * np.exp(-d * NC / (pg.JerseyPattern.U * 1.25))
    jersey_U[f] = (0.75 - k / NC) if s == 'L' else (0.25 + k / NC)
    corner_v[f] = vz[JP.Q[f]]
    g = JP.sleeve[s][:, [c % _m for c in (*range(6, pg.GUSSET + 1), *range(-pg.GUSSET, -5))]]        # the armhole's stitching is torn up on this strip
    _k = np.zeros(JP.n); _k[g[1:]] = 1; _k[g[0]] = 0.35; plain = np.maximum(plain, _k[jersey['par']].mean(1))
uv0 = np.stack([jersey_U, corner_v], -1)
vert_v = np.where(np.isin(np.arange(JP.n), np.unique(JP.Q[torso])), vz, 0)
low = W[JP.low]; ring = np.linalg.norm(np.roll(low, -1, 1) - low, axis=2).sum(1)
c0 = JP.H; fr = W[JP.front][1:, c0 - 9:c0 + 10]; upc = np.linalg.norm(np.diff(fr, axis=1), axis=2).mean(1) * NC
rv = np.concatenate([vz[JP.low].mean(1), vz[JP.front[1:, c0 - 9:c0 + 10]].mean(1)]); rc = np.concatenate([ring, upc])
region('jersey', rv, rc, z1 - z0)
g = JP.sleeve['L']; sc = np.linalg.norm(np.roll(W[g], -1, 1) - W[g], axis=2).sum(1)
region('sleeve', LS['L'].max(1) / SLEN, sc, SLEN)
meta['jersey'] = {'z0': z0, 'z1': z1}
# sleeves flatten on their own v
vflat = vz.copy()
q1, sc1 = pattern_layout(W, JP.Q, JP.panel, JP.U, vflat, {'jersey': [0, 1]}, {'jersey': (ring.mean(), z1 - z0)})
vsl = np.zeros(JP.n)
for s in 'LR':
    vsl[JP.sleeve[s].ravel()] = (LS[s] / SLEN).ravel()
q2, sc2 = pattern_layout(W, JP.Q, panel, flat_U, vsl, {'sleeve': [2, 3, 4, 5]}, {'sleeve': (sc.mean(), SLEN)})
q1 = np.where(torso[:, None, None], q1, q2 * sc2['sleeve'] / sc1['jersey'])       # (the gussets, at the jersey's scale)
uv1 = np.where(((panel < 2) | (panel > 3))[:, None, None], q1, q2); meta['pattern'].update(sc1); meta['pattern'].update(sc2)
FQ = jersey['NQ']; fuv, fuv1 = fine_corners(uv0), fine_corners(uv1); fpan = np.repeat(panel, 4)
ao = soften(occlusion(JX, JN), FQ, 6) * cavity(JX, JN, FQ, 2.3)
# The same goes for any other spot where the flat pattern is squeezed or drawn out so far that the weave would swirl.
_e = [(JX[FQ[:, k]] - JX[FQ[:, 0]], (fuv1[:, k] - fuv1[:, 0]) * np.where((fpan == 2) | (fpan == 3), sc2['sleeve'], sc1['jersey'])[:, None]) for k in (1, 3)]
_G = lambda i: np.stack([np.stack([np.einsum('ij,ij->i', _e[a][i], _e[b][i]) for b in (0, 1)], 1) for a in (0, 1)], 1) + 1e-12 * np.eye(2)
_ev = np.linalg.eigvals(np.linalg.solve(_G(0), _G(1))).real.clip(1e-6); _st = np.abs(np.log(_ev)).max(1) / 2          # log stretch, the worse way
_vs = np.bincount(FQ.ravel(), np.repeat(_st, 4), len(JX)) / np.maximum(np.bincount(FQ.ravel(), minlength=len(JX)), 1)
_vs = soften(np.clip(_vs, 0, 1.2), FQ, 12, 0);
bad = ss(0.34, 0.55, _vs); print('  pattern stretch p50/90/99', np.round(np.percentile(_vs, [50, 90, 99]), 2), 'drawn plain', round(float((bad > 0.5).mean()), 4), 'of the shirt')
plain = np.maximum(plain, bad)
ao = np.where(plain > 0, ao + (soften(ao, FQ, 10) - ao) * plain, ao)
colr = np.stack([ao, plain, 0 * ao], 1)
FF, FFQ = folds['jersey']['X'], folds['jersey']['Q']; ffuv, ffpan = fine_corners(fuv), np.repeat(fpan, 4)
for name, half, f, ff in (('jersey', 0, (fpan < 2) | (fpan > 3), (ffpan < 2) | (ffpan > 3)), ('sleeve', 1, fpan == 2, ffpan == 2), ('sleeve', 0, fpan == 3, ffpan == 3)):
    atlas.bake(name, half, JX, JN, FQ[f], fuv[f], FF, FFQ[ff], ffuv[ff], plain)
for name, sel in (('jersey', (fpan < 2) | (fpan > 3)), ('sleeve', (fpan == 2) | (fpan == 3))):
    meshes.append(dict(name=name, material=name, **weld(JX, JN, FQ[sel], fuv[sel], fuv1[sel], colr, (fpan == 2)[sel])))
# the turned-up hem inside each sleeve
for s in 'LR':
    g = JP.sleeve[s]
    m = pp.hem_facing('sleeve', JX, JN, FQ, g[-1], g[-2], uv_v=0.0, depth=0.010, thick=0.0032, up=[g[-2], g[-3], g[-4]])
    c = m['T'] % (2 * _m)                                                   # none on the gusset: two points per column
    m['color'][:, 2] = s == 'L'
    m['T'] = m['T'][((c >= 2 * pg.GUSSET) & (c <= 2 * (_m - pg.GUSSET))).all(1)]
    meshes.append(m)
log('jersey', len(JX))

# ─── collar ───────────────────────────────────────────────────────────
C = pg.collar_frame(R, hull)
m, perim, outer = pp.collar_mesh(C)
a = np.ones(len(m['P'])); a[m['uv'][:, 1] < 0.06] = 0.55                # inside the band
m['color'] = np.stack([a, 0 * a, 0 * a], 1)
meshes.append(m)
def torso_uv(P):
    from scipy.spatial import cKDTree
    n = JP.neck; d, i = cKDTree(W[n]).query(P, k=2)
    uu = np.empty(len(n)); K = JP.KN; uu[:2 * K + 1] = 0.5 + np.arange(-K, K + 1) / NC; uu[2 * K + 1:] = 0
    w = 1 / (d + 1e-6); w /= w.sum(1, keepdims=True)
    return (uu[i] * w).sum(1), ((P[:, 2] - z0) / (z1 - z0))
ff = outer[: int(len(outer) * 0.62)][::6]
fu, fv = torso_uv(ff)
half = [[float(a), float(b)] for a, b in zip(fu, fv)]
half[0][0] = 0.5
meta['collar'] = {'width': pg.COLLAR_W, 'perimeter': round(perim, 4), 'v_point_u': 0.5,
                  'front_uv': [[round(1 - a, 4), round(b, 4)] for a, b in half[:0:-1]] + [[round(a, 4), round(b, 4)] for a, b in half]}

# ─── pants ────────────────────────────────────────────────────────────
W = pants['W']; M = PP.NO + PP.NI; mid = PP.NO // 2
colL = np.concatenate([PP.up['L'][:, mid], PP.leg['L'][1:, mid]]); colR = np.concatenate([PP.up['R'][:, mid], PP.leg['R'][1:, mid]])
dist = (np.concatenate([[0], np.cumsum(seg(W[colL]))]) + np.concatenate([[0], np.cumsum(seg(W[colR]))])) / 2
PLEN = dist[-1]; rowv = 1 - dist / PLEN
v = np.zeros(PP.n)
for s in 'LR':
    v[PP.up[s].ravel()] = np.repeat(rowv[:PP.JC + 1], PP.NO + 1)
    v[PP.leg[s].ravel()] = np.repeat(rowv[PP.JC:], M)
uv0 = np.stack([PP.U, v[PP.Q]], -1)
rc = [np.linalg.norm(np.diff(W[PP.up['L'][j, 6:-6]], axis=0), axis=1).mean() * M for j in range(PP.JC)]
rc += [np.linalg.norm(np.roll(W[PP.leg['L'][j]], -1, 0) - W[PP.leg['L'][j]], axis=1).sum() for j in range(PP.JL + 1)]
region('pants', rowv, rc, PLEN)
uv1, sc_ = pattern_layout(W, PP.Q, PP.panel, PP.U, v, {'pants': [0, 1, 2, 3]}, {'pants': (0.6, PLEN)})
meta['pattern'].update(sc_)
FQ = pants['NQ']
ao = soften(occlusion(PX, PN), FQ, 4) * cavity(PX, PN, FQ, 1.5)
fuv = fine_corners(uv0); side = PX[FQ].mean(1)[:, 0] > 0; ff = np.repeat(side, 4)
for half in (0, 1):
    atlas.bake('pants', half, PX, PN, FQ[side == half], fuv[side == half], folds['pants']['X'], folds['pants']['Q'][ff == half], fine_corners(fuv)[ff == half], tuck)
# under the bloused jersey
meshes.append(dict(name='pants', material='pants', **weld(PX, PN, FQ, fuv, fine_corners(uv1), np.stack([ao, 0 * ao, 0 * ao], 1), side)))
for s in 'LR':
    g = PP.leg[s]
    meshes.append(pp.hem_facing('pants', PX, PN, FQ, g[-1], g[-2], uv_v=0.0, depth=0.007)); meshes[-1]['color'][:, 2] = s == 'L'
wr = PP.waist_ring()
meshes.append(pp.hem_facing('pants', PX, PN, FQ, wr[0], wr[1], uv_v=0.985, depth=0.006))
log('pants', len(PX))

# ─── socks ────────────────────────────────────────────────────────────
S = pp.socks(R, B, pg.PANTS_HEM)
region('socks', S['rv'], S['rc'], S['length']); meta['pattern']['socks'] = round(float(S['scale']), 5)
for s in 'LR':
    m = S[s];     a = even(occlusion(m['P'], m['N'], 0.1)); m['color'] = np.stack([a, 0 * a, 0 * a], 1)
    meshes.append(m)

# ─── cleats ───────────────────────────────────────────────────────────
V0 = B['verts']; leg = B['leg'] > 0.5
foot_all = V0[leg & (V0[:, 2] < R.ANK['L'][2] + 0.01)]
GROUND_Z = float(foot_all[:, 2].min()) - 0.003 - 0.012 - 0.0145 * 0.8
LV, LQ, LA, LN = pp.hi_body(B); NR = len(S['L']['P']) // 81; ANKLE = round(.95 * S['rows'])                              # the sock's row below which the shoe's own piece of it takes over
for s in 'LR':
    own = (LA['leg'] > 0.5) & (LV[:, 0] * pg.SG[s] > 0) & (LV[:, 2] < R.ANK[s][2] + 0.16)
    S[s]['T'] = S[s]['T'][(S[s]['T'] < (ANKLE + 1) * 81).all(1)]
    meshes += cleat_mod.build_cleat(s, LV[own], LN[own], R.ANK[s], [S[s][k].reshape(NR, 81, -1)[ANKLE] for k in ('P', 'N')] + [S[s]['color'].reshape(NR, 81, 3)[ANKLE, :, 0]], (ANKLE, 1 - ANKLE / S['rows'], S['length']), S['scale'], GROUND_Z)
log('cleats')

# ─── gloves, wristbands, eye black, eyes, skin ────────────────────────
for m in pp.gloves(R, B) + pp.wristbands(R, body_f, B) + pp.eyeblack(R, B):
    meshes.append(m)
meshes += pp.eyes(R)
skin = pp.skin(R, B)
# the arm inside the sleeve, which never shows, is a little thinner, or skin comes through where the cloth is gathered at the armpit
for m in skin:
    for s in 'LR':
        hem = JX[JP.sleeve[s][-1]]; i = np.where(np.linalg.norm(m['P'] - R.SH[s], axis=1) < .16)[0]
        if len(i):
            q = hem[np.linalg.norm(m['P'][i, None] - hem[None], axis=2).argmin(1)]
            m['P'][i] -= m['N'][i] * (.007 * ss(.002, .012, (q - m['P'][i]) @ R.ARM[s]))[:, None]
meshes += skin
for m in meshes:
    if m.get('color') is None:
        a = np.clip(occlusion(m['P'], m['N'], 0.12) * 1.08, 0, 1) if m['material'] in ('skin', 'glove', 'wristband', 'cleatknit') else np.ones(len(m['P']))
        mk = m.pop('mask', None)
        m['color'] = np.stack([a, mk[0] if mk else 0 * a, mk[1] if mk else 0 * a], 1)
log('parts')

# ─── export ───────────────────────────────────────────────────────────
groups = {}
for m in meshes:
    groups.setdefault(m['material'], []).append(m)
out = []
for k, ms in groups.items():
    off = np.cumsum([0] + [len(m['P']) for m in ms])
    cat = lambda f, d=2: np.concatenate([m[f] if m.get(f) is not None else np.zeros((len(m['P']), d)) for m in ms])
    out.append(dict(name=k, material=k, P=cat('P') - [0, 0, GROUND_Z], N=cat('N'), uv=cat('uv'),
                    uv1=cat('uv1') if any(m.get('uv1') is not None for m in ms) else None,
                    color=cat('color'), T=np.concatenate([m['T'] + o for m, o in zip(ms, off)])))
write_glb(os.path.join(args.out, 'player.glb'), out)

sh = np.array([0, 0, -GROUND_Z]); r4 = lambda p: [round(float(x), 4) for x in np.asarray(p) + sh]
meta['ground_shift'] = -GROUND_Z
meta['head_tail'] = r4(R.J['head']['tail'])
meta['joints'] = {k: r4(R.J[k]['head']) for k in ('neck01', 'head', 'upperarm01.L', 'upperarm01.R', 'lowerarm01.L', 'lowerarm01.R', 'wrist.L', 'wrist.R',
                  'upperleg01.L', 'upperleg01.R', 'lowerleg01.L', 'lowerleg01.R', 'foot.L', 'foot.R', 'eye.L', 'eye.R', 'spine01', 'spine03')}
_d = lambda v: [round(float(x), 4) for x in v]
meta['hands'] = {s: {'back': r4(h[0]), 'out': _d(h[1]), 'fingers': _d(h[2])} for s in 'LR' for h in [pp.hand_back(R, B, s)]}
meta['constants'] = {'sleeve_len': pg.SLEEVE_LEN, 'jersey_bottom': round(z0 - GROUND_Z, 4), 'waist': round(waist.z0 - GROUND_Z, 4), 'neck_z': round(float(R.NECK[2]) - GROUND_Z, 4)}
atlas.save(os.path.join(args.out, 'folds.webp'), 82)
meta['folds'] = {k: [round(float(x), 6) for x in atlas.rect(k)] for k in player_folds.ATLAS}
json.dump(meta, open(os.path.join(args.out, 'player.json'), 'w'), indent=1, default=float)
for o in out:
    print('  %-10s %6d verts %7d tris' % (o['name'], len(o['P']), len(o['T'])))
log('exported', os.path.getsize(os.path.join(args.out, 'player.glb')) // 1024, 'KB')
