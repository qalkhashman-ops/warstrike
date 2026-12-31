import * as THREE from 'three';
import { G } from '../core/state.js';
import { siteById, siteWorld } from './data.js';
import { surfaceAt } from './terrain.js';
import { SKY } from './weather.js';
import { aircraftModel } from '../entities/aircraftModels.js';
/* Jets parked on the home base, in front of the hangars and at the runway's holding point. Scenery only: nothing can lock or hit them. */
const LINE = [['f15sa', 1190, 78, 0], ['f15sa', 1144, 78, 0], ['f35', 1098, 78, 0], ['f22', 1052, 78, 0], ['f22', 1006, 78, 0], ['a10', 960, 78, 0], ['b1b', 902, 88, 0], ['f15sa', 560, 78, 0], ['typhoon', 512, 78, 0], ['f117', 464, 78, 0]], jets = [], V = new THREE.Vector3(); let last = null;
export function buildRamp() {
  const b = siteById('saqr'); for (const [id, u, v, turn] of LINE) { const m = aircraftModel(id, 0, false), [x, z] = siteWorld(b, u, v), [x1, z1] = siteWorld(b, u, v - 10); m.gear(1, 0); m.root.position.set(x, surfaceAt(x, z) + m.feet, z); m.root.rotation.y = Math.atan2(x - x1, z - z1) + turn; m.pose({ pitch: 0, roll: 0, yaw: 0 }, 0, 0); m.root.updateMatrixWorld(true); m.root.traverse(o => { o.matrixAutoUpdate = false; }); m.root.visible = false; G.scene.add(m.root); jets.push(m); }
}
export function updateRamp() { const c = G.camera.position; for (const m of jets) { const d = V.copy(m.root.position).distanceTo(c); m.lod(d); m.root.visible = d < 4200; } }
