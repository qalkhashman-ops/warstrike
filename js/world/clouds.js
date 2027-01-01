import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G, U } from '../core/state.js';
import { S } from '../core/settings.js';
import { SKY_GLSL, SKYU, SUN, CLOUD_VIEW, CLOUD_DIST, wx } from '../core/sky.js';
import { SKY, cloudMap } from './weather.js';
import { W } from './data.js';

/* Real volumes. Every pixel marches a ray through the cloud layer, asks how dense the air is and how much sun reaches it, and adds the light up.
 * That is expensive, so it runs on a small picture that is refined over several frames, then laid over the full-size one before smoke and flames are drawn.
 * The ray stops at the ground of the previous frame, which gives soft edges where a deck meets a mountain. */
export const PUFF_GLSL = /* glsl */`uniform sampler2D tA, tB;
  // cell: 0-7 cumulus, 8-15 smoke. L: light direction in sprite space. Returns light (x sun, y sky) and density.
  vec3 puff(vec2 uv, float cell, vec3 L){ vec2 u = (vec2(mod(floor(cell + .5), 4.), floor((cell + .5) / 4.)) + clamp(vec2(uv.x, 1. - uv.y), .01, .99)) / 4.; vec3 a = texture2D(tA, u).rgb, b = texture2D(tB, u).rgb; vec3 q = L * L; float s = (L.x > 0. ? a.r : b.r) * q.x + (L.y > 0. ? a.g : a.g * .35) * q.y + (L.z > 0. ? a.b : b.b) * q.z; return vec3(s, a.g, b.g); }`;
export const puffUniforms = () => ({ tA: { value: W.tex.puff1 }, tB: { value: W.tex.puff2 } });

let a, b, o, blank, soft, march, quad, u, n = 0, cut = true; const used = new THREE.Vector2(1, 1); const M = new THREE.Matrix4(), prev = new THREE.Matrix4(), V = new THREE.Vector3(), fwd = new THREE.Vector3(), pfwd = new THREE.Vector3(), pcam = new THREE.Vector3();
const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }';
export async function buildClouds(q) {
  const raw = new Uint8Array(await (await fetch('world/cloud3.bin')).arrayBuffer()), t = new THREE.Data3DTexture(raw, 64, 64, 64); t.format = THREE.RGFormat; t.unpackAlignment = 1; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, count: 2, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); a = rt(); b = rt(); o = rt();
  u = { ...SKYU, tN: { value: t }, tM: cloudMap, tDep: { value: null }, tH0: { value: null }, tH1: { value: null }, iR: { value: new THREE.Matrix4() }, pVP: { value: prev }, cam: { value: new THREE.Vector3() }, pF: { value: pfwd }, uK: { value: new THREE.Vector4() }, uS: { value: new THREE.Vector4() }, uJ: { value: new THREE.Vector4() }, uP: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() }, uDs: { value: new THREE.Vector2(1, 1) }, uCt: { value: new THREE.Vector4(...W.sites.filter(s => s.type === 'city').slice(0, 2).flatMap(s => [s.x, s.z])) }, uFl: G.terrain.material.uniforms.uFl };
  march = new FullScreenQuad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, defines: { STEPS: q.cloud[1], TAPS: q.cloud[2] }, vertexShader: VS, fragmentShader: `precision highp float; precision highp sampler3D; layout(location = 0) out highp vec4 oC; layout(location = 1) out highp vec4 oD;\n` + SKY_GLSL + /* glsl */`
    varying vec2 vUv; uniform sampler3D tN; uniform sampler2D tM; uniform highp sampler2D tDep; uniform sampler2D tH0, tH1; uniform mat4 iR, pVP; uniform vec3 cam, pF; uniform vec4 uK, uS, uJ, uFl, uCt; uniform vec2 uP, uPx, uDs;
    // uK: base, top, density, fraying.  uS: tile size, light step, altitude of the thin upper sheet, its amount.  uJ: frame, keep, time, near mask.  uP: camera depth terms.  uPx: sub-pixel shift, different every frame, which smooths the edges
    const float FAR = 52000.;
    float cov = 0.; // how much cloud stands over the last point that was asked about
    float dens(vec3 p, bool fine){ // flat underneath, domes on top, edges eaten away by finer billows
      float h = (p.y - uK.x) / (uK.y - uK.x); if (h <= 0. || h >= 1.) return 0.; vec4 m = textureLod(tM, p.xz / 61440. + .5 + uWx[19].xy, 0.); float e_ = h / max(m.g, .1); if (e_ >= 1.) return 0.; if (fine) cov = m.r * (.5 + .5 * m.g); float c = max(m.r - .16, 0.) * 1.62 * smoothstep(0., .07, h) * sqrt(1. - e_ * e_); if (c < .05) return 0.;
      vec3 q = p * vec3(1., 1.25, 1.) / uS.x + vec3(uJ.z * .0011, 0., uJ.z * .0006); float s = textureLod(tN, q, 0.).r; s = s * .66 + textureLod(tN, q * 2.9 + .31, 0.).r * .34; float d = (s - 1. + c) / max(c, .06); if (d <= 0.) return 0.;
      if (fine && d < .7) { float e = textureLod(tN, q * 8.3 - vec3(0., uJ.z * .004, 0.), 0.).g; e = mix(1. - e, e, smoothstep(.0, .25, h)); d -= (1. - d) * e * uK.w; } return clamp(d * 2.4, 0., 1.) * min(c * 1.6, 1.) * uK.z; }
    float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    void main(){
      vec4 r = iR * vec4((vUv + uPx) * 2. - 1., 1., 1.); vec3 dir = normalize(r.xyz / r.w); float mu = dot(dir, WS_SUN), y = abs(dir.y) < 1e-4 ? 1e-4 : dir.y;
      float t0 = (uK.x - cam.y) / y, t1 = (uK.y - cam.y) / y; if (t0 > t1) { float s = t0; t0 = t1; t1 = s; } t0 = max(t0, 0.); t1 = min(t1, FAR);
      // the ground behind, from the last frame
      float stop = FAR; { vec4 q = pVP * vec4(cam + dir * 9000., 1.); vec2 s = q.xy / q.w * .5 + .5; if (q.w > 0. && uJ.y > 0. && all(greaterThan(s, vec2(0.))) && all(lessThan(s, vec2(1.)))) { float z = texture(tDep, s * uDs).r; if (z < 1.) { float v = uP.y / (z * 2. - 1. + uP.x); v /= max(dot(dir, pF), .05); if (v > uJ.w) stop = v; } } }
      t1 = min(t1, stop); vec3 C = vec3(0.); float T = 1., D = 0.; float j = fract(ign(gl_FragCoord.xy) + uJ.x * .61803);
      float phF = .62 + 1.15 * pow(max(mu, 0.), 5.) + 2.2 * pow(max(mu, 0.), 40.) + .12 * mu * mu; vec3 lowA = WS_AMB * .95 + WS_BNC * .6, hiA = mix(WS_AMB * 1.5, vec3(.115, .185, .33) * 1.25 * (1. - .86 * WS_NIGHT), uWx[1].w) + WS_SUNC * .018;
      if (t1 > t0) { // long strides through clear air, short ones inside a cloud: that is what keeps its outline crisp
        float t = t0, big = max(95., t0 * .045), ds = big; t += ds * j; bool in_ = false; int out_ = 0;
        for (int i = 0; i < STEPS; i++) { if (t > t1 || T < .012) break; vec3 p = cam + dir * t; float d = dens(p, t < 24000.);
          if (d > 1e-5) { if (!in_) { in_ = true; out_ = 0; t -= ds * .8; ds = max(30., t * .0165); t += ds * j; continue; } out_ = 0; float od = 0., w = uS.y; for (int k = 0; k < TAPS; k++) { od += dens(p + WS_SUN * w * (.5 + .5 * float(k)), false) * w * (k == TAPS - 1 ? 1.5 : 1.); w *= 2.6; }
            float h = clamp((p.y - uK.x) / (uK.y - uK.x), 0., 1.), sun = exp(-od) * .62 + exp(-od * .22) * .30 + exp(-od * .045) * .15, pow_ = 1. - .45 * exp(-d * 120.) * (1. - max(mu, 0.)); // light that has bounced once, a few times, and many times
            vec3 L = WS_SUNC * (.215 * sun * phF * pow_ + .020 * (1. - .7 * uWx[1].w)) + mix(lowA, hiA, smoothstep(0., .9, h)) * (.55 + .70 * exp(-od * .35)); L *= mix(1., mix(1.22, .50, smoothstep(.12, .62, cov)), (1. - smoothstep(0., .42, h)) * smoothstep(.5, 4., od)); // the thicker the cloud above, the darker its base
            if (uWx[4].z > .001) { vec2 q = (p.xz - uWx[5].xy) * uWx[5].z; L += vec3(1.5, 1.7, 2.5) * uWx[4].z * exp(-dot(q, q) * 1.6) * (1.6 - h); }
            if (WS_NIGHT > 0.) { vec2 q = (p.xz - uCt.xy) / 4600., q2 = (p.xz - uCt.zw) / 3600.; L += vec3(.085, .055, .038) * (exp(-dot(q, q)) + .7 * exp(-dot(q2, q2))) * (1.15 - h) * WS_NIGHT; } // a city lights the clouds above it
            if (uFl.w > .1) { vec3 q = p - uFl.xyz; L += vec3(1., .5, .2) * uFl.w * uFl.w * 5. / (dot(q, q) + uFl.w * uFl.w * 2.); }
            float al = 1. - exp(-d * ds * smoothstep(FAR, FAR * .72, t)); C += L * al * T; D += t * al * T; T *= 1. - al; ds = max(30., t * .0165); }
          else if (in_ && ++out_ > 2) { in_ = false; ds = max(95., t * .045); } else ds = in_ ? max(30., t * .0165) * 1.4 : max(95., t * .045);
          t += ds; } }
      // a thin, wide sheet of high cloud
      float ts = (uS.z - cam.y) / y; if (uS.w > .01 && ts > 0. && ts < 60000. && ts < stop) { vec3 p = cam + dir * ts; float m = textureLod(tM, p.xz / 61440. * .6 + .2 + uWx[19].xy, 0.).b; vec2 q = p.xz / 11000.; float s1 = textureLod(tN, vec3(q.x, .3, q.y), 0.).r, s2 = textureLod(tN, vec3(q.x * 4.3 + s1 * .1, .7, q.y * 3.1), 0.).r, s3 = textureLod(tN, vec3(q.x * 11., .2, q.y * 8.), 0.).g;
        float d = smoothstep(.90 - m * .72, 1.34 - m * .45, s1 * .62 + s2 * .42 + (.5 - s3) * .20 + m * .12) * uS.w * smoothstep(60000., 26000., ts); if (d > .003) { float e = 1. - exp(-d * 3.2 / max(abs(y), .16) * .6); vec3 L = WS_SUNC * (.090 + .20 * pow(max(mu, 0.), 6.)) * mix(1.25, .55, d) + hiA * .62; float tt = wsTau(dir * ts, cam.y); L = mix(wsSky(vec3(dir.x, max(dir.y, 0.), dir.z)), L, exp(-tt)); if (cam.y < uS.z && cam.y < uK.y) { C += L * e * T; D += ts * e * T; T *= 1. - e; } else { C = L * e + C * (1. - e); D = ts * e + D * (1. - e); T *= 1. - e; } } }
      float A = 1. - T, dm = A > .001 ? D / A : 30000.; if (A > .001) { vec3 o = dir * min(dm, FAR); vec3 h = exp(-wsTau(o, cam.y) * uWx[7].rgb - wsMist(o, cam.y)); C = C * h + wsSky(vec3(dir.x, max(dir.y, 0.), dir.z)) * (1. - h) * A; }
      vec4 cur = vec4(C, T), cd = vec4(D * .001, 0., 0., 1.); 
      if (uJ.y > 0.) { vec4 q = pVP * vec4(cam + dir * (A > .02 ? dm : 26000.), 1.); vec2 s = q.xy / q.w * .5 + .5; if (q.w > 0. && all(greaterThan(s, vec2(.002))) && all(lessThan(s, vec2(.998)))) { float k = uJ.y * mix(.62, 1., smoothstep(150., 2500., dm)); vec4 h = texture(tH0, s); k *= 1. - .55 * smoothstep(.25, .8, abs(h.a - T)); cur = mix(cur, h, k); cd.r = mix(cd.r, texture(tH1, s).r, k); } }
      oC = cur; oD = cd;
    }` }));
  soft = new FullScreenQuad(new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { t: { value: null }, d: { value: null } }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: VS, fragmentShader: `precision highp float; layout(location = 0) out highp vec4 oC; layout(location = 1) out highp vec4 oD; varying vec2 vUv; uniform sampler2D t, d;
    void main(){ vec2 h = .5 / vec2(textureSize(t, 0)), k = vec2(h.x, -h.y); oC = (texture(t, vUv + h) + texture(t, vUv - h) + texture(t, vUv + k) + texture(t, vUv - k)) * .25; oD = (texture(d, vUv + h) + texture(d, vUv - h) + texture(d, vUv + k) + texture(d, vUv - k)) * .25; }` })); // far banks are thinner than one step of the march and came out dotted
  // Laid over the opaque world. Its depth is the cloud's own, so a jet or a ridge in front of the cloud stays crisp.
  const m = new THREE.ShaderMaterial({ uniforms: { t: CLOUD_VIEW, td: CLOUD_DIST, iR: u.iR, uF: { value: fwd }, uP: { value: new THREE.Vector2() } }, transparent: false, depthWrite: false, depthTest: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'varying vec2 vUv; varying vec3 vR; uniform mat4 iR; void main(){ vUv = position.xy * .5 + .5; vec4 r = iR * vec4(position.xy, 1., 1.); vR = r.xyz / r.w * 1e-4; gl_Position = vec4(position.xy, 1., 1.); }',
    fragmentShader: `varying vec2 vUv; varying vec3 vR; uniform sampler2D t, td; uniform vec3 uF; uniform vec2 uP; void main(){ vec4 c = texture2D(t, vUv); float a = 1. - c.a; if (a < .004) discard; float z = max(texture2D(td, vUv).r / a * 1000. * dot(vR, uF) * inversesqrt(dot(vR, vR)) * .8, 14.); gl_FragDepth = clamp((-uP.x + uP.y / z) * .5 + .5, 0., .9999999); gl_FragColor = c; }` });
  quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); quad.frustumCulled = false; quad.renderOrder = 2; G.scene.add(quad); quad.visible = false; CLOUD_VIEW.value = a.textures[0]; CLOUD_DIST.value = a.textures[1];
}
export const cutClouds = () => { cut = true; };
/** Before the scene is drawn: refine the cloud picture for this camera. */
export function renderClouds(r, depth, w, h, W, H, sx, sy) { // w, h: the part of the targets in use; W, H: the size the clouds go by. It follows the resolution in a few steps, and the last picture is carried over each time
  if (!march || G.noClouds) return; if (!S.clouds) { if (quad.visible || !blank) { blank ??= Object.assign(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1), { needsUpdate: true }); quad.visible = false; CLOUD_VIEW.value = blank; cut = true; } return; } const c = G.camera, d = G.q.cloud[0], cw = Math.max(8, Math.ceil(W / d)), ch = Math.max(8, Math.ceil(H / d)), s = SKY.w; if (b.width !== cw || b.height !== ch) b.setSize(cw, ch); if (SKY.newMap) { SKY.newMap = false; cut = true; }
  c.updateMatrixWorld(); M.copy(c.matrixWorldInverse); M.elements[12] = M.elements[13] = M.elements[14] = 0; u.iR.value.multiplyMatrices(c.projectionMatrix, M).invert(); c.getWorldDirection(fwd); u.cam.value.copy(c.position); if (V.copy(c.position).distanceTo(pcam) > 900) cut = true;
  const hal = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = i / b | 0; } return r - .5; }, hi = n % 16 + 1; u.uPx.value.set(hal(hi, 2) / cw, hal(hi, 3) / ch); u.uK.value.set(s.base, s.top, s.thick, s.fray); u.uS.value.set(4300, 90, 5600, s.mid > .05 ? 1 : 0); u.uJ.value.set(n++ % 64, cut ? 0 : .915, G.time % 5000, 90); const P = c.projectionMatrix.elements; u.uP.value.set(P[10], P[14]); quad.material.uniforms.uP.value.set(P[10], P[14]); u.tDep.value = depth; u.uDs.value.copy(used); used.set(sx, sy);
  u.tH0.value = a.textures[0]; u.tH1.value = a.textures[1]; r.setRenderTarget(b); march.render(r); [a, b] = [b, a]; if (o.width !== cw || o.height !== ch) o.setSize(cw, ch); soft.material.uniforms.t.value = a.textures[0]; soft.material.uniforms.d.value = a.textures[1]; r.setRenderTarget(o); soft.render(r); CLOUD_VIEW.value = o.textures[0]; CLOUD_DIST.value = o.textures[1]; quad.visible = true;
  prev.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); pfwd.copy(fwd); pcam.copy(c.position); cut = false; wx(6, undefined, undefined, w, h);
}
