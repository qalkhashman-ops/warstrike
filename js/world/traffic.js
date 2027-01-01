import * as THREE from 'three';
import { S } from '../core/settings.js';
import { G, U, clamp, rng , still } from '../core/state.js';
import { SKY_GLSL, SKYU, WX } from '../core/sky.js';
import { W } from './data.js';
import { SKY } from './weather.js';
import { surfaceAt, waterAt } from './terrain.js';

/* Life on the ground: cars on every street and country road, and all the lamps of the map.
 * Close cars are small models placed by the processor. At night every car on the map is also a pair of lights, moved by the graphics chip along the same paths, so both always agree. */
const K = 64, NEAR = 1500, MAXN = 1400, paths = [], V = new THREE.Vector3(); let cars, body, lights, lamps, posts, lampCells = new Map(), lastCell = '';
const VEIL = '#define WS_VEIL\n' + SKY_GLSL;
/** Glowing points. A light never gets smaller than a pixel or so; it gets dimmer instead, the way real ones do. */
const pointMat = (attrs, body, extra = {}) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, uniforms: { ...SKYU, uT: U.time, uP: { value: new THREE.Vector4(1000, 2, 1, 1) }, ...extra },
  vertexShader: SKY_GLSL + `uniform float uT; uniform vec4 uP; ${attrs} varying vec3 vC; varying float vD, vS;
    void main(){ vec3 p, col; float size, fade = 1.; { ${body} }
      vec3 off = p - cameraPosition; float d = length(off); vD = d; vec4 q = projectionMatrix * viewMatrix * vec4(p, 1.); gl_Position = q; float s = size * uP.x / max(q.w, 1.), m = clamp(s, uP.y, 64.); gl_PointSize = m; float k = min(1., s / m); vS = m;
      vC = col * mix(.42, 1., k) * mix(1., .30, smoothstep(2500., 26000., d)) * fade * (1. - wsHaze(off, cameraPosition.y)) * uP.w; if (max(vC.r, max(vC.g, vC.b)) < .004) gl_Position = vec4(2., 2., 2., 1.); }`,
  fragmentShader: VEIL + `varying vec3 vC; varying float vD, vS; void main(){ vec2 p = gl_PointCoord * 2. - 1.; float r = dot(p, p); if (r > 1.) discard; float a = vS < 4. ? 1. - r * .5 : exp(-r * 9.) * 1.6 + exp(-r * 2.6) * .22 * (1. - r); gl_FragColor = vec4(vC * a * (1. - wsVeil(vD)), 1.); }`,
});
export function buildTraffic(q) {
  const d = new DataView(W.paths), n = d.getUint32(0, true), T = new Float32Array(n * K * 4), r = rng(41); let o = 4;
  for (let i = 0; i < n; i++) {
    const g = d.getUint8(o), w = d.getUint8(o + 1), len = d.getFloat32(o + 4, true); o += 8; const p = { w, len, x: new Float32Array(K), y: new Float32Array(K), z: new Float32Array(K), i }, s = W.sites[g];
    for (let k = 0; k < K; k++, o += 8) { p.x[k] = d.getFloat32(o, true); p.z[k] = d.getFloat32(o + 4, true); p.y[k] = waterAt(p.x[k], p.z[k]) ? (s ? s.h + 1.4 : -1) : surfaceAt(p.x[k], p.z[k]); }
    for (let pass = 0; pass < 2; pass++) for (let k = 0; k < K; k++) if (p.y[k] < 0) p.y[k] = Math.max(p.y[Math.max(0, k - 1)], p.y[Math.min(K - 1, k + 1)], 1); // bridges
    const c = new THREE.Vector3(p.x[K >> 1], p.y[K >> 1], p.z[K >> 1]); let R = 0; for (let k = 0; k < K; k++) { R = Math.max(R, Math.hypot(p.x[k] - c.x, p.z[k] - c.z)); T.set([p.x[k], p.y[k], p.z[k], len], (i * K + k) * 4); } p.c = c; p.r = R; p.cars = []; paths.push(p);
    const lanes = w > 40 ? [2.3, 5.9, 9.6, 13.3, 17] : w > 20 ? [2, 5.6] : w > 10 ? [2] : [2.1], gap = w > 40 ? 62 : w > 20 ? 78 : w > 10 && !s ? 260 : 150; // metres between cars in a lane
    for (const l of lanes) for (const dir of [1, -1]) { const v = (w > 40 ? 15 + l * .35 : w > 20 ? 13 : !s ? 24 : 8) * dir, m = Math.floor(len / gap); for (let k = 0; k < m; k++) p.cars.push({ s: (k + r() * .8) / m * len, l: l * dir, v: v * (.92 + .16 * r()), t: r() < .13 ? 1 : 0, c: r() * 9 | 0 }); }
  }
  const tex = new THREE.DataTexture(T, K, n, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true; const all = paths.flatMap(p => p.cars.map(c => [p.i, c])), A = new Float32Array(all.length * 2 * 4), B = new Float32Array(all.length * 2 * 2); cars = all.length;
  all.forEach(([i, c], k) => { for (let e = 0; e < 2; e++) { A.set([i, c.s, c.l, c.v], (k * 2 + e) * 4); B.set([e, c.t], (k * 2 + e) * 2); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(all.length * 6), 3)); g.setAttribute('aA', new THREE.BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.BufferAttribute(B, 2));
  lights = new THREE.Points(g, pointMat('attribute vec4 aA; attribute vec2 aB; uniform highp sampler2D tP;', `
      int row = int(aA.x + .5); vec4 a0 = texelFetch(tP, ivec2(0, row), 0); float len = a0.w, s = mod(aA.y + aA.w * uT, len), u = s / len * ${K - 1}.; int k = int(floor(u)); vec3 a = texelFetch(tP, ivec2(k, row), 0).xyz, b = texelFetch(tP, ivec2(min(k + 1, ${K - 1}), row), 0).xyz; p = mix(a, b, fract(u)); vec2 t = normalize(b.xz - a.xz + 1e-4), n = vec2(-t.y, t.x);
      float dir = sign(aA.w), front = aB.x < .5 ? 1. : -1.; p.xz += n * aA.z + t * dir * front * 2.4; p.y += .75; vec2 view = normalize(cameraPosition.xz - p.xz); float face = dot(view, t * dir) * front; fade = smoothstep(-.12, .45, face) * smoothstep(0., 60., min(s, len - s)); size = front > 0. ? 1.7 : 1.25; col = front > 0. ? vec3(5.2, 4.9, 4.2) : vec3(3.4, .16, .06);`, { tP: { value: tex } }));
  lights.frustumCulled = false; lights.renderOrder = 7; G.scene.add(still(lights));
  // the car itself: a body and a cabin
  const P = [], N = [], C = [], I = [], box = (x0, y0, z0, x1, y1, z1, tw, tl, c) => { const q8 = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0 + tw, y1, z0 + tl], [x1 - tw, y1, z0 + tl], [x1 - tw, y1, z1 - tl], [x0 + tw, y1, z1 - tl]]; for (const [f, nn] of [[[4, 7, 6, 5], [0, 1, 0]], [[0, 4, 5, 1], [0, .3, -1]], [[2, 6, 7, 3], [0, .3, 1]], [[1, 5, 6, 2], [1, .2, 0]], [[3, 7, 4, 0], [-1, .2, 0]]]) { const k = P.length / 3; for (const e of f) { P.push(...q8[e]); N.push(...nn); C.push(c); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); } };
  box(-.92, .28, -2.25, .92, .86, 2.25, .04, .06, 0); box(-.82, .86, -1.0, .82, 1.42, 1.75, .16, .55, 1); const bg = new THREE.InstancedBufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); bg.setAttribute('aC', new THREE.Float32BufferAttribute(C, 1)); bg.setIndex(I);
  body = { a: new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 4), 4), b: new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 2), 2) }; body.a.setUsage(THREE.DynamicDrawUsage); body.b.setUsage(THREE.DynamicDrawUsage); bg.setAttribute('iA', body.a); bg.setAttribute('iB', body.b);
  body.m = new THREE.Mesh(bg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...SKYU }, vertexShader: `attribute float aC; attribute vec4 iA; attribute vec2 iB; varying vec3 vN, vW, vK; varying float vC, vZ; void main(){ vec3 p = position; float tr = step(9.5, iB.x); p *= mix(vec3(1.), vec3(1.32, aC > .5 ? 2.3 : 1.35, 2.3), tr); if (tr > .5 && aC > .5) p.z += 1.5; float c = cos(iA.w), s = sin(iA.w); vW = iA.xyz + vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c); vN = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c); vC = aC; vZ = position.z * step(abs(normal.y), .5) * step(.5, abs(normal.z)); float k = mod(iB.x, 10.); vK = tr > .5 ? (k < 5. ? vec3(.42, .43, .42) : vec3(.10, .16, .30)) : k < 1. ? vec3(.48) : k < 2. ? vec3(.02) : k < 3. ? vec3(.30, .31, .33) : k < 4. ? vec3(.10, .11, .13) : k < 5. ? vec3(.33, .03, .02) : k < 6. ? vec3(.03, .08, .22) : k < 7. ? vec3(.44, .42, .36) : k < 8. ? vec3(.05, .10, .07) : vec3(.55, .34, .03); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: SKY_GLSL + `varying vec3 vN, vW, vK; varying float vC, vZ; void main(){ vec3 n = normalize(vN), off = vW - cameraPosition, v = normalize(off); bool glass = vC > .5 && n.y < .75; vec3 alb = glass ? vec3(.012, .015, .018) : vK; float f = .05 + .95 * pow(1. - max(dot(-v, n), 0.), 5.); vec3 r = reflect(v, n), c = wsLight(alb, n, wsCloud(vW) * .85, .8) + wsSky(vec3(r.x, abs(r.y), r.z)) * f * .8 + WS_SUNC * pow(max(dot(r, WS_SUN), 0.), 90.) * .35 * wsCloud(vW); c += alb * vec3(1.3, .8, .4) * WS_NIGHT * .5; if (abs(vZ) > 2.) c += (vZ < 0. ? vec3(2.4, 2.2, 1.8) : vec3(1.6, .05, .02)) * WS_NIGHT * step(.4, abs(fract(vW.y * 1.7) - .5) + .3); gl_FragColor = vec4(wsApplyHaze(c, off, cameraPosition.y), 1.); }` }));
  body.m.frustumCulled = false; G.scene.add(still(body.m));
  // lamps
  const L = new DataView(W.lamps), m = L.getUint32(0, true), LP = new Float32Array(m * 3), LK = new Float32Array(m);
  for (let i = 0, a = 4; i < m; i++, a += 8) { const s = W.sites[L.getUint8(a)], k = L.getUint8(a + 1), x = s.x + L.getInt16(a + 2, true) / 10, z = s.z + L.getInt16(a + 4, true) / 10, h = L.getUint16(a + 6, true) / 10, y = Math.max(surfaceAt(x, z), waterAt(x, z) ? s.h : 0); LP.set([x, y + h, z], i * 3); LK[i] = k; if (k < 2 || k === 5) { const c = Math.floor(x / 256) * 4096 + Math.floor(z / 256); let l = lampCells.get(c); if (!l) lampCells.set(c, l = []); l.push(x, y, z, h); } }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(LP, 3)); lg.setAttribute('aK', new THREE.BufferAttribute(LK, 1));
  lamps = new THREE.Points(lg, pointMat('attribute float aK;', `p = position; float k = floor(aK + .5), h = fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5); size = k < 2. ? 2.3 : k < 3. ? 1.1 : k < 4. ? 3.4 : k < 5. ? 1.5 : k < 6. ? 5.5 : 1.3;
      col = k < 1. ? vec3(4.2, 2.35, .95) : k < 2. ? vec3(3.4, 3.3, 3.2) : k < 3. ? vec3(4., 3.6, 2.9) : k < 4. ? vec3(7., .22, .10) * step(.55, fract(uT * .55 + h)) : k < 5. ? vec3(.4, 5., 1.2) : k < 6. ? vec3(5.4, 5.4, 5.8) : k < 7. ? vec3(5., .3, .15) : vec3(.25, .7, 5.); if (k < 2. || k > 4.5 && k < 5.5) fade = uP.z; else if (k < 3.5 && k > 2.5) fade = max(uP.z, .55); else fade = max(uP.z, .35);`));
  lamps.frustumCulled = false; lamps.renderOrder = 7; G.scene.add(still(lamps));
  const pg = new THREE.InstancedBufferGeometry(), pole = new THREE.CylinderGeometry(.09, .15, 1, 5, 1, true); pole.translate(0, .5, 0); pg.setAttribute('position', pole.attributes.position); pg.setAttribute('normal', pole.attributes.normal); pg.setIndex(pole.index); posts = { a: new THREE.InstancedBufferAttribute(new Float32Array(1600 * 4), 4) }; posts.a.setUsage(THREE.DynamicDrawUsage); pg.setAttribute('iA', posts.a);
  posts.m = new THREE.Mesh(pg, new THREE.ShaderMaterial({ uniforms: { ...SKYU }, vertexShader: 'attribute vec4 iA; varying vec3 vN, vW; void main(){ vW = iA.xyz + position * vec3(1., iA.w, 1.); vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }', fragmentShader: SKY_GLSL + 'varying vec3 vN, vW; void main(){ vec3 off = vW - cameraPosition; vec3 c = wsLight(vec3(.12, .13, .13), normalize(vN), wsCloud(vW), .8); gl_FragColor = vec4(wsApplyHaze(c, off, cameraPosition.y), 1.); }' })); posts.m.frustumCulled = false; G.scene.add(still(posts.m));
}
const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sp = new THREE.Sphere();
export function updateTraffic(h) {
  if (!cars) return; const c = G.camera, p = c.position, t = U.time.value, night = SKY.t.night, dusk = SKY.tod === 'gold' ? .75 : 0, dark = Math.max(night, dusk, SKY.w.ov > .9 ? .6 : 0, SKY.id === 'fog' ? .5 : 0), px = h / (2 * Math.tan(c.fov * .00873)); fr.setFromProjectionMatrix(pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
  for (const m of [lights, lamps]) m.material.uniforms.uP.value.set(px, clamp(h / 640, 1.15, 2.6), dark, night ? 1 : .55); lights.visible = dark > .1 && S.traffic; lights.material.uniforms.uP.value.w = dark;
  let n = 0; const A = body.a.array, B = body.b.array, low = p.y - Math.max(0, surfaceAt(p.x, p.z)) < NEAR;
  if (low && S.traffic) for (const a of paths) {
    if (p.distanceTo(a.c) - a.r > NEAR) continue; sp.center.copy(a.c); sp.radius = a.r + 10; if (!fr.intersectsSphere(sp)) continue;
    for (const e of a.cars) { let s = (e.s + e.v * t) % a.len; if (s < 0) s += a.len; const u = s / a.len * (K - 1), k = u | 0, f = u - k, k1 = Math.min(k + 1, K - 1), x = a.x[k] + (a.x[k1] - a.x[k]) * f, z = a.z[k] + (a.z[k1] - a.z[k]) * f; const dx = x - p.x, dz = z - p.z; if (dx * dx + dz * dz > NEAR * NEAR || n >= MAXN) continue; let tx = a.x[k1] - a.x[k], tz = a.z[k1] - a.z[k]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; const X = x - tz * e.l, Z = z + tx * e.l, y = a.y[k] + (a.y[k1] - a.y[k]) * f; V.set(X, y, Z); if (!fr.containsPoint(V)) continue; const dir = Math.sign(e.v); A[n * 4] = X; A[n * 4 + 1] = y + .05; A[n * 4 + 2] = Z; A[n * 4 + 3] = Math.atan2(tx * dir, -tz * dir); B[n * 2] = e.c + e.t * 10; n++; }
  }
  body.m.visible = n > 0; body.m.geometry.instanceCount = n; if (n) { body.a.clearUpdateRanges(); body.a.addUpdateRange(0, n * 4); body.a.needsUpdate = true; body.b.clearUpdateRanges(); body.b.addUpdateRange(0, n * 2); body.b.needsUpdate = true; }
  const ck = `${Math.floor(p.x / 256)},${Math.floor(p.z / 256)}`; if (ck !== lastCell) { lastCell = ck; const [cx, cz] = ck.split(',').map(Number); let k = 0; for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const l = lampCells.get((cx + i) * 4096 + cz + j); if (l) for (let e = 0; e < l.length && k < 1600; e += 4, k++) posts.a.array.set([l[e], l[e + 1], l[e + 2], l[e + 3]], k * 4); } posts.m.geometry.instanceCount = k; posts.a.needsUpdate = true; } posts.m.visible = low && posts.m.geometry.instanceCount > 0;
}
