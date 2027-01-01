// Chengdu J-36: a flying missile battery. Three engines, no tail, the longest arms in the game, and it turns like the heavy jet it is.
export default {
  id: 'j36', name: 'CHENGDU J-36', short: 'J-36', role: 'AIRBORNE CRUISER', price: 30000, rank: 5,
  blurb: 'Sixth generation. Sees in every direction and kills from further away than anything else. No gun: a small laser burns down a missile that gets close, by itself. SPEC launches a drone wingman. Not a dogfighter.',
  bars: { SPEED: .96, AGILITY: .52, STEALTH: 1, PAYLOAD: 1 },
  mass: 42, area: 190, ponder: .80, resp: 6.4, hp: 150, vmax: 655, vmil: 505, cruise: 275, ab: 11.8, idle: .6, gsafe: 7.5, gpeak: 9.2, clA: 400, aMax: .44, ki: .17, pitch: .82, roll: 2.5, yaw: .4, tvc: .35, tv: [.18, 0],
  rcs: .09, radar: 1.9, track: 1.9, irst: 11000, das: true, round: true, swat: { range: 1000, cd: 11 }, ability: { id: 'drones', name: 'DRONE WINGMAN', cd: 45, n: 1 },
  slots: [{ cls: 'ir', opts: ['pl10'] }, { cls: 'radar', opts: ['pl15', 'pl17'] }, { cls: 'ground', opts: ['ls2000', 'kd21'] }], caps: { pl10: 4, pl15: 8 }, gun: null,
  model: { gear: { nose: [0, -5.4, .40, true], main: [2.35, 2.6, .58, false, true], stand: 1.75 }, file: 'j36', length: 23, forward: '-z', tint: [.72, .75, .80], glass: [0x3a2c18, .74], gun: [0, 0, -9], tips: [[11.9, .45, 6.8]], lex: [[4.6, .45, -1.2]], exits: [[-1.65, .55, 10.2], [0, .62, 10.3], [1.65, .55, 10.2]], burner: { r: .52, flat: .5 }, wing: { root: 3.2, tip: 11.8, y: .45, le: [-4.2, 6.0], te: [10.2, 7.1] } },
};
