#!/usr/bin/env python3
"""The jets of the Roblox version with a finish that takes light: satin paint that mirrors the sky, engraved panel lines, soft shadows in the corners (models/ao, baked by gearmaker/ao.py).
Two files per jet: hero_<jet>.glb from the full model with sharp paint, for your own jet, and jet_<jet>.glb from the small one, for everybody else.
Runs on every publish after assets.py and gear.py, and replaces the jets assets.py made.

    python3 roblox/tools/jets.py [jet ...]          (needs numpy, scipy and Pillow; a few minutes)"""
import io, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets as A
KEY = dict(skin=1, store=2, dark=3, metal=4); f4 = np.float32
# deep: how dark the paint is next to the web game's. rich: strength of its colours. gloss: roughness of the paint. sheen: how much of it is metal flake
LOOK = dict(su57=(.95, 1.30, .26, .54), f35=(.95, .75, .26, .58), f15ex=(.78, .85, .28, .48), a10=(.72, .72, .36, .30), f117=(.85, .90, .30, .52), j20=(.80, .70, .22, .58), b1b=(.95, .70, .28, .50), j36=(1.0, .65, .21, .62), ngf=(.80, .70, .22, .58), sr72=(1.0, .75, .20, .68), f22=(.62, 1.05, .36, .44))
def size_to(im, W): return im if im.width == W else im.resize((W, W), Image.LANCZOS)
def flat(im, W): return np.asarray(size_to(im.convert('RGB'), W), f4) / 255
def noise(W, seed): # broad, soft unevenness: paint is never laid on perfectly
    r = np.random.default_rng(seed); o = np.zeros((W, W), f4)
    for n, k in ((12, .5), (40, .3), (130, .2)): o += np.asarray(Image.fromarray(r.standard_normal((n, n)).astype(f4)).resize((W, W), Image.BICUBIC), f4) * k
    return o
def finish(id, C, orm, nrm, ao, mask, glow=None):
    """C: linear colour, orm: occlusion, roughness, metal, nrm: bumps, ao: open sky 0 to 1, mask: kind of surface per spot. Returns three pictures: colour, roughness with metal, bumps."""
    W = C.shape[0]; deep, rich, gloss, sheen = LOOK[id]; s = W / 2048; ao = .10 + .90 * ao; un = noise(W, 7); skin = mask <= 2
    L = (C * np.array([.2126, .7152, .0722], f4)).sum(-1); fine, wide = nd.gaussian_filter(L, .7 * s), nd.gaussian_filter(L, 4.5 * s); k = 2 * max(1, round(3 * s)) + 1; line = np.clip((nd.grey_closing(fine, (k, k)) - fine) / np.maximum(wide, .012) * 1.3 - .06, 0, .6) * skin # the gaps between the panels: dark lines that are thin. The edge of a camouflage patch is not one
    grey = L[..., None]; K = np.where(skin[..., None], np.maximum(grey + (C - grey) * rich, 0) * deep * (1 + .7 * sheen), C); K = K * (1 - .55 * line)[..., None] * (1 + .055 * un * skin)[..., None]; shut = 1 - ao; K = K * (1 - shut[..., None] * np.array([.86, .80, .70], f4)) # what is left in the corners is blue light from the sky
    mid = np.median(orm[..., 1][skin]) if skin.any() else .5; ro = np.where(skin, np.clip(gloss + (orm[..., 1] - mid) * .55 + .045 * un + .25 * line, .14, .60), orm[..., 1]); ro = ro + shut * (1 - ro) * .5; me = np.where(skin, np.clip(sheen + (orm[..., 2] - .2) * .25 - line * .5, .05, .82), orm[..., 2]) * (1 - .6 * shut); store = mask == 2; ro = np.where(store, .42 + shut * .3, ro); me = np.where(store, .12, me)
    n = nrm * 2 - 1; h = -line * 1.3 * s + nd.gaussian_filter(un, 20 * s) * .5 * s * skin; gx, gy = np.gradient(h, axis=1), np.gradient(h, axis=0); x, y = n[..., 0] * 1.5 - gx * .9, n[..., 1] * 1.5 + gy * .9; l = np.hypot(x, y); q = np.minimum(1, .75 / np.maximum(l, 1e-6)); x, y = x * q, y * q; N = np.stack([x, y, np.sqrt(np.maximum(1 - x * x - y * y, .05))], -1) * .5 + .5
    im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)); return im(A.srgb(np.clip(K, 0, 1))), im(np.stack([np.ones_like(ro), ro, me], -1)), im(N)
def occlusion(id, W): a = Image.open(os.path.join(A.ROOT, f'roblox/models/ao/{id}.png')); return np.asarray(a.resize((W, W), Image.BICUBIC), f4) / 255
def pictures(g, b, p): v = g['bufferViews'][g['images'][g['textures'][p]['source'] if 'source' in g['textures'][p] else g['textures'][p]['extensions']['EXT_texture_webp']['source']]['bufferView']]; o = v.get('byteOffset', 0); return Image.open(io.BytesIO(b[o:o + v['byteLength']]))
def jet(id, full, META):
    c = A.SPEC[id]['model']; f = os.path.join(A.ROOT, 'models', c['file']); g, b = A.read(f + ('.glb' if full else '.lite.glb')); parts = []
    for nd_ in g['nodes']:
        if nd_.get('name') == 'lod1' or 'mesh' not in nd_: continue
        assert not nd_.get('rotation') and not nd_.get('scale'), 'baked transforms expected'; t = np.array(nd_.get('translation', [0, 0, 0]), float)
        for p in g['meshes'][nd_['mesh']]['primitives']:
            a = p['attributes']; m = g['materials'][p['material']]; cls = next((s for s in ('skin', 'metal', 'dark', 'store', 'glass') if m['name'].lower().startswith(s)), 'skin'); parts.append((nd_['name'], cls, A.acc(g, b, a['POSITION']) + t, A.acc(g, b, a['NORMAL']), A.acc(g, b, a['TEXCOORD_0']), A.acc(g, b, p['indices']).astype(int).reshape(-1), t, nd_.get('extras', {})))
    allp = np.concatenate([p[2] for p in parts]); lo, hi = allp.min(0), allp.max(0); k = c['length'] / (hi[2] - lo[2]); mid = np.array([(lo[0] + hi[0]) / 2, 0, (lo[2] + hi[2]) / 2]); fix = lambda v: (v - mid) * k
    if full: m = next(m for m in g['materials'] if 'normalTexture' in m); q = m['pbrMetallicRoughness']; col, orm, nrm = pictures(g, b, q['baseColorTexture']['index']), pictures(g, b, q['metallicRoughnessTexture']['index']), pictures(g, b, m['normalTexture']['index']); W = min(col.width, 2048 if c['file'] == 'f117' else 4096)
    else: col, orm = Image.open(f + '.c.webp'), Image.open(f + '.o.webp'); v = g['bufferViews'][g['images'][0]['bufferView']]; nrm = Image.open(io.BytesIO(b[v['byteOffset']:v['byteOffset'] + v['byteLength']])); W = 1024
    C = A.lin(flat(col, W)).astype(f4); O = flat(orm, W); M = Image.new('L', (W, W), 0); dr = ImageDraw.Draw(M)
    for name, cls, P, N, T, I, t, x in parts:
        if cls in KEY and cls != 'skin':
            uv = T - np.floor(T.min(0)); uv = np.where(uv > 1.0001, uv % 1, uv)
            for q in (uv[I].reshape(-1, 3, 2) * W): dr.polygon([tuple(v) for v in q], fill=KEY[cls], outline=KEY[cls])
    M = np.asarray(M.filter(ImageFilter.MaxFilter(3))); R = O.copy()
    for cls, key in KEY.items(): # the tint and the range of roughness the web game's own shader gives each kind of surface
        m = (M == key) | ((M == 0) if cls == 'skin' else False); C[m] *= np.array(c['tint'] if cls == 'skin' else A.SHADE[cls], f4); r0, r1, m0, m1 = A.BAND[cls]; R[..., 1][m] = r0 + (r1 - r0) * A.smooth(.05, .95, O[..., 1][m]); R[..., 2][m] = m0 + (m1 - m0) * O[..., 2][m]
    pc, pm, pn = finish(id, C, R, flat(nrm, W), occlusion(id, W), M); half = min(W, 2048); G = A.Glb(); G.reach = 30; hull = G.material('hull', G.image(pc, 91), G.image(size_to(pm, half), 86), G.image(size_to(pn, half), 91)); gl = G.material('glass', factor=(.1, .1, .1, 1), rough=.1); meta = {}; names = []; [names.append(p[0]) for p in parts if p[0] not in names]
    for nm in names:
        for glass in (False, True):
            ps = [p for p in parts if p[0] == nm and (p[1] == 'glass') == glass]
            if not ps: continue
            off = np.cumsum([0] + [len(p[2]) for p in ps[:-1]]); P, N, T = (np.concatenate([p[i] for p in ps]) for i in (2, 3, 4)); I = np.concatenate([p[5] + o for p, o in zip(ps, off)]); P = fix(P); x = ps[0][7]; ex = {}
            if nm != 'body': ex = dict(p=A.r5(fix(ps[0][6])), a=A.r5(x.get('axis', [1, 0, 0])))
            if x.get('exit'): ex['e'] = A.r5(fix(np.array(x['exit'])))
            A.put(G, meta, nm + ('_glass' if glass else ''), P, N, T, I, gl if glass else hull, **({'g': 1} if glass else {}), n=nm, **ex)
    kind = 'hero' if full else 'jet'; size = G.save(os.path.join(A.OUT, f'{kind}_{id}.glb')); META['hero' if full else 'jets'][id] = meta; print(f'{kind:4} {id:6} {sum(len(p[5]) // 3 for p in parts):6} triangles {len(meta):3} parts, paint {W}, {size / 1e6:.1f} MB', flush=True)
def main(only=None):
    mp = os.path.join(A.ROOT, 'roblox/src/shared/Meta.json'); META = json.load(open(mp)); META.setdefault('hero', {})
    for id in LOOK:
        if id != 'f22' and (not only or id in only): jet(id, True, META); jet(id, False, META)
    json.dump(META, open(mp, 'w'), separators=(',', ':'))
if __name__ == '__main__': main(set(sys.argv[1:]))
