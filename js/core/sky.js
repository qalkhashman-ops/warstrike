import * as THREE from 'three';
import { G, U } from './state.js';

/* The sky was computed offline: Rayleigh scattering, desert dust, ozone and multiple scattering for one late-afternoon sun.
 * `world/sky.bin` holds the result for the dome. A small fit of the same data colours the haze, so far ridges melt into the exact sky behind them. */
export const SUN = new THREE.Vector3(-.81487, .34123, .46855).normalize();
export const SUN_RGB = [8.7, 7.35, 5.75], SKY_RGB = [.105, .165, .29]; // direct irradiance, mean sky radiance
const f = v => v.toFixed(5);
export const SKY_GLSL = /* glsl */`
#ifndef WS_SKY
#define WS_SKY
const vec3 WS_SUN = vec3(${f(SUN.x)}, ${f(SUN.y)}, ${f(SUN.z)});
const vec3 WS_SUNC = vec3(${SUN_RGB.map(f)}), WS_AMB = vec3(${SKY_RGB.map(f)});
vec3 wsSky(vec3 d){
  float y = clamp(d.y, 0.0, .55), s = sqrt(y), x = dot(d.xz, WS_SUN.xz) / (max(length(d.xz), 1e-4) * ${f(Math.hypot(SUN.x, SUN.z))}), c = dot(d, WS_SUN) - 1.0, x2 = x * x;
  vec3 r = vec3(.6487,.6640,.5666) + x * vec3(.1463,.0866,.0310) + x2 * vec3(.4606,.4847,.3987)
    + s * (vec3(-1.2460,.3552,1.8214) + x * vec3(-.5799,-.2727,-.0244) + x2 * vec3(-.8653,-.7501,-.4075) + y * vec3(1.7345,4.4968,3.8593))
    + y * (vec3(-.5278,-4.6815,-5.8664) + x * vec3(.3966,.1619,.0268)) + vec3(.38,.2486,.1328) * exp(c * 7.0);
  return max(r, vec3(.02)) * vec3(.97, 1.0, 1.06);
}
// Optical depth of dust-laden air whose density falls off with height.
float wsTau(vec3 off, float camY){ float H = 2300.0, a = max(camY, 0.0) / H, b = max(camY + off.y, 0.0) / H, k = b - a; float m = abs(k) < .01 ? exp(-a) : (exp(-a) - exp(-b)) / k; return length(off) * 2.35e-5 * m; }
float wsHaze(vec3 off, float camY){ return 1.0 - exp(-wsTau(off, camY)); }
vec3 wsApplyHaze(vec3 c, vec3 off, float camY){ vec3 T = exp(-wsTau(off, camY) * vec3(.82, 1.0, 1.28)); vec3 d = normalize(off); d.y = max(d.y, 0.0); return c * T + wsSky(d) * (1.0 - T); }
// Sunlight, blue skylight and light bounced off the desert.
vec3 wsLight(vec3 alb, vec3 n, float sun, float ao){ float l = max(dot(n, WS_SUN), 0.0) * sun; return alb * (WS_SUNC * (l * .31831) + (WS_AMB * (.62 + .38 * n.y) * 1.4 + vec3(.135, .098, .062) * (.62 - .38 * n.y)) * ao); }
uniform sampler2D tCl;
float wsCloud(vec3 w){ vec2 u = (w.xz + WS_SUN.xz / WS_SUN.y * -w.y) / 61440.0 + .5; return 1.0 - texture2D(tCl, u).r * .72; }
#endif
`;
export const CLOUD_SHADOW = { value: null };
/** Replaces the stock fog so every built-in material fades into the sky behind it. Call before compiling anything. */
export function installHaze() {
  const C = THREE.ShaderChunk, G2 = SKY_GLSL.replace(/uniform sampler2D tCl;[\s\S]*?\n#endif/, '\n#endif');
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vHazeOff;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vHazeOff = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\n varying vec3 vHazeOff;\n' + G2 + '\n#endif';
  C.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = wsApplyHaze(gl_FragColor.rgb, vHazeOff, cameraPosition.y);\n#endif';
}
function domeMaterial(lut, disc) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, uniforms: { tS: { value: lut }, tCl: CLOUD_SHADOW, uT: U.time },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: SKY_GLSL + /* glsl */`
    varying vec3 vD; uniform sampler2D tS; uniform float uT;
    float hh(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
    float vn(vec2 p){ vec2 i=floor(p),q=fract(p); q=q*q*(3.-2.*q); return mix(mix(hh(i),hh(i+vec2(1,0)),q.x),mix(hh(i+vec2(0,1)),hh(i+1.),q.x),q.y); }
    float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=vn(p)*a; p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; a*=.5; } return s; }
    void main(){
      vec3 d = normalize(vD); float e = asin(clamp(d.y, -1., 1.)), ca = dot(normalize(d.xz + 1e-6), normalize(WS_SUN.xz));
      vec3 c = texture2D(tS, vec2(acos(clamp(ca, -1., 1.)) / 3.14159 * .984 + .008, .2 + .8 * sqrt(max(e, 0.) / 1.5708))).rgb * vec3(.97, 1., 1.06);
      c = mix(wsSky(vec3(d.x, max(d.y, 0.), d.z)), c, smoothstep(.0, .07, d.y));
      float s = max(dot(d, WS_SUN), 0.);
      if (d.y > .03) { // thin ice cloud, stretched by the wind
        vec2 p = d.xz / (d.y + .10) * .8; float q = fb(p * vec2(.55, 1.6) + 3.7), k = smoothstep(.46, .86, fb(p * vec2(1.3, 4.2) + q * 2.6)) * smoothstep(.42, .7, fb(p * .55 + 9.)) * smoothstep(.03, .22, d.y);
        c = mix(c, c * .55 + vec3(.66, .64, .62) + WS_SUNC * .10 * pow(s, 9.), k * .5);
      }
      ${disc ? 'c += WS_SUNC * (smoothstep(.99993, .99998, s) * 34. + pow(s, 900.) * .55 + pow(s, 90.) * .06);' : 'c += WS_SUNC * smoothstep(.992, .999, s) * 1.6;'}
      gl_FragColor = vec4(c, 1.);
    }`,
  });
}
export async function buildSky() {
  const meta = await (await fetch('world/sky.json')).json(), lut = new THREE.DataTexture(new Uint16Array(await (await fetch('world/sky.bin')).arrayBuffer()), meta.w, meta.h, THREE.RGBAFormat, THREE.HalfFloatType);
  lut.minFilter = lut.magFilter = THREE.LinearFilter; lut.needsUpdate = true;
  // The same sky, prefiltered, lights and reflects in every metal and glass surface.
  const env = new THREE.Scene(); env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), domeMaterial(lut, false)));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9.8, 40), new THREE.ShaderMaterial({ toneMapped: false, vertexShader: 'varying float r; void main(){ r = length(position.xy) / 9.8; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float r; void main(){ gl_FragColor = vec4(mix(vec3(.40, .29, .185), vec3(.66, .64, .56), smoothstep(.25, 1., r)), 1.); }' }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.6; env.add(floor);
  const pm = new THREE.PMREMGenerator(G.renderer); G.scene.environment = pm.fromScene(env, .008, .1, 100).texture; pm.dispose(); G.scene.environmentIntensity = 1;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), domeMaterial(lut, true)); dome.frustumCulled = false; dome.renderOrder = 1; dome.material.depthTest = true; dome.material.depthFunc = THREE.LessEqualDepth; G.scene.add(dome); // drawn after the ground, so hidden sky costs nothing
  G.scene.fog = new THREE.FogExp2(0x9fb0bd, 1e-5); // only switches the haze on; the maths lives in the shader above
}
