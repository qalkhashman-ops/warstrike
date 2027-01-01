import * as THREE from 'three';
import { G, U, clamp, damp, smooth } from '../core/state.js';
import { MACH } from '../config.js';
import { SKY_GLSL, SKYU } from '../core/sky.js';
import { TEX } from '../core/textures.js';
import { SKY } from '../world/weather.js';

/* What air does around a hard-turning jet:
 *  - low pressure above the wing cools the air below its dew point. A cloud flashes up over the wing, streams back and dissolves behind it
 *  - the wingtips and the strakes ahead of the wing shed thin, tightly wound vortices
 *  - near Mach 1 a collar of cloud stands around the fuselage
 * The clouds are real volumes: thin layers stacked on the wing, each showing one slice of the same streaming turbulence, so the tail fins stand in them and the edges have no outline. */
const LAYERS = 14;
const VS = /* glsl */`attribute vec3 aW, aD; attribute float iH; uniform float uK; varying vec3 vW, vO, vU, vQ; varying float vT;
  void main(){ vW = vec3(aW.xy, iH); vT = length(aD) * (.45 + .55 * uK); vec3 p = position + aD * (.45 + .55 * uK) * iH; vec4 w = modelMatrix * vec4(p, 1.); vO = w.xyz - cameraPosition; vU = normalize(mat3(modelMatrix) * aD); vQ = position; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = SKY_GLSL + /* glsl */`uniform sampler2D t; uniform float uT, uK, uSeed; varying vec3 vW, vO, vU, vQ; varying float vT;
  void main(){ float c = vW.x, f = vW.y, h = vW.z + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / LAYERS * 1.1, flow = uT * 2.6 + uSeed; // c: along the chord, 1 at the trailing edge. f: 0 body, 1 wingtip. h: height in the cloud
    vec2 a = vec2(AX * .16 + h * .10 + uSeed, vQ.z * .050 - flow), b = vec2(AX * .47 - h * .34, vQ.z * .15 - flow * 2.1), e = vec2(AX * 1.15 + h * .9, vQ.z * .42 - flow * 4.3);
    float n1 = texture2D(t, a).b, n2 = texture2D(t, b).g, n3 = texture2D(t, e).b, n = n1 * .52 + n2 * .32 + n3 * .22; // stretched along the flow
    float env = smoothstep(.02 + (1. - n1) * .16, .50, c) * smoothstep(1.85 - f * .35, .74, c + (n - .5) * .7) * smoothstep(1.93, 1.5, c) * SPAN;
    float top = smoothstep(1., .12, h + (.5 - n) * 1.9 + .06), foot = smoothstep(-.02, .10, h); // the upper side is torn, tall where the turbulence is strong
    float d = smoothstep(.0, .62, env * (1.05 + uK * .35) - (1. - n) * (1.16 - uK * .50)) * top * foot; if (d < .01) discard;
    vec3 v = normalize(vO), up = normalize(vU); float cs = abs(dot(v, up)), od = d * DENS * vT / LAYERS * uK / max(cs, .16), al = 1. - exp(-od); if (al < .003) discard;
    vec3 nr = normalize(up * .9 + vec3(n2 - .5, n3 - .5, n1 - .5) * 1.7); float l = clamp(dot(nr, WS_SUN) * .62 + .38, 0., 1.), deep = exp(-(1. - h) * vT * DENS * .95 * (.35 + d)), fs = pow(max(dot(v, WS_SUN), 0.), 5.);
    vec3 s = WS_SUNC * WS_HERE, col = WS_AMB * 1.35 * (.65 + .35 * deep) + .05 * (1. - WS_NIGHT * .85) + s * .31831 * l * (.22 + .78 * deep) * .80 + s * .07 * fs * (1. - d);
    gl_FragColor = vec4(wsApplyHaze(col, vO, cameraPosition.y), al); }`;
const cache = {};
function stack(P, W, D, I) { // one shell, drawn LAYERS times from the surface up
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 3)); g.setIndex(I);
  g.setAttribute('iH', new THREE.InstancedBufferAttribute(Float32Array.from({ length: LAYERS }, (_, i) => (i + .5) / LAYERS), 1)); g.instanceCount = LAYERS; g.computeBoundingSphere(); g.boundingSphere.radius += 2; return g;
}
function wingCloud(w) { // over both wings and the body between them
  const key = JSON.stringify(w); if (cache[key]) return cache[key]; const NX = 26, NZ = 14, P = [], A = [], D = [], I = [], span = w.tip, k = clamp(w.tip / 6.7, .8, 1.6);
  for (let j = 0; j <= NX; j++) for (let i = 0; i <= NZ; i++) {
    const x = (j / NX * 2 - 1) * span, ax = Math.abs(x), f = clamp((ax - w.root) / (w.tip - w.root), 0, 1), le = w.le[0] + (w.le[1] - w.le[0]) * f, te = w.te[0] + (w.te[1] - w.te[0]) * f, ch = te - le, c = i / NZ * 1.95, body = clamp(1 - ax / w.root, 0, 1);
    P.push(x, w.y + Math.sqrt(body) * .8 - .03, le + ch * (.06 + c * .94)); A.push(c, ax / span, 0); D.push(0, k * (1.35 - .95 * f) * (.10 + .90 * smooth(0, 1.0, c)), 0); // it swells over the thick part of the wing
  }
  for (let j = 0; j < NX; j++) for (let i = 0; i < NZ; i++) { const a = j * (NZ + 1) + i, b = a + NZ + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  return cache[key] = stack(P, A, D, I);
}
function collar(r) { // the cloud around the body at Mach 1: it starts at the skin, fans out backwards and ends torn
  const P = [], A = [], D = [], I = [], NA = 44, NZ = 10; for (let j = 0; j <= NA; j++) for (let i = 0; i <= NZ; i++) { const a = j / NA * 6.28318, u = i / NZ, c = u * 1.95, q = r * .20, th = r * (.06 + .95 * Math.pow(u, .75)); P.push(Math.cos(a) * q, Math.sin(a) * q, u * r * 1.55); A.push(c, .3, 0); D.push(Math.cos(a) * th, Math.sin(a) * th, r * .22 * u); }
  for (let j = 0; j < NA; j++) for (let i = 0; i < NZ; i++) { const a = j * (NZ + 1) + i, b = a + NZ + 1; I.push(a, a + 1, b, b, a + 1, b + 1); } return stack(P, A, D, I);
}
const mat = (def, seed) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...SKYU, t: { value: TEX.noise }, uT: U.time, uK: { value: 0 }, uSeed: { value: seed } }, vertexShader: VS, fragmentShader: FS, defines: { LAYERS: LAYERS + '.', ...def } });

const P = new THREE.Vector3(); let seed = 0;
export class Vapor {
  constructor(plane) {
    this.p = plane; const m = plane.model, w = m.wing; this.k = 0; this.c = 0; this.tr = m.tips.map(() => null); this.lx = m.lex.map(() => null); seed = (seed + .37) % 5;
    this.cloud = new THREE.Mesh(wingCloud(w), mat({ DENS: '2.3', AX: 'vQ.x', SPAN: 'smoothstep(1.02, .70, f + (n2 - .5) * .35)' }, seed));
    this.cone = new THREE.Mesh(cache['c' + w.tip] ??= collar(Math.min(w.tip * .52, 5)), mat({ DENS: '.62', AX: '(abs(atan(vQ.y, vQ.x)) * 5.1 + vQ.y * .2)', SPAN: '1.' }, seed + .6)); this.cone.position.z = w.le[0] + .6;
    for (const o of [this.cloud, this.cone]) { o.renderOrder = 6; o.visible = false; m.near.add(o); }
  }
  update(dt, near) {
    const p = this.p, m = p.model, T = G.trails, g = Math.abs(p.g), q = clamp(p.ias / 170, 0, 1.2), damp_ = SKY.wx?.rain > 0 ? 1.2 : 1, humid = clamp(1.25 - p.pos.y / 7000, .35, 1.1) * damp_ * (p.spec.noAB ? .5 : 1) * (1 - smooth(0, .05, p.hyp || 0)), abil = p.special?.dir ? .30 : p.special?.t > 0 && p.special.id !== 'dash' ? .55 : 0;
    // Lift on the wing sets how much cloud there is. High alpha at low speed also counts, which is what makes a Cobra smoke.
    const torn = smooth(1.0, 1.55, Math.abs(p.aoa)) * .6, load = (Math.pow(clamp((g - 4.6) / 6, 0, 1), 1.25) * q + clamp((Math.abs(p.aoa) - .3) * 1.4, 0, 1) * clamp((p.ias - 60) / 90, 0, 1)) * (1 - torn), want = p.alive ? clamp((load + abil * q) * humid, 0, 1) : 0;
    this.k += (want - this.k) * damp(want > this.k ? 9 : 5, dt); const mach = p.speed / MACH, near1 = p.alive ? Math.exp(-(((mach - 1.0) / .055) ** 2)) : 0; this.hang = clamp((this.hang || 0) + (near1 > .15 ? dt : -dt * 1.5), 0, 4); const tr = near1 * humid * clamp((3.2 - this.hang) / 1.4, 0, 1); /* it flashes up on the way through, not for as long as you stay there */ this.c += (tr - this.c) * damp(5, dt);
    const see = near < 5000; this.cloud.visible = this.k > .03 && see; this.cloud.material.uniforms.uK.value = this.k * (.94 + .06 * Math.sin(p.age * 31)); this.cone.visible = this.c > .04 && see; this.cone.material.uniforms.uK.value = this.c * .85;
    const rope = p.alive && near < 6000 ? clamp((g - 3.6) / 4.2 + abil, 0, 1) * humid * clamp((p.ias - 80) / 80, 0, 1) : 0;
    const run = (arr, pts, style, on, sc) => arr.forEach((t, i) => { if (on > .06) { P.copy(pts[i]).applyQuaternion(p.quat).add(p.pos); if (!t) arr[i] = T.open(style, P, sc); else T.move(t, P, on); } else if (t) { T.close(t); arr[i] = null; } });
    run(this.tr, m.tips, 'vortex', rope, 1); if (m.lex.length && near < 2500) run(this.lx, m.lex, 'strake', clamp((this.k - .2) * 1.6, 0, 1), 1); else if (this.lx[0]) this.lx.forEach((t, i) => { T.close(t); this.lx[i] = null; });
  }
  stop() { for (const a of [this.tr, this.lx]) a.forEach((t, i) => { G.trails.close(t); a[i] = null; }); this.k = this.c = 0; this.cloud.visible = this.cone.visible = false; }
}
