import * as THREE from 'three';
import { G, U, rand, rng } from './state.js';
import { TEX } from './textures.js';

export const SUN = new THREE.Vector3(-.62, .235, -.75).normalize();
const f = v => v.toFixed(5);
// One scattering function drives the sky dome, the reflections AND the distance haze, so the horizon never shows a seam.
export const SKY_GLSL = /* glsl */`
#ifndef WS_SKY
#define WS_SKY
const vec3 WS_SUN = vec3(${f(SUN.x)}, ${f(SUN.y)}, ${f(SUN.z)});
vec3 wsSky(vec3 d){
  float h = max(d.y, 0.0), s = max(dot(d, WS_SUN), 0.0);
  float side = dot(normalize(d.xz + 1e-5), normalize(WS_SUN.xz)) * .5 + .5;
  vec3 hor = mix(vec3(.13,.18,.27), vec3(.60,.38,.26), side*side);
  vec3 mid = mix(vec3(.05,.095,.185), vec3(.16,.2,.3), side);
  vec3 c = mix(hor, mid, smoothstep(0.0, .22, h));
  c = mix(c, vec3(.012,.03,.08), smoothstep(.1, .8, h));
  float band = exp(-h * 6.0);
  c += vec3(1.0,.40,.13) * pow(s, 5.0) * band * .55;
  c += vec3(1.0,.58,.28) * pow(s, 40.0) * .55;
  return c;
}
float wsHaze(vec3 off, float camY){
  float d = length(off), y = max(camY + off.y * .5, 0.0);
  float t = d * 7.2e-5 * exp(-y / 3800.0);
  return 1.0 - exp(-t * sqrt(t) * 1.25);
}
vec3 wsApplyHaze(vec3 c, vec3 off, float camY){
  vec3 d = normalize(off); d.y = max(d.y, .015);
  return mix(c, wsSky(normalize(d)), wsHaze(off, camY));
}
#endif
`;
/** Replaces the stock fog so every built-in material gets directional sun-lit haze. Call before compiling anything. */
export function installHaze() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vHazeOff;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vHazeOff = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\n varying vec3 vHazeOff;\n' + SKY_GLSL + '\n#endif';
  C.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = wsApplyHaze(gl_FragColor.rgb, vHazeOff, cameraPosition.y);\n#endif';
}
const HAZE = 7.2e-5; // shared by scene.fog and every custom shader
function domeMaterial(disc) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, uniforms: { tN: { value: TEX.puff }, uT: U.time },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: SKY_GLSL + /* glsl */`
    varying vec3 vD; uniform sampler2D tN; uniform float uT;
    float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
    float vn(vec2 p){ vec2 i=floor(p),q=fract(p); q=q*q*(3.-2.*q); return mix(mix(hh(i),hh(i+vec2(1,0)),q.x),mix(hh(i+vec2(0,1)),hh(i+1.),q.x),q.y); }
    float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=vn(p)*a; p=p*2.03+7.1; a*=.5; } return s; }
    void main(){
      vec3 d = normalize(vD); vec3 c = wsSky(d);
      if (d.y > .02) { // high cirrus, lit from below by the low sun
        vec2 p = d.xz / (d.y + .12);
        float k = smoothstep(.5, .85, fb(p * vec2(1.1, 2.6) + uT * .002)) * smoothstep(.02, .25, d.y);
        float s = max(dot(d, WS_SUN), 0.);
        c = mix(c, vec3(.34,.27,.29) + vec3(1.0,.5,.25) * pow(s, 4.) * .9, k * .55);
        vec2 g = d.xz / (1. + d.y) * 260.; vec2 id = floor(g); float r = hh(id);
        vec2 q = fract(g) - .5; c += step(.993, r) * smoothstep(.2, .0, length(q)) * smoothstep(.25, .7, d.y) * (1. - k) * .8;
      }
      ${disc ? 'float s2 = dot(d, WS_SUN); c += vec3(1.,.72,.42) * smoothstep(.99955, .99985, s2) * 26.;' : 'c += vec3(1.,.62,.34) * smoothstep(.985, .998, dot(d, WS_SUN)) * 7.;'}
      gl_FragColor = vec4(c, 1.);
    }`,
  });
}
export function buildSky(q) {
  const geo = new THREE.SphereGeometry(1, 48, 32);
  // Bake the same sky into a prefiltered environment map for image-based lighting.
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), domeMaterial(false)));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(.03, .035, .045) }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -1.2; envScene.add(floor);
  const pm = new THREE.PMREMGenerator(G.renderer);
  G.scene.environment = pm.fromScene(envScene, .01, .1, 100).texture; pm.dispose();
  G.scene.environmentIntensity = 1.1;
  const dome = new THREE.Mesh(geo, domeMaterial(true)); dome.frustumCulled = false; dome.renderOrder = -100; G.scene.add(dome);
  G.scene.fog = new THREE.FogExp2(0x8d7f78, HAZE); // exponential haze; its flat colour is replaced per direction by the scattering function above
  buildClouds(q);
}
function buildClouds(q) {
  const r = rng(77), puffs = [], banks = Math.floor(64 * q.clouds);
  for (let i = 0; i < banks; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 19000, cx = Math.cos(a) * d, cz = Math.sin(a) * d, cy = 1900 + r() * 1700, L = 500 + r() * 900, n = 8 + r() * 9 | 0;
    for (let k = 0; k < n; k++) {
      const t = r() * 2 - 1, up = r() * (1 - t * t);
      puffs.push(cx + t * L, cy + up * 330, cz + (r() - .5) * L * .8, (330 + r() * 420) * (1.1 - Math.abs(t) * .5), r() * 6.283, .35 + up * .65);
    }
  }
  // Draw far puffs first from the centre of the map; good enough for soft, similar-coloured shapes.
  const N = puffs.length / 6, g = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(2, 2);
  g.index = pl.index; g.setAttribute('position', pl.attributes.position); g.instanceCount = N;
  const P = new Float32Array(N * 4), S = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { P.set(puffs.slice(i * 6, i * 6 + 4), i * 4); S.set(puffs.slice(i * 6 + 4, i * 6 + 6), i * 2); }
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('aS', new THREE.InstancedBufferAttribute(S, 2));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, uniforms: { t: { value: TEX.puff }, uT: U.time },
    vertexShader: /* glsl */`attribute vec4 aP; attribute vec2 aS; varying vec2 vU; varying vec3 vO; varying float vA,vL; varying vec2 vS; uniform float uT;
      void main(){ vec3 w = aP.xyz + vec3(uT * 6., 0., uT * 2.); w.x = mod(w.x + 20000., 40000.) - 20000.;
        float c = cos(aS.x), s = sin(aS.x); vec2 q = position.xy; vU = q * .5 + .5; vec2 rq = mat2(c, s, -s, c) * q; rq.y *= .62;
        vec4 mv = viewMatrix * vec4(w, 1.); vS = rq; vL = aS.y;
        vO = w - cameraPosition; float d = length(vO); vA = smoothstep(aP.w * .35, aP.w * 1.6, d) * smoothstep(19000., 14000., d);
        mv.xy += rq * aP.w; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: SKY_GLSL + /* glsl */`uniform sampler2D t; varying vec2 vU; varying vec3 vO; varying float vA,vL; varying vec2 vS;
      void main(){ vec4 k = texture2D(t, vU); float a = k.r * vA * .5; if (a < .004) discard;
        vec3 d = normalize(vO); float s = max(dot(d, WS_SUN), 0.);
        float lit = clamp(vS.y * .5 + .35 + vL * .4 + (k.g - .5) * .5, 0., 1.);
        vec3 c = mix(vec3(.075,.09,.13), vec3(.62,.44,.36), lit * lit);
        c += vec3(1.,.55,.28) * (pow(s, 6.) * .8 + pow(s, 60.) * 1.6) * (1. - k.r * .55);
        gl_FragColor = vec4(wsApplyHaze(c, vO, cameraPosition.y), a); }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; G.scene.add(mesh);
}
