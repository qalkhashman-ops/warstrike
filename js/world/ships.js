import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { G, U, clamp, smooth } from '../core/state.js';
import { packed } from './data.js';
import { lit } from '../core/shadows.js';
import { AIR_GLSL, SKY_GLSL, SKYU } from '../core/sky.js';
import { SKY } from './weather.js';
import { MAPS, MAP } from './maps.js';
import { aircraftModel } from '../entities/aircraftModels.js';

/* Everything that floats. The hulls come from tools/ships.py: one mesh each, plus rails, rafts and antennas that only show up close. Bow towards -Z.
 * This file draws them and knows where they are solid. What they do in a fight is in js/entities/navy.js. */
export const SIZE_UP = 1.2, FLEET = []; // drawn a little larger than life, like the jets
const LIB = {}, V = new THREE.Vector3(), skins = [];
/** Solid boxes above the deck: x from, to, z from, to, height over the deck. */
const TALL = { cvn: [[23, 36, 50, 106, 27]], cvk: [[20, 34, -15, 62, 32]], ddg: [[-8.5, 8.5, -37, 51, 15], [-2.5, 2.5, -24, -15, 34]], ffg: [[-6.3, 6.3, -29, 34, 8], [-3.3, 3.3, -18, -8, 21]] };
/** Jets on deck: x, z, turn, which. */
const PARK = { cvn: { own: [[30, -22, 1.0, 'f35'], [31, -4, 1.0, 'f35'], [32, 30, 1.0, 'f22'], [33, 48, 1.0, 'f15sa'], [-33, 104, -2.3, 'f35'], [18, 134, .5, 'f22'], [2, 140, .5, 'f35']] }, cvk: { foe: [[24, -52, .9, 'su35'], [23.5, 72, 1.0, 'su57'], [22, 92, 1.0, 'su35'], [17, 112, .8, 'su35'], [-27, 92, -2.4, 'su57']] } };
const SPEED = { cvn: 15, cvk: 14, ddg: 15, ffg: 15 }; // what the wake pretends, m/s. Nobody notices that the ships themselves keep their place
export async function loadShips() {
  const [g, map, nrm] = await Promise.all([new GLTFLoader().loadAsync('models/ships.glb'), packed('models/ships.c', { srgb: true, aniso: 8 }), packed('models/ships.n', { aniso: 4 })]);
  g.scene.traverse(o => { if (!o.isMesh) return; const [k, part] = o.name.split('_'); (LIB[k] ??= {})[part] = o.geometry; o.geometry.computeBoundingSphere(); if (part === 'main') LIB[k].info = o.userData; });
  for (const team of [0, 1]) { const m = new THREE.MeshStandardMaterial({ map, normalMap: nrm, vertexColors: true, color: team ? 0xaab4ba : 0xf2f6f8, roughness: .88, metalness: 0, envMapIntensity: .95 }); skins[team] = lit(m, 'ship', windows); }
}
/** After dark the bridge windows and the hangar are lit. */
function windows(s) {
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + AIR_GLSL).replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
    { vec2 a = vMapUv * 4096.; float nt = WS_NIGHT; if (a.y > 3072. && a.x > 1024. && a.x < 2048.) { float l = dot(diffuseColor.rgb, vec3(.33)); if (a.y < 3200.) totalEmissiveRadiance += vec3(1.25, .82, .42) * nt * smoothstep(.05, .025, l) * step(.38, fract(sin(floor(a.x / 36.) * 12.9898) * 43758.5)); else if (a.y > 3456. && a.y < 3712. && a.x > 1280. && a.x < 1792.) totalEmissiveRadiance += diffuseColor.rgb * vec3(5.2, 4.1, 2.7) * (.16 + nt); } }`);
}
let wakeM, lampM, lampR; const wakeG = {};
/** Foam along the hull and a long white road behind it, all on one flat sheet. The pattern runs aft at the ship's speed. */
function wake(kind) {
  const i = LIB[kind].info, L = i.len, B = i.half; if (!wakeG[kind]) {
    const n = 64, m = 12, P = [], W = [], I = [], z0 = i.z0 - 14, z1 = i.z1 + L * 4.6; for (let j = 0; j <= n; j++) { const t = (j / n) ** 1.55, z = z0 + (z1 - z0) * t, w = B * 1.25 + Math.max(0, z - i.z0) * .115 + 12; for (let k = 0; k <= m; k++) { const s = k / m * 2 - 1; P.push(s * w, .45, z); W.push(s * w, z - i.z0); } }
    for (let j = 0; j < n; j++) for (let k = 0; k < m; k++) { const a = j * (m + 1) + k, b = a + m + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } const g = wakeG[kind] = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('w', new THREE.Float32BufferAttribute(W, 2)); g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere.radius *= 1.02; }
  wakeM ??= {}; const mat = wakeM[kind] ??= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -60, uniforms: { ...SKYU, uT: U.time, tR: { value: G.W.tex.rock }, tN: { value: G.W.tex.puff1 }, uK: { value: new THREE.Vector4(L, kind === 'cvn' || kind === 'cvk' ? 20.4 : B, SPEED[kind], kind === 'cvn' || kind === 'cvk' ? 1 : 0) }, uGo: { value: 1 } },
    vertexShader: SKY_GLSL + 'attribute vec2 w; varying vec2 vQ; varying vec3 vW, vHT, vHS; void main(){ vQ = w; vec4 p = modelMatrix * vec4(position, 1.); vW = p.xyz; WS_AIR_V(vW) gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: SKY_GLSL + /* glsl */`uniform sampler2D tR; uniform float uT, uGo; uniform vec4 uK; varying vec2 vQ; varying vec3 vW, vHT, vHS;
      void main(){ float L = uK.x, B = uK.y, x = abs(vQ.x), z = vQ.y, run = uT * uK.z; vec2 p = vec2(vQ.x, z - run);
        float a = texture2D(tR, p / 61.).b, b = texture2D(tR, p.yx / 23. + .3).b, c = texture2D(tR, p / 9.).b, n = a * .5 + b * .32 + c * .18, d = length(vW - cameraPosition);
        float hull = B * (1. - exp(-max(z - 12., 0.) / (L * .11))) * (1. - .16 * smoothstep(L * .7, L, z)), side = x - hull; // distance from the ship's side at the waterline
        float bow = smoothstep(-16., 3., z) * exp(-max(z, 0.) / (L * .30)), wash = exp(-max(side, 0.) / (1.8 + 5. * bow + z * .012)) * step(z, L + 4.) * smoothstep(-16., 0., z) * (.45 + .9 * bow);
        float arm = z * .17 + B * .55, cusp = exp(-pow((x - arm) / (2.2 + z * .020), 2.)) * smoothstep(0., 40., z) * exp(-z / (L * 2.1)) * .85; // the two arms of the bow wave
        float q = max(z - L, 0.), w = B * .95 + q * .030, road = smoothstep(w, w * .30, x + (a - .5) * w * .7) * step(L - 3., z) * (.95 * exp(-q / (L * .75)) + .28 * exp(-q / (L * 3.))); // churned by the screws
        float k = wash + cusp + road, foam = smoothstep(.90 - k * .55, 1.22 - k * .42, n * 1.25 - .10 + k * .20) * clamp(k * 1.5, 0., 1.) * uGo; float milk = clamp(road * .9 + wash * .3, 0., 1.) * .55 * uGo;
        float al = max(foam * .93, milk) * smoothstep(${(5.55).toFixed(2)} * L, L * 3.2, z); if (al < .01) discard; float s = WS_SUN.y * wsCloud(vW); vec3 lit_ = WS_SUNC * .31831 * s + WS_AMB * 1.1, col = mix(vec3(.10, .34, .36), vec3(.80, .84, .86), foam / max(foam + milk * .6, .01)) * lit_;
        gl_FragColor = vec4(col * vHT + vHS, al * smoothstep(22000., 9000., d)); }` });
  const o = new THREE.Mesh(wakeG[kind], mat); o.renderOrder = .7; return o;
}
/** Deck edge lights and masthead lights. */
function lamps(kind) {
  const l = LIB[kind].info.lights, mk = (t, col, s) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(l.filter(q => q[3] === t).flatMap(q => q.slice(0, 3)), 3)); return new THREE.Points(g, new THREE.PointsMaterial({ color: col, size: s, sizeAttenuation: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: dot(), toneMapped: false })); };
  return [mk(0, new THREE.Color(1.1, 1.7, 2.6), 1.25), mk(1, new THREE.Color(5, .5, .3), 3)];
}
let dotT; const dot = () => { if (dotT) return dotT; const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(.25, '#bbb'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return dotT = new THREE.CanvasTexture(c); };
export class Hull {
  constructor(kind, team, x, z, head) {
    const L = LIB[kind], i = this.info = L.info; this.kind = kind; this.team = team; this.head = head; this.x = x; this.z = z; this.sn = Math.sin(head); this.cs = Math.cos(head); this.deck = i.deck * SIZE_UP; this.down = 0; this.dir = new THREE.Vector3(-this.sn, 0, -this.cs);
    const r = this.root = new THREE.Group(), b = this.body = new THREE.Group(); r.position.set(x, 0, z); r.rotation.y = head; b.scale.setScalar(SIZE_UP); r.add(b); this.main = new THREE.Mesh(L.main, skins[team ? 1 : 0]); this.fine = new THREE.Mesh(L.fine, skins[team ? 1 : 0]); b.add(this.main, this.fine); this.wake = wake(kind); this.wake.scale.setScalar(SIZE_UP); r.add(this.wake); this.lamps = lamps(kind); b.add(...this.lamps); for (const m of [this.main, this.fine]) m.receiveShadow = true;
    this.jets = (PARK[kind]?.[team ? 'foe' : 'own'] || []).map(([jx, jz, turn, id]) => { const m = aircraftModel(id, team ? 1 : 0, false); m.gear(1, 0); m.root.scale.multiplyScalar(1 / SIZE_UP); m.root.position.set(jx, i.deck + m.feet / SIZE_UP, jz); m.root.rotation.y = -turn; m.pose({ pitch: 0, roll: 0, yaw: 0 }, 0, 0); m.at = new THREE.Vector3(jx, i.deck, jz); b.add(m.root); return m; });
    G.scene.add(r); FLEET.push(this); r.updateMatrixWorld(true); this.phase = Math.random() * 9;
  }
  /** From the ship's own metres to the world, and back. */
  world(lx, ly, lz, o) { const k = SIZE_UP; return o.set(this.x + (lx * this.cs + lz * this.sn) * k, ly * k, this.z + (-lx * this.sn + lz * this.cs) * k); }
  local(p, o) { const dx = p.x - this.x, dz = p.z - this.z, k = 1 / SIZE_UP; return o.set((dx * this.cs - dz * this.sn) * k, p.y * k, (dx * this.sn + dz * this.cs) * k); }
  /** Half the width of the deck at this place along the ship. */
  half(lz) { const i = this.info, f = lz - i.z0; if (f < 0 || lz > i.z1) return 0; return i.half > 30 ? (f < 50 ? 11 + f * .18 : f < 110 ? 20 + (f - 50) * .29 : lz < i.z1 - 20 ? 38 : 30) : i.half * (1 - Math.exp(-f / (i.len * .11))); }
  /** Is this point inside steel? r: margin in metres. */
  solid(p, r = 0) { const q = this.local(p, V), i = this.info, h = this.half(q.z); r /= SIZE_UP; if (q.y > i.top + r || !h || Math.abs(q.x) > h + r) return false; if (q.y < i.deck + r) return true; for (const b of TALL[this.kind]) if (q.x > b[0] - r && q.x < b[1] + r && q.z > b[2] - r && q.z < b[3] + r && q.y < i.deck + b[4] + r) return true; return false; }
  /** Metres from a point to the ship, roughly: to the box round its hull and its superstructure. */
  gap(p) { const q = this.local(p, V), i = this.info, h = Math.max(this.half(clamp(q.z, i.z0 + 4, i.z1)), 4), dx = Math.max(Math.abs(q.x) - h, 0), dz = Math.max(i.z0 - q.z, q.z - i.z1, 0), dy = Math.max(q.y - i.deck - (Math.abs(q.z - 20) < 45 ? 12 : 1), 0); return Math.hypot(dx, dy, dz) * SIZE_UP; }
  place() {
    const c = G.camera.position, d = Math.hypot(c.x - this.x, c.z - this.z), on = this.root.visible = d < 42000 && this.down < 1; if (!on) return; const t = U.time.value + this.phase, b = this.body, big = this.info.half > 30, k = this.down;
    if (k > 0) { const s = smooth(0, 1, k); b.rotation.set((this.trim || .1) * smooth(.15, 1, k), 0, (this.list || .3) * smooth(0, .6, k)); b.position.y = -s * s * (this.info.deck + 26) * SIZE_UP; } else if (!big) { b.rotation.set(Math.sin(t * .62) * .008, 0, Math.sin(t * .47) * .018); b.position.y = Math.sin(t * .55) * .35; }
    this.fine.visible = d < 1500; this.main.castShadow = d < 420; const n = SKY.t.night; for (const l of this.lamps) { l.visible = n > .05 && d < 14000 && !k; l.material.opacity = n; } this.wake.visible = d < 20000 && k < .3;
    for (const m of this.jets) { m.root.visible = d < 4200; if (!m.root.visible) continue; const e = this.world(m.at.x, m.at.y, m.at.z, V).distanceTo(c); m.lod(e * 1.6); }
  }
  dispose() { G.scene.remove(this.root); const i = FLEET.indexOf(this); if (i >= 0) FLEET.splice(i, 1); for (const l of this.lamps) { l.geometry.dispose(); l.material.dispose(); } }
}
/** Your own ships. They exist as long as the game runs and only show near the ocean theater. */
export const HOME = {};
export function buildShips() { const o = MAPS.find(m => m.sea), h = -Math.PI / 2; HOME.carrier = new Hull('cvn', 0, o.x, o.z, h); HOME.escorts = [new Hull('ddg', 0, o.x + 620, o.z - 1050, h), new Hull('ffg', 0, o.x - 300, o.z + 1150, h)]; HOME.site = { id: 'fleet', name: 'YOUR CARRIER', type: 'fleet', team: 0, x: o.x, z: o.z, r: 170, h: 14 }; shield(); }
/** The steel plates that stand up behind a jet on the catapult. */
let plates; function shield() { const g = new THREE.BoxGeometry(13.5, .5, 4.6), m = new THREE.MeshStandardMaterial({ color: 0x5b5a57, roughness: .8, metalness: .2 }); lit(m, 'plain'); plates = new THREE.Mesh(g, m); plates.castShadow = plates.receiveShadow = true; plates.position.set(9.9, HOME.carrier.info.deck, -45); HOME.carrier.body.add(plates); plates.up_ = 0; }
/** Where the jet stands on the catapult, and which way it will be thrown. */
export function catapult() { const c = HOME.carrier, p = c.world(9.35, c.info.deck, -67, new THREE.Vector3()), e = c.world(6.2, c.info.deck, -166, new THREE.Vector3()); return { pos: p, dir: e.clone().sub(p).setY(0).normalize(), len: p.distanceTo(e), half: 3, deck: p.y, cat: true }; }
export function updateShips(dt) {
  for (const s of FLEET) s.place(); if (!plates || !HOME.carrier.root.visible) return; const want = G.mode === 'menu' || G.player?.rwy?.cat ? 1 : 0; plates.up_ += clamp(want - plates.up_, -dt * .9, dt * .9); const a = plates.up_ * .92; plates.rotation.x = -a; plates.position.y = HOME.carrier.info.deck + .1 + Math.sin(a) * 2.2 - (1 - plates.up_) * .2;
}
/** Highest steel over a point on the map, for pilots who look ahead. */
export function shipTop(x, z, r = 0) { let t = 0; for (const s of FLEET) if (s.down === 0 && Math.abs(s.x - x) < 260 && Math.abs(s.z - z) < 260) { const q = s.local(V.set(x, 0, z), V); if (q.z > s.info.z0 - r && q.z < s.info.z1 + r && Math.abs(q.x) < s.info.half + r) t = Math.max(t, s.info.top * SIZE_UP); } return t; }
export function hitsShip(p, r = 0) { if (p.y > 90) return null; for (const s of FLEET) if (s.down < .5 && Math.abs(s.x - p.x) < 260 && Math.abs(s.z - p.z) < 260 && s.solid(p, r)) return s; return null; }
/** A first ship for the loading screen's warm-up. */
export const shipModels = () => [HOME.carrier, HOME.escorts[0]];
