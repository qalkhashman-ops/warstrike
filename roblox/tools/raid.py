#!/usr/bin/env python3
"""Models the big ballistic missile and its warhead for the raid missions. Writes roblox/out/raid.glb and adds its sizes to Meta.json.

    python3 roblox/tools/raid.py          (needs numpy, scipy and Pillow; quick, so it runs on every publish)"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A
from art import Mesh
OUT, ROOT = A.OUT, A.ROOT
def skin(): # left to right: once around the body. Top to bottom: nose to tail
    r = np.random.default_rng(17); W, H = 1024, 1024; im = Image.new('RGB', (W, H), (74, 82, 60)); d = ImageDraw.Draw(im); y = lambda z: int((z + .5) * 900)
    d.rectangle((0, 0, W, y(-.335)), fill=(34, 35, 36)); d.rectangle((0, y(-.335), W, y(-.325)), fill=(190, 186, 172))
    for a, b, c in ((-.305, -.298, (196, 192, 178)), (-.05, -.030, (196, 192, 178)), (.145, .165, (196, 192, 178)), (.40, .415, (140, 44, 34))): d.rectangle((0, y(a), W, y(b)), fill=c)
    for i in range(8): # black and white roll pattern
        for j in range(2): d.rectangle((i * 128, y(-.29) + j * 34, i * 128 + 127, y(-.29) + j * 34 + 33), fill=(26, 27, 28) if (i + j) % 2 else (204, 200, 188))
    for z in (-.19, -.12, .03, .09, .23, .30, .35): d.line((0, y(z), W, y(z)), fill=(48, 54, 40), width=3); [d.ellipse((x, y(z) - 9, x + 3, y(z) - 6), fill=(44, 48, 38)) for x in range(8, W, 22)]
    for x in (128, 384, 640, 896): d.line((x, y(-.19), x, y(.35)), fill=(52, 58, 44), width=2)
    d.rectangle((0, 905, 340, H), fill=(40, 42, 42)); d.rectangle((341, 905, 680, H), fill=(92, 84, 76)); d.rectangle((681, 905, W, H), fill=(18, 18, 19)) # fins, nozzle, inside of the nozzle
    a = np.asarray(im).astype(np.float32); n = np.asarray(Image.fromarray((r.random((64, 64)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32) / 255; f = r.random((H, W)); v = np.asarray(Image.fromarray((r.random((6, 220)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC)).astype(np.float32) / 255 # blotches, grain, streaks
    a *= (.80 + .28 * n + .07 * f + .16 * v)[..., None]; s = np.clip((np.arange(H) / 900 - .84) * 6, 0, .6)[:, None, None] * (np.arange(H) < 900)[:, None, None]; return Image.fromarray(np.clip(a * (1 - s) + np.array([26, 24, 22]) * s, 0, 255).astype(np.uint8)) # soot near the engine
def body(m, prof, n, v): # prof: (z, radius) from nose to tail
    for (a, ra), (b, rb) in zip(prof, prof[1:]):
        for i in range(n): s, t = i * 2 * math.pi / n, (i + 1) * 2 * math.pi / n; p = lambda q, r, z: (math.cos(q) * r, math.sin(q) * r, z); m.quad([p(s, rb, b), p(t, rb, b), p(t, ra, a), p(s, ra, a)], [(i / n, v(b)), ((i + 1) / n, v(b)), ((i + 1) / n, v(a)), (i / n, v(a))])
def smooth(m, P): # round bodies get soft shading: point the normals away from the long axis
    N = np.array(m.N); rad = np.hypot(P[:, 0], P[:, 1]); q = np.stack([P[:, 0], P[:, 1], np.zeros(len(P))], 1) / np.maximum(rad, 1e-6)[:, None]; out = (N[:, :2] * q[:, :2]).sum(1) > .3; z = N[:, 2:3] * np.array([[0, 0, 1.]]); M = q * np.sqrt(np.clip(1 - N[:, 2:3] ** 2, 0, 1)) + z; N[out] = M[out]; return N
def put(G, meta, name, m, mat): P = np.array(m.P, float); A.put(G, meta, name, P, smooth(m, P), np.array(m.T, float), np.array(m.I), mat)
def main():
    G = A.Glb(); G.reach = 2; mat = G.material('raid', G.image(skin(), 92), rough=.55, metal=.25); meta = {}; tv = lambda z: (z + .5) * 900 / 1024; flat = lambda u, w=.93: [(u, w)] * 4
    m = Mesh(); R = .046; body(m, [(-.5, .0015), (-.485, .009), (-.45, .0185), (-.40, .0275), (-.335, .0335), (-.305, R), (-.19, R), (.03, R), (.23, R), (.40, R), (.445, R * 1.12)], 24, tv) # one long
    body(m, [(.445, R * 1.12), (.446, .024), (.452, .020), (.47, .027), (.50, .036)], 20, lambda z: .94); k = Mesh(); body(k, [(.50, .034), (.47, .024), (.455, .012), (.454, .0005)], 20, lambda z: .94) # engine bell, and its inside
    m.T = [(u, w) if w != .94 else (.50, .94) for u, w in m.T]; o = len(m.P); m.P += k.P; m.N += k.N; m.T += [(.83, .94)] * len(k.P); m.I += [i + o for i in k.I]
    for i in range(4): # big clipped fins and two cable ducts
        a = math.pi / 4 + i * math.pi / 2; u = np.array([math.cos(a), math.sin(a), 0]); w = np.array([-math.sin(a), math.cos(a), 0]) * .0028; z = np.array([0, 0, 1.]); q = [u * R + z * .325, u * R + z * .44, u * .128 + z * .448, u * .128 + z * .395]
        m.quad([p + w for p in q], flat(.1)); m.quad([p - w for p in q][::-1], flat(.1)); m.quad([q[3] - w, q[3] + w, q[2] + w, q[2] - w], flat(.1)); m.quad([q[0] - w, q[0] + w, q[3] + w, q[3] - w], flat(.1))
    for a in (0, math.pi):
        u = np.array([math.cos(a), math.sin(a), 0]); w = np.array([-math.sin(a), math.cos(a), 0]) * .008; z = np.array([0, 0, 1.]); h = u * (R + .007); b = u * (R - .003); m.quad([h - w - z * .18, h + w - z * .18, h + w + z * .36, h - w + z * .36][::-1], flat(.1)); m.quad([b - w - z * .18, h - w - z * .18, h - w + z * .36, b - w + z * .36], flat(.1)); m.quad([b + w - z * .18, h + w - z * .18, h + w + z * .36, b + w + z * .36][::-1], flat(.1))
    put(G, meta, 'icbm', m, mat)
    m = Mesh(); body(m, [(-.5, .004), (-.47, .028), (-.30, .085), (.0, .155), (.34, .215), (.40, .22), (.5, .205), (.5001, .001)], 22, lambda z: .02 + (z + .5) * .13); put(G, meta, 'warhead', m, mat)
    MF = os.path.join(ROOT, 'roblox/src/shared/Meta.json'); META = json.load(open(MF)); META['raid'] = meta; json.dump(META, open(MF, 'w'), separators=(',', ':')); print('raid %.2f MB' % (G.save(os.path.join(OUT, 'raid.glb')) / 1e6), {k: v['s'] for k, v in meta.items()})
if __name__ == '__main__': main()
