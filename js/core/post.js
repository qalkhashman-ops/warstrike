import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { S } from './settings.js';
import { G, clamp } from './state.js';
import { renderClouds, cutClouds } from '../world/clouds.js';
import { SKY } from '../world/weather.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/** Draws the scene once, then does motion blur and depth of field together from that frame's depth buffer. */
class ScenePass extends Pass {
  constructor(q) {
    super(); this.q = q;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.samples });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.first = true;
    this.u = {
      tC: { value: this.rt.texture }, tD: { value: this.rt.depthTexture }, iP: { value: new THREE.Matrix4() }, pRe: { value: new THREE.Matrix4() },
      uMB: { value: 0 }, uRad: { value: 0 }, uMask: { value: 60 }, uFocus: { value: 200 }, uDof: { value: 0 }, uNear: { value: 0 }, uAsp: { value: 1 }, uT: { value: 0 }, uHA: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uHR: { value: new THREE.Vector4() }, uZ: { value: new THREE.Vector2() },
    };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false, defines: { N: q.post },
      fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tC; uniform highp sampler2D tD; uniform mat4 iP, pRe; uniform vec2 uZ; uniform float uMB, uRad, uMask, uFocus, uDof, uNear, uAsp, uT; uniform vec4 uHA[2], uHR;
      vec3 vpos(vec2 uv){ vec4 p = iP * vec4(vec3(uv, texture2D(tD, uv).x) * 2. - 1., 1.); return p.xyz / p.w; }
      vec3 safe(vec3 c){ return vec3(c.r > 0. ? min(c.r, 48.) : 0., c.g > 0. ? min(c.g, 48.) : 0., c.b > 0. ? min(c.b, 48.) : 0.); } // one bad pixel must never spread through the bloom
      float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      // Hot exhaust bends light: wobble the image inside a capsule running aft from each nozzle.
      vec2 shimmer(vec2 uv, float d){ vec2 o = vec2(0.); if (uHR.x < .01 || d < uHR.w) return o;
        for (int i = 0; i < 2; i++) { vec2 a = uHA[i].xy, b = uHA[i].zw, k = vec2(uAsp, 1.), ab = (b - a) * k, p = (uv - a) * k; float t = clamp(dot(p, ab) / max(dot(ab, ab), 1e-6), 0., 1.); float r = length(p - ab * t) / (uHR.y * (1. + t * 1.6));
          float m = smoothstep(1., .15, r) * (1. - t * .85) * smoothstep(0., .06, t); o += m * vec2(sin(uv.y * 210. - uT * 47. + sin(uv.x * 150. + uT * 31.) * 1.8), cos(uv.x * 190. + uT * 39. + sin(uv.y * 170.)) * .8); }
        return o * uHR.x * uHR.z; }
      void main(){
        vec3 v = vpos(vUv); float d = -v.z; vec2 sh = shimmer(vUv, d); vec4 base = texture2D(tC, vUv + sh);
        vec2 vel = vec2(0.);
        if (d > uMask) {
          vec4 pc = pRe * vec4(v, 1.); vec2 pu = pc.xy / pc.w * .5 + .5;
          vel = (vUv - pu) * uMB + (vUv - .5) * uRad; float l = length(vel); vel *= min(1., .045 / max(l, 1e-5));
        }
        float far = clamp((d - uFocus) / (uFocus * 3. + 1.), 0., 1.) * uDof;
        float near = clamp((uFocus - d) / (uFocus + 1.), 0., 1.) * uNear;
        float coc = max(far, near) * .006;
        if (coc < .0003 && dot(vel, vel) < 2e-7) { gl_FragColor = vec4(safe(base.rgb), 1.); return; }
        float j = ign(gl_FragCoord.xy); vec3 s = base.rgb; float w = 1.;
        for (int i = 0; i < N; i++) {
          float t = (float(i) + j) / float(N), a = float(i) * 2.39996 + j * 6.283;
          vec2 o = vUv + sh + vel * (t - .5) + vec2(cos(a) / uAsp, sin(a)) * sqrt(t) * coc;
          float sd = 1. / (texture2D(tD, o).x * uZ.x + uZ.y), k = (sd > uMask || d < uMask) ? 1. : 0.; // never smear the player's own jet
          s += min(texture2D(tC, o).rgb, vec3(12.)) * k; w += k;
        }
        gl_FragColor = vec4(safe(s / w), 1.);
      }`,
    }));
  }
  setSize(w, h) {
    w = Math.max(1, w | 0); h = Math.max(1, h | 0); this.rt.setSize(w, h); this.u.uAsp.value = w / h;
    const d = this.rt.depthTexture; if (d.image.width !== w || d.image.height !== h) { d.image.width = w; d.image.height = h; d.needsUpdate = true; } // the clouds read this depth before the target is drawn again; at the old size the framebuffer is incomplete and the screen stays black
  }
  render(r, write) {
    const c = G.camera; renderClouds(r, this.rt.depthTexture, this.rt.width, this.rt.height);
    r.setRenderTarget(this.rt); r.clear(); r.render(G.scene, c);
    this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    if (this.first) { this.prev.copy(this.vp); this.first = false; }
    this.u.uZ.value.set(1 / c.far - 1 / c.near, 1 / c.near); this.u.iP.value.copy(c.projectionMatrixInverse); this.u.pRe.value.multiplyMatrices(this.prev, c.matrixWorld);
    r.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(r);
    this.prev.copy(this.vp);
  }
}
/** Glow. The bright parts are shrunk six times and spread out on the way back up. Every step is a quarter of the work of the one before, so all of it costs less than one full-screen blur. */
class Glow {
  constructor() {
    this.L = []; this.strength = .3; this.threshold = 2.6; const q = (u, f) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false, fragmentShader: f }));
    this.d = q({ t: { value: null }, p: { value: new THREE.Vector2() }, k: { value: 0 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 p; uniform float k; vec3 g(vec2 o){ vec3 c = texture2D(t, vUv + o * p).rgb; if (k > 0.) { c = min(c, vec3(28.)); float m = max(c.r, max(c.g, c.b)); c *= smoothstep(k * .75, k * 1.6, m) * max(m - k * .75, 0.) / max(m, 1e-3); } return c; }
      void main(){ gl_FragColor = vec4((g(vec2(0.)) * 4. + g(vec2(-1., -1.)) + g(vec2(1., -1.)) + g(vec2(-1., 1.)) + g(vec2(1., 1.))) * .125, 1.); }`);
    this.u = q({ t: { value: null }, b: { value: null }, p: { value: new THREE.Vector2() }, m: { value: 1 } }, `varying vec2 vUv; uniform sampler2D t, b; uniform vec2 p; uniform float m; vec3 g(float x, float y){ return texture2D(t, vUv + vec2(x, y) * p).rgb; }
      void main(){ vec3 c = (g(-1., 0.) + g(1., 0.) + g(0., -1.) + g(0., 1.) + (g(-.5, .5) + g(.5, .5) + g(-.5, -.5) + g(.5, -.5)) * 2.) / 12.; gl_FragColor = vec4(texture2D(b, vUv).rgb + c * m, 1.); }`);
  }
  run(r, src) {
    let w = src.width >> 1, h = src.height >> 1; const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }), N = 6;
    if (!this.L.length) for (let i = 0; i < N; i++) this.L.push([rt(), rt()]); for (const [a, b] of this.L) { const W = Math.max(2, w), H = Math.max(2, h); if (a.width !== W || a.height !== H) { a.setSize(W, H); b.setSize(W, H); } w >>= 1; h >>= 1; }
    const D = this.d.material.uniforms, U = this.u.material.uniforms; let from = src; this.L.forEach(([a], i) => { D.t.value = from.texture; D.p.value.set(1 / a.width * .5, 1 / a.height * .5); D.k.value = i ? 0 : this.threshold; r.setRenderTarget(a); this.d.render(r); from = a; });
    for (let i = N - 2; i >= 0; i--) { const [a, b] = this.L[i]; U.t.value = from.texture; U.b.value = a.texture; U.p.value.set(1 / from.width, 1 / from.height); U.m.value = [1.05, 1.0, .95, .9, .85][i]; r.setRenderTarget(b); this.u.render(r); from = b; } return from.texture;
  }
}
class FinalPass extends Pass {
  constructor() {
    super(); this.glow = new Glow(); this.u = { tB: { value: null }, uB: { value: .3 }, t: { value: null }, tS: { value: null }, uT: { value: 0 }, uPx: { value: new THREE.Vector2(1, 1) }, uHurt: { value: 0 }, uG: { value: 0 }, uSharp: { value: 0 }, uK: { value: new THREE.Vector2(1, 1) } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VS, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D t, tS, tB; uniform float uT,uHurt,uG,uSharp,uB; uniform vec2 uPx, uK; // uK: brightness, colour
      float lu(vec2 p){ vec3 c = texture2D(t, p).rgb; float l = dot(c, vec3(.3,.59,.11)); return l / (1. + l); }
      void main(){ vec2 q = vUv - .5; float r = dot(q, q);
        vec3 c = vec3(texture2D(t, vUv + q * r * .003).r, texture2D(t, vUv).g, texture2D(t, vUv - q * r * .003).b);
        { // compact FXAA-style edge smoothing
          float nw = lu(vUv - uPx * .5), se = lu(vUv + uPx * .5), ne = lu(vUv + vec2(.5, -.5) * uPx), sw = lu(vUv + vec2(-.5, .5) * uPx), hi = max(max(nw, se), max(ne, sw)), lo = min(min(nw, se), min(ne, sw));
          if (hi - lo > max(.02, hi * .1)) { vec2 d = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se)); d = clamp(d / (min(abs(d.x), abs(d.y)) + .02), -4., 4.) * uPx; c = (texture2D(t, vUv - d * .17).rgb + texture2D(t, vUv + d * .17).rgb) * .3 + (texture2D(t, vUv - d * .5).rgb + texture2D(t, vUv + d * .5).rgb) * .2; }
          else { float m = lu(vUv), s = clamp(m + (m - (nw + ne + sw + se) * .25) * uSharp, 0., .985); c *= clamp(s / (1. - s) * (1. - m) / max(m, 1e-3), .6, 1.6); } } // win back fine detail lost to a lower internal resolution
        if (uG > .004) c = mix(c, texture2D(tS, vUv).rgb, smoothstep(0., .45, uG) * mix(.72, 1., smoothstep(0., .10, r))); // hard G: the view goes soft, a little less so in the middle
        c += texture2D(tB, vUv).rgb * uB; c = toneMapping(c * .82); float l = dot(c, vec3(.2126,.7152,.0722));
        c = mix(vec3(l), c, 1.0 - smoothstep(0., .85, uG)); // ...and loses its colour. Then the film grade: rich colour, violet-blue shadows, golden highlights, firm contrast
        c = mix(c * vec3(.93, .97, 1.12), c * vec3(1.055, 1.0, .925), smoothstep(.03, .55, l)); c = mix(c, c * c * (3. - 2. * c), .22); c += vec3(.0022, .0026, .0060) * (1. - smoothstep(0., .25, l));
        c = mix(vec3(dot(c, vec3(.2126,.7152,.0722))), c, uK.y); c = 1. - pow(max(1. - c, 0.), vec3(uK.x)); c *= 1. - r * .46;
        c = mix(c, vec3(.55,.03,.02), uHurt * smoothstep(.06, .5, r) * .8);
        c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1./2.4)) - .055, step(.0031308, c));
        c += (fract(sin(dot(vUv + fract(uT), vec2(12.9898,78.233))) * 43758.5453) - .5) * .014;
        gl_FragColor = vec4(c, 1.); }`,
    }));
  }
  /** Quarter-size copy of the picture, blurred wider the harder the pilot has been pulling. Only runs while it shows. */
  soften(r, src) {
    const g = this.u.uG.value; if (g < .004) return; const w = Math.max(8, src.width >> 2), h = Math.max(8, src.height >> 2);
    if (!this.a) {
      const rt = () => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }); this.a = rt(); this.b = rt(); this.bu = { t: { value: null }, d: { value: new THREE.Vector2() } };
      this.bq = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.bu, vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false, fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 d;
        void main(){ vec3 c = min(texture2D(t, vUv).rgb, vec3(8.)) * .227; c += (min(texture2D(t, vUv + d * 1.385).rgb, vec3(8.)) + min(texture2D(t, vUv - d * 1.385).rgb, vec3(8.))) * .316; c += (min(texture2D(t, vUv + d * 3.231).rgb, vec3(8.)) + min(texture2D(t, vUv - d * 3.231).rgb, vec3(8.))) * .0705; gl_FragColor = vec4(c, 1.); }` }));
    }
    if (this.a.width !== w || this.a.height !== h) { this.a.setSize(w, h); this.b.setSize(w, h); }
    const go = (from, to, x, y) => { this.bu.t.value = from.texture; this.bu.d.value.set(x, y); r.setRenderTarget(to); this.bq.render(r); }, k = .0010 + g * .0022, y = src.width / src.height; // radius in screen widths, so every resolution blurs alike
    go(src, this.a, k * .5, 0); go(this.a, this.b, 0, k * .5 * y); go(this.b, this.a, k, 0); go(this.a, this.b, 0, k * y); this.u.tS.value = this.b.texture;
  }
  render(r, write, read) { this.u.tB.value = this.glow.run(r, read); this.u.uB.value = this.glow.strength; this.soften(r, read); this.u.t.value = read.texture; this.u.uPx.value.set(1 / read.width, 1 / read.height); r.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(r); }
}
export class Post {
  constructor(q) {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.c = new EffectComposer(G.renderer, rt); this.maxDpr = Math.min(devicePixelRatio || 1, q.dpr); this.scale = 1;
    this.scene = new ScenePass(q); this.c.addPass(this.scene);
    // The scene is linear HDR. Sunlit surfaces stay under about 1.5 and flames, flares, tracers and plumes are 3 to 14, so only those bloom.
    this.final = new FinalPass(); this.bloom = this.final.glow; this.c.addPass(this.final);
    this.ms = []; this.wait = 2; this.good = 0; this.cap = 1; this.capT = 0; this.tried = false; this.hz = G.hz || 60; this.held = 0; this.fps = 0; this.stuck = 0; this.restN = 15; this.capN = 30;
    this.key = 'wsRes_' + G.qName; try { const s = +localStorage.getItem(this.key); if (s >= .5 && s <= 1) this.scale = s; } catch { /* no storage: start sharp */ } this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight; G.renderer.setPixelRatio(this.maxDpr); G.renderer.setSize(w, h); this.inner(); G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
  }
  /** Size of the picture before it is scaled to the screen. The canvas itself never changes: resizing that wipes it, and one frame came out black. */
  inner() { this.c._pixelRatio = this.maxDpr * this.scale; this.c.setSize(innerWidth, innerHeight); this.stale = false; }
  /**
   * Trades internal resolution for frame rate, once per 40 frames, and only where that really buys frames.
   * If two steps down change nothing, the screen, Android or the processor sets the pace: the picture goes back to where it was and that rate becomes the goal.
   * Chasing a fast screen (90, 120, 144 Hz) may cost a quarter of the sharpness; only falling under about 52 FPS may cost more.
   */
  adapt(dt) {
    if (G.noAdapt) return; if (!S.autores) { if (this.scale !== S.res / 100) { this.scale = S.res / 100; this.stale = true; } return; }
    this.wait -= dt; if (this.wait > 0) return;
    this.ms.push(dt * 1000); if (this.ms.length < 40) return;
    const a = this.ms.sort((x, y) => x - y), ms = a.slice(4, 34).reduce((x, y) => x + y) / 30; this.ms = []; this.fps = 1000 / ms; // single hitches do not count
    if (this.fps > this.hz * 1.04) { this.hz = Math.min(165, this.fps); this.held = 0; } // a browser has to find the rate out, and a limit can be lifted
    const slow = ms > 1120 / this.hz, bad = ms > 19.2, old = this.scale; let s = old; if (this.capT > 0) this.capT--; else this.cap = 1;
    if (this.probe) { // did the last step down help?
      const p = this.probe; if (ms < p.ms * .94 || !slow) this.probe = null;
      else if (++p.n >= 2) { this.probe = null; s = p.scale; if (bad) this.rest = this.restN = Math.min(400, this.restN * 2); else { this.hz = Math.max(50, this.fps); this.held = Math.round(this.fps); } if (s > old) return this.set(s); }
    }
    if (this.up) { const u = this.up; this.up = null; if (ms > u.ms * 1.06) return this.set(u.scale); this.held = Math.round(this.fps); this.hz = Math.max(50, this.fps); return this.set(old); }
    if (this.rest > 0) { this.rest--; return; }
    if (slow && !bad && !this.held && old < .77 && ++this.stuck === 8) { this.up = { ms, scale: old }; return this.set(1); } // still short of the goal at the lowest allowed sharpness: is it the picture at all? Asked once per flight session
    if (slow && (bad || !this.held)) {
      const min = bad ? .5 : .75; if (old > min + .01) { s = Math.max(min, old * (ms > 30 ? .72 : .86)); this.probe ??= { ms, scale: old, n: 0 }; if (this.tried) { this.cap = s; this.capT = this.capN = Math.min(700, this.capN * 2); } this.good = 0; this.tried = false; }
    } else if (!slow) { this.tried = this.tried && this.good < 2; if (++this.good >= 4 && old < this.cap - .02) { s = Math.min(this.cap, old * 1.1); this.good = 0; this.tried = true; } }
    if (Math.abs(s - old) > .015) this.set(s);
  }
  set(s) { this.scale = s; this.stale = true; this.wait = .4; if (!this.probe && !this.up) try { localStorage.setItem(this.key, s.toFixed(2)); } catch { /* fine without */ } }
  render(p) {
    if (this.stale) this.inner(); this.bloom.strength = .13 * SKY.t.bloom * S.bloom / 100; this.final.u.uK.value.set(S.bright / 100, S.colour / 100); this.bloom.threshold = SKY.t.night ? 1.15 : 2.6; const u = this.scene.u; u.uMB.value = p.mb * S.mblur / 100; u.uRad.value = p.radial; u.uMask.value = p.mask; u.uFocus.value = p.focus; u.uDof.value = p.dof; u.uNear.value = p.near || 0; u.uT.value = G.time % 100; if (p.heat) { u.uHA.value[0].copy(p.heat.a); u.uHA.value[1].copy(p.heat.b); u.uHR.value.copy(p.heat.r); } else u.uHR.value.x = 0;
    this.final.u.uT.value = G.time % 10; this.final.u.uHurt.value = p.hurt; this.final.u.uG.value = p.g * S.gblur / 100; this.final.u.uSharp.value = clamp(1.5 - this.maxDpr * this.scale / Math.min(devicePixelRatio || 1, 2.5), 0, 1) * 1.1 * S.sharp / 100 + Math.max(0, S.sharp - 100) * .004; this.c.render();
  }
  cut() { this.scene.first = true; cutClouds(); }
  /** A new frame-rate goal: the screen's own pace, or the limit from the settings if that is lower. */
  pace(hz) { this.hz = S.cap ? Math.min(hz, S.cap) : hz; this.held = 0; this.probe = this.up = null; this.stuck = 0; this.rest = 0; this.ms = []; this.wait = 1; }
}
