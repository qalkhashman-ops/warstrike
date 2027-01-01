import * as THREE from 'three';
import { G, U, clamp } from '../core/state.js';
import { SKY_GLSL, SKYU } from '../core/sky.js';
import { TEX } from '../core/textures.js';

/* Continuous smoke ribbons. Each trail is a row of a float texture holding (x, y, z, birth time) samples.
 * The CPU only appends points; widening, wind drift, turbulence and fading all happen on the GPU.
 * One instanced draw call covers every trail in the sky. */
const K = 150;
export const STYLE = {
  // width: start, end   life  alpha  colour  swirl  noise tiles per second and metres per tile  hot tip
  missile: { w0: .55, w1: 13, life: 11, a: .95, c: [.93, .94, .97], swirl: 1, rate: 13, mpt: 78, hot: 1 },
  heavy: { w0: .9, w1: 20, life: 16, a: .95, c: [.86, .86, .88], swirl: 1.2, rate: 11, mpt: 95, hot: 1 },
  rocket: { w0: .25, w1: 4, life: 3.4, a: .7, c: [.86, .86, .88], swirl: .6, rate: 19, mpt: 40, hot: 1 },
  cruise: { w0: .6, w1: 5, life: 3.6, a: .22, c: [.8, .82, .86], swirl: .7, rate: 6, mpt: 40, hot: 0 },
  boost: { w0: 9, w1: 82, life: 26, a: .95, c: [.84, .82, .8], swirl: 3.6, rate: 1.7, mpt: 230, hot: 1 },
  vortex: { w0: .07, w1: .55, life: .75, a: .62, c: [.95, .97, 1], swirl: .12, rate: 7, mpt: 9, hot: 0, thread: 1 }, // thread: a wound-up core with no outline
  strake: { w0: .16, w1: .85, life: .30, a: .42, c: [.95, .97, 1], swirl: .2, rate: 9, mpt: 9, hot: 0, thread: 1 },
  shard: { w0: .35, w1: 4.6, life: 3.6, a: .78, c: [.10, .095, .09], swirl: .8, rate: 3.5, mpt: 34, hot: 1 }, // burning pieces of an aircraft
  damage: { w0: 1.8, w1: 14, life: 5, a: .82, c: [.1, .095, .09], swirl: 1.4, rate: 5, mpt: 50, hot: 0 },
};
export class Trails {
  constructor(n) {
    this.n = n; this.data = new Float32Array(n * K * 4); this.free = Array.from({ length: n }, (_, i) => n - 1 - i); this.live = [];
    this.tex = new THREE.DataTexture(this.data, K, n, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true;
    const g = this.g = new THREE.InstancedBufferGeometry(), P = new Float32Array(K * 2 * 3), I = [];
    for (let i = 0; i < K; i++) for (let s = 0; s < 2; s++) { P[(i * 2 + s) * 3] = i; P[(i * 2 + s) * 3 + 1] = s * 2 - 1; } for (let i = 0; i < K - 1; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.instanceCount = 0;
    this.att = ['iA', 'iB', 'iC', 'iD'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; });
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, uniforms: { uT: U.time, ...SKYU, tP: { value: this.tex }, t: { value: TEX.noise } }, defines: { K },
      vertexShader: SKY_GLSL + /* glsl */`precision highp sampler2D; attribute vec4 iA, iB, iC, iD; uniform sampler2D tP; uniform float uT; varying vec2 vU; varying vec3 vO, vS, vHT, vHS; varying vec4 vC; varying float vK, vHot, vW, vNr, vTh;
      // iA: row, head, count, life   iB: rgb, alpha   iC: w0, w1, swirl, rate   iD: hot, seed, metres per noise tile, thread
      const vec3 WIND = vec3(5.5, .6, 2.);
      float bt; vec3 at(float i, out float age){ i = clamp(i, 0., iA.z - 1.); vec4 p = texelFetch(tP, ivec2(int(mod(iA.y - i + float(K), float(K))), int(iA.x)), 0); age = max(uT - p.w, 0.); bt = p.w;
        float d = p.w * 3.1 + iD.y, g = smoothstep(.1, 5., age) * iC.z * 5.; return p.xyz + WIND * age * .35 * step(1.6, iA.w) + g * vec3(sin(d * 2.3 + age * .5), sin(d * 1.7 + 2.) * .7, cos(d * 2.9 + age * .4)); }
      void main(){ float i = position.x, a0, a1, a2; vec3 p = at(i, a0); float b0 = bt; vec3 q = at(i - 1., a1), r = at(i + 1., a2); vec3 tg = q - r; tg = length(tg) > 1e-3 ? normalize(tg) : vec3(0., 1., 0.);
        vec3 e = p - cameraPosition; vec3 sd = cross(tg, normalize(e)); float sl = length(sd); sd /= max(sl, .02); float k = clamp(a0 / iA.w, 0., 1.);
        float w = mix(iC.x, iC.y, 1. - pow(1. - k, 1.9)); w = max(w, length(e) * .0011); // never thinner than about a pixel
        p += sd * position.y * w; vS = sd; vW = w / iD.z; vU = vec2(b0 * iC.w + iD.y, position.y * .5 + .5); vK = k; vO = p - cameraPosition; vNr = step(3., iC.y); vTh = iD.w; vHot = iD.x * exp(-a0 * 24.);
        vC = vec4(iB.rgb, iB.w * smoothstep(1., .55, k) * (1. - k * .55) * smoothstep(0., 2.5, i) * mix(.30, 1., smoothstep(.03, .22, sl)) * smoothstep(1.5, 14., length(e)) * step(i, iA.z - 1.5) * smoothstep(0., 5., iA.z - 1. - i));
        WS_AIR_V(p) gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: SKY_GLSL + /* glsl */`uniform sampler2D t; uniform float uT; varying vec2 vU; varying vec3 vO, vS, vHT, vHS; varying vec4 vC; varying float vK, vHot, vW, vNr, vTh;
      void main(){ if (vC.a < .004) discard; float y = vU.y * 2. - 1.; vec2 q = vec2(vU.x, y * vW); // same scale along and across, so puffs come out round
        float n1 = texture2D(t, q * 1.3).b, n2 = texture2D(t, q * 4.1 + .3).g, n3 = texture2D(t, q * 11. + vec2(uT * .03, .6)).b, n = n1 * .5 + n2 * .32 + n3 * .3;
        float rag = mix(.55, 1.25, smoothstep(0., .5, vK)), body = smoothstep(0., mix(.5, 1.05, vK), (1. - abs(y)) - (n - .36) * rag * 1.15);
        float a = vC.a * body * smoothstep(.12, .75, n + body * .35 - vK * .22) * mix(1., smoothstep(10., 75., length(vO)), vNr); if (vTh > .5) { body = exp(-y * y * 4.6) * smoothstep(1., .8, abs(y)); a = vC.a * body * (.45 + .9 * smoothstep(.25, .75, n1)) * smoothstep(7., 46., length(vO)); } if (a < .004) discard;
        vec3 vd = normalize(vO), up = normalize(cross(vS, vd)); vec3 nrm = normalize(vS * y - vd * sqrt(max(1. - y * y, 0.)) + up * (n2 - .5) * 1.3 + vS * (n3 - .5) * .9);
        float l = clamp(dot(nrm, WS_SUN) * .5 + .5, 0., 1.), fs = pow(max(dot(vd, WS_SUN), 0.), 5.);
        vec3 c = vC.rgb * (WS_AMB * 1.5 + .05 * (1. - WS_NIGHT * .85) + (WS_SUNC * WS_HERE) * .31831 * l * l * (.4 + n * .75) * .9 + (WS_SUNC * WS_HERE) * .10 * fs * (1. - body * .5));
        c += vec3(7., 2.9, .8) * vHot * body; gl_FragColor = vec4(c * vHT + vHS, min(a, 1.)); }`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6; G.scene.add(mesh); this.dirty = false;
  }
  /** Start a trail. Returns null when every slot is in use, which callers can ignore. */
  open(style, pos, scale = 1) {
    if (this.free.length < (style === 'shard' ? 16 : 1)) return null; /* missiles always find a free one */ const s = STYLE[style], row = this.free.pop();
    const t = { row, s, scale, head: 0, count: 0, last: -1, gain: 1, on: true, seed: Math.random() * 60, p: pos.clone(), dt: s.life / (K - 6) }; this.live.push(t); this.point(t, pos); this.point(t, pos); return t;
  }
  point(t, p) { t.head = (t.head + 1) % K; t.count = Math.min(t.count + 1, K); t.last = G.time; this.write(t, p); }
  write(t, p) { const k = (t.row * K + t.head) * 4, d = this.data; d[k] = p.x; d[k + 1] = p.y; d[k + 2] = p.z; d[k + 3] = G.time; this.dirty = true; }
  /** Move the head of the trail; a new sample is laid down every `dt` seconds. */
  move(t, p, gain = 1) { if (!t?.on) return; t.p.copy(p); t.gain = gain; if (G.time - t.last >= t.dt) this.point(t, p); else this.write(t, p); }
  close(t) { if (t?.on) { t.on = false; t.end = G.time; } }
  update() {
    const [A, B, C, D] = this.att.map(a => a.array); let n = 0;
    for (let i = this.live.length - 1; i >= 0; i--) { const t = this.live[i]; if (!t.on && G.time - t.end > t.s.life) { this.live.splice(i, 1); this.free.push(t.row); } }
    for (const t of this.live) {
      const k = n++ * 4, s = t.s; A[k] = t.row; A[k + 1] = t.head; A[k + 2] = t.count; A[k + 3] = s.life; B[k] = s.c[0]; B[k + 1] = s.c[1]; B[k + 2] = s.c[2]; B[k + 3] = s.a * clamp(t.gain, 0, 1);
      C[k] = s.w0 * t.scale; C[k + 1] = s.w1 * t.scale; C[k + 2] = s.swirl; C[k + 3] = s.rate; D[k] = s.hot && t.on ? 1 : 0; D[k + 1] = t.seed; D[k + 2] = s.mpt; D[k + 3] = s.thread || 0;
    }
    this.g.instanceCount = n; if (n) for (const a of this.att) a.needsUpdate = true; if (this.dirty) { this.tex.needsUpdate = true; this.dirty = false; }
  }
  clear() { for (const t of this.live) { t.on = false; this.free.push(t.row); } this.live.length = 0; }
}
