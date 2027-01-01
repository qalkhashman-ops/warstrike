// SR-72 Darkstar: an agile stealth fighter up to full throttle. Past it the scramjet lights, and ten seconds later nothing in the sky can follow.
export default {
  id: 'sr72', name: 'SR-72 DARKSTAR', short: 'DARKSTAR', role: 'HYPERSONIC', price: 50000, rank: 6,
  blurb: 'Full throttle is Mach 2.5 and a nimble stealth fighter. Push past it and the scramjet takes you to Mach 10. Up there it hardly turns and glows for every heat seeker, but no missile can catch it. Ease off the throttle to get the turning back.',
  bars: { SPEED: 1, AGILITY: .86, STEALTH: 1, PAYLOAD: .45 },
  mass: 30, area: 92, resp: 8.6, hp: 130, vmax: 600, vmil: 539, dry: .815, cruise: 285, ab: 14.5, idle: .5, gsafe: 9, gpeak: 11.6, clA: 455, aMax: .52, ki: .185, pitch: 1.2, roll: 3.7, yaw: .5, tvc: .3, tv: [.15, 0],
  rcs: .06, radar: 1.8, track: 1.8, irst: 9000, hyper: { on: 1.2, from: 2.5, top: 10 }, ability: { id: 'none', name: '', cd: 0 },
  slots: [{ cls: 'ir', opts: ['aim9x3'] }, { cls: 'radar', opts: ['aim260', 'ahm'] }], caps: { aim260: 3 },
  gun: { name: 'ETC-30 30MM', cap: 260, rpm: 2400, per: 1, dmg: 19, speed: 2900, cool: 5, shake: .15, spread: .0024, size: 1.35 },
  model: { gear: { nose: [0, -6.2, .36, true], main: [2.05, 4.0, .54, false, true], stand: 1.75 }, file: 'sr72', length: 24, forward: '-z', tint: [.40, .41, .44], glass: [0x10141a, .86], gun: [.7, -.1, -9], tips: [[5.5, -.34, 7.6]], lex: [[1.7, 0, -6.4]], exits: [[-2.15, -.75, 10.2], [2.15, -.75, 10.2]], burner: { r: .62, flat: .6 }, le: true, wing: { root: 3.3, tip: 5.5, y: -.3, le: [1.6, 5.0], te: [10.0, 8.9] } },
};
