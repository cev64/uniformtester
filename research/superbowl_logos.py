"""Super Bowl logos: fetch from Wikipedia/Commons, rasterize, write public/logos/SB_<id>.webp, the
interface thumbnails public/thumbs/sb/<id>.webp and the entries in logos_manifest.json.

  python3 research/superbowl_logos.py --list            # look the files up (files.json, info.json)
  python3 research/superbowl_logos.py --fetch           # originals into the cache
  node research/superbowl_raster.mjs <cache>            # SVG -> PNG in a browser (transparent, long side 1400 px)
  python3 research/superbowl_logos.py --write           # trimmed artwork, thumbnails, manifest

The artwork is never redrawn: only trimmed, scaled and saved.
"""
import argparse, io, json, os, re, time, urllib.error, urllib.parse, urllib.request
import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
ap = argparse.ArgumentParser()
ap.add_argument('--cache', default=os.path.join(HERE, 'logos_src', 'superbowl'))
ap.add_argument('--only')
for a in ('list', 'fetch', 'write'): ap.add_argument('--' + a, action='store_true')
A = ap.parse_args()
C = A.cache
UA = {'User-Agent': 'uniform-viewer-research/1.0'}
LONG, THUMB = 1000, 160


def get(url):
    for k in range(10):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code != 429: raise
            time.sleep(min(30, int(e.headers.get('Retry-After') or 8)))
    raise SystemExit('rate limited: ' + url)


def api(**p):
    p.update(format='json', formatversion=2)
    return json.loads(get('https://en.wikipedia.org/w/api.php?' + urllib.parse.urlencode(p)))


def roman(n):
    if n == 50: return '50'
    o = ''
    for v, s in ((50, 'L'), (40, 'XL'), (10, 'X'), (9, 'IX'), (5, 'V'), (4, 'IV'), (1, 'I')):
        while n >= v: o += s; n -= v
    return o


IDS = [roman(n) for n in range(1, 62)]
os.makedirs(C, exist_ok=True)
fj, ij = os.path.join(C, 'files.json'), os.path.join(C, 'info.json')

if A.list:
    files, info = {}, {}
    for i in range(0, len(IDS), 20):
        r = api(action='query', titles='|'.join('Super Bowl ' + x for x in IDS[i:i + 20]), prop='revisions', rvprop='content', rvslots='main', rvsection=0)
        for p in r['query']['pages']:
            m = re.search(r'\|\s*(?:image|logo)\s*=\s*(\S.*)', p['revisions'][0]['slots']['main']['content'])
            files[p['title'][11:]] = m.group(1).strip()
    fs = list(files.values())
    for i in range(0, len(fs), 20):
        r = api(action='query', titles='|'.join('File:' + f for f in fs[i:i + 20]), prop='imageinfo', iiprop='url|size|extmetadata', iiextmetadatafilter='LicenseShortName')
        for p in r['query']['pages']:
            q = p['imageinfo'][0]
            info[p['title'][5:]] = {'url': q['url'], 'page': q['descriptionurl'], 'size': [q['width'], q['height']], 'lic': q['extmetadata'].get('LicenseShortName', {}).get('value')}
    json.dump(files, open(fj, 'w'), indent=1); json.dump(info, open(ij, 'w'), indent=1)

files, info = json.load(open(fj)), json.load(open(ij))

if A.fetch:
    os.makedirs(os.path.join(C, 'src'), exist_ok=True)
    for n, f in files.items():
        p = os.path.join(C, 'src', f'{n}.{f.rsplit(".", 1)[1]}')
        # (when upload.wikimedia.org refuses, the server's own PNG of the same SVG will do: save
        #  https://en.wikipedia.org/w/thumb.php?f=<file>&w=1400 as big/<id>.png)
        if not os.path.exists(p): open(p, 'wb').write(get(info[f]['url'])); time.sleep(1.2)

if A.write:
    out, tdir = os.path.join(ROOT, 'public', 'logos'), os.path.join(ROOT, 'public', 'thumbs', 'sb')
    os.makedirs(tdir, exist_ok=True)
    mp = os.path.join(HERE, 'logos_manifest.json')
    man = json.load(open(mp))
    for n in (A.only.split(',') if A.only else IDS):
        p = os.path.join(C, 'big', n + '.png')
        if not os.path.exists(p): print(n, 'missing'); continue
        im = Image.open(p).convert('RGBA')
        a = np.array(im)
        m = a[..., 3] > 8
        ys, xs = np.where(m)
        im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
        a = np.array(im)
        # colours of transparent pixels come from the nearest solid one, so no edge ever shows a matte
        idx = ndimage.distance_transform_edt(a[..., 3] < 200, return_distances=False, return_indices=True)
        a[..., :3] = a[..., :3][idx[0], idx[1]]
        big = Image.fromarray(a)
        k = min(1, LONG / max(big.size))
        art = big.resize((round(big.width * k), round(big.height * k)), Image.LANCZOS)
        art.save(os.path.join(out, f'SB_{n}.webp'), quality=90, method=6, exact=False)
        th = big.copy(); th.thumbnail((THUMB, THUMB), Image.LANCZOS)
        th.save(os.path.join(tdir, f'{n}.webp'), quality=86, method=6)
        q = np.array(art)[..., :3][np.array(art)[..., 3] > 250] // 24
        u, c = np.unique(q.astype(int) @ [256, 16, 1], return_counts=True)
        cols = ' '.join('#%02X%02X%02X' % tuple(v * 24 + 12 for v in (u[i] >> 8, u[i] >> 4 & 15, u[i] & 15)) for i in np.argsort(-c)[:3])
        f = files[n]; q = info[f]
        lic = {'Fair use': 'Fair use (non-free)', 'Public domain': 'Public domain [trademarked]', 'PD': 'Public domain [trademarked]'}.get(q['lic'], q['lic'])
        num = IDS.index(n) + 1
        man['SB_' + n] = {'colors': cols, 'file': f'SB_{n}.webp', 'license': lic, 'render': 'raster' if not f.endswith('.svg') else 'svg' if os.path.exists(os.path.join(C, 'src', n + '.svg')) else 'thumb.php', 'size': list(art.size),
                          'source_title': f, 'source_url': q['page'], 'team': 'NFL', 'what': f'Super Bowl {n} logo',
                          'worn': 'chest patch (moulded chrome)' if num >= 45 else 'chest patch (embroidered)' if num == 25 or num >= 32 else 'not worn as a patch'}
        print(n, art.size, os.path.getsize(os.path.join(out, f'SB_{n}.webp')) // 1024, 'KB')
    json.dump(man, open(mp, 'w'), indent=1, sort_keys=True, ensure_ascii=False)
