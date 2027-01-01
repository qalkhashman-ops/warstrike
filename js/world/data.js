import * as THREE from 'three';
import { G } from '../core/state.js';

/* The theater: 61 km of eroded terrain, its satellite photo, street maps and building list, all made offline (see README). */
export const N = 2048, SIZE = 61440, CELL = SIZE / (N - 1), HALF = SIZE / 2;
export const W = { sites: [], pads: [], targets: [], H: null, tex: {} };
export const siteById = id => W.sites.find(s => s.id === id);

const get = async (u, kind) => { u = u.includes('/') ? u : 'world/' + u; const r = await fetch(u); if (!r.ok) throw new Error(`could not load ${u}`); return r[kind](); };
async function picture(u, { max = 4096, srgb = false, wrap = THREE.ClampToEdgeWrapping, red = false, aniso = 4 } = {}) {
  const blob = await get(u, 'blob'); let b = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if (b.width > max) { const s = await createImageBitmap(b, { resizeWidth: max, resizeHeight: Math.round(b.height * max / b.width), resizeQuality: 'medium' }); b.close(); b = s; }
  const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = wrap; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (red) { t.format = THREE.RedFormat; t.unpackAlignment = 1; }
  t.needsUpdate = true; t.onUpdate = () => { b.close?.(); t.onUpdate = null; }; return t;
}
/** The big ground pictures, squeezed into the graphics chip's own format: four times the pixels for half the memory. Machines that cannot read either format get a smaller ordinary picture. */
export async function packed(name, o) {
  const X = G.renderer.extensions, etc = X.has('WEBGL_compressed_texture_etc'), bc = !etc && X.has('WEBGL_compressed_texture_s3tc_srgb') && !name.includes('/'); if (G.debug && !W.chip) console.info('CHIP', W.chip = etc ? 'etc2' : bc ? 'bc1' : 'plain'); if (!etc && !bc) return picture(name + '.webp', o);
  try {
    const raw = await get(name + (etc ? '.etc' : '.bc1'), 'arrayBuffer'), s = new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))), b = await s.arrayBuffer(), d = new DataView(b), w = d.getUint32(4, true), h = d.getUint32(8, true), n = d.getUint32(12, true), M = [];
    for (let i = 0, p = 16; i < n; i++) { const W_ = Math.max(1, w >> i), H_ = Math.max(1, h >> i), l = Math.ceil(W_ / 4) * Math.ceil(H_ / 4) * 8; if (W_ <= (o.max || 16384)) { if (d.getUint8(3) !== 50) { M.push({ data: new Uint8Array(b, p, l), width: W_, height: H_ }); p += l; continue; } const k = l >> 3, a = new Uint32Array(b, p, k * 2), q = new Uint32Array(k * 2); for (let j = 0, e = 0; j < k; j++) { q[e++] = a[j]; q[e++] = a[k + j]; } M.push({ data: new Uint8Array(q.buffer), width: W_, height: H_ }); } p += l; } // stored as all colours, then all patterns, because that packs smaller
    const t = new THREE.CompressedTexture(M, M[0].width, M[0].height, etc ? THREE.RGB_ETC2_Format : THREE.RGB_S3TC_DXT1_Format, THREE.UnsignedByteType, THREE.UVMapping, o.wrap || THREE.ClampToEdgeWrapping, o.wrap || THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearMipmapLinearFilter, o.aniso || 4, o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace);
    t.needsUpdate = true; t.onUpdate = () => { for (const m of t.mipmaps) m.data = null; t.onUpdate = null; }; return t;
  } catch (e) { console.info('no packed', name, e.message); return picture(name + '.webp', o); }
}
export const loadPicture = picture;
async function heights() {
  const raw = await get('height.bin', 'arrayBuffer'), s = new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))), b = new Uint8Array(await s.arrayBuffer()), K = N * N, H = W.H = new Float32Array(K), a = new Int32Array(N); let p = new Int32Array(N);
  for (let j = 0, k = 0; j < N; j++) { let left = 0, diag = 0; for (let i = 0; i < N; i++, k++) { const z = b[k] | b[K + k] << 8, d = z >> 1 ^ -(z & 1), up = p[i]; left = a[i] = j === 0 ? d + left : i === 0 ? d + up : d + left + up - diag; diag = up; H[k] = left * .1 - 400; } p.set(a); }
}
async function planes(u) { // a grey picture with two maps side by side
  const b = await createImageBitmap(await get(u, 'blob')), w = b.width, h = b.height, c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close();
  const n = h, o = [new Uint8Array(n * n), new Uint8Array(n * n)], R = 256; for (let y = 0; y < n; y += R) { const L = g.getImageData(0, y, w, Math.min(R, n - y)).data; for (let j = 0, k = y * n, q = 0; j < Math.min(R, n - y); j++) { for (let i = 0; i < n; i++, q += 4) o[0][k + i] = L[q]; for (let i = 0; i < n; i++, q += 4) o[1][k + i] = L[q]; k += n; } } return o;
}
/** Bakes the ground textures: surface direction, sunlight and sky openness; and water depth, distance to the shore, woods and conifers. */
async function ground() {
  const [vis, ao] = await planes('light.webp'), [sdf, wood] = await planes('cover.webp'), [con, dep] = await planes('cover2.webp'), H = W.H, o = new Uint8Array(N * N * 4), sh = new Uint8Array(N * N * 4), i2 = 1 / (2 * CELL); W.sdf = sdf; W.wood = wood;
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    const x0 = i ? -1 : 0, x1 = i < N - 1 ? 1 : 0, z0 = j ? -N : 0, z1 = j < N - 1 ? N : 0, nx = (H[k + x0] - H[k + x1]) * i2, nz = (H[k + z0] - H[k + z1]) * i2, l = 1 / Math.sqrt(nx * nx + nz * nz + 1), q = k * 4, m = (j >> 1) * (N >> 1) + (i >> 1);
    o[q] = (nx * l * .5 + .5) * 255; o[q + 1] = (nz * l * .5 + .5) * 255; o[q + 2] = vis[k]; o[q + 3] = ao[k]; sh[q] = dep[m]; sh[q + 1] = sdf[k]; sh[q + 2] = wood[k]; sh[q + 3] = con[m];
  }
  const mk = d => { const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 4; t.needsUpdate = true; return t; };
  W.tex.info = mk(o); W.tex.shore = mk(sh); W.tex.shore.anisotropy = 2;
  const h = W.tex.height = new THREE.DataTexture(H, N, N, THREE.RedFormat, THREE.FloatType); h.minFilter = h.magFilter = THREE.NearestFilter; h.needsUpdate = true;
}
export async function loadWorld(q, onProgress) {
  let done = 0; const T = W.tex, tick = p => p.then(v => { onProgress?.(++done / 18); return v; }), rep = THREE.RepeatWrapping, sm = q.lite ? 2048 : 4096;
  const [meta, , bld, trees] = await Promise.all([tick(get('world.json', 'json')), tick(heights()), tick(get('buildings.bin', 'arrayBuffer')), tick(get('trees.bin', 'arrayBuffer')),
    tick(packed('sat', { max: sm * 2, srgb: true, wrap: THREE.MirroredRepeatWrapping, aniso: 4 })).then(t => { T.sat = t; }), tick(packed('atlas', { max: sm * 2, srgb: true, aniso: 4 })).then(t => { T.atlas = t; }), tick(picture('shade.webp', { max: sm, red: true })).then(t => { T.shade = t; }),
    tick(picture('rock.jpg', { wrap: rep, aniso: 2 })).then(t => { T.rock = t; }), tick(picture('grass.jpg', { wrap: rep, aniso: 2 })).then(t => { T.grass = t; }), tick(picture('canopy.jpg', { wrap: rep, aniso: 2 })).then(t => { T.canopy = t; }), tick(picture('trees.webp', { max: q.lite ? 1280 : 2560 })).then(t => { T.trees = t; }), tick(picture('trees2.webp', { max: q.lite ? 1280 : 2560 })).then(t => { T.trees2 = t; }),
    tick(picture('puff1.jpg', { max: q.lite ? 1024 : 2048 })).then(t => { T.puff1 = t; }), tick(picture('puff2.jpg', { max: q.lite ? 1024 : 2048 })).then(t => { T.puff2 = t; }), tick(picture('boom.jpg')).then(t => { T.boom = t; }),
    tick(picture('street.webp', { max: 2048 })).then(t => { T.street = t; }), tick(get('lamps.bin', 'arrayBuffer')).then(b => { W.lamps = b; }), tick(get('paths.bin', 'arrayBuffer')).then(b => { W.paths = b; })]);
  Object.assign(W, { sites: meta.sites, pads: meta.pads, targets: meta.targets, roads: meta.roads, groups: meta.groups, buildings: bld, trees }); for (const s of W.sites) { s.ca = Math.cos(s.ang); s.sa = Math.sin(s.ang); } await ground(); G.W = W;
}
/** Site-local (u along the runway or main street, v across) to world. */
export const siteWorld = (s, u, v) => [s.x + u * s.ca - v * s.sa, s.z + u * s.sa + v * s.ca];
