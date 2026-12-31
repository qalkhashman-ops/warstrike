import * as THREE from 'three';
import { G } from '../core/state.js';

/* The theater: 61 km of eroded terrain, its satellite photo, street maps and building list, all made offline (see README). */
export const N = 2048, SIZE = 61440, CELL = SIZE / (N - 1), HALF = SIZE / 2;
export const W = { sites: [], pads: [], targets: [], H: null, tex: {} };
export const siteById = id => W.sites.find(s => s.id === id);

const get = async (u, kind) => { const r = await fetch('world/' + u); if (!r.ok) throw new Error(`could not load world/${u}`); return r[kind](); };
async function picture(u, { max = 4096, srgb = false, wrap = THREE.ClampToEdgeWrapping, red = false, aniso = 4 } = {}) {
  const blob = await get(u, 'blob'); let b = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if (b.width > max) { const s = await createImageBitmap(b, { resizeWidth: max, resizeHeight: Math.round(b.height * max / b.width), resizeQuality: 'medium' }); b.close(); b = s; }
  const t = new THREE.Texture(b); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.wrapS = t.wrapT = wrap; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (red) { t.format = THREE.RedFormat; t.unpackAlignment = 1; }
  t.needsUpdate = true; t.onUpdate = () => { b.close?.(); t.onUpdate = null; }; return t;
}
export const loadPicture = picture;
async function heights() {
  const raw = await get('height.bin', 'arrayBuffer'), s = new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))), b = new Uint8Array(await s.arrayBuffer()), K = N * N, H = W.H = new Float32Array(K), a = new Int32Array(N); let p = new Int32Array(N);
  for (let j = 0, k = 0; j < N; j++) { let left = 0, diag = 0; for (let i = 0; i < N; i++, k++) { const z = b[k] | b[K + k] << 8, d = z >> 1 ^ -(z & 1), up = p[i]; left = a[i] = j === 0 ? d + left : i === 0 ? d + up : d + left + up - diag; diag = up; H[k] = left * .1 - 400; } p.set(a); }
}
async function light() { // baked sun visibility on the left half, sky openness on the right
  const b = await createImageBitmap(await get('light.webp', 'blob')), c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(b.width, b.height) : Object.assign(document.createElement('canvas'), { width: b.width, height: b.height }), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close();
  const L = g.getImageData(0, 0, N * 2, N).data, H = W.H, o = new Uint8Array(N * N * 4), sh = new Uint8Array(N * N * 2), i2 = 1 / (2 * CELL);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    const x0 = i ? -1 : 0, x1 = i < N - 1 ? 1 : 0, z0 = j ? -N : 0, z1 = j < N - 1 ? N : 0, nx = (H[k + x0] - H[k + x1]) * i2, nz = (H[k + z0] - H[k + z1]) * i2, l = 1 / Math.sqrt(nx * nx + nz * nz + 1), q = k * 4, h = H[k];
    o[q] = (nx * l * .5 + .5) * 255; o[q + 1] = (nz * l * .5 + .5) * 255; o[q + 2] = L[(j * N * 2 + i) * 4]; o[q + 3] = L[(j * N * 2 + i + N) * 4];
    sh[k * 2] = h < 0 ? Math.sqrt(Math.min(-h / 60, 1)) * 255 : 0; sh[k * 2 + 1] = Math.max(0, Math.min(255, 127.5 + h * 16));
  }
  const mk = (d, fmt, al) => { const t = new THREE.DataTexture(d, N, N, fmt); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.unpackAlignment = al; t.anisotropy = 4; t.needsUpdate = true; return t; };
  W.tex.info = mk(o, THREE.RGBAFormat, 4); W.tex.info.anisotropy = 8; W.tex.shore = mk(sh, THREE.RGFormat, 2);
  const h = W.tex.height = new THREE.DataTexture(H, N, N, THREE.RedFormat, THREE.FloatType); h.minFilter = h.magFilter = THREE.NearestFilter; h.needsUpdate = true;
}
export async function loadWorld(q, onProgress) {
  let done = 0; const T = W.tex, tick = p => p.then(v => { onProgress?.(++done / 11); return v; }), rep = THREE.RepeatWrapping, sm = q.lite ? 2048 : 4096;
  const [meta, , bld] = await Promise.all([tick(get('world.json', 'json')), tick(heights()), tick(get('buildings.bin', 'arrayBuffer')),
    tick(picture('sat.webp', { max: sm, srgb: true, wrap: THREE.MirroredRepeatWrapping, aniso: 8 })).then(t => { T.sat = t; }), tick(picture('atlas.webp', { max: sm, srgb: true, aniso: 8 })).then(t => { T.atlas = t; }), tick(picture('shade.webp', { max: sm, red: true })).then(t => { T.shade = t; }),
    tick(picture('rock.jpg', { wrap: rep })).then(t => { T.rock = t; }), tick(picture('sand.jpg', { wrap: rep })).then(t => { T.sand = t; }),
    tick(picture('puff1.jpg', { max: q.lite ? 1024 : 2048 })).then(t => { T.puff1 = t; }), tick(picture('puff2.jpg', { max: q.lite ? 1024 : 2048 })).then(t => { T.puff2 = t; }), tick(picture('boom.jpg')).then(t => { T.boom = t; })]);
  Object.assign(W, { sites: meta.sites, pads: meta.pads, targets: meta.targets, roads: meta.roads, buildings: bld }); for (const s of W.sites) { s.ca = Math.cos(s.ang); s.sa = Math.sin(s.ang); } await light(); G.W = W;
}
/** Site-local (u along the runway or main street, v across) to world. */
export const siteWorld = (s, u, v) => [s.x + u * s.ca - v * s.sa, s.z + u * s.sa + v * s.ca];
