import * as THREE from 'three';
import { G, clamp, rand, say, smooth, damp, enemiesOf } from '../core/state.js';
import { Hull, HOME, SIZE_UP } from '../world/ships.js';
import { signature } from './sensors.js';
import { PACE } from '../config.js';

/* Warships in a fight. They see far, but the sea hides whatever flies close to it: below about 60 metres they pick you up late.
 * sam: which missile, reach in metres, seconds between shots. tubes: where missiles leave. guns: where the close-in cannons stand. All in the ship's own metres. */
const CLASS = {
  cvk: { label: 'AIRCRAFT CARRIER', type: 'carrier', hp: 2100, sam: 'sam', reach: 7600, every: 11, tubes: [[32, 21, 82], [-33, 21, -30]], guns: [[36, 17, -38], [-36, 17, -28], [33, 17, 94], [-35, 17, 102]], fire: 1.5 },
  cvn: { label: 'YOUR CARRIER', type: 'carrier', hp: 1e9, sam: 'sam', reach: 7600, every: 16, tubes: [[34, 21, 122]], guns: [[38, 18, -50]], fire: 1.5 },
  ddg: { label: 'DESTROYER', type: 'warship', hp: 640, sam: 'sam2', reach: 16000, every: 12, tubes: [[0, 11, -45], [0, 20, 46]], guns: [[0, 19, -35], [0, 21, 40]], fire: 1 },
  ffg: { label: 'FRIGATE', type: 'warship', hp: 390, sam: 'sam', reach: 9500, every: 9, tubes: [[0, 9, -33]], guns: [[0, 17, 29]], fire: .7 },
};
const V = new THREE.Vector3(), W = new THREE.Vector3(), D = new THREE.Vector3(), Z = new THREE.Vector3(), T = [];
export class Ship {
  constructor(hull, name) {
    const c = this.c = CLASS[hull.kind]; this.hull = hull; this.kind = 'ground'; this.ship = true; this.type = c.type; this.hard = true; this.keep = true; this.team = hull.team; this.label = name || c.label; this.w = c.sam; this.vel = null; this.alive = true; this.maxHp = this.hp = c.hp; this.radius = hull.info.len * .5 * SIZE_UP * .62;
    this.pos = hull.world(0, hull.info.deck + 3, 4, new THREE.Vector3()); this.cool = rand(3, 9); this.lock = 0; this.fires = []; this.target = null; this.tube = 0; this.ci = { t: 0, on: 0, acc: 0 }; this.kick = 0; this.me = { isPlayer: false, team: this.team, kind: 'ground', label: this.label, spec: { gun: { armor: 1 } } }; this.head = hull.head;
  }
  /** Used by anything that wants to know whether it touched this target. */
  gap(p) { return this.hull.gap(p); }
  touch(a, b) { const d = a.distanceTo(b), n = Math.min(12, Math.ceil(d / 6)); for (let i = 1; i <= n; i++) if (this.hull.solid(W.copy(a).lerp(b, i / n), 2.5)) return true; return false; }
  /** A spot somewhere along the deck, so that not every weapon lands in the same hole. */
  spot(o) { const i = this.hull.info, z = rand(i.z0 * .62, i.z1 * .62); return this.hull.world(rand(-.4, .4) * this.hull.half(z), i.deck * rand(.55, 1.05), z, o); }
  damage(n, src) {
    if (!this.alive) return false; if (this.team === 0) return false; this.hp -= n; if (n > 60) this.burn(src?.hitAt, clamp(n / 300, .5, 1.4)); if (this.hp > 0) { if (src?.isPlayer && n > 60) say(`${this.label} HIT  ${Math.max(1, Math.round(this.hp / this.maxHp * 100))}%`, 'good'); return true; }
    this.alive = false; this.t = 0; this.next = .2; this.hull.trim = rand(.06, .15) * (Math.random() < .5 ? -1 : 1); this.hull.list = rand(.28, .5) * (Math.random() < .5 ? -1 : 1); const big = this.type === 'carrier'; G.fx.explode(this.pos, big ? 74 : 52, { debris: 40, ring: true }); G.fx.column(this.pos.clone(), big ? 20 : 13, big ? 100 : 70, big ? 6 : 4); G.mission?.killed(this, src); return true;
  }
  burn(at, k) { if (this.fires.length > 5) return; const p = at ? at.clone() : this.spot(new THREE.Vector3()); this.fires.push(p); G.fx.column(p, 5.5 * k * this.c.fire, 130); }
  update(dt) {
    if (!this.alive) { this.go(dt); return; } this.cool -= dt; this.sam(dt); if (this.team) this.guns(dt);
  }
  /** Going down: more explosions, then the sea closes over it. */
  go(dt) {
    const h = this.hull, big = this.type === 'carrier', T_ = big ? 62 : 40; if (h.down >= 1) { this.keep = false; return; } this.t += dt; h.down = clamp((this.t - 2.5) / T_, 1e-4, 1);
    if ((this.next -= dt) < 0 && this.t < T_ * .55) { this.next = rand(1.2, 4.5); const p = this.spot(V); p.y = Math.max(4, p.y * (1 - h.down * 1.4)); G.fx.explode(p.clone(), rand(16, big ? 46 : 30), { debris: 8 }); }
    if (Math.random() < dt * 20) { const i = h.info, z = rand(i.z0, i.z1) * .8; h.world(rand(-1, 1) * h.half(z), 0, z, V); V.y = 2; G.fx.smoke(V, W.set(rand(-3, 3), rand(6, 16), rand(-3, 3)), rand(1.6, 3.6), 3, rand(14, 34), .84, .88, .9, .16, 1.1); } // air and steam
  }
  sam(dt) {
    const c = this.c; if (!this.target?.alive || (this.scan = (this.scan || rand(1)) - dt) < 0) { this.scan = 1; let b = 1e9; this.target = null; for (const a of G.aircraft) if (a.alive && !a.dying && a.team !== this.team && !a.rwy) { const d = a.pos.distanceTo(this.pos), low = .42 + .58 * smooth(35, 260, a.pos.y); if (d < c.reach * low * Math.min(1.1, signature(a, this.pos) * 1.3) && d < b) { b = d; this.target = a; } } if (!this.target && this.team === 0) { for (const m of G.missiles) if (m.strategic && m.alive && m.team) { const d = m.pos.distanceTo(this.pos); if (d < 4200 && d < b) { b = d; this.target = m; } } } }
    const t = this.target; if (!t) { this.lock = Math.max(0, this.lock - dt); return; } if (t.jamT > 0) this.lock = 0; this.lock = Math.min(1, this.lock + dt / (c.sam === 'sam2' ? 5 : 3.6) * (t.fwd ? Math.min(1, .35 + signature(t, this.pos) * .7) : 1)); if (this.cool > 0 || this.lock < 1) return;
    const salvo = this.team ? G.mission?.salvo || 1 : 1; if (G.missiles.filter(m => m.target === t && (m.w.sam || !this.team)).length >= salvo || (t.isPlayer && t.age < 6)) return; if (!this.team && Math.random() < .5) { this.cool = 6; return; } // your escorts leave most of the work to you
    this.cool = c.every * rand(.8, 1.4) * (this.type === 'carrier' ? 1.3 : 1); const q = c.tubes[this.tube++ % c.tubes.length], p = this.hull.world(q[0], q[1] + 2, q[2], new THREE.Vector3()); G.weapons.sam({ ...this.me, w: c.sam, pos: p, up: true, ship: this }, t);
  }
  /** Close-in cannons: a stream of shells at a missile in its last second, or at a jet that comes too near. */
  guns(dt) {
    const g = this.ci, me = G.player, tier = G.mission?.tier || 3; let aim = null, near = 1e9; this.kick -= dt;
    for (const m of G.missiles) if (m.alive && !m.strategic && m.team !== this.team && m.target === this) { const d = m.pos.distanceTo(this.pos); if (d < 1900 && d < near) { near = d; aim = m; } if (d < 1100 && !m.tried) { m.tried = true; const easy = m.w.type === 'cruise' ? .16 : m.w.type === 'bomb' || m.w.type === 'glide' ? .05 : m.w.speed > 1500 ? .03 : .10; if (Math.random() < easy + tier * .012) { m.doom = rand(.15, .5); } } if (m.doom !== undefined && (m.doom -= dt) < 0) { m.damage(99, this.me); if (m.owner?.isPlayer) say('SHIP SHOT DOWN YOUR MISSILE', 'warn'); } }
    if (!aim && me?.alive && !me.dying && !(me.shield > 0) && this.team !== 0) { const d = me.pos.distanceTo(this.pos); if (d < 2100) { near = d; aim = me; } }
    if (!aim) { g.on = 0; return; } if ((g.t -= dt) < 0) { g.on = !g.on; g.t = g.on ? rand(.7, 1.4) : rand(1, 2.2) * (aim.fwd ? 1.5 - tier * .1 : .5); if (g.on) { let b = 1e9; for (const q of this.c.guns) { const p = this.hull.world(...q, W), d = p.distanceToSquared(aim.pos); if (d < b) { b = d; (g.p ??= new THREE.Vector3()).copy(p); } } } } if (!g.on || !g.p) return;
    const sp = 1500, tt = g.p.distanceTo(aim.pos) / sp, wide = aim.fwd ? .030 - tier * .0025 : .010; D.copy(aim.pos).addScaledVector(aim.vel, tt).sub(g.p).normalize(); g.acc += dt * 42; G.fx.fire(g.p, Z, .05, 1.6, 3.4, 11, 6.5, 2.4, 1); this.gunHot = G.time;
    while (g.acc >= 1) { g.acc--; V.copy(D); V.x += rand(-1, 1) * wide; V.y += rand(-1, 1) * wide; V.z += rand(-1, 1) * wide; G.weapons.bullet(g.p, V.normalize().multiplyScalar(sp), 3.2, this.me, 1.1); }
  }
  dispose() { this.alive = false; this.keep = false; if (this.team) this.hull.dispose(); }
}
const NAMES = { cvk: ['CARRIER TYRANT', 'CARRIER VORAX'], ddg: ['DESTROYER HALVARD', 'DESTROYER KRESS', 'DESTROYER MORN'], ffg: ['FRIGATE SKARN', 'FRIGATE ODIL', 'FRIGATE BRANT', 'FRIGATE ULFAR'] };
/** An enemy battle group round a point: [carrier, ...escorts]. */
export function battleGroup(x, z, head, { carrier = true, ddg = 1, ffg = 1, n = 0 } = {}) {
  const l = [], put = (k, dx, dz, i) => { const cs = Math.cos(head), sn = Math.sin(head), s = new Ship(new Hull(k, 1, x + dx * cs + dz * sn, z - dx * sn + dz * cs, head + (k === 'cvk' ? 0 : rand(-.12, .12))), NAMES[k][(i + n) % NAMES[k].length]); G.ground.push(s); l.push(s); return s; };
  if (carrier) put('cvk', 0, 0, 0); const at = [[950, -900], [-1050, -300], [820, 850], [-780, 1150], [60, -1750], [1500, 150]]; let k = 0; for (let i = 0; i < ddg; i++) put('ddg', ...at[k++], i); for (let i = 0; i < ffg; i++) put('ffg', ...at[k++ % at.length], i); return l;
}
/** Your own carrier and its escorts join the fight (ocean theater only). */
export function homeFleet() { const l = [new Ship(HOME.carrier, 'YOUR CARRIER'), new Ship(HOME.escorts[0], 'ESCORT'), new Ship(HOME.escorts[1], 'ESCORT')]; G.ground.push(...l); return l; }
