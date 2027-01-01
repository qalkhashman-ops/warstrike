// F-15EX Eagle II: not hidden at all, but it carries more, sees further and runs faster than anything below the sixth generation.
export default {
  id: 'f15ex', name: 'F-15EX EAGLE II', short: 'F-15EX', role: 'MISSILE TRUCK', price: 23000, rank: 4,
  blurb: 'Twelve air-to-air missiles, a huge radar and two engines that outrun almost everything. Hold FIRE and it works through several targets. The Legion pod finds stealth jets by their heat. SPEC is the EPAWSS jammer: it breaks every radar lock on you. Everybody sees it coming, though.',
  bars: { SPEED: 1, AGILITY: .74, STEALTH: .1, PAYLOAD: 1 },
  mass: 29, area: 56.5, ponder: 1.08, resp: 7.6, hp: 155, vmax: 700, vmil: 430, cruise: 275, ab: 14.2, idle: .7, gsafe: 9, gpeak: 12, clA: 420, aMax: .46, ki: .185, pitch: 1.08, roll: 3.7, yaw: .34, tvc: 0, tv: [0, 0],
  rcs: 1.1, radar: 1.75, track: 1.9, irst: 11000, jam: { p: .3, cone: -1 }, salvo: true, ability: { id: 'jammer', name: 'EPAWSS JAMMER', cd: 24, t: 9 },
  slots: [{ cls: 'ir', opts: ['aim9x'] }, { cls: 'radar', opts: ['aim120d'] }, { cls: 'radar', opts: ['aim260'] }, { cls: 'ground', opts: ['agm65', 'gbu31', 'gbu38', 'gbu39', 'gbu53'] }, { cls: 'ground', opts: ['agm154', 'agm158', 'hacm'] }], caps: { aim9x: 2, aim120d: 6, aim260: 4, gbu39: 24, gbu53: 24, gbu38: 16, gbu31: 7, agm65: 6, agm158: 4, agm154: 8 }, brings: ['aim9x', 'aim120d', 'agm65', 'gbu39'],
  gun: { name: 'M61A1 20MM', cap: 500, rpm: 6000, per: 3, dmg: 8, speed: 1200, cool: 5, shake: .1, spread: .0032, size: .95 },
  model: { gear: { nose: [0, -4.2, .28], main: [1.38, 1.35, .44], stand: 1.30 }, file: 'f15ex', length: 19.42, forward: '-z', glass: [0x1b2226, .38], tint: [1, 1, 1], gun: [1.9, .25, -1.6], tips: [[6.45, .05, 5.0]], lex: [[1.7, .45, -2.2]], burner: { r: .5, flat: 1 }, wing: { root: 2.1, tip: 6.4, y: .12, le: [-.35, 4.0], te: [5.4, 5.7] } },
};
