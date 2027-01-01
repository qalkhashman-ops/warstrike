// Chengdu J-20: a long stealth interceptor that carries nothing but missiles.
export default {
  id: 'j20', name: 'J-20 MIGHTY DRAGON', short: 'J-20', role: 'STEALTH INTERCEPTOR', price: 17000, rank: 4,
  blurb: 'Long range, high speed and a tiny radar signature. It has no gun and no bombs. SPEC hides it almost completely while it fires, then it is gone.',
  bars: { SPEED: 1, AGILITY: .8, STEALTH: .93, PAYLOAD: .35 },
  mass: 27, area: 73, resp: 7.4, hp: 118, vmax: 668, vmil: 445, cruise: 272, ab: 11.8, idle: .6, gsafe: 9, gpeak: 9.4, clA: 317, aMax: .48, ki: 0.278, pitch: 1.0, roll: 3.4, yaw: .36, tvc: 0, tv: [0, 0],
  rcs: .17, radar: 1.5, track: 1.5, irst: 8500, ability: { id: 'ambush', name: 'SNAP AMBUSH', cd: 26 },
  slots: [{ cls: 'ir', opts: ['pl10'] }, { cls: 'radar', opts: ['pl15'] }], gun: null,
  model: { gear: { nose: [0, -5.6, .32, true], main: [.95, 2.4, .46], stand: 1.16 }, file: 'j20', length: 21.2, forward: '-z', tint: [.84, .88, .92], glass: [0x3b2f1c, .62], gun: [0, 0, -8], tips: [[6.6, .02, 7.6]], lex: [[1.9, .35, -3.4]], burner: { r: .56, flat: 1 }, wing: { root: 2.2, tip: 6.4, y: .1, le: [1.8, 6.4], te: [7.9, 7.4] } },
};
