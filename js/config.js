// Every gameplay number lives here, so balancing never means digging through the engine.
export const THREE_VERSION = '0.170.0';
export const WORLD = {
  size: 32000,                    // terrain square in metres
  radius: 14000, ceiling: 9000,   // playable area
  visScale: 1.7,                  // aircraft are drawn larger than life so fights stay readable
};
export const FRIEND = 0, HOSTILE = 1;

// Flattened sites. type: city | base | pad
export const SITES = [
  { id: 'meridian', name: 'PORT MERIDIAN', type: 'city', team: 0, x: -6600, z: 3000, r: 1750, h: 26, seed: 11 },
  { id: 'halcyon', name: 'HALCYON', type: 'city', team: -1, x: 300, z: 6600, r: 1500, h: 24, seed: 23 },
  { id: 'vostok', name: 'KARSK', type: 'city', team: 1, x: 6700, z: -2600, r: 1700, h: 28, seed: 37 },
  { id: 'baseA', name: 'FORT ARDENT', type: 'base', team: 0, x: -7600, z: -3200, r: 1500, h: 34 },
  { id: 'baseB', name: 'IRON STEPPE', type: 'base', team: 1, x: 7300, z: 3600, r: 1500, h: 36 },
  { id: 'padA', type: 'pad', team: 0, x: -5200, z: -800, r: 260, h: 90 },
  { id: 'padB1', type: 'pad', team: 1, x: 4300, z: 700, r: 260, h: 110 },
  { id: 'padB2', type: 'pad', team: 1, x: 4700, z: -5600, r: 260, h: 95 },
];

// kind   air: hits aircraft and missiles in flight. ground: hits ground units.
// cap    rounds you can fire before the reload timer starts. Stores are unlimited.
// seeker radar: long range, spoofed by chaff, weak against stealth. ir: wide lock cone, ignores stealth, spoofed by flares.
// speed in m/s, turn in rad/s, cone in radians off the nose. Ranges are compressed to fit a 28 km arena.
export const WEAPONS = {
  aim120: { name: 'AIM-120D', tag: 'BVR RADAR', kind: 'air', type: 'missile', seeker: 'radar', cap: 6, range: 9500, speed: 1050, turn: 1.15, dmg: 85, blast: 26, reload: 13, gap: .55, lock: 1.1, life: 14, cone: .6 },
  aim120x4: { base: 'aim120', cap: 4, reload: 11 },
  aim9x: { name: 'AIM-9X', tag: 'WVR INFRARED', kind: 'air', type: 'missile', seeker: 'ir', cap: 2, range: 3600, speed: 820, turn: 2.5, dmg: 72, blast: 22, reload: 9, gap: .4, lock: .55, life: 7, cone: 1.4 },
  aim9m: { base: 'aim9x', name: 'AIM-9M', turn: 1.8, cone: .75, range: 3200, lock: .7 },
  r77: { name: 'R-77M', tag: 'BVR RADAR', kind: 'air', type: 'missile', seeker: 'radar', cap: 4, range: 9800, speed: 1080, turn: 1.12, dmg: 86, blast: 26, reload: 12, gap: .6, lock: 1.2, life: 14, cone: .62 },
  r74: { name: 'R-74M2', tag: 'WVR INFRARED', kind: 'air', type: 'missile', seeker: 'ir', cap: 2, range: 3700, speed: 830, turn: 2.45, dmg: 74, blast: 22, reload: 9, gap: .4, lock: .55, life: 7, cone: 1.3 },
  r37: { name: 'R-37M', tag: 'LONG RANGE', kind: 'air', type: 'missile', seeker: 'radar', cap: 2, range: 14000, speed: 1750, turn: .62, dmg: 130, blast: 34, reload: 17, gap: 1, lock: 1.9, life: 14, cone: .5, heavy: true },
  gbu32: { name: 'GBU-32 JDAM', tag: 'GPS BOMB', kind: 'ground', type: 'bomb', cap: 2, range: 7000, speed: 330, turn: .8, dmg: 230, blast: 95, reload: 12, gap: .5, lock: .7, life: 40, cone: 1.0 },
  gbu31: { name: 'GBU-31 JDAM', tag: '2000 LB BOMB', kind: 'ground', type: 'bomb', cap: 2, range: 7000, speed: 330, turn: .75, dmg: 340, blast: 140, reload: 14, gap: .6, lock: .8, life: 40, cone: 1.0, heavy: true },
  gbu39: { name: 'GBU-39 SDB', tag: 'GLIDE x8', kind: 'ground', type: 'glide', cap: 8, range: 9500, speed: 300, turn: .95, dmg: 130, blast: 38, reload: 14, gap: .28, lock: .5, life: 45, cone: 1.05, multi: true },
  gbu12: { name: 'GBU-12 PAVEWAY', tag: 'LASER BOMB', kind: 'ground', type: 'bomb', cap: 4, range: 5500, speed: 300, turn: .85, dmg: 190, blast: 75, reload: 11, gap: .45, lock: .7, life: 35, cone: 1.0 },
  gbu38: { base: 'gbu12', name: 'GBU-38 JDAM', tag: 'GPS BOMB', dmg: 200, blast: 80, range: 6000 },
  agm65: { name: 'AGM-65 MAVERICK', tag: 'TV/IR GUIDED', kind: 'ground', type: 'missile', cap: 6, range: 7000, speed: 520, turn: 1.0, dmg: 165, blast: 42, reload: 13, gap: .45, lock: .8, life: 20, cone: .6 },
  kh38: { name: 'KH-38M', tag: 'PRECISION AGM', kind: 'ground', type: 'missile', cap: 2, range: 8000, speed: 620, turn: .95, dmg: 200, blast: 52, reload: 11, gap: .6, lock: .9, life: 20, cone: .6 },
  kh59: { name: 'KH-59MK2', tag: 'CRUISE MISSILE', kind: 'ground', type: 'cruise', cap: 2, range: 15000, speed: 270, turn: .9, dmg: 300, blast: 100, reload: 18, gap: 1, lock: 1.1, life: 80, cone: 1.0, skim: 70 },
  agm158: { name: 'AGM-158 JASSM', tag: 'CRUISE MISSILE', kind: 'ground', type: 'cruise', cap: 2, range: 16000, speed: 265, turn: .9, dmg: 320, blast: 105, reload: 18, gap: 1, lock: 1.1, life: 85, cone: 1.0, skim: 60 },
  apkws: { name: 'APKWS 70MM', tag: 'LASER ROCKETS', kind: 'ground', type: 'rocket', cap: 19, range: 3600, speed: 760, turn: .55, dmg: 48, blast: 30, reload: 8, gap: .1, lock: .5, life: 6, cone: .35, dumb: true },
  hydra: { base: 'apkws', name: 'HYDRA 70', tag: 'UNGUIDED ROCKETS', turn: 0, lock: 0, cap: 38, dmg: 42, reload: 9 },
  sam: { name: 'SAM', kind: 'air', type: 'missile', seeker: 'radar', range: 5600, speed: 760, turn: .72, dmg: 48, blast: 26, life: 12, cap: 1, reload: 1, heavy: true },
};
for (const k in WEAPONS) { const w = WEAPONS[k]; if (w.base) WEAPONS[k] = { ...WEAPONS[w.base], ...w }; WEAPONS[k].id = k; }

// thrust and drag are tuned so real behaviour falls out: the F-22 holds Mach 1.5 on dry power (mil), the A-10 has no afterburner.
// rcs    how far away radars can lock you, as a fraction of their range (stealth).
// tv     thrust vectoring: [pitch, yaw] nozzle travel in radians.
export const AIRCRAFT = {
  f22: {
    name: 'F-22 RAPTOR', short: 'F-22', role: 'AIR SUPERIORITY', hp: 110,
    blurb: 'Supercruises at Mach 1.5 without afterburner. 2D thrust vectoring and the smallest radar signature here.',
    bars: { SPEED: 1, AGILITY: .93, STEALTH: 1, ARMOR: .36, STRIKE: .35 },
    vmax: 650, vmil: 490, cruise: 265, ab: 36, gmax: 11.5, pitch: 1.2, roll: 4.0, yaw: .45, clA: 520, tvc: .8, tv: [.35, 0], bleed: .72,
    rcs: .42, radar: 1.3, track: 1.6,
    ability: { id: 'snap', name: 'VECTOR SNAP-TURN', cd: 9 },
    loadouts: [{ name: 'SDB', slots: ['aim120', 'aim9x', 'gbu39'] }, { name: 'JDAM', slots: ['aim120', 'aim9x', 'gbu32'] }],
    gun: { name: 'M61A2 20MM', cap: 480, rpm: 6000, per: 3, dmg: 7.5, speed: 1250, cool: 5, shake: .1, spread: .0035, size: .95 },
  },
  su57: {
    name: 'SU-57 FELON', short: 'SU-57', role: 'SUPERMANEUVERABLE', hp: 125,
    blurb: '3D thrust vectoring and the Cobra. Its infrared search sensor locks stealth jets up close without warning them.',
    bars: { SPEED: .9, AGILITY: 1, STEALTH: .6, ARMOR: .42, STRIKE: .62 },
    vmax: 615, vmil: 400, cruise: 255, ab: 33, gmax: 11.5, pitch: 1.38, roll: 3.6, yaw: .8, clA: 560, tvc: .95, tv: [.32, .28], bleed: 1.05,
    rcs: .66, radar: 1.05, track: 1.1, irst: 4600, dircm: .35,
    ability: { id: 'cobra', name: 'COBRA', cd: 10 },
    loadouts: [{ name: 'INTERCEPT', slots: ['r77', 'r74', 'r37', 'kh38'] }, { name: 'STRIKE', slots: ['r77', 'r74', 'kh59', 'kh38'] }],
    gun: { name: 'GSH-30-1 30MM', cap: 150, rpm: 1650, per: 1, dmg: 14, speed: 1100, cool: 5, shake: .18, spread: .004, size: 1.3 },
  },
  f35: {
    name: 'F-35A LIGHTNING II', short: 'F-35', role: 'STEALTH STRIKE', hp: 115,
    blurb: 'No vectoring and no tricks in a turn. It sees everything in 360 degrees and strikes before it is seen.',
    bars: { SPEED: .72, AGILITY: .7, STEALTH: .95, ARMOR: .4, STRIKE: .9 },
    vmax: 520, vmil: 325, cruise: 250, ab: 30, gmax: 9.5, pitch: .96, roll: 3.3, yaw: .35, clA: 455, tvc: .3, tv: [0, 0], bleed: 1,
    rcs: .45, radar: 1.25, track: 1.4, das: true,
    ability: { id: 'das', name: 'DAS 360 CUEING', cd: 15 },
    loadouts: [{ name: 'STEALTH', slots: ['aim120x4', 'gbu39', 'gbu31'] }, { name: 'EXTERNAL', slots: ['aim120', 'aim9x', 'gbu31', 'agm158'], rcs: .68 }],
    gun: { name: 'GAU-22/A 25MM', cap: 180, rpm: 3300, per: 2, dmg: 11, speed: 1200, cool: 4.5, shake: .14, spread: .0035, size: 1.1 },
  },
  a10: {
    name: 'A-10C WARTHOG', short: 'A-10', role: 'CLOSE AIR SUPPORT', hp: 430,
    blurb: 'A titanium tub wrapped around a 30mm seven-barrel cannon. Slow, tight-turning and very hard to kill.',
    bars: { SPEED: .3, AGILITY: .55, STEALTH: .05, ARMOR: 1, STRIKE: 1 },
    vmax: 235, vmil: 215, cruise: 165, ab: 14, gmax: 7.3, pitch: 1.0, roll: 2.2, yaw: .4, clA: 900, tvc: .35, tv: [0, 0], bleed: .9, noAB: true,
    rcs: 1.2, radar: .7, track: .8, irShield: .45, cmDense: 3,
    ability: { id: 'curtain', name: 'FLARE CURTAIN', cd: 14 },
    loadouts: [{ name: 'TANK BUSTER', slots: ['agm65', 'apkws', 'gbu12', 'aim9m'] }, { name: 'BUNKER BUSTER', slots: ['gbu38', 'hydra', 'agm65', 'aim9x'] }],
    gun: { name: 'GAU-8/A 30MM', cap: 1150, rpm: 3900, per: 2, dmg: 17, speed: 1050, cool: 6, shake: .55, spread: .0048, size: 2, armor: 2.3 },
  },
};
export const MACH = 320; // m/s, used for display and for supersonic effects
export const AI_ROSTER = [
  [1, 'su57'], [1, 'su57'], [1, 'f35'], [1, 'f22'], [1, 'su57'],
  [0, 'f22'], [0, 'f35'], [0, 'f22'], [0, 'su57'],
];

// cells: terrain grid. models: which texture set of the aircraft to load. trail: ribbon trail slots.
export const QUALITY = {
  low: { label: 'LOW', dpr: 1.25, shadow: 2048, splits: [150], cells: 320, samples: 0, post: 6, trees: .35, clouds: .5, smoke: 1800, lights: 1, lite: true, trail: 40 },
  medium: { label: 'MED', dpr: 1.25, shadow: 2048, splits: [110, 1300], cells: 400, samples: 0, post: 8, trees: .65, clouds: .8, smoke: 3000, lights: 2, lite: true, trail: 56 },
  high: { label: 'HIGH', dpr: 1.75, shadow: 3072, splits: [90, 560, 2800], cells: 512, samples: 4, post: 12, trees: 1, clouds: 1, smoke: 5000, lights: 2, lite: false, trail: 72 },
};
