import * as THREE from 'three';
import { G, U, still } from '../core/state.js';
import { SKY_GLSL, SKYU } from '../core/sky.js';
import { TEX } from '../core/textures.js';
import { W, N, CELL, SIZE, HALF } from './data.js';

// ---------- height queries. North, south and east of the map the land is mirrored. West of it lies a sea as wide as the map itself, and beyond that the same coast again, looking back. ----------
const PER = 2 * (N - 1), SEA = N, west = i => i < -SEA ? -SEA - i : 0, mir = i => { i = (i % PER + PER) % PER; return i < N ? i : PER - i; }, at = (i, j) => W.H[mir(j) * N + mir(i < 0 ? west(i) : i)];
export function heightAt(x, z) {
  const fx = (x + HALF) / CELL, fz = (z + HALF) / CELL, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j; let a, b, c, d;
  if (i >= 0 && j >= 0 && i < N - 1 && j < N - 1) { const H = W.H, k = j * N + i; a = H[k]; b = H[k + 1]; c = H[k + N]; d = H[k + N + 1]; } else { a = at(i, j); b = at(i + 1, j); c = at(i, j + 1); d = at(i + 1, j + 1); }
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); // exactly the rendered triangle
}
export const surfaceAt = (x, z) => Math.max(0, heightAt(x, z));
const mapped = (m, x, z) => { const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL); return i < -SEA ? m[mir(j) * N + mir(west(i))] : i < 0 ? 0 : m[mir(j) * N + mir(i)]; };
/** Sea, lake or river? */
export const waterAt = (x, z) => mapped(W.sdf, x, z) < 127;
/** Height of the tree tops above the ground. */
export const canopyAt = (x, z) => mapped(W.wood, x, z) > 150 ? 13 : 0;
export function normalAt(x, z, out) { const e = 30; return out.set(heightAt(x - e, z) - heightAt(x + e, z), e * 2, heightAt(x, z - e) - heightAt(x, z + e)).normalize(); }
/** Is the straight line between two points clear of terrain? Used for radar and infrared line of sight. */
export function lineOfSight(a, b, margin = 0) { const d = a.distanceTo(b), n = Math.min(48, Math.ceil(d / 260)); for (let i = 1; i < n; i++) { const t = i / n, y = a.y + (b.y - a.y) * t; if (y < 2850 && surfaceAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > y + margin) return false; } return true; }

// ---------- quadtree of 32 x 32 patches, all drawn as instances of one grid ----------
const PATCH = 32, LV = 6, MAX = 900; let mm = [], reach = [], inst, mesh; const box = new THREE.Box3(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), cam = new THREE.Vector3();
function bounds() { // lowest and highest point of every patch at every level
  let n = (N) / PATCH, b = new Float32Array(n * n * 2); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let lo = 1e9, hi = -1e9; for (let y = 0; y <= PATCH; y++) for (let x = 0; x <= PATCH; x++) { const h = W.H[Math.min(N - 1, j * PATCH + y) * N + Math.min(N - 1, i * PATCH + x)]; if (h < lo) lo = h; if (h > hi) hi = h; } b[(j * n + i) * 2] = lo; b[(j * n + i) * 2 + 1] = hi; }
  mm = [[n, b]]; while (n > 1) { const p = b, q = n; n >>= 1; b = new Float32Array(n * n * 2); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let lo = 1e9, hi = -1e9; for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = ((j * 2 + y) * q + i * 2 + x) * 2; lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k + 1]); } b[(j * n + i) * 2] = lo; b[(j * n + i) * 2 + 1] = hi; } mm.push([n, b]); }
}
let cnt = 0, cntF = 0, instF, meshF, FARD = 5600, FAR0 = 5600;
function visit(l, i, j) {
  const s = PATCH << l, w = s * CELL, x = i * s * CELL - HALF, z = j * s * CELL - HALF, [n, b] = mm[l]; let hi = 0;
  if (i >= 0 && j >= 0 && i < n && j < n) hi = Math.max(0, b[(j * n + i) * 2 + 1]); else if (i >= 0 || i < -n) { const a = i < 0 ? -n - 1 - i : i < n ? i : 2 * n - 1 - i, c = j < 0 ? -1 - j : j < n ? j : 2 * n - 1 - j; hi = Math.max(0, a >= 0 && a < n && c >= 0 && c < n ? b[(c * n + a) * 2 + 1] : 0) + (l < 3 ? 60 : 0); }
  box.min.set(x, 0, z); box.max.set(x + w, hi + 1, z + w); const d = box.distanceToPoint(cam);
  if (l > 0 && d < reach[l - 1]) { const a = cam.x > x + w / 2 ? 1 : 0, c = cam.z > z + w / 2 ? 1 : 0; visit(l - 1, i * 2 + a, j * 2 + c); visit(l - 1, i * 2 + 1 - a, j * 2 + c); visit(l - 1, i * 2 + a, j * 2 + 1 - c); visit(l - 1, i * 2 + 1 - a, j * 2 + 1 - c); return; } // nearest first: hills then hide the ground behind them before it is painted
  if (!fr.intersectsBox(box)) return; const f = d > FARD; if ((f ? cntF : cnt) >= MAX) return; const k = (f ? cntF++ : cnt++) * 4, A = f ? instF.array : inst.array; A[k] = i * s; A[k + 1] = j * s; A[k + 2] = 1 << l; A[k + 3] = l < LV ? reach[l] : 1e9;
}
export function updateTerrain() {
  const c = G.camera; cam.copy(c.position); fr.setFromProjectionMatrix(pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); cnt = cntF = 0; FARD = FAR0 * (.55 + .45 * G.fine); mesh.material.uniforms.uFar.value = FARD * 1.1;
  const R = SIZE * N / (N - 1), ci = Math.floor((cam.x + HALF) / R), cj = Math.floor((cam.z + HALF) / R); visit(LV, ci, cj); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) visit(LV, ci + i, cj + j); mesh.geometry.instanceCount = cnt; inst.clearUpdateRanges(); inst.addUpdateRange(0, cnt * 4); inst.needsUpdate = true; meshF.geometry.instanceCount = cntF; meshF.visible = cntF > 0; instF.clearUpdateRanges(); instF.addUpdateRange(0, cntF * 4); instF.needsUpdate = true;
  const p = G.player, u = mesh.material.uniforms; if (p?.alive && p.root.visible && p.pos.y - surfaceAt(p.pos.x, p.pos.z) < 900) { u.uJet.value.copy(p.root.matrixWorld).invert(); u.uJetP.value.copy(p.pos); const r = p.model.length * .8 + 6; u.uJetK.value.set(p.model.length / p.root.scale.x, p.model.wing.tip, r * r); } else u.uJetK.value.z = 0;
}
/** Order patches near to far so the depth test rejects hidden ground early. Cheap because it only happens a few times a second. */
export function buildTerrain(q) {
  bounds(); reach = Array.from({ length: LV }, (_, l) => PATCH * CELL * (1 << l) * q.detail);
  const g = new THREE.InstancedBufferGeometry(), P = [], I = [], M = PATCH + 1; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) P.push(i, 0, j); for (let j = 0; j < PATCH; j++) for (let i = 0; i < PATCH; i++) { const k = j * M + i; I.push(k, k + M, k + 1, k + 1, k + M, k + M + 1); }
  for (const [x, z, dx, dz] of [[0, 0, 1, 0], [PATCH, 0, 0, 1], [PATCH, PATCH, -1, 0], [0, PATCH, 0, -1]]) for (let i = 0; i <= PATCH; i++) { // a skirt under every edge: neighbours of different detail never meet exactly, and the sky showed through as white specks
    const a = (z + dz * i) * M + x + dx * i, n = P.length / 3; P.push(x + dx * i, 1, z + dz * i); if (i < PATCH) I.push(a, a + dz * M + dx, n, a + dz * M + dx, n + 1, n); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); inst = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iN', inst);
  mesh = new THREE.Mesh(g, material(q)); mesh.frustumCulled = false; mesh.renderOrder = .5; G.scene.add(still(mesh)); G.terrain = mesh; FARD = FAR0 = q.lite ? 3300 : 5600; const gf = new THREE.InstancedBufferGeometry(); gf.setAttribute('position', g.attributes.position); gf.setIndex(g.index); instF = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); instF.setUsage(THREE.DynamicDrawUsage); gf.setAttribute('iN', instF); meshF = new THREE.Mesh(gf, material(q, true)); meshF.frustumCulled = false; meshF.renderOrder = .51; G.scene.add(still(meshF)); 
}
function material(q, far = false) {
  const T = W.tex, look = new Uint8Array(64 * 64); W.sites.forEach((s, k) => { const r = s.S / 2; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const x = (i + .5) * 960 - HALF, z = (j + .5) * 960 - HALF; if (Math.abs(x - s.x) < r + 480 && Math.abs(z - s.z) < r + 480) look[j * 64 + i] = k + 1; } });
  const tl = new THREE.DataTexture(look, 64, 64, THREE.RedFormat); tl.unpackAlignment = 1; tl.needsUpdate = true; const n = W.sites.length;
  return new THREE.ShaderMaterial({
    defines: { NS: n, TREES: q.trees[1].toFixed(1), LODB: Math.log2(T.grass.image.width).toFixed(3), ...(q.lite ? { LITE: 1 } : {}), ...(far ? { FAR: 1 } : {}) },
    uniforms: { uT: U.time, ...SKYU, tH: { value: T.height }, tInf: { value: T.info }, tSat: { value: T.sat }, tAtl: { value: T.atlas }, tShd: { value: T.shade }, tStr: { value: T.street }, tShore: { value: T.shore }, tRock: { value: T.rock }, tGrass: { value: T.grass }, tCan: { value: T.canopy }, tW: { value: TEX.water.normalMap }, tLook: { value: tl },
      uS: { value: W.sites.map(s => new THREE.Vector4(s.x, s.z, s.S, s.type === 'base' ? 1 : 0)) }, uC: { value: W.sites.map(s => new THREE.Vector4(s.cell[0] / 4, s.cell[1] / 4, s.cell[2] / 4, 0)) }, uR: { value: W.sites.map(s => new THREE.Vector2(s.ca, s.sa)) }, uJet: { value: new THREE.Matrix4() }, uJetK: { value: new THREE.Vector3() }, uJetP: { value: new THREE.Vector3() }, uFl: { value: new THREE.Vector4() }, uFar: { value: 6400 } },
    vertexShader: '#define WS_VALLEY\n' + SKY_GLSL + /* glsl */`precision highp sampler2D; attribute vec4 iN; uniform sampler2D tH; varying vec3 vW, vHT, vHS;
      int mr(int i){ int p = ${PER}; i = ((i % p) + p) % p; return i < ${N} ? i : p - i; }
      float hAt(vec2 g){ ivec2 i = ivec2(g); return max(texelFetch(tH, ivec2(mr(i.x < 0 ? max(-i.x - ${SEA}, 0) : i.x), mr(i.y)), 0).r, 0.); }
      void main(){ vec2 g = position.xz, i = iN.xy + g * iN.z; vec2 w = i * ${CELL.toFixed(6)} - ${HALF.toFixed(1)}; float h = hAt(i);
        float d = length(vec3(w.x, h, w.y) - cameraPosition), k = smoothstep(.62, .96, d / iN.w); vec2 o = mod(g, 2.) * iN.z;
        if (k > 0. && o.x + o.y > 0.) { h = mix(h, hAt(i - o), k); w -= o * k * ${CELL.toFixed(6)}; } // before the swap to the coarser grid, slide onto its corner: edges then match exactly and no sky shows through
        vW = vec3(w.x, h, w.y); WS_AIR_V(vW) gl_Position = projectionMatrix * viewMatrix * vec4(vW - vec3(0., position.y * iN.z * ${(CELL * 1.3).toFixed(3)}, 0.), 1.); }`,
    fragmentShader: '#define WS_VALLEY\n' + SKY_GLSL + /* glsl */`precision highp float; varying vec3 vW, vHT, vHS; uniform sampler2D tInf, tSat, tAtl, tShd, tStr, tShore, tRock, tGrass, tCan, tW, tLook; uniform float uT; uniform vec4 uS[NS], uC[NS]; uniform vec2 uR[NS]; uniform mat4 uJet; uniform vec3 uJetK, uJetP; uniform vec4 uFl; uniform float uFar; vec3 g0 = vec3(.5);
      float bx(vec2 p, vec2 b){ vec2 d = abs(p) - b; return max(d.x, d.y); }
      float ln(float d, float w, float aa){ return 1. - smoothstep(w - aa, w + aa, abs(d)); }
      // Fresnel, sun glitter, clear turquoise shallows over a dark drop-off. Lakes and rivers are calmer and greener than the sea.
      vec3 water(vec3 off, float dist, vec4 sh, vec3 bed, float sun, float ao){
        float fresh = step(.6, vW.y), edge = (.5 - sh.g) * 128., dep = min(sh.r * sh.r * 60. + .1, edge * mix(.45, .14, fresh) + .12); vec2 x = vW.xz; float far = smoothstep(200., 9000., dist), calm = mix(1., .42, fresh) * (1. + WS_RAIN * .7);
        vec2 a = texture2D(tW, x / 61. + uT * vec2(.012, .02)).xy + texture2D(tW, x / 23. - uT * vec2(.03, .013)).xy - 1.; vec2 b = texture2D(tW, x / 410. + uT * vec2(.004, .002)).xy * 2. - 1.;
        vec2 k = (a * mix(.34, .03, far) + b * mix(.16, .10, far)) * calm; if (WS_RAIN > .05) k += (texture2D(tW, x / 3.1 + vec2(uT * .9, -uT * .7)).xy * 2. - 1.) * .30 * WS_RAIN * smoothstep(500., 40., dist);
        vec3 n = normalize(vec3(k.x, 1., k.y)), v = -off / dist; float nv = max(dot(n, v), .02), F = .02 + .98 * pow(1. - nv, 5.) * mix(1., .72, far);
        vec3 r = reflect(-v, n); r.y = abs(r.y); vec3 h = normalize(v + WS_SUN); float rough = mix(.10, .24, far) * mix(1., .8, fresh), a2 = rough * rough * rough * rough, nh = max(dot(n, h), 0.), dn = nh * nh * (a2 - 1.) + 1.; float D = a2 / (3.14159 * dn * dn);
        vec3 light = WS_SUNC * .31831 * WS_SUN.y * sun + WS_AMB * 1.1 * mix(.55, 1., ao);
        vec3 ext = mix(vec3(.30, .050, .042), vec3(.34, .13, .17), fresh), deep = mix(mix(vec3(.016, .078, .082), vec3(.004, .024, .042), smoothstep(2., 26., dep)), vec3(.018, .050, .046), fresh); vec3 c = (bed * exp(-dep * ext * 1.9) + deep * (1. - exp(-dep * .24))) * light * (1. - F) * 1.1;
        vec3 land = mix( /* narrow water mirrors its banks, not the sky */ wsSky(r), (WS_AMB * 1.1 + WS_SUNC * .05) * vec3(.10, .14, .07) * 2.2, max(smoothstep(.75, .35, ao), fresh * smoothstep(.40, .24, sh.r)) * smoothstep(.60, .1, r.y)); // steep shores darken the mirror
        c += land * F + WS_SUNC * D * (1. - .85 * fresh * smoothstep(.40, .24, sh.r) * far) * (.02 + .98 * pow(1. - max(dot(v, h), 0.), 5.)) * .25 / max(nv, .15) * WS_SUN.y * sun;
        float fm = texture2D(tRock, x / 47. + uT * .006).b, sw = sin(uT * .8 + edge * .32 + fm * 7.) * .35; float foam = smoothstep(.95, .1, dep * 1.6 + sw) * smoothstep(.38, .62, fm) * .85 * (1. - fresh * .95) + smoothstep(.71 - WS_RAIN * .05, .8, texture2D(tRock, x / 150. - uT * .004).b) * smoothstep(.5, .75, fm) * .35 * (1. - far) * (1. - fresh);
        return mix(c, vec3(.75) * light, clamp(foam, 0., 1.)); }
      void main(){
        vec3 off = vW - cameraPosition; float dist = length(off); vec2 uv = (vW.xz / ${SIZE.toFixed(1)} + .5) * ${((N - 1) / N).toFixed(8)} + ${(.5 / N).toFixed(8)}; vec2 tuv = vec2(uv.x < 0. ? max(-uv.x - ${(SEA / N).toFixed(6)}, .0005) : uv.x, uv.y), fl = 1. - 2. * mod(floor(uv), 2.);
        vec4 inf = texture2D(tInf, tuv), sh = texture2D(tShore, tuv); vec3 alb = texture2D(tSat, tuv).rgb; { float ve = clamp((alb.g - alb.r * 1.02) * 14., 0., 1.); alb = mix(alb, max(alb, alb.g * vec3(.78, 0., .36)) * .80, ve); } /* leaves reflect more red and blue, and less light in all, than one thinks */ float out_ = min(-uv.x, uv.x + ${(SEA / N).toFixed(6)}); if (out_ > 0.) { sh = vec4(mix(sh.r, 1., smoothstep(0., .06, out_)), min(sh.g, .2), 0., 0.); inf = mix(inf, vec4(.5, .5, 1., 1.), smoothstep(0., .01, out_)); } /* open sea, and deep. The small versions of the map pictures blur land into it */ vec3 n = vec3((inf.rg * 2. - 1.) * fl, 0.).xzy; n.y = sqrt(max(1. - dot(n, n), .02)); vec3 gn = n;
        float sun = smoothstep(.03, .97, inf.b) * wsCloud(vW), ao = inf.a, spec = 0., gloss = 0.;
        // the player's own shadow, slanting away from the sun
        #ifndef FAR
        vec3 jw = vW - uJetP; float jt = dot(jw, WS_SUN); if (uJetK.z > .5 && dot(jw, jw) - jt * jt < uJetK.z) { vec3 p = (uJet * vec4(vW, 1.)).xyz, s = (uJet * vec4(WS_SUN, 0.)).xyz; float t = -p.y / (abs(s.y) < .08 ? .08 : s.y); if (t > 0.) { vec2 q = (p + s * t).xz; float L = uJetK.x * .5, w = uJetK.y, bl = .25 + t * .006; float body = bx(q, vec2(.95, L)), wing = max(abs(q.x) - w, abs(q.y - 1.2 - abs(q.x) * .55) - mix(2.7, 1.0, clamp(abs(q.x) / w, 0., 1.))), tail = max(abs(q.x) - w * .62, abs(q.y - L * .78 - abs(q.x) * .3) - 1.1); sun *= 1. - smoothstep(bl, -bl, min(body, min(wing, tail))) * .92 / (1. + t * .0016); } }
        #endif
        vec3 c;
        if (sh.g < .5) { c = water(off, dist, sh, alb, sun, ao); }
        else {
          float slope = 1. - n.y, wet = smoothstep(.56, .5, sh.g), wood = sh.b, rk = smoothstep(.17, .31, slope); { float lu_ = dot(alb, vec3(.3, .6, .1)); alb = mix(alb, mix(vec3(lu_), alb, .7) * (.62 / (.62 + lu_ * .9)), rk); } /* bare rock is greyer and darker than it seems next to grass */ vec3 lamp = vec3(0.); float sm = 0., soft = 1.; int id = -1;
          vec3 dX = dFdx(vW), dY = dFdy(vW); vec2 dx = dX.xz, dy = dY.xz, lk = vW.xz / ${SIZE.toFixed(1)} + .5; if (lk.x > 0. && lk.y > 0. && lk.x < 1. && lk.y < 1.) id = int(texture2D(tLook, lk).r * 255. + .5) - 1;
          if (id >= 0) { vec4 s = uS[id], q = uC[id]; vec2 p = (vW.xz - s.xy) / s.z + .5, e = min(p, 1. - p); sm = smoothstep(0., .05, min(e.x, e.y)); if (sm > 0.) { float k = q.z / s.z; vec2 a = q.xy + p * q.z; alb = mix(alb, textureGrad(tAtl, a, dx * k, dy * k).rgb, sm); sun *= mix(1., textureGrad(tShd, a, dx * k, dy * k).r, sm); soft = 1. - sm * .55; wood *= 1. - sm * .6;
            gloss = sm * smoothstep(.10, .03, max(alb.r, max(alb.g, alb.b)) - min(alb.r, min(alb.g, alb.b))) * .8; // grey ground is paved
            #ifdef FAR
            if (WS_NIGHT > 0.) lamp = textureGrad(tStr, a, dx * k, dy * k).a * sm * (s.w > .5 ? vec3(.98, .92, .84) : vec3(1.32, .74, .32)) * 1.5 * WS_NIGHT;
            #else
            vec4 st = textureGrad(tStr, a, dx * k, dy * k); if (WS_NIGHT > 0.) lamp = st.a * sm * (s.w > .5 ? vec3(.98, .92, .84) : vec3(1.32, .74, .32)) * 1.5 * WS_NIGHT;
            float hw = st.g * 31.875, sd = (st.r * 2. - 1.) * 26., aw = max(length(dx), length(dy)) * .7 + .015; if (hw > 3. && dist < 5200. && abs(sd) < hw + 5.) { // streets: asphalt, kerb, pavement and paint, sharp at any distance
              float vis = smoothstep(7., 1.2, aw), in_ = smoothstep(aw, -aw, abs(sd) - hw), ix = st.b * 63.75, r1 = texture2D(tRock, vW.xz / 41.).b, r2 = texture2D(tRock, vW.zx / 9.3).b, r3 = texture2D(tGrass, vW.xz / 260.).b, near_ = smoothstep(5200., 3200., dist); vec3 as = mix(vec3(.047, .048, .051), vec3(.082, .081, .080), r1 * .7 + r3 * .4) * (.82 + .36 * r2 * vis);
              vec3 pave = vec3(.26, .25, .235) * (.8 + .3 * r1); if (vis > .02) { vec2 e = vec2(1.5 / s.z * q.z, 0.), g_ = vec2(textureGrad(tStr, a + e, dx * k, dy * k).r - textureGrad(tStr, a - e, dx * k, dy * k).r, textureGrad(tStr, a + e.yx, dx * k, dy * k).r - textureGrad(tStr, a - e.yx, dx * k, dy * k).r); float jump = length(g_); if (jump > .115) { in_ = 0.; hw = 0.; } vec2 tg = jump > .002 ? normalize(vec2(-g_.y, g_.x)) : vec2(1., 0.); float al = dot(vW.xz, tg), ad = abs(sd), free = smoothstep(13., 15., ix), dash = smoothstep(-.02, .02, abs(fract(al / 9.) - .5) - .28), pt = 0.;
                #define LINE(x, w) smoothstep(w + aw, w - aw, abs(x))
                if (hw > 18.) pt = (LINE(ad - .35, .12) + (LINE(ad - 4.1, .1) + LINE(ad - 7.8, .1) + LINE(ad - 11.5, .1) + LINE(ad - 15.2, .1)) * dash + LINE(ad - hw + .7, .1)) * free; else if (hw > 9.) pt = (LINE(ad - .25, .1) + (LINE(ad - 3.7, .1)) * dash + LINE(ad - 7.4, .1)) * free; else pt = LINE(sd, .09) * dash * free;
                pt += step(hw * .0 + 13.2, ix) * step(ix, 17.) * step(ad, hw - .8) * smoothstep(.05, -.05, abs(fract(sd / 1.3) - .5) - .24) * smoothstep(.8, .3, aw) * step(3.5, hw); as *= 1. - .16 * smoothstep(.9, .3, abs(mod(ad, 3.7) - 1.9)) * vis; as = mix(as, hw > 9. && ad < 1. ? vec3(.50, .36, .06) : vec3(.52), clamp(pt, 0., 1.) * vis * (.55 + r2 * .5));
                pave *= .84 + .16 * smoothstep(.04, .10, min(abs(fract(al / 1.6) - .5), abs(fract(sd / 1.6) - .5))) * smoothstep(1.2, .3, aw) ; as = mix(as, vec3(.30), LINE(ad - hw - .12, .16) * vis); }
              float pv = hw > 4. ? smoothstep(3.1 + aw, 3.1 - aw, abs(sd) - hw) : 0.; alb = mix(alb, mix(mix(alb, pave, pv * .85), as, in_), near_ * sm); soft = mix(soft, .15, max(in_, pv) * sm); spec = max(spec, in_ * .35 * sm); gloss = max(gloss, in_ * sm * .95); }
            if (s.w > .5) { // crisp runway paint where the photo runs out of pixels
              vec2 r = uR[id], d = vW.xz - s.xy, l = vec2(d.x * r.x + d.y * r.y, d.y * r.x - d.x * r.y); float ry = l.y + 260., rw = bx(vec2(l.x, ry), vec2(1850., 32.)), aa = max(fwidth(ry), fwidth(l.x)) * .75 + .02, vis = smoothstep(9., 1.5, aa);
              if (rw < 60.) { float tr = texture2D(tRock, l / 37.).b, tr2 = texture2D(tRock, l / vec2(310., 60.)).b; vec3 as = mix(vec3(.060,.060,.061), vec3(.105,.104,.102), tr * .7 + tr2 * .5); as *= 1. - .45 * exp(-pow(abs(abs(ry) - 7.) / 5., 2.)) * smoothstep(1000., 1500., abs(l.x)) ; // rubber where the wheels touch down
                float pt = ln(ry, .7, aa) * step(.42, fract(l.x / 61.)) * step(abs(l.x), 1560.) + ln(abs(ry) - 29.5, .5, aa) * step(abs(l.x), 1846.) + step(abs(abs(l.x) - 1790.), 24.) * step(abs(ry), 26.) * smoothstep(.0, .12, abs(fract(ry / 6.5) - .5) - .22) + step(abs(abs(l.x) - 1480.), 28.) * ln(abs(ry) - 11., 4., aa);
                as = mix(as, vec3(.62), clamp(pt, 0., 1.) * vis * (.55 + tr * .5)); float in_ = 1. - smoothstep(-aa, aa, rw); alb = mix(mix(alb, vec3(.17, .17, .11), smoothstep(26., 0., rw) * .4), as, in_); soft = mix(soft, .12, in_); spec = in_ * .5; gloss = mix(gloss, 1., in_); }
              float tw = bx(l - vec2(0., -20.), vec2(1750., 12.)); if (tw < 4.) alb = mix(alb, vec3(.55, .42, .06), ln(l.y + 20., .3, aa) * vis);
            }
            #endif
            } }
          #ifdef FAR
          const float near = 0.;
          #elif defined(LITE)
          float near = smoothstep(uFar, 200., dist);
          #else
          float near = smoothstep(uFar, 300., dist);
          #endif
          float cv = smoothstep(.35, .75, wood) * (1. - rk * .8), cf = smoothstep(14000., 3000., dist) * cv;
          if (cf > .02) { vec3 t0 = texture2D(tCan, vW.xz / 210.).rgb, t1 = texture2D(tCan, vW.zx / 730.).rgb; n = normalize(n + vec3(t0.x * 2. - 1., 0., t0.y * 2. - 1.) * cf * .85 + vec3(t1.y * 2. - 1., 0., t1.x * 2. - 1.) * cf * .35); alb *= 1. + ((t0.b - .5) * 2.1 + (t1.b - .5) * .7) * cf; } // tree tops
          { float un = cv * smoothstep(TREES * .5, TREES * .12, dist); sun *= 1. - .72 * un; alb *= 1. - .30 * un; ao *= 1. - .35 * un; } // between real trees the ground lies in their shade
          float mid = smoothstep(16000., 5000., dist) * (1. - sm * .8); if (mid > .01) { // broad patterns keep far hills and faces from looking smooth
            g0 = texture2D(tGrass, vW.xz / 310.).rgb; vec3 g1 = texture2D(tCan, vW.zx / 1900.).rgb; alb *= 1. + ((g0.b - .5) * .55 + (g1.b - .5) * .45) * mid * (1. - rk) * (1. - cv);
            if (rk > .01) { vec3 an = abs(gn); vec2 a = an.x > an.z ? vW.zy : vW.xy; vec3 r = texture2D(tRock, a / vec2(1500., 900.)).rgb, r_ = texture2D(tRock, a.yx / vec2(640., 520.)).rgb; vec2 d = ((r.xy * 2. - 1.) * 1.0 + (r_.yx * 2. - 1.) * .6) * mid * rk; n = normalize(n + (an.x > an.z ? vec3(0., d.y, d.x) : vec3(d.x, d.y, 0.)) * .55); alb *= max(1. + ((r.b - .5) * .75 + (r_.b - .5) * .55) * mid * rk, .3); } }
          #ifndef FAR
          float lod = LODB + .25 * log2(max(dot(dX, dX), 1e-8) * max(dot(dY, dY), 1e-8)); // between the long and the short side of the pixel's footprint
          if (near > 0.) { // photo gives the colour, tiling scans give grass, broken rock and ledges
            vec3 an = abs(gn); int m = an.y > .78 ? 0 : an.x > an.z ? 1 : 2; vec2 a = m == 0 ? vW.xz : m == 1 ? vW.zy : vW.xy;
            float nr = smoothstep(1500., 100., dist); vec3 s1 = rk < .98 ? textureLod(tGrass, vW.xz / 57., lod - 5.833).rgb : vec3(.5), s2 = vec3(.5), s3 = vec3(.5), tu = vec3(.5, .5, .55); vec2 rd = vec2(0.); float nq = smoothstep(700., 60., dist) * soft * (1. - rk), tk = 0.; if (nr * (1. - rk) > .01) { s2 = textureLod(tGrass, vW.zx / 13.7, lod - 3.776).rgb; tk = nr * soft * (1. - cv) * smoothstep(.38, .62, textureLod(tGrass, vW.zx / 233., lod - 7.864).b); if (tk > .01) tu = textureLod(tCan, vW.xz / 37., lod - 5.209).rgb; /* tussocks and scrub stand in patches */ if (nq > .01) s3 = textureLod(tGrass, (vW.xz + vW.zx * .31) / 4.1, lod - 2.036).rgb; } float rl = 0.;
            if (rk > .01) { vec3 r0 = textureLod(tRock, a / 430., lod - 8.748).rgb, r1 = textureLod(tRock, a / 118., lod - 6.883).rgb, r2 = textureLod(tRock, a / 31., lod - 4.954).rgb; rd = (r0.xy * 2. - 1.) * 1.05 + (r1.xy * 2. - 1.) * 1.0 + (r2.xy * 2. - 1.) * nr * .9; rl = (r0.b - .5) * .6 + (r1.b - .5) * .9 + (r2.b - .5) * nr * .9;
              float ledge = smoothstep(.15, .55, (m == 0 ? 0. : -(r0.y * 2. - 1.) * .6 - (r1.y * 2. - 1.) * .55)) * smoothstep(.40, .62, texture2D(tGrass, vW.xz / 260. + vW.y / 300.).b + .10) * step(vW.y, 1500.); alb = mix(alb, vec3(.105, .135, .045) * (.7 + r1.b * .6), ledge * rk * .85); rl *= 1. - ledge * .7; } // grass and moss hold on where a ledge gives them room
            vec2 sd = (s1.xy * 2. - 1.) * .55 + (s2.xy * 2. - 1.) * nr * .75 + (s3.xy * 2. - 1.) * nq * .7 + (tu.xy * 2. - 1.) * tk * .9; vec2 d = mix(sd * .6 * soft * (1. - cv * .6), rd, rk) * near; n = normalize(n + (m == 0 ? vec3(d.x, 0., d.y) : m == 1 ? vec3(0., d.y, d.x) : vec3(d.x, d.y, 0.)) * .85);
            float lu = mix((s1.b - .5) * .8 + (s2.b - .5) * nr * 1.05 + (s3.b - .5) * nq * .9 + (tu.b - .55) * tk * 1.3, rl, rk); alb *= max(1. + lu * near * mix(1., soft, sm), .15); alb = mix(alb, alb * vec3(1.18, 1.05, .72), smoothstep(.45, .75, g0.b) * (1. - rk) * (1. - sm) * near * .5); }
          #endif
          alb *= 1. - wet * .45; float w_ = WS_WET * (1. - rk * .4); alb *= 1. - w_ * mix(.24, .42, gloss); vec3 wn = n;
          c = wsLight(alb, n, sun, ao) + alb * lamp * 2.2 + lamp * (.004 + .10 * w_ * gloss); vec3 v = -off / dist;
          if (spec > 0. || (w_ > .02 && dist < 9000.)) { // wet ground mirrors the sky, most of all on tarmac and in puddles
            float pud = gloss > .05 && w_ > .02 ? smoothstep(.42, .56, texture2D(tRock, vW.xz / 63.).b * .55 + texture2D(tGrass, vW.xz / 21.).b * .45) : 0.; vec3 h = normalize(v + WS_SUN); vec3 rn = normalize(mix(n, vec3(0., 1., 0.), gloss)); if (w_ > .05 && WS_RAIN > .05 && dist < 300.) rn = normalize(rn + vec3(texture2D(tW, vW.xz / 2.3 + uT * .8).xy - .5, 0.).xzy * .16 * WS_RAIN);
            float fr = .02 + .98 * pow(1. - max(dot(rn, v), 0.), 5.), g = max(spec * .5, w_ * mix(.10, .55 + .40 * pud, gloss)); vec3 r = reflect(-v, rn); r.y = abs(r.y); c = mix(c, c * (1. - w_ * pud * .5), gloss); c += (gloss > .03 || spec > 0. ? wsSky(r) : mix(uWx[8].rgb, WS_AMB, r.y)) * fr * g * 1.15 /* grass only glistens: the colour of the sky's rim will do */ + WS_SUNC * pow(max(dot(rn, h), 0.), 90.) * sun * (spec * .10 + g * .12); }
        }
        if (uFl.w > .1) { vec3 d = uFl.xyz - vW; float q = dot(d, d); c += alb * vec3(1., .55, .22) * uFl.w * uFl.w * 9. * max(dot(n, d) / sqrt(q), 0.) / (q + uFl.w * uFl.w * 2.); } // explosions light up the ground
        if (uWx[4].z > .01) { vec2 q = (vW.xz - uWx[5].xy) * uWx[5].z; c += alb * vec3(.55, .62, .85) * uWx[4].z * exp(-dot(q, q)) * (.5 + .5 * n.y); } // and so does lightning
        gl_FragColor = vec4(c * vHT + vHS, 1.);
      }`,
  });
}
