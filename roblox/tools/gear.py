#!/usr/bin/env python3
"""The landing gear of every jet: struts, braces, hoses, wheels, bays and doors. Step 1 (gearmaker/make.py, needs a browser) took the shapes from the web game's own generator.
This step packs them for Roblox: roblox/out/gear_<jet>.glb, and sizes and hinges in Meta.json. Quick, so it runs on every publish.

    python3 roblox/tools/gear.py          (needs numpy and Pillow)"""
import base64, gzip, io, json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A
W, CELL, PAL, VW = 1024, 64, 256, 341 # the picture: one column for each kind of paint and metal, dark at the top, and below it the three open bays seen from underneath
def pictures(pal, legs):
    c, m = np.zeros((W, W, 3)), np.zeros((W, W, 3)); m[...] = (1, .8, 0); k = ((np.arange(PAL) + .5) / PAL * 1.2)[:, None, None]
    for i, p in enumerate(pal): x = slice(i * CELL, (i + 1) * CELL); c[:PAL, x] = np.array(p[:3]) * k; m[:PAL, x] = (1, p[3], p[4])
    for i, l in enumerate(legs):
        if l.get('bay'): im = Image.open(io.BytesIO(base64.b64decode(l['view']['png'].split(',')[1]))).convert('RGB').resize((VW, W - PAL - 8), Image.BICUBIC); c[PAL + 8:, i * VW:(i + 1) * VW] = A.lin(np.asarray(im) / 255.) * 2.3
    im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); return im(A.srgb(np.clip(c, 0, 1))), im(m)
def noise(P, f): # smooth, -1 to 1
    P = P * f; r = np.random.default_rng(5); o = 0
    for _ in range(4): d = r.normal(size=3); o = o + np.sin(P @ d * 2.1 + r.uniform(0, 6)) * np.sin(P[:, [1, 2, 0]] @ d * 1.3 + r.uniform(0, 6))
    return np.clip(o * .6, -1, 1)
def worn(g, r=0): # oil and dust on the legs; brake dust in the wheels, darkest deep inside the rim
    P = np.array(g['P'], float).reshape(-1, 3); K = np.array(g['K'], float).reshape(-1, 2); n = noise(P, 9); k = .86 + .12 * n
    if r: q = np.hypot(P[:, 1], P[:, 2]) / r; rim = q < .60; w = np.abs(P[:, 0]).max(); x = np.abs(P[:, 0]) / w; k = np.where(rim, (.50 + .42 * np.clip((x - .25) / .6, 0, 1)) * (.93 + .10 * n), 1)
    K[:, 1] *= k; return {**g, 'K': K.reshape(-1).tolist()}
def arr(g):
    P, N = np.array(g['P'], float).reshape(-1, 3), np.array(g['N'], float).reshape(-1, 3); I = np.array(g['I']); K = g.get('K') and np.array(g['K'], float).reshape(-1, 2)
    T = np.stack([(K[:, 0] + .5) * CELL / W, np.clip(K[:, 1] / 1.2, .01, .99) * PAL / W], 1) if g.get('K') else np.array(g['T'], float).reshape(-1, 2); return P, N, T, I
def main():
    src = json.load(gzip.open(os.path.join(A.ROOT, 'roblox/models/gear.json.gz'), 'rt')); pal = src.pop('palette'); mp = os.path.join(A.ROOT, 'roblox/src/shared/Meta.json'); META = json.load(open(mp)); META['gear'] = {}
    for id, o in src.items():
        G = A.Glb(); G.reach = 4; c, m = pictures(pal, o['legs']); mat = G.material('gear', G.image(c, 94), G.image(m, 90)); skin = G.material('skin', factor=(.4, .42, .44, 1), rough=.5); meta = {}; legs = []; tris = 0
        def add(name, g, mt=mat, dy=0): nonlocal tris; P, N, T, I = arr(g); P[:, 1] += dy; A.put(G, meta, name, P, N, T, I, mt); tris += len(I) // 3
        for i, l in enumerate(o['legs']):
            n = str(i + 1); add('leg' + n, worn(l['leg'])); legs.append(dict(p=A.r5([l['x'], l['y'], l['z']]), r=l['r'], len=l['len'], side=l['side'], aft=l['aft'] or None, at=l['at'], wheel='wheel1' if i == 0 else 'wheel2', lamp=l['lamp'] and [l['lamp'][q] for q in ('x', 'y', 'z', 'r')], doors=[]))
            if i < 2: add('wheel' + n, worn(l['wheel'], l['r']))
            if l['bay']:
                P, N, T, I = arr(l['bay']); u = 1 - T[:, 0] if l['view']['flip'] else T[:, 0]; T = np.stack([(i * VW + 3 + u * (VW - 6)) / W, (PAL + 11 + T[:, 1] * (W - PAL - 14)) / W], 1); I = I.reshape(-1, 3)
                if np.cross(P[I[0, 1]] - P[I[0, 0]], P[I[0, 2]] - P[I[0, 0]])[1] > 0: I = I[:, ::-1]
                A.put(G, meta, 'bay' + n, P, N, T, I.reshape(-1), mat); tris += len(I)
            for j, d in enumerate(l['doors']):
                q = d['skin']; P, N, T, I = arr(q); I = I.reshape(-1, 3); f = (np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]) * N[I[:, 0]]).sum(1) < 0; I[f] = I[f][:, ::-1]; P[:, 1] -= .016; A.put(G, meta, f'skin{n}{j + 1}', P, N, T, I.reshape(-1), skin); add(f'in{n}{j + 1}', d['inside'], dy=-.016); tris += len(I)
                legs[-1]['doors'].append([round(d['x'], 5), round(d['y'], 5), round(d['turn'], 5)])
        size = G.save(os.path.join(A.OUT, f'gear_{id}.glb')); META['gear'][id] = dict(foot=round(o['foot'], 5), parts=meta, legs=legs); print(f'gear {id:6} {tris:6} triangles {len(meta):3} parts {size / 1e6:.1f} MB')
    json.dump(META, open(mp, 'w'), separators=(',', ':'))
if __name__ == '__main__': main()
