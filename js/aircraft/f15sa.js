// F-15SA of the Royal Saudi Air Force: two seats, conformal fuel tanks, a very large radar and a lot of weapons.
export default {
  id: 'f15sa', name: 'F-15SA STRIKE EAGLE', short: 'F-15SA', role: 'INTERCEPT / STRIKE', price: 0, rank: 0,
  blurb: 'Two crew, huge radar, heavy load. Fast in a straight line, but it is a heavy jet: slow down and it comes round much tighter.',
  bars: { SPEED: .97, AGILITY: .56, STEALTH: .12, PAYLOAD: 1 },
  mass: 28, area: 56.5, resp: 6.8, hp: 135, vmax: 660, vmil: 385, cruise: 265, ab: 11.0, idle: .7, gsafe: 9, gpeak: 11.2, clA: 385, aMax: .42, ki: .20, pitch: .95, roll: 3.5, yaw: .32, tvc: 0, tv: [0, 0],
  rcs: 1.05, radar: 1.45, track: 1.5, ability: { id: 'aesa', name: 'APG-82 WIDE SCAN', cd: 26 },
  slots: [{ cls: 'ir', opts: ['aim9m', 'aim9x'] }, { cls: 'radar', opts: ['aim120c', 'aim120d'] }, { cls: 'ground', opts: ['gbu12', 'agm65', 'gbu39', 'gbu31'] }, { cls: 'ground', opts: ['hydra', 'agm65', 'agm158'] }],
  gun: { name: 'M61A1 20MM', cap: 510, rpm: 6000, per: 3, dmg: 8, speed: 1200, cool: 5, shake: .1, spread: .0032, size: .95 },
  model: { gear: { nose: [0, -4.2, .28], main: [1.38, 1.35, .44], stand: 1.30 }, file: 'f15sa', length: 19.43, forward: '-z', glass: [0x1b2226, .38], tint: [1.38, 1.38, 1.38], gun: [1.75, .35, -2.2], tips: [[6.22, .06, 4.5]], lex: [[1.65, .55, -2.6]], burner: { r: .5, flat: 1 }, wing: { root: 2.0, tip: 6.2, y: .22, le: [-1.6, 2.4], te: [4.3, 4.3] }, eye: [0, .98, -5.3], seat: 2 },
};
