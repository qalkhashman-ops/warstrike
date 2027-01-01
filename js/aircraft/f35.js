export default {
  id: 'f35', name: 'F-35B LIGHTNING II', short: 'F-35B', role: 'STEALTH STRIKE / STOVL', price: 9000, rank: 2,
  blurb: 'Sees everything around it and is almost invisible to radar. SPEC swings the nozzle down: it can hover, land and take off vertically.',
  bars: { SPEED: .74, AGILITY: .66, STEALTH: .95, PAYLOAD: .8 },
  mass: 22, area: 42.7, resp: 7, hp: 115, vmax: 525, vmil: 330, cruise: 255, ab: 10.8, idle: .6, gsafe: 9, gpeak: 10.6, clA: 420, aMax: .5, ki: .235, pitch: .98, roll: 3.3, yaw: .35, tvc: 0, tv: [0, 0],
  rcs: .16, radar: 1.35, track: 1.4, das: true, ability: { id: 'vtol', name: 'HOVER MODE', cd: 3 },
  slots: [{ cls: 'ir', opts: ['aim9m', 'aim9x'] }, { cls: 'radar', opts: ['aim120c', 'aim120d'] }, { cls: 'ground', opts: ['gbu39', 'gbu31'] }, { cls: 'ground', opts: ['gbu32', 'agm158'] }],
  gun: { name: 'GAU-22/A 25MM', cap: 180, rpm: 3300, per: 2, dmg: 12, speed: 1200, cool: 4.5, shake: .14, spread: .0035, size: 1.1 },
  model: { gear: { nose: [0, -4.1, .24, true], main: [1.62, 1.25, .43], stand: 1.30 }, file: 'f35', length: 15.7, forward: '-z', tint: [.86, .9, .96], gun: [-1.05, .75, -2.2], tips: [[5.4, -.02, 2.2]], lex: [[1.5, .4, -2.6]], burner: { r: .5, flat: 1 }, wing: { root: 1.8, tip: 5.3, y: .3, le: [-1.4, 1.9], te: [3.6, 3.4] }, vtol: { fan: [0, .98, -1.75] } },
};
