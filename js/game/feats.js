import { G, say } from '../core/state.js';
import { surfaceAt } from '../world/terrain.js';
import { Career } from './career.js';
import { Orders } from './orders.js';
import { Rivals } from './rivals.js';
/* Everything you do well in the air is noticed here: chains of kills, medals, assists. It pays, shows and sounds at once.
 * Kills less than 15 seconds apart make a chain. Each link pays 10% more, up to double.
 * pay: credits on level 1. bar: the ribbon, as colours and widths from one end to the middle; the other half mirrors it. */
export const WINDOW = 15;
export const MEDALS = {
  first: { name: 'First blood', text: 'First kill of a flight', pay: 150, bar: [['#7f1d1d', 5], ['#d8d2c4', 2], ['#1e2f52', 4]] },
  double: { name: 'Double kill', text: 'Two kills within 15 seconds', pay: 250, bar: [['#1e3a68', 4], ['#d9b44a', 2], ['#1e3a68', 2], ['#d9b44a', 1]] },
  triple: { name: 'Triple kill', text: 'Three in a row', pay: 500, bar: [['#1e3a68', 3], ['#d9b44a', 1.4], ['#1e3a68', 1.6], ['#d9b44a', 1.4], ['#1e3a68', 1.6], ['#d9b44a', 1]] },
  quad: { name: 'Four in a row', text: 'Each within 15 seconds of the last', pay: 800, bar: [['#d9b44a', 3], ['#7f1d1d', 3], ['#d9b44a', 2], ['#7f1d1d', 1.5]] },
  six: { name: 'Six in a row', text: 'The sky is yours', pay: 1400, bar: [['#d9b44a', 2], ['#111418', 2], ['#d9b44a', 2], ['#7f1d1d', 4]] },
  five: { name: 'Ace', text: 'Five jets without losing yours', pay: 900, bar: [['#2b5d8c', 6], ['#e8e4da', 2], ['#8c2424', 2]] },
  ten: { name: 'Double ace', text: 'Ten jets without losing yours', pay: 2000, bar: [['#2b5d8c', 4], ['#e8e4da', 1.5], ['#8c2424', 1.5], ['#e8e4da', 1.5], ['#2b5d8c', 1.5]] },
  fifteen: { name: 'Triple ace', text: 'Fifteen jets without losing yours', pay: 3500, bar: [['#8c2424', 2], ['#e8e4da', 1.5], ['#2b5d8c', 2.5], ['#d9b44a', 4]] },
  gun: { name: 'Gun kill', text: 'A jet shot down with the cannon', pay: 250, bar: [['#4a4f3a', 5], ['#c08a3a', 1.5], ['#4a4f3a', 1.5], ['#c08a3a', 1]] },
  knife: { name: 'Knife fight', text: 'A missile from less than 1,300 metres', pay: 150, bar: [['#5b2a2a', 4], ['#9fb0bd', 3], ['#5b2a2a', 1.5]] },
  far: { name: 'Long shot', text: 'A missile from more than 12 km', pay: 220, bar: [['#a9c4d6', 5], ['#1b2c44', 4]] },
  low: { name: 'Treetop kill', text: 'A jet shot down while you fly below 150 metres', pay: 280, bar: [['#2f5a3a', 5], ['#d8d2c4', 1.5], ['#7a5a34', 2.5]] },
  last: { name: 'Last breath', text: 'A kill with less than 30% hull', pay: 320, bar: [['#111418', 6], ['#b3261e', 3]] },
  save: { name: 'Wingman saved', text: 'You took one off a friend', pay: 220, bar: [['#e8e4da', 4], ['#2b5d8c', 3], ['#e8e4da', 1.5]] },
  back: { name: 'Payback', text: 'You got the one who got you', pay: 420, bar: [['#b3261e', 3], ['#111418', 3], ['#b3261e', 2]] },
  ghost: { name: 'Untouchable', text: 'Four missiles beaten within 20 seconds', pay: 200, bar: [['#c9d3dc', 3], ['#5d7284', 2], ['#c9d3dc', 2], ['#5d7284', 1.5]] },
  flip: { name: 'Over the top', text: 'A kill right after a stall dodge', pay: 380, bar: [['#5c3b7a', 4], ['#e0c9f0', 2], ['#5c3b7a', 2]] },
  mach: { name: 'Hypersonic', text: 'A kill faster than Mach 5', pay: 350, bar: [['#e07b2c', 3], ['#f0d9a8', 2], ['#3a1f4a', 4]] },
  trick: { name: 'Flown into the ground', text: 'He hit the ground trying to follow you', pay: 450, bar: [['#7a5a34', 5], ['#d9b44a', 2], ['#2f5a3a', 2]] },
  wreck: { name: 'Wrecking crew', text: 'Five ground targets in 40 seconds', pay: 420, bar: [['#6b6f72', 4], ['#c08a3a', 2], ['#6b6f72', 1], ['#c08a3a', 1.5]] },
  goalie: { name: 'Goalkeeper', text: 'Five cruise missiles stopped in one flight', pay: 450, bar: [['#1f6f78', 4], ['#e8e4da', 3], ['#1f6f78', 1.5]] },
  ship: { name: 'Ship killer', text: 'A warship sunk', pay: 320, bar: [['#14304f', 5], ['#8fb6cf', 1.5], ['#14304f', 2.5]] },
  flag: { name: 'Flagship', text: 'A carrier sunk', pay: 900, bar: [['#14304f', 3], ['#d9b44a', 2], ['#14304f', 1.5], ['#d9b44a', 2.5]] },
  rival: { name: 'Rival down', text: 'You shot down somebody who knows your name', pay: 500, bar: [['#111418', 3], ['#d9b44a', 2], ['#b3261e', 4]] },
  clean: { name: 'Not a scratch', text: 'Won without losing a jet', pay: 800, bar: [['#e8e4da', 6], ['#d9b44a', 2], ['#e8e4da', 1]] },
  mvp: { name: 'Best of the battle', text: 'First on the board in a team battle', pay: 1500, bar: [['#d9b44a', 5], ['#e8e4da', 1.5], ['#2b5d8c', 2.5]] },
};
const RATE = .6; // what the amounts above are worth in the end, so a jet still takes some flying
const CHAIN = { 2: 'double', 3: 'triple', 4: 'quad', 6: 'six' }, LIFE = { 5: 'five', 10: 'ten', 15: 'fifteen' };
export const Feats = {
  start(m, jet) { Object.assign(this, { m, jet, n: 0, until: -1, top: 0, air: 0, life: 0, lost: 0, bonus: 0, saved: 0, stop: 0, medals: {}, orders: [], rival: null, nemesis: null, last: null, dodges: [], booms: [] }); Orders.onDone = o => this.orders.push(o); Rivals.start(m); },
  /** Books a medal and returns what it paid. */
  give(id, show) { const q = MEDALS[id], c = this.m.bonus(q.pay * RATE); this.medals[id] = (this.medals[id] || 0) + 1; this.bonus += c; if (Career.duty) Career.d.medals[id] = (Career.d.medals[id] || 0) + 1; if (show) { G.pop?.medal(id, c); G.audio?.medal?.(); } Orders.note('medal', id); return c; },
  /** Something was destroyed by you. */
  kill(e, kind, what, times = 1) {
    const m = this.m, p = G.player, air = e.kind === 'air', msl = e.kind === 'msl', by = e.by, far = by?.p0 ? by.p0.distanceTo(e.pos) : 0, low = !!p?.alive && p.pos.y - surfaceAt(p.pos.x, p.pos.z) < 150, got = [], add = id => got.push([id, this.give(id)]);
    this.n = G.time < this.until ? this.n + 1 : 1; this.until = G.time + WINDOW; this.top = Math.max(this.top, this.n); this.last = { e, t: G.time }; let c = m.pay(kind, times * Math.min(2, 1 + .1 * (this.n - 1)));
    if (G.kills === 1) add('first'); if (CHAIN[this.n]) add(CHAIN[this.n]);
    if (air) {
      this.air++; this.life++; if (LIFE[this.life]) add(LIFE[this.life]); if (by === 'gun') add('gun'); else if (far > 12000) add('far'); else if (far > 0 && far < 1300) add('knife'); if (low) add('low');
      const q = e.pilot?.tgt; if (q && q !== p && q.alive && q.fwd && q.team === 0 && (G.missiles.some(s => s.alive && s.owner === e && s.target === q) || (q.pos.distanceTo(e.pos) < 2500 && e.pilot.lock > .5))) { this.saved++; add('save'); }
      if (p && p.hp / p.maxHp < .3) add('last'); if (this.nemesis === e) { this.nemesis = null; add('back'); } if (G.time - (p?.dodgeAt ?? -99) < 7) add('flip'); if (p?.hyp > .35) add('mach');
      if (e.rival) { const r = Rivals.down(e); this.rival = { ...r, won: true }; m.credits += r.c; m.xp += Math.round(r.c * .3); c += r.c; add('rival'); what = r.s.you >= 3 ? `${r.r.name} is finished` : `${r.r.name} shot down`; }
      Orders.note('air', { by, far, low, jet: p?.id }); if (e.rival) Orders.note('rival', e.rival);
    } else if (msl) { if (++this.stop === 5) add('goalie'); Orders.note('msl'); }
    else { if (e.ship) { add(e.type === 'carrier' ? 'flag' : 'ship'); Orders.note('ship'); } else Orders.note('ground'); this.booms.push(G.time); while (this.booms.length && G.time - this.booms[0] > 40) this.booms.shift(); if (this.booms.length >= 5) { this.booms.length = 0; add('wreck'); } }
    G.pop?.kill(what, c, got, this.n); G.audio?.kill?.(this.n, got.length); G.killMark = .5;
  },
  /** He flew into the ground with you on his tail, or the other way round. */
  trick(e) { const p = G.player; if (!p?.alive || e.pos.distanceTo(p.pos) > 3200 || !(e.pilot?.tgt === p || G.pl?.target === e)) return false; e.by = null; G.kills++; this.m.kills++; this.kill(e, 'air', `${e.label} hit the ground`, .8); this.give('trick', true); return true; },
  /** You hit him, somebody else finished him. */
  assist(e) { if (!(G.time - (e.mine ?? -99) < 30)) return; const c = this.m.pay('air', .4); this.assists = (this.assists || 0) + 1; G.pop?.small(`Assist, ${e.label}`, c); },
  dodge(c) { this.dodges.push(G.time); while (G.time - this.dodges[0] > 20) this.dodges.shift(); G.pop?.small('Missile beaten', c); Orders.note('dodge'); if (this.dodges.length >= 4) { this.dodges.length = 0; this.give('ghost', true); } },
  /** You were shot down. */
  down(src) { this.lost++; this.life = 0; this.n = 0; this.until = -1; this.nemesis = src?.fwd ? src : null; if (src?.rival && Career.duty) { Rivals.lost(src); this.rival = { r: { id: src.rival, name: src.label }, won: false, c: src.worth }; } },
  end(win) { const m = this.m; if (win) { const clean = this.lost === 0; if (clean) this.give('clean', true); Orders.note('win', { id: m.def.id, tier: m.tier, clean }); } const place = m.board ? m.board().findIndex(q => q.you) + 1 : 0; this.place = place; if (place) { if (place === 1) this.give('mvp', true); Orders.note('board', place); } },
};
