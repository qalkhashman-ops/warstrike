/* The roster. To add a jet: copy one of these files, put its .glb (and .lite.glb) in models/, import it here. Nothing else needs to change.
 *
 * Flight numbers are close to the real aircraft. PACE in js/config.js then multiplies speed and turn rate for the whole game:
 *   vmax, vmil    top speed at sea level with and without afterburner, m/s      ab, idle   full and idle thrust as acceleration, m/s2 (9.81 = thrust equals weight)
 *   gsafe, gpeak  structural limit and what a hard pull can reach               clA, aMax  lift per radian at 250 m/s, stall angle in radians
 *   mass, area    combat weight in tonnes and wing area in m2. Together with the thrust they decide how heavily the jet turns and rolls (heft, below)
 *   tame          the flight computer holds the wing at this share of its stall angle, so a held stick never stalls it
 *   ki            energy lost to lift: higher bleeds more speed in a turn       tv         nozzle travel [pitch, yaw]
 *   rcs           radar range factor seen nose-on: 1 is a normal fighter, .14 means picked up at 14% of the distance.  radar/track: its own sensor reach and lock speed
 *   model.vtol    landing gear [x, z, wheel radius], leg length, belly height and lift fan position, for jets that can hover
 *   gun           null for jets without one     swing   lift lost with the wings fully back, only for swing wings     bay   [half width, length] of the bomb bay
 *   dry           share of full thrust without the burner, .6 if left out     hyper   scramjet: lights above `on`, leaves ordinary flight at `from`, ends at `top`, in Mach
 *   swat          burns down one close missile by itself every cd seconds     jam     share of radar missiles it blinds, cone: cosine of the angle from the nose it covers, -1 for all round     ponder  turns heavier than its weight says
 *   hidden        not in the menu
 *   salvo         hold FIRE to send air-to-air missiles at one target after another
 *   caps, multi   bigger magazines for some weapons; hold FIRE to work through several targets     dark   harder to see at night
 * model: mesh nodes named elevL/R, flapL/R, ailL/R, rudL/R, finL/R, canL/R, wingL/R, nozL/R move; materials named skin, dark, metal, store, glass get their surface treatment. */
import a10 from './a10.js';
import f18 from './f18.js';
import f35 from './f35.js';
import su57 from './su57.js';
import f22 from './f22.js';
import f117 from './f117.js';
import su35 from './su35.js';
import typhoon from './typhoon.js';
import b1b from './b1b.js';
import j20 from './j20.js';
import f15ex from './f15ex.js';
import j36 from './j36.js';
import ngf from './ngf.js';
import sr72 from './sr72.js';
import ucav from './ucav.js';
/** 1 is an F-22. Weight on the wing counts most, then weight itself, then the thrust that has to carry it round. */
const heft = a => Math.min(1.12, Math.sqrt(346 / (a.mass * 1000 / a.area)) * Math.pow(27 / a.mass, .25) * Math.pow(a.ab / 12.8, .35));
const ALL = [a10, f18, f117, f35, su35, typhoon, su57, b1b, f22, j20, f15ex, j36, ngf, sr72, ucav];
for (const a of ALL) { if (a.gun) a.gun.speed *= 1.35; a.air = a.slots.some(s => s.cls !== 'ground'); a.strike = a.slots.some(s => s.cls === 'ground'); a.heft = heft(a) * (a.ponder || 1); }
export const AIRCRAFT = Object.fromEntries(ALL.map(a => [a.id, a]));
/** The one you start Active Duty with. */
export const STARTER = 'a10';
