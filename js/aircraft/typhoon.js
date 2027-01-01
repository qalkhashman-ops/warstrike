// Eurofighter Typhoon: canards, a delta wing and more thrust than weight.
export default {
  id: 'typhoon', name: 'EUROFIGHTER TYPHOON', short: 'TYPHOON', role: 'INTERCEPTOR', price: 11000, rank: 3,
  blurb: 'Climbs like a rocket and cruises above Mach 1 without afterburner. SPEC stands it on its tail for a vertical dash. The Meteor missile keeps its speed all the way to the target.',
  bars: { SPEED: .94, AGILITY: 1, STEALTH: .35, PAYLOAD: .7 },
  mass: 16, area: 51, resp: 9, hp: 112, vmax: 635, vmil: 465, cruise: 266, ab: 13.4, idle: .6, gsafe: 9, gpeak: 9.6, clA: 384, aMax: .5, ki: 0.212, pitch: 1.18, roll: 4.1, yaw: .4, tvc: 0, tv: [0, 0],
  rcs: .55, radar: 1.45, track: 1.5, irst: 8000, ability: { id: 'surge', name: 'CLIMB SURGE', cd: 15 },
  slots: [{ cls: 'ir', opts: ['asraam', 'irist'] }, { cls: 'radar', opts: ['aim120c', 'aim120d', 'meteor'] }, { cls: 'ground', opts: ['pave4', 'brimstone'] }, { cls: 'ground', opts: ['pave4', 'shadow'] }],
  gun: { name: 'BK-27 27MM', cap: 150, rpm: 1700, per: 1, dmg: 16, speed: 1120, cool: 5, shake: .16, spread: .0036, size: 1.2 },
  model: { gear: { nose: [0, -2.6, .26], main: [1.99, 1.56, .39], stand: 1.88, aft: true }, file: 'typhoon', length: 15.96, forward: '-z', tint: [.9, .92, .94], glass: [0x1c2428, .42], gun: [.75, .1, -3.4], tips: [[5.32, -.28, 5.1]], lex: [[.95, .3, -2.6]], burner: { r: .37, flat: 1 }, wing: { root: 1.7, tip: 5.1, y: -.3, le: [-1.2, 3.4], te: [5.1, 5.0] } },
};
