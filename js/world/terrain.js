import * as THREE from 'three';
import { G, clamp, lerp, smooth, rng } from '../core/state.js';
import { WORLD, SITES } from '../config.js';
import { TEX } from '../core/textures.js';
import { lit } from '../core/shadows.js';

const S = WORLD.size, HALF = S / 2; let N = 320, CELL = S / N, H = null;
export const BLOCK = 150, ROAD = 26;   // city street grid, shared with city.js

// ---------- height field ----------
const P = new Float32Array(65536); { const r = rng(1337); for (let i = 0; i < 65536; i++) P[i] = r(); }
function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = P[((yi & 255) << 8) | (xi & 255)], b = P[((yi & 255) << 8) | ((xi + 1) & 255)], c = P[(((yi + 1) & 255) << 8) | (xi & 255)], d = P[(((yi + 1) & 255) << 8) | ((xi + 1) & 255)];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y, o) => { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += vn(x, y) * a; x = x * 2.03 + 11.3; y = y * 2.03 + 5.7; a *= .5; } return s; };
const ridge = (x, y, o) => { let s = 0, a = .5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(vn(x, y) * 2 - 1); n *= n * w; w = clamp(n * 1.8, 0, 1); s += n * a; x = x * 2.05 + 3.1; y = y * 2.05 + 9.2; a *= .5; } return s; };
function rawHeight(x, z) {
  const wx = x + (fbm(x / 2600, z / 2600, 3) - .5) * 1500, wz = z + (fbm(x / 2600 + 40, z / 2600 + 17, 3) - .5) * 1500;
  const d = Math.hypot(wx / 13200, wz / 11200), land = smooth(1.06, .72, d + (fbm(x / 3400 + 9, z / 3400, 4) - .5) * .5);
  // A central spine separates the two sides, with a second massif in the north.
  const spine = Math.exp(-(((wx - wz * .12) / 2300) ** 2)) * smooth(6500, 2600, z);
  const north = Math.exp(-(((z + 8200) / 2500) ** 2)) * .8, mask = clamp(spine + north, 0, 1);
  let h = -70 + land * 120 + (fbm(x / 1500, z / 1500, 5) - .4) * 150 * land;
  h += ridge(wx / 3100 + 3, wz / 3100, 6) * (1900 * mask + 190) * land;
  h += (ridge(x / 640 + 8, z / 640, 4) - .32) * (170 * mask + 26) * land; // gullies and crags
  const inlet = smooth(900, 250, Math.abs(z - 4600 - Math.sin(x / 1700) * 700)) * smooth(4600, 2600, Math.abs(x + 2400)); // a strait to fly down
  return lerp(h, -45, inlet * .95);
}
function siteHeight(x, z, h) {
  for (const s of SITES) { const d = Math.hypot(x - s.x, z - s.z), R = s.r + CELL * 1.6; if (d < R + s.r * .8 + 300) h = lerp(s.h, h, smooth(R, R + s.r * .7 + 250, d)); }
  return h;
}
export function heightAt(x, z) {
  const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL; if (fx < 0 || fz < 0 || fx >= N || fz >= N) return -70;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * (N + 1) + i, a = H[k], b = H[k + 1], c = H[k + N + 1], d = H[k + N + 2];
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); // exactly the rendered triangle
}
export const surfaceAt = (x, z) => Math.max(0, heightAt(x, z));
export function normalAt(x, z, out) { const e = 40; return out.set(heightAt(x - e, z) - heightAt(x + e, z), e * 2, heightAt(x, z - e) - heightAt(x, z + e)).normalize(); }

export function buildTerrain(q) {
  N = q.cells; CELL = S / N; H = new Float32Array((N + 1) * (N + 1));
  for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) { const x = i * CELL - HALF, z = j * CELL - HALF; H[k] = siteHeight(x, z, rawHeight(x, z)); }
  const mat = terrainMaterial(), C = N / 8, group = new THREE.Group();
  const hh = (i, j) => H[clamp(j, 0, N) * (N + 1) + clamp(i, 0, N)];
  for (let cj = 0; cj < N; cj += C) for (let ci = 0; ci < N; ci += C) {
    const pos = [], nor = [], idx = []; let top = -1e9;
    for (let j = 0; j <= C; j++) for (let i = 0; i <= C; i++) {
      const a = ci + i, b = cj + j, x = a * CELL - HALF, z = b * CELL - HALF, h = hh(a, b); top = Math.max(top, h); pos.push(x, h, z);
      const nx = hh(a - 1, b) - hh(a + 1, b), nz = hh(a, b - 1) - hh(a, b + 1), l = Math.hypot(nx, 2 * CELL, nz); nor.push(nx / l, 2 * CELL / l, nz / l);
      if (i < C && j < C) { const k = j * (C + 1) + i; idx.push(k, k + C + 1, k + 1, k + 1, k + C + 1, k + C + 2); }
    }
    if (top < -25) continue; // fully submerged
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = true; m.matrixAutoUpdate = false; group.add(m);
  }
  G.scene.add(group); G.terrain = group;
  buildSea(); buildNature(q);
}
function terrainMaterial() {
  const cities = SITES.filter(s => s.type === 'city'), bases = SITES.filter(s => s.type === 'base'), pads = SITES.filter(s => s.type === 'pad');
  const vec = a => a.map(s => `vec3(${s.x.toFixed(1)},${s.z.toFixed(1)},${s.r.toFixed(1)})`);
  const m = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: .8 });
  return lit(m, 'terrain', s => {
    s.uniforms.tCon = { value: TEX.concrete.map }; s.uniforms.tConN = { value: TEX.concrete.normalMap }; s.uniforms.tRock = { value: TEX.rock.map }; s.uniforms.tBig = { value: TEX.noise }; s.uniforms.tNrm = { value: TEX.rock.normalMap };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP, wN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwP = position; wN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec3 wP, wN; uniform sampler2D tCon, tConN, tRock, tNrm, tBig; float gR, gFlat, gAx; vec3 gE; vec2 gU, gDx, gDy;
      // Project along the dominant axis so cliffs are not smeared; gradients are passed in to hide the switch-over.
      void proj(){ vec3 a = abs(wN), dx = dFdx(wP), dy = dFdy(wP); if (a.y > .62) { gAx = 0.; gU = wP.xz; gDx = dx.xz; gDy = dy.xz; } else if (a.x > a.z) { gAx = 1.; gU = wP.zy; gDx = dx.zy; gDy = dy.zy; } else { gAx = 2.; gU = wP.xy; gDx = dx.xy; gDy = dy.xy; } }
      vec4 tx(sampler2D t, float s){ return textureGrad(t, gU * s, gDx * s, gDy * s); }
      float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return max(d.x, d.y); }
      float hs(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void cityGround(vec3 c, inout vec3 col, vec3 con){
        vec2 p = wP.xz - c.xy; float r = length(p); if (r > c.z) return;
        vec2 g = mod(p + ${(BLOCK / 2).toFixed(1)}, ${BLOCK.toFixed(1)}) - ${(BLOCK / 2).toFixed(1)}; vec2 e = abs(g); // roads run through block borders
        vec2 rd = vec2(${(BLOCK / 2).toFixed(1)}) - e; float road = min(rd.x, rd.y); float aa = fwidth(road) + .01;
        vec3 pave = con * vec3(.36,.37,.39) * (.75 + .5 * hs(floor((p + 75.) / 150.))); vec3 asph = con * .13;
        float isR = 1. - smoothstep(${(ROAD / 2).toFixed(1)} - aa, ${(ROAD / 2).toFixed(1)} + aa, road);
        vec3 k = mix(pave, asph, isR); float far = smoothstep(2.5, .3, aa);
        float along = rd.x < rd.y ? p.y : p.x; float cross_ = step(${(ROAD / 2).toFixed(1)}, max(rd.x, rd.y));
        k = mix(k, vec3(.5,.42,.2), (1. - smoothstep(.25, .25 + aa, road)) * cross_ * far);
        k = mix(k, vec3(.45), (1. - smoothstep(.2, .2 + aa, abs(road - 6.5))) * step(.5, fract(along / 12.)) * cross_ * far);
        float ed = smoothstep(c.z, c.z - 60., r); col = mix(col, k, ed); gR = mix(gR, mix(.8, .55, isR), ed); gFlat = max(gFlat, ed);
        vec2 lp = vec2(abs(road - 11.), mod(along, 30.) - 15.); // sodium street lamps and headlight streaks
        gE += vec3(1., .5, .16) * exp(-dot(lp, lp) * .09) * .22 * ed * cross_;
        float lane = floor(road / 3.2); float dir = rd.x < rd.y ? sign(g.x) : sign(g.y);
        float car = step(.9, hs(vec2(floor(along / 14. + uT * 1.1 * dir), lane + floor(p.x / 150.) * 7. + floor(p.y / 150.) * 13.)));
        gE += (dir > 0. ? vec3(1.5, 1.3, 1.) : vec3(1.6, .1, .05)) * car * isR * step(lane, 2.5) * cross_ * .3 * ed;
      }
      void baseGround(vec3 c, inout vec3 col, vec3 con){
        vec2 p = wP.xz - c.xy; float rw = box(p, vec2(1250., 32.)), tw = min(box(p - vec2(0., 210.), vec2(1050., 13.)), min(box(abs(p - vec2(0., 105.)) - vec2(900., 0.), vec2(13., 100.)), box(p - vec2(0., 105.), vec2(13., 100.))));
        float ap = box(p - vec2(0., 420.), vec2(620., 175.)); float aa = fwidth(p.y) + .01;
        float a = 1. - smoothstep(-aa, aa, min(rw, min(tw, ap))); if (min(rw, min(tw, ap)) > 95.) return;
        vec3 k = rw < 0. ? con * .2 : con * .5; col = mix(col, con * vec3(.5,.44,.36), smoothstep(90., 0., min(rw, min(tw, ap))) * .75); float far = smoothstep(4., .5, aa);
        if (rw < 0.) { k = mix(k, vec3(.7), (step(abs(p.y), .8) * step(.45, fract(p.x / 60.)) + step(abs(abs(p.y) - 29.), .6) + step(abs(abs(p.x) - 1190.), 28.) * step(.5, fract(p.y / 7.))) * far); }
        else k = mix(k, vec3(.55, .42, .08), step(abs(tw + 13.), .35) * far);
        col = mix(col, k, a); gR = mix(gR, .75, a); gFlat = max(gFlat, a);
        vec2 l = vec2(mod(p.x, 60.) - 30., abs(p.y) - 35.); gE += vec3(1.1, .95, .7) * exp(-dot(l, l) * .12) * 3. * step(abs(p.x), 1260.);
        vec2 t = vec2(mod(p.x, 40.) - 20., abs(p.y - 210.) - 15.); gE += vec3(.1, .35, 1.2) * exp(-dot(t, t) * .2) * 2. * step(abs(p.x), 1050.);
      }`)
      .replace('uniform float opacity;', 'uniform float opacity; uniform float uT;')
      .replace('#include <map_fragment>', /* glsl */`
      { proj(); float fd = smoothstep(500., 6000., vViewPosition.z), d0 = tx(tRock, 1. / 17.).r, d1 = tx(tRock, 1. / 70.).r, d2 = tx(tBig, 1. / 760.).b, d3 = texture2D(tBig, wP.xz / 5200.).g;
        d0 = mix(d0, .5, smoothstep(120., 900., vViewPosition.z)); d1 = mix(d1, .5, fd); float dt = (d0 * .4 + d1 * .55 + d2 * .55) * 1.15; vec3 n = normalize(wN); float hgt = wP.y + (d3 - .4) * 260. + (d2 - .4) * 90., sl = n.y + (d2 - .4) * .2 + (d1 - .5) * .06;
        float strata = tx(tRock, 1. / 230.).r * .5 + texture2D(tBig, vec2(wP.y / 210. + d2 * .3, .37 + d3 * .1)).b * .75;
        vec3 rock = mix(vec3(.05,.048,.05), vec3(.15,.133,.118), strata) * mix(vec3(1.), vec3(1.1, .96, .84), d3);
        rock = mix(rock, rock * vec3(.42,.45,.5), smoothstep(70., 6., wP.y + d2 * 30.)); // wet, dark coastal cliffs
        vec3 dirt = mix(vec3(.15,.118,.082), vec3(.27,.215,.148), d2 * .8 + d3 * .5), scrub = mix(vec3(.062,.068,.034), vec3(.125,.115,.055), d1);
        float veg = smoothstep(.36, .62, d3 + (d2 - .5) * .9) * smoothstep(780., 300., hgt);
        vec3 c = mix(dirt, scrub, veg * .85); c = mix(rock, c, smoothstep(.8, .945, sl));
        c = mix(c, vec3(.34,.275,.19), smoothstep(13., 3., wP.y + d2 * 8.) * smoothstep(.86, .96, n.y)); // beach
        c = mix(c, vec3(.05,.062,.06), smoothstep(2., -3., wP.y));
        float snow = smoothstep(1050., 1330., hgt) * smoothstep(.6, .78, sl); c = mix(c * dt * 1.45, vec3(.62,.67,.76) * (.7 + d1 * .5), snow);
        gR = mix(mix(.97, .84, smoothstep(.9, .6, sl)), .55, snow); gFlat = 0.; gE = vec3(0.);
        vec3 con = texture2D(tCon, wP.xz / 42.).rgb * (1.25 + d2 * .9);
        ${vec(cities).map(v => `cityGround(${v}, c, con);`).join('\n')}
        ${vec(bases).map(v => `baseGround(${v}, c, con);`).join('\n')}
        ${vec(pads).map(v => `{ float r = length(wP.xz - ${v}.xy); float a = smoothstep(120., 116., r); c = mix(c, con * .5, a); gFlat = max(gFlat, a); }`).join('\n')}
        diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
      .replace('#include <normal_fragment_maps>', /* glsl */`
      { float far = smoothstep(300., 5000., vViewPosition.z); vec2 a = (tx(tNrm, 1. / 70.).xy * 2. - 1.) * mix(1., .12, far) + (tx(tNrm, 1. / 17.).xy * 2. - 1.) * .55 * smoothstep(700., 80., vViewPosition.z);
        a = mix(a, (texture2D(tConN, wP.xz / 42.).xy * 2. - 1.) * .25 * (1. - far), gFlat); vec3 p = gAx < .5 ? vec3(a.x, 0., a.y) : gAx < 1.5 ? vec3(0., a.y, a.x) : vec3(a.x, a.y, 0.);
        normal = normalize((viewMatrix * vec4(normalize(wN) + p * .9, 0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gE;');
  });
}
function buildSea() {
  const g = new THREE.CircleGeometry(46000, 96), D = new Uint8Array((N + 1) * (N + 1)); g.rotateX(-Math.PI / 2); for (let i = 0; i < D.length; i++) D[i] = clamp((H[i] + 70) / 80, 0, 1) * 255;
  const dt = new THREE.DataTexture(D, N + 1, N + 1, THREE.RedFormat); dt.minFilter = dt.magFilter = THREE.LinearFilter; dt.unpackAlignment = 1; dt.needsUpdate = true;
  const m = lit(new THREE.MeshStandardMaterial({ color: 0x05111a, roughness: .13, metalness: .05, envMapIntensity: 1.15 }), 'sea', s => {
    s.uniforms.tDep = { value: dt }; s.uniforms.tW = { value: TEX.water.normalMap }; s.uniforms.tR = { value: TEX.rock.map };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 wXZ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwXZ = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 wXZ; uniform float uT; uniform sampler2D tDep, tW, tR; float gFoam;')
      .replace('#include <map_fragment>', /* glsl */`
      { vec2 u = (wXZ + ${HALF.toFixed(1)}) / ${S.toFixed(1)}; float dep = 70. - texture2D(tDep, u).r * 80.; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) dep = 70.;
        float n = texture2D(tR, wXZ / 260. + uT * .002).r, n2 = texture2D(tR, wXZ / 47. - uT * .012).r; float k = smoothstep(46., 2., dep + (n - .45) * 18.);
        vec3 c = mix(vec3(.0035,.012,.021), vec3(.012,.05,.056), k); c = mix(c, vec3(.05,.075,.062), smoothstep(7., 0., dep)); // near-black deep water, green shelf, sediment at the edge
        gFoam = smoothstep(4.2, .4, dep + sin(uT * .7 + n * 9.) * 1.1) * smoothstep(.42, .66, n2 + (1. - dep * .2) * .12); diffuseColor.rgb = mix(c, vec3(.55), gFoam * .75); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .8, gFoam) + smoothstep(2000., 14000., vViewPosition.z) * .12;')
      .replace('#include <normal_fragment_maps>', /* glsl */`
      { float far = smoothstep(300., 9000., vViewPosition.z); vec2 a = texture2D(tW, wXZ / 90. + uT * vec2(.012, .02)).xy * 2. - 1., b = texture2D(tW, wXZ / 37. - uT * vec2(.03, .013)).xy * 2. - 1., c = texture2D(tW, wXZ / 640. + uT * .003).xy * 2. - 1.;
        vec2 k = (a * .5 + b * .3) * mix(.5, .06, far) + c * mix(.35, .18, far); normal = normalize((viewMatrix * vec4(k.x, 1., k.y, 0.)).xyz); }`);
  });
  const sea = new THREE.Mesh(g, m); sea.receiveShadow = true; G.scene.add(sea);
}
export function nearSite(x, z, pad = 60) { for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.r + pad) return s; return null; }

function buildNature(q) {
  const tree = mergeTree(), rock = new THREE.IcosahedronGeometry(1, 1); { const p = rock.attributes.position; for (let i = 0; i < p.count; i++) { const k = .75 + vn(p.getX(i) * 3 + 50, p.getY(i) * 3 + p.getZ(i) * 5 + 50) * .5; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .7, p.getZ(i) * k); } rock.computeVertexNormals(); }
  const tm = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), 'tree');
  const rm = lit(new THREE.MeshStandardMaterial({ map: TEX.rock.map, normalMap: TEX.rock.normalMap, roughness: .95, color: 0x8d8078 }), 'rock');
  const r = rng(99), n = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
  const GRID = 8, bins = {}; const put = (kind, x, y, z, mat, c) => { const k = kind + ((x + HALF) / S * GRID | 0) + '_' + ((z + HALF) / S * GRID | 0); (bins[k] ??= []).push([mat, c]); };
  const want = Math.floor(24000 * q.trees);
  let gx = 0, gz = 0; // trees grow in groves rather than evenly
  for (let i = 0, t = 0; i < want && t < want * 12; t++) {
    if (t % 26 === 0) { gx = (r() - .5) * 25000; gz = (r() - .5) * 23000; }
    const ga = r() * 6.283, gd = Math.sqrt(r()) * 190, x = gx + Math.cos(ga) * gd, z = gz + Math.sin(ga) * gd, h = heightAt(x, z); if (h < 14 || h > 620 || nearSite(x, z)) continue;
    if (fbm(x / 700 + 5, z / 700, 3) < .38 || normalAt(x, z, n).y < .86) continue;
    const k = 13 + r() * 13; M.compose(p.set(x, h - .6, z), Q.setFromEuler(E.set(0, r() * 6.3, 0)), s.set(k * .8, k * (.9 + r() * .4), k * .8)); put('t', x, h, z, M.clone(), .7 + r() * .5); i++;
  }
  for (let i = 0; i < 2600 * q.trees; i++) {
    const x = (r() - .5) * 26000, z = (r() - .5) * 24000, h = heightAt(x, z); if (h < 2 || nearSite(x, z)) continue;
    const k = 3 + r() * r() * 22; M.compose(p.set(x, h, z), Q.setFromEuler(E.set(r() * 6, r() * 6, r() * 6)), s.set(k, k, k)); put('r', x, h, z, M.clone(), .7 + r() * .5);
  }
  G.nature = [];
  for (const k in bins) {
    const b = bins[k], im = new THREE.InstancedMesh(k[0] === 't' ? tree : rock, k[0] === 't' ? tm : rm, b.length);
    b.forEach(([mat, c], i) => { im.setMatrixAt(i, mat); im.setColorAt(i, col.setScalar(c)); });
    im.computeBoundingSphere(); im.receiveShadow = true; im.castShadow = q.splits.length > 1; G.scene.add(im); G.nature.push(im);
  }
}
function mergeTree() { // trunk plus three tiers, vertex-coloured
  const P = [], C = [], NO = [];
  const cone = (y0, y1, r0, r1, seg, c) => { for (let i = 0; i < seg; i++) { const a = i / seg * 6.2832, b = (i + 1) / seg * 6.2832; const q = [[Math.cos(a) * r0, y0, Math.sin(a) * r0], [Math.cos(a) * r1, y1, Math.sin(a) * r1], [Math.cos(b) * r1, y1, Math.sin(b) * r1], [Math.cos(b) * r0, y0, Math.sin(b) * r0]]; for (const k of r1 ? [0, 1, 2, 0, 2, 3] : [0, 1, 3]) { P.push(...q[k]); const l = Math.hypot(q[k][0], q[k][2]) || 1; const an = (a + b) / 2; NO.push(Math.cos(an) * .8, .6, Math.sin(an) * .8); const f = k === 0 || k === 3 ? .7 : 1.2; C.push(c[0] * f, c[1] * f, c[2] * f); } } };
  cone(0, .25, .05, .04, 4, [.1, .07, .05]); cone(.16, .55, .27, 0, 6, [.035, .06, .035]); cone(.4, .78, .2, 0, 6, [.04, .07, .038]); cone(.64, 1, .13, 0, 5, [.05, .085, .045]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(NO, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
export function updateTerrain() { for (const m of G.nature) m.visible = m.boundingSphere.center.distanceTo(G.camera.position) - m.boundingSphere.radius < 4200; }
