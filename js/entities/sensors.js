import * as THREE from 'three';
import { G, clamp } from '../core/state.js';
import { lineOfSight } from '../world/terrain.js';
import { clearAir, SKY } from '../world/weather.js';
/* Who can see whom. Nobody, human or AI, can lock, shoot at or display an aircraft that their side has not detected.
 *
 * Radar reach follows the real rule: range grows with the fourth root of radar cross-section. An F-22 returns about a hundred-thousandth of what an F-15 does,
 * so it is picked up at roughly a seventh of the distance. `rcs` in js/aircraft/ is that range factor, seen head-on. */
const D = new THREE.Vector3(), RADAR = 42000, MEMORY = 3.5;
/** Radar range factor of `t` seen from point `from`: shape works best nose-on, open weapon bays and hover doors spoil it. */
export function signature(t, from) {
  if (!t.spec) return t.strategic ? .6 : .35; const s = t.spec, cs = Math.abs(D.copy(from).sub(t.pos).normalize().dot(t.fwd)), stealthy = s.rcs < .5; return s.rcs * (1 + (stealthy ? 1.0 : .2) * (1 - cs)) * (t.bayT > 0 && stealthy && !(t.quietT > 0) ? 2.6 : 1) * (t.quietT > 0 ? (s.ability.id === 'ghost' ? .16 : .38) : 1) * (1 + (t.hover || 0) * 1.5) * (1 + 11 * (t.hyp || 0)) * /* glowing air reflects like a mirror */  (t.wing ? 2 : 1);
}
export function canSee(o, t) {
  const d = o.pos.distanceTo(t.pos), s = o.spec; if (d > 60000) return false; const ang = Math.acos(clamp(D.copy(t.pos).sub(o.pos).divideScalar(d).dot(o.fwd), -1, 1));
  const radar = ang < (s.round ? 3.2 : s.das || o.scanT > 0 ? 1.9 : 1.05) && d < RADAR * s.radar * (o.scanT > 0 ? 1.35 : 1) * signature(t, o.pos);
  const heat = (.45 + (t.heat || 0) * .8) * (t.spec?.dark ? .5 - .25 * SKY.t.night : 1) * (t.quietT > 0 ? .3 : 1) * (1 + (t.hyp || 0) * 3.5) * clearAir(o.pos, t.pos), eyes = d < (s.das || s.irst ? 9500 : 4200) * heat && (s.das || ang < 2); // infrared and eyesight do not care about radar stealth, but fog, rain and cloud blind them
  return (radar || eyes) && lineOfSight(o.pos, t.pos, 5);
}
export const knows = (team, t) => !t.spec || t.team === team || !t.rwy && G.time - (t.known?.[team] ?? -99) < MEMORY;
const mark = (t, team) => { (t.known ??= {})[team] = G.time; if (t.isPlayer && team !== t.team) t.seenT = G.time; };
let next = 0;
/** Every jet and every radar on the ground looks around a few times a second and shares what it finds with its own side. */
export function sense() {
  if (G.time < next && next - G.time < 1) return; next = G.time + .3; const A = G.aircraft;
  for (const o of A) if (o.alive && !o.dying) for (const t of A) if (t.alive && t.team !== o.team && canSee(o, t)) mark(t, o.team);
  for (const u of G.ground) if (u.alive && u.scanR) for (const t of A) if (t.alive && t.team !== u.team && u.pos.distanceTo(t.pos) < u.scanR * signature(t, u.pos) && lineOfSight(u.pos, t.pos)) mark(t, u.team);
}
/** Launching a missile gives away roughly where you are. */
export function reveal(p, to) { if (to?.team !== undefined && !(p.quietT > 0)) mark(p, to.team); }
