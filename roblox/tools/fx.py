#!/usr/bin/env python3
"""Draws the pictures for flares, vapour, afterburners, shockwaves and sparks. Run after art.py; needs numpy, scipy and Pillow."""
import os, sys
import numpy as np
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import art as R
sm, save = R.sm, R.save
def grid(w, h): return np.meshgrid(np.linspace(-1, 1, w), np.linspace(-1, 1, h))
def tile_noise(h, w, seed, lo=3, slope=1.5): # repeats from left to right
    r = np.random.default_rng(seed); f = np.fft.fft2(r.standard_normal((h, w))); k = np.hypot(np.fft.fftfreq(h)[:, None] * 128, np.fft.fftfreq(w)[None] * (256 if w > h else 128)); x = np.fft.ifft2(f * np.where(k > lo, np.maximum(k, .1) ** -slope, 0)).real; return x / x.std()
def main():
    os.makedirs(R.IMG, exist_ok=True)
    # a strand of vapour: soft edges, torn inside, repeats along its length
    x, y = grid(512, 128); a, b = tile_noise(128, 512, 3, 2, 1.7), tile_noise(128, 512, 4, 8, 1.3); q = 1 - np.abs(y + .16 * a) / (.62 + .12 * b); al = np.clip(q, 0, 1) ** 1.3 * np.clip(.62 + .28 * a + .2 * b, 0, 1) * (1 - sm(.80, .98, np.abs(y))); save('wisp', np.clip(.90 + .10 * (-y)[..., None] + .04 * b[..., None], 0, 1) * np.ones(3), np.clip(al * 1.25, 0, 1))
    # afterburner: a white-hot core with shock diamonds in an orange and violet sheath. The nozzle is on the left
    u, v = np.meshgrid(np.linspace(0, 1, 512), np.linspace(-1, 1, 128)); n = tile_noise(128, 512, 6, 4, 1.5); w = .46 * (1 - .55 * u ** 1.3) + .03 * n * u; body = np.clip(1 - (np.abs(v) / np.maximum(w * 1.5, .01)) ** 2, 0, 1) * (1 - u) ** .8 * sm(0, .015, u); dia = np.zeros_like(u)
    for i in range(6): c = .09 + i * .125; r = .06 * (1 - i * .09); dia = np.maximum(dia, np.clip(1 - np.abs(u - c) / r - np.abs(v) / (w * .8 * (1 - i * .08)), 0, 1) * (1 - i * .14))
    core = np.clip(1 - np.abs(v) / np.maximum(w * .8, .01), 0, 1) * (1 - u) ** 1.6; hot = np.clip(core * .75 + dia * 1.3, 0, 1); rgb = np.stack([.62 + .38 * (1 - u * .6) + .2 * hot, .22 + .24 * (1 - u) + .72 * hot, .34 + .30 * u + .62 * hot ** 1.3], -1); save('burner', np.clip(rgb, 0, 1), np.clip(body * .75 + hot * .9 + .05 * n * body, 0, 1))
    # a burning flare: a small blinding core, a soft halo and uneven rays
    x, y = grid(256, 256); d = np.hypot(x, y) + 1e-6; th = np.arctan2(y, x); ray = np.zeros_like(d); r = np.random.default_rng(8)
    for i in range(16): ang = r.uniform(-np.pi, np.pi); k = np.abs(np.angle(np.exp(1j * (th - ang)))); ray += np.clip(1 - k / r.uniform(.03, .10), 0, 1) * np.clip(1 - d / r.uniform(.4, .98), 0, 1) ** 1.5 * .5
    core = np.exp(-(d / .11) ** 2) * 1.6; halo = np.clip(1 - d, 0, 1) ** 3 * .55; al = np.clip(core + halo + ray, 0, 1) * (1 - sm(.85, 1, d)); k = np.clip(core + ray * .5, 0, 1); save('flare', np.stack([np.ones_like(d), .70 + .30 * k, .42 + .58 * k], -1), al)
    # muzzle flash
    d = np.hypot(x, y) + 1e-6; nz = tile_noise(256, 256, 21, 3, 1.6); s = np.abs(np.cos(th * 2)) ** 9 * .42 + .34 + .07 * np.cos(th * 7 + 2) + .09 * nz; al = np.clip((s - d) * 4, 0, 1); k = np.clip(1.25 - d / np.maximum(s, .05), 0, 1); save('muzzle', np.stack([np.ones_like(d), .55 + .45 * k, .18 + .8 * k ** 1.5], -1), al)
    # a shockwave: a thin bright ring that fades inwards
    al = np.exp(-((d - .88) / .035) ** 2) + np.clip(d - .35, 0, 1) * (d < .88) * .55; save('ring', np.ones((256, 256, 3)), np.clip(al, 0, 1) * (1 - sm(.94, 1, d)))
    # a spark: a glowing streak, long side upright
    x, y = grid(64, 256); al = np.clip(1 - np.abs(x) / (.34 * (1 - np.abs(y)) ** .6 + .02), 0, 1) ** 1.2 * (1 - np.abs(y)) ** .5; save('spark', np.stack([np.ones_like(x), .72 + .28 * al, .36 + .64 * al ** 2], -1), al)
    # torn cloud that lies on a wing: 4 x 4 pictures, each a little different, no round edge anywhere
    S, A = np.zeros((1024, 1024, 3)), np.zeros((1024, 1024)); x, y = grid(256, 256); rr = np.random.default_rng(12)
    for f in range(16):
        a, b, c = (tile_noise(256, 256, 100 + f * 3 + i, lo, sl) for i, (lo, sl) in enumerate(((2, 2.6), (5, 2.1), (12, 1.7)))); d = np.hypot(x * 1.02, y * 1.02); q = .56 - d + .17 * a + .11 * b + .05 * c; al = np.clip(q * 2.1, 0, 1) * (1 - sm(.78, .97, d)) * .9; L = np.clip(.86 + .10 * (-y - x * .5) + .05 * b - .10 * np.clip(q, 0, 1), 0, 1); i, j = f // 4 * 256, f % 4 * 256; A[i:i + 256, j:j + 256] = np.where(al < .01, 0, al); S[i:i + 256, j:j + 256] = L[..., None] * np.array([.985, .992, 1.])
    save('vapor', S, A)
    n = 1024; a, b, c = (tile_noise(n, n, 300 + i, lo, sl) for i, (lo, sl) in enumerate(((2, 1.6), (12, 1.1), (60, .5)))); g = .205 + .014 * a + .012 * b + .016 * c; yy, xx = np.mgrid[0:n, 0:n]; seam = np.minimum(np.minimum(xx % 256, 256 - xx % 256), np.minimum(yy % 256, 256 - yy % 256)); g = g * (1 - .30 * np.exp(-(seam / 1.6) ** 2)); r = np.random.default_rng(31); tone = r.uniform(.90, 1.08, (4, 4))[yy // 256, xx // 256]; g = g * tone
    save('tarmac', np.stack([g, g * 1.01, g * 1.05], -1))
    save('sun', (np.clip((.46 - np.hypot(*np.meshgrid(np.linspace(-1, 1, 256), np.linspace(-1, 1, 256)))) * 14, 0, 1) + .10 * np.clip(1 - np.hypot(*np.meshgrid(np.linspace(-1, 1, 256), np.linspace(-1, 1, 256))), 0, 1) ** 2)[..., None] * np.array([1, .97, .90])); print('effects', len(os.listdir(R.IMG)), 'pictures')
if __name__ == '__main__': main()
