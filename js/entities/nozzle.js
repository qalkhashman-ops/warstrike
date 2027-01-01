import * as THREE from 'three';
import { SKY_GLSL, SKYU, SUN } from '../core/sky.js';
import { TEX } from '../core/textures.js';
import { U } from '../core/state.js';
import { BORES } from '../aircraft/bores.js';

/* The inside of a jet engine, seen through the nozzle. One flat piece closes the opening, and its shader follows every line of sight into the pipe behind it:
 * overlapping petals, the seam at the throat, the drilled liner, and at the far end the flame holder in front of the turbine. It can never stick out of the nozzle, because there is nothing there to stick out.
 * uHeat: 0 cold, 1 full power without the burner. uBurn: the burner, 0-1. */
const VS = /* glsl */`varying vec3 vP, vC, vL; uniform vec3 uO; void main(){ vP = position - uO; vC = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz - uO; vL = normalize(transpose(mat3(modelMatrix)) * vec3(${SUN.x}, ${SUN.y}, ${SUN.z})); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FS = SKY_GLSL + /* glsl */`varying vec3 vP, vC, vL; uniform sampler2D t; uniform vec3 uR; uniform float uBox, uHeat, uBurn, uT, uSeed;
  float line(float x, float w){ float a = fwidth(x); return 1. - smoothstep(w, w + a * 1.5, abs(x)); }
  void main(){
    vec3 d = normalize(vP - vC); d.z = min(d.z, -1e-4); vec3 o = vec3(vP.xy / uR.xy, 0.), s = vec3(d.xy / uR.xy, d.z); float tw, back = -uR.z / d.z; vec2 n; bool flatSide = false;
    if (uBox > .5) { o.xy = clamp(o.xy, -.999, .999); vec2 g = mix(vec2(-1.), vec2(1.), step(0., s.xy)), k = (g - o.xy) / (s.xy + g * 1e-6); flatSide = k.y < k.x; tw = min(k.x, k.y); n = flatSide ? vec2(0., -g.y) : vec2(-g.x, 0.); }
    else { float l = length(o.xy); o.xy *= min(1., .999 / max(l, 1e-4)); float A = dot(s.xy, s.xy), B = dot(o.xy, s.xy), C = dot(o.xy, o.xy) - 1.; tw = A > 1e-7 ? (-B + sqrt(max(B * B - A * C, 0.))) / A : 1e6; }
    bool wall = tw < back; vec3 h = o + s * min(tw, back); float m = -h.z, z = m / uR.z, size = sqrt(uR.x * uR.y), ang = atan(h.y * uR.y, h.x * uR.x); vec3 alb, N, em; float ao;
    float far = exp(-m / size * .62), fl = textureLod(t, vec2(ang * .32 + uSeed, m * .35 + uT * 3.1), 0.).b;
    if (wall) {
      if (uBox < .5) n = -normalize(h.xy / uR.xy); N = vec3(n, .0);
      float around = uBox > .5 ? (flatSide ? h.x * uR.x : h.y * uR.y) / .135 : ang / 6.28318 * 30., throat = .34, f = fract(around), id = floor(around), odd = mod(id, 2.);
      float soot = textureLod(t, vec2(around * .11 + uSeed, m * .10), 0.).g, grain = texture2D(t, vec2(around * .5, m * 1.7)).r;
      if (z < throat) { // the petals: every second one lies under its neighbours
        alb = mix(vec3(.235, .215, .195), vec3(.175, .160, .148), odd) * (.55 + .75 * soot) * (.85 + .3 * grain); alb *= 1. - .66 * max(line(f, .03), line(f - 1., .03)); alb *= .72 + .28 * smoothstep(.0, .25, odd > .5 ? min(f, 1. - f) * 2. : 1.);
        alb = mix(alb, alb * vec3(.72, .78, 1.15), smoothstep(.55, 1., z / throat) * .7); // blued by the heat close to the throat
      } else { // the liner: a ring every few centimetres, rows of cooling holes
        float r = m / .085, q = fract(r), hole = length(vec2(fract(around * 2.) - .5, (q - .5) * 1.1)); alb = vec3(.205, .185, .160) * (.5 + .7 * soot) * (.70 + .42 * smoothstep(.0, .35, q)); alb *= 1. - .75 * (1. - smoothstep(.13, .13 + fwidth(r) * .8 + .03, hole)) * (1. - smoothstep(.15, .5, fwidth(r)));
      }
      alb *= 1. - .85 * line((z - throat) * uR.z, .014); ao = far * (.55 + .45 * smoothstep(0., .5, m / size));
      float w = smoothstep(.05, .95, z); em = vec3(1.5, .20, .022) * pow(uHeat, 4.) * w * w * .22; vec3 haze = mix(vec3(.95, .38, .38), vec3(.44, .36, .88), smoothstep(.38, .66, fl)); em += (haze * (.16 + 1.5 * w * w) + vec3(1.5, .42, .05) * (1. - smoothstep(.0, .30, z)) * .55) * uBurn * (.80 + .4 * fl) * (.80 + .20 * smoothstep(.02, .09, min(f, 1. - f))); // pink and violet fire, and the rim itself glowing orange
    } else {
      vec2 q = h.xy * uR.xy / size; if (uBox > .5) q = h.xy * mix(uR.xy / size, vec2(1.), .55); float r = length(q), a6 = abs(fract(ang / 6.28318 * 12.) - .5) / 12. * 6.28318 * r, bl = fract(ang / 6.28318 * 46. + r * 1.6);
      float gut = max(max(line(r - .78, .030), line(r - .47, .026)), line(a6 - .0, .020) * step(.20, r) * step(r, .93)), cone = 1. - smoothstep(.17, .17 + fwidth(r) * 1.5, r), duct = smoothstep(.93, .96, r);
      alb = mix(vec3(.050, .047, .044) * (.35 + .9 * bl), vec3(.20, .18, .16), max(gut, cone * (.55 + .45 * (1. - r / .17)))); alb = mix(alb, vec3(.07), duct) * (1. - .7 * uBurn); N = vec3(0., 0., 1.); ao = far * (1. - .5 * duct);
      float glow = (1. - duct) * (1. - gut * .72) * (1. - cone * .55); em = vec3(1.7, .24, .026) * pow(uHeat, 4.) * glow * (.30 + .55 * bl) * smoothstep(1., .35, r) * .62;
      float s1 = textureLod(t, vec2(q.x * .22 - q.y * .05 + uT * .33 + uSeed, q.y * .55 + uT * .09), 0.).b, s2 = textureLod(t, vec2(q.x * .14 + uT * .47, q.y * .9 - uT * .13 + uSeed), 0.).g; // soft clouds of fire drifting across
      em += mix(vec3(1.95, .78, .74), vec3(1.02, .84, 1.95), smoothstep(.34, .74, s1 * .75 + s2 * .45 - q.y * .20)) * (.62 + .80 * s2) * (1. - .05 * gut) * (1. - .35 * smoothstep(.55, 1., r)) * uBurn;
    }
    float sun = 0.; if (vL.z > .02) { vec2 e = h.xy + vL.xy / uR.xy * (m / vL.z); float g = uBox > .5 ? max(abs(e.x), abs(e.y)) : length(e); sun = smoothstep(1.03, .95, g) * max(dot(N, vL), 0.); } // the sun only reaches what it can see through the opening
    gl_FragColor = vec4(alb * (WS_SUNC * sun * .31831 + WS_AMB * 1.15 * ao) + em, 1.);
  }`;
const plates = {};
/** One engine seen from behind. `i` counts the exhausts of jet `id`. Null if the jet hides its exhaust. */
export function nozzleInside(id, i, shared) {
  const B = BORES[id], b = B?.n[i]; if (!b) return null;
  const g = plates[id + i] ??= (() => { const P = [b.c[0], b.c[1], -b.at], I = [], n = b.rim.length / 2; for (let k = 0; k < n; k++) { P.push(b.c[0] + b.rim[k * 2] * b.r[0] * 1.02, b.c[1] + b.rim[k * 2 + 1] * b.r[1] * 1.02, -b.at); I.push(0, k + 1, (k + 1) % n + 1); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeBoundingSphere(); return q; })();
  const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...SKYU, ...shared, t: { value: TEX.noise }, uT: U.time, uO: { value: new THREE.Vector3(b.c[0], b.c[1], -b.at) }, uR: { value: new THREE.Vector3(b.r[0], b.r[1], b.deep) }, uBox: { value: B.box }, uSeed: { value: i * .37 } }, vertexShader: VS, fragmentShader: FS, toneMapped: false }));
  return { mesh: o, b };
}
