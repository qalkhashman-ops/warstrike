import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G } from './state.js';
import { renderClouds, cutClouds } from '../world/clouds.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/** Draws the scene once, then does motion blur and depth of field together from that frame's depth buffer. */
class ScenePass extends Pass {
  constructor(q) {
    super(); this.q = q;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.samples });
    this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.first = true;
    this.u = {
      tC: { value: this.rt.texture }, tD: { value: this.rt.depthTexture }, iP: { value: new THREE.Matrix4() }, cW: { value: new THREE.Matrix4() }, pVP: { value: this.prev },
      uMB: { value: 0 }, uRad: { value: 0 }, uMask: { value: 60 }, uFocus: { value: 200 }, uDof: { value: 0 }, uNear: { value: 0 }, uAsp: { value: 1 }, uT: { value: 0 }, uHA: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uHR: { value: new THREE.Vector4() },
    };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VS, depthTest: false, depthWrite: false, toneMapped: false, defines: { N: q.post },
      fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tC; uniform highp sampler2D tD; uniform mat4 iP, cW, pVP; uniform float uMB, uRad, uMask, uFocus, uDof, uNear, uAsp, uT; uniform vec4 uHA[2], uHR;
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
          vec4 pc = pVP * (cW * vec4(v, 1.)); vec2 pu = pc.xy / pc.w * .5 + .5;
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
          float sd = -vpos(o).z, k = (sd > uMask || d < uMask) ? 1. : 0.; // never smear the player's own jet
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
    this.u.iP.value.copy(c.projectionMatrixInverse); this.u.cW.value.copy(c.matrixWorld);
    r.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(r);
    this.prev.copy(this.vp);
  }
}
class FinalPass extends Pass {
  constructor() {
    super(); this.u = { t: { value: null }, uT: { value: 0 }, uPx: { value: new THREE.Vector2(1, 1) }, uHurt: { value: 0 }, uG: { value: 0 } };
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: this.u, vertexShader: VS, depthTest: false, depthWrite: false,
      fragmentShader: /* glsl */`varying vec2 vUv; uniform sampler2D t; uniform float uT,uHurt,uG; uniform vec2 uPx;
      float lu(vec2 p){ vec3 c = texture2D(t, p).rgb; float l = dot(c, vec3(.3,.59,.11)); return l / (1. + l); }
      void main(){ vec2 q = vUv - .5; float r = dot(q, q);
        vec3 c = vec3(texture2D(t, vUv + q * r * .003).r, texture2D(t, vUv).g, texture2D(t, vUv - q * r * .003).b);
        { // compact FXAA-style edge smoothing
          float nw = lu(vUv - uPx * .5), se = lu(vUv + uPx * .5), ne = lu(vUv + vec2(.5, -.5) * uPx), sw = lu(vUv + vec2(-.5, .5) * uPx), hi = max(max(nw, se), max(ne, sw)), lo = min(min(nw, se), min(ne, sw));
          if (hi - lo > max(.02, hi * .1)) { vec2 d = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se)); d = clamp(d / (min(abs(d.x), abs(d.y)) + .02), -4., 4.) * uPx; c = (texture2D(t, vUv - d * .17).rgb + texture2D(t, vUv + d * .17).rgb) * .3 + (texture2D(t, vUv - d * .5).rgb + texture2D(t, vUv + d * .5).rgb) * .2; } }
        c = toneMapping(c * .82); float l = dot(c, vec3(.2126,.7152,.0722));
        c = mix(vec3(l), c, 1.0 - uG * .92); // film grade: rich colour, violet-blue shadows, golden highlights, firm contrast
        c = mix(c * vec3(.93, .97, 1.12), c * vec3(1.055, 1.0, .925), smoothstep(.03, .55, l)); c = mix(c, c * c * (3. - 2. * c), .22); c += vec3(.0022, .0026, .0060) * (1. - smoothstep(0., .25, l));
        c *= 1. - r * .46; c *= mix(1., .16 + .84 * smoothstep(.72, .18, sqrt(r) + uG * .26), min(uG * 1.5, 1.)); // greyout closes in from the edges
        c = mix(c, vec3(.55,.03,.02), uHurt * smoothstep(.06, .5, r) * .8);
        c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1./2.4)) - .055, step(.0031308, c));
        c += (fract(sin(dot(vUv + fract(uT), vec2(12.9898,78.233))) * 43758.5453) - .5) * .014;
        gl_FragColor = vec4(c, 1.); }`,
    }));
  }
  render(r, write, read) { this.u.t.value = read.texture; this.u.uPx.value.set(1 / read.width, 1 / read.height); r.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(r); }
}
export class Post {
  constructor(q) {
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.c = new EffectComposer(G.renderer, rt); this.maxDpr = Math.min(devicePixelRatio || 1, q.dpr); this.scale = 1;
    this.scene = new ScenePass(q); this.c.addPass(this.scene);
    // The scene is linear HDR. Sunlit surfaces stay under about 1.5 and flames, flares, tracers and plumes are 3 to 14, so only those bloom.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .30, .45, 2.6); this.c.addPass(this.bloom);
    this.final = new FinalPass(); this.c.addPass(this.final);
    this.hist = 0; this.n = 0; this.wait = 2; this.good = 0; this.cap = 1; this.capT = 0; this.tried = false; this.hz = G.hz || 60; this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight, d = this.maxDpr * this.scale;
    G.renderer.setPixelRatio(d); G.renderer.setSize(w, h); this.c.setPixelRatio(d); this.c.setSize(w, h);
    G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
  }
  /**
   * Trades internal resolution for frame rate, once per 40 frames.
   * Chasing a fast screen (90, 120, 144 Hz) may cost up to 35% sharpness; only falling under about 52 FPS may cost more.
   * After a few clean stretches it tries more resolution again, and remembers the level that turned out to be too much.
   */
  adapt(dt) {
    if (G.noAdapt) return;
    this.wait -= dt; if (this.wait > 0) return;
    this.hist += dt; this.n++; if (this.n < 40) return;
    const ms = this.hist / this.n * 1000; this.hist = this.n = 0; this.hz = Math.min(165, Math.max(this.hz, 1000 / ms)); // the app passes the screen's rate in; a browser has to find it out
    const goal = 1000 / this.hz, slow = ms > goal * 1.12; let s = this.scale; if (this.capT > 0) this.capT--; else this.cap = 1;
    if (ms > 19.2) s = Math.max(.45, s * (ms > 30 ? .75 : .87)); else if (slow) s = Math.max(Math.min(s, .65), s * .9);
    if (s < this.scale) { if (this.tried) { this.cap = s; this.capT = 45; } this.good = 0; this.tried = false; }
    else if (!slow) { this.tried = this.tried && this.good < 2; if (++this.good >= 4 && this.scale < this.cap - .02) { s = Math.min(this.cap, s * 1.1); this.good = 0; this.tried = true; } }
    if (Math.abs(s - this.scale) > .015) { this.scale = s; this.resize(); this.wait = .5; }
  }
  render(p) {
    const u = this.scene.u; u.uMB.value = p.mb; u.uRad.value = p.radial; u.uMask.value = p.mask; u.uFocus.value = p.focus; u.uDof.value = p.dof; u.uNear.value = p.near || 0; u.uT.value = G.time % 100; if (p.heat) { u.uHA.value[0].copy(p.heat.a); u.uHA.value[1].copy(p.heat.b); u.uHR.value.copy(p.heat.r); } else u.uHR.value.x = 0;
    this.final.u.uT.value = G.time % 10; this.final.u.uHurt.value = p.hurt; this.final.u.uG.value = p.g; this.c.render();
  }
  cut() { this.scene.first = true; cutClouds(); }
}
