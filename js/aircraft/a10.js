export default {
  id: 'a10', name: 'A-10C WARTHOG', short: 'A-10', role: 'CLOSE AIR SUPPORT', price: 2500, rank: 1,
  blurb: 'A titanium tub wrapped around a 30 mm seven-barrel cannon. Slow, good in tight circles near the ground and very hard to kill.',
  bars: { SPEED: .3, AGILITY: .58, STEALTH: .05, PAYLOAD: .9 },
  mass: 18, area: 47, resp: 5.4, hp: 430, vmax: 235, vmil: 220, cruise: 165, ab: 5.2, idle: .5, gsafe: 7.3, gpeak: 8.2, clA: 840, aMax: .36, ki: .075, pitch: 1.0, roll: 2.2, yaw: .4, tvc: .2, tv: [0, 0], noAB: true,
  rcs: 1.05, radar: .7, track: .8, irShield: .45, cmDense: 2, ability: { id: 'curtain', name: 'FLARE CURTAIN', cd: 16 },
  slots: [{ cls: 'ir', opts: ['aim9m', 'aim9x'] }, { cls: 'ground', opts: ['agm65', 'gbu39'] }, { cls: 'ground', opts: ['gbu12', 'gbu32'] }, { cls: 'ground', opts: ['hydra', 'apkws'] }],
  gun: { name: 'GAU-8/A 30MM', cap: 1150, rpm: 3900, per: 2, dmg: 18, speed: 1050, cool: 6, shake: .55, spread: .0048, size: 2, armor: 2.3 },
  model: { gear: { nose: [.28, -4.9, .30], main: [2.62, .75, .46], stand: 1.05 }, file: 'a10', length: 16.26, forward: '-z', glass: [0x1b2226, .5], tint: [.72, .75, .75], gun: [.1, -.5, -8.2], tips: [[8.7, .45, .4]], lex: [], noAB: true, exits: [[1.46, .87, 5.0], [-1.46, .87, 5.0]], burner: { r: .45, flat: 1 }, wing: { root: 1.2, tip: 8.4, y: .1, le: [-1.4, -.9], te: [1.6, 1.0] } },
};
