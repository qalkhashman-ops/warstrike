import { AIRCRAFT } from '../aircraft/index.js';
import { Career, RANKS } from '../game/career.js';
import { COST, nextCost, partsOf } from '../game/upgrades.js';
import { PAINTS, unlocked, wearing } from '../game/paints.js';
import { RIVALS, beaten, bounty, ride, score } from '../game/rivals.js';
import { Orders } from '../game/orders.js';
import { MEDALS } from '../game/feats.js';
import { ribbon } from './ribbon.js';
import { num, title } from './light.js';
/* Two pages of the hangar: what you can fit to the chosen jet, and what you have done so far. */
const cloth = p => `linear-gradient(118deg,${p.c[0]} 0 38%,${p.c[1]} 38% 70%,${p.c[2]} 70%)`;
export function upgrades(id) {
  const a = AIRCRAFT[id], j = Career.jet(id), own = Career.duty ? Career.hasJet(id) : true, w = wearing(id), name = title(a.short);
  const parts = partsOf(id).map(q => { const n = j.parts[q.id] || 0, c = nextCost(id, q.id); return `<button class="part${c ? '' : ' full'}" data-act="fit" data-id="${q.id}" ${c && c <= j.xp && own ? '' : 'disabled'}><strong>${q.name}<i class="pips">${COST.map((_, i) => `<u class="${i < n ? 'on' : ''}"></u>`).join('')}</i></strong><small>${q.gain(Math.min(n + 1, COST.length))}</small><em>${c ? `${num(c)} XP` : 'Finished'}</em></button>`; }).join('');
  const paint = [null, ...PAINTS].map(p => { const open = !p || unlocked(p, id), need = open ? '' : p.kills ? `${Math.min(j.kills, p.kills)} of ${p.kills} kills` : `Beat him ${score(p.rival).you} of 3`; return `<button data-act="paint" data-id="${p?.id || ''}" class="${(w?.id || '') === (p?.id || '') ? 'on' : ''}${open ? '' : ' shut'}" style="--sky:${p ? cloth(p) : 'linear-gradient(118deg,#8d98a1,#b9c1c6)'}" ${open ? '' : 'disabled'}><span>${p ? p.name : 'Factory'}${need ? `<small>${need}</small>` : ''}</span></button>`; }).join('');
  return `<div class="pts"><b>${num(j.xp)}</b><span>${own ? `XP to spend on the ${name}. You earn it by flying this jet on active duty.` : `Unlock the ${name} first. Then every flight in it earns XP for these parts.`}</span></div><div class="parts">${parts}</div><h3>Paint</h3><div class="sky cloth">${paint}</div>`;
}
const bar = k => `<em><u style="--v:${Math.max(0, Math.min(1, k)).toFixed(3)}"></u></em>`;
export const orderRow = (o, i, swap) => `<div class="order${o.done ? ' done' : ''}"><p>${Orders.text(o)}</p><span>${o.done ? 'Done' : `+${num(o.pay)}`}</span>${bar(o.have / o.n)}<small>${o.have} of ${o.n}${swap ? ` <button data-act="swap" data-n="${i}">Give me another</button>` : ''}</small></div>`;
export function career() {
  const d = Career.d; if (!Career.duty) return '<div class="set"><p class="note">Orders, rivals and medals belong to active duty. Switch over at the top of the screen.</p></div>';
  const rivals = RIVALS.map(r => { const s = score(r.id), shut = Career.rank < r.rank, out = beaten(r.id), note = shut ? `Shows up when you are a ${title(RANKS[r.rank][0]).toLowerCase()}` : out ? 'Finished. His colours are on the Upgrades page.' : `${r.text}`; return `<div class="foe${shut ? ' shut' : ''}${out ? ' out' : ''}"><p><b>${shut ? 'Unknown' : r.name}</b>${shut ? '' : `<span>${title(AIRCRAFT[ride(r)].short)}</span>`}</p>${shut ? '' : `<p class="duel">You <b>${s.you}</b> Him <b>${s.him}</b></p>`}<small>${note}${shut || out ? '' : ` Worth ${num(bounty(r))} credits.`}</small></div>`; }).join('');
  const have = Object.keys(MEDALS).filter(k => d.medals[k]), rest = Object.keys(MEDALS).filter(k => !d.medals[k]);
  return `<h3>Orders</h3>${d.orders.map((o, i) => orderRow(o, i, !d.swapped && !o.done)).join('')}<h3>Rivals</h3>${rivals}<h3>Medals, ${have.length} of ${have.length + rest.length}</h3><div class="rack">${have.map(k => `<div>${ribbon(k)}<b>${MEDALS[k].name}</b><span>${num(d.medals[k])}</span></div>`).join('')}${rest.map(k => `<div class="no">${ribbon(k)}<b>${MEDALS[k].name}</b><small>${MEDALS[k].text}</small></div>`).join('')}</div><h3>Record</h3><div class="set tally">${[['Flights', d.sorties], ['Missions won', d.wins || 0], ['Kills', d.kills], ['Longest chain', d.run || 0], ['Orders done', d.done || 0]].map(([a, b]) => `<span>${a}</span><b>${num(b)}</b>`).join('')}</div>`;
}
