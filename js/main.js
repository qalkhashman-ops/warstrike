import * as THREE from 'three';
import { G, U, damp, clamp, smooth, say } from './core/state.js';
import { QUALITY } from './config.js';
import { buildTextures } from './core/textures.js';
import { installHaze, buildSky } from './core/sky.js';
import { buildShadows, updateShadows } from './core/shadows.js';
import { Post } from './core/post.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { loadWorld } from './world/data.js';
import { buildTerrain, updateTerrain } from './world/terrain.js';
import { buildCities, updateCities, viewCities } from './world/city.js';
import { buildTraffic, updateTraffic } from './world/traffic.js';
import { buildTrees, updateTrees } from './world/trees.js';
import { setWeather, updateWeather } from './world/weather.js';
import { buildStorm, updateStorm, lightning } from './entities/storm.js';
import { buildClouds } from './world/clouds.js';
import { buildBases } from './world/bases.js';
import { Effects } from './entities/effects.js';
import { warm } from './core/warm.js';
import { Trails } from './entities/trails.js';
import { loadAircraft } from './entities/aircraftModels.js';
import { Weapons } from './entities/weapons.js';
import { updateAI, clearJets } from './entities/ai.js';
import { clearGround } from './entities/launchers.js';
import { Player } from './entities/player.js';
import { startMission } from './game/missions.js';
import { Career, RANKS } from './game/career.js';
import { Hud } from './ui/hud.js';
import { Radar } from './ui/radar.js';
import { Menu } from './ui/menu.js';

const $ = id => document.getElementById(id), tick = () => new Promise(r => setTimeout(r, 16));
const store = { get(k) { try { return localStorage[k]; } catch { return undefined; } }, set(k, v) { try { localStorage[k] = v; } catch { /* private mode */ } } };
let post, player, hud, radar, menu, last = 0, downT = 0, hadLock = false, near = 6;

async function boot() {
  const params = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches;
  G.debug = params.has('debug'); G.hz = +params.get('hz') || 60; G.qName = params.get('q') || store.get('wsQuality') || (touch ? 'low' : 'medium'); if (!QUALITY[G.qName]) G.qName = 'medium'; const q = G.q = { ...QUALITY[G.qName] }; if (q.lite && !params.get('q') && Math.min(innerWidth, innerHeight) >= 640 && (navigator.deviceMemory || 4) >= 4) q.lite = false; // a tablet shows the difference and has the memory: full-size textures and jets even on LOW G.invert = store.get('wsInvert') === '1';
  const bar = (p, t) => { $('loadb').style.transform = `scaleX(${p})`; if (t) $('loadt').textContent = t; }, step = async (t, p, f) => { bar(p, t); await tick(); await f(); if (G.debug) { G.renderer?.getContext().finish(); console.info('STEP', t); } };
  await step('STARTING RENDERER', .04, () => {
    G.renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance', stencil: false }); G.renderer.toneMapping = THREE.ACESFilmicToneMapping; G.renderer.toneMappingExposure = 1.0; // applied once, in the final pass
    G.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; G.renderer.info.autoReset = false;
    G.scene = new THREE.Scene(); G.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, near, 120000); G.camera.position.set(-15200, 900, 9800); installHaze(); buildShadows(q);
  });
  await step('LOADING THE THEATER', .1, () => loadWorld(q, k => bar(.1 + k * .4))); await step('LOADING AIRCRAFT', .5, () => loadAircraft(q, k => bar(.5 + k * .15))); await step('MAKING MATERIALS', .66, buildTextures);
  await step('SCATTERING SUNLIGHT', .72, buildSky); await step('RAISING MOUNTAINS', .78, () => { buildTerrain(q); setWeather('clear', 4); }); await step('PLANTING FORESTS', .80, () => buildTrees(q)); await step('BUILDING CITIES', .82, () => buildCities(q)); await step('STARTING TRAFFIC', .84, () => buildTraffic(q)); await step('GATHERING CLOUDS', .85, () => buildClouds(q));
  await step('ARMING', .88, () => { buildBases(); G.fx = new Effects(q); G.trails = new Trails(q.trail); G.say = say; G.weapons = new Weapons(); buildStorm(q); });
  await step('CHECKING SYSTEMS', .92, () => {
    G.input = new Input(); G.audio = new Audio(); post = new Post(q); player = new Player(); radar = new Radar(); hud = new Hud(); menu = new Menu(deploy, n => { store.set('wsQuality', n); const u = new URL(location.href); u.searchParams.delete('q'); u.hash = ''; location.replace(u); }); toMenu();
    addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250)); document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') pause(true); });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) hadLock = G.mode === 'play'; else if (hadLock) { hadLock = false; if (G.mode === 'play' && !G.input.touch) pause(true); } }); $('resume').onclick = () => pause(false); $('restart').onclick = () => deploy(); $('quit').onclick = () => { settle(false); toMenu(); }; $('again').onclick = () => deploy(); $('change').onclick = toMenu;
  });
  await step('WARMING UP THE ENGINES', .94, async () => { frame(1 / 60); await warm(post, k => bar(.94 + k * .06)); });
  bar(1); document.body.classList.remove('loading'); G.post = post; G.pl = player; G.menu = menu; console.info('READY', G.qName); last = performance.now(); requestAnimationFrame(loop);
}
function resize() { post.resize(); hud.resize(); radar.resize(); }
let drawn = 0, odd = false;
function setMode(m) { G.mode = m; G.input?.release(); if (G.debug) console.info('MODE', m); document.body.dataset.mode = m; }
function clearField() { G.mission = null; player.remove(); clearJets(); clearGround(); G.weapons.clear(); G.fx.clear(); }
function toMenu() { setMode('menu'); hadLock = false; clearField(); $('pause').hidden = $('down').hidden = true; menu.show(true); G.audio?.quiet(); if (document.pointerLockElement) document.exitPointerLock(); hud.clear(); post.cut(); }
async function deploy() {
  G.audio.start(); menu.show(false); $('down').hidden = $('pause').hidden = true; await menu.loading?.catch(() => {}); clearField(); G.score = G.kills = 0; G.feed.length = 0; G.feedDirty = true; G.hurt = G.shake = 0; downT = 0; settled = false;
  const m = startMission(menu.mission, menu.tier), at = m.entry(); setMode('play'); player.deploy(menu.id, menu.loadout, at.pos, at.dir, at.speed); post.cut(); Object.assign(G.input, { burner: false, edge: {}, dx: 0, dy: 0, drag: false, slot: undefined }); if (menu.mission === 'intercept') { player.thr = 1; G.input.burner = true; } G.input.lock(); radar.resize();
  if (G.input.touch) { try { document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); } catch { /* iPhone Safari has neither */ } }
}
function pause(v) { if (v && G.mode !== 'play') return; if (v) { setMode('pause'); $('pause').hidden = false; { const c = G.renderer.domElement; $('pinfo').textContent = `${G.q.label}   ${post.scene.rt.width} x ${post.scene.rt.height}   ${lastFps} FPS${post.held && post.held < G.hz * .9 ? `   HELD AT ${post.held}, SCREEN CAN DO ${G.hz}` : ''}`; } G.audio.quiet(); if (document.pointerLockElement) document.exitPointerLock(); } else { $('pause').hidden = true; setMode('play'); G.input.edge = {}; G.input.lock(); last = performance.now(); } }
G.onPlayerDown = () => { G.audio.quiet(); downT = 3; };
let settled = true;
/** Pay out the sortie once, however it ended. A failed mission still pays for what was shot down. */
function settle(win) { const m = G.mission; if (!m || settled) return null; settled = true; const xp = Math.round(m.xp * (win ? 1 : .7)), cr = Math.round(m.credits * (win ? 1 : .7)); return { xp, cr, up: Career.finish(m.def.id, m.tier, win, xp, cr, G.kills), kills: G.kills }; }
function debrief(title, win) {
  const m = G.mission, r = settle(win) || { xp: 0, cr: 0, up: 0, kills: G.kills }; setMode('down'); $('downt').textContent = title; $('down').classList.toggle('lost', !win); const row = (a, b) => `<span>${a}</span><b>${b}</b>`;
  $('downs').innerHTML = row(m?.def.name || '', `LEVEL ${m?.tier || 1}`) + row('Kills', r.kills) + (Career.duty ? row('Experience', `+${r.xp}`) + row('Credits', `+${r.cr}`) + row('Rank', Career.rankName) + (r.up > 0 ? `<span class="up">PROMOTED TO ${RANKS[Career.rank][0]}. Level ${Career.maxTier} missions are open.</span>` : '') : ''); $('down').hidden = false; G.audio.quiet(); if (document.pointerLockElement) document.exitPointerLock();
}

/** Advances the simulation. Exposed for automated tests. */
export function sim(dt, a) {
  G.dt = dt; G.time += dt; U.time.value = G.time; if (G.mode === 'play') { player.update(dt, a); if (player.p?.alive) G.audio.engine(player.p, player.view); }
  if (G.mission) { updateAI(dt); for (const g of G.ground) g.update(dt); if (G.mode === 'play') G.mission.update(dt); } for (let i = G.ground.length - 1; i >= 0; i--) if (!G.ground[i].alive && !G.ground[i].keep && G.ground[i].type !== 'building') G.ground.splice(i, 1);
  G.weapons.update(dt); updateCities(dt); G.fx.update(dt); G.trails.update(); G.hurt = Math.max(0, (G.hurt || 0) - dt * .9);
  if (G.mode === 'play') { const m = G.mission; if (downT > 0 && (downT -= dt) <= 0) return debrief(m?.over ? 'MISSION COMPLETE' : 'AIRCRAFT LOST', !!m?.over); if (m && m.over !== null && !(downT > 0) && (m.overT -= dt) <= 0) debrief(m.over ? 'MISSION COMPLETE' : 'MISSION FAILED', m.over); }
}
let warp = 1;
function loop(now) {
  requestAnimationFrame(loop); const real = (now - last) / 1000; last = now; if (real <= 0) return; const slow = G.mode === 'play' && G.slowT > 0; if (slow) G.slowT -= real; warp += ((slow ? .32 : 1) - warp) * Math.min(1, real * (slow ? 14 : 4)); const dt = Math.min(real, .05) * warp, /* a stall dodge plays in slow motion while it saves you */ a = G.input.read();
  if (a.mute) say(G.audio.toggle() ? 'SOUND ON' : 'SOUND OFF'); if (G.mode === 'pause') { if (a.pause || a.ok) pause(false); } else if (a.pause && G.mode === 'play') return pause(true); if ((G.mode === 'down' || G.mode === 'menu') && a.ok) return deploy();
  if (G.mode !== 'pause') sim(dt, a); frame(G.mode === 'pause' ? 0 : dt); if (real < .2 || G.debug) post.adapt(Math.min(real, .2)); fps(real);
}
/** Frame rate in the status panel. With ?debug it also goes to the log, plus the average brightness of the 3D picture. */
let fN = 0, fT = 0, lastFps = 0;
function fps(real) {
  fN++; fT += real; if (fT < 1) return; const r = lastFps = Math.round(fN / fT); $('fps').textContent = r + ' FPS';
  if (G.debug) { const gl = G.renderer.getContext(), px = new Uint8Array(4), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; let sum = 0; for (let i = 0; i < 25; i++) { gl.readPixels((i % 5 + .5) * w / 5 | 0, ((i / 5 | 0) + .5) * h / 5 | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sum += px[0] + px[1] + px[2]; } const p = G.player; console.info('FRAME', G.mode, `fps=${(fN / fT).toFixed(1)}`, `hz=${Math.round(post.hz)}`, `size=${w}x${h}`, `light=${(sum / 75).toFixed(0)}`, `gl=${gl.getError()}`, p ? `speed=${p.speed | 0} alt=${p.pos.y | 0} alive=${p.alive}` : ''); }
  fN = fT = 0;
}
let blur = 0;
export function frame(dt) {
  let dof = 0, focus = 14000, mask = 60; const p = player.p, playing = G.mode !== 'menu' && p;
  if (playing) player.cam(dt); else { focus = menu.update(dt) * 6; dof = .5; mask = 200; }
  G.camera.updateMatrixWorld(); updateWeather(dt); updateStorm(dt); updateShadows(); updateTerrain(); viewCities(); updateTrees(); updateTraffic(post ? post.scene.rt.height : innerHeight); const boost = playing && p.alive && p.ctl.boost ? 1 : 0; blur += (boost - blur) * damp(3, dt); const kick = Math.min(1, G.blurKick); if (playing && player.view === 2) mask = 4;
  if (G.debug && drawn < 3) console.info('DRAW', ++drawn);
  G.renderer.info.reset(); post.render({ mb: playing ? .05 + blur * .05 + kick * .5 : .2, radial: playing && p.alive ? blur * .006 + kick * .04 : 0, heat: playing ? player.shimmer() : null, mask, focus, dof, near: 0, hurt: playing ? Math.max(G.hurt, p.alive && p.hp / p.maxHp < .28 ? .35 + Math.sin(G.time * 5) * .12 : 0) : 0, g: playing && p.alive ? clamp(p.tunnel, 0, .95) : 0 });
  if (G.mode === 'play' && p?.alive) { odd = !odd; const fast = dt < .0105; if (!fast || odd) hud.draw(player); if (!fast || !odd) radar.draw(p, player); } /* above 95 frames a second the two take turns */ else if (G.mode !== 'pause') { hud.clear(); if (G.mode === 'down' || G.mode === 'play') hud.feed(); }
}
/** Android back button. Returns false when there is nothing left to close, and the app may exit. */
function back() {
  if (!$('creditbox').hidden) { $('creditbox').hidden = true; return true; }
  if (G.mode === 'play') { pause(true); return true; } if (G.mode === 'pause' || G.mode === 'down') { settle(false); toMenu(); return true; } return false;
}
window.WARSTRIKE = { G, sim, frame, back, Career, setWeather, lightning };
boot().catch(e => { console.error(e); $('loadt').textContent = /webgl/i.test(e.message) ? 'THIS BROWSER HAS WEBGL TURNED OFF OR UNSUPPORTED' : 'START-UP FAILED: ' + e.message; });
