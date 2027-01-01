import * as THREE from 'three';
import { G, clamp, rand, enemiesOf } from '../core/state.js';
import { WEAPONS, WORLD } from '../config.js';
import { AIRCRAFT } from '../aircraft/index.js';
import { Aircraft, steer, lockRange } from './aircraft.js';
import { flareOdds } from './weapons.js';
import { knows, sense } from './sensors.js';
import { surfaceAt, lineOfSight } from '../world/terrain.js';
import { roofAt } from '../world/city.js';
import { MAP, reach } from '../world/maps.js';
import { paintBy } from '../game/paints.js';

const V = new THREE.Vector3(), D = new THREE.Vector3(), W = new THREE.Vector3(), T = [];
/** One pilot. Skill (0-1) decides how well he times flares, cools his engine, notches radar missiles, manages speed and aims. */
class Pilot {
  constructor(p, o) { this.p = p; p.pilot = this; this.skill = clamp(o.skill ?? .6, .15, 1); this.home = o.home || new THREE.Vector3(); this.range = o.range || 6000; this.reach = o.reach || 24000; this.slot = o.slot; this.of = o.lead || null; this.way = new THREE.Vector3(); this.tgt = null; this.think = rand(.5); this.lock = 0; this.fireT = rand(3, 9); this.evade = 0; this.burst = 0; this.flareT = 0; this.pickWay(); }
  pickWay() { const a = rand(6.283), r = rand(.2, 1) * this.range, x = this.home.x + Math.cos(a) * r, z = this.home.z + Math.sin(a) * r; this.way.set(x, surfaceAt(x, z) + rand(1300, 3200), z); this.wayT = rand(20, 40); }
  /** A drone's leader: whoever launched it, or the jet you fly now. */
  get boss() { const l = this.of; return l ? l.isPlayer ? G.player : l.alive ? l : null : null; }
  choose() {
    const p = this.p, b = this.boss; let best = 1e9; if (b?.alive) { this.home.copy(b.pos); const t = b.isPlayer ? G.pl?.target : b.pilot?.tgt; this.near(b); if (t?.alive && t.kind !== 'ground' && t.team !== p.team && knows(p.team, t) && t.pos.distanceTo(p.pos) < 20000) { this.tgt = t; return; } } this.tgt = null; this.inbound = null;
    for (const e of enemiesOf(p.team, 'air', T)) {
      let c = e.pos.distanceTo(p.pos); if (c > this.reach || !knows(p.team, e) || (b?.alive && e.pos.distanceTo(b.pos) > 9000)) continue; if (e.strategic) { if (p.team === 1 || e.type === 'ballistic') continue; c = c * .8 + 800; }
      if (e.fwd) { const n = G.aircraft.filter(a => a.alive && a !== p && a.pilot?.tgt === e).length; c += n * (e.isPlayer ? 3800 - (G.mission?.salvo || 1) * 700 : 2600); if (e.isPlayer && e.age < 6) c += 9000; else if (e.isPlayer && p.rival) c *= .3; /* he came for you */ } if (e.dying) c += 9000; D.copy(e.pos).sub(p.pos).normalize(); c *= 1.35 - D.dot(p.fwd) * .35; if (c < best) { best = c; this.tgt = e; }
    }
    this.near(p);
  }
  /** The missile that will be here first. */
  near(p) {
    p = this.p; let near = 1e9; this.inbound = null; for (const m of G.missiles) if (m.alive && m.target === p && !m.decoy && !m.strategic) { const d = m.pos.distanceTo(p.pos); if (d < 9000 && d < near) { near = d; this.inbound = m; } }
  }
  /** Beam it, cool the engine, wait for the right moment, then flare. Poor pilots panic early with the burner lit. */
  defend(m, dt, c, dir) {
    const p = this.p, s = this.skill; V.copy(m.pos).sub(p.pos).normalize(); dir.crossVectors(V, W.set(0, 1, 0)).normalize(); if (dir.dot(p.fwd) < 0) dir.negate(); const o = flareOdds(p, m), ir = m.w.cls === 'ir';
    if (ir) { dir.y = o.tti < 2.6 ? .55 * Math.sin(this.skill * 40) : -.15; if (o.tti < 3) dir.addScaledVector(V, .35); c.boost = s < .5 || o.tti > 4.5; if (!c.boost) c.speed = p.spec.cruise * .6; } else { dir.y = p.pos.y > surfaceAt(p.pos.x, p.pos.z) + 900 ? -.35 : .02; c.boost = o.tti > 3; }
    dir.normalize(); this.flareT -= dt; const now = o.odds > .18 + s * .32 || (s < .55 && o.tti < 6) || o.tti < .7; if (this.flareT < 0 && now && o.tti < 7) { G.weapons.flare(p); this.flareT = lerpT(1.1, .4, s) + rand(.35); }
  }
  update(dt) {
    const p = this.p, c = p.ctl; if (p.dying) return; this.think -= dt; if (this.think < 0) { this.think = .35; this.choose(); } this.fireT -= dt; this.evade -= dt; const dir = D; let gain = .82 + this.skill * .3; c.brake = false; const alt = p.pos.y - surfaceAt(p.pos.x, p.pos.z); c.speed = p.spec.cruise * 1.1; const m = this.inbound;
    if (p.spec.tvc > .5 && p.dodgeCd <= 0 && p.ias > 120 && alt > 450 && (this.dgT = (this.dgT || 0) - dt) < 0) { // the good ones stand on the brakes in mid-air, like you can
      this.dgT = .25; const near = m?.alive && m.target === p ? m.pos.distanceTo(p.pos) / Math.max(120, m.vel.length() - p.speed * .3) : 99; if (near < 1.3 && Math.random() < this.skill * .30) p.dodge();
      else if (this.skill > .35 && Math.random() < .10 * this.skill && enemiesOf(p.team, 'air', T).some(e => e.fwd && e.pos.distanceTo(p.pos) < 650 && V.copy(p.pos).sub(e.pos).normalize().dot(e.fwd) > .96)) p.dodge();
    }
    if (this.over > 0) { this.over -= dt; this.lock = 0; dir.copy(p.fwd); dir.y += .02; dir.normalize(); c.boost = true; } // he stopped in front of us and we shot past
    else if (m?.alive && m.target === p) this.defend(m, dt, c, dir);
    else if (this.tgt?.alive) {
      const t = this.tgt, d = t.pos.distanceTo(p.pos); V.copy(t.pos).sub(p.pos).divideScalar(d); const nose = p.fwd.dot(V), lead = clamp(d / (d < 1300 ? p.spec.gun?.speed || 1100 : 900), 0, 4); dir.copy(t.pos).addScaledVector(t.vel, lead).sub(p.pos).normalize();
      if (this.crank > 0) { this.crank -= dt; W.crossVectors(V, W.set(0, 1, 0)).multiplyScalar(this.side); dir.multiplyScalar(.62).addScaledVector(W, .7).normalize(); } // turn away from the return shot while the missile flies
      else if (d < 230 && nose > .2 || this.evade > 0) { if (this.evade <= 0) { this.evade = rand(1.2, 2.2); this.br = new THREE.Vector3(rand(-1, 1), rand(-.1, .6), rand(-1, 1)).normalize(); } dir.copy(p.fwd).addScaledVector(this.br, .9).normalize(); } // break off before a collision
      else if (p.ias < (this.dive ? 185 : 140) && !p.spec.noAB && alt > 700) { this.dive = true; dir.copy(p.fwd); dir.y = -.35; dir.normalize(); } // out of energy: unload and dive for speed
      if (p.ias > 190) this.dive = false; c.boost = d > 2500 || p.ias < p.spec.cruise * .95; c.brake = d < 450 && nose > .85 && p.speed > t.vel.length() * 1.3;
      const air = p.weapons.map((w, i) => [WEAPONS[w.id], i]).filter(([w]) => w.kind === 'air'), pick = air.find(([w, i]) => (w.cls === 'ir') === (d < 5200) && G.weapons.ready(p, i)) || air.find(([w, i]) => w.cls === 'ir' ? d < 6000 && G.weapons.ready(p, i) : G.weapons.ready(p, i));
      if (pick) {
        const [w, i] = pick, reach = Math.min(lockRange(p, w, t), 21000) * (.62 + this.skill * .2); this.silent = p.spec.irst > 0 && d < p.spec.irst; // infrared search gives the victim no radar warning
        if (Math.acos(clamp(nose, -1, 1)) < Math.min(w.cone * .7, .6) && d < reach && d > 420) {
          if (t.jamT > 0 && w.cls === 'radar') this.lock = 0; this.lock = Math.min(1, this.lock + dt / (3.2 - this.skill * 1.6) * (p.spec.track || 1)); if (this.lock >= 1 && this.fireT < 0) {
            const chasing = G.missiles.filter(q => q.target === t && !q.decoy && !q.strategic).length, cap = t.isPlayer ? G.mission?.salvo || 1 : 2;
            if (chasing < cap && !(t.isPlayer && t.shield > 0) && lineOfSight(p.pos, t.pos)) { G.weapons.fire(p, i, t); this.fireT = rand(7, 15) - this.skill * 4.5 + Math.max(0, 3 - (G.mission?.tier || 3)) * 3; this.lock = 0; if (w.cls === 'radar' && this.skill > .45) { this.crank = 5; this.side = Math.random() < .5 ? -1 : 1; } }
          }
        } else this.lock = Math.max(0, this.lock - dt);
      }
      if (p.abilityCd <= 0 && (this.abT = (this.abT || 0) - dt) < 0) { this.abT = .5; const id = p.spec.ability.id; if (id === 'snap' && d < 1800 && nose < .6 && Math.random() < .4 * this.skill) p.useAbility(); else if (id === 'aesa' && d > 6000) p.useAbility(); else if (id === 'ambush' && d > 3500 && d < 15000 && this.lock > .4) p.useAbility(); else if (id === 'surge' && p.pos.y < t.pos.y - 1200 && alt > 600) p.useAbility(); }
      if (d < 450 + this.skill * 600 && p.fwd.dot(dir) > .9935 && p.spec.gun && !p.gun.jam) this.burst = .3; if ((this.burst -= dt) > 0) { W.copy(p.fwd); const e = .031 * (1.2 - this.skill); W.x += rand(-1, 1) * e; W.y += rand(-1, 1) * e; G.weapons.gun(p, dt, W); }
    } else if (this.boss?.alive && !this.boss.rwy) { // in formation: a little ahead and to the side, so a radar on the ground sees the drone before it sees you
      const b = this.boss, s = this.slot || 1; this.lock = 0; W.copy(b.pos).addScaledVector(b.right, s * 42).addScaledVector(b.up, 7).addScaledVector(b.fwd, 74).addScaledVector(b.vel, .9); const gap = V.copy(b.pos).addScaledVector(b.right, s * 42).addScaledVector(b.fwd, 74).sub(p.pos).dot(b.fwd), d = W.distanceTo(p.pos); dir.copy(W).sub(p.pos).normalize().lerp(b.fwd, clamp(1 - d / 900, 0, .82)).normalize(); c.speed = b.ias + clamp(gap * .22, -60, 170); c.boost = gap > 320 || b.ias > p.spec.vmil * .97; c.brake = gap < -140;
    } else { this.lock = 0; this.wayT -= dt; if (this.wayT < 0 || p.pos.distanceTo(this.way) < 900) this.pickWay(); dir.copy(this.way).sub(p.pos).normalize(); c.boost = false; }
    if (reach(p.pos) > WORLD.limit) dir.set(MAP.x - p.pos.x, 0, MAP.z - p.pos.z).normalize(); if (p.pos.y > 9000) dir.y = Math.min(dir.y, -.15);
    let need = -1e9; const far = clamp(.85 / (p.bend || .85), 1, 3); for (const k of [1, 2.4, 4.4, 7]) { W.copy(p.pos).addScaledVector(p.vel, k * far); need = Math.max(need, Math.max(surfaceAt(W.x, W.z), roofAt(W.x, W.z, 40)) + 150 + k * 14 - W.y); } // the ground always gets the last word
    if (need > 0) { const k = clamp(need / 260, .15, 1); W.copy(p.fwd); W.y = 0; W.normalize(); dir.lerp(W, k * .6); dir.y = Math.max(dir.y, .25 + k * .9); dir.normalize(); gain = 1.3; c.brake = false; if (k > .6) c.boost = true; }
    steer(p, dir, gain); if (c.pitch > .9 && this.skill < .85) c.pitch = .9;
  }
}
const lerpT = (a, b, t) => a + (b - a) * t;
/** o: skill, home (Vector3), range (patrol radius), reach (how far it looks for a fight), ace */
export function spawnJet(id, team, pos, dir, o = {}) {
  const p = new Aircraft(id, team, false, o.basic ? AIRCRAFT[id].slots.map(s => s.opts[0]) : null, o.rival ? paintBy(o.rival) : null); new Pilot(p, o); p.ace = !!o.ace; p.rival = o.rival || null; if (p.ace) { p.label = o.name || 'ACE'; p.maxHp *= 1.35; } if (o.hp) p.maxHp *= o.hp; const g = surfaceAt(pos.x, pos.z) + 500; if (pos.y < g) pos.y = g; p.spawn(pos, dir); G.aircraft.push(p); return p;
}
/** SPEC on the sixth-generation jets: stealth drones drop from the bay and fly with you. A second press replaces the ones you lost. */
G.drones = (p, n) => {
  const mine = G.aircraft.filter(a => a.alive && !a.dying && a.pilot?.of && (a.pilot.of === p || (p.isPlayer && a.pilot.of.isPlayer))), free = [1, -1].slice(0, n).filter(s => !mine.some(a => a.pilot.slot === s)); if (!free.length) return n > 1 ? 'DRONES ARE STILL WITH YOU' : 'DRONE IS STILL WITH YOU';
  for (const s of free) { const q = p.pos.clone().addScaledVector(p.right, s * 15).addScaledVector(p.up, -11).addScaledVector(p.fwd, 6), d = spawnJet('ucav', p.team, q, p.fwd.clone(), { lead: p, slot: s, skill: .82, home: p.pos.clone(), range: 3000, reach: 16000 }); d.pos.copy(q); d.vel.copy(p.vel).addScaledVector(p.right, s * 16).addScaledVector(p.up, -8); d.speed = p.speed; d.shield = 2; d.label = 'DRONE'; d.pilot.fireT = 2.5; }
  p.bayT = 2.4; return null;
};
export function clearJets() { for (const a of G.aircraft) if (!a.isPlayer) a.dispose(); for (let i = G.aircraft.length - 1; i >= 0; i--) if (!G.aircraft[i].isPlayer) G.aircraft.splice(i, 1); }
export function updateAI(dt) { sense(); const A = G.aircraft; for (let i = A.length - 1; i >= 0; i--) { const p = A[i]; if (p.isPlayer) continue; if (!p.alive) { p.dispose(); A.splice(i, 1); continue; } p.pilot.update(dt); p.update(dt); G.weapons.cool(p, dt); G.weapons.reload(p, dt); } }

