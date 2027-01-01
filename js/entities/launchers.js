import * as THREE from 'three';
import { G, clamp, rand, say, damp, enemiesOf } from '../core/state.js';
import { unitModel } from '../world/bases.js';
import { ordnance } from './aircraftModels.js';
import { lightCone } from './effects.js';
import { surfaceAt, heightAt, lineOfSight } from '../world/terrain.js';
import { roofAt, hitsBuilding, collapse, wreck, buildings } from '../world/city.js';
import { W as WD } from '../world/data.js';
import { signature } from './sensors.js';

const V = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), F = new THREE.Vector3(0, 0, -1);
const HP = { sam: 130, sam2: 190, tel: 170, cruise: 150, radar: 240 }, NAME = { sam: 'SAM SITE', sam2: 'LONG RANGE SAM', tel: 'MISSILE LAUNCHER', cruise: 'CRUISE BATTERY', radar: 'EARLY WARNING RADAR' };

/** A random point inside a site, carried with the site it belongs to. */
export function aimAt(s, spread = .4) { const a = rand(6.283), r = Math.sqrt(Math.random()) * s.r * spread, p = new THREE.Vector3(s.x + Math.cos(a) * r, s.h, s.z + Math.sin(a) * r); p.site = s; return p; }
function strategicHit(m, size) {
  G.fx.explode(m.pos, size, { ground: true, debris: 20, ring: true }); G.fx.column(m.pos, 14, 70); collapse(m.pos, size * 1.3, size > 60 ? 5 : 3);
  for (const e of enemiesOf(m.team, undefined, [])) { const k = e.pos.distanceTo(m.pos); if (k < size * 2 && e !== m) e.damage(120 * (1 - k / (size * 2)), m.owner); }
  G.mission?.struck(m);
}
class Strategic {
  constructor(type, owner, aim) { this.kind = 'msl'; this.strategic = true; this.type = type; this.owner = owner; this.team = owner.team; this.aim = aim; this.alive = true; this.t = 0; this.vel = new THREE.Vector3(); this.e = 0; this.w = {}; this.mesh = ordnance(type); G.scene.add(this.mesh); }
  damage(n, src) { if (!this.alive) return false; this.hp -= n; if (this.hp > 0) return true; G.fx.explode(this.pos, this.type === 'ballistic' ? 34 : 22, { vel: this.vel, debris: 12 }); G.mission?.killed(this, src); this.end(); return true; }
  end() { this.alive = false; G.scene.remove(this.mesh); G.trails.close(this.re); if (this.cone) G.scene.remove(this.cone); G.trails.close(this.trail); }
  puff(step, life, s0, s1, a) { this.e += this.vel.length() * G.dt; let k = 0; const sp = Math.max(this.vel.length(), 1); D.copy(this.vel).divideScalar(sp); while (this.e > step && k++ < 8) { this.e -= step; G.fx.smoke(V.copy(this.pos).addScaledVector(D, -this.e), W.set(rand(-3, 3), rand(-2, 2), rand(-3, 3)), rand(.8, 1.2) * life, s0, s1, .66, .63, .6, a); } this.e = Math.min(this.e, step); }
}
/** Flies nap-of-the-earth: looks ahead, climbs early over ridges and slides between towers. */
class Cruise extends Strategic {
  constructor(owner, aim) { super('cruise', owner, aim); this.label = 'CRUISE MSL'; this.hp = 40; this.maxHp = 40; this.radius = 7; this.pos = owner.pos.clone(); this.pos.y += 14; this.cruise = (owner.speed || 240) * 1.35; this.speed = 120; this.head = Math.atan2(aim.x - this.pos.x, aim.z - this.pos.z); this.vel.set(Math.sin(this.head) * 120, 70, Math.cos(this.head) * 120); this.dodge = 0; }
  update(dt) {
    this.t += dt; const dx = this.aim.x - this.pos.x, dz = this.aim.z - this.pos.z, d = Math.hypot(dx, dz), sp = this.speed = Math.min(this.cruise, 120 + this.t * 60); let want = Math.atan2(dx, dz), climb = 0;
    if (d > 700) { // probe three headings for the lowest path
      let best = 1e9, pick = 0; if ((this.look = (this.look || 0) - dt) > 0) want += this.dodge; else { this.look = .4; for (const o of this.t > 30 ? [0, -.35, .35, -.7, .7] : [0]) { let top = 0; for (let k = 1; k <= 4; k++) { const x = this.pos.x + Math.sin(want + o) * k * 420, z = this.pos.z + Math.cos(want + o) * k * 420; top = Math.max(top, surfaceAt(x, z)); } const cost = top + Math.abs(o) * 90 + Math.abs(o - this.dodge) * 60; if (cost < best) { best = cost; pick = o; } } this.dodge = pick; want += pick; }
    }
    let da = want - this.head; da = Math.atan2(Math.sin(da), Math.cos(da)); this.head += clamp(da, -.5 * dt, .5 * dt);
    let top = 0; for (let k = 0; k <= 5; k++) { const x = this.pos.x + Math.sin(this.head) * k * 175, z = this.pos.z + Math.cos(this.head) * k * 130; top = Math.max(top, surfaceAt(x, z), d < 700 ? 0 : roofAt(x, z, 14)); }
    const alt = d < 520 ? this.aim.y + d * .12 : top + 42; climb = clamp((alt - this.pos.y) * 1.6, -90, 150); const vy = this.vel.y + (climb - this.vel.y) * damp(3, dt);
    this.vel.set(Math.sin(this.head) * sp, vy, Math.cos(this.head) * sp); this.pos.addScaledVector(this.vel, dt); this.mesh.position.copy(this.pos); this.mesh.quaternion.setFromUnitVectors(F, D.copy(this.vel).normalize());
    this.trail ??= G.trails.open('cruise', this.pos); G.trails.move(this.trail, this.pos, this.t < 5 ? 1 : .7); if (this.t < 3 && !this.quiet) this.puff(9, 5, 2, 15, .6); if (G.camera.position.distanceTo(this.pos) < 6000) G.fx.fire(V.copy(this.pos).addScaledVector(D, -5), W.copy(this.vel).multiplyScalar(.95), .07, 1.5, .7, 12, 6, 2.2, .8);
    if (d < 30 || this.pos.y < heightAt(this.pos.x, this.pos.z) + 2 || this.pos.y < 1 || hitsBuilding(this.pos)) { strategicHit(this, 52); this.end(); } else if (this.t > 420) this.end();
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
    if (this.t < 3.6) { const g = this.c[0]; for (let i = 0; i < 5; i++) { const a = rand(6.283), s = rand(18, 75); G.fx.smoke(V.set(g.x, g.y - 20, g.z), W.set(Math.cos(a) * s, rand(1, 9), Math.sin(a) * s), rand(8, 14), 12, rand(42, 74), .68, .67, .66, .85, .9); } if (this.t < 1.6) G.fx.flash(g, 9e5, .3); }
    if (!burn && this.trail?.on) G.trails.close(this.trail); if (k > .8) { this.re ??= G.trails.open('missile', this.pos); G.trails.move(this.re, this.pos, .7); }
  }
}
/** Vehicles and radars. SAMs share one network: a working radar lets every launcher reach further, and hills hide you from all of them. */
export class Unit {
  constructor(type, team, x, z, face = 0) {
    this.kind = 'ground'; this.type = type; this.team = team; this.label = NAME[type]; this.pos = new THREE.Vector3(x, heightAt(x, z), z); this.vel = null; this.radius = type === 'radar' ? 24 : 17; this.maxHp = this.hp = HP[type]; this.w = type; this.alive = true; this.lock = 0; this.raise = 0;
    const m = unitModel(type); this.root = m.root; this.turret = m.turret; this.root.position.copy(this.pos); this.root.rotation.y = face; this.face = face; G.scene.add(this.root); this.pos.y += type === 'radar' ? 24 : 6;
    if (type === 'radar') this.root.traverse(o => { o.frustumCulled = true; }); this.scanR = { radar: 55000, sam: 16000, sam2: 30000 }[type] || 0; this.cool = { sam: rand(3, 9), sam2: rand(5, 12), tel: rand(55, 100), cruise: rand(20, 45), radar: 0 }[type];
  }
  dispose() { this.alive = false; G.scene.remove(this.root); }
  damage(n, src) {
    if (!this.alive) return false; this.hp -= n; if (this.hp > 0) return true; this.alive = false; G.scene.remove(this.root); const big = this.type === 'tel' || this.type === 'cruise'; G.fx.explode(this.pos, big ? 48 : 34, { ground: true, debris: 24, ring: true }); G.fx.column(this.pos, big ? 13 : 9, 90, big ? 5 : 3);
    G.mission?.killed(this, src); return true;
  }
  /** Lift off to another prepared position, if the crew has one. */
  relocate(x, z) { this.pos.set(x, heightAt(x, z), z); this.root.position.copy(this.pos); this.pos.y += 6; this.raise = 0; }
  update(dt) {
    if (!this.alive) return; this.cool -= dt; this.root.visible = this.pos.distanceToSquared(G.camera.position) < 8.1e7; // beyond nine kilometres it is smaller than two dots
    if (this.type === 'radar') { this.turret.rotation.y += dt * 1.1; return; }
    if (this.type === 'sam' || this.type === 'sam2') return this.sam(dt);
    const near = this.cool < 22; this.raise += ((near ? 1 : 0) - this.raise) * damp(near ? .35 : .6, dt); if (this.type === 'tel') this.turret.rotation.x = 1.5 * (this.raise - 1); else this.turret.rotation.x = .12 + .45 * this.raise;
    if (near && !this.told) { this.told = true; G.mission?.erecting?.(this); }
    if (this.cool <= 0) {
      const city = WD.sites.filter(s => s.type === 'city'), aim = aimAt(city[Math.random() * city.length | 0]), m = this.type === 'tel' ? new Ballistic(this, aim) : new Cruise(this, aim); G.missiles.push(m); this.cool = rand(70, 110); this.told = false; G.audio?.launch(this.pos, { type: 'ballistic' }); for (let i = 0; i < 20; i++) G.fx.smoke(V.copy(this.pos), W.set(rand(-26, 26), rand(0, 10), rand(-26, 26)), rand(6, 12), 5, 28, .62, .52, .4, .7); G.mission?.launched?.(this, m);
    }
  }
  sam(dt) {
    const net = G.ground.some(g => g.type === 'radar' && g.team === this.team && g.alive), far = this.type === 'sam2', range = (far ? 17000 : 9500) * (net ? 1 : .6);
    if (!this.target?.alive || (this.scan = (this.scan || 0) - dt) < 0) { this.scan = 1; let b = 1e9; this.target = null; for (const a of G.aircraft) if (a.alive && !a.dying && a.team !== this.team) { const d = a.pos.distanceTo(this.pos); if (d < range * Math.min(1.1, signature(a, this.pos) * 1.3) && d < b && lineOfSight(this.pos, a.pos, 0)) { b = d; this.target = a; } } }
    const t = this.target; if (!t) { this.lock = Math.max(0, this.lock - dt); return; } D.copy(t.pos).sub(this.pos); const yaw = Math.atan2(-D.x, -D.z) - this.face; let dy = yaw - this.turret.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.turret.rotation.order = 'YXZ'; this.turret.rotation.y += dy * damp(3, dt); this.turret.rotation.x = clamp(Math.atan2(D.y, Math.hypot(D.x, D.z)), .15, 1.2);
    if (t.jamT > 0) this.lock = 0; this.lock = Math.min(1, this.lock + dt / (far ? 5 : 3.6) * Math.min(1, .35 + signature(t, this.pos) * .7)); const salvo = G.mission?.salvo || 1; if (this.cool <= 0 && this.lock >= 1 && G.missiles.filter(m => m.target === t && m.w.sam).length < salvo && !(t.isPlayer && t.age < 6)) { this.cool = rand(8, 14) * (far ? 1.5 : 1); G.weapons.sam(this, t); }
  }
}
const TOUGH = { factory: 460, powerplant: 400, warehouse: 260, depot: 210, bunker: 480, 'command bunker': 560, 'fuel farm': 280 }, BLAST = { factory: 72, powerplant: 62, warehouse: 60, depot: 66, bunker: 58, 'command bunker': 60, 'fuel farm': 84 };
/** A building or a tank farm marked for destruction. Bullets barely scratch it; what is stored inside cooks off after the hit. */
export class Strike {
  constructor(t, team = 1) { this.kind = 'ground'; this.type = 'building'; this.hard = true; this.team = team; this.t = t; this.what = t.kind; this.label = t.kind.toUpperCase(); const s = this.site = WD.sites.find(q => q.id === t.site); this.pos = new THREE.Vector3(t.x, s.h + t.h * .5, t.z); this.vel = null; this.radius = Math.max(t.w, t.d) * .42; this.maxHp = this.hp = TOUGH[t.kind] || 300; this.alive = true; this.b = t.b >= 0 ? buildings()[t.b] : null; if (this.b) this.b.target = true; }
  update() {}
  dispose() { this.alive = false; if (this.b) this.b.target = false; }
  damage(n, src) {
    if (!this.alive) return false; this.hp -= n; if (n > 60) G.fx.column(V.set(this.pos.x + rand(-.3, .3) * this.t.w, this.pos.y, this.pos.z + rand(-.3, .3) * this.t.d).clone(), 6, 30); if (this.hp > 0) return true; this.alive = false; const z = BLAST[this.what] || 55, p = V.copy(this.pos).clone();
    G.fx.explode(p, z, { ground: true, debris: 40, ring: true }); G.fx.column(p, z * .32, 150, this.what === 'fuel farm' ? 14 : this.what === 'powerplant' ? 5 : 11); if (this.b) wreck(this.b); if (this.what === 'fuel farm') collapse(p, 150, 8); else collapse(p, z * 1.2, 2); G.mission?.killed(this, src); return true;
  }
}
export const cruiseMissile = (from, aim, speed = 240) => { const m = new Cruise({ team: 1, label: 'CRUISE MISSILE', pos: from, speed }, aim); m.quiet = true; m.t = 3; m.speed = speed; G.missiles.push(m); return m; };
export function addUnit(...a) { const u = new Unit(...a); G.ground.push(u); return u; }
export function addStrike(t) { const u = new Strike(t); G.ground.push(u); return u; }
export function clearGround() { for (const g of G.ground) g.dispose(); G.ground.length = 0; }
