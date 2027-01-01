import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { G, U } from './state.js';

/* The sky was computed offline: Rayleigh scattering, aerosol, ozone and multiple scattering for one low, warm sun, once in clean air and once in thick haze.
 * `world/sky.bin` holds both domes. A small fit of the same data colours the haze, so far ridges melt into the exact sky behind them.
 * Everything the weather changes sits in one array of numbers, WX, which every shader in the game shares. js/world/weather.js fills it in each frame. */
export const SUN = new THREE.Vector3(-.81487, .34123, .46855).normalize();
export const NW = 23, WX = { value: new Float32Array(NW * 4) }, FIT = 8;
// 0 sunlight, 1 skylight (w: overcast above), 2 light bounced off the ground (w: wetness), 3 haze density, 1/height, mist density, 1/height
// 20 tint of the sky (w: night)   21 glow round a low sun (w: stars)
// 22 how the tint changes from the horizon up
// 4 mist floor at the camera, rain, lightning, disc of the sun   5 lightning x, z, 1/radius, cloud shadow   6 cloud base, top, screen width, height   7 haze colour bias, sunlight at the camera   8.. sky fit   19 cloud drift
export const wx = (i, x, y, z, w) => { const a = WX.value; i *= 4; if (x !== undefined) a[i] = x; if (y !== undefined) a[i + 1] = y; if (z !== undefined) a[i + 2] = z; if (w !== undefined) a[i + 3] = w; };
export const CLOUD_SHADOW = { value: null }, VALLEY = { value: null }, CLOUD_VIEW = { value: null }, CLOUD_DIST = { value: null };
/** Spread into the uniforms of every shader that uses SKY_GLSL. */
export const SKYU = { uWx: WX, tCl: CLOUD_SHADOW, tVal: VALLEY, tCv: CLOUD_VIEW, tCd: CLOUD_DIST };
const f = v => v.toFixed(5);
export const SKY_GLSL = /* glsl */`
#ifndef WS_SKY
#define WS_SKY
uniform vec4 uWx[${NW}];
const vec3 WS_SUN = vec3(${f(SUN.x)}, ${f(SUN.y)}, ${f(SUN.z)});
#define WS_SUNC uWx[0].rgb
#define WS_AMB uWx[1].rgb
#define WS_BNC uWx[2].rgb
#define WS_WET uWx[2].w
#define WS_RAIN uWx[4].y
#define WS_HERE uWx[7].w
#define WS_NIGHT uWx[20].w
vec3 wsSky(vec3 d){
  float y = clamp(d.y, 0.0, .57), s = sqrt(y), x = dot(d.xz, WS_SUN.xz) / (max(length(d.xz), 1e-4) * ${f(Math.hypot(SUN.x, SUN.z))}), c = dot(d, WS_SUN) - 1.0, x2 = x * x;
  vec3 r = uWx[8].rgb + x * uWx[9].rgb + x2 * uWx[10].rgb + s * (uWx[11].rgb + x * uWx[12].rgb + x2 * uWx[13].rgb + y * uWx[16].rgb) + y * (uWx[14].rgb + x * uWx[15].rgb) + uWx[17].rgb * exp(c * 7.0) + uWx[18].rgb * exp(c * 40.0);
  r *= mix(vec3(1.), uWx[22].rgb, min(s * 2., 1.)); return max(r, vec3(.012 - .011 * WS_NIGHT)) + uWx[21].rgb * (exp(c * 2.6) * exp(-y * 7.0) + .55 * exp(c * 14.0));
}
// Two layers of air: haze that thins out slowly with height, and mist that lies in the valleys.
float wsLay(float a, float b){ float k = b - a; return abs(k) < .01 ? exp(-a) : (exp(-a) - exp(-b)) / k; }
#ifdef WS_VALLEY
uniform sampler2D tVal;
float wsMist(vec3 off, float camY){ if (uWx[3].z <= 0.) return 0.; vec3 w = cameraPosition + off; vec2 v = texture2D(tVal, w.xz / 61440.0 + .5).rg; float fl = mix(uWx[4].x, v.r, .72); return length(off) * uWx[3].z * mix(.35, 1.45, v.g) * wsLay(max(camY - fl, 0.) * uWx[3].w, max(w.y - v.r, 0.) * uWx[3].w); }
#else
float wsMist(vec3 off, float camY){ return length(off) * uWx[3].z * wsLay(max(camY - uWx[4].x, 0.) * uWx[3].w, max(camY + off.y - uWx[4].x, 0.) * uWx[3].w); }
#endif
float wsTau(vec3 off, float camY){ return length(off) * uWx[3].x * wsLay(max(camY, 0.) * uWx[3].y, max(camY + off.y, 0.) * uWx[3].y); }
float wsHaze(vec3 off, float camY){ return 1.0 - exp(-wsTau(off, camY) - wsMist(off, camY)); }
vec3 wsApplyHaze(vec3 c, vec3 off, float camY){ vec3 T = exp(-wsTau(off, camY) * uWx[7].rgb - wsMist(off, camY)); vec3 d = normalize(off); d.y = max(d.y, 0.0); return c * T + (wsSky(d) + uWx[4].z * vec3(.05, .06, .08)) * (1.0 - T); }
// Air changes so slowly from place to place that big surfaces work it out at their corners only; in between it is blended. Same picture, much less work per pixel.
#define WS_AIR_V(w) { vec3 o_ = (w) - cameraPosition; vHT = exp(-wsTau(o_, cameraPosition.y) * uWx[7].rgb - wsMist(o_, cameraPosition.y)); vec3 d_ = normalize(o_); d_.y = max(d_.y, 0.); vHS = (wsSky(d_) + uWx[4].z * vec3(.05, .06, .08)) * (1. - vHT); }
// Sunlight, skylight and light bounced off the land.
vec3 wsLight(vec3 alb, vec3 n, float sun, float ao){ float l = max(dot(n, WS_SUN), 0.0) * sun; return alb * (WS_SUNC * (l * .31831) + (WS_AMB * (.62 + .38 * n.y) * 1.4 + WS_BNC * (.62 - .38 * n.y)) * ao); }
uniform sampler2D tCl;
float wsCloud(vec3 w){ vec2 u = (w.xz + WS_SUN.xz / WS_SUN.y * (uWx[6].x - w.y)) / 61440.0 + .5 + uWx[19].xy; return 1.0 - texture2D(tCl, u).r * uWx[5].w * (1. - smoothstep(uWx[6].x, uWx[6].y, w.y)); }
#ifdef WS_VEIL
uniform sampler2D tCv, tCd; // the clouds of this frame: how much of something \`dist\` metres away do they hide?
float wsVeilAt(vec2 u, float dist){ float a = 1. - texture2D(tCv, u).a; if (a < .01) return 0.; float d = texture2D(tCd, u).r / a * 1000.; return a * smoothstep(.55, 1.5, dist / max(d, 1.)); }
#define wsVeil(dist) wsVeilAt(gl_FragCoord.xy / uWx[6].zw, dist)
#endif
#endif
`;
/** The same without the parts that need their own pictures, for Three.js's own materials. */
export const AIR_GLSL = SKY_GLSL.replace(/uniform sampler2D tCl;[\s\S]*?\n#endif\n#endif/, '\n#endif');
/** Replaces the stock fog so every built-in material fades into the sky behind it. Call before compiling anything. */
export function installHaze() {
  const C = THREE.ShaderChunk, G2 = AIR_GLSL;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vHT, vHS;\n' + G2 + '\n#endif'; // jets, weapons and vehicles are small: the air in front of them is worked out at their corners
  C.fog_vertex = '#ifdef USE_FOG\n WS_AIR_V(cameraPosition + (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz)\n#endif';
  C.fog_pars_fragment = '#ifdef USE_FOG\n varying vec3 vHT, vHS;\n#endif';
  C.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = gl_FragColor.rgb * vHT + vHS;\n#endif';
  for (const k of ['basic', 'lambert', 'phong', 'standard', 'physical', 'toon', 'sprite', 'points', 'dashed']) if (THREE.ShaderLib[k]) THREE.ShaderLib[k].uniforms.uWx = WX; // copied by reference, so all materials read the same numbers
}
const MIXU = { value: 0 }, HIGH = { value: new THREE.Vector4() }; // haze share of the dome; ice cloud, contrails, seed
export const domeMix = (hazy, ice, trails, seed) => { MIXU.value = hazy; HIGH.value.set(ice, trails, seed, 0); };
const HIGHMAP = { value: null }, NOISE = /* glsl */`
    #define MILKY normalize(vec3(.35, .55, .76))
    float hh(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
    float vn(vec2 p){ vec2 i=floor(p),q=fract(p); q=q*q*(3.-2.*q); return mix(mix(hh(i),hh(i+vec2(1,0)),q.x),mix(hh(i+vec2(0,1)),hh(i+1.),q.x),q.y); }
    float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=vn(p)*a; p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; a*=.5; } return s; }
`;
/** Ice clouds, contrails and the Milky Way never move, and they were half the work of the sky. They are painted once per weather, as a map of the whole upper hemisphere, and looked up from then on. */
let highQuad;
function paintHigh() {
  const r = G.renderer, old = r.getRenderTarget(); if (!HIGHMAP.value) { const t = highQuad = { rt: new THREE.WebGLRenderTarget(2048, 2048, { format: THREE.RGFormat, depthBuffer: false }) }; HIGHMAP.value = t.rt.texture;
    t.q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { uH: HIGH }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `precision highp float; varying vec2 vUv; uniform vec4 uH;` + NOISE + /* glsl */`
      void main(){ vec2 e = vUv * 2. - 1., v = vec2(e.x + e.y, e.x - e.y) * .5; vec3 d = normalize(vec3(v.x, max(1. - abs(v.x) - abs(v.y), 0.), v.y));
        vec2 p = d.xz / (d.y + .10) * .8; float q = fb(p * vec2(.55, 1.6) + 3.7 + uH.z), k = smoothstep(.46, .86, fb(p * vec2(1.3, 4.2) + q * 2.6)) * smoothstep(.42, .7, fb(p * .55 + 9. + uH.z)) * smoothstep(.03, .22, d.y) * uH.x; // stretched by the high wind
        for (int i = 0; i < 4; i++) { float h = float(i) * 2.39 + uH.z * 7., an = h * 1.7; vec2 t = vec2(cos(an), sin(an)); float a = dot(p, t) , b = dot(p, vec2(-t.y, t.x)) - (hh(vec2(h, 3.)) - .5) * 5., age = clamp((a + 3. + hh(vec2(h, 7.)) * 3.) * .16, 0., 1.), w = mix(.008, .085, age * age); b += (vn(vec2(a * 1.7, h)) - .5) * .12 * age + (vn(vec2(a * 7., h + 3.)) - .5) * .05 * age; // torn by the wind as it ages
          k = max(k, uH.y * exp(-pow(b / (w * .48), 2.)) * mix(.95, .26, age) * smoothstep(.02, .06, age) * mix(1., smoothstep(.22, .78, vn(vec2(a * 6., b * 9. + h)) * .6 + vn(vec2(a * 19., b * 30.)) * .5), .35 + .6 * age) * smoothstep(.04, .2, d.y) * smoothstep(1., .72, age)); }
        float x = dot(d, MILKY), band = exp(-pow(x * 3.2, 2.)), mw = band * (.35 + .9 * fb(vec2(atan(d.x, d.z) * 3., x * 7.) + 4.)); gl_FragColor = vec4(clamp(k, 0., 1.), mw / 1.25, 0., 1.); }` })); }
  r.setRenderTarget(highQuad.rt); highQuad.q.render(r); r.setRenderTarget(old);
}
function domeMaterial(lut, disc) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, uniforms: { tS: { value: lut }, ...SKYU, tHigh: HIGHMAP, uT: U.time, uM: MIXU },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: SKY_GLSL + NOISE + /* glsl */`
    varying vec3 vD; uniform sampler2D tS, tHigh; uniform float uT, uM;
    void main(){
      vec3 d = normalize(vD); float e = asin(clamp(d.y, -1., 1.)), ca = dot(normalize(d.xz + 1e-6), normalize(WS_SUN.xz)), toSun = dot(d, WS_SUN), grey = max(uWx[1].w, WS_NIGHT), own = smoothstep(.0, .07, d.y) * (1. - grey); vec3 c = vec3(0.);
      if (own > 0.) { vec2 u = vec2(acos(clamp(ca, -1., 1.)) / 3.14159 * .984 + .008, clamp((.2 + .8 * sqrt(max(e, 0.) / 1.5708)) * .5, .006, .494)); c = mix(texture2D(tS, u).rgb, texture2D(tS, u + vec2(0., .5)).rgb, uM) * uWx[20].rgb * mix(vec3(1.), uWx[22].rgb, min(sqrt(clamp(d.y, 0., .57)) * 2., 1.)) + uWx[21].rgb * (exp((toSun - 1.) * 2.6) * exp(-max(d.y, 0.) * 7.) + .55 * exp((toSun - 1.) * 14.)); }
      if (own < 1.) c = mix(wsSky(vec3(d.x, max(d.y, 0.), d.z)), c, own); float s = max(toSun, 0.);
      if (d.y > .02) { vec2 v = d.xz / (abs(d.x) + abs(d.y) + abs(d.z)); vec2 hi = texture2D(tHigh, vec2(v.x + v.y, v.x - v.y) * .5 + .5).rg;
        if (uWx[1].w < .95 && hi.r > 0.) c = mix(c, c * .55 + WS_SUNC * vec3(.074, .083, .112) * mix(vec3(1.), vec3(1.15, .85, .7), step(.01, uWx[21].r)) * (1. - .35 * WS_NIGHT) + WS_SUNC * .10 * pow(s, 9.), hi.r * .5 * (1. - uWx[1].w)); // ice cloud and the trails of airliners
        if (uWx[21].w > .01) { // stars, thicker along the Milky Way
          float band = exp(-pow(dot(d, MILKY) * 3.2, 2.)), mw = hi.g * 1.25; vec3 st = vec3(.020, .024, .040) * mw * mw * 1.6, ad = abs(d); vec2 q = ad.y > ad.x && ad.y > ad.z ? d.xz / d.y : ad.x > ad.z ? d.yz / d.x + 7. : d.xy / d.z + 13.;
          for (int i = 0; i < 2; i++) { vec2 g = q * (i == 0 ? 60. : 125.), id = floor(g); float m = hh(id + 5.1), sz = clamp(fwidth(g.x) * .8, .045, .12); if (m < (i == 0 ? .90 : .84) - band * .22) continue; vec2 o = vec2(hh(id + 1.7), hh(id + 9.2)); float r = length(fract(g) - .2 - o * .6); if (r < sz) st += smoothstep(sz, 0., r) * mix(vec3(.75, .85, 1.25), vec3(1.25, 1., .75), hh(id + 3.3)) * pow(fract(m * 57.), 3.) * (i == 0 ? 2.6 : .9) * (.8 + .2 * sin(uT * 5. + m * 90.)); }
          c += st * uWx[21].w * smoothstep(.02, .25, d.y); } }
      if (s > .93) { float vis = uWx[4].w; if (WS_NIGHT > .5) { vis *= .92; if (s > .9997) { vec3 mr = normalize(cross(WS_SUN, vec3(0., 1., 0.))); vec2 mp = vec2(dot(d, mr), dot(d, cross(mr, WS_SUN))); vis *= (.55 + .75 * smoothstep(.25, .75, fb(mp * 230. + 3.))) / .92; } } // the moon has seas
        ${disc ? 'c += WS_SUNC * vis * (smoothstep(.99993, .99998, s) * 34. + pow(s, 900.) * .55 + pow(s, 90.) * .06);' : 'c += WS_SUNC * vis * smoothstep(.992, .999, s) * 1.6;'} }
      c += uWx[4].z * vec3(.05, .06, .08); c *= 1. + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) * vec3(.016, .016, .031); /* the picture keeps six bits of each step in brightness: a little grain hides them */ gl_FragColor = vec4(c, 1.);
    }`,
  });
}
export let SKYDATA = null; let env, envLut, envRT, pmg;
/** The sky, prefiltered: it lights and reflects in every metal and glass surface. Redone when the weather changes. */
export function skyEnvironment() {
  paintHigh();
  if (!env) {
    env = new THREE.Scene(); env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), domeMaterial(envLut, false)));
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9.8, 40), new THREE.ShaderMaterial({ toneMapped: false, uniforms: { uWx: WX }, vertexShader: 'varying float r; void main(){ r = length(position.xy) / 9.8; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying float r; uniform vec4 uWx[${NW}]; void main(){ gl_FragColor = vec4(mix(uWx[2].rgb * 1.5 + uWx[1].rgb * .12 + vec3(.05, .032, .016) * uWx[20].w, uWx[8].rgb, smoothstep(.25, 1., r)), 1.); }` }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -.6; env.add(floor);
  }
  pmg ??= new THREE.PMREMGenerator(G.renderer); const rt = pmg.fromScene(env, .008, .1, 100); G.scene.environment = rt.texture; envRT?.dispose(); envRT = rt; G.scene.environmentIntensity = 1;
}
export async function buildSky() {
  SKYDATA = await (await fetch('world/sky.json')).json(); const lut = envLut = new THREE.DataTexture(new Uint16Array(await (await fetch('world/sky.bin')).arrayBuffer()), SKYDATA.w, SKYDATA.h * 2, THREE.RGBAFormat, THREE.HalfFloatType);
  lut.minFilter = lut.magFilter = THREE.LinearFilter; lut.needsUpdate = true;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), domeMaterial(lut, true)); dome.frustumCulled = false; dome.renderOrder = 1; dome.material.depthTest = true; dome.material.depthFunc = THREE.LessEqualDepth; G.scene.add(dome); // drawn after the ground, so hidden sky costs nothing
  G.scene.fog = new THREE.FogExp2(0x9fb0bd, 1e-5); // only switches the haze on; the maths lives in the shader above
}
