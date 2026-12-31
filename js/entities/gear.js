import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, smooth } from '../core/state.js';
import { lit } from '../core/shadows.js';

/* Landing gear for every jet: oleo struts with polished pistons, torque links, drag braces, wheels with brakes, bay doors and landing lights.
 * js/aircraft/ gives the places: gear: { nose: [x, z, wheel radius, twin], main: [x, z, wheel radius, twin, half the distance between the axles of a four-wheel leg], stand: height of the main hinge above the ground }.
 * The hinge height is read off the airframe itself, so the legs always start inside the belly. */
const WHITE = [.62, .64, .65], STEEL = [.42, .44, .46], DOOR = [.30, .32, .34], CHROME = [.86, .88, .90], RUBBER = [.022, .022, .024], DARK = [.05, .052, .056], HUB = [.50, .52, .53], M4 = new THREE.Matrix4(), V = new THREE.Vector3(), W = new THREE.Vector3(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
const paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const rod = (a, b, r0, r1, c, seg = 10) => { V.set(...a); W.set(...b); const l = V.distanceTo(W), g = new THREE.CylinderGeometry(r1, r0, l, seg); Q.setFromUnitVectors(Y, W.clone().sub(V).normalize()); g.applyMatrix4(M4.makeRotationFromQuaternion(Q)); V.add(W).multiplyScalar(.5); g.translate(V.x, V.y, V.z); return paint(g, c); };
const box = (x, y, z, w, h, d, c, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z); return paint(g, c); };
/** A tyre with rounded shoulders, a dished hub, brake disc and wheel nuts. Its axle is the x axis. */
function wheel(r, w) {
  const h = w / 2, P = [[r * .52, -h * .8], [r * .60, -h], [r * .84, -h], [r * .96, -h * .72], [r, -h * .3], [r, h * .3], [r * .96, h * .72], [r * .84, h], [r * .60, h], [r * .52, h * .8]].map(p => new THREE.Vector2(...p)), L = [];
  const tyre = new THREE.LatheGeometry(P, 26); tyre.rotateZ(-Math.PI / 2); L.push(paint(tyre, RUBBER)); for (const k of [-.16, .16]) { const t = new THREE.TorusGeometry(r * .995, r * .012, 4, 26); t.rotateY(Math.PI / 2); t.translate(k * w, 0, 0); L.push(paint(t, DARK)); }
  for (const s of [-1, 1]) { const d = new THREE.CylinderGeometry(r * .56, r * .40, h * .45, 20); d.rotateZ(-s * Math.PI / 2); d.translate(s * h * .52, 0, 0); L.push(paint(d, HUB)); const c = new THREE.CylinderGeometry(r * .15, r * .18, h * .5, 12); c.rotateZ(-s * Math.PI / 2); c.translate(s * h * .82, 0, 0); L.push(paint(c, STEEL)); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, b = new THREE.CylinderGeometry(r * .055, r * .055, h * .1, 6); b.rotateZ(Math.PI / 2); b.translate(s * h * .74, Math.cos(a) * r * .34, Math.sin(a) * r * .34); L.push(paint(b, DARK)); } }
  return mergeGeometries(L);
}
/** One leg hanging down from its hinge at the origin. len: hinge to axle. side: which way the wheel sits, 0 = in the middle. */
function leg(len, r, w, side, nose, twin, bogie = 0) {
  const L = [], top = .16, mid = -len * .56, ox = nose || twin ? 0 : side * (w * .5 + .11);
  L.push(rod([0, top, 0], [0, mid, 0], .098, .086, WHITE, 14), rod([0, mid + .02, 0], [0, -len, 0], .058, .058, CHROME, 12), rod([0, mid + .05, 0], [0, mid - .04, 0], .105, .105, STEEL, 14), rod([-.17, top - .05, 0], [.17, top - .05, 0], .07, .07, STEEL));
  L.push(rod([0, mid * .82, .02], [0, .10, nose ? .78 : -.82], .040, .040, WHITE, 8), rod([.05, mid * .5, 0], [.05, .06, nose ? .34 : -.36], .022, .022, STEEL, 6)); // drag brace and its lock strut
  const k = nose ? 1 : -1, el = (mid - len) * .5 - .02; for (const x of [-.05, .05]) L.push(rod([x, mid + .03, -k * .09], [x, el, -k * .30], .018, .018, WHITE, 6), rod([x, el, -k * .30], [x, -len + .07, -k * .07], .018, .018, WHITE, 6)); L.push(rod([-.06, el, -k * .30], [.06, el, -k * .30], .026, .026, STEEL, 8)); // torque links
  L.push(rod([.092, top, .03], [.075, -len + .1, .05], .010, .010, DARK, 5), rod([-.09, top, .04], [-.06, -len + .1, .055], .008, .008, DARK, 5)); // brake lines
  const ax = twin ? w * 1.3 : nose ? w * .5 + .08 : 0; if (twin) L.push(rod([-ax, -len, 0], [ax, -len, 0], .05, .05, STEEL)); else if (nose) L.push(rod([-ax, -len, 0], [ax, -len, 0], .045, .045, STEEL), box(-ax + .02, -len * .5 + mid * .5 + len * .28, 0, .05, (len + mid) * 1.0, .10, WHITE), box(ax - .02, -len * .5 + mid * .5 + len * .28, 0, .05, (len + mid) * 1.0, .10, WHITE), box(0, mid + .02, 0, ax * 2, .09, .12, WHITE)); else L.push(rod([0, -len, 0], [ox, -len, 0], .06, .06, STEEL), rod([ox * .35, -len, 0], [ox * .8, -len, 0], r * .42, r * .46, STEEL, 16));
  if (nose) L.push(rod([0, mid - .10, 0], [0, mid + .16, 0], .125, .125, WHITE, 14), box(0, mid + .24, -.13, .36, .06, .07, WHITE)); // steering collar and light bar
  if (bogie) L.push(rod([0, -len, -bogie], [0, -len, bogie], .085, .085, WHITE, 12), rod([-ax, -len, -bogie], [ax, -len, -bogie], .05, .05, STEEL), rod([-ax, -len, bogie], [ax, -len, bogie], .05, .05, STEEL), rod([0, mid * .9, 0], [0, -len + .04, -bogie * .9], .03, .03, CHROME, 8));
  const at = twin ? [-w * .72, w * .72] : [ox]; return { g: mergeGeometries(L), at: bogie ? at.flatMap(x => [[x, -bogie], [x, bogie]]) : at.map(x => [x, 0]) };
}
const cache = {}; let metal, bulb, glowG, glowM;
/** The lowest skin of the airframe above a point, found by looking straight down through it. */
function belly(parts, x, z) { let y = 0, hit = false; const a = V, b = W, c = new THREE.Vector3(); for (const p of parts) { if (p.cls === 'glass' || p.cls === 'store' || p.name === 'lod1') continue; const P = p.g.attributes.position, I = p.g.index, n = I ? I.count : P.count, X = x - p.pivot.x, Z = z - p.pivot.z; for (let i = 0; i < n; i += 3) { const i0 = I ? I.getX(i) : i, i1 = I ? I.getX(i + 1) : i + 1, i2 = I ? I.getX(i + 2) : i + 2; a.fromBufferAttribute(P, i0); b.fromBufferAttribute(P, i1); c.fromBufferAttribute(P, i2); const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z); if (Math.abs(d) < 1e-9) continue; const u = ((b.z - c.z) * (X - c.x) + (c.x - b.x) * (Z - c.z)) / d, v = ((c.z - a.z) * (X - c.x) + (a.x - c.x) * (Z - c.z)) / d; if (u < -.001 || v < -.001 || u + v > 1.001) continue; const h = u * a.y + v * b.y + (1 - u - v) * c.y + p.pivot.y; if (!hit || h < y) { y = h; hit = true; } } } return hit ? y : null; }
/** Sizes of one jet's gear, worked out once. foot: how far the tyres reach below the model's origin. */
export function gearPlan(id, c, parts) {
  if (cache[id]) return cache[id]; const g = c.gear, find = (x, z) => { for (const d of [0, .12, -.12, .25, -.25, .45, -.45]) { const y = belly(parts, x, z + d); if (y !== null) return y; } return -.8; };
  const my = find(g.main[0], g.main[1]), ny = find(g.nose[0], g.nose[1]), foot = my - g.stand, L = [[g.nose, ny, 0], [g.main, my, 1], [[-g.main[0], ...g.main.slice(1)], my, -1]].map(([[x, z, r, twin, bogie], y, side]) => { const len = Math.max(.5, y - foot - r), w = r * (side ? .62 : .50), l = leg(len, r, w, side, !side, twin, bogie); return { x, y: y + .02, z, r, side, len, g: l.g, wheels: l.at, wg: wheel(r, w), dw: side ? .40 : .26, dl: Math.min(len + r * .8, 1.45) }; });
  return cache[id] = { foot: -foot, legs: L };
}
/** Adds the gear to a model. set(k): 0 = up and locked, 1 = down and locked. roll(m): how far the wheels have turned. */
export function buildGear(id, c, parts, root) {
  const plan = gearPlan(id, c, parts), all = new THREE.Group(), legs = []; metal ??= lit(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: .42, metalness: .35 }), 'gear'); bulb ??= new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.6, 7.6) });
  glowG ??= new THREE.PlaneGeometry(1, 1); glowM ??= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 q; void main(){ q = position.xy * 2.; vec4 v = modelViewMatrix * vec4(0., 0., 0., 1.); v.xy += position.xy * 2.6; v.z += .4; gl_Position = projectionMatrix * v; }', fragmentShader: 'varying vec2 q; uniform float k; void main(){ float r = length(q); gl_FragColor = vec4(vec3(1., .96, .86) * (pow(max(1. - r, 0.), 3.) * 1.6 + exp(-r * r * 60.) * 4.) * k, 1.); }' });
  const add = (o, g, m, x = 0, y = 0, z = 0) => { const k = new THREE.Mesh(g, m); k.position.set(x, y, z); k.castShadow = m === metal; k.receiveShadow = m === metal; o.add(k); return k; };
  for (const l of plan.legs) {
    const hinge = new THREE.Group(), doors = []; hinge.position.set(l.x, l.y, l.z); add(hinge, l.g, metal); const wheels = l.wheels.map(([x, z]) => add(hinge, l.wg, metal, x, -l.len, z)); all.add(hinge);
    if (!l.side) for (const x of [-.13, .13]) { const b = add(hinge, new THREE.CylinderGeometry(.075, .06, .05, 14).rotateX(-Math.PI / 2), bulb, x, -l.len * .56 + .24, -.19); const f = add(hinge, glowG, glowM, x, -l.len * .56 + .24, -.24); f.renderOrder = 8; f.frustumCulled = false; b.castShadow = false; }
    for (const s of [-1, 1]) { const d = new THREE.Group(), g = paint(new THREE.BoxGeometry(l.dw, .035, l.dl), DOOR); g.translate(-s * l.dw / 2, 0, 0); d.position.set(l.x + s * l.dw, l.y - .03, l.z - l.dl * .42); add(d, g, metal); all.add(d); doors.push([d, s]); }
    legs.push({ hinge, wheels, doors, l });
  }
  root.add(all); let last = -1;
  return { foot: plan.foot, root: all, set(k, night = 0) { k = clamp(k, 0, 1); all.visible = k > .004; if (!all.visible) { last = 0; return; } glowM.uniforms.k.value = smooth(.7, 1, k) * (.10 + night * .9); if (k === last) return; last = k; const open = smooth(0, .30, k), down = smooth(.22, .98, k); for (const { hinge, doors, l } of legs) { hinge.visible = k > .08; hinge.rotation.x = (1 - down) * 1.72; /* swings forward and up */ hinge.rotation.z = (1 - down) * l.side * .16; hinge.scale.setScalar(.82 + .18 * smooth(.1, .5, k)); for (const [d, s] of doors) d.rotation.z = s * open * 1.48; } },
    roll(a) { for (const { wheels, l } of legs) for (const w of wheels) w.rotation.x = -a / l.r; } };
}
