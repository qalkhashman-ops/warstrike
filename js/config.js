// Gameplay numbers live here and in js/aircraft/. Distances in metres, speeds in m/s, angles in radians.
export const WORLD = { limit: 28500, ceiling: 15500, visScale: 1.25 };
export const FRIEND = 0, HOSTILE = 1;
/** How much faster than the real jet everything flies, and how much harder it turns. The numbers in js/aircraft/ stay the real ones; these make it quick.
 * bleed: drag from turning, so that the quick turns cost speed. climb: how strongly climbing and diving trade speed for height. */
export const PACE = { speed: 1.53, turn: 3.6, bleed: 2.6, climb: 2.1 };
export const MACH = 330; // near sea level; used for display and for supersonic effects

/* cls: ir | radar | ground.  range: reach against a head-on target.  accel, burn: motor.  speed: top speed.  g: sideways pull at full speed; a coasting missile slows down and loses it.
 * cone: how far off the nose it can lock.  ccm: how easily flares (ir) or chaff and notching (radar) fool it, lower is harder.
 * cap: rounds before the reload timer runs. Ammunition never ends.  price: Active Duty credits, 0 = issued to everyone. */
export const WEAPONS = {
  aim9m: { name: 'AIM-9M', tag: 'HEAT SEEKER', cls: 'ir', type: 'missile', cap: 2, range: 6500, accel: 230, burn: 3.2, speed: 790, g: 36, dmg: 68, blast: 20, reload: 9, gap: .5, lock: .7, life: 16, cone: .75, ccm: 1, price: 0 },
  aim9x: { name: 'AIM-9X BLOCK II', tag: 'HEAT SEEKER, HIGH OFF-BORESIGHT', cls: 'ir', type: 'missile', cap: 2, range: 8000, accel: 248, burn: 3.4, speed: 830, g: 58, dmg: 74, blast: 22, reload: 8, gap: .4, lock: .45, life: 18, cone: 1.45, ccm: .62, price: 1500 },
  r74: { name: 'R-74M2', tag: 'HEAT SEEKER, HIGH OFF-BORESIGHT', cls: 'ir', type: 'missile', cap: 2, range: 7800, accel: 248, burn: 3.3, speed: 820, g: 55, dmg: 76, blast: 22, reload: 8, gap: .4, lock: .5, life: 18, cone: 1.35, ccm: .66, price: 0 },
  aim120c: { name: 'AIM-120C', tag: 'RADAR, BVR', cls: 'radar', type: 'missile', cap: 2, range: 19000, accel: 198, burn: 5, speed: 1090, g: 36, dmg: 84, blast: 25, reload: 12, gap: .7, lock: 1.5, life: 32, cone: 1.0, ccm: 1, price: 0 },
  aim120d: { name: 'AIM-120D', tag: 'RADAR, LONG BVR', cls: 'radar', type: 'missile', cap: 4, range: 26000, accel: 202, burn: 6, speed: 1200, g: 40, dmg: 90, blast: 27, reload: 12, gap: .6, lock: 1.1, life: 38, cone: 1.05, ccm: .7, price: 2500 },
  r77: { name: 'R-77M', tag: 'RADAR, BVR', cls: 'radar', type: 'missile', cap: 4, range: 25000, accel: 202, burn: 5.8, speed: 1180, g: 40, dmg: 88, blast: 27, reload: 12, gap: .6, lock: 1.2, life: 36, cone: 1.05, ccm: .75, price: 0 },
  r37: { name: 'R-37M', tag: 'RADAR, VERY LONG RANGE', cls: 'radar', type: 'missile', cap: 2, range: 42000, accel: 212, burn: 8, speed: 1660, g: 20, dmg: 140, blast: 36, reload: 18, gap: 1, lock: 1.9, life: 40, cone: .8, ccm: .8, heavy: true, price: 3500 },
  hydra: { name: 'HYDRA 70', tag: 'UNGUIDED ROCKETS', cls: 'ground', type: 'rocket', cap: 38, range: 4200, speed: 780, g: 0, dmg: 46, blast: 30, reload: 9, gap: .1, lock: 0, life: 8, cone: .35, dumb: true, price: 0 },
  apkws: { name: 'APKWS', tag: 'LASER ROCKETS', cls: 'ground', type: 'rocket', cap: 19, range: 5000, speed: 800, g: 28, dmg: 56, blast: 32, reload: 8, gap: .12, lock: .5, life: 9, cone: .45, dumb: true, price: 800 },
  gbu12: { name: 'GBU-12 PAVEWAY', tag: 'LASER BOMB', cls: 'ground', type: 'bomb', cap: 4, range: 9000, speed: 330, g: 5, dmg: 210, blast: 78, reload: 10, gap: .5, lock: .8, life: 60, cone: 1.0, price: 0 },
  gbu32: { name: 'GBU-32 JDAM', tag: 'GPS BOMB', cls: 'ground', type: 'bomb', cap: 2, range: 11000, speed: 340, g: 5, dmg: 270, blast: 95, reload: 11, gap: .5, lock: .7, life: 65, cone: 1.05, price: 1200 },
  gbu31: { name: 'GBU-31 JDAM', tag: '2000 LB GPS BOMB', cls: 'ground', type: 'bomb', cap: 2, range: 11000, speed: 340, g: 4.5, dmg: 400, blast: 145, reload: 14, gap: .7, lock: .8, life: 65, cone: 1.05, heavy: true, price: 1800 },
  gbu39: { name: 'GBU-39 SDB', tag: 'GLIDE BOMBS', cls: 'ground', type: 'glide', cap: 8, range: 16000, speed: 290, g: 5, dmg: 150, blast: 42, reload: 14, gap: .3, lock: .5, life: 80, cone: 1.1, multi: true, price: 2200 },
  agm65: { name: 'AGM-65 MAVERICK', tag: 'TV AND INFRARED GUIDED', cls: 'ground', type: 'missile', cap: 4, range: 12000, accel: 150, burn: 3, speed: 430, g: 16, dmg: 185, blast: 46, reload: 12, gap: .5, lock: .8, life: 34, cone: .7, price: 900 },
  kh38: { name: 'KH-38M', tag: 'PRECISION MISSILE', cls: 'ground', type: 'missile', cap: 2, range: 15000, accel: 160, burn: 4, speed: 600, g: 15, dmg: 230, blast: 56, reload: 11, gap: .6, lock: .9, life: 34, cone: .7, price: 0 },
  kh59: { name: 'KH-59MK2', tag: 'CRUISE MISSILE', cls: 'ground', type: 'cruise', cap: 2, range: 34000, speed: 275, g: 6, dmg: 360, blast: 110, reload: 18, gap: 1, lock: 1.1, life: 150, cone: 1.1, skim: 70, price: 3000 },
  agm158: { name: 'AGM-158 JASSM', tag: 'STEALTH CRUISE MISSILE', cls: 'ground', type: 'cruise', cap: 2, range: 36000, speed: 270, g: 6, dmg: 380, blast: 115, reload: 18, gap: 1, lock: 1.1, life: 160, cone: 1.1, skim: 60, price: 3500 },
  sam: { name: 'SAM', cls: 'radar', type: 'missile', range: 14000, accel: 239, burn: 4.5, speed: 970, g: 30, dmg: 58, blast: 27, life: 22, cap: 1, reload: 1, ccm: 1.05, heavy: true, sam: true },
  sam2: { name: 'LONG RANGE SAM', cls: 'radar', type: 'missile', range: 24000, accel: 248, burn: 6, speed: 1240, g: 27, dmg: 78, blast: 32, life: 30, cap: 1, reload: 1, ccm: .85, heavy: true, sam: true },
};
for (const k in WEAPONS) { const w = WEAPONS[k]; w.id = k; w.kind = w.cls === 'ground' ? 'ground' : 'air'; w.seeker = w.cls;
  const air = w.kind === 'air'; w.speed *= air ? 1.6 : 1.5; w.range = Math.round(w.range * (air ? 1.3 : 1.2)); if (w.accel) w.accel *= air ? 2.3 : 1.8; } // missiles keep up with the faster jets

// detail: how far each terrain level reaches, in patch widths. lite: half-size textures. trail: ribbon trail slots. trees: how far single trees and clumps reach. cloud: picture divider, ray steps, light steps.
export const QUALITY = {
  low: { label: 'LOW', dpr: 1.5, shadow: 1024, splits: [130], detail: 1.5, samples: 0, post: 6, smoke: 1800, lights: 1, lite: true, trail: 40, trees: [1500, 4600], cloud: [4, 30, 2], drops: 900 },
  medium: { label: 'MED', dpr: 1.75, shadow: 2048, splits: [130], detail: 2.0, samples: 0, post: 8, smoke: 3000, lights: 1, lite: false, trail: 56, trees: [2100, 7000], cloud: [3, 38, 2], drops: 1500 },
  high: { label: 'HIGH', dpr: 2.25, shadow: 2048, splits: [80, 520], detail: 2.6, samples: 4, post: 12, smoke: 5000, lights: 2, lite: false, trail: 72, trees: [2800, 9500], cloud: [2, 52, 3], drops: 2200 },
};
