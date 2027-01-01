import { G } from '../core/state.js';
import { GROUPS, ITEMS, S, set, reset } from '../core/settings.js';
import { Career } from '../game/career.js';
import { beam, replay } from './light.js';
/** The settings screen, opened from the hangar or from a paused flight. Everything takes effect at once, on the picture behind it. */
const $ = id => document.getElementById(id);
export class Settings {
  constructor(o) {
    this.o = o; this.tab = GROUPS[0].id; $('groups').innerHTML = [...GROUPS, { id: 'credits', name: 'Credits' }].map(g => `<button data-g="${g.id}">${g.name}</button>`).join(''); for (const b of $('groups').children) b.onclick = () => { G.audio?.click(); G.audio?.swish(); this.tab = b.dataset.g; this.build(); };
    $('open').onclick = $('pset').onclick = () => this.show(true); $('close').onclick = () => this.show(false); const l = $('opts');
    l.addEventListener('input', e => { const t = e.target; if (t.type === 'range') { set(t.dataset.id, +t.value); this.sync(); } });
    l.addEventListener('change', e => { if (e.target.id === 'cap') this.cap(e.target.value); }); l.addEventListener('keydown', e => { if (e.target.id === 'cap' && e.key === 'Enter') e.target.blur(); }); l.addEventListener('focusin', e => { if (e.target.id !== 'cap') return; document.body.classList.add('typing'); e.target.select(); l.scrollTop = e.target.closest('.set').offsetTop - 12; }); // keep the box above the keyboard l.addEventListener('focusout', e => { if (e.target.id === 'cap') { document.body.classList.remove('typing'); setTimeout(() => this.o.resized(), 350); } });
    l.addEventListener('click', e => this.click(e.target.closest('button')));
  }
  get open() { return !$('settings').hidden; }
  show(v) { if (this.open === v) return; G.audio?.click(); G.audio?.swish(v ? 1.3 : 1.7, .3); $('settings').hidden = !v; document.body.classList.toggle('sheet', v); if (v) this.build(); else this.o.closed(); }
  /** The typed frame rate. Anything outside 30 to 999 is moved to the nearest end. */
  cap(v) { const n = parseInt(v, 10); if (isFinite(n)) set('cap', Math.max(n, 1)); this.sync(true); }
  capNote() { const hz = G.hzMax || G.hz || 60, c = S.cap; if (!c) return `No limit. Your screen shows up to ${hz} frames a second.`; if (c >= hz) return `Your screen shows up to ${hz} frames a second, so ${c} acts as no limit.`; if (G.hz % c === 0) return `Even on your screen, which now runs at ${G.hz}.`; const even = [2, 3, 4].map(k => hz / k).filter(x => x >= 30 && Number.isInteger(x)); return `${G.hz} does not divide evenly by ${c}, so movement can look slightly uneven.${even.length ? ` These are perfectly even: ${even.join(', ')}.` : ''}`; }
  click(b) {
    if (!b) return; const { id, v, act } = b.dataset;
    if (act === 'toggle') { set(id, !S[id]); G.audio?.click(); if (id === 'vibrate' && S.vibrate) try { navigator.vibrate?.(40); } catch { /* none */ } }
    else if (act === 'choice') { const i = ITEMS[id], o = i.opts.find(q => String(q[0]) === v)[0]; G.audio?.click(); if (id === 'quality') { if (o !== G.qName) this.o.quality(o); return; } set(id, o); }
    else if (act === 'capon') { set('cap', S.cap ? 0 : Math.min(120, G.hzMax || 60)); G.audio?.click(); this.build(true); return; }
    else if (act === 'step') { set('cap', Math.round(S.cap + +v)); G.audio?.click(); this.sync(true); return; }
    else if (act === 'test') { this.speed(b); return; }
    else if (act === 'reset') { reset(); G.audio?.swish(); this.build(); return; }
    else if (act === 'wipe') { if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Tap again to erase it all'; setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Start over'; }, 3500); } else { Career.reset(); b.classList.remove('sure'); b.textContent = 'Career erased'; b.disabled = true; } return; }
    this.sync();
  }
  build(quiet) {
    const l = $('opts'), g = GROUPS.find(q => q.id === this.tab); for (const b of $('groups').children) { const on = b.dataset.g === this.tab; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } beam($('groups').querySelector('.on')); $('groups').querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    if (!g) l.innerHTML = `<div class="set">${$('credits').innerHTML}</div>`; else l.innerHTML = g.items.map(i => { const note = i.note ? `<p class="note">${i.note}</p>` : '';
      if (i.type === 'toggle') return `<div class="set" data-row="${i.id}"><button class="lab" role="switch" data-act="toggle" data-id="${i.id}"><span>${i.name}</span><i class="sw"></i></button>${note}</div>`;
      if (i.type === 'range') return `<div class="set" data-row="${i.id}"><label><span>${i.name}</span><output></output></label><input type="range" aria-label="${i.name}" data-id="${i.id}" min="${i.min}" max="${i.max}" step="${i.step}">${i.why ? `<p class="note why">${i.why}</p>` : note}</div>`;
      if (i.type === 'choice') return `<div class="set" data-row="${i.id}"><div class="lab"><span>${i.name}</span></div><div class="chips">${i.opts.map(([v, n]) => `<button data-act="choice" data-id="${i.id}" data-v="${v}">${n}</button>`).join('')}</div>${note}</div>`;
      if (i.type === 'cap') return `<div class="set" data-row="cap"><button class="lab" role="switch" data-act="capon" aria-checked="${!!S.cap}"><span>${i.name}</span><i class="sw"></i></button>${S.cap ? `<div class="cap"><button data-act="step" data-v="-1" aria-label="One less">−</button><input id="cap" type="number" inputmode="numeric" enterkeyhint="done" min="${i.min}" max="${i.max}" step="1" aria-label="Frames per second"><button data-act="step" data-v="1" aria-label="One more">+</button><span>frames a second. Tap the number to type, ${i.min} to ${i.max}.</span></div>` : ''}<p class="note" id="capnote"></p></div>`;
      return `<div class="set" data-row="${i.id}"><div class="lab"><span>${i.name}</span><button class="act ${i.danger ? 'danger' : ''}" data-act="${i.id}">${i.act}</button></div>${note}${i.id === 'test' ? '<div id="speed"></div>' : ''}</div>`; }).join(''); if (this.result) this.table();
    if (!quiet) { l.scrollTop = 0; [...l.children].forEach((e, i) => e.style.setProperty('--i', Math.min(i, 9))); replay(l, 'enter', 900); } this.sync(true);
  }
  async speed(b) {
    const e = $('speed'); if (G.mode !== 'pause') { e.innerHTML = '<p class="note">Start a flight, pause it, and run the test from the settings there.</p>'; return; } if (G.testing) return; b.disabled = true; G.audio?.click();
    try { this.result = await this.o.test(t => { e.innerHTML = `<p class="note">${t}</p>`; }); this.table(); } finally { b.disabled = false; }
  }
  table() { const e = $('speed'), r = this.result; if (e) { e.innerHTML = `<table class="speed">${r.rows.map(([a, v]) => `<tr><td>${a}</td><td>${v}</td></tr>`).join('')}</table><p class="note">${r.info}</p>`; e.scrollIntoView({ block: 'nearest' }); } }
  sync(typed) {
    const l = $('opts'); for (const t of l.querySelectorAll('input[type=range]')) { const i = ITEMS[t.dataset.id]; t.value = S[i.id]; t.style.setProperty('--f', `${(S[i.id] - i.min) / (i.max - i.min) * 100}%`); const row = t.closest('.set'); row.querySelector('output').textContent = S[i.id] + (i.unit || ''); if (i.needs) { const ok = i.needs(S); t.disabled = !ok; row.classList.toggle('dim', !ok); row.querySelector('.why').hidden = ok; } }
    for (const b of l.querySelectorAll('[data-act=toggle]')) b.setAttribute('aria-checked', !!S[b.dataset.id]); for (const b of l.querySelectorAll('[data-act=choice]')) { const v = b.dataset.id === 'quality' ? G.qName : S[b.dataset.id], on = String(v) === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    const c = $('cap'); if (c && (typed || document.activeElement !== c)) c.value = S.cap; const n = $('capnote'); if (n) n.textContent = this.capNote();
  }
}
