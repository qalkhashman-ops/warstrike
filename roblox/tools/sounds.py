#!/usr/bin/env python3
"""Puts every sound of the game into one file, because Roblox counts uploads, and writes down where each one is. Also makes the music.

    python3 roblox/tools/sounds.py          (needs numpy, scipy and ffmpeg)

Writes roblox/sound/sfx.ogg, music.ogg and roblox/src/shared/Sounds.json (start and length in seconds)."""
import json, os, subprocess
import numpy as np
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); SR = 44100; OUT = os.path.join(ROOT, 'roblox/sound'); parts, at, t = [], {}, int(.25 * SR); parts.append(np.zeros((t, 2), np.float32))
for f in sorted(os.listdir(os.path.join(ROOT, 'sound'))):
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(ROOT, 'sound', f), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-'], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2); gap = np.zeros((int(.3 * SR), 2), np.float32)
    at[f[:-4]] = [round(t / SR, 4), round(len(x) / SR, 4)]; parts += [x, gap]; t += len(x) + len(gap)
raw = np.concatenate(parts); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', os.path.join(OUT, 'sfx.ogg')], input=raw.tobytes(), check=True)
json.dump(at, open(os.path.join(ROOT, 'roblox/src/shared/Sounds.json'), 'w'), separators=(',', ':')); print(len(at), 'sounds, %.0f s' % (t / SR))
import music; music.main('/tmp/music.wav'); subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/music.wav', '-c:a', 'libvorbis', '-q:a', '6', os.path.join(OUT, 'music.ogg')], check=True)
