import { G, clamp, rand } from './state.js';
/* Engines, guns, blasts and tones are synthesised. The cockpit warning voice and the radio are short clips in sound/. */
const CLIPS = ['overg', 'missile', 'pullup', 'altitude', 'stall', 'lock', 'shoot', 'warning', 'damage', ...['scramble', 'vampire', 'splash', 'splash2', 'leak', 'strike', 'good', 'sead', 'radar', 'sweep', 'ffa', 'ace', 'done', 'fail', 'fox2', 'fox3', 'rifle', 'magnum', 'wave', 'tel', 'sam'].map(k => 'r_' + k)];
export class Audio {
  constructor() { this.on = true; this.ctx = null; this.next = {}; this.clip = {}; this.last = {}; this.queue = []; this.talk = { until: 0, prio: 0 }; }
  async clips() { for (const k of CLIPS) { try { const r = await fetch(`sound/${k}.mp3`); if (r.ok) this.clip[k] = await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch { /* the game works without this clip */ } } }
  start() {
    if (this.ctx) { this.ctx.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = this.ctx = new C(); this.out = c.createGain(); this.out.gain.value = this.on ? .55 : 0; const k = c.createDynamicsCompressor(); this.out.connect(k); k.connect(c.destination); this.clips();
    const b = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.out); s.start(); return { fl, g }; };
    this.rumble = loop('lowpass', 180, .6); this.whine = loop('bandpass', 1500, 5); this.wind = loop('highpass', 2400, .3);
    const o = this.gunO = c.createOscillator(), og = this.gunG = c.createGain(); o.type = 'sawtooth'; o.frequency.value = 58; og.gain.value = 0; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; o.connect(lp); lp.connect(og); og.connect(this.out); o.start(); this.gunN = loop('bandpass', 520, .7);
    // BRRRT: noise chopped at the cannon's firing rate, plus a sub-octave body
    const am = c.createGain(), lfo = this.lfo = c.createOscillator(), src = c.createBufferSource(), bf = c.createBiquadFilter(), bg = this.brt = c.createGain(), sh = c.createWaveShaper(); src.buffer = b; src.loop = true; bf.type = 'lowpass'; bf.frequency.value = 1500; bf.Q.value = 1.2; am.gain.value = .5; lfo.type = 'sawtooth'; lfo.frequency.value = 65; lfo.connect(am.gain); sh.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 3.2)); bg.gain.value = 0; src.connect(bf); bf.connect(am); am.connect(sh); sh.connect(bg); bg.connect(this.out); src.start(); lfo.start();
  }
  toggle() { this.on = !this.on; if (this.ctx) this.out.gain.value = this.on ? .55 : 0; return this.on; }
  quiet() { if (!this.ctx) return; for (const g of [this.rumble.g, this.whine.g, this.wind.g, this.gunG, this.gunN.g, this.brt]) g.gain.setTargetAtTime(0, this.ctx.currentTime, .08); }
  engine(p) { if (!this.ctx) return; const t = this.ctx.currentTime, h = p.heat, s = p.speed / 600; this.rumble.g.gain.setTargetAtTime(.16 + h * .5, t, .1); this.rumble.fl.frequency.setTargetAtTime(110 + h * 330, t, .15); this.whine.g.gain.setTargetAtTime(p.id === 'a10' ? .09 : .035, t, .2); this.whine.fl.frequency.setTargetAtTime(900 + h * 1300, t, .2); this.wind.g.gain.setTargetAtTime(clamp(s * .06 + Math.max(0, p.g - 4) * .02 + Math.max(0, Math.abs(p.aoa) - .25) * .22, 0, .3), t, .1); const f = p.gun.firing, big = p.id === 'a10', rate = p.spec.gun.rpm / 60; this.gunO.frequency.value = big ? 32.5 : clamp(rate, 28, 100); this.gunG.gain.setTargetAtTime(f ? (big ? .55 : .24) : 0, t, .015); this.gunN.g.gain.setTargetAtTime(f && !big ? .4 : 0, t, .015); this.brt.gain.setTargetAtTime(f && big ? .95 : 0, t, f ? .02 : .05); if (big && this.wasF && !f) this.burst(1.1, 420, 60, .5); this.wasF = f; }
  burst(dur, f0, f1, vol, type = 'lowpass', delay = 0) { const c = this.ctx; if (!c || vol < .01) return; const t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.playbackRate.value = rand(.8, 1.15); f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(f); f.connect(g); g.connect(this.out); s.start(t, rand(1), dur + .1); }
  tone(f, dur, vol, type = 'square') { const c = this.ctx; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.setTargetAtTime(0, t + dur * .7, dur * .12); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + .05); }
  /** A spoken line. Warnings interrupt radio chatter; the same line will not repeat within `gap` seconds. Radio lines wait their turn. */
  voice(k, gap = 0, prio = 1) {
    const c = this.ctx, b = this.clip[k]; if (!c || !b) return; const t = c.currentTime; if (t - (this.last[k] ?? -99) < gap) return; const radio = k.startsWith('r_');
    if (t < this.talk.until) { if (prio <= this.talk.prio) { if (radio && prio === 2 && this.queue.length < 2 && !this.queue.includes(k)) this.queue.push(k); return; } try { this.talk.s.stop(); } catch { /* already over */ } }
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = radio ? .95 : 1.5; s.connect(g); g.connect(this.out); s.start(); this.last[k] = t; this.talk = { s, until: t + b.duration + .12, prio }; s.onended = () => { if (this.talk.s === s && this.queue.length) this.voice(this.queue.shift(), 0, 2); };
  }
  /** The double crack of a shock front, with a low thud under it. */
  sonic(v = 1) { for (const d of [0, .11]) { this.burst(.18, 5200, 240, .85 * v, 'lowpass', d); this.burst(1.1, 150, 30, .9 * v, 'lowpass', d); } this.burst(3, 260, 45, .45 * v, 'lowpass', .2); }
  /** A jet passing close: the pitch drops as it goes by. */
  flyby(p, speed) { const v = clamp(speed / 320, .4, 1.1); this.burst(2.1, 2600, 160, .6 * v, 'bandpass'); this.burst(2.6, 420, 50, .75 * v); }
  whooshBy(p) { this.burst(.5, 5200, 700, .7, 'bandpass'); this.burst(.7, 700, 80, .7); G.shake = Math.max(G.shake, .5); }
  every(k, gap, fn) { const n = performance.now() / 1000; if ((this.next[k] || 0) > n) return; this.next[k] = n + gap; fn(); }
  boom(p, size) { if (!this.ctx) return; const d = G.camera.position.distanceTo(p), v = clamp(1.15 - d / (size * 95), 0, 1), late = Math.min(d / 340, 7); if (v < .02) return; this.burst(.8 + size / 34, 1100 * v + 110, 32, v, 'lowpass', late); if (size > 30) { this.burst(2.6 + size / 24, 260, 28, v * .7, 'lowpass', late + .12); this.burst(.12, 6000, 900, v * v * .8, 'highpass', late); } }
  launch(p, type) { const v = clamp(1 - G.camera.position.distanceTo(p) / 2600, 0, 1); if (v > .02) this.burst(type === 'ballistic' ? 4 : type === 'rocket' ? .5 : 1.3, 2600, 260, v * .6, 'bandpass'); }
  flare(p) { const v = clamp(1 - G.camera.position.distanceTo(p) / 900, 0, 1); for (let i = 0; i < 5; i++) this.burst(.12, 1800, 500, v * .35, 'bandpass', i * .09); }
  clank() { this.every('clank', .09, () => { this.burst(.14, 3200, 500, .4, 'bandpass'); }); }
  whoosh() { this.burst(1.6, 500, 2600, .5, 'bandpass'); this.burst(1.3, 240, 60, .5); }
  lockTone(k, seeker) { if (seeker === 'ir') { this.every('lk', k >= 1 ? .09 : .16, () => this.tone(k >= 1 ? 760 : 310 + k * 160, .1, .03, 'sawtooth')); return; } if (k >= 1) this.every('lk', .11, () => this.tone(1180, .11, .035)); else if (k > .05) this.every('lk', .34, () => this.tone(820, .06, .03)); }
  rwr(level, tti = 9) { if (level === 2) this.every('rwr', clamp(tti * .045, .09, .4), () => this.tone(tti < 3 ? 2050 : 1650, .06, .05)); else if (level === 1) this.every('rwr', .8, () => this.tone(980, .12, .035)); }
  click() { this.tone(660, .05, .05, 'sine'); }
}
