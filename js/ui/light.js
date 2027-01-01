import { S, on } from '../core/settings.js';
/* The light on the edges of the screen, and the words of the menus. */
const $ = id => document.getElementById(id), root = document.documentElement.style;
/** What each jet lights the hangar with. */
export const TINT = { f15ex: ['#ffc690', '#a6dcff'], f18: ['#bfe6ff', '#ffe2b0'], j36: ['#ffb6a6', '#c9d2ff'], ngf: ['#9ff0ff', '#d9c6ff'], sr72: ['#ffb27a', '#c7a8ff'], a10: ['#ffe39a', '#aef0cd'], f35: ['#cbbcff', '#9fe0ff'], su57: ['#ffb0c9', '#beb8ff'], f22: ['#a4e8ff', '#dcd2ff'], f117: ['#c9c0ff', '#ffcfe2'], su35: ['#ffd2a4', '#b6d6ff'], typhoon: ['#b4f2df', '#ffdcb4'], b1b: ['#ffd694', '#b2c6ff'], j20: ['#ffbfae', '#bce2ff'], warm: ['#ffcfae', '#c3b6f5'] };
const pale = (h, k) => '#' + [1, 3, 5].map(i => Math.round(255 - (255 - parseInt(h.slice(i, i + 2), 16)) * k).toString(16).padStart(2, '0')).join(''); let now = '';
/** Cross-fades the whole interface to another pair of colours. */
export function tint(id) {
  if (id === now) return; now = id; const [a, b] = TINT[id] || TINT.warm; root.setProperty('--a', a); root.setProperty('--b', b); root.setProperty('--al', pale(a, .5)); root.setProperty('--bl', pale(b, .5));
  const box = $('rims'), r = document.createElement('div'); r.className = 'rim'; r.innerHTML = '<i></i>'; for (const [k, v] of [['--a', a], ['--b', b]]) r.style.setProperty(k, v); box.append(r); r.offsetWidth; r.classList.add('in'); const old = [...box.children].slice(0, -1); for (const o of old) o.classList.remove('in'); setTimeout(() => { for (const o of old) o.remove(); }, 950);
}
/** Sends the bright spot on the left edge to the button that was chosen. */
export function beam(el) { if (!el) return; const r = el.getBoundingClientRect(); if (r.height) $('beam').style.transform = `translateY(${(r.top + r.height / 2).toFixed(1)}px)`; }
/** Slides the bright pill of a segmented control under the chosen button. */
export function pill(seg) { const b = seg.querySelector('button.on'), i = seg.querySelector(':scope > i'); if (!b || !i || !b.offsetWidth) return; i.style.width = b.offsetWidth + 'px'; i.style.transform = `translateX(${b.offsetLeft}px)`; }
export function flash() { const f = $('flash'); f.classList.remove('go'); f.offsetWidth; f.classList.add('go'); }
/** Plays a class-based animation again from the start. */
export function replay(el, cls, ms) { el.classList.remove(cls); el.offsetWidth; el.classList.add(cls); if (ms) { clearTimeout(el['_' + cls]); el['_' + cls] = setTimeout(() => el.classList.remove(cls), ms); } }
on('edge', () => root.setProperty('--edge', S.edge / 100)); const still = matchMedia('(prefers-reduced-motion: reduce)'); on('calm', () => document.body.classList.toggle('calm', S.calm || still.matches));

// The game data is written in capitals for the flight display. Menus read better in sentence case, but type numbers and abbreviations stay as they are.
const KEEP = /^(II|III|IV|SAM|GPS|BVR|TV|JDAM|SDB|JASSM|APKWS|SEAD|TEL|XP|CR|AESA|DAS|STOVL|ARRW|LRASM|JASSM-ER|IRIS-T|ASRAAM|APG-\d+|SU|EPAWSS|JATM|HARM|AARGM-ER|JSOW|HACM|AAM|KG|NGF-\d)$/, one = (w, first) => KEEP.test(w) ? (w === 'SU' ? 'Su' : w) : /^SU-/.test(w) ? 'Su-' + w.slice(3) : /^KH-/.test(w) ? 'Kh-' + w.slice(3) : /\d/.test(w) && !/^\d+(ST|ND|RD|TH)$/.test(w) ? w : first ? w[0] + w.slice(1).toLowerCase().replace(/-[a-z]$/, q => q.toUpperCase()) : w.toLowerCase();
export const num = n => n.toLocaleString('en-US');
export const sent = s => { let first = true; return s.split(/( )/).map(w => { if (!w.trim()) return w; const p = w.replace(/[^\w-]/g, ''), o = one(p, first); first = /[.]$/.test(w); return w.replace(p, o); }).join(''); };
export const title = s => s.split(' ').map(w => { const p = w.replace(/[^\w-]/g, ''); return p ? w.replace(p, one(p, true)) : w; }).join(' ');
