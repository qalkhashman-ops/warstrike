import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, rng } from '../core/state.js';
import { SITES } from '../config.js';
import { TEX } from '../core/textures.js';
import { lit } from '../core/shadows.js';
import { heightAt } from './terrain.js';
import { beaconPoints } from './city.js';
import { lightCone } from '../entities/effects.js';

export const MAT = {};
export function baseMaterials() {
  const std = (t, o, k) => lit(new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, metalnessMap: t.orm, roughness: 1, metalness: 1, ...o }), k);
  MAT.concrete = std(TEX.concrete, { color: 0xb9b7b0 }, 'std'); MAT.steel = std(TEX.steel, { color: 0x9aa3a8 }, 'std');
  MAT.olive = std(TEX.steel, { color: 0x5f6b45, metalness: .35 }, 'std'); MAT.sand = std(TEX.steel, { color: 0x8a7a58, metalness: .35 }, 'std');
  MAT.rubber = lit(new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: .9 }), 'plain'); MAT.white = std(TEX.steel, { color: 0xd5d8da, metalness: .15 }, 'std');
  MAT.dome = lit(new THREE.MeshPhysicalMaterial({ color: 0xc9d0d6, roughness: .35, clearcoat: 1, clearcoatRoughness: .08, reflectivity: .7 }), 'phys');
  MAT.glass = lit(new THREE.MeshPhysicalMaterial({ color: 0x0b1a22, roughness: .06, metalness: .2, clearcoat: 1, clearcoatRoughness: .02, reflectivity: 1, envMapIntensity: 1.6 }), 'phys');
  MAT.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 2) });
}
const uvBox = g => { // world-scale box projection so textures keep their size on any part
  g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); const a = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)]; uv[i * 2] = a[0] / 9; uv[i * 2 + 1] = a[1] / 9; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
};
/** Small kit for composing vehicles and buildings out of primitives, merged per material. */
export class Kit {
  constructor() { this.p = {}; }
  put(mat, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); (this.p[mat] ??= []).push(uvBox(g)); return this; }
  box(m, w, h, d, ...a) { return this.put(m, new THREE.BoxGeometry(w, h, d), ...a); }
  cyl(m, r0, r1, h, ...a) { return this.put(m, new THREE.CylinderGeometry(r0, r1, h, 18), ...a); }
  geos() { return this.g ??= Object.entries(this.p).map(([m, l]) => [m, mergeGeometries(l)]); }
  build() { const g = new THREE.Group(); for (const [m, geo] of this.geos()) { const k = new THREE.Mesh(geo, MAT[m]); k.castShadow = k.receiveShadow = true; g.add(k); } return g; }
}
const truck = (k, body, len, axles) => { k.box(body, 3.2, 1, len, 0, 1.7, 0).box(body, 3.1, 2.3, 3, 0, 3, -len / 2 + 1.6).box('glass', 2.8, .9, .15, 0, 3.5, -len / 2 + .05); for (let i = 0; i < axles; i++) for (const s of [-1, 1]) k.cyl('rubber', .85, .85, .6, s * 1.5, .85, -len / 2 + 2 + i * (len - 3.4) / (axles - 1), 0, 0, Math.PI / 2); return k; };
const KITS = {
  tel: [k => truck(k, 'olive', 17, 6).box('steel', 2.4, .5, 1.5, 0, 2.4, 7.6), k => { k.cyl('olive', 1.25, 1.25, 14, 0, 7, 0).cyl('white', .1, 1.15, 3, 0, 15.5, 0).cyl('steel', 1.4, 1.4, .5, 0, 3, 0).cyl('steel', 1.4, 1.4, .5, 0, 11, 0); }],
  cruise: [k => truck(k, 'sand', 12, 4), k => { for (const x of [-.95, .95]) for (const y of [0, 1.7]) k.box('sand', 1.6, 1.5, 9, x, y, 0).box('rubber', 1.2, 1.1, .2, x, y, -4.55); }],
  sam: [k => truck(k, 'olive', 9, 3).cyl('steel', 1.3, 1.5, .6, 0, 2.5, 1), k => { k.box('olive', 3.4, .5, 5.2, 0, .1, 0); for (const x of [-1.2, 0, 1.2]) k.cyl('white', .28, .28, 5.4, x, .7, -.3, Math.PI / 2).cyl('steel', .02, .28, .9, x, .7, -3.4, -Math.PI / 2); }],
  radar: [k => { k.box('concrete', 9, 5, 9, 0, 2.5, 0).cyl('steel', 1.3, 2.4, 22, 0, 15, 0); for (let i = 0; i < 4; i++) k.box('steel', .35, 21, .35, Math.cos(i * 1.571 + .785) * 3, 15, Math.sin(i * 1.571 + .785) * 3); k.box('steel', 7, .6, 7, 0, 25.5, 0); }, k => { k.box('steel', 14, 4.6, .5, 0, 3, 0).box('olive', 13, 3.8, .3, 0, 3, -.4).box('steel', 1.2, 3, 2, 0, 1.4, .9); for (let i = -6; i <= 6; i++) k.box('steel', .12, 4.4, .7, i, 3, .4); }],
};
/** Returns {root, turret}. Turret is the moving part: launcher rails, missile tube or radar dish. */
export function unitModel(type) {
  const e = KITS[type]; if (!e.k) { e.k = [new Kit(), new Kit()]; e[0](e.k[0]); e[1](e.k[1]); }
  const root = new THREE.Group(), body = e.k[0].build(), turret = e.k[1].build(); root.add(body, turret);
  if (type === 'tel') turret.position.set(0, 2.4, 6.6); if (type === 'cruise') { turret.position.set(0, 3.4, 1.4); turret.rotation.x = .55; } if (type === 'sam') turret.position.set(0, 3, 1); if (type === 'radar') turret.position.set(0, 26, 0);
  root.scale.setScalar(type === 'radar' ? 1.6 : 1.9); return { root, turret };
}
const spinners = [];
export function buildBases() {
  baseMaterials(); const beacons = [], lampG = new THREE.SphereGeometry(1.1, 8, 6);
  for (const s of SITES) {
    if (s.type === 'base') {
      const k = new Kit(), r = rng(s.x | 0), at = (x, z) => [x + s.x, z + s.z];
      for (let i = 0; i < 7; i++) { // barrel hangars facing the apron
        const x = -520 + i * 172, g = new THREE.CylinderGeometry(42, 42, 74, 28, 1, false, Math.PI / 2, Math.PI); g.rotateX(Math.PI / 2);
        k.put('steel', g, x, 0, 560).box('concrete', 92, 4, 80, x, 0, 560).box('rubber', 58, 24, 1, x, 13, 522.4).box('white', 64, 1.6, 2, x, 26, 522).box('concrete', 5, 28, 3, x - 32, 13, 522).box('concrete', 5, 28, 3, x + 32, 13, 522);
      }
      k.box('concrete', 40, 14, 40, -760, 7, 420).cyl('concrete', 8, 10, 52, -760, 34, 420).cyl('glass', 17, 12, 10, -760, 64, 420).cyl('steel', 18, 17.5, 2, -760, 70, 420).cyl('steel', .5, .7, 26, -760, 84, 420); // control tower
      k.cyl('concrete', 12, 14, 24, 820, 12, 470); const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(21, 3), MAT.dome); dome.position.set(s.x + 820, s.h + 40, s.z + 470); dome.castShadow = true; G.scene.add(dome);
      for (let i = 0; i < 8; i++) { const x = 760 + (i % 4) * 44, z = 640 + (i / 4 | 0) * 48; k.cyl('white', 15, 15, 16, x, 8, z).cyl('steel', 4, 15.4, 3, x, 17, z); }
      for (let i = 0; i < 16; i++) k.box(r() < .5 ? 'concrete' : 'olive', 22 + r() * 24, 7 + r() * 10, 16 + r() * 22, -1000 + i * 118 + r() * 30, 5, 760 + r() * 160);
      for (let i = 0; i < 9; i++) { const x = -640 + i * 160; k.cyl('steel', .5, .8, 34, x, 17, 600 - 260 + (i % 2) * 6); const l = new THREE.Mesh(lampG, MAT.lamp); const [wx, wz] = at(x, 340 + (i % 2) * 6); l.position.set(wx, s.h + 35, wz); G.scene.add(l); if (i % 3 === 0) { const c = lightCone(60, 2, 46, [1, .75, .45], { power: .22 }); c.position.copy(l.position); c.rotation.x = Math.PI; G.scene.add(c); } }
      const g = k.build(); g.position.set(s.x, s.h, s.z); G.scene.add(g);
      beacons.push(s.x - 760, s.h + 98, s.z + 420, 0, s.x + 820, s.h + 63, s.z + 470, .5);
      search(s.x - 1100, s.h + 4, s.z + 620, .3); search(s.x + 1080, s.h + 4, s.z - 260, 2);
    } else if (s.type === 'city') { const n = 4; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + .8; search(s.x + Math.cos(a) * s.r * .86, s.h + 6, s.z + Math.sin(a) * s.r * .86, i * 1.7); } }
  }
  G.scene.add(beaconPoints(beacons));
}
function search(x, y, z, ph) { const c = lightCone(1500, 4, 95, [.62, .78, 1], { power: .34 }); c.position.set(x, y, z); c.rotation.order = 'YXZ'; G.scene.add(c); spinners.push({ c, ph }); }
export function updateBases() { for (const { c, ph } of spinners) { c.rotation.y = Math.sin(G.time * .13 + ph) * 2.4 + ph; c.rotation.x = .42 + Math.sin(G.time * .21 + ph * 2) * .22; } }
