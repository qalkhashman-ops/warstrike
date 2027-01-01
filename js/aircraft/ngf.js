// A sixth-generation fighter nobody has built yet: the best stealth dogfighter here, with a beam instead of bullets and two drones at its side.
export default {
  id: 'ngf', name: 'NGF-1 SPECTRE', short: 'NGF-1', role: 'STEALTH DOMINANCE', price: 40000, rank: 6,
  blurb: 'Sixth generation and agile. The laser hits where you point, at once, until it gets too hot. Small interceptors leave by themselves when a missile comes for you. It jams radar missiles from the front. SPEC launches two drone wingmen.',
  bars: { SPEED: 1, AGILITY: 1, STEALTH: 1, PAYLOAD: .8 },
  mass: 26, area: 88, resp: 9.6, hp: 125, vmax: 690, vmil: 530, cruise: 278, ab: 13.6, idle: .6, gsafe: 9.5, gpeak: 10, clA: 333, aMax: .60, ki: 0.179, pitch: 1.36, roll: 4.0, yaw: .6, tvc: 1, tv: [.35, .22],
  rcs: .08, radar: 1.7, track: 1.9, irst: 9000, das: true, round: true, jam: { p: .55, cone: .62 }, ability: { id: 'drones', name: 'DRONE WINGMEN', cd: 45, n: 2 },
  slots: [{ cls: 'ir', opts: ['mim'] }, { cls: 'radar', opts: ['aim260'] }, { cls: 'ground', opts: ['gbu53', 'hacm'] }], caps: { aim260: 6 },
  gun: { name: 'TACTICAL LASER', laser: true, cap: 100, run: 3.4, reach: 3400, dps: 140, rpm: 60, per: 1, dmg: 0, speed: 9e5, cool: 3.6, shake: .03, spread: 0, size: 1 },
  model: { gear: { nose: [0, -4.5, .30, true], main: [1.30, 2.3, .46], stand: 1.02 }, file: 'ngf', length: 19.1, forward: '-z', tint: [.66, .71, .78], glass: [0x2c2213, .78], gun: [0, -.35, -7.6], tips: [[6.1, -.1, 6.6]], lex: [[1.9, .1, -3.0]], burner: { r: .44, flat: .62 }, wing: { root: 2.3, tip: 6.0, y: -.1, le: [1.0, 4.8], te: [6.9, 6.3] } },
};
