export default {
  id: 'f22', name: 'F-22A RAPTOR', short: 'F-22', role: 'AIR SUPERIORITY', price: 16000, rank: 4,
  blurb: 'Supercruises at Mach 1.5 with no afterburner. Two-dimensional thrust vectoring with a stall DODGE, and the smallest radar signature here.',
  bars: { SPEED: 1, AGILITY: .95, STEALTH: 1, PAYLOAD: .4 },
  mass: 27, area: 78, resp: 9, hp: 110, vmax: 660, vmil: 490, cruise: 270, ab: 12.8, idle: .6, gsafe: 9, gpeak: 9.6, clA: 345, aMax: .55, ki: 0.182, pitch: 1.2, roll: 3.9, yaw: .45, tvc: .8, tv: [.35, 0],
  rcs: .14, radar: 1.4, track: 1.6, ability: { id: 'snap', name: 'VECTOR SNAP-TURN', cd: 9 },
  slots: [{ cls: 'ir', opts: ['aim9m', 'aim9x'] }, { cls: 'radar', opts: ['aim120c', 'aim120d'] }, { cls: 'ground', opts: ['gbu39', 'gbu32'] }],
  gun: { name: 'M61A2 20MM', cap: 480, rpm: 6000, per: 3, dmg: 8, speed: 1250, cool: 5, shake: .1, spread: .0032, size: .95 },
  model: { gear: { nose: [0, -4.15, .30], main: [1.66, 2.02, .42], stand: 1.55 }, file: 'f22', length: 18.9, forward: '-z', tint: [.62, .68, .76], gun: [1.35, .55, -3.2], tips: [[6.74, -.30, 3.9]], lex: [[1.75, .30, -3.4]], burner: { r: .5, flat: .62 }, wing: { root: 1.9, tip: 6.7, y: -.15, le: [-1.0, 3.2], te: [5.0, 4.6] } },
};
