#!/usr/bin/env python3
"""Makes the sounds of a missile raid: siren, launch, a warhead coming down, the blasts and the pressure wave. All synthesised here.

    python3 roblox/tools/raidsound.py          (needs numpy, scipy and ffmpeg)

Writes roblox/sound/raid.ogg and roblox/src/shared/RaidSounds.json (start and length in seconds)."""
import json, os, subprocess
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); SR = 44100; R = np.random.default_rng(41)
T = lambda s: np.arange(int(s * SR)) / SR
def filt(x, f, kind='low', order=2): return sosfilt(butter(order, np.clip(np.array(f) / (SR / 2), 1e-5, .99), kind, output='sos'), x, axis=0)
def noise(s, ch=2): return R.standard_normal((int(s * SR), ch))
def brown(s): x = filt(noise(s), 90, 'low', 1); return x / x.std()
def sat(x, k): return np.tanh(x * k) / np.tanh(k)
def norm(x, p=.92): return x / np.abs(x).max() * p
def small(x, bite=1.): # a tablet cannot play deep bass: turn it into overtones it can play, and lift the cracks
    low = filt(x, 120); low = low / (np.abs(low).max() + 1e-9); over = filt(filt(np.tanh(low * 7), 620), 105, 'high'); amp = np.abs(x).max(); return filt(x, 62, 'high') * .8 + over * amp * .55 + filt(filt(x, 3200), 260, 'high') * 2.3 * bite + filt(x, 2200, 'high') * 2.6 * bite
def env(t, a, d): return np.minimum(t / a, 1) * np.exp(-np.maximum(t - a, 0) / d)
def room(x, s, lo, hi, wet): # a wide open valley: many late echoes
    t = T(s); ir = filt(filt(noise(s), hi), lo, 'high') * (np.exp(-t / (s * .28)) * np.minimum(t / .05, 1))[:, None]
    for at, g in ((.19, .9), (.41, .7), (.78, .55), (1.3, .35)):
        i = int(at * SR)
        if i < len(t): ir[i:i + 900] += R.standard_normal((min(900, len(t) - i), 2)) * g * .8
    ir /= np.sqrt((ir ** 2).sum(0)); w = np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], 1); return x + w * wet
def crackle(s, rate, f=1800): # burning, tearing air
    n = int(s * SR); x = np.zeros((n, 2)); k = R.random((n, 2)) < rate / SR; x[k] = R.standard_normal(k.sum()) * R.pareto(2.2, k.sum()).clip(0, 6); return filt(filt(x, f), 120, 'high') * 6
def sub(t, f0, f1, k): return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t * k)) / SR)[:, None]
def doom(): # a big warhead on the ground
    s = 11; t = T(s); crack = filt(noise(s), 7000) * np.exp(-t * 38)[:, None] * 1.6; body = sat(filt(noise(s), 420) * env(t, .004, .55)[:, None] * 3.2, 2.4); low = (sub(t, 88, 23, 2.2) * 1.5 + sub(t, 47, 17, 1.1)) * env(t, .012, 2.3)[:, None]; second = np.roll(low * .55 + body * .5, int(.16 * SR), 0); second[:int(.16 * SR)] = 0
    roll = brown(s) * (env(t, .5, 3.4) * (1 + .45 * np.sin(2 * np.pi * .9 * t + 1) * np.sin(2 * np.pi * .37 * t)))[:, None] * .55; bits = crackle(s, 110, 2400) * env(t, .5, 2.2)[:, None] * .5; x = sat(crack + body + low + second + roll + bits, 1.25); return norm(sat(small(room(x, 5, 30, 1900, .55)) * 1.1, 1.3) * np.minimum((s - t) / 1.5, 1)[:, None], .97)
def burst(): # a warhead blown up in the sky
    s = 7.5; t = T(s); crack = filt(noise(s), 10000) * (np.exp(-t * 60) + .7 * np.exp(-np.maximum(t - .07, 0) * 52) * (t > .07))[:, None] * 1.9; body = sat(filt(noise(s), 800) * env(t, .003, .28)[:, None] * 3, 2.2); low = sub(t, 105, 31, 3.2) * env(t, .008, 1.1)[:, None] * 1.25; roll = brown(s) * env(t, .3, 1.9)[:, None] * .42; x = sat(crack + body + low + roll + crackle(s, 70, 3500) * env(t, .25, 1.1)[:, None] * .5, 1.3); return norm(sat(small(room(x, 4.5, 40, 3200, .6), 1.2) * 1.1, 1.3) * np.minimum((s - t) / 1.2, 1)[:, None], .96)
def shock(): # the pressure wave slams into the jet
    s = 2.6; t = T(s); pre = filt(filt(noise(s), 1400), 200, 'high') * np.clip(t / .11, 0, 1)[:, None] ** 3 * (t < .11)[:, None] * .5; u = np.maximum(t - .11, 0); on = (t >= .11); hit = (filt(noise(s), 2600) * np.exp(-u * 30)[:, None] * 1.5 + sub(t, 72, 26, 9) * env(u, .004, .42)[:, None] * 1.9) * on[:, None]; rattle = crackle(s, 420, 4200) * (env(u, .01, .30) * (.6 + .4 * np.sign(np.sin(2 * np.pi * 27 * t))))[:, None] * .6 * on[:, None]; air = filt(filt(noise(s), 900), 90, 'high') * (env(u, .05, .55) * on)[:, None] * .9; return norm(sat(small(pre + hit + rattle + air, 1.3), 1.4) * np.minimum((s - t) / .5, 1)[:, None], .95)
def wrapped(x, pad): n = len(x) - 2 * pad; core = x[pad:pad + n].copy(); w = np.linspace(0, 1, pad)[:, None]; core[:pad] = core[:pad] * np.sqrt(w) + x[pad + n:][:pad] * np.sqrt(1 - w); k = int(.12 * SR); return np.concatenate([core[-k:], core, core[:k]]) # loops without a click; the game cuts .12 s from both ends
def reentry(): # falling at a kilometre a second: a tearing roar with a howl in it
    s = 7; t = T(s); gust = .7 + .3 * filt(R.standard_normal(len(t)), 9)[:, None] / .02 * .2; x = filt(filt(noise(s), 1500), 60, 'high') * .8 + brown(s) * .5 + crackle(s, 900, 2600) * .55; f = 212 + 9 * np.sin(2 * np.pi * 2 / 6.0 * t) + 5 * np.sin(2 * np.pi * 5 / 6.0 * t); ph = 2 * np.pi * np.cumsum(f) / SR; howl = sum(np.sin(ph * k + k) / k for k in (1, 2, 3, 5))[:, None] * .16; return norm(wrapped(sat(small(x + howl) * np.clip(gust, .4, 1.3), 1.5), int(.5 * SR)), .85)
def lift(): # a launch far away in the mountains, heard as a rolling crackle
    s = 9; t = T(s); e = (np.minimum(t / 1.1, 1) * np.exp(-np.maximum(t - 4.5, 0) / 2.0))[:, None]; x = brown(s) * .9 * e + crackle(s, 260, 1500) * 1.1 * e + filt(noise(s), 500) * .9 * e + sub(t, 46, 27, .4) * .7 * e; return norm(sat(small(room(sat(x, 1.3), 4, 30, 1500, .5)), 1.2) * np.minimum((s - t) / 1.5, 1)[:, None], .92)
def siren(): # two mechanical sirens across town, a little apart. 10 seconds up and down, then again
    s = 10.24; t = np.arange(int(s * SR)) / SR; o = np.zeros((len(t), 2))
    for d, pan, g, lag in ((1, .28, 1, 0), (.943, .74, .75, .9), (1.335, .5, .28, .25)):
        q = (t - lag) % s; up = np.where(q < 3.6, 1 - np.exp(-q / 1.25), np.exp(-np.maximum(q - 3.6, 0) / 2.5)); k = (up - up.min()) / (up.max() - up.min()); f = (150 + 318 * k) * d; ph = 2 * np.pi * np.cumsum(f) / SR; ph = ph * (round(ph[-1] / (2 * np.pi)) * 2 * np.pi / ph[-1]); w = sum(np.sin(ph * h + h * .7) * a for h, a in ((1, 1), (2, .62), (3, .48), (4, .2), (5, .22), (6, .1), (7, .09))); v = w * (.16 + .84 * k ** .7) * (1 + .06 * np.sin(ph / 6)); o[:, 0] += v * np.cos(pan * np.pi / 2) * g; o[:, 1] += v * np.sin(pan * np.pi / 2) * g
    o = sat(o * .5, 1.5); m = 3; x = np.concatenate([o] * m); x = room(filt(x, 2600), 3.4, 160, 1900, .75); k = len(o); p = int(.12 * SR); return norm(x[k - p:2 * k + p], .8)
MAKE = dict(doom=doom, burst=burst, shock=shock, reentry=reentry, lift=lift, siren=siren)
if __name__ == '__main__':
    parts, at, t = [np.zeros((int(.25 * SR), 2))], {}, int(.25 * SR)
    for n, f in MAKE.items():
        x = f(); q = int(.004 * SR)
        if n not in ('reentry', 'siren'): x[:q] *= np.linspace(0, 1, q)[:, None]
        gap = np.zeros((int(.35 * SR), 2)); at[n] = [round(t / SR, 4), round(len(x) / SR, 4)]; parts += [x, gap]; t += len(x) + len(gap); m = np.abs(np.fft.rfft(x.mean(1))) ** 2; fr = np.fft.rfftfreq(len(x), 1 / SR); print('%-8s %5.2f s  rms %.3f  energy below 100 Hz %2.0f%%, 100 to 2000 %2.0f%%, above %2.0f%%  ends %.3f/%.3f' % (n, len(x) / SR, np.sqrt((x ** 2).mean()), 100 * m[fr < 100].sum() / m.sum(), 100 * m[(fr > 100) & (fr < 2000)].sum() / m.sum(), 100 * m[fr > 2000].sum() / m.sum(), np.abs(x[0]).max(), np.abs(x[-1]).max()))
    raw = np.concatenate(parts).astype('<f4'); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', os.path.join(ROOT, 'roblox/sound/raid.ogg')], input=raw.tobytes(), check=True); json.dump(at, open(os.path.join(ROOT, 'roblox/src/shared/RaidSounds.json'), 'w'), separators=(',', ':')); print(at)
