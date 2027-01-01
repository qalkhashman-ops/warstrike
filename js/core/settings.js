/* Every option of the settings screen, in one list. Add a line here and it shows up in the menu, is saved on the device and can be read as S.<id>.
 * type: range (min, max, step, unit), toggle, choice (opts: [value, label]), cap (the frame-rate box), action (run by the screen itself). */
export const GROUPS = [
  { id: 'picture', name: 'Picture', items: [
    { id: 'quality', name: 'Quality', type: 'choice', def: '', opts: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], note: 'Changing this restarts the game.' },
    { id: 'cap', name: 'Frame rate limit', type: 'cap', def: 0, min: 30, max: 999 },
    { id: 'showfps', name: 'Show frame rate', type: 'toggle', def: true },
    { id: 'autores', name: 'Automatic resolution', type: 'toggle', def: true, note: 'Lowers sharpness for a moment when the tablet cannot keep up.' },
    { id: 'keep', name: 'Automatic resolution favours', type: 'choice', def: 'smooth', opts: [['smooth', 'Smoothness'], ['balanced', 'Balance'], ['sharp', 'Sharpness']], needs: s => s.autores, why: 'Only with automatic resolution.' },
    { id: 'res', name: 'Resolution', type: 'range', def: 100, min: 40, max: 100, step: 5, unit: '%', needs: s => !s.autores, why: 'Turn off automatic resolution to set it yourself.' },
    { id: 'sharp', name: 'Sharpness', type: 'range', def: 100, min: 0, max: 250, step: 10, unit: '%' },
    { id: 'bright', name: 'Brightness', type: 'range', def: 100, min: 60, max: 160, step: 5, unit: '%' },
    { id: 'colour', name: 'Colour strength', type: 'range', def: 100, min: 0, max: 160, step: 5, unit: '%' },
    { id: 'bloom', name: 'Glow around lights', type: 'range', def: 100, min: 0, max: 250, step: 10, unit: '%' },
    { id: 'mblur', name: 'Motion blur', type: 'range', def: 100, min: 0, max: 200, step: 10, unit: '%' },
    { id: 'gblur', name: 'Blur when pulling hard', type: 'range', def: 100, min: 0, max: 100, step: 10, unit: '%' },
    { id: 'clouds', name: 'Volumetric clouds', type: 'toggle', def: true, note: 'Off is faster. Clouds still hide you from heat seekers.' },
    { id: 'shade', name: 'Tree shadows', type: 'toggle', def: true },
    { id: 'traffic', name: 'City traffic', type: 'toggle', def: true },
    { id: 'heat', name: 'Heat haze behind engines', type: 'toggle', def: true },
    { id: 'test', name: 'Speed test', type: 'action', act: 'Run', note: 'Shows what costs your tablet the most. Pause a flight first, then open the settings there. Takes about 20 seconds.' } ] },
  { id: 'camera', name: 'Camera', items: [
    { id: 'fov', name: 'Field of view', type: 'range', def: 100, min: 75, max: 135, step: 5, unit: '%' },
    { id: 'dist', name: 'Camera distance', type: 'range', def: 100, min: 60, max: 180, step: 5, unit: '%' },
    { id: 'shake', name: 'Camera shake', type: 'range', def: 100, min: 0, max: 200, step: 10, unit: '%' },
    { id: 'slowmo', name: 'Slow motion on a stall dodge', type: 'toggle', def: true },
    { id: 'killcam', name: 'Show the last kill in slow motion', type: 'toggle', def: true },
    { id: 'view', name: 'Starting view', type: 'choice', def: 0, opts: [[0, 'Far'], [1, 'Near'], [2, 'Nose']] } ] },
  { id: 'controls', name: 'Controls', items: [
    { id: 'sens', name: 'Steering sensitivity', type: 'range', def: 100, min: 30, max: 250, step: 5, unit: '%' },
    { id: 'invert', name: 'Invert up and down', type: 'toggle', def: false },
    { id: 'hold', name: 'Keep turning after letting go', type: 'toggle', def: false },
    { id: 'aim', name: 'Gun aim assist', type: 'range', def: 100, min: 0, max: 150, step: 10, unit: '%', note: 'Moves the nose onto the gun circle for you. Steer firmly away to break off.' },
    { id: 'autogun', name: 'Fire the gun automatically on target', type: 'toggle', def: false },
    { id: 'gcas', name: 'Automatic pull-up', type: 'toggle', def: true, note: 'Takes over at the very last moment before you would hit the ground.' },
    { id: 'lefty', name: 'Left-handed buttons', type: 'toggle', def: false },
    { id: 'btn', name: 'Button size', type: 'range', def: 100, min: 75, max: 140, step: 5, unit: '%' },
    { id: 'btna', name: 'Button visibility', type: 'range', def: 100, min: 20, max: 100, step: 5, unit: '%' },
    { id: 'vibrate', name: 'Vibration', type: 'toggle', def: true } ] },
  { id: 'sound', name: 'Sound', items: [
    { id: 'vol', name: 'Master volume', type: 'range', def: 100, min: 0, max: 100, step: 5, unit: '%' },
    { id: 'veng', name: 'Engine and wind', type: 'range', def: 100, min: 0, max: 150, step: 5, unit: '%' },
    { id: 'vfx', name: 'Weapons and explosions', type: 'range', def: 100, min: 0, max: 150, step: 5, unit: '%' },
    { id: 'vwarn', name: 'Warning tones', type: 'range', def: 100, min: 0, max: 150, step: 5, unit: '%' },
    { id: 'vui', name: 'Menu and reward sounds', type: 'range', def: 100, min: 0, max: 150, step: 5, unit: '%' } ] },
  { id: 'display', name: 'Flight display', items: [
    { id: 'hud', name: 'Colour', type: 'choice', def: 'mint', opts: [['mint', 'Mint'], ['ice', 'Ice'], ['white', 'White'], ['amber', 'Amber'], ['rose', 'Rose'], ['lilac', 'Lilac']] },
    { id: 'huda', name: 'Visibility', type: 'range', def: 100, min: 30, max: 100, step: 5, unit: '%' },
    { id: 'huds', name: 'Text size', type: 'range', def: 100, min: 75, max: 150, step: 5, unit: '%' },
    { id: 'radar', name: 'Radar size', type: 'range', def: 100, min: 70, max: 160, step: 5, unit: '%' },
    { id: 'units', name: 'Units', type: 'choice', def: 'metric', opts: [['metric', 'km/h, metres'], ['aero', 'Knots, feet'], ['mph', 'mph, feet']] },
    { id: 'names', name: 'Names on targets', type: 'toggle', def: true },
    { id: 'path', name: 'Flight path marker', type: 'toggle', def: true },
    { id: 'pops', name: 'Medals and kills', type: 'toggle', def: true, note: 'The messages above the crosshair.' } ] },
  { id: 'game', name: 'Game', items: [
    { id: 'hurt', name: 'Missile hits you can take', type: 'choice', def: 1, opts: [[2, 'One'], [1, 'One or two'], [.4, 'Up to four']] },
    { id: 'edge', name: 'Edge light', type: 'range', def: 100, min: 0, max: 160, step: 10, unit: '%', note: 'The glow on the edges of the menus.' },
    { id: 'calm', name: 'Reduce menu animation', type: 'toggle', def: false },
    { id: 'reset', name: 'Settings', type: 'action', act: 'Restore defaults' },
    { id: 'wipe', name: 'Active duty career', type: 'action', act: 'Start over', danger: true } ] },
];
export const ITEMS = Object.fromEntries(GROUPS.flatMap(g => g.items).map(i => [i.id, i]));
const KEY = 'wsSettings', H = {}; let saved = {}; try { saved = JSON.parse(localStorage[KEY] || '{}') || {}; } catch { /* first start, or no storage */ }
/** Current values. */
export const S = {};
/** Makes any value legal, so a damaged save or a typed number cannot break the game. */
export function legal(i, v) {
  if (i.type === 'toggle') return v === true || v === 1 || v === '1'; if (i.type === 'choice') return i.opts.some(o => o[0] === v) ? v : i.def;
  v = Number(v); if (!isFinite(v)) return i.def; if (i.type === 'cap') return v <= 0 ? 0 : Math.round(Math.min(i.max, Math.max(i.min, v))); return Math.min(i.max, Math.max(i.min, v));
}
for (const i of Object.values(ITEMS)) if (i.type !== 'action') S[i.id] = i.id in saved ? legal(i, saved[i.id]) : i.def;
if (!('invert' in saved)) try { S.invert = localStorage.wsInvert === '1'; } catch { /* nothing to carry over */ }
const store = () => { const o = {}; for (const i of Object.values(ITEMS)) if (i.type !== 'action' && S[i.id] !== i.def && i.id !== 'quality') o[i.id] = S[i.id]; try { localStorage[KEY] = JSON.stringify(o); } catch { /* private mode */ } };
/** Calls fn now and again whenever one of these settings changes. */
export function on(ids, fn) { for (const id of [].concat(ids)) (H[id] ??= []).push(fn); fn(S); }
export function set(id, v) { const n = legal(ITEMS[id], v); if (S[id] === n) return n; S[id] = n; store(); for (const f of H[id] || []) f(S); return n; }
export function reset() { for (const i of Object.values(ITEMS)) if (i.type !== 'action' && i.id !== 'quality') set(i.id, i.def); }

/** Frame limiter. Returns true when it is time to draw. If the screen's rate divides evenly it draws exactly every n-th refresh, always the same distance apart.
 *  Any other number is met on average, with steps that are as even as the screen allows. */
let due = 0, drawn = 0; export const pace = { hz: 60 };
export function dueFrame(now) {
  if (!S.cap) return true; const step = 1000 / S.cap, k = pace.hz / S.cap, n = Math.round(k);
  if (n >= 1 && Math.abs(k - n) < .02 * n) { if (now - drawn < (n - .5) * 1000 / pace.hz && now >= drawn) return false; drawn = now; due = now + step; return true; }
  if (due - now > 500) due = now; if (now < due - 1.2) return false; due = Math.max(due + step, now - step * .5); drawn = now; return true;
}
/** Tells the Android shell which screen mode suits the limit, and returns the refresh rate that will be used. */
export function screenRate(hz) { try { return window.Shell?.setCap ? window.Shell.setCap(S.cap) || hz : hz; } catch { return hz; } }
export const buzz = ms => { if (S.vibrate) try { navigator.vibrate?.(ms); } catch { /* not on this device */ } };
export const HUD = { mint: '#b4ffc4', ice: '#a6e8ff', white: '#f4faff', amber: '#ffd48a', rose: '#ffc0d4', lilac: '#d2c6ff' };
