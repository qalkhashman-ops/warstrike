import * as THREE from 'three';
import { G, rng } from '../core/state.js';
import { SKY_GLSL, SUN, CLOUD_SHADOW } from '../core/sky.js';
import { TEX } from '../core/textures.js';
import { W, SIZE } from './data.js';
import { surfaceAt } from './terrain.js';

/* Fair-weather cumulus. Each puff is a picture of a volume that was lit from six directions offline;
 * mixing those pictures by the sun's direction gives correct shading from every angle of view. */
export const PUFF_GLSL = /* glsl */`uniform sampler2D tA, tB;
  // cell: 0-7 cumulus, 8-15 smoke. L: light direction in sprite space. Returns light (x sun, y sky) and density.
  vec3 puff(vec2 uv, float cell, vec3 L){ vec2 u = (vec2(mod(floor(cell + .5), 4.), floor((cell + .5) / 4.)) + clamp(vec2(uv.x, 1. - uv.y), .01, .99)) / 4.; vec3 a = texture2D(tA, u).rgb, b = texture2D(tB, u).rgb; vec3 q = L * L; float s = (L.x > 0. ? a.r : b.r) * q.x + (L.y > 0. ? a.g : a.g * .35) * q.y + (L.z > 0. ? a.b : b.b) * q.z; return vec3(s, a.g, b.g); }`;
export const puffUniforms = () => ({ tA: { value: W.tex.puff1 }, tB: { value: W.tex.puff2 } });
let g, list = [], order, frame = 0, buf;
export function shadowMap() { // filled in before anything is drawn
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, S, S); const r = rng(4021); list = [];
  for (let i = 0; i < 105; i++) { // cloud fields gather over the mountains and over open water
    const cx = (r() - .5) * 60000, cz = (r() - .5) * 60000, ground = surfaceAt(cx, cz); if (r() > (ground > 500 ? .85 : cx < -21000 ? .55 : .20)) continue; const base = 2700 + r() * 250, R = 380 + r() * r() * 1150, n = 2 + r() * 3 + R / 260 | 0;
    for (let k = 0; k < n; k++) { const a = r() * 6.28, d = k ? R * (.35 + r() * 1.15) : 0, s = k ? R * (.3 + r() * r() * .6) : R; list.push([cx + Math.cos(a) * d, base + s * .47, cz + Math.sin(a) * d * .7, s, r() * 8 | 0, r() < .5 ? -1 : 1, r()]); }
  }
  for (const [px, py, pz, s] of list) { const o = (py - s * .4) / SUN.y, u = ((px - SUN.x * o) / SIZE + .5) * S, v = ((pz - SUN.z * o) / SIZE + .5) * S, q = s / SIZE * S * .72, gr = x.createRadialGradient(u, v, 0, u, v, q); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.55, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.beginPath(); x.arc(u, v, q, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; CLOUD_SHADOW.value = t;
}
export function buildClouds() {
  g = new THREE.InstancedBufferGeometry(); const pl = new THREE.PlaneGeometry(2, 2); g.index = pl.index; g.setAttribute('position', pl.attributes.position); const n = list.length; g.instanceCount = n; order = list.map((_, i) => i);
  buf = [new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)]; g.setAttribute('aP', buf[0]); g.setAttribute('aS', buf[1]);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { ...puffUniforms(), tCl: CLOUD_SHADOW, tN: { value: TEX.noise } },
    vertexShader: /* glsl */`attribute vec4 aP; attribute vec3 aS; varying vec2 vU; varying vec3 vO; flat varying vec3 vL; flat varying float vC, vA;
      void main(){ vec3 e = aP.xyz - cameraPosition; float d = length(e); vec3 f = e / d, r = normalize(cross(f, vec3(0., 1., 0.)) + 1e-5), u = cross(r, f); vec3 up = normalize(mix(u, vec3(0., 1., 0.), smoothstep(.75, .2, abs(f.y))));
        vec2 q = position.xy; vec3 w = aP.xyz + (r * q.x + up * q.y) * aP.w; vU = vec2(q.x * aS.y, q.y) * .5 + .5; vec3 S = vec3(${SUN.x.toFixed(5)}, ${SUN.y.toFixed(5)}, ${SUN.z.toFixed(5)}); vL = normalize(vec3(dot(S, r) * aS.y, dot(S, up), dot(S, f))); vC = aS.x; vO = w - cameraPosition; vA = smoothstep(aP.w * .25, aP.w * 1.3, d) * smoothstep(46000., 34000., d); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: SKY_GLSL + PUFF_GLSL + /* glsl */`varying vec2 vU; varying vec3 vO; flat varying vec3 vL; flat varying float vC, vA; uniform sampler2D tN;
      void main(){ vec3 p = puff(vU, vC, vL); float nz = texture2D(tN, vU * 1.7 + vC * .13).b * .6 + texture2D(tN, vU * 5.3 + vC * .31).b * .4; float a = smoothstep(.0, 1., p.z * (1.25 + nz * .5) - (1. - p.z) * (1.1 - nz) * .55) * vA * .96; if (a < .006) discard; vec3 d = normalize(vO); float s = max(dot(d, WS_SUN), 0.);
        vec3 c = WS_SUNC * .31831 * .80 * pow(p.x, 1.35) * (.85 + nz * .3) * 1.1 + (WS_AMB * 1.35 + .06) * (.45 + p.y * .7); c += WS_SUNC * (pow(s, 8.) * .10 + pow(s, 60.) * .22) * (1. - p.z * .72); gl_FragColor = vec4(wsApplyHaze(c, vO, cameraPosition.y), a); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; G.scene.add(mesh); updateClouds(true);
}
/** Back-to-front order. Clouds are far away, so twice a second is plenty. */
export function updateClouds(now) { if (!now && ++frame % 40) return; const c = G.camera.position, d = list.map(p => (p[0] - c.x) ** 2 + (p[1] - c.y) ** 2 + (p[2] - c.z) ** 2); order.sort((a, b) => d[b] - d[a]); const [A, S] = buf.map(b => b.array); order.forEach((k, i) => { const p = list[k]; A[i * 4] = p[0]; A[i * 4 + 1] = p[1]; A[i * 4 + 2] = p[2]; A[i * 4 + 3] = p[3]; S[i * 3] = p[4]; S[i * 3 + 1] = p[5]; S[i * 3 + 2] = p[6]; }); for (const b of buf) b.needsUpdate = true; }
