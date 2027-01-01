#!/usr/bin/env python3
"""Composes and plays the hangar music: 36 bars in D minor, 90 beats a minute, made so that the end runs into the beginning.

    python3 roblox/tools/music.py out.wav          (needs numpy and scipy)

Original music, written for this game. Every instrument is synthesised here."""
import sys, wave
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
SR = 44100; BPM = 90; BEAT = 60 / BPM; BAR = 4 * BEAT; BARS = 36; N = int(round(BARS * BAR * SR)); R = np.random.default_rng(7)
mix = {k: np.zeros((N, 2)) for k in ('pad', 'bass', 'arp', 'horn', 'string', 'drum', 'bell')}
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def filt(x, f, kind='low', order=2): return sosfilt(butter(order, np.clip(np.array(f) / (SR / 2), 1e-4, .99), kind, output='sos'), x, axis=0)
def put(bus, x, t, gain=1., pan=0.): # wraps around: what rings past the end is heard at the start
    if x.ndim == 1: x = np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1)
    i = (int(t * SR) + np.arange(len(x))) % N; np.add.at(mix[bus], i, x * gain)
def env(n, a, d, s, r, hold): # seconds
    t = np.arange(n) / SR; e = np.minimum(t / max(a, 1e-4), 1); e = np.where(t > a, s + (1 - s) * np.exp(-(t - a) / max(d, 1e-4)), e); return e * np.where(t > hold, np.exp(-(t - hold) / max(r, 1e-4) * 3), 1)
def saw(f, n, phase=0.): # soft band-limited saw
    t = np.arange(n) / SR; x = np.zeros(n); k = 1
    while k * f < 9000 and k < 36: x += np.sin(2 * np.pi * k * f * t + phase * k) / k; k += 1
    return x * .55
def ensemble(m, n, voices=5, spread=.11, vib=0.):
    o = np.zeros((n, 2)); t = np.arange(n) / SR
    for v in range(voices): c = (v / (voices - 1) * 2 - 1) if voices > 1 else 0; x = saw(hz(m + c * spread), n, R.uniform(0, 6)); p = (c * .8 + 1) * np.pi / 4; o += np.stack([x * np.cos(p), x * np.sin(p)], 1)
    return o / voices ** .6
CH = {'Dm': (38, [50, 57, 62, 65]), 'Bb': (34, [50, 58, 62, 65]), 'F': (41, [48, 57, 60, 65]), 'C': (36, [48, 55, 60, 64]), 'Gm': (43, [50, 55, 58, 62]), 'A': (33, [49, 57, 61, 64]), 'Dm/F': (41, [50, 57, 62, 69])}
PROG = ['Dm', 'Bb', 'F', 'C', 'Dm', 'Bb', 'Gm', 'A']; chord = lambda b: 'Dm' if b in (32, 33) else 'Bb' if b == 34 else 'A' if b == 35 else PROG[b % 8]
def main(out):
    for b in range(BARS): # long soft chords
        root, notes = CH[chord(b)]; n = int((BAR + 1.6) * SR); full = 16 <= b < 32; x = sum(ensemble(m, n, 5, .13) for m in notes) * env(n, .55, 3, .85, 1.5, BAR)[:, None]; put('pad', filt(x, 1500 if full else 700 + 60 * min(b, 10)), b * BAR, .050 if b < 32 else .042)
        # bass: a low held note, and from bar 8 a driving pulse
        n = int((BAR + .3) * SR); t = np.arange(n) / SR; low = (np.sin(2 * np.pi * hz(root) * t) + .35 * np.sin(4 * np.pi * hz(root) * t)) * env(n, .03, 3, .7, .3, BAR - .1); put('bass', low, b * BAR, .13 if b >= 4 else .07)
        if 8 <= b < 32:
            for s in range(16):
                n = int(.24 * SR); x = np.tanh(filt(saw(hz(root + (12 if s % 4 == 2 else 0)), n), 420 + 260 * (s % 4 == 0) + (b >= 16) * 260) * 2.2) * env(n, .004, .09, .25, .05, .13); put('bass', x, b * BAR + s * BEAT / 4, .085 * (1.2 if s % 4 == 0 else .8))
        # a quiet, turning figure that opens up over time
        if b >= 2:
            pat = [0, 2, 1, 3, 2, 1, 3, 2]; up = np.array(notes) + 12
            for s in range(8 if b < 8 or b >= 32 else 16):
                st = BEAT / 2 if b < 8 or b >= 32 else BEAT / 4; n = int(.5 * SR); m = up[pat[s % 8]] + (12 if s % 8 == 5 else 0); x = filt(saw(hz(m), n) + .5 * saw(hz(m + .06), n), 900 + 1700 * min(1, max(0, (b - 2) / 16)) + 300 * np.sin(s), 'low') * env(n, .004, .14, .0, .1, .4); put('arp', x, b * BAR + s * st, .050 if b < 32 else .035, .55 * np.sin(s * 2.1 + b))
    # the theme: horn first, then horn and strings an octave up. (bar in the phrase, beat, length, note)
    theme = [(0, 0, 3, 62), (0, 3, 1, 65), (1, 0, 2.5, 69), (1, 2.5, .5, 67), (1, 3, 1, 65), (2, 0, 3, 67), (2, 3, 1, 65), (3, 0, 4, 64), (4, 0, 3, 65), (4, 3, 1, 69), (5, 0, 2.5, 74), (5, 2.5, .5, 72), (5, 3, 1, 70), (6, 0, 2, 69), (6, 2, 2, 67), (7, 0, 2, 69), (7, 2, 2, 73)]
    for start, oct in ((16, False), (24, True)):
        for bar, beat, ln, m in theme:
            t0 = (start + bar) * BAR + beat * BEAT; hold = ln * BEAT * .96; n = int((hold + .5) * SR); t = np.arange(n) / SR; vib = 1 + .0035 * np.sin(2 * np.pi * 5.1 * t) * np.clip((t - .35) * 2, 0, 1); ph = 2 * np.pi * np.cumsum(hz(m) * vib) / SR
            x = sum(np.sin(k * ph + .2 * k) * a for k, a in enumerate([1, .85, .7, .45, .32, .2, .13, .08, .05], 1)); e = env(n, .07, .5, .82, .25, hold); bright = filt(x, 2600) * e ** 1.6 + filt(x, 700) * e; put('horn', bright, t0, .058 if not oct else .066, -.15)
            if oct: y = ensemble(m + 12, n, 7, .10) * env(n, .10, 1, .9, .3, hold)[:, None]; put('string', filt(filt(y, 4200), 240, 'high'), t0, .050)
    for b in range(24, 32): # short string strokes push the last part
        for s in range(8):
            for m in CH[chord(b)][1][1:]: n = int(.2 * SR); put('string', filt(ensemble(m + 12, n, 3, .12), 3000) * env(n, .008, .07, .1, .04, .1)[:, None], b * BAR + s * BEAT / 2, .020 * (1.3 if s % 4 == 0 else 1))
    # drums
    def boom(f0, f1, ln, noise): n = int(ln * SR); t = np.arange(n) / SR; f = f1 + (f0 - f1) * np.exp(-t * 26); x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 4.2 / ln); return np.tanh(1.6 * x) + filt(R.standard_normal(n), 900) * np.exp(-t * 40) * noise
    def hit(t, g, pan=0., big=False): put('drum', boom(120, 46, 1.1, .5) if big else boom(170 + R.uniform(-6, 6), 78, .55, .45), t, g, pan)
    def snare(t, g): n = int(.5 * SR); q = np.arange(n) / SR; put('drum', filt(filt(R.standard_normal((n, 2)), 1200, 'high'), 7500) * np.exp(-q * 15)[:, None] + (np.sin(2 * np.pi * 190 * q) * np.exp(-q * 26))[:, None], t, g)
    def hat(t, g): n = int(.07 * SR); put('drum', filt(R.standard_normal(n), 7000, 'high') * np.exp(-np.arange(n) / SR * 75), t, g, .25)
    def swell(t_end, ln, g): n = int(ln * SR); q = np.linspace(0, 1, n); put('drum', filt(filt(R.standard_normal((n, 2)), 2500, 'high'), 11000) * (q ** 3)[:, None], t_end - ln, g); m = int(2.6 * SR); put('drum', filt(R.standard_normal((m, 2)), 2600, 'high') * np.exp(-np.arange(m) / SR * 1.9)[:, None], t_end, g * .8)
    for b in range(BARS):
        t = b * BAR
        if b in (4, 6): hit(t, .20, big=True)
        if 8 <= b < 16: hit(t, .24, big=True); [hit(t + k * BEAT, .09, p) for k, p in ((1.5, -.4), (2.5, .4), (3.5, -.2), (3.75, .2))]
        if 16 <= b < 32:
            hit(t, .28, big=True); hit(t + 2.5 * BEAT, .20, big=True); snare(t + BEAT, .10); snare(t + 3 * BEAT, .11); [hat(t + k * BEAT / 2, .030 if k % 2 else .020) for k in range(8)]; [hit(t + k * BEAT, .085, p) for k, p in ((.75, -.5), (1.5, .5), (3.25, -.4), (3.5, .4), (3.75, 0))]
            if b % 8 == 7: [snare(t + (2 + k / 4) * BEAT, .035 + .012 * k) for k in range(8)]
    for b in (8, 16, 24, 32): swell(b * BAR, 2.2, .055)
    for b, m in ((0, 81), (2, 77), (4, 74), (6, 76), (32, 81), (33, 77), (34, 74), (35, 73)): n = int(4 * SR); q = np.arange(n) / SR; x = sum(np.sin(2 * np.pi * hz(m) * r * q) * a * np.exp(-q * d) for r, a, d in ((1, 1, 1.1), (2.01, .35, 2.2), (3.9, .12, 4))); put('bell', x, b * BAR + BEAT * 2, .045, .2)
    # the room, and everything making space for the big drum
    ln = int(3.2 * SR); q = np.arange(ln) / SR; ir = filt(filt(R.standard_normal((ln, 2)), 5200), 180, 'high') * (np.exp(-q * 2.1) * np.minimum(q / .012, 1))[:, None]; ir /= np.sqrt((ir ** 2).sum(0)); send = dict(pad=.35, bass=.03, arp=.45, horn=.55, string=.5, drum=.22, bell=.9); dry = np.zeros((N, 2)); wet = np.zeros((N, 2)); duck = np.ones(N)
    for b in range(8, 32):
        for at in ((0, 2.5) if b >= 16 else (0,)): i = (int((b * BAR + at * BEAT) * SR) + np.arange(int(.35 * SR))) % N; duck[i] = np.minimum(duck[i], 1 - .38 * np.exp(-np.arange(len(i)) / SR * 11))
    level = dict(pad=1.45, bass=.72, arp=2.0, horn=1., string=2.6, drum=.95, bell=2.)
    for k, x in mix.items():
        x = x * level[k]
        if k in ('pad', 'bass', 'arp', 'string'): x = x * duck[:, None]
        dry += x; wet += x * send[k]
    wet = np.fft.irfft(np.fft.rfft(wet, axis=0) * np.fft.rfft(np.pad(ir, ((0, N - ln), (0, 0))), axis=0), N, axis=0) # circular, so the room also loops
    o = dry + wet * .55; o = np.fft.irfft(np.fft.rfft(o, axis=0) * (np.fft.rfftfreq(N, 1 / SR) > 28)[:, None], N, axis=0); o = o / np.percentile(np.abs(o), 99.7) * .60; o = np.tanh(o * 1.05) / np.tanh(1.05) * .88
    w = wave.open(out, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(o, -1, 1) * 32767).astype('<i2').tobytes()); w.close(); print('%.1f s' % (N / SR), {k: round(float(np.sqrt((x ** 2).mean())), 4) for k, x in mix.items()})
    for s in range(0, BARS, 4): y = o[int(s * BAR * SR):int((s + 4) * BAR * SR)]; print('bars %2d-%2d  loudness %.1f dB  peak %.2f' % (s, s + 4, 20 * np.log10(np.sqrt((y ** 2).mean())), np.abs(y).max()))
    print('seam', np.abs(o[0] - o[-1]).max().round(4), 'usual step', np.abs(np.diff(o[:, 0])).mean().round(4))
if __name__ == '__main__': main(sys.argv[1] if len(sys.argv) > 1 else 'music.wav')
