import * as THREE from 'three';
import { G, clamp, damp, rand, say, FWD, UP, RIGHT } from '../core/state.js';
import { AIRCRAFT, WEAPONS, WORLD } from '../config.js';
import { aircraftModel } from './aircraftModels.js';
import { Vapor } from './vapor.js';
import { surfaceAt } from '../world/terrain.js';
import { hitsBuilding } from '../world/city.js';

const Q = new THREE.Quaternion(), V = new THREE.Vector3(), L = new THREE.Vector3(), A = new THREE.Vector3(), D = new THREE.Vector3(), X = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 0);
const GRAV = 9.81;

/** Six-degree-of-freedom rigid body with an auto-trimmed, g-limited control system and each jet's signature manoeuvre. */
export class Aircraft {
  constructor(id, team, isPlayer = false, loadout = 0) {
    this.kind = 'air'; this.id = id; const s = this.spec = AIRCRAFT[id]; this.team = team; this.isPlayer = isPlayer; this.label = s.short; this.radius = 15;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.omega = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, -1); this.up = new THREE.Vector3(0, 1, 0); this.right = new THREE.Vector3(1, 0, 0);
    this.ctl = { pitch: 0, roll: 0, yaw: 0, boost: false, brake: false, speed: s.cruise };
    this.cd0 = s.ab / (s.vmax / 250) ** 2; this.mil = this.cd0 * (s.vmil / 250) ** 2; // dry thrust exactly balances drag at vmil
    this.model = aircraftModel(id, team, isPlayer); this.root = this.model.root; G.scene.add(this.root); this.vapor = new Vapor(this);
    const lo = s.loadouts[loadout] || s.loadouts[0]; this.rcs = lo.rcs || s.rcs; this.weapons = lo.slots.map(w => ({ id: w, n: 0, t: 0, gap: 0, idle: 0, side: 0 }));
    this.gun = { ammo: 0, jam: false, acc: 0, idle: 0 }; this.cmReload = 0; this.alive = false; this.abilityCd = 0; this.special = null; this.maxHp = s.hp;
  }
  show(v) { this.root.visible = v; this.root.userData.on = v; }
  spawn(pos, dir) {
    this.pos.copy(pos); this.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(Z, dir, UP)); this.vel.copy(dir).normalize().multiplyScalar(this.spec.cruise); this.omega.set(0, 0, 0);
    this.hp = this.maxHp; this.alive = true; this.dying = 0; this.heat = .3; this.g = 1; this.aoa = 0; this.speed = this.spec.cruise; this.shield = this.isPlayer ? 5 : 0; this.age = 0; this.hitBy = null; this.stall = false; this.credited = false;
    this.show(true); this.ctl.boost = this.ctl.brake = false; this.ctl.pitch = this.ctl.roll = this.ctl.yaw = 0; this.gun.ammo = this.spec.gun.cap; this.gun.jam = false; this.cmReload = 0; this.abilityCd = 0; this.special = null; this.cueT = 0; this.wasHit = 0; this.vapor.stop();
    for (const w of this.weapons) { w.n = WEAPONS[w.id].cap; w.t = w.gap = w.idle = 0; } this.axes(); this.sync();
  }
  axes() { this.fwd.copy(FWD).applyQuaternion(this.quat); this.up.copy(UP).applyQuaternion(this.quat); this.right.copy(RIGHT).applyQuaternion(this.quat); }
  sync() { this.root.position.copy(this.pos); this.root.quaternion.copy(this.quat); }

  /** Signature manoeuvre or system. Returns a reason string if it cannot run now, or null on success. */
  useAbility() {
    const a = this.spec.ability, sp = this.speed; if (!this.alive || this.dying) return ''; if (this.abilityCd > 0) return `${a.name} RECHARGING`;
    if (a.id === 'cobra') { if (sp > 390) return 'TOO FAST FOR COBRA'; if (sp < 95) return 'TOO SLOW FOR COBRA'; this.special = { id: 'cobra', t: 3.2, phase: 0, pt: 0 }; }
    else if (a.id === 'snap') { if (sp < 90) return 'TOO SLOW'; this.special = { id: 'snap', t: 1.35 }; }
    else if (a.id === 'das') this.cueT = 8; else if (a.id === 'curtain') G.weapons.curtain(this);
    this.abilityCd = a.cd; return null;
  }
  physics(dt) {
    const s = this.spec, c = this.ctl, v = this.vel, sp = Math.max(v.length(), 1), qd = (sp / 250) ** 2, sx = this.special, cobra = sx?.id === 'cobra', snap = sx?.id === 'snap', dying = this.dying > 0;
    L.copy(v).applyQuaternion(Q.copy(this.quat).invert());                      // airflow in body axes
    const aoa = cobra ? Math.atan2(-L.y, -L.z) : Math.atan2(-L.y, Math.max(-L.z, .001)), beta = Math.atan2(L.x, Math.max(-L.z, .001));
    // --- torque: controls lose bite at low speed unless the jet vectors its thrust
    const bite = clamp(sp / (s.cruise * .75), s.tvc * .75, 1), aMax = snap ? .7 : .32 + s.tvc * .1, lim = clamp(1 - (Math.abs(aoa) - aMax) / .18, 0, 1);
    let wx = (dying ? -.18 : clamp(c.pitch, -.65, 1) * s.pitch * (snap ? 1.95 : 1) * (c.pitch * aoa > 0 ? lim : 1)) * bite, wz = -(dying ? this.spin : c.roll * s.roll) * bite, wy = -c.yaw * s.yaw * bite, resp = snap ? 9 : 5.5;
    if (cobra) { // nose past the vertical while the flight path hardly changes, then back down onto the target
      sx.pt += dt; resp = 9; wz *= .25; wy *= .4; if (sx.phase === 0) { wx = 3.1; if (aoa > 1.42 || sx.pt > 1.1) { sx.phase = 1; sx.pt = 0; } } else if (sx.phase === 1) { wx = .15; if (sx.pt > .28) { sx.phase = 2; sx.pt = 0; } } else { wx = -clamp(aoa * 2.1, .1, 2.5); if (aoa < .16 || sx.pt > 2) { sx.t = 0; this.omega.x *= .25; } }
    }
    this.omega.x += (wx - this.omega.x) * damp(resp, dt); this.omega.z += (wz - this.omega.z) * damp(7, dt); this.omega.y += (wy - this.omega.y) * damp(resp, dt);
    const w = this.omega.length(); if (w > 1e-5) this.quat.multiply(Q.setFromAxisAngle(X.copy(this.omega).divideScalar(w), w * dt)).normalize();
    this.axes();
    // --- forces (as accelerations)
    D.copy(v).divideScalar(sp); const slope = qd * s.clA, trim = dying ? 0 : clamp(GRAV * this.up.y / Math.max(slope, 1), -.1, .2);
    let cl = (cobra ? Math.sin(2 * aoa) * .16 : aoa) + trim; const aa = Math.abs(cl); if (aa > .5) cl *= Math.max(.3, 1 - (aa - .5) * 1.4);
    const gm = s.gmax * GRAV * (snap ? 1.45 : 1), lift = clamp(slope * cl, -gm * .45, gm); this.stall = !sx && (aa > .55 || sp < s.cruise * .42);
    A.crossVectors(this.right, D).normalize().multiplyScalar(lift);
    A.addScaledVector(this.right, -clamp(beta * slope * .45, -40, 40));
    const ref = s.gmax * GRAV, thin = clamp(1.25 - this.pos.y / 11000, .3, 1);
    // A Cobra turns the whole planform into an airbrake; the snap-turn keeps most of its energy.
    const drag = this.cd0 * qd + lift * lift * 11 * s.bleed * (snap ? .4 : 1) / (ref * ref) + (c.brake ? 16 * qd + 5 : 0) + (cobra ? 66 * qd * Math.sin(aoa) ** 2 : 0);
    A.addScaledVector(D, -drag);
    const ab = c.boost && !cobra, thrust = dying ? 2 : ab ? s.ab : c.brake ? 0 : clamp(this.cd0 * qd + (c.speed - sp) * .5, 0, this.mil * (1 + .7 * clamp((c.speed - sp) / 110, 0, 1))); this.power = thrust / s.ab;
    A.addScaledVector(this.fwd, thrust * thin); A.y -= GRAV;
    v.addScaledVector(A, dt); this.pos.addScaledVector(v, dt);
    this.speed = sp; this.aoa = aoa; const felt = cobra ? 4 + 5 * Math.sin(Math.min(Math.abs(aoa), 1.57)) * Math.min(qd, 1) : lift / GRAV; this.g += (clamp(felt, -9, 16) - this.g) * damp(6, dt);
    this.heat += ((s.noAB ? .3 + this.power * .3 : ab || snap ? 1 : c.brake ? .08 : .14 + this.power * .42) - this.heat) * damp(4, dt);
    if (sx && (sx.t -= dt) <= 0) this.special = null;
  }
  update(dt) {
    if (!this.alive) return;
    const n = dt > .022 ? 2 : 1; for (let i = 0; i < n; i++) this.physics(dt / n);
    for (const k of ['shield', 'cmReload', 'wasHit', 'abilityCd', 'cueT']) this[k] = Math.max(0, (this[k] || 0) - dt); this.age += dt;
    if (this.isPlayer) {
      if ((this.calm = (this.calm || 0) + dt) > 7) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * .025 * dt); // slow field repair
      const buffet = clamp((Math.abs(this.aoa) - .24) * 1.4, 0, .5) * clamp(this.speed / 200, 0, 1) + clamp((this.g - 8) * .03, 0, .12); if (buffet > .02) G.shake = Math.max(G.shake, buffet); // airframe buffet at high alpha
    }
    const ground = surfaceAt(this.pos.x, this.pos.z);
    if (this.pos.y < ground + 4) return this.crash(ground); if (hitsBuilding(this.pos, 3)) return this.crash(this.pos.y);
    this.sync(); const near = G.camera.position.distanceTo(this.pos); this.model.lod(near); const c = this.ctl, sx = this.special;
    if (near < 2500) this.model.pose(sx ? { ...c, pitch: sx.id === 'cobra' ? (sx.phase < 2 ? 1 : -1) : 1 } : c, this.heat, this.aoa, this.spec.tv);
    this.vapor.update(dt, near); this.smoke(near, dt);
    if (this.dying > 0) { this.dying -= dt; if (this.dying <= 0) this.destroy(); }
  }
  smoke(near, dt) {
    const f = this.hp / this.maxHp, bad = f < .5 || this.dying > 0; if (bad && near < 7000) { V.copy(this.pos).addScaledVector(this.fwd, -8); if (!this.dt) this.dt = G.trails.open('damage', V); else G.trails.move(this.dt, V, clamp(1.15 - f * 1.6, .25, 1)); if ((f < .28 || this.dying > 0) && Math.random() < dt * 45) G.fx.fire(V, X.copy(this.vel).multiplyScalar(.8), .28, 3.2, 1.2, 8, 3.4, 1, .9); }
    else if (this.dt) { G.trails.close(this.dt); this.dt = null; }
  }
  damage(n, src) {
    if (!this.alive || this.shield > 0 || (this.isPlayer && G.mode !== 'play')) return false; if (this.isPlayer) n *= .6; this.hp -= n; this.wasHit = .5; this.calm = 0; if (src) this.hitBy = src;
    if (this.isPlayer) { G.hurt = Math.min(1, (G.hurt || 0) + n / 45); G.shake = Math.max(G.shake, Math.min(1.2, n / 40)); G.audio?.clank(); }
    if (this.hp <= 0 && !this.dying) { this.credit(); if (this.isPlayer || Math.random() < .5) this.destroy(); else { this.dying = rand(2, 5); this.spin = rand(-4, 4); this.special = null; G.fx.explode(this.pos, 14, { vel: this.vel, debris: 5 }); } }
    return true;
  }
  credit() {
    const s = this.hitBy; if (this.credited) return; this.credited = true;
    if (s?.isPlayer) { G.kills++; G.score += 500; say(`SPLASH ONE  ${this.label}  +500`, 'good'); } else if (this.isPlayer) say(`SHOT DOWN BY ${s?.label || 'GROUND FIRE'}`, 'bad');
    if (this.team === 1) G.enemy = Math.max(0, G.enemy - (s?.isPlayer ? 4 : .8));
  }
  crash(y) { this.pos.y = y + 3; if (this.isPlayer && this.hp > 0) say('IMPACT WITH TERRAIN', 'bad'); if (!this.credited && this.wasHit) this.credit(); this.destroy(true); }
  destroy(ground = false) {
    if (!this.alive) return; this.alive = false; this.show(false); this.vapor.stop(); if (this.dt) { G.trails.close(this.dt); this.dt = null; } this.respawn = rand(9, 18); this.credited = false; this.hp = 0;
    G.fx.explode(this.pos, ground ? 38 : 30, { vel: ground ? null : this.vel, ground, debris: 22, ring: ground }); if (this.isPlayer) G.onPlayerDown?.();
  }
  dispose() { this.vapor.stop(); if (this.dt) G.trails.close(this.dt); G.scene.remove(this.root); }
}
/** Autopilot shared by the player's mouse-aim, the touch stick and the AI: rolls and pulls towards a world direction. */
export function steer(p, dir, gain = 1) {
  L.copy(dir).applyQuaternion(Q.copy(p.quat).invert()); const off = Math.acos(clamp(-L.z, -1, 1)), c = p.ctl;
  const bank = Math.atan2(p.right.y, p.up.y), turn = Math.atan2(L.x, L.y + .1 + (L.y > 0 ? .06 : 0)), agg = clamp((off - .02) / .16, 0, 1);
  const level = Math.abs(p.fwd.y) > .94 ? 0 : bank; const err = level * (1 - agg) + turn * agg;
  c.roll = clamp(err * 1.7 * gain + p.omega.z * .16, -1, 1);
  const el = L.z < 0 ? Math.atan2(L.y, -L.z) : 1.5; const align = agg > .6 ? clamp(Math.cos(turn) * 1.2, .06, 1) : 1;
  c.pitch = clamp((el * 3.6 * align - p.omega.x * .35) * gain, -.65, 1); c.yaw = clamp(Math.atan2(L.x, Math.max(-L.z, .2)) * 2.2, -1, 1) * (1 - agg * .6);
  return off;
}
export const outOfBounds = p => Math.hypot(p.x, p.z) > WORLD.radius || p.y > WORLD.ceiling;
/** How far away `p` can lock `t` with weapon `w`. Stealth shrinks radar range; infrared seekers and the Su-57's IRST do not care. */
export function lockRange(p, w, t) {
  if (w.kind === 'ground' || w.seeker === 'ir' || !t?.spec) return w.range; const r = w.range * Math.min(1.25, (p.spec.radar || 1)) * Math.min(1, t.rcs); return Math.min(w.range * 1.2, Math.max(r, Math.min(p.spec.irst || 0, w.range)));
}
