import * as THREE from 'three';
import { G, U } from '../core/state.js';
import { TEX } from '../core/textures.js';
/* Laser beams: thin ribbons that always face the camera, with a white core and a blue glow. A beam lives for one frame; whoever fires keeps asking for it. */
const MAX = 12, A = new THREE.Vector3();
export class Beams {
  constructor() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); for (const q of [this.a, this.b]) q.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: U.time, t: { value: TEX.noise }, uPx: { value: .001 } },
      vertexShader: /* glsl */`attribute vec4 iA, iB; uniform float uPx; varying vec3 vQ; varying float vP, vL;
        void main(){ vec3 a = iA.xyz, b = iB.xyz, c = mix(a, b, position.y), v = c - cameraPosition, d = b - a; float l = length(d), z = max(length(v), .1), w = max(iA.w, z * uPx * 4.); vec3 s = normalize(cross(d, v) + vec3(1e-5)); vQ = vec3(position.x, position.y * l, iA.w / w); vL = l; vP = iB.w; gl_Position = projectionMatrix * viewMatrix * vec4(c + s * position.x * w, 1.); }`,
      fragmentShader: /* glsl */`uniform sampler2D t; uniform float uT; varying vec3 vQ; varying float vP, vL;
        void main(){ float x = abs(vQ.x), n = texture2D(t, vec2(vQ.y * .004 - uT * 6., .37)).b, f = .82 + .3 * n + .1 * sin(uT * 90.), core = exp(-x * x * 90.), glow = pow(max(1. - x, 0.), 3.), e = smoothstep(0., 3., vQ.y) * smoothstep(0., 6., vL - vQ.y + 4.);
          gl_FragColor = vec4((vec3(9., 11., 13.) * core + vec3(.35, 1.5, 4.6) * glow) * f * e * vP * mix(.55, 1., vQ.z), 1.); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.visible = false; this.n = 0; G.scene.add(this.mesh);
  }
  /** From a to b, w metres wide with its glow, p: strength. */
  add(a, b, w = .9, p = 1) { if (this.n >= MAX) return; const i = this.n++ * 4, x = this.a.array, y = this.b.array; x[i] = a.x; x[i + 1] = a.y; x[i + 2] = a.z; x[i + 3] = w; y[i] = b.x; y[i + 1] = b.y; y[i + 2] = b.z; y[i + 3] = p; }
  /** Called once per frame, after everybody has fired. */
  flush() { const n = this.n; this.n = 0; this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0; if (n) { this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.material.uniforms.uPx.value = 2 * Math.tan(G.camera.fov * .00873) / innerHeight; } }
}
