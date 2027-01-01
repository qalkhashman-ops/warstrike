import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { S } from './settings.js';
import { G, clamp } from './state.js';
import { Governor } from './governor.js';
import { renderClouds, cutClouds } from '../world/clouds.js';
import { SKY } from '../world/weather.js';

/* From the 3D scene to the screen in two full-size steps.
 *   scene   the world in linear light. 32 bits a pixel instead of 64: a tablet spends more of its time moving pixels to and from memory than working them out.
 *   develop motion blur, depth of field, heat haze, glow, tone curve and colour, written as an ordinary 8-bit picture with its brightness in the fourth channel
 *   finish  smooth edges, sharpness, scaling up to the screen, film grain
 * Every step writes and reads whole targets on a tablet, however small the picture inside them is. So there is a set of targets for each of a few sizes, made when first needed; within one size the
 * picture uses a corner (uS), and it can change on any frame without a hitch. No multisampling: storing four samples a pixel and boiling them down again cost a Mali chip more than the whole game. */
const SIZES = [1, .85, .72, .61, .5, .42], KEEP = 3;
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const hdr = (o = {}) => { const t = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o }); t.texture.format = THREE.RGBFormat; t.texture.internalFormat = 'R11F_G11F_B10F'; return t; };
const quad = (uniforms, fragmentShader, defines = {}, vertexShader = VS) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, defines, vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }));
const size = (t, w, h) => { if (t.width !== w || t.height !== h) t.setSize(w, h); }, v2 = () => ({ value: new THREE.Vector2(1, 1) }), tx = () => ({ value: null });

/** Glow. The bright parts are shrunk five times and spread out on the way back up. It starts at a quarter of the picture's width, so all of it costs about as much as an eighth of the screen. */
class Glow {
  constructor() {
    this.L = []; this.strength = .3; this.threshold = 2.6;
    this.d = quad({ t: tx(), p: v2(), s: v2(), k: { value: 0 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 p, s; uniform float k; mediump vec3 g(vec2 o){ mediump vec3 c = texture2D(t, min(vUv + o * p, vec2(.999)) * s).rgb; if (k > 0.) { c = min(c, vec3(28.)); mediump float m = max(c.r, max(c.g, c.b)); c *= smoothstep(k * .75, k * 1.6, m) * max(m - k * .75, 0.) / max(m, 1e-3); } return c; }
      void main(){ gl_FragColor = vec4((g(vec2(-1., -1.)) + g(vec2(1., -1.)) + g(vec2(-1., 1.)) + g(vec2(1., 1.))) * .25, 1.); }`);
    this.u = quad({ t: tx(), b: tx(), p: v2(), m: v2() }, `varying vec2 vUv; uniform sampler2D t, b; uniform vec2 p, m; mediump vec3 g(float x, float y){ return texture2D(t, vUv + vec2(x, y) * p).rgb; }
      void main(){ mediump vec3 c = (g(-1., 0.) + g(1., 0.) + g(0., -1.) + g(0., 1.) + (g(-.5, .5) + g(.5, .5) + g(-.5, -.5) + g(.5, -.5)) * 2.) / 12.; gl_FragColor = vec4(texture2D(b, vUv).rgb * m.y + c * m.x, 1.); }`);
  }
  resize(w, h) { for (let i = 0; i < 5; i++) { const L = this.L[i] ??= [hdr(), hdr()], W = Math.max(2, w >> i + 2), H = Math.max(2, h >> i + 2); size(L[0], W, H); size(L[1], W, H); } }
  run(r, src, sx, sy) {
    const D = this.d.material.uniforms, U = this.u.material.uniforms, n = this.L.length; let from = src; for (let i = 0; i < n; i++) { const a = this.L[i][0]; D.t.value = from.texture; D.p.value.set(.25 / a.width, .25 / a.height); D.s.value.set(i ? 1 : sx, i ? 1 : sy); D.k.value = i ? 0 : this.threshold; r.setRenderTarget(a); this.d.render(r); from = a; }
    for (let i = n - 2; i >= 0; i--) { const [a, b] = this.L[i]; U.t.value = from.texture; U.b.value = a.texture; U.p.value.set(1 / from.width, 1 / from.height); U.m.value.set(WIDE[i], i ? 1 : 2); r.setRenderTarget(b); this.u.render(r); from = b; } return from.texture; // the finest level counts twice: it stands in for the half-size one that used to come before it
  }
}
const WIDE = [1.05, .95, .9, .85];

/** The light meter: 48 points of the last picture, weighted towards the middle of the view and away from the jet, averaged the way a camera does it. It answers slowly, like an eye or an automatic iris, and only half-heartedly,
 *  so a dark valley still looks dark. The result is a single pixel, read once per picture. */
const METER = /* glsl */`varying vec2 vUv; uniform sampler2D tC, tP; uniform vec2 uS; uniform vec4 uM; // uM: how fast, key, strength, base
  void main(){ float s = 0., w = 0.; for (int j = 0; j < 6; j++) for (int i = 0; i < 8; i++) { vec2 p = vec2((float(i) + .5) / 8., (float(j) + .5) / 6.), q = p - vec2(.5, .55); float k = exp(-dot(q, q) * 3.5) * (1. - .85 * step(abs(p.x - .5), .13) * step(abs(p.y - .42), .1)); vec3 c = min(texture2D(tC, p * uS).rgb, vec3(6.)); s += log2(max(dot(c, vec3(.2126, .7152, .0722)), .002)) * k; w += k; }
    float want = uM.w * exp2(clamp((uM.y - s / w) * uM.z, -1.1, .9)), was = texture2D(tP, vec2(.5)).r; gl_FragColor = vec4(uM.x >= 1. ? want : was * pow(want / max(was, 1e-4), uM.x), 0., 0., 1.); }`;
const DEVELOP_VS = 'varying vec2 vUv; varying float vEx; uniform sampler2D tE; void main(){ vUv = uv; vEx = texture2D(tE, vec2(.5)).r; gl_Position = vec4(position.xy, 0., 1.); }';

const DEVELOP = /* glsl */`
  varying vec2 vUv; uniform sampler2D tC, tB, tS; uniform highp sampler2D tD; uniform mat4 uRe; uniform vec2 uS, uZ, uK; uniform vec3 uBlur; uniform float uMask, uFocus, uDof, uNear, uAsp, uT, uB, uHurt, uG; uniform vec4 uHA[2], uHR; uniform vec2 uL; varying float vEx; // uL: contrast, colour. vEx: exposure. uS: used part of the targets. uK: brightness, colour. uBlur: motion, radial, width in pixels
  vec2 at(vec2 uv){ return clamp(uv, 0., .9995) * uS; }
  vec3 safe(vec3 c){ return vec3(c.r > 0. ? min(c.r, 48.) : 0., c.g > 0. ? min(c.g, 48.) : 0., c.b > 0. ? min(c.b, 48.) : 0.); } // one bad pixel must never spread
  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
  // Hot exhaust bends light: wobble the image inside a capsule running aft from each nozzle.
  vec2 shimmer(vec2 uv){ vec2 o = vec2(0.);
    for (int i = 0; i < 2; i++) { vec2 a = uHA[i].xy, b = uHA[i].zw, k = vec2(uAsp, 1.), ab = (b - a) * k, p = (uv - a) * k; float t = clamp(dot(p, ab) / max(dot(ab, ab), 1e-6), 0., 1.); float r = length(p - ab * t) / (uHR.y * (1. + t * 1.6));
      if (r < 1.) { float m = smoothstep(1., .15, r) * (1. - t * .85) * smoothstep(0., .06, t); o += m * vec2(sin(uv.y * 210. - uT * 47. + sin(uv.x * 150. + uT * 31.) * 1.8), cos(uv.x * 190. + uT * 39. + sin(uv.y * 170.)) * .8); } }
    return o * uHR.x * uHR.z; }
  // A camera's response: wide, soft in the shadows, and bright colours lose their saturation on the way to white, as they do on film and on a sensor (AgX by Troy Sobotka, fitted by Benjamin Wrensch).
  // What comes out is already in the screen's own brightness steps.
  vec3 film(vec3 c){ c = mat3(.842479062, .042328242, .042375655, .0784336, .878468636, .0784336, .079223745, .079166127, .879142974) * c; c = clamp((log2(max(c, 1e-6)) + 12.47393) / 16.5, 0., 1.);
    vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232; return mat3(1.196879005, -.052896852, -.052971636, -.098020881, 1.15190313, -.09804345, -.099029744, -.098961177, 1.151073673) * c; }
  void main(){
    vec3 c; vec2 sh = vec2(0.), vel = vec2(0.); float coc = 0., d = 0., z = 0.; if (uHR.x > .01) { sh = shimmer(vUv); if (dot(sh, sh) > 0. && 1. / (texture2D(tD, at(vUv)).x * uZ.x + uZ.y) < uHR.w) sh = vec2(0.); }
    if (uBlur.x + uBlur.y > 0. || uDof + uNear > 0.) { z = texture2D(tD, at(vUv)).x; d = 1. / (z * uZ.x + uZ.y); // nothing moves and nothing is out of focus: then the depth of the picture is not needed at all
      if (d > uMask && uBlur.x + uBlur.y > 0.) { vec4 pc = uRe * vec4(vec3(vUv, z) * 2. - 1., 1.); vel = (vUv - (pc.xy / pc.w * .5 + .5)) * uBlur.x + (vUv - .5) * uBlur.y; vel *= min(1., .045 / max(length(vel), 1e-5)); }
      coc = max(clamp((d - uFocus) / (uFocus * 3. + 1.), 0., 1.) * uDof, clamp((uFocus - d) / (uFocus + 1.), 0., 1.) * uNear) * .006; }
    c = texture2D(tC, at(vUv + sh)).rgb; float len = max(length(vel), coc * 2.) * uBlur.z;
    if (len > .9) { // as many samples as the smear is long
      float n = clamp(ceil(len * .7) + 1., 3., float(N)), j = ign(gl_FragCoord.xy), w = 1.;
      for (int i = 0; i < N; i++) { if (float(i) >= n) break; float t = (float(i) + j) / n, a = float(i) * 2.39996 + j * 6.283; vec2 o = at(vUv + sh + vel * (t - .5) + vec2(cos(a) / uAsp, sin(a)) * sqrt(t) * coc);
        float sd = 1. / (texture2D(tD, o).x * uZ.x + uZ.y), k = (sd > uMask || d < uMask) ? 1. : 0.; /* never smear the player's own jet */ c += min(texture2D(tC, o).rgb, vec3(12.)) * k; w += k; }
      c /= w; }
    c = safe(c); vec2 q = vUv - .5; float r = dot(q, q);
    if (uG > .004) c = mix(c, texture2D(tS, vUv).rgb, smoothstep(0., .45, uG) * mix(.72, 1., smoothstep(0., .10, r))); // hard G: the view goes soft, a little less so in the middle
    c = film((c + texture2D(tB, vUv).rgb * uB) * vEx * vec3(.965, 1., 1.055)); // the last factor is the white balance
    c = pow(max(c * 1.13 - .012, 0.), vec3(uL.x)); c = mix(c, c * c * (3. - 2. * min(c, 1.)), .38); float l = dot(c, vec3(.2126, .7152, .0722)); c *= mix(vec3(.94, .98, 1.10), vec3(1.035, 1., .95), smoothstep(.10, .60, l)); c = mix(vec3(l), c, uL.y * (1. - smoothstep(0., .85, uG))); // contrast and colour: deep shadows with a little blue in them, warm highlights. Hard G drains the colour
    if (uK.y != 1.) c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, uK.y); if (uK.x != 1.) c = 1. - pow(max(1. - c, 0.), vec3(uK.x)); c *= 1. - r * .34;
    c = clamp(mix(c, vec3(.76, .19, .15), uHurt * smoothstep(.06, .5, r) * .8), 0., 1.);
    c += (ign(gl_FragCoord.xy + uT * 7.) - .5) / 255.; gl_FragColor = vec4(c, dot(c, vec3(.299, .587, .114)));
  }`;
const FINISH = /* glsl */`
  varying vec2 vUv; uniform sampler2D t; uniform vec2 uS, uPx, uLim; uniform float uT, uSharp;
  mediump vec4 px(vec2 p){ return texture2D(t, min(p, uLim)); }
  void main(){ vec2 p = min(vUv * uS, uLim), h = uPx * .5; mediump vec4 m = texture2D(t, p); mediump vec3 c = m.rgb; mediump float nw = px(p - h).a, se = px(p + h).a, ne = px(p + vec2(h.x, -h.y)).a, sw = px(p + vec2(-h.x, h.y)).a, hi = max(max(nw, se), max(ne, sw)), lo = min(min(nw, se), min(ne, sw));
    if (hi - lo > max(.030, hi * .075)) { // an edge: blend along it. This also keeps slanted lines clean when a smaller picture is scaled up
      vec2 d = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se)); d = clamp(d / (min(abs(d.x), abs(d.y)) + .02), -4., 4.) * uPx; c = (px(p - d * .17).rgb + px(p + d * .17).rgb) * .3 + (px(p - d * .5).rgb + px(p + d * .5).rgb) * .2; }
    else c *= clamp(1. + (m.a - (nw + ne + sw + se) * .25) * uSharp / max(m.a, .04), .72, 1.35); // win back fine detail lost to a lower internal resolution
    gl_FragColor = vec4(c + (fract(sin(dot(vUv + fract(uT), vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014, 1.); }`;

export class Post {
  constructor(q) {
    this.maxDpr = Math.min(devicePixelRatio || 1, q.dpr); this.scale = 1; this.first = true; this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.last = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
    this.sets = []; this.bloom = new Glow(); // everything the sun lights stays under about 1.5; flames, flares and tracers are 3 to 14, so only those glow
    this.u = { tC: tx(), tD: tx(), tB: tx(), tS: tx(), uRe: { value: new THREE.Matrix4() }, uS: v2(), uZ: v2(), uK: v2(), uBlur: { value: new THREE.Vector3() }, uMask: { value: 60 }, uFocus: { value: 200 }, uDof: { value: 0 }, uNear: { value: 0 }, uAsp: { value: 1 }, uT: { value: 0 }, uB: { value: .3 }, uHurt: { value: 0 }, uG: { value: 0 }, uHA: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uHR: { value: new THREE.Vector4() }, tE: tx(), uL: { value: new THREE.Vector2(1.66, 1.17) } };
    this.develop = quad(this.u, DEVELOP, { N: q.post }, DEVELOP_VS); this.ex = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })); this.me = { tC: this.u.tC, tP: tx(), uS: this.u.uS, uM: { value: new THREE.Vector4(1, -2, .5, 1) } }; this.meter = quad(this.me, METER); this.seen = 0; this.f = { t: tx(), uS: this.u.uS, uPx: v2(), uLim: v2(), uT: { value: 0 }, uSharp: { value: 0 } }; this.finish = quad(this.f, FINISH);
    this.gov = new Governor(this); this.resize();
  }
  get hz() { return this.gov.hz; }
  resize() {
    const w = innerWidth, h = innerHeight; this.maxDpr = Math.min(devicePixelRatio || 1, G.q.dpr, Math.sqrt(3.9e6 / (w * h))); G.renderer.setPixelRatio(this.maxDpr); G.renderer.setSize(w, h); G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
    const c = G.renderer.domElement, W = Math.max(8, c.width), H = Math.max(8, c.height), old = this.set; this.W = W; this.H = H; this.first = true; for (const s of this.sets) this.drop(s); this.sets.length = 0; this.set = null; this.fit(old?.k);
  }
  drop(s) { s.rt.depthTexture.dispose(); s.rt.dispose(); s.ldr.dispose(); }
  /** Picks the smallest set of targets the picture fits into. Growing happens at once, shrinking after a moment, so a wavering resolution does not swap them all the time. */
  fit(force) {
    const need = SIZES.findLast(k => k >= this.scale - .003) ?? 1, now = this.set; if (force === undefined && now) { if (now.k === need) { this.less = 0; return; } if (need < now.k && ++this.less < 40) return; } this.less = 0; let s = this.sets.find(q => q.k === need);
    if (!s) { const w = Math.max(8, Math.round(this.W * need)), h = Math.max(8, Math.round(this.H * need)), rt = hdr({ depthBuffer: true }); rt.setSize(w, h); rt.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); s = { k: need, w, h, rt, ldr: new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }) }; this.sets.push(s); if (this.sets.length > KEEP) { const o = this.sets.find(q => q !== s && q !== now); this.sets.splice(this.sets.indexOf(o), 1); this.drop(o); } }
    this.set = s; this.scene = { rt: s.rt }; this.ldr = s.ldr; this.u.tC.value = s.rt.texture; this.u.tD.value = s.rt.depthTexture; this.f.t.value = s.ldr.texture; this.bloom.resize(s.w, s.h);
  }
  /** The size the world is drawn at right now. */
  get w() { return Math.max(8, Math.min(Math.round(this.W * this.scale), this.set?.w ?? 1e5)); } get h() { return Math.max(8, Math.min(Math.round(this.H * this.scale), this.set?.h ?? 1e5)); }
  adapt(dt) { this.gov.step(dt); }
  /** Quarter-size copy of the picture, blurred wider the harder the pilot has been pulling. Only runs while it shows. */
  soften(r, g, sx, sy) {
    if (g < .004) return; const w = Math.max(8, this.W >> 2), h = Math.max(8, this.H >> 2);
    if (!this.sa) { this.sa = hdr(); this.sb = hdr(); this.bu = { t: tx(), d: v2(), s: v2() }; this.bq = quad(this.bu, `varying vec2 vUv; uniform sampler2D t; uniform vec2 d, s; mediump vec3 g(vec2 o){ return min(texture2D(t, clamp(vUv + o, 0., .999) * s).rgb, vec3(8.)); }
      void main(){ gl_FragColor = vec4(g(vec2(0.)) * .227 + (g(d * 1.385) + g(-d * 1.385)) * .316 + (g(d * 3.231) + g(-d * 3.231)) * .0705, 1.); }`); }
    size(this.sa, w, h); size(this.sb, w, h); const go = (from, to, x, y, a = 1, b = 1) => { this.bu.t.value = from.texture; this.bu.d.value.set(x, y); this.bu.s.value.set(a, b); r.setRenderTarget(to); this.bq.render(r); }, k = .0010 + g * .0022, y = this.W / this.H; // radius in screen widths, so every resolution blurs alike
    go(this.scene.rt, this.sa, k * .5, 0, sx, sy); go(this.sa, this.sb, 0, k * .5 * y); go(this.sb, this.sa, k, 0); go(this.sa, this.sb, 0, k * y); this.u.tS.value = this.sb.texture;
  }
  render(p) {
    const r = G.renderer, c = G.camera, u = this.u, w = this.w, h = this.h, was = this.set; this.fit(); const Z = this.set, sx = w / Z.w, sy = h / Z.h, t = Z.rt; u.uS.value.set(sx, sy);
    const cz = Math.min(1, Z.k * .76 + .32) * [1, .85, .72, .6][G.ease]; renderClouds(r, was.rt.depthTexture, w, h, this.W * cz, this.H * cz, sx, sy); t.viewport.set(0, 0, w, h); r.setRenderTarget(t); r.clear(); r.render(G.scene, c);
    this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); if (this.first) { this.prev.copy(this.vp); this.last.p.copy(c.position); this.last.q.copy(c.quaternion); this.first = false; }
    { const T = SKY.t, now = performance.now() / 1000, dt = Math.min(now - (this.exT ?? now), .25); this.exT = now; this.me.uM.value.set(this.seen < 3 ? 1 : 1 - Math.exp(-(G.dt || dt) * 1.4), T.key ?? -2.1, T.adapt ?? .5, (T.expo ?? 1.62) * (SKY.w.expo ?? 1)); this.seen++; const [x, y] = this.ex; this.me.tP.value = x.texture; r.setRenderTarget(y); this.meter.render(r); this.ex = [y, x]; u.tE.value = y.texture; }
    this.bloom.strength = .13 * SKY.t.bloom * S.bloom / 100; this.bloom.threshold = SKY.t.night ? 1.15 : 2.6; u.uB.value = this.bloom.strength; if (S.bloom > 0) u.tB.value = this.bloom.run(r, t, sx, sy); const g = p.g * S.gblur / 100; this.soften(r, g, sx, sy);
    // how far can anything have moved since the last picture? Under a pixel there is nothing to blur
    const mb = p.mb * S.mblur / 100, far = (c.position.distanceTo(this.last.p) / Math.max(p.clear ?? 20, 20) + 2 * Math.acos(Math.min(1, Math.abs(c.quaternion.dot(this.last.q)))) * 1.2) * mb * h, on = far + p.radial * h * .5 > .8; this.last.p.copy(c.position); this.last.q.copy(c.quaternion);
    u.uBlur.value.set(on ? mb : 0, on ? p.radial : 0, w); u.uZ.value.set(1 / c.far - 1 / c.near, 1 / c.near); u.uRe.value.multiplyMatrices(this.prev, c.matrixWorld).multiply(c.projectionMatrixInverse); this.prev.copy(this.vp); u.uAsp.value = w / h;
    u.uMask.value = p.mask; u.uFocus.value = p.focus; u.uDof.value = p.dof; u.uNear.value = p.near || 0; u.uT.value = G.time % 100; if (p.heat) { u.uHA.value[0].copy(p.heat.a); u.uHA.value[1].copy(p.heat.b); u.uHR.value.copy(p.heat.r); } else u.uHR.value.x = 0; u.uHurt.value = p.hurt; u.uG.value = g; u.uK.value.set(S.bright / 100, S.colour / 100);
    this.ldr.viewport.set(0, 0, w, h); r.setRenderTarget(this.ldr); this.develop.render(r);
    const f = this.f; f.uPx.value.set(1 / Z.w, 1 / Z.h); f.uLim.value.set(sx - .5 / Z.w, sy - .5 / Z.h); f.uT.value = G.time % 10; f.uSharp.value = (clamp(1.5 - this.maxDpr * this.scale / Math.min(devicePixelRatio || 1, 2.5), 0, 1) * 1.1 * S.sharp / 100 + Math.max(0, S.sharp - 100) * .004) * 1.5; r.setRenderTarget(null); this.finish.render(r); G.ink?.render(r);
  }
  cut() { this.first = true; this.seen = 0; cutClouds(); }
  /** A new frame-rate goal: the screen's own pace, or the limit from the settings if that is lower. */
  pace(hz) { this.gov.pace(hz); }
}
