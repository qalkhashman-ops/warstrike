import * as THREE from 'three';
// Shared game context plus small maths helpers.
Math.hypot = (a, b = 0, c = 0) => Math.sqrt(a * a + b * b + c * c); // the built-in one guards against overflow nobody here can reach, and leaves garbage behind on every call
export const G = {
  scene: null, camera: null, renderer: null, q: null,
  time: 0, dt: 0, mode: 'menu', player: null,
  aircraft: [], ground: [], missiles: [],
  shake: 0, blurKick: 0, fine: 1, ease: 0, // ease: 0 to 3, how much of the far distance is simplified because the tablet cannot keep up even at its lowest resolution. fine: sharpness of the picture right now, 1 = full. Close-up detail nobody could see at a lower one is left out
  score: 0, kills: 0, mission: null, W: null,
  feed: [], input: null, audio: null, fx: null, weapons: null, terrain: null,
};
export const U = { time: { value: 0 } };   // uniforms shared by every custom shader
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const damp = (k, dt) => 1 - Math.exp(-k * dt);
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const FWD = new THREE.Vector3(0, 0, -1), UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);
export function say(text, cls = '') { G.feed.push({ text, cls, t: G.time }); if (G.feed.length > 5) G.feed.shift(); G.feedDirty = true; }
/** Scenery: it never moves, so its place is worked out once. */
export const still = o => { o.updateMatrixWorld(true); o.traverse(c => { c.matrixAutoUpdate = false; }); return o; };
/** Three.js works out the place of every object in the scene before each picture, hidden or not. This skips everything hidden; it catches up when it shows again. */
export function walkVisible(scene) {
  const go = (o, force) => {
    if (!o.visible) return; if (o.matrixAutoUpdate) o.updateMatrix(); if (o.matrixWorldNeedsUpdate || force) { if (o.parent === null) o.matrixWorld.copy(o.matrix); else o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); o.matrixWorldNeedsUpdate = false; force = true; }
    const l = o.children; for (let i = 0; i < l.length; i++) go(l[i], force);
  }; scene.updateMatrixWorld = force => go(scene, force === true);
}
/** Every living thing that `team` can shoot at. kind: 'air' | 'ground' | undefined */
export function enemiesOf(team, kind, out = []) {
  out.length = 0;
  if (kind !== 'ground') {
    for (const a of G.aircraft) if (a.alive && a.team !== team) out.push(a);
    for (const m of G.missiles) if (m.alive && m.strategic && m.team !== team) out.push(m);
  }
  if (kind !== 'air') for (const g of G.ground) if (g.alive && g.team !== team) out.push(g);
  return out;
}
