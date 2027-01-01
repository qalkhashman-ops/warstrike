import { AIRCRAFT } from '../aircraft/index.js';
import { Career } from './career.js';
/* Every jet has its own experience, earned only by flying it on active duty. It buys eight parts in three steps each. What you have fitted counts in the sandbox too. */
export const COST = [300, 900, 2000];
/** gain: what n steps do, in words. fit: what they do to the numbers of the jet. only: jets that have such a part at all. */
export const PARTS = [
  { id: 'engine', name: 'Engine', gain: n => `${4 * n}% more thrust`, fit(s, n) { s.ab *= 1 + .04 * n; s.vmax *= 1 + .015 * n; s.vmil *= 1 + .015 * n; } },
  { id: 'frame', name: 'Airframe', gain: n => `${3 * n}% more lift, turns cost ${5 * n}% less`, fit(s, n) { s.clA *= 1 + .03 * n; s.ki *= 1 - .05 * n; s.gsafe *= 1 + .02 * n; s.gpeak *= 1 + .02 * n; } },
  { id: 'armour', name: 'Armour', gain: n => `${12 * n}% more hull, missiles kill less often`, fit(s, n) { s.hp = Math.round(s.hp * (1 + .12 * n)); s.armour = n; } },
  { id: 'radar', name: 'Radar', gain: n => `Locks ${15 * n}% faster, sees ${5 * n}% further`, only: s => s.radar > 0, fit(s, n) { s.track = (s.track || 1) * (1 + .15 * n); s.radar *= 1 + .05 * n; } },
  { id: 'flare', name: 'Flares', gain: n => `Work ${8 * n}% more often`, fit(s, n) { s.flare = 1 + .08 * n; } },
  { id: 'loader', name: 'Loader', gain: n => `${10 * n}% shorter reload`, fit(s, n) { s.loader = (s.loader || 1) * (1 - .10 * n); } },
  { id: 'gun', name: 'Gun', gain: n => `${12 * n}% more damage`, only: s => !!s.gun, fit(s, n) { s.gun = { ...s.gun }; for (const k of ['dmg', 'dps']) if (s.gun[k]) s.gun[k] *= 1 + .12 * n; } },
  { id: 'coat', name: 'Coating', gain: n => `Radar sees you ${8 * n}% later`, fit(s, n) { s.rcs *= 1 - .08 * n; } },
];
const has = (id, q) => !q.only || q.only(AIRCRAFT[id]);
export const partsOf = id => PARTS.filter(q => has(id, q));
/** The jet with everything that is fitted to it. */
export function tuned(id) { const s = { ...AIRCRAFT[id] }, p = Career.jet(id).parts; for (const q of partsOf(id)) if (p[q.id]) q.fit(s, p[q.id]); return s; }
/** Price of the next step in this jet's experience, or 0 when it is finished. */
export const nextCost = (id, part) => COST[Career.jet(id).parts[part] || 0] || 0;
/** Steps this jet can afford right now, for the little number next to the page. */
export const ready = id => Career.hasJet(id) ? partsOf(id).filter(q => { const c = nextCost(id, q.id); return c && c <= Career.jet(id).xp; }).length : 0;
export function fit(id, part) { const j = Career.jet(id), c = nextCost(id, part); if (!c || j.xp < c) return false; j.xp -= c; j.parts[part] = (j.parts[part] || 0) + 1; Career.save(); return true; }
