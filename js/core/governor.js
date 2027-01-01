import { S } from './settings.js';
import { G } from './state.js';

/** How far the picture may shrink, as a share of its width: while chasing a fast screen, and while the game runs below 52 frames a second. */
const FLOOR = { smooth: [.5, .42], balanced: [.68, .5], sharp: [.85, .6] };
/**
 * Keeps the frame rate by trading resolution, a few percent at a time, several times a second.
 * It goes down as soon as frames come late. It goes back up when there is room, and remembers for a while how far up was too far.
 * If the fewest pixels allowed change nothing, then the processor, the screen or Android sets the pace: the sharpness comes back and that rate becomes the goal.
 */
export class Governor {
  constructor(post) {
    this.p = post; this.hz = G.hz || 60; this.held = 0; this.fps = 0; this.ms = []; this.key = 'wsScale_' + G.qName; this.timer = new GpuClock(); this.heat = 1; this.forget();
    try { const s = +localStorage.getItem(this.key); if (s >= .4 && s <= 1) post.scale = s; } catch { /* no storage: start sharp */ }
  }
  forget() { this.ms.length = 0; this.wait = .8; this.calm = 0; this.cap = 1; this.capT = 0; this.capN = 6; this.trial = null; this.probe = null; this.rest = 0; this.restN = 12; this.saveT = 0; }
  /** A new goal: the screen's own pace, or the limit from the settings if that is lower. */
  pace(hz) { this.hz = S.cap ? Math.min(hz, S.cap) : hz; this.held = 0; this.forget(); }
  /** A hot tablet slows its own chips down, all at once. Asking for a little less before that happens keeps the pace even. Android tells us through the app. */
  warmth() {
    let h = 0; try { h = window.Shell?.heat ? window.Shell.heat() : 0; } catch { /* an older app */ } const level = h / 1000 | 0, room = h % 1000; // status 0 to 6, and how near throttling is in percent
    const want = level >= 3 ? .62 : level === 2 || room >= 97 ? .78 : level === 1 || room >= 90 ? .9 : 1; this.heat = want < this.heat ? want : Math.min(want, this.heat + .02);
  }
  begin() { this.timer.begin(); } end() { this.timer.end(); }
  set(s) { s = Math.min(1, Math.max(.4, s)); if (Math.abs(s - this.p.scale) < .004) return; this.p.scale = s; this.wait = .05; }
  step(dt) {
    const P = this.p; if (G.noAdapt) return; if ((this.hotT = (this.hotT ?? 5) - dt) < 0) { this.hotT = 5; this.warmth(); } if (!S.autores) { P.scale = S.res / 100; return; } this.timer.read(); if (this.saveT > 0) this.saveT -= dt;
    if ((this.wait -= dt) > 0) return; const L = this.ms; L.push(dt * 1000); const n = this.hz > 100 ? 20 : this.hz > 70 ? 16 : 12, far = 1450 / (this.held || this.hz); let sum = 0, late = 0; for (let i = L.length - 1; i >= 0 && i > L.length - 8; i--) if (L[i] > far) late++;
    const rush = late >= 6; if (L.length < n && !rush) return; // six late out of seven: no need to watch any longer
    L.sort((a, b) => a - b); const cut = Math.max(1, L.length >> 3); sum = 0; for (let i = 0; i < L.length - cut; i++) sum += L[i]; const ms = sum / (L.length - cut), span = ms * L.length / 1000; L.length = 0; this.fps = 1000 / ms; // the slowest few are hitches, and fewer pixels would not have helped those
    if (this.fps > this.hz * 1.04 && !S.cap) { this.hz = Math.min(165, this.fps); this.held = 0; } if (this.held && this.fps > this.held * 1.08) this.held = 0; // a limit can be lifted
    const goal = 1000 / (this.held || this.hz), slow = ms > goal * 1.07, bad = ms > 19.2, lim = FLOOR[S.keep] || FLOOR.smooth, floor = Math.min(P.scale, bad ? lim[1] : lim[0]), old = P.scale, top = Math.min(this.cap, this.heat);
    const gpu = this.timer.ms, known = gpu > 0 && gpu < ms * 1.3; // with a clock on the graphics chip we know how much room there is; without one we have to try
    if (this.capT > 0 && (this.capT -= span) <= 0) this.cap = 1; if (old > this.heat + .01) return this.set(this.heat);
    if (slow) {
      this.calm = 0; if (this.trial) { const s = this.trial; this.trial = null; this.cap = s; this.capT = this.capN = Math.min(90, this.capN * 1.8); return this.set(s); } // that was one step too far up
      if (this.rest > 0) { this.rest -= span; return; } const b = this.probe ??= { ms, scale: old };
      if (old <= floor + .004) { if (old < b.scale - .02 && ms > b.ms * .94) { this.held = Math.round(this.fps); this.rest = this.restN; this.restN = Math.min(240, this.restN * 2); this.probe = null; this.set(b.scale); } return; } // judged at the bottom only: a screen shows a frame one or two refreshes late, never one and a half, so halfway down nothing may seem to change
      return this.set(Math.max(floor, old * Math.min(.97, Math.max(rush ? .76 : .86, Math.sqrt(known && gpu > goal * .8 ? goal * .9 / gpu : goal / ms)))));
    }
    this.probe = null; this.calm += span; if (this.trial && this.calm > .5) this.trial = null; if (this.saveT <= 0) { this.saveT = 5; try { localStorage.setItem(this.key, P.scale.toFixed(2)); } catch { /* fine without */ } }
    const room = known ? goal * .86 / gpu : 0;
    if (old < top - .004 && (room > 1.06 ? this.calm > .35 : this.calm > (known ? 8 : 1.2))) { this.trial = old; this.calm = 0; this.set(Math.min(top, old * (known && room > 1.06 ? Math.min(1.12, Math.sqrt(room)) : 1.05))); }
  }
}
/** Time the graphics chip spent on a frame, where the driver will tell. Looks at every sixth frame only. */
class GpuClock {
  constructor() { const gl = G.renderer.getContext(); this.gl = gl; this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.n = 0; this.ms = 0; this.q = null; this.open = false; this.odd = 0; }
  begin() { if (!this.x || this.q || this.n++ % 6) return; this.q = this.gl.createQuery(); this.gl.beginQuery(this.x.TIME_ELAPSED_EXT, this.q); this.open = true; }
  end() { if (this.open) { this.gl.endQuery(this.x.TIME_ELAPSED_EXT); this.open = false; } }
  read() {
    const { gl, q } = this; if (!q || this.open || !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return; const t = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6, off = gl.getParameter(this.x.GPU_DISJOINT_EXT); gl.deleteQuery(q); this.q = null;
    if (off) return; if (!(t > .05 && t < 250)) { if (++this.odd > 20) { this.x = null; this.ms = 0; } return; } this.ms = this.ms ? this.ms + (t - this.ms) * .35 : t; // some drivers only ever say zero
  }
}
