import * as THREE from 'three';
import { rng, smooth, clamp } from './state.js';
// Procedural PBR sets: albedo, normal and packed roughness (G) / metalness (B), all tileable.

function tileNoise(seed) {
  const r = rng(seed), P = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) P[i] = r();
  const at = (x, y) => P[((y & 255) << 8) | (x & 255)];
  const n = (x, y, per) => {
    const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % per) + per) % per, y0 = ((yi % per) + per) % per, x1 = (x0 + 1) % per, y1 = (y0 + 1) % per;
    const a = at(x0, y0), b = at(x1, y0), c = at(x0, y1), d = at(x1, y1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  return (u, v, f = 4, oct = 5) => { let s = 0, a = .5, t = 0; for (let i = 0; i < oct; i++) { s += n(u * f, v * f, f) * a; t += a; a *= .5; f *= 2; } return s / t; };
}
function canvasTex(data, size, srgb, aniso) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  c.getContext('2d').putImageData(new ImageData(data, size, size), 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.flipY = false;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** fn(u, v, x, y, out) fills out = {r,g,b (0-1), h, rough, metal, er,eg,eb, nx, ny} */
function pbr(size, fn, { bump = 2, emissive = false, aniso = 8 } = {}) {
  const N = size * size, A = new Uint8ClampedArray(N * 4), R = new Uint8ClampedArray(N * 4), M = new Uint8ClampedArray(N * 4);
  const E = emissive ? new Uint8ClampedArray(N * 4) : null, H = new Float32Array(N), T = new Float32Array(N * 2), o = {};
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    o.r = o.g = o.b = .5; o.h = 0; o.rough = .6; o.metal = 0; o.er = o.eg = o.eb = 0; o.nx = o.ny = 0;
    fn(x / size, y / size, x, y, o);
    const k = i * 4; A[k] = o.r * 255; A[k + 1] = o.g * 255; A[k + 2] = o.b * 255; A[k + 3] = 255;
    R[k] = 255; R[k + 1] = o.rough * 255; R[k + 2] = o.metal * 255; R[k + 3] = 255;
    H[i] = o.h; T[i * 2] = o.nx; T[i * 2 + 1] = o.ny;
    if (E) { E[k] = o.er * 255; E[k + 1] = o.eg * 255; E[k + 2] = o.eb * 255; E[k + 3] = 255; }
  }
  const s1 = size - 1;
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const dx = (H[y * size + ((x + 1) & s1)] - H[y * size + ((x - 1) & s1)]) * bump * size / 256;
    const dy = (H[((y + 1) & s1) * size + x] - H[((y - 1) & s1) * size + x]) * bump * size / 256;
    const nx = -dx + T[i * 2], ny = -dy + T[i * 2 + 1], l = 1 / Math.hypot(nx, ny, 1), k = i * 4;
    M[k] = (nx * l * .5 + .5) * 255; M[k + 1] = (ny * l * .5 + .5) * 255; M[k + 2] = (l * .5 + .5) * 255; M[k + 3] = 255;
  }
  return { map: canvasTex(A, size, true, aniso), normalMap: canvasTex(M, size, false, aniso), orm: canvasTex(R, size, false, aniso), emissiveMap: E && canvasTex(E, size, true, aniso) };
}

export const TEX = {};
export function buildTextures() {
  const n = tileNoise(7), n2 = tileNoise(91);
  // Terrain rock: a neutral detail layer, tinted per biome in the terrain shader.
  TEX.rock = pbr(512, (u, v, x, y, o) => {
    const a = n(u, v, 6, 6), b = Math.abs(n2(u, v, 5, 6) * 2 - 1), c = n2(u, v, 32, 3);
    const h = a * .6 + (1 - b) * .4, crack = smooth(.0, .06, b);
    const k = .38 + h * .5 + (c - .5) * .22; o.r = o.g = o.b = clamp(k * (.65 + .35 * crack), 0, 1);
    o.h = h * 2 + crack * .35 + c * .3; o.rough = clamp(.98 - h * .2, 0, 1);
  }, { bump: 2.6 });
  TEX.concrete = pbr(512, (u, v, x, y, o) => {
    const a = n(u, v, 4, 6), s = n2(u, v, 3, 4), g = n(u, v, 64, 2);
    const jx = Math.min(x % 128, 128 - x % 128), jy = Math.min(y % 128, 128 - y % 128), joint = smooth(0, 3, Math.min(jx, jy));
    const stain = smooth(.52, .75, s), k = (.36 + a * .2 + (g - .5) * .09) * (1 - stain * .32) * (.5 + .5 * joint);
    o.r = k * 1.02; o.g = k; o.b = k * .96; o.h = a * .5 + g * .22 + joint * .5; o.rough = .78 + a * .2;
  }, { bump: 1.6 });
  // Matte stealth composite with saw-tooth panel seams and faint wear.
  TEX.stealth = pbr(512, (u, v, x, y, o) => {
    const a = n(u, v, 4, 5), g = n2(u, v, 64, 2), saw = Math.abs(((x / 32) % 1) - .5) * 14;
    const py = (y + saw) % 128, px = (x + (Math.floor((y + saw) / 128) % 2) * 85) % 170;
    const seam = Math.min(smooth(0, 1.8, Math.min(py, 128 - py)), smooth(0, 1.6, Math.min(px, 170 - px)));
    const rv = (x % 16 === 8 && py > 7 && py < 9) ? .75 : 1, k = (.74 + (a - .5) * .2 + (g - .5) * .06) * (.62 + .38 * seam) * rv;
    o.r = k * .96; o.g = k * .985; o.b = k * 1.03; o.h = seam * .7 + g * .06; o.rough = clamp(.5 + (a - .5) * .3 + (1 - seam) * .3, 0, 1); o.metal = .18;
  }, { bump: 1.5 });
  TEX.steel = pbr(256, (u, v, x, y, o) => {
    const b = n(u * .25, v, 64, 2), a = n2(u, v, 4, 5), rust = smooth(.6, .8, a), k = .42 + (b - .5) * .3;
    o.r = k * (1 - rust) + .26 * rust; o.g = k * (1 - rust) + .16 * rust; o.b = k * (1 - rust) + .1 * rust;
    o.h = b * .4 + rust * .4; o.rough = .32 + b * .22 + rust * .4; o.metal = .9 - rust * .7;
  }, { bump: 1.2 });
  // Curtain wall: 8 x 8 panes per 32 m tile. Each pane is tilted a hair, which breaks up reflections like real glazing.
  // Lit rooms come in runs along a floor, because offices are lit by the floor and not by the window.
  const pr = rng(5), pane = Array.from({ length: 64 }, () => [pr(), pr(), pr(), pr()]), floors = Array.from({ length: 8 }, () => pr());
  const room = (cx, cy, lim) => pane[cy * 8 + (cx >> 1)][1] * .6 + floors[cy] * .5 > lim;
  TEX.glass = pbr(512, (u, v, x, y, o) => {
    const cx = x >> 6, cy = y >> 6, p = pane[cy * 8 + cx], lx = x & 63, ly = y & 63, d = n(u, v, 6, 4);
    const mull = lx < 3 || lx > 60, slab = ly < 11, edge = ly > 61;
    if (mull || edge) { o.r = .34; o.g = .36; o.b = .39; o.rough = .36; o.metal = .9; o.h = 1; return; }
    if (slab) { const k = .1 + d * .05; o.r = k * .9; o.g = k; o.b = k * 1.1; o.rough = .34; o.metal = .5; o.h = .5; return; }
    const t = .82 + p[0] * .3 - d * .12; o.r = .4 * t; o.g = .47 * t; o.b = .52 * t; o.rough = .05 + p[1] * .06 + d * .05; o.metal = .9;
    o.nx = (p[2] - .5) * .05; o.ny = (p[3] - .5) * .05;
    if (room(cx, cy, .72)) { const f = (.25 + .75 * smooth(64, 13, ly)) * (.55 + p[2] * .45); o.er = f; o.eg = f * .82; o.eb = f * .6; }
  }, { bump: 1.0, emissive: true, aniso: 16 });
  // Second tower type: stone or metal piers with recessed vertical glazing.
  TEX.pier = pbr(512, (u, v, x, y, o) => {
    const cx = x >> 6, cy = y >> 6, p = pane[cy * 8 + ((cx + 3) & 7)], lx = x & 63, ly = y & 63, d = n(u, v, 7, 5), g = n2(u, v, 48, 2);
    if (lx < 17 || lx > 58) { const k = .4 + d * .16 + (g - .5) * .07; o.r = k; o.g = k * .955; o.b = k * .89; o.rough = .78; o.metal = 0; o.h = 1.6 + g * .1; return; }
    if (ly < 15) { const k = .17 + d * .07; o.r = k; o.g = k * .97; o.b = k * .93; o.rough = .6; o.metal = .2; o.h = .7; return; }
    const t = .75 + p[0] * .4; o.r = .22 * t; o.g = .26 * t; o.b = .29 * t; o.rough = .08 + d * .06; o.metal = .85; o.nx = (p[2] - .5) * .04;
    if (room((cx + 3) & 7, cy, .7)) { const f = .35 + p[3] * .4; o.er = f; o.eg = f * .74; o.eb = f * .46; }
  }, { bump: 1.5, emissive: true, aniso: 16 });
  // Masonry blocks with punched windows for the low-rise districts.
  TEX.block = pbr(256, (u, v, x, y, o) => {
    const cx = x >> 5, cy = y >> 5, p = pane[cy * 8 + cx], lx = x & 31, ly = y & 31, a = n(u, v, 8, 4);
    if (lx > 6 && lx < 25 && ly > 8 && ly < 26) {
      o.r = .05; o.g = .06; o.b = .075; o.rough = .12; o.metal = .5; o.h = 0;
      if (p[2] > .8) { const k = .25 + p[3] * .45; o.er = k; o.eg = k * .7; o.eb = k * .38; } return;
    }
    const k = .36 + a * .26; o.r = k; o.g = k * .95; o.b = k * .87; o.h = .8 + a * .3; o.rough = .85;
  }, { bump: 1.3, emissive: true });
  TEX.water = pbr(512, (u, v, x, y, o) => { const a = n(u, v, 5, 5), b = n2(u, v, 9, 4); o.h = (1 - Math.abs(a * 2 - 1)) * 1.4 + b; }, { bump: 1.5 });
  TEX.puff = puffTexture(n, n2);
  return TEX;
}
function puffTexture(n, n2) { // R density, G self-shadow detail
  const S = 256, d = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, r = Math.hypot(u - .5, v - .5) * 2, a = n(u, v, 4, 6), b = n2(u, v, 6, 5);
    const k = clamp(smooth(1, .15, r + (a - .5) * .9) * smooth(1, .82, r) * (.55 + a * .8), 0, 1), i = (y * S + x) * 4;
    d[i] = k * 255; d[i + 1] = clamp(b * 1.3 - .1, 0, 1) * 255; d[i + 2] = a * 255; d[i + 3] = 255;
  }
  TEX.noise = canvasTex(d.slice(), S, false, 4);
  const t = canvasTex(d, S, false, 2); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
