// B-1B Lancer: four burners, swinging wings and three bomb bays. The wings sweep by themselves: forward when slow, back when fast.
export default {
  id: 'b1b', name: 'B-1B LANCER', short: 'B-1B', role: 'HEAVY BOMBER', price: 15000, rank: 4,
  blurb: 'Carries more than any other jet here and drops it in long salvos: hold FIRE and it moves from target to target. It weighs as much as five fighters and turns like it, so line up early. No gun and no air-to-air missiles. SPEC folds the wings back and lights all four burners behind a curtain of flares.',
  bars: { SPEED: .42, AGILITY: .12, STEALTH: .3, PAYLOAD: 1 },
  mass: 140, area: 181, resp: 2.4, hp: 420, vmax: 228, vmil: 202, cruise: 168, ab: 7.0, idle: .5, gsafe: 4.3, gpeak: 4.7, clA: 400, aMax: .36, ki: .10, pitch: .62, roll: .85, yaw: .25, tvc: 0, tv: [0, 0], tame: .82,
  rcs: .62, radar: 1.3, track: 1.5, cmDense: 2, size: 20, swing: .92, multi: true, brings: ['agm158'], caps: { gbu31: 8, agm158: 6 }, ability: { id: 'dash', name: 'WING-SWEEP DASH', cd: 24 },
  slots: [{ cls: 'ground', opts: ['mk82', 'mk84', 'gbu31'] }, { cls: 'ground', opts: ['agm158', 'agm158er'] }, { cls: 'ground', opts: ['lrasm', 'gbu72', 'agm183'] }], gun: null, bay: [.5, 7],
  model: { gear: { nose: [0, -14.3, .46, true], main: [2.05, 3.68, .56, true, .76], stand: 3.0 }, file: 'b1b', length: 44.5, forward: '-z', tint: [1.02, 1.03, 1.05], glass: [0x14191d, .66], gun: [0, 0, -20], tips: [[21.75, .02, 4.4]], lex: [[3.2, .4, -8]], burner: { r: .56, flat: 1 }, wing: { root: 4.2, tip: 21.6, y: 0, le: [-.5, 3.4], te: [5.0, 5.2] } },
};
