"""
The athlete under the uniform: MakeHuman base mesh (CC0) + macro targets,
rigged with the MakeHuman default skeleton and posed in a relaxed, chest-up
stance (weight on the player's right leg, left foot out and slightly
forward, arms hanging clear of the body, hands relaxed).

The rib cage, shoulders and head stay square to the front and centred on
x = 0; the asymmetry of the pose is all below the ribs and in the arms, so
numbers and nameplates stay upright. The eyes are kept at EYE_MID, which the
helmet is fitted to.

build_body(mh) returns a dict of numpy arrays:
  verts, faces (quads), uv (per loop), J (joint -> head/tail), arm/leg/head/
  hand weight sums per vertex, all in metres, z up, facing -y; rest / rest_J: the same points and joints before posing.
The arms are still smooth here; player_arms.py sculpts them.
"""
import json, math, os
import numpy as np
import bpy
from mathutils import Vector, Matrix

SCALE = 0.09356                        # metres per MakeHuman unit (fixed: the helmet is fitted to this head)
EYE_MID = (0.0, -0.136, 1.8633)        # eye midpoint after the feet are put on the ground (approx. z)
MUSCLE, WEIGHT, HEIGHT = 0.95, 0.72, 0.72   # MakeHuman macro sliders (0..1)
SHOULDER_IN = 0.024                    # each arm is set this much closer to the neck (m)
RACE = {'african': 0.55, 'caucasian': 0.35, 'asian': 0.10}

# The build of a receiver or tight end (1.95 m, about 105 kg) on top of the macros. Lengths and girths are set to those of
# tall, lean, muscular men in the ANSUR II survey: the macros alone give long shins and forearms, a short neck and
# bodybuilder's limbs. tools/measure_body.py prints them. {s} = both sides.
EXTRA = [
    ('neck/neck-scale-vert-incr.target', 0.15),
    ('armslegs/upperlegs-height-incr.target', 0.14),
    ('armslegs/lowerlegs-height-decr.target', 0.73),
    ('measure/measure-lowerarm-length-decr.target', 0.6),
    ('measure/measure-upperarm-length-incr.target', 0.12),
    ('measure/measure-wrist-circ-incr.target', 0.3),
    ('hip/hip-scale-depth-incr.target', 0.12),
    ('neck/neck-scale-horiz-incr.target', 0.5),
    ('neck/neck-scale-depth-incr.target', 0.3),
    ('neck/neck-back-scale-depth-incr.target', 0.4),
    ('torso/torso-scale-depth-incr.target', 0.2),
    ('torso/torso-vshape-incr.target', 0.3),
    ('torso/torso-muscle-pectoral-incr.target', 0.35),
    ('torso/torso-muscle-dorsi-incr.target', 0.25),
    ('stomach/stomach-pregnant-decr.target', 0.4),
    ('stomach/stomach-tone-incr.target', 0.3),
    ('buttocks/buttocks-volume-incr.target', 0.45),
    ('armslegs/{s}-upperarm-muscle-incr.target', 0.1),
    ('armslegs/{s}-upperarm-scale-horiz-incr.target', 0.1),
    ('armslegs/{s}-upperarm-scale-depth-incr.target', 0.15),
    ('armslegs/{s}-lowerarm-muscle-incr.target', 0.6),
    ('armslegs/{s}-lowerarm-scale-horiz-incr.target', 0.45),
    ('armslegs/{s}-lowerarm-scale-depth-incr.target', 0.25),
    ('armslegs/{s}-upperleg-muscle-incr.target', 0.1),
    ('armslegs/{s}-upperleg-scale-horiz-incr.target', 0.25),
    ('armslegs/{s}-upperleg-scale-depth-incr.target', 0.1),
    ('armslegs/{s}-lowerleg-scale-horiz-incr.target', 0.1),
    ('armslegs/{s}-lowerleg-scale-depth-incr.target', 0.1),
]

ARM_BONES = ('upperarm', 'lowerarm', 'wrist', 'finger', 'metacarpal')
HAND_BONES = ('wrist', 'finger', 'metacarpal')
LEG_BONES = ('upperleg', 'lowerleg', 'foot', 'toe')
HEAD_BONES = ('head', 'jaw', 'neck02', 'neck03', 'eye', 'oris', 'oculi', 'levator', 'temporalis', 'risorius', 'orbicularis', 'special', 'tongue')


def _read_target(path):
    d = []
    for line in open(path):
        if line[0].isdigit():
            i, x, y, z = line.split()
            d.append((int(i), float(x), float(y), float(z)))
    return np.array(d) if d else np.zeros((0, 4))


def _lerp3(v):
    if v < 0.5:
        return {'min': 1 - v * 2, 'average': v * 2, 'max': 0}
    return {'min': 0, 'average': 2 - v * 2, 'max': v * 2 - 1}


def _load(mh):
    V, UV, F, FU, G = [], [], [], [], []
    g = None
    for line in open(os.path.join(mh, '3dobjs/base.obj')):
        if line.startswith('v '):
            V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '):
            UV.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '):
            g = line.split()[1]
        elif line.startswith('f '):
            p = [q.split('/') for q in line.split()[1:]]
            F.append([int(q[0]) - 1 for q in p]); FU.append([int(q[1]) - 1 for q in p]); G.append(g)
    V = np.array(V)
    T = [(f'macrodetails/{r}-male-young.target', w) for r, w in RACE.items()]
    for m, a in _lerp3(MUSCLE).items():
        for w, b in _lerp3(WEIGHT).items():
            if a * b == 0:
                continue
            T.append((f'macrodetails/universal-male-young-{m}muscle-{w}weight.target', a * b))
            T.append((f'macrodetails/height/male-young-{m}muscle-{w}weight-maxheight.target', a * b * (HEIGHT * 2 - 1)))
            T.append((f'macrodetails/proportions/male-young-{m}muscle-{w}weight-idealproportions.target', a * b * 0.8))
    for name, w in EXTRA:
        for n in ([name.format(s=s) for s in 'lr'] if '{s}' in name else [name]):
            T.append((n, w))
    for name, w in T:
        p = os.path.join(mh, 'targets', name)
        if not os.path.exists(p):
            print('missing target', name); continue
        d = _read_target(p)
        if len(d):
            V[d[:, 0].astype(int)] += d[:, 1:] * w
    return V, np.array(UV), F, FU, G


FACE_UP = 0.009                         # the macros give a long lower face: chin and mouth this much closer to the eyes (m)


def _face(P, used, eye):
    ear, chin = 0.05, P[787, 2]                        # 787: the point of the chin in the MakeHuman mesh
    ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    Z = P[used, 2]
    w = ss(eye[2] - 0.012, chin + 0.012, Z) * ss(chin - 0.055, chin - 0.008, Z)       # below the eyes, down to the throat
    w *= 1 - ss(eye[1] + ear, eye[1] + ear + 0.06, P[used, 1])                         # the ears and the nape stay
    P[used, 2] += FACE_UP * w


def build_body(mh):
    V, UV, F, FU, G = _load(mh)
    is_body = [g == 'body' for g in G]
    # y-up facing +z -> z-up facing -y
    P = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1) * SCALE
    used = np.unique([i for f, b in zip(F, is_body) if b for i in f])
    P[:, 2] -= P[used, 2].min()
    skel = json.load(open(os.path.join(mh, 'rigs/default.mhskel')))
    _face(P, used, P[skel['joints'][skel['bones']['eye.L']['head']]].mean(0))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = bpy.data.meshes.new('body')
    me.from_pydata(P.tolist(), [], [f for f, b in zip(F, is_body) if b])
    ob = bpy.data.objects.new('Body', me)
    bpy.context.collection.objects.link(ob)

    weights = json.load(open(os.path.join(mh, 'rigs/default_weights.mhw')))['weights']
    joint = lambda n: Vector(P[skel['joints'][n]].mean(0))
    ad = bpy.data.armatures.new('Rig'); rig = bpy.data.objects.new('Rig', ad)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for n, b in skel['bones'].items():
        e = ad.edit_bones.new(n); e.head = joint(b['head']); e.tail = joint(b['tail'])
        if (e.tail - e.head).length < 1e-4:
            e.tail = e.head + Vector((0, 0, 0.01))
        eb[n] = e
    for n, b in skel['bones'].items():
        if b['parent']:
            eb[n].parent = eb[b['parent']]
    bpy.ops.object.mode_set(mode='OBJECT')
    n_v = len(P)
    sums = {k: np.zeros(n_v) for k in ('arm', 'leg', 'head', 'hand')}
    tot = np.zeros(n_v)
    for bone, lst in weights.items():
        vg = ob.vertex_groups.new(name=bone)
        for i, w in lst:
            vg.add([i], w, 'REPLACE'); tot[i] += w
            if bone.startswith(ARM_BONES): sums['arm'][i] += w
            if bone.startswith(HAND_BONES): sums['hand'][i] += w
            if bone.startswith(LEG_BONES): sums['leg'][i] += w
            if bone.startswith(HEAD_BONES): sums['head'][i] += w
    for k in sums:
        sums[k] /= np.maximum(tot, 1e-6)
    md = ob.modifiers.new('A', 'ARMATURE'); md.object = rig

    rest_J = {b.name: {'head': np.array(b.head_local), 'tail': np.array(b.tail_local)} for b in ad.bones}
    _pose(rig)

    bpy.context.view_layer.update()
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    Q = np.empty(n_v * 3); ev.data.vertices.foreach_get('co', Q); Q = Q.reshape(-1, 3)
    J = {pb.name: {'head': np.array(rig.matrix_world @ pb.head), 'tail': np.array(rig.matrix_world @ pb.tail)} for pb in rig.pose.bones}
    # centre the head over x = 0 at the helmet's position
    mid = (J['eye.L']['head'] + J['eye.R']['head']) / 2
    shift = np.array([EYE_MID[0] - mid[0], EYE_MID[1] - mid[1], EYE_MID[2] - mid[2]])
    Q += shift
    for j in J.values():
        j['head'] = j['head'] + shift; j['tail'] = j['tail'] + shift

    remap = -np.ones(n_v, int); remap[used] = np.arange(len(used))
    faces = remap[np.array([f for f, b in zip(F, is_body) if b])]
    uv = UV[np.array([f for f, b in zip(FU, is_body) if b])]
    return {'verts': Q[used], 'rest': P[used], 'rest_J': rest_J, 'faces': faces, 'uv': uv, 'J': J, **{k: v[used] for k, v in sums.items()}}


def _pose(rig):
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='POSE')
    pbs = rig.pose.bones
    upd = bpy.context.view_layer.update

    def aim(name, d):
        pb = pbs[name]; upd()
        h = pb.head.copy()
        q = (pb.tail - pb.head).normalized().rotation_difference(Vector(d).normalized())
        pb.matrix = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ pb.matrix
        upd()

    def turn(name, axis, deg):
        pb = pbs[name]; upd()
        h = pb.head.copy()
        pb.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, Vector(axis)) @ Matrix.Translation(-h) @ pb.matrix
        upd()

    X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
    upd()
    rest_foot = {s: (pbs[f'foot.{s}'].matrix.copy(), pbs[f'foot.{s}'].head.copy()) for s in 'LR'}

    # ── pelvis: hips pushed toward the standing (right, -x) leg and tipped up on that side,
    # turned a touch; the spine takes it back out so the rib cage is level
    turn('root', Y, 1.4)                 # raises the -x hip
    turn('root', Z, -4)
    for b, k in (('spine05', 0.35), ('spine04', 0.4), ('spine03', 0.25)):
        turn(b, Y, -1.4 * k); turn(b, Z, 4 * k)
    # chest up and proud: extend through the upper spine, then level the neck and head again
    turn('spine03', X, -1.5); turn('spine02', X, -3.0)
    turn('neck01', X, 3.0); turn('head', X, 3.0)
    # shoulders set back
    for s, sx in (('L', 1), ('R', -1)):
        turn(f'clavicle.{s}', Z, sx * 4)
        turn(f'clavicle.{s}', Y, sx * 3.5)
        # real receivers measure about 2.1 helmet widths over the pads: the macro body's girdle is too wide for that
        pb = pbs[f'upperarm01.{s}']; upd()
        pb.matrix = Matrix.Translation(Vector((-sx * SHOULDER_IN, 0, 0))) @ pb.matrix; upd()

    # ── legs: two-bone IK to planted ankles, knees over the toes
    hipz = {s: pbs[f'upperleg01.{s}'].head.copy() for s in 'LR'}
    ank0 = {s: pbs[f'foot.{s}'].head.copy() for s in 'LR'}
    legs = {   # ankle x, ankle y offset, toe-out in degrees, knee bend slack (m the ankle comes up toward the hip)
        'R': dict(x=-0.13, y=0.06, toe=10, up=0.004),
        'L': dict(x=0.182, y=0.012, toe=22, up=0.004),
    }
    zmin = min(rest_foot[s][1].z for s in 'LR')
    # the highest ankle height both legs can reach with a soft knee in the free leg
    lens = {s: (pbs[f'lowerleg01.{s}'].head - pbs[f'upperleg01.{s}'].head).length + (pbs[f'foot.{s}'].head - pbs[f'lowerleg01.{s}'].head).length for s in 'LR'}
    ya = {s: ank0[s].y + legs[s]['y'] for s in 'LR'}
    def ank_z(s, stretch):
        L = legs[s]; h = hipz[s]
        dx, dy = L['x'] - h.x, ya[s] - h.y
        return h.z - math.sqrt((lens[s] * stretch) ** 2 - dx * dx - dy * dy)
    za = ank_z('R', 0.998)
    for s, sx in (('L', 1), ('R', -1)):
        L = legs[s]
        T = Vector((L['x'], ya[s], za))
        H = pbs[f'upperleg01.{s}'].head.copy()
        a = (pbs[f'lowerleg01.{s}'].head - H).length
        b = (pbs[f'foot.{s}'].head - pbs[f'lowerleg01.{s}'].head).length
        D = T - H; d = min(D.length, (a + b) * 0.9995); u = D.normalized()
        ca = (a * a + d * d - b * b) / (2 * a * d)
        yaw = math.radians(L['toe'] * 0.8)
        fwd = Vector((sx * math.sin(yaw), -math.cos(yaw), 0)); fwd = (fwd - u * fwd.dot(u)).normalized()
        K = H + u * (a * ca) + fwd * (a * math.sqrt(max(0, 1 - ca * ca)))
        # upper leg: swing the hip->knee line onto the target
        pb = pbs[f'upperleg01.{s}']
        cur = (pbs[f'lowerleg01.{s}'].head - pb.head).normalized()
        q = cur.rotation_difference((K - H).normalized())
        pb.matrix = Matrix.Translation(H) @ q.to_matrix().to_4x4() @ Matrix.Translation(-H) @ pb.matrix; upd()
        # rotate the thigh about its axis so the knee faces over the toes
        turn(f'upperleg01.{s}', (K - H).normalized(), sx * L['toe'] * 0.75)
        pb = pbs[f'lowerleg01.{s}']; h = pb.head.copy()
        cur = (pbs[f'foot.{s}'].head - h).normalized()
        q = cur.rotation_difference((T - h).normalized())
        pb.matrix = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ pb.matrix; upd()
        # foot flat on the ground, toed out from its rest direction
        M, h0 = rest_foot[s]
        h = pbs[f'foot.{s}'].head.copy()
        pbs[f'foot.{s}'].matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(sx * L['toe'] - sx * 4), 4, 'Z') @ Matrix.Translation(-h0) @ M
        upd()

    # ── arms: hanging clear of the body, elbows soft, a little different each side
    arms = {'L': dict(up=(0.275, 0.1, -1), low=(0.065, -0.28, -1), wr=(0.0, -0.2, -1), palm=0.3),
            'R': dict(up=(0.295, 0.12, -1), low=(0.075, -0.36, -1), wr=(0.01, -0.28, -1), palm=0.22)}
    for s, sx in (('L', 1), ('R', -1)):
        A = arms[s]
        m = lambda d: (d[0] * sx, d[1], d[2])
        aim(f'upperarm01.{s}', m(A['up'])); aim(f'lowerarm01.{s}', m(A['low'])); aim(f'wrist.{s}', m(A['wr']))

    def palm_normal(s):
        kn = (pbs[f'finger2-1.{s}'].head - pbs[f'finger5-1.{s}'].head).normalized()
        kc = (pbs[f'finger2-1.{s}'].head + pbs[f'finger5-1.{s}'].head) / 2
        d = (pbs[f'finger3-1.{s}'].head - pbs[f'wrist.{s}'].head).normalized()
        p = kn.cross(d).normalized()
        return -p if (pbs[f'finger1-3.{s}'].tail - kc).dot(p) < 0 else p

    for s, sx in (('L', 1), ('R', -1)):
        upd()
        pb = pbs[f'lowerarm02.{s}']
        ax = (pb.tail - pbs[f'lowerarm01.{s}'].head).normalized()
        want = Vector((-sx, arms[s]['palm'], 0)); want = (want - ax * want.dot(ax)).normalized()
        pn = palm_normal(s); pn = (pn - ax * pn.dot(ax)).normalized()
        a = math.degrees(math.atan2(pn.cross(want).dot(ax), pn.dot(want)))
        turn(f'upperarm02.{s}', (pbs[f'upperarm02.{s}'].tail - pbs[f'upperarm01.{s}'].head).normalized(), a * 0.12)
        turn(f'lowerarm01.{s}', ax, a * 0.38)
        turn(f'lowerarm02.{s}', ax, a * 0.5)

    # hands: relaxed, as they hang at the side of someone standing ready: each finger bends a little more than the one
    # before it, mostly at the middle joint, and the thumb lies along the index finger without touching it
    hands = {   # finger: sideways (degrees, + = toward the thumb), then the bend at each joint; thumb: toward the fingers' tips, thumb side, palm
        'L': dict(f={2: (3, 14, 27, 13), 3: (0, 23, 34, 16), 4: (-3, 30, 38, 18), 5: (-9, 32, 35, 17)},
                  thumb=((0.80, 0.42, 0.42), (0.93, 0.16, 0.33), (0.97, -0.02, 0.25))),
        'R': dict(f={2: (4, 21, 33, 16), 3: (0, 29, 42, 20), 4: (-3, 35, 46, 22), 5: (-8, 40, 42, 20)},
                  thumb=((0.80, 0.40, 0.46), (0.92, 0.12, 0.38), (0.95, -0.06, 0.32)))}
    for s in 'LR':
        upd()
        pn = palm_normal(s)
        fd = (pbs[f'finger3-1.{s}'].head - pbs[f'wrist.{s}'].head).normalized(); fd = (fd - pn * fd.dot(pn)).normalized()
        xd = pn.cross(fd).normalized()
        if xd.dot(pbs[f'finger2-1.{s}'].head - pbs[f'finger5-1.{s}'].head) < 0:
            xd = -xd
        for f, (side, *bend) in hands[s]['f'].items():
            d = fd * math.cos(math.radians(side)) + xd * math.sin(math.radians(side)); a = 0
            for j, b in enumerate(bend, 1):
                a += math.radians(b)
                aim(f'finger{f}-{j}.{s}', d * math.cos(a) + pn * math.sin(a))
        for j, (u, v, w) in enumerate(hands[s]['thumb'], 1):
            aim(f'finger1-{j}.{s}', fd * u + xd * v + pn * w)
    bpy.ops.object.mode_set(mode='OBJECT')
