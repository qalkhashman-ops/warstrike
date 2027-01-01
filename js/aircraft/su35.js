// Su-35S: no stealth at all, but nozzles that swivel in every direction and one of the largest radars in the sky.
export default {
  id: 'su35', name: 'SU-35S FLANKER-E', short: 'SU-35', role: 'SUPERMANEUVERABLE', price: 10500, rank: 3,
  blurb: 'Three-dimensional thrust vectoring and a huge radar. SPEC throws it over on its back in mid-air and points the nose at your target. It lights up brightly on enemy radar.',
  bars: { SPEED: .95, AGILITY: .88, STEALTH: .05, PAYLOAD: .85 },
  mass: 25.5, area: 62, resp: 8.6, hp: 135, vmax: 640, vmil: 395, cruise: 262, ab: 11.6, idle: .7, gsafe: 9, gpeak: 9.6, clA: 303, aMax: .58, ki: 0.206, pitch: 1.28, roll: 3.5, yaw: .8, tvc: .95, tv: [.30, .28],
  rcs: 1.12, radar: 1.7, track: 1.2, irst: 9000, ability: { id: 'flip', name: '3D VECTOR FLIP', cd: 9 },
  slots: [{ cls: 'ir', opts: ['r73', 'r74'] }, { cls: 'radar', opts: ['r77', 'r37'] }, { cls: 'ground', opts: ['kh38', 'kh31'] }, { cls: 'ground', opts: ['kab500', 'kab1500'] }],
  gun: { name: 'GSH-30-1 30MM', cap: 150, rpm: 1650, per: 1, dmg: 18, speed: 1100, cool: 5, shake: .18, spread: .004, size: 1.3 },
  model: { gear: { nose: [0, -2.94, .31, true], main: [2.42, 2.78, .47], stand: 2.66, inward: true }, file: 'su35', length: 21.9, forward: '-z', tint: [.86, .87, .88], glass: [0x20262a, .42], gun: [1.05, .35, -5.4], tips: [[7.32, .2, 5.4]], lex: [[1.7, .3, -3.6]], burner: { r: .47, flat: 1 }, wing: { root: 2.5, tip: 7.2, y: .2, le: [-1.6, 3.6], te: [4.6, 6.0] } },
};
