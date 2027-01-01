export default {
  id: 'su57', name: 'SU-57 FELON', short: 'SU-57', role: 'SUPERMANEUVERABLE', price: 12000, rank: 3,
  blurb: 'Three-dimensional thrust vectoring: press DODGE and it stands on its tail in mid-air. Its infrared sensor tracks stealth jets without warning them.',
  bars: { SPEED: .92, AGILITY: 1, STEALTH: .6, PAYLOAD: .62 },
  mass: 26, area: 79, resp: 9, hp: 125, vmax: 620, vmil: 400, cruise: 260, ab: 12.0, idle: .7, gsafe: 9, gpeak: 11.8, clA: 490, aMax: .6, ki: .185, pitch: 1.35, roll: 3.6, yaw: .8, tvc: .95, tv: [.32, .28],
  rcs: .34, radar: 1.15, track: 1.1, irst: 9000, dircm: .3, ability: { id: 'aesa', name: 'L-BAND SWEEP', cd: 26 },
  slots: [{ cls: 'ir', opts: ['r74'] }, { cls: 'radar', opts: ['r77', 'r37'] }, { cls: 'ground', opts: ['kh38', 'kh59'] }],
  gun: { name: 'GSH-30-1 30MM', cap: 150, rpm: 1650, per: 1, dmg: 17, speed: 1100, cool: 5, shake: .18, spread: .004, size: 1.3 },
  model: { gear: { nose: [0, -4.35, .31, true], main: [2.45, 2.7, .50], stand: 1.62 }, file: 'su57', length: 20.1, forward: '-z', glass: [0x2a2620, .66], tint: [.8, .84, .9], gun: [.9, .35, -5.2], tips: [[7.15, -.02, 5.2]], lex: [[2.3, .25, -3.8]], burner: { r: .47, flat: 1 }, wing: { root: 2.6, tip: 7.1, y: .3, le: [-2.2, 4.0], te: [5.4, 5.5] } },
};
