import * as THREE from 'three';
import { G, U, damp, clamp, smooth, say } from './core/state.js';
import { QUALITY, MACH } from './config.js';
import { buildTextures } from './core/textures.js';
import { installHaze, buildSky } from './core/sky.js';
import { buildShadows, updateShadows } from './core/shadows.js';
import { Post } from './core/post.js';
import { Input } from './core/input.js';
import { Audio } from './core/audio.js';
import { buildTerrain, updateTerrain } from './world/terrain.js';
import { buildCities, updateCities } from './world/city.js';
import { buildBases, updateBases } from './world/bases.js';
import { Effects } from './entities/effects.js';
import { Trails } from './entities/trails.js';
import { loadAircraft } from './entities/aircraftModels.js';
import { Weapons } from './entities/weapons.js';
import { buildLaunchers, resetLaunchers } from './entities/launchers.js';
import { buildAI, updateAI, spawnAI } from './entities/ai.js';
import { Player } from './entities/player.js';
import { Hud } from './ui/hud.js';
import { Radar } from './ui/radar.js';
import { Menu } from './ui/menu.js';

const $ = id => document.getElementById(id), tick = () => new Promise(r => setTimeout(r, 16));
const store = { get(k) { try { return localStorage[k]; } catch { return undefined; } }, set(k, v) { try { localStorage[k] = v; } catch { /* private mode */ } } };
let post, player, hud, radar, menu, last = 0, downT = 0, hadLock = false;

async function boot() {
  const params = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches;
  G.debug = params.has('debug'); G.hz = +params.get('hz') || 60; G.qName = params.get('q') || store.get('wsQuality') || (touch ? 'low' : 'medium'); if (!QUALITY[G.qName]) G.qName = 'medium'; const q = G.q = QUALITY[G.qName]; G.invert = store.get('wsInvert') === '1';
  const step = async (t, p, f) => { $('loadt').textContent = t; $('loadb').style.transform = `scaleX(${p})`; await tick(); await f(); };
  await step('STARTING RENDERER', .05, () => {
    G.renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance', stencil: false }); G.renderer.toneMapping = THREE.ACESFilmicToneMapping; G.renderer.toneMappingExposure = 1.0; // applied once, in the final pass
     G.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; G.renderer.info.autoReset = false;
    G.scene = new THREE.Scene(); G.camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 1.5, 48000); G.camera.position.set(-5200, 1360, 1140); installHaze(); buildShadows(q);
  });
  await step('GENERATING MATERIALS', .12, buildTextures); await step('LOADING AIRCRAFT', .2, () => loadAircraft(q, k => { $('loadb').style.transform = `scaleX(${.2 + k * .15})`; $('loadt').textContent = `LOADING AIRCRAFT ${Math.round(k * 100)}%`; })); await step('SCATTERING SUNLIGHT', .35, () => buildSky(q)); await step('RAISING MOUNTAINS', .45, () => buildTerrain(q)); await step('BUILDING CITIES', .65, () => buildCities(q));
  await step('ARMING BASES', .75, () => { buildBases(); G.fx = new Effects(q); G.trails = new Trails(q.trail); G.say = say; G.weapons = new Weapons(); buildLaunchers(); buildAI(); });
  await step('CHECKING SYSTEMS', .88, () => {
    G.input = new Input(); G.audio = new Audio(); post = new Post(q); player = new Player(); radar = new Radar(); hud = new Hud(); menu = new Menu(deploy, n => { store.set('wsQuality', n); const u = new URL(location.href); u.searchParams.delete('q'); u.hash = ''; location.replace(u); }); toMenu();
    G.renderer.compile(G.scene, G.camera); addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250)); document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') pause(true); });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) hadLock = G.mode === 'play'; else if (hadLock) { hadLock = false; if (G.mode === 'play' && !G.input.touch) pause(true); } }); $('resume').onclick = () => pause(false); $('quit').onclick = toMenu; $('again').onclick = () => deploy(menu.id); $('change').onclick = toMenu;
  });
  $('loadb').style.transform = 'scaleX(1)'; document.body.classList.remove('loading'); G.post = post; G.pl = player; console.info('READY', G.qName); last = performance.now(); requestAnimationFrame(loop);
}
function resize() { post.resize(); hud.resize(); radar.resize(); }
function setMode(m) { G.mode = m; if (G.debug) console.info('MODE', m); document.body.dataset.mode = m; }
function toMenu() { setMode('menu'); hadLock = false; $('pause').hidden = $('down').hidden = true; menu.show(true); G.audio?.quiet(); if (document.pointerLockElement) document.exitPointerLock(); if (G.player) { G.player.alive = false; G.player.root.visible = false; } hud.clear(); }
function deploy(id) {
  G.audio.start(); if (G.over || !G.player) { G.over = false; G.score = G.kills = 0; G.city = G.enemy = 100; }
  G.weapons.clear(); resetLaunchers(); for (const a of G.aircraft) if (!a.isPlayer) spawnAI(a, true); G.feed.length = 0; G.feedDirty = true; G.hurt = 0; G.shake = 0; downT = 0;
  menu.id = id; menu.show(false); $('down').hidden = $('pause').hidden = true; setMode('play'); player.deploy(id, menu.loadout); post.cut(); G.input.burner = false; G.input.edge = {}; G.input.dx = G.input.dy = 0; G.input.lock(); radar.resize(); say(`${player.p.spec.name} AIRBORNE`, 'good');
  if (G.input.touch) { try { document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); } catch { /* iPhone Safari has neither */ } }
}
function pause(v) { if (v && G.mode !== 'play') return; if (v) { setMode('pause'); $('pause').hidden = false; G.audio.quiet(); if (document.pointerLockElement) document.exitPointerLock(); } else { $('pause').hidden = true; setMode('play'); G.input.edge = {}; G.input.lock(); last = performance.now(); } }
G.onPlayerDown = () => { G.audio.quiet(); downT = 2.4; };
function finish(win) { G.over = true; $('downt').textContent = win ? 'THEATER SECURED' : 'PORT MERIDIAN HAS FALLEN'; showDown(); }
function showDown() { setMode('down'); $('downs').textContent = `SCORE ${G.score}   KILLS ${G.kills}`; $('down').hidden = false; G.audio.quiet(); if (document.pointerLockElement) document.exitPointerLock(); }

/** Advances the simulation. Exposed for automated tests. */
export function sim(dt, a) {
  G.dt = dt; G.time += dt; U.time.value = G.time;
  if (G.mode === 'play') { player.update(dt, a); if (player.p.alive) G.audio.engine(player.p); }
  updateAI(dt); for (const g of G.ground) g.update(dt); G.weapons.update(dt); updateCities(dt); updateBases(); G.fx.update(dt); G.trails.update();
  G.hurt = Math.max(0, (G.hurt || 0) - dt * .9);
  if (G.mode === 'play') { if (downT > 0 && (downT -= dt) <= 0) { $('downt').textContent = 'AIRCRAFT LOST'; showDown(); } if (G.city <= 0) finish(false); else if (G.enemy <= 0) finish(true); } else { G.city = Math.max(G.city, 1); G.enemy = Math.max(G.enemy, 1); }
}
function loop(now) {
  requestAnimationFrame(loop); const real = (now - last) / 1000; last = now; if (real <= 0) return; const dt = Math.min(real, .05), a = G.input.read();
  if (a.mute) say(G.audio.toggle() ? 'SOUND ON' : 'SOUND OFF'); if (G.mode === 'pause') { if (a.pause || a.ok) pause(false); } else if (a.pause && G.mode === 'play') return pause(true); if (G.mode === 'down' && a.ok) return deploy(menu.id); if (G.mode === 'menu' && a.ok) return deploy(menu.id);
  if (G.mode !== 'pause') sim(dt, a); frame(G.mode === 'pause' ? 0 : dt); if (real < .2 || G.debug) post.adapt(Math.min(real, .2)); fps(real);
}
/** Frame rate in the status panel. With ?debug it also goes to the log, plus the average brightness of the 3D picture. */
let fN = 0, fT = 0;
function fps(real) {
  fN++; fT += real; if (fT < 1) return; const r = Math.round(fN / fT); $('fps').textContent = r + ' FPS';
  if (G.debug) { const gl = G.renderer.getContext(), px = new Uint8Array(4), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; let sum = 0; for (let i = 0; i < 25; i++) { gl.readPixels((i % 5 + .5) * w / 5 | 0, ((i / 5 | 0) + .5) * h / 5 | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sum += px[0] + px[1] + px[2]; } const p = G.player; console.info('FRAME', G.mode, `fps=${(fN / fT).toFixed(1)}`, `hz=${Math.round(post.hz)}`, `size=${w}x${h}`, `light=${(sum / 75).toFixed(0)}`, `gl=${gl.getError()}`, p ? `speed=${p.speed | 0} alt=${p.pos.y | 0} alive=${p.alive}` : ''); }
  fN = fT = 0;
}
let blur = 0;
export function frame(dt) {
  let dof = .16, focus = 6500, near = 0, mask = 70; const p = player.p, playing = G.mode !== 'menu' && p;
  if (playing) player.cam(dt); else { focus = menu.update(dt); dof = .75; mask = focus + 40; }
  G.camera.updateMatrixWorld(); updateShadows(); updateTerrain(); const boost = playing && p.alive && p.ctl.boost ? 1 : 0; blur += (boost - blur) * damp(3, dt); const kick = Math.min(1, G.blurKick);
  if (playing && p.alive && player.target && player.lock > .3) { focus = clamp(player.target.pos.distanceTo(p.pos) * 1.4, 2500, 6500); dof = .3; } if (playing && player.view === 2) mask = 4;
  G.renderer.info.reset(); post.render({ mb: playing ? .28 + blur * .4 + kick * .7 : .25, radial: playing && p.alive ? blur * .026 + smooth(1.05, 1.8, p.speed / MACH) * .018 + kick * .05 : 0, heat: playing ? player.shimmer() : null, mask, focus, dof, near, hurt: playing ? Math.max(G.hurt, p.alive && p.hp / p.maxHp < .28 ? .35 + Math.sin(G.time * 5) * .12 : 0) : 0, g: playing && p.alive ? clamp((p.g - 9.5) / 9, 0, .42) : 0 });
  if (G.mode === 'play' && p.alive) { hud.draw(player); radar.draw(p, player); } else if (G.mode !== 'pause') { hud.clear(); if (G.mode === 'down' || G.mode === 'play') hud.feed(); }
}
/** Android back button. Returns false when there is nothing left to close, and the app may exit. */
function back() {
  if (!$('creditbox').hidden) { $('creditbox').hidden = true; return true; }
  if (G.mode === 'play') { pause(true); return true; } if (G.mode === 'pause' || G.mode === 'down') { toMenu(); return true; } return false;
}
window.WARSTRIKE = { G, sim, frame, back };
boot().catch(e => { console.error(e); $('loadt').textContent = /webgl/i.test(e.message) ? 'THIS BROWSER HAS WEBGL TURNED OFF OR UNSUPPORTED' : 'START-UP FAILED: ' + e.message; });
