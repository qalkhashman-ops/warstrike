import { HALF, SIZE, N } from './data.js';
/* The theaters. Both lie in the same world: the ocean is the sea west of the highlands, as wide as the whole map, with a coast far away on either side.
 * west: how much further out to sea you may go. fleet: where the enemy's battle group lies, and its heading.
 * x, z: the middle of the theater. Missions count from there, and nobody gets far away from it. */
const TILE = SIZE * N / (N - 1);
export const MAPS = [
  { id: 'coast', name: 'Highland coast', x: 0, z: 0, west: 14000, fleet: [-31000, 1500, -2.9], home: 'Greenfield Air Base', text: 'Mountains, cities and factories. The enemy fleet lies off the coast.' },
  { id: 'ocean', name: 'Open ocean', x: Math.round(-HALF - TILE / 2), z: 4000, west: 0, sea: true, fleet: [Math.round(-HALF - TILE / 2) + 17500, -3500, 2.5], home: 'the carrier', text: 'Nothing but water, ships and the sky, with mountains far on the horizon. You launch from your own carrier.' },
];
export let MAP = MAPS[0];
export function setMap(id) { MAP = MAPS.find(m => m.id === id) || MAPS[0]; return MAP; }
/** How far from the middle, along the longer side. */
export const reach = p => Math.max(p.x - MAP.x, MAP.x - p.x - MAP.west, Math.abs(p.z - MAP.z));
