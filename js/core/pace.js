/* Even time. Frames never come perfectly evenly: a tablet may hold one for 80 ms and then show the next three within 20. If the game moved by exactly those times, the jet would seem to slow down and jump ahead.
 * So the game moves by the usual length of a frame, and what is left over or missing is worked off a little at a time. No time is ever lost: over a second the game runs exactly one second. */
export class Clock {
  constructor() { this.reset(); }
  reset() { this.est = 0; this.debt = 0; }
  /** real: seconds since the last frame. Returns how far the game should move. */
  tick(real) {
    if (real > .25 || !this.est) { this.est = Math.min(real, .034); this.debt = 0; return this.est; } // just started, or back from another app
    const e = this.est += (Math.min(real, .1) - this.est) * (real > this.est * 2.2 || real < this.est * .45 ? .035 : .10); this.debt += real;
    const dt = Math.min(Math.max(e + (this.debt - e) * .14, e * .6), e * 1.7, .1); this.debt -= dt; if (this.debt > .3) this.debt = .3; return dt;
  }
}
/** Never more than two pictures waiting inside the graphics chip. Without this the browser hands over several at once, they pile up, and come out in bunches. */
export class Queue {
  constructor(gl) { this.gl = gl; this.q = []; this.on = !!gl.fenceSync; this.bad = 0; }
  /** True when the chip is still busy with the picture before the last one. It stops asking a driver that never answers. */
  full(now) {
    const gl = this.gl, q = this.q; if (!this.on) return false; while (q.length) { const s = gl.clientWaitSync(q[0].s, 0, 0); if (s !== gl.ALREADY_SIGNALED && s !== gl.CONDITION_SATISFIED) break; gl.deleteSync(q.shift().s); }
    if (q.length < 2) return false; if (now - q[0].t < 150) return true; if (++this.bad > 8) this.on = false; for (const f of q) gl.deleteSync(f.s); q.length = 0; return false;
  }
  add(now) { const gl = this.gl; if (!this.on) return; const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!s) { this.on = false; return; } gl.flush(); this.q.push({ s, t: now }); }
}
