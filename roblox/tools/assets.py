#!/usr/bin/env python3
"""Repacks WARSTRIKE's jets, ships and terrain into .glb files that Roblox's importer accepts.

    python3 roblox/tools/assets.py          (needs numpy and Pillow)

Roblox allows 20,000 triangles per mesh, one texture set per mesh and nothing longer than 2,048 studs.
It also re-centres and may turn or scale what it imports, so every file carries three tiny marker meshes
(mk_o at the origin, mk_x towards +X, mk_z towards -Z). The game reads them back to find the real position of every part.
Writes roblox/out/*.glb, and roblox/src/shared/Meta.json with the true size, centre and hinge of every part."""
import gzip, io, json, os, struct, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); OUT = os.path.join(ROOT, 'roblox', 'out'); os.makedirs(OUT, exist_ok=True)
MAXTRI = 18000
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

# ---------- reading and writing glb ----------
def read(path):
    d = open(path, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; g = json.loads(d[20:20 + n]); return g, d[28 + n:]
def acc(g, b, i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; t = np.dtype(CT[a['componentType']]); c = NC[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride') or t.itemsize * c
    raw = np.frombuffer(b, np.uint8, count=st * (a['count'] - 1) + t.itemsize * c, offset=o); idx = np.arange(a['count'])[:, None] * st + np.arange(t.itemsize * c)[None]; x = raw[idx].tobytes()
    x = np.frombuffer(x, t).reshape(a['count'], c)
    if a.get('normalized'): x = np.maximum(x / np.iinfo(t).max, -1)
    return x.astype(np.float64) if a['componentType'] != 5125 else x
class Glb:
    def __init__(s): s.b = b''; s.j = dict(asset=dict(version='2.0', generator='warstrike'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], textures=[], images=[], samplers=[dict(magFilter=9729, minFilter=9987)], accessors=[], bufferViews=[])
    def view(s, raw, target=None):
        s.b += b'\0' * (-len(s.b) % 4); v = dict(buffer=0, byteOffset=len(s.b), byteLength=len(raw)); s.b += raw
        if target: v['target'] = target
        s.j['bufferViews'].append(v); return len(s.j['bufferViews']) - 1
    def image(s, im, q=92):
        f = io.BytesIO(); im.convert('RGB').save(f, 'JPEG', quality=q); s.j['images'].append(dict(bufferView=s.view(f.getvalue()), mimeType='image/jpeg')); s.j['textures'].append(dict(source=len(s.j['images']) - 1, sampler=0)); return len(s.j['textures']) - 1
    def material(s, name, color=None, mr=None, normal=None, factor=(1, 1, 1, 1), rough=1., metal=0.):
        p = dict(baseColorFactor=list(factor), metallicFactor=1. if mr is not None else metal, roughnessFactor=1. if mr is not None else rough); m = dict(name=name, pbrMetallicRoughness=p)
        if color is not None: p['baseColorTexture'] = dict(index=color)
        if mr is not None: p['metallicRoughnessTexture'] = dict(index=mr)
        if normal is not None: m['normalTexture'] = dict(index=normal)
        s.j['materials'].append(m); return len(s.j['materials']) - 1
    def accessor(s, x, typ, ct, target, mm=False):
        a = dict(bufferView=s.view(x.tobytes(), target), componentType=ct, count=len(x), type=typ)
        if mm: a['min'] = [float(v) for v in x.min(0)]; a['max'] = [float(v) for v in x.max(0)]
        s.j['accessors'].append(a); return len(s.j['accessors']) - 1
    def mesh(s, name, P, N, T, I, mat):
        at = dict(POSITION=s.accessor(P.astype('<f4'), 'VEC3', 5126, 34962, True), NORMAL=s.accessor(N.astype('<f4'), 'VEC3', 5126, 34962), TEXCOORD_0=s.accessor(T.astype('<f4'), 'VEC2', 5126, 34962))
        I = I.reshape(-1, 1).astype('<u4' if len(P) > 65535 else '<u2'); k = s.accessor(I, 'SCALAR', 5125 if len(P) > 65535 else 5123, 34963)
        s.j['meshes'].append(dict(name=name, primitives=[dict(attributes=at, indices=k, material=mat)])); s.j['nodes'].append(dict(name=name, mesh=len(s.j['meshes']) - 1)); s.j['scenes'][0]['nodes'].append(len(s.j['nodes']) - 1)
    def save(s, path):
        m = s.material('marker', factor=(1, 0, 1, 1))
        for name, at in (('mk_o', (0, 0, 0)), ('mk_x', (s.reach, 0, 0)), ('mk_z', (0, 0, -s.reach))): # small cubes
            e = s.reach * .01; c = np.array([[x, y, z] for x in (-e, e) for y in (-e, e) for z in (-e, e)]) ; f = np.array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3]); s.mesh(name, c + np.array(at), c / np.linalg.norm(c, axis=1, keepdims=True), np.zeros((8, 2)), f, m)
        s.j['buffers'] = [dict(byteLength=len(s.b) + (-len(s.b) % 4))]; 
        for k in ('textures', 'images'):
            if not s.j[k]: del s.j[k]
        h = json.dumps(s.j, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); b = s.b + b'\0' * (-len(s.b) % 4); open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(h) + len(b)) + struct.pack('<II', len(h), 0x4E4F534A) + h + struct.pack('<II', len(b), 0x004E4942) + b)
        return len(h) + len(b) + 28
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - .055)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
r5 = lambda v: [round(float(x), 5) for x in v]
def compact(P, N, T, I):
    u, inv = np.unique(I, return_inverse=True); return P[u], N[u], T[u], inv.reshape(-1)
def put(out, meta, name, P, N, T, I, mat, **extra):
    """Adds a mesh, cut into slices along the jet if it is over Roblox's limit."""
    tri = I.reshape(-1, 3); k = -(-len(tri) // MAXTRI); order = np.argsort(P[tri].mean(1)[:, 2], kind='stable') if k > 1 else np.arange(len(tri))
    for i, part in enumerate(np.array_split(order, k)):
        p, n, t, q = compact(P, N, T, tri[part].reshape(-1)); nm = name if k == 1 else f'{name}_{i + 1}'; lo, hi = p.min(0), p.max(0); out.mesh(nm, p, n, t, q, mat); meta[nm] = dict(c=r5((lo + hi) / 2), s=r5(hi - lo), **extra)

# ---------- jets ----------
SPEC = json.loads(subprocess.run(['node', '--input-type=module', '-e', "import('%s').then(m=>console.log(JSON.stringify(m.AIRCRAFT)))" % ('file://' + os.path.join(ROOT, 'js/aircraft/index.js'))], capture_output=True, text=True, check=True).stdout)
NONCOMMERCIAL = {'typhoon', 'su35', 'f18'} # CC BY-NC-SA: they stay out of Roblox
SHADE = dict(skin=(1, 1, 1), metal=(.33, .30, .27), dark=(.33, .33, .33), store=(1, 1, 1)); BAND = dict(skin=(.50, .74, .03, .16), metal=(.27, .46, .78, .92), dark=(.5, .85, .05, .5), store=(.5, .75, .1, .3))
def jet(id, META):
    c = SPEC[id]['model']; f = os.path.join(ROOT, 'models', c['file']); g, b = read(f + '.lite.glb'); parts = []
    for nd in g['nodes']:
        if nd.get('name') == 'lod1' or 'mesh' not in nd: continue
        assert not nd.get('rotation') and not nd.get('scale'), 'baked transforms expected'; t = np.array(nd.get('translation', [0, 0, 0]), float)
        for p in g['meshes'][nd['mesh']]['primitives']:
            a = p['attributes']; cls = next((s for s in ('skin', 'metal', 'dark', 'store', 'glass') if g['materials'][p['material']]['name'].lower().startswith(s)), 'skin')
            parts.append((nd['name'], cls, acc(g, b, a['POSITION']) + t, acc(g, b, a['NORMAL']), acc(g, b, a['TEXCOORD_0']), acc(g, b, p['indices']).astype(int).reshape(-1), t, nd.get('extras', {})))
    allp = np.concatenate([p[2] for p in parts]); lo, hi = allp.min(0), allp.max(0); k = c['length'] / (hi[2] - lo[2]); mid = np.array([(lo[0] + hi[0]) / 2, 0, (lo[2] + hi[2]) / 2]); fix = lambda v: (v - mid) * k
    # one picture per jet: each kind of surface gets the tint and roughness its own shader gave it
    col = Image.open(f + '.c.webp').convert('RGB'); W = col.width; orm = np.asarray(Image.open(f + '.o.webp').convert('RGB').resize((W, W), Image.BILINEAR)) / 255.; C = lin(np.asarray(col) / 255.); mask = Image.new('L', (W, W), 0); dr = ImageDraw.Draw(mask); KEY = dict(skin=1, store=2, dark=3, metal=4)
    for name, cls, P, N, T, I, t, x in parts:
        if cls in KEY and cls != 'skin':
            uv = T - np.floor(T.min(0)); uv = np.where(uv > 1.0001, uv % 1, uv)
            for q in (uv[I].reshape(-1, 3, 2) * W): dr.polygon([tuple(v) for v in q], fill=KEY[cls], outline=KEY[cls])
    mask = np.asarray(mask.filter(ImageFilter.MaxFilter(3))); O = C.copy(); ro, me = np.zeros((W, W)), np.zeros((W, W))
    for cls, key in KEY.items():
        m = (mask == key) | ((mask == 0) if cls == 'skin' else False); tint = np.array(c['tint'] if cls == 'skin' else SHADE[cls]); O[m] = C[m] * tint; r0, r1, m0, m1 = BAND[cls]; ro[m] = r0 + (r1 - r0) * smooth(.05, .95, orm[..., 1][m]); me[m] = m0 + (m1 - m0) * orm[..., 2][m]
    G = Glb(); G.reach = 30; v = g['bufferViews'][g['images'][0]['bufferView']]; nrm = Image.open(io.BytesIO(b[v['byteOffset']:v['byteOffset'] + v['byteLength']]))
    tc = G.image(Image.fromarray((srgb(np.clip(O, 0, 1)) * 255 + .5).astype(np.uint8)), 93); tm = G.image(Image.fromarray((np.stack([np.ones_like(ro), ro, me], -1) * 255).astype(np.uint8)), 85); tn = G.image(nrm, 92)
    hull = G.material('hull', tc, tm, tn); gl = G.material('glass', factor=(.1, .1, .1, 1), rough=.1); meta = {}; names = []; [names.append(p[0]) for p in parts if p[0] not in names]
    for nm in names:
        for glass in (False, True):
            ps = [p for p in parts if p[0] == nm and (p[1] == 'glass') == glass]
            if not ps: continue
            off = np.cumsum([0] + [len(p[2]) for p in ps[:-1]]); P, N, T = (np.concatenate([p[i] for p in ps]) for i in (2, 3, 4)); I = np.concatenate([p[5] + o for p, o in zip(ps, off)]); P = fix(P); x = ps[0][7]; ex = {}
            if nm != 'body': ex = dict(p=r5(fix(ps[0][6])), a=r5(x.get('axis', [1, 0, 0])))
            if x.get('exit'): ex['e'] = r5(fix(np.array(x['exit'])))
            put(G, meta, nm + ('_glass' if glass else ''), P, N, T, I, gl if glass else hull, **({'g': 1} if glass else {}), n=nm, **ex)
    tris = sum(len(p[5]) // 3 for p in parts); size = G.save(os.path.join(OUT, f'jet_{id}.glb')); META['jets'][id] = meta; print(f'{id:8} {tris:6} triangles  {len(meta):2} parts  {size / 1e6:.1f} MB')

# ---------- ships ----------
def ships(META):
    g, b = read(os.path.join(ROOT, 'models/ships.glb')); G = Glb(); G.reach = 200; col = Image.open(os.path.join(ROOT, 'models/ships.c.webp')); nrm = Image.open(os.path.join(ROOT, 'models/ships.n.webp')); m = G.material('ship', G.image(col, 90), None, G.image(nrm, 88), rough=.88)
    for nd in g['nodes']:
        if nd['name'].startswith('cvn'): continue # your own carrier belongs to the ocean map
        meta = META['ships'].setdefault(nd['name'].split('_')[0], {}); p = g['meshes'][nd['mesh']]['primitives'][0]; a = p['attributes']; put(G, meta, nd['name'], acc(g, b, a['POSITION']), acc(g, b, a['NORMAL']), acc(g, b, a['TEXCOORD_0']), acc(g, b, p['indices']).astype(int).reshape(-1), m)
    print('ships    %.1f MB' % (G.save(os.path.join(OUT, 'ships.glb')) / 1e6))

# ---------- the land ----------
N = 2048; SIZE = 61440.; HALF = SIZE / 2; CELL = SIZE / (N - 1); M = 512; TILES = 8; UNIT = 16. # one file unit is 16 metres
def heights():
    b = np.frombuffer(gzip.decompress(open(os.path.join(ROOT, 'world/height.bin'), 'rb').read()), np.uint8); z = b[:N * N].astype(np.int32) | b[N * N:2 * N * N].astype(np.int32) << 8; d = ((z >> 1) ^ -(z & 1)).reshape(N, N)
    return np.cumsum(np.cumsum(d, 0), 1) * .1 - 400 # undoes the two-way prediction
def land(META):
    H = heights(); g = np.linspace(0, N - 1, M + 1); i = np.minimum(g.astype(int), N - 2); f = g - i; A = H[np.ix_(i, i)] * np.outer(1 - f, 1 - f) + H[np.ix_(i, i + 1)] * np.outer(1 - f, f) + H[np.ix_(i + 1, i)] * np.outer(f, 1 - f) + H[np.ix_(i + 1, i + 1)] * np.outer(f, f)
    A = np.maximum(A, -60); np.save('/tmp/ws_heights.npy', A); step = SIZE / M; gz, gx = np.gradient(A, step); NR = np.stack([-gx, np.ones_like(A), -gz], -1); NR /= np.linalg.norm(NR, axis=-1, keepdims=True)
    light = np.asarray(Image.open(os.path.join(ROOT, 'world/light.webp')).convert('L')) / 255.; vis, ao = light[:, :N], light[:, N:]; up = lambda a: np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((4096, 4096), Image.BILINEAR)) / 255.
    sat = lin(np.asarray(Image.open(os.path.join(ROOT, 'world/sat.webp')).convert('RGB')) / 255.); ve = np.clip((sat[..., 1] - sat[..., 0] * 1.02) * 14, 0, 1)[..., None]; sat = sat * (1 - ve) + np.maximum(sat, sat[..., 1:2] * np.array([.78, 0, .36])) * .8 * ve
    sat *= ((.55 + .45 * up(ao)) * (.72 + .28 * up(vis)))[..., None]; pic = Image.fromarray((srgb(np.clip(sat * 1.12, 0, 1)) * 255 + .5).astype(np.uint8)); px = 4096 // TILES; n = M // TILES; files = {}
    gr = np.asarray(Image.open(os.path.join(ROOT, 'world/grass.jpg')).convert('L').resize((1024, 1024), Image.LANCZOS)) / 255.; gr = (gr - gr.mean()) * .30; q = np.arange(n + 1); quad = np.array([[j * (n + 1) + k, (j + 1) * (n + 1) + k, j * (n + 1) + k + 1, j * (n + 1) + k + 1, (j + 1) * (n + 1) + k, (j + 1) * (n + 1) + k + 1] for j in range(n) for k in range(n)]).reshape(-1)
    for tz in range(TILES):
        for tx in range(TILES):
            a = A[tz * n:(tz + 1) * n + 1, tx * n:(tx + 1) * n + 1]
            if a.max() < .5: continue
            key = f'land_{tz // 4}{tx // 4}'; G = files.get(key) or files.setdefault(key, Glb()); G.reach = SIZE / UNIT / 2; xs = (-HALF + (tx * n + q) * step) / UNIT; zs = (-HALF + (tz * n + q) * step) / UNIT; X, Z = np.meshgrid(xs, zs); P = np.stack([X, a / UNIT, Z], -1).reshape(-1, 3)
            e = 4; box = (tx * px - e, tz * px - e, (tx + 1) * px + e, (tz + 1) * px + e); im = pic.crop((max(box[0], 0), max(box[1], 0), min(box[2], 4096), min(box[3], 4096))); w = im.width, im.height; u0, v0 = (tx * px - max(box[0], 0)) / w[0], (tz * px - max(box[1], 0)) / w[1]; T = np.stack(np.meshgrid(u0 + q / n * px / w[0], v0 + q / n * px / w[1]), -1).reshape(-1, 2)
            im = np.asarray(im.resize((1024, 1024), Image.LANCZOS)) / 255.; im = Image.fromarray((np.clip(im * (1 + gr[..., None]), 0, 1) * 255).astype(np.uint8)); name = f't{tx}{tz}'; put(G, META['land'].setdefault(key, {}), name, P, NR[tz * n:(tz + 1) * n + 1, tx * n:(tx + 1) * n + 1].reshape(-1, 3), T, quad, G.material(name, G.image(im, 86), rough=.95))
    for k, G in files.items(): print(k, '%.1f MB' % (G.save(os.path.join(OUT, k + '.glb')) / 1e6), len(META['land'][k]), 'tiles')
    return H, A

# ---------- numbers the game logic needs ----------
AB = ''.join(chr(c) for c in range(35, 127) if chr(c) not in '\\]')  # 90 safe characters
def text(A): # heights in steps of half a metre, as differences to the left neighbour: one character if small, three if not
    q = np.round((A + 60) * 2).astype(int); o = []
    for row in q:
        prev = 0
        for v in row:
            d = int(v) - prev; prev = int(v)
            if -44 <= d <= 43: o.append(AB[d + 44])
            else: o.append(AB[89] + AB[(v // 90)] + AB[v % 90])
    return ''.join(o)
def data(H, A):
    w = json.load(open(os.path.join(ROOT, 'world/world.json'))); d = open(os.path.join(ROOT, 'world/buildings.bin'), 'rb').read(); n = struct.unpack('<I', d[:4])[0]; S = w['sites'] + w['groups']; keep = {t['b'] for t in w['targets'] if t['b'] >= 0}; rows = []
    def h(x, z):
        u, v = np.clip([(x + HALF) / SIZE * M, (z + HALF) / SIZE * M], 0, M - .001); i, j = int(u), int(v); u -= i; v -= j; a, b, c, e = A[j, i], A[j, i + 1], A[j + 1, i], A[j + 1, i + 1]; return a + (b - a) * u + (c - a) * v if u + v < 1 else e + (c - e) * (1 - u) + (b - e) * (1 - v)
    for i in range(n):
        gi, ty, tint, shade, x, z, bw, bd, bh, rot, base = struct.unpack('<BBBBhhhhhhH', d[4 + i * 18:22 + i * 18]); s = w['sites'][gi] if gi < len(w['sites']) else w['groups'][gi]; x, z = s['x'] + x / 10, s['z'] + z / 10; bw, bd, bh = bw / 10, bd / 10, bh / 10; base /= 10
        if ty in (14, 16, 19): continue
        y = (s['h'] if 'h' in s else h(x, z)) + base; rows.append((i in keep, bw * bd * bh * (3 if ty in (2, 3, 4, 5, 15) else 1), i, ty, tint, shade, x, z, y, bw, bd, bh, rot / 5000))
    rows.sort(key=lambda r: (not r[0], -r[1])); rows = rows[:5200]; B = [f'{r[2] if r[0] else -1},{r[3]},{r[4]},{r[5]},{r[6]:.0f},{r[7]:.0f},{r[8]:.0f},{max(r[9], 4):.0f},{max(r[10], 4):.0f},{max(r[11], 3):.0f},{r[12]:.2f}' for r in rows]
    return dict(heights=text(A), buildings=';'.join(B), sites=w['sites'], pads=w['pads'], targets=w['targets'])
if __name__ == '__main__':
    META = dict(jets={}, ships={}, land={})
    for id in SPEC:
        if id not in NONCOMMERCIAL and id != 'ucav': jet(id, META) # the drone is a small J-36
    ships(META); H, A = land(META); D = data(H, A); json.dump(META, open(os.path.join(ROOT, 'roblox/src/shared/Meta.json'), 'w'), separators=(',', ':')); json.dump(D, open(os.path.join(ROOT, 'roblox/src/shared/World.json'), 'w'), separators=(',', ':')); print('heights', len(D['heights']), 'buildings', len(D['buildings']))
