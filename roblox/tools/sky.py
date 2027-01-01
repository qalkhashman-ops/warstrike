#!/usr/bin/env python3
"""Paints the skies of the Roblox version: day, sunset, sunrise, a night with northern lights and a storm, each with its own high clouds.

    python3 roblox/tools/sky.py          (needs numpy, scipy and Pillow)

The pattern looks the same from all four sides, so the cube closes without a seam whichever way the engine turns its faces."""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A
IMG = os.path.join(A.OUT, 'img'); sm = A.smooth; N, G, SPAN = 1024, 4096, 14.
def noise(seed, lo, hi, slope):
    r = np.random.default_rng(seed); f = np.fft.rfft2(r.standard_normal((G, G)).astype(np.float32)); k = np.hypot(np.fft.fftfreq(G)[:, None] * G, np.fft.rfftfreq(G)[None] * G); w = np.where((k >= lo) & (k <= hi), np.maximum(k, 1) ** -slope, 0); x = np.fft.irfft2(f * w, s=(G, G)).astype(np.float32); x /= x.std(); return (x + np.rot90(x) + np.rot90(x, 2) + np.rot90(x, 3)) / 2
def fields():
    warp = noise(1, 6, 60, 1.8) * 34; soft, torn, fine, big = noise(2, 16, 160, 1.9), noise(3, 40, 1400, 1.75), noise(4, 200, 2000, 1.4), noise(5, 5, 22, 1.2); y, x = np.mgrid[0:G, 0:G].astype(np.float32)
    q = soft * .62 + torn * .34 + fine * .07 + big * .50; q = nd.map_coordinates(q, [np.clip(y + warp, 0, G - 1), np.clip(x + np.roll(warp, 900, 0), 0, G - 1)], order=1); q = (q + np.rot90(q) + np.rot90(q, 2) + np.rot90(q, 3)) / 4; return (q / q.std()).astype(np.float32)
# colours from the horizon up, then cloud: lit edge, body, cover, strength
S = dict(
    sunset=([(0, (252, 198, 176)), (.05, (246, 184, 176)), (.14, (218, 164, 184)), (.30, (154, 142, 190)), (.58, (88, 104, 172)), (1, (52, 70, 142))], (255, 212, 194), (182, 140, 170), -.55, .92),
    day=([(0, (206, 228, 242)), (.04, (170, 208, 240)), (.15, (104, 168, 232)), (.38, (48, 118, 210)), (.68, (24, 84, 182)), (1, (14, 60, 152))], (255, 255, 255), (196, 212, 232), .25, .72),
    dawn=([(0, (255, 176, 104)), (.05, (255, 190, 126)), (.13, (246, 186, 146)), (.27, (170, 178, 190)), (.52, (92, 138, 192)), (1, (48, 92, 160))], (255, 222, 168), (196, 150, 142), -.15, .88),
    night=([(0, (38, 62, 88)), (.08, (24, 46, 74)), (.25, (12, 24, 52)), (.6, (6, 12, 32)), (1, (4, 7, 24))], (70, 84, 118), (26, 33, 58), .9, .5),
    storm=([(0, (122, 132, 142)), (.06, (104, 114, 126)), (.2, (78, 87, 100)), (.5, (56, 64, 77)), (1, (44, 51, 63))], (132, 143, 156), (34, 40, 51), -2.6, .97))
def heavens(out, x, y, z, e, al):
    """Northern lights as hanging curtains, and a band of faint star dust. Every shape repeats four times around, like the rest."""
    an = np.arctan2(x, z); q4 = lambda f: f; glow = np.zeros(out.shape); el = np.degrees(np.arcsin(np.clip(y, -1, 1)))
    for k, (base, amp, ph, top, power) in enumerate([(15, 5.5, .4, 30, 1.), (26, 7, 2.1, 34, .75), (41, 6, 4.0, 26, .45)]):
        foot = base + amp * np.sin(4 * an + ph) + 2.6 * np.sin(8 * an + ph * 2.3) + 1.1 * np.sin(20 * an + ph); u = el - foot; fold = .55 + .25 * np.sin(12 * an + ph * 3 + .5 * np.sin(4 * an)) + .20 * np.sin(44 * an + 3 * np.sin(8 * an + ph)) + .14 * np.sin(116 * an + 5 * np.sin(4 * an)); reach = .5 + .5 * np.sin(4 * an + ph * 1.7)
        body = sm(-.8, .9, u) * np.exp(-np.maximum(u, 0) / (top * .36)) * np.clip(fold, 0, 1.3) * (.25 + .75 * reach) * power; t = np.clip(u / top, 0, 1)[..., None]; col = np.array([56, 255, 150]) * (1 - t) ** 1.4 + np.array([70, 150, 255]) * np.clip(1 - np.abs(t - .45) * 2.4, 0, 1) * .55 + np.array([196, 70, 230]) * t ** .8 * .75; glow += body[..., None] * col * .92
    dust = np.exp(-((x * x - z * z) * 1.6 / np.maximum(x * x + z * z + .25, .05)) ** 2 * 6) * sm(.3, .9, e) * .5; r = np.random.default_rng(5); out = out + dust[..., None] * np.array([30, 30, 46]); st = r.random(e.shape); big = (st > .9986) * sm(.05, .2, e); small = (st > .9925) * sm(.05, .2, e) * r.uniform(.1, .5, e.shape); out = out + ((big * r.uniform(.5, 1, e.shape) + small) * 200)[..., None] * np.array([.92, .96, 1.]) * (1 - np.clip(al * 1.5, 0, 1))[..., None]; return out + glow * (1 - .6 * al[..., None])
def main():
    os.makedirs(IMG, exist_ok=True); Q = fields(); u, v = np.meshgrid((np.arange(N) + .5) / N * 2 - 1, 1 - (np.arange(N) + .5) / N * 2); R = np.random.default_rng(3)
    def look(x, y, z, name):
        stops, lit, body, cover, power = S[name]; n = np.sqrt(x * x + y * y + z * z); x, y, z = x / n, y / n, z / n; e = np.clip(y, 0, 1); p = np.array([s[0] for s in stops]); C = np.stack([np.interp(np.sqrt(e) if False else e, p, [s[1][i] for s in stops]) for i in range(3)], -1)
        d = e + .055; px, pz = x / d, z / d; at = lambda k: nd.map_coordinates(Q, [(pz * k / SPAN * .5 + .5) * (G - 1), (px * k / SPAN * .5 + .5) * (G - 1)], order=1, mode='reflect'); q = at(1.); al = sm(cover, cover + 2.3, q) * power; rim = np.clip(.5 + ((q - at(1.10)) * .42 - .10 * q if name == 'storm' else (q - at(1.02)) * 1.1), 0, 1) # edges turned to the horizon catch the light
        al *= sm(.015, .11, e) * (1 - .75 * sm(.80, .97, e)); k = np.clip(rim * .75 + .25 - .25 * sm(.5, 2.6, q), 0, 1)[..., None]; cl = np.array(body) * (1 - k) + np.array(lit) * k; near = (1 - sm(0, .30, e))[..., None]; cl = cl * (1 - .45 * near) + C * .45 * near; out = C * (1 - al[..., None]) + cl * al[..., None]; 
        if name == 'night': out = heavens(out, x, y, z, e, al)
        return Image.fromarray(np.clip(out + R.uniform(-.9, .9, out.shape), 0, 255).astype(np.uint8))
    o = np.ones_like(u)
    for name in S: look(u, v, o, name).save(os.path.join(IMG, name + '_side.png')); look(u, o, v, name).transpose(Image.FLIP_LEFT_RIGHT).save(os.path.join(IMG, name + '_up.png')); Image.new('RGB', (32, 32), S[name][0][0][1]).save(os.path.join(IMG, name + '_down.png'))
    print('skies', [(f, os.path.getsize(os.path.join(IMG, f)) // 1000) for f in sorted(os.listdir(IMG)) if f.split('_')[0] in S])
if __name__ == '__main__': main()
