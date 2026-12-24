"""
The uniform: collider (body + shoulder pads + leg pads), pattern layouts for
the jersey, pants and socks, and their drape. Used by build_player.py.
Metres, z up, the player faces -y, his left is +x.
"""
import math
import numpy as np
import bpy
from scipy import ndimage
import player_cloth as pc
from player_cloth import ss, smin, smax

YC = -0.055                      # torso axis used for the jersey's u coordinate
CLOTH = 0.0035                   # cloth offset from the collider


def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


# ─── subdivision surface of the body (via Blender, so export matches) ───
def catmull(V, F, levels, extra=None):
    me = bpy.data.meshes.new('t'); me.from_pydata(np.asarray(V).tolist(), [], np.asarray(F).tolist())
    ob = bpy.data.objects.new('t', me); bpy.context.collection.objects.link(ob)
    names = []
    for k, a in (extra or {}).items():
        at = me.attributes.new(k, 'FLOAT', 'POINT'); at.data.foreach_set('value', np.asarray(a, np.float32)); names.append(k)
    md = ob.modifiers.new('S', 'SUBSURF'); md.levels = md.render_levels = levels
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    n = len(ev.vertices); P = np.empty(n * 3, np.float32); ev.vertices.foreach_get('co', P)
    Q = np.empty(len(ev.loops), np.int32); ev.loops.foreach_get('vertex_index', Q)
    A = {}
    for k in names:
        a = np.empty(n, np.float32); ev.attributes[k].data.foreach_get('value', a); A[k] = a
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    return P.reshape(-1, 3).astype(float), Q.reshape(-1, 4), A


class Rig:
    """landmarks in posed space"""
    def __init__(self, J):
        g = lambda n, e='head': np.array(J[n][e])
        self.J = J
        self.SH = {s: g(f'upperarm01.{s}') for s in 'LR'}
        self.EL = {s: g(f'lowerarm01.{s}') for s in 'LR'}
        self.WR = {s: g(f'wrist.{s}') for s in 'LR'}
        self.HIP = {s: g(f'upperleg01.{s}') for s in 'LR'}
        self.KNEE = {s: g(f'lowerleg01.{s}') for s in 'LR'}
        self.ANK = {s: g(f'foot.{s}') for s in 'LR'}
        self.NECK = g('neck01')
        self.ARM = {s: unit(self.EL[s] - self.SH[s]) for s in 'LR'}
        self.FORE = {s: unit(self.WR[s] - self.EL[s]) for s in 'LR'}
        self.THIGH = {s: unit(self.KNEE[s] - self.HIP[s]) for s in 'LR'}
        self.SHIN = {s: unit(self.ANK[s] - self.KNEE[s]) for s in 'LR'}
        self.SHX = (self.SH['L'][0] - self.SH['R'][0]) / 2
        self.SHZ = (self.SH['L'][2] + self.SH['R'][2]) / 2


SG = {'L': 1, 'R': -1}


def make_colliders(B, R, h=0.005):
    V, Q, A = catmull(B['verts'], B['faces'], 2, {k: B[k] for k in ('arm', 'leg', 'head', 'hand')})
    N = pc.normals(V, Q)
    lo, hi = (-0.42, -0.36, 0.30), (0.42, 0.22, 1.86)
    side = np.where(V[:, 0] > 0, 1, -1)
    fore = np.zeros(len(V))
    for s in 'LR':
        t = (V - R.EL[s]) @ R.ARM[s]
        fore = np.where((side == SG[s]) & (A['arm'] > 0.5), t, fore)
    arm = A['arm'] > 0.5
    up = ~arm | (fore < 0.04)                       # torso, legs and upper arms
    body = pc.mesh_field(V[up], N[up], lo, hi, h)
    # close the cut below the elbow
    X, Y, Z = body.coords()
    d = body.d
    for s in 'LR':
        rx, ry, rz = X - R.EL[s][0], Y - R.EL[s][1], Z - R.EL[s][2]
        t = rx * R.ARM[s][0] + ry * R.ARM[s][1] + rz * R.ARM[s][2]
        off = np.sqrt(np.maximum(rx * rx + ry * ry + rz * rz - t * t, 0))
        d = np.where((off < 0.13) & (t > 0) & (X * SG[s] > 0.2), np.maximum(d, t - 0.035), d)
    body = body.with_data(d)
    noarm = pc.mesh_field(V[~arm], N[~arm], lo, hi, h)
    return body, noarm


# ─── shoulder pads ────────────────────────────────────────────────────
def shoulder_pads(R, noarm, body):
    """Modern low-profile skill-position pads: front and back plates that follow the rib cage 2-2.5 cm off
    it with a squared lower edge, a flat deck running down from the neck, and an epaulet cap over each
    deltoid whose edge stands a few mm proud of the deck."""
    X, Y, Z = body.coords()
    SHX, SHZ = R.SHX, R.SHZ
    h = body.h
    base = body.blur(0.02)
    ax = np.abs(X)
    # plate thickness: front and back footprints with rounded-square corners
    f_lo, b_lo = SHZ - 0.165, SHZ - 0.175
    def foot(half, zlo):
        # superellipse corners at the bottom of the plate, open at the top
        qx = np.clip(ax / (half + 0.034 * ss(SHZ - 0.10, SHZ - 0.01, Z)), 0, None)
        qz = np.clip((SHZ - 0.03 - Z) / (SHZ - 0.03 - zlo), 0, None)
        q = (qx ** 5 + qz ** 5) ** 0.2
        return 1 - ss(0.955, 1.045, q)
    front = foot(0.178, f_lo) * (Y < -0.02)
    back = foot(0.172, b_lo) * (Y >= -0.02)
    t = 0.015 * front + 0.015 * back
    # over the shoulders the plates join in the deck
    t = np.maximum(t, (0.011 + 0.016 * ss(0.10, 0.19, ax)) * ss(SHZ + 0.02, SHZ + 0.05, Z) * (1 - ss(0.225, 0.275, ax)))
    # the plates thin out toward the neck opening, so the collar lies on a smooth slope
    r = np.sqrt(X ** 2 + (Y + 0.004) ** 2)
    n = (1 - ss(0.085, 0.165, r)) * ss(SHZ + 0.0, SHZ + 0.05, Z)
    vee = (1 - ss(0.0, 0.055, ax - np.clip((Z - (SHZ + 0.0)) * 0.6, 0, None))) * (Y < -0.03) * ss(SHZ - 0.03, SHZ + 0.03, Z)
    t = t * (1 - 0.62 * np.maximum(n, vee))
    # over the shoulder the pad is a thin shell on the deltoid, ending level with the top of the biceps
    shell = 0.006 * ss(0.17, 0.21, ax) * ss(SHZ - 0.075, SHZ - 0.045, Z)
    t = np.maximum(t, shell)
    # the back plate is stiff: it bridges the groove of the spine, so names and numbers lie flat
    flat = back * (1 - ss(0.10, 0.15, ax)) * (1 - ss(SHZ + 0.0, SHZ + 0.06, Z))
    skin_ = base.d - 0.012 * flat * (1 - ss(0.0, 0.075, ax))
    plate = np.minimum(base.d, skin_ * flat + base.d * (1 - flat)) - t - 0.001
    # epaulet caps: a flattened shell over the deltoid, tilted down and out
    cap = None
    for s in (1, -1):
        c = np.array([s * (SHX + 0.002), -0.014, SHZ + 0.007])
        tilt = math.radians(10) * s
        dx, dy, dz = X - c[0], Y - c[1], Z - c[2]
        lx = dx * math.cos(tilt) - dz * math.sin(tilt)       # along the deck
        lz = dx * math.sin(tilt) + dz * math.cos(tilt)       # up from it
        out = lx * s
        rx = np.where(out > 0, 0.064, 0.10)
        ry = np.where(dy < 0, 0.077, 0.074)
        rz = np.where(lz > 0, 0.055, 0.056)
        q = (np.abs(lx / rx) ** 3.0 + np.abs(dy / ry) ** 2.8 + np.abs(lz / rz) ** 3.0) ** (1 / 3.0)
        d = pc.implicit_to_distance(q - 1, h)
        cap = d if cap is None else np.minimum(cap, d)
    pads = smin(plate, cap, 0.06)
    return body.with_data(np.clip(pads, -0.2, 0.3)).blur(0.008)          # stiff foam under cloth: no ledge shows


# ─── jersey pattern layout ────────────────────────────────────────────
class JerseyPattern:
    """
    Torso ring of NC columns: i = 0 at the centre back, NC/4 at the wearer's right side seam, NC/2 centre
    front, 3NC/4 left side seam. Rows 0..JA from the hem to the armpit; above it the front and back panels
    run up to the shoulder ridge (outside the neck) or the neckline. Sleeves are tubes sewn to the armhole.
    """
    NC, U, KN = 120, 8, 13           # columns, half width of the underarm, half width of the neck (cells)
    JA, JU = 50, 26                  # rows below / above the armpit
    MS = 24                          # rows along the sleeve

    def __init__(self):
        NC, U, KN, JA, JU, MS = self.NC, self.U, self.KN, self.JA, self.JU, self.MS
        self.H = NC // 4 - U         # half width of a chest panel in cells (22)
        n = 0
        self.low = np.arange((JA + 1) * NC).reshape(JA + 1, NC); n = self.low.size
        H = self.H; W = 2 * H + 1
        # upper panels: rows 0 (= the armpit row) .. JU, columns -H..H across x (wearer's right to left)
        self.front = -np.ones((JU + 1, W), int); self.back = -np.ones((JU + 1, W), int)
        for k in range(-H, H + 1):
            self.front[0, k + H] = self.low[JA, NC // 2 + k]
            self.back[0, k + H] = self.low[JA, (-k) % NC]
        for j in range(1, JU + 1):
            for k in range(-H, H + 1):
                self.front[j, k + H] = n; n += 1
        for j in range(1, JU + 1):
            for k in range(-H, H + 1):
                if j == JU and abs(k) >= KN:
                    self.back[j, k + H] = self.front[j, k + H]      # shoulder seam
                else:
                    self.back[j, k + H] = n; n += 1
        # armhole loops, starting at the middle of the underarm, going to the front, over the top, down the back
        self.loop, self.sleeve = {}, {}
        for s, sg in SG.items():
            c = 3 * NC // 4 if s == 'L' else NC // 4
            to_front = -1 if s == 'L' else 1
            col = H + sg * H
            L = [self.low[JA, (c + to_front * q) % NC] for q in range(0, U)]
            L += [self.front[j, col] for j in range(0, JU + 1)]
            L += [self.back[j, col] for j in range(JU - 1, -1, -1)]
            L += [self.low[JA, (c - to_front * q) % NC] for q in range(U - 1, 0, -1)]
            self.loop[s] = np.array(L)
            m = len(L)
            g = np.empty((MS + 1, m), int); g[0] = L
            for r in range(1, MS + 1):
                g[r] = np.arange(n, n + m); n += m
            self.sleeve[s] = g
        self.n = n
        # faces with panel ids: 0 front, 1 back, 2 left sleeve, 3 right sleeve
        F, Pn = [], []
        for j in range(JA):
            for i in range(NC):
                a, b = self.low[j, i], self.low[j, (i + 1) % NC]
                c_, d = self.low[j + 1, (i + 1) % NC], self.low[j + 1, i]
                F.append((a, b, c_, d)); Pn.append(0 if NC // 4 <= i < 3 * NC // 4 else 1)
        for j in range(JU):
            for k in range(2 * H):
                F.append((self.front[j, k], self.front[j, k + 1], self.front[j + 1, k + 1], self.front[j + 1, k])); Pn.append(0)
                F.append((self.back[j, k + 1], self.back[j, k], self.back[j + 1, k], self.back[j + 1, k + 1])); Pn.append(1)
        for s in 'LR':
            g = self.sleeve[s]; m = g.shape[1]
            for r in range(MS):
                for q in range(m):
                    p = (g[r, q], g[r, (q + 1) % m], g[r + 1, (q + 1) % m], g[r + 1, q])
                    F.append(p if s == 'R' else p[::-1]); Pn.append(2 if s == 'L' else 3)
        self.Q, self.panel = np.array(F), np.array(Pn)
        U = []
        for j in range(JA):
            for i in range(NC):
                U.append((i, i + 1, i + 1, i))
        for j in range(JU):
            for k in range(-H, H):
                f = NC // 2 + k; U.append((f, f + 1, f + 1, f))
                b0, b1 = (-k, -k - 1) if k < 0 else (NC - k, NC - k - 1); U.append((b1, b0, b0, b1))
        U = [tuple(x / NC for x in u) for u in U]
        for s in 'LR':
            m = self.sleeve[s].shape[1]
            for r in range(MS):
                for q in range(m):
                    u = (1 - q / m, 1 - (q + 1) / m, 1 - (q + 1) / m, 1 - q / m)
                    U.append(u if s == 'R' else u[::-1])
        self.U = np.array(U)                     # u of every face corner
        self.neck = np.concatenate([self.front[JU, H - KN:H + KN + 1], self.back[JU, H - KN + 1:H + KN]])


# ─── neckline ─────────────────────────────────────────────────────────
def catmull_rom(P, n):
    P = np.asarray(P, float); out = []
    for i in range(len(P) - 1):
        p0, p1, p2, p3 = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    return np.concatenate(out + [P[-1:]])


def resample(P, n):
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    t = np.linspace(0, L[-1], n)
    return np.stack([np.interp(t, L, P[:, k]) for k in range(3)], 1), L[-1]


def to_surface(P, field, off, it=30):
    P = P.copy()
    for _ in range(it):
        d, g = field.grad(P)
        P -= g * (d - off)[:, None] * 0.8
    return P


COLLAR_W = 0.026


def neckline(R, field):
    """Half of the neckline (left side, x >= 0), from the point of the V to the centre back: the collar's
    inner edge, its outer edge (offset COLLAR_W over the cloth surface, mitred at the V) and directions."""
    Z = R.SHZ - 1.6118
    ctl = np.array([[0.0, -0.185, 1.654], [0.0330, -0.155, 1.688], [0.0625, -0.116, 1.718], [0.0865, -0.068, 1.742],
                    [0.0975, -0.020, 1.752], [0.0885, 0.031, 1.758], [0.054, 0.060, 1.757], [0.0, 0.068, 1.755]]) + [0, 0, Z]
    # mirror past both ends so the curve meets the centre line square at the back
    full = np.concatenate([ctl, (ctl * [-1, 1, 1])[-2:-3:-1]])
    c = catmull_rom(full, 40)[:40 * 7 + 1]
    # settle on the cloth surface, keeping x and the plan shape smooth
    for _ in range(6):
        for _ in range(12):                              # settle without moving sideways, so the V keeps its lines
            d, g = field.grad(c); g = g * [0.15, 1, 1]
            c = c - g * ((d - 0.0065) / np.maximum((g * g).sum(1), 0.2))[:, None] * 0.7
        c[0, 0] = 0; c[-1, 0] = 0
        s = c.copy()
        for _ in range(25):
            s[1:-1] = (s[:-2] + 2 * s[1:-1] + s[2:]) / 4
            s[-1, 1:] = s[-2, 1:]
        c = s
    c, L = resample(c, 181)
    return c, L


def surf_dirs(c, field):
    """outward direction across the collar, in the surface"""
    _, n = field.grad(c)
    t = np.gradient(c, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)
    o = np.cross(t, n); o /= np.linalg.norm(o, axis=1, keepdims=True)
    if (o * (c - c.mean(0))).sum() < 0:
        o = -o
    return o, n, t


# ─── jersey ───────────────────────────────────────────────────────────
GUSSET = 13                      # columns of the sleeve, each way from the middle of the underarm, that lie folded under the arm
SLEEVE_LEN = 0.074               # shoulder joint -> sleeve hem along the arm
SLEEVE_GAP = 0.0062              # the hem's distance from the arm

def lerp(a, b, t):
    return a + (b - a) * t


def jersey_embed(R, P, hull, waist_z, hem_drop, offset, tilt=(0, 0)):
    """first placement of the pattern round the collider, then shrink-wrapped to a taut surface"""
    V = np.zeros((P.n, 3)); NC, JA, JU, H, KN, MS = P.NC, P.JA, P.JU, P.H, P.KN, P.MS
    z_a = R.SHZ - 0.112
    z_h = waist_z - hem_drop
    # torso ring: rays from the axis
    zs = np.linspace(z_h, z_a, JA + 1)
    th = (np.arange(NC) / NC - 0.5) * 2 * np.pi               # 0 = front, + = the wearer's left
    for j, z in enumerate(zs):
        d = np.stack([np.sin(th), -np.cos(th), np.zeros(NC)], 1)
        # the rows tip with the waistband toward the hem, so the slack is the same all round
        tip = (1 - j / JA) ** 1.5 * np.stack([0 * th, 0 * th, tilt[0] * 0.17 * np.sin(th) - tilt[1] * 0.14 * np.cos(th)], 1)
        # equal arc spacing: march out to the hull
        o_ = np.array([0, YC, z]) + tip
        r = _ray(hull, o_, d, offset, 0.30, cap_x=0.215)
        p = o_ + d * r[:, None]
        # respace the columns by arc length, separately for front and back, keeping the side seams at the sides
        q = np.concatenate([p, p[:1]])
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
        k0, k1 = NC // 4, 3 * NC // 4
        tgt = np.empty(NC)
        tgt[:k0] = np.linspace(0, L[k0], k0, endpoint=False)
        tgt[k0:k1] = np.linspace(L[k0], L[k1], k1 - k0, endpoint=False)
        tgt[k1:] = np.linspace(L[k1], L[NC], NC - k1, endpoint=False)
        V[P.low[j]] = np.stack([np.interp(tgt, L, q[:, k]) for k in range(3)], 1)
    # neckline
    CF = collar_frame(R, hull)
    outer = collar_outer(CF)
    oL, Lo = resample(outer, 400)
    # shoulder ridge from the collar to the armhole
    i_sh = int(np.argmax(oL[:, 0]))                          # the widest point of the neckline: the shoulder seam
    neck_front = resample(oL[:i_sh + 1], KN + 1)[0]          # V point -> shoulder
    neck_back = resample(oL[i_sh:][::-1], KN + 1)[0]         # centre back -> shoulder
    top_x = R.SHX - 0.062
    a = oL[i_sh]
    ridge = np.linspace(a, [top_x + 0.0, -0.006, a[2] - 0.02], H - KN + 1)
    ridge = to_surface(ridge, hull, offset)
    ends_f = np.concatenate([neck_front, ridge[1:]])          # |k| = 0..H
    ends_b = np.concatenate([neck_back, ridge[1:]])
    mir = np.array([-1, 1, 1])
    for k in range(-H, H + 1):
        for G, ends, sy in ((P.front, ends_f, -1), (P.back, ends_b, 1)):
            e = ends[abs(k)] * (mir if k < 0 else 1)
            if G is P.back:
                pass
            s = V[G[0, k + H]]
            for j in range(1, JU + 1):
                t = j / JU
                p = lerp(s, e, t)
                bulge = 0.06 * math.sin(math.pi * t)
                p = p + np.array([0, sy * bulge, 0.35 * bulge])
                V[G[j, k + H]] = p
    # sleeves: from the armhole down the arm
    for s, sg in SG.items():
        g = P.sleeve[s]; ax = R.ARM[s]
        L0 = V[g[0]]
        m = len(L0)
        lat = unit(np.array([sg, 0, 0]) - ax * ax[0] * sg)       # away from the body
        fr = np.cross(ax, lat); fr = fr if fr[1] < 0 else -fr     # toward the front
        phi = 2 * np.pi * np.arange(m) / m
        dh = -np.cos(phi)[:, None] * lat + np.sin(phi)[:, None] * fr
        ca = np.array([R.SH[s][0] - sg * 0.045, R.SH[s][1] + 0.002, R.SHZ + 0.0])
        ch = R.SH[s] + ax * SLEEVE_LEN
        cm = R.SH[s] + ax * 0.02
        da = L0 - ca; Ra = np.linalg.norm(da, axis=1); da /= Ra[:, None]
        for r in range(1, MS + 1):
            t = r / MS
            C = (1 - t) ** 2 * ca + 2 * t * (1 - t) * cm + t * t * ch
            k = ss(0, 1, t) * 0.5 + t * 0.5
            d = lerp(da, dh, k); d /= np.linalg.norm(d, axis=1, keepdims=True)
            rr = _ray(hull, C, d, offset, 0.2, last=True)
            inn = np.clip(-(d @ lat), 0, 1)
            lim = lerp(Ra, 0.07, min(1, 1.5 * t))
            rr = np.where(inn > 0.2, np.minimum(rr, lerp(0.2, lim, ss(0.2, 0.55, inn))), rr)
            V[g[r]] = C + d * rr[:, None]
    return V, outer


def _ray(field, o, d, off, rmax, cap_x=None, n=90, last=False):
    """outermost crossing of the level set along rays from inside (first exit)"""
    r = np.linspace(0.02, rmax, n)
    P = np.reshape(o, (-1, 1, 3)) + d[:, None] * r[None, :, None]
    v = field(P.reshape(-1, 3)).reshape(len(d), n) - off
    if cap_x is not None:
        v = np.maximum(v, np.abs(P[..., 0]) - cap_x)
    out = v > 0
    i = np.where(out.any(1), out.argmax(1), n - 1); i = np.maximum(i, 1)
    if last:
        i = np.clip(n - (~out[:, ::-1]).argmax(1), 1, n - 1)
    a, b = v[np.arange(len(d)), i - 1], v[np.arange(len(d)), i]
    f = np.clip(-a / np.where(np.abs(b - a) < 1e-9, 1e-9, b - a), 0, 1)
    return r[i - 1] + (r[i] - r[i - 1]) * f


def collar_frame(R, field):
    """the collar band as a ruled strip: stations along the left half of the neckline from the V to the
    centre back. Negative stations carry the outer edge on past the V so the two halves meet in a mitre."""
    c, L = neckline(R, field)
    o, n, t = surf_dirs(c, field)
    o[0] = unit(o[0]); T0 = unit(c[6] - c[0])
    o[-1] = unit(o[-1] * [0, 1, 1])
    s_ext = o[0, 0] * COLLAR_W / T0[0]                  # how far the outer edge runs on to the centre line
    return dict(c=c, o=o, n=n, T0=T0, L=L, s_ext=s_ext, field=field)


def collar_points(C, s, t, h):
    """points at arc length s (< 0: the mitre), across t (0 neck edge .. 1 outer edge), height h over the cloth"""
    L = C['L']; ss_ = np.linspace(0, L, len(C['c']))
    sc = np.clip(s, 0, L)
    c = np.stack([np.interp(sc, ss_, C['c'][:, k]) for k in range(3)], 1)
    o = np.stack([np.interp(sc, ss_, C['o'][:, k]) for k in range(3)], 1); o /= np.linalg.norm(o, axis=1, keepdims=True)
    p = c + np.minimum(s, 0)[:, None] * C['T0'] + o * (t * COLLAR_W)[:, None]
    x0 = p[:, 0].copy()
    q = to_surface(p, C['field'], 0.005, 14)
    # blend: the neck edge keeps the smooth curve, the outer edge lies on the cloth
    w = ss(0.0, 0.8, t)[:, None]
    q = p + (q - p) * w
    _, n = C['field'].grad(q)
    q = q + n * np.reshape(h, (-1, 1))
    q[:, 0] = np.where((s <= 0) & (x0 < 1e-6), 0, np.maximum(q[:, 0], 0))
    q[s >= L - 1e-9, 0] = 0
    return q


def collar_outer(C):
    s = np.concatenate([np.linspace(-C['s_ext'], 0, 24, endpoint=False), np.linspace(0, C['L'], 240)])
    P = collar_points(C, s, np.ones(len(s)), 0 * s)
    P[0, 0] = 0
    return P


class Waist:
    """top edge of the pants: a plane tipped with the hips, a little lower at the back,
    where it would otherwise ride on the shelf over the seat"""
    def __init__(self, R):
        self.z0 = (R.HIP['L'][2] + R.HIP['R'][2]) / 2 + 0.062
        self.sx = (R.HIP['L'][2] - R.HIP['R'][2]) / (R.HIP['L'][0] - R.HIP['R'][0]) * 0.8
        self.sy = -0.05

    def z(self, x, y):
        return self.z0 + self.sx * x + self.sy * (y - YC)


def jersey_drape(R, P, hull, col, body, waist, pants_field, log=print):
    V, outer = jersey_embed(R, P, hull, waist.z0, 0.018, 0.004, (waist.sx, waist.sy))
    NC = P.NC
    kind_low = np.zeros(P.n, bool); kind_low[P.low.ravel()] = True
    rowof = -np.ones(P.n, int); rowof[P.low.ravel()] = np.repeat(np.arange(P.JA + 1), NC)
    z_pl = R.SHZ - 0.17
    def ew(a, b):
        # below the pads only the vertical threads pull: the jersey hangs from the plates to the waist
        ring = kind_low[a] & kind_low[b] & (rowof[a] == rowof[b])
        k = ss(z_pl - 0.05, z_pl + 0.05, V[a, 2])
        return np.where(ring, 0.35 + 0.65 * k, 1.0)
    pins0 = np.concatenate([P.neck, P.low[0]])
    hems = np.concatenate([P.sleeve['L'][-1], P.sleeve['R'][-1]])
    W = pc.shrinkwrap(V, P.Q, hull, 0.004, iters=220, fixed=np.concatenate([pins0, hems]), edge_w=ew)
    # below the edge of the pad the sleeve draws in and its hem closes on the arm, except where it passes under the arm:
    # there the cloth folded against the ribs would come out through it
    for s, sg in SG.items():
        g = P.sleeve[s]; ax_ = R.ARM[s]
        for r in range(P.MS - 20, P.MS + 1):
            q = W[g[r]] - W[g[r]].mean(0); q -= np.outer(q @ ax_, ax_); q /= np.linalg.norm(q, axis=1, keepdims=True)
            d, n = body.grad(W[g[r]]); n -= np.outer(n @ ax_, ax_)
            W[g[r]] -= n * (np.maximum(d - SLEEVE_GAP, 0) * ss(P.MS - 22, P.MS + 1, r) * ss(-0.6, 0.3, q[:, 0] * sg))[:, None]
    # pants ledge the jersey blouses over
    X, Y, Z = col.coords()
    ledge = body.with_data(np.maximum(pants_field.d - 0.0015, Z - (waist.z0 + waist.sx * X + waist.sy * (Y - YC))))
    # the hem ends at the waistband, just inside the pants
    hem = W[P.low[0]].copy()
    d = hem - [0, YC, 0]; d[:, 2] = 0; d /= np.linalg.norm(d, axis=1, keepdims=True)
    for _ in range(3):
        hem[:, 2] = waist.z(hem[:, 0], hem[:, 1]) - 0.012      # tucked: it ends out of sight behind the band
        r = _ray(body, np.stack([0 * hem[:, 0], 0 * hem[:, 0] + YC, hem[:, 2]], 1), d, 0.0035, 0.3)
        hem[:, :2] = [0, YC] + d[:, :2] * r[:, None]
    # turned a little with the hips, so the pull runs diagonally across the front
    a = math.radians(3.5); hem[:, :2] = [0, YC] + (hem[:, :2] - [0, YC]) @ np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]])

    idx, rest, k, kind = pc.cloth_constraints(P.Q, W, bend=0.02)
    slv = np.zeros(P.n, int)
    for s, sg in SG.items():
        slv[P.sleeve[s][1:].ravel()] = sg
    rest = rest * _ease(W, idx, slv, R, z_pl)
    # the blouse: the tucked end lies against the pants, the cloth above it hangs outside that layer
    rows = np.where(rowof >= 0, rowof, 40)
    loff = 0.002 + 0.0045 * ss(4.0, 7.5, rows)
    # tucked in by hand: uneven slack round the waist, and more cloth than the band has room for, so it gathers
    th_ = np.arctan2(W[:, 0], -(W[:, 1] - YC))
    uneven = 0.40 * np.sin(3 * th_ + 0.6) + 0.34 * np.sin(5 * th_ + 2.1) + 0.30 * np.sin(8 * th_ + 4.0) + 0.24 * np.sin(13 * th_ + 1.0) + 0.28 * (np.abs(np.sin(th_)) - 0.45)
    uneven = uneven + 0.3 * np.exp(-((np.pi - np.abs(th_)) / 0.75) ** 2)            # the seat pulls the band down, the shirt stays
    def tuck(W_, idx_, rw, un):
        r = (rw[idx_[:, 0]] + rw[idx_[:, 1]]) / 2; u = (un[idx_[:, 0]] + un[idx_[:, 1]]) / 2
        dv = W_[idx_[:, 0]] - W_[idx_[:, 1]]; f = (dv[:, 2] / np.maximum(np.linalg.norm(dv, axis=1), 1e-9)) ** 2
        near = 1 - ss(9, 22, r)
        return 1 + near * (f * 0.03 * u + (1 - f) * 0.020)
    rest = rest * tuck(W, idx, rows, uneven)
    # the turned hem of the sleeves is double: it keeps its shape
    hemk = np.zeros(P.n)
    for s in 'LR':
        for r in range(P.MS - 4, P.MS + 1):
            hemk[P.sleeve[s][r]] = 1
    stiff = (hemk[idx[:, 0]] + hemk[idx[:, 1]]) == 2
    rest = np.where(stiff, rest / _ease(W, idx, slv, R, z_pl) * 1.004, rest); k = np.where(stiff & (kind == 2), 0.4, k)
    log('  jersey coarse drape')
    X1 = pc.drape(W, idx, rest, k, kind, col, CLOTH, pins=pins0, pin_target=np.concatenate([W[P.neck], hem]),
                  steps=220, iters=24, dt=1 / 120, gravity=2.5, damp=0.05, friction=0.25,
                  second=(ledge, loff, _mask(P.n, P.low[0], P.low[1])), squash=0.8)
    # refine: the fine mesh gets the same pattern with a little more ease, which goes into small folds
    NQ, par = pc.subdivide(P.Q, P.n)
    X2 = pc.smooth(X1[par].mean(1), NQ, 2, 0.5)
    W2 = pc.smooth(W[par].mean(1), NQ, 1, 0.5)
    pf = np.concatenate([np.where((_mask(P.n, P.neck)[par] == 0).all(1))[0], np.where((_mask(P.n, P.low[0])[par] == 0).all(1))[0]])
    nn = (_mask(P.n, P.neck)[par] == 0).all(1).sum()
    tgt = np.concatenate([W[P.neck], hem]); full = np.zeros((P.n, 3)); full[np.concatenate([P.neck, P.low[0]])] = tgt
    pt = full[par].mean(1)[pf]
    idx2, rest2, k2, kind2 = pc.cloth_constraints(NQ, W2, bend=0.03)
    rest2 = rest2 * _ease(W2, idx2, slv[par].sum(1), R, z_pl, 0.003)
    rest2 = rest2 * tuck(W2, idx2, rows[par].mean(1), uneven[par].mean(1))
    X2[pf] = pt
    h2 = hemk[par].min(1); stiff = (h2[idx2[:, 0]] + h2[idx2[:, 1]]) == 2
    rest2 = np.where(stiff, np.linalg.norm(W2[idx2[:, 0]] - W2[idx2[:, 1]], axis=1) * 1.004, rest2); k2 = np.where(stiff & (kind2 == 2), 0.4, k2)
    log('  jersey fine drape')
    X3 = pc.drape(X2, idx2, rest2, k2, kind2, col, CLOTH, pins=pf, steps=170, iters=26, dt=1 / 120, gravity=2.5, damp=0.05,
                  friction=0.25, second=(ledge, loff[par].mean(1), _mask(len(X2), pf)), squash=0.85)
    return dict(W=W, X1=X1, NQ=NQ, par=par, X3=X3, W2=W2, outer=outer, ledge=ledge, hem=hem, slv=slv, z_pl=z_pl)


def hang_back(P, X, row, par, pants_f, waist):
    """behind, the shirt hangs in a nearly straight line from the shoulder blades to the band and stands clear of the small
    of the back; the solver lets it follow the spine and then piles the slack up in a ledge on the shelf over the seat"""
    RIM, TOP = 3.0, 30.0                                                            # rows of the cloth: the lowest edge, and where the drape is left alone
    xs = np.linspace(-0.18, 0.18, 37); rear = X[:, 1] > YC; ker = np.hanning(11)[1:-1]; ker /= ker.sum()
    even = lambda a: np.convolve(np.pad(a, 4, mode='edge'), ker, 'valid'); f = lambda a: np.interp(X[:, 0], xs, even(a))
    q = np.stack([xs, np.full(37, YC + 0.25), np.zeros(37)], 1); q[:, 2] = waist.z(xs, YC + 0.12) - 0.018; rim = q[:, 2].copy()
    for _ in range(60):                                                             # the pants at the band, seen from behind
        q[:, 1] -= 0.8 * (pants_f.grad(q)[0] - 0.0070)
    at = rear & (np.abs(row - TOP) < 0.8); top = np.array([np.median(X[at & (np.abs(X[:, 0] - x) < 0.012)], 0) for x in xs])
    turn = np.full(P.n, 99.0); turn[P.low.ravel()] = np.tile(np.minimum(np.arange(P.NC), P.NC - np.arange(P.NC)), P.JA + 1)
    turn = turn[par].mean(1)                                                        # columns from the centre back; the mesh side panel starts at 22
    t = np.clip((row - RIM) / (TOP - RIM), 0, 1); z = f(rim) + (f(top[:, 2]) - f(rim)) * t + 0.004 * np.clip(RIM - row, 0, 3)
    y = f(q[:, 1]) + (f(top[:, 1]) - f(q[:, 1])) * t - 0.030 * t * (1 - t)
    w = rear * (1 - ss(TOP - 9, TOP + 1, row)) * (1 - ss(12, 20, turn))
    X = X.copy(); X[:, 1] += (y - X[:, 1]) * w; X[:, 2] += (z - X[:, 2]) * w
    return X


def jersey_base(P, jersey, R, col, noarm, pads, pants_f, waist):
    """the drape evened out into the surface the folds are put on"""
    NQ, par = jersey['NQ'], jersey['par']; X = jersey['X3']
    X = pc.smooth(X, NQ, 4, 0.45, mu=-0.47, fixed=np.where(np.bincount(NQ.ravel(), minlength=len(X)) < 4)[0])
    # the blouse: iron out creases finer than the cloth would hold and keep the tucked layer behind the outer one
    row = np.full(P.n, 99.0); row[P.low.ravel()] = np.repeat(np.arange(P.JA + 1), P.NC); row = row[par].mean(1)
    free = (row > 4.2) & (row < 17)
    X = np.where(free[:, None], pc.smooth(X, NQ, 2, 0.5, fixed=np.where(~free)[0]), X)
    X = hang_back(P, X, row, par, pants_f, waist)
    rad = X - [0, YC, 0]; rad[:, 2] = 0; rad /= np.linalg.norm(rad, axis=1, keepdims=True)
    X = X - rad * (0.007 * (1 - ss(3.2, 4.6, row)))[:, None]
    ribs = noarm.with_data(np.minimum(noarm.d, pads.d))
    return fair_underarm(P, X, NQ, par, R, col, ribs, pants_f, waist), row


def fair_underarm(P, X, NQ, par, R, col, ribs, pants, waist):
    """the few centimetres of cloth caught between the arm and the chest: the solver crumples them into
    creases smaller than the mesh. Iron them into a clean gusset, and the sleeve hem into an even ring."""
    w = np.zeros(len(X)); pit = np.zeros(len(X))
    for s in 'LR':
        d = np.linalg.norm(X - X[P.loop[s][0]], axis=1); w = np.maximum(w, 1 - ss(0.035, 0.080, d))
        r = np.zeros(P.n); r[P.sleeve[s].ravel()] = np.repeat(np.arange(P.MS + 1), P.sleeve[s].shape[1])
        w = np.maximum(w, 0.5 * ss(P.MS - 3.5, P.MS - 1, r[par].mean(1)))
        e = np.linalg.norm((X - [SG[s] * 0.18, -0.01, R.SHZ - 0.19]) / [0.08, 0.10, 0.09], axis=1)
        pit = np.maximum(pit, np.maximum(1 - ss(0.045, 0.11, d), 1 - ss(0.75, 1.15, e)))
    # and the strip below, where the arm rubs along the ribs
    ang = np.abs(np.abs(np.arctan2(X[:, 0], -(X[:, 1] - YC))) - np.pi / 2); z = X[:, 2] - (R.SHZ - 0.112)
    w = np.maximum(w, 0.9 * (1 - ss(0.35, 0.75, ang)) * ss(-0.25, -0.15, z) * (1 - ss(0.0, 0.02, z)) * (np.abs(X[:, 0]) < 0.25))
    # and the blouse at the centre back, where slack from both sides meets and knots
    lo = np.full(P.n, 99.0); lo[P.low.ravel()] = np.repeat(np.arange(P.low.shape[0]), P.low.shape[1]); lo = lo[par].mean(1)
    w = np.maximum(w, 0.7 * ss(0.4, 1.5, lo) * (1 - ss(9, 14, lo)) * (1 - ss(0.025, 0.07, np.abs(X[:, 0]))) * (X[:, 1] > YC))
    ptr, adj = pc.neighbours(NQ, len(X)); row = np.repeat(np.arange(len(X)), np.diff(ptr))
    # an edge of the cloth is evened out along itself only
    edge = np.bincount(NQ.ravel(), minlength=len(X)) < 3
    ew = np.where(edge[row] & ~edge[adj], 0.0, 1.0); ds = np.maximum(np.bincount(row, ew, len(X)), 1)[:, None]
    # the corners of the blouse over the hips: soft rolls, not crumples
    w = np.maximum(w, 0.42 * (1 - ss(0.30, 0.62, ang)) * ss(3.0, 6.0, lo) * (1 - ss(30, 46, lo)))
    X = X.copy(); cnt = np.maximum(np.diff(ptr), 1)[:, None]
    avg = lambda a: np.stack([np.bincount(row, a[adj, k], len(X)) for k in range(3)], 1) / cnt
    seat = (lo > 3) & (lo < 34) & (X[:, 1] > YC) & (np.abs(X[:, 0]) < 0.16)
    # the solver leaves a lip of doubled cloth right below the arm: that patch is relaxed until it lies flat
    # on the ribs, and the arm (which holds the lip up) rests against it
    rib = np.zeros(P.n)
    for s in 'LR':
        g = P.sleeve[s]; q = np.arange(g.shape[1]); q = np.minimum(q, g.shape[1] - q); rib[g] = 1 - ss(GUSSET - 5, GUSSET, q)
    rib[np.unique(P.Q[P.panel < 2])] = 1; rib = rib[par].mean(1) * (pit > 0); on = rib > 0
    for it in range(-240, 60):
        if it < 0:
            f = 0.9 * pit
        else:
            f = 0.6 * w
        A = np.stack([np.bincount(row, X[adj, k] * ew, len(X)) for k in range(3)], 1) / ds
        X += (A - X) * f[:, None]
        d, g = col.grad(X)
        dr, gr = ribs.grad(X[on]); t = rib[on]; d[on] += (dr - d[on]) * t; g[on] += (gr - g[on]) * t[:, None]
        # pushed off the body and the pants; the push is spread over the cloth around, or it leaves teeth
        push = np.zeros_like(X); m = (f > 0) & (d < 0.0022)
        push[m] = g[m] * np.minimum(0.0022 - d[m], 0.003)[:, None]
        if it < 0:
            X += push
            continue
        d2, g2 = pants.grad(X); m = seat & (d2 < 0.0045) & (X[:, 2] < waist.z(X[:, 0], X[:, 1]) - 0.003)
        push[m] += g2[m] * np.minimum(0.0045 - d2[m], 0.003)[:, None]
        q = push
        for _ in range(3 if it < 45 else 10):
            q = avg(q)
        X += (0.5 * push if it < 45 else 0) + q
    return X


def _ease(W, idx, sl, R, z_pl, extra=0.0):
    m = (W[idx[:, 0]] + W[idx[:, 1]]) / 2; dv = W[idx[:, 0]] - W[idx[:, 1]]
    dv /= np.maximum(np.linalg.norm(dv, axis=1, keepdims=True), 1e-9)
    s = sl[idx].sum(1)
    axis = np.where((s > 0)[:, None], R.ARM['L'], np.where((s < 0)[:, None], R.ARM['R'], [0, 0, 1.0]))
    f = np.einsum('ij,ij->i', dv, axis) ** 2
    t = 1 - ss(z_pl - 0.10, z_pl + 0.02, m[:, 2])
    ev = 0.006 + (0.018 + extra) * t; eh = 0.005 + (0.004 + extra) * t
    ev = np.where(s != 0, 0.080 + extra, ev); eh = np.where(s != 0, 0.004 + extra, eh)
    return 1 + ev * f + eh * (1 - f)


def _mask(n, *off):
    m = np.ones(n)
    for o in off:
        m[o] = 0
    return m


# ─── pants ────────────────────────────────────────────────────────────
# The lower leg from knee (t = 0) to ankle joint (1), mm: distance of the inner and outer edge and of the shin and
# the back of the calf from the knee-ankle line. A big lean calf: fullest a third of the way down, the outer head
# higher than the inner, a straight shin, and a steady taper into the Achilles tendon.
LEG_T = [0.00, 0.08, 0.15, 0.22, 0.28, 0.34, 0.40, 0.46, 0.52, 0.58, 0.64, 0.70, 0.76, 0.82, 0.87, 0.92, 1.00]
LEG_IN = [58, 50, 46.5, 47.5, 50, 52, 52.5, 50.5, 46, 41, 36.5, 32.5, 30, 28.5, 28, 29.5, 33]
LEG_OUT = [60, 63, 67, 71, 73.5, 73.5, 70.5, 66, 61, 56, 51.5, 48, 46, 45.5, 46, 47, 45]
LEG_SHIN = [57, 54, 50.5, 47.5, 45, 43, 41, 39, 37, 35.5, 34, 32.5, 32, 32.5, 34.5, 39, 60]
LEG_CALF = [77, 82, 90, 97.5, 102, 102.5, 99.5, 93, 84.5, 75.5, 67.5, 61, 57, 54.5, 53.5, 53.5, 58]


def leg_frame(R, s):
    ax = R.SHIN[s]; lat = unit(np.array([SG[s], 0, 0]) - ax * ax[0] * SG[s]); fr = np.cross(ax, lat)
    return R.KNEE[s], ax, lat, fr if fr[1] < 0 else -fr, float(np.linalg.norm(R.ANK[s] - R.KNEE[s]))


def shape_legs(B):
    """the base mesh has a heavy calf that ends in a pipe: its sections between knee and ankle are fitted to LEG_*"""
    R = Rig(B['J']); V = B['verts'].copy(); T = np.linspace(-0.04, 1.04, 109)
    for _ in range(3):
        F, _q, A = catmull(V, B['faces'], 2, {'leg': B['leg']})
        for s, sg in SG.items():
            k, ax, lat, fr, L = leg_frame(R, s); own = lambda X, a: (a > 0.5) & (X[:, 0] * sg > 0)
            q = F[own(F, A['leg'])] - k; t = q @ ax / L; x, y = q @ lat, q @ fr
            ext = np.array([[-x[m].min(), x[m].max(), y[m].max(), -y[m].min()] for m in (np.abs(t - c) < 0.02 for c in T)])
            ext = np.stack([np.convolve(np.pad(e, 4, 'edge'), np.hanning(11)[1:-1] / np.hanning(11).sum(), 'valid') for e in ext.T], 1)
            now = [np.interp(T, T, e) for e in ext.T]
            i = np.where(own(V, B['leg']))[0]; q = V[i] - k; t = q @ ax / L; m = (t > 0) & (t < 1); i, q, t = i[m], q[m], t[m]
            a = (ss(0, 0.10, t) * (1 - ss(0.90, 1.0, t)))[:, None]; d = 0
            for w, (e0, l0), (e1, l1) in ((lat, (now[0], LEG_IN), (now[1], LEG_OUT)), (fr, (now[3], LEG_CALF), (now[2], LEG_SHIN))):
                u = q @ w; g = lambda y, X: np.interp(t, X, y)
                lo, hi, lo2, hi2 = -g(e0, T), g(e1, T), -g(l0, LEG_T) / 1e3, g(l1, LEG_T) / 1e3
                d = d + ((lo2 + (u - lo) * (hi2 - lo2) / (hi - lo)) - u)[:, None] * w
            V[i] += a * d
    B['verts'] = V
    return B


PANTS_HEM = -0.006                # below the knee joint, along the shin


def leg_pads(R, body):
    """thigh boards and knee pads in the pants' pockets, thin with a rounded edge"""
    X, Y, Z = body.coords()
    base = body.blur(0.012)
    t = 0
    for s, sg in SG.items():
        def pad(c, ax, turn, w, l, th, e):
            f = np.array([0, -1, 0]) - ax * (-ax[1]); f = unit(f); o = np.cross(ax, f); o = o if o[0] * sg > 0 else -o
            f, o = f * math.cos(turn) + o * math.sin(turn), o * math.cos(turn) - f * math.sin(turn)
            dx, dy, dz = X - c[0], Y - c[1], Z - c[2]
            a = dx * ax[0] + dy * ax[1] + dz * ax[2]
            fr = dx * f[0] + dy * f[1] + dz * f[2]; la = dx * o[0] + dy * o[1] + dz * o[2]
            q = (np.abs(a / l) ** 4 + np.abs(la / w) ** 4) ** 0.25
            return th * (1 - ss(1 - e, 1 + e * 0.5, q)) * (fr > 0) * (X * sg > 0.0)
        TH = R.THIGH[s]
        t = np.maximum(t, pad(lerp(R.HIP[s], R.KNEE[s], 0.53), TH, 0.36, 0.060, 0.084, 0.0060, 0.09))
        t = np.maximum(t, pad(R.KNEE[s] - TH * 0.036, unit(TH + R.SHIN[s]), 0.10, 0.050, 0.060, 0.0050, 0.10))
    return body.with_data(np.minimum(body.d, base.d - t))


class PantsPattern:
    """Two legs. Each has NO cells from the front centre round the outseam to the back centre and NI cells
    along the crotch seam and inseam side. Rows 0 (waist) .. JC (crotch) .. JC + JL (hem)."""
    NO, NI, JC, JL = 46, 20, 22, 56

    def __init__(self):
        NO, NI, JC, JL = self.NO, self.NI, self.JC, self.JL
        n = 0
        self.cf = np.arange(JC + 1); n = JC + 1                    # centre front seam
        self.cb = np.arange(n, n + JC + 1); n += JC + 1            # centre back seam
        self.br = np.arange(n, n + NI - 1); n += NI - 1            # crotch seam, front -> back
        self.up, self.leg = {}, {}
        for s in 'LR':
            g = np.empty((JC + 1, NO + 1), int)
            g[:, 0], g[:, -1] = self.cf, self.cb
            for j in range(JC + 1):
                g[j, 1:-1] = np.arange(n, n + NO - 1); n += NO - 1
            self.up[s] = g
            M = NO + NI
            l = np.empty((JL + 1, M), int)
            l[0] = np.concatenate([g[JC], self.br[::-1]])
            for j in range(1, JL + 1):
                l[j] = np.arange(n, n + M); n += M
            self.leg[s] = l
        self.n = n
        F, Pn = [], []
        for s in 'LR':
            g, l = self.up[s], self.leg[s]; M = l.shape[1]
            for j in range(JC):
                for i in range(NO):
                    q = (g[j, i], g[j + 1, i], g[j + 1, i + 1], g[j, i + 1])
                    F.append(q if s == 'L' else q[::-1]); Pn.append((0 if s == 'L' else 2) + (i >= NO // 2))
            for j in range(JL):
                for i in range(M):
                    q = (l[j, i], l[j + 1, i], l[j + 1, (i + 1) % M], l[j, (i + 1) % M])
                    F.append(q if s == 'L' else q[::-1])
                    fr = i < NO // 2 or i >= NO + NI // 2
                    Pn.append((0 if s == 'L' else 2) + (not fr))
        self.Q, self.panel = np.array(F), np.array(Pn)
        U = []
        for s in 'LR':
            M = NO + NI
            uu = lambda i: 0.5 + (NO / 2 - i) / M
            for j in range(JC):
                for i in range(NO):
                    q = (uu(i), uu(i), uu(i + 1), uu(i + 1)); U.append(q if s == 'L' else q[::-1])
            for j in range(JL):
                for i in range(M):
                    o = 1.0 if i >= NO + NI // 2 else 0.0
                    q = (uu(i) + o, uu(i) + o, uu(i + 1) + o, uu(i + 1) + o); U.append(q if s == 'L' else q[::-1])
        self.U = np.array(U)
        self.waist = np.concatenate([self.up['L'][0], self.up['R'][0][1:-1]])

    def waist_ring(self):
        """the top edge as a closed loop, and the row below it"""
        return [np.concatenate([self.up['L'][j], self.up['R'][j][1:-1][::-1]]) for j in (0, 1)]


def pants_embed(R, P, hull, waist, offset):
    V = np.zeros((P.n, 3)); NO, NI, JC, JL = P.NO, P.NI, P.JC, P.JL
    # height of the crotch
    zz = np.linspace(0.85, 1.15, 301)
    ins = hull(np.stack([0 * zz, 0 * zz - 0.012, zz], 1)) < offset
    zc = zz[ins.argmax()]
    zf, zb = zc + 0.030, zc + 0.030
    for s, sg in SG.items():
        th = np.linspace(0, np.pi, NO * 6 + 1) * sg
        for j in range(JC + 1):
            t = j / JC
            # rows tip from the waist plane to the crotch line
            d = np.stack([np.sin(th), -np.cos(th), 0 * th], 1)
            o = np.tile([0, YC + 0.02, 0.0], (len(th), 1))
            p = o + d * 0.15
            for _ in range(3):
                zw = waist.z(p[:, 0], p[:, 1])
                zl = zf + (zb - zf) * (np.abs(th) / np.pi) + 0.045 * np.sin(np.abs(th))
                o[:, 2] = zw + (zl - zw) * t
                r = _ray(hull, o, d, offset, 0.32); p = o + d * r[:, None]
            k = len(th) // 2
            V[P.up[s][j]] = np.concatenate([resample(p[:k + 1], NO // 2 + 1)[0], resample(p[k:], NO // 2 + 1)[0][1:]])
    f, b = V[P.cf[-1]], V[P.cb[-1]]
    u = np.linspace(0, 1, NI + 1)[1:-1]
    br = lerp(f, b, u[:, None]); br[:, 2] = zc - 0.000 + 0.03 * np.abs(2 * u - 1) ** 3; br[:, 0] = 0
    V[P.br] = br
    for s, sg in SG.items():
        l = P.leg[s]; M = l.shape[1]
        hem_c = R.KNEE[s] + R.SHIN[s] * PANTS_HEM
        ring0 = V[l[0]]
        c0 = np.array([R.HIP[s][0] * 0.92, (R.HIP[s][1] + 0.01), ring0[:, 2].mean()])
        L1 = np.linalg.norm(R.KNEE[s] - c0); L = L1 + PANTS_HEM
        m_ = np.arange(M)
        for j in range(1, JL + 1):
            t = j / JL; q = t * L
            C = c0 + (R.KNEE[s] - c0) * min(1, q / L1) + R.SHIN[s] * max(0, q - L1)
            ax = unit(lerp(unit(R.KNEE[s] - c0), R.SHIN[s], ss(L1 - 0.06, L1 + 0.05, q)))
            lat = unit(np.array([sg, 0, 0]) - ax * ax[0] * sg); fr = np.cross(ax, lat); fr = fr if fr[1] < 0 else -fr
            # seams: outseam (i = NO/2) at the outer side, inseam (NO + NI/2) at the inner side
            ph = np.where(m_ <= NO, np.pi * (0.5 - m_ / NO), 0)
            io = m_ / NO
            top_ang = np.where(m_ <= NO, np.pi / 2 * 1.28 * (1 - 2 * io), 0)
            k = (m_ - NO) / NI
            top_in = -np.pi / 2 * 1.28 - (2 * np.pi - np.pi * 1.28) * k
            A0 = np.where(m_ <= NO, top_ang, top_in)
            even = np.pi / 2 * (NO / M * 2) * 1.0
            A1 = np.where(m_ <= NO, np.pi * NO / M * (1 - 2 * io), -np.pi * NO / M - 2 * np.pi * NI / M * k)
            A = lerp(A0, A1, ss(0, 0.35, t))
            d = np.cos(A)[:, None] * lat + np.sin(A)[:, None] * fr
            rr = _ray(hull, np.tile(C, (M, 1)), d, offset, 0.16)
            V[l[j]] = C + d * rr[:, None]
    return V, zc


def pants_drape(R, P, hull, col, waist, log=print):
    V, zc = pants_embed(R, P, hull, waist, 0.003)
    hems = np.concatenate([P.leg['L'][-1], P.leg['R'][-1]])
    fix = np.concatenate([P.waist, hems])
    W = pc.shrinkwrap(V, P.Q, hull, 0.0032, iters=160, fixed=fix)
    for s in 'LR':
        g = P.leg[s][-1]; c = W[g].mean(0); W[g] += 0.0018 * (W[g] - c) / np.linalg.norm(W[g] - c, axis=1, keepdims=True)
    NQ, par = pc.subdivide(P.Q, P.n)
    W2 = pc.smooth(W[par].mean(1), NQ, 1, 0.5)
    isf = _mask(P.n, fix); pf = np.where((isf[par] == 0).all(1))[0]
    W2[pf] = W[par].mean(1)[pf]
    ptr = None
    out = {}
    legs = np.zeros(P.n); legs[P.leg['L'][1:].ravel()] = 1; legs[P.leg['R'][1:].ravel()] = -1
    lg = legs[par].mean(1)
    idx, rest, k, kind = pc.cloth_constraints(NQ, W2, bend=0.02)
    m = (W2[idx[:, 0]] + W2[idx[:, 1]]) / 2; dv = W2[idx[:, 0]] - W2[idx[:, 1]]
    dv /= np.maximum(np.linalg.norm(dv, axis=1, keepdims=True), 1e-9)
    ls = lg[idx].mean(1)
    ax = np.where((ls > 0)[:, None], R.THIGH['L'], np.where((ls < 0)[:, None], R.THIGH['R'], [0, 0, 1.0]))
    f = np.einsum('ij,ij->i', dv, ax) ** 2
    hipc = np.where(m[:, 0] > 0, R.HIP['L'][2], R.HIP['R'][2])
    knee = np.where(m[:, 0] > 0, R.KNEE['L'][2], R.KNEE['R'][2])
    front = 1 - ss(-0.06, 0.0, m[:, 1] - np.where(m[:, 0] > 0, R.HIP['L'][1], R.HIP['R'][1]))
    # slack where a leg bends: the hip crease and crotch in front, under the seat and behind the knee
    near = np.exp(-(m[:, 0] / 0.13) ** 2)
    ev = -0.004 + (0.035 + 0.035 * near) * np.exp(-((m[:, 2] - zc - 0.015) / 0.05) ** 2)
    ev = ev + (0.012 + 0.04 * (1 - front)) * np.exp(-((m[:, 2] - knee - 0.01) / 0.05) ** 2)
    inner = np.exp(-(m[:, 0] / 0.07) ** 2) * np.exp(-((m[:, 2] - zc + 0.02) / 0.06) ** 2)
    eh = -0.004 + 0.035 * inner
    rest = rest * (1 + ev * f + eh * (1 - f))
    log('  pants drape')
    X = pc.drape(W2, idx, rest, k, kind, col, 0.003 + 0.0018 * (1 - ss(-0.03, 0.03, W2[:, 2] - np.where(W2[:, 0] > 0, R.KNEE['L'][2], R.KNEE['R'][2]))), pins=pf, steps=150, iters=24, dt=1 / 120, gravity=0.35, damp=0.05,
                 friction=0.45, squash=0.9)
    return dict(W=W, V0=V, X=X, NQ=NQ, par=par, W2=W2, zc=zc)
