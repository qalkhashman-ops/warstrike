#!/usr/bin/env python3
"""The daylight skies of the Roblox version, computed from how light really scatters in air (Rayleigh, aerosols, ozone, light that bounced more than once), with high ice clouds.
Six different sides per sky, so the glow stands where Roblox puts the sun. Writes roblox/out/img/dome_<sky>_<face>.png, and out/skies.json: the colours of the horizon and where the sun was, for the table in LightingController.lua.

    python3 roblox/tools/skies.py          (needs numpy, scipy and Pillow; about a minute, so it runs on every publish)

Which way the faces look (devforum 939151 and 2849003 agree): Ft -Z, Bk +Z, Lf +X, Rt -X. The top edge of Up points to +X and its right edge to -Z; of Dn to -X and -Z."""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A
IMG = os.path.join(A.OUT, 'img'); N = 1024; sm = A.smooth
RG, RT = 6360., 6460.; BR = np.array([5.802, 13.558, 33.1]) * 1e-3; BM, BMA = 3.996e-3, 4.44e-3; BO = np.array([.650, 1.881, .085]) * 1e-3 # per km
LATITUDE = 35.
def sun_at(clock, lat=LATITUDE): # the engine's own rule: the clock turns the sun about Z, latitude less the tilt of the earth leans it
    a = 2 * np.pi * clock / 24; s = np.array([np.sin(a), -np.cos(a), 0]); t = np.radians(23.5 - lat); return s * np.cos(t) + np.array([0, 0, -1.]) * np.sin(t)
def air(h, dirt): r, m, o = np.exp(-h / 8.), np.exp(-h / 1.7) * dirt, np.maximum(0, 1 - np.abs(h - 25) / 15); return r, m, o
def extinct(h, dirt): r, m, o = air(h, dirt); return r[..., None] * BR + (m * BMA)[..., None] + o[..., None] * BO
def exit_(r, mu): return -r * mu + np.sqrt(np.maximum(r * r * (mu * mu - 1) + RT * RT, 0))
def lit_(r, mu): return np.where((mu < 0) & (r * r * (mu * mu - 1) + RG * RG >= 0), 0., 1.)
class Air:
    """Tables after Hillaire 2020: how much sunlight arrives at a height, and how much light comes from all sides after many bounces."""
    def __init__(s, dirt):
        s.dirt = dirt; h = np.linspace(0, 100, 96) ** 1. ; s.h = (np.linspace(0, 1, 96) ** 2) * 100; s.mu = np.linspace(-.35, 1, 256); H, M = np.meshgrid(s.h, s.mu, indexing='ij'); r = RG + H; L = exit_(r, M); od = np.zeros(H.shape + (3,)); n = 60
        for i in range(n): t = (i + .5) / n * L; q = np.sqrt(r * r + t * t + 2 * r * t * M) - RG; od += extinct(np.maximum(q, 0), dirt) * (L / n)[..., None]
        s.T = np.exp(-od) * lit_(r, M)[..., None] * sm(-.02, .02, M + np.sqrt(np.maximum(1 - (RG / r) ** 2, 0)))[..., None]
        k = np.arange(64) + .5; ct = 1 - 2 * k / 64; ph = np.pi * (1 + 5 ** .5) * k; D = np.stack([np.sqrt(1 - ct * ct) * np.cos(ph), ct, np.sqrt(1 - ct * ct) * np.sin(ph)], -1); hs, ms = (np.linspace(0, 1, 20) ** 2) * 99 + .01, np.linspace(-.25, 1, 32); s.ms = (hs, ms); H, M = np.meshgrid(hs, ms, indexing='ij'); L2, F = np.zeros(H.shape + (3,)), np.zeros(H.shape + (3,)); S = np.stack([np.sqrt(1 - M * M), M], -1)
        for d in D:
            r = RG + H; mu = d[1]; down = (mu < 0) & (r * r * (mu * mu - 1) + RG * RG >= 0); L = np.where(down, -r * mu - np.sqrt(np.maximum(r * r * (mu * mu - 1) + RG * RG, 0)), exit_(r, mu)); tr = np.ones(H.shape + (3,)); m = 24
            for i in range(m):
                t = (i + .5) / m * L; px, py = t * np.hypot(d[0], d[2]), r + t * mu; q = np.sqrt(px * px + py * py); g = np.maximum(q - RG, 0); mus = (S[..., 1] * py + S[..., 0] * d[0] * t) / q; a, b, _ = air(g, dirt); sc = a[..., None] * BR + (b * BM)[..., None]; e = extinct(g, dirt); st = np.exp(-e * (L / m)[..., None]); w = tr * (1 - st) / np.maximum(e, 1e-9) * sc; L2 += w * s.sun(g, mus) / (4 * np.pi) / 64; F += w / 64; tr = tr * st
            mus = M; L2 += np.where(down, 1., 0.)[..., None] * tr * s.sun(np.zeros_like(H), mus) * np.maximum(mus, 0)[..., None] * .25 / np.pi / 64
        s.M = L2 / (1 - np.minimum(F, .96))
    def look(s, tab, hs, ms, h, mu): i = np.interp(h, hs, np.arange(len(hs))); j = np.interp(mu, ms, np.arange(len(ms))); return np.stack([nd.map_coordinates(tab[..., c], [i, j], order=1) for c in range(3)], -1)
    def sun(s, h, mu): return s.look(s.T, s.h, s.mu, h, mu)
    def view(s, D, S, n=40, eye=.6, ground=False): # light from direction D, sun at S, seen from `eye` km
        r0 = RG + eye; mu = D[..., 1]; L = exit_(r0, mu); hit = (mu < 0) & (r0 * r0 * (mu * mu - 1) + RG * RG >= 0); L = np.where(hit, -r0 * mu - np.sqrt(np.maximum(r0 * r0 * (mu * mu - 1) + RG * RG, 0)), L); c = (D * S).sum(-1); pr = 3 / (16 * np.pi) * (1 + c * c); g = .78; pm = 3 / (8 * np.pi) * (1 - g * g) * (1 + c * c) / ((2 + g * g) * (1 + g * g - 2 * g * c) ** 1.5); pm = np.minimum(pm, 2.2); out, tr = np.zeros(D.shape), np.ones(D.shape); u0 = 0
        for i in range(n):
            u1 = ((i + 1) / n) ** 2; t, dt = (u0 + u1) / 2 * L, (u1 - u0) * L; u0 = u1; P = D * t[..., None] + np.array([0, r0, 0]); q = np.linalg.norm(P, axis=-1); h = np.maximum(q - RG, 0); mus = (P * S).sum(-1) / q; a, b, _ = air(h, s.dirt); sr, sb = a[..., None] * BR, (b * BM)[..., None]; e = extinct(h, s.dirt); st = np.exp(-e * dt[..., None]); J = s.sun(h, mus) * (sr * pr[..., None] + sb * pm[..., None]) + s.look(s.M, *s.ms, h, mus) * (sr + sb); out += tr * J * (1 - st) / np.maximum(e, 1e-9); tr = tr * st
        return out
# ---------- ice clouds ----------
def noise(seed, n, lo, hi, slope): r = np.random.default_rng(seed); f = np.fft.rfft2(r.standard_normal((n, n)).astype(np.float32)); k = np.hypot(np.fft.fftfreq(n)[:, None] * n, np.fft.rfftfreq(n)[None] * n); x = np.fft.irfft2(f * np.where((k >= lo) & (k <= hi), np.maximum(k, 1) ** -slope, 0), s=(n, n)).astype(np.float32); return x / x.std()
def combed(src, a, reach): # smears a picture along a slowly turning wind: the fibres of cirrus
    n = len(src); vx, vy = np.cos(a).astype(np.float32), np.sin(a).astype(np.float32); y, x = np.mgrid[0:n, 0:n].astype(np.float32); out = src
    for step in reach:
        o = np.zeros_like(out); w = 0
        for i in range(-3, 4): k = np.exp(-(i / 2.2) ** 2); o += out[np.rint(y + vy * i * step).astype(np.int32) % n, np.rint(x + vx * i * step).astype(np.int32) % n] * k; w += k
        out = o / w
    return out / out.std()
def cirrus(n=4096): # one tile is 120 km wide
    wind = noise(11, n, 1, 4, 1.7) * .42 + noise(13, n, 4, 24, 1.9) * .10; hair = combed(noise(17, n, 60, 1900, .75), wind, (1, 3, 9, 26)); lock = combed(noise(19, n, 10, 500, 1.15), wind + .12, (2, 6, 18, 50)); curl = noise(23, n, 12, 1200, 1.45); patch = noise(29, n, 1, 7, 1.1); veil = noise(31, n, 3, 60, 1.8)
    m = sm(-.1, 1.9, patch + veil * .35); f = m * np.clip(.10 + sm(-.5, 2.6, lock + curl * .45 + patch * .35) * (.80 + .22 * hair) + .07 * curl, 0, None) + .05 * sm(-1, 2, veil); f = nd.gaussian_filter(f, .8, mode='wrap').astype(np.float32); pile = [f]
    for s in (3, 9, 27): pile.append(nd.gaussian_filter(f, s, mode='wrap').astype(np.float32))
    return pile
def tile(pile, u, v, lod): # the further away, the softer
    n = pile[0].shape[0]; c = [np.mod(v, 1) * n, np.mod(u, 1) * n]; o = 0; l = np.clip(lod, 0, 2.999)
    for i, p in enumerate(pile): w = np.clip(1 - np.abs(l - i), 0, 1); o = o + w * nd.map_coordinates(p, c, order=1, mode='grid-wrap')
    return o
# ---------- six sides ----------
def faces(n):
    a = (np.arange(n) + .5) / n * 2 - 1; u, v = np.meshgrid(a, -a); o = np.ones_like(u); d = dict(Ft=(u, v, -o), Lf=(o, v, u), Bk=(-u, v, o), Rt=(-o, v, -u), Up=(v, o, -u), Dn=(-v, -o, -u)); return {k: np.stack(q, -1) / np.sqrt(1 + u * u + v * v)[..., None] for k, q in d.items()}
def film(x): x = np.maximum(x, 0); m = (.55 * x.max(-1, keepdims=True) + .45 * (x * [.25, .6, .15]).sum(-1, keepdims=True)) + 1e-9; y = m * (1 + m / 16.) / (.62 + m); q = np.clip(x / m, 0, 4); w = sm(.62, 1.05, y) * .8; return y * (q * (1 - w) + w) # soft shoulder that keeps the colour, and lets only the brightest go white
# clock, dust in the air, exposure, warmth, how much ice cloud, where the cloud picture starts, its turn
SKY = dict(golden=(16.4, 1.7, 9.5, (1.05, 1., .95), 1., (.13, .42), .35), day=(13.9, 1.0, 7.5, (1.0, 1., 1.02), .7, (.60, .10), 1.1), dawn=(6.62, 2.0, 11.5, (1.07, 1., .93), .85, (.31, .77), 2.2), sunset=(17.42, 2.2, 11.5, (1.10, .985, .96), 1.1, (.82, .55), .1))
HAZE = dict(golden=((255, 222, 178), (198, 206, 219), 5.5, .80), day=((214, 228, 240), (200, 219, 236), 4.5, .70), dawn=((255, 206, 146), (196, 196, 212), 6.5, .84), sunset=((255, 184, 124), (186, 170, 190), 7.5, .88)) # the haze low over the horizon: its colour under the sun and opposite, how many degrees high, how thick
def main(only=None):
    os.makedirs(IMG, exist_ok=True); F = faces(N); pile = cirrus(); R = np.random.default_rng(3); js = os.path.join(A.OUT, 'skies.json'); info = json.load(open(js)) if only and os.path.exists(js) else {}
    for name, (clock, dirt, ev, warm, ice, off, rot) in SKY.items():
        if only and name not in only: continue
        S = sun_at(clock); S = S / np.linalg.norm(S); sh = np.array([S[0], S[2]]) / np.hypot(S[0], S[2]); at = Air(dirt); el = np.linspace(-1, 1, 241); el = np.sign(el) * np.abs(el) ** 2 * np.pi / 2; az = np.linspace(0, np.pi, 91); E, Z = np.meshgrid(el, az, indexing='ij') # a table around the sun, denser at the horizon
        D = np.stack([np.cos(E) * np.cos(Z), np.sin(E), np.cos(E) * np.sin(Z)], -1); S2 = np.array([np.hypot(S[0], S[2]), S[1], 0]); up = np.where(E < .004, .004, E); D2 = np.stack([np.cos(up) * np.cos(Z), np.sin(up), np.cos(up) * np.sin(Z)], -1); V = at.view(D2, S2); below = sm(0, -.5, E)[..., None]; V = V * (1 - .45 * below) # under the horizon the haze goes on, a little darker
        def sky(d): e = np.arcsin(np.clip(d[..., 1], -1, 1)); q = np.sign(e) * np.sqrt(np.abs(e) / (np.pi / 2)); c = np.clip((d[..., 0] * sh[0] + d[..., 2] * sh[1]) / np.maximum(np.hypot(d[..., 0], d[..., 2]), 1e-6), -1, 1); return np.stack([nd.map_coordinates(V[..., k], [(q + 1) * 120, np.arccos(c) / np.pi * 90], order=1) for k in range(3)], -1)
        near, away, high, thick = HAZE[name]; near, away = A.lin(np.array(near) / 255.), A.lin(np.array(away) / 255.)
        def finish(L, d): # soft haze low down, the same above and below the horizon, so that the edge of the world has no line
            e = np.degrees(np.arcsin(np.clip(d[..., 1], -1, 1))); c = np.clip((d[..., 0] * sh[0] + d[..., 2] * sh[1]) / np.maximum(np.hypot(d[..., 0], d[..., 2]), 1e-6), -1, 1); g = ((1 + c) / 2) ** 2.6 * np.exp(-np.maximum(-e, 0) / 35); H = away + (near - away) * g[..., None]; H = H * (1 - .30 * sm(-3, -45, e))[..., None]; w = thick * np.exp(-(np.maximum(e, 0) / high) ** 1.15) + (1 - thick) * sm(1.2, -.4, e); P = film(L * ev * np.array(warm)); return P * (1 - w[..., None]) + H * w[..., None]
        Ts = at.sun(np.array([9.5]), np.array([S[1]]))[0]; Ms = at.look(at.M, *at.ms, np.array([9.5]), np.array([S[1]]))[0]
        for face, d in F.items():
            L = sky(d); y = np.maximum(d[..., 1], 1e-4); r, H = RG + .6, 9.5; t = -r * y + np.sqrt(r * r * y * y + 2 * RG * (H - .6) + H * H - .36); hx, hz = d[..., 0] * t, d[..., 2] * t # where the line of sight meets the ice clouds, in km
            if face != 'Dn' and ice > 0:
                c, s_ = np.cos(rot), np.sin(rot); u, v = (hx * c - hz * s_) / 120 + off[0], (hx * s_ + hz * c) / 120 + off[1]; lod = np.log(np.maximum(t / 34 * (1 + t / 70), 1)) / np.log(3); den = tile(pile, u, v, lod) * ice; tau = den * .55 * np.minimum(t / H, 3.2) ** .6; a = (1 - np.exp(-tau)) * sm(.004, .10, d[..., 1]) * (1 - .15 * sm(.9, 1, d[..., 1]))
                co = (d * S).sum(-1); hg = lambda g: (1 - g * g) / (4 * np.pi * (1 + g * g - 2 * g * co) ** 1.5); ph = np.minimum(.55 * hg(.72) + .45 * hg(.05), .55); Lc = Ts * (ph[..., None] * .95 + .035) + Ms * 1.35; far = np.exp(-t / 260)[..., None]; Lc = Lc * far + L * (1 - far) * 1.06; L = L * (1 - a[..., None]) + Lc * a[..., None]
            P = A.srgb(np.clip(finish(L, d), 0, 1)) * 255; P = P + (R.random(P.shape[:2]) - R.random(P.shape[:2]))[..., None] * .9; im = Image.fromarray(np.clip(P + .5, 0, 255).astype(np.uint8)); (im if face != 'Dn' else im.resize((256, 256), Image.BOX)).save(os.path.join(IMG, f'dome_{name}_{face.lower()}.png'))
        def col(az, el): a = np.radians(az); e = np.radians(el); w = np.array([sh[0] * np.cos(a) - sh[1] * np.sin(a), sh[0] * np.sin(a) + sh[1] * np.cos(a)]); d = np.array([[[w[0] * np.cos(e), np.sin(e), w[1] * np.cos(e)]]]); return [int(x) for x in np.clip(A.srgb(np.clip(finish(sky(d), d), 0, 1))[0, 0] * 255, 0, 255)]
        info[name] = dict(clock=clock, sun=[round(float(x), 4) for x in S], toward=col(18, .8), away=col(150, .8), zenith=col(90, 65)); print(name, 'sun %.1f deg high' % np.degrees(np.arcsin(S[1])), info[name], flush=True)
    if not only or 'overcast' in only: grey(F, R)
    json.dump(info, open(js, 'w'), indent=1)
def grey(F, R): # a closed cloud deck seen from below, for rain and fog, and the same at night
    a, b, c = noise(51, 2048, 2, 40, 1.6), noise(53, 2048, 6, 500, 1.75), noise(57, 2048, 1, 6, 1.2); f = a * .6 + b * .35 + c * .5; pile = [f / f.std()]
    for s in (3, 9, 27): pile.append(nd.gaussian_filter(pile[0], s, mode='wrap'))
    for face, d in faces(512).items():
        y = np.maximum(d[..., 1], 1e-4); r, H = RG + .6, 2.6; t = -r * y + np.sqrt(r * r * y * y + 2 * RG * (H - .6) + H * H - .36); lod = np.log(np.maximum(t / 9, 1)) / np.log(3); g = lambda k: tile(pile, d[..., 0] * t / 46 * k + .2, d[..., 2] * t / 46 * k + .7, lod); q, e = g(1.), g(1.035); fade = np.exp(-t / 24) * sm(0, .10, d[..., 1]); v = .58 + .07 * sm(.1, 1, d[..., 1]) + (q * -.034 + (q - e) * .08) * fade + .07 * (1 - sm(0, .25, np.abs(d[..., 1]))); v = v * (1 - .15 * sm(0, -.5, d[..., 1])); n = 512 if face != 'Dn' else 128
        for name, tone in (('overcast', (238, 245, 254)), ('murk', (38, 50, 64))): P = v[..., None] * np.array(tone) + (R.random(v.shape) - R.random(v.shape))[..., None] * .9; Image.fromarray(np.clip(P + .5, 0, 255).astype(np.uint8)).resize((n, n), Image.BOX).save(os.path.join(IMG, f'dome_{name}_{face.lower()}.png'))
if __name__ == '__main__': main(set(sys.argv[1:]) or None)
