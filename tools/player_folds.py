"""
Directed folds for the jersey. A game jersey is stretched so tight over the pads that a solver leaves the
body smooth; the creases a real one shows come from how it is worn: tension from the armpits across the
chest, drag from the lower edge of the pads down to the waist, and compression where the trunk bends above
the waistband. Each fold is a curve on the unrolled torso, (a, z): a = metres round from the centre front
(negative = the wearer's right; the side seam is at +-0.267, the centre back at +-0.534), z = height.
"""
import numpy as np
from scipy.spatial import cKDTree
from player_cloth import ss

RAD = 0.17


def unroll(P, yc):
    return np.stack([np.arctan2(P[:, 0], -(P[:, 1] - yc)) * RAD, P[:, 2]], 1)


def _curve(p0, p1, p2, n=60):
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 2 * np.array(p0) + 2 * t * (1 - t) * np.array(p1) + t * t * np.array(p2)


def fold(A, p0, p1, p2, h, w0, w1, attack=0.10, release=0.55):
    """height of one fold at unrolled points A: a crisp ridge with a shallow valley on either side, narrow
    where the cloth is held (p0) and opening out along its length"""
    c = _curve(p0, p1, p2)
    d, i = cKDTree(c).query(A, distance_upper_bound=0.09)
    ok = np.isfinite(d); out = np.zeros(len(A))
    i, d = i[ok], d[ok]; t = i / (len(c) - 1)
    tan = np.gradient(c, axis=0)[i]; r = A[ok] - c[i]
    side = np.sign(tan[:, 0] * r[:, 1] - tan[:, 1] * r[:, 0])
    w = w0 + (w1 - w0) * t
    q = d / w * np.where(side > 0, 0.8, 1.2)                          # one flank steeper than the other
    prof = np.exp(-q ** 2) - 0.38 * np.exp(-((q - 1.75) / 0.85) ** 2)
    out[ok] = h * prof * ss(0, attack, t) * (1 - ss(1 - release, 1, t))
    return out


# creases at the wearer's left and right side: height over the waistband, rise at the inner end, length,
# height of the fold, half width
COMP_L = [(.030, .004, .12, .0046, .0085), (.052, -.012, .19, .0062, .0100), (.083, -.030, .15, .0050, .0110), (.098, .010, .07, .0036, .0075), (.142, -.034, .13, .0034, .0120)]
COMP_R = [(.036, -.006, .17, .0060, .0100), (.064, -.004, .09, .0040, .0080), (.080, -.034, .20, .0056, .0115), (.125, -.020, .10, .0036, .0110)]


class Stack:
    """folds don't add up where they meet: the stronger one runs through and the weaker one dies into it"""
    def __init__(self, n):
        self.a = np.zeros(n); self.b = np.full(n, 1e-12)

    def add(self, h):
        w = np.abs(h) ** 3; self.a += h * w; self.b += w

    def value(self):
        return self.a / self.b


def jersey_folds(P, yc, z_arm, z_pad, z_waist, even=lambda h: h):
    """displacement along the normal (m) for the torso points P. even(h) smooths a value over the mesh."""
    A = unroll(P, yc); H = Stack(len(P))
    rng = np.random.default_rng(12)
    j = lambda s: rng.uniform(-s, s)
    for sg in (1, -1):
        # tension: a fan out of the armpit, up over the chest plate and across to the number
        for ang, L, h in ((22, .085, .0030), (2, .115, .0042), (-20, .135, .0050), (-42, .150, .0050), (-62, .135, .0042)):
            ang = np.radians(ang + j(5)); L *= 1 + j(.12)
            p0 = (sg * (.205 + j(.006)), z_arm - .012 + .010 * ang)
            p2 = (p0[0] - sg * L * np.cos(ang), p0[1] + L * np.sin(ang))
            p1 = ((p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2 - .010 + j(.006))
            H.add(fold(A, p0, p1, p2, 1.45 * h * (1 + j(.3)), .0055, .010 + j(.002)))
        # the same behind, toward the shoulder blade and down the back
        for ang, L, h in ((14, .085, .0034), (-12, .115, .0046), (-38, .140, .0050), (-60, .135, .0042)):
            ang = np.radians(ang + j(5)); L *= 1 + j(.12)
            p0 = (sg * (.330 + j(.006)), z_arm - .014 + .010 * ang)
            p2 = (p0[0] + sg * L * np.cos(ang), p0[1] + L * np.sin(ang))
            p1 = ((p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2 - .010 + j(.006))
            H.add(fold(A, p0, p1, p2, 1.45 * h * (1 + j(.3)), .0055, .010 + j(.002)))
        # drag: from the lower edge of the pads down and in toward the waist
        for a0, a1, dz, h in ((.165, .115, .205, .0040), (.130, .070, .190, .0036), (.215, .175, .200, .0036), (.085, .030, .150, .0026),
                              (.375, .420, .200, .0040), (.420, .475, .185, .0036), (.330, .360, .205, .0034)):
            z0 = z_pad - .015 + j(.012)
            p0, p2 = (sg * (a0 + j(.008)), z0), (sg * (a1 + j(.012)), z0 - dz * (1 + j(.1)))
            H.add(fold(A, p0, (sg * ((a0 + a1) / 2 + .012), z0 - dz * .5), p2, 1.45 * h, .008, .013, attack=.3, release=.4))
        # compression: the trunk creases at the side above the waistband. The creases run out of two or three
        # knots, never evenly: long ones that sag toward the belly, short ones between them
        for (dz, tilt, reach, h, w) in (COMP_L if sg > 0 else COMP_R):
            z0 = z_waist + dz
            H.add(fold(A, (sg * .272, z0 + .006), (sg * (.272 - reach * .5), z0 - .006 + tilt * .35), (sg * (.272 - reach), z0 + tilt), h, w * .7, w * 1.25, attack=.22, release=.7))
        for (dz, tilt, reach, h, w) in (COMP_R if sg > 0 else COMP_L):
            z0 = z_waist + dz + .006
            H.add(fold(A, (sg * .262, z0 + .004), (sg * (.262 + reach * .5), z0 - .008 + tilt * .35), (sg * (.262 + reach * 1.15), z0 + tilt), h, w * .7, w * 1.25, attack=.22, release=.7))
    # the hips are turned a little, so one long pull crosses the belly from the wearer's left ribs to the right hip
    H.add(fold(A, (.150, z_waist + .190), (.055, z_waist + .105), (-.070, z_waist + .052), .0038, .009, .014, attack=.3, release=.45))
    H.add(fold(A, (-.120, z_waist + .150), (-.050, z_waist + .080), (.050, z_waist + .048), .0030, .009, .013, attack=.3, release=.45))
    # gathers: the waistband takes in more cloth than it has room for. Pleats of uneven width and height
    # start at the band and die out a few centimetres up
    a = -.52
    while a < .53:
        L = .020 + .085 * rng.random() ** 1.8; lean = j(.034); w = rng.uniform(.0065, .0125)
        H.add(fold(A, (a, z_waist - .070), (a + lean * .2, z_waist - .010 + L * .35), (a + lean, z_waist - .010 + L), rng.uniform(.0016, .0046) * (w / .0095), w * .85, w * 1.35, attack=.02, release=.62))
        a += w * rng.uniform(2.6, 5.4)
    H = even(H.value())
    # numbers and names lie on two layers of twill, which bridge most of it
    f = np.where(np.abs(A[:, 0]) < RAD * np.pi / 2, np.abs(A[:, 0]), RAD * np.pi - np.abs(A[:, 0]))
    quiet = (1 - ss(.085, .125, f)) * ss(z_pad - .115, z_pad - .085, A[:, 1])
    H *= 1 - .72 * quiet
    # at the hips the folds stand on the silhouette: there they are shallow rolls, or the outline looks frayed
    H *= 1 - .62 * (1 - ss(.045, .105, np.abs(np.abs(A[:, 0]) - .267))) * (1 - ss(z_waist + .15, z_waist + .21, A[:, 1]))
    # nothing over the deck of the pads
    return 1.75 * H * (1 - ss(z_arm + .02, z_arm + .075, A[:, 1]))
