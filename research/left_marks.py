"""Left-hand versions of helmet marks that carry a letter.

    python3 research/left_marks.py      # writes public/logos/BAL_left.png, BAL_purple.png, BAL_purple_left.png

A mark that looks forward on both sides of the helmet is mirrored on one side, but its lettering is
not: on the Ravens' left decal the bird is mirrored while the B still reads as a B, leaning back with
the head (three photos of the game against Jacksonville, 5 Nov 2026). This takes both from the
licensed artwork (public/logos/BAL.png): the letter is lifted out, the bird mirrored, and the letter
sheared to the other lean and set back in. Nothing is drawn.
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage

LOGOS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'logos')
K = 3   # supersampling

def ravens():
    src = Image.open(os.path.join(LOGOS, 'BAL.png')).convert('RGBA')
    w, h = src.size
    im = np.asarray(src.resize((w * K, h * K), Image.LANCZOS)).astype(float)
    s = w * K / 900.0                                  # coordinates below: artwork 900 wide
    rgb = im[..., :3]
    near = lambda c, t: np.abs(rgb - np.array(c, float)).sum(-1) < t
    white, gold = near((255, 255, 255), 150), near((154, 118, 17), 120)
    # the letter: its white outline and gold face, joined, with its counters
    seed = tuple(int(v * s) for v in (180, 325))       # y, x on the stem
    box = np.zeros(white.shape, bool)
    box[int(50 * s):int(236 * s), int(214 * s):int(502 * s)] = True
    lab, _ = ndimage.label(ndimage.binary_closing((white | gold) & box, iterations=K))
    assert lab[seed], 'letter not found'
    letter = ndimage.binary_fill_holes(lab == lab[seed])
    # the bird without it: every hidden pixel takes the nearest colour round the letter
    hole = ndimage.binary_dilation(letter, iterations=2 * K)
    idx = ndimage.distance_transform_edt(hole, return_distances=False, return_indices=True)
    fill = im[idx[0], idx[1]]
    ink = np.array([[36, 19, 95, 255], [0, 0, 0, 255]], float)          # only purple or black lies under it
    ink[0, :3] = im[int(120 * s), int(205 * s), :3]
    pick = np.abs(fill[..., None, :3] - ink[None, None, :, :3]).sum(-1).argmin(-1)
    fill[hole] = ink[pick][hole]
    bird = Image.fromarray(fill.astype('uint8'), 'RGBA').transpose(Image.FLIP_LEFT_RIGHT)
    cut = im.copy(); cut[..., 3] = ndimage.gaussian_filter(letter.astype(float), K * 0.4) * 255
    # lean: from +0.6 (forward) to -0.6 (back); placed over the head as on the photos
    lean, k, yc, dx, dy = 1.2, 0.86, 142.0, 196.0, 14.0
    # output (x, y) -> letter artwork
    a = 1 / k
    m = (a, -lean * a, (-dx * a + lean * a * (yc * (1 - k) + dy + k * yc)) * s, 0, a, (yc - (yc + dy) * a) * s)
    put = Image.fromarray(cut.astype('uint8'), 'RGBA').transform(bird.size, Image.AFFINE, m, Image.BICUBIC)
    bird.alpha_composite(put)
    left = bird.resize((w, h), Image.LANCZOS)
    left.save(os.path.join(LOGOS, 'BAL_left.png'), optimize=True)
    # the purple helmet's decal ends at the gold line: the same marks without the white border
    borderless(src).save(os.path.join(LOGOS, 'BAL_purple.png'), optimize=True)
    borderless(left).save(os.path.join(LOGOS, 'BAL_purple_left.png'), optimize=True)

def borderless(mark):
    w, h = mark.size
    a = np.asarray(mark.resize((w * K, h * K), Image.LANCZOS)).astype(float)
    lum = a[..., :3].min(-1)
    pale = (lum > 85) | (a[..., 3] < 128)              # white border, its blend into the gold, and outside
    lab, _ = ndimage.label(np.pad(pale, 1, constant_values=True))
    out = (lab == lab[0, 0])[1:-1, 1:-1]
    a[..., 3] = 255 * ndimage.gaussian_filter((~ndimage.binary_dilation(out, iterations=2)).astype(float), K * 0.4)
    return Image.fromarray(a.astype('uint8'), 'RGBA').resize((w, h), Image.LANCZOS)

if __name__ == '__main__':
    ravens()
