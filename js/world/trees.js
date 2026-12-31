import * as THREE from 'three';
import { G } from '../core/state.js';
import { SKY_GLSL, SKYU } from '../core/sky.js';
import { W, N, CELL, SIZE, HALF } from './data.js';
import { heightAt } from './terrain.js';

/* Woods. The game never stores a forest: each patch of land around the camera holds 196 possible trees, and the graphics chip keeps the ones
 * that stand where the land cover map says "wood". Trees in towns, along streets and around bases come from a list instead.
 * Every tree is a picture taken from one of three heights, with its own surface directions, so sun, shade and lightning fall on it correctly. */
const K = 14, C0 = 192, MAX = 520, PER = 2 * (N - 1); let mesh, inst, reach, mat; const lists = [], fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere();
function material(listed, q) {
  return new THREE.ShaderMaterial({
    defines: listed ? { LISTED: 1 } : {}, side: THREE.DoubleSide, alphaToCoverage: q.samples > 0,
    uniforms: { ...SKYU, tH: { value: W.tex.height }, tInf: { value: W.tex.info }, tShore: { value: W.tex.shore }, tT: { value: W.tex.trees }, uR: { value: new THREE.Vector2(reach[0], reach[1]) } },
    vertexShader: '#define WS_VALLEY\n' + SKY_GLSL + /* glsl */`precision highp sampler2D; uniform sampler2D tH, tInf, tShore; uniform vec2 uR; varying vec2 vU; varying vec3 vT, vS, vA, vR, vUp, vF; varying float vSun;
      #ifdef LISTED
      attribute vec4 iP; attribute float iK;
      #else
      attribute vec3 aJ; attribute vec3 iN;
      int mr(int i){ int p = ${PER}; i = ((i % p) + p) % p; return i < ${N} ? i : p - i; }
      float hAt(ivec2 i){ return texelFetch(tH, ivec2(mr(i.x), mr(i.y)), 0).r; }
      #endif
      float hs(vec2 p){ p = fract(p * vec2(.1031, .1137) + .11); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y * 7.3); }
      void main(){
        float size, con, rnd, wide = 1.; vec3 p; vec2 uv; gl_Position = vec4(2., 2., 2., 1.); vU = vec2(0.); vT = vS = vA = vR = vUp = vF = vec3(0.); vSun = 0.;
        #ifdef LISTED
        p = iP.xyz; size = iP.w; con = 1. - step(.5, iK); rnd = hs(p.xz); float d0 = distance(p, cameraPosition); size *= smoothstep(uR.y * .62, uR.y * .5, d0); if (size < .5) return; uv = (p.xz / ${SIZE.toFixed(1)} + .5) * ${((N - 1) / N).toFixed(8)} + ${(.5 / N).toFixed(8)};
        #else
        vec2 w = iN.xy + aJ.xy * iN.z; if (w.x < ${(-HALF).toFixed(1)}) return; uv = (w / ${SIZE.toFixed(1)} + .5) * ${((N - 1) / N).toFixed(8)} + ${(.5 / N).toFixed(8)}; vec4 m = textureLod(tShore, uv, 0.); rnd = aJ.z; float r2 = hs(w * .37); if (m.b < .28 + r2 * .5 || m.g < .53) return;
        vec2 f = (w + ${HALF.toFixed(1)}) / ${CELL.toFixed(6)}, o = fract(f); ivec2 i = ivec2(floor(f)); float a = hAt(i), b = hAt(i + ivec2(1, 0)), c = hAt(i + ivec2(0, 1)), d = hAt(i + 1); p = vec3(w.x, (o.x + o.y < 1. ? a + (b - a) * o.x + (c - a) * o.y : d + (c - d) * (1. - o.x) + (b - d) * (1. - o.y)) - .6, w.y);
        con = step(hs(w * .71 + 3.), m.a * 1.15 - .08); size = mix(10. + 9. * rnd, 13. + 13. * rnd, con) * mix(1., .55, smoothstep(1000., 1700., p.y)); float lod = iN.z / ${C0.toFixed(1)}; size *= 1. + (lod - 1.) * .12; wide = 1. + (lod - 1.) * mix(.5, .8, con);
        float d0 = distance(p, cameraPosition), far = lod < 1.5 ? uR.x : uR.y; size *= smoothstep(far * 1.02, far * .86, d0) * (lod < 1.5 ? 1. : smoothstep(uR.x * .74, uR.x * .92, d0)); if (size < .5) return;
        #endif
        vec3 e = p + vec3(0., size * .5, 0.) - cameraPosition; float d_ = length(e); vec3 F = e / d_, R = normalize(cross(F, vec3(0., 1., 0.)) + 1e-5), U_ = cross(R, F); if (d_ < size * .8) return; float el = -F.y, row = el < .39 ? 0. : el < .82 ? 1. : 2., col = floor(rnd * 3.99) + con * 4., flip = fract(rnd * 17.) < .5 ? -1. : 1.;
        vec2 q = position.xy; vec3 v = e + (R * q.x * wide + U_ * q.y) * size * .5; vU = (vec2(col, row) + clamp(vec2(q.x * flip, -q.y) * .5 + .5, .012, .988)) * vec2(.125, .33333); gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + v, 1.);
        vR = R * flip; vUp = U_; vF = F; vec4 inf = texture2D(tInf, uv); vSun = smoothstep(.03, .97, inf.b) * wsCloud(p); float t = fract(rnd * 31.); vA = mix(mix(vec3(.040, .066, .019), vec3(.078, .096, .026), t * t), mix(vec3(.019, .038, .017), vec3(.034, .054, .023), t), con) * (1. - WS_WET * .22) * mix(.72, 1., inf.a) * (.80 + .22 * sin(p.x * .0061 + sin(p.z * .0043) * 2.) + .22 * sin(p.z * .0083 + p.x * .0027)) * (.82 + .36 * fract(rnd * 53.));
        if (uWx[4].z > .01) { vec2 g = (p.xz - uWx[5].xy) * uWx[5].z; vSun += uWx[4].z * exp(-dot(g, g)) * .12; }
        vT = exp(-wsTau(v, cameraPosition.y) * uWx[7].rgb - wsMist(v, cameraPosition.y)); vec3 g = normalize(v); g.y = max(g.y, 0.); vS = (wsSky(g) + uWx[4].z * vec3(.05, .06, .08)) * (1. - vT);
      }`,
    fragmentShader: SKY_GLSL + /* glsl */`uniform sampler2D tT; varying vec2 vU; varying vec3 vT, vS, vA, vR, vUp, vF; varying float vSun;
      void main(){ vec4 t = texture2D(tT, vU); float a = (t.a - .42) / max(fwidth(t.a), .06) + .5; if (a < .5) discard; vec2 q = t.rg * 2. - 1.; vec3 n = normalize(vR * q.x + vUp * q.y - vF * sqrt(max(1. - dot(q, q), .04))); float ao = .50 + t.b * .95, sun = vSun * smoothstep(.12, .7, t.b);
        vec3 c = wsLight(vA, n, sun, ao) * 1.15 + vA * WS_AMB * ao * (1. - vSun) * 1.5 /* sky light keeps a shaded wood green, not black */ + vA * WS_SUNC * sun * .30 * pow(max(dot(vF, WS_SUN), 0.), 3.) * t.b * vec3(1.3, 1.15, .5); gl_FragColor = vec4(c * vT + vS, clamp(a, 0., 1.)); }`,
  });
}
export function buildTrees(q) {
  reach = q.trees; const g = new THREE.InstancedBufferGeometry(), P = [], J = [], I = []; let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const x = (i + .08 + r() * .84) / K, z = (j + .08 + r() * .84) / K, h = r(), k = P.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(a, b, 0); J.push(x, z, h); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aJ', new THREE.Float32BufferAttribute(J, 3)); g.setIndex(I); inst = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iN', inst);
  mesh = new THREE.Mesh(g, material(false, q)); mesh.frustumCulled = false; mesh.renderOrder = .45; G.scene.add(mesh);
  // listed trees, in squares small enough to skip when they are out of sight
  const d = new DataView(W.trees), n = d.getUint32(0, true), cells = new Map(), quad = new THREE.PlaneGeometry(2, 2); mat = material(true, q);
  for (let i = 0, o = 4; i < n; i++, o += 6) { const w = W.groups[d.getUint8(o)], k = d.getUint8(o + 1), x = w.x + d.getInt16(o + 2, true) / 10, z = w.z + d.getInt16(o + 4, true) / 10, c = Math.floor(x / 1400) * 4096 + Math.floor(z / 1400); let l = cells.get(c); if (!l) cells.set(c, l = []); l.push(x, heightAt(x, z) - .4, z, (k & ~1) / 10, k & 1); }
  for (const l of cells.values()) {
    const m = l.length / 5, A = new Float32Array(m * 4), B = new Float32Array(m), ge = new THREE.InstancedBufferGeometry(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < m; i++) { const [x, y, z, h, k] = l.slice(i * 5, i * 5 + 5); A.set([x, y, z, h], i * 4); B[i] = k; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    ge.setAttribute('position', quad.attributes.position); ge.setIndex(quad.index); ge.setAttribute('iP', new THREE.InstancedBufferAttribute(A, 4)); ge.setAttribute('iK', new THREE.InstancedBufferAttribute(B, 1)); ge.instanceCount = m;
    const o = new THREE.Mesh(ge, mat); o.frustumCulled = false; o.renderOrder = .45; G.scene.add(o); lists.push({ o, c: new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2 + 8, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 20) });
  }
}
export function updateTrees() {
  const c = G.camera, p = c.position; fr.setFromProjectionMatrix(pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); let n = 0; const A = inst.array, C1 = C0 * 2, R1 = reach[1], i0 = Math.floor((p.x - R1) / C1), i1 = Math.floor((p.x + R1) / C1), j0 = Math.floor((p.z - R1) / C1), j1 = Math.floor((p.z + R1) / C1);
  const put = (x, z, s) => { if (n >= MAX) return; const mx = x + s / 2, mz = z + s / 2, y = heightAt(mx, mz); if (y < .1 && W.H && heightAt(x, z) <= 0 && heightAt(x + s, z + s) <= 0 && heightAt(x + s, z) <= 0 && heightAt(x, z + s) <= 0) return; sph.center.set(mx, y, mz); sph.radius = s * .95 + 30; if (!fr.intersectsSphere(sph)) return; A[n * 3] = x; A[n * 3 + 1] = z; A[n * 3 + 2] = s; n++; };
  if (p.y < 9000) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = i * C1, z = j * C1; if (x + C1 < -HALF) continue; const y = Math.max(0, heightAt(x + C0, z + C0)), dy = Math.max(0, Math.abs(p.y - y) - 220), dx = Math.max(Math.abs(p.x - x - C0) - C0, 0), dz = Math.max(Math.abs(p.z - z - C0) - C0, 0), d = Math.hypot(dx, dy, dz); if (d > R1) continue; if (d < reach[0]) { put(x, z, C0); put(x + C0, z, C0); put(x, z + C0, C0); put(x + C0, z + C0, C0); } if (Math.hypot(dx + C1, dz + C1, dy + 100) > reach[0] * .74) put(x, z, C1); }
  mesh.geometry.instanceCount = n; mesh.visible = n > 0; inst.clearUpdateRanges(); inst.addUpdateRange(0, n * 3); inst.needsUpdate = true; G.treeCells = n;
  for (const l of lists) l.o.visible = p.distanceTo(l.c.center) - l.c.radius < R1 * .6 && fr.intersectsSphere(l.c);
}
