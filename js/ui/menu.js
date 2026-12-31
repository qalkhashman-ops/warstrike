import * as THREE from 'three';
import { G, UP } from '../core/state.js';
import { QUALITY, WEAPONS } from '../config.js';
import { AIRCRAFT } from '../aircraft/index.js';
import { aircraftModel, loadHero } from '../entities/aircraftModels.js';
import { surfaceAt } from '../world/terrain.js';
import { MISSIONS } from '../game/missions.js';
import { WEATHER, WEATHER_IDS, TIME_IDS, SKY, setWeather, rollWeather, rollTime } from '../world/weather.js';
import { Career, RANKS } from '../game/career.js';
const $ = id => document.getElementById(id), V = new THREE.Vector3(), CL = { ir: 'HEAT SEEKER', radar: 'RADAR MISSILE', ground: 'AIR TO GROUND' };
const keep = (k, v) => { try { localStorage[k] = v; } catch { /* storage blocked */ } }, read = k => { try { return localStorage[k]; } catch { return undefined; } };
/** Hangar: mode, mission, aircraft and loadout, floating over the coast. */
export class Menu {
  constructor(onDeploy, onQuality) {
    this.t = 0; this.pos = new THREE.Vector3(-15200, 900, 9800); this.pos.y = Math.max(surfaceAt(this.pos.x, this.pos.z) + 780, 780); this.tab = 'mission'; Career.mode = read('wsMode') === 'sandbox' ? 'sandbox' : 'duty'; this.id = read('wsJet') || 'f15sa'; this.mission = read('wsMission') || 'intercept'; this.tier = +read('wsTier') || 1; this.lo = {}; this.wx = read('wsWeather') || 'random'; this.tod = read('wsTime') || 'random';
    $('deploy').onclick = () => this.go(onDeploy); $('quality').innerHTML = Object.entries(QUALITY).map(([k, q]) => `<button data-q="${k}" class="${G.qName === k ? 'on' : ''}">${q.label}</button>`).join(''); for (const b of $('quality').children) b.onclick = () => onQuality(b.dataset.q);
    $('invert').onclick = () => { G.invert = !G.invert; keep('wsInvert', G.invert ? 1 : 0); this.head(); }; $('credits').onclick = () => { $('creditbox').hidden = false; }; $('creditx').onclick = () => { $('creditbox').hidden = true; };
    for (const b of $('modes').children) b.onclick = () => { G.audio?.click(); Career.mode = b.dataset.mode; keep('wsMode', Career.mode); this.fix(); this.forecast(); this.draw(); }; for (const b of $('tabs').children) b.onclick = () => { G.audio?.click(); this.tab = b.dataset.tab; this.draw(); };
    $('career').addEventListener('click', e => { const b = e.target.closest('[data-wx], [data-tod]'); if (!b) return; G.audio?.click(); if (b.dataset.tod) { this.tod = b.dataset.tod; keep('wsTime', this.tod); } else { this.wx = b.dataset.wx; keep('wsWeather', this.wx); } this.forecast(true); this.head(); });
    $('panel').addEventListener('click', e => this.click(e.target.closest('[data-act]'))); this.fix(); this.hero(); this.draw();
  }
  /** Active Duty flies in whatever comes. Sandbox may choose, and shows the choice behind the menu. */
  forecast(roll) { const id = Career.duty || this.wx === 'random' ? (roll || !this.cast ? this.cast = rollWeather() : this.cast) : this.wx, tod = Career.duty || this.tod === 'random' ? (roll || !this.castT ? this.castT = rollTime() : this.castT) : this.tod; if (SKY.id !== id || SKY.tod !== tod || !this.set) { this.set = true; setWeather(id, undefined, tod); G.post?.cut(); } }
  /** Nothing stays selected that this mode does not allow. */
  fix() { if (!AIRCRAFT[this.id] || !Career.hasJet(this.id)) { this.id = 'f15sa'; this.hero(); } const m = MISSIONS.find(q => q.id === this.mission); if (!m || (m.sandbox && Career.duty)) this.mission = 'intercept'; this.tier = Math.min(Math.max(1, this.tier), Career.maxTier); }
  /** Weapon ids for the selected jet, one per slot. */
  get loadout() { const s = AIRCRAFT[this.id].slots, l = this.lo[this.id + Career.mode] ??= []; const used = []; return s.map((q, i) => { let w = l[i]; if (!w || !Career.hasWeapon(w)) { const own = q.opts.filter(o => Career.hasWeapon(o)); w = [...own].reverse().find(o => !used.includes(o)) || own[0] || q.opts[0]; } used.push(w); return w; }); }
  go(f) { if (!Career.hasJet(this.id)) { this.tab = 'aircraft'; this.draw(); return; } f(); }
  click(b) {
    if (!b) return; const { act, id, n } = b.dataset; G.audio?.click(); if (act === 'mission') { this.mission = id; keep('wsMission', id); } else if (act === 'tier') { if (+n > Career.maxTier) return; this.mission = id; this.tier = +n; keep('wsMission', id); keep('wsTier', n); }
    else if (act === 'jet') { if (id !== this.id) { this.id = id; this.hero(); if (Career.hasJet(id)) keep('wsJet', id); } } else if (act === 'buyjet') { if (Career.buyJet(id)) { this.id = id; this.hero(); keep('wsJet', id); } } else if (act === 'arm') { const l = [...this.loadout]; l[+n] = id; this.lo[this.id + Career.mode] = l; } else if (act === 'buyarm') { if (Career.buyWeapon(id)) { const l = [...this.loadout]; l[+n] = id; this.lo[this.id + Career.mode] = l; } }
    this.draw();
  }
  head() {
    $('invert').textContent = `PITCH ${G.invert ? 'INVERTED' : 'NORMAL'}`; for (const b of $('modes').children) { const on = b.dataset.mode === Career.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } for (const b of $('tabs').children) { const on = b.dataset.tab === this.tab; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } const d = Career.d, r = Career.rank, n = RANKS[r + 1];
    $('career').innerHTML = Career.duty ? `<b>${Career.rankName}</b><em><u style="transform:scaleX(${Career.rankK})"></u></em><span>${n ? `${d.xp} / ${n[1]} XP` : `${d.xp} XP`}</span><span class="fc">FORECAST <b>${SKY.w.name}, ${SKY.t.name}</b></span><b class="cr">${d.credits} CR</b>` : `<b>WEATHER</b><div class="wx">${['random', ...WEATHER_IDS].map(k => `<button data-wx="${k}" class="${k === this.wx ? 'on' : ''}" aria-pressed="${k === this.wx}">${{ random: 'RANDOM', clear: 'CLEAR', cloudy: 'OVERCAST', fog: 'FOG', haze: 'HAZE', rain: 'RAIN', storm: 'STORM' }[k]}</button>`).join('')}</div><b>TIME</b><div class="wx">${['random', ...TIME_IDS].map(k => `<button data-tod="${k}" class="${k === this.tod ? 'on' : ''}" aria-pressed="${k === this.tod}">${{ random: 'RANDOM', day: 'DAY', gold: 'SUNSET', night: 'NIGHT' }[k]}</button>`).join('')}</div>`;
  }
  draw() {
    this.head(); const p = $('panel'), duty = Career.duty; let h = '';
    if (this.tab === 'mission') h = MISSIONS.filter(m => !m.sandbox || !duty).map(m => { const on = m.id === this.mission; return `<div class="card ${on ? 'on' : ''}"><button class="hit" data-act="mission" data-id="${m.id}" aria-pressed="${on}"><strong>${m.name}</strong><p>${m.text}</p></button><div class="tiers"><span>LEVEL</span>${[1, 2, 3, 4, 5, 6].map(n => `<button data-act="tier" data-id="${m.id}" data-n="${n}" class="${on && n === this.tier ? 'on' : ''}${n > Career.maxTier ? ' no' : ''}${duty && (Career.d.best[m.id] || 0) >= n ? ' won' : ''}">${n}</button>`).join('')}</div></div>`; }).join('');
    else if (this.tab === 'aircraft') h = Object.values(AIRCRAFT).map(a => { const on = a.id === this.id, own = Career.hasJet(a.id), why = Career.blocked(a.price, a.rank); return `<div class="card ${on ? 'on' : ''} ${own ? '' : 'locked'}"><button class="hit" data-act="jet" data-id="${a.id}" aria-pressed="${on}"><small>${a.role}</small><strong>${a.name}</strong><p>${a.blurb}</p>${Object.entries(a.bars).map(([n, v]) => `<div class="bar"><span>${n}</span><em><u style="transform:scaleX(${v})"></u></em></div>`).join('')}</button>${own ? '' : `<button class="buy" data-act="buyjet" data-id="${a.id}" ${why ? 'disabled' : ''}>${why ? why + ', ' : 'UNLOCK FOR '}${a.price} CR</button>`}</div>`; }).join('');
    else { const l = this.loadout, a = AIRCRAFT[this.id]; h = a.slots.map((s, i) => `<div class="card slot"><small>${CL[s.cls]}</small>${s.opts.map(o => { const w = WEAPONS[o], own = Career.hasWeapon(o), on = l[i] === o, why = Career.blocked(w.price); return `<button class="opt ${on ? 'on' : ''}" data-act="${own ? 'arm' : 'buyarm'}" data-id="${o}" data-n="${i}" ${!own && why ? 'disabled' : ''}><b>${w.name}</b><span>${own ? `${w.tag}, x${w.cap}, ${(w.range / 1000).toFixed(w.range < 1e4 ? 1 : 0)} km` : `${w.tag}. ${why ? 'Costs' : 'Unlock for'} ${w.price} CR`}</span></button>`; }).join('')}</div>`).join('') + `<div class="card slot"><small>BUILT IN</small><div class="opt fixed"><b>${a.gun.name}</b><span>${a.gun.cap} rounds, ${a.gun.rpm} per minute</span></div><div class="opt fixed"><b>${a.ability.name}</b><span>Special, every ${a.ability.cd} s</span></div></div>`; }
    p.innerHTML = h; p.className = this.tab; p.querySelector('.card.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const m = MISSIONS.find(q => q.id === this.mission); $('deploy').innerHTML = Career.hasJet(this.id) ? `DEPLOY<small>${m.short} ${this.tier}, ${AIRCRAFT[this.id].short}</small>` : `LOCKED<small>${AIRCRAFT[this.id].short}</small>`; this.next = 0;
  }
  /** Shows the small model at once and swaps in the full one when it has loaded. */
  hero() { const id = this.id, put = () => { if (this.m) G.scene.remove(this.m.root); this.m = aircraftModel(id, 0, true); G.scene.add(this.m.root); this.m.root.visible = !!this.open; }; put(); this.loading = loadHero(id).then(full => { if (full && this.id === id) put(); }); }
  show(v) { this.open = v; document.body.classList.toggle('menu', v); this.m.root.visible = v; if (v) { this.fix(); this.forecast(this.seen); this.seen = true; this.draw(); } }
  update(dt) {
    this.t += dt; const m = this.m, r = m.root, t = this.t, s = AIRCRAFT[this.id]; r.position.copy(this.pos); r.position.y += Math.sin(t * .8) * .8; r.rotation.set(Math.sin(t * .5) * .05, .9, Math.sin(t * .37) * .20, 'YXZ'); m.pose({ pitch: Math.sin(t * .5) * .6, roll: Math.cos(t * .37) * .5, yaw: Math.sin(t * .3) * .4 }, s.noAB ? .5 : .62 + Math.sin(t * .4) * .2, .1, s.tv);
    const a = 4.55 + Math.sin(t * .10) * .75, c = G.camera; // frame the jet inside whatever space the panels leave free
    if (!(this.t < this.next)) { this.next = this.t + .5; const top = $('opts').getBoundingClientRect().bottom, bot = $('bottom').getBoundingClientRect().top; this.band = [(top + bot) / 2 / innerHeight, Math.max(.16, (bot - top) / innerHeight)]; }
    const tn = Math.tan(22 * Math.PI / 180), wide = m.length * 1.15 / (tn * c.aspect * 2 * .8), d = Math.max(m.length * .5 / (tn * 2 * this.band[1] * .92), wide, m.length * 1.15); c.fov = 44; c.updateProjectionMatrix(); c.up.copy(UP); c.position.set(this.pos.x + Math.sin(a) * d, this.pos.y + d * .16 + Math.sin(t * .2) * 3, this.pos.z + Math.cos(a) * d); c.lookAt(V.copy(this.pos).add({ x: 0, y: -(1 - this.band[0] * 2) * tn * d, z: 0 })); return d;
  }
}
