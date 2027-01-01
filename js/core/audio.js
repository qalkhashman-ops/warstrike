import * as THREE from 'three';
import { G, clamp, rand } from './state.js';
import { S, on } from './settings.js';
/* All sounds are made offline by tools/sfx.py and mixed here. There are no voices: warnings are F/A-18 style tones, with a line of small text at the bottom of the screen.
 * new: a radar has found you.  locked: slow two-tone, a radar is locked on you.  launch: fast two-tone, a missile is on its way, faster as it gets close. */
const LOOPS = ['engine', 'burner', 'turbine', 'wind', 'buffet', 'rain', 'locked', 'launch', 'growl', 'growl2', 'm61', 'm61b', 'gau22', 'gau8', 'gsh', 'bk27', 'etc30', 'laser', 'mroar'], PAD = .12, V = new THREE.Vector3();
const ONES = ['kill', 'medal', 'order', 'rank', 'fit', 'rival', 'tick', 'slow', 'new', 'caution', 'pull', 'stall', 'lock', 'no', 'click', 'whoosh', 'fox2', 'fox3', 'fox4', 'jet1', 'jet2', 'jet3', 'm61t', 'm61bt', 'gau22t', 'gau8t', 'gsht', 'bk27t', 'etc30t', 'lasert', 'struck1', 'struck2', 'blast1', 'blast2', 'blast3', 'big1', 'big2', 'big3', 'far1', 'far2', 'cruise', 'catapult', 'rocket1', 'rocket2', 'sam', 'release', 'flares', 'flyby', 'sonic', 'hit1', 'hit2', 'pang1', 'pang2', 'pang3', 'snap1', 'snap2', 'snap3', 'tear', 'thunder1', 'thunder2', 'thunder3', 'thunder4'];
/** Every jet's own cannon: sound, loudness, how far the engine steps back while it fires, rounds a second in the recording. The A-10 is meant to be too loud. */
const GUN = { f15ex: ['m61', 1.0, .38, 100], f18: ['m61b', .96, .36, 104], ngf: ['laser', .95, .34, 1], sr72: ['etc30', 1.9, .62, 40], f22: ['m61b', .92, .34, 110], f35: ['gau22', 1.25, .46, 55], su35: ['gsh', 1.75, .58, 27.5], su57: ['gsh', 1.75, .58, 27.5], typhoon: ['bk27', 1.5, .52, 28.333], a10: ['gau8', 2.6, .8, 65] };
const ENG = new Set(['engine', 'burner', 'turbine', 'wind', 'buffet', 'rain']), HOT = new Set([...Object.values(GUN).map(g => g[0]), 'mroar']);
export class Audio {
  constructor() { this.on = true; this.ctx = null; this.next = {}; this.b = {}; this.l = {}; this.n = 0; }
  /** Engine, wind and distant things are evened out by a compressor. Guns, launches and nearby explosions go past it on a lane of their own, so they can really hit; a limiter at the very end keeps the sum clean. */
  start() {
    if (this.ctx) { this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.wire(new C()); if (!this.bound) { this.bound = true; on(['vol', 'veng', 'vfx', 'vwarn', 'vui'], () => this.level()); } this.load();
  }
  wire(c) {
    this.ctx = c; const gain = () => c.createGain(), low = () => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 20000; f.Q.value = .3; return f; }, press = (t, k, r, a, l) => { const d = c.createDynamicsCompressor(); d.threshold.value = t; d.knee.value = k; d.ratio.value = r; d.attack.value = a; d.release.value = l; return d; };
    this.out = gain(); const end = press(-3, 2, 20, .001, .09), even = press(-14, 12, 5, .004, .22); this.out.connect(end); end.connect(c.destination); even.connect(this.out); this.mix = {}; for (const m of ['veng', 'vfx', 'vwarn', 'vui']) { const g = this.mix[m] = gain(); if (m !== 'veng') g.connect(even); }
    this.back = gain(); this.mix.veng.connect(this.back); this.back.connect(even); this.mix.hot = gain(); this.mix.hot.connect(this.out); // back: how far the engine steps back for something louder
    this.world = low(); this.world.connect(this.mix.vfx); this.hull = low(); this.hull.connect(this.mix.veng); this.near = low(); this.near.connect(this.mix.hot); this.level(); // everything outside the canopy goes through these
  }
  level() { if (!this.ctx) return; const t = this.ctx.currentTime; this.out.gain.setTargetAtTime(this.on ? .8 * S.vol / 100 : 0, t, .03); for (const m in this.mix) this.mix[m].gain.setTargetAtTime(S[m === 'hot' ? 'vfx' : m] / 100, t, .03); }
  /** The engine steps back by `k` for `hold` seconds, so the ear gets the bang. */
  duck(k, hold) { if (!this.ctx) return; const g = this.back.gain, t = this.ctx.currentTime, until = t + hold; if (this.dk > k && this.dt > t) return; this.dk = k; this.dt = until; g.cancelScheduledValues(t); g.setTargetAtTime(1 - k, t, .012); g.setTargetAtTime(1, until, .30); }
  async load() { const get = async k => { try { const r = await fetch(`sound/${k}.mp3`); if (r.ok) this.b[k] = await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch { /* the game works without this sound */ } }; for (const k of [...LOOPS, ...ONES]) await get(k); }
  toggle() { this.on = !this.on; this.level(); return this.on; }
  /** Volume and speed of a loop. It starts the first time it is heard. key: a second copy of the same sound. at: where it is, for loops outside. */
  loop(k, vol, rate = 1, t = .08, dry = false, key = k, at = null) {
    if (!this.ctx) return; let l = this.l[key]; const c = this.ctx; if (!l) { if (vol < .002 || !this.b[k]) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.b[k]; s.loop = true; s.loopStart = PAD; s.loopEnd = s.buffer.duration - PAD; g.gain.value = 0; let e = s; l = this.l[key] = { s, g, v: 0 }; if (at !== null || key !== k) { l.f = c.createBiquadFilter(); l.f.type = 'lowpass'; e.connect(l.f); e = l.f; if (c.createStereoPanner) { l.p = c.createStereoPanner(); e.connect(l.p); e = l.p; } } e.connect(g); g.connect(dry ? this.mix.vwarn : ENG.has(k) ? this.hull : HOT.has(k) ? this.near : this.world); s.start(0, PAD); }
    if (Math.abs(l.v - vol) > .001 || vol === 0) { l.v = vol; l.g.gain.setTargetAtTime(vol, c.currentTime, t); } l.s.playbackRate.setTargetAtTime(rate, c.currentTime, .05); if (at && l.f) { V.copy(at).applyMatrix4(G.camera.matrixWorldInverse); const d = Math.max(V.length(), 1); l.f.frequency.setTargetAtTime(16000 * Math.exp(-d / 1100) + 500, c.currentTime, .05); l.p?.pan.setTargetAtTime(clamp(V.x / d * .85, -.85, .85), c.currentTime, .04); }
  }
  /** One sound. `at` places it left or right of the camera and dulls it with distance. */
  play(k, vol = 1, { rate = 1, late = 0, at = null, dull = 20000, dry = false, ui = false, hot = false, clear = false } = {}) {
    const c = this.ctx, b = this.b[k]; if (!c || !b || vol < .012 || this.n > (hot || dry ? 44 : 26)) return null; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; let e = s;
    if (at) { const m = G.camera.matrixWorldInverse; V.copy(at).applyMatrix4(m); const d = Math.max(V.length(), 1); dull = Math.min(dull, clear ? 16000 * Math.exp(-d / 5200) + 1100 : 16000 * Math.exp(-d / 1900) + 380); if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(V.x / d * .75, -.75, .75); e.connect(p); e = p; } }
    if (dull < 15000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = dull; e.connect(f); e = f; } e.connect(g); g.connect(ui ? this.mix.vui : dry ? this.mix.vwarn : hot ? this.near : this.world); s.start(c.currentTime + late); this.n++; s.onended = () => { this.n--; g.disconnect(); }; return s;
  }
  every(k, gap, fn) { const n = performance.now() / 1000; if ((this.next[k] || 0) > n) return; this.next[k] = n + gap; fn(); }
  quiet() { for (const k in this.l) this.loop(k, 0, 1, .06); this.lvl = 0; }
  engine(p, view) {
    if (!this.ctx) return; const h = p.heat, ab = p.ctl.boost && !p.dying ? 1 : 0, s = p.speed / 340, in_ = view === 2; for (const f of [this.world, this.hull]) f.frequency.setTargetAtTime(in_ ? 1900 : 20000, this.ctx.currentTime, .15); this.near.frequency.setTargetAtTime(in_ ? 5200 : 20000, this.ctx.currentTime, .15); const m = in_ ? .8 : 1, a10 = p.id === 'a10', deep = p.id === 'b1b' ? .86 : 1, hush = p.id === 'f117' ? .62 : 1;
    this.loop('engine', (.30 + h * .34) * m * hush, (.82 + h * .30) * deep, .15); this.loop('burner', (p.spec.noAB ? 0 : ab * .62 + Math.max(0, h - .7) * .3) * m, (.94 + h * .1) * deep, .10); this.loop('turbine', a10 ? .26 : .10 + .05 * (1 - h), (a10 ? .55 : .72) + h * .38, .2);
    this.loop('wind', clamp(s * s * .16 + Math.max(0, p.g - 4) * .05 + Math.max(0, Math.abs(p.aoa) - .2) * .5, 0, .6), .8 + clamp(s, 0, 1.6) * .35, .1); this.loop('buffet', clamp((G.shake || 0) * .55 + (this.rough || 0) * .7, 0, .9), 1, .06);
    this.cannon(p); this.motors();
  }
  /** Your own gun, and the nearest enemy gun within earshot. */
  cannon(p) {
    const f = G.time - (p.gun.hot ?? -9) < .07, g = GUN[p.id]; if (this.gk && this.gk !== g?.[0]) this.loop(this.gk, 0); if (g && p.spec.gun) { const [k, v, back, r] = g; this.gk = k; this.loop(k, f ? v : 0, clamp(p.spec.gun.rpm / 60 / r, .85, 1.18), f ? .004 : .012); if (f) this.duck(back, .10); else if (this.wasF) this.play(k + 't', v * .62, { hot: true }); this.wasF = f; }
    let n = null, best = 1700; for (const a of G.aircraft) if (a !== p && a.alive && G.time - (a.gun.hot ?? -9) < .09) { const d = a.pos.distanceTo(G.camera.position); if (d < best) { best = d; n = a; } } for (const s of G.ground) if (s.ship && s.alive && G.time - (s.gunHot ?? -9) < .09) { const d = s.pos.distanceTo(G.camera.position); if (d < best) { best = d; n = s; } } const e = n && GUN[n.ship ? 'f15ex' : n.id]; if (this.ek && this.ek !== e?.[0]) this.loop(this.ek, 0, 1, .03, false, 'far' + this.ek); this.ek = e?.[0]; if (e) this.loop(e[0], e[1] * .62 * Math.pow(1 - best / 1700, 1.3), 1, .02, false, 'far' + e[0], n.pos);
  }
  /** A missile with its motor lit, close by: yours leaving, or one coming for you. */
  motors() { let n = null, best = 1500; for (const m of G.missiles) if (m.alive && m.lit && m.t - m.drop < m.burn) { const d = m.pos.distanceTo(G.camera.position); if (d < best) { best = d; n = m; } } const v = n ? Math.pow(1 - best / 1500, 1.8) * (n.target?.isPlayer ? 1.1 : .6) : 0; this.loop('mroar', v, n?.target?.isPlayer ? 1.12 : .95, .05, false, 'mroar', n ? n.pos : this.l.mroar ? null : V); }
  weather(rain, rough) { this.rough = rough; this.loop('rain', G.mode === 'play' ? rain * .8 : 0, 1, .4); }
  /** Warning tones. Only one kind sounds at a time, the most urgent first. */
  caution(k) { const r = { pull: [.42, .95], stall: [.75, .55], damage: [2.6, .8] }[k]; if (this.lvl === 2 && k !== 'pull') return; this.every('ca', r[0], () => this.play(k === 'damage' ? 'caution' : k, r[1], { dry: true })); }
  /** Radar warning: 0 silent, 1 somebody is locked on, 2 missile in the air. */
  rwr(level, tti = 9, locked = true) {
    const l = level === 2 ? 2 : level === 1 && locked ? 1 : 0; if (level && !this.seen) this.play('new', .8, { dry: true }); this.seen = level > 0 || (this.seen && G.time < (this.seenT || 0)); if (level > 0) this.seenT = G.time + 6;
    this.loop('launch', l === 2 ? .62 : 0, clamp(1.35 - tti * .05, 1, 1.35), .012, true); this.loop('locked', l === 1 ? .34 : 0, 1, .02, true); this.lvl = l;
  }
  lockTone(k, seeker) { const ir = seeker === 'ir' && k > 0; this.loop('growl', ir && k < 1 ? .16 + k * .10 : 0, .9 + k * .25, .04, true); this.loop('growl2', ir && k >= 1 ? .24 : 0, 1, .03, true); if (seeker !== 'ir' && k >= 1 && !this.was) this.play('lock', .6, { dry: true }); this.was = k >= 1; }
  lockOn() { this.play('lock', .6, { dry: true }); }
  no() { this.play('no', .6, { dry: true }); }
  /** A kill. Every link of a chain sounds a step higher. extra: medals that come with it, heard right after. */
  kill(n = 1, extra = 0) { this.play('kill', .95, { ui: true, rate: 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.min(n, 8) - 1] / 12) }); this.duck(.3, .25); if (extra) this.medal(.20, n); }
  medal(late = 0, n = 1) { this.play('medal', .62, { ui: true, late, rate: 2 ** ([0, 0, 2, 4, 5, 7][Math.min(n, 5)] / 12) }); }
  orderDone() { this.play('order', .85, { ui: true, late: .30 }); } promoted() { this.play('rank', .95, { ui: true }); } fitted() { this.play('fit', .85, { ui: true }); } rivalIn() { this.play('rival', .85, { ui: true }); this.duck(.45, 1.2); } slowmo() { this.play('slow', .9, { ui: true }); this.duck(.7, 1.6); }
  tick(k = 0) { this.play('tick', .5, { ui: true, rate: 1 + k * .6 }); }
  click(rate = 1) { this.play('click', .5, { ui: true, rate }); }
  /** Menu sounds: a soft breath of air for something that slides in, deeper for bigger moves. */
  swish(rate = 1.6, vol = .25) { this.play('whoosh', vol, { ui: true, rate }); }
  /** An explosion. jet: an aircraft, which has three sounds of its own, never the same one twice in a row. mine: you did that, so you hear it wherever it is. The wait for the sound to arrive is shorter than in life, or it would no longer belong to the flash. */
  boom(p, size, { jet = false, mine = false } = {}) {
    if (!this.ctx) return; const d = G.camera.position.distanceTo(p); let v = clamp(1.45 * (size * 30) / (d + size * 18), 0, 1.25); if (jet) v = Math.max(v * 1.15, mine ? clamp(1.2 - d / 15000, .6, 1.15) : clamp(.85 - d / 8000, 0, .85)); if (v < .03) return;
    let k; if (jet) { k = 1 + Math.random() * 3 | 0; if (k === this.lastJ) k = k % 3 + 1; this.lastJ = k; k = 'jet' + k; } else k = d > 3400 ? 'far' + (1 + Math.random() * 2 | 0) : (size > 40 ? 'big' : 'blast') + (1 + Math.random() * 3 | 0);
    const hot = jet || v > .35, late = Math.min(d / 340, .05 + d / 5200, 1.4); this.play(k, v * (hot ? 1.15 : .9), { rate: jet ? rand(.94, 1.05) : clamp(1.2 - size / 170, .74, 1.2) * rand(.93, 1.07), late, at: p, hot, clear: mine }); if (v > .4) setTimeout(() => this.duck(Math.min(.6, v * .55), .35), late * 1000);
  }
  /** The motor lights. A heat seeker hisses off the rail, a radar missile roars, the big ones shake the ground. */
  launch(p, w, mine) {
    const d = G.camera.position.distanceTo(p), t = w.type; if (t === 'ballistic') return this.play('sam', clamp(1.4 - d / 9000, 0, 1.1), { rate: .7, late: Math.min(d / 340, 2.5), at: p, hot: d < 2500 }); if (t === 'bomb' || t === 'glide') return; const own = mine && d < 400, v = own ? 1.15 : clamp(1.05 - d / 4200, 0, 1);
    const k = t === 'rocket' ? 'rocket' + (Math.random() < .5 ? 1 : 2) : t === 'cruise' ? 'cruise' : w.sam && d > 250 ? 'sam' : w.cls === 'ir' ? 'fox2' : w.heavy ? 'fox4' : 'fox3'; this.play(k, v * (t === 'rocket' ? .75 : 1), { rate: rand(.95, 1.05), late: own ? 0 : Math.min(d / 340, .9), at: own ? null : p, hot: own || d < 1200 }); if (own && t !== 'rocket') this.duck(.45, .5);
  }
  release() { this.play('release', .9); }
  flare(p) { this.play('flares', clamp(1 - G.camera.position.distanceTo(p) / 900, 0, 1) * .9, { rate: rand(.95, 1.05), at: p }); }
  /** Your rounds on his skin. */
  pang(p) { this.every('pang', .06, () => { const d = G.camera.position.distanceTo(p); this.play('pang' + (1 + Math.random() * 3 | 0), clamp(1.5 - d / 1900, .25, 1.3), { rate: rand(.85, 1.2), at: p, hot: true }); }); }
  /** A round going past your canopy. */
  snap(p) { this.every('snap', .05, () => this.play('snap' + (1 + Math.random() * 3 | 0), 1.5, { rate: rand(.85, 1.2), at: p, hot: true })); }
  /** Something big hit you. */
  struck() { this.every('struck', .2, () => { this.play('struck' + (Math.random() < .5 ? 1 : 2), 1.3, { rate: rand(.92, 1.06), hot: true }); this.duck(.6, .5); }); }
  clank() { this.every('clank', .09, () => this.play(Math.random() < .5 ? 'hit1' : 'hit2', .95, { rate: rand(.85, 1.15) })); }
  tear() { this.play('tear', 1); }
  /** The turret laser of the J-36. */
  zap() { this.play('lasert', .9, { hot: true }); }
  catapult() { this.play('catapult', 1, { dry: true }); }
  whoosh() { this.play('release', .6, { rate: .7 }); }
  sonic(v = 1) { this.play('sonic', v); }
  flyby(p, speed) { this.play('flyby', clamp(speed / 300, .5, 1.1), { rate: clamp(speed / 300, .8, 1.3) }); }
  whooshBy() { this.play('whoosh', 1, { rate: rand(.95, 1.15) }); G.shake = Math.max(G.shake, .5); }
  thunder(d) { const k = d < 900 ? 1 : d < 2600 ? 2 : d < 7000 ? 3 : 4; this.play('thunder' + k, clamp(1.15 - d / 15000, .25, 1), { rate: rand(.9, 1.08), late: Math.min(d / 343, 26) }); }
}
