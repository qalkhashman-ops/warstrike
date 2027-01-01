import * as THREE from 'three';
import { G, clamp, rand, say } from '../core/state.js';
import { W, siteById, siteWorld } from '../world/data.js';
import { surfaceAt } from '../world/terrain.js';
import { spawnJet, clearJets } from '../entities/ai.js';
import { addUnit, addStrike, clearGround, cruiseMissile, aimAt } from '../entities/launchers.js';
import { restoreCities } from '../world/city.js';
import { MAP } from '../world/maps.js';
import { HOME, catapult } from '../world/ships.js';
import { battleGroup, homeFleet } from '../entities/navy.js';
import { Feats } from './feats.js';
import { Rivals } from './rivals.js';

/* Every mission runs in both modes. `tier` 1-6 scales numbers, defences, enemy skill and how many missiles may chase you at once.
 * To add one: write a class with begin(), think(dt) and goals(), and list it in MISSIONS. */
const V = new THREE.Vector3(), v3 = (x, y, z) => new THREE.Vector3(x, y, z), pick = a => a[Math.random() * a.length | 0], shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const above = (x, z, h) => v3(x, surfaceAt(x, z) + h, z);
const PAY = { air: [420, 130], cruise: [260, 80], ballistic: [700, 220], sam: [320, 90], sam2: [520, 150], tel: [600, 180], radar: [380, 110], building: [340, 100], msl: [45, 18], carrier: [2600, 850], warship: [620, 190] };

/** The home base, looking north along the runway: the harbour city ahead, the mountains on the right, the hangars on the left. */
export function runway() { if (MAP.sea) return catapult(); const b = siteById('saqr'), at = 1080, [x, z] = siteWorld(b, at, -260), [x1, z1] = siteWorld(b, at - 1000, -260); return { base: b, pos: v3(x, surfaceAt(x, z), z), dir: v3(x1 - x, 0, z1 - z).normalize(), len: at + 1830, half: 29 }; }

class Mission {
  constructor(def, tier) { this.def = def; this.tier = tier; this.k = 1 + .24 * (tier - 1); this.t = 0; this.over = null; this.kills = 0; this.credits = 0; this.xp = 0; this.city = 100; this.salvo = 1 + (tier - 1 >> 1); this.skill = clamp(.19 + tier * .1, .28, .9); this.left = 0; }
  start() { clearJets(); clearGround(); restoreCities(); if (MAP.sea) homeFleet(); this.begin(); this.air = this.at; if (this.escort) { const r = this.rwy && runway(), p = r ? r.pos : this.at.pos; this.wingmen(2, p.x, p.z, r ? 700 : 1500); say('TWO FIGHTERS ARE COVERING YOU', 'good'); } if (this.rwy) this.at = { rwy: runway() }; }
  /** After losing a jet: back in from where this mission starts in the air, a little higher. */
  back() { const p = this.air.pos.clone(); p.y = Math.max(p.y, surfaceAt(p.x, p.z) + 700); return { pos: p, dir: this.air.dir, speed: this.air.speed }; }
  /** Where the player enters: position, direction, speed. */
  entry() { return this.at; }
  pay(kind, n = 1) { const p = PAY[kind] || [100, 30], c = Math.round(p[0] * this.k * n), x = Math.round(p[1] * this.k * n); this.credits += c; this.xp += x; G.score += x * 4; return c; }
  /** Extra credits for a medal. */
  bonus(n) { const c = Math.round(n * this.k); this.credits += c; this.xp += Math.round(c * .3); return c; }
  /** Anything destroyed ends up here. `src` is who did it. */
  killed(e, src) {
    const me = !!src?.isPlayer && e.team !== 0; if (e.isPlayer) { Feats.down(src); this.lostYou?.(src); return; }
    if (e.kind === 'air') { if (me) { this.kills++; G.kills++; Feats.kill(e, 'air', `${e.label} shot down`, e.ace && !e.rival ? 2.5 : 1); } else if (e.team !== 0) { if (!src) { if (Feats.trick(e)) src = G.player; } else if (src.team === 0) Feats.assist(e); } }
    else if (me) { G.kills++; if (e.kind === 'msl') Feats.kill(e, e.type, `${e.label} stopped`); else Feats.kill(e, e.type, `${e.label} ${e.ship ? 'sunk' : 'destroyed'}`, e.what === 'command bunker' || e.what === 'fuel farm' ? 1.5 : 1); }
    this.lost?.(e, src);
  }
  dodged(m, shot) { Feats.dodge(this.pay('msl', shot ? 1.5 : 1)); }
  /** A cruise or ballistic missile came down on its target. */
  struck(m) { if (m.team !== 1) return; const s = m.aim.site; if (!s || s.team !== 0) return; if (m.pos.distanceTo(m.aim) > 1500) return; this.city = Math.max(0, this.city - (m.type === 'ballistic' ? 34 : this.hit || 22)); say(`${s.name} HIT`, 'bad'); this.leak?.(m); }
  erecting(u) { say('LAUNCHER IS RAISING ITS MISSILE', 'warn'); }
  launched(u) { say('LAUNCH DETECTED', 'bad'); }
  end(win) { if (this.over !== null) return; this.over = win; this.overT = 3.2; say(win ? 'MISSION COMPLETE' : 'MISSION FAILED', win ? 'good' : 'bad'); if (win) { this.credits += Math.round(1100 * this.k); this.xp += Math.round(420 * this.k); } Feats.end(win); if (win) { const l = Feats.last; if (l && G.time - l.t < .6 && l.e.kind !== 'msl') G.onLastKill?.(l.e); } }
  update(dt) { if (G.player?.rwy) return; this.t += dt; if (this.over === null) { this.think(dt); Rivals.update(dt, this); if (this.city <= 0) this.end(false); } }
  bandits() { let n = 0; for (const a of G.aircraft) if (a.alive && !a.isPlayer && a.team !== 0 && !a.dying) n++; return n; }
  jets(n, where, o = {}) { for (let i = 0; i < n; i++) { const [x, z, h] = where(i), p = above(x, z, h), to = G.player ? V.copy(G.player.pos).sub(p) : V.set(-1, 0, 0); to.y = 0; spawnJet(o.id || pick(this.tier < 3 ? ['su57', 'su35'] : ['su57', 'su57', 'su35', 'su35', 'j20', 'f35', 'f22', 'typhoon', ...(this.tier > 4 ? ['j36'] : [])]), o.team ?? 1, p, to.normalize().clone(), { skill: clamp(this.skill + rand(-.1, .08), .15, 1), basic: this.tier < 3, home: v3(x, 0, z), range: 5000, ...o }); } }
  wingmen(n, x, z, h) { for (let i = 0; i < n; i++) spawnJet(pick(['f15ex', 'f18', 'f35', 'f22', 'typhoon']), 0, above(x - 250 - i * 220, z + (i % 2 ? -1 : 1) * (260 + i * 120), h), this.at.dir.clone(), { skill: .6, home: this.home || v3(x, 0, z), range: 6000 }); }
  defence(x, z, sams, big, spread) { for (let i = 0; i < sams + big; i++) { for (let k = 0; k < 30; k++) { const a = rand(6.283), r = rand(.55, 1) * spread, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, h = surfaceAt(px, pz); if (h < 5 || Math.abs(surfaceAt(px + 25, pz) - h) > 6 || Math.abs(surfaceAt(px, pz + 25) - h) > 6) { if (k < 29) continue; } addUnit(i < big ? 'sam2' : 'sam', 1, px, pz, rand(6)); break; } } }
}

class Intercept extends Mission { // cruise missiles hug the terrain towards the coast; stop them before they arrive
  begin() {
    const sea = MAP.sea, b = siteById('saqr'), [x, z] = sea ? [MAP.x - 900, MAP.z] : siteWorld(b, 1500, -260); this.at = { pos: v3(x, (sea ? 60 : b.h) + 260, z), dir: v3(1, .12, sea ? 0 : -.35).normalize(), speed: 235 }; this.waves = Math.min(4, 2 + Math.floor(this.tier / 3)); this.wave = 0; this.next = 2; this.down = 0; this.total = 0; this.hit = 14 + 2 * this.tier; for (let i = 0; i < this.waves; i++) this.total += this.size(i); if (this.tier > 2) this.wingmen(this.tier > 4 ? 2 : 1, x, z, 500); say('CRUISE MISSILES INBOUND, STAY LOW AND LOOK EAST', 'warn');
  }
  size(i) { return 3 + Math.round(this.tier * .7) + (i >> 1); }
  think(dt) {
    this.live = G.missiles.filter(m => m.alive && m.strategic && m.team === 1); if ((this.next -= dt) < 0 && this.wave < this.waves) {
      const sea = MAP.sea, n = this.size(this.wave), z0 = sea ? MAP.z + rand(-11000, 11000) : rand(-9000, 15000), city = sea ? [HOME.site] : [siteById('marsa'), siteById('marsa'), siteById('saqr')]; for (let i = 0; i < n; i++) { const x = sea ? MAP.x + rand(19000, 23000) : rand(9500, 13500), z = sea ? z0 + (i - n / 2) * 800 + rand(-300, 300) : clamp(z0 + (i - n / 2) * 900 + rand(-300, 300), -16000, 22000), p = above(x, z, sea ? 45 : 90); cruiseMissile(p, aimAt(pick(city), .5), 215 + this.tier * 9 + rand(-8, 8)); }
      if (this.tier > 1) this.jets(Math.min(4, (this.tier > 2 ? 1 : 0) + (this.tier >> 1)), i => [MAP.x + rand(9000, 14000), z0 + i * 700, 1500], { home: v3(MAP.x + (sea ? 5000 : -2000), 0, sea ? MAP.z : z0 * .5), range: 7000 }); if (this.wave) { say(`WAVE ${this.wave + 1} OF ${this.waves}`, 'warn'); } this.wave++; this.next = 62 - this.tier * 3;
    }
    if (this.wave >= this.waves && !this.live.length && this.t > 10) this.end(true); else if (!this.live.length && this.wave < this.waves) this.next = Math.min(this.next, 5);
  }
  lost(e, src) { if (e.kind === 'msl' && e.strategic) this.down++; }
  goals() { const eta = this.live?.length ? Math.min(...this.live.map(m => m.pos.distanceTo(m.aim) / Math.max(m.speed || 230, 100))) : 0; return [`STOP THE CRUISE MISSILES  ${this.down}/${this.total}`, eta ? `FIRST IMPACT IN ${Math.floor(eta / 60)}:${String(Math.floor(eta % 60)).padStart(2, '0')}` : 'NEXT WAVE FORMING']; }
}
class StrikeMission extends Mission { // hit marked buildings inside a defended weapons plant
  begin() {
    const s = this.site = siteById(pick(this.rwy ? ['forge', 'works'] : ['forge', 'works', 'depot'])), // the depot is a very long way from the runway
      all = shuffle(W.targets.filter(t => t.site === s.id)), want = 3 + this.tier, must = ['factory', 'fuel farm', this.tier > 2 ? 'command bunker' : 'warehouse'], list = [];
    for (const k of must) { const i = all.findIndex(t => t.kind === k); if (i >= 0) list.push(...all.splice(i, 1)); } while (list.length < want) list.push(all.pop()); this.targets = list.map(addStrike); this.home = v3(s.x, 0, s.z);
    this.defence(s.x, s.z, 1 + Math.round(this.tier * .7), this.tier > 3 ? 1 : 0, 3600); if (this.tier > 1) addUnit('radar', 1, s.x + 1500, s.z - 1300, 0);
    const d = v3(-1, 0, rand(-.35, .35)).normalize(), px = s.x + d.x * 17000, pz = s.z + d.z * 17000; this.at = { pos: v3(px, Math.max(surfaceAt(px, pz) + 1500, s.h + 1400), pz), dir: d.clone().negate(), speed: 265 };
    this.jets(this.tier > 1 ? 1 + (this.tier >> 1) : 0, i => [s.x - 2000 + i * 600, s.z + (i % 2 ? 1 : -1) * 2500, 2200], { home: this.home }); if (this.tier > 2) this.wingmen(1, px, pz, 1500); say(`TARGET: ${s.name}`, 'warn');
  }
  think() { if (!this.targets.some(t => t.alive)) this.end(true); }
  goals() { const n = this.targets.length, d = this.targets.filter(t => !t.alive).length; return [`DESTROY MARKED BUILDINGS  ${d}/${n}`, this.site.name]; }
}
class Hunt extends Mission { // find launchers before their countdown ends; they move after every shot
  begin() {
    this.pads = shuffle([...W.pads]); const nt = 2 + (this.tier >> 1), ns = 2 + this.tier; this.tels = []; for (let i = 0; i < nt; i++) { const p = this.pads[i], u = addUnit('tel', 1, p.x - 30, p.z, rand(6)); u.cool = 80 + i * 32 - this.tier * 4; u.pad = i; this.tels.push(u); }
    for (let i = 0; i < ns; i++) { const p = this.pads[i % Math.min(this.pads.length, nt + 2)]; addUnit(i > 3 && i % 3 === 0 ? 'sam2' : 'sam', 1, p.x + 70 * Math.cos(i * 2.1), p.z + 80 * Math.sin(i * 2.1 + 1), rand(6)); } const r = this.pads[nt]; this.radars = [addUnit('radar', 1, r.x, r.z - 60, 0)]; if (this.tier > 3) { const q = this.pads[nt + 1]; this.radars.push(addUnit('radar', 1, q.x, q.z - 60, 0)); }
    let cx = 0, cz = 0; for (const u of this.tels) { cx += u.pos.x / nt; cz += u.pos.z / nt; } this.home = v3(cx, 0, cz); const px = Math.min(cx - 13000, -2000), pz = clamp(cz, -22000, 22000); this.at = { pos: v3(px, Math.max(surfaceAt(px, pz) + 900, 1500), pz), dir: v3(1, 0, 0), speed: 265 }; this.hit = 30;
    this.jets(this.tier > 1 ? this.tier >> 1 : 0, () => [cx + rand(-2000, 2000), cz + rand(-3000, 3000), 2000], { home: this.home }); say('KILL THE RADARS TO CUT SAM RANGE', 'warn');
  }
  launched(u) { super.launched(u); setTimeout(() => { if (!u.alive || G.mission !== this) return; const free = this.pads.map((_, i) => i).filter(i => !this.tels.some(t => t.alive && t.pad === i)); if (free.length) { u.pad = pick(free); u.relocate(this.pads[u.pad].x - 30, this.pads[u.pad].z); say('LAUNCHER IS MOVING', 'warn'); } }, 9000); }
  think() { if (![...this.tels, ...this.radars].some(t => t.alive)) this.end(true); }
  goals() { const next = Math.min(...this.tels.filter(t => t.alive).map(t => t.cool)); const f = a => `${a.filter(t => !t.alive).length}/${a.length}`; return [`DESTROY LAUNCHERS ${f(this.tels)}  RADARS ${f(this.radars)}`, isFinite(next) ? `NEXT LAUNCH IN ${Math.floor(Math.max(next, 0) / 60)}:${String(Math.floor(Math.max(next, 0) % 60)).padStart(2, '0')}` : 'LAUNCHERS ARE DOWN']; }
}
class Sweep extends Mission { // clear the sky, then meet their ace
  begin() { const X = MAP.x, Z = MAP.z; this.home = v3(X + 4000, 0, Z + 2000); this.at = { pos: v3(X - 9000, 2700, Z + 2000), dir: v3(1, .02, 0).normalize(), speed: 275 }; this.need = 3 + this.tier * 2; this.down = 0; this.out = 0; this.next = 0; if (this.tier > 1) this.wingmen(this.tier > 3 ? 2 : 1, X - 9000, Z + 2000, 2400); }
  think(dt) { const n = this.bandits(), max = Math.min(6, 2 + (this.tier >> 1)); if ((this.next -= dt) < 0 && n < max && this.out < this.need) { this.next = 6; const ace = this.out === this.need - 1; this.out++; const z = MAP.z + rand(-7000, 11000); if (ace && Rivals.plan) { Rivals.enter(this, Rivals.plan.r, [MAP.x + rand(9000, 12500), z]); } else this.jets(1, () => [MAP.x + rand(9000, 12500), z, rand(1500, 3000)], ace ? { ace: true, name: 'ENEMY ACE', skill: clamp(this.skill + .25, 0, 1), id: this.tier > 5 ? 'ngf' : this.tier > 2 ? 'f22' : 'su57', home: this.home, basic: false } : { home: this.home, range: 8000 }); if (ace && !Rivals.here) say('ENEMY ACE ENTERING THE AREA', 'warn'); } if (this.down >= this.need) this.end(true); }
  lost(e) { if (e.kind === 'air' && e.team !== 0) this.down++; }
  goals() { return [`SHOOT DOWN ENEMY FIGHTERS  ${this.down}/${this.need}`, `${this.bandits()} IN THE AREA`]; }
}
class Arena extends Mission { // everyone against everyone, in waves that keep getting better
  begin() { this.home = v3(MAP.x + 500, 0, MAP.z + 3000); this.at = { pos: v3(MAP.x - 5000, 2600, MAP.z + 3000), dir: v3(1, 0, 0), speed: 270 }; this.wave = 0; this.goal = 4; this.team = 10; this.next = 0; }
  think(dt) { if (this.bandits() === 0 && this.wave >= this.goal) return this.end(true); if (this.bandits() === 0 && (this.next -= dt) < 0) { this.wave++; this.next = 3; const n = Math.min(9, 3 + this.tier + this.wave - 1); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rand(.4); this.jets(1, () => [this.home.x + Math.cos(a) * 7500, this.home.z + Math.sin(a) * 7500, rand(1500, 3200)], { team: ++this.team, id: pick(['su57', 'f22', 'f35', 'f18', 'su57', ...(this.tier > 4 ? ['f15ex', 'j36', 'ngf'] : [])]), skill: clamp(this.skill + (this.wave - 1) * .07 + rand(-.12, .1), .15, 1), home: this.home, range: 4500, basic: this.tier < 3 && this.wave < 3 }); } say(`WAVE ${this.wave} OF ${this.goal}`, 'warn'); } }
  goals() { return [`FREE FOR ALL  WAVE ${this.wave}/${this.goal}`, `${this.bandits()} FIGHTERS LEFT`]; }
}
const US = ['VIPER', 'MAKO', 'DAGGER', 'NOMAD', 'COMET', 'RANGER'], THEM = ['RAVEN', 'JACKAL', 'ONYX', 'BASALT', 'COBALT', 'SABRE', 'TUNDRA'];
class Battle extends Mission { // two sides, everybody comes back, every jet lost costs a ticket
  begin() {
    const X = MAP.x, Z = MAP.z, n = G.qName === 'low' ? 5 : 6; this.home = v3(X + 500, 0, Z + 3000); this.at = { pos: v3(X - 8500, 2700, Z + 3000), dir: v3(1, 0, 0), speed: 275 }; this.full = 16 + this.tier * 2; this.us = this.them = this.full; this.men = [{ who: 'YOU', you: true, team: 0, kills: 0, lost: 0 }];
    for (let i = 0; i < n; i++) { if (i < n - 1) this.men.push({ who: US[i], team: 0, kills: 0, lost: 0, wait: i * .2 }); this.men.push({ who: THEM[i], team: 1, kills: 0, lost: 0, wait: i * .2 }); } this.first = true; say('TWO TEAMS, EVERY JET LOST COSTS A TICKET', 'warn');
  }
  enter(q, i) {
    const s = q.team ? 1 : -1, x = this.home.x + s * (this.first ? 8200 : 9500) + rand(-400, 400), z = this.home.z + (i - this.men.length / 2) * 420 + rand(-300, 300), p = above(x, z, rand(1700, 3000)), t = this.tier, id = pick(q.team ? (t < 3 ? ['su35', 'su35', 'su57'] : ['su57', 'su35', 'j20', 'su57', ...(t > 4 ? ['j36'] : [])]) : ['f15ex', 'f18', 'f35', 'f22', 'typhoon']);
    q.p = spawnJet(id, q.team, p, v3(-s, 0, 0), { skill: clamp(this.skill + (q.team ? 0 : -.02) + rand(-.1, .08), .15, 1), basic: t < 3, home: this.home, range: 5500 }); q.p.man = q; q.wait = 7;
  }
  think(dt) { this.men.forEach((q, i) => { if (q.you || (q.p && q.p.alive && !q.p.dying)) return; if ((q.wait -= dt) < 0 && (q.team ? this.them : this.us) > 0) this.enter(q, i); }); this.first = false; if (this.them <= 0) this.end(true); else if (this.us <= 0) this.end(false); }
  lost(e, src) { if (e.kind !== 'air') return; if (e.team) this.them--; else if (e.man) this.us--; if (e.man) e.man.lost++; const q = src?.isPlayer ? this.men[0] : src?.man; if (q) q.kills++; if (!src?.isPlayer && (src?.man || src?.rival) && e.man) say(`${src.man?.who || src.label}  SHOT DOWN  ${e.man.who}`, e.team ? 'ally' : 'dim'); const l = Math.min(this.us, this.them); if (l === 5 && !this.warned) { this.warned = true; say(this.us <= this.them ? 'FIVE TICKETS LEFT FOR US' : 'FIVE TICKETS LEFT FOR THEM', this.us <= this.them ? 'bad' : 'good'); } }
  lostYou(src) { this.us--; this.men[0].lost++; const q = src?.man; if (q) q.kills++; }
  /** Everybody, best first. */
  board() { return [...this.men].sort((a, b) => b.kills - a.kills || a.lost - b.lost || (b.you ? 1 : 0) - (a.you ? 1 : 0)); }
  goals() { const k = this.board().findIndex(q => q.you) + 1; return [`TEAM BATTLE  YOU ARE ${['1ST', '2ND', '3RD'][k - 1] || k + 'TH'}`, '', { us: Math.max(this.us, 0), them: Math.max(this.them, 0), full: this.full }]; }
}
class Fleet extends Mission { // sink the carrier and everything that guards it
  begin() {
    const [x, z, h] = MAP.fleet, t = this.tier; this.ships = battleGroup(x, z, h, { ddg: t > 4 ? 2 : t > 1 ? 1 : 0, ffg: [1, 1, 2, 2, 3, 4][t - 1] }); this.flag = this.ships[0]; this.home = v3(x, 0, z); this.next = 14;
    const from = MAP.sea ? v3(MAP.x, 0, MAP.z) : v3(x + 15500, 0, z + 5500), d = from.clone().sub(this.home).setY(0).normalize(), p = this.home.clone().addScaledVector(d, 16500); this.at = { pos: v3(p.x, Math.max(surfaceAt(p.x, p.z) + 700, 1100), p.z), dir: d.clone().negate(), speed: 265 };
    this.jets(t > 1 ? 1 + (t >> 2) : 0, i => [x + d.x * 3000 + i * 500, z + d.z * 3000 - i * 600, 1900], { home: this.home, range: 5500 }); if (t > 2) this.wingmen(t > 4 ? 2 : 1, p.x, p.z, 1100); say('FLY LOW, THE SHIPS SEE YOU LATE', 'warn');
  }
  think(dt) {
    if (!this.ships.some(s => s.alive)) return this.end(true); const cap = Math.min(4, 1 + (this.tier >> 1)); if (this.flag.alive && (this.next -= dt) < 0) { this.next = 48 - this.tier * 3; if (this.bandits() < cap) { const h = this.flag.hull, o = h.world(0, 0, h.info.z0 - 40, V); this.jets(1, () => [o.x, o.z, 300], { home: this.home, range: 6500, id: pick(['su35', 'su57']) }); say('THE CARRIER IS LAUNCHING FIGHTERS', 'warn'); } }
  }
  lost(e) { if (e === this.flag) say('THE CARRIER IS GOING DOWN', 'good'); }
  goals() { const w = this.ships.slice(1), d = w.filter(s => !s.alive).length; return [`SINK THE CARRIER  ${this.flag.alive ? `${Math.ceil(this.flag.hp / this.flag.maxHp * 100)}%` : 'DONE'}`, `WARSHIPS SUNK ${d}/${w.length}`]; }
}
class Theater extends Mission { // sandbox only: the whole war at once, without an end
  begin() {
    const sea = MAP.sea, b = siteById('saqr'), [x, z] = sea ? [MAP.x - 900, MAP.z] : siteWorld(b, 1500, -260), [fx, fz, fh] = MAP.fleet; this.at = { pos: v3(x, (sea ? 0 : b.h) + 700, z), dir: v3(.9, .05, sea ? 0 : -.3).normalize(), speed: 260 }; this.home = v3(sea ? MAP.x + 9000 : 6000, 0, sea ? MAP.z : 0); this.next = 20; this.raid = 45; this.ships = battleGroup(fx, fz, fh, { ddg: 2, ffg: 2 });
    if (sea) this.ships.push(...battleGroup(MAP.x - 9500, MAP.z - 17500, .6, { ddg: 1, ffg: 2, n: 1 }), ...battleGroup(MAP.x + 5000, MAP.z + 17000, 1.9, { carrier: false, ddg: 1, ffg: 1, n: 2 }));
    else { W.pads.forEach((p, i) => { addUnit(i % 3 === 0 ? 'tel' : i % 3 === 1 ? 'radar' : 'sam', 1, p.x, p.z, i); if (i % 2) addUnit(i % 4 === 1 ? 'sam2' : 'sam', 1, p.x + 90, p.z + 70, i); }); for (const s of ['forge', 'works', 'depot']) for (const t of W.targets.filter(q => q.site === s)) addStrike(t); } this.wingmen(2, x, z, 900);
  }
  think(dt) {
    this.city = 100; const sea = MAP.sea; if ((this.next -= dt) < 0) { this.next = 22; if (this.bandits() < 3 + this.tier) this.jets(1, () => sea ? [MAP.x + rand(-4000, 19000), MAP.z + rand(-17000, 17000), rand(1500, 3500)] : [rand(8000, 20000), rand(-15000, 18000), rand(1500, 3500)], { home: this.home, range: 12000 }); }
    if ((this.raid -= dt) < 0) { this.raid = 80; const z = sea ? MAP.z + rand(-11000, 11000) : rand(-9000, 16000); for (let i = 0; i < 2 + this.tier; i++) cruiseMissile(above(sea ? MAP.x + rand(19000, 22000) : rand(10000, 14000), z + i * 800, sea ? 45 : 90), aimAt(sea ? HOME.site : pick([siteById('marsa'), siteById('salim'), siteById('saqr')]), .5), 235); say('CRUISE MISSILE RAID', 'warn'); }
  }
  goals() { const s = this.ships.filter(q => q.alive).length; return ['OPEN THEATER', `${this.bandits()} BANDITS  ${s} SHIPS${MAP.sea ? '' : `  ${G.ground.filter(g => g.alive && !g.ship).length} GROUND TARGETS`}`]; }
}
export const MISSIONS = [
  { id: 'battle', needs: 'air', name: 'TEAM BATTLE', short: 'BATTLE', cls: Battle, text: 'Two teams of fighters in one sky. Everybody who is shot down comes back, but every jet costs a ticket. The side that runs out first has lost.' },
  { id: 'intercept', needs: 'air', name: 'CRUISE MISSILE INTERCEPT', short: 'INTERCEPT', cls: Intercept, best: 'f15ex', text: 'Scramble. Low-flying cruise missiles are heading for the coast. Stop them before they reach the city and the air base.', sea: 'Scramble. Cruise missiles are skimming the waves towards your carrier. Stop them before they reach it.' },
  { id: 'strike', needs: 'ground', land: true, name: 'FACTORY STRIKE', short: 'STRIKE', cls: StrikeMission, text: 'Break into a defended weapons plant. Flatten the marked factories, depots and bunkers.' },
  { id: 'hunt', needs: 'ground', land: true, name: 'LAUNCHER HUNT', short: 'SEAD / TEL', cls: Hunt, text: 'Mobile launchers are counting down under a SAM umbrella. Kill the radars, find the launchers, do it before they fire.' },
  { id: 'fleet', needs: 'ground', name: 'CARRIER STRIKE', short: 'FLEET', cls: Fleet, text: 'An enemy aircraft carrier and its warships. Sink them all. The carrier keeps launching fighters until it goes down, and the cannons on deck shoot at you and at your missiles.' },
  { id: 'sweep', needs: 'air', name: 'AIR SUPERIORITY', short: 'SWEEP', cls: Sweep, text: 'Clear the mountains of enemy fighters. Their ace shows up last.', sea: 'Clear the sky over the fleet of enemy fighters. Their ace shows up last.' },
  { id: 'ffa', needs: 'air', name: 'FREE FOR ALL', short: 'ARENA', cls: Arena, text: 'No wingmen, no friends. Four waves, each better than the one before.' },
  { id: 'open', name: 'OPEN THEATER', short: 'OPEN', cls: Theater, sandbox: true, text: 'The whole war at once: raids, fighters, SAM sites, every plant and an enemy fleet. No end, no failure.', sea: 'The whole war at once: two carrier groups, raids on your own carrier and fighters everywhere. No end, no failure.' },
];
/** alone: this jet cannot defend itself, so two fighters come along. */
export function startMission(id, tier, onRunway = false, alone = false) { const d = MISSIONS.find(m => m.id === id && !(m.land && MAP.sea)) || MISSIONS[0]; const m = G.mission = new d.cls(d, tier); m.rwy = onRunway; m.escort = alone && id !== 'ffa'; Feats.start(m, G.menu?.id); m.start(); return m; }
