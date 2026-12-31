import * as THREE from 'three';
// Shared game context plus small maths helpers.
export const G = {
  scene: null, camera: null, renderer: null, q: null,
  time: 0, dt: 0, mode: 'menu', player: null,
  aircraft: [], ground: [], missiles: [],
  shake: 0, blurKick: 0,
  score: 0, kills: 0, city: 100, enemy: 100,
  feed: [], input: null, audio: null, fx: null, weapons: null, terrain: null, cityWorld: null,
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
