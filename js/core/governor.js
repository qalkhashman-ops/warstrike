import { S } from './settings.js';
import { G } from './state.js';

/** How far the picture may shrink, as a share of its width: while chasing a fast screen, and while the game runs below 57 frames a second. */
const FLOOR = { LOW: { smooth: [.5, .42], balanced: [.68, .5], sharp: [.85, .6] }, MED: { smooth: [.56, .5], balanced: [.7, .56], sharp: [.85, .66] }, HIGH: { smooth: [.66, .58], balanced: [.76, .64], sharp: [.88, .72] } };
/** A sharper picture may cost this much time once the smallest one cannot reach the goal anyway. Below the floor a tablet gains a few frames and loses all the detail that High is for. */
const WORTH = { LOW: 1.03, MED: 1.06, HIGH: 1.10 };
/**
 * Keeps the frame rate by trading resolution, a few percent at a time, several times a second.
 * Two rules it never breaks: it never lowers its goal, and it never keeps a sharper picture that costs frames.
 *   too slow     down at once, as far as the floor, and it stays there
 *   room left    up a little. If frames then come late that was too far, and it remembers so for a while
 *   at the floor and under 48 frames a second: the far distance gets simpler too (G.ease), in three steps. If all three together gain nothing they are taken back
 *   at the floor and still slow: now and then it tries a sharper picture for a moment. Only if that costs nothing at all (the processor or the screen sets the pace) the sharpness stays, until the first sign that it does cost something
 * The menu and the flight are different worlds: what is learned in one says nothing about the other, so each has its own memory.
 */
export class Governor {
  constructor(post) {
    this.p = post; this.hz = G.hz || 60; this.ms = []; this.key = 'wsPix_' + G.qName; this.heat = 1; this.part = ''; this.mem = {}; this.fps = 0;
    let s = 0; try { s = +localStorage.getItem(this.key); } catch { /* no storage */ } post.scale = this.fly = s >= .4 && s <= 1 ? s : G.q.label === 'LOW' ? .62 : .8; this.E = { t: 0, sum: 0, n: 0, from: 1e9, rest: 2, calm: 0, hold: 30 }; let e = 0; try { e = +localStorage.getItem(this.key + 'E') || 0; } catch { /* no storage */ } G.ease = Math.min(3, Math.max(0, e | 0)); this.forget(); // better soft for a moment than slow for a moment
  }
  forget() { this.ms.length = 0; this.wait = .3; this.calm = 0; this.cap = 1; this.capT = 0; this.capN = 6; this.trial = null; this.test = null; this.free = null; this.testT = 5; this.testN = 5; this.saveT = 2; }
  /** A new goal: the screen's own pace, or the limit from the settings if that is lower. */
  pace(hz) { this.hz = S.cap ? Math.min(hz, S.cap) : hz; this.forget(); }
  /** 'menu' or 'fly'. */
  enter(part) { if (part === this.part) return; const P = this.p; if (this.part) this.mem[this.part] = P.scale; P.scale = Math.min(this.mem[part] ?? (part === 'fly' ? this.fly : P.scale), this.heat); this.part = part; this.forget(); }
  /** A hot tablet slows its own chips down, all at once. Asking for a little less before that happens keeps the pace even. Android tells us through the app. */
  warmth() {
    let h = 0; try { h = window.Shell?.heat ? window.Shell.heat() : 0; } catch { /* an older app */ } const level = h / 1000 | 0, room = h % 1000; this.hot = level; // status 0 to 6, and how near throttling is in percent
    const want = level >= 3 ? .62 : level === 2 || room >= 97 ? .78 : level === 1 || room >= 90 ? .9 : 1; this.heat = want < this.heat ? want : Math.min(want, this.heat + .02);
  }
  /** Called while the picture is at its smallest and frames still take too long. */
  strain(ms, span) {
    const E = this.E; if (ms < 20.8 || (E.rest -= span) > 0) { E.t = E.sum = E.n = 0; return; } E.sum += ms; E.n++; if ((E.t += span) < 1.4) return; const avg = E.sum / E.n; E.t = E.sum = E.n = 0;
    if (!G.ease) E.from = avg; if (G.ease < 3) { G.ease++; this.keepEase(); return; } if (avg > E.from * .93 && this.hz > 75) { G.ease = 0; this.keepEase(); E.rest = 150; } else E.rest = 20;
  }
  /** Plenty of room again for a long time: bring the distance back, one step at a time. */
  relax(ms, span) { const E = this.E; if (!G.ease) return; if (ms > Math.max(14.6, 1060 / this.hz)) { E.calm = Math.max(0, E.calm - span * 2); return; } if ((E.calm += span) > E.hold) { E.calm = 0; E.hold = Math.min(900, E.hold * 2); G.ease--; this.keepEase(); } }
  keepEase() { try { localStorage.setItem(this.key + 'E', G.ease); } catch { /* fine without */ } }
  set(s) { s = Math.min(1, Math.max(.4, s)); if (Math.abs(s - this.p.scale) < .004) return; this.p.scale = s; this.wait = .05; this.ms.length = 0; }
  step(dt) {
    const P = this.p; if (G.noAdapt) return; this.enter(G.mode === 'menu' ? 'menu' : 'fly'); if ((this.hotT = (this.hotT ?? 5) - dt) < 0) { this.hotT = 10; this.warmth(); } if (!S.autores) { P.scale = S.res / 100; return; }
    if ((this.wait -= dt) > 0) return; const menu = this.part === 'menu', hz = menu ? Math.min(this.hz, 60) : this.hz, L = this.ms; L.push(dt * 1000); const n = hz > 100 ? 18 : 12, far = 1450 / hz; let sum = 0, late = 0; for (let i = L.length - 1; i >= 0 && i > L.length - 7; i--) if (L[i] > far) late++;
    const rush = late >= 6, over = L.length > 3 && L.length * L[L.length - 1] > 260; if (L.length < n && !rush && !(over && L.length >= 7)) return; // six late in a row: no need to watch any longer
    const a = L.slice().sort((x, y) => x - y), cut = Math.max(1, a.length >> 3); for (let i = 0; i < a.length - cut; i++) sum += a[i]; const ms = sum / (a.length - cut), span = ms * a.length / 1000; L.length = 0; this.fps = 1000 / ms; // the slowest few are hitches, and fewer pixels would not have helped those
    if (this.fps > this.hz * 1.04 && !S.cap && !menu) this.hz = Math.min(165, this.fps);
    if (!menu) this.relax(ms, span); const goal = 1000 / hz, slow = ms > goal * 1.07, bad = ms > 17.6, Fl = FLOOR[G.q.label] || FLOOR.MED, worth = WORTH[G.q.label] || 1.05, lim = Fl[S.keep] || Fl.smooth, floor = menu ? .6 : bad ? lim[1] : lim[0], old = P.scale;
    if (this.capT > 0 && (this.capT -= span) <= 0) this.cap = 1; if (old > this.heat + .01) return this.set(this.heat);
    if (!menu && (this.saveT -= span) <= 0) { this.saveT = 5; if (!this.test && !this.free) try { localStorage.setItem(this.key, P.scale.toFixed(2)); } catch { /* fine without */ } }
    if (!slow) { // fast enough
      this.test = null; if (this.free && ms < goal * 1.05) this.free = null; this.calm += span; if (this.trial && this.calm > .5) this.trial = null;
      const top = Math.min(this.cap, this.heat); if (old < top - .004 && this.calm > 1.2) { this.trial = old; this.calm = 0; this.set(Math.min(top, old * 1.05)); } return;
    }
    if (!menu && old <= floor + .004 && !this.test) this.strain(ms, span); this.calm = 0; if (this.trial) { const s = this.trial; this.trial = null; this.cap = s; this.capT = this.capN = Math.min(90, this.capN * 1.8); return this.set(s); } // that was one step too far up
    const back = () => { this.test = this.free = null; this.testT = this.testN = Math.min(160, this.testN * 2); this.set(floor); };
    if (this.test) { // did the sharper picture cost anything?
      const t = this.test; t.sum += ms; if (++t.n < 3) return; this.test = null; if (t.sum / t.n > t.ms * worth) return back(); this.free = { ms: t.ms, scale: old }; this.testT = 1.5; return;
    }
    if (this.free) { if (ms > this.free.ms * (worth + .04)) return back(); } else if (old > floor + .004) return this.set(Math.max(floor, old * Math.min(.95, Math.max(rush ? .7 : .8, Math.sqrt(goal / ms) * .98))));
    this.avg = this.avg && this.testT < this.testN ? this.avg + (ms - this.avg) * .4 : ms; if (old > Math.min(1, this.heat) - .01 || (this.testT -= span) > 0) return; this.test = { ms: Math.min(this.free?.ms ?? 1e9, this.avg), sum: 0, n: 0 }; this.set(Math.min(this.heat, old * 1.28));
  }
}
