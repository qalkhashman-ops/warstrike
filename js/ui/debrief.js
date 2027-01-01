import { G } from '../core/state.js';
import { S, buzz } from '../core/settings.js';
import { AIRCRAFT } from '../aircraft/index.js';
import { Career, RANKS } from '../game/career.js';
import { Feats, MEDALS } from '../game/feats.js';
import { nextCost, partsOf, ready } from '../game/upgrades.js';
import { coming } from '../game/paints.js';
import { Orders } from '../game/orders.js';
import { ribbon } from './ribbon.js';
import { orderRow } from './pages.js';
import { sent, title, num, flash } from './light.js';
/* The end of a flight. Everything you earned comes in one piece after another, then every bar moves from where it was to where it is now. A tap shows the rest at once. */
const $ = id => document.getElementById(id), clamp = v => Math.max(0, Math.min(1, v)), cheapest = id => Math.min(...partsOf(id).map(q => nextCost(id, q.id)).filter(c => c));
/** What the bars looked like before the flight. */
export function before(id) { const d = Career.d, j = Career.jet(id); return { id, xp: d.xp, credits: d.credits, jet: j.xp, kills: j.kills, rank: Career.rank, orders: (d.orders || []).map(o => o.have), tier: Career.maxTier }; }
/** The jet that is worth saving for: the cheapest one you may already buy, or the next one your rank opens. */
function wish() { const l = Object.values(AIRCRAFT).filter(a => !a.hidden && a.price && !Career.d.jets.includes(a.id)).sort((a, b) => a.price - b.price); return l.find(a => a.rank <= Career.rank && a.price > Career.d.credits) || l.find(a => a.rank <= Career.rank) || l[0]; }
const goal = (a, b, from, to, cls = '', act = '') => `<div class="goal q ${cls}" ${act}><span>${a}</span><b>${b}</b><em><u style="--u:${clamp(from).toFixed(3)};--v:${clamp(to).toFixed(3)}"></u></em></div>`;
export class Debrief {
  constructor(act) { this.box = $('end'); this.t = []; this.box.addEventListener('click', e => { const b = e.target.closest('[data-end]'); if (b) return act(b.dataset.end); this.all(); }); }
  hide() { for (const t of this.t) clearTimeout(t); this.t = []; this.box.hidden = true; }
  /** r: what settle() found out, was: before(). */
  show(win, head, r, was) {
    const m = G.mission, duty = Career.duty, d = Career.d, id = was.id, q = this.box.querySelector('.box'), now = Career.jet(id), medals = Object.entries(Feats.medals || {}).sort((a, b) => MEDALS[b[0]].pay * b[1] - MEDALS[a[0]].pay * a[1]), board = m.board?.(), next = win && m.tier < Career.maxTier && m.def.id !== 'open';
    const L = [], R = [], line = (a, b, cls = '') => `<div class="sumup q ${cls}"><span>${a}</span><b>${b}</b></div>`, run = (n, pre = '') => `${pre}<i data-n="${n}">0</i>`;
    if (board) { const top = board.slice(0, 5), me = board.findIndex(p => p.you); if (me > 4) top[4] = board[me]; L.push(`<h3 class="q">${['First', 'Second', 'Third'][me] || `Number ${me + 1}`} of ${board.length}</h3><div class="board">${top.map(p => `<p class="q t${p.team}${p.you ? ' you' : ''}"><i>${board.indexOf(p) + 1}</i><b>${p.you ? 'You' : title(p.who)}</b><span>${p.kills} ${p.kills === 1 ? 'kill' : 'kills'}</span><span>${p.lost} lost</span></p>`).join('')}</div>`); }
    if (Feats.rival) { const f = Feats.rival; L.push(`<div class="duelist q ${f.won ? 'won' : ''}"><b>${title(f.r.name.toUpperCase())}</b><span>${f.won ? f.s.you >= 3 ? 'Beaten three times. His colours are yours.' : `You shot him down. He will be back. +${num(f.c)}` : 'He shot you down. The price on his head went up.'}</span></div>`); }
    L.push(`<h3 class="q">${medals.length ? 'Medals' : 'No medals this time'}</h3>`, medals.length ? `<div class="won${medals.length > (board ? 3 : 6) ? ' many' : ''}">${medals.map(([k, n]) => `<p class="q" data-s="medal">${ribbon(k)}<b>${MEDALS[k].name}${n > 1 ? ` <i>${n} times</i>` : ''}</b><span>${MEDALS[k].text}</span></p>`).join('')}</div>` : '<p class="note q">Two kills within 15 seconds are enough for the first one.</p>');
    R.push(line('Kills', run(r.kills))); if (duty) {
      R.push(line('Credits', run(r.cr, '+')), line('Experience', run(r.xp, '+'))); if (r.up > 0) R.push(`<div class="up q" data-s="rank">Promoted to ${title(RANKS[Career.rank][0]).toLowerCase()}.${Career.maxTier > was.tier ? ` Level ${Career.maxTier} missions are open.` : ''}</div>`);
      const rk = Career.rank, n = RANKS[rk + 1], lo = RANKS[rk][1]; if (n) R.push(goal(title(RANKS[rk][0]), `${num(n[1] - d.xp)} XP to ${title(n[0]).toLowerCase()}`, r.up > 0 ? 0 : (was.xp - lo) / (n[1] - lo), (d.xp - lo) / (n[1] - lo)));
      const c = cheapest(id), k = ready(id); if (isFinite(c)) R.push(goal(title(AIRCRAFT[id].short), k ? `${k} ${k > 1 ? 'upgrades' : 'upgrade'} ready. Open` : `${num(c - now.xp)} XP to the next upgrade`, was.jet / c, now.xp / c, k ? 'hot' : '', k ? 'data-end="upgrades" role="button"' : ''));
      const p = coming(id); if (p && now.kills) R.push(goal(`${p.name} paint`, `${now.kills} of ${p.kills} kills`, was.kills / p.kills, now.kills / p.kills));
      const w = wish(); if (w) R.push(w.rank > rk ? goal(title(w.short), `Opens when you are a ${title(RANKS[w.rank][0]).toLowerCase()}`, was.xp / RANKS[w.rank][1], d.xp / RANKS[w.rank][1]) : goal(title(w.short), d.credits >= w.price ? 'You can buy it now' : `${num(w.price - d.credits)} credits to go`, was.credits / w.price, d.credits / w.price, d.credits >= w.price ? 'hot' : '', d.credits >= w.price ? 'data-end="aircraft" role="button"' : ''));
      R.push('<h3 class="q">Orders</h3>', ...d.orders.map((o, i) => `<div class="q">${orderRow(o, i)}</div>`));
    }
    q.innerHTML = `<header><h2>${sent(head)}</h2><p>${sent(m.def.name)}, level ${m.tier}. ${title(AIRCRAFT[id].name)}.</p></header><section>${L.join('')}</section><section>${R.join('')}</section><footer>${next ? `<button data-end="next" class="main">Go to level ${m.tier + 1}</button><button data-end="again">Same again</button>` : '<button data-end="again" class="main">Fly again</button>'}<button data-end="hangar">Hangar</button></footer>`;
    this.box.classList.toggle('lost', !win); this.box.classList.remove('now'); this.box.hidden = false; q.scrollTop = 0; buzz(win ? [30, 60, 30] : 80); this.play(q);
  }
  /** One piece after another: first the left column, then the right, each with its own small sound. */
  play(q) {
    for (const t of this.t) clearTimeout(t); this.t = []; const l = [...q.querySelectorAll('.q')]; let at = 380; if (S.calm) return this.all(); let k = 0;
    for (const e of l) { const s = e.dataset.s, n = e.querySelector(':scope > b [data-n], [data-n]'); this.t.push(setTimeout(() => { e.classList.add('in'); if (s === 'rank') { G.audio?.promoted(); flash(); } else if (s === 'medal') G.audio?.medal(0, Math.min(5, 1 + (k++ % 5))); else G.audio?.tick(.2); if (n) this.count(n); }, at)); at += s === 'rank' ? 1150 : s === 'medal' ? 240 : n ? 420 : 110; }
  }
  count(n, ms = 650) { const to = +n.dataset.n, t0 = performance.now(); if (!to) return; let last = 0; const f = () => { if (!n.isConnected || n.dataset.end_) return; const k = clamp((performance.now() - t0) / ms), v = Math.round(to * (1 - (1 - k) ** 3)); n.textContent = num(v); if (v !== last && performance.now() - last > 45) G.audio?.tick(k); last = v; if (k < 1) setTimeout(f, 33); }; f(); }
  all() { if (this.box.hidden) return; for (const t of this.t) clearTimeout(t); this.t = []; this.box.classList.add('now'); for (const e of this.box.querySelectorAll('.q')) e.classList.add('in'); for (const n of this.box.querySelectorAll('[data-n]')) { n.dataset.end_ = 1; n.textContent = num(+n.dataset.n); } }
}
