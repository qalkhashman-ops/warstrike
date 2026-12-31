import * as THREE from 'three';
import { G, UP } from '../core/state.js';
import { AIRCRAFT, QUALITY, WEAPONS } from '../config.js';
import { aircraftModel } from '../entities/aircraftModels.js';
const $ = id => document.getElementById(id), V = new THREE.Vector3();
/** Glass aircraft selector floating over the live battle. */
export class Menu {
  constructor(onDeploy, onQuality) {
    this.id = 'f22'; this.lo = {}; this.models = {}; this.t = 0; this.pos = new THREE.Vector3(-5200, 1350, 1100);
    $('cards').innerHTML = Object.entries(AIRCRAFT).map(([k, a]) => `<button class="card" data-id="${k}"><small>${a.role}</small><strong>${a.name}</strong><p>${a.blurb}</p>${Object.entries(a.bars).map(([n, v]) => `<div class="bar"><span>${n}</span><em><u style="transform:scaleX(${v})"></u></em></div>`).join('')}</button>`).join('');
    for (const c of document.querySelectorAll('.card')) c.onclick = () => { G.audio?.click(); this.pick(c.dataset.id); };
    $('deploy').onclick = () => onDeploy(this.id); $('quality').innerHTML = Object.entries(QUALITY).map(([k, q]) => `<button data-q="${k}" class="${G.qName === k ? 'on' : ''}">${q.label}</button>`).join(''); for (const b of $('quality').children) b.onclick = () => onQuality(b.dataset.q);
    $('invert').onclick = () => { G.invert = !G.invert; this.inv(); try { localStorage.wsInvert = G.invert ? 1 : 0; } catch { /* storage blocked */ } }; $('credits').onclick = () => { $('creditbox').hidden = false; }; $('creditx').onclick = () => { $('creditbox').hidden = true; }; this.inv(); this.pick(this.id, true);
  }
  get loadout() { return this.lo[this.id] || 0; }
  inv() { $('invert').textContent = `PITCH ${G.invert ? 'INVERTED' : 'NORMAL'}`; }
  arm() { // loadout switch plus what is in it
    const s = AIRCRAFT[this.id], cur = this.loadout; $('loadout').innerHTML = `<div id="lobtn">${s.loadouts.map((l, i) => `<button data-l="${i}" class="${i === cur ? 'on' : ''}" aria-pressed="${i === cur}">${l.name}</button>`).join('')}</div><p>${[`${s.gun.name} <b>${s.gun.cap}</b>`, ...s.loadouts[cur].slots.map(w => `${WEAPONS[w].name} <b>x${WEAPONS[w].cap}</b>`)].join('<i></i>')}<i></i><span>Q ${s.ability.name}</span></p>`;
    for (const b of $('lobtn').children) b.onclick = () => { G.audio?.click(); this.lo[this.id] = +b.dataset.l; this.arm(); };
  }
  pick(id, first) { this.id = id; for (const c of document.querySelectorAll('.card')) { const on = c.dataset.id === id; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); if (on && !first) c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } if (!this.models[id]) { this.models[id] = aircraftModel(id, 0, true); G.scene.add(this.models[id].root); } for (const k in this.models) this.models[k].root.visible = k === id && this.open; this.arm(); }
  show(v) { this.open = v; document.body.classList.toggle('menu', v); this.pick(this.id, true); }
  update(dt) {
    this.t += dt; const m = this.models[this.id], r = m.root, t = this.t, s = AIRCRAFT[this.id]; r.position.copy(this.pos); r.position.y += Math.sin(t * .8) * 1.2; r.rotation.set(Math.sin(t * .5) * .05, 0, Math.sin(t * .37) * .22, 'YXZ'); m.pose({ pitch: Math.sin(t * .5) * .6, roll: Math.cos(t * .37) * .5, yaw: Math.sin(t * .3) * .4 }, s.noAB ? .5 : .75 + Math.sin(t * .4) * .25, .1, s.tv);
    const a = 3.5 + Math.sin(t * .11) * 1.05, c = G.camera; // frame the jet inside whatever space the panels leave free
    if (!(this.t < this.next)) { this.next = this.t + .5; const top = $('opts').getBoundingClientRect().bottom, bot = $('bottom').getBoundingClientRect().top; this.band = [(top + bot) / 2 / innerHeight, Math.max(.16, (bot - top) / innerHeight)]; }
    const tn = Math.tan(25 * Math.PI / 180), wide = 30 / (tn * c.aspect * 2 * .8), d = Math.max(16 / (tn * 2 * this.band[1] * .92), wide, 34); c.fov = 50; c.updateProjectionMatrix(); c.up.copy(UP); c.position.set(this.pos.x + Math.sin(a) * d, this.pos.y + d * .2 + Math.sin(t * .2) * 5, this.pos.z + Math.cos(a) * d); c.lookAt(V.copy(this.pos).add({ x: 0, y: -(1 - this.band[0] * 2) * tn * d, z: 0 })); return d;
  }
}
