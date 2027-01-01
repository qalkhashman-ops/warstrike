import { G, say } from '../core/state.js';
import { AIRCRAFT } from '../aircraft/index.js';
import { Career } from './career.js';
/* Three orders at a time. They have no time limit: fly what you like, they fill up on the way. A finished one pays at once and a new one takes its place after the flight.
 * ev: what counts. test: which of those count. n: how many, by rank. ok: whether it makes sense for this player right now. */
const pick = a => a[Math.random() * a.length | 0], owned = f => Career.d.jets.filter(id => AIRCRAFT[id] && !AIRCRAFT[id].hidden && f(AIRCRAFT[id])), nice = id => AIRCRAFT[id].short.replace(/^SU-/, 'Su-');
const MIS = { battle: 'team battle', intercept: 'cruise missile intercept', strike: 'factory strike', hunt: 'launcher hunt', fleet: 'carrier strike', sweep: 'air superiority', ffa: 'free for all' };
export const KINDS = {
  jets: { ev: 'air', pay: 1200, n: r => 5 + r, text: o => `Shoot down ${o.n} jets` },
  ir: { ev: 'air', pay: 1000, n: r => 3 + (r >> 1), test: d => d.by?.w?.cls === 'ir', text: o => `Shoot down ${o.n} jets with heat seekers` },
  radar: { ev: 'air', pay: 1000, n: r => 3 + (r >> 1), ok: () => owned(a => a.slots.some(s => s.cls === 'radar')).length, test: d => d.by?.w?.cls === 'radar', text: o => `Shoot down ${o.n} jets with radar missiles` },
  gun: { ev: 'air', pay: 1500, n: r => 2 + (r >> 1), test: d => d.by === 'gun', text: o => `Shoot down ${o.n} jets with the gun` },
  far: { ev: 'air', pay: 1300, n: r => 2 + (r >> 1), ok: () => owned(a => a.slots.some(s => s.cls === 'radar')).length, test: d => d.far > 12000, text: o => `Hit ${o.n} jets from more than 12 km away` },
  low: { ev: 'air', pay: 1500, n: () => 2, test: d => d.low, text: o => `Shoot down ${o.n} jets while flying below 150 metres` },
  jet: { ev: 'air', pay: 1400, n: r => 4 + (r >> 1), ok: () => owned(a => a.air).length > 1, arg: () => pick(owned(a => a.air)), test: (d, o) => d.jet === o.a, text: o => `Shoot down ${o.n} jets in the ${nice(o.a)}` },
  dodge: { ev: 'dodge', pay: 1000, n: r => 8 + 2 * r, text: o => `Get away from ${o.n} missiles` },
  ground: { ev: 'ground', pay: 1100, n: r => 8 + 2 * r, text: o => `Destroy ${o.n} ground targets` },
  msl: { ev: 'msl', pay: 1100, n: r => 8 + 2 * r, text: o => `Stop ${o.n} cruise missiles` },
  ship: { ev: 'ship', pay: 1800, n: r => 2 + (r >> 1), text: o => `Sink ${o.n} warships` },
  win: { ev: 'win', pay: 1500, n: () => 3, text: o => `Win ${o.n} missions` },
  level: { ev: 'win', pay: 1300, n: () => 1, arg: () => { const t = Career.maxTier, l = Object.keys(MIS).filter(m => (Career.d.best[m] || 0) < t); return `${pick(l.length ? l : Object.keys(MIS))}:${t}`; }, test: (d, o) => { const [m, t] = o.a.split(':'); return d.id === m && d.tier >= +t; }, text: o => { const [m, t] = o.a.split(':'); return `Win a ${MIS[m]} on level ${t}`; } },
  clean: { ev: 'win', pay: 1700, n: () => 1, test: d => d.clean, text: () => 'Win a mission without losing a jet' },
  triple: { ev: 'medal', pay: 1500, n: () => 1, test: d => d === 'triple', text: () => 'Get a triple kill' },
  five: { ev: 'medal', pay: 1800, n: () => 1, test: d => d === 'five', text: () => 'Shoot down five jets without losing yours' },
  board: { ev: 'board', pay: 2000, n: () => 1, test: d => d === 1, text: () => 'Finish first in a team battle' },
  rival: { ev: 'rival', pay: 2200, n: () => 1, ok: () => Career.d.sorties > 2, text: () => 'Shoot down a rival' },
};
function draw(taken) { const r = Career.rank, l = Object.keys(KINDS).filter(k => !taken.includes(k) && (!KINDS[k].ok || KINDS[k].ok())), k = pick(l), q = KINDS[k]; return { k, a: q.arg?.(), n: q.n(r), have: 0, pay: Math.round(q.pay * (1 + .35 * r) / 50) * 50 }; }
export const Orders = {
  get list() { return Career.d.orders; },
  text: o => KINDS[o.k].text(o),
  /** Replaces what is done. Runs at the start and after every flight. */
  refill() { const d = Career.d; d.orders = (d.orders || []).filter(o => KINDS[o.k] && !o.done && (o.k !== 'jet' || AIRCRAFT[o.a])); while (d.orders.length < 3) d.orders.push(draw([...d.orders.map(o => o.k), ...(d.past || [])])); Career.save(); },
  /** You may throw one away and draw another, once between two flights. */
  swap(i) { const d = Career.d; if (d.swapped) return false; d.past = [d.orders[i].k]; d.orders[i] = draw([...d.orders.map(o => o.k)]); d.swapped = true; Career.save(); return true; },
  note(ev, data, by = 1) {
    if (!Career.duty) return; for (const o of this.list) { const q = KINDS[o.k]; if (o.done || !q || q.ev !== ev || (q.test && !q.test(data, o))) continue; o.have = Math.min(o.n, o.have + by);
      if (o.have >= o.n) { o.done = true; const d = Career.d; d.credits += o.pay; d.xp += Math.round(o.pay * .3); d.done = (d.done || 0) + 1; d.past = [o.k]; Career.save(); this.onDone?.(o); G.pop?.order(this.text(o), o.pay); G.audio?.orderDone?.(); }
      else if (o.n > 2 && G.mode === 'play') say(`ORDER ${o.have}/${o.n}: ${this.text(o).toUpperCase()}`, 'dim'); }
  },
};
