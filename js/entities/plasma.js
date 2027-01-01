import * as THREE from 'three';
import { G, U, clamp, damp, smooth } from '../core/state.js';
import { TEX } from '../core/textures.js';
/* What a scramjet jet wears above Mach 3: a sheath of glowing air that starts at the nose and peels off the wings, and a fainter shock cone around it.
 * Both are open shells seen edge-on, so they are brightest along their outline, with streaks of hotter gas racing back. Orange where the air is densest, violet where it cools. */
const VS = /* glsl */`attribute vec2 aQ; varying vec2 vQ; varying vec3 vN, vV; void main(){ vQ = aQ; vec4 v = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = -v.xyz; gl_Position = projectionMatrix * v; }`;
const FS = /* glsl */`uniform sampler2D t; uniform float uT, uK, uSeed, uIn; varying vec2 vQ; varying vec3 vN, vV;
  void main(){ float e = 1. - abs(dot(normalize(vN), normalize(vV))), z = vQ.y, a = vQ.x; vec2 q = vec2(a * 3., z * .30 - uT * 2.7 + uSeed);
    float n = texture2D(t, q).b, n2 = texture2D(t, vec2(a * 9., z * .7 - uT * 5.1)).g, n3 = texture2D(t, vec2(a * 2. + .3, z * .12 - uT * 1.3)).r;
    float rim = pow(e, mix(3.6, 2.6, uIn)), fil = smoothstep(.50, .86, n * .62 + n2 * .48), body = (rim * (.60 + 1.1 * n3) + fil * (.05 + .55 * e * e)) * smoothstep(1., .30 + .35 * n3, z) * smoothstep(0., .015, z);
    float hot = exp(-z * mix(2.4, 2.9, uIn)); vec3 c = mix(vec3(.50, .10, 1.45), vec3(3.0, .58, .05), clamp(hot * 1.7 + (n - .5) * .6, 0., 1.)) + vec3(3.2, 1.5, .5) * pow(hot, 5.) + vec3(1.0, .35, .9) * fil * .25;
    gl_FragColor = vec4(c * body * uK * mix(.30, .62, uIn), 1.); }`;
/** pts: [x, z] along the leading edge from the nose back. flat: height over width. fan: how far the shell drifts outwards behind the edge. */
function shell(pts, flat, fan, len, drop) {
  const P = [], Q = [], I = [], NA = 40, NZ = 26, z0 = pts[0][1], at = z => { let x = pts[pts.length - 1][0]; for (let i = 1; i < pts.length; i++) if (z < pts[i][1]) { const [xa, za] = pts[i - 1], [xb, zb] = pts[i]; x = xa + (xb - xa) * (z - za) / (zb - za); break; } return x; };
  for (let j = 0; j <= NA; j++) for (let i = 0; i <= NZ; i++) { const a = j / NA * 6.28318, u = Math.pow(i / NZ, 1.5), z = z0 + u * len, r = at(z) * 1.05 + .10 + u * len * fan, c = Math.cos(a), s = Math.sin(a), th = Math.min(r, .75 + r * flat); P.push(c * r, s * th + drop, z - .35); Q.push(j / NA, u); }
  for (let j = 0; j < NA; j++) for (let i = 0; i < NZ; i++) { const a = j * (NZ + 1) + i, b = a + NZ + 1; I.push(a, b, a + 1, a + 1, b, b + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(Q, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
export class Plasma {
  constructor(p) {
    const edge = [[0, -12], [.5, -10.6], [1, -8.86], [1.5, -6.9], [2, -5.25], [2.5, -3.24], [3, -.85], [3.5, 1.9], [5.59, 5.1]], cone = [[0, -12.4], [7.4, 18]], mat = (i, seed) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: TEX.noise }, uT: U.time, uK: { value: 0 }, uSeed: { value: seed }, uIn: { value: i } }, vertexShader: VS, fragmentShader: FS });
    this.in = new THREE.Mesh(shell(edge, .13, .035, 30, -.15), mat(1, .1)); this.out = new THREE.Mesh(shell(cone, .62, .02, 34, 0), mat(0, .6)); this.root = new THREE.Group(); this.root.add(this.out, this.in); for (const m of [this.in, this.out]) { m.renderOrder = 7; m.frustumCulled = false; } this.root.visible = false; p.model.root.add(this.root); this.p = p; this.k = 0;
  }
  update(dt) {
    const p = this.p, want = smooth(.02, .55, p.hyp || 0) * (p.alive ? 1 : 0); this.k += (want - this.k) * damp(3, dt); const on = this.k > .004; if (on !== this.root.visible) this.root.visible = on; if (!on) return; const f = this.k * (.92 + .08 * Math.sin(U.time.value * 47)), cam = G.camera.position.distanceTo(p.pos); this.in.material.uniforms.uK.value = f; this.out.material.uniforms.uK.value = f * clamp(cam / 22, .25, 1);
  }
}
