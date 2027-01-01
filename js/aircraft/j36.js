// Chengdu J-36: three engines, no tail, and the most missiles of any fighter. Fast without the burner, hard to see, and agile for its size because all three nozzles steer.
export default {
  id: 'j36', name: 'CHENGDU J-36', short: 'J-36', role: 'SIXTH GENERATION', price: 30000, rank: 5,
  blurb: 'Three steerable engines: the fastest jet short of the Darkstar, and it holds Mach 1.8 without the burner. Twelve long-range missiles that reload twice as fast: hold FIRE to send them at one target after another. A laser hits where you point, and by itself burns down missiles that get close. SPEC launches two drone wingmen.',
  bars: { SPEED: 1, AGILITY: .88, STEALTH: 1, PAYLOAD: 1 },
  mass: 42, area: 190, resp: 8.4, hp: 175, vmax: 735, vmil: 600, dry: .76, cruise: 290, ab: 15.2, idle: .6, gsafe: 9, gpeak: 9.6, clA: 337, aMax: .54, ki: 0.249, pitch: 1.15, roll: 3.3, yaw: .5, tvc: .8, tv: [.30, .16],
  rcs: .07, radar: 1.9, track: 2.2, salvo: true, loader: .5, irst: 11000, das: true, round: true, swat: { range: 1500, cd: 5 }, ability: { id: 'drones', name: 'DRONE WINGMEN', cd: 40, n: 2 },
  slots: [{ cls: 'ir', opts: ['pl10'] }, { cls: 'radar', opts: ['pl15', 'pl17'] }, { cls: 'ground', opts: ['ls2000', 'kd21'] }], caps: { pl10: 6, pl15: 12, pl17: 6, ls2000: 4, kd21: 4 },
  gun: { name: 'DEFENCE LASER', laser: true, cap: 100, run: 3.0, reach: 3000, dps: 120, rpm: 60, per: 1, dmg: 0, speed: 9e5, cool: 3.8, shake: .03, spread: 0, size: 1 },
  model: { gear: { nose: [0, -5.4, .40, true], main: [2.0, 2.6, .58, false, true], stand: 1.75 }, file: 'j36', length: 23, forward: '-z', tint: [.72, .75, .80], glass: [0x3a2c18, .74], gun: [0, 0, -9], tips: [[11.9, .45, 6.8]], lex: [[4.6, .45, -1.2]], exits: [[-1.65, .55, 10.2], [0, .62, 10.3], [1.65, .55, 10.2]], burner: { r: .52, flat: .5 }, wing: { root: 3.2, tip: 11.8, y: .45, le: [-4.2, 6.0], te: [10.2, 7.1] } },
};
