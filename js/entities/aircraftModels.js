import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, U, clamp } from '../core/state.js';
import { WORLD } from '../config.js';
import { TEX } from '../core/textures.js';
import { lit } from '../core/shadows.js';

/* Real aircraft models. Each .glb is measured on load and normalised: scaled to `length` metres, centred, nose turned to -Z.
 * Mesh material names pick the surface treatment: skin, metal, dark, store, glass.
 * Node names pick the moving parts: elevL/R, flapL/R, ailL/R, rudL/R (hinged), finL/R (all-moving), pitL/R, nozL/R or noz.
 * To swap in your own model, change `file` and `forward` ('-z', '+z', '+x' or '-x'). Unknown names still render, they just stay fixed. */
const MODEL = {
  f22: { file: 'f22', length: 18.9, forward: '-z', tint: [.78, .84, .92], gun: [1.35, .55, -3.2], tips: [[6.75, .05, 5.0]], lex: [[1.75, .45, -3.4]], burner: { r: .5, flat: .62 }, wing: { root: 1.9, tip: 6.7, y: .22, le: [-1.6, 3.6], te: [4.8, 5.2] } },
  su57: { file: 'su57', length: 20.1, forward: '-z', tint: [.8, .84, .9], gun: [.9, .35, -5.2], tips: [[7.15, -.02, 5.2]], lex: [[2.3, .25, -3.8]], burner: { r: .47, flat: 1 }, wing: { root: 2.6, tip: 7.1, y: .3, le: [-2.2, 4.0], te: [5.4, 5.5] } },
  f35: { file: 'f35', length: 15.7, forward: '-z', tint: [.86, .9, .96], gun: [-1.05, .75, -2.2], tips: [[5.4, -.02, 2.2]], lex: [[1.5, .4, -2.6]], burner: { r: .5, flat: 1 }, wing: { root: 1.8, tip: 5.3, y: .3, le: [-1.4, 1.9], te: [3.6, 3.4] } },
  a10: { file: 'a10', length: 16.26, forward: '-z', tint: [.6, .63, .63], gun: [.1, -.5, -8.2], tips: [[8.7, .45, .4]], lex: [], noAB: true, exits: [[1.46, .87, 5.0], [-1.46, .87, 5.0]], burner: { r: .45, flat: 1 }, wing: { root: 1.2, tip: 8.4, y: .1, le: [-1.4, -.9], te: [1.6, 1.0] } },
};
const lib = {}, mats = {}, V = new THREE.Vector3();
const YAW = { '-z': 0, '+z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 };

export async function loadAircraft(q, onProgress) {
  const loader = new GLTFLoader(), ids = Object.keys(MODEL), prog = {}; let done = 0;
  await Promise.all(ids.map(async id => {
    const url = `models/${MODEL[id].file}${q.lite ? '.lite' : ''}.glb`; let g;
    try { g = await loader.loadAsync(url, e => { if (e.total) { prog[id] = e.loaded / e.total; onProgress?.(ids.reduce((s, k) => s + (prog[k] || 0), 0) / ids.length); } }); }
    catch (e) { throw new Error(`could not load ${url}. Check that the models folder was uploaded.`); }
    lib[id] = normalise(id, g.scene); onProgress?.(++done / ids.length);
  }));
}
function normalise(id, scene) {
  const c = MODEL[id], root = new THREE.Group(); root.add(scene); scene.rotation.y = YAW[c.forward]; root.updateMatrixWorld(true);
  const box = new THREE.Box3(); scene.traverse(o => { if (o.isMesh && o.name !== 'lod1' && o.parent?.name !== 'lod1') box.expandByObject(o); });
  const k = c.length / (box.max.z - box.min.z), mid = box.getCenter(new THREE.Vector3());
  const fix = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-mid.x, 0, -mid.z)), parts = [], tex = {};
  scene.traverse(o => {
    if (!o.isMesh) return; const node = o.parent && o.parent !== scene && o.parent.children.length > 1 && !o.userData.axis ? o.parent : o, name = node.name.replace(/_\d+$/, '');
    const m = o.matrixWorld.clone().premultiply(fix), pivot = new THREE.Vector3().setFromMatrixPosition(m), rot = m.clone().setPosition(0, 0, 0);
    const g = o.geometry.clone(); if (g.attributes.position.array.constructor === Float32Array) g.applyMatrix4(rot); g.computeBoundingSphere();
    const cls = ['skin', 'metal', 'dark', 'store', 'glass'].find(s => o.material.name.toLowerCase().startsWith(s)) || (o.material.transparent ? 'glass' : 'skin'), u = node.userData;
    if (o.material.map && !tex.map) { tex.map = o.material.map; tex.normalMap = o.material.normalMap; tex.orm = o.material.roughnessMap; for (const t of [tex.map, tex.normalMap, tex.orm]) if (t) t.anisotropy = 8; }
    parts.push({ name, cls, g, pivot, axis: new THREE.Vector3(...(u.axis || [1, 0, 0])), exit: u.exit && new THREE.Vector3(...u.exit).applyMatrix4(fix), size: u.size });
  });
  const exits = c.exits ? c.exits.map(e => new THREE.Vector3(...e)) : [...new Map(parts.filter(p => p.exit).map(p => [p.name, p.exit])).values()];
  const pair = l => l.flatMap(p => [new THREE.Vector3(...p), new THREE.Vector3(-p[0], p[1], p[2])]);
  return { c, parts, tex, exits, tips: pair(c.tips), lex: pair(c.lex) };
}

// ---------- materials ----------
/** Matte composite skin. Roughness and metalness maps are kept but squeezed into a realistic band, so nothing reads as plastic. */
function surface(id, team, cls, hero) {
  const key = id + team + cls + (hero ? 'h' : ''); if (mats[key]) return mats[key]; const { tex, c, exits } = lib[id];
  const base = { map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.orm, metalnessMap: tex.orm, roughness: 1, metalness: 1 };
  const band = (r0, r1, m0, m1) => s => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = mix(${r0}, ${r1}, smoothstep(.05, .95, roughnessFactor));`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n metalnessFactor = mix(${m0}, ${m1}, metalnessFactor);`); };
  let m;
  if (cls === 'glass') { m = lit(new THREE.MeshPhysicalMaterial({ color: id === 'su57' ? 0x2a2620 : id === 'a10' ? 0x20262a : 0x4a3512, transparent: true, opacity: id === 'a10' ? .5 : .66, roughness: .06, metalness: .1, clearcoat: 1, clearcoatRoughness: .03, reflectivity: 1, envMapIntensity: 1.7, depthWrite: false }), 'canopy'); m.userData.glass = true; return mats[key] = m; }
  if (cls === 'metal') m = lit(new THREE.MeshStandardMaterial({ ...base, color: 0x9a948e, envMapIntensity: 1.25 }), 'ac-metal' + (hero ? 'h' : ''), s => { band('.27', '.46', '.78', '.92')(s); if (hero) glow(s, m, exits, 2.4); });
  else if (cls === 'skin') m = lit(new THREE.MeshStandardMaterial({ ...base, color: new THREE.Color(...c.tint).multiplyScalar(team ? .8 : 1), envMapIntensity: 1.7, normalScale: new THREE.Vector2(.9, .9) }), 'ac-skin' + (hero ? 'h' : ''), s => { band('.58', '.76', '.22', '.4')(s); if (hero) glow(s, m, exits, 1); });
  else if (cls === 'store') m = lit(new THREE.MeshStandardMaterial({ ...base, color: 0xb4b8b8, envMapIntensity: 1 }), 'ac-store', band('.5', '.75', '.1', '.3'));
  else m = lit(new THREE.MeshStandardMaterial({ ...base, color: 0x9a9a9a, envMapIntensity: .3 }), 'ac-dark', band('.5', '.85', '.05', '.5'));
  return mats[key] = m;
}
/** Afterburner light spilling onto the tail surfaces. Only the player's jet has it, so its materials are separate instances. */
function glow(s, m, exits, gain) {
  s.uniforms.uHeat = m.userData.heat ??= { value: 0 }; const a = exits.map(e => `vec3(${e.x.toFixed(2)},${e.y.toFixed(2)},${(e.z + .7).toFixed(2)})`), two = a.length > 1 ? a : [a[0], a[0]];
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 gP, gN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n gP = (modelMatrix * vec4(position, 1.)).xyz; gN = mat3(modelMatrix) * normal;');
  s.uniforms.uInv = m.userData.inv ??= { value: new THREE.Matrix4() };
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 gP, gN; uniform float uHeat; uniform mat4 uInv;
    float burn(vec3 p, vec3 n, vec3 e){ vec3 d = e - p; float l = dot(d, d); return max(dot(n, d) / sqrt(l) * .75 + .25, 0.) / (1. + l * .55) * smoothstep(-6., 1.5, p.z - e.z + 5.); }`)
    .replace('#include <emissivemap_fragment>', `{ vec3 p = (uInv * vec4(gP, 1.)).xyz, n = normalize(mat3(uInv) * gN); float b = burn(p, n, ${two[0]}) ${a.length > 1 ? `+ burn(p, n, ${two[1]})` : ''}; totalEmissiveRadiance += vec3(1., .36, .1) * b * uHeat * ${gain.toFixed(1)} * 2.2 * (diffuseColor.rgb * 1.6 + .08); }`);
}

// ---------- afterburner ----------
const FLAME_VS = /* glsl */`varying vec3 vN, vE; varying float h; varying vec2 vP; uniform float k, uT, uLen; void main(){ vec3 p = position; h = p.z; float w = 1. + .04 * sin(uT * 83. + p.z * 21.) * k; p.xy *= w; p.z *= uLen * (.94 + .06 * sin(uT * 61.)); vec4 v = modelViewMatrix * vec4(p, 1.); vN = normalMatrix * normal; vE = -v.xyz; vP = position.xy; gl_Position = projectionMatrix * v; }`;
const FLAME_FS = /* glsl */`varying vec3 vN, vE; varying float h; varying vec2 vP; uniform float k, uT;
  void main(){ float f = abs(dot(normalize(vN), normalize(vE)));
  #ifdef CORE
    float d = pow(max(0., cos(h * 31.)), 3.) * exp(-h * 2.6); // Mach diamonds
    float a = pow(f, 1.4) * smoothstep(1., .1, h) * smoothstep(.15, .9, k); vec3 c = mix(vec3(.55, .75, 1.35), vec3(1.2, .75, .5), smoothstep(0., .7, h)) * (1. + d * 3.2);
    gl_FragColor = vec4(c * a * 2.3 * (.9 + .1 * sin(uT * 97.)), 1.);
  #else
    float a = pow(f, 2.1) * pow(1. - h, 1.6) * (.1 + k * .9); vec3 c = mix(vec3(1., .5, .2), vec3(.5, .24, .62), smoothstep(.1, .75, h));
    gl_FragColor = vec4(c * a * 1.15, 1.);
  #endif
  }`;
let coneG, coreG, discG;
function flames(b, exits, noAB) {
  if (!coneG) { const mk = (r1, n) => { const g = new THREE.CylinderGeometry(r1, 1, 1, 28, n, true); g.rotateX(Math.PI / 2); g.translate(0, 0, .5); return g; }; coneG = mk(.3, 16); coreG = mk(.12, 28); discG = new THREE.CircleGeometry(1, 28); }
  const u = { k: { value: .2 }, uT: U.time, uLen: { value: 1 } }, uc = { k: u.k, uT: U.time, uLen: { value: 1 } }, mk = (un, d) => new THREE.ShaderMaterial({ uniforms: un, vertexShader: FLAME_VS, fragmentShader: FLAME_FS, defines: d, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
  const mo = mk(u, {}), mc = mk(uc, { CORE: 1 }), md = new THREE.MeshBasicMaterial({ color: 0 }), list = [];
  for (const e of exits) { const g = new THREE.Group(); g.position.copy(e); const o = new THREE.Mesh(coneG, mo), c = new THREE.Mesh(coreG, mc), d = new THREE.Mesh(discG, md); o.scale.set(b.r * 1.02, b.r * b.flat, 1); c.scale.set(b.r * .62, b.r * .62 * b.flat, 1); d.scale.set(b.r * .92, b.r * b.flat * .92, 1); d.position.z = -.55; o.renderOrder = c.renderOrder = 8; g.add(d); if (!noAB) g.add(o, c); list.push(g); }
  return { list, set(heat) { const h = clamp((heat - .5) / .5, 0, 1); u.k.value = heat; u.uLen.value = 1.6 + heat * 1.6 + h * 5.2; uc.uLen.value = 1 + h * 5.4; md.color.setRGB(.22 + heat * .9 + h * 3.6, .06 + heat * .3 + h * 1.7, .02 + heat * .08 + h * .75); } };
}
const Q = new THREE.Quaternion(), QY = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0);
/** hero: the jet the camera follows. It gets burner light on its tail and never drops to the distant model. */
export function aircraftModel(id, team = 0, hero = false) {
  const L = lib[id], root = new THREE.Group(), near = new THREE.Group(), far = new THREE.Group(), moving = [], heats = [], noz = []; root.add(near, far); far.visible = false;
  for (const p of L.parts) {
    const m = surface(id, team, p.cls, hero && (p.cls === 'skin' || p.cls === 'metal')), k = new THREE.Mesh(p.g, m); k.position.copy(p.pivot);
    k.castShadow = p.cls !== 'glass'; k.receiveShadow = p.cls !== 'glass'; if (p.cls === 'glass') k.renderOrder = 4; if (m.userData.heat || (hero && p.cls !== 'glass')) heats.push(m);
    if (p.name === 'lod1') { far.add(k); continue; } near.add(k); if (p.name !== 'body') moving.push([k, p.name, p.axis, p.name.endsWith('L') ? 1 : -1]);
  }
  const fl = flames(L.c.burner, L.exits, L.c.noAB); fl.list.forEach(f => root.add(f));
  const lamp = new THREE.SphereGeometry(.075, 8, 6); L.tips.forEach(t => { const l = new THREE.Mesh(lamp, new THREE.MeshBasicMaterial({ color: t.x > 0 ? new THREE.Color(.15, 2.6, .7) : new THREE.Color(3, .16, .1) })); l.position.copy(t); near.add(l); });
  const s = WORLD.visScale, up = a => a.map(v => v.clone().multiplyScalar(s)), tv = hero ? 1 : 1; root.scale.setScalar(s); let flap = 0, tvp = 0, tvy = 0;
  return {
    root, far, near, wing: L.c.wing, tips: up(L.tips), lex: up(L.lex), exits: up(L.exits), gun: new THREE.Vector3(...L.c.gun).multiplyScalar(s), length: L.c.length * s,
    /** c: controls, heat 0-1, aoa in radians, travel: nozzle limits [pitch, yaw] */
    pose(c, heat, aoa = 0, travel = [0, 0]) {
      flap += (clamp(aoa * .8, -.05, .3) - flap) * .12; tvp += (clamp(c.pitch, -1, 1) * travel[0] - tvp) * .25; tvy += (clamp(c.yaw + c.roll * .25, -1, 1) * travel[1] - tvy) * .25;
      for (const [k, n, ax, sd] of moving) { // positive rotation about +X lowers the trailing edge
        if (n[0] === 'e' || n[0] === 'p') k.quaternion.setFromAxisAngle(ax, -c.pitch * .34 - c.roll * .15 * sd * (n[0] === 'e' ? 1 : 0));
        else if (n.startsWith('flap')) k.quaternion.setFromAxisAngle(ax, flap + c.roll * .22 * sd);
        else if (n.startsWith('ail')) k.quaternion.setFromAxisAngle(ax, c.roll * .4 * sd);
        else if (n.startsWith('rud') || n.startsWith('fin')) k.quaternion.setFromAxisAngle(ax, c.yaw * (n[0] === 'f' ? .28 : .42) + (c.brake ? .3 * sd : 0));
        else if (n.startsWith('noz')) { k.quaternion.setFromAxisAngle(XA, -tvp).premultiply(QY.setFromAxisAngle(Y, tvy)); const o = L.c.noAB ? 1 : .96 + heat * .08; if (id !== 'f22') k.scale.set(o, o, 1); }
      }
      for (const f of fl.list) f.quaternion.setFromAxisAngle(XA, -tvp).premultiply(Q.setFromAxisAngle(Y, tvy)); fl.set(heat);
      if (hero) { root.updateMatrixWorld(); for (const m of heats) if (m.userData.heat) { m.userData.heat.value = L.c.noAB ? 0 : clamp((heat - .45) / .55, 0, 1); m.userData.inv.value.copy(root.matrixWorld).invert(); } }
    },
    lod(d) { const f = !hero && d > 900; if (f !== far.visible) { far.visible = f; near.visible = !f; } root.visible = root.userData.on !== false; },
  };
}

// ---------- ordnance ----------
const ni = g => g.index ? g.toNonIndexed() : g, cyl = (r0, r1, h, z = 0) => { const g = ni(new THREE.CylinderGeometry(r0, r1, h, 14)); g.rotateX(Math.PI / 2); g.translate(0, 0, z); return g; };
const fins = (r, span, chord, z, n = 4, turn = .785) => Array.from({ length: n }, (_, i) => { const g = ni(new THREE.BoxGeometry(span, .025, chord)); g.translate(r + span / 2, 0, z); g.rotateZ(i / n * 6.2832 + turn); return g; });
const nose = (r, h, z) => { const g = ni(new THREE.SphereGeometry(r, 14, 8, 0, 6.2832, 0, Math.PI / 2)); g.scale(1, h / r, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, z); return g; };
const ORD = {
  missile: () => [cyl(.09, .09, 3, .2), nose(.09, .5, -1.3), ...fins(.09, .2, .4, 1.45), ...fins(.09, .16, .32, .1)],
  bomb: () => [cyl(.12, .19, .7, 1.05), cyl(.19, .19, 1.4), nose(.19, .7, -.7), ...fins(.12, .2, .5, 1.2)],
  glide: () => [cyl(.09, .09, 1.5), nose(.09, .3, -.75), ...fins(.09, .13, .22, .65), ...[-1, 1].map(s => { const g = ni(new THREE.BoxGeometry(.85, .03, .16)); g.rotateY(s * .5); g.translate(s * .45, .1, .05); return g; })],
  rocket: () => [cyl(.05, .05, 1.5), nose(.05, .2, -.75), ...fins(.05, .1, .2, .7)],
  cruise: () => { const b = ni(new THREE.BoxGeometry(.55, .48, 3.6)); return [b, nose(.27, .7, -1.8), ...fins(.25, .4, .4, 1.5, 2, 0), ...[-1, 1].map(s => { const g = ni(new THREE.BoxGeometry(1.5, .05, .34)); g.rotateY(s * .22); g.translate(s * .95, 0, .1); return g; })]; },
  ballistic: () => [cyl(.55, .55, 8.4, 1.4), cyl(.55, .42, 1.2, -3.4), nose(.42, 2.6, -4), ...fins(.55, .6, 1.1, 5.1)],
};
const ordG = {};
export function ordnance(type) {
  ordG[type] ??= mergeGeometries(ORD[type]()); const m = mats.ord ??= lit(new THREE.MeshStandardMaterial({ color: 0xa9adaf, roughness: .5, metalness: .3 }), 'plain');
  const k = new THREE.Mesh(ordG[type], m); k.castShadow = true; k.scale.setScalar(type === 'cruise' ? 2.2 : type === 'ballistic' ? 2 : 1.8); return k;
}
