import * as THREE from 'three';
import { G, clamp, damp, rand, say, smooth, enemiesOf } from '../core/state.js';
import { WEAPONS, PACE, capOf } from '../config.js';
import { ordnance } from './aircraftModels.js';
import { surfaceAt, waterAt, lineOfSight } from '../world/terrain.js';
import { hitsBuilding, roofAt } from '../world/city.js';
import { reveal } from './sensors.js';
import { S as Shield } from '../core/settings.js';
import { Beams } from './beam.js';

const V = new THREE.Vector3(), D = new THREE.Vector3(), W = new THREE.Vector3(), Z = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), S = new THREE.Vector3(), F = new THREE.Vector3(0, 0, -1), T = [], O = new THREE.Vector3();
/** Closest distance from point p to segment a-b. */
export function segDist(a, b, p) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = dx * dx + dy * dy + dz * dz, t = l ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / l, 0, 1) : 0; return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y, a.z + dz * t - p.z); }
function turnTo(v, want, max) { // rotate velocity towards a unit vector by at most `max` radians
  const sp = v.length(); D.copy(v).divideScalar(sp); const a = D.angleTo(want); if (a < 1e-4) return; O.copy(D); const k = Math.min(1, max / a); v.copy(O).lerp(want, k).normalize().multiplyScalar(sp);
}
const COVER = .88; // the share of missiles that miss a jet right down on the ground
const TRAIL = { missile: 'missile', rocket: 'rocket', cruise: 'cruise' };
/** Can this seeker be fooled right now, and how badly? The same rules judge you and the AI.
 *  time: best when the missile is one to three seconds out. angle: best when it sees your side, worst nose-on or straight up the tailpipe.
 *  heat: a jet in burner is brighter than any flare. pull: a hard turn makes the seeker choose. */
export function flareOdds(p, m) {
  D.copy(m.pos).sub(p.pos); const d = D.length(); D.divideScalar(d); const close = Math.max(-V.copy(m.vel).sub(p.vel).dot(D), 60), tti = d / close, cs = Math.abs(p.fwd.dot(D));
  const you = p.isPlayer, turn = clamp((Math.abs(p.g) - 1.5) / 4.5, 0, 1), across = (1 - cs * cs) ** .8; // your flares burn hotter than theirs and forgive more: an early or late press, a lit burner, a lazy turn
  const time = you ? smooth(8.5, 4.5, tti) * smooth(.15, .5, tti) : smooth(6, 3.2, tti) * smooth(.3, .8, tti), side = you ? .5 + .5 * across : .10 + .90 * across, heat = you ? clamp(1.35 - p.heat * .72, .42, 1.15) : clamp(1.28 - p.heat * 1.02, .16, 1.15), pull = you ? .74 + .26 * turn : .5 + .5 * turn;
  return { odds: clamp((you ? 2.0 : 1.55) * time * side * heat * pull * (p.spec.irShield ? 1.15 : 1) * (p.spec.flare || 1) * Math.pow(m.w.ccm || 1, .8), 0, .97), time, side, heat, pull, tti };
}
/** How well the ground hides a jet from a missile, 0 to 1. Against hills, trees and roofs a seeker finds its target less and less the lower it flies: nothing above 650 metres, nearly everything below 45. */
export const cover = p => smooth(650, 45, p.pos.y - surfaceAt(p.pos.x, p.pos.z));
class Missile {
  constructor(w, owner, target, pos, dir, vel) {
    this.kind = 'msl'; this.w = w; this.owner = owner; this.team = owner.team; this.target = target; this.alive = true; this.t = 0; this.radius = 3; this.label = w.name; this.decoy = null; this.lostT = 0; this.e = 0; this.hp = 6; this.notch = 0; this.los = 0;
    this.pos = pos.clone(); this.p0 = pos.clone(); this.prev = pos.clone(); this.vel = vel.clone(); this.mesh = ordnance(w); if (w.heavy && w.sam) this.mesh.scale.multiplyScalar(1.15); G.scene.add(this.mesh); this.sp = Math.max(vel.length(), 60); this.vmax = Math.max(w.speed, this.sp + 260); /* a fast jet hands its speed on */ this.last = target ? target.pos.clone() : pos.clone();
    this.drop = w.type === 'missile' || w.type === 'cruise' ? (owner.kind === 'air' ? (w.cls === 'ir' ? .10 : .30) : 0) : w.type === 'rocket' ? 0 : .4; this.burn = w.burn || w.life; this.powered = w.type !== 'bomb' && w.type !== 'glide';
  }
  update(dt) {
    const w = this.w; this.t += dt; if (this.t > w.life) return this.end(); const free = this.t < this.drop;
    if (free) this.vel.y -= 13 * dt; // falls clear before the motor lights
    else {
      if (this.powered && !this.lit) this.ignite();
      if (w.type === 'bomb') { this.vel.y -= 9.8 * dt; const s = this.vel.length(); if (s > w.speed) this.vel.setLength(s + (w.speed - s) * dt); } else if (w.type === 'glide') { this.vel.y -= 1.6 * dt; const s = this.vel.length(); this.vel.setLength(s + (w.speed - s) * dt * .5); }
      else if (w.type === 'missile') { // motor, then a coast that slowly runs out of energy
        const burning = this.t - this.drop < this.burn, rho = Math.exp(-Math.max(this.pos.y, 0) / 9300); if (burning) this.sp = Math.min(this.sp + w.accel * dt, this.vmax); else this.sp -= (this.sp / 1600) ** 2 * 100 * rho * dt; this.vel.setLength(this.sp); if (!burning && this.sp < 380 && w.kind === 'air') return this.end();
      } else { this.sp += (w.speed - this.sp) * dt * 1.8; this.vel.setLength(this.sp); }
      this.guide(dt); if (!this.alive) return; if (this.lit) this.exhaust(dt);
    }
    this.prev.copy(this.pos); this.pos.addScaledVector(this.vel, dt); this.mesh.position.copy(this.pos);
    if (this.vel.lengthSq() > 1) { Q.setFromUnitVectors(F, D.copy(this.vel).normalize()); if (this.t < .05) this.mesh.quaternion.copy(Q); else this.mesh.quaternion.slerp(Q, free ? .06 : .35); }
    // proximity fuse along the whole step, so fast missiles cannot tunnel through a target
    if (this.t > .3) { for (const e of enemiesOf(this.team, w.kind, T)) if (!(e.slip > 0) && e !== this.past && (e.ship ? e.touch(this.prev, this.pos) : segDist(this.prev, this.pos, e.pos) < e.radius + (w.kind === 'air' ? 9 : 0))) return this.detonate(e); const t = this.target; if (t?.kind === 'msl' && !t.strategic && t.alive && t !== this.past && segDist(this.prev, this.pos, t.pos) < (w.auto ? 34 : 26)) return this.detonate(t); }
    if (this.target?.isPlayer && !this.whoosh) { const d = this.pos.distanceTo(this.target.pos); if (d < 130) { this.whoosh = true; G.audio?.whooshBy(this.pos); } }
    const g = surfaceAt(this.pos.x, this.pos.z); if (this.pos.y < g + 1) { this.pos.y = g + 2; return this.detonate(null, true); }
    if (this.pos.y < 700 || w.kind === 'ground') { const b = hitsBuilding(this.pos); if (b) return this.detonate(null); }
  }
  guide(dt) {
    const w = this.w, t = this.target; if (this.slip > 0 && (this.slip -= dt) <= 0) { this.lose('MISSILE OVERSHOT', 'TARGET STALLED, MISSILE OVERSHOT'); return; } if (!w.g) return; let tg = this.decoy ? (this.decoy.t > 0 ? this.decoy.p : null) : t?.alive ? t.pos : null; if (t && !t.alive && t.kind === 'ground') tg = this.last; if (!tg) return;
    if (t?.ship && t.alive && !this.decoy) { this.mark ??= t.spot(new THREE.Vector3()); tg = this.mark; } if (tg !== this.last) this.last.copy(tg); const d = this.pos.distanceTo(tg), cs = Math.max(this.vel.length(), 100);
    if (w.kind === 'air' && !this.decoy && t.fwd) { if (this.jam(t, d)) return; if (t.hyp > .05) { if (V.copy(this.pos).sub(t.pos).dot(W.copy(this.vel).sub(t.vel)) > 0) { this.behind = (this.behind || 0) + dt; if (this.behind > 1.1) return this.lose('YOU OUTRAN THE MISSILE', 'HE OUTRAN YOUR MISSILE'); } else this.behind = 0; } // radar missiles can be notched, shaken off behind terrain, or lured with chaff
      if (w.cls === 'radar') { V.copy(this.pos).sub(t.pos).divideScalar(d); const across = smooth(.30, .10, Math.abs(V.dot(t.vel) / Math.max(t.speed, 1))), low = this.pos.y > t.pos.y + 60 || t.pos.y - surfaceAt(t.pos.x, t.pos.z) < 700 ? 1.25 : .55; this.notch = Math.max(0, this.notch + (across > .4 ? across * low * w.ccm : -.5) * dt); if (this.notch > 2.6 && d > 900) { if (Math.random() < dt * .9) { this.lose(t.isPlayer ? 'MISSILE NOTCHED' : null, 'TARGET NOTCHED YOUR MISSILE'); return; } } }
      if ((this.los -= dt) < 0) { this.los = .4; if (d > 600 && !lineOfSight(this.pos, t.pos)) { this.blind = (this.blind || 0) + .4; if (this.blind > 1.1) { this.lose(t.isPlayer ? 'MISSILE LOST YOU BEHIND TERRAIN' : null, 'MISSILE LOST SIGHT OF TARGET'); return; } } else this.blind = 0; }
    }
    if (w.kind === 'air' && t?.fwd && !this.decoy) { // the last second and a half decides: does it still see the jet, or a tree beside it?
      const c = t.rwy ? 0 : cover(t); this.low = this.low === undefined ? c : this.low + (c - this.low) * damp(1.6, dt); if (!this.sure && d / cs < 1.5) { this.sure = true; if (Math.random() < this.low * COVER) { this.past = t; this.off = new THREE.Vector3(rand(-1, 1), rand(-.5, .2), rand(-1, 1)).setLength(rand(38, 70)); if (t.isPlayer) { say('GROUND HID YOU FROM THE MISSILE', 'good'); G.mission?.dodged(this); } else if (this.owner.isPlayer) say('TARGET TOO LOW, MISSILE LOST IT', 'warn'); } }
    }
    const tv = this.decoy ? this.decoy.v : t?.vel, tgo = clamp(d / cs, 0, w.kind === 'air' ? 9 : 5); W.copy(tg); if (this.off) W.add(this.off); if (tv) W.addScaledVector(tv, tgo);
    if (w.loft && d > 3500) W.y += Math.min(d * w.loft, 9000); if (w.cls === 'radar' && d > 5000) W.y += Math.min(d * .10, 1500); // long shots climb for reach, which also draws the arc
    if ((w.type === 'bomb' || w.type === 'glide') && d > 500) W.y += d * (w.type === 'glide' ? .1 : .14); if (w.type === 'missile' && t?.kind === 'ground' && d > 1200) W.y += 120;
    if (w.skim && d > 900) { let top = 0; for (let k = 0; k <= 4; k++) { const f = k * 260 / cs, x = this.pos.x + this.vel.x * f, z = this.pos.z + this.vel.z * f; top = Math.max(top, surfaceAt(x, z), roofAt(x, z, 16)); } W.y = this.pos.y + clamp((top + w.skim - this.pos.y) * 3, -d * .5, d * .8); }
    W.sub(this.pos).normalize(); const ang = this.vel.angleTo(W); if (w.kind === 'air' && ang > (w.cls === 'ir' ? 1.5 : 1.15) && this.t > 2.6) { this.lostT += dt; if (this.lostT > .35) this.target = this.decoy = null; return; }
    // fins need speed; while the motor burns, its exhaust steers as well
    const full = w.type === 'missile' ? w.speed * .85 : cs, vane = w.type === 'missile' && this.t - this.drop < this.burn ? (w.cls === 'ir' ? .62 : .42) : .12, turn = w.g * 9.81 * PACE.missile * 1.3 * clamp((cs / full) ** 2, vane, 1) / cs, k = turn * dt * clamp((this.t - this.drop) * 2.2, .15, 1); turnTo(this.vel, W, k); if (w.type === 'missile' && !this.decoy) this.sp -= Math.min(ang, k) * this.sp * .16; // hard turning costs the missile speed too
    if (w.cls === 'ir' && t?.spec?.dircm && !this.decoy && !this.jammed && d < 1300) { this.jammed = true; if (Math.random() < t.spec.dircm) this.lose(null, 'MISSILE JAMMED BY LASER'); }
  }
  /** What the newest jets do to a radar missile on its way in: fill its seeker with noise. Once per missile. */
  jam(t, d) { const j = t.spec.jam; if (!j || this.jammed || d > 7500 || this.w.cls !== 'radar') return false; if (V.copy(this.pos).sub(t.pos).divideScalar(d).dot(t.fwd) < j.cone) return false; this.jammed = true; if (Math.random() > j.p) return false; this.lose('MISSILE JAMMED', 'MISSILE JAMMED'); return true; }
  /** The seeker lets go. The first message is for a player who was the target, the second for a player who fired it. */
  lose(victim, shooter) { if (victim && this.target?.isPlayer) { say(victim, 'good'); G.mission?.dodged(this); } else if (shooter && this.owner.isPlayer) say(shooter, 'warn'); this.target = null; this.decoy = null; }
  ignite() {
    this.lit = true; this.trail = G.trails.open(this.w.heavy ? 'heavy' : TRAIL[this.w.type], this.pos); G.audio?.launch(this.pos, this.w, !!this.owner.isPlayer); if (G.camera.position.distanceTo(this.pos) > 2500) return;
    for (let i = 0; i < (this.w.type === 'rocket' ? 1 : 9); i++) G.fx.smoke(this.pos, V.copy(this.vel).multiplyScalar(rand(.35, .9)).add(W.randomDirection().multiplyScalar(6)), rand(1.2, 2.4), 1.0, rand(4, 7), .86, .87, .9, .5);
    if (this.w.type !== 'rocket') { G.fx.flash(this.pos, 26000, .16); if (this.owner.isPlayer) G.shake = Math.max(G.shake, .35); }
  }
  /** Flame at the nozzle, a smoke ribbon for the view from the side, and a string of puffs for the view from behind, where a ribbon would be edge-on. */
  exhaust(dt) {
    const burning = this.t - this.drop < this.burn, near = G.camera.position.distanceTo(this.pos), fl = this.mesh.userData.flame, tail = this.mesh.userData.len * this.mesh.scale.x * .5 + 1.2; D.copy(this.vel).normalize(); V.copy(this.pos).addScaledVector(D, -tail); const thin = this.w.ramjet && this.t > 4.5; G.trails.move(this.trail, V, thin ? .3 : burning ? 1 : .18); fl.visible = burning && near < 16000;
    if (!burning || thin || near > 7000 || this.w.type === 'cruise') return; const gap = this.w.type === 'rocket' ? 16 : near < 1500 ? 11 : 30, sp = this.vel.length(); this.e += sp * dt / gap; const big = this.w.heavy ? 1.5 : this.w.type === 'rocket' ? .45 : 1;
    for (let i = 0; this.e >= 1 && i < 8; i++) { this.e--; G.fx.smoke(O.copy(V).addScaledVector(this.vel, -(i + rand()) * gap / sp), W.copy(this.vel).multiplyScalar(.03).add(Z.randomDirection().multiplyScalar(1.6)), rand(3.2, 5.6) * (this.w.type === 'rocket' ? .4 : 1), .8 * big, rand(7, 11.5) * big, .95, .96, .99, .24, 1.61); } this.e = Math.min(this.e, 1);
  }
  detonate(direct, ground = false) {
    const w = this.w, r = w.blast; G.fx.explode(this.pos, w.kind === 'air' ? 13 : clamp(r * .5, 15, 74), { ground, debris: r > 70 ? 16 : 4, ring: r > 70 }); if (ground && r > 40) G.fx.column(this.pos, clamp(r * .1, 4, 12), 18);
    if (direct?.fwd) strike(direct, this); else if (direct) { if (direct.ship && this.owner) this.owner.hitAt = this.pos.clone(); hurt(direct, w.dmg * power(w, direct), this.owner, this); if (this.owner) this.owner.hitAt = null; }
    for (const e of enemiesOf(this.team, w.kind === 'air' ? 'air' : undefined, [])) if (e !== direct && !(e.slip > 0) && e !== this.past) { const d = e.ship ? e.gap(this.pos) : e.pos.distanceTo(this.pos) - e.radius * .5; if (d < r) hurt(e, w.dmg * power(w, e) * .7 * (1 - Math.max(d, 0) / r), this.owner, this); }
    this.end();
  }
  /** Missiles are targets too: a gun burst or another missile can stop one. */
  damage(n, src) { if (!this.alive) return false; this.hp -= n; if (this.hp > 0) return true; G.fx.explode(this.pos, 11, { vel: this.vel, debris: 4 }); if (src?.isPlayer) G.mission?.dodged(this, true); this.end(); return true; }
  end() { this.alive = false; G.scene.remove(this.mesh); G.trails.close(this.trail); }
}
/** A radar killer is built for sites that radiate, and poor against anything else. */
const power = (w, e) => !w.arm ? 1 : /^(sam|sam2|radar)$/.test(e.type) ? 1.8 : e.ship ? 1.25 : .45;
function hurt(e, n, owner, by = 'gun') { const you = owner?.isPlayer; if (you) { e.by = by; e.mine = G.time; } if (owner && e.kind === 'ground' && e.hard && n < 60) n *= .12; if (e.damage(n, owner) && you) landed(e, .25); }
/** One of yours went home: a cross on the screen, and a word about how bad it was. */
function landed(e, t) { G.hitMark = t; if (e.kind === 'air' && e.alive && !e.dying) G.hitSay = { text: e.hp < e.maxHp * .5 ? 'CRITICAL HIT' : 'HIT', bad: e.hp < e.maxHp * .5, until: G.time + .7 }; }

/** A missile against a jet. One hit usually ends it, two always do, whoever is flying and whatever the jet weighs. A jet that survives the first is badly hurt.
 *  Dead centre blows it apart, a burst beside it often takes a wing off, and some burn all the way down. */
function strike(e, m) {
  const o = m.owner, tier = G.mission?.tier || 3, you = e.isPlayer; V.copy(e.pos).sub(m.prev); D.copy(m.vel).normalize(); const along = V.dot(D); V.copy(m.prev).addScaledVector(D, along).sub(e.pos); const miss = V.length(), side = V.dot(e.right) + rand(-3, 3) < 0 ? -1 : 1;
  if (e.shield > 0) return; if (o?.isPlayer) { G.hitMark = .3; e.by = m; e.mine = G.time; } if (o) e.hitBy = o; if (e.dying) { e.hp = 0; e.destroy(); return; }
  e.struck = (e.struck || 0) + 1; const lives = you ? (Shield.hurt < .7 ? 4 : Shield.hurt > 1.5 ? 1 : 2) : 2; /* armour makes the first hit less likely to be the last */ // how many hits it can take at the very most
  const first = you ? (lives > 2 ? 0 : (.22 + .05 * tier) * (1 - .2 * (e.spec.armour || 0))) : m.w.heavy || m.w.dmg > 110 ? 1 : (e.ace ? .45 : .68) + (miss < 5 ? .2 : 0);
  if (e.struck < lives && Math.random() > first) { e.hp = Math.min(e.hp, e.maxHp * (1 - e.struck / lives) * .7); e.hurtBy(m.w.dmg, o); if (o?.isPlayer) landed(e, .3); return; }
  const r = Math.random(); e.hp = Math.min(e.hp, 1); if (miss < 5 ? r < .6 : r < .25) { e.hp = 0; e.credit(); if (you) e.hurtBy(1, o); e.destroy(); } else if (r < .8) { e.loseWing(side, o); } else e.fall(o);
}
const FOES = [[], []], FRESH = [false, false];
/** Everything a bullet of this side can hit, listed once a frame and only while something is being fired. */
function foes(t) { const l = FOES[t]; if (FRESH[t]) return l; FRESH[t] = true; enemiesOf(t, undefined, l); for (const m of G.missiles) if (!m.strategic && m.team !== t && m.w.kind === 'air') l.push(m); return l; }
export class Weapons {
  constructor() {
    this.max = 900; this.b = Array.from({ length: this.max }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, d: 0, o: null, s: 1 })); this.i = 0;
    const g = new THREE.BoxGeometry(.10, .10, 13), m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(g, m, this.max); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.renderOrder = 8; this.cB = new THREE.Color(9, 4.6, 1.5); this.cR = new THREE.Color(3, 8, 3);
    for (let i = 0; i < this.max; i++) { this.mesh.setMatrixAt(i, M.makeScale(0, 0, 0)); this.mesh.setColorAt(i, this.cB); } this.mesh.count = 0; this.mesh.visible = false; G.scene.add(this.mesh); this.beams = new Beams();
  }
  bullet(pos, vel, dmg, owner, size) { const i = this.i = (this.i + 1) % this.max, b = this.b[i]; b.on = true; b.p.copy(pos); b.v.copy(vel); b.t = 2.1; b.d = dmg; b.o = owner; b.s = size; b.past = false; }
  /** Fires the cannon this frame. Rounds converge slightly towards `aim` if given. The drum empties, then the barrels cool and it refills. */
  gun(p, dt, aim) {
    const s = p.spec.gun, g = p.gun; g.firing = false; if (!s) return false; if (g.jam || !p.alive || p.dying) return false; if (s.laser) return this.laser(p, dt, aim); g.firing = true; g.hot = G.time; g.idle = 0; const rps = s.rpm / 60; g.ammo -= rps * dt; if (g.ammo <= 0) { g.ammo = 0; g.jam = true; }
    g.acc += rps / s.per * dt; const m = V.copy(p.model.gun).applyQuaternion(p.quat).add(p.pos).clone(), dir = aim || p.fwd;
    while (g.acc >= 1) { g.acc--; D.copy(dir); D.x += rand(-1, 1) * s.spread; D.y += rand(-1, 1) * s.spread; D.z += rand(-1, 1) * s.spread; W.copy(D).normalize().multiplyScalar(s.speed).add(p.vel); this.bullet(O.copy(m).addScaledVector(W, g.acc * s.per / rps), W, s.dmg, p, s.size); }
    if (G.camera.position.distanceToSquared(m) < 4e6) {
      G.fx.fire(m, V.copy(p.vel), .05, 1.2 * s.size, 2.3 * s.size, 11, 6.5, 2.4, 1);
      if (p.id === 'a10') { G.fx.fire(m, V.copy(p.vel).addScaledVector(p.fwd, 60), .06, 2.4, 6.5, 9, 4.6, 1.5, .8); if (Math.random() < dt * 55) G.fx.smoke(m, V.copy(p.vel).multiplyScalar(.7).addScaledVector(p.up, rand(-3, 6)), rand(.8, 1.6), 1, rand(5, 9), .62, .6, .58, .3); if (p.isPlayer) G.fx.flash(m, 700, .08); }
    }
    if (p.isPlayer) { G.shake = Math.max(G.shake, s.shake); if (p.id === 'a10') p.vel.addScaledVector(p.fwd, -2.2 * dt); } return true;
  }
  /** A beam instead of bullets: it arrives the moment you press, without drop or lead, and burns for as long as you hold it there. Too long, and the laser has to cool down. */
  laser(p, dt, aim) {
    const s = p.spec.gun, g = p.gun, you = p.isPlayer; g.firing = true; g.hot = G.time; g.idle = 0; g.ammo -= s.cap / s.run * dt; if (g.ammo <= 0) { g.ammo = 0; g.jam = true; if (you) say('LASER TOO HOT', 'warn'); }
    const m = this.mz ??= new THREE.Vector3(), d = this.ld ??= new THREE.Vector3(), q = this.le ??= new THREE.Vector3(); m.copy(p.model.gun).applyQuaternion(p.quat).add(p.pos); d.copy(aim || p.fwd).normalize(); let far = s.reach, hit = null;
    for (const e of foes(p.team ? 1 : 0)) { if (!e.alive || e.team === p.team) continue; V.copy(e.pos).sub(m); const a = V.dot(d); if (a < 5 || a > far + e.radius) continue; const off = V.addScaledVector(d, -a).length(), fat = e.ship ? 40 : e.kind === 'air' ? (you ? 9 + a * .006 : 5) : e.kind === 'msl' ? 10 + a * .006 : e.radius * .8; if (off < fat) { far = a; hit = e; } }
    q.copy(m).addScaledVector(d, far); if (hit && !hit.ship && hit.kind !== 'ground') { q.copy(hit.pos); if (hit.fwd) q.addScaledVector(hit.right, Math.sin(G.time * 31) * .6).addScaledVector(hit.fwd, Math.sin(G.time * 23) * 1.5); } else for (let i = 1; i <= 12; i++) { const k = far * i / 12; V.copy(m).addScaledVector(d, k); const y = surfaceAt(V.x, V.z); if (V.y < y) { q.copy(V).setY(y + .5); hit = null; break; } }
    this.beams.add(m, q, 1.5, g.jam ? .3 : 1); if (hit) { const n = s.dps * dt * (hit.kind === 'ground' ? (hit.hard || hit.ship ? .5 : .9) : 1); if (you) { hit.by = 'gun'; hit.mine = G.time; } if (hit.damage(n, p) && you) landed(hit, .12); if (you && hit.kind !== 'ground') G.audio?.pang(q); }
    if (Math.random() < dt * 40 && far < s.reach) { G.fx.sparks(q, 3, 46, .5); G.fx.fire(q, hit?.vel || Z.set(0, 0, 0), .10, 1.4, 3.4, 11, 9, 7, 1); } if (Math.random() < dt * 20) G.fx.flash(q, 5000, .06); if (you) G.shake = Math.max(G.shake, s.shake); return true;
  }
  /** Close defence of the sixth-generation jets, without a button: small interceptors leave by themselves, or a turret burns down what gets close. */
  guard(p, dt) {
    const s = p.spec, b = p.burnAt; if (b) { b.t -= dt; if (!b.m.alive) p.burnAt = null; else { V.copy(p.pos).addScaledVector(p.up, 1.4); this.beams.add(V, b.m.pos, 1.2, 1); if (b.t <= 0) { p.burnAt = null; b.m.damage(99, p); } } }
    if (p.auto === undefined) p.auto = p.weapons.findIndex(w => WEAPONS[w.id].auto); if (!s.swat && p.auto < 0) return; if ((p.gdT = (p.gdT || 0) - dt) > 0) return; p.gdT = .12;
    for (const m of G.missiles) {
      if (!m.alive || m.target !== p || m.decoy || m.strategic || m.w.kind !== 'air') continue; const d = m.pos.distanceTo(p.pos);
      if (s.swat && !b && !(p.swatT > 0) && d < s.swat.range) { p.swatT = s.swat.cd; p.burnAt = { m, t: .30 }; if (p.isPlayer) G.audio?.zap?.(); continue; }
      if (p.auto >= 0 && d < 4200 && !(m.hunter?.alive) && (m.tried = m.tried || 0) < 2 && this.ready(p, p.auto)) { const i = this.fire(p, p.auto, m); if (i) { m.hunter = i; m.tried++; if (Math.random() < .22) i.past = m; if (p.isPlayer) say('INTERCEPTOR AWAY', 'good'); } }
    }
  }
  cool(p, dt) { const g = p.gun, s = p.spec.gun; if (!s) return; if (!g.firing) { g.idle += dt; if (g.jam || g.idle > (s.laser ? .18 : .9)) g.ammo = Math.min(s.cap, g.ammo + s.cap / s.cool * dt); if (g.jam && g.ammo >= s.cap) g.jam = false; } g.firing = false; }
  /** Empty magazines run the reload timer; a half-used one tops itself up after a quiet spell. */
  reload(p, dt) { for (const w of p.weapons) { const d = WEAPONS[w.id], cap = capOf(p.spec, w.id); w.gap = Math.max(0, w.gap - dt); w.idle += dt; if (w.n <= 0 || (w.n < cap && w.idle > d.reload * .8)) { w.t += dt / (p.spec.loader || 1); if (w.t >= d.reload * (w.n > 0 ? .5 : 1)) { w.t = 0; w.n = cap; } } else w.t = 0; } }
  ready(p, slot) { const w = p.weapons[slot]; return p.alive && !p.dying && w.n > 0 && w.gap <= 0; }
  fire(p, slot, target) {
    if (!this.ready(p, slot)) return null; const w = p.weapons[slot], d = WEAPONS[w.id]; w.n--; w.gap = d.gap; w.idle = 0; w.t = 0;
    w.side = w.side ? 0 : 1; const bay = p.spec.bay, wide = bay ? bay[0] : d.type === 'rocket' ? 5.6 : p.id === 'a10' ? 3.6 + (w.n % 3) * 1.6 : p.id === 'f15ex' ? 2.2 + (w.n % 3) * .9 : p.id === 'f18' ? 3.4 + (w.n % 2) * 1.2 : d.cls === 'ir' ? 3 : 1.4, pos = V.set((w.side ? 1 : -1) * wide, bay ? -2.2 : -1.6, bay ? (w.n % 3 - 1) * bay[1] : 0).applyQuaternion(p.quat).add(p.pos), vel = S.copy(p.vel);
    if (d.type === 'rocket') vel.addScaledVector(W.copy(p.fwd).addScaledVector(p.right, rand(-.008, .008)).addScaledVector(p.up, rand(-.006, .01)), 300); else vel.addScaledVector(p.up, -7);
    const m = new Missile(d, p, target, pos, p.fwd, vel); G.missiles.push(m); if (!d.quiet) { p.bayT = 2.4; reveal(p, target); } if (p.isPlayer && d.type !== 'rocket') { G.shake = Math.max(G.shake, .16); if (d.type === 'missile' && d.cls !== 'ir') G.audio?.release(); } return m;
  }
  sam(site, target) { const w = WEAPONS[site.w || 'sam'], p = V.copy(site.pos); p.y += 7; const dir = W.copy(target.pos).sub(p).normalize(); dir.y = Math.max(dir.y, site.up ? 1.6 : .55); dir.normalize(); const m = new Missile(w, site, target, p, dir, S.copy(dir).multiplyScalar(120)); G.missiles.push(m); for (let i = 0; i < 14; i++) G.fx.smoke(p, V.set(rand(-16, 16), rand(0, 5), rand(-16, 16)), rand(3, 7), 2.5, rand(10, 17), ...(site.up ? [.86, .87, .88] : [.62, .52, .40]), .6); return m; }
  /** One flare press. Mashing the button saturates the air and makes each further flare worth less; one well-timed pair in a hard break is worth more than ten. */
  flare(p) {
    if (p.cmT > 0 || !p.alive || p.dying) return false; p.cmT = .16; const f = G.fx.countermeasures(p, 2 * (p.spec.cmDense || 1)), stale = 1 / (1 + p.sat * (p.isPlayer ? .35 : .85)); p.sat = Math.min(6, p.sat + 1); G.audio?.flare(p.pos); let best = null;
    for (const m of G.missiles) if (m.alive && m.target === p && !m.decoy && !m.strategic && m.w.kind === 'air' && m.pos.distanceTo(p.pos) < 6000) {
      const o = flareOdds(p, m); if (m.w.cls === 'radar') { const cs = Math.abs(p.fwd.dot(D.copy(m.pos).sub(p.pos).normalize())); o.odds *= p.isPlayer ? .45 + .45 * smooth(.9, .3, cs) : .55 * smooth(.6, .15, cs); o.chaff = true; } o.odds *= stale; o.stale = stale; const hit = Math.random() < o.odds; if (hit) { m.decoy = f; if (p.isPlayer) { G.mission?.dodged(m); } } if (!best || o.tti < best.tti) best = { ...o, hit };
    }
    p.lastFlare = best && { ...best, at: G.time }; return best || true;
  }
  /** A-10 special: a wall of flares and chaff that breaks most locks on it. */
  curtain(p, n = 34) { const f = G.fx.countermeasures(p, n); G.audio?.flare(p.pos); for (const m of G.missiles) if (m.alive && m.target === p && !m.strategic && Math.random() < .85) m.decoy = f; for (const a of G.aircraft) if (a.pilot?.tgt === p) { a.pilot.lock = 0; a.pilot.fireT = Math.max(a.pilot.fireT, 5); } for (const g of G.ground) if (g.target === p) { g.lock = 0; g.cool = Math.max(g.cool, 5); } }
  update(dt) {
    this.beams.flush(); const a = G.missiles; for (let i = a.length - 1; i >= 0; i--) { if (a[i].alive) a[i].update(dt); if (!a[i].alive) a.splice(i, 1); }
    FRESH[0] = FRESH[1] = false; let n = 0;
    for (let i = 0; i < this.max; i++) {
      const b = this.b[i]; if (!b.on) continue; b.t -= dt; V.copy(b.p); b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); let dead = b.t <= 0;
      if (!dead) for (const e of foes(b.o.team ? 1 : 0)) { if (!e.alive || Math.abs(e.pos.x - b.p.x) > 80 + e.radius * (e.ship ? 2 : 1)) continue; if (e.ship ? e.hull.solid(b.p, 1) : segDist(V, b.p, e.pos) < (e.kind === 'air' ? (b.o.isPlayer ? 11 + Shield.aim * .03 : 8.5) : e.kind === 'msl' ? e.radius + 2 : e.radius * .8)) { hurt(e, b.d * (e.kind === 'ground' ? b.o.spec?.gun.armor || .8 : b.o.isPlayer ? 1.7 : 1), b.o); G.fx.sparks(b.p, 4, 40, .6); G.fx.fire(b.p, Z, .1, 1.2, 2.6, 12, 8, 4, 1); if (b.o.isPlayer && e.kind !== 'ground') G.audio?.pang(b.p); dead = true; break; } }
      if (!dead && b.o.team && !b.past && segDist(V, b.p, G.camera.position) < 26) { b.past = true; G.audio?.snap(b.p); }
      if (!dead) { const h = surfaceAt(b.p.x, b.p.z); if (b.p.y < h) { b.p.y = h + .5; const wet = waterAt(b.p.x, b.p.z); if (G.camera.position.distanceToSquared(b.p) < 1.6e7) { G.fx.smoke(b.p, W.set(rand(-3, 3), rand(8, 20) * b.s, rand(-3, 3)), 1.5, 1.5, 7 * b.s, wet ? .7 : .34, wet ? .75 : .29, wet ? .8 : .23, .6); if (!wet) G.fx.fire(b.p, Z, .1, 1.5, 3.5 * b.s, 7, 3.6, 1.2, 1); } dead = true; } else if (b.p.y < 1300 && hitsBuilding(b.p)) { G.fx.sparks(b.p, 2, 30, .8); dead = true; } }
      if (dead) { b.on = false; continue; }
      const k = b.s * clamp(G.camera.position.distanceTo(b.p) / 300, 1, 6); this.mesh.setColorAt(n, b.o.team ? this.cR : this.cB); this.mesh.setMatrixAt(n++, M.compose(b.p, Q.setFromUnitVectors(F, D.copy(b.v).normalize()), S.set(k, k, 1 + b.s * .3)));
    }
    this.mesh.count = n; this.mesh.visible = n > 0; if (n) { const m = this.mesh.instanceMatrix, c = this.mesh.instanceColor; m.clearUpdateRanges(); m.addUpdateRange(0, n * 16); m.needsUpdate = true; c.clearUpdateRanges(); c.addUpdateRange(0, n * 3); c.needsUpdate = true; }
  }
  clear() { for (const m of G.missiles) { m.alive = false; G.scene.remove(m.mesh); if (m.cone) G.scene.remove(m.cone); } G.missiles.length = 0; G.trails.clear(); for (let i = 0; i < this.max; i++) this.b[i].on = false; this.mesh.count = 0; this.mesh.visible = false; }
}
