import * as THREE from 'three';
import { G, clamp, damp, lerp, rand, say, smooth, enemiesOf, FWD, UP, RIGHT } from '../core/state.js';
import { WORLD, MACH, PACE, capOf } from '../config.js';
import { AIRCRAFT } from '../aircraft/index.js';
import { tuned } from '../game/upgrades.js';
import { aircraftModel } from './aircraftModels.js';
import { Vapor } from './vapor.js';
import { Plasma } from './plasma.js';
import { surfaceAt, heightAt, canopyAt, waterAt } from '../world/terrain.js';
import { clearAir, bumps, SKY } from '../world/weather.js';
import { hitsBuilding } from '../world/city.js';
import { MAP, reach } from '../world/maps.js';
import { signature, knows } from './sensors.js';
import { S, buzz } from '../core/settings.js';

const Q = new THREE.Quaternion(), V = new THREE.Vector3(), L = new THREE.Vector3(), A = new THREE.Vector3(), D = new THREE.Vector3(), X = new THREE.Vector3(), N = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 0), E3 = new THREE.Vector3(), E = new THREE.Euler();
const GRAV = 9.81;

/** Six-degree-of-freedom rigid body behind a fly-by-wire system. Lift, drag, thrust and gravity are real forces, so speed and height trade like they should. */
const STILL = [0, 0]; // on the runway the nozzles stay straight, so the flames do not burn into the tarmac
export class Aircraft {
  constructor(id, team, isPlayer = false, loadout = null, paint = null) {
    this.kind = 'air'; this.id = id; const s = this.spec = isPlayer ? tuned(id) : AIRCRAFT[id]; this.team = team; this.isPlayer = isPlayer; this.label = s.short; this.radius = s.size || 12;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.omega = new THREE.Vector3(); this.sag = new THREE.Vector3(); this.turnA = 99;
    this.fwd = new THREE.Vector3(0, 0, -1); this.up = new THREE.Vector3(0, 1, 0); this.right = new THREE.Vector3(1, 0, 0);
    this.ctl = { pitch: 0, roll: 0, yaw: 0, boost: false, brake: false, speed: s.cruise, thr: null };
    // drag is set so full burner balances it at vmax, and dry thrust balances the transonic peak at vmil
    this.cd0 = s.ab / (s.vmax / 250) ** 2; this.mil = s.ab * (s.dry ?? (s.noAB ? .92 : .6)); this.peak = clamp(this.mil / (this.cd0 * (s.vmil / 250) ** 2), 1, 1.95);
    this.model = aircraftModel(id, team, isPlayer, paint); this.root = this.model.root; G.scene.add(this.root); this.vapor = new Vapor(this); this.plasma = s.hyper && isPlayer ? new Plasma(this) : null;
    this.weapons = (loadout || s.slots.map(q => q.opts[q.opts.length - 1])).map(w => ({ id: w, n: 0, t: 0, gap: 0, idle: 0, side: 0 })); this.rcs = s.rcs;
    this.gun = { ammo: 0, jam: false, acc: 0, idle: 0 }; this.alive = false; this.abilityCd = 0; this.special = null; this.maxHp = s.hp; this.sat = 0;
  }
  show(v) { this.root.visible = v; this.root.userData.on = v; }
  spawn(pos, dir, speed = this.spec.cruise) {
    speed = Math.min(speed, this.spec.vmax * .95) * PACE.speed;
    this.pos.copy(pos); this.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(Z, dir, UP)); this.vel.copy(dir).normalize().multiplyScalar(speed); this.omega.set(0, 0, 0);
    this.hp = this.maxHp; this.alive = true; this.dying = 0; this.heat = .3; this.g = 1; this.aoa = 0; this.speed = speed; this.shield = this.isPlayer ? 3 : 0; this.age = 0; this.hitBy = null; this.struck = 0; this.stall = false; this.credited = false; this.overT = 0; this.tunnel = 0; this.gStrain = 0; this.wing = 0; this.hovering = false; this.hover = 0; this.landed = false; this.rwy = null; this.off = 99; this.gearK = 0; this.rolled = 0; this.bayT = 0; this.known = {}; this.seenT = -99;
    this.show(true); Object.assign(this.ctl, { boost: false, brake: false, pitch: 0, roll: 0, yaw: 0, thr: null }); this.gun.ammo = this.spec.gun?.cap || 0; this.gun.jam = false; this.quietT = 0; this.sweep = 0; this.sweepT = 0; this.mush = 0; this.gun.jam = false; this.cmT = 0; this.sat = 0; this.abilityCd = this.dodgeCd = this.slip = this.ask = this.acc = 0; this.special = null; this.ram = this.hyp = this.jamT = this.swatT = 0; this.burnAt = null; this.cueT = 0; this.scanT = 0; this.wasHit = 0; this.vapor.stop();
    for (const w of this.weapons) { w.n = capOf(this.spec, w.id); w.t = w.gap = w.idle = 0; } this.axes(); this.sync();
  }
  /** Parks the jet on a runway: { pos: where the tyres stand, dir: which way it points, len: metres of runway ahead, half: half its width }. */
  spawnGround(r) {
    this.spawn(r.pos, r.dir, 0); this.rwy = { ...r, s: 0, q: 0, psi: 0, th: 0, v: 0 }; this.gearK = 1; this.speed = .01; this.vel.set(0, 0, 0); const s = this.spec; this.rwy.vr = Math.sqrt(GRAV / (s.clA * s.aMax)) * 250 * 1.22 * PACE.speed; /* flaps down */ this.model.gear(1); this.taxi(0); this.sync();
  }
  get onGround() { return !!this.rwy; }
  /** Rolling on the wheels. c.steer: nose wheel -1..1, c.pull: stick back 0..1. Fast enough and pulled, or simply fast enough for a while, it flies. */
  taxi(dt) {
    if (this.rwy.cat) return this.catapult(dt); const r = this.rwy, s = this.spec, c = this.ctl, left = r.len - r.s, need = r.vr * r.vr / (2 * s.ab * PACE.speed * 1.0); c.auto = left < need * 1.15 && r.v < r.vr && r.v > 12; if (c.auto) { c.boost = true; c.brake = false; } // never runs out of runway
    const ab = c.boost && !c.brake, push = c.brake ? 0 : ab ? s.ab * 1.18 : this.mil * (c.thr ?? 0) * 1.05; r.v = Math.max(0, r.v + (push * PACE.speed - (push > .4 ? .3 : 1.2) - (c.brake ? 24 : 0) - r.v * r.v * 2.2e-5 * (1 + r.th * 6)) * dt); this.acc = push * PACE.speed; const fast = r.v > r.vr;
    const steer = clamp(c.steer || 0, -1, 1), grip = 1 / (1 + (r.v / 45) ** 2); let want = steer * (.42 * grip + .035) - (steer ? 0 : clamp(r.q * .012, -.05, .05)); const edge = clamp((Math.abs(r.q) - r.half * .55) / (r.half * .4), 0, 1); if (edge > 0 && Math.sign(want) === Math.sign(r.q)) want *= 1 - edge; if (edge >= 1) want = -Math.sign(r.q) * .06; r.psi += (want - r.psi) * damp(3, dt) * clamp(r.v / 3, 0, 1);
    r.s += Math.cos(r.psi) * r.v * dt; r.q += Math.sin(r.psi) * r.v * dt; r.over = fast ? (r.over || 0) + dt : 0; const pull = Math.max(clamp(c.pull || 0, 0, 1), smooth(1.4, 2.4, r.over)); r.th += ((r.v > r.vr * .86 ? pull * .20 : 0) - r.th) * damp(2.6, dt);
    X.set(-r.dir.z, 0, r.dir.x); /* to the right of the runway */ this.pos.copy(r.pos).addScaledVector(r.dir, r.s).addScaledVector(X, r.q); const y = surfaceAt(this.pos.x, this.pos.z), bump = Math.min(1, r.v / 60) * (Math.sin(r.s * .42) * .5 + Math.sin(r.s * .173) * .5) * .014; this.pos.y = y + this.model.feet * (1 + bump) + Math.sin(r.th) * 2.2;
    D.copy(r.dir).applyAxisAngle(UP, -r.psi); Q.setFromEuler(E.set(r.th - .004 + bump * .12 + (c.brake && r.v > 3 ? -.012 : 0), Math.atan2(-D.x, -D.z), -(steer * grip) * .03 * Math.min(1, r.v / 12), 'YXZ')); this.quat.copy(Q); this.axes(); this.vel.copy(D).multiplyScalar(r.v); this.omega.set(0, 0, 0);
    this.speed = Math.max(r.v, .01); this.aoa = r.th; this.g += (1 - this.g) * damp(6, dt); this.power = push / s.ab; this.heat += ((s.noAB ? .2 + this.power * .35 : ab ? 1 : .10 + this.power * .72) - this.heat) * damp(ab ? 5 : 2.6, dt); this.stall = false; this.shield = 3; this.rolled += r.v * dt; this.model.spin(this.rolled); if (this.isPlayer && r.v > 6) G.shake = Math.max(G.shake, .02 + Math.min(.10, r.v / 1500) + (ab ? .05 : 0));
    if (fast && r.th > .105) { this.rwy = null; this.off = 0; this.vel.copy(this.fwd).multiplyScalar(r.v); this.vel.y = Math.max(this.vel.y, 7); this.shield = 4; if (this.isPlayer) G.onAirborne?.(); }
  }
  /** On the carrier: throttle up against the holdback, and a second later the catapult throws the jet off the bow. */
  catapult(dt) {
    const r = this.rwy, s = this.spec, c = this.ctl, ab = c.boost, push = ab ? s.ab : this.mil * (c.thr ?? 0), ready = ab || (c.thr ?? 0) > .82; if (!r.go) { r.spool = ready ? (r.spool || 0) + dt : Math.max(0, (r.spool || 0) - dt * 2); if (r.spool > 1.15) { r.go = true; if (this.isPlayer) G.onCatapult?.(); } }
    const want = r.vr * 1.16; if (r.go) r.v = Math.min(want, r.v + want * want / (2 * (r.len - 14)) * dt); this.acc = r.go ? 90 : 0; r.s += r.v * dt; const sit = r.go ? clamp(r.s / 30, 0, 1) : -Math.min(1, (r.spool || 0)) * .6; r.th = .012 * sit + .10 * smooth(r.len * .80, r.len, r.s); // the nose squats against the holdback, then lifts at the edge
    this.pos.copy(r.pos).addScaledVector(r.dir, r.s); this.pos.y = r.deck + this.model.feet + Math.sin(r.th) * 2.2 + (r.v > 4 ? Math.sin(r.s * .9) * .02 : 0); Q.setFromEuler(E.set(r.th, Math.atan2(-r.dir.x, -r.dir.z), 0, 'YXZ')); this.quat.copy(Q); this.axes(); this.vel.copy(r.dir).multiplyScalar(r.v); this.omega.set(0, 0, 0);
    this.speed = Math.max(r.v, .01); this.aoa = r.th; this.g += (1 - this.g) * damp(6, dt); this.power = push / s.ab; this.heat += ((s.noAB ? .2 + this.power * .35 : ab ? 1 : .10 + this.power * .72) - this.heat) * damp(ab ? 5 : 2.6, dt); this.stall = false; this.shield = 3; this.rolled += r.v * dt; this.model.spin(this.rolled); if (this.isPlayer) G.shake = Math.max(G.shake, r.go ? .30 : ready ? .10 : .01);
    if (r.go && Math.random() < dt * 34) G.fx.smoke(V.copy(this.pos).addScaledVector(r.dir, rand(-14, 2)).setY(r.deck + .3), X.set(rand(-5, 5), rand(.5, 2.5), rand(-5, 5)).addScaledVector(r.dir, r.v * .25), rand(.8, 1.9), .8, rand(2.5, 6), .92, .94, .96, .13, 1.2); // steam from the track
    if (r.s > r.len - 2) { this.rwy = null; this.off = 0; this.vel.copy(r.dir).multiplyScalar(r.v); this.vel.y = 11; this.shield = 4; if (this.isPlayer) G.onAirborne?.(); }
  }
  axes() { this.fwd.copy(FWD).applyQuaternion(this.quat); this.up.copy(UP).applyQuaternion(this.quat); this.right.copy(RIGHT).applyQuaternion(this.quat); }
  sync() { this.root.position.copy(this.pos); this.root.quaternion.copy(this.quat); }
  /** Speed as the wing feels it: the real aircraft's number, before PACE. */
  get ias() { return this.speed / PACE.speed; }
  get mach() { return this.speed / (MACH * (1 - Math.min(this.pos.y, 11000) * 1.2e-5)); }

  /** Signature manoeuvre or system. Returns a reason string if it cannot run now, or null on success. */
  useAbility() {
    const a = this.spec.ability, sp = this.ias; if (!this.alive || this.dying) return ''; if (this.abilityCd > 0) return `${a.name} RECHARGING`;
    if (a.id === 'cobra') { if (sp > 330) return 'TOO FAST FOR COBRA'; if (sp < 90) return 'TOO SLOW FOR COBRA'; this.special = { id: 'cobra', t: 4.2, phase: 0, pt: 0, w: 0, top: 1.95, rate: 2.8, dir: this.vel.clone().normalize() }; }
    else if (a.id === 'snap') { if (sp < 85) return 'TOO SLOW'; this.special = { id: 'snap', t: 1.35 }; }
    else if (a.id === 'vtol') { if (!this.hovering && sp > 150) return 'SLOW DOWN TO 800 KM/H TO HOVER'; this.hovering = !this.hovering; if (this.hovering) this.hoverHead = Math.atan2(-this.fwd.x, -this.fwd.z); }
    else if (a.id === 'flip') { const c = this.dodgeCd; this.dodgeCd = 0; const r = this.dodge(); this.dodgeCd = c; if (r !== null) return r; this.special.flip = this.quarry(); }
    else if (a.id === 'surge') { if (sp < 80) return 'TOO SLOW'; this.special = { id: 'surge', t: 4.4 }; }
    else if (a.id === 'dash') { if (sp < 100) return 'TOO SLOW'; this.special = { id: 'dash', t: 9, cm: 0 }; }
    else if (a.id === 'ambush') this.quietT = 11;
    else if (a.id === 'ghost') { this.quietT = 15; for (const e of G.aircraft) if (e.pilot?.tgt === this) { e.pilot.lock = 0; e.pilot.tgt = null; } for (const g of G.ground) if (g.target === this) { g.lock = 0; g.target = null; } for (const m of G.missiles) if (m.alive && m.target === this && m.w.cls === 'radar') m.lose('MISSILE LOST YOU'); this.known = {}; }
    else if (a.id === 'drones') { const r = G.drones?.(this, a.n); if (r) return r; } else if (a.id === 'jammer') this.blackout(a.t || 9);
    else if (a.id === 'das') this.cueT = 9; else if (a.id === 'aesa') this.scanT = 12; else if (a.id === 'curtain') G.weapons.curtain(this);
    this.abilityCd = a.cd; return null;
  }
  /** Electronic attack: every radar lock on this jet breaks, radar missiles on their way go blind, and for a while nobody gets a new lock. */
  blackout(t) {
    this.jamT = t; for (const e of G.aircraft) if (e.pilot?.tgt === this) { e.pilot.lock = 0; e.pilot.fireT = Math.max(e.pilot.fireT, 3); } for (const g of G.ground) if (g.target === this) { g.lock = 0; g.cool = Math.max(g.cool || 0, 4); } let n = 0;
    for (const m of G.missiles) if (m.alive && m.target === this && m.w.cls === 'radar' && !m.decoy && Math.random() < .9) { m.lose(); n++; } if (n && this.isPlayer) { say(n > 1 ? `${n} MISSILES JAMMED` : 'MISSILE JAMMED', 'good'); for (let i = 0; i < n; i++) G.mission?.pay?.('msl', 1); }
  }
  /** The enemy jet to point at after a flip: the one already targeted, or the closest one that is known. */
  quarry() { const t = this.isPlayer ? G.pl?.target : this.pilot?.tgt, l = []; if (t?.fwd && t.alive && t.pos.distanceTo(this.pos) < 9000) return t; let b = 7000, q = null; for (const e of enemiesOf(this.team, 'air', l)) { const d = e.pos.distanceTo(this.pos); if (e.fwd && !e.dying && d < b && knows(this.team, e)) { b = d; q = e; } } return q; }
  /** Thrust vectoring's party trick, flown the way the real ones do it. The nozzles swing the nose up past the vertical, the whole belly becomes an air brake, the jet rides up a little on its own lift,
   *  hangs on its engines, rocking in the broken air, and then the heavy nose falls back through the horizon and it mushes on, slow and a little lower, until the engines win the speed back.
   *  Whatever was about to hit it flies past. Returns a reason string if it cannot run now, or null on success. */
  dodge() {
    const s = this.spec; if (!this.alive || this.dying || !s.tvc) return ''; if (this.dodgeCd > 0) return 'NOZZLES RESETTING'; if (this.special?.id === 'dodge') return ''; if (this.ias < 78) return 'TOO SLOW TO DODGE';
    this.special = { id: 'dodge', t: 4, phase: 0, pt: 0, w: 0, top: 1.9, rate: 3.5, dir: this.vel.clone().normalize() }; this.dodgeCd = 7; this.dodgeAt = G.time; let saved = 0;
    for (const m of G.missiles) if (m.alive && m.target === this && !m.strategic) { const d = m.pos.distanceTo(this.pos), tti = d / Math.max(80, V.copy(m.vel).sub(this.vel).dot(X.copy(this.pos).sub(m.pos).divideScalar(Math.max(d, 1)))); if (tti < 3.4) { m.slip = Math.max(.12, tti - .5); m.past = this; saved++; } } // it cannot follow: it lets go just before it arrives
    this.slip = 1.5; // no fuse can judge a target that stops like this
    for (const a of G.aircraft) if (a !== this && a.alive && a.team !== this.team && a.pilot?.tgt === this) { V.copy(this.pos).sub(a.pos); const d = V.length(); if (d < 2200 && V.dot(a.fwd) > d * .7) { a.pilot.over = 2.6; a.pilot.lock = 0; a.pilot.fireT = Math.max(a.pilot.fireT, 3.5); saved++; } }
    if (this.isPlayer) { G.slowT = S.slowmo && saved ? .6 : 0; buzz(60); } if (G.camera.position.distanceTo(this.pos) < 2500) G.audio?.whooshBy?.(this.pos);
    return null;
  }
  /** One step of flight. Real forces on a real mass: lift, weight, thrust and drag, in the real jet's numbers. A turn is paid for with speed, and speed comes back only from the engines or from height.
   *  Everything happens in a world stretched by PACE.speed, so distances and speeds are larger but every turn rate, G and second is the real one. */
  physics(dt) {
    const you = this.isPlayer, PS = PACE.speed, s = this.spec, c = this.ctl, v = this.vel, real = Math.max(v.length(), 1), sp = real / PS;
    const rho = Math.exp(-Math.max(this.pos.y, 0) / 9300), qd = rho * (sp / 250) ** 2, M = sp / MACH, sx = this.special, cobra = sx?.id === 'cobra', dodge = sx?.id === 'dodge', post = cobra || dodge, snap = sx?.id === 'snap', surge = sx?.id === 'surge', dash = sx?.id === 'dash', sw = this.sweep, CL = s.clA * (1 - (1 - (s.swing || 1)) * 4 * sw) * (surge ? 1.25 : 1), dying = this.dying > 0, vector = s.tvc > .5;
    L.copy(v).applyQuaternion(Q.copy(this.quat).invert()); // airflow in body axes
    const aoa = post ? Math.atan2(-L.y, -L.z) : Math.atan2(-L.y, Math.max(-L.z, .001)), abs = Math.abs(aoa), beta = Math.atan2(L.x, Math.max(-L.z, .001)), aMax = snap ? .85 : surge ? s.aMax * 1.2 : s.aMax, vs = Math.sqrt(GRAV / (CL * aMax * rho)) * 250; // vs: 1 g stall speed
    // --- the limiter. Fly-by-wire holds the wing just short of its stall. Keep hauling against it when slow and it gives in.
    this.ask = clamp((this.ask || 0) + (you && c.over > .5 && abs > aMax * .8 && sp < vs * 1.62 && !post && !snap ? dt : -dt * 2.5), 0, 2.4); const hold = aMax * (s.tame ? s.tame : .96 + .55 * smooth(.9, 1.9, this.ask));
    // --- stalled? The air has left the wing: lift collapses, controls go soft, a wing drops and the nose falls until there is speed again.
    const slow = sp < vs * 1.04 && this.off > 5, deep = !post && !dying && (abs > aMax * 1.12 || slow);
    if (deep && !this.stall) { this.stall = true; this.stallT = 0; this.wingDrop = Math.random() < .5 ? -1 : 1; } if (this.stall) { this.stallT += dt; if (post || dying || (this.stallT > .9 && abs < aMax * .75 && sp > vs * 1.12)) { this.stall = false; this.ask = 0; } }
    const st = this.stall && !dying ? 1 : 0;
    // --- weight. The flight computer carries the weight for you with the wings level and in a gentle bank. Past about 35 degrees you have to pull for it, on its side or on its back the jet simply falls, and the nose follows the fall.
    D.copy(v).divideScalar(real); const low = post ? 1 - smooth(160, 420, this.pos.y - Math.max(heightAt(this.pos.x, this.pos.z), 0)) : 0  , flat = Math.sqrt(Math.max(1 - D.y * D.y, 0)), cb = clamp(this.up.y / Math.max(flat, .05), 0, 1), slope = qd * CL, carry = post || dying ? 0 : flat * smooth(0, .82, cb) / Math.max(cb, .82) * (1 - this.mush * .8), trim = clamp(GRAV * carry / Math.max(slope, 1), 0, aMax * .7), held = trim * slope / GRAV;
    N.copy(this.up).multiplyScalar(held); N.y -= 1; N.addScaledVector(D, -N.dot(D)).multiplyScalar(GRAV * PS); this.sag.copy(N); // what is left over bends the path by this much
    // --- rotation. The stick asks for G, and the flight computer swings the nose up until the wing gives it: limited by the structure when fast, by the wing's stall angle when slow. The speed where both meet turns tightest.
    const bite = clamp(Math.sqrt(qd) / .62, s.tvc * .8, 1) * (st ? (vector ? .7 : .34) : 1), gl = (snap ? 15 : surge ? 12 : lerp(s.gsafe, s.gpeak, smooth(.86, 1, c.pitch))) * (1 - .45 * (this.hyp || 0)), stiff = (1 - .28 * smooth(1.05, 1.9, M)) * (1 - .55 * (this.hyp || 0)), quick = s.pitch * bite * (snap ? 1.9 : surge ? 1.55 : 1);
    const ask = clamp(c.pitch, -.45, 1) * gl * GRAV / Math.max(slope, 1), full = hold * .97 - trim, angle = clamp(ask, -aMax * .4, Math.max(full, .02)), path = clamp(slope * aoa, -gl * GRAV * .4, gl * GRAV) / Math.max(sp, 70); this.turnA = Math.min(gl * GRAV, slope * aMax * .97) * PS; this.bend = this.turnA / Math.max(real, 100); // the sideways push it has in hand right now, and the turn rate that makes, rad/s
    const R = c.roll * s.roll * (you ? 1.15 : 1) * (1 - .5 * clamp(abs / aMax, 0, 1)) * bite * stiff; // the roll is about the flight path, not the fuselage, so a rolling jet at high alpha does not skid
    let wx = dying ? (this.wing ? .35 * Math.sin(this.age * 1.7) - .3 : -.18) : clamp(path + (angle - aoa) * Math.min(3.4, (s.resp || 8) * .42), -quick * .8, quick), wz = dying ? -this.spin * bite : -R * Math.cos(aoa), wy = dying && this.wing ? -this.wing * .55 + (this.tumble || 0) : -c.yaw * s.yaw * bite - (dying ? 0 : R * Math.sin(clamp(aoa, -.7, .7)) * .8), resp = snap ? 13 : (s.resp || 8) * (you ? 1.35 : 1) * (1 - .62 * (this.hyp || 0)), rollResp = resp + 1.5;
    if (!post && !dying && this.off > 5) { X.crossVectors(D, N).divideScalar(real).clampLength(0, .55).applyQuaternion(Q.copy(this.quat).invert()); wx += X.x; wy += X.y; }
    if (st) { const k = vector ? .35 : 1, t = this.stallT; wx = wx * (vector ? .75 : .3) - (vector ? .18 : .42) * clamp(.35 + abs / aMax, 0, 1.4) * (this.up.y > -.2 ? 1 : .4); const vane = (vector ? .7 : 1.5) * clamp(sp / 90, .4, 1.6); wx += clamp(L.y / real, -.8, .8) * vane; wy -= clamp(L.x / real, -.8, .8) * vane; /* tail feathers: it swings round to face the wind */ wz += (Math.sin(t * 6.3) * .8 + this.wingDrop * 1.5 * Math.exp(-t * 1.3)) * k; wy += Math.sin(t * 3.1 + 1) * .22 * k; }
    const fall = post || dying || this.off < 7 ? 0 : smooth(1.42, .95, sp / vs) * (vector ? .7 : 1.15); if (fall > .01) { X.set(0, -1, 0).applyQuaternion(Q.copy(this.quat).invert()); wx += (X.y - .3) * fall; wy -= X.x * fall; } // no speed, no lift, no tail authority: the heavy nose falls through the horizon
    if (post) { // the nose has weight: the nozzles first have to get it moving, then to catch it again at the top
      sx.pt += dt; resp = 15; const jam = smooth(.5, 1.3, aoa), a = this.age; let want, swing; // swing: how hard the nozzles can turn that much metal, rad/s2
      if (sx.phase === 0) { want = Math.min(sx.rate, Math.sqrt(Math.max(0, 2 * 11 * (sx.top - aoa)))); swing = sx.rate * 4.2; if (aoa > sx.top - .10 || sx.pt > 1.5) { sx.phase = 1; sx.pt = 0; } }
      else if (sx.phase === 1) { want = -.25; swing = 12; if (sx.pt > .26) { sx.phase = 2; sx.pt = 0; } }
      else if (sx.flip?.alive) { // the flip: from here the nozzles swing the nose straight onto the enemy, over the back if need be, and the jet leaves in that direction
        const t = sx.flip; X.copy(t.pos).addScaledVector(t.vel, Math.min(1.2, t.pos.distanceTo(this.pos) / 1400)).sub(this.pos).normalize(); sx.aim = true; v.lerp(E3.copy(this.fwd).multiplyScalar(real), damp(2.6, dt)).setLength(Math.max(real * .99, 105 * PS)); X.applyQuaternion(Q.copy(this.quat).invert()); const off = Math.acos(clamp(-X.z, -1, 1)); resp = 9;
        wx = clamp(Math.atan2(X.y, -X.z) * 5, -3.9, 3.9); wy = -clamp(Math.atan2(X.x, Math.max(-X.z, .25)) * 4, -2.6, 2.6); wz = 0; if ((off < .05 && aoa < .4) || sx.pt > 2.3) { sx.t = 0; this.omega.multiplyScalar(.3); } }
      else { want = -Math.min(2.8, Math.sqrt(Math.max(.02, 2 * 7 * (aoa + .06)))); swing = sx.pt < .5 ? 6.5 : 14; if (aoa < .03 || sx.pt > 2.2) sx.t = 0; }
      if (want !== undefined) { sx.w += clamp(want - sx.w, -swing * dt, swing * dt); wx = sx.w; const k = sx.phase === 2 ? .55 * (1 - jam) : .12; wz = wz * k + (Math.sin(a * 6.1) * .42 + Math.sin(a * 10.7 + 1) * .22) * jam; wy = wy * k + Math.sin(a * 3.7 + 2) * .17 * jam; } // broken air under the wings: it rocks from side to side and the nose wanders
      sx.dir.lerp(D, damp(4, dt)).normalize(); if (you) G.shake = Math.max(G.shake, (.25 + .55 * jam) * clamp(qd * 1.6, .35, 1)); // the camera goes by the flight path. Buffet for as long as the air is torn
    }
    this.omega.x += (wx - this.omega.x) * damp(resp, dt); this.omega.z += (wz - this.omega.z) * damp(rollResp, dt); this.omega.y += (wy - this.omega.y) * damp(resp, dt);
    const w = this.omega.length(); if (w > 1e-5) this.quat.multiply(Q.setFromAxisAngle(X.copy(this.omega).divideScalar(w), w * dt)).normalize(); this.axes();
    // --- forces, as accelerations
    let al = aoa + trim; const aa = Math.abs(al); if (!post && aa > aMax) al = Math.sign(al) * aMax * Math.max(.26, 1 - (aa - aMax) * 2.6); if (st) al *= .72;
    const gm = (snap ? 15 : surge ? 12 : s.gpeak * 1.03) * GRAV, plate = post ? Math.min(qd * 105, gm) * Math.sin(aoa) : 0, lift = post ? plate * Math.cos(aoa) * (sx.phase === 2 ? .42 - .4 * smooth(0, .4, sx.pt) * (1 - low) : .42) : clamp(slope * al, -gm * .4, gm) * (this.wing ? .10 : dying ? .45 : 1 - this.mush * .7), n = lift / GRAV, load = smooth(.70, 1, aa / aMax); // load: how close the wing is to letting go. plate: past its stall a wing is a flat board, pushed square to itself. Part of that lifts, the rest stops the jet
    A.crossVectors(this.right, D).normalize().multiplyScalar(lift * PS); A.addScaledVector(this.right, -clamp(beta * slope * .45, -40, 40) * PS);
    const wave = lerp(lerp(.6, this.peak, smooth(.88, 1.05, M)), 1, smooth(1.2, s.vmax / MACH, M)), induced = s.ki * .6 * n * n / Math.max(qd, .14) * (snap ? .4 : surge ? .5 : 1) * (1 + 1.6 * load); // the price of lift: it grows with the square of the G, explodes when slow, and again when the air starts to tear off the wing
    const drag = this.cd0 * wave * (s.swing ? 1 + .55 * (1 - sw) * smooth(.4, .75, M) : 1) * qd + induced + (!post && aa > aMax ? 60 * qd * (aa - aMax) : 0) + (c.brake ? 7 * qd + 1 : 0) + (this.wing ? 3.4 * qd : 0); const dragPS = drag * PS;
    if (post && sp > 78) A.addScaledVector(D, -(plate * Math.sin(aoa) * PS * .5 + real * (dodge ? .78 : .45) * Math.sin(aoa) ** 2));
    const ab = (c.boost || surge || dash) && !dying, dry = c.thr === null ? clamp(this.cd0 * wave * qd + (c.speed - sp) * .35, s.idle, this.mil) : s.idle + (this.mil - s.idle) * c.thr, thrust = dying ? 1 : ab ? s.ab : c.brake ? s.idle : dry; this.power = thrust / s.ab;
    // The scramjet: past full throttle it takes over from the afterburner and pushes evenly all the way to Mach 10 in about ten seconds. Ease off, and the air brakes the jet hard until it is a fighter again.
    let free = 1; if (s.hyper) {
      const hy = s.hyper, c0 = real / Math.max(this.mach, .01), m0 = hy.from * c0, m1 = hy.top * c0, lit = ab && !post && !this.stall; this.ram = clamp(this.ram + (lit && real > hy.on * c0 ? dt / 1.1 : -dt * 2), 0, 1); this.hyp = dying ? 0 : clamp((real - m0) / (m1 - m0), 0, 1);
      const over = Math.max(this.ram, smooth(m0, m0 * 1.06, real)); free = 1 - over; if (over > 0) A.addScaledVector(D, over * (lit ? (m1 - m0) / 9 * this.ram * clamp((m1 - real) / (60 * c0 / 330) / 3, -1, 1) : -clamp(real - m0, 0, 1e4) * (c.brake ? .62 : .40) - (real > m0 ? 22 : 0)));
      if (you && (this.hyp > .004 || this.ram > .1)) G.shake = Math.max(G.shake, .16 * this.ram + .62 * smooth(0, .9, this.hyp) * (.55 + .45 * this.ram));
    }
    A.addScaledVector(D, -dragPS * free); A.addScaledVector(this.fwd, free * thrust * PS * (s.hyper && ab ? 1.35 : 1) * (dash ? 1.7 : surge ? 1.55 : this.quietT > 0 && s.ability.id === 'ambush' ? 1.3 : 1) * Math.pow(rho, .72) * (post ? sx.phase === 2 ? .66 - .4 * smooth(0, .4, sx.pt) * (1 - low) : .66 : 1)); A.y -= GRAV * PS; if (surge) A.addScaledVector(D, GRAV * PS * 1.3 * D.y); // height is energy: a climb spends speed, a dive buys it back
    if (dying) { const h = Math.exp(-dt * .10); v.x *= h; v.z *= h; if (this.wing && v.y > -20) A.y -= 5; }
    const rough = dying ? 0 : this.rough = bumps(this.pos); if (rough > .02) { const t = this.age * 1.0 + (this.gust ??= Math.random() * 99); A.y += (Math.sin(t * 2.3) + Math.sin(t * 5.7 + 1.3) * .7 + Math.sin(t * 13.1) * .35) * rough * 6.5; A.addScaledVector(this.right, Math.sin(t * 1.7 + 2) * rough * 3); this.omega.z += Math.sin(t * 3.9 + .7) * Math.sin(t * 1.1) * rough * dt * 1.5; this.omega.x += Math.sin(t * 4.7) * rough * dt * .30; } // gusts
    v.addScaledVector(A, dt); this.pos.addScaledVector(v, dt);
    this.acc = (this.acc || 0) + (A.dot(D) - (this.acc || 0)) * damp(4, dt); this.speed = real; this.aoa = aoa; const felt = post ? plate / GRAV * .95 + .5 : held * carry / Math.max(carry, .001) + (n - slope * trim / GRAV) * .92; this.g += (clamp(felt, -9, 16) - this.g) * damp(7, dt);
    this.heat += ((s.noAB ? .2 + this.power * .35 : ab || snap ? 1 : .08 + this.power * .72) - this.heat) * damp(ab ? 5 : 2.6, dt);
    if (post) this.mush = 1 - low; else this.mush = Math.max(0, this.mush - dt * .9); // out of the stall: the wing needs a moment to take the weight again
    if (sx && (sx.t -= dt) <= 0) this.special = null;
  }
  /** Vertical flight on the lift fan and the swivelled nozzle. c.hv: turn -1..1, move -1..1 (forward is +), climb -1..1. Flight control keeps it level and on the spot when nothing is asked. */
  hoverFlight(dt) {
    const c = this.ctl, h = c.hv || { turn: 0, move: 0, climb: 0 }, v = this.vel, ground = heightAt(this.pos.x, this.pos.z), floor = Math.max(ground, 0), feet = this.model.feet, agl = this.pos.y - floor - feet;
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
    this.off += dt; if (this.rwy) this.taxi(dt); else if (vt && (this.hovering || this.hover > 0) && !this.dying) { this.hoverFlight(dt); if (!this.alive) return; if (this.hover === 0 && !this.hovering) this.omega.set(0, 0, 0); } else { const n = dt > .022 ? 2 : 1; for (let i = 0; i < n; i++) this.physics(dt / n); }
    for (const k of ['shield', 'cmT', 'wasHit', 'abilityCd', 'dodgeCd', 'slip', 'cueT', 'scanT', 'quietT', 'jamT', 'swatT']) this[k] = Math.max(0, (this[k] || 0) - dt); this.sat = Math.max(0, this.sat - dt * .42); this.age += dt;
    if (this.spec.swing) { const d = this.special?.id === 'dash', w = d ? 1 : this.rwy || this.off < 9 || this.dying ? 0 : smooth(.82, 1.22, this.mach); this.sweep += clamp(w - this.sweep, -dt * .45, dt * (d ? 1.6 : .45)); } // the wings follow the speed
    if (this.special?.id === 'dash' && (this.special.cm -= dt) < 0) { this.special.cm = 1.5; G.weapons.curtain(this, 12); }
    if (this.isPlayer) this.strain(dt);
    const ground = surfaceAt(this.pos.x, this.pos.z), low = this.pos.y - ground;
    { const down = this.rwy || (this.off < 6 && low < 26) || (this.hover > .35 && low < 90) ? 1 : 0; if (down || this.gearK > 0) { this.gearK = clamp(this.gearK + (down ? dt / 1.8 : -dt / 2.4), 0, 1); this.model.gear(this.gearK, SKY.t.night); } } // the gear looks after itself
    if (this.off < 6 && this.gearK > .3 && !this.rwy && low < this.model.feet && waterAt(this.pos.x, this.pos.z) === false) { this.pos.y = ground + this.model.feet; if (this.vel.y < 1) this.vel.y = 1; } // a wheel may still touch while it climbs away
    if (!this.rwy && !(this.off < 6 && this.gearK > .3) && this.pos.y < ground + (this.hover > 0 ? 0 : 3 + canopyAt(this.pos.x, this.pos.z))) return this.crash(ground); if (hitsBuilding(this.pos, 2)) return this.crash(this.pos.y);
    this.sync(); const near = G.camera.position.distanceTo(this.pos); this.model.lod(near); const c = this.ctl, sx = this.special;
    if (near < 2500) this.model.pose(sx ? { ...c, pitch: sx.id !== 'snap' ? (sx.phase < 2 ? 1 : -1) : 1 } : c, this.heat, this.aoa, this.rwy ? STILL : this.spec.tv, this.hover, this.sweep);
    if (this.plasma) { this.model.hyper(smooth(0, .7, this.hyp)); this.plasma.update(dt); } this.vapor.update(dt, near); this.smoke(near, dt); if (!this.dying && !this.rwy) G.weapons.guard(this, dt); this.boom(near, dt);
    if (this.dying > 0) { this.dying -= dt; if (this.dying <= 0) this.destroy(); }
  }
  /** What G does to the crew and the airframe. */
  strain(dt) {
    const s = this.spec, g = this.g; if ((this.calm = (this.calm || 0) + dt) > 8) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * .02 * dt); // slow field repair
    // Pulling hard for seconds on end slowly blurs the picture and drains its colour. It clears within a second or two of easing off, and does nothing else.
    this.gStrain = clamp(this.gStrain + (g > 7 ? Math.min(.16, .05 + (g - 7) * .035) : -.6) * dt, 0, 1); this.tunnel = smooth(.30, 1, this.gStrain);
    const buffet = clamp((Math.abs(this.aoa) / s.aMax - .7) * .4, 0, .2) * clamp(this.ias / 200, .2, 1) + clamp((g - 7) * .015, 0, .06) + (this.ctl.boost ? .05 : 0) + (this.stall ? .42 : 0) + (s.swing && !this.rwy && this.special?.id !== 'dash' ? .16 * smooth(500, 120, this.pos.y - surfaceAt(this.pos.x, this.pos.z)) * smooth(.75, 1.2, this.mach) * (1 - this.sweep * .5) : 0) + smooth(.94, 1, this.mach) * smooth(1.07, 1, this.mach) * .22; if (buffet > .02) G.shake = Math.max(G.shake, buffet);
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
    const t = this.model.tear(side); t.free && (this.freeWing = t.free); t.root.position.copy(this.root.position); t.root.quaternion.copy(this.root.quaternion); G.fx.wreckage(t.root, V.copy(this.vel).multiplyScalar(.86).addScaledVector(this.right, side * rand(12, 26)).addScaledVector(this.up, rand(6, 22)), side); X.copy(this.right).multiplyScalar(side * this.model.wing.root * 1.4 * this.root.scale.x).add(this.pos); G.fx.explode(X, 9, { vel: this.vel, debris: 14, jet: true, mine: !!this.hitBy?.isPlayer || this.isPlayer }); G.fx.sparks(X, 24, 60, 1);
    if (this.isPlayer) { say('WING GONE, NO CONTROL', 'bad'); G.shake = 2; G.audio?.tear(); } this.credit(); return true;
  }
  damage(n, src) {
    if (!this.alive || this.shield > 0 || (this.isPlayer && G.mode !== 'play')) return false; if (this.isPlayer) n *= (.34 + .08 * (G.mission?.tier || 4)) * S.hurt; this.hp -= n; this.hurtBy(n, src);
    if (this.dying) return true; if (this.hp <= 0) { this.credit(); const r = Math.random(); if (r < .4) this.destroy(); else if (r < .7) { this.credited = true; this.loseWing(Math.random() < .5 ? -1 : 1, src); } else this.fall(src); }
    return true;
  }
  /** What every hit does besides taking strength away. */
  hurtBy(n, src) { this.wasHit = .5; this.calm = 0; if (src) this.hitBy = src; if (this.isPlayer) { G.hurt = Math.min(1, (G.hurt || 0) + n / 45); G.shake = Math.max(G.shake, Math.min(1.4, n / 34)); if (n > 14) G.audio?.struck(); else G.audio?.clank(); buzz(Math.min(120, 20 + n * 3)); if (this.hp < this.maxHp * .4) G.audio?.caution('damage'); } }
  /** Burning and out of control, all the way down. */
  fall(src) { if (this.dying) return; if (src) this.hitBy = src; this.credit(); this.dying = 90; this.spin = rand(-3, 3); this.special = null; this.hovering = false; G.fx.explode(this.pos, 13, { vel: this.vel, debris: 6, jet: true, mine: !!this.hitBy?.isPlayer || this.isPlayer }); if (this.isPlayer) { say('ON FIRE, NO CONTROL', 'bad'); G.shake = 1.6; } }
  credit() { const s = this.hitBy; if (this.credited) return; this.credited = true; if (this.isPlayer) say(`SHOT DOWN BY ${s?.label || 'GROUND FIRE'}`, 'bad'); G.mission?.killed(this, s); }
  crash(y) { this.pos.y = y + 3; if (this.isPlayer && this.hp > 0) say(waterAt(this.pos.x, this.pos.z) ? 'CRASHED INTO THE WATER' : 'IMPACT WITH TERRAIN', 'bad'); if (!this.credited && (this.wasHit || !this.isPlayer)) this.credit(); this.destroy(true); }
  destroy(ground = false) {
    if (!this.alive) return; this.alive = false; this.show(false); this.vapor.stop(); if (this.dt) { G.trails.close(this.dt); this.dt = null; } this.hp = 0;
    if (this.isPlayer) buzz([200, 60, 300]); G.fx.explode(this.pos, ground ? 34 : 25, { vel: ground ? null : this.vel, ground, debris: 22, ring: ground, jet: true, mine: !!this.hitBy?.isPlayer || this.isPlayer }); if (ground) G.fx.column(this.pos, 12, 60); if (this.isPlayer) G.onPlayerDown?.();
  }
  dispose() { this.rwy = null; this.alive = false; this.freeWing?.(); this.vapor.stop(); if (this.dt) G.trails.close(this.dt); G.scene.remove(this.root); }
}
/** Autopilot shared by the aim circle and the AI: rolls the lift vector onto a world direction and pulls. */
export function steer(p, dir, gain = 1, carry = 1) {
  L.copy(dir).applyQuaternion(Q.copy(p.quat).invert()); const off = Math.acos(clamp(-L.z, -1, 1)), c = p.ctl;
  N.copy(p.sag).applyQuaternion(Q).multiplyScalar(-carry); const want = Math.max(Math.min(1, off * 3.4 * gain) * p.turnA, 1), k = Math.hypot(L.x, L.y) / want; // the lift has to hold the jet up as well as turn it: a gentle turn needs a gentle bank, a hard one stands it on its wing
  const bank = Math.atan2(p.right.y, p.up.y), turn = Math.atan2(L.x + N.x * k, L.y + N.y * k + .06 + (L.y > 0 ? .05 : 0)), agg = clamp((off - .015) / .13, 0, 1);
  const level = Math.abs(p.fwd.y) > .94 ? 0 : bank; const err = level * (1 - agg) + turn * agg;
  c.roll = clamp(err * 1.8 * gain + p.omega.z * .17, -1, 1);
  const el = L.z < 0 ? Math.atan2(L.y, -L.z) : 1.5; const align = agg > .6 ? clamp(Math.cos(turn) * 1.2, .06, 1) : 1;
  c.over = clamp((el * 3.4 * align * gain - 1.4) / .3, 0, 1); c.pitch = clamp((el * 3.4 * align - p.omega.x * .35) * gain + clamp(N.y / Math.max(p.turnA, 20), -.1, .5), -.65, 1); c.yaw = clamp(Math.atan2(L.x, Math.max(-L.z, .2)) * 2.2, -1, 1) * (1 - agg * .6);
  return off;
}
/** A Darkstar crosses the whole area in fifteen seconds, so it gets a lot more room. */
export const outOfBounds = (p, fast) => reach(p) > WORLD.limit * (fast ? 2.3 : 1) || p.y > WORLD.ceiling * (fast ? 1.7 : 1);
/** How far away `p` can lock `t` with weapon `w`. Stealth shrinks radar range; infrared seekers see hot, afterburning tails further and cold noses less, and lose reach in bad weather. */
export function lockRange(p, w, t) {
  if (w.cls === 'ground') return w.laser ? w.range * Math.max(.3, clearAir(p.pos, t.pos)) : w.range; /* a laser spot needs clear air, satellites do not */ if (w.cls === 'ir') { const air = clearAir(p.pos, t.pos); if (!t.fwd) return w.range * (t.strategic ? .8 : .7) * air; const tail = V.copy(t.pos).sub(p.pos).normalize().dot(t.fwd); return w.range * clamp(.5 + t.heat * .4 + tail * .22, .4, 1.15) * (1 + (t.hyp || 0) * 1.5) * air * (t.spec.dark ? .6 : 1) * (t.quietT > 0 ? .5 : 1); } // fog, rain and cloud swallow heat
  const r = w.range * Math.min(1.25, (p.spec.radar || 1) * (p.scanT > 0 ? 1.4 : 1)); if (!t.spec) return Math.min(w.range, r * (t.strategic ? .8 : .5)); return Math.min(w.range * 1.15, r * Math.min(1.1, signature(t, p.pos) * 1.25)); // a missile seeker suffers from stealth like any other radar
}
