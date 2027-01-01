import * as THREE from 'three';
import { G, U, rand, clamp } from '../core/state.js';
import { SKY_GLSL, SUN, SKYU } from '../core/sky.js';
import { PUFF_GLSL, puffUniforms } from '../world/clouds.js';
import { W, N, SIZE } from '../world/data.js';
import { TEX } from '../core/textures.js';
import { lit } from '../core/shadows.js';
import { surfaceAt, heightAt, waterAt } from '../world/terrain.js';

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), V4 = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), S = new THREE.Vector3(), C = new THREE.Color();

/** GPU-instanced particle ring buffer: the CPU writes a particle once at birth, the vertex shader animates it. */
class Particles {
  constructor(max, additive) {
    this.max = max; this.i = 0; this.n = 0;
    const g = this.g = new THREE.InstancedBufferGeometry(), e = Math.SQRT2 - 1; g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]); g.setAttribute('position', new THREE.Float32BufferAttribute([1, -e, 0, 1, e, 0, e, 1, 0, -e, 1, 0, -1, e, 0, -1, -e, 0, -e, -1, 0, e, -1, 0], 3)); // eight corners: a puff is round, and the corners of a square would be painted for nothing
    this.a = [['aP', 4], ['aV', 4], ['aT', 4], ['aC', 4]].map(([k, s]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; });
    for (let i = 0; i < max; i++) this.a[2].array[i * 4 + 1] = -1;
    g.instanceCount = max;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, defines: additive ? { ADD: 1 } : {},
      uniforms: { uT: U.time, t: { value: TEX.puff }, ...SKYU, tH: { value: W.tex.height }, ...puffUniforms() },
      // Light, haze and how much of it the clouds hide are the same all over a puff, so its corners work them out. Smoke fills the screen many layers deep: every step saved per pixel counts dozens of times.
      vertexShader: '#define WS_VEIL\n' + SKY_GLSL + /* glsl */`precision highp sampler2D; attribute vec4 aP, aV, aT, aC; uniform float uT; uniform sampler2D tH; varying vec3 vU; flat varying vec3 k0, k1, k2, k3, wA, wB; flat varying vec4 vF;
        void main(){ float age = uT - aT.x, k = age / max(aT.y, .001); gl_Position = vec4(2., 2., 2., 1.); if (aT.y < 0. || k > 1. || k < 0.) return;
          float dr = aV.w; vec3 w = aP.xyz + aV.xyz * (1. - exp(-age * dr)) / dr; // drag integrates in closed form
          float s = mix(aT.z, aT.w, 1. - pow(1. - k, 2.2)), r = aP.w + age * (fract(aP.w * 7.3) - .5) * .5; vec4 mv = viewMatrix * vec4(w, 1.); if (mv.z > s) return;
          float al = aC.a * smoothstep(s * .28, s * 1.15, -mv.z); if (abs(aV.w - 1.61) < .003) al *= smoothstep(25., 130., -mv.z); // never a wall of smoke right in front of the camera
          vec4 mid = projectionMatrix * mv; vec3 o = (vec4(mv.xyz, 0.) * viewMatrix).xyz; float d = length(o); if (al > .004 && mid.w > 1.) al *= 1. - wsVeilAt(clamp(mid.xy / mid.w * .5 + .5, 0., 1.), d); vec3 c = aC.rgb; vec3 e = o / max(d, .01);
          #ifdef ADD
          al *= (1. - k) * (1. - k * .6) * (1. - wsHaze(o, cameraPosition.y)); if (al < .003) return; k0 = mix(c, c * vec3(1., .42, .16), k) * al; vF = vec4(al); k1 = k2 = k3 = wA = wB = vec3(0.); float n_ = 0.;
          #else
          al *= smoothstep(0., .04, k) * pow(1. - k, 1.15); if (al < .005) return; vec3 T = exp(-wsTau(o, cameraPosition.y) * uWx[7].rgb - wsMist(o, cameraPosition.y)), sun = WS_SUNC * WS_HERE; e.y = max(e.y, 0.); vec3 S = (wsSky(e) + uWx[4].z * vec3(.05, .06, .08)) * (1. - T); c *= T;
          k0 = c * (sun * .31831 * .03 + WS_AMB * .8 + .03 * (1. - WS_NIGHT * .85)) + S; k1 = c * sun * .31831 * 1.35; k2 = c * WS_AMB * .9; k3 = c * sun * pow(max(dot(o / max(d, .01), WS_SUN), 0.), 8.) * .12; float cell = 8. + floor(fract(aP.w * 3.7) * 7.99); vF = vec4(mod(cell, 4.), floor(cell / 4.), k, al);
          #endif
          float cs = cos(r), n = sin(r); vec2 q = mat2(cs, n, -n, cs) * position.xy; vec3 Lv = (viewMatrix * vec4(WS_SUN, 0.)).xyz, L = normalize(vec3(cs * Lv.x + n * Lv.y, -n * Lv.x + cs * Lv.y, -Lv.z)), Q = L * L;
          #ifndef ADD
          wA = vec3(L.x > 0. ? Q.x : 0., Q.y * (L.y > 0. ? 1. : .35), L.z > 0. ? Q.z : 0.); wB = vec3(L.x > 0. ? 0. : Q.x, 0., L.z > 0. ? 0. : Q.z);
          #endif
          vec2 gi = clamp((w.xz / ${SIZE.toFixed(1)} + .5) * ${(N - 1).toFixed(1)}, 0., ${(N - 1).toFixed(1)}); float gy = max(texelFetch(tH, ivec2(gi + .5), 0).r, 0.); mv.xy += q * s; vU = vec3(position.xy * .5 + .5, ((vec4(mv.xyz, 0.) * viewMatrix).y + cameraPosition.y - gy) / max(s * .55, .5)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`uniform sampler2D t, tA, tB; varying vec3 vU; flat varying vec3 k0, k1, k2, k3, wA, wB; flat varying vec4 vF;
        void main(){
        #ifdef ADD
          vec2 k = texture2D(t, vU.xy).rg; if (k.r * vF.x < .003) discard; gl_FragColor = vec4(k0 * k.r * (.55 + k.g), 1.);
        #else
          vec2 u = (vF.xy + clamp(vec2(vU.x, 1. - vU.y), .01, .99)) * .25; vec3 b = texture2D(tB, u).rgb; float a = smoothstep(vF.z * .55, .75 + vF.z * .25, b.g) * vF.w * smoothstep(-.05, 1., vU.z); if (a < .005) discard; // fades out into the ground instead of being cut by it
          vec3 p = texture2D(tA, u).rgb; gl_FragColor = vec4(k0 + k1 * (dot(p, wA) + dot(b, wB)) + k2 * p.g + k3 * (1. - b.g), a);
        #endif
        }`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = additive ? 7 : 6; G.scene.add(mesh);
  }
  add(p, v, life, s0, s1, r, g, b, a, drag = .8) {
    const i = this.i, k = i * 4, A = this.a, P = A[0].array, W = A[1].array, T = A[2].array, K = A[3].array;
    P[k] = p.x; P[k + 1] = p.y; P[k + 2] = p.z; P[k + 3] = Math.random() * 6.283; W[k] = v.x; W[k + 1] = v.y; W[k + 2] = v.z; W[k + 3] = drag;
    T[k] = G.time; T[k + 1] = life; T[k + 2] = s0; T[k + 3] = s1; K[k] = r; K[k + 1] = g; K[k + 2] = b; K[k + 3] = a;
    this.i = (i + 1) % this.max; this.n++;
  }
  flush() {
    if (!this.n) return; const n = Math.min(this.n, this.max), end = this.i, st = end - n;
    for (const a of this.a) { if (n >= this.max || a.updateRanges.length > 40) { a.clearUpdateRanges(); a.addUpdateRange(0, this.max * 4); } else { if (st >= 0) a.addUpdateRange(st * 4, n * 4); else { a.addUpdateRange(0, end * 4); a.addUpdateRange((this.max + st) * 4, -st * 4); } } a.needsUpdate = true; }
    this.n = 0;
  }
}
/** Fireballs: 32-frame films of simulated burning gas, three in the air and one on the ground. Fire is added as light, soot covers what is behind it. They carry on in the direction the exploding thing was flying, until the air stops them. */
class Booms {
  constructor(n) {
    this.n = n; this.i = 0; const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.index = p.index; g.setAttribute('position', p.attributes.position); g.instanceCount = n; this.live = 0;
    this.a = ['aP', 'aT', 'aV'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); for (let i = 0; i < n; i++) this.a[1].array[i * 4] = -1e3;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT: U.time, t: { value: W.tex.boom }, ...SKYU },
      vertexShader: SKY_GLSL + /* glsl */`attribute vec4 aP, aT, aV; uniform float uT; varying vec2 vU; varying vec3 vHT, vHS; varying float vK; flat varying float vV, vD; void main(){ float k = (uT - aT.x) / aT.y; if (k < 0. || k >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; } vK = k; vV = aT.z; vD = aV.w; float s = aT.w; bool gr = aT.z > 2.5; vU = vec2(position.x * sign(s) * .5 + .5, position.y * .5 + .5); float r = gr ? 0. : s * 2.9, c = cos(r), n = sin(r); vec2 q = mat2(c, n, -n, c) * position.xy;
        vec4 mv = viewMatrix * vec4(aP.xyz + vec3(3., 1.5, 1.) * (uT - aT.x) * (gr ? 1. : 1.4) + aV.xyz * (1. - exp(-(uT - aT.x) * 2.1)) / 2.1, 1.); if (gr) { vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz; vec3 rt = normalize(cross(up, vec3(0., 0., 1.)) + vec3(1e-4, 0., 0.)); mv.xyz += (rt * q.x + up * (q.y + .84)) * aP.w; } else mv.xy += q * aP.w; mv.xyz *= 1. - min(.35, aP.w * .6 / max(-mv.z, 1.)); WS_AIR_V(cameraPosition + (vec4(mv.xyz, 0.) * viewMatrix).xyz) gl_Position = projectionMatrix * mv; }`,
      fragmentShader: SKY_GLSL + /* glsl */`uniform sampler2D t; varying vec2 vU; varying vec3 vHT, vHS; varying float vK; flat varying float vV, vD; vec3 fr(float f){ f = min(f, 31.); vec2 c = vec2(mod(f, 8.), floor(f / 8.) + floor(vV + .5) * 4.); return texture2D(t, (c + clamp(vec2(vU.x, 1. - vU.y), .006, .994)) / vec2(8., 16.)).rgb; }
        void main(){ float f = pow(vK, .72) * 31.; vec3 a = mix(fr(floor(f)), fr(floor(f) + 1.), fract(f)); if (a.g < .008 && a.r < .01) discard; float T = a.r * 1.3; vec3 em = vec3(pow(T, 1.5) * 3.2, pow(T, 2.4) * 1.75, pow(T, 4.2) * .85) * 4.6; vec3 c = vec3(.30, .275, .26) * vD * ((WS_SUNC * WS_HERE) * .31831 * a.b * a.b * 1.5 + WS_AMB * 1.1) * a.g; gl_FragColor = vec4(c * vHT + vHS * a.g + em * (.3 + .7 * vHT), a.g); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 6.5; G.scene.add(mesh);
  }
  /** v: how it was moving. dark: 1 is the dust of a warhead, .3 is burning fuel. late: seconds from now. */
  add(p, size, dur, ground, v = null, dark = .7, late = 0) { const i = this.i = (this.i + 1) % this.n, [P, T, W] = this.a.map(a => a.array); let k = ground ? 3 : Math.random() * 3 | 0; if (!ground && k === this.last) k = (k + 1) % 3; if (!ground) this.last = k; P.set([p.x, p.y, p.z, size], i * 4); T.set([G.time + late, dur, k, (Math.random() < .5 ? -1 : 1) * rand(.3, 1)], i * 4); W.set([v?.x || 0, v?.y || 0, v?.z || 0, dark], i * 4); for (const a of this.a) a.needsUpdate = true; }
}
const RING_FS = SKY_GLSL + /* glsl */`varying vec3 vN2, vE; uniform float k; uniform vec3 col; void main(){ float f = pow(clamp(1. - abs(dot(normalize(vN2), normalize(vE))), 0., 1.), 9.); gl_FragColor = vec4(col * f * (1. - k) * (1. - k) * .55, 1.); }`;

export class Effects {
  constructor(q) {
    this.smokeP = new Particles(q.smoke, false); this.fireP = new Particles(Math.floor(q.smoke * .6), true); this.booms = new Booms(72); this.columns = [];
    // Tumbling rigid-body debris
    this.D = 220; this.deb = []; this.di = 0;
    const dg = new THREE.TetrahedronGeometry(1, 1); { const p = dg.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * .35); dg.computeVertexNormals(); }
    this.debM = new THREE.InstancedMesh(dg, lit(new THREE.MeshStandardMaterial({ map: TEX.steel.map, color: 0x777777, roughness: .7, metalness: .5 }), 'debris'), this.D);
    this.debM.frustumCulled = false; this.debM.castShadow = true; this.debM.visible = false; this.debM.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); /* its own: sharing one with ordinary parts made Three.js look its shader up again twice a frame */ G.scene.add(this.debM);
    for (let i = 0; i < this.D; i++) { this.deb.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), s: 1, t: 0 }); this.debM.setMatrixAt(i, M.makeScale(0, 0, 0)); }
    // Shockwave shells and ground rings
    const sg = new THREE.SphereGeometry(1, 40, 24), rg = new THREE.RingGeometry(.8, 1, 72); rg.rotateX(-Math.PI / 2);
    this.shells = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: { value: 1 }, col: { value: new THREE.Color() } }, vertexShader: 'varying vec3 vN2,vE; void main(){ vN2 = normal; vec4 w = modelMatrix*vec4(position,1.); vE = cameraPosition - w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: RING_FS })); m.visible = false; m.renderOrder = 9; G.scene.add(m); return { m, t: 1, d: 1, r: 1 }; });
    this.rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: { value: 1 } }, vertexShader: 'varying float r; void main(){ r = (length(position.xz)-.8)*5.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float r; uniform float k; void main(){ gl_FragColor = vec4(vec3(1.,.72,.45)*sin(r*3.14159)*pow(max(1.-k,0.),1.6)*.16,1.); }' })); m.visible = false; m.renderOrder = 9; G.scene.add(m); return { m, t: 1, d: 1, r: 1 }; });
    this.lights = Array.from({ length: q.lights }, () => { const l = new THREE.PointLight(0xffa050, 0, 900, 1.4); G.scene.add(l); return { l, t: 0, d: 1, p: 0 }; });
    // Flares carry light and seduce missiles
    this.flares = [];
  }
  smoke(p, v, life, s0, s1, r, g, b, a, drag) { this.smokeP.add(p, v, life, s0, s1, r, g, b, a, drag); }
  fire(p, v, life, s0, s1, r, g, b, a, drag) { this.fireP.add(p, v, life, s0, s1, r, g, b, a, drag); }
  sparks(p, n, sp, size = 1.2) { for (let i = 0; i < n; i++) this.fire(p, V.randomDirection().multiplyScalar(rand(.3, 1) * sp), rand(.4, 1.1), size, size * .3, 9, 5, 2, 1, 1.4); }
  shell(p, r, d, c = [2.2, 1.5, .9]) { const s = this.shells.reduce((a, b) => a.t / a.d > b.t / b.d ? a : b); s.t = 0; s.d = d; s.r = r; s.m.position.copy(p); s.m.material.uniforms.col.value.setRGB(...c); s.m.visible = true; }
  ring(p, r, d) { const s = this.rings.reduce((a, b) => a.t / a.d > b.t / b.d ? a : b); s.t = 0; s.d = d; s.r = r; s.m.position.copy(p); s.m.position.y = surfaceAt(p.x, p.z) + 6; s.m.visible = true; }
  flash(p, power, d = .5, k = 1) { this.gl ??= { p: new THREE.Vector3(), k: 0 }; if (power > 5e4) { this.gl.p.copy(p); this.gl.k = 1; this.gl.r = power / 26000; } const l = this.lights.reduce((a, b) => a.p * a.t < b.p * b.t ? a : b); l.l.position.copy(p); l.p = power * k; l.t = 1; l.d = d; }
  debris(p, v, n, size, speed) {
    for (let i = 0; i < n; i++) { const d = this.deb[this.di = (this.di + 1) % this.D]; d.on = true; d.p.copy(p).addScaledVector(V.randomDirection(), size * 2); d.v.copy(v).multiplyScalar(rand(.4, .9)).addScaledVector(V.randomDirection(), (i % 4 ? rand(.2, 1) : rand(.9, 1.7)) * speed); d.w.randomDirection().multiplyScalar(rand(3, 14)); d.q.random(); d.s = size * rand(.35, 1.3); d.t = rand(6, 11); d.f = i % 4 === 0; if (d.tr) G.trails?.close(d.tr); d.tr = d.f && i < 24 && G.camera.position.distanceTo(p) < 5000 ? G.trails?.open('shard', d.p, clamp(size * .8, .6, 2.2)) : null; d.tt = rand(1.6, 3.4); }
  }
  /** size is roughly the fireball radius in metres. jet: fuel burns too, so it is a chain of fireballs, darker, longer, and it flies on. */
  explode(p, size, { vel = null, ground = false, debris = 0, ring = false, jet = false, mine = false } = {}) {
    const near = G.camera.position.distanceTo(p), bv = V2.set(0, 0, 0); if (vel) bv.copy(vel).multiplyScalar(jet ? .62 : .3); const big = size > 45, B = this.booms, dur = 2.0 + size / 24;
    B.add(p, size * (ground ? 2.5 : 1.9), dur * (jet ? 1.25 : 1), ground, vel && bv, jet ? .52 : ground ? .8 : .95); if (big) for (let i = 0; i < 3; i++) B.add(V.set(p.x + rand(-1, 1) * size, p.y + rand(0, .3) * size, p.z + rand(-1, 1) * size), size * rand(1.1, 1.9), 2.4 + size / 30, ground, null, .6, rand(.03, .22));
    if (jet && near < 9000) { for (let i = 0; i < 3; i++) { const t = [.07, .20, .38][i]; B.add(V.copy(p).addScaledVector(bv, t * rand(.6, 1)).add(V3.randomDirection().multiplyScalar(size * rand(.25, .6))), size * rand(.8, 1.7), dur * rand(.9, 1.3), ground && i < 1, vel && V3.copy(bv).multiplyScalar(rand(.75, 1.1)).addScaledVector(V4.randomDirection(), size * .35), rand(.44, .6), t); } } // the tanks go one after the other
    const n = near > 7000 ? 2 : big ? 9 : jet ? 7 : 4, dk = jet ? .55 : 1; for (let i = 0; i < n; i++) { V.randomDirection().multiplyScalar(size * rand(.3, 1.0)); if (ground) V.y = Math.abs(V.y) * 1.2; V.addScaledVector(bv, jet ? .9 : 1); V.y += size * .2; this.smoke(p, V, rand(5, 11) * (1 + size / 90), size * .35, size * rand(1.2, 2.1), .16 * dk, .15 * dk, .145 * dk, .58, jet ? 1.9 : 1.3); }
    this.fire(p, V.set(0, 0, 0), .07, size * .9, size * 1.9, 16, 9, 4.5, 1); this.fire(p, V, .10, size * 3.2, size * 1.2, 2.2, 1.2, .5, 1); /* the flash, and the light it throws into the air around it */ this.sparks(p, Math.min(30, 8 + size * .4), size * 6, Math.max(.6, size * .022));
    if (debris) this.debris(p, vel || bv, debris, clamp(size * .06, .8, 3.6), size * 2.2);
    if (ground && size > 14 && near < 12000) for (let i = 0, m = big ? 22 : 10; i < m; i++) { const a = i / m * 6.283 + rand(.3), sp = size * rand(1.8, 2.8); this.smoke(V2.set(p.x, p.y + size * .45, p.z), V.set(Math.cos(a) * sp, rand(3, 8), Math.sin(a) * sp), rand(3, 6), size * .25, size * rand(.7, 1.1), .44, .39, .32, .34, 1.5); } // dust driven out along the ground
    if (big && ground) this.shell(p, size * 5.5, .45 + size / 190, [.30, .26, .20]); /* the shock wave only shows in the dust of a big one */ if (ring && ground) this.ring(p, size * 9, 1.1 + size / 140);
    this.flash(p, size * 26000, .35 + size / 200, .22);
    const k = clamp(1 - near / (size * 30), 0, 1); G.shake = Math.max(G.shake, k * k * 2.4); G.blurKick = Math.max(G.blurKick, k * k * 1.4); G.audio?.boom(p, size, { jet, mine });
  }
  /** A big torn-off part: tumbles, trails fire, hits the ground. */
  wreckage(root, vel, side) { G.scene.add(root); (this.wrecks ??= []).push({ root, v: vel.clone(), w: new THREE.Vector3(rand(-2, 2), rand(-3, 3), side * rand(4, 9)), t: 0, e: 0 }); }
  /** A burning wreck: a leaning smoke column, with ammunition cooking off for the first part if `cook` is set. */
  column(p, size, dur, cook = 0) { if (this.columns.length > 14) this.columns.shift(); this.columns.push({ p: new THREE.Vector3().copy(p), size, t: 0, dur, cook, next: rand(.5, 1.4), e: 0 }); }
  /** One press of the button: a pair of flares and a puff of chaff thrown down and out. */
  countermeasures(plane, n = 2) {
    for (let i = 0; i < n; i++) { const v = V.set((i % 2 ? 1 : -1) * rand(18, 34) * (n > 4 ? 1.6 : 1), -rand(14, 30) + (n > 8 ? rand(0, 34) : 0), rand(4, 22)).applyQuaternion(plane.quat).addScaledVector(plane.vel, .86); this.flares.push({ p: plane.pos.clone(), v: v.clone(), t: 3.6 + rand(.8), d: n > 4 ? i * .035 : 0, e: 0, o: plane }); if (this.flares.length > 90) this.flares.shift(); }
    for (let i = 0; i < 4; i++) this.fire(plane.pos, V.copy(plane.vel).multiplyScalar(.4).addScaledVector(V2.randomDirection(), 20), rand(.6, 1.2), .9, .4, 1.6, 1.8, 2, .8, 1);
    return this.flares[this.flares.length - 1];
  }
  update(dt) {
    for (let i = (this.wrecks || []).length - 1; i >= 0; i--) {
      const k = this.wrecks[i]; k.t += dt; k.v.y -= 9.8 * dt; k.v.multiplyScalar(1 - .32 * dt); k.root.position.addScaledVector(k.v, dt); const l = k.w.length(); k.root.quaternion.multiply(Q.setFromAxisAngle(V.copy(k.w).divideScalar(l), l * dt)); k.e += dt;
      if (k.e > .045 && k.t < 7) { k.e = 0; V.copy(k.root.position); this.smoke(V, V2.set(0, 2, 0), rand(1.6, 3), 1, rand(4, 7), .12, .11, .10, .6); this.fire(V, V2.copy(k.v).multiplyScalar(.7), .2, 1.6, .5, 8, 3.4, 1, .8); }
      if (k.root.position.y < surfaceAt(k.root.position.x, k.root.position.z) + 1 || k.t > 40) { this.explode(k.root.position, 7, { ground: true, debris: 6 }); G.scene.remove(k.root); this.wrecks.splice(i, 1); }
    }
    for (let i = this.columns.length - 1; i >= 0; i--) {
      const c = this.columns[i]; c.t += dt; if (c.t > c.dur) { this.columns.splice(i, 1); continue; } const f = clamp(1.2 - c.t / c.dur, 0, 1); c.e += dt * (1.9 + f * 1.8);
      while (c.e > 1) { c.e--; const s = c.size; this.smoke(V.set(c.p.x + rand(-.4, .4) * s, c.p.y + rand(0, .3) * s, c.p.z + rand(-.4, .4) * s), V2.set(5 + rand(-2, 2), rand(11, 17) * (.6 + f * .5), 2 + rand(-2, 2)), rand(15, 24), s * .5, s * rand(2.4, 3.8), .10, .094, .09, .72 * (.35 + f * .65), .07); }
      if (Math.random() < dt * 14 * f) this.fire(V.set(c.p.x + rand(-.5, .5) * c.size, c.p.y + rand(0, .2) * c.size, c.p.z + rand(-.5, .5) * c.size), V2.set(1, rand(6, 14), 0), rand(.4, .9), c.size * rand(.3, .55), c.size * .15, 7, 3, .8, .7);
      if (c.cook > 0 && c.t > c.next) { c.cook--; c.next = c.t + rand(.35, 2.4); const s = c.size * rand(.35, .95); this.explode(V.set(c.p.x + rand(-1, 1) * c.size * 1.3, c.p.y + rand(0, .4) * c.size, c.p.z + rand(-1, 1) * c.size * 1.3).clone(), s, { ground: true, debris: 12 }); if (Math.random() < .5) this.sparks(c.p, 26, c.size * 5, 1.4); }
    }
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i]; if (f.d > 0) { f.d -= dt; if (f.o.alive) f.p.copy(f.o.pos).addScaledVector(f.o.fwd, -5); continue; } // still in the dispenser
      f.t -= dt; f.v.multiplyScalar(1 - .9 * dt); f.v.y -= 9.8 * dt; f.p.addScaledVector(f.v, dt); f.e += dt;
      const step = this.flares.length > 40 ? .05 : .028; while (f.e > step) { f.e -= step; this.fire(f.p, V.copy(f.v).multiplyScalar(.92), .05, .62, .5, 12, 9.6, 7, 1); if (Math.random() < .5) this.fire(f.p, V.copy(f.v).multiplyScalar(.55), .2, .34, .1, 8, 4, 1.6, .8); this.smoke(f.p, V.set(rand(-2, 2), 1, rand(-2, 2)), rand(2.4, 3.8), .8, rand(4.5, 7.5), .9, .9, .92, .4); }
      if (f.t <= 0) this.flares.splice(i, 1);
    }
    let nd = 0; for (let i = 0; i < this.D; i++) {
      const d = this.deb[i]; if (!d.on) continue; d.t -= dt;
      if (d.t <= 0) { d.on = false; if (d.tr) { G.trails.close(d.tr); d.tr = null; } continue; }
      d.v.y -= 9.81 * dt; d.v.multiplyScalar(1 - .18 * dt); d.p.addScaledVector(d.v, dt);
      const l = d.w.length(); if (l > .01) d.q.premultiply(Q.setFromAxisAngle(V.copy(d.w).divideScalar(l), l * dt));
      const h = surfaceAt(d.p.x, d.p.z); if (d.p.y < h && waterAt(d.p.x, d.p.z)) { d.t = 0; continue; }
      if (d.p.y < h + d.s * .3 && d.v.y < 0) { d.p.y = h + d.s * .3; d.v.y *= -.32; d.v.x *= .6; d.v.z *= .6; d.w.multiplyScalar(.55); }
      if (d.tr) { d.tt -= dt; if (d.tt < 0 || d.v.lengthSq() < 60) { G.trails.close(d.tr); d.tr = null; } else { G.trails.move(d.tr, d.p); if (Math.random() < dt * 50) this.fire(V2.copy(G.camera.position).sub(d.p).normalize().multiplyScalar(d.s * 2).add(d.p), V.copy(d.v).multiplyScalar(.85), .14, d.s * 2.2, d.s * .8, 7, 2.8, .7, .9); } }
      this.debM.setMatrixAt(nd++, M.compose(d.p, d.q, S.setScalar(d.s * Math.min(1, d.t))));
    }
    this.debM.count = nd; this.debM.visible = nd > 0; if (nd) { const m = this.debM.instanceMatrix; m.clearUpdateRanges(); m.addUpdateRange(0, nd * 16); m.needsUpdate = true; }
    for (const [list, lin] of [[this.shells, 0], [this.rings, 1]]) for (const s of list) { if (!s.m.visible) continue; s.t += dt; const k = s.t / s.d; if (k >= 1) { s.m.visible = false; continue; } s.m.scale.setScalar(s.r * (1 - (1 - k) ** 2.4) + .01); s.m.material.uniforms.k.value = k; }
    for (const l of this.lights) { l.t = Math.max(0, l.t - dt / l.d); l.l.intensity = l.p * l.t * l.t; }
    if (this.gl && G.terrain) { this.gl.k = Math.max(0, this.gl.k - dt * 1.6); G.terrain.material.uniforms.uFl.value.set(this.gl.p.x, this.gl.p.y + this.gl.r * .5, this.gl.p.z, this.gl.k * this.gl.k * this.gl.r); }
    this.smokeP.flush(); this.fireP.flush();
  }
  clear() { for (const k of this.wrecks || []) G.scene.remove(k.root); if (this.wrecks) this.wrecks.length = 0; this.columns.length = 0; this.flares.length = 0; for (const p of [this.smokeP, this.fireP]) { p.a[2].array.fill(-1); p.n = p.max; } this.booms.a[1].array.fill(-1e3); this.booms.a[1].needsUpdate = true; for (const d of this.deb) { d.t = 0; d.tr = null; } }
}
/** Additive volumetric cone used for searchlights, radar sweeps, afterburners and launch plumes. Apex at origin, opens along +Y. */
export function lightCone(len, r0, r1, color, { power = 1, sweep = false } = {}) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 40, 1, true); g.translate(0, len / 2, 0);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { col: { value: new THREE.Color(...color) }, p: { value: power }, uT: U.time }, defines: sweep ? { SWEEP: 1 } : {},
    vertexShader: 'varying vec3 n,e; varying float h; void main(){ h = uv.y; vec4 v = modelViewMatrix*vec4(position,1.); n = normalMatrix*normal; e = -v.xyz; gl_Position = projectionMatrix*v; }',
    fragmentShader: 'varying vec3 n,e; varying float h; uniform vec3 col; uniform float p,uT; void main(){ float f = pow(abs(dot(normalize(n),normalize(e))),2.2); float a = f*pow(1.-h,1.7)*smoothstep(0.,.02,h)*p; \n#ifdef SWEEP\n a *= .55+.45*sin(h*60.-uT*9.);\n#endif\n gl_FragColor = vec4(col*a,1.); }' });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 8; return mesh;
}
