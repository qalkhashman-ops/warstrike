import * as THREE from 'three';
import { G, UP, clamp, damp, lerp } from '../core/state.js';
import { WEAPONS, capOf } from '../config.js';
import { AIRCRAFT, STARTER } from '../aircraft/index.js';
import { aircraftModel, loadHero, repaint } from '../entities/aircraftModels.js';
import { surfaceAt } from '../world/terrain.js';
import { MISSIONS, runway } from '../game/missions.js';
import { WEATHER_IDS, TIME_IDS, SKY, setWeather, rollWeather, rollTime } from '../world/weather.js';
import { Career, RANKS } from '../game/career.js';
import { MAPS, MAP, setMap } from '../world/maps.js';
import { S } from '../core/settings.js';
import { Orders } from '../game/orders.js';
import { fit, ready } from '../game/upgrades.js';
import { wear, wearing } from '../game/paints.js';
import { career, upgrades } from './pages.js';
import { tint, beam, pill, flash, replay, sent, title, num } from './light.js';
const $ = id => document.getElementById(id), V = new THREE.Vector3(), F = new THREE.Vector3(), R = new THREE.Vector3(), CL = { ir: 'Heat seeker', radar: 'Radar missile', ground: 'Air to ground' };
const keep = (k, v) => { try { localStorage[k] = v; } catch { /* storage blocked */ } }, read = k => { try { return localStorage[k]; } catch { return undefined; } };
const needs = s => /^NEEDS /.test(s) ? `Needs the rank of ${title(s.slice(6))}` : sent(s);
const WX = { random: ['Surprise me', 'linear-gradient(120deg,#8fd3ff,#c4b5ff 45%,#ffb9c9 75%,#ffd9a6)'], clear: ['Clear', 'linear-gradient(170deg,#3d8fe0,#a9dcff)'], cloudy: ['Overcast', 'linear-gradient(170deg,#8795ad,#d3dbe8)'], fog: ['Fog', 'linear-gradient(170deg,#b9c3cf,#e9edf1)'], haze: ['Haze', 'linear-gradient(170deg,#c9b48c,#f3dfb6)'], rain: ['Rain', 'linear-gradient(170deg,#43566f,#8ba4bd)'], storm: ['Storm', 'linear-gradient(170deg,#262b52,#6d6aa6 70%,#cfc4ff)'] };
const TM = { random: ['Surprise me', WX.random[1]], day: ['Day', 'linear-gradient(170deg,#2f86de,#bfe7ff)'], gold: ['Sunset', 'linear-gradient(170deg,#6b6fc0,#f3a7a0 55%,#ffd08a)'], night: ['Night', 'linear-gradient(170deg,#0b1230,#2d3f86 75%,#ffcf8a 130%)'] };
/** Where the camera stands for each page: angle from the nose, height, distance, slow drift. */
const SHOT = { upgrades: [2.35, .24, 1.16, .14], career: [2.75, .07, 1.7, .05], mission: [.72, .13, 1.42, .10], aircraft: [1.0, .17, 1.30, .22], weapons: [1.25, .03, 1.34, .05], sky: [.55, .03, 2.0, .06] };
/** The hangar. The jet stands on the runway or hangs in the sky behind the menu, depending on where you want to start. */
/** A bomber cannot stop cruise missiles, and an interceptor without bombs cannot flatten a factory, so they stay on the ground in those missions. Open theater has work for every jet. */
const fixed = (a, b) => `<div class="row"><div class="hit"><strong>${a}</strong><small>${b}</small></div></div>`;
const unfit = (a, m) => m.needs === 'air' && !a.air ? 'No air-to-air weapons' : m.needs === 'ground' && !a.strike ? 'No bombs' : '';
export class Menu {
  constructor(onDeploy) {
    this.t = 0; this.air = new THREE.Vector3(); this.pos = new THREE.Vector3(); this.tab = 'mission'; this.start = read('wsStart') === 'air' ? 'air' : 'runway'; Career.mode = read('wsMode') === 'sandbox' ? 'sandbox' : 'duty'; this.id = read('wsJet') || STARTER; this.mission = read('wsMission') || 'intercept'; this.tier = +read('wsTier') || 1; this.lo = {}; this.wx = read('wsWeather') || 'random'; this.tod = read('wsTime') || 'random'; this.cam = { az: 2.2, el: .3, d: 60, x: 0, y: 0 }; this.go_ = onDeploy;
    $('deploy').onclick = () => this.go(); for (const b of $('modes').querySelectorAll('button')) b.onclick = () => { G.audio?.click(); Career.mode = b.dataset.mode; keep('wsMode', Career.mode); this.fix(); this.forecast(); this.build(); };
    for (const b of $('tabs').children) b.onclick = () => this.page(b.dataset.tab); for (const b of $('start').querySelectorAll('button')) b.onclick = () => this.place(b.dataset.start);
    $('panel').addEventListener('click', e => this.click(e.target.closest('[data-act]'))); this.fix(); this.stand(); this.hero(true); this.build();
    addEventListener('resize', () => { if (this.open) requestAnimationFrame(() => this.glow()); }); document.fonts?.ready.then(() => this.glow());
  }
  get low() { return this.start === 'runway' && !this.huge; }
  /** Too big for a flight deck. */
  get huge() { return !!MAP.sea && AIRCRAFT[this.id].model.length > 40; }
  /** Active Duty flies in whatever comes. Sandbox may choose, and shows the choice behind the menu. */
  forecast(roll) { const id = Career.duty || this.wx === 'random' ? (roll || !this.cast ? this.cast = rollWeather() : this.cast) : this.wx, tod = Career.duty || this.tod === 'random' ? (roll || !this.castT ? this.castT = rollTime() : this.castT) : this.tod; if (SKY.id !== id || SKY.tod !== tod || !this.set) { this.set = true; setWeather(id, undefined, tod); G.post?.cut(); return true; } }
  /** Nothing stays selected that this mode does not allow. */
  fix() { if (!AIRCRAFT[this.id] || AIRCRAFT[this.id].hidden || !Career.hasJet(this.id)) { this.id = STARTER; if (this.m) this.hero(); } const m = MISSIONS.find(q => q.id === this.mission); if (!m || (m.sandbox && Career.duty) || (m.land && MAP.sea)) this.mission = 'intercept'; this.tier = Math.min(Math.max(1, this.tier), Career.maxTier); }
  /** Weapon ids for the selected jet, one per slot. */
  get loadout() { const s = AIRCRAFT[this.id].slots, l = this.lo[this.id + Career.mode] ??= []; const used = []; return s.map((q, i) => { let w = l[i]; if (!w || !Career.hasWeapon(w)) { const own = q.opts.filter(o => Career.hasWeapon(o)); w = [...own].reverse().find(o => !used.includes(o)) || own[0] || q.opts[0]; } used.push(w); return w; }); }
  go() {
    const m = MISSIONS.find(q => q.id === this.mission), low = this.low; if (this.busy) return; if (!Career.hasJet(this.id) || unfit(AIRCRAFT[this.id], m)) { G.audio?.no(); this.page('aircraft'); return; } this.busy = true; G.audio?.start(); G.audio?.swish(.9, .5); document.body.classList.add('leave');
    $('card').innerHTML = `<h2>${sent(m.name)}</h2><p>${title(AIRCRAFT[this.id].name)}, ${low ? MAP.home : MAP.sea ? 'over the sea' : 'in the air'}. ${sent(SKY.w.name)}, ${sent(SKY.t.name).toLowerCase()}.</p>`; replay($('card'), 'go', 3500); if (!low) setTimeout(flash, 170); setTimeout(() => { this.busy = false; document.body.classList.remove('leave'); this.go_(); }, 400);
  }
  level(n) { this.tier = Math.min(n, Career.maxTier); keep('wsTier', this.tier); }
  page(tab) { if (this.tab === tab) return; G.audio?.click(); G.audio?.swish(); this.tab = tab; this.build(); }
  /** Runway or sky: a flash of light, and the jet is there. */
  place(where) { if (this.start === where) return; G.audio?.click(); G.audio?.swish(.8, .4); this.start = where; keep('wsStart', where); if (G.debug) console.info('START', where); this.sync(); flash(); setTimeout(() => { this.stand(); if (this.old) { G.scene.remove(this.old.m.root); this.old = null; } this.in = 9; this.cam.az = -.6; G.post?.cut(); }, 230); }
  stand() { this.spot = this.low ? 'runway' : 'air'; if (this.low) { if (this.rwMap !== MAP.id) { this.rwMap = MAP.id; this.rw = runway(); } this.pos.copy(this.rw.pos); this.head = Math.atan2(-this.rw.dir.x, -this.rw.dir.z); } else { if (MAP.sea) this.air.set(MAP.x - 700, 420, MAP.z + 500); else { this.air.set(-15200, 0, 9800); this.air.y = Math.max(surfaceAt(this.air.x, this.air.z) + 780, 780); } this.pos.copy(this.air); this.head = .9; } }
  /** What the wheels stand on: a runway or a flight deck. */
  floor(x, z) { return this.low && this.rw?.deck ? this.rw.deck : surfaceAt(x, z); }
  click(b) {
    if (!b || b.disabled) return; const { act, id, n } = b.dataset; G.audio?.click(); let again = false;
    if (act === 'map') { if (id === MAP.id) return; setMap(id); keep('wsMap', id); G.audio?.swish(.8, .4); this.fix(); flash(); setTimeout(() => { this.stand(); if (this.old) { G.scene.remove(this.old.m.root); this.old = null; } this.in = 9; this.cam.az = -.6; G.post?.cut(); }, 230); this.build(true); return; }
    if (act === 'fit') { if (!fit(this.id, id)) return; G.audio?.fitted(); this.redraw(); return; } if (act === 'paint') { wear(this.id, id); flash(); setTimeout(() => this.redraw(), 200); return; } if (act === 'swap') { if (Orders.swap(+n)) this.redraw(); return; }
    if (act === 'mission') { this.mission = id; keep('wsMission', id); } else if (act === 'tier') { if (+n > Career.maxTier) return; this.mission = id; this.tier = +n; keep('wsMission', id); keep('wsTier', n); }
    else if (act === 'jet') { if (id !== this.id) { const was = this.low; this.id = id; this.hero(); if (was !== this.low) { this.stand(); this.in = 9; G.post?.cut(); } if (Career.hasJet(id)) keep('wsJet', id); } } else if (act === 'buyjet') { if (Career.buyJet(id)) { this.id = id; keep('wsJet', id); again = true; flash(); } } else if (act === 'arm') { const l = [...this.loadout]; l[+n] = id; this.lo[this.id + Career.mode] = l; } else if (act === 'buyarm') { if (Career.buyWeapon(id)) { const l = [...this.loadout]; l[+n] = id; this.lo[this.id + Career.mode] = l; again = true; } }
    else if (act === 'wx' || act === 'tod') { this[act] = id; keep(act === 'wx' ? 'wsWeather' : 'wsTime', id); flash(); this.sync(); setTimeout(() => { this.forecast(true); this.sync(); }, 200); return; }
    if (again) this.build(true); else this.sync(); if (act === 'mission' || act === 'jet') setTimeout(() => $('panel').querySelector('.on')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 470);
  }
  /** The same page again, without moving it. */
  redraw() { const p = $('panel'), y = p.scrollTop; this.build(true); p.scrollTop = y; }
  /** Writes the page once. From then on only classes change, so everything can move smoothly. */
  build(quiet) {
    const p = $('panel'), duty = Career.duty; let h = '';
    if (this.tab === 'mission') h = `<div class="seg maps" role="group" aria-label="Map"><i></i>${MAPS.map(q => `<button data-act="map" data-id="${q.id}">${q.name}</button>`).join('')}</div>` + MISSIONS.filter(m => (!m.sandbox || !duty) && !(m.land && MAP.sea)).map(m => `<div class="row" data-id="${m.id}"><button class="hit" data-act="mission" data-id="${m.id}"><strong>${sent(m.name)}</strong><small class="why"></small></button><div class="more"><div><p>${MAP.sea && m.sea || m.text}</p><div class="steps"><span>Level</span>${[1, 2, 3, 4, 5, 6].map(n => `<button data-act="tier" data-id="${m.id}" data-n="${n}" class="${n > Career.maxTier ? 'no' : ''}${duty && (Career.d.best[m.id] || 0) >= n ? ' won' : ''}" aria-label="Level ${n}">${n}</button>`).join('')}</div></div></div></div>`).join('');
    else if (this.tab === 'aircraft') h = Object.values(AIRCRAFT).filter(a => !a.hidden).map(a => { const own = Career.hasJet(a.id), why = Career.blocked(a.price, a.rank); return `<div class="row" data-id="${a.id}"><button class="hit" data-act="jet" data-id="${a.id}"><strong>${title(a.name)}${own ? '' : `<small>${num(a.price)} cr</small>`}</strong><small class="why">${sent(a.role)}</small></button><div class="more"><div><p>${a.blurb.replace('SPEC swings', 'The SPEC button swings')}</p><div class="bars">${Object.entries(a.bars).map(([n, v]) => `<span>${sent(n)}</span><em><u style="--v:${v}"></u></em>`).join('')}</div>${own ? '' : `<button class="buy" data-act="buyjet" data-id="${a.id}" ${why ? 'disabled' : ''}>${why ? needs(why) : `Unlock for ${num(a.price)} credits`}</button>`}</div></div></div>`; }).join('');
    else if (this.tab === 'upgrades') h = upgrades(this.id); else if (this.tab === 'career') { if (duty && Career.d.orders.length < 3) Orders.refill(); h = career(); }
    else if (this.tab === 'weapons') { const a = AIRCRAFT[this.id]; h = a.slots.map((s, i) => `<h3>${CL[s.cls]}</h3>${s.opts.map(o => { const w = WEAPONS[o], own = Career.hasWeapon(o), why = Career.blocked(w.price); return `<div class="row" data-id="${o}" data-n="${i}"><button class="hit" data-act="${own ? 'arm' : 'buyarm'}" data-id="${o}" data-n="${i}" ${!own && why ? 'disabled' : ''}><strong>${title(w.name)}<small>${own ? `${capOf(a, o)} on board` : `${num(w.price)} cr`}</small></strong><small>${sent(w.tag)}, ${(w.range / 1000).toFixed(w.range < 1e4 ? 1 : 0)} km${own ? '' : why ? `. ${needs(why)}.` : '. Tap to unlock.'}</small></button></div>`; }).join('')}`).join('') + `<h3>Built in</h3>${a.gun ? `<div class="row"><div class="hit"><strong>${title(a.gun.name)}<small>${a.gun.laser ? 'no ammunition' : `${a.gun.cap} rounds`}</small></strong><small>${a.gun.laser ? `Beam. Too hot after ${a.gun.run} seconds` : `Cannon, ${a.gun.rpm} shots a minute`}</small></div></div>` : ''}${a.ability.id === 'none' ? '' : fixed(sent(a.ability.name), `SPEC button, every ${a.ability.cd} seconds`)}${a.swat ? fixed('Point defence laser', `Burns down one close missile every ${a.swat.cd} seconds, by itself`) : ''}${a.jam ? fixed('Radar jammer', a.jam.cone < 0 ? 'Blinds some radar missiles from every side, by itself' : 'Blinds radar missiles that come from ahead, by itself') : ''}${a.hyper ? fixed('Scramjet', 'Push the throttle past full. Mach 10 after ten seconds') : ''}`; }
    else h = duty ? `<div class="row on"><div class="hit"><strong>${sent(SKY.w.name)}, ${sent(SKY.t.name).toLowerCase()}</strong><small>Today's forecast</small></div></div><div class="set"><p class="note">On active duty you fly in whatever comes, and it changes after every flight. Switch to sandbox to choose the weather and the time of day.</p></div>` : `<h3>Time of day</h3><div class="sky">${['random', ...TIME_IDS].map(k => `<button data-act="tod" data-id="${k}" style="--sky:${TM[k][1]}"><span>${TM[k][0]}</span></button>`).join('')}</div><h3>Weather</h3><div class="sky">${['random', ...WEATHER_IDS].map(k => `<button data-act="wx" data-id="${k}" style="--sky:${WX[k][1]}"><span>${WX[k][0]}</span></button>`).join('')}</div>`;
    p.innerHTML = h; p.scrollTop = 0; [...p.children].forEach((e, i) => e.style.setProperty('--i', i)); if (!quiet) replay(p, 'enter', 1100); this.sync(); const on = p.querySelector('.row.on'); if (on && on.offsetTop + on.offsetHeight > p.clientHeight) p.scrollTop = on.offsetTop - 60;
  }
  /** Brings every highlight, label and light in line with the current choices. */
  sync() {
    repaint(this.id, wearing(this.id)); { const n = Career.duty ? ready(this.id) : 0, e = document.querySelector('#tabs .badge'), s = n ? String(n) : ''; if (e.textContent !== s) e.textContent = s; }
    const p = $('panel'), l = this.loadout, a = AIRCRAFT[this.id], m = MISSIONS.find(q => q.id === this.mission), d = Career.d, n = RANKS[Career.rank + 1], own = Career.hasJet(this.id);
    for (const r of p.querySelectorAll('.row[data-id]')) { const on = this.tab === 'mission' ? r.dataset.id === this.mission : this.tab === 'aircraft' ? r.dataset.id === this.id : l[+r.dataset.n] === r.dataset.id; r.classList.toggle('on', on); r.querySelector('.hit').setAttribute('aria-pressed', on); if (this.tab === 'mission' || this.tab === 'aircraft') { const j = this.tab === 'aircraft' ? AIRCRAFT[r.dataset.id] : a, no = unfit(j, this.tab === 'mission' ? MISSIONS.find(q => q.id === r.dataset.id) : m); r.classList.toggle('off', !!no); r.querySelector('.why').textContent = this.tab === 'mission' ? (no ? `${no} on the ${title(a.short)}` : '') : no ? `${no}, not for this mission` : `${sent(j.role).replace('stovl', 'STOVL')}, ${j.mass} tonnes`; } }
    for (const b of p.querySelectorAll('.steps button')) b.classList.toggle('on', b.dataset.id === this.mission && +b.dataset.n === this.tier); for (const b of p.querySelectorAll('.sky button')) { const on = b.dataset.id === this[b.dataset.act]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    { const s = p.querySelector('.maps'); if (s) for (const b of s.querySelectorAll('button')) { const on = b.dataset.id === MAP.id; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } const g = $('start').querySelectorAll('button'); g[0].textContent = MAP.sea ? 'On the carrier' : 'On the runway'; g[0].disabled = this.huge; $('cityn').textContent = MAP.sea ? 'SHIP' : 'CITY'; } const begin = this.huge ? 'air' : this.start;
    for (const [box, key, v] of [['modes', 'mode', Career.mode], ['tabs', 'tab', this.tab], ['start', 'start', begin]]) for (const b of $(box).querySelectorAll('button')) { const on = b.dataset[key] === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    if (!this.car || this.carM !== Career.mode) { this.carM = Career.mode; this.car = true; $('career').innerHTML = Career.duty ? '<b></b><em><u></u></em><span></span><b class="cr"></b>' : ''; } if (Career.duty) { const [r, , x, c] = $('career').children; r.textContent = title(Career.rankName); $('career').querySelector('u').style.transform = `scaleX(${Career.rankK})`; x.textContent = n ? `${num(d.xp)} of ${num(n[1])} XP` : `${num(d.xp)} XP`; c.textContent = `${num(d.credits)} credits`; }
    if (this.named !== this.id) { this.named = this.id; const [h, r] = $('name').children; h.textContent = title(a.short); const rest = a.name.split(' ').slice(1).join(' '); r.textContent = `${title(rest === a.short ? a.name.split(' ')[0] : rest)}, ${sent(a.role).toLowerCase().replace('stovl', 'STOVL')}`; replay($('name'), 'swap', 900); }
    const no = unfit(a, m); $('deploy').classList.toggle('shut', !own || !!no); const [b, s] = $('deploy').querySelectorAll('b, small'); b.textContent = own && !no ? 'Fly' : 'Locked'; s.textContent = !own ? `Unlock the ${title(a.short)} first` : no ? `${no} on this jet` : `${sent(m.name)}, level ${this.tier}`; tint(this.id); this.glow(); this.next = 0;
  }
  glow() { if (!this.open || document.body.classList.contains('sheet')) return; pill($('modes')); pill($('start')); const s = $('panel').querySelector('.maps'); if (s) pill(s); beam($('tabs').querySelector('.on')); }
  /** The new jet rolls or flies in from behind while the old one leaves. The small model comes at once, the full one replaces it when it has loaded. */
  hero(first) {
    const id = this.id, put = move => { if (move && this.m) { if (this.old) G.scene.remove(this.old.m.root); this.old = { m: this.m, t: 0 }; } else if (this.m) G.scene.remove(this.m.root); this.m = aircraftModel(id, 0, true); G.scene.add(this.m.root); this.m.root.visible = !!this.open; if (move) this.in = 0; };
    put(!first); if (first) this.in = 9; else G.audio?.swish(1.1, .4); this.loading = loadHero(id).then(full => { if (full && this.id === id) { if (this.old) { G.scene.remove(this.old.m.root); this.old = null; } put(false); } });
  }
  show(v) {
    this.open = v; document.body.classList.toggle('menu', v); this.m.root.visible = v; if (this.old) { G.scene.remove(this.old.m.root); this.old = null; } if (!v) return;
    this.fix(); this.stand(); this.forecast(this.seen); this.seen = true; this.build(); replay(document.body, 'arrive', 1300); requestAnimationFrame(() => this.glow());
  }
  /** Puts one jet where it belongs. off: metres ahead of its place. */
  pose(m, off, heat, dt) {
    const t = this.t, r = m.root, s = AIRCRAFT[this.id], sn = Math.sin(this.head), cs = Math.cos(this.head); r.position.copy(this.pos); r.position.x -= sn * off; r.position.z -= cs * off;
    if (this.spot === 'runway') { r.position.y = this.floor(r.position.x, r.position.z) + m.feet; r.rotation.set(0, this.head, 0, 'YXZ'); m.gear(1, SKY.t.night); m.spin(off + 500); m.pose({ pitch: Math.sin(t * .6) * .12, roll: Math.sin(t * .43) * .10, yaw: Math.sin(t * .31) * .2 }, heat ?? .16, 0, s.tv); }
    else { r.position.y += Math.sin(t * .8) * .8 + (off > 0 ? off * off * .0012 : 0); r.rotation.set(Math.sin(t * .5) * .05 + (off > 0 ? .1 : 0), this.head, Math.sin(t * .37) * .20 - clamp(off * .004, -.5, .5), 'YXZ'); m.gear(0); m.pose({ pitch: Math.sin(t * .5) * .6, roll: Math.cos(t * .37) * .5, yaw: Math.sin(t * .3) * .4 }, heat ?? (s.noAB ? .5 : .62 + Math.sin(t * .4) * .2), .1, s.tv); }
  }
  update(dt) {
    this.t += dt; const m = this.m, low = this.spot === 'runway', k = this.cam, c = G.camera, calm = S.calm; if (this.in < 1) this.in = Math.min(1, this.in + dt / (calm ? .01 : 1.15)); const e = this.in >= 1 ? 0 : Math.pow(1 - this.in, 3);
    this.pose(m, -e * (low ? 62 : 120), e > .02 ? .85 : null, dt); if (this.old) { const o = this.old; o.t += dt; const x = o.t * o.t * (low ? 95 : 190); if (o.t > 1.1 || calm) { G.scene.remove(o.m.root); this.old = null; } else this.pose(o.m, x, 1, dt); }
    // the part of the screen that the panels leave free
    if (!(this.t < this.next)) { this.next = this.t + .5; const w = innerWidth, h = innerHeight, tall = h > w, l = tall ? 0 : $('panel').getBoundingClientRect().right, top = document.querySelector('#menu header').getBoundingClientRect().bottom, bot = tall ? $('tabs').getBoundingClientRect().top : $('name').getBoundingClientRect().top + $('name').offsetHeight * .35; if (l < w * .8) this.free = { x: (l + w) / 2 / w, y: (top + bot) / 2 / h, w: Math.max(.25, (w - l) / w), h: Math.max(.2, (bot - top) / h) }; }
    const f = this.free || { x: .7, y: .45, w: .55, h: .6 }, tn = Math.tan(22 * Math.PI / 180), [az, el, far, drift] = SHOT[this.tab], L = m.length, want = Math.max(L * .80 / (2 * tn * c.aspect * f.w), L * .36 / (2 * tn * f.h)) * far, q = damp(calm ? 40 : 2.6, dt || .016);
    k.az = lerp(k.az, az + Math.sin(this.t * .11) * drift * (low ? .8 : 1.6), q); k.el = lerp(k.el, el, q); k.d = lerp(k.d, want, q); k.x = lerp(k.x, f.x * 2 - 1, q); k.y = lerp(k.y, f.y * 2 - 1, q);
    const a = this.head + k.az, d = k.d; F.set(-Math.sin(a) * Math.cos(k.el), Math.sin(k.el), -Math.cos(a) * Math.cos(k.el)); c.position.copy(this.pos).addScaledVector(F, d); const y0 = low ? this.pos.y + m.feet : this.pos.y; c.position.y = y0 + F.y * d + (low ? .4 : Math.sin(this.t * .2) * 2); const g = this.floor(c.position.x, c.position.z) + 1.5; if (c.position.y < g) c.position.y = g;
    c.fov = 44; c.updateProjectionMatrix(); c.up.copy(UP); V.copy(this.pos); V.y = y0; F.copy(V).sub(c.position).normalize(); R.crossVectors(F, UP).normalize(); V.addScaledVector(R, -k.x * tn * c.aspect * d); V.y += k.y * tn * d; c.lookAt(V); return d;
  }
}
