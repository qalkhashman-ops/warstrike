// F-117: flat plates, no radar, no gun, no missiles. Two very accurate bombs and nobody sees where they came from.
export default {
  id: 'f117', name: 'F-117 NIGHTHAWK', short: 'F-117', role: 'STEALTH STRIKE', price: 8000, rank: 2,
  blurb: 'The hardest aircraft of all to find, and at its best at night or in bad weather. It is slow, turns badly and cannot fight back: no gun, no radar, no air-to-air missiles. SPEC makes it a ghost.',
  bars: { SPEED: .2, AGILITY: .3, STEALTH: 1, PAYLOAD: .45 },
  mass: 22, area: 73, resp: 4.4, hp: 120, vmax: 178, vmil: 176, cruise: 150, ab: 6.2, idle: .5, gsafe: 6, gpeak: 6.3, clA: 303, aMax: .33, ki: 0.291, pitch: .74, roll: 2.0, yaw: .3, tvc: 0, tv: [0, 0], noAB: true, tame: .7,
  rcs: .07, radar: 0, track: 1.3, irShield: .35, dark: true, ability: { id: 'ghost', name: 'GHOST RUN', cd: 30 },
  slots: [{ cls: 'ground', opts: ['gbu10', 'gbu27'] }, { cls: 'ground', opts: ['gbu12', 'gbu31'] }], gun: null, bay: [.7, 0],
  model: { gear: { nose: [0, -6.2, .30], main: [1.9, 1.6, .42], stand: 1.36 }, file: 'f117', length: 20.09, forward: '-z', tint: [.68, .68, .72], gun: [0, 0, -9], tips: [[6.45, -.68, 6.6]], lex: [], noAB: true, exits: [[1.6, -.45, 5.0], [-1.6, -.45, 5.0]], burner: { r: .5, flat: .12 }, wing: { root: 2.6, tip: 6.4, y: -.65, le: [-2.6, 5.4], te: [4.2, 7.4] } },
};
