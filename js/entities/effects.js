import * as THREE from 'three';
import { G, U, rand, clamp } from '../core/state.js';
import { SKY_GLSL } from '../core/sky.js';
import { TEX } from '../core/textures.js';
import { lit } from '../core/shadows.js';
import { surfaceAt, heightAt } from '../world/terrain.js';

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), S = new THREE.Vector3(), C = new THREE.Color();

/** GPU-instanced particle ring buffer: the CPU writes a particle once at birth, the vertex shader animates it. */
class Particles {
  constructor(max, additive) {
    this.max = max; this.i = 0; this.n = 0;
    const g = this.g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(2, 2); g.index = p.index; g.setAttribute('position', p.attributes.position);
    this.a = [['aP', 4], ['aV', 4], ['aT', 4], ['aC', 4]].map(([k, s]) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; });
    for (let i = 0; i < max; i++) this.a[2].array[i * 4 + 1] = -1;
    g.instanceCount = max;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, defines: additive ? { ADD: 1 } : {},
      uniforms: { uT: U.time, t: { value: TEX.puff } },
      vertexShader: /* glsl */`attribute vec4 aP, aV, aT, aC; uniform float uT; varying vec2 vU, vS; varying vec4 vC; varying vec3 vO; varying float vK;
        void main(){ float age = uT - aT.x, k = age / max(aT.y, .001); if (aT.y < 0. || k > 1. || k < 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          float dr = aV.w; vec3 w = aP.xyz + aV.xyz * (1. - exp(-age * dr)) / dr; // drag integrates in closed form
          float s = mix(aT.z, aT.w, 1. - pow(1. - k, 2.2)), r = aP.w + age * (fract(aP.w * 7.3) - .5) * .5;
          vec4 mv = viewMatrix * vec4(w, 1.); float c = cos(r), n = sin(r); vec2 q = mat2(c, n, -n, c) * position.xy; vU = position.xy * .5 + .5; vS = q; vK = k; vC = aC; vO = w - cameraPosition;
          mv.xy += q * s; gl_Position = projectionMatrix * mv; vC.a *= smoothstep(s * .15, s * .9, -mv.z); }`,
      fragmentShader: SKY_GLSL + /* glsl */`uniform sampler2D t; varying vec2 vU, vS; varying vec4 vC; varying vec3 vO; varying float vK;
        void main(){ vec4 k = texture2D(t, vU);
        #ifdef ADD
          float a = k.r * vC.a * (1. - vK) * (1. - vK * .6); if (a < .003) discard; vec3 c = vC.rgb * (.55 + k.g) ; c = mix(c, c * vec3(1., .42, .16), vK);
          gl_FragColor = vec4(c * a * (1. - wsHaze(vO, cameraPosition.y)), 1.);
        #else
          float a = k.r * vC.a * smoothstep(0., .04, vK) * pow(1. - vK, 1.3); if (a < .004) discard;
          vec3 n = normalize(vec3(vS, .75)); vec3 L = (viewMatrix * vec4(WS_SUN, 0.)).xyz; float l = clamp(dot(n, L) * .5 + .5 + (k.g - .5) * .55, 0., 1.);
          vec3 c = vC.rgb * (vec3(.2,.24,.33) + vec3(1.5,.98,.66) * l * l);
          gl_FragColor = vec4(wsApplyHaze(c, vO, cameraPosition.y), a);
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
const RING_FS = SKY_GLSL + /* glsl */`varying vec3 vN2, vE; uniform float k; uniform vec3 col; void main(){ float f = pow(1. - abs(dot(normalize(vN2), normalize(vE))), 3.); gl_FragColor = vec4(col * f * (1. - k) * (1. - k), 1.); }`;

export class Effects {
  constructor(q) {
    this.smokeP = new Particles(q.smoke, false); this.fireP = new Particles(Math.floor(q.smoke * .6), true);
    // Tumbling rigid-body debris
    this.D = 220; this.deb = []; this.di = 0;
    const dg = new THREE.TetrahedronGeometry(1, 1); { const p = dg.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * .35); dg.computeVertexNormals(); }
    this.debM = new THREE.InstancedMesh(dg, lit(new THREE.MeshStandardMaterial({ map: TEX.steel.map, color: 0x777777, roughness: .7, metalness: .5 }), 'debris'), this.D);
    this.debM.frustumCulled = false; this.debM.castShadow = true; G.scene.add(this.debM);
    for (let i = 0; i < this.D; i++) { this.deb.push({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), s: 1, t: 0 }); this.debM.setMatrixAt(i, M.makeScale(0, 0, 0)); }
    // Shockwave shells and ground rings
    const sg = new THREE.SphereGeometry(1, 40, 24), rg = new THREE.RingGeometry(.8, 1, 72); rg.rotateX(-Math.PI / 2);
    this.shells = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: { value: 1 }, col: { value: new THREE.Color() } }, vertexShader: 'varying vec3 vN2,vE; void main(){ vN2 = normal; vec4 w = modelMatrix*vec4(position,1.); vE = cameraPosition - w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: RING_FS })); m.visible = false; m.renderOrder = 9; G.scene.add(m); return { m, t: 1, d: 1, r: 1 }; });
    this.rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { k: { value: 1 } }, vertexShader: 'varying float r; void main(){ r = (length(position.xz)-.8)*5.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float r; uniform float k; void main(){ gl_FragColor = vec4(vec3(1.,.72,.45)*sin(r*3.14159)*pow(1.-k,1.6)*1.1,1.); }' })); m.visible = false; m.renderOrder = 9; G.scene.add(m); return { m, t: 1, d: 1, r: 1 }; });
    this.lights = Array.from({ length: q.lights }, () => { const l = new THREE.PointLight(0xffa050, 0, 900, 1.4); G.scene.add(l); return { l, t: 0, d: 1, p: 0 }; });
    // Flares carry light and seduce missiles
    this.flares = [];
  }
  smoke(p, v, life, s0, s1, r, g, b, a, drag) { this.smokeP.add(p, v, life, s0, s1, r, g, b, a, drag); }
  fire(p, v, life, s0, s1, r, g, b, a, drag) { this.fireP.add(p, v, life, s0, s1, r, g, b, a, drag); }
  sparks(p, n, sp, size = 1.2) { for (let i = 0; i < n; i++) this.fire(p, V.randomDirection().multiplyScalar(rand(.3, 1) * sp), rand(.4, 1.1), size, size * .3, 9, 5, 2, 1, 1.4); }
  shell(p, r, d, c = [2.2, 1.5, .9]) { const s = this.shells.reduce((a, b) => a.t / a.d > b.t / b.d ? a : b); s.t = 0; s.d = d; s.r = r; s.m.position.copy(p); s.m.material.uniforms.col.value.setRGB(...c); s.m.visible = true; }
  ring(p, r, d) { const s = this.rings.reduce((a, b) => a.t / a.d > b.t / b.d ? a : b); s.t = 0; s.d = d; s.r = r; s.m.position.copy(p); s.m.position.y = surfaceAt(p.x, p.z) + 6; s.m.visible = true; }
  flash(p, power, d = .5) { const l = this.lights.reduce((a, b) => a.p * a.t < b.p * b.t ? a : b); l.l.position.copy(p); l.p = power; l.t = 1; l.d = d; }
  debris(p, v, n, size, speed) {
    for (let i = 0; i < n; i++) { const d = this.deb[this.di = (this.di + 1) % this.D]; d.on = true; d.p.copy(p).addScaledVector(V.randomDirection(), size * 2); d.v.copy(v).multiplyScalar(rand(.4, .9)).addScaledVector(V.randomDirection(), rand(.2, 1) * speed); d.w.randomDirection().multiplyScalar(rand(3, 14)); d.q.random(); d.s = size * rand(.35, 1.3); d.t = rand(6, 11); d.f = i % 3 === 0; }
  }
  /** size is roughly the fireball radius in metres. */
  explode(p, size, { vel = null, ground = false, debris = 0, ring = false } = {}) {
    const near = G.camera.position.distanceTo(p); const n = clamp(Math.round(6 + size * .22), 7, 26) * (near > 6000 ? .4 : 1), bv = V2.set(0, 0, 0); if (vel) bv.copy(vel).multiplyScalar(.35);
    for (let i = 0; i < n; i++) {
      V.randomDirection().multiplyScalar(size * rand(.5, 2)); if (ground) V.y = Math.abs(V.y) * 1.5; V.add(bv);
      this.fire(p, V, rand(.45, 1.1) * (1 + size / 120), size * .3, size * rand(.6, 1.15), 7, 3.2, 1.1, .75, 2.2);
      V.multiplyScalar(.8); V.y += size * .25; this.smoke(p, V, rand(3.5, 8) * (1 + size / 130), size * .4, size * rand(1.1, 2), .13, .12, .115, .8, 1.5);
    }
    this.fire(p, V.set(0, 0, 0), .16, size * 1.2, size * 2.4, 14, 11, 8, 1);
    this.sparks(p, Math.min(22, 6 + size * .3), size * 5, Math.max(.8, size * .035));
    if (debris) this.debris(p, vel || bv, debris, clamp(size * .06, .8, 3.6), size * 2.2);
    this.shell(p, size * 5.5, .55 + size / 170); if (ring) this.ring(p, size * 9, 1.1 + size / 140);
    this.flash(p, size * 26000, .35 + size / 200);
    const k = clamp(1 - near / (size * 26), 0, 1); G.shake = Math.max(G.shake, k * k * 2.2); G.blurKick = Math.max(G.blurKick, k * k * 1.4);
    G.audio?.boom(p, size);
  }
  /** Flares and chaff, thrown down and backwards. dense > 1 dumps a curtain (A-10). */
  countermeasures(plane, dense = 1) {
    const n = Math.round(8 * dense), wide = dense > 1 ? 1.7 : 1; for (let i = 0; i < n; i++) { const v = V.set((i % 2 ? 1 : -1) * rand(16, 46) * wide, -rand(6, 26) + (dense > 3 ? rand(0, 30) : 0), rand(10, 40)).applyQuaternion(plane.quat).addScaledVector(plane.vel, .72); this.flares.push({ p: plane.pos.clone(), v: v.clone(), t: 3.4 + rand(.7), d: i * (dense > 1 ? .035 : .055), e: 0, o: plane }); }
    for (let i = 0; i < 10 * dense; i++) this.fire(plane.pos, V.copy(plane.vel).multiplyScalar(.3).addScaledVector(V2.randomDirection(), 22), rand(.8, 1.6), 1.1, .5, 2.2, 2.6, 3, 1, 1);
  }
  update(dt) {
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i]; if (f.d > 0) { f.d -= dt; if (f.o.alive) f.p.copy(f.o.pos).addScaledVector(f.o.fwd, -5); continue; } // still in the dispenser
      f.t -= dt; f.v.multiplyScalar(1 - .9 * dt); f.v.y -= 9.8 * dt; f.p.addScaledVector(f.v, dt); f.e += dt;
      const step = this.flares.length > 40 ? .06 : .03; while (f.e > step) { f.e -= step; this.fire(f.p, V.set(0, 0, 0), .2, 5.5, 2, 12, 9, 5.5, .9); if (Math.random() < .55) this.smoke(f.p, V.set(rand(-2, 2), 2, rand(-2, 2)), 2.6, 1.5, 7, .7, .7, .72, .32); }
      if (f.t <= 0) this.flares.splice(i, 1);
    }
    for (let i = 0; i < this.D; i++) {
      const d = this.deb[i]; if (!d.on) continue; d.t -= dt;
      if (d.t <= 0) { d.on = false; this.debM.setMatrixAt(i, M.makeScale(0, 0, 0)); continue; }
      d.v.y -= 9.81 * dt; d.v.multiplyScalar(1 - .18 * dt); d.p.addScaledVector(d.v, dt);
      const l = d.w.length(); if (l > .01) d.q.premultiply(Q.setFromAxisAngle(V.copy(d.w).divideScalar(l), l * dt));
      const h = heightAt(d.p.x, d.p.z); if (h < 0 && d.p.y < 0) { d.t = 0; continue; }
      if (d.p.y < h + d.s * .3 && d.v.y < 0) { d.p.y = h + d.s * .3; d.v.y *= -.32; d.v.x *= .6; d.v.z *= .6; d.w.multiplyScalar(.55); }
      if (d.f && Math.random() < dt * 24 && d.v.lengthSq() > 60) { this.smoke(d.p, V.set(0, 2, 0), 2.2, d.s, d.s * 5, .12, .11, .1, .55); this.fire(d.p, V, .3, d.s * 1.3, d.s * .4, 6, 2.6, .8, .8); }
      this.debM.setMatrixAt(i, M.compose(d.p, d.q, S.setScalar(d.s * Math.min(1, d.t))));
    }
    this.debM.instanceMatrix.needsUpdate = true;
    for (const [list, lin] of [[this.shells, 0], [this.rings, 1]]) for (const s of list) { if (!s.m.visible) continue; s.t += dt; const k = s.t / s.d; if (k >= 1) { s.m.visible = false; continue; } s.m.scale.setScalar(s.r * (1 - (1 - k) ** 2.4) + .01); s.m.material.uniforms.k.value = k; }
    for (const l of this.lights) { l.t = Math.max(0, l.t - dt / l.d); l.l.intensity = l.p * l.t * l.t; }
    this.smokeP.flush(); this.fireP.flush();
  }
}
/** Additive volumetric cone used for searchlights, radar sweeps, afterburners and launch plumes. Apex at origin, opens along +Y. */
export function lightCone(len, r0, r1, color, { power = 1, sweep = false } = {}) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 40, 1, true); g.translate(0, len / 2, 0);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { col: { value: new THREE.Color(...color) }, p: { value: power }, uT: U.time }, defines: sweep ? { SWEEP: 1 } : {},
    vertexShader: 'varying vec3 n,e; varying float h; void main(){ h = uv.y; vec4 v = modelViewMatrix*vec4(position,1.); n = normalMatrix*normal; e = -v.xyz; gl_Position = projectionMatrix*v; }',
    fragmentShader: 'varying vec3 n,e; varying float h; uniform vec3 col; uniform float p,uT; void main(){ float f = pow(abs(dot(normalize(n),normalize(e))),2.2); float a = f*pow(1.-h,1.7)*smoothstep(0.,.02,h)*p; \n#ifdef SWEEP\n a *= .55+.45*sin(h*60.-uT*9.);\n#endif\n gl_FragColor = vec4(col*a,1.); }' });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 8; return mesh;
}
