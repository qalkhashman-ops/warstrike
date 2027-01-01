import { AIRCRAFT, STARTER } from '../aircraft/index.js';
import { WEAPONS } from '../config.js';
/* Active Duty progress: rank, credits, unlocked jets and weapons. Kept on this device only. Sandbox ignores all of it. */
export const RANKS = [['2ND LIEUTENANT', 0], ['1ST LIEUTENANT', 900], ['CAPTAIN', 2600], ['MAJOR', 5600], ['LT COLONEL', 10500], ['COLONEL', 18000], ['BRIG GENERAL', 30000]];
const KEY = 'wsCareer', fresh = () => ({ v: 1, xp: 0, credits: 600, jets: [STARTER], weapons: [], best: {}, sorties: 0, kills: 0 });
let D = fresh(); try { const s = JSON.parse(localStorage[KEY] || 'null'); if (s?.v === 1) D = { ...D, ...s }; } catch { /* no storage, or damaged data: start again */ }
/* The F-15SA that used to be free is now the F-15EX, which has to be earned. Who had it starts with the A-10 instead, and gets the money back if he had already paid for that one. */
if (D.jets.includes('f15sa')) { if (D.jets.includes('a10')) D.credits += 2500; D.jets = D.jets.filter(j => j !== 'f15sa'); } if (!D.jets.includes(STARTER)) D.jets.unshift(STARTER);
export const Career = {
  mode: 'duty', get d() { return D; }, get duty() { return this.mode === 'duty'; },
  save() { try { localStorage[KEY] = JSON.stringify(D); } catch { /* private mode */ } },
  reset() { D = fresh(); this.save(); },
  get rank() { let r = 0; RANKS.forEach(([, x], i) => { if (D.xp >= x) r = i; }); return r; },
  get rankName() { return RANKS[this.rank][0]; },
  /** Progress towards the next rank, 0 to 1. */
  get rankK() { const r = this.rank, n = RANKS[r + 1]; return n ? (D.xp - RANKS[r][1]) / (n[1] - RANKS[r][1]) : 1; },
  get maxTier() { return this.duty ? Math.min(6, this.rank + 1) : 6; },
  hasJet(id) { return !this.duty || D.jets.includes(id); },
  hasWeapon(id) { return !this.duty || !WEAPONS[id].price || D.weapons.includes(id); },
  /** Why an item cannot be bought right now, or null. */
  blocked(price, rank = 0) { return this.rank < rank ? `NEEDS ${RANKS[rank][0]}` : D.credits < price ? 'NOT ENOUGH CREDITS' : null; },
  buyJet(id) { const a = AIRCRAFT[id]; if (this.hasJet(id) || this.blocked(a.price, a.rank)) return false; D.credits -= a.price; D.jets.push(id); for (const w of a.brings || []) if (!D.weapons.includes(w)) D.weapons.push(w); this.save(); return true; },
  buyWeapon(id) { const w = WEAPONS[id]; if (this.hasWeapon(id) || this.blocked(w.price)) return false; D.credits -= w.price; D.weapons.push(id); this.save(); return true; },
  /** Bank a sortie. Returns the change in rank. */
  finish(mission, tier, win, xp, credits, kills) { const r = this.rank; D.sorties++; D.kills += kills; if (this.duty) { D.xp += Math.round(xp); D.credits += Math.round(credits); if (win) D.best[mission] = Math.max(D.best[mission] || 0, tier); } this.save(); return this.rank - r; },
};
