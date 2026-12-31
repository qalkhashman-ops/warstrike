import * as THREE from 'three';
import { G, clamp, rand } from './state.js';
import { S, on } from './settings.js';
/* All sounds are made offline by tools/sfx.py and mixed here. There are no voices: warnings are F/A-18 style tones, with a line of small text at the bottom of the screen.
 * new: a radar has found you.  locked: slow two-tone, a radar is locked on you.  launch: fast two-tone, a missile is on its way, faster as it gets close. */
const LOOPS = ['engine', 'burner', 'turbine', 'wind', 'buffet', 'rain', 'm61', 'gau8', 'gsh', 'locked', 'launch', 'growl', 'growl2'], PAD = .12, V = new THREE.Vector3();
const ONES = ['new', 'caution', 'pull', 'stall', 'lock', 'no', 'click', 'guntail', 'blast1', 'blast2', 'big1', 'big2', 'far1', 'far2', 'missile', 'rocket', 'sam', 'release', 'flares', 'whoosh', 'flyby', 'sonic', 'hit1', 'hit2', 'tear', 'thunder1', 'thunder2', 'thunder3', 'thunder4'];
const ENG = new Set(['engine', 'burner', 'turbine', 'wind', 'buffet', 'rain']), GUN = { a10: ['gau8', 65], su57: ['gsh', 27], su35: ['gsh', 27], typhoon: ['gsh', 26] };
export class Audio {
  constructor() { this.on = true; this.ctx = null; this.next = {}; this.b = {}; this.l = {}; this.n = 0; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C(); this.out = c.createGain(); this.mix = {}; for (const m of ['veng', 'vfx', 'vwarn', 'vui']) { const g = this.mix[m] = c.createGain(); g.connect(this.out); }
    const k = c.createDynamicsCompressor(); k.threshold.value = -14; k.knee.value = 12; k.ratio.value = 5; k.attack.value = .004; k.release.value = .22; this.out.connect(k); k.connect(c.destination);
    this.world = c.createBiquadFilter(); this.world.type = 'lowpass'; this.world.frequency.value = 20000; this.world.Q.value = .3; this.world.connect(this.mix.vfx); this.hull = c.createBiquadFilter(); this.hull.type = 'lowpass'; this.hull.frequency.value = 20000; this.hull.Q.value = .3; this.hull.connect(this.mix.veng); this.level(); // everything outside the canopy goes through here
    if (!this.bound) { this.bound = true; on(['vol', 'veng', 'vfx', 'vwarn', 'vui'], () => this.level()); }
    this.load();
  }
  level() { if (!this.ctx) return; this.out.gain.setTargetAtTime(this.on ? .8 * S.vol / 100 : 0, this.ctx.currentTime, .03); for (const m in this.mix) this.mix[m].gain.setTargetAtTime(S[m] / 100, this.ctx.currentTime, .03); }
  async load() { const get = async k => { try { const r = await fetch(`sound/${k}.mp3`); if (r.ok) this.b[k] = await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch { /* the game works without this sound */ } }; for (const k of [...LOOPS, ...ONES]) await get(k); }
  toggle() { this.on = !this.on; this.level(); return this.on; }
  /** Volume and speed of a loop. It starts the first time it is heard. */
  loop(k, vol, rate = 1, t = .08, dry = false) {
    if (!this.ctx) return; let l = this.l[k]; const c = this.ctx; if (!l) { if (vol < .002 || !this.b[k]) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.b[k]; s.loop = true; s.loopStart = PAD; s.loopEnd = s.buffer.duration - PAD; g.gain.value = 0; s.connect(g); g.connect(dry ? this.mix.vwarn : ENG.has(k) ? this.hull : this.world); s.start(0, PAD); l = this.l[k] = { s, g, v: 0 }; }
    if (Math.abs(l.v - vol) > .001 || vol === 0) { l.v = vol; l.g.gain.setTargetAtTime(vol, c.currentTime, t); } l.s.playbackRate.setTargetAtTime(rate, c.currentTime, .05);
  }
  /** One sound. `at` places it left or right of the camera and dulls it with distance. */
  play(k, vol = 1, { rate = 1, late = 0, at = null, dull = 20000, dry = false, ui = false } = {}) {
    const c = this.ctx, b = this.b[k]; if (!c || !b || vol < .012 || this.n > 26) return null; const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; let e = s;
    if (at) { const m = G.camera.matrixWorldInverse; V.copy(at).applyMatrix4(m); const d = Math.max(V.length(), 1); dull = Math.min(dull, 16000 * Math.exp(-d / 1900) + 380); if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(V.x / d * .75, -.75, .75); e.connect(p); e = p; } }
    if (dull < 15000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = dull; e.connect(f); e = f; } e.connect(g); g.connect(ui ? this.mix.vui : dry ? this.mix.vwarn : this.world); s.start(c.currentTime + late); this.n++; s.onended = () => { this.n--; g.disconnect(); }; return s;
  }
  every(k, gap, fn) { const n = performance.now() / 1000; if ((this.next[k] || 0) > n) return; this.next[k] = n + gap; fn(); }
  quiet() { for (const k in this.l) this.loop(k, 0, 1, .06); this.lvl = 0; }
  engine(p, view) {
    if (!this.ctx) return; const h = p.heat, ab = p.ctl.boost && !p.dying ? 1 : 0, s = p.speed / 340, in_ = view === 2; for (const f of [this.world, this.hull]) f.frequency.setTargetAtTime(in_ ? 1900 : 20000, this.ctx.currentTime, .15); const m = in_ ? .8 : 1, a10 = p.id === 'a10', deep = p.id === 'b1b' ? .86 : 1, hush = p.id === 'f117' ? .62 : 1;
    this.loop('engine', (.30 + h * .34) * m * hush, (.82 + h * .30) * deep, .15); this.loop('burner', (p.spec.noAB ? 0 : ab * .62 + Math.max(0, h - .7) * .3) * m, (.94 + h * .1) * deep, .10); this.loop('turbine', a10 ? .26 : .10 + .05 * (1 - h), (a10 ? .55 : .72) + h * .38, .2);
    this.loop('wind', clamp(s * s * .16 + Math.max(0, p.g - 4) * .05 + Math.max(0, Math.abs(p.aoa) - .2) * .5, 0, .6), .8 + clamp(s, 0, 1.6) * .35, .1); this.loop('buffet', clamp((G.shake || 0) * .55 + (this.rough || 0) * .7, 0, .9), 1, .06);
    const f = p.gun.firing, [k, r] = GUN[p.id] || ['m61', 100]; for (const q of ['m61', 'gau8', 'gsh']) if (q !== k) this.loop(q, 0); this.loop(k, f ? .95 : 0, clamp((p.spec.gun?.rpm || 6000) / 60 / r, .7, 1.25), f ? .008 : .02); if (this.wasF && !f) this.play('guntail', .7); this.wasF = f;
  }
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
  click(rate = 1) { this.play('click', .5, { ui: true, rate }); }
  /** Menu sounds: a soft breath of air for something that slides in, deeper for bigger moves. */
  swish(rate = 1.6, vol = .25) { this.play('whoosh', vol, { ui: true, rate }); }
  boom(p, size) {
    if (!this.ctx) return; const d = G.camera.position.distanceTo(p), v = clamp(1.25 * (size * 26) / (d + size * 16), 0, 1); if (v < .03) return; const far = d > 2600, big = size > 40, k = (far ? 'far' : big ? 'big' : 'blast') + (Math.random() < .5 ? 1 : 2); this.play(k, v, { rate: clamp(1.25 - size / 160, .72, 1.25) * rand(.93, 1.07), late: Math.min(d / 340, 9), at: p });
  }
  launch(p, type) { const d = G.camera.position.distanceTo(p); if (type === 'ballistic') return this.play('sam', clamp(1.3 - d / 9000, 0, 1), { rate: .7, late: Math.min(d / 340, 8), at: p }); const own = d < 90, v = own ? 1 : clamp(1 - d / 4200, 0, 1) * .9; if (type === 'bomb' || type === 'glide') { this.play('release', v * .9); return; } this.play(type === 'rocket' ? 'rocket' : own ? 'missile' : 'sam', v * (type === 'rocket' ? .8 : 1), { rate: rand(.94, 1.06), late: own ? 0 : Math.min(d / 340, 6), at: own ? null : p }); }
  release() { this.play('release', .9); }
  flare(p) { this.play('flares', clamp(1 - G.camera.position.distanceTo(p) / 900, 0, 1) * .9, { rate: rand(.95, 1.05), at: p }); }
  clank() { this.every('clank', .09, () => this.play(Math.random() < .5 ? 'hit1' : 'hit2', .95, { rate: rand(.85, 1.15) })); }
  tear() { this.play('tear', 1); }
  whoosh() { this.play('release', .6, { rate: .7 }); }
  sonic(v = 1) { this.play('sonic', v); }
  flyby(p, speed) { this.play('flyby', clamp(speed / 300, .5, 1.1), { rate: clamp(speed / 300, .8, 1.3) }); }
  whooshBy() { this.play('whoosh', 1, { rate: rand(.95, 1.15) }); G.shake = Math.max(G.shake, .5); }
  thunder(d) { const k = d < 900 ? 1 : d < 2600 ? 2 : d < 7000 ? 3 : 4; this.play('thunder' + k, clamp(1.15 - d / 15000, .25, 1), { rate: rand(.9, 1.08), late: Math.min(d / 343, 26) }); }
}
