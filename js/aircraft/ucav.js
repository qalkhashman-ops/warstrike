// The drone wingman of the sixth-generation jets. Nobody flies it from the menu.
export default {
  id: 'ucav', hidden: true, name: 'DRONE', short: 'DRONE', role: 'DRONE', price: 0, rank: 9, blurb: '', bars: {},
  mass: 8, area: 42, resp: 9, hp: 60, vmax: 640, vmil: 520, cruise: 270, ab: 13, idle: .6, gsafe: 11, gpeak: 12, clA: 384, aMax: .56, ki: 0.164, pitch: 1.35, roll: 4.2, yaw: .5, tvc: 0, tv: [0, 0],
  rcs: .42, radar: 1.2, track: 1.5, irst: 7000, ability: { id: 'none', name: '', cd: 0 },
  slots: [{ cls: 'ir', opts: ['aim9x'] }, { cls: 'radar', opts: ['aim120d'] }], gun: null,
  model: { file: 'j36', length: 11.5, forward: '-z', tint: [.60, .63, .68], glass: [0x15181c, .97], gun: [0, 0, -5], tips: [[5.95, .22, 3.4]], lex: [[2.3, .22, -.6]], exits: [[0, .3, 5.1]], burner: { r: .34, flat: .6 }, wing: { root: 1.6, tip: 5.9, y: .22, le: [-2.1, 3.0], te: [5.1, 3.5] } },
};
