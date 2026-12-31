/* The roster. To add a jet: copy one of these files, put its .glb (and .lite.glb) in models/, import it here. Nothing else needs to change.
 *
 * Flight numbers are close to the real aircraft. PACE in js/config.js then multiplies speed and turn rate for the whole game:
 *   vmax, vmil    top speed at sea level with and without afterburner, m/s      ab, idle   full and idle thrust as acceleration, m/s2 (9.81 = thrust equals weight)
 *   gsafe, gpeak  structural limit and what a hard pull can reach               clA, aMax  lift per radian at 250 m/s, stall angle in radians
 *   ki            energy lost to lift: higher bleeds more speed in a turn       tv         nozzle travel [pitch, yaw]
 *   rcs           radar range factor seen nose-on: 1 is a normal fighter, .14 means picked up at 14% of the distance.  radar/track: its own sensor reach and lock speed
 *   model.vtol    landing gear [x, z, wheel radius], leg length, belly height and lift fan position, for jets that can hover
 * model: mesh nodes named elevL/R, flapL/R, ailL/R, rudL/R, finL/R, nozL/R move; materials named skin, dark, metal, store, glass get their surface treatment. */
import f15sa from './f15sa.js';
import a10 from './a10.js';
import f35 from './f35.js';
import su57 from './su57.js';
import f22 from './f22.js';
for (const a of [f15sa, a10, f35, su57, f22]) a.gun.speed *= 1.35;
export const AIRCRAFT = Object.fromEntries([f15sa, a10, f35, su57, f22].map(a => [a.id, a]));
