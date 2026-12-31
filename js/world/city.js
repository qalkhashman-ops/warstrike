import * as THREE from 'three';
import { G, U, clamp, rand } from '../core/state.js';
import { SKY_GLSL, SKYU } from '../core/sky.js';
import { TEX } from '../core/textures.js';
import { W } from './data.js';
import { heightAt } from './terrain.js';

/* 10,000 buildings in a handful of draw calls. The facades are computed per pixel in metres: window bays, floors, mullions, stains.
 * type: 0 villa  1 mid-rise  2 glass box  3 stone tower  4 octagon  5 round tower  6 metal hall  7 tank  8 earth bunker  9 concrete  10 stack  11 mast
 * 12 house with a pitched roof  13 barn  14 bridge deck */
const GEO = [0, 0, 0, 0, 1, 2, 3, 2, 4, 0, 2, 2, 3, 3, 0], CS = 160; // spatial hash cell
let B = [], hash = new Map(); const groups = [], falling = [], V = new THREE.Vector3();
export const buildings = () => B;

function prism(n, cap = 1) { // unit footprint, height 0..1, with a facade coordinate that runs around the outside
  const P = [], Nn = [], F = [], I = []; const quad = (a, b, na, nb, u0, u1) => { const k = P.length / 3; P.push(a[0], 0, a[1], b[0], 0, b[1], b[0], 1, b[1], a[0], 1, a[1]); Nn.push(na[0], 0, na[1], nb[0], 0, nb[1], nb[0], 0, nb[1], na[0], 0, na[1]); F.push(u0, u1, u1, u0); I.push(k, k + 2, k + 1, k, k + 3, k + 2); };
  const pt = n === 4 ? [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]] : Array.from({ length: n }, (_, i) => { const a = (i + .5) / n * 6.28318, r = n === 8 ? .5412 : .5; return [Math.cos(a) * r, Math.sin(a) * r]; });
  for (let i = 0; i < n; i++) { const a = pt[i], b = pt[(i + 1) % n], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l = Math.hypot(...m), f = [m[0] / l, m[1] / l]; const sm = n > 8, la = Math.hypot(...a), lb = Math.hypot(...b); quad(a, b, sm ? [a[0] / la, a[1] / la] : f, sm ? [b[0] / lb, b[1] / lb] : f, n === 4 ? -.5 : i / n * 3.14, n === 4 ? .5 : (i + 1) / n * 3.14); }
  const k = P.length / 3; if (cap === 1) { for (const p of pt) { P.push(p[0], 1, p[1]); Nn.push(0, 1, 0); F.push(0); } for (let i = 1; i < n - 1; i++) I.push(k, k + i + 1, k + i); }
  if (cap === 2) { // pitched roof along z
    const q = [[-.5, 1, -.5], [.5, 1, -.5], [.5, 1, .5], [-.5, 1, .5], [0, 1.18, -.5], [0, 1.18, .5]], t = (a, b, c, nn) => { const m = P.length / 3; for (const e of [a, b, c]) { P.push(...q[e]); Nn.push(...nn); F.push(q[e][2]); } I.push(m, m + 1, m + 2); };
    const s = [.34, .94, 0], r = [-.34, .94, 0]; t(0, 3, 4, r); t(3, 5, 4, r); t(1, 4, 2, s); t(2, 4, 5, s); t(0, 4, 1, [0, 0, -1]); t(2, 5, 3, [0, 0, 1]); }
  return [P, Nn, F, I];
}
function mound() { const g = new THREE.SphereGeometry(.62, 20, 8, 0, 6.2832, 0, 1.5708), p = g.attributes.position, F = []; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / .62; p.setXYZ(i, clamp(p.getX(i) * 1.25, -.62, .62), Math.min(1, y * 1.35), clamp(p.getZ(i) * 1.25, -.62, .62)); F.push(0); } g.computeVertexNormals(); return [[...p.array], [...g.attributes.normal.array], F, [...g.index.array]]; }

export function buildCities(q) {
  const d = new DataView(W.buildings), n = d.getUint32(0, true); B = new Array(n);
  for (let i = 0, o = 4; i < n; i++, o += 18) {
    const gi = d.getUint8(o), s = W.sites[gi] || W.groups[gi], b = B[i] = { i, site: s, type: d.getUint8(o + 1), tint: d.getUint8(o + 2), shade: d.getUint8(o + 3) / 255, x: s.x + d.getInt16(o + 4, true) / 10, z: s.z + d.getInt16(o + 6, true) / 10, w: d.getInt16(o + 8, true) / 10, d: d.getInt16(o + 10, true) / 10, h: d.getInt16(o + 12, true) / 10, rot: d.getInt16(o + 14, true) / 5000, base: d.getUint16(o + 16, true) / 10, dead: false };
    if (b.type === 14) { b.y = b.base; b.base = 1; } else if (s.h === undefined) { const e = b.w * .4, f = b.d * .4, hh = [heightAt(b.x, b.z), heightAt(b.x + e, b.z + f), heightAt(b.x - e, b.z - f), heightAt(b.x + f, b.z - e), heightAt(b.x - f, b.z + e)]; b.y = Math.min(...hh) + .2; b.h += Math.max(...hh) - b.y; } else b.y = s.h + b.base; b.top = b.y + b.h; b.c = Math.cos(b.rot); b.s = Math.sin(b.rot); const r = Math.hypot(b.w, b.d) / 2;
    for (let cz = Math.floor((b.z - r) / CS); cz <= Math.floor((b.z + r) / CS); cz++) for (let cx = Math.floor((b.x - r) / CS); cx <= Math.floor((b.x + r) / CS); cx++) { const k = cx * 4096 + cz; let l = hash.get(k); if (!l) hash.set(k, l = []); l.push(b); }
  }
  const shapes = [prism(4), prism(8), prism(20), prism(4, 2), mound()], mat = material(q);
  const by = new Map(); for (const b of B) { let l = by.get(b.site); if (!l) by.set(b.site, l = []); l.push(b); }
  for (const [s, all] of by) for (const vil of [0, 1]) for (let g = 0; g < 5; g++) {
    const l = all.filter(b => GEO[b.type] === g && (b.type === 0 || b.type === 12 || b.type === 13 || (b.h < 6 && b.type === 9)) === !!vil); if (!l.length) continue; const [P, Nn, F, I] = shapes[g], ge = new THREE.InstancedBufferGeometry();
    ge.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ge.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); ge.setAttribute('aF', new THREE.Float32BufferAttribute(F, 1)); ge.setIndex(I); ge.instanceCount = l.length;
    const A = new Float32Array(l.length * 4), S = new Float32Array(l.length * 4), K = new Float32Array(l.length * 4); l.forEach((b, i) => { A.set([b.x, b.y - (b.base ? 0 : 2), b.z, b.rot], i * 4); S.set([b.w, b.h + (b.base ? 0 : 2), b.d, b.type], i * 4); K.set([b.tint, b.shade, 0, (b.i * 7.13) % 97], i * 4); });
    const a = [['iA', A], ['iS', S], ['iK', K]].map(([k, v]) => { const at = new THREE.InstancedBufferAttribute(v, 4); ge.setAttribute(k, at); return at; }); const m = new THREE.Mesh(ge, mat); m.frustumCulled = false; G.scene.add(m);
    const gr = { m, l, a, s, vil, c: new THREE.Sphere(new THREE.Vector3(s.x, (s.h ?? heightAt(s.x, s.z)) + 100, s.z), s.S ? s.S * .62 : s.r + 160) }; groups.push(gr); l.forEach((b, i) => { b.g = gr; b.k = i; });
  }
}
function material(q) {
  return new THREE.ShaderMaterial({
    uniforms: { uT: U.time, ...SKYU, tR: { value: W.tex.rock }, tN: { value: TEX.noise }, uFar: { value: q.lite ? 5600 : 9000 } },
    vertexShader: /* glsl */`attribute float aF; attribute vec4 iA, iS, iK; uniform float uFar; varying vec3 vW, vN; varying vec4 vF; flat varying vec4 vK; flat varying float vTy, vLen;
      void main(){ vec3 p = position, n = normal; float c = cos(iA.w), s = sin(iA.w), ty = iS.w; float far = length(iA.xyz - cameraPosition);
        float keep = iS.y < 13. ? smoothstep(uFar, uFar * .8, far) : 1.; if (keep <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
        float hh = iS.y * keep * mix(1., .34, iK.z); if (iK.z > .5) { p.y *= .55 + .9 * fract(sin(dot(position.xz, vec2(12.9, 78.2)) + iK.w) * 437.5); } // broken shell
        if (ty > 9.5 && ty < 11.5) p.xz *= mix(1., ty > 10.5 ? .25 : .66, p.y); if (ty > 11.5 && p.y > 1.) p.y = 1. + (p.y - 1.) * (ty > 12.5 ? 2.6 : 3.4) * min(iS.x, 16.) / max(iS.y * 1.6, 1.);
        vec3 l = vec3(p.x * iS.x, p.y * hh, p.z * iS.z); vW = iA.xyz + vec3(l.x * c - l.z * s, l.y, l.x * s + l.z * c); vN = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
        vLen = ty == 4. || ty == 5. || ty == 7. || ty == 10. ? iS.x : (abs(n.x) > .5 ? iS.z : iS.x); vF = vec4(n.y > .5 ? l.xz : vec2(aF * vLen, l.y), hh, l.y / max(iS.y, 1.)); vK = iK; vTy = ty; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: '#define WS_VALLEY\n' + SKY_GLSL + /* glsl */`precision highp float; varying vec3 vW, vN; varying vec4 vF; flat varying vec4 vK; flat varying float vTy, vLen; uniform sampler2D tR, tN; uniform float uT;
      float h1(vec2 p){ p = fract(p * vec2(.1031, .1137) + .11); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y * 7.3); }
      float bar(float x, float p, float w){ float f = fwidth(x) / p + 1e-4, q = abs(fract(x / p) - .5), h = .5 - w / p * .5; return mix(smoothstep(h - f * .75, h + f * .75, q), w / p, smoothstep(.3, .8, f)); } // anti-aliased line on every multiple of p
      vec3 glassTint(float t){ return t < 3. ? vec3(.42, .56, .68) : t < 6. ? vec3(.50, .55, .59) : t < 9. ? vec3(.54, .49, .41) : t < 12. ? vec3(.40, .56, .55) : vec3(.60, .64, .68); }
      vec3 mirror(vec3 v, vec3 n, float seed){ vec3 r = reflect(v, n); // sky above, a hazy skyline and hot ground below
        float az = atan(r.x, r.z) * 14.; float sk = .05 + .20 * h1(vec2(floor(az), 3.)) * step(.35, h1(vec2(floor(az), 9.))); vec3 up = r; up.y = max(r.y, 0.); vec3 g = mix((WS_SUNC * .10 + WS_AMB) * vec3(.26, .32, .16), wsSky(vec3(r.x, .01, r.z)), exp(-abs(r.y) * 5.)); vec3 c = mix(g, wsSky(up), smoothstep(-.01, .01, r.y));
        c = mix(c, mix(vec3(.22, .24, .25), vec3(.46, .47, .47), h1(vec2(floor(az), 5.))) * (WS_AMB.g * 2. + WS_SUNC.g * .10 * (1. - uWx[1].w)), step(r.y, sk) * step(0., r.y) * .55); return c + WS_SUNC * smoothstep(.9985, .9997, dot(r, WS_SUN)) * 7. * uWx[4].w; }
      float iKx(vec2 p){ return abs(abs(p.y) - 6.0) - .35; }
      void main(){
        vec3 n = normalize(vN), off = vW - cameraPosition; float dist = length(off); vec3 v = off / dist; float y = vF.y, H = vF.z, seed = vK.w, tint = vK.x; vec3 alb; float refl = 0., gl = 0.; vec3 gc = vec3(0.); float lift = 0.;
        float st = texture2D(tR, vec2(vF.x + seed * 7., y) / 34.).b, gr = texture2D(tR, vec2(vF.x * 1.7 + seed, y * .31) / 60.).b;
        float sun = smoothstep(-.5, 1.5, vF.w * H - vK.y * H + (n.y > .5 ? 1e3 * step(vK.y, .98) : 0.)); 
        if (n.y > .5) { // roofs: gravel, parapet, plant rooms
          vec2 p = vF.xy; alb = vTy == 6. ? mix(vec3(.25, .27, .29), vec3(.38, .37, .34), h1(vec2(tint, 2.))) * (.80 + .25 * bar(p.y, 1.1, .5)) : mix(vec3(.24, .24, .235), vec3(.42, .41, .39), h1(vec2(seed, 1.))) * (.85 + st * .3); vec2 id = floor(p / 7.), q = abs(fract(p / 7.) - .5) * 7.; 
          float ac = vTy < 4. && h1(id + seed) > .72 ? smoothstep(2.1, 1.9, max(q.x, q.y)) * smoothstep(3., .4, fwidth(p.x)) : 0.; alb = mix(alb, vec3(.52, .52, .50), ac * .8); if (vTy == 8.) alb = vec3(.115, .150, .055) * (.7 + st * .7); if (vTy > 11.5 && vTy < 13.5) { float k = floor(mod(tint, 4.)); alb = (k < .5 ? vec3(.235, .085, .050) : k < 1.5 ? vec3(.115, .110, .108) : k < 2.5 ? vec3(.185, .100, .068) : vec3(.080, .080, .086)) * (.72 + st * .5) * (.86 + .2 * bar(vF.y, .42, .16)); if (vTy > 12.5) alb = mix(vec3(.17, .165, .16), vec3(.20, .085, .055), step(1.5, k)) * (.7 + st * .5) * (.86 + .2 * bar(vF.x, .9, .35)); alb = mix(alb, vec3(.09, .12, .045), smoothstep(.62, .8, gr) * .45); } if (vTy > 13.5) alb = mix(vec3(.075) * (.8 + st * .4), vec3(.34), step(iKx(p), 0.) * smoothstep(1.2, .3, fwidth(p.y))); if (vTy == 7.) alb = vec3(.46, .44, .40) * (.8 + st * .3);
        } else if (vTy == 2. || vTy == 4. || vTy == 5.) { // curtain wall
          float P = tint > 9. ? 1.5 : 3., Fh = 3.9, ribs = bar(vF.x, P, .09), fl = bar(y, Fh, .13), sp = bar(y + .55, Fh, 1.15); vec2 id = floor(vec2(vF.x / P + .5, y / Fh + .5)); float pn = h1(id + seed), aa = smoothstep(5., .8, fwidth(y));
          vec3 pt = normalize(n + (vec3(h1(id + 3.7), h1(id + 8.1), h1(id + 1.3)) - .5) * .013 * aa + (texture2D(tN, vec2(vF.x, y) / 90. + seed).xyz - .5) * .008); gc = glassTint(tint); gc *= mix(1., .90 + .16 * pn, aa); gl = 1. - max(ribs, fl) * .80; float crown = smoothstep(H - 4.2, H - 4., y);
          alb = mix(vec3(.014, .018, .023), vec3(.045, .052, .060), sp); float room = step(.86, h1(id * 1.7 + seed)) * (1. - sp) * aa; alb = mix(alb, vec3(.040, .040, .038), room * .35); lift = room * (.25 + .75 * step(.5, pn)) * 1.0 + .05 * (1. - sp); alb = mix(alb, vec3(.17, .18, .19), max(ribs, fl)); alb = mix(alb, vec3(.5, .5, .5), crown * .6); gl *= 1. - sp * .35; gl *= 1. - crown * .5;
          refl = mix(.34, 1., pow(1. - max(dot(-v, pt), 0.), 4.)); n = pt; if (y < 7.) { alb = mix(alb, vec3(.24, .235, .225), .5); gl *= .7; }
        } else if (vTy == 3.) { // stone piers with recessed glazing
          float P = 3.6, pier = bar(vF.x, P, 1.35), sp = bar(y, 3.8, 1.0); vec3 stn = mix(vec3(.36, .34, .31), vec3(.50, .48, .44), h1(vec2(tint, 4.))) * (.86 + gr * .24); alb = mix(mix(vec3(.05), stn * .55, sp), stn, pier); gl = (1. - pier) * (1. - sp); gc = vec3(.62, .68, .74); refl = mix(.16, .9, pow(1. - max(dot(-v, n), 0.), 4.));
          if (WS_SUN.y > 0.) sun *= mix(1., smoothstep(.15, .6, fract(vF.x / P)), (1. - pier) * .6); if (y > H - 5.) { alb = stn; gl = 0.; }
        } else if (vTy < 1.5 || vTy == 12.) { // rendered walls with punched windows
          float P = vTy < .5 || vTy > 2. ? 3.4 : 3.1, Fh = vTy > 2. ? 2.8 : 3.35; float lwin = step(.72, h1(floor(vec2(vF.x / P, y / Fh)) * 1.3 + seed)); float wx = 1. - bar(vF.x, P, P - 1.45), wy = 1. - bar(y + (vTy < .5 ? .1 : 0.), Fh, Fh - 1.55); vec2 id = floor(vec2(vF.x / P, y / Fh)); float win = wx * wy * step(1., y) * step(y, H - .9); if (vTy < .5 && h1(id + seed) < .35) win = 0.;
          vec3 pl = mix(mix(vec3(.40, .385, .35), vec3(.58, .56, .52), h1(vec2(seed, 7.))), vec3(.30, .165, .115), step(.74, h1(vec2(seed, 3.)))); lift = win * lwin; pl *= .82 + gr * .30; pl *= 1. - .30 * smoothstep(1.8, .2, y - 2.) - .16 * smoothstep(.55, .7, texture2D(tR, vec2(vF.x, y * .12) / 9. + seed).b); // splash-back dirt and drip marks
          float balc = vTy == 1. && h1(vec2(floor(vF.x / (P * 3.)), seed)) > .45 ? bar(y - .4, Fh, 1.0) : 0.; alb = mix(pl, pl * .72, balc * .8); alb = mix(alb, vec3(.045, .05, .055), win * (1. - balc * .6)); gl = win; gc = vec3(.55, .62, .68); refl = mix(.10, .8, pow(1. - max(dot(-v, n), 0.), 4.)); alb *= 1. - smoothstep(H - .5, H - .45, y) * .12;
        } else if (vTy == 6. || vTy == 13.) { float cor = bar(vF.x, .9, .35); alb = (vTy == 13. ? mix(vec3(.17, .12, .08), vec3(.24, .07, .045), step(1.5, mod(tint, 4.))) : mix(vec3(.40, .42, .43), tint < 1.5 ? vec3(.26, .34, .38) : tint < 2.5 ? vec3(.36, .39, .33) : vec3(.40, .42, .42), .8)) * (.78 + .22 * cor) * (.8 + gr * .35); float door = step(abs(vF.x), min(9., vLen * .22)) * step(y, min(11., H * .6)); alb = mix(alb, vec3(.20, .21, .22) * (.8 + .3 * bar(y, 1.2, .3)), door); alb = mix(alb, vec3(.08, .10, .12), step(H * .78, y) * step(y, H * .86) * .8); alb = mix(alb, vec3(.33, .20, .12), smoothstep(.6, .8, gr) * .35);
        } else if (vTy == 7.) { alb = vec3(.50, .51, .50) * (.85 + gr * .2) * (1. - .25 * bar(y, 2.6, .12)); alb = mix(alb, vec3(.36, .22, .13), smoothstep(.62, .85, gr) * .45);
        } else if (vTy > 13.5) { alb = vec3(.13, .13, .125) * (.8 + gr * .3); }
        else if (vTy == 8.) { alb = vec3(.115, .150, .055) * (.7 + st * .7); float f = step(.80, abs(dot(n.xz, normalize(vec2(.3, 1.))))) ; alb = mix(alb, vec3(.42, .40, .37), step(y, 5.) * f * .8); }
        else if (vTy < 9.5) { alb = mix(vec3(.32, .32, .31), vec3(.46, .45, .43), h1(vec2(seed, 5.))) * (.8 + gr * .34); alb *= 1. - .35 * bar(y, 4., .5) * step(vLen, 400.) * step(9., H); alb = mix(alb, vec3(.05, .06, .07), step(9., H) * step(.35, h1(floor(vec2(vF.x / 6., 1.)) + seed)) * bar(y - 2., 4., 1.5) * .7); }
        else { alb = vTy > 10.5 ? vec3(.5) : mix(vec3(.56, .53, .49) * (.8 + gr * .3), vec3(.52, .13, .09), step(H * .8, y) * step(.5, fract(y / 14.))); alb *= 1. - smoothstep(H - 6., H, y) * .6; }
        if (vK.z > .01) { float ch = smoothstep(.2, .7, st + gr * .4 + vK.z * .5 - .3); alb = mix(alb, vec3(.028, .025, .023), ch * min(vK.z * 1.3, 1.)); gl *= 1. - vK.z; }
        float ao = mix(.45, 1., smoothstep(0., 16., vF.y)); if (vF.y != y || n.y > .5) ao = 1.; sun *= wsCloud(vW); alb *= 1. - WS_WET * (n.y > .5 ? .38 : .20); vec3 c = wsLight(alb, n, sun, ao); if (WS_WET > .05 && n.y > .5) { vec3 r = reflect(v, n); float fr = .03 + .97 * pow(1. - max(dot(-v, n), 0.), 5.); c += wsSky(vec3(r.x, abs(r.y), r.z)) * fr * WS_WET * (.35 + .5 * smoothstep(.45, .6, st)); } else if (vTy > 1.5 && vTy < 5.5) refl = min(1., refl * (1. + WS_WET * .25));
        c += vec3(1.5, .95, .45) * lift * smoothstep(.45, 1., uWx[1].w) * .85; if (uWx[4].z > .01) { vec2 q = (vW.xz - uWx[5].xy) * uWx[5].z; c += alb * vec3(.55, .62, .85) * uWx[4].z * exp(-dot(q, q)) * .7; } if (gl > .01) { vec3 m = mirror(v, n, seed) * gc; c = mix(c, c * (1. - refl) + m * refl, gl) ; }
        gl_FragColor = vec4(wsApplyHaze(c, off, cameraPosition.y), 1.); }`,
  });
}
const cell = (x, z) => hash.get(Math.floor(x / CS) * 4096 + Math.floor(z / CS)), inside = (b, x, z, r) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.c + dz * b.s) < b.w / 2 + r && Math.abs(dz * b.c - dx * b.s) < b.d / 2 + r; };
/** Highest rooftop within `r` metres. */
export function roofAt(x, z, r = 0) { const l = cell(x, z); let t = 0; if (l) for (const b of l) if (b.top > t && !b.dead && inside(b, x, z, r)) t = b.top; return t; }
export function hitsBuilding(p, r = 0) { const l = cell(p.x, p.z); if (l) for (const b of l) if (p.y < b.top + r && p.y > b.y - 3 && !b.dead && inside(b, p.x, p.z, r)) return b; return null; }
function setDamage(b, k) { b.g.a[2].array[b.k * 4 + 2] = k; b.g.a[2].needsUpdate = true; }
/** Knock a building down: it sinks into its own dust. */
export function wreck(b) { if (!b || b.dead) return; b.dead = true; falling.push({ b, t: 0 }); }
/** Everything small enough inside a blast is wrecked. Returns how many fell. */
export function collapse(p, r, max = 6) { const R = Math.ceil(r / CS); let n = 0; for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (const b of cell(p.x + i * CS, p.z + j * CS) || []) if (n < max && !b.dead && !b.target && b.type !== 11 && Math.hypot(b.x - p.x, b.z - p.z) < r + Math.max(b.w, b.d) * .3 && b.base === 0) { wreck(b); n++; } return n; }
export function restoreCities() { falling.length = 0; for (const b of B) if (b.dead) { b.dead = false; setDamage(b, 0); } }
const fr = new THREE.Frustum(), pm = new THREE.Matrix4();
export function updateCities(dt) {
  const c = G.camera; fr.setFromProjectionMatrix(pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); for (const g of groups) { const d = c.position.distanceTo(g.c.center) - g.c.radius; g.m.visible = d < (g.vil ? 9000 : 30000) && fr.intersectsSphere(g.c); }
  for (let i = falling.length - 1; i >= 0; i--) { const f = falling[i], b = f.b; f.t += dt; setDamage(b, Math.min(1, f.t / (.5 + b.h / 45))); if (f.t < 2.6 && Math.random() < dt * 22) { const s = Math.max(b.w, b.d); G.fx?.smoke(V.set(b.x + rand(-.5, .5) * s, b.y + rand(.1, .5) * b.h, b.z + rand(-.5, .5) * s), { x: rand(-9, 9), y: rand(2, 9), z: rand(-9, 9) }, rand(6, 12), s * .25, s * rand(.6, 1), .46, .45, .43, .75, .7); } if (f.t > 3) falling.splice(i, 1); }
}
