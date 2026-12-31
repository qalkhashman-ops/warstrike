import * as THREE from 'three';
import { G, clamp, rand, enemiesOf } from '../core/state.js';
import { WEAPONS } from '../config.js';
import { ordnance } from './aircraftModels.js';
import { surfaceAt, heightAt } from '../world/terrain.js';
import { hitsBuilding, roofAt } from '../world/city.js';

const V = new THREE.Vector3(), D = new THREE.Vector3(), W = new THREE.Vector3(), Z = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), S = new THREE.Vector3(), F = new THREE.Vector3(0, 0, -1), T = [], O = new THREE.Vector3();
/** Closest distance from point p to segment a-b. */
export function segDist(a, b, p) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = dx * dx + dy * dy + dz * dz, t = l ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / l, 0, 1) : 0; return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y, a.z + dz * t - p.z); }
function turnTo(v, want, max) { // rotate velocity towards a unit vector by at most `max` radians
  const sp = v.length(); D.copy(v).divideScalar(sp); const a = D.angleTo(want); if (a < 1e-4) return; O.copy(D); const k = Math.min(1, max / a); v.copy(O).lerp(want, k).normalize().multiplyScalar(sp);
}
const TRAIL = { missile: 'missile', rocket: 'rocket', cruise: 'cruise' };
class Missile {
  constructor(w, owner, target, pos, dir, vel) {
    this.kind = 'msl'; this.w = w; this.owner = owner; this.team = owner.team; this.target = target; this.alive = true; this.t = 0; this.radius = 4; this.label = w.name; this.decoy = null; this.lostT = 0; this.e = 0;
    this.pos = pos.clone(); this.prev = pos.clone(); this.vel = vel.clone(); this.mesh = ordnance(w.type); this.mesh.scale.multiplyScalar(w.heavy ? 1.35 : 1); G.scene.add(this.mesh); this.sp = Math.max(vel.length(), 60); this.last = target ? target.pos.clone() : pos.clone();
    this.drop = w.type === 'missile' || w.type === 'cruise' ? (owner.kind === 'air' ? .32 : 0) : w.type === 'rocket' ? 0 : .5; this.burn = w.type === 'missile' ? w.life * .55 : w.life; this.powered = w.type !== 'bomb' && w.type !== 'glide';
  }
  update(dt) {
    const w = this.w; this.t += dt; if (this.t > w.life) return this.end(); const free = this.t < this.drop;
    if (free) this.vel.y -= 13 * dt; // falls clear of the bay before the motor lights
    else {
      if (this.powered && !this.lit) this.ignite();
      if (w.type === 'bomb') { this.vel.y -= 9.8 * dt; if (this.vel.length() > w.speed) this.vel.setLength(w.speed); } else if (w.type === 'glide') { this.vel.y -= 1.6 * dt; const s = this.vel.length(); this.vel.setLength(s + (w.speed - s) * dt * .5); }
      else { this.sp += ((this.t < this.burn ? w.speed : w.speed * .62) - this.sp) * dt * (w.heavy ? 1.2 : 1.8); this.vel.setLength(this.sp); }
      this.guide(dt); if (this.lit) this.exhaust(dt);
    }
    this.prev.copy(this.pos); this.pos.addScaledVector(this.vel, dt); this.mesh.position.copy(this.pos);
    if (this.vel.lengthSq() > 1) { Q.setFromUnitVectors(F, D.copy(this.vel).normalize()); if (this.t < .05) this.mesh.quaternion.copy(Q); else this.mesh.quaternion.slerp(Q, free ? .06 : .35); }
    // proximity fuse along the whole step, so fast missiles cannot tunnel through a target
    if (this.t > .3) for (const e of enemiesOf(this.team, w.kind, T)) if (segDist(this.prev, this.pos, e.pos) < e.radius + (w.kind === 'air' ? 9 : 0)) return this.detonate(e);
    const g = surfaceAt(this.pos.x, this.pos.z); if (this.pos.y < g + 1) { this.pos.y = g + 2; return this.detonate(null, true); }
    if (hitsBuilding(this.pos)) return this.detonate(null);
  }
  guide(dt) {
    const w = this.w, t = this.target; if (!w.turn) return; let tg = this.decoy ? (this.decoy.t > 0 ? this.decoy.p : null) : t?.alive ? t.pos : null; if (t && !t.alive && t.kind === 'ground') tg = this.last; if (!tg) return;
    if (tg !== this.last) this.last.copy(tg); const d = this.pos.distanceTo(tg), cs = Math.max(this.vel.length(), 100), tgo = clamp(d / cs, 0, 4); W.copy(tg); if (!this.decoy && t.vel) W.addScaledVector(t.vel, tgo);
    if (w.seeker === 'radar' && d > 2600) W.y += Math.min(d * .07, 420); // long shots loft for reach, which also draws the arc
    if ((w.type === 'bomb' || w.type === 'glide') && d > 500) W.y += d * (w.type === 'glide' ? .1 : .14); if (w.type === 'missile' && t?.kind === 'ground' && d > 1200) W.y += 90;
    if (w.skim && d > 900) { let top = 0; for (let k = 0; k <= 4; k++) { const f = k * 190 / cs, x = this.pos.x + this.vel.x * f, z = this.pos.z + this.vel.z * f; top = Math.max(top, surfaceAt(x, z), roofAt(x, z, 16)); } W.y = this.pos.y + clamp((top + w.skim - this.pos.y) * 3, -d * .5, d * .8); }
    W.sub(this.pos).normalize(); const ang = this.vel.angleTo(W); if (ang > (w.seeker === 'ir' ? 1.7 : 1.35) && this.t > 1.2) { this.lostT += dt; if (this.lostT > .3) this.target = this.decoy = null; } else turnTo(this.vel, W, w.turn * dt * clamp((this.t - this.drop) * 2.2, .15, 1) * (this.owner.isPlayer ? 1.12 : 1));
    // The Su-57 fires a laser jammer at heat-seekers in their final approach.
    if (w.seeker === 'ir' && t?.spec?.dircm && !this.decoy && !this.jammed && d < 1300) { this.jammed = true; if (Math.random() < t.spec.dircm) { this.target = null; if (this.owner.isPlayer) G.say?.('MISSILE JAMMED BY DIRCM', 'warn'); } }
  }
  ignite() {
    this.lit = true; this.trail = G.trails.open(this.w.heavy ? 'heavy' : TRAIL[this.w.type], this.pos); G.audio?.launch(this.pos, this.w.type); if (G.camera.position.distanceTo(this.pos) > 2500) return;
    for (let i = 0; i < (this.w.type === 'rocket' ? 1 : 9); i++) G.fx.smoke(this.pos, V.copy(this.vel).multiplyScalar(rand(.35, .9)).add(W.randomDirection().multiplyScalar(6)), rand(.7, 1.5), 1.4, rand(4, 7), .85, .86, .9, .45);
    G.fx.fire(this.pos, V.copy(this.vel).multiplyScalar(.95), .14, 2.4, 5, 12, 7, 3, 1); if (this.w.type !== 'rocket') G.fx.flash(this.pos, 26000, .16);
  }
  exhaust(dt) { // the ribbon carries the shape, a few puffs near the camera break up its outline
    const burning = this.t < this.burn, near = G.camera.position.distanceTo(this.pos); D.copy(this.vel).normalize(); V.copy(this.pos).addScaledVector(D, -3); G.trails.move(this.trail, V, burning ? 1 : .4);
    if (burning && near < 6000) G.fx.fire(V, W.copy(this.vel).multiplyScalar(.9), .07, 2.6, 1.1, 13, 7.5, 3.2, 1);
    if (burning && near < 1100 && this.w.type !== 'cruise') { this.e += dt * 42; while (this.e > 1) { this.e--; G.fx.smoke(O.copy(this.pos).addScaledVector(this.vel, -rand(0, dt)), W.copy(this.vel).multiplyScalar(.05).add(V.randomDirection().multiplyScalar(2.5)), rand(1.2, 2.6), 1.1, rand(4.5, 8), .86, .87, .9, .3); } }
  }
  detonate(direct, ground = false) {
    const w = this.w, r = w.blast; G.fx.explode(this.pos, w.kind === 'air' ? 17 : clamp(r * .5, 15, 72), { ground, debris: r > 70 ? 14 : 4, ring: r > 70 });
    if (direct) hurt(direct, w.dmg, this.owner);
    for (const e of enemiesOf(this.team, w.kind === 'air' ? 'air' : undefined, [])) if (e !== direct) { const d = e.pos.distanceTo(this.pos) - e.radius * .5; if (d < r) hurt(e, w.dmg * .7 * (1 - Math.max(d, 0) / r), this.owner); }
    this.end();
  }
  damage() { return false; }
  end() { this.alive = false; G.scene.remove(this.mesh); G.trails.close(this.trail); }
}
function hurt(e, n, owner) { if (e.damage(n, owner) && owner?.isPlayer) G.hitMark = .25; }

export class Weapons {
  constructor() {
    this.max = 900; this.b = Array.from({ length: this.max }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, d: 0, o: null, s: 1 })); this.i = 0;
    const g = new THREE.BoxGeometry(.14, .14, 15), m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(g, m, this.max); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.renderOrder = 8; this.cB = new THREE.Color(6, 3, .9); this.cR = new THREE.Color(1.6, 4.6, 1.7);
    for (let i = 0; i < this.max; i++) { this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); this.mesh.setColorAt(i, this.cB); } G.scene.add(this.mesh);
  }
  bullet(pos, vel, dmg, owner, size) { const i = this.i = (this.i + 1) % this.max, b = this.b[i]; b.on = true; b.p.copy(pos); b.v.copy(vel); b.t = 2.1; b.d = dmg; b.o = owner; b.s = size; this.mesh.setColorAt(i, owner.team ? this.cR : this.cB); this.mesh.instanceColor.needsUpdate = true; }
  /** Fires the cannon this frame. Rounds converge slightly towards `aim` if given. The drum empties, then the barrels cool and it refills. */
  gun(p, dt, aim) {
    const s = p.spec.gun, g = p.gun; g.firing = false; if (g.jam || !p.alive || p.dying) return false; g.firing = true; g.idle = 0; const rps = s.rpm / 60; g.ammo -= rps * dt; if (g.ammo <= 0) { g.ammo = 0; g.jam = true; }
    g.acc += rps / s.per * dt; const m = V.copy(p.model.gun).applyQuaternion(p.quat).add(p.pos).clone(), dir = aim || p.fwd;
    while (g.acc >= 1) { g.acc--; D.copy(dir); D.x += rand(-1, 1) * s.spread; D.y += rand(-1, 1) * s.spread; D.z += rand(-1, 1) * s.spread; W.copy(D).normalize().multiplyScalar(s.speed).add(p.vel); this.bullet(O.copy(m).addScaledVector(W, g.acc * s.per / rps), W, s.dmg, p, s.size); }
    if (G.camera.position.distanceToSquared(m) < 4e6) {
      G.fx.fire(m, V.copy(p.vel), .05, 1.2 * s.size, 2.3 * s.size, 11, 6.5, 2.4, 1);
      if (p.id === 'a10') { G.fx.fire(m, V.copy(p.vel).addScaledVector(p.fwd, 60), .06, 2.4, 6.5, 9, 4.6, 1.5, .8); if (Math.random() < dt * 55) G.fx.smoke(m, V.copy(p.vel).multiplyScalar(.7).addScaledVector(p.up, rand(-3, 6)), rand(.6, 1.2), 1.2, rand(5, 9), .62, .6, .58, .34); if (p.isPlayer) G.fx.flash(m, 700, .08); }
    }
    if (p.isPlayer) { G.shake = Math.max(G.shake, s.shake); if (p.id === 'a10') p.vel.addScaledVector(p.fwd, -2.2 * dt); } return true;
  }
  cool(p, dt) { const g = p.gun, s = p.spec.gun; if (!g.firing) { g.idle += dt; if (g.jam || g.idle > .9) g.ammo = Math.min(s.cap, g.ammo + s.cap / s.cool * dt); if (g.jam && g.ammo >= s.cap) g.jam = false; } g.firing = false; }
  /** Empty magazines run the reload timer; a half-used one tops itself up after a quiet spell. */
  reload(p, dt) { for (const w of p.weapons) { const d = WEAPONS[w.id]; w.gap = Math.max(0, w.gap - dt); w.idle += dt; if (w.n <= 0 || (w.n < d.cap && w.idle > d.reload * .8)) { w.t += dt; if (w.t >= d.reload * (w.n > 0 ? .5 : 1)) { w.t = 0; w.n = d.cap; } } else w.t = 0; } }
  ready(p, slot) { const w = p.weapons[slot]; return p.alive && !p.dying && w.n > 0 && w.gap <= 0; }
  fire(p, slot, target) {
    if (!this.ready(p, slot)) return null; const w = p.weapons[slot], d = WEAPONS[w.id]; w.n--; w.gap = d.gap; w.idle = 0; w.t = 0;
    w.side = w.side ? 0 : 1; const wide = d.type === 'rocket' ? 8.6 : p.id === 'a10' ? 5 + (w.n % 3) * 2.2 : d.seeker === 'ir' ? 4 : 1.6, pos = V.set((w.side ? 1 : -1) * wide, -2.4, -1).applyQuaternion(p.quat).add(p.pos), vel = S.copy(p.vel);
    if (d.type === 'rocket') vel.addScaledVector(W.copy(p.fwd).addScaledVector(p.right, rand(-.008, .008)).addScaledVector(p.up, rand(-.006, .01)), 300); else vel.addScaledVector(p.up, -7);
    const m = new Missile(d, p, target, pos, p.fwd, vel); G.missiles.push(m); if (p.isPlayer && d.type !== 'rocket') G.shake = Math.max(G.shake, .16); return m;
  }
  sam(site, target) { const p = V.copy(site.pos); p.y += 9; const dir = W.copy(target.pos).sub(p).normalize(); dir.y = Math.max(dir.y, .5); dir.normalize(); const m = new Missile(WEAPONS.sam, site, target, p, dir, S.copy(dir).multiplyScalar(180)); G.missiles.push(m); for (let i = 0; i < 9; i++) G.fx.smoke(p, V.set(rand(-14, 14), rand(0, 6), rand(-14, 14)), rand(2, 4), 3, 14, .55, .52, .48, .6); return m; }
  flare(p) {
    if (p.cmReload > 0 || !p.alive) return false; const dense = p.spec.cmDense || 1; p.cmReload = p.isPlayer ? 2.6 : 7; G.fx.countermeasures(p, dense); G.audio?.flare(p.pos); this.seduce(p, dense > 1 ? .9 : p.isPlayer ? .78 : .55, dense > 1 ? .7 : .5); return true;
  }
  /** Heat-seekers chase flares, radar missiles chase chaff. */
  seduce(p, ir, chaff) { const f = G.fx.flares; for (const m of G.missiles) if (m.alive && m.target === p && !m.decoy && !m.strategic && m.pos.distanceTo(p.pos) < 3200 && Math.random() < (m.w.seeker === 'ir' ? ir : chaff)) m.decoy = f[f.length - 1 - (Math.random() * 6 | 0)]; }
  /** A-10 special: a wall of flares and chaff that breaks every lock on it. */
  curtain(p) { G.fx.countermeasures(p, 7); G.audio?.flare(p.pos); this.seduce(p, 1, 1); for (const a of G.aircraft) if (a.pilot?.tgt === p) { a.pilot.lock = 0; a.pilot.fireT = Math.max(a.pilot.fireT, 5); } for (const g of G.ground) if (g.target === p) { g.lock = 0; g.cool = Math.max(g.cool, 5); } }
  update(dt) {
    const a = G.missiles; for (let i = a.length - 1; i >= 0; i--) { if (a[i].alive) a[i].update(dt); if (!a[i].alive) a.splice(i, 1); }
    const E = [enemiesOf(0, undefined, []), enemiesOf(1, undefined, [])]; let dirty = false;
    for (let i = 0; i < this.max; i++) {
      const b = this.b[i]; if (!b.on) continue; dirty = true; b.t -= dt; V.copy(b.p); b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); let dead = b.t <= 0;
      if (!dead) for (const e of E[b.o.team ? 1 : 0]) { if (!e.alive || Math.abs(e.pos.x - b.p.x) > 80 + e.radius) continue; if (segDist(V, b.p, e.pos) < (e.kind === 'air' ? 11 : e.radius * .8)) { hurt(e, b.d * (e.kind === 'ground' ? b.o.spec?.gun.armor || .8 : 1), b.o); G.fx.sparks(b.p, 3, 40, .9); G.fx.fire(b.p, Z, .12, 2, 4.5, 8, 4, 1.5, 1); dead = true; break; } }
      if (!dead) { const h = surfaceAt(b.p.x, b.p.z); if (b.p.y < h) { b.p.y = h + .5; const wet = heightAt(b.p.x, b.p.z) < 0; if (G.camera.position.distanceToSquared(b.p) < 1.6e7) { G.fx.smoke(b.p, W.set(rand(-3, 3), rand(8, 20) * b.s, rand(-3, 3)), 1.5, 1.5, 7 * b.s, wet ? .7 : .34, wet ? .75 : .29, wet ? .8 : .23, .6); if (!wet) G.fx.fire(b.p, Z, .1, 1.5, 3.5 * b.s, 7, 3.6, 1.2, 1); } dead = true; } else if (b.p.y < 620 && hitsBuilding(b.p)) { G.fx.sparks(b.p, 2, 30, .8); dead = true; } }
      if (dead) { b.on = false; this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); continue; }
      const k = b.s * clamp(G.camera.position.distanceTo(b.p) / 300, 1, 6); this.mesh.setMatrixAt(i, M.compose(b.p, Q.setFromUnitVectors(F, D.copy(b.v).normalize()), S.set(k, k, 1 + b.s * .3)));
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { for (const m of G.missiles) { G.scene.remove(m.mesh); if (m.cone) G.scene.remove(m.cone); } G.missiles.length = 0; G.trails.clear(); for (let i = 0; i < this.max; i++) { this.b[i].on = false; this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); } this.mesh.instanceMatrix.needsUpdate = true; }
}
