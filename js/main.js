import * as THREE from 'three';
import { G, U, damp, clamp, smooth, say, walkVisible } from './core/state.js';
import { QUALITY } from './config.js';
import { speedTest, tagParts } from './core/speedtest.js';
import { buildTextures } from './core/textures.js';
import { installHaze, buildSky } from './core/sky.js';
import { buildShadows, updateShadows } from './core/shadows.js';
import { Post } from './core/post.js';
import { Clock, Queue } from './core/pace.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { loadWorld } from './world/data.js';
import { buildTerrain, updateTerrain, surfaceAt } from './world/terrain.js';
import { buildCities, updateCities, viewCities } from './world/city.js';
import { buildTraffic, updateTraffic } from './world/traffic.js';
import { buildTrees, updateTrees } from './world/trees.js';
import { setWeather, updateWeather } from './world/weather.js';
import { buildStorm, updateStorm, lightning } from './entities/storm.js';
import { buildClouds } from './world/clouds.js';
import { buildBases } from './world/bases.js';
import { buildRamp, updateRamp } from './world/ramp.js';
import { loadShips, buildShips, updateShips } from './world/ships.js';
import { MAP, setMap } from './world/maps.js';
import { Effects } from './entities/effects.js';
import { warm } from './core/warm.js';
import { Trails } from './entities/trails.js';
import { loadAircraft } from './entities/aircraftModels.js';
import { Weapons } from './entities/weapons.js';
import { updateAI, clearJets } from './entities/ai.js';
import { clearGround } from './entities/launchers.js';
import { Player } from './entities/player.js';
import { startMission } from './game/missions.js';
import { Career } from './game/career.js';
import { Feats } from './game/feats.js';
import { Orders } from './game/orders.js';
import { Rivals } from './game/rivals.js';
import { Pop } from './ui/pop.js';
import { Debrief, before } from './ui/debrief.js';
import { Hud } from './ui/hud.js';
import { Radar } from './ui/radar.js';
import { Menu } from './ui/menu.js';
import { Settings } from './ui/settings.js';
import { tint, sent, flash, beam } from './ui/light.js';
import { S, on, dueFrame, pace, screenRate, buzz } from './core/settings.js';
import { AIRCRAFT } from './aircraft/index.js';

const $ = id => document.getElementById(id), tick = () => new Promise(r => setTimeout(r, 16));
const store = { get(k) { try { return localStorage[k]; } catch { return undefined; } }, set(k, v) { try { localStorage[k] = v; } catch { /* private mode */ } } };
let post, player, hud, radar, menu, sheet, end, was, last = 0, downT = 0, hadLock = false, near = 6;

async function boot() {
  setMap(store.get('wsMap'));
  const params = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches;
  G.debug = params.has('debug'); G.hz = +params.get('hz') || 60; G.qName = params.get('q') || store.get('wsQuality') || (touch ? 'low' : 'medium'); if (!QUALITY[G.qName]) G.qName = 'medium'; const q = G.q = { ...QUALITY[G.qName] }; if (q.lite && !params.get('q') && Math.min(innerWidth, innerHeight) >= 640 && (navigator.deviceMemory || 4) >= 4) q.lite = false; // a tablet shows the difference and has the memory: full-size textures and jets even on LOW
  G.hzMax = G.hz; tint('warm'); const L = $('load').style; $('tip').textContent = TIPS[Math.random() * TIPS.length | 0];
  const bar = (p, t) => { const q = p * 3; L.setProperty('--p1', clamp(q, 0, 1)); L.setProperty('--p2', clamp(q - 1, 0, 1)); L.setProperty('--p3', clamp(q - 2, 0, 1)); if (t) $('loadt').textContent = sent(t); }, step = async (t, p, f) => { bar(p, t); await tick(); const n = G.scene?.children.length || 0; await f(); if (G.scene) tagParts(n, { 'SCATTERING SUNLIGHT': 'sky', 'RAISING MOUNTAINS': 'land', 'PLANTING FORESTS': 'woods', 'BUILDING CITIES': 'cities', 'STARTING TRAFFIC': 'cities', 'GATHERING CLOUDS': 'clouds' }[t] || 'rest'); if (G.debug) { G.renderer?.getContext().finish(); console.info('STEP', t); } };
  await step('STARTING RENDERER', .04, () => {
    G.renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }); // the canvas only ever receives the finished picture. The tone curve is in js/core/post.js
    G.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; G.renderer.info.autoReset = false;
    G.scene = new THREE.Scene(); walkVisible(G.scene); G.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, near, 120000); G.camera.position.set(MAP.sea ? MAP.x : -15200, 900, MAP.sea ? MAP.z : 9800); installHaze(); buildShadows(q);
  });
  await step('LOADING THE THEATER', .1, () => loadWorld(q, k => bar(.1 + k * .4))); await step('LOADING AIRCRAFT', .5, () => Promise.all([loadAircraft(q, k => bar(.5 + k * .15)), loadShips()])); await step('MAKING MATERIALS', .66, buildTextures);
  await step('SCATTERING SUNLIGHT', .72, buildSky); await step('RAISING MOUNTAINS', .78, () => { buildTerrain(q); setWeather('clear', 4); }); await step('PLANTING FORESTS', .80, () => buildTrees(q)); await step('BUILDING CITIES', .82, () => buildCities(q)); await step('STARTING TRAFFIC', .84, () => buildTraffic(q)); await step('GATHERING CLOUDS', .85, () => buildClouds(q));
  await step('ARMING', .88, () => { buildBases(); buildRamp(); buildShips(); G.fx = new Effects(q); G.trails = new Trails(q.trail); G.say = say; G.weapons = new Weapons(); buildStorm(q); });
  await step('CHECKING SYSTEMS', .92, () => {
    G.input = new Input(); G.audio = new Audio(); post = new Post(q); player = new Player(); radar = new Radar(); hud = new Hud(); G.pop = new Pop(); end = new Debrief(ending); menu = new Menu(deploy); toMenu(); G.radar = radar;
    sheet = new Settings({ quality: n => { store.set('wsQuality', n); const u = new URL(location.href); u.searchParams.delete('q'); u.hash = ''; location.replace(u); }, resized: resize, closed: () => menu.glow(), test: tell => speedTest({ frame, post, hud, player }, tell) });
    on('cap', () => { G.hz = pace.hz = screenRate(G.hzMax); post.pace(G.hz); }); on(['btn', 'btna', 'lefty'], () => { const r = document.documentElement.style, t = $('touch'); r.setProperty('--btn', S.btn / 100); r.setProperty('--btna', S.btna / 100); t.classList.toggle('lefty', S.lefty); t.dir = S.lefty ? 'rtl' : 'ltr'; }); on(['fov', 'dist'], () => { if (G.mode === 'pause' && player.p?.alive) { player.dist2 = undefined; player.cam(1); } }); on(['autores', 'keep'], () => post.gov.forget());
    addEventListener('pointerdown', () => G.audio.start(), { once: true }); addEventListener('keydown', e => { if (e.code === 'Escape' && sheet.open) sheet.show(false); });
    addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250)); document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') pause(true); });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) hadLock = G.mode === 'play'; else if (hadLock) { hadLock = false; if (G.mode === 'play' && !G.input.touch) pause(true); } }); $('resume').onclick = () => pause(false); $('restart').onclick = () => { settle(false); deploy(); }; $('quit').onclick = () => { settle(false); flash(); setTimeout(toMenu, 190); }; $('respawn').onclick = $('now').onclick = respawn; $('again').onclick = () => { settle(false); deploy(); }; $('change').onclick = () => { settle(false); flash(); setTimeout(toMenu, 190); };
  });
  await step('WARMING UP THE ENGINES', .94, async () => { frame(1 / 60); await warm(post, k => bar(.94 + k * .06)); });
  bar(1); document.body.classList.remove('loading'); G.post = post; G.pl = player; G.menu = menu; console.info('READY', G.qName); menu.glow(); last = performance.now(); requestAnimationFrame(loop);
}
function resize() { if (document.activeElement?.id === 'cap') return; /* the keyboard is up, not the screen turned */ post.resize(); hud.resize(); radar.resize(); }
/** Respawns in one game, the same in every mode. */
const LIVES = 3; let lives = LIVES, offered = false;
let drawn = 0, odd = false, intro = null; const Q = new THREE.Quaternion();
const TIPS = ['Tap a weapon twice to lock the nearest target.', 'Turning hard costs speed. Level out or dive to get it back.', 'Every jet has a best turning speed. Too fast and it swings wide, too slow and it stalls.', 'Against heat seekers, cut the throttle before you drop flares.', 'Fly across a radar missile, not towards it, and it loses you.', 'Clouds and fog hide you from heat seekers.', 'The F-22 and Su-57 can stop in mid-air: press Dodge just before a missile hits.', 'Press Spec in the F-35B below 800 km/h to hover.', 'On the runway: throttle up, then swipe up when the bar is full.', 'You can type your own frame rate limit in Settings.', 'The B-1B and the F-117 cannot shoot back, so two fighters fly with them.', 'Laser-guided bombs need clear air. Satellite-guided ones do not.', 'In the B-1B, hold Fire and the bombs move from target to target.', 'The F-117 is hardest to find at night.', 'Ships see you late if you stay below 60 metres.', 'Sea-skimming cruise missiles are the best way to sink a carrier. Bombs need several runs.', 'On the carrier, push the throttle all the way up and hold on.', 'Two kills within 15 seconds start a chain. Every kill in it pays 10% more.', 'Every jet earns its own experience. Spend it on the Upgrades page.', 'Shoot a rival down three times and you get his paint.', 'Ten kills in a jet open its first camouflage.', 'Orders have no time limit. Fly what you like and they fill up on the way.'];
function setMode(m) { G.mode = m; G.input?.release(); if (G.debug) console.info('MODE', m); document.body.dataset.mode = m; }
function clearField() { G.mission = null; player.remove(); clearJets(); clearGround(); G.weapons.clear(); G.fx.clear(); }
function toMenu() { setMode('menu'); hadLock = offered = false; downT = 0; fin = null; document.body.classList.remove('finale'); G.pop.clear(); end.hide(); Orders.refill(); clearField(); $('pause').hidden = $('down').hidden = true; menu.show(true); G.audio?.quiet(); if (document.pointerLockElement) document.exitPointerLock(); hud.clear(); post.cut(); }
async function deploy() {
  const c = G.camera, from = { p: c.position.clone(), q: c.quaternion.clone(), fov: c.fov }, near_ = G.mode === 'menu' && menu.low;
  G.audio.start(); menu.show(false); $('down').hidden = $('pause').hidden = true; end.hide(); fin = null; document.body.classList.remove('finale'); G.pop.clear(); Orders.refill(); await menu.loading?.catch(() => {}); clearField(); was = before(menu.id); G.score = G.kills = 0; G.feed.length = 0; G.feedDirty = true; G.hurt = G.shake = 0; downT = 0; settled = false; offered = false; lives = LIVES; $('lives').textContent = lives; $('now').hidden = true;
  const m = startMission(menu.mission, menu.tier, menu.low, !AIRCRAFT[menu.id].air), at = m.entry(); setMode('play'); player.deploy(menu.id, menu.loadout, at); post.cut(); Object.assign(G.input, { burner: false, edge: {}, dx: 0, dy: 0, drag: false, slot: undefined }); if (menu.mission === 'intercept' && !at.rwy) { player.thr = 1; G.input.burner = true; } G.input.lock(); radar.resize(); tint(menu.id); swoop(from, near_);
  if (G.input.touch) { try { document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); } catch { /* iPhone Safari has neither */ } }
}
/** The camera glides from wherever it was into its place behind the jet. */
function swoop(from, near_) {
  const c = G.camera;
  if (!S.calm) { const p = player.p; if (!near_) { from.p.copy(p.pos).addScaledVector(p.fwd, -150).addScaledVector(p.right, 70); from.p.y = Math.max(from.p.y + 38, surfaceAt(from.p.x, from.p.z) + 12); from.q.copy(c.quaternion); from.fov = 40; } intro = { ...from, t: 0, dur: near_ ? 2.1 : 1.7 }; document.body.classList.add('intro'); setTimeout(() => document.body.classList.remove('intro'), 2300); }
}
/** The jet is gone but the mission is not: everything waits while you decide. */
function offer() { offered = true; setMode('down'); $('now').hidden = true; tint(menu.id); $('down').classList.add('lost'); $('downt').textContent = 'Aircraft lost'; const m = G.mission; $('downs').innerHTML = `<span>${sent(m.def.name)}</span><b>Level ${m.tier}</b><span>Kills</span><b>${G.kills}</b><span>Respawns left</span><b>${lives} of ${LIVES}</b>`; $('down').hidden = false; G.pop.clear(); if (document.pointerLockElement) document.exitPointerLock(); }
/** Same mission, new jet. Kills, targets and the clock stay as they were. */
function respawn() {
  if (lives < 1 || !G.mission || G.mission.over !== null) return; lives--; offered = false; downT = 0; $('lives').textContent = lives; $('now').hidden = true; $('down').hidden = true; flash(); setMode('play'); player.deploy(menu.id, menu.loadout, G.mission.back()); player.p.shield = 6; G.hurt = G.shake = 0; G.slowT = 0; post.cut(); Object.assign(G.input, { burner: false, edge: {}, dx: 0, dy: 0, drag: false, slot: undefined, thr: undefined }); G.input.lock(); radar.resize(); swoop({ p: G.camera.position.clone(), q: G.camera.quaternion.clone(), fov: 50 }, false); say(lives ? `${lives} RESPAWN${lives > 1 ? 'S' : ''} LEFT` : 'LAST JET', 'warn'); buzz(40);
}
function pause(v) { if (v && G.mode !== 'play') return; if (v) { setMode('pause'); $('pause').hidden = false; { const c = G.renderer.domElement; $('pinfo').textContent = `${sent(G.q.label)} quality, ${post.w} by ${post.h} (${Math.round(post.scale * 100)}%), ${lastFps} frames a second${S.cap ? ` (limit ${S.cap})` : ''}${post.gov.hot > 1 ? '. The tablet is hot and slows itself down' : ''}`; } G.audio.quiet(); if (document.pointerLockElement) document.exitPointerLock(); } else { $('pause').hidden = true; setMode('play'); G.input.edge = {}; G.input.lock(); last = performance.now(); } }
G.onCatapult = () => { G.audio?.catapult(); buzz(160); G.blurKick = 1; };
G.onPlayerDown = () => { G.audio.quiet(); downT = 2.2; };
let settled = true;
/** What the buttons of the end screen do. */
function ending(k) { G.audio?.click(); if (k === 'next') menu.level(menu.tier + 1); if (k === 'next' || k === 'again') return deploy(); menu.tab = k === 'hangar' ? 'mission' : k; flash(); setTimeout(toMenu, 190); }
/** Pay out the sortie once, however it ended. A failed mission still pays for what was shot down. */
function settle(win) { const m = G.mission; if (!m || settled) return null; settled = true; if (Career.duty) Rivals.rest(); const xp = Math.round(m.xp * (win ? 1 : .7)), cr = Math.round(m.credits * (win ? 1 : .7)); return { xp, cr, up: Career.finish(m.def.id, m.tier, win, xp, cr, G.kills, menu.id, Feats.air, Feats.top), kills: G.kills }; }
function debrief(head, win) { const r = settle(win) || { xp: 0, cr: 0, up: 0, kills: G.kills }; setMode('down'); fin = null; document.body.classList.remove('finale'); G.pop.clear(); tint(menu.id); end.show(win, head, r, was); G.audio.quiet(); if (document.pointerLockElement) document.exitPointerLock(); }

/* The last kill of a mission you won: the camera leaves your jet and watches him fall, first in slow motion. The mission is over, so nothing can happen to you meanwhile. */
let fin = null; const IDLE = { mx: 0, my: 0, dx: 0, dy: 0, stickX: 0, stickY: 0, pitch: 0, roll: 0, yaw: 0, thr: 0 }, FV = new THREE.Vector3();
G.onLastKill = e => {
  const p = player.p; if (!S.killcam || !p?.alive || p.rwy) return; const v = e.vel ? e.vel.clone() : new THREE.Vector3(), L = e.fwd ? e.model.length * 4.6 : e.ship ? 330 : 190, side = FV.copy(p.pos).sub(e.pos).setY(0).normalize(); let az = Math.atan2(side.x, side.z); if (e.fwd) az += .9;
  fin = { e, at: e.pos.clone(), v, t: 0, az, L, el: e.fwd ? .16 : .30 }; p.shield = 12; G.slowT = 1.7; G.mission.overT = 2.2; document.body.classList.add('finale'); G.audio?.slowmo?.(); G.hurt = 0; post.cut();
};
function cine(dt) {
  const f = fin, c = G.camera, e = f.e; f.t += dt; if (e.fwd && e.alive) f.at.copy(e.pos); else if (e.fwd) { f.v.multiplyScalar(Math.exp(-dt * 1.2)); f.at.addScaledVector(f.v, dt); } const a = f.az + f.t * .16, d = f.L * (1 + f.t * .05); c.position.set(f.at.x + Math.sin(a) * Math.cos(f.el) * d, f.at.y + Math.sin(f.el) * d, f.at.z + Math.cos(a) * Math.cos(f.el) * d);
  const g = surfaceAt(c.position.x, c.position.z) + 8; if (c.position.y < g) c.position.y = g; c.up.set(0, 1, 0); c.fov = 40; c.updateProjectionMatrix(); c.lookAt(f.at);
}

/** Advances the simulation. Exposed for automated tests. */
export function sim(dt, a) {
  G.dt = dt; G.time += dt; U.time.value = G.time; if (fin) a = { ...IDLE, burner: a.burner }; if (G.mode === 'play') { player.update(dt, a); if (player.p?.alive) G.audio.engine(player.p, player.view); }
  if (offered) { G.fx.update(dt); G.trails.update(); return; }
  if (G.mission) { updateAI(dt); if (!G.player?.rwy) for (const g of G.ground) g.update(dt); /* the war waits until you have taken off */ if (G.mode === 'play') G.mission.update(dt); } for (let i = G.ground.length - 1; i >= 0; i--) if (!G.ground[i].alive && !G.ground[i].keep && G.ground[i].type !== 'building') G.ground.splice(i, 1);
  G.weapons.update(dt); updateCities(dt); G.fx.update(dt); G.trails.update(); G.hurt = Math.max(0, (G.hurt || 0) - dt * .9);
  { const n = $('now'), show = G.mode === 'play' && !!player.p?.dying && lives > 0 && G.mission?.over === null; if (n.hidden === show) n.hidden = !show; } // falling out of the sky: no need to wait for the ground
  if (G.mode === 'play') { const m = G.mission; if (downT > 0 && (downT -= dt) <= 0) return lives > 0 && m?.over === null ? offer() : debrief(m?.over ? 'MISSION COMPLETE' : 'AIRCRAFT LOST', !!m?.over); if (m && m.over !== null && !(downT > 0) && (m.overT -= dt) <= 0) debrief(m.over ? 'MISSION COMPLETE' : 'MISSION FAILED', m.over); }
}
let warp = 1, queue = null; const clock = new Clock(), ONCE = { dx: 0, dy: 0, mx: 0, my: 0, ability: false, dodge: false, firePress: false, flare: false, target: false, next: false, prev: false, view: false, slot: undefined, thrSet: undefined, revive: false };
function loop(now) {
  requestAnimationFrame(loop); if (G.testing) { last = now; return; } queue ??= new Queue(G.renderer.getContext()); if (queue.full(now) || !dueFrame(now)) return; const real = (now - last) / 1000; last = now; if (real <= 0) return; const slow = G.mode === 'play' && G.slowT > 0; if (slow) G.slowT -= real; warp += ((slow ? .32 : 1) - warp) * Math.min(1, real * (slow ? 14 : 4)); const dt = clock.tick(real) * warp, /* a stall dodge plays in slow motion while it saves you */ a = G.input.read();
  if (a.mute) say(G.audio.toggle() ? 'SOUND ON' : 'SOUND OFF'); if (sheet.open) a.pause = a.ok = false; if (G.mode === 'pause') { if (a.pause || a.ok) pause(false); } else if (a.pause && G.mode === 'play') return pause(true); if ((G.mode === 'down' || G.mode === 'menu') && a.ok) return G.mode === 'menu' ? menu.go() : offered ? respawn() : deploy(); if (a.revive && !$('now').hidden) respawn();
  if (G.mode !== 'pause') { if (dt <= .05) sim(dt, a); else { const m = G.mode; sim(dt / 2, a); if (G.mode === m) sim(dt / 2, { ...a, ...ONCE }); } } /* a long frame is flown in two halves; a button pressed once counts once */ frame(G.mode === 'pause' ? 0 : dt); queue.add(now); if (real < .2 || G.debug) post.adapt(Math.min(real, .2)); fps(real);
}
/** Frame rate in the status panel. With ?debug it also goes to the log, plus the average brightness of the 3D picture. */
let fN = 0, fT = 0, lastFps = 0;
function fps(real) {
  fN++; fT += real; if (fT < 1) return; const r = lastFps = Math.round(fN / fT); if (S.showfps) $('fps').textContent = r + ' FPS';
  if (G.debug) { const gl = G.renderer.getContext(), px = new Uint8Array(4), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; let sum = 0; for (let i = 0; i < 25; i++) { gl.readPixels((i % 5 + .5) * w / 5 | 0, ((i / 5 | 0) + .5) * h / 5 | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sum += px[0] + px[1] + px[2]; } const p = G.player; console.info('FRAME', G.mode, `fps=${(fN / fT).toFixed(1)}`, `hz=${Math.round(post.hz)}`, `size=${w}x${h}`, `light=${(sum / 75).toFixed(0)}`, `gl=${gl.getError()}`, p ? `speed=${p.speed | 0} alt=${p.pos.y | 0} alive=${p.alive}` : ''); }
  fN = fT = 0;
}
let blur = 0;
export function frame(dt) {
  let dof = 0, focus = 14000, mask = 60; const p = player.p, playing = G.mode !== 'menu' && p;
  if (playing) { player.cam(dt); if (fin && p.alive) cine(dt); else if (intro && p.alive) { const c = G.camera, k = Math.min(1, (intro.t += dt) / intro.dur), e = k * k * k * (k * (6 * k - 15) + 10); c.position.lerpVectors(intro.p, c.position, e); Q.copy(c.quaternion); c.quaternion.copy(intro.q).slerp(Q, e); c.fov = intro.fov + (c.fov - intro.fov) * e; c.updateProjectionMatrix(); const g = surfaceAt(c.position.x, c.position.z) + 1.4; if (c.position.y < g) c.position.y = g; if (k >= 1) { intro = null; player.fov += .1; } } else intro = null; } else { focus = menu.update(dt) * 6; dof = .5; mask = 200; }
  G.lamp = !playing ? (menu.low ? 1.5 : .9) : p.pos.y < 700 ? 1.3 * smooth(110, 12, p.pos.y - surfaceAt(p.pos.x, p.pos.z)) * (p.rwy || p.off < 20 ? 1 : 0) : 0; // floodlights of the base, at night
  { const c = G.camera, n = (playing ? p.rwy || p.off < 8 && p.pos.y - surfaceAt(p.pos.x, p.pos.z) < 60 : menu.low) ? 2.2 : near; if (c.near !== n) { c.near = n; c.updateProjectionMatrix(); post?.cut(); } } // close to the ground the camera must not cut into it
  G.fine = (post ? post.scale : 1) * [1, .85, .7, .55][G.ease]; G.camera.updateMatrixWorld(); updateWeather(dt); updateStorm(dt); updateShadows(); updateTerrain(); viewCities(); updateRamp(); updateShips(dt); updateTrees(); updateTraffic(post ? post.h : innerHeight); const boost = playing && p.alive && p.ctl.boost ? 1 : 0; blur += (boost - blur) * damp(3, dt); const kick = Math.min(1, G.blurKick); if (playing && player.view === 2) mask = 4; if (fin) mask = 0;
  if (G.debug && drawn < 3) console.info('DRAW', ++drawn);
  G.ink.u.uA.value = S.huda / 100 * (intro ? smooth(.55, 1, intro.t / intro.dur) : 1); // drawn into the same picture, so it has to be ready before it
  if (G.mode === 'play' && p?.alive && !fin) { odd = !odd; const fast = dt < .0105; if (!fast || odd) hud.draw(player); if (!fast || !odd) radar.draw(p, player); } /* above 95 frames a second the two take turns */ else if (G.mode !== 'pause') { hud.clear(); if (G.mode === 'down' || G.mode === 'play') hud.feed(); }
  G.renderer.info.reset(); post.render({ mb: playing ? .05 + blur * .05 + kick * .5 : .2, radial: playing && p.alive ? blur * .006 + kick * .04 + (p.hyp || 0) * .022 : 0, heat: playing ? player.shimmer() : null, mask, focus, dof, near: 0, clear: playing ? G.camera.position.y - surfaceAt(G.camera.position.x, G.camera.position.z) : 60, hurt: playing ? Math.max(G.hurt, p.alive && p.hp / p.maxHp < .28 ? .35 + Math.sin(G.time * 5) * .12 : 0) : 0, g: playing && p.alive ? clamp(p.tunnel, 0, .95) : 0 });
}
/** Android back button. Returns false when there is nothing left to close, and the app may exit. */
function back() {
  if (sheet?.open) { sheet.show(false); return true; }
  if (G.mode === 'play') { pause(true); return true; } if (G.mode === 'pause' || G.mode === 'down') { settle(false); toMenu(); return true; } return false;
}
window.WARSTRIKE = { G, sim, frame, back, Career, setWeather, lightning };
boot().catch(e => { console.error(e); $('loadt').textContent = /webgl/i.test(e.message) ? 'THIS BROWSER HAS WEBGL TURNED OFF OR UNSUPPORTED' : 'START-UP FAILED: ' + e.message; });
