import * as THREE from 'three';
import { G, clamp, rand, say } from '../core/state.js';
import { AIRCRAFT } from '../aircraft/index.js';
import { Career } from './career.js';
import { surfaceAt } from '../world/terrain.js';
import { spawnJet } from '../entities/ai.js';
/* Six enemy aces who remember you. One of them may turn up in any flight, and he comes for you. Each time you shoot him down he returns in a better jet; the third time he is finished and you get his colours.
 * When he wins, the price on his head goes up. */
export const RIVALS = [
  { id: 'volkov', name: 'Volkov', jets: ['su35', 'su57', 'su57'], rank: 0, skill: .56, text: 'Comes straight at you and wastes his flares.' },
  { id: 'mistral', name: 'Mistral', jets: ['typhoon', 'typhoon', 'f22'], rank: 1, skill: .64, text: 'Never slows down. Make him turn.' },
  { id: 'kestrel', name: 'Kestrel', jets: ['j20', 'j20', 'f35'], rank: 2, skill: .71, text: 'You will see his missile before you see him.' },
  { id: 'sable', name: 'Sable', jets: ['su57', 'f22', 'f22'], rank: 3, skill: .79, text: 'Stops in mid-air when you get behind him.' },
  { id: 'reaper', name: 'Reaper', jets: ['f22', 'j36', 'j36'], rank: 4, skill: .87, text: 'Waits until you are busy with somebody else.' },
  { id: 'wraith', name: 'Wraith', jets: ['j36', 'ngf', 'ngf'], rank: 5, skill: .95, text: 'Nobody has come back to tell how he flies.' },
];
const DONE = 3, V = new THREE.Vector3();
export const rivalBy = id => RIVALS.find(r => r.id === id);
export const score = id => Career.d.rivals[id] ??= { you: 0, him: 0, rest: 0 };
export const beaten = id => score(id).you >= DONE;
export const ride = r => r.jets[Math.min(score(r.id).you, 2)];
/** Credits for shooting him down next time. */
export function bounty(r) { const s = score(r.id); return Math.round(1500 * (1 + .5 * r.rank) * (1 + .4 * s.you) * (1 + .3 * Math.min(s.him, 5)) / 50) * 50; }
const open = () => RIVALS.filter(r => Career.rank >= r.rank && !beaten(r.id) && !(score(r.id).rest > 0));
export const Rivals = {
  plan: null, here: null,
  /** Decides before each flight whether somebody is coming. */
  start(m) {
    this.plan = this.here = null; if (!Career.duty || !AIRCRAFT[G.menu?.id]?.air) return; const l = open(); if (!l.length) return; const fresh = !l.some(r => score(r.id).you + score(r.id).him), sore = l.filter(r => score(r.id).him > score(r.id).you);
    if (Career.d.sorties > 0 && (m.def.id === 'sweep' || fresh || Math.random() < (sore.length ? .7 : .45))) this.plan = { r: (sore.length && Math.random() < .6 ? sore : l)[Math.random() * (sore.length || l.length) | 0] || l[0], t: rand(45, 95), wait: m.def.id === 'sweep' };
  },
  update(dt, m) { const q = this.plan; if (!q || q.wait || m.over !== null || !G.player?.alive || G.player.rwy || (q.t -= dt) > 0) return; this.enter(m, q.r); },
  /** From ahead and to one side, high, a minute's flight away. */
  enter(m, r, at) {
    this.plan = null; const p = G.player, a = Math.atan2(p.fwd.z, p.fwd.x) + rand(.5, .9) * (Math.random() < .5 ? -1 : 1), x = at ? at[0] : p.pos.x + Math.cos(a) * 10500, z = at ? at[1] : p.pos.z + Math.sin(a) * 10500, pos = new THREE.Vector3(x, Math.max(surfaceAt(x, z) + 1400, p.pos.y + 500), z), s = score(r.id);
    const e = spawnJet(ride(r), m.def.id === 'ffa' ? 90 : 1, pos, V.copy(p.pos).sub(pos).setY(0).normalize().clone(), { ace: true, name: r.name.toUpperCase(), rival: r.id, skill: clamp(r.skill + .03 * s.you, 0, 1), home: m.home || p.pos.clone(), range: 7000 }); this.here = e; e.worth = bounty(r);
    say(`${r.name.toUpperCase()} IS HERE, HE WANTS YOU`, 'warn'); G.pop?.rival(r, e.worth, s); G.audio?.rivalIn?.(); return e;
  },
  /** You got him. Returns what it was worth. */
  down(e) { const s = score(e.rival), c = e.worth; s.you++; s.rest = 2; this.here = null; Career.save(); return { r: rivalBy(e.rival), c, s }; },
  /** He got you. */
  lost(e) { const s = score(e.rival); s.him++; s.rest = 0; e.worth = bounty(rivalBy(e.rival)); Career.save(); },
  /** After a flight: who was beaten needs some time to come back. */
  rest() { for (const k in Career.d.rivals) Career.d.rivals[k].rest = Math.max(0, (Career.d.rivals[k].rest || 0) - 1); this.plan = null; },
};
