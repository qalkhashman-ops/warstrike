import * as THREE from 'three';
import { G, U, clamp, damp, rand } from '../core/state.js';
import { MACH } from '../config.js';
import { SKY_GLSL, SKYU } from '../core/sky.js';
import { TEX } from '../core/textures.js';

/* What air does around a hard-turning jet:
 *  - low pressure above the wing drops the air below its dew point, so a sheet of cloud forms over the wing and tears off behind it
 *  - the wingtips and the strakes ahead of the wing shed spinning vortices that show up as white ropes
 *  - near Mach 1 a cone of condensation stands around the fuselage */
const VS = /* glsl */`attribute vec3 aW; uniform float uT, uK, uLift; varying vec3 vW, vO, vN; varying vec2 vQ;
  void main(){ vW = aW; vec3 p = position; p.y += uLift * uK * aW.y * (.4 + .6 * sin(aW.x * 3.14)); p.y += sin(aW.x * 9. - uT * 34. + aW.z * 5.) * .07 * aW.x * uK; vec4 w = modelMatrix * vec4(p, 1.); vO = w.xyz - cameraPosition; vN = mat3(modelMatrix) * normal; vQ = vec2(p.x, p.z); gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = SKY_GLSL + /* glsl */`uniform sampler2D t; uniform float uT, uK, uSeed; varying vec3 vW, vO, vN; varying vec2 vQ;
  void main(){ // vW: x chord 0-1, y shell height, z span 0-1
    float flow = uT * 2.3 + uSeed; float a1 = texture2D(t, vec2(vQ.x * .07 + uSeed, vQ.y * .035 - flow * .5)).b, a2 = texture2D(t, vec2(vQ.x * .2, vQ.y * .08 - flow * .9)).g;
    float a3 = texture2D(t, vec2(vQ.x * .55 + uSeed, vQ.y * .1 - flow * 1.6)).b, n = a1 * .55 + a2 * .35 + a3 * .3; // long streaks along the flow
    #ifdef CONE
      float shape = smoothstep(0., .1, vW.x) * pow(1. - vW.x, 1.3) * 1.25;
    #else
      float shape = smoothstep(0., .22, vW.x) * smoothstep(1., .5, vW.x) * smoothstep(1., .62, vW.z + (a2 - .5) * .3);
    #endif
    float a = smoothstep(.72 - uK * .52, 1.12 - uK * .3, shape * (.38 + n * 1.15)) * uK; vec3 d = normalize(vO); float rim = abs(dot(d, normalize(vN))); a *= mix(.35, 1., smoothstep(0., .5, rim)) * ALPHA; if (a < .004) discard;
    float l = clamp(dot(normalize(vN), WS_SUN) * .5 + .5, 0., 1.), fs = pow(max(dot(d, WS_SUN), 0.), 4.);
    vec3 c = WS_AMB * 1.5 + .05 * (1. - WS_NIGHT * .85) + (WS_SUNC * WS_HERE) * .31831 * l * (.25 + n * .8) * .85 + (WS_SUNC * WS_HERE) * .09 * fs; gl_FragColor = vec4(wsApplyHaze(c, vO, cameraPosition.y), min(a, .92)); }`;
const cache = {};
function wingSheet(w) { // cambered shell over both wings plus the body between them
  const key = JSON.stringify(w); if (cache[key]) return cache[key]; const NX = 22, NZ = 16, P = [], A = [], I = [], span = w.tip * .97;
  for (let j = 0; j <= NX; j++) for (let i = 0; i <= NZ; i++) {
    const x = (j / NX * 2 - 1) * span, ax = Math.abs(x), f = clamp((ax - w.root) / (w.tip - w.root), 0, 1), le = w.le[0] + (w.le[1] - w.le[0]) * f, te = w.te[0] + (w.te[1] - w.te[0]) * f, ch = te - le, c = i / NZ;
    const body = clamp(1 - ax / w.root, 0, 1); P.push(x, w.y + body * .75 + .12 + Math.sin(Math.min(c * 1.25, 1) * Math.PI) * .22, le + ch * (.12 + c * 1.45)); A.push(c, 1, ax / span);
  }
  for (let j = 0; j < NX; j++) for (let i = 0; i < NZ; i++) { const a = j * (NZ + 1) + i, b = a + NZ + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(A, 3)); g.setIndex(I); g.computeVertexNormals(); return cache[key] = g;
}
function coneGeo(r) { const g = new THREE.CylinderGeometry(r * 1.7, r * .55, r * 1.25, 48, 10, true); g.rotateX(Math.PI / 2); const p = g.attributes.position, u = g.attributes.uv, A = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) A.set([u.getY(i), 0, .3], i * 3); g.setAttribute('aW', new THREE.BufferAttribute(A, 3)); return g; }
const mat = (def, seed, lift) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...SKYU, t: { value: TEX.noise }, uT: U.time, uK: { value: 0 }, uSeed: { value: seed }, uLift: { value: lift } }, vertexShader: VS, fragmentShader: FS, defines: def });

const P = new THREE.Vector3(), D = new THREE.Vector3(), W = new THREE.Vector3();
export class Vapor {
  constructor(plane) {
    this.p = plane; const m = plane.model, w = m.wing; this.k = 0; this.c = 0; this.tr = m.tips.map(() => null); this.lx = m.lex.map(() => null); this.sheets = [];
    for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(wingSheet(w), mat({ ALPHA: ['.40', '.28', '.18'][i] }, i * .37, .25 + i * .55)); s.renderOrder = 6; s.visible = false; m.near.add(s); this.sheets.push(s); }
    const cg = cache['c' + w.tip] ??= coneGeo(Math.min(w.tip * .52, 5)); this.cone = new THREE.Mesh(cg, mat({ ALPHA: '.42', CONE: 1 }, .6, 0)); this.cone.position.z = w.le[0] + 2.4; this.cone.renderOrder = 6; this.cone.visible = false; m.near.add(this.cone);
  }
  update(dt, near) {
    const p = this.p, m = p.model, T = G.trails, g = Math.abs(p.g), q = clamp(p.ias / 170, 0, 1.2), humid = clamp(1.25 - p.pos.y / 7000, .35, 1.1) * (p.spec.noAB ? .5 : 1), abil = p.special?.dir ? .30 : p.special?.t > 0 && p.special.id !== 'dash' ? .55 : 0;
    // Lift on the wing sets how much cloud there is. High alpha at low speed also counts, which is what makes a Cobra smoke.
    const load = clamp((g - 5.5) / 5.5, 0, 1) * .72 * q + clamp((Math.abs(p.aoa) - .3) * 1.4, 0, 1) * clamp((p.ias - 60) / 90, 0, 1); const want = p.alive ? clamp((load + abil * q) * humid, 0, 1) : 0;
    this.k += (want - this.k) * damp(want > this.k ? 9 : 5, dt); const mach = p.speed / MACH, near1 = p.alive ? Math.exp(-(((mach - 1.0) / .055) ** 2)) : 0; this.hang = clamp((this.hang || 0) + (near1 > .15 ? dt : -dt * 1.5), 0, 4); const tr = near1 * humid * clamp((3.2 - this.hang) / 1.4, 0, 1); /* it flashes up on the way through, not for as long as you stay there */ this.c += (tr - this.c) * damp(5, dt);
    this.sheets.forEach((s, i) => { s.visible = this.k > .03; s.material.uniforms.uK.value = clamp(this.k * 1.1 - i * .1, 0, 1); }); this.cone.visible = this.c > .04; this.cone.material.uniforms.uK.value = this.c * .85;
    const rope = p.alive && near < 6000 ? clamp((g - 3.2) / 3.4 + abil, 0, 1) * humid * clamp((p.ias - 80) / 80, 0, 1) : 0;
    const run = (arr, pts, style, on, sc) => arr.forEach((t, i) => { if (on > .06) { P.copy(pts[i]).applyQuaternion(p.quat).add(p.pos); if (!t) arr[i] = T.open(style, P, sc); else T.move(t, P, on); } else if (t) { T.close(t); arr[i] = null; } });
    run(this.tr, m.tips, 'vortex', rope, 1); if (m.lex.length && near < 2500) run(this.lx, m.lex, 'strake', clamp((this.k - .25) * 1.5, 0, 1), 1); else if (this.lx[0]) this.lx.forEach((t, i) => { T.close(t); this.lx[i] = null; });
    // Shreds torn off the trailing edge, so the sheet dissolves into the wake instead of ending at an edge.
    if (this.k > .25 && near < 900) { this.e = (this.e || 0) + dt * 46 * this.k; const w = m.wing, s = p.root.scale.x; while (this.e > 1) { this.e--; const x = rand(-1, 1) * w.tip * .85 * s, f = Math.abs(x) / (w.tip * s); P.set(x, (w.y + rand(.2, 1)) * s, (w.te[0] + rand(-1.5, 1.5) * (1 - f)) * s).applyQuaternion(p.quat).add(p.pos); D.copy(p.vel).multiplyScalar(rand(.30, .62)).addScaledVector(p.up, rand(0, 10)); G.fx.smoke(P, D, rand(.10, .22), rand(1.0, 1.8), rand(2.6, 4.6), 1, 1.02, 1.06, .07 * this.k, 1.5); } }
  }
  stop() { for (const a of [this.tr, this.lx]) a.forEach((t, i) => { G.trails.close(t); a[i] = null; }); this.k = this.c = 0; this.sheets.forEach(s => { s.visible = false; }); this.cone.visible = false; }
}
