import * as THREE from 'three';
import { G } from './state.js';
import { aircraftModel, ordnance, ORDNANCE, JETS } from '../entities/aircraftModels.js';
import { Vapor } from '../entities/vapor.js';
import { Plasma } from '../entities/plasma.js';
import { unitModel, UNITS } from '../world/bases.js';
import { lightCone } from '../entities/effects.js';
import { cityMaterials } from '../world/city.js';
import { PAINTS } from '../game/paints.js';

/* A graphics driver builds a shader and copies a texture the first time something is really drawn with it, and the picture stands still while it does.
 * So one of everything is drawn once behind the loading screen: every jet, weapon, vehicle, cloud sheet, explosion and far-away version. */
const keep = []; // never thrown away, or the driver would forget their shaders again
export async function warm(post, tell) {
  const R = G.renderer, S = G.scene, show = new THREE.Group(), c = G.camera; R.debug.checkShaderErrors = G.debug;
  JETS.forEach((id, i) => { for (const [team, hero, paint] of !i ? [[0, false], [0, true]] : id === 'sr72' ? [[1, false], [0, true]] : id === 'su35' ? [[1, false], [1, false, PAINTS[0]]] : [[1, false]]) { const model = aircraftModel(id, team, hero, paint); if (!i) { new Vapor({ model }); model.tear(1); } if (hero && i) new Plasma({ model }); model.root.position.set(i * 30, 0, 0); show.add(model.root); } });
  ORDNANCE.forEach((k, i) => { const o = ordnance(k); o.position.set(i * 8, 12, 0); show.add(o); }); UNITS.forEach((k, i) => { const u = unitModel(k).root; u.position.set(i * 24, -20, 0); show.add(u); });
  show.add(lightCone(150, 3, 26, [2.4, 1.3, .55], { power: .9 }), lightCone(150, 3, 26, [2.4, 1.3, .55], { sweep: true })); for (const m of cityMaterials()) { const o = new THREE.Mesh(m.g, m.m); show.add(o); }
  show.position.copy(c.position).add(new THREE.Vector3(0, 0, -260).applyQuaternion(c.quaternion)); S.add(show); keep.push(show); S.updateMatrixWorld(true);
  const hidden = [], culled = []; const all = v => { if (v) S.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } }); else { for (const o of hidden) o.visible = false; for (const o of culled) o.frustumCulled = true; hidden.length = culled.length = 0; } };
  all(true); R.setRenderTarget(post.scene.rt); try { const t = R.compileAsync(S, c); tell?.(.3); await Promise.race([t, new Promise(r => setTimeout(r, 12000))]); } catch (e) { console.warn('warm', e); } finally { R.setRenderTarget(null); }
  tell?.(.7); const tex = new Set(); S.traverse(o => { for (const m of [].concat(o.material || [])) { for (const k in m) if (m[k]?.isTexture) tex.add(m[k]); for (const k in m.uniforms || {}) if (m.uniforms[k].value?.isTexture) tex.add(m.uniforms[k].value); } });
  for (const t of tex) if (!t.isRenderTargetTexture && !t.isDepthTexture && t.image) R.initTexture(t);
  tell?.(.85); const auto = R.shadowMap.autoUpdate; R.shadowMap.needsUpdate = true; G.renderer.info.reset(); G.ink?.clearRect(); G.ink?.fillText('0', 0, 0); post.render({ mb: .2, radial: .01, heat: null, mask: 60, focus: 200, dof: .5, near: 0, hurt: .1, g: .5 }); R.shadowMap.autoUpdate = auto;
  all(false); S.remove(show); post.cut();
}
