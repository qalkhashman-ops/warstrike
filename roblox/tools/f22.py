#!/usr/bin/env python3
"""The F-22 of the Roblox version: packs roblox/models/F22_Raptor.glb (moving flaps, gold-coated canopy, cockpit (the model's pilot stays out: no other jet has one), gear doors, weapon bays with missiles).
Runs after assets.py and gear.py on every publish and replaces the F-22 they made. Writes roblox/out/hero_f22.glb, jet_f22.glb and their entries in Meta.json.

    python3 roblox/tools/f22.py          (needs numpy and Pillow)"""
import io, json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A, jets as J
FLIP = np.diag([-1., 1., -1.]) # the file's nose points to +Z, the game's to -Z
MOVES = dict(LeadingEdgeFlap='lef', Flaperon='flap', Aileron='ail', Stabilator='elev', Rudder='rud', Nozzle='noz')
def turn(q): x, y, z, w = q; return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def main():
    g, b = A.read(os.path.join(A.ROOT, 'roblox/models/F22_Raptor.glb')); N = g['nodes']; at = {}; up = {}; parts = {}
    def walk(i, R, t):
        n = N[i]; t = t + R @ np.array(n.get('translation', [0, 0, 0]), float); R = R @ turn(n.get('rotation', [0, 0, 0, 1])); at[n['name']] = (R, t) # folded parts are stored shrunk to nothing: their size is ignored here
        for p in g['meshes'][n['mesh']]['primitives'] if 'mesh' in n else []:
            a = p['attributes']; parts.setdefault(n['name'], []).append((p['material'], A.acc(g, b, a['POSITION']) @ R.T + t, A.acc(g, b, a['NORMAL']) @ R.T, A.acc(g, b, a['TEXCOORD_0']) if 'TEXCOORD_0' in a else np.zeros((g['accessors'][a['POSITION']]['count'], 2)), A.acc(g, b, p['indices']).astype(int).reshape(-1)))
        for c in n.get('children', []): walk(c, R, t)
    for r in g['scenes'][0]['nodes']: walk(r, np.eye(3), np.zeros(3))
    opened = {} # how far each door turns, from the last key of its animation
    for an in g['animations']:
        for ch in an['channels']:
            if ch['target']['path'] == 'rotation': q = A.acc(g, b, an['samplers'][ch['sampler']]['output']); q = q[np.argmax(np.abs(q[:, 3] - 1))] if 'Door' in N[ch['target']['node']]['name'] else q[-1]; s = np.linalg.norm(q[:3]); opened[N[ch['target']['node']]['name']] = (q[:3] / max(s, 1e-9), 2 * np.arctan2(s, q[3]))
    F = np.concatenate([p[1] for n in ('Fuselage', 'Stabilator_L', 'Nozzle_L', 'Rudder_L') for p in parts[n]]) @ FLIP; lo, hi = F.min(0), F.max(0); k = 18.9 / (hi[2] - lo[2]); mid = np.array([0, 0, (lo[2] + hi[2]) / 2]); fix = lambda v: (v @ FLIP - mid) * k
    def pic(i): v = g['bufferViews'][g['images'][g['textures'][i]['source']]['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(b[o:o + v['byteLength']])).convert('RGB')
    base, orm, nrm = pic(0), pic(2), pic(1); mp = os.path.join(A.ROOT, 'roblox/src/shared/Meta.json'); META = json.load(open(mp)); META.setdefault('hero', {})
    for kind, W in (('hero', 4096), ('jets', 1024)): META[kind]['f22'] = pack(kind, W, base, orm, nrm, pic(3), parts, at, opened, fix)
    for l, n in zip(META['gear']['f22']['legs'], ('Gear_Nose', 'Gear_Main_R', 'Gear_Main_L')): l['p'] = A.r5(fix(at[n][1])) # the legs hang where the model has its hinges
    json.dump(META, open(mp, 'w'), separators=(',', ':'))
def pack(kind, W, base, orm, nrm, screen, parts, at, opened, fix):
    O = J.flat(orm, W); C = A.lin(J.flat(base, W)).astype(np.float32) * (.45 + .55 * O[..., :1]); pc, pm, pn = J.finish('f22', C, O, J.flat(nrm, W), J.occlusion('f22', W), np.ones((W, W), np.uint8)); half = min(W, 2048)
    G = A.Glb(); G.reach = 30; hull = G.material('hull', G.image(pc, 91), G.image(J.size_to(pm, half), 86), G.image(J.size_to(pn, half), 91)); gold = G.material('glass', factor=(.89, .55, .2, 1), rough=.1); mfd = G.material('screen', G.image(screen.resize((256, 256)), 92), rough=.3); meta = {}
    def put(name, nodes, mat, pick=lambda mt: mt == 0, **ex):
        ps = [p for n in nodes for p in parts[n] if pick(p[0])]; off = np.cumsum([0] + [len(p[1]) for p in ps[:-1]]); A.put(G, meta, name, fix(np.concatenate([p[1] for p in ps])), np.concatenate([p[2] for p in ps]) @ FLIP, np.concatenate([p[3] for p in ps]), np.concatenate([p[4] + o for p, o in zip(ps, off)]), mat, **ex)
    put('body', ['Fuselage', 'Cockpit', 'GearWell_Nose', 'GearWell_Main_L', 'GearWell_Main_R'], hull, n='body'); put('body_screen', ['Cockpit'], mfd, lambda mt: mt == 3, n='body'); put('body_glass', ['Canopy'], gold, lambda mt: mt == 2, n='body', g=2)
    put('shots', [f'AIM120_{s}{i}' for s in 'LR' for i in (1, 2, 3)], hull, n='shots')
    for s in 'LR':
        for a, short in MOVES.items():
            n = f'{a}_{s}'; R, t = at[n if a == 'Nozzle' else n + '_Hinge']; ax = R[:, 1] if a == 'Rudder' else R[:, 0]; ax = ax @ FLIP; ax = ax * np.sign(ax[1 if a == 'Rudder' else 0]); put(short + s, [n], hull, n=short + s, p=A.r5(fix(t)), a=A.r5(ax), **({'e': A.r5(fix(at['FX_Exhaust_' + s][1]))} if a == 'Nozzle' else {}))
        for a, short in (('GearDoor_Nose', 'gdoorN'), ('GearDoor_Main', 'gdoorM'), ('BayDoor_Outer', 'bdoorO'), ('BayDoor_Inner', 'bdoorI')): ax, w = opened[f'{a}_{s}']; put(short + s, [f'{a}_{s}'], hull, n=short + s, p=A.r5(fix(at[f'{a}_{s}'][1])), a=A.r5(ax @ FLIP), o=round(float(w), 4))
    size = G.save(os.path.join(A.OUT, f'{dict(hero="hero", jets="jet")[kind]}_f22.glb')); print(f'{kind} f22 {sum(len(p[4]) // 3 for q in parts.values() for p in q)} triangles in the file, {len(meta)} parts, paint {W}, {size / 1e6:.1f} MB', flush=True); return meta
if __name__ == '__main__': main()
