import * as THREE from 'three';
import { G, clamp, rand, say } from '../core/state.js';
import { W, siteById, siteWorld } from '../world/data.js';
import { surfaceAt } from '../world/terrain.js';
import { spawnJet, clearJets } from '../entities/ai.js';
import { addUnit, addStrike, clearGround, cruiseMissile, aimAt } from '../entities/launchers.js';
import { restoreCities } from '../world/city.js';

/* Every mission runs in both modes. `tier` 1-6 scales numbers, defences, enemy skill and how many missiles may chase you at once.
 * To add one: write a class with begin(), think(dt) and goals(), and list it in MISSIONS. */
const V = new THREE.Vector3(), v3 = (x, y, z) => new THREE.Vector3(x, y, z), pick = a => a[Math.random() * a.length | 0], shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const above = (x, z, h) => v3(x, surfaceAt(x, z) + h, z);
const PAY = { air: [420, 130], cruise: [260, 80], ballistic: [700, 220], sam: [320, 90], sam2: [520, 150], tel: [600, 180], radar: [380, 110], building: [340, 100], msl: [45, 18] };

/** The home base, looking north along the runway: the harbour city ahead, the mountains on the right, the hangars on the left. */
export function runway() { const b = siteById('saqr'), at = 1080, [x, z] = siteWorld(b, at, -260), [x1, z1] = siteWorld(b, at - 1000, -260); return { base: b, pos: v3(x, surfaceAt(x, z), z), dir: v3(x1 - x, 0, z1 - z).normalize(), len: at + 1830, half: 29 }; }

class Mission {
  constructor(def, tier) { this.def = def; this.tier = tier; this.k = 1 + .24 * (tier - 1); this.t = 0; this.over = null; this.kills = 0; this.credits = 0; this.xp = 0; this.city = 100; this.salvo = 1 + (tier - 1 >> 1); this.skill = clamp(.19 + tier * .1, .28, .9); this.left = 0; }
  start() { clearJets(); clearGround(); restoreCities(); this.begin(); this.air = this.at; if (this.escort) { const r = this.rwy && runway(), p = r ? r.pos : this.at.pos; this.wingmen(2, p.x, p.z, r ? 700 : 1500); say('TWO FIGHTERS ARE COVERING YOU', 'good'); } if (this.rwy) this.at = { rwy: runway() }; }
  /** After losing a jet: back in from where this mission starts in the air, a little higher. */
  back() { const p = this.air.pos.clone(); p.y = Math.max(p.y, surfaceAt(p.x, p.z) + 700); return { pos: p, dir: this.air.dir, speed: this.air.speed }; }
  /** Where the player enters: position, direction, speed. */
  entry() { return this.at; }
  pay(kind, n = 1, text) { const p = PAY[kind] || [100, 30], c = Math.round(p[0] * this.k * n), x = Math.round(p[1] * this.k * n); this.credits += c; this.xp += x; G.score += x * 4; if (text) say(`${text}  +${c}`, 'good'); }
  /** Anything destroyed ends up here. `src` is who did it. */
  killed(e, src) {
    const me = !!src?.isPlayer; if (e.isPlayer) return; if (e.kind === 'air') { if (me) { this.kills++; G.kills++; this.pay('air', e.ace ? 2.5 : 1, `SPLASH ${e.label}`); } }
    else if (e.kind === 'msl') { if (me) { G.kills++; this.pay(e.type, 1, `${e.label} INTERCEPTED`); } }
    else if (me) { G.kills++; this.pay(e.type, e.what === 'command bunker' || e.what === 'fuel farm' ? 1.5 : 1, `${e.label} DESTROYED`); }
    this.lost?.(e, src);
  }
  dodged(m, shot) { this.pay('msl', shot ? 1.5 : 1); }
  /** A cruise or ballistic missile came down on its target. */
  struck(m) { if (m.team !== 1) return; const s = m.aim.site; if (!s || s.team !== 0) return; if (m.pos.distanceTo(m.aim) > 1500) return; this.city = Math.max(0, this.city - (m.type === 'ballistic' ? 34 : this.hit || 22)); say(`${s.name} HIT`, 'bad'); this.leak?.(m); }
  erecting(u) { say('LAUNCHER IS RAISING ITS MISSILE', 'warn'); }
  launched(u) { say('LAUNCH DETECTED', 'bad'); }
  end(win) { if (this.over !== null) return; this.over = win; this.overT = 3.2; say(win ? 'MISSION COMPLETE' : 'MISSION FAILED', win ? 'good' : 'bad'); if (win) { this.credits += Math.round(1100 * this.k); this.xp += Math.round(420 * this.k); } }
  update(dt) { if (G.player?.rwy) return; this.t += dt; if (this.over === null) { this.think(dt); if (this.city <= 0) this.end(false); } }
  bandits() { let n = 0; for (const a of G.aircraft) if (a.alive && !a.isPlayer && a.team !== 0 && !a.dying) n++; return n; }
  jets(n, where, o = {}) { for (let i = 0; i < n; i++) { const [x, z, h] = where(i), p = above(x, z, h), to = G.player ? V.copy(G.player.pos).sub(p) : V.set(-1, 0, 0); to.y = 0; spawnJet(o.id || pick(this.tier < 3 ? ['su57', 'su35'] : ['su57', 'su57', 'su35', 'su35', 'j20', 'f35', 'f22', 'typhoon']), o.team ?? 1, p, to.normalize().clone(), { skill: clamp(this.skill + rand(-.1, .08), .15, 1), basic: this.tier < 3, home: v3(x, 0, z), range: 5000, ...o }); } }
  wingmen(n, x, z, h) { for (let i = 0; i < n; i++) spawnJet(pick(['f15sa', 'f35', 'f22', 'typhoon']), 0, above(x - 250 - i * 220, z + (i % 2 ? -1 : 1) * (260 + i * 120), h), this.at.dir.clone(), { skill: .6, home: this.home || v3(x, 0, z), range: 6000 }); }
  defence(x, z, sams, big, spread) { for (let i = 0; i < sams + big; i++) { for (let k = 0; k < 30; k++) { const a = rand(6.283), r = rand(.55, 1) * spread, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, h = surfaceAt(px, pz); if (h < 5 || Math.abs(surfaceAt(px + 25, pz) - h) > 6 || Math.abs(surfaceAt(px, pz + 25) - h) > 6) { if (k < 29) continue; } addUnit(i < big ? 'sam2' : 'sam', 1, px, pz, rand(6)); break; } } }
}

class Intercept extends Mission { // cruise missiles hug the terrain towards the coast; stop them before they arrive
  begin() {
    const b = siteById('saqr'), [x, z] = siteWorld(b, 1500, -260); this.at = { pos: v3(x, b.h + 260, z), dir: v3(1, .12, -.35).normalize(), speed: 235 }; this.waves = Math.min(4, 2 + Math.floor(this.tier / 3)); this.wave = 0; this.next = 2; this.down = 0; this.total = 0; this.hit = 14 + 2 * this.tier; for (let i = 0; i < this.waves; i++) this.total += this.size(i); if (this.tier > 2) this.wingmen(this.tier > 4 ? 2 : 1, x, z, 500); say('CRUISE MISSILES INBOUND, STAY LOW AND LOOK EAST', 'warn');
  }
  size(i) { return 3 + Math.round(this.tier * .7) + (i >> 1); }
  think(dt) {
    this.live = G.missiles.filter(m => m.alive && m.strategic && m.team === 1); if ((this.next -= dt) < 0 && this.wave < this.waves) {
      const n = this.size(this.wave), z0 = rand(-9000, 15000), city = [siteById('marsa'), siteById('marsa'), siteById('saqr')]; for (let i = 0; i < n; i++) { const x = rand(9500, 13500), z = clamp(z0 + (i - n / 2) * 900 + rand(-300, 300), -16000, 22000), p = above(x, z, 90); cruiseMissile(p, aimAt(pick(city), .5), 215 + this.tier * 9 + rand(-8, 8)); }
      if (this.tier > 1) this.jets(Math.min(4, (this.tier > 2 ? 1 : 0) + (this.tier >> 1)), i => [rand(9000, 14000), z0 + i * 700, 1500], { home: v3(-2000, 0, z0 * .5), range: 7000 }); if (this.wave) { say(`WAVE ${this.wave + 1} OF ${this.waves}`, 'warn'); } this.wave++; this.next = 62 - this.tier * 3;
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
  begin() { this.home = v3(4000, 0, 2000); this.at = { pos: v3(-9000, 2700, 2000), dir: v3(1, .02, 0).normalize(), speed: 275 }; this.need = 3 + this.tier * 2; this.down = 0; this.out = 0; this.next = 0; if (this.tier > 1) this.wingmen(this.tier > 3 ? 2 : 1, -9000, 2000, 2400); }
  think(dt) { const n = this.bandits(), max = Math.min(6, 2 + (this.tier >> 1)); if ((this.next -= dt) < 0 && n < max && this.out < this.need) { this.next = 6; const ace = this.out === this.need - 1; this.out++; const z = rand(-7000, 11000); this.jets(1, () => [rand(9000, 12500), z, rand(1500, 3000)], ace ? { ace: true, name: pick(['ACE "VOLKOV"', 'ACE "REAPER"', 'ACE "KESTREL"']), skill: clamp(this.skill + .25, 0, 1), id: this.tier > 2 ? 'f22' : 'su57', home: this.home, basic: false } : { home: this.home, range: 8000 }); if (ace) { say('ENEMY ACE ENTERING THE AREA', 'warn'); } } if (this.down >= this.need) this.end(true); }
  lost(e) { if (e.kind === 'air' && e.team !== 0) this.down++; }
  goals() { return [`SHOOT DOWN ENEMY FIGHTERS  ${this.down}/${this.need}`, `${this.bandits()} IN THE AREA`]; }
}
class Arena extends Mission { // everyone against everyone, in waves that keep getting better
  begin() { this.home = v3(500, 0, 3000); this.at = { pos: v3(-5000, 2600, 3000), dir: v3(1, 0, 0), speed: 270 }; this.wave = 0; this.goal = 4; this.team = 10; this.next = 0; }
  think(dt) { if (this.bandits() === 0 && (this.next -= dt) < 0) { if (this.wave >= this.goal) return this.end(true); this.wave++; this.next = 3; const n = Math.min(9, 3 + this.tier + this.wave - 1); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rand(.4); this.jets(1, () => [this.home.x + Math.cos(a) * 7500, this.home.z + Math.sin(a) * 7500, rand(1500, 3200)], { team: ++this.team, id: pick(['su57', 'f22', 'f35', 'f15sa', 'su57']), skill: clamp(this.skill + (this.wave - 1) * .07 + rand(-.12, .1), .15, 1), home: this.home, range: 4500, basic: this.tier < 3 && this.wave < 3 }); } say(`WAVE ${this.wave} OF ${this.goal}`, 'warn'); } }
  goals() { return [`FREE FOR ALL  WAVE ${this.wave}/${this.goal}`, `${this.bandits()} FIGHTERS LEFT`]; }
}
class Theater extends Mission { // sandbox only: the whole war at once, without an end
  begin() { const b = siteById('saqr'), [x, z] = siteWorld(b, 1500, -260); this.at = { pos: v3(x, b.h + 700, z), dir: v3(.9, .05, -.3).normalize(), speed: 260 }; this.home = v3(6000, 0, 0); this.next = 20; this.raid = 45; W.pads.forEach((p, i) => { addUnit(i % 3 === 0 ? 'tel' : i % 3 === 1 ? 'radar' : 'sam', 1, p.x, p.z, i); if (i % 2) addUnit(i % 4 === 1 ? 'sam2' : 'sam', 1, p.x + 90, p.z + 70, i); }); for (const s of ['forge', 'works', 'depot']) for (const t of W.targets.filter(q => q.site === s)) addStrike(t); this.wingmen(2, x, z, 900); }
  think(dt) { this.city = 100; if ((this.next -= dt) < 0) { this.next = 22; if (this.bandits() < 3 + this.tier) this.jets(1, () => [rand(8000, 20000), rand(-15000, 18000), rand(1500, 3500)], { home: this.home, range: 12000 }); } if ((this.raid -= dt) < 0) { this.raid = 80; const z = rand(-9000, 16000); for (let i = 0; i < 2 + this.tier; i++) cruiseMissile(above(rand(10000, 14000), z + i * 800, 90), aimAt(pick([siteById('marsa'), siteById('salim'), siteById('saqr')]), .5), 235); say('CRUISE MISSILE RAID', 'warn'); } }
  goals() { return ['OPEN THEATER', `${this.bandits()} BANDITS  ${G.ground.filter(g => g.alive).length} GROUND TARGETS`]; }
}
export const MISSIONS = [
  { id: 'intercept', needs: 'air', name: 'CRUISE MISSILE INTERCEPT', short: 'INTERCEPT', cls: Intercept, best: 'f15sa', text: 'Scramble. Low-flying cruise missiles are heading for the coast. Stop them before they reach the city and the air base.' },
  { id: 'strike', needs: 'ground', name: 'FACTORY STRIKE', short: 'STRIKE', cls: StrikeMission, text: 'Break into a defended weapons plant. Flatten the marked factories, depots and bunkers.' },
  { id: 'hunt', needs: 'ground', name: 'LAUNCHER HUNT', short: 'SEAD / TEL', cls: Hunt, text: 'Mobile launchers are counting down under a SAM umbrella. Kill the radars, find the launchers, do it before they fire.' },
  { id: 'sweep', needs: 'air', name: 'AIR SUPERIORITY', short: 'SWEEP', cls: Sweep, text: 'Clear the mountains of enemy fighters. Their ace shows up last.' },
  { id: 'ffa', needs: 'air', name: 'FREE FOR ALL', short: 'ARENA', cls: Arena, text: 'No wingmen, no friends. Four waves, each better than the one before.' },
  { id: 'open', name: 'OPEN THEATER', short: 'OPEN', cls: Theater, sandbox: true, text: 'The whole war at once: raids, fighters, SAM sites and every plant. No end, no failure.' },
];
/** alone: this jet cannot defend itself, so two fighters come along. */
export function startMission(id, tier, onRunway = false, alone = false) { const d = MISSIONS.find(m => m.id === id) || MISSIONS[0]; const m = G.mission = new d.cls(d, tier); m.rwy = onRunway; m.escort = alone && id !== 'ffa'; m.start(); return m; }
