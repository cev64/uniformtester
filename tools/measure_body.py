"""Prints the player's body measurements next to those of real men: python3 tools/measure_body.py <cache dir of build_player.py>

"real" = tall, lean, muscular men in the US Army's ANSUR II survey (n = 36), scaled to the player's height; +- is one standard
deviation. The body is measured naked and in the rest pose; the finished calves and upper arms are shaped later in the build
(LEG_* in player_garments.py, MUSCLES in player_arms.py).
"""
import pickle, sys
import numpy as np

B = pickle.load(open(sys.argv[1] + '/body.pkl', 'rb')); B = B if 'verts' in B else B[list(B)[0]]
R, J, P = B['rest'], B['rest_J'], B['J']
lo = R[:, 2].min(); H = R[:, 2].max() - lo
j = lambda n, e='head', D=J: np.array(D[n][e])
gap = lambda a, b: np.linalg.norm(j(a) - j(b))
hand = R[(B['hand'] > .5) & (R[:, 0] > 0)]; ax = j('finger3-3.L', 'tail') - j('wrist.L'); ax /= np.linalg.norm(ax)
rows = [('stature', H, None), ('knee joint, height', j('lowerleg01.L')[2] - lo, (553, 18)), ('knee to ankle', gap('lowerleg01.L', 'foot.L'), (482, 14)),
        ('shoulder joint, height', j('upperarm01.L')[2] - lo, None), ('shoulder to elbow', gap('upperarm01.L', 'lowerarm01.L'), (315, 13)),
        ('elbow to wrist', gap('lowerarm01.L', 'wrist.L'), (302, 13)), ('wrist to fingertip', ((hand - j('wrist.L')) @ ax).max(), (216, 8)),
        ('eyes to top of head', R[:, 2].max() - j('eye.L')[2], (121, 11)), ('ankles apart, posed', np.linalg.norm((j('foot.L', D=P) - j('foot.R', D=P))[:1]), None)]
for n, v, r in rows:
    print(f'{n:26s}{v * 1e3:7.0f} mm' + (f'   real {r[0]} +- {r[1]}' if r else ''))
