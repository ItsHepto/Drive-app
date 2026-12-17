#!/usr/bin/env python3
"""Self-hosts the catalog's licensed car photos as consistently cropped WebP files.

For every photo referenced by data/catalog/gen.json (generation photos) and data/catalog/photos.json (family
photos) this downloads the Wikimedia Commons thumbnail once, crops it to a 3:2 frame centred on the car,
and writes
    img/photos/<id>.webp     960 x 640   (pages, heroes, cards)
    img/photos/t/<id>.webp   360 x 240   (list thumbnails)
plus data/catalog/photo-local.json mapping each Commons file name to <id>. The app uses the local copy and
falls back to Wikimedia if it's missing. Credits and licences stay in the JSON next to each photo and are
shown wherever the photo appears; cropping and resizing are the only changes ("edited" adaptations are
allowed by every licence accepted in build-photos.js / build-gen.js).

Cropping: the car is usually the most detailed thing in the frame (sky, road and walls are smooth), so the
crop window is placed where image detail (edge energy) is highest, weighted towards the centre.

Usage: python3 tools/catalog/fetch-photos.py      (incremental; re-run after build-gen / build-photos)
"""
import hashlib, io, json, os, subprocess, sys, time
import numpy as np
from PIL import Image, ImageOps

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache', 'photos')
OUT, OUTT = os.path.join(ROOT, 'img/photos'), os.path.join(ROOT, 'img/photos/t')
MAN = os.path.join(ROOT, 'data/catalog/photo-local.json')
UA = 'DRIVE-catalog-builder/1.0 (open-source vehicle catalog)'
AR, FULL, THUMB = 1.5, (960, 640), (360, 240)
PACE = 10  # seconds between downloads (standard 960px thumbnails only, per Wikimedia's guidance)
for d in (CACHE, OUT, OUTT): os.makedirs(d, exist_ok=True)


def photos():
    seen = {}
    g = json.load(open(os.path.join(ROOT, 'data/catalog/gen.json')))
    for F in g.get('fams', {}).values():
        for G in F.get('gens', []):
            p = G.get('photo')
            if p and p.get('file'): seen.setdefault(p['file'], p.get('t960'))
    pj = os.path.join(ROOT, 'data/catalog/photos.json')
    if os.path.exists(pj):
        for p in json.load(open(pj)).get('fams', {}).values():
            seen[p['file']] = p.get('t1280') or p.get('t960')
    return seen


def download(url, dest):
    for attempt in range(8):
        r = subprocess.run(['curl', '-s', '-m', '90', '-A', UA, '-o', dest + '.part', '-w', '%{http_code} %{content_type}', url], capture_output=True, text=True)
        code, _, ctype = r.stdout.partition(' ')
        if code == '200' and ctype.startswith('image/'):
            os.replace(dest + '.part', dest); return True
        if code in ('404', '400'): return False
        wait = 90 + 60 * attempt  # Wikimedia asks clients to avoid bursts; back off well past the window
        print(f'  {code} on {url[-60:]} · waiting {wait}s', file=sys.stderr); time.sleep(wait)
    return False


def window(profile, size, centre, sigma):
    """Offset of the window of `size` maximising centre-weighted energy along one axis."""
    n = len(profile)
    if size >= n: return 0
    x = np.arange(n)
    w = profile * np.exp(-0.5 * ((x - centre * n) / (sigma * n)) ** 2)
    c = np.concatenate([[0], np.cumsum(w)])
    sums = c[size:] - c[:-size]
    return int(np.argmax(sums))


def smart_crop(im):
    w, h = im.size
    s = 4 if min(w, h) >= 400 else 1
    g = np.asarray(im.convert('L').resize((max(1, w // s), max(1, h // s))), dtype=np.float32)
    e = np.zeros_like(g)
    e[:, 1:] += np.abs(np.diff(g, axis=1)); e[1:, :] += np.abs(np.diff(g, axis=0))
    e = np.where(e > 12, e, 0)  # ignore noise, keep real edges
    if w / h > AR:  # too wide: choose x
        cw = int(round(h * AR)); x0 = window(e.sum(axis=0), max(1, cw // s), 0.5, 0.32) * s
        x0 = min(max(0, x0), w - cw); box = (x0, 0, x0 + cw, h)
    else:  # too tall: choose y (cars sit low in the frame, so the prior leans down)
        ch = int(round(w / AR)); y0 = window(e.sum(axis=1), max(1, ch // s), 0.56, 0.30) * s
        y0 = min(max(0, y0), h - ch); box = (0, y0, w, y0 + ch)
    return im.crop(box)


def main():
    P = photos()
    man = json.load(open(MAN)) if os.path.exists(MAN) else {}
    todo = [(f, u) for f, u in P.items() if u and (f not in man or not os.path.exists(os.path.join(OUT, man[f] + '.webp')))]
    print(len(P), 'photos ·', len(todo), 'to fetch')
    for i, (f, url) in enumerate(todo):
        pid = hashlib.sha1(f.encode()).hexdigest()[:16]
        raw = os.path.join(CACHE, pid)
        if not os.path.exists(raw):
            if not download(url, raw): print('  skipped', f); continue
            time.sleep(PACE)
        try:
            im = ImageOps.exif_transpose(Image.open(raw)).convert('RGB')
        except Exception as ex:
            print('  unreadable', f, ex); continue
        c = smart_crop(im)
        full = c.resize(FULL, Image.LANCZOS) if c.width > FULL[0] else c.resize((c.width, int(round(c.width / AR))), Image.LANCZOS)
        full.save(os.path.join(OUT, pid + '.webp'), 'WEBP', quality=80, method=6)
        c.resize(THUMB, Image.LANCZOS).save(os.path.join(OUTT, pid + '.webp'), 'WEBP', quality=78, method=6)
        man[f] = pid
        if i % 5 == 0:
            json.dump(man, open(MAN, 'w'), separators=(',', ':')); print(f'  {i + 1}/{len(todo)}')
    json.dump(man, open(MAN, 'w'), separators=(',', ':'))
    print(len(man), 'local photos')


if __name__ == '__main__':
    main()
