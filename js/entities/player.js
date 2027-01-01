import * as THREE from 'three';
import { G, clamp, damp, lerp, enemiesOf, say, UP } from '../core/state.js';
import { WEAPONS, WORLD, PACE } from '../config.js';
import { Aircraft, steer, outOfBounds, lockRange } from './aircraft.js';
import { surfaceAt, lineOfSight } from '../world/terrain.js';
import { knows } from './sensors.js';
import { MAP } from '../world/maps.js';
import { S, buzz } from '../core/settings.js';

const V = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), R = new THREE.Vector3(), U2 = new THREE.Vector3(), T = [];
const LET_GO = .10; // on a touch screen the circle springs back to this close to the nose when the finger lifts, so the jet stops turning
const CIRCLE = .50; // how far from the crosshair the aim circle can go, in radians
/** Turns input into flight commands, manages locks, warnings and the chase camera.
 *  The crosshair is the nose of the jet and never leaves the centre of the screen. A swipe moves the aim circle; the jet banks and pulls until the nose gets there.
 *  While a finger is down the circle keeps its place on the screen, so holding it off-centre keeps the turn going. After you let go it comes back to the nose: small corrections are finished, big turns stop. */
export class Player {
  constructor() { this.aim = new THREE.Vector3(0, 0, -1); this.lag = new THREE.Vector3(0, 0, -1); this.camDir = new THREE.Vector3(0, 0, -1); this.camUp = new THREE.Vector3(0, 1, 0); this.tilt = new THREE.Vector3(0, 1, 0); this.heave = 0; this.off = { x: 0, y: 0 }; this.slot = 0; this.lock = 0; this.target = null; this.view = 0; this.fov = 60; this.lead = null; this.threats = []; this.deadT = 0; this.thr = .7; this.heat = { a: new THREE.Vector4(), b: new THREE.Vector4(), r: new THREE.Vector4() }; }
  deploy(id, loadout, { pos, dir, speed, rwy }) {
    this.remove(); const p = this.p = G.player = new Aircraft(id, 0, true, loadout); p.label = 'YOU'; G.aircraft.unshift(p); if (rwy) p.spawnGround(rwy); else p.spawn(pos, dir, speed);
    this.sinkS = this.sink = 99; this.sinkT = 0;
    this.aim.copy(p.fwd); this.lag.copy(p.fwd); this.camDir.copy(p.fwd); this.camUp.copy(UP); this.slot = 0; this.lock = 0; this.target = null; this.deadT = 0; this.oob = 0; this.view = S.view; p.show(this.view !== 2); this.off.x = this.off.y = 0; this.eye = null; this.sink = 99; this.thr = rwy ? 0 : .75; this.said = {}; this.gunT = null; this.wasRwr = 0; this.cam(0, true);
  }
  remove() { if (!this.p) return; this.p.dispose(); const i = G.aircraft.indexOf(this.p); if (i >= 0) G.aircraft.splice(i, 1); this.p = G.player = null; }
  get weapon() { return WEAPONS[this.p.weapons[this.slot].id]; }
  /** Right and up of the camera, which looks exactly along the nose. */
  frame() { R.crossVectors(this.camDir, this.camUp).normalize(); U2.crossVectors(R, this.camDir).normalize(); }
  steerInput(dt, a) {
    const p = this.p, c = p.ctl, sx = p.special; this.frame();
    if (sx?.flip) this.flipped = sx.flip; else if (this.flipped && !sx) { this.aim.copy(p.fwd); this.off.x = this.off.y = 0; if (this.flipped.alive && this.weapon.kind === 'air') { this.target = this.flipped; if (this.target.pos.distanceTo(p.pos) < lockRange(p, this.weapon, this.target)) this.lock = 1; } this.flipped = null; } /* out of the flip: nose on the enemy, already locked */
    const k = this.fov * .01745 / innerHeight * S.sens / 100, inv = S.invert ? -1 : 1, stick = a.stickX || a.stickY;
    const place = () => { const l = Math.hypot(this.off.x, this.off.y); if (l > CIRCLE) { this.off.x *= CIRCLE / l; this.off.y *= CIRCLE / l; } this.aim.copy(this.camDir).addScaledVector(R, Math.tan(this.off.x)).addScaledVector(U2, Math.tan(this.off.y)).normalize(); };
    const read = () => { const z = Math.max(this.aim.dot(this.camDir), .05); this.off.x = Math.atan2(this.aim.dot(R), z); this.off.y = Math.atan2(this.aim.dot(U2), z); };
    if (p.rwy) { // on the wheels: sideways steers the nose wheel, back lifts the nose
      if (stick) { this.off.x = a.stickX * CIRCLE; this.off.y = -a.stickY * CIRCLE * inv; } else if (a.drag || a.mx || a.my) { this.off.x += (a.drag ? a.dx : a.mx) * k * 1.5; this.off.y -= (a.drag ? a.dy : a.my) * k * 1.5 * inv; } if (!a.drag && !stick) { const f = 1 - damp(a.mx || a.my ? 0 : G.input?.touch ? 7 : 1.6, dt); this.off.x *= f; this.off.y *= f; } this.off.y = Math.max(this.off.y, -.06); place();
      const dz = v => Math.abs(v) < .06 ? 0 : (v - Math.sign(v) * .06) / .94; c.steer = clamp(dz(this.off.x / CIRCLE) + (a.roll || 0) + (a.yaw || 0), -1, 1); c.pull = clamp(dz(this.off.y / CIRCLE) * 2.4 + Math.max(0, a.pitch || 0), 0, 1); c.pitch = c.pull; c.roll = 0; c.yaw = c.steer; c.over = 0; this.dragging = a.drag; return;
    }
    if (p.hovering) { // hover: the circle is a lever. Sideways turns, up and down moves forward and back, the throttle climbs and sinks around its middle.
      if (stick) { this.off.x = a.stickX * CIRCLE; this.off.y = -a.stickY * CIRCLE; } else if (a.drag || a.mx || a.my) { this.off.x += (a.drag ? a.dx : a.mx) * k * 1.5; this.off.y -= (a.drag ? a.dy : a.my) * k * 1.5; } if (!a.drag && !stick) { const f = 1 - damp(a.mx || a.my ? 0 : G.input?.touch ? 7 : 1.2, dt); this.off.x *= f; this.off.y *= f; } place(); const dz = v => Math.abs(v) < .09 ? 0 : (v - Math.sign(v) * .09) / .91, u = this.thr * 2 - 1;
      c.hv = { turn: clamp(dz(this.off.x / CIRCLE) + (a.roll || 0), -1, 1), move: a.brake ? 0 : clamp(dz(this.off.y / CIRCLE) - (a.pitch || 0), -1, 1), climb: Math.abs(u) < .14 ? 0 : (u - Math.sign(u) * .14) / .86 }; c.pitch = c.roll = 0; this.dragging = a.drag; return;
    }
    if (p.off < 5 && !p.dying) { if (stick || a.drag || a.mx || a.my || a.pitch || a.roll) { if (p.off > .5) this.climb = false; } else if (p.off < .1) this.climb = true; } else this.climb = false; // hands off after take-off: climb away straight ahead
    if (sx?.id === 'surge' && sx.t > 3.5) { W.copy(p.fwd); W.y = 0; W.normalize(); W.y = 1.9; this.aim.lerp(W.normalize(), damp(7, dt)).normalize(); read(); }
    else if (this.climb) { W.copy(p.fwd); W.y = 0; W.normalize(); W.y = .20; this.aim.lerp(W.normalize(), damp(5, dt)).normalize(); read(); }
    else if (stick) { this.off.x = a.stickX * CIRCLE; this.off.y = -a.stickY * CIRCLE * inv; place(); }
    else if (a.drag) { if (!this.dragging) read(); this.off.x += a.dx * k * 1.5; this.off.y -= a.dy * k * 1.5 * inv; place(); }
    else if (a.mx || a.my) { read(); this.off.x += a.mx * k * .9; this.off.y -= a.my * k * .9 * inv; place(); }
    else if (p.special?.dir) read(); // the circle waits where you were going
    else { const an = this.aim.angleTo(p.fwd), t = G.input?.touch, max = t && !S.hold ? LET_GO : .95; if (an > max) this.aim.lerp(p.fwd, (1 - max / an) * (t ? damp(17, dt) : 1)).normalize(); read(); }
    this.dragging = a.drag; const cobra = p.special?.dir, manual = a.pitch || a.roll;
    if (manual) { c.over = a.pitch > .5 ? 1 : 0; c.pitch += (a.pitch - c.pitch) * damp(10, dt); c.roll += (a.roll - c.roll) * damp(10, dt); if (!cobra) this.aim.lerp(p.fwd, damp(9, dt)).normalize(); } else { this.assist(dt, a); steer(p, this.aim, 1.12); } if (a.yaw) c.yaw = a.yaw; else if (manual) c.yaw = 0;
    if (S.gcas && this.sink < .35 && !p.dying && !p.special) { W.copy(p.fwd); W.y = 0; W.normalize(); W.y = .75; steer(p, W.normalize(), 1.5); c.over = 1; this.saveT = .5; this.aim.lerp(W, damp(6, dt)).normalize(); } else this.saveT = Math.max(0, (this.saveT || 0) - dt); // automatic pull-up
  }
  /** Gun help. Once the gun circle shows, the nose drifts onto it by itself, harder while the trigger is held. It leads the target's turn, and lets go when you clearly steer elsewhere. */
  assist(dt, a) {
    const p = this.p, L = this.lead, t = this.gunT || (a.gun ? this.target : null), q = S.aim / 100; if (!q || !L || !t || p.special || (t.kind === 'ground' && (!a.gun || this.sink < 1.4))) { this.asT = null; this.asK = 0; return; }
    if (this.asT !== t) { this.asT = t; this.asL = L.clone(); this.asR = new THREE.Vector3(); } if (dt > 0) { this.asR.lerp(V.copy(L).sub(this.asL).divideScalar(dt), damp(9, dt)); this.asL.copy(L); } V.copy(L).addScaledVector(this.asR, .17).normalize(); // where the circle will be when the nose gets there
    const ang = V.angleTo(p.fwd), away = V.angleTo(this.aim), hold = a.gun ? 1 : .62, reach = (.20 + .34 * hold) * Math.min(1.25, q), want = Math.min(.94, q * hold) * clamp((reach - ang) / (reach * .5), 0, 1) * clamp((.60 - away) / .28, 0, 1); this.asK = (this.asK || 0) + (want - (this.asK || 0)) * damp(9, dt); if (this.asK > .01) this.aim.lerp(V, this.asK).normalize();
  }
  update(dt, a) {
    const p = this.p, c = p.ctl; if (!p.alive) { this.deadT += dt; return; } this.steerInput(dt, a); if (p.dying) { this.lead = this.target = null; this.threats.length = 0; this.rwr = 0; p.update(dt); return; }
    if (a.thrSet !== undefined) this.thr = a.thrSet; this.thr = clamp(this.thr + (a.thr || 0) * dt * .7, 0, 1); c.boost = !!(a.boost || a.burner) && !p.spec.dark; /* the F-117 has no burner to light */ c.brake = !!a.brake && !c.boost; c.thr = this.thr;
    if (p.rwy) a = { ...a, ability: false, dodge: false, fire: false, firePress: false, gun: false, flare: false };
    if (p.spec.hyper) { const on = p.ram > .5; if (on && !this.wasRam) { say('SCRAMJET LIT', 'warn'); G.audio?.sonic(1); G.blurKick = 1; buzz(120); } this.wasRam = on ? true : p.ram > 0 && this.wasRam; }
    if (a.ability && p.spec.ability.id !== 'none') { const r = p.useAbility(); if (r) say(r, 'warn'); else if (r === null) { const v = p.spec.ability.id === 'vtol'; if (v) { this.thr = p.hovering ? .5 : 1; this.off.x = this.off.y = 0; this.aim.copy(p.fwd); G.input.burner = false; if (p.hovering && !this.said.hover) { this.said.hover = true; say('SWIPE UP: FORWARD  SIDE: TURN  THROTTLE: UP / DOWN', 'warn'); } } say(v ? (p.hovering ? 'HOVER MODE' : 'WINGBORNE FLIGHT') : p.spec.ability.id === 'drones' ? (p.spec.ability.n > 1 ? 'DRONES LAUNCHED' : 'DRONE LAUNCHED') : p.spec.ability.name, 'good'); G.audio?.whoosh(); } }
    if (a.dodge && p.spec.tvc > .5) { const r = p.dodge(); if (r) { this.why = r; this.noLock = .8; G.audio?.no(); } else if (r === null) { this.aim.copy(p.fwd); this.off.x = this.off.y = 0; G.audio?.whoosh(); } }
    if (outOfBounds(p.pos, p.spec.hyper)) { this.oob += dt; if (this.oob > 8) { D.set(MAP.x - p.pos.x, 0, MAP.z - p.pos.z).normalize(); D.y = p.pos.y > WORLD.ceiling * (p.spec.hyper ? 1.7 : 1) ? -.4 : 0; this.aim.lerp(D.normalize(), damp(1.6, dt)).normalize(); } } else this.oob = 0;
    // ---- weapons. A new button selects that weapon; the same button again is the smart lock.
    const n = p.weapons.length; if (a.slot !== undefined && a.slot < n) { if (a.slot === this.slot) this.smartLock(); else this.swap(a.slot); } if (a.next) this.swap((this.slot + 1) % n); if (a.prev) this.swap((this.slot + n - 1) % n); if (a.target) this.smartLock();
    this.track(dt); const w = this.weapon; this.gunSight();
    if (S.autogun && this.gunT && this.lead && this.gunD < 1500 && !p.rwy && this.lead.angleTo(p.fwd) < .05) a.gun = true;
    if (a.gun && !p.spec.gun) { this.why = 'THIS JET HAS NO GUN'; this.noLock = .8; } else if (a.gun) { let aim = null; if (this.lead) { V.copy(this.lead); if (V.angleTo(p.fwd) < .034 + .066 * S.aim / 100) aim = V.clone(); } if (!G.weapons.gun(p, dt, aim) && p.gun.jam) G.audio?.every('jam', .25, () => G.audio.no()); }
    this.fall(w, dt); const salvo = p.spec.salvo && w.kind === 'air', multi = w.multi || salvo || (p.spec.multi && w.type === 'bomb'), locked = this.lock >= 1 && this.target; this.noLock = Math.max(0, (this.noLock || 0) - dt);
    if (w.dumb) { if (a.fire) this.shoot(w, w.g && locked ? this.target : null); }
    else if (a.firePress || (a.fire && multi && locked && !(salvo && this.chased(this.target)))) {
      if (p.weapons[this.slot].n < 1) { if (a.firePress) { G.audio?.no(); this.why = 'RELOADING'; this.noLock = .8; } } else if (locked) { if (this.shoot(w, this.target) && multi) this.ripple(w); } else if (a.firePress) { this.why = !this.target ? 'NO TARGET' : !this.inRange ? 'OUT OF RANGE' : !this.sight ? 'NO LINE OF SIGHT' : 'NOT LOCKED'; this.noLock = 1; G.audio?.no(); }
    }
    if (a.flare) { const r = G.weapons.flare(p); if (r && r !== true) this.judge = { ...r, until: G.time + 2.6 }; else if (r === true) this.judge = null; }
    if (a.view) { this.view = (this.view + 1) % 3; p.show(this.view !== 2); } this.look = a.look; p.update(dt); if (!p.alive) return; if (this.view === 2) p.show(false); G.weapons.cool(p, dt); G.weapons.reload(p, dt); this.warnings(dt, w);
  }
  /** Where an unguided bomb would land if it left now. */
  fall(w, dt) {
    if (w.type !== 'bomb' || !w.dumb || this.p.rwy) { this.impact = null; return; } if ((this.fallT = (this.fallT || 0) - dt) > 0 && this.impact) return; this.fallT = .05; const p = this.p; V.copy(p.pos); W.copy(p.vel).addScaledVector(p.up, -7);
    for (let t = 0; t < 45; t += .2) { W.y -= (t < .4 ? 13 : 9.8) * .2; const s = W.length(); if (s > w.speed) W.setLength(s + (w.speed - s) * .2); V.addScaledVector(W, .2); const g = surfaceAt(V.x, V.z); if (V.y < g) { V.y = g; break; } } (this.impact ??= new THREE.Vector3()).copy(V);
  }
  shoot(w, t) { const m = G.weapons.fire(this.p, this.slot, t); if (m && (w.type === 'bomb' || w.type === 'glide' || w.type === 'cruise')) G.audio?.release(); return m; }
  warnings(dt, w) {
    const p = this.p, A = G.audio; this.threats.length = 0; let tti = 99; // A Su-57 tracking you with its infrared sensor gives no warning until it fires.
    for (const m of G.missiles) if (m.alive && m.target === p && !m.decoy && !m.strategic) { const d = m.pos.distanceTo(p.pos), t = d / Math.max(60, V.copy(m.vel).sub(p.vel).dot(D.copy(p.pos).sub(m.pos).normalize())); m.tti = t; tti = Math.min(tti, t); this.threats.push({ e: m, level: 2, tti: t }); }
    for (const e of G.aircraft) if (e.alive && e.pilot?.tgt === p && e.pilot.lock > .12 && (!e.pilot.silent || p.spec.das)) this.threats.push({ e, level: 1 }); for (const g of G.ground) if (g.alive && g.target === p && g.lock > .1) this.threats.push({ e: g, level: 1 });
    this.rwr = tti < 99 ? 2 : this.threats.length ? 1 : 0; this.tti = tti; A?.rwr(this.rwr, tti); A?.lockTone(w.lock && this.target ? this.lock : 0, w.cls);
    if ((this.sinkT = (this.sinkT || 0) - dt) < 0) { this.sinkT = .08; this.sinkS = this.room(); } else if (this.sinkS < 9) this.sinkS -= dt; const sink = this.sinkS;
    this.sink = p.hover || p.rwy || p.off < 6 ? 99 : sink; this.pull = this.sink < 2.1; if (this.pull) A?.caution('pull'); else if (p.stall) A?.caution('stall'); { const l = this.lock >= 1; if (l && !this.wasLock) buzz(25); this.wasLock = l; }
  }
  /** Seconds left before it is too late to miss the ground, 99 if there is no danger. It plays the rescue through for this jet, at this speed and bank: roll upright, load the wing, then the tightest arc it can pull. */
  room() {
    const p = this.p, v = Math.max(p.speed, 60), f = D.copy(p.vel).divideScalar(v), flat = Math.max(Math.hypot(f.x, f.z), .02), fx = f.x / flat, fz = f.z / flat, g = 9.81 * 1.53, w = Math.max(p.turnA * .88 - g * .9, g * .5) / v, late = .55 + Math.acos(clamp(p.up.y, -1, 1)) / (p.spec.roll * .9), hold = clamp(p.spec.ab / 9.81 * .62 - .12, .08, .8), top = Math.min(hold + .45 * (p.ias / 230) ** 2, .95);
    if (f.y > .05 && p.pos.y - surfaceAt(p.pos.x, p.pos.z) > 400) { const k = v * 4; if (p.pos.y + f.y * k > surfaceAt(p.pos.x + f.x * k, p.pos.z + f.z * k) + 60) return 99; } const dive = Math.asin(clamp(f.y, -1, 1));
    for (const wait of [0, .4, .9, 1.5, 2.3, 3.2]) { let x = p.pos.x, y = p.pos.y, z = p.pos.z, a = dive, t = wait + late; x += f.x * v * t; z += f.z * v * t; y += f.y * v * t - .25 * g * late * late; if (y < surfaceAt(x, z) + 14) return wait; for (let i = 0; i < 7; i++) { const s = Math.max(.35, (top - dive) / w / 7); a = Math.min(a + w * s, top); const c = Math.cos(a) * v * s; x += fx * c; z += fz * c; y += Math.sin(a) * v * s; if (y < surfaceAt(x, z) + 14) return wait; } for (let i = 1; i < 5; i++) { const s = 1.3, b = Math.max(top * (1 - i * .16), hold); x += fx * Math.cos(b) * v * .9 * s; z += fz * Math.cos(b) * v * .9 * s; y += Math.sin(b) * v * .9 * s; if (y < surfaceAt(x, z) + 14) return wait; } } // and on over the next hill, no steeper than this jet can climb
    return 99;
  }
  swap(i) { if (i === this.slot) return; const k = this.weapon.kind; this.slot = i; this.lock = 0; if (this.weapon.kind !== k) this.target = null; if (!this.target) this.target = this.nearest(false); G.audio?.click(); }
  /** Everything the selected weapon could be fired at. Air-to-air weapons may also go after missiles that are coming for you or your side. */
  candidates() { const l = enemiesOf(0, this.weapon.kind, T).filter(e => knows(0, e)); if (this.weapon.kind === 'air') for (const m of G.missiles) if (m.alive && !m.strategic && m.team !== 0 && m.w.kind === 'air' && m.target && (m.target.isPlayer || m.target.team === 0)) l.push(m); return l; }
  nearest(strict) { const p = this.p, w = this.weapon, cone = p.cueT > 0 ? 3.2 : Math.max(w.cone, .9); let b = 1e9, t = null; for (const e of this.candidates()) { const d = e.pos.distanceTo(p.pos); if (e.dying) continue; const a = V.copy(e.pos).sub(p.pos).angleTo(p.fwd); if (a > cone || d > Math.max(w.range * 1.6, 9000)) continue; const reach = lockRange(p, w, e), c = a + (d > reach ? .35 + d / reach * .1 : 0) + (strict && !lineOfSight(p.pos, e.pos, 5) ? .5 : 0); if (c < b) { b = c; t = e; } } return t; }
  /** Second tap on a weapon: lock whatever enemy jet, incoming missile or ground target is closest to the crosshair, at once. */
  smartLock() {
    const p = this.p, w = this.weapon, t = this.nearest(true); if (!w.lock && !t) return; if (!t) { this.why = 'NOTHING NEAR THE CROSSHAIR'; this.noLock = 1.1; G.audio?.no(); return; }
    this.target = t; const d = t.pos.distanceTo(p.pos), ang = V.copy(t.pos).sub(p.pos).angleTo(p.fwd); this.lock = d < lockRange(p, w, t) && ang < w.cone && lineOfSight(p.pos, t.pos, 5) ? 1 : .35; this.flashT = .35; if (this.lock === 1) { if (w.cls === 'ir') G.audio?.click(); else G.audio?.lockOn(); } else G.audio?.click();
  }
  /** After releasing a small bomb, move on to the nearest target that has none on its way, keeping the lock. */
  ripple(w) { const p = this.p, busy = new Set(G.missiles.filter(m => m.owner === p).map(m => m.target)); let b = 1e9, t = null; for (const e of enemiesOf(0, w.kind, T)) { if (w.kind === 'air' && (e.dying || !knows(0, e))) continue; const d = e.pos.distanceTo(p.pos); if (busy.has(e) || d > w.range || V.copy(e.pos).sub(p.pos).angleTo(p.fwd) > w.cone) continue; const k = e.pos.distanceTo(this.target.pos); if (k < b) { b = k; t = e; } } if (t) this.target = t; }
  /** One of your missiles is already on its way to it. */
  chased(t) { for (const m of G.missiles) if (m.alive && m.target === t && m.owner === this.p) return true; return false; }
  track(dt) {
    const p = this.p, w = this.weapon; this.flashT = Math.max(0, (this.flashT || 0) - dt); if (this.target && (!this.target.alive || !knows(0, this.target) || this.target.pos.distanceTo(p.pos) > 48000)) { this.target = null; this.lock = 0; } if (!this.target && (this.findT = (this.findT || 0) - dt) < 0) { this.findT = .4; this.target = this.nearest(true); }
    const t = this.target; if (!t || !w.lock) { this.lock = 0; this.inRange = !!t && t.pos.distanceTo(p.pos) < w.range; return; } const d = t.pos.distanceTo(p.pos), ang = V.copy(t.pos).sub(p.pos).angleTo(p.fwd), cue = p.cueT > 0 && w.kind === 'air'; this.reach = lockRange(p, w, t); this.dist = d; this.inRange = d < this.reach; if ((this.losT = (this.losT || 0) - dt) < 0) { this.losT = .25; this.sight = lineOfSight(p.pos, t.pos, 5); }
    this.inEnv = this.inRange && this.sight && (ang < w.cone || cue); this.lock = clamp(this.lock + (this.inEnv ? dt / w.lock * (p.spec.track || 1) * (cue || p.scanT > 0 ? 1.8 : 1) : -dt * (this.sight ? 1.2 : 2.5)), 0, 1);
  }
  /** Gun sight, separate from the missile target: the nearest enemy jet or cruise missile inside cannon range, and the direction the nose must point to hit it. */
  gunSight() {
    this.lead = null; this.gunT = null; const p = this.p; if (!p.spec.gun && this.weapon.type !== 'rocket') return; const max = this.gunMax = p.spec.gun?.reach || 2400 + 4200 * (p.hyp || 0); let b = max, best = 1e9; for (const e of enemiesOf(0, 'air', T)) { const d = e.pos.distanceTo(p.pos), an = V.copy(e.pos).sub(p.pos).angleTo(p.fwd), k = d * (1 + an * 2.5) * (e === this.asT ? .6 : 1) * (e.dying ? 5 : 1); if (d < max && k < best && knows(0, e) && an < .8) { best = k; b = d; this.gunT = e; } } let t = this.gunT; const rk = this.weapon.type === 'rocket';
    if (!t) { const g = this.target; if (g?.kind === 'ground' && g.pos.distanceTo(p.pos) < Math.max(3200, max)) t = g; else return; } const s = rk && t.kind === 'ground' ? this.weapon.speed * .97 : p.spec.gun.speed; const l = (this.leadV ??= new THREE.Vector3()); let tt = b / s; for (let i = 0; i < 4; i++) { l.copy(t.pos).sub(p.pos); if (t.vel) l.addScaledVector(t.vel, tt); if (!rk || t.kind !== 'ground') l.addScaledVector(p.vel, -tt); tt = l.length() / s; } if (!p.spec.gun?.laser || rk) l.y += 4.9 * tt * tt; this.gunD = t.pos.distanceTo(p.pos); this.lead = l.normalize();
  }
  cam(dt, snap = false) {
    const c = G.camera, p = this.p, M = p.mach, post = p.special?.dir; if (!this.eye) this.eye = p.fwd.clone(); // where the camera looks: along the nose, except while the jet stands on its tail
    if (snap) this.eye.copy(p.fwd); else if (post) { this.eyeT = 1.1; this.eye.lerp(D.copy(post).addScaledVector(p.fwd, .24).normalize(), damp(7, dt)).normalize(); } else if (this.eyeT > 0) { this.eyeT -= dt; this.eye.lerp(p.fwd, damp(2.5 + (1 - this.eyeT / 1.1) * 16, dt)).normalize(); } else this.eye.copy(p.fwd); const nose = this.eye; this.fov = lerp(this.fov, !p.alive ? 55 : (p.hover > .3 ? 60 : (p.ctl.boost ? 79 : p.ctl.brake ? 60 : 66) + clamp(p.ias / 420, 0, 1.2) * 7 + (p.hyp || 0) * 15) * S.fov / 100, damp(3, dt)); const narrow = c.aspect < 1 ? 1.25 : 1; if (Math.abs(c.fov - this.fov * narrow) > .02) { c.fov = this.fov * narrow; c.updateProjectionMatrix(); }
    if (!p.alive) { const t = this.deadT * .22; V.set(Math.cos(t) * 150, 60, Math.sin(t) * 150).add(p.pos); V.y = Math.max(V.y, surfaceAt(V.x, V.z) + 25); c.position.lerp(V, snap ? 1 : damp(1.6, dt)); c.up.copy(UP); c.lookAt(p.pos); this.shake(dt); return; }
    if (p.dying) { V.copy(p.vel).normalize(); this.lag.lerp(V, snap ? 1 : damp(1.8, dt)).normalize(); c.position.copy(p.pos).addScaledVector(this.lag, -52).add(W.set(0, 15, 0)); const g = surfaceAt(c.position.x, c.position.z) + 8; if (c.position.y < g) c.position.y = g; c.up.copy(UP); c.lookAt(p.pos); this.shake(dt); return; } // out of control: watch it from outside
    // carry the camera's up along with the turn, so loops stay smooth, and let it drift back to the horizon
    this.camDir.copy(nose); const dot = this.camUp.dot(this.camDir); this.camUp.addScaledVector(this.camDir, -dot).normalize(); const steep = Math.abs(this.camDir.y); W.copy(UP).addScaledVector(this.camDir, -this.camDir.y); if (W.lengthSq() > .02) this.camUp.lerp(W.normalize(), snap ? 1 : damp(2.6 * clamp((.97 - steep) / .3, 0, 1), dt)).normalize();
    W.copy(this.camUp).lerp(p.up, .16).addScaledVector(this.camDir, -W.dot(this.camDir)); if (W.lengthSq() > .02) this.tilt.lerp(W.normalize(), snap ? 1 : damp(4, dt)).addScaledVector(this.camDir, -this.tilt.dot(this.camDir)).normalize(); // the picture leans a little with the jet, the controls do not
    this.lag.lerp(nose, snap ? 1 : damp(7, dt)).normalize(); const big = p.model.length / 24;
    if (this.view === 2) { V.set(0, 1.3, -p.model.length * .27).applyQuaternion(p.quat).add(p.pos); c.position.copy(V); c.up.copy(p.up); c.lookAt(V.add(this.look ? D.copy(p.fwd).negate() : p.fwd)); }
    else {
      const back = (this.view ? 20 : 31) * big * S.dist / 100 + (p.ctl.boost ? 5 : 0) + (p.hyp || 0) * 9 + (post ? 10 : p.special ? 6 : 0) + clamp((p.acc || 0) * .07, post ? -12 : -8, 7), /* the jet surges away under thrust and falls back towards you when it bleeds speed */ up = (this.view ? 4.4 : 7) * big * (.5 + S.dist / 200); this.dist2 = lerp(this.dist2 ?? back, back, snap ? 1 : damp(2.4, dt)); D.copy(this.look ? nose : this.lag); if (this.look) D.negate(); c.position.copy(p.pos).addScaledVector(D, -this.dist2); this.heave = lerp(this.heave, snap ? 0 : clamp((p.g - 1) * .22, -1.1, 1.9) * big, snap ? 1 : damp(3.2, dt)); /* weight: a pull presses the jet down in the picture, letting go or falling lets it float up */ c.position.addScaledVector(this.tilt, up + this.heave); const g = surfaceAt(c.position.x, c.position.z) + 4; if (c.position.y < g) c.position.y = g; c.up.copy(this.tilt); c.lookAt(V.copy(c.position).add(this.look ? D : nose)); }
    this.shake(dt);
  }
  /** Screen-space capsules behind the nozzles, for the heat shimmer. */
  shimmer() {
    const p = this.p, h = this.heat, c = G.camera, e = p.model.exits; if (!p.alive || this.view === 2) { h.r.x = 0; return h; } const pr = (o, z) => { V.copy(o); V.z += z; V.applyQuaternion(p.quat).add(p.pos).project(c); return [V.x * .5 + .5, V.y * .5 + .5, V.z]; };
    for (const [i, k] of [[0, h.a], [1, h.b]]) { const x = e[i] || e[0], a = pr(x, 0), b = pr(x, 12 + p.heat * 10); k.set(a[0], a[1], b[0], b[1]); } const d = c.position.distanceTo(p.pos); h.r.set(clamp(p.heat * 1.2, 0, 1), 1.5 / d / Math.tan(c.fov * .00873), .0007, d + 14); return h;
  }
  shake(dt) { const s = G.shake * S.shake / 100; if (s > .001) { const c = G.camera, t = G.time * 38; c.rotateX((Math.sin(t * 1.1) + Math.sin(t * 2.3)) * s * .0055); c.rotateY((Math.sin(t * 1.7 + 1) + Math.sin(t * .9)) * s * .0055); c.rotateZ(Math.sin(t * 1.3 + 2) * s * .009); c.position.addScaledVector(c.up, Math.sin(t * 1.9) * s * .3); } G.shake = Math.max(0, G.shake - dt * (1.1 + G.shake)); G.blurKick = Math.max(0, G.blurKick - dt * 1.6); }
}
