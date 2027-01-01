#!/usr/bin/env python3
"""Paints the land of the Roblox version: 16 x 16 tiles of 1024 pixels (3.75 m each), four times as sharp as the satellite photo.

    python3 roblox/tools/ground.py          (run after assets.py; needs numpy, scipy and Pillow)

The photo says what grows where. Crowns of trees, hedges, crop rows, rock, streets and roofs are drawn here on top of it."""
import gzip, json, math, os, struct, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A
ROOT, OUT = A.ROOT, A.OUT; SIZE, HALF = A.SIZE, A.HALF; T, PX, M = 16, 1024, 1024; ME = SIZE / T / PX; PAD = 24
lin, srgb, smooth = A.lin, A.srgb, A.smooth

# ---------- patterns that repeat without a seam ----------
def noise(n, lo, hi, seed, slope=1.):
    r = np.random.default_rng(seed); f = np.fft.fft2(r.standard_normal((n, n))); k = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.fftfreq(n)[None]) * n
    with np.errstate(divide='ignore'): w = np.where((k >= lo) & (k <= hi), k ** -slope, 0)
    w[0, 0] = 0; x = np.fft.ifft2(f * w).real; return (x / x.std()).astype(np.float32)
def crowns(n, cell, seed, fill=1.):
    """Round tree tops lit from one side. Returns brightness and cover."""
    r = np.random.default_rng(seed); m = n // cell; cy, cx = np.mgrid[0:m, 0:m]; px = (cx + r.uniform(0, 1, (m, m))) * cell; py = (cy + r.uniform(0, 1, (m, m))) * cell; rad = cell * r.uniform(.55, .95, (m, m)); on = r.uniform(size=(m, m)) < fill; tone = r.uniform(.72, 1.25, (m, m)); hgt = r.uniform(.6, 1, (m, m))
    Y, X = np.mgrid[0:n, 0:n].astype(np.float32); top = np.full((n, n), -1., np.float32); val = np.zeros((n, n), np.float32); gi, gj = (Y // cell).astype(int), (X // cell).astype(int)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            a, b = (gi + di) % m, (gj + dj) % m; dx = X - px[a, b]; dy = Y - py[a, b]; dx -= n * np.round(dx / n); dy -= n * np.round(dy / n); q = (dx * dx + dy * dy) / rad[a, b] ** 2; h = np.sqrt(np.clip(1 - q, 0, 1)) * hgt[a, b]; see = (h > top) & (q < 1) & on[a, b]
            lit = .62 + .34 * h + .42 * (-dx * .8 + dy * .45) / rad[a, b]; val = np.where(see, lit * tone[a, b], val); top = np.where(see, h, top)
    return np.where(top > 0, val, .30).astype(np.float32), (top > 0).astype(np.float32)
NP = 1024
_pat = {}
def pattern(k):
    if not _pat:
        _pat['wood'], _ = crowns(NP, 4, 1); big, cov = crowns(NP, 8, 2, .22); _pat['wood'] = np.where(cov > 0, big * 1.06, _pat['wood'])
        _pat['lone'], _pat['lonec'] = crowns(NP, 4, 3, .012); b, c = crowns(NP, 4, 4, .018); _pat['lone'] = np.where(c > 0, b, _pat['lone']); _pat['lonec'] = np.maximum(_pat['lonec'], c)
        _pat['fine'] = noise(NP, 60, 420, 5, .4); _pat['mid'] = noise(NP, 8, 90, 6, .9); _pat['wide'] = noise(NP, 2, 14, 7, 1.)
        a, b = noise(NP, 6, 260, 8, 1.15), noise(NP, 10, 400, 9, .9); _pat['rock'] = (1 - np.abs(a)) * .55 + (1 - np.abs(b)) * .35
    return _pat[k]
def world_noise(k, ox, oy, h, w, scale=1.): # the same pattern on both sides of every tile edge
    P = pattern(k); iy = (np.arange(oy, oy + h) * scale).astype(int) % NP; ix = (np.arange(ox, ox + w) * scale).astype(int) % NP; return P[np.ix_(iy, ix)]

_g = {}
def load():
    if _g: return
    H = A.heights(); _g['H'] = H.astype(np.float32); _g['cup'] = (nd.gaussian_filter(H, 5) - H).astype(np.float32); sat = np.asarray(Image.open(os.path.join(ROOT, 'world/sat.webp')).convert('RGB')).astype(np.float32) / 255; _g['sat'] = sat; _g['soft'] = np.stack([nd.gaussian_filter(sat[..., i], 5) for i in range(3)], -1)
    light = np.asarray(Image.open(os.path.join(ROOT, 'world/light.webp')).convert('L')).astype(np.float32) / 255; _g['ao'] = light[:, A.N:]
    w = json.load(open(os.path.join(ROOT, 'world/world.json'))); _g['w'] = w; d = open(os.path.join(ROOT, 'world/buildings.bin'), 'rb').read(); n = struct.unpack('<I', d[:4])[0]; S = w['sites'] + w['groups']; B = []
    for i in range(n):
        gi, ty, tint, shade, x, z, bw, bd, bh, rot, base = struct.unpack('<BBBBhhhhhhH', d[4 + i * 18:22 + i * 18]); s = S[gi]; B.append((s['x'] + x / 10, s['z'] + z / 10, bw / 10, bd / 10, bh / 10, rot / 5000, ty, tint, gi))
    _g['B'] = B
def sample(img, x, z, order=1): # world metres to picture
    n = img.shape[0]; c = [(z + HALF) / SIZE * n - .5, (x + HALF) / SIZE * n - .5]
    return nd.map_coordinates(img, c, order=order, mode='nearest') if img.ndim == 2 else np.stack([nd.map_coordinates(img[..., i], c, order=order, mode='nearest') for i in range(3)], -1)
def streets(ox, oy, n):
    """Footprints, pavements, streets and country roads, drawn twice as large and shrunk for smooth edges."""
    k = 2; sz = n * k; x0, z0 = ox * ME - HALF, oy * ME - HALF; W = n * ME; foot = Image.new('L', (sz, sz)); roof = Image.new('L', (sz, sz)); f, r = ImageDraw.Draw(foot), ImageDraw.Draw(roof); have = 0
    for (x, z, bw, bd, bh, rot, ty, tint, gi) in _g['B']:
        if x < x0 - 200 or z < z0 - 200 or x > x0 + W + 200 or z > z0 + W + 200: continue
        c, s = math.cos(rot), math.sin(rot); q = [((x + u * bw / 2 * c + v * bd / 2 * s - x0) / ME * k, (z - u * bw / 2 * s + v * bd / 2 * c - z0) / ME * k) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; f.polygon(q, fill=255); r.polygon(q, fill=60 + (int(x * 7 + z * 13) % 5) * 45); have += 1
    road = Image.new('L', (sz, sz)); edge = Image.new('L', (sz, sz)); dr, de = ImageDraw.Draw(road), ImageDraw.Draw(edge)
    for line in _g['w']['roads']:
        q = [((p[0] - x0) / ME * k, (p[1] - z0) / ME * k) for p in line]
        if max(p[0] for p in q) < -60 or max(p[1] for p in q) < -60 or min(p[0] for p in q) > sz + 60 or min(p[1] for p in q) > sz + 60: continue
        de.line(q, fill=255, width=round(26 / ME * k), joint='curve'); dr.line(q, fill=255, width=round(13 / ME * k), joint='curve')
    tar, pad, line = (Image.new('L', (sz, sz)) for _ in range(3)); d1, d2, d3 = ImageDraw.Draw(tar), ImageDraw.Draw(pad), ImageDraw.Draw(line)
    for b in _g['w']['sites']:
        if b['type'] != 'base' or abs(b['x'] - x0 - W / 2) > 4500 or abs(b['z'] - z0 - W / 2) > 4500: continue
        c, s = math.cos(b['ang']), math.sin(b['ang']); at = lambda u, v: ((b['x'] + u * c - v * s - x0) / ME * k, (b['z'] + u * s + v * c - z0) / ME * k); rect = lambda dr, u0, u1, v0, v1: dr.polygon([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], fill=255)
        rect(d1, -1900, 1150, -304, -216); rect(d1, -1850, 1100, -104, -78); rect(d2, -900, 700, 92, 286); rect(d1, -1920, -890, 396, 420); d3.line([at(-1850, -91), at(1100, -91)], fill=255, width=2); d3.line([at(-900, 150), at(700, 150)], fill=255, width=2)
        for u in (-1838, -950, -100, 640, 1087): rect(d1, u - 13, u + 13, -240, -91 if u in (-1838, 1087) else 100); d3.line([at(u, -230), at(u, -91 if u in (-1838, 1087) else 150)], fill=255, width=2)
        for u in (-1870, -1760, -1650, -1540, -1430): rect(d1, u - 9, u + 9, 292, 522)
    sh = lambda i: np.asarray(i.resize((n, n), Image.BOX)).astype(np.float32) / 255; return sh(foot), sh(roof), sh(road), sh(edge), have, sh(tar), sh(pad), sh(line)
def paint(tx, ty):
    load(); ox, oy = tx * PX - PAD, ty * PX - PAD; n = PX + 2 * PAD; W = lambda k, s=1.: world_noise(k, ox, oy, n, n, s); xs = (np.arange(ox, ox + n) + .5) * ME - HALF; zs = (np.arange(oy, oy + n) + .5) * ME - HALF; X, Z = np.meshgrid(xs, zs)
    dx, dz = W('mid') * 7 + W('fine') * 3, np.roll(W('mid'), 311, 0) * 7 + np.roll(W('fine'), 97, 1) * 3 # a ragged edge instead of a soft one
    sat = sample(_g['sat'], X + dx, Z + dz); soft = sample(_g['soft'], X, Z); h = sample(_g['H'], X, Z, 3); R, Gc, B = sat[..., 0], sat[..., 1], sat[..., 2]; val = sat.max(-1)
    step = 30.; gx = (sample(_g['H'], X + step, Z) - sample(_g['H'], X - step, Z)) / (2 * step); gz = (sample(_g['H'], X, Z + step) - sample(_g['H'], X, Z - step)) / (2 * step); slope = np.hypot(gx, gz)
    green = np.clip((Gc - np.maximum(R, B) + .005) * 22, 0, 1); dark = 1 - smooth(.22, .36, val + W('mid') * .012); wood = green * dark; snow = smooth(.60, .74, sat.min(-1)) * smooth(900, 1500, h)
    sand = smooth(.42, .56, val) * (1 - green) * (1 - smooth(7, 22, h)) * (1 - smooth(.25, .5, slope)); rock = np.clip((1 - smooth(.10, .2, (sat.max(-1) - sat.min(-1)) / np.maximum(val, .05))) + smooth(.62, .95, slope), 0, 1) * (1 - snow) * (1 - sand) * smooth(25, 90, h); wood = wood * (1 - rock) * (1 - snow)
    # open country: keep the photo's fields, but brighter and greener
    cl = lin(np.clip(sat, 0, 1)); lum = cl.mean(-1, keepdims=True); base = lum + (cl - lum) * 1.02; base = base * np.array([1.22, 1.20, .90]); tone = 1 + .10 * W('wide') + .10 * W('mid') + .14 * W('fine'); rows = np.sin((X * math.cos(1.1) + Z * math.sin(1.1)) * 2 * math.pi / 15) * .05 * smooth(.30, .44, val) * (1 - smooth(.06, .14, slope)); C = base * (tone + rows)[..., None]
    lone = W('lonec') * green * (1 - dark) * (1 - smooth(.5, .7, slope)); shade = np.roll(lone, (1, 2), (0, 1)); C = C * (1 - .45 * shade[..., None]); tree = np.array([.046, .098, .030]); C = C * (1 - lone[..., None]) + tree * 1.25 * W('lone')[..., None] * lone[..., None]
    # woods: crowns, with lighter and yellower stands between them
    st = np.clip(.5 + .33 * W('wide') + .2 * W('mid'), 0, 1)[..., None]; wd = (tree * (1 - st) + np.array([.092, .140, .040]) * st) * W('wood')[..., None] * 1.35; e = wood[..., None]; C = C * (1 - e) + wd * e
    # rock: pale stone, darker in its cracks, with grass holding on where it is flat
    rk = W('rock') * .7 + np.roll(W('rock', .5), 200, 0) * .5; C0 = C; cs = lin(np.clip(soft, 0, 1)); gray = cs.mean(-1, keepdims=True); stone = (gray * .4 + .34) * np.array([1.08, 1.0, .86]); stone = stone * np.clip(.62 + .62 * rk, .35, 1.5)[..., None]; moss = (1 - smooth(.35, .62, slope + W('mid') * .09)) * (1 - smooth(1100, 1700, h)) * .75; stone = stone * (1 - moss[..., None]) + np.array([.115, .165, .045]) * (1 + .25 * W('fine'))[..., None] * moss[..., None]; C = C * (1 - rock[..., None]) + stone * rock[..., None]
    C = C * (1 - snow[..., None]) + np.array([.80, .84, .90]) * (.9 + .10 * W('rock'))[..., None] * snow[..., None]; C = C * (1 - sand[..., None]) + np.array([.62, .52, .34]) * (1 + .07 * W('fine'))[..., None] * sand[..., None]
    foot, roof, road, edge, have, tar, apron, line = streets(ox, oy, n)
    if have:
        near = nd.gaussian_filter(foot, 9); town = smooth(.10, .22, near) * (1 - snow); d = nd.distance_transform_edt(foot < .5) * ME; asphalt = smooth(9, 13, d); ground = np.array([.34, .33, .29]) * (1 - asphalt[..., None]) + np.array([.085, .088, .095]) * asphalt[..., None]; yard = smooth(.25, .9, W('mid'))[..., None] * (1 - asphalt[..., None]); ground = ground * (1 - yard) + np.array([.10, .19, .05]) * yard; C = C * (1 - town[..., None]) + ground * (1 + .06 * W('fine'))[..., None] * town[..., None]
        pal = np.array([[.40, .13, .08], [.34, .32, .29], [.46, .20, .12], [.22, .23, .25], [.50, .47, .41]]); idx = np.clip(np.round((roof * 255 / np.maximum(foot, .01) - 60) / 45), 0, 4).astype(int); C = C * (1 - foot[..., None]) + pal[idx] * (1 + .05 * W('fine'))[..., None] * foot[..., None]
    C = C * (1 - .55 * edge[..., None]) + np.array([.34, .30, .22]) * .55 * edge[..., None]; C = C * (1 - road[..., None]) + np.array([.115, .115, .12]) * road[..., None]
    def tarmac(Q, a, b): # taxiways, concrete aprons with joints, yellow lines
        open_ = (1 - foot)[..., None]; joint = 1 - .22 * np.maximum((np.mod(X * math.cos(.05) + Z * math.sin(.05), 22.5) < ME), (np.mod(-X * math.sin(.05) + Z * math.cos(.05), 22.5) < ME)); worn = 1 + .10 * W('mid') + .08 * W('fine') + .08 * W('wide'); t, q, l = (v[..., None] * open_ for v in (tar, apron, line)); Q = Q * (1 - t) + np.array(a) * worn[..., None] * t; Q = Q * (1 - q) + np.array(b) * (worn * joint)[..., None] * q; return Q * (1 - .55 * l) + np.array([.55, .40, .06]) * .55 * l
    C = tarmac(C, [.10, .102, .108], [.33, .325, .31])
    ao = (.55 + .45 * sample(_g['ao'], X, Z))[..., None]; wet = 1 - smooth(-5, 3, h); deep = np.array([.05, .16, .20]); C = C * ao; C = C * (1 - wet[..., None]) + deep * wet[..., None]
    # winter: snow lies wherever it is not too steep, dark rock looks out of it, woods keep their dark green
    drift = .5 + .5 * np.clip(W('mid') * .30 + W('wide') * .25 + W('fine') * .12, -1, 1); lumf = np.clip(lin(np.clip(sat, 0, 1)).mean(-1) * 5, 0, 1); S = np.array([.84, .87, .93]) * (.86 + .16 * drift + .05 * lumf * green)[..., None]; verge = smooth(.02, .09, np.abs(lumf - nd.gaussian_filter(lumf, 3))) * green * (1 - dark) * .35; S = S * (1 - verge[..., None]) + np.array([.30, .31, .30]) * verge[..., None]
    thin = smooth(.75, 2.1, W('wide') * .75 + W('mid') * .95 + .35 * W('fine')) * (1 - smooth(300, 900, h)) * .62; S = S * (1 - thin[..., None]) + np.array([.235, .205, .150]) * (1 + .25 * W('fine'))[..., None] * thin[..., None]; blow = W('mid', .6) * .5 + np.roll(W('fine'), 211, 0) * .3; S = S * (1 + .06 * np.clip(blow, -2, 2))[..., None]; S = S * (1 - .16 * lone[..., None]); keepw = wood * smooth(-.9, .1, W('wide') + .5 * W('mid') + .6); ever = np.array([.030, .056, .040]) * (.35 + 1.0 * W('wood'))[..., None]; dust = smooth(.78, 1.25, W('wood') + .12 * W('fine'))[..., None] * .62; ever = ever * (1 - dust) + np.array([.66, .70, .78]) * dust; S = S * (1 - keepw[..., None]) + ever * keepw[..., None]
    cup = np.clip(sample(_g['cup'], X, Z) / 26, -1, 1); face = smooth(.47, .74, slope + .10 * W('mid') + .20 * (rk - .55) + .05 * W('fine') - .34 * cup); face = np.maximum(face, (1 - smooth(1.5, 5, h + W('mid'))) * .8); crag = np.array([.135, .116, .104]) * np.clip(.35 + 1.05 * rk + .12 * W('wide'), .12, 1.9)[..., None]; S = S * (1 - face[..., None]) + crag * face[..., None]
    if have:
        st2 = np.array([.70, .73, .80]) * (1 - asphalt[..., None]) + np.array([.17, .175, .19]) * asphalt[..., None]; S = S * (1 - town[..., None]) + st2 * (1 + .05 * W('fine'))[..., None] * town[..., None]; white = (idx % 3 != 1)[..., None]; S = S * (1 - foot[..., None]) + np.where(white, np.array([.72, .75, .82]), pal[idx] * .8) * foot[..., None]
    S = S * (1 - road[..., None]) + np.array([.15, .15, .16]) * road[..., None]; S = tarmac(S, [.13, .133, .145], [.36, .365, .38]); S = S * ao; S = S * (1 - wet[..., None]) + np.array([.045, .12, .15]) * wet[..., None]
    # relief finer than the 60 m mesh, as a normal map: the sun of the game lights it, from wherever it stands
    b = 62.; qx = (sample(_g['H'], X + b, Z) - sample(_g['H'], X - b, Z)) / (2 * b); qz = (sample(_g['H'], X, Z + b) - sample(_g['H'], X, Z - b)) / (2 * b); stony = np.maximum(rock, face); micro = W('rock') * 5.5 * stony + np.roll(W('rock', .5), 200, 0) * 7 * stony + W('wood') * 3.2 * wood * (1 - stony) + (W('mid') * .7 + W('fine') * .25) * (1 - stony) * (1 - wood); micro = micro * (1 - wet) * (1 - foot) * (1 - .9 * np.clip(road + tar + apron, 0, 1)); my, mx = np.gradient(micro, ME); nx, nz = -(1.25 * (gx - qx) + mx), -(1.25 * (gz - qz) + my); L = 1 / np.sqrt(nx * nx + nz * nz + 1); nrm = np.stack([nx * L, -nz * L, L], -1)
    pic = lambda c: Image.fromarray((srgb(np.clip(c, 0, 1)) * 255 + .5).astype(np.uint8)); keep_ = np.clip(tar + apron, 0, 1); return pic(C), pic(S), Image.fromarray(((nrm * .5 + .5) * 255 + .5).astype(np.uint8)), wood[PAD:-PAD, PAD:-PAD], (foot + road + keep_)[PAD:-PAD, PAD:-PAD]
def job(a):
    tx, ty = a; f = os.path.join(OUT, 'tiles', f'{tx}_{ty}'); im, win, nrm, wood, keep = paint(tx, ty); im.save(f + '.jpg', quality=92, subsampling=0); win.save(f + 'w.jpg', quality=92, subsampling=0); nrm.resize((512, 512), Image.BOX).save(f + 'n.png'); k = PX // 16; free = (1 - np.clip(nd.maximum_filter(keep, 25), 0, 1)); return tx, ty, (wood * free).reshape(16, k, 16, k).mean((1, 3))
def ice(out, E):
    """Three fields of drifting ice, and the places near the coast where they float."""
    G = A.Glb(); G.reach = 30; r = np.random.default_rng(9); im = Image.new('RGB', (64, 64), (226, 234, 242)); d = ImageDraw.Draw(im); d.rectangle((0, 32, 64, 64), fill=(118, 168, 186)); mat = G.material('ice', G.image(im, 95), rough=.5); meta = out['ice'] = {}
    for v in range(3): # 400 metres across, in units of ten metres
        P, N, T, I, used = [], [], [], [], []
        for _ in range(400):
            if len(used) > 30: break
            R = r.uniform(.7, 3.4) * r.uniform(.6, 1); a, q = r.uniform(0, 7), 20 * np.sqrt(r.uniform()); x, z = np.cos(a) * q, np.sin(a) * q
            if any(np.hypot(x - u, z - w) < (R + k) * .95 for u, w, k in used): continue
            used.append((x, z, R)); n = r.integers(5, 8); an = np.sort(r.uniform(0, 2 * np.pi, n)) if False else (np.arange(n) + r.uniform(-.3, .3, n)) / n * 2 * np.pi; rr = R * r.uniform(.72, 1, n); ring = np.stack([x + np.cos(an) * rr, z + np.sin(an) * rr * .8], 1); top, k0 = .16, len(P)
            P += [(p[0], top, p[1]) for p in ring]; N += [(0, 1, 0)] * n; T += [(.5, .2)] * n
            for i in range(1, n - 1): I += [k0, k0 + i + 1, k0 + i]
            for i in range(n):
                p, w = ring[i], ring[(i + 1) % n]; nn = np.array([w[1] - p[1], 0, -(w[0] - p[0])]); nn = nn / (np.linalg.norm(nn) + 1e-9); b = len(P); P += [(p[0], top, p[1]), (w[0], top, w[1]), (w[0], -.3, w[1]), (p[0], -.3, p[1])]; N += [tuple(nn)] * 4; T += [(.5, .8)] * 4; I += [b, b + 1, b + 2, b, b + 2, b + 3]
        A.put(G, meta, f'ice{v}', np.array(P, float), np.array(N, float), np.array(T, float), np.array(I), mat)
    G.save(os.path.join(OUT, 'ice.glb')); k = 8; sea = E[:-1, :-1].reshape(M // k, k, M // k, k).max((1, 3)) < -3; far = nd.distance_transform_edt(sea) * SIZE / M * k; pat = nd.gaussian_filter(r.standard_normal(sea.shape), 2.2); pat /= pat.std(); out_ = []
    for j, i in zip(*np.where(sea & (far < 4200) & (pat > -.15 + far / 3600))): out_.append([int(-HALF + (i + r.uniform(.1, .9)) * SIZE / (M // k)), int(-HALF + (j + r.uniform(.1, .9)) * SIZE / (M // k)), int(r.integers(0, 3)), round(float(r.uniform(0, 6.28)), 2)])
    r.shuffle(out_); _g['floes'] = out_[:700]; print('ice', len(out_), 'fields')
def town(h, most=9000):
    w = _g['w']; S = w['sites'] + w['groups']; d = open(os.path.join(ROOT, 'world/buildings.bin'), 'rb').read(); n = struct.unpack('<I', d[:4])[0]; keep = {t['b'] for t in w['targets'] if t['b'] >= 0}; rows = []
    for i in range(n):
        gi, ty, tint, shade, x, z, bw, bd, bh, rot, base = struct.unpack('<BBBBhhhhhhH', d[4 + i * 18:22 + i * 18]); s = S[gi]; x, z = s['x'] + x / 10, s['z'] + z / 10; bw, bd, bh = bw / 10, bd / 10, bh / 10; base /= 10
        if ty in (14, 16, 19): continue
        rows.append((i in keep, bw * bd * bh * (3 if ty in (2, 3, 4, 5, 15) else 1) * (4 if gi >= 7 else 1), i, ty, tint, shade, x, z, (s['h'] if 'h' in s else h(x, z)) + base, bw, bd, bh, rot / 5000)) # villages and farms stand alone, so they count for more
    rows.sort(key=lambda r: (not r[0], -r[1])); return ';'.join(f'{r[2] if r[0] else -1},{r[3]},{r[4]},{r[5]},{r[6]:.0f},{r[7]:.0f},{r[8]:.0f},{max(r[9], 4):.0f},{max(r[10], 4):.0f},{max(r[11], 3):.0f},{r[12]:.2f}' for r in rows[:most])
def main():
    os.makedirs(os.path.join(OUT, 'tiles'), exist_ok=True); load(); H = _g['H'].astype(float); N = A.N; g = np.linspace(0, N - 1, M + 1); i = np.minimum(g.astype(int), N - 2); f = g - i; E = H[np.ix_(i, i)] * np.outer(1 - f, 1 - f) + H[np.ix_(i, i + 1)] * np.outer(1 - f, f) + H[np.ix_(i + 1, i)] * np.outer(f, 1 - f) + H[np.ix_(i + 1, i + 1)] * np.outer(f, f); E = np.maximum(E, -60)
    step = SIZE / M; gz, gx = np.gradient(E, step); NR = np.stack([-gx, np.ones_like(E), -gz], -1); NR /= np.linalg.norm(NR, axis=-1, keepdims=True); n = M // T; todo = [(x, y) for y in range(T) for x in range(T) if E[y * n:(y + 1) * n + 1, x * n:(x + 1) * n + 1].max() > .5]; woods = np.zeros((256, 256))
    with Pool(os.cpu_count()) as p:
        for x, y, w in p.imap_unordered(job, todo): woods[y * 16:y * 16 + 16, x * 16:x * 16 + 16] = w
    for o in os.listdir(OUT):
        if o.startswith(('land_', 'snow_')): os.remove(os.path.join(OUT, o))
    q = np.arange(n + 1); m = n + 1; quad = np.array([[j * m + k, (j + 1) * m + k, j * m + k + 1, j * m + k + 1, (j + 1) * m + k, (j + 1) * m + k + 1] for j in range(n) for k in range(n)]).reshape(-1); U = A.UNIT; out = {}
    edges = [q, n * m + q[::-1], q[::-1] * m, q * m + n]; skirt = [] # a wall down from every edge hides the gaps between tiles of different detail
    for e, ed in enumerate(edges):
        b = m * m + e * m
        for k in range(n): skirt += [ed[k], ed[k + 1], b + k, ed[k + 1], b + k + 1, b + k]
    tri = np.concatenate([quad, np.array(skirt)])
    for season, tail in (('land', ''), ('snow', 'w')):
        land = out[season] = {}; G = None; size = no = 0
        def close(G, no): key = f'{season}_{chr(97 + no)}'; G.save(os.path.join(OUT, key + '.glb')); print(key, '%.1f MB' % (os.path.getsize(os.path.join(OUT, key + '.glb')) / 1e6), len(land[key]), 'tiles')
        for x, y in todo:
            pic, rel = Image.open(os.path.join(OUT, 'tiles', f'{x}_{y}{tail}.jpg')), Image.open(os.path.join(OUT, 'tiles', f'{x}_{y}n.png'))
            if G and len(G.b) > 8.2e6: close(G, no); no += 1; G = None
            if not G: G = A.Glb(); G.reach = HALF / U
            a = E[y * n:(y + 1) * n + 1, x * n:(x + 1) * n + 1]; X, Z = np.meshgrid((-HALF + (x * n + q) * step) / U, (-HALF + (y * n + q) * step) / U); P = np.stack([X, a / U, Z], -1).reshape(-1, 3); uv = np.stack(np.meshgrid((PAD + q / n * PX) / (PX + 2 * PAD), (PAD + q / n * PX) / (PX + 2 * PAD)), -1).reshape(-1, 2); nr = NR[y * n:(y + 1) * n + 1, x * n:(x + 1) * n + 1].reshape(-1, 3)
            low = [P[e] - np.array([0, 70 / U, 0]) for e in edges]; P2 = np.concatenate([P] + low); N2 = np.concatenate([nr] + [nr[e] for e in edges]); T2 = np.concatenate([uv] + [uv[e] for e in edges]); name = f't{x:02}{y:02}'
            A.put(G, land.setdefault(f'{season}_{chr(97 + no)}', {}), name, P2, N2, T2, tri, G.material(name, G.image(pic.resize((1024, 1024), Image.LANCZOS), 84), None, G.image(rel, 88), rough=1. if not tail else .8))
        close(G, no)
    ice(out, E); MF = os.path.join(ROOT, 'roblox/src/shared/Meta.json'); META = json.load(open(MF)); META.update(out);  json.dump(META, open(MF, 'w'), separators=(',', ':'))
    WF = os.path.join(ROOT, 'roblox/src/shared/World.json'); D = json.load(open(WF)); E2 = E
    def hh(x, z):
        u, v = np.clip([(x + HALF) / SIZE * M, (z + HALF) / SIZE * M], 0, M - .001); i, j = int(u), int(v); u -= i; v -= j; a, b, c, e = E2[j, i], E2[j, i + 1], E2[j + 1, i], E2[j + 1, i + 1]; return a + (b - a) * u + (c - a) * v if u + v < 1 else e + (c - e) * (1 - u) + (b - e) * (1 - v)
    D['buildings'] = town(hh); D['heights'] = A.text(E); D['heightN'] = M; D['ice'] = _g['floes']; D['woods'] = ''.join(chr(48 + int(round(v * 9))) for v in woods.reshape(-1)); json.dump(D, open(WF, 'w'), separators=(',', ':')); print(len(todo), 'tiles')
if __name__ == '__main__': main()
