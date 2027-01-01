import * as THREE from 'three';
import { G, clamp, lerp, smooth, damp, rng, rand } from '../core/state.js';
import { WX, wx, FIT, SUN, SKYDATA, CLOUD_SHADOW, VALLEY, domeMix, skyEnvironment } from '../core/sky.js';
import { W, N, SIZE, HALF } from './data.js';

/* Six kinds of weather. Each one is a row of numbers; the shaders, the clouds, the sensors and the flight model all read the same row.
 * haze: thickness of the air, per metre.  hazy: share of the dusty dome.  mist: valley fog, per metre, and its height.  ov: how overcast it is under the clouds.
 * hor, zen, amb: colour of the grey sky at the horizon, overhead, and its light.  cloud: base, top, thickness, fraying.  shade: how much sun the clouds stop.
 * ir: how far infrared seekers and eyes reach.  bump: turbulence.  Radar works in all of them. */
const S = (r, g, b) => [r, g, b];
export const WEATHER = {
  clear: { name: 'CLEAR SKIES', note: 'Sharp sun, contrails, unlimited visibility.', sun: 1, haze: 2.1e-5, hazy: .15, mist: 0, mistH: 90, ov: 0, hor: S(.5, .56, .6), zen: S(.4, .44, .5), amb: S(.3, .33, .37), base: 1900, top: 2900, thick: .038, fray: .42, shade: .80, ice: .75, trails: 1, mid: .10, wet: 0, rain: 0, bolt: 0, ir: 1, bump: 0 },
  cloudy: { name: 'OVERCAST', expo: .93, note: 'Layered cloud decks to hide in. Soft light underneath.', sun: 1, haze: 2.7e-5, hazy: .25, mist: 0, mistH: 90, ov: .72, hor: S(.50, .55, .60), zen: S(.36, .40, .46), amb: S(.245, .275, .32), base: 1500, top: 2450, thick: .034, fray: .36, shade: .90, ice: 1, trails: .2, mid: .62, wet: 0, rain: 0, bolt: 0, ir: .9, bump: .10 },
  fog: { name: 'VALLEY FOG', note: 'Mist fills the valleys. Heat seekers are nearly blind, trust radar.', sun: .93, haze: 3.0e-5, hazy: .5, mist: 7.5e-3, mistH: 75, ov: .22, hor: S(.62, .64, .66), zen: S(.42, .47, .54), amb: S(.24, .27, .31), base: 2100, top: 2650, thick: .026, fray: .45, shade: .55, ice: 1, trails: 0, mid: .35, wet: .35, rain: 0, bolt: 0, ir: .34, bump: 0 },
  haze: { name: 'HAZE', note: 'Warm, thick air. The horizon melts away.', sun: .88, haze: 9.5e-5, hazy: 1, mist: 0, mistH: 90, ov: 0, hor: S(.6, .58, .52), zen: S(.4, .44, .5), amb: S(.3, .31, .32), base: 1900, top: 2550, thick: .026, fray: .45, shade: .6, ice: .6, trails: .1, mid: .14, wet: 0, rain: 0, bolt: 0, ir: .68, bump: 0 },
  rain: { name: 'RAIN', expo: .84, note: 'Low cloud, wet runways, short infrared range.', sun: 1, haze: 7.0e-5, hazy: .1, mist: 5.0e-4, mistH: 150, ov: 1, hor: S(.345, .390, .430), zen: S(.175, .205, .240), amb: S(.205, .235, .270), base: 1250, top: 2900, thick: .030, fray: .32, shade: .985, ice: 1, trails: 0, mid: 1, wet: 1, rain: .7, bolt: 0, ir: .46, bump: .28 },
  storm: { name: 'THUNDERSTORM', expo: .66, note: 'Lightning, heavy rain and violent air. Hold on.', sun: 1, haze: 7.5e-5, hazy: .1, mist: 5.5e-4, mistH: 160, ov: 1, hor: S(.265, .315, .360), zen: S(.080, .100, .128), amb: S(.165, .195, .230), base: 1050, top: 4600, thick: .032, fray: .36, shade: .99, ice: 1, trails: 0, mid: 1, wet: 1, rain: 1, bolt: 1, ir: .38, bump: 1 },
};
/* The time of day goes on top of any weather. The light always comes from the same place, because the shadows on the land were worked out for it:
 * at dusk it is a low red sun, at night a bright moon. sun, amb, tint: multipliers on the day's light, sky light and sky colour. glow: around the low sun. */
export const TIMES = {
  day: { name: 'DAY', sun: S(1, 1, 1), amb: S(1, 1, 1), tint: S(1, 1, 1), glow: S(0, 0, 0), stars: 0, night: 0, bloom: 1 },
  gold: { name: 'GOLDEN HOUR', sun: S(1.15, .74, .40), amb: S(.94, .80, .92), tint: S(1.02, .66, .46), zen_: S(.68, .90, 1.22), glow: S(1.50, .50, .10), key: -2.45, expo: 1.6, stars: 0, night: 0, bloom: 1.25 },
  night: { name: 'NIGHT', key: -5.2, expo: .95, adapt: .35, sun: S(.086, .155, .33), amb: S(.20, .235, .28), tint: S(1, 1, 1), glow: S(.012, .019, .034), stars: 1, night: 1, bloom: 2.1, hor: S(.030, .046, .078), zen: S(.0045, .0095, .026) },
};
export const TIME_IDS = Object.keys(TIMES), rollTime = () => { const r = Math.random(); return r < .42 ? 'day' : r < .70 ? 'gold' : 'night'; };
export const WEATHER_IDS = Object.keys(WEATHER), rollWeather = () => { const r = Math.random(); return r < .24 ? 'clear' : r < .44 ? 'cloudy' : r < .57 ? 'fog' : r < .71 ? 'haze' : r < .87 ? 'rain' : 'storm'; };

export const SKY = { id: 'clear', w: WEATHER.clear, tod: 'day', t: TIMES.day, map: null, wind: new THREE.Vector2(), under: 0, sun: 1, flash: 0 }; // under: 1 below an overcast deck. sun: sunlight at the camera
const MS = 256; let cover, floor, FS = 128, tMap, tShadow;
export const cloudMap = { value: null };

/** Seamless value noise on the cloud map's grid. */
function field(cells, oct, r) { const o = new Float32Array(MS * MS); let a = 1, t = 0; for (let k = 0; k < oct; k++) { const n = cells << k, g = Float32Array.from({ length: n * n }, r); for (let j = 0, i = 0; j < MS; j++) for (let x = 0; x < MS; x++, i++) { const u = x / MS * n, v = j / MS * n, a0 = Math.floor(u), b0 = Math.floor(v), p = smooth(0, 1, u - a0), q = smooth(0, 1, v - b0), A = b0 * n, B = (b0 + 1) % n * n, c1 = (a0 + 1) % n; o[i] += a * lerp(lerp(g[A + a0], g[A + c1], p), lerp(g[B + a0], g[B + c1], p), q); } t += a; a *= .55; } for (let i = 0; i < o.length; i++) o[i] /= t; return o; }

/** Where the clouds are, how tall they grow, and the shadow they drop on the land. */
function paint(id, seed) {
  const r = rng(seed), a = field(5, 5, r), b = field(9, 4, r), c = field(4, 5, r), e = field(22, 3, r), d = cover = new Uint8Array(MS * MS * 4), w = WEATHER[id];
  for (let j = 0, i = 0; j < MS; j++) for (let x = 0; x < MS; x++, i++) {
    const X = (x + .5) / MS * SIZE - HALF, Z = (j + .5) / MS * SIZE - HALF, hill = smooth(500, 1500, height(X, Z)); let cov = 0, top = .5, mid = smooth(.62 - w.mid * .42, .80 - w.mid * .30, c[i]);
    if (id === 'clear') { cov = smooth(.56, .70, a[i] * .72 + e[i] * .28 + hill * .07) * .70; top = .45 + b[i] * .6; }
    else if (id === 'haze') { cov = smooth(.57, .72, a[i] * .72 + e[i] * .28 + hill * .05) * .62; top = .4 + b[i] * .5; }
    else if (id === 'fog') { cov = smooth(.50, .70, a[i] * .6 + e[i] * .4) * .55; top = .5; }
    else if (id === 'cloudy') { cov = smooth(.34, .54, a[i] * .62 + e[i] * .38) * .80; top = .38 + smooth(.35, .7, b[i]) * .62; }
    else if (id === 'rain') { cov = .70 + smooth(.35, .6, a[i]) * .25; top = .55 + b[i] * .45; mid = 1; }
    else { const cell = smooth(.50, .68, b[i]); cov = .68 + smooth(.35, .6, a[i]) * .12 + cell * .20; top = .34 + e[i] * .12 + cell * .58; mid = 1; }
    d[i * 4] = clamp(cov, 0, 1) * 255; d[i * 4 + 1] = clamp(top, .08, 1) * 255; d[i * 4 + 2] = clamp(mid * Math.min(1, w.mid * 1.6), 0, 1) * 255; d[i * 4 + 3] = e[i] * 255;
  }
  if (!tMap) { tMap = new THREE.DataTexture(d, MS, MS); tMap.wrapS = tMap.wrapT = THREE.RepeatWrapping; tMap.minFilter = tMap.magFilter = THREE.LinearFilter; cloudMap.value = tMap; } else tMap.image.data = d; tMap.needsUpdate = true;
  const s = new Uint8Array(MS * MS); for (let i = 0; i < s.length; i++) { const k = d[i * 4] / 255, m = d[i * 4 + 2] / 255; s[i] = 255 * (1 - (1 - smooth(.22, .72, k)) * (1 - m * .35)); }
  if (!tShadow) { tShadow = new THREE.DataTexture(s, MS, MS, THREE.RedFormat); tShadow.unpackAlignment = 1; tShadow.wrapS = tShadow.wrapT = THREE.RepeatWrapping; tShadow.minFilter = tShadow.magFilter = THREE.LinearFilter; CLOUD_SHADOW.value = tShadow; } else tShadow.image.data = s; tShadow.needsUpdate = true;
}
const height = (x, z) => W.H[clamp(Math.round((z + HALF) / SIZE * (N - 1)), 0, N - 1) * N + clamp(Math.round((x + HALF) / SIZE * (N - 1)), 0, N - 1)];
/** Lowest ground around every point: mist pools there. */
function valleys() {
  const B = N / FS; let a = new Float32Array(FS * FS); for (let j = 0; j < FS; j++) for (let i = 0; i < FS; i++) { let m = 1e9; for (let y = 0; y < B; y += 2) for (let x = 0; x < B; x += 2) m = Math.min(m, W.H[(j * B + y) * N + i * B + x]); a[j * FS + i] = Math.max(m, 0); }
  const pass = fn => { const o = new Float32Array(FS * FS); for (let j = 0; j < FS; j++) for (let i = 0; i < FS; i++) o[j * FS + i] = fn((x, y) => a[clamp(j + y, 0, FS - 1) * FS + clamp(i + x, 0, FS - 1)]); a = o; };
  for (let k = 0; k < 4; k++) pass(g => { let m = 1e9; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) m = Math.min(m, g(x, y)); return m; }); for (let k = 0; k < 4; k++) pass(g => { let s = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) s += g(x, y); return s / 9; });
  floor = a; const d = new Uint16Array(FS * FS * 2), r = rng(77), hf = THREE.DataUtils.toHalfFloat, n1 = Float32Array.from({ length: FS * FS }, r), at = (i, j) => n1[(j & FS - 1) * FS + (i & FS - 1)], nz = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j); return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v); };
  for (let j = 0, i = 0; j < FS; j++) for (let x = 0; x < FS; x++, i++) { d[i * 2] = hf(a[i] + 55); d[i * 2 + 1] = hf(clamp(nz(x / 9, j / 9) * .6 + nz(x / 3.7, j / 3.7) * .4, 0, 1)); }
  const t = new THREE.DataTexture(d, FS, FS, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; VALLEY.value = t;
}
const valleyAt = (x, z) => { const u = clamp((x + HALF) / SIZE * FS - .5, 0, FS - 1.01), v = clamp((z + HALF) / SIZE * FS - .5, 0, FS - 1.01), i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * FS + i; return lerp(lerp(floor[k], floor[k + 1], p), lerp(floor[k + FS], floor[k + FS + 1], p), q); };
const mapAt = (x, z, ch) => { const u = ((x + SKY.wind.x + HALF) / SIZE * MS - .5 + MS * 4) % MS, v = ((z + SKY.wind.y + HALF) / SIZE * MS - .5 + MS * 4) % MS, i = u | 0, j = v | 0, p = u - i, q = v - j, g = (a, b) => cover[((b % MS) * MS + a % MS) * 4 + ch] / 255; return lerp(lerp(g(i, j), g(i + 1, j), p), lerp(g(i, j + 1), g(i + 1, j + 1), p), q); };
/** 0 in clear air, 1 in the heart of a cloud. */
export function cloudAt(p) { const w = SKY.w; if (!cover || p.y < w.base || p.y > w.top) return 0; const h = (p.y - w.base) / (w.top - w.base), top = mapAt(p.x, p.z, 1); return smooth(.2, .75, mapAt(p.x, p.z, 0)) * smooth(0, .12, h) * (1 - smooth(top * .6, top, h)); }
const Q = new THREE.Vector3();
/** Share of a heat signature that gets through the air between two points. Radar does not care. */
export function clearAir(a, b) { const w = SKY.w; if (Math.max(a.y, b.y) < w.base || Math.min(a.y, b.y) > w.top) return w.ir; let c = 0; const d = a.distanceTo(b); for (let i = 1; i < 6; i++) c += cloudAt(Q.lerpVectors(a, b, i / 6)); return w.ir * Math.exp(-c * Math.min(d / 6, 700) * .0042); }
/** How rough the air is here, 0 to 1. */
export const bumps = p => { const w = SKY.w; return w.bump * (p.y < w.base ? .55 : p.y > w.top + 300 ? .06 : .6 + .4 * cloudAt(p)) + cloudAt(p) * .10; };

export function setWeather(id, seed = Math.random() * 1e9 | 0, tod = SKY.tod) {
  if (!WEATHER[id]) id = 'clear'; if (!TIMES[tod]) tod = 'day'; SKY.tod = tod; SKY.t = TIMES[tod]; if (!floor) valleys(); SKY.id = id; const w = SKY.w = WEATHER[id]; SKY.wind.set(0, 0); SKY.fresh = SKY.newMap = true; paint(id, seed); domeMix(w.hazy, w.ice, w.trails, seed % 97 / 9.7);
  SKY.under = w.ov; SKY.flash = 0; fill(1); skyEnvironment(); for (const f of listeners) f(w);
}
const listeners = []; export const onWeather = f => { listeners.push(f); if (cover) f(SKY.w); };
const L3 = [0, 0, 0];
function fill(below) { // below: 1 under the cloud deck, 0 above it
  const w = SKY.w, u = SKY.under = w.ov * below, a = WX.value, C = SKYDATA.clear, H = SKYDATA.haze, k = w.hazy, fl = SKY.flash; const ss = w.sun * 1.0;
  const T = SKY.t, N_ = T.night, dim = N_ ? .135 : 1; // the grey of an overcast sky is far darker at night
  for (let i = 0; i < 3; i++) {
    const sun = lerp(C.sun[i], H.sun[i], k) * ss * [.95, 1, 1.10][i] * T.sun[i], amb = lerp(C.amb[i], H.amb[i], k) * [1.75, 1.38, 1.18][i] * T.amb[i]; L3[i] = sun; a[i] = sun; const tone = N_ ? dim * [.72, .92, 1.25][i] : lerp(1, T.tint[i], .55), base = [.105, .112, .066][i] * (N_ ? .10 : T.sun[i]);
    a[4 + i] = lerp(amb, w.amb[i] * tone, u) + fl * [.055, .062, .085][i]; a[8 + i] = lerp(base, w.amb[i] * [.34, .40, .28][i] * tone, u) + fl * .02; a[28 + i] = lerp([.80, 1, 1.42][i], [.92, 1, 1.10][i], Math.min(1, u + k)); /* clean air scatters blue light most: shaded slopes far away turn blue, and the very distance pale */ a[80 + i] = N_ ? 1 : T.tint[i]; a[88 + i] = lerp(N_ || !T.zen_ ? 1 : T.zen_[i], 1, u); a[84 + i] = T.glow[i] * (1 - u * .85) * (1 + k * .6);
    for (let q = 0; q < 11; q++) { const hz = N_ ? T.hor[i] * (1 + k * .5) : 0, day = N_ ? (q === 0 ? hz : q === 6 ? 0 : q === 3 ? (T.zen[i] - hz) / .755 : 0) : lerp(C.fit[q][i], H.fit[q][i], k) * T.tint[i], hor = w.hor[i] * tone, zen = w.zen[i] * tone, o = q === 0 ? hor : q === 1 ? hor * .10 : q === 6 ? (zen - hor) / .57 : 0; a[(FIT + q) * 4 + i] = lerp(day, o, u); }
  }
  a[83] = N_; a[87] = T.stars * (1 - u) * (1 - k * .7);
  a[7] = u; a[11] = w.wet; wx(3, w.haze, 1 / 2300, w.mist, 1 / w.mistH); wx(4, undefined, w.rain * below, fl, 1 - u); wx(5, undefined, undefined, undefined, w.shade); wx(6, w.base, lerp(w.base, w.top, .8));
}
let cur = 1;
export function updateWeather(dt) {
  if (!cover) return; const w = SKY.w, c = G.camera.position; SKY.wind.x += dt * 9; SKY.wind.y += dt * 4; wx(19, SKY.wind.x / SIZE, SKY.wind.y / SIZE); // the deck and its shadow drift together
  const want = 1 - smooth(w.base + (w.top - w.base) * .35, w.top + 60, c.y); cur = SKY.fresh ? want : cur + (want - cur) * damp(4, dt); SKY.flash = Math.max(0, SKY.flash - dt * 7 * Math.max(.15, SKY.flash)); fill(cur);
  wx(4, floor ? lerp(WX.value[16], valleyAt(c.x, c.z) + 55, SKY.fresh ? 1 : damp(1.5, dt)) : 0); SKY.fresh = false;
  const o = Math.max(0, w.base - c.y) / SUN.y, sh = c.y > w.top ? 0 : smooth(.22, .72, mapAt(c.x + SUN.x * o, c.z + SUN.z * o, 0)) * w.shade * (1 - smooth(w.base, w.top, c.y)); SKY.sun += (w.sun * (1 - sh) - SKY.sun) * damp(3, dt); wx(7, undefined, undefined, undefined, SKY.sun);
}
export const strike = (x, z, power = 1) => { SKY.flash = Math.max(SKY.flash, power); wx(5, x, z, 1 / 3800); };
