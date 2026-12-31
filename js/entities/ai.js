import * as THREE from 'three';
import { G, clamp, rand, enemiesOf } from '../core/state.js';
import { AI_ROSTER, WEAPONS, WORLD } from '../config.js';
import { Aircraft, steer, lockRange } from './aircraft.js';
import { surfaceAt } from '../world/terrain.js';
import { roofAt } from '../world/city.js';

const V = new THREE.Vector3(), D = new THREE.Vector3(), W = new THREE.Vector3(), T = [];
/** One pilot: patrol, engage, defend. Ground avoidance always gets the last word. */
class Pilot {
  constructor(p) { this.p = p; p.pilot = this; this.skill = rand(.45, .95); this.way = new THREE.Vector3(); this.reset(); }
  reset() { this.tgt = null; this.silent = false; this.think = rand(1); this.lock = 0; this.fireT = rand(4, 10); this.evade = 0; this.burst = 0; this.pickWay(); }
  pickWay() { const a = rand(6.283), r = rand(1500, 7500); this.way.set(Math.cos(a) * r, rand(1100, 2900), Math.sin(a) * r); this.wayT = rand(18, 35); }
  choose() {
    const p = this.p; let best = 1e9; this.tgt = null; this.inbound = null;
    for (const e of enemiesOf(p.team, 'air', T)) { let c = e.pos.distanceTo(p.pos); if (c > 11000) continue; if (e.strategic) { if (p.team === 1 || e.type === 'ballistic') continue; c = c * .9 + 1500; } if (e.isPlayer) { const n = G.aircraft.filter(a => a.alive && a !== p && a.pilot?.tgt === e).length; c += n * 3200 + 700; if (e.age < 9) c += 9000; } if (e.dying) c += 9000; D.copy(e.pos).sub(p.pos).normalize(); c *= 1.35 - D.dot(p.fwd) * .35; if (c < best) { best = c; this.tgt = e; } }
    for (const m of G.missiles) if (m.alive && m.target === p && !m.decoy && !m.strategic && m.pos.distanceTo(p.pos) < 2600) this.inbound = m;
  }
  update(dt) {
    const p = this.p, c = p.ctl; if (p.dying) return; this.think -= dt; if (this.think < 0) { this.think = .35; this.choose(); } this.fireT -= dt; this.evade -= dt; let dir = D, gain = .85 + this.skill * .25; c.brake = false;
    const m = this.inbound;
    if (m?.alive && m.target === p) { // beam the missile and pump flares
      if (p.cmReload <= 0 && m.pos.distanceTo(p.pos) < 1500 && Math.random() < dt * (1 + this.skill * 2)) G.weapons.flare(p);
      V.copy(m.pos).sub(p.pos).normalize(); dir.crossVectors(V, W.set(0, 1, 0)).normalize(); if (dir.dot(p.fwd) < 0) dir.negate(); dir.y = .22 * Math.sin(G.time * 1.3 + this.skill * 20); dir.normalize(); c.boost = true;
    } else if (this.tgt?.alive) {
      const t = this.tgt, d = t.pos.distanceTo(p.pos); V.copy(t.pos).sub(p.pos).divideScalar(d); const nose = p.fwd.dot(V), lead = clamp(d / (d < 1300 ? p.spec.gun.speed : 1100), 0, 3); dir.copy(t.pos).addScaledVector(t.vel, lead).sub(p.pos).normalize();
      if (d < 260 && nose > .2 || this.evade > 0) { if (this.evade <= 0) { this.evade = rand(1.2, 2.4); this.br = new THREE.Vector3(rand(-1, 1), rand(-.1, .6), rand(-1, 1)).normalize(); } dir.copy(p.fwd).addScaledVector(this.br, .9).normalize(); } // break off before a collision
      c.boost = d > 2600 || p.speed < p.spec.cruise * .85; c.brake = d < 500 && nose > .8 && p.speed > t.vel.length() * 1.25;
      // Heat-seeker up close, radar missile further out. Only one fighter missile may chase the player at a time.
      const air = p.weapons.map((w, i) => [WEAPONS[w.id], i]).filter(([w]) => w.kind === 'air'), pick = air.find(([w]) => (w.seeker === 'ir') === (d < 2300) && G.weapons.ready(p, air.find(q => q[0] === w)[1])) || air.find(([, i]) => G.weapons.ready(p, i));
      if (pick) {
        const [w, i] = pick, reach = Math.min(lockRange(p, w, t), 7800) * .85; this.silent = p.spec.irst > 0 && d < p.spec.irst; // infrared search gives the victim no radar warning
        if (Math.acos(clamp(nose, -1, 1)) < Math.min(w.cone * .6, .55) && d < reach && d > 450) { this.lock = Math.min(1, this.lock + dt / (3 - this.skill) * (p.spec.track || 1)); if (this.lock >= 1 && this.fireT < 0) { const chasing = G.missiles.filter(q => q.target === t && !q.decoy).length; if (chasing < (t.isPlayer ? 1 : 2) && !(t.isPlayer && t.shield > 0)) { G.weapons.fire(p, i, t); this.fireT = rand(8, 17) - this.skill * 4; this.lock = 0; } } } else this.lock = Math.max(0, this.lock - dt);
      }
      // Signature moves: a Su-57 with a fighter close behind throws a Cobra, an F-22 snaps onto a target it cannot reach.
      if (p.abilityCd <= 0 && (this.abT = (this.abT || 0) - dt) < 0) { this.abT = .5; const id = p.spec.ability.id; if (id === 'cobra' && p.speed < 330 && p.pos.y > 700) { if (enemiesOf(p.team, 'air', T).some(e => !e.strategic && e.pos.distanceTo(p.pos) < 800 && V.copy(p.pos).sub(e.pos).normalize().dot(e.fwd) > .93) && Math.random() < .35) p.useAbility(); } else if (id === 'snap' && d < 1800 && nose < .6 && Math.random() < .3) p.useAbility(); }
      if (d < 1000 && p.fwd.dot(dir) > .992 && !p.gun.jam) this.burst = .35; if ((this.burst -= dt) > 0) { W.copy(p.fwd); W.x += rand(-1, 1) * .012 * (1.3 - this.skill); W.y += rand(-1, 1) * .012 * (1.3 - this.skill); G.weapons.gun(p, dt, W); }
    } else { this.lock = 0; this.wayT -= dt; if (this.wayT < 0 || p.pos.distanceTo(this.way) < 700) this.pickWay(); dir.copy(this.way).sub(p.pos).normalize(); c.boost = false; }
    if (Math.hypot(p.pos.x, p.pos.z) > WORLD.radius * .92) dir.set(-p.pos.x, 900 - p.pos.y * .3, -p.pos.z).normalize(); if (p.pos.y > 5200) dir.y = Math.min(dir.y, -.15);
    let need = -1e9; for (const k of [1, 2.2, 3.8]) { W.copy(p.pos).addScaledVector(p.vel, k); need = Math.max(need, Math.max(surfaceAt(W.x, W.z), roofAt(W.x, W.z, 40)) + 170 - W.y); }
    if (need > 0) { const k = clamp(need / 260, .15, 1); W.copy(p.fwd); W.y = 0; W.normalize(); dir.lerp(W, k * .6); dir.y = Math.max(dir.y, .25 + k * .9); dir.normalize(); gain = 1.3; c.brake = false; }
    c.speed = p.spec.cruise * 1.12; steer(p, dir, gain);
  }
}
export function buildAI() { for (const [team, id] of AI_ROSTER) { const p = new Aircraft(id, team); new Pilot(p); p.callsign = team ? 'BANDIT' : 'ALLY'; G.aircraft.push(p); spawnAI(p, true); } }
export function spawnAI(p, first = false) {
  const s = p.team ? 1 : -1, x = s * (first ? rand(2600, 6500) : rand(8500, 10800)), z = rand(-6500, 6500); V.set(x, Math.max(surfaceAt(x, z) + 600, rand(1300, 2800)), z); p.spawn(V, D.set(-s, 0, rand(-.5, .5)).normalize().clone()); p.pilot.reset();
}
export function updateAI(dt) { for (const p of G.aircraft) { if (p.isPlayer) continue; if (!p.alive) { p.respawn -= dt; if (p.respawn <= 0) spawnAI(p); continue; } p.pilot.update(dt); p.update(dt); G.weapons.cool(p, dt); G.weapons.reload(p, dt); } }
