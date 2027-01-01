import * as THREE from 'three';
import { G, U, rand, clamp } from '../core/state.js';
import { SKY_GLSL, SKYU } from '../core/sky.js';
import { SKY, strike, onWeather, bumps } from '../world/weather.js';
import { surfaceAt, waterAt } from '../world/terrain.js';

/* What falls out of the sky: rain streaks that lean into the airflow, and lightning with its thunder. */
let rain, vel, air, last = new THREE.Vector3(), first = true, boltT = 2, bolts = [], spray = 0; const V = new THREE.Vector3(), D = new THREE.Vector3(), P = new THREE.Vector3();
export function buildStorm(q) {
  const g = new THREE.InstancedBufferGeometry(), n = q.drops, S = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) S[i] = Math.random(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 4)); g.instanceCount = n; vel = { value: new THREE.Vector3(0, -9, 0) };
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, uniforms: { ...SKYU, uT: U.time, uV: vel, uO: { value: new THREE.Vector3() } },
    vertexShader: SKY_GLSL + /* glsl */`attribute vec4 iS; uniform vec3 uV, uO; varying float vA; varying vec2 vQ; varying vec3 vC;
      void main(){ float box = iS.w < .6 ? 34. : 130.; vec3 p = mod(iS.xyz * box + uO, box) - box * .5; float sp = length(uV); vec3 dir = uV / max(sp, .1); float len = min(sp * .016, 7.) * (box > 50. ? 1.7 : 1.); vec3 q = p + dir * len * position.y; float d = max(length(p), .5); vec3 s = normalize(cross(dir, p / d) + 1e-4); q += s * position.x * (box > 50. ? .020 + d * .00042 : .0035 + d * .00040);
        vQ = position.xy; vA = smoothstep(box * .5, box * .32, d) * smoothstep(.8, 4., d) * (box > 50. ? .30 : .42) * uWx[4].y; vC = wsSky(vec3(dir.x, .25, dir.z)) * 1.25 + WS_AMB * .5 + uWx[4].z * vec3(.25, .28, .36); gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + q, 1.); }`,
    fragmentShader: 'varying float vA; varying vec2 vQ; varying vec3 vC; void main(){ float a = vA * max(1. - vQ.x * vQ.x, 0.) * smoothstep(0., .25, vQ.y) * smoothstep(1., .6, vQ.y); gl_FragColor = vec4(vC, a); }' });
  rain = new THREE.Mesh(g, m); rain.frustumCulled = false; rain.renderOrder = 9; rain.visible = false; G.scene.add(rain);
  // Specks of moisture that streak past at speed. Faint, but they tell the eye how fast it is going.
  const ag = new THREE.InstancedBufferGeometry(), A = new Float32Array(170 * 4); for (let i = 0; i < A.length; i++) A[i] = Math.random(); ag.setAttribute('position', g.attributes.position); ag.setIndex(g.index); ag.setAttribute('iS', new THREE.InstancedBufferAttribute(A, 4)); ag.instanceCount = 170;
  air = new THREE.Mesh(ag, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, uniforms: { ...SKYU, uV: vel, uO: m.uniforms.uO, uA: { value: 0 } },
    vertexShader: SKY_GLSL + `attribute vec4 iS; uniform vec3 uV, uO; uniform float uA; varying float vA; varying vec2 vQ; varying vec3 vC; void main(){ const float B = 260.; vec3 p = mod(iS.xyz * B + uO, B) - B * .5; float sp = length(uV); vec3 dir = uV / max(sp, .1); vec3 q = p + dir * sp * .030 * position.y * (.6 + iS.w * .8); float d = max(length(p), .5); q += normalize(cross(dir, p / d) + 1e-4) * position.x * (.012 + d * .00055); vQ = position.xy; float off = length(cross(p, dir)); vA = uA * smoothstep(B * .5, B * .3, d) * smoothstep(9., 26., off) * smoothstep(6., 20., d); vC = wsSky(vec3(-dir.x, .2, -dir.z)) * .9 + WS_SUNC * .05 * WS_HERE; gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + q, 1.); }`,
    fragmentShader: 'varying float vA; varying vec2 vQ; varying vec3 vC; void main(){ gl_FragColor = vec4(vC, vA * max(1. - vQ.x * vQ.x, 0.) * smoothstep(0., .4, vQ.y) * smoothstep(1., .6, vQ.y)); }' })); air.frustumCulled = false; air.renderOrder = 9; air.visible = false; G.scene.add(air);
  const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 } }, vertexShader: 'attribute float aX; varying float x; void main(){ x = aX; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float x; uniform float k; void main(){ float c = 1. - abs(x); gl_FragColor = vec4((vec3(1.6, 1.9, 3.4) * pow(c, 2.) + vec3(16., 18., 26.) * smoothstep(.72, .95, c)) * k, 1.); }' });
  for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.BufferGeometry(), bm.clone()); o.frustumCulled = false; o.visible = false; o.renderOrder = 5; G.scene.add(o); bolts.push({ o, t: 9 }); }
  onWeather(w => { rain.visible = w.rain > 0; boltT = rand(1.5, 4); for (const b of bolts) { b.t = 9; b.o.visible = false; } });
}
/** A forked channel from the cloud base to the ground, built to face the camera. */
function fork(b, x, z, top, ground) {
  const cam = G.camera.position, Q = [], X = [], I = []; const line = (a, e, w, depth) => {
    let pts = [a, e]; for (let k = 0; k < 6; k++) { const o = [pts[0]]; for (let i = 1; i < pts.length; i++) { const p = pts[i - 1], q = pts[i], L = p.distanceTo(q); o.push(p.clone().lerp(q, rand(.4, .6)).add(V.set(rand(-1, 1), rand(-.35, .35), rand(-1, 1)).multiplyScalar(L * .17)), q); } pts = o; }
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], r = pts[Math.max(i - 1, 0)]; D.copy(q).sub(r); P.copy(p).sub(cam); const s = V.crossVectors(D, P).normalize().multiplyScalar(w * (1 - .4 * i / pts.length)), k = Q.length / 3; Q.push(p.x + s.x, p.y + s.y, p.z + s.z, p.x - s.x, p.y - s.y, p.z - s.z); X.push(-1, 1); if (i) I.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    if (depth) for (let i = 0; i < 4; i++) { const p = pts[Math.floor(rand(.12, .8) * pts.length)], L = p.y - ground; line(p, new THREE.Vector3(p.x + rand(-1, 1) * L * .55, p.y - L * rand(.25, .7), p.z + rand(-1, 1) * L * .55), w * .45, 0); }
  };
  const d = Math.hypot(x - cam.x, z - cam.z); line(new THREE.Vector3(x + rand(-500, 500), top, z + rand(-500, 500)), new THREE.Vector3(x, ground, z), 7 + d * .0021, 1); const g = b.o.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3)); g.setAttribute('aX', new THREE.Float32BufferAttribute(X, 1)); g.setIndex(I); b.t = 0; b.o.visible = true;
}
export function lightning(dist) {
  const c = G.camera.position, w = SKY.w, f = G.camera.getWorldDirection(new THREE.Vector3()), a = Math.atan2(f.x, f.z) + rand(-1, 1) * (Math.random() < .7 ? .75 : 3.1), d = dist || rand(1800, 13000), x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d; strike(x, z, rand(.75, 1.25)); if (Math.random() < .62 || dist) fork(bolts.reduce((m, b) => b.t > m.t ? b : m), x, z, w.base + 260, surfaceAt(x, z)); G.audio?.thunder(d);
}
export function updateStorm(dt) {
  const w = SKY.w, c = G.camera.position; for (const b of bolts) if (b.o.visible) { b.t += dt; const k = b.t < .07 ? 1 : b.t < .12 ? .15 : b.t < .2 ? .9 : Math.max(0, .7 - (b.t - .2) * 2.6); b.o.material.uniforms.k.value = k; if (b.t > .5) b.o.visible = false; else if (b.t > .12 && b.t - dt <= .12) strike(b.o.geometry.attributes.position.getX(0), b.o.geometry.attributes.position.getZ(0), .8); }
  if (w.bolt && dt > 0 && (boltT -= dt) < 0) { boltT = rand(1.6, 6.5); lightning(); }
  const pl = G.player, fast = pl?.alive && G.mode === 'play' && !pl.dying ? clamp((pl.speed - 330) / 420, 0, 1) : 0; air.visible = fast > .02; air.material.uniforms.uA.value = fast * (pl?.ctl.boost ? .34 : .20);
  if (rain.visible || air.visible) { if (first || dt <= 0) V.set(0, 0, 0); else V.copy(c).sub(last).divideScalar(dt); if (V.length() > 1500) V.set(0, 0, 0); D.set(3, -10, 1.5).sub(V); vel.value.lerp(D, first ? 1 : .25); const o = rain.material.uniforms.uO.value; if (dt > 0) o.addScaledVector(D.set(3, -10, 1.5), dt).sub(P.copy(c).sub(last)); for (const k of 'xyz') o[k] = ((o[k] % 4420) + 4420) % 4420; first = false; } last.copy(c); G.audio?.weather(w.rain * (c.y < w.top ? 1 : 0), clamp(bumps(c), 0, 1));
  // a jet tearing past just above water or wet ground drags a wall of spray behind it
  const p = G.player; if (p?.alive && G.fx && G.mode === 'play' && p.speed > 130 && (spray -= dt) < 0) { const g = surfaceAt(p.pos.x, p.pos.z), h = p.pos.y - g, wa = waterAt(p.pos.x, p.pos.z); if (h < 42 && (wa || w.wet > .5)) { spray = .035; const k = (1 - h / 42) * (wa ? 1 : .55); for (const s of [-1, 1]) G.fx.smoke(V.copy(p.pos).addScaledVector(p.right || D.set(1, 0, 0), s * rand(2, 7)).addScaledVector(p.vel, -.05).setY(g + 1.5), D.copy(p.vel).multiplyScalar(.12).add(P.set(rand(-6, 6), rand(4, 13) * k, rand(-6, 6))), rand(.9, 1.7), 2.5, rand(11, 19) * (.5 + k * .6), .86, .90, .93, .34 * k, .8); } else spray = .1; }
}
