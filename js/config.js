// Gameplay numbers live here and in js/aircraft/. Distances in metres, speeds in m/s, angles in radians.
export const WORLD = { limit: 28500, ceiling: 15500, visScale: 1.25 };
export const FRIEND = 0, HOSTILE = 1;
/** How much faster than the real jet everything flies, and how much harder it turns. The numbers in js/aircraft/ stay the real ones; these make it quick.
 * bleed: drag from turning, so that the quick turns cost speed. weight: how hard gravity pulls, so that it still counts next to lift that is several times stronger than life. */
export const PACE = { speed: 1.53, turn: 5.4, heft: .84, slow: .6, bleed: 3.7, weight: 2.4 };
export const MACH = 330; // near sea level; used for display and for supersonic effects

/* cls: ir | radar | ground.  range: reach against a head-on target.  accel, burn: motor.  speed: top speed.  g: sideways pull at full speed; a coasting missile slows down and loses it.
 * cone: how far off the nose it can lock.  ccm: how easily flares (ir) or chaff and notching (radar) fool it, lower is harder.
 * laser: needs clear air to the target. arm: made for radars and SAM sites. quiet: no open bay doors. dumb: no guidance. multi: hold FIRE to work through several targets.
 * cap: rounds before the reload timer runs. Ammunition never ends.  price: Active Duty credits, 0 = issued to everyone. */
export const WEAPONS = {
  aim9m: { name: 'AIM-9M', tag: 'HEAT SEEKER', cls: 'ir', type: 'missile', cap: 2, range: 6500, accel: 230, burn: 3.2, speed: 790, g: 36, dmg: 68, blast: 20, reload: 9, gap: .5, lock: .7, life: 16, cone: .75, ccm: 1, price: 0 },
  aim9x: { name: 'AIM-9X BLOCK II', tag: 'HEAT SEEKER, HIGH OFF-BORESIGHT', cls: 'ir', type: 'missile', cap: 2, range: 8000, accel: 248, burn: 3.4, speed: 830, g: 58, dmg: 74, blast: 22, reload: 8, gap: .4, lock: .45, life: 18, cone: 1.45, ccm: .62, price: 1500 },
  r74: { name: 'R-74M2', tag: 'HEAT SEEKER, HIGH OFF-BORESIGHT', cls: 'ir', type: 'missile', cap: 2, range: 7800, accel: 248, burn: 3.3, speed: 820, g: 55, dmg: 76, blast: 22, reload: 8, gap: .4, lock: .5, life: 18, cone: 1.35, ccm: .66, price: 0 },
  aim120c: { name: 'AIM-120C', tag: 'RADAR, BVR', cls: 'radar', type: 'missile', cap: 2, range: 19000, accel: 198, burn: 5, speed: 1090, g: 36, dmg: 84, blast: 25, reload: 12, gap: .7, lock: 1.5, life: 32, cone: 1.0, ccm: 1, price: 0 },
  aim120d: { name: 'AIM-120D', tag: 'RADAR, LONG BVR', cls: 'radar', type: 'missile', cap: 4, range: 26000, accel: 202, burn: 6, speed: 1200, g: 40, dmg: 90, blast: 27, reload: 12, gap: .6, lock: 1.1, life: 38, cone: 1.05, ccm: .7, price: 2500 },
  r77: { name: 'R-77M', tag: 'RADAR, BVR', cls: 'radar', type: 'missile', cap: 4, range: 25000, accel: 202, burn: 5.8, speed: 1180, g: 40, dmg: 88, blast: 27, reload: 12, gap: .6, lock: 1.2, life: 36, cone: 1.05, ccm: .75, price: 0 },
  r37: { name: 'R-37M', tag: 'RADAR, VERY LONG RANGE', cls: 'radar', type: 'missile', cap: 2, range: 42000, accel: 212, burn: 8, speed: 1660, g: 20, dmg: 140, blast: 36, reload: 18, gap: 1, lock: 1.9, life: 40, cone: .8, ccm: .8, heavy: true, price: 3500 },
  r73: { name: 'R-73', tag: 'HEAT SEEKER', cls: 'ir', type: 'missile', cap: 2, range: 6800, accel: 240, burn: 3.2, speed: 800, g: 48, dmg: 72, blast: 21, reload: 8.5, gap: .45, lock: .55, life: 17, cone: 1.15, ccm: .82, price: 0 },
  asraam: { name: 'ASRAAM', tag: 'HEAT SEEKER, LONG REACH', cls: 'ir', type: 'missile', cap: 2, range: 9800, accel: 270, burn: 3.8, speed: 920, g: 46, dmg: 74, blast: 21, reload: 8.5, gap: .4, lock: .5, life: 19, cone: 1.3, ccm: .7, price: 0 },
  irist: { name: 'IRIS-T', tag: 'HEAT SEEKER, VERY AGILE', cls: 'ir', type: 'missile', cap: 2, range: 8000, accel: 250, burn: 3.4, speed: 830, g: 64, dmg: 74, blast: 22, reload: 8, gap: .4, lock: .4, life: 18, cone: 1.5, ccm: .58, price: 1500 },
  pl10: { name: 'PL-10', tag: 'HEAT SEEKER, KEEPS YOU HIDDEN', cls: 'ir', type: 'missile', cap: 2, range: 8400, accel: 252, burn: 3.5, speed: 840, g: 60, dmg: 75, blast: 22, reload: 8, gap: .4, lock: .42, life: 18, cone: 1.5, ccm: .6, quiet: true, price: 0 },
  meteor: { name: 'METEOR', tag: 'RAMJET, NEVER RUNS OUT OF BREATH', cls: 'radar', type: 'missile', cap: 4, range: 34000, accel: 190, burn: 26, speed: 1260, g: 40, dmg: 92, blast: 27, reload: 13, gap: .6, lock: 1.1, life: 40, cone: 1.05, ccm: .62, ramjet: true, price: 4200 },
  pl15: { name: 'PL-15', tag: 'RADAR, VERY LONG RANGE', cls: 'radar', type: 'missile', cap: 4, range: 33000, accel: 205, burn: 7.5, speed: 1380, g: 34, dmg: 92, blast: 28, reload: 13, gap: .6, lock: 1.2, life: 38, cone: 1.05, ccm: .7, price: 0 },
  pl17: { name: 'PL-17', tag: 'RADAR, REACHES FURTHER THAN ANYTHING', cls: 'radar', type: 'missile', cap: 4, range: 52000, accel: 215, burn: 9.5, speed: 1680, g: 26, dmg: 130, blast: 34, reload: 15, gap: .8, lock: 1.3, life: 46, cone: 1.3, ccm: .6, heavy: true, loft: .10, price: 0 },
  aim260: { name: 'AIM-260 JATM', tag: 'RADAR, LONG RANGE, HARD TO FOOL', cls: 'radar', type: 'missile', cap: 4, range: 42000, accel: 222, burn: 8, speed: 1560, g: 46, dmg: 105, blast: 29, reload: 12, gap: .5, lock: .9, life: 42, cone: 1.25, ccm: .48, price: 0 },
  ahm: { name: 'HALO HYPERSONIC', tag: 'RADAR, KEEPS THE SPEED YOU GIVE IT', cls: 'radar', type: 'missile', cap: 3, range: 64000, accel: 290, burn: 9, speed: 2250, g: 24, dmg: 150, blast: 36, reload: 17, gap: .8, lock: 1.2, life: 44, cone: .9, ccm: .55, heavy: true, boost: true, price: 0 },
  aim9x3: { name: 'AIM-9X BLOCK III', tag: 'HEAT SEEKER, LONG REACH', cls: 'ir', type: 'missile', cap: 3, range: 11500, accel: 262, burn: 4.4, speed: 900, g: 64, dmg: 80, blast: 23, reload: 8, gap: .4, lock: .38, life: 21, cone: 1.5, ccm: .5, price: 0 },
  mim: { name: 'MICRO AAM', tag: 'STOPS MISSILES BY ITSELF', cls: 'ir', type: 'missile', cap: 4, range: 5200, accel: 300, burn: 2.2, speed: 860, g: 95, dmg: 70, blast: 20, reload: 10, gap: .35, lock: .25, life: 8, cone: 1.9, ccm: .5, auto: true, small: true, price: 0 },
  ls2000: { name: 'LS-2000', tag: '2000 KG BUNKER BUSTER', cls: 'ground', type: 'bomb', cap: 2, range: 13000, speed: 350, g: 5, dmg: 820, blast: 200, reload: 15, gap: .8, lock: .8, life: 65, cone: 1.05, heavy: true, price: 0 },
  kd21: { name: 'KD-21', tag: 'HYPERSONIC STRIKE MISSILE', cls: 'ground', type: 'missile', cap: 2, range: 58000, accel: 330, burn: 9, speed: 1550, g: 12, dmg: 900, blast: 170, reload: 20, gap: 1, lock: 1.2, life: 52, cone: .9, heavy: true, loft: .20, boost: true, price: 0 },
  hacm: { name: 'HACM', tag: 'HYPERSONIC CRUISE MISSILE', cls: 'ground', type: 'missile', cap: 2, range: 50000, accel: 320, burn: 9, speed: 1480, g: 14, dmg: 720, blast: 130, reload: 17, gap: .8, lock: 1.0, life: 50, cone: .95, heavy: true, loft: .16, boost: true, price: 0 },
  hydra: { name: 'HYDRA 70', tag: 'UNGUIDED ROCKETS', cls: 'ground', type: 'rocket', cap: 38, range: 4200, speed: 780, g: 0, dmg: 46, blast: 30, reload: 9, gap: .1, lock: 0, life: 8, cone: .35, dumb: true, price: 0 },
  apkws: { name: 'APKWS', tag: 'LASER ROCKETS', cls: 'ground', type: 'rocket', cap: 19, range: 5000, speed: 800, g: 28, dmg: 56, blast: 32, reload: 8, gap: .12, lock: .5, life: 9, cone: .45, dumb: true, price: 800 },
  gbu12: { name: 'GBU-12 PAVEWAY', tag: 'LASER BOMB', cls: 'ground', type: 'bomb', laser: true, cap: 4, range: 9000, speed: 330, g: 5, dmg: 210, blast: 78, reload: 10, gap: .5, lock: .8, life: 60, cone: 1.0, price: 0 },
  gbu32: { name: 'GBU-32 JDAM', tag: 'GPS BOMB', cls: 'ground', type: 'bomb', cap: 2, range: 11000, speed: 340, g: 5, dmg: 270, blast: 95, reload: 11, gap: .5, lock: .7, life: 65, cone: 1.05, price: 1200 },
  gbu31: { name: 'GBU-31 JDAM', tag: '2000 LB GPS BOMB', cls: 'ground', type: 'bomb', cap: 2, range: 11000, speed: 340, g: 4.5, dmg: 400, blast: 145, reload: 14, gap: .7, lock: .8, life: 65, cone: 1.05, heavy: true, price: 1800 },
  gbu39: { name: 'GBU-39 SDB', tag: 'GLIDE BOMBS', cls: 'ground', type: 'glide', cap: 8, range: 16000, speed: 290, g: 5, dmg: 150, blast: 42, reload: 14, gap: .3, lock: .5, life: 80, cone: 1.1, multi: true, price: 2200 },
  mk82: { name: 'MK-82', tag: 'STICK OF 500 LB BOMBS, UNGUIDED', cls: 'ground', type: 'bomb', cap: 14, range: 9000, speed: 330, g: 0, dmg: 150, blast: 70, reload: 9, gap: .13, lock: 0, life: 60, cone: .8, dumb: true, price: 0 },
  mk84: { name: 'MK-84', tag: 'STICK OF 2000 LB BOMBS, UNGUIDED', cls: 'ground', type: 'bomb', cap: 6, range: 9000, speed: 335, g: 0, dmg: 380, blast: 140, reload: 11, gap: .28, lock: 0, life: 60, cone: .8, dumb: true, heavy: true, price: 900 },
  gbu10: { name: 'GBU-10 PAVEWAY II', tag: '2000 LB LASER BOMB', cls: 'ground', type: 'bomb', cap: 2, range: 10500, speed: 335, g: 5, dmg: 390, blast: 140, reload: 12, gap: .6, lock: .8, life: 65, cone: 1.05, heavy: true, laser: true, price: 0 },
  gbu27: { name: 'GBU-27 PAVEWAY III', tag: 'LASER BUNKER BUSTER', cls: 'ground', type: 'bomb', cap: 2, range: 12000, speed: 345, g: 6, dmg: 620, blast: 135, reload: 13, gap: .6, lock: .7, life: 65, cone: 1.1, heavy: true, laser: true, price: 1800 },
  gbu72: { name: 'GBU-72', tag: '5000 LB BUNKER BUSTER', cls: 'ground', type: 'bomb', cap: 2, range: 12000, speed: 350, g: 4.5, dmg: 950, blast: 230, reload: 16, gap: .9, lock: .9, life: 65, cone: 1.05, heavy: true, price: 3200 },
  pave4: { name: 'PAVEWAY IV', tag: 'LASER AND GPS BOMB', cls: 'ground', type: 'bomb', cap: 4, range: 11000, speed: 340, g: 6, dmg: 240, blast: 82, reload: 10, gap: .45, lock: .6, life: 62, cone: 1.05, price: 0 },
  kab500: { name: 'KAB-500S', tag: 'SATELLITE-GUIDED BOMB', cls: 'ground', type: 'bomb', cap: 4, range: 10000, speed: 335, g: 5, dmg: 250, blast: 88, reload: 11, gap: .5, lock: .7, life: 62, cone: 1.0, price: 0 },
  kab1500: { name: 'KAB-1500L', tag: '1500 KG LASER BOMB', cls: 'ground', type: 'bomb', cap: 2, range: 10500, speed: 340, g: 4.5, dmg: 520, blast: 165, reload: 15, gap: .8, lock: .8, life: 65, cone: 1.0, heavy: true, laser: true, price: 2200 },
  brimstone: { name: 'BRIMSTONE', tag: 'SALVO OF SMART MISSILES', cls: 'ground', type: 'missile', cap: 6, range: 14000, accel: 175, burn: 3, speed: 520, g: 22, dmg: 175, blast: 38, reload: 13, gap: .32, lock: .45, life: 34, cone: .9, multi: true, price: 2600 },
  kh31: { name: 'KH-31PD', tag: 'RADAR KILLER, SUPERSONIC', cls: 'ground', type: 'missile', cap: 2, range: 25000, accel: 200, burn: 9, speed: 860, g: 13, dmg: 230, blast: 52, reload: 13, gap: .6, lock: .7, life: 40, cone: .9, arm: true, price: 2200 },
  shadow: { name: 'STORM SHADOW', tag: 'STEALTH CRUISE MISSILE', cls: 'ground', type: 'cruise', cap: 2, range: 36000, speed: 285, g: 6, dmg: 430, blast: 118, reload: 18, gap: 1, lock: 1.1, life: 160, cone: 1.1, skim: 45, price: 3800 },
  gbu38: { name: 'GBU-38 JDAM', tag: '500 LB GPS BOMB', cls: 'ground', type: 'bomb', cap: 4, range: 11000, speed: 335, g: 6, dmg: 215, blast: 80, reload: 11, gap: .4, lock: .6, life: 65, cone: 1.05, multi: true, price: 1000 },
  gbu53: { name: 'GBU-53 SDB II', tag: 'SMART GLIDE BOMBS, HIT WHAT MOVES', cls: 'ground', type: 'glide', cap: 8, range: 21000, speed: 310, g: 9, dmg: 170, blast: 46, reload: 14, gap: .28, lock: .45, life: 90, cone: 1.15, multi: true, price: 3000 },
  agm154: { name: 'AGM-154 JSOW', tag: 'STEALTHY GLIDE WEAPON', cls: 'ground', type: 'glide', cap: 4, range: 25000, speed: 320, g: 6, dmg: 330, blast: 100, reload: 14, gap: .5, lock: .7, life: 110, cone: 1.1, heavy: true, price: 0 },
  agm84: { name: 'AGM-84 HARPOON', tag: 'ANTI-SHIP MISSILE, SKIMS THE WAVES', cls: 'ground', type: 'cruise', cap: 2, range: 30000, speed: 290, g: 7, dmg: 380, blast: 90, reload: 16, gap: .8, lock: .9, life: 130, cone: 1.1, skim: 22, price: 0 },
  agm88: { name: 'AGM-88C HARM', tag: 'RADAR KILLER', cls: 'ground', type: 'missile', cap: 2, range: 24000, accel: 205, burn: 7, speed: 880, g: 15, dmg: 220, blast: 50, reload: 12, gap: .6, lock: .6, life: 36, cone: 1.0, arm: true, price: 1600 },
  aargm: { name: 'AGM-88G AARGM-ER', tag: 'RADAR KILLER, TWICE AS FAST', cls: 'ground', type: 'missile', cap: 2, range: 38000, accel: 260, burn: 9, speed: 1250, g: 16, dmg: 250, blast: 54, reload: 12, gap: .6, lock: .5, life: 42, cone: 1.1, arm: true, price: 3200 },
  agm65: { name: 'AGM-65 MAVERICK', tag: 'TV AND INFRARED GUIDED', cls: 'ground', type: 'missile', cap: 4, range: 12000, accel: 150, burn: 3, speed: 430, g: 16, dmg: 185, blast: 46, reload: 12, gap: .5, lock: .8, life: 34, cone: .7, price: 900 },
  kh38: { name: 'KH-38M', tag: 'PRECISION MISSILE', cls: 'ground', type: 'missile', cap: 2, range: 15000, accel: 160, burn: 4, speed: 600, g: 15, dmg: 230, blast: 56, reload: 11, gap: .6, lock: .9, life: 34, cone: .7, price: 0 },
  kh59: { name: 'KH-59MK2', tag: 'CRUISE MISSILE', cls: 'ground', type: 'cruise', cap: 2, range: 34000, speed: 275, g: 6, dmg: 360, blast: 110, reload: 18, gap: 1, lock: 1.1, life: 150, cone: 1.1, skim: 70, price: 3000 },
  agm158: { name: 'AGM-158 JASSM', tag: 'STEALTH CRUISE MISSILE', cls: 'ground', type: 'cruise', cap: 2, range: 36000, speed: 270, g: 6, dmg: 380, blast: 115, reload: 18, gap: 1, lock: 1.1, life: 160, cone: 1.1, skim: 60, price: 3500 },
  agm158er: { name: 'AGM-158B JASSM-ER', tag: 'CRUISE MISSILE, TWICE THE RANGE', cls: 'ground', type: 'cruise', cap: 6, range: 52000, speed: 285, g: 6, dmg: 400, blast: 118, reload: 19, gap: .8, lock: 1.0, life: 210, cone: 1.2, skim: 60, price: 4000 },
  lrasm: { name: 'AGM-158C LRASM', tag: 'SEA-SKIMMING CRUISE MISSILE', cls: 'ground', type: 'cruise', cap: 4, range: 44000, speed: 295, g: 7, dmg: 430, blast: 122, reload: 18, gap: .8, lock: .9, life: 180, cone: 1.2, skim: 26, price: 0 },
  agm183: { name: 'AGM-183A ARRW', tag: 'HYPERSONIC MISSILE', cls: 'ground', type: 'missile', cap: 1, range: 56000, accel: 330, burn: 9, speed: 1500, g: 11, dmg: 1000, blast: 190, reload: 24, gap: 1, lock: 1.4, life: 50, cone: .8, heavy: true, loft: .22, price: 6500 },
  sam: { name: 'SAM', cls: 'radar', type: 'missile', range: 14000, accel: 239, burn: 4.5, speed: 970, g: 30, dmg: 58, blast: 27, life: 22, cap: 1, reload: 1, ccm: 1.05, heavy: true, sam: true },
  sam2: { name: 'LONG RANGE SAM', cls: 'radar', type: 'missile', range: 24000, accel: 248, burn: 6, speed: 1240, g: 27, dmg: 78, blast: 32, life: 30, cap: 1, reload: 1, ccm: .85, heavy: true, sam: true },
};
for (const k in WEAPONS) { const w = WEAPONS[k]; w.id = k; w.kind = w.cls === 'ground' ? 'ground' : 'air'; w.seeker = w.cls;
  const air = w.kind === 'air'; w.speed *= air ? 1.6 : 1.5; w.range = Math.round(w.range * (air ? 1.3 : 1.2)); if (w.accel) w.accel *= air ? 2.3 : 1.8; } // missiles keep up with the faster jets

// detail: how far each terrain level reaches, in patch widths. lite: half-size textures. trail: ribbon trail slots. trees: how far single trees and clumps reach. cloud: picture divider, ray steps, light steps.
export const QUALITY = {
  low: { label: 'LOW', dpr: 1.5, shadow: 1024, splits: [130], detail: 1.5, samples: 0, post: 6, smoke: 1800, lights: 1, lite: true, trail: 40, trees: [1500, 4600], cloud: [4, 30, 2], drops: 900 },
  medium: { label: 'MED', dpr: 1.65, shadow: 2048, splits: [130], detail: 2.0, samples: 0, post: 8, smoke: 3000, lights: 1, lite: false, trail: 56, trees: [2100, 7000], cloud: [3, 38, 2], drops: 1500 },
  high: { label: 'HIGH', dpr: 2, shadow: 2048, splits: [130], detail: 2.4, samples: 0, post: 10, smoke: 5000, lights: 2, lite: false, trail: 72, trees: [2800, 9500], cloud: [3, 46, 2], drops: 2200 },
};

/** How many of a weapon this jet carries. Bombers have bigger magazines. */
export const capOf = (spec, id) => spec.caps?.[id] || WEAPONS[id].cap;
