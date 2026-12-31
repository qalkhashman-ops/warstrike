import * as THREE from 'three';
import { G, clamp, damp, lerp, rand, say, smooth, FWD, UP, RIGHT } from '../core/state.js';
import { WEAPONS, WORLD, MACH, PACE } from '../config.js';
import { AIRCRAFT } from '../aircraft/index.js';
import { aircraftModel } from './aircraftModels.js';
import { Vapor } from './vapor.js';
import { surfaceAt, heightAt, canopyAt, waterAt } from '../world/terrain.js';
import { clearAir, bumps } from '../world/weather.js';
import { hitsBuilding } from '../world/city.js';
import { signature } from './sensors.js';

const Q = new THREE.Quaternion(), V = new THREE.Vector3(), L = new THREE.Vector3(), A = new THREE.Vector3(), D = new THREE.Vector3(), X = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 0), E = new THREE.Euler();
const GRAV = 9.81;

/** Six-degree-of-freedom rigid body behind a fly-by-wire system. Lift, drag, thrust and gravity are real forces, so speed and height trade like they should. */
export class Aircraft {
  constructor(id, team, isPlayer = false, loadout = null) {
    this.kind = 'air'; this.id = id; const s = this.spec = AIRCRAFT[id]; this.team = team; this.isPlayer = isPlayer; this.label = s.short; this.radius = 12;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.omega = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, -1); this.up = new THREE.Vector3(0, 1, 0); this.right = new THREE.Vector3(1, 0, 0);
    this.ctl = { pitch: 0, roll: 0, yaw: 0, boost: false, brake: false, speed: s.cruise, thr: null };
    // drag is set so full burner balances it at vmax, and dry thrust balances the transonic peak at vmil
    this.cd0 = s.ab / (s.vmax / 250) ** 2; this.mil = s.ab * (s.noAB ? .92 : .6); this.peak = clamp(this.mil / (this.cd0 * (s.vmil / 250) ** 2), 1, 1.95);
    this.model = aircraftModel(id, team, isPlayer); this.root = this.model.root; G.scene.add(this.root); this.vapor = new Vapor(this);
    this.weapons = (loadout || s.slots.map(q => q.opts[q.opts.length - 1])).map(w => ({ id: w, n: 0, t: 0, gap: 0, idle: 0, side: 0 })); this.rcs = s.rcs;
    this.gun = { ammo: 0, jam: false, acc: 0, idle: 0 }; this.alive = false; this.abilityCd = 0; this.special = null; this.maxHp = s.hp; this.sat = 0;
  }
  show(v) { this.root.visible = v; this.root.userData.on = v; }
  spawn(pos, dir, speed = this.spec.cruise) {
    speed *= PACE.speed;
    this.pos.copy(pos); this.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(Z, dir, UP)); this.vel.copy(dir).normalize().multiplyScalar(speed); this.omega.set(0, 0, 0);
    this.hp = this.maxHp; this.alive = true; this.dying = 0; this.heat = .3; this.g = 1; this.aoa = 0; this.speed = speed; this.shield = this.isPlayer ? 3 : 0; this.age = 0; this.hitBy = null; this.stall = false; this.credited = false; this.overT = 0; this.tunnel = 0; this.gStrain = 0; this.wing = 0; this.hovering = false; this.hover = 0; this.landed = false; this.bayT = 0; this.known = {}; this.seenT = -99;
    this.show(true); Object.assign(this.ctl, { boost: false, brake: false, pitch: 0, roll: 0, yaw: 0, thr: null }); this.gun.ammo = this.spec.gun.cap; this.gun.jam = false; this.cmT = 0; this.sat = 0; this.abilityCd = 0; this.special = null; this.cueT = 0; this.scanT = 0; this.wasHit = 0; this.vapor.stop();
    for (const w of this.weapons) { w.n = WEAPONS[w.id].cap; w.t = w.gap = w.idle = 0; } this.axes(); this.sync();
  }
  axes() { this.fwd.copy(FWD).applyQuaternion(this.quat); this.up.copy(UP).applyQuaternion(this.quat); this.right.copy(RIGHT).applyQuaternion(this.quat); }
  sync() { this.root.position.copy(this.pos); this.root.quaternion.copy(this.quat); }
  /** Speed as the wing feels it: the real aircraft's number, before PACE. */
  get ias() { return this.speed / PACE.speed; }
  get mach() { return this.speed / (MACH * (1 - Math.min(this.pos.y, 11000) * 1.2e-5)); }

  /** Signature manoeuvre or system. Returns a reason string if it cannot run now, or null on success. */
  useAbility() {
    const a = this.spec.ability, sp = this.ias; if (!this.alive || this.dying) return ''; if (this.abilityCd > 0) return `${a.name} RECHARGING`;
    if (a.id === 'cobra') { if (sp > 330) return 'TOO FAST FOR COBRA'; if (sp < 90) return 'TOO SLOW FOR COBRA'; this.special = { id: 'cobra', t: 3.2, phase: 0, pt: 0 }; }
    else if (a.id === 'snap') { if (sp < 85) return 'TOO SLOW'; this.special = { id: 'snap', t: 1.35 }; }
    else if (a.id === 'vtol') { if (!this.hovering && sp > 150) return 'SLOW DOWN TO 800 KM/H TO HOVER'; this.hovering = !this.hovering; if (this.hovering) this.hoverHead = Math.atan2(-this.fwd.x, -this.fwd.z); }
    else if (a.id === 'das') this.cueT = 9; else if (a.id === 'aesa') this.scanT = 12; else if (a.id === 'curtain') G.weapons.curtain(this);
    this.abilityCd = a.cd; return null;
  }
  physics(dt) {
    const PS = PACE.speed, PT = PACE.turn * (this.isPlayer ? 1 : .78), s = this.spec, c = this.ctl, v = this.vel, real = Math.max(v.length(), 1), sp = real / PS, rho = Math.exp(-Math.max(this.pos.y, 0) / 9300), qd = rho * (sp / 250) ** 2, sx = this.special, cobra = sx?.id === 'cobra', snap = sx?.id === 'snap', dying = this.dying > 0;
    L.copy(v).applyQuaternion(Q.copy(this.quat).invert()); // airflow in body axes
    const aoa = cobra ? Math.atan2(-L.y, -L.z) : Math.atan2(-L.y, Math.max(-L.z, .001)), beta = Math.atan2(L.x, Math.max(-L.z, .001)), aMax = snap ? .85 : s.aMax;
    // --- rotation. The computer turns the stick into a pitch rate, limited by the wing at low speed and by G at high speed. A full pull may exceed the safe limit.
    const bite = clamp(Math.sqrt(qd) / .62, s.tvc * .8, 1), gl = lerp(s.gsafe - .4, s.gpeak, smooth(.86, 1, c.pitch)), rate = Math.min(s.pitch * bite * (snap ? 1.9 : 1), (snap ? 16 : gl) * GRAV / Math.max(sp, 70)) * PT, lim = clamp(1 - (Math.abs(aoa) - aMax * .92) / .14, 0, 1);
    let wx = dying ? (this.wing ? .35 * Math.sin(this.age * 1.7) - .3 : -.18) : clamp(c.pitch, -.6, 1) * rate * (c.pitch * aoa > 0 ? lim : 1), wz = -(dying ? this.spin : c.roll * s.roll * 1.3 * (1 - .45 * clamp(Math.abs(aoa) / aMax, 0, 1))) * bite, wy = dying && this.wing ? -this.wing * .55 + (this.tumble || 0) : -c.yaw * s.yaw * bite, resp = snap ? 11 : 8;
    if (cobra) { // nose past the vertical while the flight path hardly changes, then back down onto the target
      sx.pt += dt; resp = 9; wz *= .25; wy *= .4; if (sx.phase === 0) { wx = 3.1; if (aoa > 1.42 || sx.pt > 1.1) { sx.phase = 1; sx.pt = 0; } } else if (sx.phase === 1) { wx = .15; if (sx.pt > .28) { sx.phase = 2; sx.pt = 0; } } else { wx = -clamp(aoa * 2.1, .1, 2.5); if (aoa < .16 || sx.pt > 2) { sx.t = 0; this.omega.x *= .25; } }
    }
    this.stall = !sx && (Math.abs(aoa) > aMax * 1.12 || qd * s.clA * aMax < GRAV * 1.05); if (this.stall && !dying) wx -= .22 * this.up.y; // the nose falls through when the wing lets go
    this.omega.x += (wx - this.omega.x) * damp(resp, dt); this.omega.z += (wz - this.omega.z) * damp(9, dt); this.omega.y += (wy - this.omega.y) * damp(resp, dt);
    const w = this.omega.length(); if (w > 1e-5) this.quat.multiply(Q.setFromAxisAngle(X.copy(this.omega).divideScalar(w), w * dt)).normalize(); this.axes();
    // --- forces, as accelerations
    D.copy(v).divideScalar(real); const slope = qd * s.clA, trim = dying ? 0 : clamp(GRAV * this.up.y / Math.max(slope * PT, 1), -.1, aMax * .7); let al = cobra ? Math.sin(2 * aoa) * .16 : aoa + trim; const aa = Math.abs(al); if (!cobra && aa > aMax) al = Math.sign(al) * aMax * Math.max(.3, 1 - (aa - aMax) * 2.2); // past the stall angle the lift collapses
    const gm = (snap ? 15 : s.gpeak * 1.04) * GRAV, lift = clamp(slope * al, -gm * .4, gm) * (this.wing ? .10 : dying ? .45 : 1), n = lift / GRAV; A.crossVectors(this.right, D).normalize().multiplyScalar(lift * PS * PT); A.addScaledVector(this.right, -clamp(beta * slope * .45, -40, 40) * PS * PT);
    const M = sp / MACH, wave = lerp(lerp(.6, this.peak, smooth(.88, 1.05, M)), 1, smooth(1.2, s.vmax / MACH, M));
    const drag = this.cd0 * wave * qd + s.ki * .6 * n * n / Math.max(qd, .14) * (snap ? .4 : 1) + (!cobra && aa > aMax ? 40 * qd * (aa - aMax) : 0) + (c.brake ? 15 * qd + 1.5 : 0) + (this.wing ? 3.4 * qd : 0) + (cobra ? 62 * qd * Math.sin(aoa) ** 2 : 0); A.addScaledVector(D, -drag * PS);
    const ab = c.boost && !cobra && !dying, dry = c.thr === null ? clamp(this.cd0 * wave * qd + (c.speed - sp) * .35, s.idle, this.mil) : s.idle + (this.mil - s.idle) * c.thr, thrust = dying ? 1 : ab ? s.ab : c.brake ? s.idle : dry; this.power = thrust / s.ab;
    A.addScaledVector(this.fwd, thrust * PS * (ab ? 1.7 : 1.3) * Math.pow(rho, .72)); A.y -= GRAV * PS; if (dying) { const h = Math.exp(-dt * .10); v.x *= h; v.z *= h; if (this.wing && v.y > -20) A.y -= 5; } const rough = dying ? 0 : this.rough = bumps(this.pos); if (rough > .02) { const t = this.age * 1.0 + (this.gust ??= Math.random() * 99); A.y += (Math.sin(t * 2.3) + Math.sin(t * 5.7 + 1.3) * .7 + Math.sin(t * 13.1) * .35) * rough * 6.5; A.addScaledVector(this.right, Math.sin(t * 1.7 + 2) * rough * 3); this.omega.z += Math.sin(t * 3.9 + .7) * Math.sin(t * 1.1) * rough * dt * 1.5; this.omega.x += Math.sin(t * 4.7) * rough * dt * .30; } // gusts
    v.addScaledVector(A, dt); this.pos.addScaledVector(v, dt);
    this.speed = real; this.aoa = aoa; const felt = cobra ? 4 + 5 * Math.sin(Math.min(Math.abs(aoa), 1.57)) * Math.min(qd, 1) : n; this.g += (clamp(felt, -9, 16) - this.g) * damp(7, dt);
    this.heat += ((s.noAB ? .2 + this.power * .35 : ab || snap ? 1 : .08 + this.power * .72) - this.heat) * damp(ab ? 5 : 2.6, dt);
    if (sx && (sx.t -= dt) <= 0) this.special = null;
  }
  /** Vertical flight on the lift fan and the swivelled nozzle. c.hv: turn -1..1, move -1..1 (forward is +), climb -1..1. Flight control keeps it level and on the spot when nothing is asked. */
  hoverFlight(dt) {
    const c = this.ctl, h = c.hv || { turn: 0, move: 0, climb: 0 }, v = this.vel, ground = heightAt(this.pos.x, this.pos.z), floor = Math.max(ground, 0), feet = this.spec.model.vtol.leg * this.root.scale.x + .9, agl = this.pos.y - floor - feet;
    this.hoverHead -= h.turn * .85 * dt; const sn = Math.sin(this.hoverHead), cs = Math.cos(this.hoverHead); D.set(-sn, 0, -cs); X.set(cs, 0, -sn); const out = !this.hovering, vf = v.dot(D), vs = v.dot(X), want = out ? 130 * PACE.speed : h.move > 0 ? h.move * 62 : h.move * 16;
    const af = clamp((want - vf) * .7, -7.5 - Math.max(0, vf - 60) * .16, out ? 24 : 9), as = clamp(-vs * .9, -6, 6); let climb = out ? 5 : h.climb > 0 ? h.climb * 22 : h.climb * Math.max(3, Math.min(16, agl * .35 + 1.5)); const av = clamp((climb - v.y) * 1.8, -7, 8);
    if (this.landed && h.climb < .15 && !out) { v.set(0, 0, 0); this.pos.y = floor + feet; } else { this.landed = false; v.addScaledVector(D, af * dt).addScaledVector(X, as * dt); v.y += av * dt; this.pos.addScaledVector(v, dt); }
    if (this.pos.y <= floor + feet + .02 && v.y <= .01 && !this.landed) { const hard = -v.y > 7.5 || Math.hypot(vf, vs) > 16; if (waterAt(this.pos.x, this.pos.z) || hard) { this.crash(floor); return; } this.pos.y = floor + feet; if (h.climb <= .15) { this.landed = true; v.set(0, 0, 0); if (this.isPlayer) say('LANDED', 'good'); } else v.y = Math.max(v.y, 0); }
    const tilt = this.landed ? 0 : clamp(-af * .028, -.24, .20), lean = this.landed ? 0 : clamp(-as * .02 - h.turn * Math.max(vf, 0) * .004, -.3, .3); Q.setFromEuler(E.set(tilt, this.hoverHead, lean, 'YXZ')); this.quat.slerp(Q, damp(3.2, dt)); this.axes(); this.omega.set(0, 0, 0);
    this.speed = Math.max(v.length(), .01); this.aoa = 0; this.stall = false; this.g += (1 + av / GRAV - this.g) * damp(5, dt); this.power = .8; this.heat += ((this.landed ? .3 : .72) - this.heat) * damp(2, dt);
    if (out && vf > 88 * PACE.speed) { this.hover = 0; return; } const near = G.camera.position.distanceTo(this.pos); if (agl < 45 && near < 1500 && Math.random() < dt * 26 * (1 - agl / 45)) { const a = rand(6.283), sp = rand(16, 34), wet = waterAt(this.pos.x, this.pos.z); G.fx.smoke(V.set(this.pos.x + Math.cos(a) * 5, floor + 1.5, this.pos.z + Math.sin(a) * 5), X.set(Math.cos(a) * sp, rand(1, 4), Math.sin(a) * sp), rand(1.4, 2.8), 2.5, rand(8, 14), wet ? .75 : .62, wet ? .8 : .50, wet ? .85 : .37, .2, 1.6); } // downwash
    if (this.isPlayer && this.landed) { this.hp = Math.min(this.maxHp, this.hp + this.maxHp * .10 * dt); for (const w of this.weapons) w.idle += dt * 3; } if (this.isPlayer) G.shake = Math.max(G.shake, .05);
  }
  update(dt) {
    if (!this.alive) return; const vt = this.spec.ability.id === 'vtol'; if (vt) this.hover = clamp(this.hover + (this.hovering ? dt / 2.4 : this.ias > 88 ? -dt / 1.6 : 0), 0, 1); this.bayT = Math.max(0, this.bayT - dt);
    if (vt && (this.hovering || this.hover > 0) && !this.dying) { this.hoverFlight(dt); if (!this.alive) return; if (this.hover === 0 && !this.hovering) this.omega.set(0, 0, 0); } else { const n = dt > .022 ? 2 : 1; for (let i = 0; i < n; i++) this.physics(dt / n); }
    for (const k of ['shield', 'cmT', 'wasHit', 'abilityCd', 'cueT', 'scanT']) this[k] = Math.max(0, (this[k] || 0) - dt); this.sat = Math.max(0, this.sat - dt * .42); this.age += dt;
    if (this.isPlayer) this.strain(dt);
    const ground = surfaceAt(this.pos.x, this.pos.z);
    if (this.pos.y < ground + (this.hover > 0 ? 0 : 3 + canopyAt(this.pos.x, this.pos.z))) return this.crash(ground); if (hitsBuilding(this.pos, 2)) return this.crash(this.pos.y);
    this.sync(); const near = G.camera.position.distanceTo(this.pos); this.model.lod(near); const c = this.ctl, sx = this.special;
    if (near < 2500) this.model.pose(sx ? { ...c, pitch: sx.id === 'cobra' ? (sx.phase < 2 ? 1 : -1) : 1 } : c, this.heat, this.aoa, this.spec.tv, this.hover);
    this.vapor.update(dt, near); this.smoke(near, dt); this.boom(near, dt);
    if (this.dying > 0) { this.dying -= dt; if (this.dying <= 0) this.destroy(); }
  }
  /** What G does to the crew and the airframe. */
  strain(dt) {
    const s = this.spec, g = this.g; if ((this.calm = (this.calm || 0) + dt) > 8) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * .02 * dt); // slow field repair
    // Pulling hard for seconds on end slowly blurs the picture and drains its colour. It clears within a second or two of easing off, and does nothing else.
    this.gStrain = clamp(this.gStrain + (g > 7 ? Math.min(.16, .05 + (g - 7) * .035) : -.6) * dt, 0, 1); this.tunnel = smooth(.30, 1, this.gStrain);
    const buffet = clamp((Math.abs(this.aoa) / s.aMax - .7) * .4, 0, .2) * clamp(this.ias / 200, .2, 1) + clamp((g - 7) * .015, 0, .06) + (this.ctl.boost ? .05 : 0) + (this.stall ? .25 : 0) + smooth(.94, 1, this.mach) * smooth(1.07, 1, this.mach) * .22; if (buffet > .02) G.shake = Math.max(G.shake, buffet);
  }
  /** Sonic boom: heard when the shock front of a supersonic jet sweeps over the camera, or when you go through Mach 1 yourself. */
  boom(near, dt) {
    const M = this.mach; if (this.isPlayer) { if (this.wasM < 1 && M >= 1 && G.time > (this.sb || 0)) { this.sb = G.time + 9; G.audio?.sonic(.8); G.shake = Math.max(G.shake, .9); } this.wasM = M; return; }
    if (near < 1500 && M > 1.02) { V.copy(G.camera.position).sub(this.pos); const behind = V.dot(this.fwd) < -near * Math.sqrt(1 - 1 / (M * M)); if (behind && this.ahead) { G.audio?.sonic(clamp(1.2 - near / 1500, .1, 1)); G.shake = Math.max(G.shake, .8 * (1 - near / 1500)); } this.ahead = !behind; } else this.ahead = false;
    if (near < 260 && G.time > (this.fly || 0)) { this.fly = G.time + 3; G.audio?.flyby(this.pos, this.speed); }
  }
  smoke(near, dt) {
    const f = this.hp / this.maxHp, bad = f < .5 || this.dying > 0; if (bad && near < 9000) { V.copy(this.pos).addScaledVector(this.fwd, this.wing ? -2 : -8); if (this.wing) V.addScaledVector(this.right, this.wing * this.model.wing.root * 1.5 * this.root.scale.x); if (!this.dt) this.dt = G.trails.open('damage', V); else G.trails.move(this.dt, V, clamp(1.15 - f * 1.6, .25, 1)); if ((f < .28 || this.dying > 0) && Math.random() < dt * 45) G.fx.fire(V, X.copy(this.vel).multiplyScalar(.8), .3, this.isPlayer ? 1.1 : 2, .6, 6, 2.7, .8, .8); }
    else if (this.dt) { G.trails.close(this.dt); this.dt = null; }
  }
  /** A missile took a wing. Nothing the pilot does matters any more: the jet rolls towards the missing side and falls until it hits the ground. */
  loseWing(side, src) {
    if (!this.alive || this.wing || this.shield > 0) return false; if (src) this.hitBy = src; this.wing = side; this.dying = 90; this.hovering = false; this.special = null; this.hp = Math.min(this.hp, this.maxHp * .2); this.spin = side * rand(2.6, 4.6); this.tumble = rand(-.5, .5); this.wasHit = 1;
    const t = this.model.tear(side); t.free && (this.freeWing = t.free); t.root.position.copy(this.root.position); t.root.quaternion.copy(this.root.quaternion); G.fx.wreckage(t.root, V.copy(this.vel).multiplyScalar(.86).addScaledVector(this.right, side * rand(12, 26)).addScaledVector(this.up, rand(6, 22)), side); X.copy(this.right).multiplyScalar(side * this.model.wing.root * 1.4 * this.root.scale.x).add(this.pos); G.fx.explode(X, 9, { vel: this.vel, debris: 14 }); G.fx.sparks(X, 24, 60, 1);
    if (this.isPlayer) { say('WING GONE, NO CONTROL', 'bad'); G.shake = 2; G.audio?.tear(); } this.credit(); return true;
  }
  damage(n, src) {
    if (!this.alive || this.shield > 0 || (this.isPlayer && G.mode !== 'play')) return false; if (this.isPlayer) n *= .22 + .06 * (G.mission?.tier || 4); this.hp -= n; this.wasHit = .5; this.calm = 0; if (src) this.hitBy = src;
    if (this.isPlayer) { G.hurt = Math.min(1, (G.hurt || 0) + n / 45); G.shake = Math.max(G.shake, Math.min(1.4, n / 34)); G.audio?.clank(); if (this.hp < this.maxHp * .3) G.audio?.caution('damage'); }
    if (this.dying) return true; if (this.hp <= 0) { this.credit(); const r = Math.random(); if (r < .4) this.destroy(); else if (r < .7) { this.credited = true; this.loseWing(Math.random() < .5 ? -1 : 1, src); } else { this.dying = 90; this.spin = rand(-3, 3); this.special = null; this.hovering = false; G.fx.explode(this.pos, 13, { vel: this.vel, debris: 6 }); } }
    return true;
  }
  credit() { const s = this.hitBy; if (this.credited) return; this.credited = true; if (this.isPlayer) say(`SHOT DOWN BY ${s?.label || 'GROUND FIRE'}`, 'bad'); G.mission?.killed(this, s); }
  crash(y) { this.pos.y = y + 3; if (this.isPlayer && this.hp > 0) say('IMPACT WITH TERRAIN', 'bad'); if (!this.credited && (this.wasHit || !this.isPlayer)) this.credit(); this.destroy(true); }
  destroy(ground = false) {
    if (!this.alive) return; this.alive = false; this.show(false); this.vapor.stop(); if (this.dt) { G.trails.close(this.dt); this.dt = null; } this.hp = 0;
    G.fx.explode(this.pos, ground ? 34 : 25, { vel: ground ? null : this.vel, ground, debris: 22, ring: ground }); if (ground) G.fx.column(this.pos, 12, 60); if (this.isPlayer) G.onPlayerDown?.();
  }
  dispose() { this.alive = false; this.freeWing?.(); this.vapor.stop(); if (this.dt) G.trails.close(this.dt); G.scene.remove(this.root); }
}
/** Autopilot shared by the aim circle and the AI: rolls the lift vector onto a world direction and pulls. */
export function steer(p, dir, gain = 1) {
  L.copy(dir).applyQuaternion(Q.copy(p.quat).invert()); const off = Math.acos(clamp(-L.z, -1, 1)), c = p.ctl;
  const bank = Math.atan2(p.right.y, p.up.y), turn = Math.atan2(L.x, L.y + .06 + (L.y > 0 ? .05 : 0)), agg = clamp((off - .015) / .13, 0, 1);
  const level = Math.abs(p.fwd.y) > .94 ? 0 : bank; const err = level * (1 - agg) + turn * agg;
  c.roll = clamp(err * 1.8 * gain + p.omega.z * .17, -1, 1);
  const el = L.z < 0 ? Math.atan2(L.y, -L.z) : 1.5; const align = agg > .6 ? clamp(Math.cos(turn) * 1.2, .06, 1) : 1;
  c.pitch = clamp((el * 3.4 * align - p.omega.x * .35) * gain, -.65, 1); c.yaw = clamp(Math.atan2(L.x, Math.max(-L.z, .2)) * 2.2, -1, 1) * (1 - agg * .6);
  return off;
}
export const outOfBounds = p => Math.max(Math.abs(p.x), Math.abs(p.z)) > WORLD.limit || p.y > WORLD.ceiling;
/** How far away `p` can lock `t` with weapon `w`. Stealth shrinks radar range; infrared seekers see hot, afterburning tails further and cold noses less, and lose reach in bad weather. */
export function lockRange(p, w, t) {
  if (w.cls === 'ground') return w.range; if (w.cls === 'ir') { const air = clearAir(p.pos, t.pos); if (!t.fwd) return w.range * (t.strategic ? .8 : .7) * air; const tail = V.copy(t.pos).sub(p.pos).normalize().dot(t.fwd); return w.range * clamp(.5 + t.heat * .4 + tail * .22, .4, 1.15) * air; } // fog, rain and cloud swallow heat
  const r = w.range * Math.min(1.25, (p.spec.radar || 1) * (p.scanT > 0 ? 1.4 : 1)); if (!t.spec) return Math.min(w.range, r * (t.strategic ? .8 : .5)); return Math.min(w.range * 1.15, r * Math.min(1.1, signature(t, p.pos) * 1.25)); // a missile seeker suffers from stealth like any other radar
}
