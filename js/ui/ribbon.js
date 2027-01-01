import { MEDALS } from '../game/feats.js';
/* Medals are shown as service ribbons: woven stripes that mirror around the middle, like the row on a uniform. */
const cache = {};
function weave(bar) { const l = bar.map(([c, w]) => [c, w]), mid = l.pop(), all = [...l, [mid[0], mid[1] * 2], ...[...l].reverse()], sum = all.reduce((s, q) => s + q[1], 0); let at = 0; return `linear-gradient(90deg,${all.map(([c, w]) => { const a = at; at += w / sum * 100; return `${c} ${a.toFixed(1)}% ${at.toFixed(1)}%`; }).join(',')})`; }
export const ribbon = (id, cls = '') => `<i class="rib ${cls}" style="background-image:linear-gradient(rgba(255,255,255,.20),rgba(255,255,255,0) 45%,rgba(0,0,0,.22)),${cache[id] ??= weave(MEDALS[id].bar)}"></i>`;
