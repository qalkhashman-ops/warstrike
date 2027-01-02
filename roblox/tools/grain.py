#!/usr/bin/env python3
"""The fine layer on top of the land: cracks in the rock, single tree crowns, tussocks, ripples in the snow. The land is painted at 9 metres a pixel, which is
blurred from close up; this repeats a picture of 0.9 metres a pixel over the same hills, only near the camera.

    python3 roblox/tools/grain.py            writes roblox/out/grain_*.glb and its sizes into Meta.json (needs assets.py and ground.py; quick, so it runs on every publish)
    python3 roblox/tools/grain.py pictures   draws roblox/pics/grain_*.png again"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A
SIZE, HALF, N, M, T, U, WIDE = A.SIZE, A.HALF, A.N, 1024, 16, A.UNIT, 2.5
REPEAT = 900 / WIDE # metres of the file's map after which the picture starts again
MEAN = .17 # how much every picture darkens on average. All the same, so that no border shows, and View.lua darkens the land further away by as much
def pictures():
    from ground import noise, crowns; n = 1024; out = os.path.join(A.ROOT, 'roblox/pics'); sm = A.smooth
    def save(name, v, lo=0., hi=.8, ink=(20, 18, 16)): # v: how dark. Shifted until the average is right
        v = v - (nd.gaussian_filter(v, 34, mode='wrap') - v.mean()) * .85; v = np.clip(v, 0, None) # nothing large, or the eye sees it repeat from high up
        for _ in range(40): v = v * (MEAN / np.clip(v, lo, hi).mean()) ** .7
        a = np.clip(v, lo, hi); im = np.zeros((n, n, 4), np.uint8); im[..., :3] = ink; im[..., 3] = (a * 255 + .5).astype(np.uint8); Image.fromarray(im).save(os.path.join(out, f'grain_{name}.png'), optimize=True); print(name, 'mean %.3f' % a.mean(), 'contrast %.3f' % a.std())
    def relief(f, k): # the web game's surface maps: red and green are the slope, blue is how open a spot lies. k: how often it repeats
        q = np.asarray(Image.open(os.path.join(A.ROOT, 'world', f)).convert('RGB').resize((n // k, n // k), Image.LANCZOS)).astype(float) / 255; q = np.tile(q, (k, k, 1)); return (q[..., 0] - q[..., 0].mean()) * .8 - (q[..., 1] - q[..., 1].mean()) * .6, q[..., 2] - q[..., 2].mean() # lit from the side the painted trees are lit from
    turn = lambda q: np.roll(q.T[::-1], 137, 1); f = noise(n, 90, 500, 14, .4); wide = noise(n, 2, 12, 15, 1.); ra, ca = relief('rock.jpg', 1); rb, cb = relief('rock.jpg', 2)
    save('rock', .17 - ra * 1.05 - turn(rb) * .55 - ca * .35 + f * .018)
    t, on = crowns(n, 10, 21, .97); t2, on2 = crowns(n, 17, 22, .32); crown = np.where(on2 > 0, t2, np.where(on > 0, t, .1)); save('wood', (1.05 - crown) * .5 + np.clip(f, -1, 2) * .03 + np.clip(wide, 0, 2) * .03)
    ga, _ = relief('grass.jpg', 2); patch = noise(n, 5, 70, 25, 1.25); shrub = sm(1.05, 1.5, patch + noise(n, 30, 260, 24, .7) * .55); lit = np.roll(shrub, (4, -5), (0, 1)); save('field', .11 - ga * .55 + shrub * (.34 - f * .07) + np.clip(np.roll(shrub, (-3, 4), (0, 1)) - shrub, 0, 1) * .30 - np.clip(lit - shrub, 0, 1) * .05 + sm(.2, 1.6, patch) * .05)
    soft = nd.gaussian_filter(ra, 5, mode='wrap'); fine = nd.gaussian_filter(turn(rb), 1.6, mode='wrap'); out_ = sm(1.5, 2.1, noise(n, 6, 60, 33, 1.1) + noise(n, 40, 300, 34, .8) * .5); save('snow', .17 - soft * .62 - fine * .26 + out_ * (.34 + f * .12), ink=(38, 46, 62))
def main():
    H = A.heights().astype(float); g = np.linspace(0, N - 1, M + 1); i = np.minimum(g.astype(int), N - 2); f = g - i # the same grid as in ground.py
    E = H[np.ix_(i, i)] * np.outer(1 - f, 1 - f) + H[np.ix_(i, i + 1)] * np.outer(1 - f, f) + H[np.ix_(i + 1, i)] * np.outer(f, 1 - f) + H[np.ix_(i + 1, i + 1)] * np.outer(f, f); E = np.maximum(E, -60)
    step = SIZE / M; gz, gx = np.gradient(E, step); NR = np.stack([-gx, np.ones_like(E), -gz], -1); NR /= np.linalg.norm(NR, axis=-1, keepdims=True); n = M // T; slope = np.hypot(gx, gz); mid = lambda q: (q[:-1, :-1] + q[1:, :-1] + q[:-1, 1:] + q[1:, 1:]) / 4
    D = json.load(open(os.path.join(A.ROOT, 'roblox/src/shared/World.json'))); woods = (np.frombuffer(D['woods'].encode(), np.uint8).reshape(256, 256) - 48) / 9.; woods = np.kron(woods, np.ones((M // 256, M // 256)))
    S, L = mid(slope), np.maximum.reduce([E[:-1, :-1], E[1:, :-1], E[:-1, 1:], E[1:, 1:]]); kind = np.where(L < .5, -1, np.where(S > .5, 0, np.where(woods > .45, 1, 2))); q = np.arange(n + 1); m = n + 1
    town = np.zeros((M, M), bool); B = np.array([[float(v) for v in r.split(',')[4:6]] for r in D['buildings'].split(';')]); at = ((B + HALF) / step).astype(int).clip(0, M - 1); town[at[:, 1], at[:, 0]] = True; town = nd.binary_closing(np.pad(nd.binary_dilation(town), 4), iterations=2)[4:-4, 4:-4] # no bushes in the streets
    cx, cz = np.meshgrid(-HALF + (np.arange(M) + .5) * step, -HALF + (np.arange(M) + .5) * step)
    for s in json.load(open(os.path.join(A.ROOT, 'world/world.json')))['sites']:
        if s['type'] == 'base': c, d = np.cos(s['ang']), np.sin(s['ang']); dx, dz = cx - s['x'], cz - s['z']; u, v = dx * c + dz * d, -dx * d + dz * c; town |= (u > -2000) & (u < 1260) & (v > -380) & (v < 580) # nor on the runway
    kind[town] = -1
    for o in os.listdir(A.OUT):
        if o.startswith('grain_'): os.remove(os.path.join(A.OUT, o))
    meta, G, no, total = {}, None, 0, 0
    def close(): key = f'grain_{chr(97 + no)}'; G.save(os.path.join(A.OUT, key + '.glb')); print(key, '%.1f MB' % (os.path.getsize(os.path.join(A.OUT, key + '.glb')) / 1e6), len(meta[key]), 'pieces')
    for y in range(T):
        for x in range(T):
            K = kind[y * n:(y + 1) * n, x * n:(x + 1) * n]
            if (K < 0).all(): continue
            if G and len(G.b) > 8.2e6: close(); no += 1; G = None
            if not G: G = A.Glb(); G.reach = HALF / U; mat = G.material('grain', factor=(.5, .5, .5, 1))
            sl = np.s_[y * n:(y + 1) * n + 1, x * n:(x + 1) * n + 1]; wx, wz = np.meshgrid(-HALF + (x * n + q) * step, -HALF + (y * n + q) * step); nr = NR[sl]; P = np.stack([wx, E[sl], wz], -1) + nr * .55; uv = np.stack([wx, wz], -1) / REPEAT; uv -= np.floor(uv.min((0, 1)))
            for c, name in enumerate(('rock', 'wood', 'open')):
                jj, kk = np.where(K == c)
                if len(jj) < 12: continue
                a = jj * m + kk; tri = np.stack([a, a + m, a + 1, a + 1, a + m, a + m + 1], 1).reshape(-1); A.put(G, meta.setdefault(f'grain_{chr(97 + no)}', {}), f'g{x:02}{y:02}_{name}', (P / U).reshape(-1, 3), nr.reshape(-1, 3), uv.reshape(-1, 2), tri, mat); total += 1
    close(); MF = os.path.join(A.ROOT, 'roblox/src/shared/Meta.json'); META = json.load(open(MF)); META['grain'] = meta; json.dump(META, open(MF, 'w'), separators=(',', ':')); print(total, 'pieces')
if __name__ == '__main__': pictures() if sys.argv[1:] == ['pictures'] else main()
