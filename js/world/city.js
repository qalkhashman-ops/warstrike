import * as THREE from 'three';
import { G, U, rng, clamp, rand } from '../core/state.js';
import { SITES } from '../config.js';
import { TEX } from '../core/textures.js';
import { lit } from '../core/shadows.js';
import { BLOCK, ROAD } from './terrain.js';

const M = new THREE.Matrix4(), Z0 = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), col = new THREE.Color();
const cells = new Map(), falling = [];
const key = (x, z) => Math.floor(x / BLOCK) * 4096 + Math.floor(z / BLOCK);

/** Facade UVs come from real metres (position x instance scale), so every tower gets correctly sized windows. */
function facade(mat, key, tile, roof, emis) {
  return lit(mat, key, s => {
    s.uniforms.tCon = { value: TEX.concrete.map };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRoof; varying vec3 vB; flat varying float vId;')
      .replace('#include <uv_vertex>', /* glsl */`#include <uv_vertex>
      { mat3 im = mat3(instanceMatrix); vec3 sc = vec3(length(im[0]), length(im[1]), length(im[2])); vec3 b = position * sc; vRoof = step(.5, normal.y); vec2 tg = normalize(vec2(-normal.z * sc.x, normal.x * sc.z) + 1e-6); vec2 fu = vec2(dot(b.xz, tg), b.y); if (abs(normal.y) > .5) fu = b.xz; // works for any number of sides
        fu /= ${tile.toFixed(1)}; vB = b; vId = fract(dot(instanceMatrix[3].xyz, vec3(.0137, .0071, .0193)));
        vMapUv = fu; vNormalMapUv = fu; vRoughnessMapUv = fu; vMetalnessMapUv = fu; vEmissiveMapUv = fu; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRoof; varying vec3 vB; flat varying float vId; uniform float uT; uniform sampler2D tCon;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n if (vRoof > .5) { float g = texture2D(tCon, vB.xz / 23.).r; diffuseColor.rgb = vec3(${roof}) * (.5 + g * 1.3); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n if (vRoof > .5) roughnessFactor = .9;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n if (vRoof > .5) metalnessFactor = 0.;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n if (vRoof > .5) material.clearcoat = 0.;\n#endif')
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
      { vec2 t = floor(vEmissiveMapUv * vec2(1., 2.)); float h = fract(sin(dot(t, vec2(41.3, 289.1)) + vId * 91.7) * 43758.5453), hf = fract(sin(floor(vEmissiveMapUv.y * 8.) * 17.17 + vId * 53.1) * 4375.85);
        totalEmissiveRadiance *= (1. - vRoof) * step(.5, h * .6 + hf * .55) * (.35 + h * .8) * ${emis.toFixed(2)};
        float street = exp(-vB.y / 9.); diffuseColor.rgb *= 1. - street * .35; } // grime and shade at street level`);
  });
}
const flat = g => { g = g.toNonIndexed(); g.computeVertexNormals(); return g; };
const boxGeo = () => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0); return g; };
const prism = (n, turn) => { const g = new THREE.CylinderGeometry(.5, .5, 1, n, 1); g.rotateY(turn); g.scale(1 / Math.cos(Math.PI / n) * (n === 8 ? 1 : .985), 1, 1 / Math.cos(Math.PI / n) * (n === 8 ? 1 : .985)); g.translate(0, .5, 0); return flat(g); };

export function buildCities(q) {
  const low = q.lite && q.splits.length === 1, Mat = low ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial, t = TEX.glass, b = TEX.block;
  const gm = new Mat({ map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, metalnessMap: t.orm, emissiveMap: t.emissiveMap, emissive: 0xffffff, roughness: 1, metalness: 1, envMapIntensity: 1.5 });
  if (!low) { gm.clearcoat = 1; gm.clearcoatRoughness = .04; gm.reflectivity = .9; } // clearcoat supplies the grazing-angle Fresnel layer
  facade(gm, 'glass' + low, 32, '.13,.13,.135', .62);
  const pt = TEX.pier, pm = facade(new THREE.MeshStandardMaterial({ map: pt.map, normalMap: pt.normalMap, roughnessMap: pt.orm, metalnessMap: pt.orm, emissiveMap: pt.emissiveMap, emissive: 0xffffff, roughness: 1, metalness: 1, envMapIntensity: 1.2 }), 'pier', 30, '.14,.135,.13', .6);
  const bm = facade(new THREE.MeshStandardMaterial({ map: b.map, normalMap: b.normalMap, roughnessMap: b.orm, metalnessMap: b.orm, emissiveMap: b.emissiveMap, emissive: 0xffffff, roughness: 1, metalness: 1 }), 'block', 28, '.15,.14,.13', .55);
  const box = boxGeo(), oct = prism(8, Math.PI / 8), round = prism(28, 0), beacons = [], tints = [[.92, .97, 1], [.78, .9, 1], [.95, .9, .82], [.6, .66, .7], [.72, .86, .84], [.45, .5, .56]];
  const world = { buildings: [], meshes: [] };
  for (const c of SITES) {
    if (c.type !== 'city') continue;
    const r = rng(c.seed), glass = [], block = [], pier = [], octs = [], rounds = [], n = Math.ceil(c.r / BLOCK), inner = BLOCK - ROAD - 8;
    const add = (list, x, z, w, d, y, h, tint, parent) => {
      const i = list.length; list.push([x, y, z, w, h, d, tint]);
      if (parent) { parent.parts.push([list, i]); parent.h = Math.max(parent.h, y + h); return parent; }
      const o = { x, z, w: w / 2, d: d / 2, base: c.h, h: y + h, parts: [[list, i]], dead: false, city: c }; world.buildings.push(o);
      const k = key(x, z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(o); return o;
    };
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const x = c.x + i * BLOCK, z = c.z + j * BLOCK, d = Math.hypot(i, j) * BLOCK; if (d > c.r - 110) continue;
      const core = Math.exp(-((d / (c.r * .42)) ** 2)), roll = r(); if (roll < .05) continue; // plazas
      if (r() < core * .95 + .08) {
        const H = 60 + (90 + 330 * r()) * core + r() * 50, w = 52 + r() * 34, dd = 52 + r() * 34, tint = tints[r() * tints.length | 0];
        const pod = add(block, x, z, inner, inner, c.h, 12 + r() * 14, [.8, .8, .85]);
        const style = r(); let y = c.h, top = y + H, ax = x; const main = r() < .38 ? pier : glass, st = main === pier ? [.8 + r() * .3, .8 + r() * .25, .78 + r() * .22] : tint;
        if (style < .28) { add(main, x, z, w, dd, y, H, st, pod); add(block, x, z, w * .72, dd * .72, y + H, 5 + r() * 6, [.45, .46, .48], pod); }
        else if (style < .55) { add(main, x, z, w, dd, y, H * .55, st, pod); add(main, x, z, w * .78, dd * .78, y, H * .82, st, pod); add(main, x, z, w * .55, dd * .55, y, H, st, pod); }
        else if (style < .7) { add(main, x - w * .28, z, w * .5, dd, y, H, st, pod); add(glass, x + w * .28, z + 4, w * .5, dd * .85, y, H * .86, tint, pod); ax = x - w * .28; }
        else if (style < .86) { const q = Math.min(w, dd); add(octs, x, z, q, q, y, H, tint, pod); add(octs, x, z, q * .7, q * .7, y + H, 9, [.4, .42, .45], pod); }
        else { const q = Math.min(w, dd) * .95; add(rounds, x, z, q, q, y, H * .92, tint, pod); add(rounds, x, z, q * .8, q * .8, y, H, tint, pod); }
        for (let i = 0; i < 3; i++) add(block, ax + (r() - .5) * w * .3, z + (r() - .5) * dd * .4, 5 + r() * 8, 5 + r() * 8, top - .5, 3 + r() * 4, [.4, .41, .43], pod); // plant rooms and cooling units
        if (H > 190) { const s = 24 + r() * 50; add(block, ax, z, 2.2, 2.2, top, s, [.3, .3, .32], pod); beacons.push(ax, top + s + 2, z, r()); }
        else if (H > 110) beacons.push(ax + w * .1, top + 3, z + dd * .2, r());
      } else {
        const k = inner / 2 - 3;
        for (const [a, e] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (r() > .12) { const hh = 12 + r() * 36 + core * 40, v = .7 + r() * .5; add(r() < .15 ? glass : block, x + a * k * .52, z + e * k * .52, k * (.75 + r() * .2), k * (.75 + r() * .2), c.h, hh, [v, v * .97, v * .92]); if (r() < .6) { const o = world.buildings.at(-1); add(block, o.x + (r() - .5) * o.w, o.z + (r() - .5) * o.d, 4 + r() * 5, 4 + r() * 5, c.h + hh, 2.5 + r() * 2.5, [.4, .4, .4], o); } }
      }
    }
    for (const [list, mat, geo] of [[glass, gm, box], [pier, pm, box], [octs, gm, oct], [rounds, gm, round], [block, bm, box]]) {
      if (!list.length) continue; const im = new THREE.InstancedMesh(geo, mat, list.length); im.castShadow = im.receiveShadow = true;
      list.forEach((e, i) => { im.setMatrixAt(i, M.compose(P.set(e[0], e[1] - 1, e[2]), Z0, SC.set(e[3], e[4], e[5]))); im.setColorAt(i, col.setRGB(...e[6])); });
      im.computeBoundingSphere(); list.mesh = im; G.scene.add(im); world.meshes.push(im);
    }
  }
  G.cityWorld = world; G.scene.add(beaconPoints(beacons));
}
/** Blinking red obstruction lights. */
export function beaconPoints(a, color = '1.0,.08,.04') {
  const n = a.length / 4, pos = new Float32Array(n * 3), ph = new Float32Array(n); for (let i = 0; i < n; i++) { pos.set(a.slice(i * 4, i * 4 + 3), i * 3); ph[i] = a[i * 4 + 3]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: U.time }, toneMapped: false,
    vertexShader: 'attribute float ph; uniform float uT; varying float b; void main(){ vec4 v = modelViewMatrix * vec4(position,1.); float k = fract(uT*.55+ph); b = smoothstep(0.,.08,k)*smoothstep(.5,.2,k); gl_Position = projectionMatrix*v; gl_PointSize = clamp(5200./-v.z, 2., 26.); b *= smoothstep(12000.,3000.,-v.z)*.8+.2; }',
    fragmentShader: `varying float b; void main(){ float d = length(gl_PointCoord-.5)*2.; float a = pow(max(1.-d,0.),2.); gl_FragColor = vec4(vec3(${color})*(a*1.4+step(d,.22)*4.)*b, 1.); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 8; return p;
}
/** Height of the roof above (x,z), or -1 when there is no building. */
export function roofAt(x, z, pad = 0) {
  for (const s of SITES) {
    if (s.type !== 'city' || Math.abs(x - s.x) > s.r + 80 || Math.abs(z - s.z) > s.r + 80) continue;
    let h = -1; const kx = Math.floor(x / BLOCK), kz = Math.floor(z / BLOCK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = cells.get((kx + i) * 4096 + kz + j); if (l) for (const b of l) if (Math.abs(x - b.x) < b.w + pad && Math.abs(z - b.z) < b.d + pad && b.h > h) h = b.h; }
    return h;
  }
  return -1;
}
/** Finer test against the individual tower volumes, so the podium's footprint does not act as an invisible wall. */
export function hitsBuilding(p, pad = 0) {
  if (p.y > 620 || roofAt(p.x, p.z, pad) < p.y) return null;
  const kx = Math.floor(p.x / BLOCK), kz = Math.floor(p.z / BLOCK);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = cells.get((kx + i) * 4096 + kz + j); if (l) for (const b of l) for (const [list, k] of b.parts) { const e = list[k]; if (e[3] > 4 && Math.abs(p.x - e[0]) < e[3] / 2 + pad && Math.abs(p.z - e[2]) < e[5] / 2 + pad && p.y < e[1] + e[4]) return b; } }
  return null;
}
/** Bring down the towers closest to a blast. */
export function collapse(pos, radius, max = 3) {
  let n = 0;
  for (const b of G.cityWorld.buildings) {
    if (b.dead || Math.abs(b.x - pos.x) > radius || Math.abs(b.z - pos.z) > radius) continue;
    b.dead = true; falling.push({ b, t: 0, d: 3 + b.h / 160, h0: b.h }); if (++n >= max) break;
  }
  return n;
}
export function updateCities(dt) {
  for (let i = falling.length - 1; i >= 0; i--) {
    const f = falling[i], b = f.b; f.t += dt; const k = clamp(f.t / f.d, 0, 1), s = 1 - k * k * .9;
    b.h = b.base + (f.h0 - b.base) * s;
    for (const [list, j] of b.parts) { const e = list[j], y = b.base + (e[1] - b.base) * s; list.mesh.setMatrixAt(j, M.compose(P.set(e[0], y - 1, e[2]), Z0, SC.set(e[3], Math.max(e[4] * s, .5), e[5]))); list.mesh.instanceMatrix.needsUpdate = true; }
    if (Math.random() < dt * 14) G.fx.smoke(P.set(b.x + rand(-b.w, b.w), b.base + rand(4, 25), b.z + rand(-b.d, b.d)), SC.set(rand(-14, 14), rand(3, 14), rand(-14, 14)), rand(5, 9), 22, 85, .32, .29, .26, .75);
    if (k >= 1) { for (const [list, j] of b.parts) { const e = list[j]; e[4] = Math.max(e[4] * .1, .5); e[1] = b.base + (e[1] - b.base) * .1; } falling.splice(i, 1); }
  }
}
