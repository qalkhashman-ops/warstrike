import * as THREE from 'three';
import { buildGear, gearPlan } from './gear.js';
import { nozzleInside } from './nozzle.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, U, clamp } from '../core/state.js';
import { WORLD } from '../config.js';
import { AIRCRAFT } from '../aircraft/index.js';
import { TEX } from '../core/textures.js';
import { AIR_GLSL } from '../core/sky.js';
import { lit } from '../core/shadows.js';
import { packed } from '../world/data.js';
import { SKY } from '../world/weather.js';

/* Real aircraft models. Each .glb is measured on load and normalised: scaled to `length` metres, centred, nose turned to -Z.
 * Mesh material names pick the surface treatment: skin, metal, dark, store, glass.
 * Node names pick the moving parts: elevL/R, flapL/R, ailL/R, slatL/R (front edge of the wing), rudL/R (hinged), finL/R (all-moving), pitL/R, nozL/R or noz.
 * Measurements for each jet are in js/aircraft/. `forward` may be '-z', '+z', '+x' or '-x'. Unknown names still render, they just stay fixed.
 * Every jet loads in its small version, with textures the graphics chip can read as they are (tools/jettex.py); the one you fly is upgraded to the full model when it is picked. */
const MODEL = Object.fromEntries(Object.values(AIRCRAFT).map(a => [a.id, a.model]));
const lib = {}, mats = {}, V = new THREE.Vector3();
const YAW = { '-z': 0, '+z': Math.PI, '+x': Math.PI / 2, '-x': -Math.PI / 2 };

const loader = new GLTFLoader(), full = {}, files = {}; let wantFull = false;
export async function loadAircraft(q, onProgress) {
  wantFull = !q.lite; const ids = Object.keys(MODEL); let done = 0;
  await Promise.all(ids.map(async id => { const f = `models/${MODEL[id].file}`, o = { wrap: THREE.RepeatWrapping, aniso: 8 }; let r; try { r = await (files[f] ??= Promise.all([loader.loadAsync(f + '.lite.glb'), packed(f + '.c', { ...o, srgb: true }), packed(f + '.o', o)])); } catch (e) { throw new Error(`could not load ${f} (${e.message}). Check that the models folder was uploaded.`); } const L = lib[id] = normalise(id, r[0].scene); L.tex.map = r[1]; L.tex.orm = r[2]; onProgress?.(++done / ids.length); }));
}
/** Loads the full-detail model of one jet. Only one is kept, so memory stays flat however many jets the roster has. */
export async function loadHero(id) {
  if (!wantFull || full[id]) return !!full[id]; try { const g = await loader.loadAsync(`models/${MODEL[id].file}.glb`), L = normalise(id, g.scene); await shrink(L.tex.map); full[id] = L; } catch { return false; }
  for (const k in full) if (k !== id) { const o = full[k]; delete full[k]; for (const p of o.parts) p.g.dispose(); for (const t of [o.tex.map, o.tex.normalMap, o.tex.orm]) t?.dispose(); for (const m in mats) if (m.startsWith(k) && /F(#|$)/.test(m)) { mats[m].dispose(); delete mats[m]; } }
  return true;
}
/** On LOW a colour map of 4096 pixels is halved before it reaches the graphics chip: 64 MB less to send and to keep, and from behind the jet nobody is close enough to see the difference. */
async function shrink(t) {
  const b = t?.image, M = G.q.label === 'LOW' ? 2048 : 4096; if (!b || b.width <= M) return; const s = await createImageBitmap(b, { resizeWidth: M, resizeHeight: M, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); t.source.data = s; b.close?.(); t.needsUpdate = true;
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
    if (o.material.normalMap && !tex.normalMap) { tex.map = o.material.map; tex.normalMap = o.material.normalMap; tex.orm = o.material.roughnessMap; for (const t of [tex.map, tex.normalMap, tex.orm]) if (t) t.anisotropy = 8; }
    parts.push({ name, cls, g, pivot, axis: new THREE.Vector3(...(u.axis || [1, 0, 0])), exit: u.exit && new THREE.Vector3(...u.exit).applyMatrix4(fix), size: u.size });
  });
  const exits = c.exits ? c.exits.map(e => new THREE.Vector3(...e)) : [...new Map(parts.filter(p => p.exit).map(p => [p.name, p.exit])).values()].sort((a, b) => a.x - b.x);
  const pair = l => l.flatMap(p => [new THREE.Vector3(...p), new THREE.Vector3(-p[0], p[1], p[2])]);
  return { c, parts, tex, exits, tips: pair(c.tips), lex: pair(c.lex) };
}

// ---------- materials ----------
/** Matte composite skin. Roughness and metalness maps are kept but squeezed into a realistic band, so nothing reads as plastic. */
const NOCUT = { value: new THREE.Vector4() };
/** Cuts the airframe along a ragged line: x side, y where, z which half to keep (1 = jet, -1 = the wing that came off). Zero means whole. */
function torn(s, cut) {
  s.uniforms.uCut = cut; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 cP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n cP = position;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 cP; uniform vec4 uCut; float cE;').replace('#include <map_fragment>', '#include <map_fragment>\n cE = 1.; if (uCut.x != 0.) { cE = (uCut.y + sin(cP.z * 3.1) * .22 + sin(cP.z * 9.7 + cP.y * 5.) * .10 - cP.x * uCut.x) * uCut.z; if (cE < 0.) discard; diffuseColor.rgb *= smoothstep(0., .5, cE) * .9 + .1; }')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if (uCut.x != 0.) totalEmissiveRadiance += vec3(5., 1.5, .25) * smoothstep(.16, .0, cE);');
}
/** Paint jobs. Every jet you fly has a set of these values, and so does a rival; changing them repaints it at once. i: world to jet, d: half span, nose, top of the fins, where the fins begin. */
const LIV = {}, V3 = () => ({ value: new THREE.Vector3() });
function livery(id, tag, L) {
  const key = tag + id; if (LIV[key]) return LIV[key]; const b = new THREE.Box3(), q = new THREE.Box3(), at = new THREE.Vector3(); let top = 0; for (const p of L.parts) { if (p.name === 'lod1' || p.cls === 'glass') continue; p.g.computeBoundingBox(); q.copy(p.g.boundingBox).translate(at.copy(p.pivot)); b.union(q); }
  for (const p of L.parts) if (p.name !== 'lod1') { const a = p.g.attributes.position, z0 = b.max.z * .35; for (let i = 0; i < a.count; i += 3) if (a.getZ(i) + p.pivot.z > z0) top = Math.max(top, a.getY(i) + p.pivot.y); }
  return LIV[key] = { tag: key, k: { value: new THREE.Vector4() }, d: { value: new THREE.Vector4(Math.max(b.max.x, -b.min.x), b.min.z, top > 1.9 ? top : 99, b.max.z) }, a: V3(), b: V3(), c: V3(), i: { value: new THREE.Matrix4() } };
}
const COL = new THREE.Color(); /** paint: an entry of js/game/paints.js, or null for the factory finish. */
function put(u, paint) { u.k.value.set(paint ? paint.mode : 0, paint?.s || 1, 0, 0); if (paint) ['a', 'b', 'c'].forEach((n, i) => { COL.set(paint.c[i]).multiplyScalar(.56); /* dull military paint, not gloss */ u[n].value.set(COL.r, COL.g, COL.b); }); return u; }
export const repaint = (id, paint) => { put(livery(id, 'you', lib[id]), paint); };
function coat(s, u) {
  Object.assign(s.uniforms, { uLk: u.k, uLd: u.d, uLa: u.a, uLb: u.b, uLc: u.c, uLi: u.i, uLt: { value: TEX.noise } });
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 lP; uniform mat4 uLi;').replace('#include <begin_vertex>', '#include <begin_vertex>\n lP = (uLi * (modelMatrix * vec4(position, 1.))).xyz;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 lP; uniform vec4 uLk, uLd; uniform vec3 uLa, uLb, uLc; uniform sampler2D uLt;
    float lSq(float x){ return clamp((abs(fract(x) - .5) - .25) / max(fwidth(x), 1e-4) + .5, 0., 1.); } float lCut(float e, float x){ return clamp((x - e) / max(fwidth(x), 1e-4) + .5, 0., 1.); }
    vec3 wsCoat(vec3 was, vec3 soft){ vec3 p = lP, c = uLa; float s = uLk.y; vec2 q = p.xz + p.y * vec2(.35, .62);
      if (uLk.x < 1.5) { c = mix(c, uLb, lCut(.52, texture2D(uLt, q * s).b)); c = mix(c, uLc, lCut(.60, texture2D(uLt, q.yx * s * .83 + .37).b)); }
      else if (uLk.x < 2.5) { float a = lSq(dot(q, vec2(.83, .56)) * s), b = lSq(dot(q, vec2(-.47, .88)) * s * 1.31 + .2), d = lSq(dot(q, vec2(.99, -.14)) * s * .77 + .6); c = mix(c, uLb, a); c = mix(c, uLc, b * d); c = mix(c, uLa * .82, (1. - b) * d * a); }
      else if (uLk.x < 3.5) { float n = texture2D(uLt, q * .11).b - .5, w = p.z * s + abs(p.x) * s * .55 + n * .45; c = mix(c, uLb, lSq(w) * .62); c = mix(c, uLc, lCut(uLd.x * .84, abs(p.x))); c = mix(c, uLc, lCut(-uLd.y * .74, -p.z)); }
      else if (uLk.x < 4.5) { float x = abs(p.x) / uLd.x, z = p.z / uLd.y, y = (p.y - .9) / max(uLd.z - .9, .1) * step(0., p.z); float m = max(max(lCut(.80, x), lCut(.76, z)), lCut(.42, y)), l = max(max(lCut(.775, x), lCut(.735, z)), lCut(.37, y)); c = mix(mix(c, uLc, l), uLb, m); }
      else if (uLk.x < 5.5) { float n = texture2D(uLt, q * s).b - .5, t = (p.z - uLd.y) / (uLd.w - uLd.y) + n * .55; c = mix(c, uLc, smoothstep(.16, .50, t)); c = mix(c, uLb, smoothstep(.46, .80, t)); }
      else { vec2 h = q * s, r = vec2(1., 1.7320508), a = mod(h, r) - r * .5, b = mod(h - r * .5, r) - r * .5, g = dot(a, a) < dot(b, b) ? a : b, id = floor((h - g) * 2. + .5); float k = fract(sin(dot(id, vec2(12.9898, 4.1414))) * 4375.85), d = max(abs(g.x), dot(abs(g), vec2(.5, .8660254))), f = max(fwidth(h.x), fwidth(h.y)); c = mix(uLa, uLb, k); c = mix(c, uLc, step(.90, k)); c *= 1. - .45 * smoothstep(.45 - f, .49, d) * clamp(.12 / f, 0., 1.); }
      vec3 w = vec3(.2126, .7152, .0722); return c * mix(1., clamp(dot(was, w) / max(dot(soft, w), .012), .45, 1.5), .8); }`) // the panel lines and the dirt of the old paint stay
    .replace('#include <map_fragment>', '#include <map_fragment>\n if (uLk.x > .5) diffuseColor.rgb = wsCoat(diffuseColor.rgb, textureLod(map, vMapUv, 5.).rgb * diffuse);');
}
function surface(id, team, cls, hero, L, extra, liv = null) {
  if (cls !== 'skin') liv = null; const key = id + team + cls + (hero ? 'h' : '') + (L === full[id] ? 'F' : '') + (liv ? '~' + liv.tag : '') + (extra ? '#' + extra.id : ''); if (mats[key]) return mats[key]; const { tex, c, exits } = L;
  const base = { map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.orm, metalnessMap: tex.orm, roughness: 1, metalness: 1 };
  const cut = extra?.cut || NOCUT; const band = (r0, r1, m0, m1) => s => { torn(s, cut); s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n roughnessFactor = mix(${r0}, ${r1}, smoothstep(.05, .95, roughnessFactor));`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n metalnessFactor = mix(${m0}, ${m1}, metalnessFactor);`); };
  let m;
  if (cls === 'glass') { m = lit(new THREE.MeshPhysicalMaterial({ color: c.glass?.[0] ?? 0x4a3512, transparent: true, opacity: c.glass?.[1] ?? .66, roughness: .06, metalness: .1, clearcoat: 1, clearcoatRoughness: .03, reflectivity: 1, envMapIntensity: .6, depthWrite: false }), 'canopy', s => mirror(s, m)); m.userData.glass = true; return mats[key] = m; }
  if (cls === 'metal') m = lit(new THREE.MeshStandardMaterial({ ...base, color: 0x9a948e, envMapIntensity: 1 }), 'ac-metal' + (hero ? 'h' : ''), s => { band('.27', '.46', '.78', '.92')(s); if (hero) glow(s, m, exits, 2.4, c.burner.r); });
  else if (cls === 'skin') m = lit(new THREE.MeshStandardMaterial({ ...base, color: new THREE.Color(...c.tint).multiplyScalar(team ? .74 : 1), envMapIntensity: 1.25, normalScale: new THREE.Vector2(.9, .9) }), 'ac-skin' + (hero ? 'h' : '') + (hero && c.le ? 'y' : '') + (liv ? 'c' : ''), s => { band('.50', '.74', '.03', '.16')(s); if (liv) coat(s, liv); if (hero) glow(s, m, exits, 1, c.burner.r * (c.noAB ? 0 : 1) + 1e-3); if (hero && c.le) edges(s, m); });
  else if (cls === 'store') m = lit(new THREE.MeshStandardMaterial({ ...base, color: 0xffffff, envMapIntensity: .9 }), 'ac-store', band('.5', '.75', '.1', '.3'));
  else m = lit(new THREE.MeshStandardMaterial({ ...base, color: 0x9a9a9a, envMapIntensity: .5 }), 'ac-dark', band('.5', '.85', '.05', '.5'));
  return mats[key] = m;
}
/** Canopy glass: a curved mirror laid over the tinted pane. It shows the sky, a sharp horizon, the land below and the sun, strongest where you look along it. */
function mirror(s, m) {
  const c = m.color, top = Math.max(c.r, c.g, c.b, .001); s.uniforms.uPane = { value: new THREE.Vector3(c.r / top, c.g / top, c.b / top).lerp(new THREE.Vector3(1, 1, 1), .62) };
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPane;\n' + AIR_GLSL).replace('#include <opaque_fragment>', `{ vec3 vd = normalize(vViewPosition), r = inverseTransformDirection(reflect(-vd, normal), viewMatrix); float nv = clamp(dot(vd, normal), 0., 1.), F = .38 + .62 * pow(1. - nv, 3.), a0 = diffuseColor.a, g = max(dot(r, WS_SUN), 0.);
    vec3 land = WS_BNC * 1.5 + WS_AMB * .10, e = mix(land, wsSky(vec3(r.x, max(r.y, 0.), r.z)) * (1. + .5 * max(r.y, 0.)), smoothstep(-.05, .03, r.y)) * uPane + WS_SUNC * (pow(g, 1200.) * 7. + pow(g, 60.) * .16) * uWx[4].w; float a = a0 + (1. - a0) * F; outgoingLight = (outgoingLight * a0 * (1. - F) + e * F) / a; diffuseColor.a = a; }
    #include <opaque_fragment>`);
}
/** Air friction: the nose and every leading edge of the Darkstar start to glow as it goes hypersonic. */
function edges(s, m) {
  s.uniforms.uHyp = m.userData.hyp ??= { value: 0 }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHyp;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    if (uHyp > .002) { float x = abs(cP.x), le = x < 3.3 ? -12. + 3.18 * x + smoothstep(2.6, 3.4, x) * 2.0 : 1.5 + (x - 3.3) * 1.55, d = cP.z - le, q = exp(-max(d, 0.) * mix(3.2, 1.15, uHyp)) * smoothstep(-1.2, .0, d + .6), tip = exp(-max(cP.z + 12., 0.) * .55); float k = clamp(q * .9 + tip, 0., 1.4) * uHyp; totalEmissiveRadiance += mix(vec3(2.1, .30, .04), vec3(5.2, 2.5, .95), clamp(k * 1.1 - .25, 0., 1.)) * k * k * 1.6; }`);
}
/** Afterburner light spilling onto the tail surfaces. Only the player's jet has it, so its materials are separate instances. */
const BAYS = { rect: [0, 1, 2].map(() => new THREE.Vector4()), top: { value: new THREE.Vector3() }, open: { value: 0 } }; // where the belly of the jet you fly is open for its wheels
function glow(s, m, exits, gain, noz = .5) {
  s.uniforms.uNoz = { value: noz }; s.uniforms.uBay = { value: BAYS.rect }; s.uniforms.uBayY = BAYS.top; s.uniforms.uBayK = BAYS.open;
  s.uniforms.uHeat = m.userData.heat ??= { value: 0 }; const half = exits.length >> 1, mid = l => l.reduce((v, e) => v.add(e), new THREE.Vector3()).divideScalar(l.length), a = (exits.length > 2 ? [mid(exits.slice(0, half)), mid(exits.slice(half))] : exits).map(e => new THREE.Vector3(e.x, e.y, e.z + .7)); /* four engines glow as two pairs */ s.uniforms.uEx = { value: [a[0], a[1] || a[0]] }; s.uniforms.uTwo = { value: a.length > 1 ? 1 : 0 };
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 gP, gN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n gP = (modelMatrix * vec4(position, 1.)).xyz; gN = mat3(modelMatrix) * normal;');
  s.uniforms.uInv = m.userData.inv ??= { value: new THREE.Matrix4() };
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 gP, gN; uniform float uHeat, uTwo, uBayK, uNoz; uniform vec3 uEx[2], uBayY; uniform vec4 uBay[3]; uniform mat4 uInv;
    vec3 petal(vec3 p, vec3 e){ float a = e.z - .7 - p.z, r = length(p.xy - e.xy) / uNoz, w = smoothstep(1.55, 1.25, r) * smoothstep(1.35, .0, a) * smoothstep(-.5, -.1, a); return mix(vec3(.55, .05, .0), vec3(3.0, 1.0, .13), w * w) * w * w; } // the nozzle's own metal, red to orange hot towards its rim
    float burn(vec3 p, vec3 n, vec3 e){ vec3 d = e - p; float l = dot(d, d); return max(dot(n, d) / sqrt(l) * .75 + .25, 0.) / (1. + l * .55) * smoothstep(-6., 1.5, p.z - e.z + 5.); }`)
    .replace('#include <emissivemap_fragment>', `{ vec3 p = (uInv * vec4(gP, 1.)).xyz; if (uBayK > .5) for (int i = 0; i < 3; i++) { vec2 e = abs(p.xz - uBay[i].xy) - uBay[i].zw; if (max(e.x, e.y) < 0. && p.y < uBayY[i]) discard; } vec3 n = normalize(mat3(uInv) * gN); float b = burn(p, n, uEx[0]) + burn(p, n, uEx[1]) * uTwo; totalEmissiveRadiance += vec3(1., .36, .1) * b * uHeat * ${gain.toFixed(1)} * 1.35 * (diffuseColor.rgb * 1.6 + .08); totalEmissiveRadiance += (petal(p, uEx[0]) + petal(p, uEx[1]) * uTwo) * uHeat * uHeat * (.55 + 1.3 * diffuseColor.rgb); }`);
}

// ---------- afterburner ----------
/* A volume of burning gas behind each nozzle, added up along every line of sight in a few steps. A real burner flame is long, slim and half transparent: violet and pink,
 * with a row of shock diamonds where the jet of gas bounces between squeezing and spreading, a pale sheath around it, and a tail that thins out to grey haze. */
const FLAME_VS = /* glsl */`varying vec3 vP; varying vec3 vC; void main(){ vP = position; vC = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FLAME_FS = /* glsl */`varying vec3 vP, vC; uniform sampler2D t; uniform float k, uT, uSeed, uDia, uDen, uG, uV, uLip; uniform vec3 uS; const float HULL = 1.25, N = 10.;
  void main(){ // local space: across in nozzle radii, along 0-1
    vec3 d = normalize(vP - vC); float A = dot(d.xy, d.xy), B = dot(vP.xy, d.xy), C = dot(vP.xy, vP.xy) - HULL * HULL, far = A > 1e-6 ? (-B + sqrt(max(B * B - A * C, 0.))) / A : 9.;
    if (d.z > 1e-5) far = min(far, (1. - vP.z) / d.z); else if (d.z < -1e-5) far = min(far, -vP.z / d.z); far = max(far, 0.); float ds = length(d * uS) * far / N; // metres per step
    float sharp = 1. - smoothstep(.30, .85, abs(d.z) * uS.z * far / N / uDia); // bands finer than one step would only flicker
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uT * 7.3), tr = 1.; vec3 sum = vec3(0.);
    for (float i = 0.; i < N; i++) { vec3 p = vP + d * far * (i + j) / N; float z = p.z, l = max(z - uLip, 0.) / (1. - uLip), m = (z - uLip) * uS.z, r = length(p.xy);
      if (z < uLip) { if (d.z > -1e-4) continue; vec2 w = p.xy + d.xy * ((uLip - z) / d.z); if (dot(w, w) > .94) continue; } // fire still inside the nozzle only shows through its opening
      float n = textureLod(t, vec2(m * .060 - uT * 3.4 + uSeed, p.x * .23 - p.y * .17 + uSeed), 0.).b, n2 = textureLod(t, vec2(m * .16 - uT * 6.1, p.y * .19 - p.x * .15 + uSeed * 1.7), 0.).g;
      float R = mix(.97, .50, pow(l, .80)) * (1. + .05 * cos(m / uDia * 6.2831) * exp(-l * 3.)), q = r / R + (n - .47) * l * 1.1; if (q > 1.12) continue;
      float body = smoothstep(1.1, .72, q) * smoothstep(1., .30, l + (n2 - .45) * .30), cell = fract(m / uDia + .5) * 2. - 1., tri = 1. - abs(cell);
      float dia = smoothstep(-.05, .42, tri - q * .78) * exp(-l * 2.3) * sharp, gap = (1. - tri) * exp(-l * 2.0) * sharp, sheath = exp(-pow((q - .84) / .13, 2.)) * exp(-l * 1.9), fade = exp(-l * 1.55);
      vec3 c = mix(vec3(.98, .27, .40), vec3(.56, .38, .98), clamp(q * .70 + (n - .47) * 1.3 + l * .10, 0., 1.)) * (.50 + .95 * n2); // pink inside, violet outside
      c *= 1. - .80 * gap; c += vec3(1.30, .96, 1.42) * dia + vec3(.58, .46, .92) * sheath * (.45 + .55 * tri); c += vec3(1.5, .48, .10) * exp(-m / uDia * 1.9) * (1. - q * .5) * step(0., m); // the first hand's breadth is still orange from the nozzle
      c = mix(c * fade * 1.25, vec3(.30, .23, .25) * (.5 + .6 * n), smoothstep(.28, .90, l)); // a thin greyish tail
      c = mix(c, c * vec3(.55, .62, 1.75) + vec3(.30, .25, 1.1) * fade, uV); // a scramjet burns blue-violet
      float a = 1. - exp(-body * ds * uDen * (.13 + .30 * fade + .62 * dia + .30 * sheath)); sum += c * a * tr; tr *= 1. - a * .72; if (tr < .04) break; }
    float o = smoothstep(0., .35, k); gl_FragColor = vec4(sum * o * uG, (1. - tr) * o * .72); }`;
let plumeG, seeds = 0; const DEEP = .55;
/** One fire per exhaust. Each hangs on its own nozzle (see pose), so it turns with the nozzle around the nozzle's hinge and can never slide out of it. */
function flames(id, b, exits, noAB) {
  if (!plumeG) { plumeG = new THREE.CylinderGeometry(1.25, 1.25, 1, 20, 1, false); plumeG.rotateX(Math.PI / 2); plumeG.translate(0, 0, .5); }
  const hot = { uHeat: { value: 0 }, uBurn: { value: 0 } }, sh = { k: { value: 0 }, uT: U.time, t: { value: TEX.noise }, uDia: { value: b.r * 1.5 }, uDen: { value: 1.5 / b.r }, uG: { value: 1 }, uV: { value: 0 } }, list = [], plumes = [];
  exits.forEach((e, i) => {
    const g = new THREE.Group(), at = e.clone(); g.position.copy(e); g.userData.at = at; list.push(g); const n = nozzleInside(id, i, hot); if (n) g.add(n.mesh); if (noAB) return;
    const rx = n ? n.b.r[0] * .97 : b.r, ry = n ? n.b.r[1] * .97 : b.r * b.flat, lip = n ? n.b.at : 0, size = new THREE.Vector3(rx, ry, 1), uLip = { value: 0 };
    const o = new THREE.Mesh(plumeG, new THREE.ShaderMaterial({ uniforms: { ...sh, uS: { value: size }, uLip, uSeed: { value: (seeds++ * .37) % 7 } }, vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); if (n) o.position.set(n.b.c[0], n.b.c[1], 0); o.position.z = -lip - DEEP; o.renderOrder = 8; o.frustumCulled = true; g.add(o); plumes.push({ o, rx, ry, size, uLip });
  });
  return { list, set(heat, hyp = 0) {
    const h = clamp((heat - .55) / .45, 0, 1), t = U.time.value, L = DEEP + b.r * (6 + h * 15 + hyp * 20) * (1 + .025 * Math.sin(t * 61) + .025 * Math.sin(t * 37 + 1)); sh.k.value = h; sh.uV.value = Math.min(1, hyp * 2.2); sh.uG.value = 1 - .42 * SKY.t.night; /* eyes used to the dark need less */
    for (const p of plumes) { p.o.visible = h > .01; p.o.scale.set(p.rx, p.ry, L); p.size.set(p.rx, p.ry, L).multiplyScalar(WORLD.visScale); p.uLip.value = DEEP / L; }
    hot.uHeat.value = noAB ? heat * .35 : Math.min(1, heat / .6); hot.uBurn.value = noAB ? 0 : h * Math.sqrt(h) * (.92 + .08 * Math.sin(t * 47)) * (1 - .5 * SKY.t.night); } };
}
let tears = 0;
/** The door over the lift fan. Only the STOVL jet has one. */
function hoverKit(v) {
  const root = new THREE.Group(), black = mats.tyre ??= lit(new THREE.MeshStandardMaterial({ color: 0x141516, roughness: .9 }), 'plain'); const put = (g, m, x, y, z, o = root) => { const k = new THREE.Mesh(g, m); k.position.set(x, y, z); k.castShadow = true; o.add(k); return k; };
  const hinge = new THREE.Group(); hinge.position.set(0, v.fan[1], v.fan[2] + .75); const door = put(new THREE.BoxGeometry(1.15, .06, 1.5), black, 0, 0, -.75, hinge); door.material = mats.fan ??= lit(new THREE.MeshStandardMaterial({ color: 0x6c7276, roughness: .7, metalness: .1 }), 'plain'); root.add(hinge); const well = put(new THREE.CylinderGeometry(.55, .55, .05, 24), black, 0, v.fan[1] - .02, v.fan[2], root);
  return { root, set(h) { root.visible = h > .02; if (!root.visible) return; hinge.rotation.x = Math.min(1, h * 1.6) * 1.15; well.visible = h > .1; } };
}
const Q = new THREE.Quaternion(), QY = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0);
/** hero: the jet the camera follows. It gets burner light on its tail and never drops to the distant model. paint: a rival's colours; yours are set with repaint(). */
export function aircraftModel(id, team = 0, hero = false, paint = null) {
  const L = hero && full[id] || lib[id], liv = hero ? livery(id, 'you', lib[id]) : paint ? put(livery(id, 'foe', L), paint) : null, root = new THREE.Group(), near = new THREE.Group(), far = new THREE.Group(), moving = [], heats = [], bodies = []; root.add(near, far); far.visible = false;
  for (const p of L.parts) {
    const m = surface(id, team ? 1 : 0, p.cls, hero && (p.cls === 'skin' || p.cls === 'metal'), L, null, liv), k = new THREE.Mesh(p.g, m); k.position.copy(p.pivot);
    k.castShadow = p.cls !== 'glass'; k.receiveShadow = p.cls !== 'glass'; if (p.cls === 'glass') k.renderOrder = 4; if (m.userData.heat || (hero && p.cls !== 'glass')) heats.push(m);
    if (p.name === 'lod1') { far.add(k); continue; } near.add(k); if (p.name !== 'body') moving.push([k, p.name, p.axis, p.name.endsWith('L') ? 1 : -1]); else bodies.push([k, p.cls]);
  }
  const kit = L.c.vtol ? hoverKit(L.c.vtol) : null; if (kit) near.add(kit.root);
  const fl = flames(id, L.c.burner, L.exits, L.c.noAB); fl.list.forEach(f => { root.add(f); const at = f.position, p = L.parts.find(q => q.exit && q.exit.distanceToSquared(at) < 1e-6); f.userData.noz = p && moving.find(([, n]) => n === p.name)?.[0]; });
  const lamp = new THREE.SphereGeometry(.075, 8, 6); L.tips.forEach(t => { const l = new THREE.Mesh(lamp, new THREE.MeshBasicMaterial({ color: t.x > 0 ? new THREE.Color(.15, 2.6, .7) : new THREE.Color(3, .16, .1) })); const arm = moving.find(([, n]) => n === (t.x > 0 ? 'wingR' : 'wingL')); if (arm) { l.position.copy(t).sub(arm[0].position); arm[0].add(l); } else { l.position.copy(t); near.add(l); } });
  const s = WORLD.visScale, up = a => a.map(v => v.clone().multiplyScalar(s)), tv = hero ? 1 : 1; root.scale.setScalar(s); let flap = 0, tvp = 0, tvy = 0, swept = 0; const tips = up(L.tips);
  let wheels = null; const plan = L.c.gear ? gearPlan(id, L.c, L.parts.filter(p => p.name !== 'lod1')) : null;
  return {
    /** From the model's origin down to the tyres. */
    feet: plan ? plan.foot * s : 0,
    /** Landing gear, 0 up to 1 down. Built the first time a jet needs it. */
    gear(k, night = 0) { if (!plan || (k <= 0 && !wheels)) return; (wheels ??= buildGear(id, L.c, L.parts.filter(p => p.name !== 'lod1'), near, hero, surface(id, team ? 1 : 0, 'skin', false, L, null, liv), hero ? BAYS : null)).set(k, night); }, spin(m) { wheels?.roll(m / s); },
    root, far, near, wing: L.c.wing, tips, lex: up(L.lex), exits: up(L.exits), gun: new THREE.Vector3(...L.c.gun).multiplyScalar(s), length: L.c.length * s,
    /** Tears off the wing on one side (-1 left, 1 right). Returns the loose wing as an object of its own. */
    tear(side) {
      const at = L.c.wing.root * 1.3, tag = ++tears, wingP = new THREE.Group(); wingP.scale.setScalar(s); this.broken = true;
      const arms = moving.filter(([, n]) => n === (side < 0 ? 'wingL' : 'wingR')); if (arms.length) { for (const [k] of arms) { const w = new THREE.Mesh(k.geometry, k.material); w.position.copy(k.position); w.quaternion.copy(k.quaternion); w.castShadow = true; wingP.add(w); k.visible = false; } far.visible = false; near.visible = true; return { root: wingP, free: null }; } // a swing wing comes off whole
      for (const [k, cls] of bodies) { if (cls === 'glass') continue; const h = hero && (cls === 'skin' || cls === 'metal'), w = new THREE.Mesh(k.geometry, surface(id, team ? 1 : 0, cls, false, L, { id: 'w' + tag, cut: { value: new THREE.Vector4(side, at, -1, 0) } }, liv)); w.castShadow = true; wingP.add(w); k.material = surface(id, team ? 1 : 0, cls, h, L, { id: 'j' + tag, cut: { value: new THREE.Vector4(side, at, 1, 0) } }, liv); if (k.material.userData.heat) heats.push(k.material); }
      for (const [k, n] of moving) if (/^(flap|ail|slat)/.test(n) && (n.endsWith('L') ? -1 : 1) === side) k.visible = false; far.visible = false; near.visible = true; return { root: wingP, free() { for (const m in mats) if (m.endsWith('#w' + tag) || m.endsWith('#j' + tag)) { mats[m].dispose(); delete mats[m]; } } };
    },
    /** c: controls, heat 0-1, aoa in radians, travel: nozzle limits [pitch, yaw], hover 0-1: nozzle swung down for vertical flight, sweep 0-1: swing wings back */
    pose(c, heat, aoa = 0, travel = [0, 0], hover = 0, sweep = 0) {
      if (kit) kit.set(hover);
      flap += (clamp(aoa * .8, -.05, .3) - flap) * .12; tvp += (clamp(c.pitch, -1, 1) * travel[0] - tvp) * .25; tvy += (clamp(c.yaw + c.roll * .25, -1, 1) * travel[1] - tvy) * .25;
      for (const [k, n, ax, sd] of moving) { // positive rotation about +X lowers the trailing edge
        if (n[0] === 'e' || n[0] === 'p') k.quaternion.setFromAxisAngle(ax, -c.pitch * .34 - c.roll * .15 * sd * (n[0] === 'e' ? 1 : 0));
        else if (n.startsWith('can')) k.quaternion.setFromAxisAngle(ax, clamp(c.pitch * .34 - aoa * .5, -.45, .35) + c.roll * .08 * sd); // canards work the other way round, and follow the wind
        else if (n.startsWith('wing')) k.quaternion.setFromAxisAngle(ax, sweep * .916 * sd);
        else if (n.startsWith('flap')) k.quaternion.setFromAxisAngle(ax, flap + c.roll * .22 * sd);
        else if (n.startsWith('slat')) k.quaternion.setFromAxisAngle(ax, -clamp(aoa * 1.3, 0, .42)); // the front edge of the wing droops when the jet pulls
        else if (n.startsWith('ail')) k.quaternion.setFromAxisAngle(ax, c.roll * .4 * sd);
        else if (n.startsWith('rud') || n.startsWith('fin')) k.quaternion.setFromAxisAngle(ax, c.yaw * (n[0] === 'f' ? .28 : .42) + (c.brake && n !== 'rud' ? .3 * sd : 0));
        else if (n.startsWith('noz')) { k.quaternion.setFromAxisAngle(XA, -tvp + hover * 1.62).premultiply(QY.setFromAxisAngle(Y, tvy)); const o = L.c.noAB ? 1 : .96 + heat * .08; if (id !== 'f22') k.scale.set(o, o, 1); }
      }
      if (sweep !== swept) { swept = sweep; for (const [k, n] of moving) if (n.startsWith('wing')) L.tips.forEach((t, i) => { if (t.x > 0 === (n === 'wingR')) tips[i].copy(t).sub(k.position).applyQuaternion(k.quaternion).add(k.position).multiplyScalar(s); }); } // the wing tips move with the wings
      for (const f of fl.list) { const n = f.userData.noz; if (n) { f.position.copy(f.userData.at).sub(n.position).multiply(n.scale).applyQuaternion(n.quaternion).add(n.position); f.quaternion.copy(n.quaternion); f.scale.copy(n.scale); } } /* the fire goes wherever its nozzle goes */ fl.set(heat, this.hypK || 0);
      if (hero) { root.updateMatrixWorld(); for (const m of heats) if (m.userData.heat) { m.userData.heat.value = L.c.noAB ? 0 : clamp((heat - .45) / .55, 0, 1); m.userData.inv.value.copy(root.matrixWorld).invert(); } } if (liv && liv.k.value.x) { if (!hero) root.updateMatrixWorld(); liv.i.value.copy(root.matrixWorld).invert(); }
    },
    /** 0 to 1: how hard the air is burning on the leading edges. */
    hyper(k) { this.hypK = k; for (const m of heats) if (m.userData.hyp) m.userData.hyp.value = k; },
    lod(d) { const f = !hero && d > 900 && !this.broken; if (f !== far.visible) { far.visible = f; near.visible = !f; } root.visible = root.userData.on !== false; },
  };
}

// ---------- ordnance ----------
/* Real proportions: an AIM-9X is 3.0 m long and 13 cm thick, an AIM-120 3.7 m and 18 cm. They are drawn at 1.5 times life size so you can still see them leave.
 * body: [distance from the nose, radius] pairs. fins: [front of the root, root chord, tip chord, span, sweep, count, turn]. bands: coloured rings. */
const GREY = [.60, .62, .64], DARK = [.045, .047, .05], WHITE = [.74, .75, .76], GREEN = [.20, .235, .15], YEL = [.62, .46, .06], BRN = [.26, .14, .07], GLASS = [.02, .03, .05];
const BUILD = {
  aim9: { len: 3.02, body: [[0, .012], [.03, .038], [.08, .056], [.16, .0635], [2.98, .0635], [3.02, .052]], fins: [[.52, .20, .07, .13, .13, 4, .785], [2.62, .36, .22, .16, .12, 4, .785]], nose: [.10, GLASS], bands: [[.95, .05, YEL], [1.75, .05, BRN]], col: GREY },
  amraam: { len: 3.66, body: [[0, .006], [.12, .034], [.30, .064], [.52, .083], [.66, .089], [3.62, .089], [3.66, .075]], fins: [[1.42, .46, .05, .20, .38, 4, .785], [3.22, .34, .10, .19, .20, 4, .785]], nose: [.55, WHITE], bands: [[1.05, .05, YEL], [2.2, .05, BRN]], col: GREY },
  long: { len: 4.2, body: [[0, .012], [.18, .06], [.45, .12], [.8, .165], [1.05, .19], [4.14, .19], [4.2, .15]], fins: [[1.9, 1.35, .75, .17, .55, 4, .785], [3.62, .5, .2, .28, .25, 4, .785]], nose: [.8, WHITE], bands: [[1.35, .06, YEL]], col: WHITE },
  sam: { len: 5.3, body: [[0, .012], [.25, .08], [.6, .15], [.95, .19], [1.2, .20], [5.2, .20], [5.3, .15]], fins: [[4.45, .75, .3, .34, .42, 4, .785]], nose: [.95, WHITE], bands: [[1.5, .07, YEL], [3.1, .07, BRN]], col: GREEN },
  agm: { len: 2.6, body: [[0, .05], [.05, .10], [.16, .135], [.3, .15], [2.5, .15], [2.6, .11]], fins: [[.95, 1.25, .28, .21, .97, 4, .785], [2.32, .22, .2, .20, .02, 4, .785]], nose: [.12, GLASS], bands: [[.6, .05, YEL]], col: GREEN },
  rocket: { len: 1.7, body: [[0, .008], [.12, .024], [.28, .035], [1.66, .035], [1.7, .03]], fins: [[1.55, .13, .08, .07, .05, 3, 0]], nose: [.3, DARK], bands: [], col: GREEN },
  bomb: { len: 3.3, body: [[0, .05], [.1, .075], [.55, .075], [.62, .10], [.9, .19], [1.25, .228], [2.0, .228], [2.55, .15], [2.75, .11], [3.3, .10]], fins: [[.42, .16, .08, .12, .08, 4, .785], [2.72, .55, .4, .26, .14, 4, .785]], nose: [.08, GLASS], bands: [[1.05, .05, YEL]], col: GREEN },
  glide: { len: 1.8, body: [[0, .015], [.18, .06], [.35, .095], [1.7, .095], [1.8, .08]], fins: [[1.5, .22, .12, .13, .08, 4, .785]], nose: [.0, GREY], bands: [[.5, .04, YEL]], col: GREY, wing: [.85, .16, .8, .45] },
  cruise: { len: 4.3, body: [[0, .03], [.2, .13], [.6, .23], [1.0, .27], [3.7, .27], [4.3, .17]], fins: [[3.75, .42, .28, .42, .16, 3, 1.571]], nose: [.15, GLASS], bands: [], col: GREY, wing: [2.0, .36, 1.35, .35] },
  boost: { len: 6.6, body: [[0, .02], [.5, .12], [1.3, .24], [1.7, .33], [6.5, .33], [6.6, .26]], fins: [[5.6, .85, .4, .42, .4, 4, .785]], nose: [1.6, DARK], bands: [[1.9, .08, YEL]], col: WHITE },
  ballistic: { len: 12.6, body: [[0, .06], [1.2, .26], [2.6, .42], [3.4, .44], [4.2, .55], [12.3, .55], [12.6, .45]], fins: [[11.2, 1.3, .6, .55, .6, 4, .785]], nose: [2.6, DARK], bands: [[4.3, .2, WHITE], [8.4, .2, WHITE]], col: GREEN },
};
export const ORDNANCE = Object.keys(BUILD), JETS = Object.keys(MODEL);
const KIND = w => w.type === 'missile' ? (w.sam ? 'sam' : w.id === 'agm183' || w.boost ? 'boost' : w.arm ? 'long' : w.kind === 'ground' ? 'agm' : w.cls === 'ir' ? 'aim9' : w.heavy || w.ramjet ? 'long' : 'amraam') : w.type;
function shell(m) {
  const P = [], C = [], I = [], S = 14, z0 = -m.len / 2, put = (x, y, z, c) => { P.push(x, y, z); C.push(...c); return P.length / 3 - 1; }, rows = []; const cut = [...m.body]; for (const [a, l] of m.bands) for (const q of [a, a + .001, a + l, a + l + .001]) { const j = cut.findIndex(b => b[0] > q), p = cut[j - 1], n = cut[j]; if (j > 0) cut.splice(j, 0, [q, p[1] + (n[1] - p[1]) * (q - p[0]) / (n[0] - p[0])]); }
  cut.forEach(([z, r]) => { let c = m.col; if (z <= m.nose[0]) c = m.nose[1]; for (const [a, l, b] of m.bands) if (z > a && z <= a + l) c = b; if (z > m.len - .02) c = DARK; const row = []; for (let i = 0; i <= S; i++) { const a = i / S * 6.28318; row.push(put(Math.cos(a) * r, Math.sin(a) * r, z0 + z, c)); } rows.push(row); });
  for (let k = 0; k < rows.length - 1; k++) for (let i = 0; i < S; i++) { const a = rows[k][i], b = rows[k][i + 1], c = rows[k + 1][i], d = rows[k + 1][i + 1]; I.push(a, b, c, b, d, c); }
  const e = put(0, 0, z0 + m.len - .05, [.01, .01, .01]), last = rows.at(-1); for (let i = 0; i < S; i++) I.push(last[i], last[i + 1], e);
  const plate = (q, nx, ny, nz, th, c) => { for (const s of [1, -1]) { const k = q.map(v => put(v[0] + nx * th * s, v[1] + ny * th * s, v[2] + nz * th * s, c)); if (s > 0) I.push(k[0], k[1], k[2], k[0], k[2], k[3]); else I.push(k[0], k[2], k[1], k[0], k[3], k[2]); } };
  for (const [z, rc, tc, sp, sw, n, turn] of m.fins) { let r = .05; for (let j = 1; j < m.body.length; j++) if (m.body[j][0] >= z) { r = m.body[j][1]; break; } r *= .9; for (let i = 0; i < n; i++) { const a = i / n * 6.28318 + turn, c = Math.cos(a), s = Math.sin(a), f = z0 + z; plate([[c * r, s * r, f], [c * (r + sp), s * (r + sp), f + sw], [c * (r + sp), s * (r + sp), f + sw + tc], [c * r, s * r, f + rc]], -s, c, 0, .006, m.col === GREEN ? GREEN : GREY); } }
  if (m.wing) { const [z, ch, sp, sw] = m.wing; for (const s of [-1, 1]) plate([[0, .08, z0 + z], [s * sp, .08, z0 + z + sw], [s * sp, .08, z0 + z + sw + ch * .8], [0, .08, z0 + z + ch]], 0, 1, 0, .012, GREY); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals(); // flat plates, but a smooth round body
  const p = g.attributes.position, nn = g.attributes.normal, bodyN = (rows.length - 1) * S * 6; for (let i = 0; i < bodyN; i++) { const l = Math.hypot(p.getX(i), p.getY(i)) || 1, z = nn.getZ(i), k = Math.sqrt(Math.max(0, 1 - z * z)); nn.setXYZ(i, p.getX(i) / l * k, p.getY(i) / l * k, z); } return g;
}
/** The rocket flame: a long jet behind the nozzle that always faces the camera, and a hot point that stays visible from kilometres away. */
function flameGeo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]); return g; }
const flameMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: U.time, uS: { value: Math.random() * 50 }, uL: { value: new THREE.Vector4(5, .3, 1, 0) } },
  vertexShader: `uniform float uT, uS; uniform vec4 uL; varying vec2 q; varying float vP; void main(){ vP = position.z; vec4 tail = modelMatrix * vec4(0., 0., uL.w, 1.); vec3 ax = normalize((modelMatrix * vec4(0., 0., 1., 0.)).xyz), e = tail.xyz - cameraPosition; float d = length(e), fl = .88 + .12 * sin(uT * 91. + uS) + .08 * sin(uT * 57. + uS * 3.);
    if (position.z < .5) { vec3 s = cross(ax, e / d); float l = length(s); s = l > .001 ? s / l : vec3(0., 1., 0.); q = position.xy; float w = max(uL.y * mix(.75, 1.9, position.x), d * .0011); vec3 p = tail.xyz + ax * position.x * uL.x * fl + s * position.y * w; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }
    else { q = position.xy; float r = max(uL.y * 3.2, d * .0058) * fl * uL.z; vec4 v = viewMatrix * tail; v.xy += position.xy * r; v.z += .3; gl_Position = projectionMatrix * v; } }`,
  fragmentShader: `uniform float uT, uS; varying vec2 q; varying float vP; void main(){ vec3 c; if (vP < .5) { float x = q.x, y = abs(q.y), k = pow(max(1. - x, 0.), 1.25), b = smoothstep(1., .0, y / (.35 + .65 * x + .001)), core = smoothstep(.55 - x * .35, .0, y); float di = .82 + .30 * sin(x * 38. - uT * 30.) * (1. - x); c = (vec3(13., 5.2, 1.3) * b * b + vec3(12., 11., 8.5) * core * (1. - x * .8)) * k * di * smoothstep(0., .03, x + .02); }
    else { float r = length(q), g = max(1. - r, 0.); c = vec3(16., 8.5, 3.) * pow(g, 3.2) * .55 + vec3(16., 14., 10.) * smoothstep(.30, .08, r); } if (c.r < .01) discard; gl_FragColor = vec4(c, 1.); }` });
const ordG = {}; let flG;
export function ordnance(w) {
  if (typeof w === 'string') w = { type: w }; const kind = KIND(w), m = BUILD[kind]; ordG[kind] ??= shell(m); const mt = mats.ord ??= lit(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: .42, metalness: .25, side: THREE.DoubleSide }), 'ord');
  const k = new THREE.Mesh(ordG[kind], mt); k.castShadow = true; k.scale.setScalar(kind === 'cruise' ? 1.6 : kind === 'ballistic' ? 1.35 : 1.5); k.userData.len = m.len;
  const f = new THREE.Mesh(flG ??= flameGeo(), flameMat()), r = m.body.at(-1)[1]; f.frustumCulled = false; f.renderOrder = 7; f.visible = false; f.material.uniforms.uL.value.set(kind === 'rocket' ? 2.4 : kind === 'cruise' ? 1.6 : 3.2 + m.len * 1.1, Math.max(r * 2.0, .10), kind === 'cruise' ? .6 : 1, m.len / 2); k.add(f); k.userData.flame = f; return k;
}
