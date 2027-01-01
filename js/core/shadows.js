import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { G, U } from './state.js';
import { SUN, WX } from './sky.js';
import { SKY } from '../world/weather.js';
// Cascaded shadow maps. The sun is one light per cascade, so EVERY lit material has to go through lit().
const FAR = 7000; let hemi, csm = null, lastFov = 0, lastAspect = 0;
export function buildShadows(q) {
  G.renderer.shadowMap.enabled = true; G.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const far = q.splits.at(-1);
  csm = new CSM({
    camera: G.camera, parent: G.scene, cascades: q.splits.length, maxFar: far, mode: 'custom', customSplitsCallback: (n, near, f, out) => q.splits.forEach(d => out.push(d / far)),
    shadowMapSize: q.shadow, shadowBias: -.0001, lightDirection: SUN.clone().negate(), lightIntensity: 9, lightNear: 1, lightFar: FAR, lightMargin: 1500,
  });
  csm.fade = q.splits.length > 1;
  G.scene.add(hemi = new THREE.HemisphereLight(0xc4d4e8, 0x8f9a72, 1.0)); // a little extra fill; most sky light comes from the environment map
  for (const l of csm.lights) l.shadow.radius = 2;
}
/** Bias follows the size of a shadow texel in each cascade: big enough to kill acne, small enough that nothing floats. */
function fitBias() { for (const l of csm.lights) { const c = l.shadow.camera, texel = (c.right - c.left) / l.shadow.mapSize.x; l.shadow.normalBias = texel * 1.6; l.shadow.bias = -texel * .9 / FAR; } }
/** Register a lit material. `extra(shader)` may patch GLSL; `key` must be unique per patch. */
export function lit(mat, key = '', extra = null) {
  csm.setupMaterial(mat);
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => { base.call(mat, s, r); s.uniforms.uT = U.time; if (extra) extra(s); };
  mat.customProgramCacheKey = () => 'ws:' + key;
  return mat;
}
export function updateShadows() {
  const a = WX.value, k = Math.max(a[0], a[1], a[2], .01), sun = SKY.sun; for (const l of csm.lights) { l.color.setRGB(a[0] / k, a[1] / k, a[2] / k); l.intensity = k * sun; } hemi.intensity = (SKY.t.night ? .24 + (G.lamp || 0) : .35) + a[5] * 3.6 + SKY.flash * 1.6; // clouds dim the sun on the jets too
  const c = G.camera;
  if (Math.abs(c.fov - lastFov) > .8 || c.aspect !== lastAspect) { lastFov = c.fov; lastAspect = c.aspect; csm.updateFrustums(); fitBias(); }
  csm.update();
}
