import * as THREE from 'three';
import { G, still } from '../core/state.js';
import { S } from '../core/settings.js';
import { SKY_GLSL, SKYU, WX } from '../core/sky.js';
import { W, N, CELL, SIZE, HALF } from './data.js';
import { heightAt } from './terrain.js';

/* Woods. The game never stores a forest: each patch of land around the camera holds 196 possible trees, and the graphics chip keeps the ones
 * that stand where the land cover map says "wood". Trees in towns, along streets and around bases come from a list instead.
 * Every tree is a picture of a grown tree with some twenty thousand leaves, taken from three heights and two sides, with its own surface directions, so sun, shade and lightning fall on it correctly.
 * Near ones also lay their shadow on the ground. */
const K = 14, C0 = 192, MAX = 520, PER = 2 * (N - 1); let mesh, shadeM, inst, reach, full, mat; const lists = [], fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere();
function material(listed, q, shade = false) {
  return new THREE.ShaderMaterial({
    defines: { ...(listed ? { LISTED: 1 } : {}), ...(shade ? { SHADE: 1 } : {}) }, side: THREE.DoubleSide, alphaToCoverage: !shade && q.samples > 0, ...(shade ? { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 } : {}),
    uniforms: { ...SKYU, tH: { value: W.tex.height }, tInf: { value: W.tex.info }, tShore: { value: W.tex.shore }, tT: { value: W.tex.trees }, tT2: { value: W.tex.trees2 }, uR: { value: new THREE.Vector2(reach[0], reach[1]) } },
    vertexShader: '#define WS_VALLEY\n' + SKY_GLSL + /* glsl */`precision highp sampler2D; uniform sampler2D tH, tInf, tShore; uniform vec2 uR; varying vec2 vU; varying vec3 vT, vS, vA, vR, vUp, vF; varying float vSun;
      #ifdef LISTED
      attribute vec4 iP; attribute float iK;
      #else
      attribute vec3 aJ; attribute vec3 iN;
      #endif
      int mr(int i){ int p = ${PER}; i = ((i % p) + p) % p; return i < ${N} ? i : p - i; }
      float hAt(ivec2 i){ return texelFetch(tH, ivec2(mr(i.x), mr(i.y)), 0).r; }
      float gAt(vec2 w){ vec2 f = (w + ${HALF.toFixed(1)}) / ${CELL.toFixed(6)}, o = fract(f); ivec2 i = ivec2(floor(f)); float a = hAt(i), b = hAt(i + ivec2(1, 0)), c = hAt(i + ivec2(0, 1)), d = hAt(i + 1); return o.x + o.y < 1. ? a + (b - a) * o.x + (c - a) * o.y : d + (c - d) * (1. - o.x) + (b - d) * (1. - o.y); }
      float hs(vec2 p){ p = fract(p * vec2(.1031, .1137) + .11); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y * 7.3); }
      void main(){
        float size, con, rnd, wide = 1.; vec3 p; vec2 uv; gl_Position = vec4(2., 2., 2., 1.); vU = vec2(0.); vT = vS = vA = vR = vUp = vF = vec3(0.); vSun = 0.;
        #ifdef LISTED
        p = iP.xyz; size = iP.w; con = 1. - step(.5, iK); rnd = hs(p.xz); float d0 = distance(p, cameraPosition); size *= smoothstep(uR.y * .62, uR.y * .5, d0); if (size < .5) return; uv = (p.xz / ${SIZE.toFixed(1)} + .5) * ${((N - 1) / N).toFixed(8)} + ${(.5 / N).toFixed(8)};
        #else
        vec2 w = iN.xy + aJ.xy * iN.z; if (w.x < ${(-HALF).toFixed(1)}) return; uv = (w / ${SIZE.toFixed(1)} + .5) * ${((N - 1) / N).toFixed(8)} + ${(.5 / N).toFixed(8)}; vec4 m = textureLod(tShore, uv, 0.); rnd = aJ.z; float r2 = hs(w * .37); if (m.b < .28 + r2 * .5 || m.g < .53) return;
        #ifdef SHADE
        if (m.b > .80 || iN.z > 300.) return;
        #endif
        vec2 f = (w + ${HALF.toFixed(1)}) / ${CELL.toFixed(6)}, o = fract(f); ivec2 i = ivec2(floor(f)); float a = hAt(i), b = hAt(i + ivec2(1, 0)), c = hAt(i + ivec2(0, 1)), d = hAt(i + 1); p = vec3(w.x, (o.x + o.y < 1. ? a + (b - a) * o.x + (c - a) * o.y : d + (c - d) * (1. - o.x) + (b - d) * (1. - o.y)) - .6, w.y);
        con = step(hs(w * .71 + 3.), m.a * 1.15 - .08); size = mix(10. + 9. * rnd, 13. + 13. * rnd, con) * mix(1., .55, smoothstep(1000., 1700., p.y)); float lod = iN.z / ${C0.toFixed(1)}; size *= 1. + (lod - 1.) * .12; wide = 1. + (lod - 1.) * mix(.5, .8, con);
        float d0 = distance(p, cameraPosition), far = lod < 1.5 ? uR.x : uR.y; size *= smoothstep(far * 1.02, far * .86, d0) * (lod < 1.5 ? 1. : smoothstep(uR.x * .74, uR.x * .92, d0)); if (size < .5) return;
        #endif
        #ifdef SHADE
        { float ds = distance(p, cameraPosition), fd = smoothstep(1500., 900., ds); if (fd <= 0.) return; vec2 S = -WS_SUN.xz / WS_SUN.y, sd = normalize(S), ac = vec2(-sd.y, sd.x), qq = position.xy; float fr = qq.y * .5 + .5; vec2 g_ = p.xz + S * size * fr + ac * qq.x * size * .5; vec3 v = vec3(g_.x, max(gAt(g_), 0.) + .30, g_.y) - cameraPosition; float flip = fract(rnd * 17.) < .5 ? -1. : 1.; vU = (vec2(floor(rnd * 3.99) + con * 4., 0.) + clamp(vec2(qq.x * flip, -qq.y) * .5 + .5, .012, .988)) * vec2(.125, .1666667); gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + v, 1.); vec4 inf = texture2D(tInf, uv); vSun = smoothstep(.03, .97, inf.b) * wsCloud(p) * fd * exp(-wsTau(v, cameraPosition.y) - wsMist(v, cameraPosition.y)) * smoothstep(0., .25, uWx[4].w); if (vSun < .02) gl_Position = vec4(2., 2., 2., 1.); return; }
        #endif
        vec3 e = p + vec3(0., size * .5, 0.) - cameraPosition; float d_ = length(e); vec3 F = e / d_, R = normalize(cross(F, vec3(0., 1., 0.)) + 1e-5), U_ = cross(R, F); if (d_ < size * .8) return; float el = -F.y, row = (el < .39 ? 0. : el < .82 ? 1. : 2.) + (fract(rnd * 29.) < .5 ? 3. : 0.), col = floor(rnd * 3.99) + con * 4., flip = fract(rnd * 17.) < .5 ? -1. : 1.;
        vec2 q = position.xy; vec3 v = e + (R * q.x * wide + U_ * q.y) * size * .5; vU = (vec2(col, row) + clamp(vec2(q.x * flip, -q.y) * .5 + .5, .012, .988)) * vec2(.125, .1666667); gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + v, 1.);
        vR = R * flip; vUp = U_; vF = F; vec4 inf = texture2D(tInf, uv); vSun = smoothstep(.03, .97, inf.b) * wsCloud(p); float t = fract(rnd * 31.); vA = mix(mix(vec3(.042, .057, .020), vec3(.072, .081, .027), t * t), mix(vec3(.025, .035, .017), vec3(.038, .049, .023), t), con) * (1. - WS_WET * .22) * mix(.72, 1., inf.a) * (.80 + .22 * sin(p.x * .0061 + sin(p.z * .0043) * 2.) + .22 * sin(p.z * .0083 + p.x * .0027)) * (.82 + .36 * fract(rnd * 53.)) * .74; { vec2 g_ = (inf.rg * 2. - 1.) * (1. - 2. * mod(floor(uv), 2.)); vSun *= clamp(.42 + .58 * dot(vec3(g_.x, sqrt(max(1. - dot(g_, g_), .02)), g_.y), WS_SUN) / WS_SUN.y, .12, 1.12); } // a wood on a slope turned away from the sun is darker as a whole
        if (uWx[4].z > .01) { vec2 g = (p.xz - uWx[5].xy) * uWx[5].z; vSun += uWx[4].z * exp(-dot(g, g)) * .12; }
        vT = exp(-wsTau(v, cameraPosition.y) * uWx[7].rgb - wsMist(v, cameraPosition.y)); vec3 g = normalize(v); g.y = max(g.y, 0.); vS = (wsSky(g) + uWx[4].z * vec3(.05, .06, .08)) * (1. - vT);
      }`,
    fragmentShader: SKY_GLSL + /* glsl */`uniform sampler2D tT, tT2; varying vec2 vU; varying vec3 vT, vS, vA, vR, vUp, vF; varying float vSun;
      void main(){ vec4 t = texture2D(tT, vU);
        #ifdef SHADE
        gl_FragColor = vec4(0., 0., 0., smoothstep(.15, .7, t.a) * .62 * vSun); return;
        #endif
        vec3 vA_ = vA * texture2D(tT2, vU).rgb * 3.; vA_ = vec3(clamp(vA_.r, vA_.g * .66, vA_.g * 1.2), vA_.g, min(vA_.b, vA_.g * .36)); /* leaves hold very little blue */ float a = (t.a - .42) / max(fwidth(t.a), .06) + .5; if (a < .5) discard; vec2 q = t.rg * 2. - 1.; vec3 n = normalize(vR * q.x + vUp * q.y - vF * sqrt(max(1. - dot(q, q), .04))); float ao = .30 + t.b * 1.05, sun = vSun * smoothstep(.06, .55, t.b);
        vec3 c = wsLight(vA_, n, sun, ao) * 1.5 + vA_ * WS_AMB * ao * (1. - vSun) * 1.5 /* sky light keeps a shaded wood green, not black */ + vA_ * WS_SUNC * sun * .30 * pow(max(dot(vF, WS_SUN), 0.), 3.) * t.b * vec3(1.3, 1.15, .5); gl_FragColor = vec4(c * vT + vS, clamp(a, 0., 1.)); }`,
  });
}
export function buildTrees(q) {
  full = q.trees; reach = [...full]; const g = new THREE.InstancedBufferGeometry(), P = [], J = [], I = []; let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const x = (i + .08 + r() * .84) / K, z = (j + .08 + r() * .84) / K, h = r(), k = P.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(a, b, 0); J.push(x, z, h); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aJ', new THREE.Float32BufferAttribute(J, 3)); g.setIndex(I); inst = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iN', inst);
  mesh = new THREE.Mesh(g, material(false, q)); mesh.frustumCulled = false; mesh.renderOrder = .45; G.scene.add(still(mesh)); shadeM = new THREE.Mesh(g, material(false, q, true)); shadeM.frustumCulled = false; shadeM.renderOrder = 1; G.scene.add(still(shadeM)); { const g2 = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'aJ', 'iN']) g2.setAttribute(k, g.attributes[k]); g2.setIndex(g.index); shadeM.geometry = g2; } const sMat = material(true, q, true), wild = new Map(), nS = W.sites.length;
  // listed trees, in squares small enough to skip when they are out of sight
  const d = new DataView(W.trees), n = d.getUint32(0, true), cells = new Map(), quad = new THREE.PlaneGeometry(2, 2); mat = material(true, q);
  for (let i = 0, o = 4; i < n; i++, o += 6) { const w = W.groups[d.getUint8(o)], k = d.getUint8(o + 1), x = w.x + d.getInt16(o + 2, true) / 10, z = w.z + d.getInt16(o + 4, true) / 10, c = Math.floor(x / 1400) * 4096 + Math.floor(z / 1400); let l = cells.get(c); if (!l) cells.set(c, l = []); l.push(x, heightAt(x, z) - .4, z, (k & ~1) / 10, k & 1); if (d.getUint8(o) >= nS) { let s_ = wild.get(c); if (!s_) wild.set(c, s_ = []); s_.push(x, heightAt(x, z) - .4, z, (k & ~1) / 10, k & 1); } } // towns have their shadows painted on the ground already
  for (const [src, M_, ord, sh] of [[cells, mat, .45, false], [wild, sMat, 1, true]]) for (const l of src.values()) {
    const m = l.length / 5, A = new Float32Array(m * 4), B = new Float32Array(m), ge = new THREE.InstancedBufferGeometry(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < m; i++) { const [x, y, z, h, k] = l.slice(i * 5, i * 5 + 5); A.set([x, y, z, h], i * 4); B[i] = k; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    ge.setAttribute('position', quad.attributes.position); ge.setIndex(quad.index); ge.setAttribute('iP', new THREE.InstancedBufferAttribute(A, 4)); ge.setAttribute('iK', new THREE.InstancedBufferAttribute(B, 1)); ge.instanceCount = m;
    const o = new THREE.Mesh(ge, M_); o.frustumCulled = false; o.renderOrder = ord; G.scene.add(still(o)); lists.push({ o, sh, r: sh ? 1500 : reach[1] * .6, c: new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2 + 8, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 20) });
  }
}
/** Most squares hold no wood at all. They are found once, so the graphics chip is never asked about trees that cannot be there. Each square also remembers how high its middle lies. */
let mapped = false; const Q = Math.ceil(SIZE / C0), wood = new Uint8Array(Q * Q), mid = new Float32Array(Q * Q);
function survey() {
  for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = Math.max(0, Math.floor(i * C0 / CELL) - 1), b = Math.min(N - 1, Math.ceil((i + 1) * C0 / CELL) + 1), c = Math.max(0, Math.floor(j * C0 / CELL) - 1), d = Math.min(N - 1, Math.ceil((j + 1) * C0 / CELL) + 1); let w = 0; for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) { const v = W.wood[y * N + x]; if (v > w) w = v; } wood[j * Q + i] = w > 255 * .28 ? 1 : 0; mid[j * Q + i] = Math.max(0, heightAt((i + .5) * C0 - HALF, (j + .5) * C0 - HALF)); }
}
const mirQ = i => { i %= 2 * Q; if (i < 0) i += 2 * Q; return i < Q ? i : 2 * Q - 1 - i; }, H0 = HALF / C0; // the land is mirrored beyond the edges of the map
let cells = 0;
function put(x, z, s, i, j) { // i, j: the square's place in the survey
  if (cells >= MAX) return; const k = s > C0 ? 2 : 1; let any = 0, y = 0; for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const q = mirQ(j + b) * Q + mirQ(i + a); any |= wood[q]; y += mid[q]; } if (!any) return;
  const c = sph.center; c.x = x + s / 2; c.y = y / (k * k); c.z = z + s / 2; sph.radius = s * .95 + 30; const p = fr.planes; for (let e = 0; e < 6; e++) if (p[e].normal.x * c.x + p[e].normal.y * c.y + p[e].normal.z * c.z + p[e].constant < -sph.radius) return; const A = inst.array, n = cells++ * 3; A[n] = x; A[n + 1] = z; A[n + 2] = s;
}
export function updateTrees() {
  const c = G.camera, p = c.position, K = [1, .84, .7, .56][G.ease]; reach[0] = full[0] * K; reach[1] = full[1] * K; if (mat) mat.uniforms.uR.value.set(reach[0], reach[1]); const R1 = reach[1], C1 = C0 * 2, px = p.x, py = p.y, pz = p.z; fr.setFromProjectionMatrix(pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); if (!mapped) { survey(); mapped = true; } cells = 0; let nS = 0;
  if (py < 9000) {
    const a = Math.floor((px - 1560) / C0), b = Math.floor((px + 1560) / C0), d = Math.floor((pz - 1560) / C0), e = Math.floor((pz + 1560) / C0), low = Math.abs(py - Math.max(0, heightAt(px, pz))) < 1700;
    if (low) for (let j = d; j <= e; j++) for (let i = a; i <= b; i++) { const u = (i + .5) * C0 - px, v = (j + .5) * C0 - pz; if (u * u + v * v < 1620 * 1620 && i * C0 >= -HALF) put(i * C0, j * C0, C0, i + H0, j + H0); } nS = cells;
    const i0 = Math.floor((px - R1) / C1), i1 = Math.floor((px + R1) / C1), j0 = Math.floor((pz - R1) / C1), j1 = Math.floor((pz + R1) / C1), n2 = reach[0] * reach[0], f2 = (reach[0] * .74) ** 2;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * C1, z = j * C1; if (x + C1 < -HALF) continue; const I = i * 2 + H0, J = j * 2 + H0; if (!(wood[mirQ(J) * Q + mirQ(I)] | wood[mirQ(J) * Q + mirQ(I + 1)] | wood[mirQ(J + 1) * Q + mirQ(I)] | wood[mirQ(J + 1) * Q + mirQ(I + 1)])) continue;
      const y = mid[mirQ(J) * Q + mirQ(I)], dy = Math.max(0, Math.abs(py - y) - 220), dx = Math.max(Math.abs(px - x - C0) - C0, 0), dz = Math.max(Math.abs(pz - z - C0) - C0, 0), dd = dx * dx + dy * dy + dz * dz; if (dd > R1 * R1) continue;
      if (dd < n2) for (let q = 0; q < 4; q++) { const g = q & 1, h = q >> 1, u = x + g * C0 + C0 / 2 - px, v = z + h * C0 + C0 / 2 - pz; if (!(low && u * u + v * v < 1620 * 1620)) put(x + g * C0, z + h * C0, C0, I + g, J + h); }
      const fx = dx + C1, fz = dz + C1, fy = dy + 100; if (fx * fx + fy * fy + fz * fz > f2) put(x, z, C1, I, J);
    }
  }
  const n = cells; mesh.geometry.instanceCount = n; mesh.visible = n > 0; shadeM.geometry.instanceCount = nS; shadeM.visible = S.shade && nS > 0 && WX.value[19] > .05; inst.clearUpdateRanges(); inst.addUpdateRange(0, n * 3); inst.needsUpdate = n > 0; G.treeCells = n;
  for (const l of lists) { const q = l.c.center, x = q.x - px, y = q.y - py, z = q.z - pz, r = l.r + l.c.radius; l.o.visible = x * x + y * y + z * z < r * r && (!l.sh || S.shade) && fr.intersectsSphere(l.c); }
}
