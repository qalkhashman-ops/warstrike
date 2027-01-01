#!/usr/bin/env python3
"""Draws everything else the Roblox version needs: buildings with windows, missiles, trees, clouds, fire, smoke, sky and water.

    python3 roblox/tools/art.py          (run after assets.py; needs numpy, scipy and Pillow)

Everything here is made from scratch by this script. Writes roblox/out/city.glb, props.glb and img/*.png."""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A
ROOT, OUT = A.ROOT, A.OUT; IMG = os.path.join(OUT, 'img'); sm = A.smooth

# ---------- buildings: every one is a unit block that the game stretches ----------
WALL = [((214, 200, 176), 0), ((196, 188, 176), 0), ((178, 120, 98), 0), ((226, 218, 204), 1), ((168, 172, 176), 1), ((206, 176, 140), 1), ((92, 122, 146), 2), ((60, 84, 108), 2), ((120, 142, 150), 2), ((176, 170, 158), 3)]
CELL = 204; COLS = 5 # ten walls of 200 pixels, two pixels of margin, in a picture of 1024
def atlas():
    r = np.random.default_rng(3); im = Image.new('RGB', (1024, 1024), (90, 90, 90)); d = ImageDraw.Draw(im); M = np.zeros((1024, 1024, 3), np.float32); M[..., 0] = .88; hgt = np.zeros((1024, 1024), np.float32) # M: roughness, metal
    for k, (c, kind) in enumerate(WALL):
        x0, y0 = k % COLS * CELL + 2, k // COLS * CELL + 2; d.rectangle((x0 - 2, y0 - 2, x0 + 202, y0 + 202), fill=c)
        for j in range(8):
            for i in range(8):
                x, y = x0 + i * 25, y0 + j * 25; g = r.integers(0, 100); dark = (38, 48, 60) if g < 62 else (70, 92, 112) if g < 88 else (150, 176, 196)
                def pane(ax, ay, bx, by, ro, me, dep): M[ay:by + 1, ax:bx + 1, 0] = ro; M[ay:by + 1, ax:bx + 1, 1] = me; hgt[ay:by + 1, ax:bx + 1] = dep
                if kind == 0: pane(x + 8, y + 6, x + 16, y + 17, .10, .55, -1.6)
                elif kind == 1: pane(x + 2, y + 6, x + 23, y + 16, .10, .6, -1.4)
                elif kind == 2: pane(x + 1, y + 1, x + 23, y + 23, r.uniform(.05, .13), .92, -.5 + r.uniform(-.12, .12)); M[y + 17, x:x + 25, 0] = .4
                if kind == 0: d.rectangle((x + 7, y + 5, x + 17, y + 18), fill=tuple(int(v * 1.12) if v * 1.12 < 255 else 255 for v in c)); d.rectangle((x + 8, y + 6, x + 16, y + 17), fill=dark); d.line((x + 12, y + 6, x + 12, y + 17), fill=(200, 200, 196)); d.line((x + 6, y + 19, x + 18, y + 19), fill=tuple(int(v * .6) for v in c))
                elif kind == 1: d.rectangle((x, y + 6, x + 24, y + 16), fill=dark); d.line((x, y + 5, x, y + 17), fill=c, width=3); d.line((x, y + 17, x + 24, y + 17), fill=tuple(int(v * .68) for v in c), width=2)
                elif kind == 2:
                    t = r.uniform(.78, 1.25); d.rectangle((x, y, x + 24, y + 24), fill=tuple(min(255, int(v * t)) for v in c)); d.line((x, y + 24, x + 24, y + 24), fill=tuple(int(v * .5) for v in c)); d.line((x, y, x, y + 24), fill=tuple(min(255, int(v * 1.35)) for v in c)); d.line((x, y + 17, x + 24, y + 17), fill=tuple(int(v * .7) for v in c))
                else: d.line((x + 2, y, x + 2, y + 24), fill=tuple(int(v * .78) for v in c)); d.line((x + 12, y, x + 12, y + 24), fill=tuple(int(v * .9) for v in c)); (d.rectangle((x + 4, y + 8, x + 20, y + 14), fill=dark) if j == 1 else None)
    a = np.asarray(im).astype(np.float32); y0 = 2 * CELL
    def roof(k, c, draw):
        t = np.ones((204, 204, 3)) * np.array(c) * (1 + .05 * r.standard_normal((204, 204, 1))); draw(t); a[y0 + 4 + k // 5 * CELL:y0 + 4 + k // 5 * CELL + 204, k % 5 * CELL:k % 5 * CELL + 204] = t[:min(204, 1024 - y0 - 4 - k // 5 * CELL)]
    def tiles(t): t[::9] *= .72; t[1::9] *= 1.1; t[:, ::11] *= .9
    def flat(t): # gravel, a parapet and machines
        t[:7] *= 1.25; t[-7:] *= 1.25; t[:, :7] *= 1.25; t[:, -7:] *= 1.25; t[7:10] *= .6; t[:, 7:10] *= .6
        for _ in range(7): x, y = r.integers(20, 150, 2); w, h = r.integers(12, 36, 2); t[y + 5:y + h + 7, x + 5:x + w + 8] *= .6; t[y:y + h, x:x + w] = r.uniform(130, 190); t[y + 3:y + h - 3:4, x + 3:x + w - 3] *= .8
    def metal(t): t[:, ::12] *= .75; t[:, 1::12] *= 1.12
    roof(0, (176, 82, 56), tiles); roof(1, (150, 146, 138), flat); roof(2, (96, 98, 102), flat); roof(3, (150, 154, 156), metal); roof(4, (110, 72, 58), tiles); roof(5, (126, 62, 54), metal); roof(6, (208, 206, 200), flat); roof(7, (112, 106, 84), lambda t: None); roof(8, (190, 186, 178), lambda t: None); roof(9, (70, 74, 80), flat)
    hg = np.asarray(Image.fromarray(a.mean(-1).astype(np.float32)).filter(ImageFilter.GaussianBlur(.8))) if False else a.mean(-1) / 255; hgt[y0 + 4:] = nd.gaussian_filter(hg[y0 + 4:], .7) * 2.2; gy, gx = np.gradient(nd.gaussian_filter(hgt, .5)); nx, ny = -gx * 1.1, gy * 1.1; L = 1 / np.sqrt(nx * nx + ny * ny + 1); nrm = np.stack([nx * L, ny * L, L], -1) * .5 + .5; M[y0 + 4:, :, 0] = .82; M[y0 + 4:, :, 1] = 0
    tile = lambda q: Image.fromarray((np.clip(q, 0, 1) * 255).astype(np.uint8)); return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), tile(np.stack([np.ones((1024, 1024)), M[..., 0], M[..., 1]], -1)), tile(nrm)
class Mesh:
    def __init__(s): s.P, s.N, s.T, s.I = [], [], [], []; s.W = []
    def quad(s, p, uv, flip=False):
        p = np.array(p, float); n = np.cross(p[1] - p[0], p[-1] - p[0]); n /= np.linalg.norm(n) + 1e-9; k = len(s.P); s.P += list(p); s.N += [n] * len(p); s.T += uv; s.I += [k, k + 1, k + 2] + ([k, k + 2, k + 3] if len(p) == 4 else [])
    def out(s, G, meta, name, mat):
        P = np.array(s.P); lo, hi = P.min(0), P.max(0); P = (P - (lo + hi) / 2) / (hi - lo); A.put(G, meta, name, P, np.array(s.N), np.array(s.T), np.array(s.I), mat)
def wall_uv(k, bays, floors): x, y = (k % COLS * CELL + 2) / 1024, (k // COLS * CELL + 2) / 1024; w, h = bays * 25 / 1024, floors * 25 / 1024; return [(x, y + h), (x + w, y + h), (x + w, y), (x, y)]
def roof_uv(k, pad=1): x, y = (k % 5 * CELL + pad) / 1024, (2 * CELL + 4 + k // 5 * CELL + pad) / 1024; w = (CELL - 2 * pad) / 1024; return [(x, y + w), (x + w, y + w), (x + w, y), (x, y)]
def windows(m, k, p, bays, floors, seed=[1]): # p: four corners of a wall. Roughly every third window is lit
    kind = WALL[k][1]
    if kind == 3: return
    seed[0] += 1; r = np.random.default_rng(seed[0]); p = np.array(p, float); n = np.cross(p[1] - p[0], p[3] - p[0]); n /= np.linalg.norm(n) + 1e-9; U, V = (p[1] - p[0]) / bays, (p[3] - p[0]) / floors; u0, u1, v0, v1 = (.32, .64, .30, .74) if kind == 0 else (.08, .92, .36, .74) if kind == 1 else (.06, .96, .34, .96); rows = r.uniform(.12, .5, floors)
    for j in range(floors):
        for i in range(bays):
            if r.uniform() < rows[j]: q = p[0] + U * i + V * j + n * .004; m.W.append([q + U * u0 + V * v0, q + U * u1 + V * v0, q + U * u1 + V * v1, q + U * u0 + V * v1])
def box(m, x0, x1, y0, y1, z0, z1, k, bx, bz, fl, rf):
    """Walls from four sides and a flat roof. Tall walls repeat the picture every eight floors."""
    y = y0; n = fl
    while n > 0:
        f = min(8, n); t = y + (y1 - y0) * f / fl; U, V = wall_uv(k, bx, f), wall_uv(k, bz, f)
        m.quad([(x0, y, z1), (x1, y, z1), (x1, t, z1), (x0, t, z1)], U); m.quad([(x1, y, z0), (x0, y, z0), (x0, t, z0), (x1, t, z0)], U); m.quad([(x1, y, z1), (x1, y, z0), (x1, t, z0), (x1, t, z1)], V); m.quad([(x0, y, z0), (x0, y, z1), (x0, t, z1), (x0, t, z0)], V); [windows(m, k, c, b, f) for c, b in (([(x0, y, z1), (x1, y, z1), (x1, t, z1), (x0, t, z1)], bx), ([(x1, y, z0), (x0, y, z0), (x0, t, z0), (x1, t, z0)], bx), ([(x1, y, z1), (x1, y, z0), (x1, t, z0), (x1, t, z1)], bz), ([(x0, y, z0), (x0, y, z1), (x0, t, z1), (x0, t, z0)], bz))]; y = t; n -= f
    m.quad([(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], roof_uv(rf))
def gable(m, k, bx, bz, fl, rf, eave, over=.03):
    box(m, -.5 + over, .5 - over, 0, eave, -.5 + over, .5 - over, k, bx, bz, fl, 8); u = roof_uv(rf); a, e = .5 - over, eave - .02; W = wall_uv(k, 1, 1); c = [(W[0][0] + .002, W[3][1] + .002)] * 3
    m.quad([(-.5, e, .5), (.5, e, .5), (.5, 1, 0), (-.5, 1, 0)], u); m.quad([(.5, e, -.5), (-.5, e, -.5), (-.5, 1, 0), (.5, 1, 0)], u); m.quad([(a, eave, a), (a, eave, -a), (a, 1, 0)], c); m.quad([(-a, eave, -a), (-a, eave, a), (-a, 1, 0)], c)
def ring(m, k, n, fl, rf, prof): # a round or eight-sided tower; prof: (height, radius)
    for (h0, r0), (h1, r1) in zip(prof, prof[1:]):
        y, left = h0, max(1, round(fl * (h1 - h0)))
        tot = left
        while left > 0:
            f = min(8, left); t = y + (h1 - h0) * f / tot; ra, rb = r0 + (r1 - r0) * (y - h0) / (h1 - h0), r0 + (r1 - r0) * (t - h0) / (h1 - h0); U = wall_uv(k, 2, f)
            for i in range(n): a, b = i * 2 * math.pi / n, (i + 1) * 2 * math.pi / n; c = [(math.sin(a) * ra, y, math.cos(a) * ra), (math.sin(b) * ra, y, math.cos(b) * ra), (math.sin(b) * rb, t, math.cos(b) * rb), (math.sin(a) * rb, t, math.cos(a) * rb)]; m.quad(c, U); windows(m, k, c, 2, f)
            y = t; left -= f
    h, r = prof[-1]; u = roof_uv(rf); cu, cv = (u[0][0] + u[1][0]) / 2, (u[0][1] + u[2][1]) / 2; w = (u[1][0] - u[0][0]) / 2
    for i in range(n): a, b = i * 2 * math.pi / n, (i + 1) * 2 * math.pi / n; m.quad([(math.sin(a) * r, h, math.cos(a) * r), (math.sin(b) * r, h, math.cos(b) * r), (0, h, 0)], [(cu + math.sin(a) * w, cv + math.cos(a) * w), (cu + math.sin(b) * w, cv + math.cos(b) * w), (cu, cv)])
def city(META):
    G = A.Glb(); G.reach = 30; pics = atlas(); mat = G.material('town', G.image(pics[0], 92), G.image(pics[1], 92), G.image(pics[2], 92)); meta = {}; lit = Mesh.lit = {}
    lamp = G.material('lamp', factor=(1, .8, .5, 1)); nights = {}
    def add(name, f):
        m = Mesh(); f(m); P0 = np.array(m.P); mid, size = (P0.min(0) + P0.max(0)) / 2, P0.max(0) - P0.min(0); m.out(G, meta, name, mat)
        if m.W: nights[name] = (np.array(m.W) - mid) / size

    for v, (k, rf) in enumerate([(0, 0), (1, 4), (2, 0), (3, 4)]): add(f'house{v}', lambda m: gable(m, k, 4, 3, 2, rf, .62))
    for v, (k, rf) in enumerate([(0, 1), (2, 1), (5, 6), (3, 1), (1, 2), (4, 9)]):
        for n, fl, bx in (('low', 4, 6), ('mid', 8, 7)): add(f'{n}{v}', lambda m: (box(m, -.5, .5, 0, .93, -.5, .5, k, bx, bx, fl, rf), box(m, -.2, .1, .93, 1, -.15, .2, 9, 1, 1, 1, 2)))
    for v, k in enumerate([6, 7, 8]): # glass towers with set-backs
        add(f'glass{v}', lambda m: (box(m, -.5, .5, 0, .62, -.5, .5, k, 8, 8, 20, 9), box(m, -.42, .42, .62, .9, -.42, .42, k, 7, 7, 9, 9), box(m, -.25, .25, .9, 1, -.25, .25, 4, 4, 4, 3, 2))); add(f'round{v}', lambda m: ring(m, k, 12, 30, 9, [(0, .5), (.86, .5), (1, .36)]))
    for v, k in enumerate([3, 4, 5]): add(f'stone{v}', lambda m: (box(m, -.5, .5, 0, .5, -.5, .5, k, 7, 7, 15, 1), box(m, -.38, .38, .5, .82, -.38, .38, k, 6, 6, 9, 1), box(m, -.22, .22, .82, .94, -.22, .22, k, 3, 3, 4, 2), box(m, -.05, .05, .94, 1, -.05, .05, 9, 1, 1, 1, 2)))
    add('hall', lambda m: gable(m, 9, 8, 8, 2, 3, .78, .01)); add('barn', lambda m: gable(m, 2, 2, 3, 1, 5, .55)); add('tank', lambda m: ring(m, 9, 16, 2, 8, [(0, .5), (.88, .5), (1, .3)])); add('stack', lambda m: ring(m, 2, 10, 8, 2, [(0, .5), (.8, .36), (1, .36)])); add('block', lambda m: box(m, -.5, .5, 0, 1, -.5, .5, 9, 4, 4, 2, 1)); add('bunker', lambda m: ring(m, 9, 8, 1, 7, [(0, .5), (.9, .42), (1, .3)]))
    for name, q in nights.items(): # only the lit windows, as their own shape: shown at night, glowing
        q = q[:4000]; n = len(q); nn = np.cross(q[:, 1] - q[:, 0], q[:, 3] - q[:, 0]); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9; I = (np.arange(n)[:, None] * 4 + np.array([0, 1, 2, 0, 2, 3])).reshape(-1); A.put(G, meta, 'lit_' + name, q.reshape(-1, 3), np.repeat(nn, 4, 0), np.zeros((n * 4, 2)), I, lamp)
    META['city'] = meta; print('city %.2f MB, %d shapes' % (G.save(os.path.join(OUT, 'city.glb')) / 1e6, len(meta)))

# ---------- missiles and trees ----------
def props(META):
    G = A.Glb(); G.reach = 30; r = np.random.default_rng(5); im = Image.new('RGB', (512, 512)); d = ImageDraw.Draw(im); C = dict(white=(206, 208, 210), grey=(120, 124, 128), dark=(44, 46, 50), red=(176, 54, 44), yellow=(206, 166, 50), green=(92, 104, 74), steel=(150, 150, 146), bark=(74, 58, 42)); key = {n: i for i, n in enumerate(C)}
    for n, i in key.items(): d.rectangle((i * 64, 0, i * 64 + 63, 63), fill=C[n])
    leaf = np.zeros((448, 512, 3)); from ground import crowns; v, _ = crowns(512, 16, 8); leaf = np.clip(np.stack([v * 84, v * 138, v * 44], -1)[:448], 0, 255).astype(np.uint8); im.paste(Image.fromarray(leaf), (0, 64)); mat = G.material('props', G.image(im, 92), rough=.8); uv = lambda n: [((key[n] * 64 + 32) / 512, 32 / 512)] * 4; meta = {}
    def lathe(m, prof, n): # prof: (z, radius, colour) from nose to tail
        for (a, ra, _), (b, rb, c) in zip(prof, prof[1:]):
            for i in range(n): s, t = i * 2 * math.pi / n, (i + 1) * 2 * math.pi / n; m.quad([(math.cos(s) * ra, math.sin(s) * ra, a), (math.cos(t) * ra, math.sin(t) * ra, a), (math.cos(t) * rb, math.sin(t) * rb, b), (math.cos(s) * rb, math.sin(s) * rb, b)][::-1], uv(c))
    def fins(m, z0, z1, z2, z3, r0, r1, c, n=4, th=.012):
        for i in range(n):
            a = math.pi / 4 + i * 2 * math.pi / n; u = np.array([math.cos(a), math.sin(a), 0]); w = np.array([-math.sin(a), math.cos(a), 0]) * th; z = np.array([0, 0, 1.]); q = [u * r0 + z * z0, u * r0 + z * z1, u * r1 + z * z3, u * r1 + z * z2]
            m.quad([p + w for p in q], uv(c)); m.quad([p - w for p in q][::-1], uv(c)); m.quad([q[0] - w, q[0] + w, q[3] + w, q[3] - w], uv(c))
    def missile(name, body, nose, fin, rad, wing): # one metre long, flying towards -z
        m = Mesh(); R = rad; lathe(m, [(-.5, .002, nose), (-.47, R * .35, nose), (-.43, R * .7, nose), (-.36, R, nose), (-.25, R, body), (-.235, R, 'yellow'), (-.05, R, body), (-.035, R, 'red'), (.2, R, body), (.215, R, 'dark'), (.48, R, body), (.5, R * .82, 'dark'), (.46, R * .6, 'dark'), (.44, .001, 'dark')], 12)
        if wing: fins(m, -.08, .1, .03, .1, R * .9, R * wing, fin)
        fins(m, .36, .49, .41, .48, R * .9, R * 2.9, fin); P = np.array(m.P); A.put(G, meta, name, P, np.array(m.N), np.array(m.T), np.array(m.I), mat)
    missile('missile', 'white', 'grey', 'steel', .028, 2.9); missile('sam', 'green', 'white', 'green', .045, 2.0); missile('bomb', 'green', 'grey', 'green', .09, 0); missile('big', 'white', 'dark', 'steel', .05, 0)
    def tuft(m, x, y, z, R, H, seed): # a rough ball of leaves
        q = np.random.default_rng(seed); n, k = 6, 4; g = np.array([[1 + q.uniform(-.2, .2) for _ in range(n)] for _ in range(k + 1)])
        pt = lambda i, j: (x + math.cos(j * 2 * math.pi / n) * math.sin(i * math.pi / k) ** .8 * (1.25 - .6 * i / k) * R * g[i][j % n], y - math.cos(i * math.pi / k) * H * (1 if i in (0, k) else g[i][j % n]), z + math.sin(j * 2 * math.pi / n) * math.sin(i * math.pi / k) ** .8 * (1.25 - .6 * i / k) * R * g[i][j % n])
        for i in range(k):
            for j in range(n): U = lambda a, b: ((b / n * .9 + .05), .15 + a / k * .8); m.quad([pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)], [U(i, j), U(i + 1, j), U(i + 1, j + 1), U(i, j + 1)])
    w = np.clip((v[:448] - .80) * 1.5 + np.linspace(.62, -.42, 448)[:, None], 0, 1)[..., None]; frost = np.zeros((512, 512, 3), np.uint8); frost[64:] = np.clip(np.stack([v[:448] * 30, v[:448] * 62, v[:448] * 42], -1) * (1 - w) + np.array([214, 222, 236]) * w, 0, 255).astype(np.uint8); cold = G.material('frost', G.image(Image.fromarray(frost), 92), rough=.8)
    for v in range(3): # a clump of trees, 60 metres wide
        m = Mesh(); q = np.random.default_rng(20 + v)
        for i in range(12): a = q.uniform(0, 7); R = 27 * math.sqrt(q.uniform()); s = q.uniform(.7, 1.35); tuft(m, math.cos(a) * R, 7.5 * s, math.sin(a) * R, 5.2 * s, 7.5 * s, v * 50 + i)
        P = np.array(m.P); N = np.array(m.N); N = N * .5 + np.array([0, .5, 0]); N /= np.linalg.norm(N, axis=1, keepdims=True); P = np.append(P, [[0, 0, 0]], 0) if False else P; A.put(G, meta, f'trees{v}', P / 10, N, np.array(m.T), np.array(m.I), mat)
        m = Mesh(); q = np.random.default_rng(60 + v) # firs for the winter: three cones on top of each other, white at the tips
        for _ in range(13):
            a = q.uniform(0, 7); R = 27 * math.sqrt(q.uniform()); cx, cz = math.cos(a) * R, math.sin(a) * R; s1 = q.uniform(.75, 1.4); tw = q.uniform(0, 1)
            for y0, y1, rad in ((1.2, 8.5, 4.1), (5.2, 12.5, 3.1), (9.4, 17, 2.0)):
                for i in range(6):
                    b0, b1 = tw + i * math.pi / 3, tw + (i + 1) * math.pi / 3; r0, r1 = rad * s1 * (1 + .14 * math.sin(i * 2.6 + tw * 9)), rad * s1 * (1 + .14 * math.sin((i + 1) % 6 * 2.6 + tw * 9)); u = i / 6 * .8 + .05; m.quad([(cx + math.cos(b1) * r1, y0 * s1, cz + math.sin(b1) * r1), (cx + math.cos(b0) * r0, y0 * s1, cz + math.sin(b0) * r0), (cx, y1 * s1, cz)], [(u + .13, .97), (u, .97), (u + .065, .17)])
        P = np.array(m.P); N = np.array(m.N) * .6 + np.array([0, .4, 0]); N /= np.linalg.norm(N, axis=1, keepdims=True); A.put(G, meta, f'wtrees{v}', P / 10, N, np.array(m.T), np.array(m.I), cold)
    META['props'] = meta; print('props %.2f MB' % (G.save(os.path.join(OUT, 'props.glb')) / 1e6), {k: m['s'] for k, m in meta.items()})

# ---------- pictures ----------
def vol(shape, seed, slope=1.7, lo=1.5): # soft 3D noise
    r = np.random.default_rng(seed); f = np.fft.rfftn(r.standard_normal(shape)); k = np.sqrt(sum(np.meshgrid(*[(np.fft.fftfreq(s) if i < 2 else np.fft.rfftfreq(s)) ** 2 * 128 ** 2 for i, s in enumerate(shape)], indexing='ij'))); w = np.where(k > lo, np.maximum(k, .1) ** -slope, 0); x = np.fft.irfftn(f * w, s=shape, axes=(0, 1, 2)); return (x / x.std()).astype(np.float32)
def save(name, rgb, a=None): # colour runs on under the clear part, so no dark rim appears when the picture is shrunk
    if a is not None:
        m = a > .02; i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); rgb = rgb[i[0], i[1]]; x = np.dstack([rgb, a])
    else: x = rgb
    Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(IMG, name + '.png'), optimize=True)
def clouds():
    nx, ny, nz = 256, 128, 96 # across, up, deep
    X, Y, Z = np.meshgrid(np.linspace(-2, 2, nx), np.linspace(-.35, 1.65, ny), np.linspace(-.75, .75, nz), indexing='ij')
    for v in range(4):
        r = np.random.default_rng(40 + v); d = np.full(X.shape, 9., np.float32); flat = [.62, 1, .8, .5][v]; n = [26, 20, 30, 16][v]
        for i in range(n):
            x = r.normal(0, .62) * (1.15 if v != 1 else .75); R = r.uniform(.18, .46) * (1 - min(abs(x) / 2.1, .8)); y = r.uniform(.02, 1) ** 1.3 * flat * (1 - abs(x) / 1.9) + R * .55; z = r.normal(0, .2); d = np.minimum(d, np.sqrt((X - x) ** 2 + (Y - y) ** 2 + (Z - z) ** 2) / R * .5 + (1 - R) * .0 - .5 + 0 * y)
        big, fine = vol(X.shape, 60 + v, 1.9, 3), vol(X.shape, 80 + v, 1.5, 9); q = -d + .10 * big + .055 * fine; q *= 1.; base = sm(-.02, .12, Y + .03 * big); side = sm(1.98, 1.6, np.abs(X)) if False else 1 - sm(1.6, 1.95, np.abs(X)); top = 1 - sm(1.4, 1.62, Y); rho = np.clip(q * 5.5, 0, 1) * base * side * top * (1 - sm(.55, .74, np.abs(Z)))
        up = np.cumsum(rho[:, ::-1], 1)[:, ::-1] * (2 / ny) # towards the sky, leaning to the left and the viewer
        sh = np.zeros_like(rho); dirs = np.array([-.45, .8, .4]); acc = rho.copy()
        for s in range(1, 15): t = s * .07; sh += nd.shift(rho, (-dirs[0] * t / (4 / nx), -dirs[1] * t / (2 / ny), -dirs[2] * t / (1.5 / nz)), order=0, mode='constant') * .07
        light = np.exp(-sh * 4.2) * .78 + np.exp(-sh * 1.1) * .22; powder = 1 - np.exp(-rho * 6) * .25; amb = np.clip(.35 + .5 * Y, .3, 1) * np.exp(-up * .5); col = light[..., None] * powder[..., None] * np.array([1., .965, .91]) * 1.02 + (amb * .62 + .16)[..., None] * np.array([.66, .75, .92])
        T = np.ones((nx, ny)); out = np.zeros((nx, ny, 3))
        for k in range(nz - 1, -1, -1): a = 1 - np.exp(-rho[..., k] * 15 / nz * 2.2); out += (T * a)[..., None] * col[:, :, k]; T *= 1 - a
        al = 1 - T; rgb = out / np.maximum(al, 1e-3)[..., None]; rgb = rgb / (1 + np.maximum(rgb - .9, 0) * .6); big2 = lambda a: nd.zoom(np.swapaxes(a, 0, 1)[::-1], (4, 4) + (1,) * (a.ndim - 2), order=3); al = np.clip(big2(al), 0, 1); al = np.where(al < .012, 0, al); rgb = big2(rgb)
        save(f'cloud{v}', rgb, al)
def fire():
    """A fireball in 16 pictures: it swells, rolls, cools and turns into smoke."""
    n = 96; g = np.linspace(-1, 1, n); X, Y, Z = np.meshgrid(g, g, g, indexing='ij'); R = np.sqrt(X * X + Y * Y + Z * Z) + 1e-6; a, b, c = vol((n,) * 3, 1, 1.9, 3), vol((n,) * 3, 2, 1.45, 7), vol((n,) * 3, 3, 1.9, 2.5); sheet, alpha = np.zeros((1024, 1024, 3)), np.zeros((1024, 1024)); puff = np.zeros((1024, 1024)); puffc = np.zeros((1024, 1024, 3))
    for f in range(16):
        t = f / 15; rad = .30 + .46 * (1 - (1 - t) ** 2.6); s = 1 / (.62 + .38 * t); ix = [(q * s * .8 * (n / 2) + n / 2 + o) for q, o in ((X, 0), (Y, -t * 10), (Z, 3))]; A1, B1 = (nd.map_coordinates(v, ix, order=1, mode='grid-wrap') for v in (a, b)); q = (rad - R) / rad + (.17 + .10 * t) * A1 + .10 * B1; rho = np.clip(q * 4.5, 0, 1) * (1 - sm(.86, .99, R)) * (1 - .25 * t)
        heat = np.clip(1.25 - 1.15 * t + .30 * A1 + .22 * B1 - .55 * (R / rad) * t, 0, 1.4); E = np.stack([sm(.18, .55, heat) * 2.3, sm(.40, 1.15, heat) * 1.05, sm(.80, 1.45, heat) * .6], -1)
        sh = np.zeros_like(rho)
        for k in range(1, 9): sh += nd.shift(rho, (k * 3.2, -k * 4.2, -k * 2), order=0) * .09
        smoke = (np.exp(-sh * 3.4) * .50 + .07)[..., None] * np.array([1, .95, .9]); col = smoke * .62 * (1 - .5 * np.clip(heat, 0, 1)[..., None]) + E * (1 - .5 * t); T = np.ones((n, n)); out = np.zeros((n, n, 3))
        for k in range(n - 1, -1, -1): al = 1 - np.exp(-rho[..., k] * 20 / n * 2); out += (T * al)[..., None] * col[:, :, k]; T *= 1 - al
        al = (1 - T) * (1 - sm(.72, 1, t) * .55); rgb = out / np.maximum(1 - T, 1e-3)[..., None]; rgb = 1 - np.exp(-rgb * 1.25); up = lambda v: nd.zoom(np.swapaxes(v, 0, 1)[::-1], (256 / n, 256 / n) + (1,) * (v.ndim - 2), order=3)[:256, :256]; y, x = f // 4 * 256, f % 4 * 256; u = np.clip(up(al), 0, 1); u[:3] = u[-3:] = 0; u[:, :3] = u[:, -3:] = 0; sheet[y:y + 256, x:x + 256] = up(rgb); alpha[y:y + 256, x:x + 256] = np.where(u < .012, 0, u)
        # the same shape as plain smoke, white so the game can tint it
        q = (.34 + .42 * t ** .6 - R) + .11 * nd.map_coordinates(c, ix, order=1, mode='grid-wrap') + .07 * B1; rho = np.clip(q * 4, 0, 1) * (1 - sm(.84, .98, R)); sh = np.zeros_like(rho)
        for k in range(1, 9): sh += nd.shift(rho, (k * 3.2, -k * 4.2, -k * 2), order=0) * .09
        L = np.exp(-sh * 2.4) * .72 + .30; T = np.ones((n, n)); o = np.zeros((n, n))
        for k in range(n - 1, -1, -1): al = 1 - np.exp(-rho[..., k] * 9 / n * 2); o += T * al * L[..., k]; T *= 1 - al
        al = (1 - T) * (1 - .45 * t); u = np.clip(up(al), 0, 1); u[:3] = u[-3:] = 0; u[:, :3] = u[:, -3:] = 0; puff[y:y + 256, x:x + 256] = np.where(u < .012, 0, u); puffc[y:y + 256, x:x + 256] = up(o / np.maximum(1 - T, 1e-3))[..., None]
    save('fire', sheet, alpha); save('smoke', puffc, puff)
def flat():
    n = 256; u, v = np.meshgrid(np.linspace(0, 1, 512), np.linspace(-1, 1, 128)); nz = np.asarray(vol((128, 512, 8), 9, 1.5, 4))[..., 0] # exhaust: the nozzle is on the left
    w = (.34 + .5 * u ** .7) * (1 - .75 * u ** 3); q = np.clip(1 - (np.abs(v + .09 * nz * u) / w), 0, 1); al = np.clip(q * 2.2 * (1 - u) ** .75 + .16 * nz * u * q, 0, 1) * sm(0, .02, u) * (1 - sm(.9, 1, u)); hot = np.clip(q * 1.5 - u * .9, 0, 1); rgb = np.stack([np.ones_like(u), .36 + .62 * hot, .06 + .86 * hot ** 2], -1); save('flame', rgb, al)
    g = np.hypot(*np.meshgrid(np.linspace(-1, 1, 128), np.linspace(-1, 1, 128))); save('glow', np.ones((128, 128, 3)), np.clip(1 - g, 0, 1) ** 2.2)
    k = 512; import ground as gr; a = gr.noise(k, 3, 60, 4, 1.5); b = gr.noise(k, 8, 120, 5, 1.2); gy, gx = np.gradient(np.pad(a + .5 * b, 2, mode='wrap')); gy, gx = gy[2:-2, 2:-2], gx[2:-2, 2:-2]; s = np.clip(.5 + (gx * -.8 + gy * .5) * 1.1, 0, 1); save('water', np.stack([.10 + s * .36, .34 + s * .36, .44 + s * .34], -1), np.clip(np.abs(s - .5) * 1.5 + .12, 0, .8))
    # a clear blue sky: deep overhead, pale at the horizon. All four sides are the same picture
    z, h1, h2 = np.array([24, 74, 168]) / 255, np.array([70, 140, 226]) / 255, np.array([196, 226, 240]) / 255
    def sky(e): e = np.clip(e, 0, 1)[..., None]; t = np.clip(e / .42, 0, 1) ** .62; u = np.clip((e - .3) / .7, 0, 1) ** .9; return (h2 * (1 - t) + h1 * t) * (1 - u) + z * u
    x, y = np.meshgrid(np.linspace(-1, 1, n), np.linspace(1, -1, n)); save('sky_side', sky(y / np.sqrt(x * x + y * y + 1))); save('sky_up', sky(1 / np.sqrt(x * x + y * y + 1))); save('sky_down', np.ones((64, 64, 3)) * np.array([150, 186, 200]) / 255)
if __name__ == '__main__':
    os.makedirs(IMG, exist_ok=True); MF = os.path.join(ROOT, 'roblox/src/shared/Meta.json'); META = json.load(open(MF)); city(META); props(META); json.dump(META, open(MF, 'w'), separators=(',', ':')); clouds(); fire(); flat(); print('pictures', sorted((f, os.path.getsize(os.path.join(IMG, f)) // 1000) for f in os.listdir(IMG)))
