# WARSTRIKE

A modern air combat game built with Three.js. It runs in a browser and as an Android app.

**Download the Android app:** https://github.com/qalkhashman-ops/warstrike/raw/apk/WARSTRIKE.apk

## Two ways to play

- **Active Duty**: start as a 2nd Lieutenant with an A-10 and basic weapons. Kills and missions earn XP and credits. Rank opens harder levels (1 to 6); credits buy jets and weapons. Progress is stored on the device.
- **Sandbox**: every jet, weapon and level is open, plus an endless Open Theater mission.

Missions: Cruise Missile Intercept, Factory Strike, Launcher Hunt (SEAD / TEL), Carrier Strike, Air Superiority, Free For All.

## Reasons to keep flying
- **Chains and medals**: kills less than 15 seconds apart make a chain, and each one pays 10% more, up to double. 26 medals, each shown as a service ribbon.
- **Team battle**: two teams, everybody comes back, every jet lost costs a ticket. A board at the end.
- **Upgrades**: every jet earns its own experience and spends it on up to eight parts with three steps each (`js/game/upgrades.js`).
- **Paint**: five paint jobs per jet for kills in it, six more from beaten rivals (`js/game/paints.js`).
- **Rivals**: six aces who come for you, remember the score and return in better jets. Beat one three times and his colours are yours (`js/game/rivals.js`).
- **Orders**: three at a time, without a time limit (`js/game/orders.js`).
- **The end**: the last kill in slow motion (can be switched off under Camera), then everything you earned and what comes next.

## Controls

| | Touch | Keyboard and mouse |
|---|---|---|
| Steer | swipe anywhere to move the aim circle; the nose (crosshair) follows it. Keep holding to keep turning, let go and the jet stops turning | mouse, or W A S D for direct control |
| Throttle | slider on the left, top end is afterburner; BRAKE next to it | Up / Down, Shift burner, X brake |
| Weapons | tap a weapon to select it. **Tap it again: smart lock** on the enemy jet, cruise missile or incoming missile closest to the crosshair | 1 to 5, same key again for the smart lock |
| Fire | FIRE for missiles, bombs and rockets; GUN for the cannon | Space or right button; left button |
| Defend | FLARE (as often as you like), DODGE on the F-22 and Su-57, SPEC for the jet's special | F, G, Q |
| Other | VIEW, II | V view, C look back, Esc pause |

**Gun:** inside cannon range a pipper shows where the nose has to point. Put the crosshair on it.

**Missiles and flares:** ammunition never ends, only the reload timer limits you. Whether a flare works depends on
- time: best when a heat seeker is 1 to 3 seconds away
- angle: turn across the missile, not into it and not straight away
- heat: cut the throttle first; a jet in afterburner is brighter than a flare
- pull: a hard break helps
- count: mashing the button makes each flare worth less

Your own flares forgive far more than the enemy's do: pressed anywhere between half a second and five seconds out, most missiles take them.

**Low flying:** the closer a jet is to the ground, the harder it is to hit with a missile. Above 650 metres it makes no difference, at 300 about half of them lose it, right down at 50 metres nearly all do. That counts for you and for everyone you shoot at. The line GROUND COVER shows how well you are hidden.

Radar missiles are beaten by flying at right angles to them for a few seconds (notching), by chaff while you do that, or by a mountain.

**Hits:** a missile that bursts beside a jet can tear a wing off: it spins down, out of control, and explodes on the ground. A perfect hit destroys it on the spot.

**Stealth:** nobody can see, lock or fire at a jet their side has not detected. An F-22 or F-35 is picked up by radar at about a sixth of the normal distance nose-on, further away from the side or just after it opens its weapon bays. Infrared sensors and eyes still work up close. Mountains hide everyone. The HUD says UNSEEN or DETECTED.

**F-35B hover:** slow below 800 km/h and press SPEC. Swipe up or down to move forward or back, sideways to turn; the throttle climbs above its middle and sinks below it. Land to repair. SPEC again returns to normal flight.

**Pace:** jets fly and turn much faster than real ones so that the large map feels right (`PACE` in `js/config.js`). How hard a jet turns depends on its weight, its wing area and its thrust (`mass`, `area`, `ab` in `js/aircraft/`) and on its speed: slower means a tighter and quicker turn, so a hard turn speeds up as the jet slows down, until the wing runs out of air. Turning round takes a Typhoon under two seconds and a B-1B about nine. Pulling hard for several seconds slowly blurs the view and drains it to black and white; it clears when you ease off and does no damage.

**Energy:** speed is what you fight with. A hard turn or a climb spends it, thrust and a dive buy it back. Holding a full pull until the jet is slow stalls it: lift goes, a wing drops and the nose falls until there is speed again. Ease off to recover.

**The other five:** Su-35S (SPEC flips it over and points the nose at your target), Eurofighter Typhoon (SPEC is a vertical dash; Meteor missiles keep their speed), J-20 (no gun and no bombs; SPEC hides it while it fires), F-117 (no radar, gun, burner or air-to-air missiles; SPEC makes it a ghost) and B-1B (its wings swing with the speed; hold FIRE to bomb one target after another; SPEC folds the wings and lights four burners). Two fighters escort the last two. Jets stay locked in missions they have no weapons for: F-117 and B-1B in the three air missions, J-20 in the two ground missions. Open theater takes every jet. Unguided bombs show where they will land. Laser bombs need clear air, satellite-guided ones do not.

**F/A-18F Super Hornet:** the all-rounder. Good at low speed, not fast, with anti-radar missiles, anti-ship missiles, bombs and up to eight AIM-120D.

**F-15EX Eagle II:** twelve air-to-air missiles and up to 24 small bombs. Hold FIRE to send missiles at one target after another. SPEC is its jammer: every radar lock on you breaks and radar missiles go blind. It is not stealthy at all.

**The sixth generation** (top ranks, 30,000 to 50,000 credits):
- **J-36:** no gun. The longest missiles in the game, sees all round, turns slowly. A small laser burns down one close missile every eleven seconds by itself. SPEC launches a drone wingman.
- **NGF-1 Spectre:** the fictional fighter. Its gun is a laser: no lead, no drop, but it overheats after about three seconds. Micro missiles leave by themselves to stop missiles coming at you. SPEC launches two drone wingmen that fly ahead of you, draw fire and attack the jet you have targeted.
- **SR-72 Darkstar:** Mach 2.5 at full throttle. Push the throttle past full and the scramjet takes it to Mach 10 in about ten seconds. Up there it turns very wide and glows for every sensor, but no missile catches it. Missiles you fire keep your speed. Ease off the throttle and it is a fighter again within seconds. Air-to-air only.

**Two maps:** the highland coast, and an open ocean with mountains far on the horizon where you launch from your own carrier's catapult: throttle all the way up and hold on. Pick the map at the top of the mission list.

**Enemy fleets:** a carrier with destroyers and frigates lies off the coast and in the ocean. The Carrier strike mission is over when all of them are sunk. They fire missiles, their deck cannons shoot at you and at your weapons, and the carrier keeps launching fighters. Below about 60 metres they see you late. Sea-skimming missiles (LRASM, JASSM, Storm Shadow) work best.

**Stall dodge (F-22, Su-57, Su-35S):** the thrust-vectoring jets pull their nose past the vertical, ride on their belly like an air brake, hang on their engines for a moment and fall back through the horizon. Missiles and jets about to hit you fly past. Afterwards you are slow, so use it late and get your speed back.

**Warnings:** no voices, only F/A-18 style tones and a line of small text at the bottom of the screen.

## Flight

Lift, weight, thrust and drag act on each jet in real units, so turn rates, G and the speed lost in a turn are close to the real aircraft: about 23 degrees a second sustained for an F-22 at sea level, 16 for an F-15EX, 5 for a B-1B, and a little more for a moment at the best turning speed. Keep hauling and the speed runs out, then the wing stalls. Only the world is stretched: everything covers ground 1.53 times quicker. `tools/fit.py` works out lift and drag from published turn rates. The automatic pull-up (Settings) plays the rescue through for your jet, speed and bank, and takes over at the last moment.

## Take-off

Choose between the runway of Greenfield Air Base and a start in the air. On the runway the war waits: throttle up, steer with a sideways swipe, swipe up when the bar is full. The landing gear looks after itself. There is no landing afterwards, except for the F-35B, which can set down vertically.

Every jet falls to one or two missiles, yours included. Each game has three respawns, in every mode, and the mission carries on where it was.

## Settings

Everything is in one list, `js/core/settings.js`: picture, frame rate limit (type any number from 30 to 999), camera, controls, gun aim assist, sound, flight display and more. Add a line there and it appears in the menu, gets saved and can be read as `S.<id>`.

## Weather

Clear, overcast, fog, haze, rain and thunderstorm. Active Duty rolls one per sortie and shows it as the forecast; Sandbox has a selector. Clouds are ray-marched layers that jets, missiles and infrared seekers really are hidden by. Rain wets the ground and glass, storms bring lightning and rough air.

Every sortie also flies by day, at sunset or at night. Active Duty rolls it, Sandbox has a selector. At night the cities run on their own light: rooms, neon, signs, street lamps and headlights, under stars and a moon.

## Cities

Two cities, air bases, plants and villages, about 55,000 building pieces, 22,000 lamps and moving traffic. Streets with kerbs, lane paint and crossings are drawn by the ground shader from one small distance map, so they stay sharp at any height. All signs, adverts and names are invented.

## Adding an aircraft

One file per jet in `js/aircraft/`. Copy one, put its `.glb` and `.lite.glb` in `models/`, and import it in `js/aircraft/index.js`. Menus, shop, AI and missions pick it up from there.

## Code

- `js/core`: settings, sky and haze, shadows, post-processing, input, audio
- `js/world`: terrain, woods, buildings, weather, clouds, ground units
- `js/entities`: flight model, weapons, AI, launchers, effects, trails, condensation, rain and lightning
- `js/entities/gear.js`, `js/entities/nozzle.js`: landing gear with wheel bays cut into the belly, and the inside of the engines. Exhaust openings are measured by `tools/bore.py`
- `js/game`: missions, career, medals, orders, rivals, upgrades and paint
- `js/world/maps.js`, `js/world/ships.js`, `js/entities/navy.js`: the two theaters, the ships and what they do in a fight. The ship models, paint and baked shade are made by `tools/ships.py`
- `world/`, `sound/`: generated data. The generators are in `tools/` (Python: mountains and river erosion, lakes, coast, woods, farmland, roads, cities with their street plans, lamps and traffic routes, texture compression, the newer jets in `tools/jets/`, baked sunlight, atmosphere, clouds, trees, explosions, every sound). The game never runs them.

Speed: ground pictures ship as compressed GPU textures (ETC2), one of everything is drawn once behind the loading screen so nothing has to be built in mid-flight, only what is in view is drawn, nearest first, and haze is worked out per corner instead of per pixel.

Quality: LOW and MED suit phones and tablets. The game steers its own resolution a few percent at a time to hold the frame rate (`js/core/governor.js`): down as soon as frames come late, up again when there is room, and a little lower when Android reports that the tablet is getting hot. Settings > Picture decides whether it favours smoothness or sharpness. It never lowers its goal, and menu and flight keep separate memories. Settings > Picture > Speed test (from a paused flight) lists what each part of the picture costs on that device (`js/core/speedtest.js`). The render targets come in six sizes and the smallest that fits is used, because a tablet pays for the whole target however little of it is drawn on; clouds follow in the same steps (`js/core/post.js`). There is no multisampling: edges are smoothed in the last step instead. The flight display is drawn by the graphics chip too, in one call (`js/ui/ink.js`). If a device is still slow at its lowest resolution, distant woods, cities and clouds get simpler in three steps. The pause screen shows the resolution and frame rate in use. `?debug=1` logs the frame rate.

Website: Settings > Pages > Deploy from a branch > `main`, root.
Android: every push to `main` builds the app, starts it on an emulator, flies it, and only then replaces the download above.

## Credits

Aircraft models from Sketchfab, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):

- [F-15EX Eagle II with AIM-9M and AIM-120C](https://sketchfab.com/3d-models/f-15ex-eagle-ii-with-aim-9m-and-aim-120c-f4fdc58333bd4fddbc8dcf999005d750) by Jeyhun1985, more missiles hung on it, drop tanks removed
- [F22 Raptor FREE](https://sketchfab.com/3d-models/f22-raptor-free-2a64abf0866a405c865466c7642ca689) by NLM
- [su57](https://sketchfab.com/3d-models/su57-469b7d36d6254c30b96d78563a054977) by Collaro_Show
- [F-35A Lightning II](https://sketchfab.com/3d-models/f-35a-lightning-ii-a06d6113cfb44a0aa7b8f17106aca9c4) by shangus930, flown here as an F-35B with a lift-fan door and simple landing gear added in code
- [A10 Thunderbolt II](https://sketchfab.com/3d-models/a10-thunderbolt-ii-77f1687fbdf3413aad9557233bb23ade) by blarg
- [Rockwell B-1B Lancer](https://sketchfab.com/3d-models/rockwell-b-1b-lancer-d32a5cbbd16f4521bdd37e8b4b1c79bc) by Muhamad Mirza Arrafi, wings made to swing
- [Lockheed F-117 - Nighthawk](https://sketchfab.com/3d-models/lockheed-f-117-nighthawk-d2c544381f8444ad8628cd3bb0665e29) by karelkiers
- [Chengdu J-20 Fighter](https://sketchfab.com/3d-models/chengdu-j-20-fighter-817bcfb55c3e4fcb864e4296e2e57a95) by andertan, repainted
- [J36 | J-36 | J 36 V2 | Chengdu Aircraft Corporation](https://sketchfab.com/3d-models/j36-j-36-j-36-v2-chengdu-aircraft-corporation-0f7f57092bbd438fb788302e47279fc0) by positivevubez4eva, repainted
- [Fictional 6th Gen Fighter](https://sketchfab.com/3d-models/fictional-6th-gen-fighter-b45853e311ce4ef2a0ff7b36b6873e55) by yoshikawa_Kosuke
- [Lockheed Martin SR72 Darkstar | TopGun: Maverick](https://sketchfab.com/3d-models/lockheed-martin-sr72-darkstar-topgun-maverick-3578c297f98e403aa4c079e0c884953b) by Cem Gürbüz, weathered

Three more are under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). **They may not be used commercially**, and the changed files (`models/typhoon.*`, `models/su35.*`, `models/f18.*`) stay under that licence. To sell the game, replace these three models first:

- [Eurofighter Typhoon - Fighter Jet - Free](https://sketchfab.com/3d-models/eurofighter-typhoon-fighter-jet-free-992bcc8987964ca09d55410330aa8579) by bohmerang
- [Sukhoi Su-35 - Fighter Jet - Free](https://sketchfab.com/3d-models/sukhoi-su-35-fighter-jet-free-3213a404e5cb4fb68f778b9acae5109c) by bohmerang
- [Boeing F/A-18F Super Hornet - Free](https://sketchfab.com/3d-models/boeing-fa-18f-super-hornet-free-447caa975f534554a83f70f0877b73fb) by bohmerang, missiles added

All were reduced and repacked, with the control surfaces separated and the landing gear replaced. Engine: [three.js](https://threejs.org) (MIT). All sounds are synthesised by `tools/sfx.py` and `tools/sfx2.py` (guns shot by shot, launches, explosions). Fireballs are filmed from a small fluid simulation, `tools/boom.py`. All places and enemy forces are fictional.
