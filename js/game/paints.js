import { Career } from './career.js';
/* Paint jobs. Kills in a jet open the first five for that jet. The rest belong to the rivals: shoot one down three times and his colours are yours, on every jet.
 * mode: 1 soft camouflage, 2 splinter, 3 bars, 4 bright nose, wing tips and fins, 5 fading from nose to tail, 6 cells.  c: base, second, third colour. */
export const PAINTS = [
  { id: 'splinter', name: 'Splinter', kills: 10, mode: 2, s: .21, c: ['#8a97a2', '#56656f', '#b4bec4'] },
  { id: 'desert', name: 'Desert', kills: 25, mode: 1, s: .050, c: ['#b6986a', '#80603e', '#d2bd94'] },
  { id: 'arctic', name: 'Arctic', kills: 50, mode: 2, s: .17, c: ['#dde3e6', '#a3b0b9', '#66757f'] },
  { id: 'night', name: 'Night', kills: 100, mode: 1, s: .042, c: ['#23282f', '#343d47', '#15191e'] },
  { id: 'gold', name: 'Ace', kills: 200, mode: 4, s: 1, c: ['#1b1e23', '#c0902c', '#f2dca0'] },
  { id: 'volkov', name: 'Volkov', rival: 'volkov', mode: 4, s: 1, c: ['#3a3e43', '#9c1c18', '#e4e0d8'] },
  { id: 'mistral', name: 'Mistral', rival: 'mistral', mode: 5, s: .06, c: ['#123f70', '#c8dde8', '#3f86b4'] },
  { id: 'kestrel', name: 'Kestrel', rival: 'kestrel', mode: 3, s: .80, c: ['#7d664d', '#4b3a2c', '#cfc2a6'] },
  { id: 'sable', name: 'Sable', rival: 'sable', mode: 2, s: .13, c: ['#17191c', '#24282d', '#d9dee1'] },
  { id: 'reaper', name: 'Reaper', rival: 'reaper', mode: 4, s: 1, c: ['#20242a', '#d6d8ca', '#6a1512'] },
  { id: 'wraith', name: 'Wraith', rival: 'wraith', mode: 6, s: .95, c: ['#c6cfd3', '#93a5ae', '#2a8f92'] },
];
export const paintBy = id => PAINTS.find(p => p.id === id) || null;
export const unlocked = (p, jet) => !Career.duty || (p.kills ? Career.jet(jet).kills >= p.kills : (Career.d.rivals[p.rival]?.you || 0) >= 3);
/** What this jet wears now. Null is the paint it came with. */
export function wearing(jet) { const p = paintBy(Career.d.paint[jet]); return p && unlocked(p, jet) ? p : null; }
export function wear(jet, id) { if (id) Career.d.paint[jet] = id; else delete Career.d.paint[jet]; Career.save(); }
/** The next paint this jet is working towards. */
export const coming = jet => PAINTS.find(p => p.kills && p.kills > Career.jet(jet).kills) || null;
