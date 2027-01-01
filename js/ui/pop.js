import { G } from '../core/state.js';
import { S } from '../core/settings.js';
import { WINDOW, MEDALS } from '../game/feats.js';
import { ribbon } from './ribbon.js';
import { sent, title, num, replay } from './light.js';
/* What you just did, above the crosshair: credits that run up, the kill, its medals, and how long the chain still holds.
 * It writes only when something happens and then lets the browser slide and fade it, which costs the tablet next to nothing. */
const $ = id => document.getElementById(id), HOLD = 3000;
export class Pop {
  constructor() { this.box = $('pop'); [this.sum, this.what, this.rows, this.chain] = this.box.children; this.foe = $('foe'); this.t = []; this.total = this.shown = 0; }
  later(f, ms) { const id = setTimeout(() => { this.t.splice(this.t.indexOf(id), 1); f(); }, ms); this.t.push(id); return id; }
  clear() { for (const t of this.t) clearTimeout(t); this.t = []; this.rows.replaceChildren(); this.box.className = ''; this.chain.hidden = true; this.foe.hidden = true; this.total = this.shown = 0; clearInterval(this.run); }
  /** Keeps the message open, and lets the number run up to the new total. */
  add(c) {
    if (!this.total) this.shown = 0; this.total += c; clearTimeout(this.off); this.box.classList.add('on'); this.off = setTimeout(() => { this.box.classList.remove('on'); this.total = 0; }, HOLD); replay(this.sum, 'hop', 260); clearInterval(this.run); const a = this.shown, b = this.total, t0 = performance.now();
    this.run = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / 420); this.shown = Math.round(a + (b - a) * (1 - (1 - k) ** 3)); this.sum.textContent = '+' + num(this.shown); if (k >= 1) clearInterval(this.run); }, 30); this.sum.textContent = '+' + num(this.shown);
  }
  row(html, cls = '', ms = HOLD) { const d = document.createElement('p'); d.className = cls; d.innerHTML = html; this.rows.append(d); while (this.rows.children.length > 4) this.rows.firstChild.remove(); this.later(() => { d.classList.add('out'); this.later(() => d.remove(), 260); }, ms); }
  kill(what, c, medals, n) {
    if (!S.pops) return; this.foe.hidden = true; this.add(c); this.what.textContent = sent(what).replace(/^(\S+)/, w => title(w.toUpperCase())); replay(this.what, 'in', 320); medals.forEach(([id, v], i) => this.later(() => this.medal(id, v, true), 170 + i * 190)); this.link(n);
  }
  /** The chain: a line that runs out in 15 seconds, and what the next kill would add. */
  link(n) { const c = this.chain; c.hidden = false; c.firstChild.textContent = `Next kill +${Math.min(n, 10) * 10}%`; replay(c, 'run'); clearTimeout(this.cut); this.cut = setTimeout(() => { c.hidden = true; }, WINDOW * 1000); }
  medal(id, c, quiet) { if (!S.pops) return; if (!quiet) this.add(c); this.row(`${ribbon(id)}<b>${MEDALS[id].name}</b><span>+${num(c)}</span>`, '', HOLD + 300); }
  small(text, c) { if (!S.pops) return; if (this.total) this.add(c); this.row(`<b>${sent(text)}</b><span>+${num(c)}</span>`, 'low', 1900); }
  order(text, c) { this.row(`<b>Order done</b> ${text}<span>+${num(c)}</span>`, 'done', 5200); }
  /** Somebody with a name has arrived. */
  rival(r, c, s) { if (this.total) { this.later(() => this.rival(r, c, s), 600); return; } const f = this.foe; f.innerHTML = `<h3>${r.name}</h3><p>${s.him > s.you ? 'He won last time.' : s.you ? 'He wants revenge.' : r.text} Worth ${num(c)} credits.</p>`; f.hidden = false; replay(f, 'go'); this.later(() => { f.hidden = true; }, 4600); }
}
