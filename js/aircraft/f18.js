// F/A-18F Super Hornet: not the fastest, but it points its nose where others stall, and it carries something for every job.
export default {
  id: 'f18', name: 'F/A-18F SUPER HORNET', short: 'F/A-18F', role: 'MULTIROLE', price: 6500, rank: 2,
  blurb: 'The all-rounder. Keeps turning at low speed when others fall out of the sky, and one load covers jets, radars, ships and factories. Plenty of flares. Not built for top speed. SPEC is a wide radar scan.',
  bars: { SPEED: .66, AGILITY: .82, STEALTH: .25, PAYLOAD: .85 },
  mass: 20, area: 46.5, resp: 8.6, hp: 128, vmax: 515, vmil: 372, cruise: 248, ab: 11.0, idle: .6, gsafe: 7.5, gpeak: 8, clA: 266, aMax: .62, tame: .97, ki: 0.273, pitch: 1.16, roll: 3.7, yaw: .5, tvc: 0, tv: [0, 0],
  rcs: .7, radar: 1.4, track: 1.5, irst: 8000, cmDense: 1.5, ability: { id: 'aesa', name: 'APG-79 WIDE SCAN', cd: 24 },
  slots: [{ cls: 'ir', opts: ['aim9m', 'aim9x'] }, { cls: 'radar', opts: ['aim120c', 'aim120d'] }, { cls: 'ground', opts: ['agm65', 'gbu38', 'gbu31', 'agm88', 'aargm'] }, { cls: 'ground', opts: ['agm84', 'agm154', 'lrasm'] }], caps: { aim120c: 6, aim120d: 8, gbu38: 6, gbu31: 4, lrasm: 2 }, brings: ['agm65'],
  gun: { name: 'M61A2 20MM', cap: 412, rpm: 6000, per: 3, dmg: 8, speed: 1250, cool: 5, shake: .1, spread: .0032, size: .95 },
  model: { gear: { nose: [0, -3.5, .28, true], main: [.95, 1.95, .40], stand: 1.12, lever: true, bar: true }, file: 'f18', length: 18.38, forward: '-z', glass: [0x1c2022, .5], tint: [.83, .88, .95], gun: [0, .62, -7.4], tips: [[6.5, .1, 3.7]], lex: [[1.25, .4, -3.0]], burner: { r: .40, flat: 1 }, wing: { root: 1.9, tip: 6.4, y: .28, le: [-.1, 1.8], te: [4.4, 4.2] } },
};
