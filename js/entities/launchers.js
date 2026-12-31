import * as THREE from 'three';
import { G, clamp, rand, say, damp, enemiesOf } from '../core/state.js';
import { SITES } from '../config.js';
import { unitModel } from '../world/bases.js';
import { ordnance } from './aircraftModels.js';
import { lightCone } from './effects.js';
import { surfaceAt, heightAt } from '../world/terrain.js';
import { roofAt, hitsBuilding, collapse } from '../world/city.js';

const V = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3(0, 0, -1), Z = new THREE.Vector3(), T = [];
const HP = { sam: 130, tel: 170, cruise: 150, radar: 240 }, NAME = { sam: 'SAM SITE', tel: 'BALLISTIC TEL', cruise: 'CRUISE BATTERY', radar: 'EARLY WARNING RADAR' }, PTS = { sam: 300, tel: 700, cruise: 500, radar: 400 };

/** Strategic targets for one side: enemy cities, neutral city, enemy base. Offsets keep repeat strikes spread out. */
function strikePoint(team) {
  const o = SITES.filter(s => (s.type === 'city' || s.type === 'base') && s.team !== team && !(s.team === -1 && Math.random() < .65)), s = o[Math.random() * o.length | 0], a = rand(6.283), r = Math.sqrt(Math.random()) * s.r * .55;
  const p = new THREE.Vector3(s.x + Math.cos(a) * r, s.h, s.z + Math.sin(a) * r); p.site = s; return p;
}
function strategicHit(m, size) {
  const s = m.aim.site; G.fx.explode(m.pos, size, { ground: true, debris: 20, ring: true });
  const n = collapse(m.pos, size * 1.5, size > 60 ? 4 : 2); const d = m.pos.distanceTo(m.aim);
  for (const e of enemiesOf(m.team, undefined, [])) { const k = e.pos.distanceTo(m.pos); if (k < size * 2 && e !== m) e.damage(120 * (1 - k / (size * 2)), m.owner); }
  if (d < 900) { if (s.team === 0) { G.city = Math.max(0, G.city - (size > 60 ? 7 : 4)); say(`${s.name} HIT${n ? `, ${n} TOWER${n > 1 ? 'S' : ''} DOWN` : ''}`, 'bad'); } else if (s.team === 1) { G.enemy = Math.max(0, G.enemy - (size > 60 ? 1.5 : .8)); say(`STRIKE ON ${s.name}`, 'good'); } }
}
class Strategic {
  constructor(type, owner, aim) { this.kind = 'msl'; this.strategic = true; this.type = type; this.owner = owner; this.team = owner.team; this.aim = aim; this.alive = true; this.t = 0; this.vel = new THREE.Vector3(); this.e = 0; this.w = {}; this.mesh = ordnance(type); G.scene.add(this.mesh); }
  damage(n, src) {
    if (!this.alive) return false; this.hp -= n; if (this.hp > 0) return true; G.fx.explode(this.pos, this.type === 'ballistic' ? 34 : 24, { vel: this.vel, debris: 10 });
    if (src?.isPlayer) { const p = this.type === 'ballistic' ? 800 : 400; G.score += p; say(`${this.label} INTERCEPTED  +${p}`, 'good'); } this.end(); return true;
  }
  end() { this.alive = false; G.scene.remove(this.mesh); G.trails.close(this.re); if (this.cone) G.scene.remove(this.cone); G.trails.close(this.trail); }
  puff(step, life, s0, s1, a) { this.e += this.vel.length() * G.dt; let k = 0; const sp = Math.max(this.vel.length(), 1); D.copy(this.vel).divideScalar(sp); while (this.e > step && k++ < 8) { this.e -= step; G.fx.smoke(V.copy(this.pos).addScaledVector(D, -this.e), W.set(rand(-3, 3), rand(-2, 2), rand(-3, 3)), rand(.8, 1.2) * life, s0, s1, .66, .63, .6, a); } this.e = Math.min(this.e, step); }
}
/** Flies nap-of-the-earth: looks ahead, climbs early over ridges and slides between towers. */
class Cruise extends Strategic {
  constructor(owner, aim) { super('cruise', owner, aim); this.label = 'CRUISE MSL'; this.hp = 45; this.radius = 12; this.pos = owner.pos.clone(); this.pos.y += 14; this.head = Math.atan2(aim.x - this.pos.x, aim.z - this.pos.z); this.vel.set(Math.sin(this.head) * 120, 70, Math.cos(this.head) * 120); this.dodge = 0; }
  update(dt) {
    this.t += dt; const dx = this.aim.x - this.pos.x, dz = this.aim.z - this.pos.z, d = Math.hypot(dx, dz), sp = Math.min(235, 120 + this.t * 40); let want = Math.atan2(dx, dz), climb = 0;
    if (d > 700) { // probe three headings for the lowest path
      let best = 1e9, pick = 0; for (const o of [0, -.5, .5, -1, 1]) { let top = 0; for (let k = 1; k <= 4; k++) { const x = this.pos.x + Math.sin(want + o) * k * 260, z = this.pos.z + Math.cos(want + o) * k * 260; top = Math.max(top, surfaceAt(x, z), roofAt(x, z, 22)); } const cost = top + Math.abs(o) * 120 + Math.abs(o - this.dodge) * 60; if (cost < best) { best = cost; pick = o; } } this.dodge = pick; want += pick;
    }
    let da = want - this.head; da = Math.atan2(Math.sin(da), Math.cos(da)); this.head += clamp(da, -.85 * dt, .85 * dt);
    let top = 0; for (let k = 0; k <= 5; k++) { const x = this.pos.x + Math.sin(this.head) * k * 130, z = this.pos.z + Math.cos(this.head) * k * 130; top = Math.max(top, surfaceAt(x, z), d < 700 ? 0 : roofAt(x, z, 14)); }
    const alt = d < 520 ? this.aim.y + d * .12 : top + 48; climb = clamp((alt - this.pos.y) * 1.6, -90, 150); const vy = this.vel.y + (climb - this.vel.y) * damp(3, dt);
    this.vel.set(Math.sin(this.head) * sp, vy, Math.cos(this.head) * sp); this.pos.addScaledVector(this.vel, dt); this.mesh.position.copy(this.pos); this.mesh.quaternion.setFromUnitVectors(F, D.copy(this.vel).normalize());
    this.trail ??= G.trails.open('cruise', this.pos); G.trails.move(this.trail, this.pos, this.t < 5 ? 1 : .7); if (this.t < 3) this.puff(9, 5, 2, 15, .6); G.fx.fire(this.pos, V.copy(this.vel).multiplyScalar(.8), .1, 3, 1.2, 8, 4, 1.5, .8);
    if (d < 30 || this.pos.y < heightAt(this.pos.x, this.pos.z) + 2 || this.pos.y < 1 || hitsBuilding(this.pos)) { strategicHit(this, 48); this.end(); } else if (this.t > 150) this.end();
  }
}
/** Vertical launch, pitch-over and a high arc, following one cubic so the radar can draw the full trajectory. */
class Ballistic extends Strategic {
  constructor(owner, aim) {
    super('ballistic', owner, aim); this.re = null; this.label = 'BALLISTIC MSL'; this.hp = 60; this.radius = 18; this.pos = owner.pos.clone(); this.pos.y += 24; const p = this.pos; aim.y = surfaceAt(aim.x, aim.z) + 4;
    this.c = [p.clone(), new THREE.Vector3(p.x, p.y + 6200, p.z), new THREE.Vector3(aim.x * .9 + p.x * .1, 6400, aim.z * .9 + p.z * .1), aim.clone()]; this.dur = 27 + p.distanceTo(aim) / 1400; this.u = 0;
    this.cone = lightCone(150, 3, 26, [2.4, 1.3, .55], { power: .9 }); this.cone.rotation.x = Math.PI; G.scene.add(this.cone);
  }
  at(u, o) { const [a, b, c, d] = this.c, i = 1 - u; return o.set(0, 0, 0).addScaledVector(a, i * i * i).addScaledVector(b, 3 * i * i * u).addScaledVector(c, 3 * i * u * u).addScaledVector(d, u * u * u); }
  update(dt) {
    this.t += dt; const k = this.t / this.dur; this.u = k < .25 ? k * k * 2 : .125 + (k - .25) * (1 + (k - .25) * .2222); // eases off the pad
    if (this.u >= 1) { this.pos.copy(this.aim); strategicHit(this, 85); G.trails.close(this.re); return this.end(); }
    this.vel.copy(this.pos); this.at(this.u, this.pos); this.vel.subVectors(this.pos, this.vel).divideScalar(Math.max(dt, 1e-4)); const sp = this.vel.length();
    if (sp > .5) { D.copy(this.vel).divideScalar(sp); this.mesh.quaternion.setFromUnitVectors(F, D); this.cone.quaternion.setFromUnitVectors(W.set(0, 1, 0), D.negate()); } /* D now points out of the nozzle */ this.mesh.position.copy(this.pos); this.cone.position.copy(this.pos);
    const burn = k < .42; this.cone.visible = burn; if (burn) { const early = this.t < 6; this.trail ??= G.trails.open('boost', this.pos); V.copy(this.pos).addScaledVector(D, 14); G.trails.move(this.trail, V, 1); this.puff(early ? 12 : 34, early ? 14 : 8, early ? 11 : 7, early ? 46 : 26, early ? .8 : .5); for (let i = 0; i < 2; i++) G.fx.fire(this.pos, V.set(rand(-6, 6), -60, rand(-6, 6)), .3, 9, 3, 12, 6.5, 2.6, 1); }
    if (this.t < 3.6) { const g = this.c[0]; for (let i = 0; i < 5; i++) { const a = rand(6.283), s = rand(18, 75); G.fx.smoke(V.set(g.x, g.y - 20, g.z), W.set(Math.cos(a) * s, rand(1, 9), Math.sin(a) * s), rand(8, 14), 12, rand(42, 74), .62, .57, .52, .85, .9); } if (this.t < 1.6) G.fx.flash(g, 9e5, .3); }
    if (!burn && this.trail?.on) G.trails.close(this.trail); if (k > .8) { this.re ??= G.trails.open('missile', this.pos); G.trails.move(this.re, this.pos, .7); }
  }
}
class Unit {
  constructor(type, team, x, z, face = 0) {
    this.kind = 'ground'; this.type = type; this.team = team; this.label = NAME[type]; this.pos = new THREE.Vector3(x, heightAt(x, z), z); this.vel = null; this.radius = type === 'radar' ? 26 : 19; this.maxHp = HP[type];
    const m = unitModel(type); this.root = m.root; this.turret = m.turret; this.root.position.copy(this.pos); this.root.rotation.y = face; this.face = face; G.scene.add(this.root); this.pos.y += type === 'radar' ? 24 : 6;
    if (type === 'radar') { this.beam = lightCone(900, 3, 130, [.25, 1, .62], { power: .16, sweep: true }); this.beam.position.set(0, 29, 0); this.beam.rotation.x = -1.4; this.root.add(this.beam); this.beam.scale.setScalar(.7); }
    this.revive();
  }
  revive() { this.alive = true; this.hp = this.maxHp; this.root.visible = true; this.cool = { sam: rand(6, 14), tel: rand(12, 60), cruise: rand(8, 40), radar: 0 }[this.type]; this.raise = 0; this.dead = 0; }
  damage(n, src) {
    if (!this.alive) return false; this.hp -= n; if (this.hp > 0) return true; this.alive = false; this.dead = rand(75, 110); this.root.visible = false; G.fx.explode(this.pos, this.type === 'tel' ? 52 : 36, { ground: true, debris: 24, ring: true });
    if (this.team === 1) G.enemy = Math.max(0, G.enemy - (src?.isPlayer ? 5.5 : 2)); if (src?.isPlayer) { G.kills++; G.score += PTS[this.type]; say(`${this.label} DESTROYED  +${PTS[this.type]}`, 'good'); } return true;
  }
  update(dt) {
    if (!this.alive) { this.dead -= dt; if (Math.random() < dt * 5) G.fx.smoke(V.copy(this.pos), W.set(rand(-2, 4), rand(9, 16), rand(-2, 2)), 9, 6, 36, .09, .085, .08, .7, .25); if (this.dead <= 0) this.revive(); return; }
    this.cool -= dt;
    if (this.type === 'radar') { this.turret.rotation.y += dt * 1.1; this.beam.rotation.set(-1.4, 0, 0); this.beam.quaternion.setFromEuler(new THREE.Euler(-1.42, this.turret.rotation.y, 0, 'YXZ')); return; }
    if (this.type === 'sam') return this.sam(dt);
    const near = this.cool < 6; this.raise += ((near ? 1 : 0) - this.raise) * damp(near ? 1 : .6, dt); if (this.type === 'tel') this.turret.rotation.x = 1.5 * (this.raise - 1); else this.turret.rotation.x = .12 + .45 * this.raise;
    if (this.cool <= 0) {
      const aim = strikePoint(this.team), m = this.type === 'tel' ? new Ballistic(this, aim) : new Cruise(this, aim); G.missiles.push(m); this.cool = this.type === 'tel' ? rand(48, 85) : rand(30, 55); G.audio?.launch(this.pos, 'ballistic'); for (let i = 0; i < 16; i++) G.fx.smoke(V.copy(this.pos), W.set(rand(-26, 26), rand(0, 10), rand(-26, 26)), rand(5, 9), 6, 28, .6, .56, .5, .75);
      if (this.team === 1) say(this.type === 'tel' ? `BALLISTIC LAUNCH, TARGET ${aim.site.name}` : 'CRUISE MISSILE LAUNCH DETECTED', 'warn');
    }
  }
  sam(dt) {
    const net = G.ground.some(g => g.type === 'radar' && g.team === this.team && g.alive), range = net ? 5200 : 3300; // killing the radar shortens every SAM's reach
    if (!this.target || !this.target.alive || (this.scan = (this.scan || 0) - dt) < 0) { this.scan = 1; let b = 1e9; this.target = null; for (const a of G.aircraft) if (a.alive && !a.dying && a.team !== this.team) { const d = a.pos.distanceTo(this.pos), low = a.pos.y - surfaceAt(a.pos.x, a.pos.z) < 130; if (d < range * Math.min(1.15, a.rcs) && d < b && !(low && d > 1800)) { b = d; this.target = a; } } }
    const t = this.target; if (!t) { this.lock = 0; return; } D.copy(t.pos).sub(this.pos); const yaw = Math.atan2(-D.x, -D.z) - this.face; let dy = yaw - this.turret.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.turret.rotation.order = 'YXZ'; this.turret.rotation.y += dy * damp(3, dt); this.turret.rotation.x = clamp(Math.atan2(D.y, Math.hypot(D.x, D.z)), .15, 1.2);
    this.lock = Math.min(1, (this.lock || 0) + dt / 2.4 * Math.min(1, .4 + t.rcs * .6)); if (this.cool <= 0 && this.lock >= 1 && G.missiles.filter(m => m.target === t).length < (t.isPlayer ? 2 : 3) && !(t.isPlayer && t.age < 9)) { this.cool = rand(9, 15); G.weapons.sam(this, t); }
  }
}
export function buildLaunchers() {
  const add = (...a) => G.ground.push(new Unit(...a));
  for (const s of SITES) {
    if (s.type === 'base') { const f = s.team ? 1 : -1; add('radar', s.team, s.x - 300, s.z - 620); add('sam', s.team, s.x - 900, s.z - 420, 1); add('sam', s.team, s.x + 950, s.z - 380, 2); add('tel', s.team, s.x + 250, s.z - 760, f); add('cruise', s.team, s.x + 480, s.z - 700, f * 1.57); if (s.team) add('sam', 1, s.x + 100, s.z + 980, 3); }
    if (s.type === 'pad') { add(s.team ? 'tel' : 'cruise', s.team, s.x - 40, s.z - 30, 1.57 * (s.team ? 1 : -1)); if (s.team) add('cruise', 1, s.x + 55, s.z - 20, 1.57); add('sam', s.team, s.x + 10, s.z + 75, 2); }
    if (s.type === 'city' && s.team === 1) add('radar', 1, s.x - s.r - 40, s.z + 60);
  }
}
export function resetLaunchers() { for (const g of G.ground) g.revive(); }
