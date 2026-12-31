import * as THREE from 'three';
import { G, clamp, damp, lerp, enemiesOf, say, UP } from '../core/state.js';
import { WEAPONS, MACH } from '../config.js';
import { Aircraft, steer, outOfBounds, lockRange } from './aircraft.js';
import { surfaceAt } from '../world/terrain.js';

const V = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), T = [];
/** Turns input into flight commands, manages locks and the chase camera. */
export class Player {
  constructor() { this.aim = new THREE.Vector3(0, 0, -1); this.camDir = new THREE.Vector3(0, 0, -1); this.camUp = new THREE.Vector3(0, 1, 0); this.slot = 0; this.lock = 0; this.target = null; this.view = 0; this.fov = 62; this.lead = null; this.threats = []; this.deadT = 0; this.thr = .5; this.heat = { a: new THREE.Vector4(), b: new THREE.Vector4(), r: new THREE.Vector4() }; }
  deploy(id, loadout) {
    if (this.p) { this.p.dispose(); G.aircraft.splice(G.aircraft.indexOf(this.p), 1); } const p = this.p = G.player = new Aircraft(id, 0, true, loadout); p.label = 'YOU'; G.aircraft.unshift(p);
    const x = -4300, z = -300; p.spawn(V.set(x, surfaceAt(x, z) + 1150, z), D.set(1, .02, -.12).normalize()); this.aim.copy(p.fwd); this.camDir.copy(p.fwd); this.camUp.copy(UP); this.slot = 0; this.lock = 0; this.target = null; this.deadT = 0; this.oob = 0; this.view = 0; this.thr = this.thrFor(p.spec.cruise); this.stallMsg = 0; this.cam(0, true);
  }
  get weapon() { return WEAPONS[this.p.weapons[this.slot].id]; }
  /** Dry throttle runs from loiter speed to vmil. Past the stop is afterburner. */
  range() { const s = this.p.spec; return [s.cruise * .55, s.vmil * 1.01]; }
  thrFor(v) { const [a, b] = this.range(); return clamp((v - a) / (b - a), 0, 1); }
  update(dt, a) {
    const p = this.p, c = p.ctl; if (!p.alive) { this.deadT += dt; return; }
    // ---- steering: move an aim point, the autopilot flies the jet to it. Keys take direct control.
    const manual = a.pitch || a.roll; W.crossVectors(this.camDir, this.camUp).normalize(); V.crossVectors(W, this.camDir).normalize(); const sens = .0016 * (this.fov / 62);
    // Stick up moves the aim point up. G.invert switches to flight-stick style (pull back to climb).
    const yaw = -a.mx * sens - a.stickX * dt * 1.5, pit = -a.my * sens + a.stickY * dt * 1.25 * (G.invert ? 1 : -1);
    if (yaw || pit) { this.aim.applyAxisAngle(V, yaw); this.aim.applyAxisAngle(W, pit); this.aim.normalize(); }
    const cobra = p.special?.id === 'cobra', lim = this.aim.angleTo(p.fwd); if (lim > 1.15 && !cobra) this.aim.lerp(p.fwd, 1 - 1.15 / lim).normalize(); if (Math.abs(this.aim.y) > .985) { this.aim.y = Math.sign(this.aim.y) * .985; this.aim.normalize(); }
    if (manual) { c.pitch += (a.pitch - c.pitch) * damp(10, dt); c.roll += (a.roll - c.roll) * damp(10, dt); if (!cobra) this.aim.lerp(p.fwd, damp(9, dt)).normalize(); } else steer(p, this.aim, 1.1); if (a.yaw) c.yaw = a.yaw; else if (manual) c.yaw = 0;
    if (a.thrSet !== undefined) this.thr = a.thrSet; this.thr = clamp(this.thr + (a.thr || 0) * dt * .6, 0, 1); const [lo, hi] = this.range();
    c.boost = !!(a.boost || a.burner); c.brake = !!a.brake && !c.boost; c.speed = lerp(lo, hi, this.thr);
    if (a.ability) { const r = p.useAbility(); if (r) say(r, 'warn'); else if (r === null) { say(p.spec.ability.name, 'good'); G.audio?.whoosh(); } }
    // ---- edge of the theater
    if (outOfBounds(p.pos)) { this.oob += dt; if (this.oob > 6) { D.set(-p.pos.x, 0, -p.pos.z).normalize(); D.y = p.pos.y > 8000 ? -.4 : 0; this.aim.lerp(D.normalize(), damp(2, dt)).normalize(); } } else this.oob = 0;
    // ---- weapons
    const n = p.weapons.length; if (a.slot !== undefined && a.slot < n) this.swap(a.slot); if (a.next) this.swap((this.slot + 1) % n); if (a.prev) this.swap((this.slot + n - 1) % n);
    this.targets(dt, a.target); const w = this.weapon; this.leadPoint();
    if (a.gun) { let aim = null; if (this.lead) { V.copy(this.lead).sub(p.pos).normalize(); if (V.angleTo(p.fwd) < .045) aim = V.clone(); } if (!G.weapons.gun(p, dt, aim) && p.gun.jam) G.audio?.every('jam', .25, () => G.audio.tone(200, .05, .05)); }
    const locked = this.lock >= 1 && this.target; this.noLock = Math.max(0, (this.noLock || 0) - dt);
    if (w.dumb) { if (a.fire) G.weapons.fire(p, this.slot, w.turn && locked ? this.target : null); }
    else if (a.firePress || (a.fire && w.multi && locked)) {
      if (p.weapons[this.slot].n < 1) { if (a.firePress) G.audio?.tone(240, .08, .05); } else if (locked) { if (G.weapons.fire(p, this.slot, this.target) && w.multi) this.ripple(w); } else if (a.firePress) { this.noLock = 1; G.audio?.tone(300, .1, .05); }
    }
    if (a.flare && G.weapons.flare(p)) say('FLARES AWAY'); if (a.view) this.view = (this.view + 1) % 3; this.look = a.look;
    p.update(dt); G.weapons.cool(p, dt); G.weapons.reload(p, dt); if (!p.alive) return;
    // ---- radar warning. A Su-57 tracking you with its infrared sensor gives no warning until it fires.
    this.threats.length = 0; for (const m of G.missiles) if (m.alive && m.target === p && !m.decoy) this.threats.push({ e: m, level: 2 });
    for (const e of G.aircraft) if (e.alive && e.pilot?.tgt === p && e.pilot.lock > .12 && (!e.pilot.silent || p.spec.das)) this.threats.push({ e, level: 1 }); for (const g of G.ground) if (g.alive && g.target === p && g.lock > .1) this.threats.push({ e: g, level: 1 });
    this.rwr = this.threats.some(t => t.level === 2) ? 2 : this.threats.length ? 1 : 0; G.audio?.rwr(this.rwr); if (w.lock && this.target) G.audio?.lockTone(this.lock, w.seeker);
  }
  swap(i) { if (i === this.slot) return; const k = this.weapon.kind; this.slot = i; this.lock = Math.min(this.lock, .4); if (this.weapon.kind !== k) { this.target = null; this.lock = 0; } G.audio?.click(); }
  /** After releasing a small bomb, move on to the nearest target that has none on its way, keeping the lock. */
  ripple(w) { const p = this.p, busy = new Set(G.missiles.filter(m => m.owner === p).map(m => m.target)); let b = 1e9, t = null; for (const e of enemiesOf(0, 'ground', T)) { const d = e.pos.distanceTo(p.pos); if (busy.has(e) || d > w.range || V.copy(e.pos).sub(p.pos).angleTo(p.fwd) > w.cone) continue; const k = e.pos.distanceTo(this.target.pos); if (k < b) { b = k; t = e; } } if (t) this.target = t; }
  score(e) { const p = this.p, d = e.pos.distanceTo(p.pos); V.copy(e.pos).sub(p.pos).divideScalar(d); const a = V.angleTo(this.aim); return (a > 1.25 && !(p.cueT > 0)) || d > 15000 ? 1e9 : a * (p.cueT > 0 ? 2500 : 9000) + d * .7 + (e.kind === 'msl' ? 700 : 0) + (e.dying ? 6000 : 0); }
  targets(dt, cycle) {
    const p = this.p, w = this.weapon, list = enemiesOf(0, w.kind, T); if (this.target && (!this.target.alive || this.target.pos.distanceTo(p.pos) > 16000)) { this.target = null; this.lock = 0; }
    if (cycle || !this.target) { const s = list.map(e => [this.score(e), e]).filter(q => q[0] < 1e9).sort((x, y) => x[0] - y[0]).map(q => q[1]); if (cycle && s.length) { const i = s.indexOf(this.target); this.target = i === 0 ? s[1] || s[0] : s[0]; if (i > 0) this.target = s[(i + 1) % s.length]; this.lock = 0; G.audio?.click(); } else if (!this.target) this.target = s[0] || null; }
    const t = this.target; if (!t || !w.lock) { this.lock = 0; return; } const d = t.pos.distanceTo(p.pos), ang = V.copy(t.pos).sub(p.pos).angleTo(p.fwd), cue = p.cueT > 0 && w.kind === 'air'; this.reach = lockRange(p, w, t); this.dist = d; this.inRange = d < this.reach; this.inEnv = this.inRange && (ang < w.cone || cue);
    this.lock = clamp(this.lock + (this.inEnv ? dt / w.lock * (p.spec.track || 1) * (cue ? 1.6 : 1) : -dt * 1.6), 0, 1);
  }
  leadPoint() { // where to put the gun cross to hit the current target
    this.lead = null; const t = this.target, p = this.p; if (!t) return; const d = t.pos.distanceTo(p.pos); if (d > 2400) return; const rk = this.weapon.dumb, s = rk ? 760 + p.speed * .2 : p.spec.gun.speed; let tt = d / s; const l = (this.leadV ??= new THREE.Vector3());
    for (let i = 0; i < 2; i++) { l.copy(t.pos); if (t.vel) l.addScaledVector(t.vel, tt); if (!rk) l.addScaledVector(p.vel, -tt); tt = l.distanceTo(p.pos) / s; } l.y += 4.9 * tt * tt; this.lead = l;
  }
  cam(dt, snap = false) {
    const c = G.camera, p = this.p, M = p.speed / MACH; this.fov = lerp(this.fov, !p.alive ? 60 : p.ctl.boost ? 72 : p.ctl.brake ? 56 : 61 + clamp(M - .8, 0, 1) * 6, damp(2.6, dt)); const narrow = c.aspect < 1 ? 1.25 : 1; if (Math.abs(c.fov - this.fov * narrow) > .02) { c.fov = this.fov * narrow; c.updateProjectionMatrix(); }
    if (!p.alive) { const t = this.deadT * .25; V.set(Math.cos(t) * 130, 55, Math.sin(t) * 130).add(p.pos); V.y = Math.max(V.y, surfaceAt(V.x, V.z) + 20); c.position.lerp(V, snap ? 1 : damp(1.6, dt)); c.up.copy(UP); c.lookAt(p.pos); this.shake(dt); return; }
    const k = snap ? 1 : damp(7, dt); this.camDir.lerp(this.aim, k).normalize(); W.copy(UP).lerp(p.up, Math.abs(this.camDir.y) > .9 ? .5 : .12).normalize(); this.camUp.lerp(W, snap ? 1 : damp(3, dt)).normalize();
    D.copy(this.camDir); if (this.look) D.copy(p.fwd).negate(); const big = p.model.length / 33;
    if (this.view === 2) { V.set(0, p.id === 'a10' ? 2.75 : 2.35, -p.model.length * (p.id === 'a10' ? .27 : .25)).applyQuaternion(p.quat).add(p.pos); c.position.copy(V); c.up.copy(p.up); c.lookAt(V.add(this.look ? D : p.fwd)); }
    else { const back = (this.view ? 24 : 38) * big + (p.ctl.boost ? 5 : 0) + (p.special ? 7 : 0), up = (this.view ? 5 : 8.6) * big; this.dist2 = lerp(this.dist2 ?? back, back, snap ? 1 : damp(3, dt)); c.position.copy(p.pos).addScaledVector(D, -this.dist2).addScaledVector(this.camUp, up); const g = surfaceAt(c.position.x, c.position.z) + 5; if (c.position.y < g) c.position.y = g; c.up.copy(this.camUp); c.lookAt(V.copy(p.pos).addScaledVector(D, 400).addScaledVector(this.camUp, up * .7)); }
    this.shake(dt);
  }
  /** Screen-space capsules behind the nozzles, for the heat shimmer. */
  shimmer() {
    const p = this.p, h = this.heat, c = G.camera, e = p.model.exits; if (!p.alive || this.view === 2) { h.r.x = 0; return h; } const pr = (o, z) => { V.copy(o); V.z += z; V.applyQuaternion(p.quat).add(p.pos).project(c); return [V.x * .5 + .5, V.y * .5 + .5, V.z]; };
    for (const [i, k] of [[0, h.a], [1, h.b]]) { const x = e[i] || e[0], a = pr(x, 0), b = pr(x, 15 + p.heat * 12); k.set(a[0], a[1], b[0], b[1]); } const d = c.position.distanceTo(p.pos); h.r.set(clamp(p.heat * 1.2, 0, 1), 1.9 / d / Math.tan(c.fov * .00873), .0007, d + 18); return h;
  }
  shake(dt) { const s = G.shake; if (s > .001) { const c = G.camera, t = G.time * 38; c.rotateX((Math.sin(t * 1.1) + Math.sin(t * 2.3)) * s * .006); c.rotateY((Math.sin(t * 1.7 + 1) + Math.sin(t * .9)) * s * .006); c.rotateZ(Math.sin(t * 1.3 + 2) * s * .009); c.position.addScaledVector(c.up, Math.sin(t * 1.9) * s * .35); } G.shake = Math.max(0, s - dt * (1.1 + s)); G.blurKick = Math.max(0, G.blurKick - dt * 1.6); }
}
