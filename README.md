# WARSTRIKE

A modern air combat game built with Three.js. It runs in a browser and as an Android app.

**Download the Android app:** https://github.com/qalkhashman-ops/warstrike/raw/apk/WARSTRIKE.apk

## Two ways to play

- **Active Duty**: start as a 2nd Lieutenant with an F-15SA and basic weapons. Kills and missions earn XP and credits. Rank opens harder levels (1 to 6); credits buy jets and weapons. Progress is stored on the device.
- **Sandbox**: every jet, weapon and level is open, plus an endless Open Theater mission.

Missions: Cruise Missile Intercept, Factory Strike, Launcher Hunt (SEAD / TEL), Air Superiority, Free For All.

## Controls

| | Touch | Keyboard and mouse |
|---|---|---|
| Steer | swipe anywhere to move the aim circle; the nose (crosshair) follows it. Keep holding to keep turning, let go to finish on that point | mouse, or W A S D for direct control |
| Throttle | slider on the left, top end is afterburner; BRAKE next to it | Up / Down, Shift burner, X brake |
| Weapons | tap a weapon to select it. **Tap it again: smart lock** on the enemy jet, cruise missile or incoming missile closest to the crosshair | 1 to 4, same key again for the smart lock |
| Fire | FIRE for missiles, bombs and rockets; GUN for the cannon | Space or right button; left button |
| Defend | FLARE (as often as you like), SPEC for the jet's special | F, Q |
| Other | VIEW, II | V view, C look back, Esc pause |

**Gun:** inside cannon range a pipper shows where the nose has to point. Put the crosshair on it.

**Missiles and flares:** ammunition never ends, only the reload timer limits you. Whether a flare works depends on
- time: best when a heat seeker is 1 to 3 seconds away
- angle: turn across the missile, not into it and not straight away
- heat: cut the throttle first; a jet in afterburner is brighter than a flare
- pull: a hard break helps
- count: mashing the button makes each flare worth less

Radar missiles are beaten by flying at right angles to them for a few seconds (notching), by chaff while you do that, or by a mountain.

**G:** the airframe is safe to 9 G. The outer part of the aim circle's travel pulls more: you black out, lose speed and damage the jet.

## Adding an aircraft

One file per jet in `js/aircraft/`. Copy one, put its `.glb` and `.lite.glb` in `models/`, and import it in `js/aircraft/index.js`. Menus, shop, AI and missions pick it up from there.

## Code

- `js/core`: sky and haze, shadows, post-processing, input, audio
- `js/world`: terrain, buildings, clouds, ground units
- `js/entities`: flight model, weapons, AI, launchers, effects, trails, condensation
- `js/game`: missions and career
- `world/`, `sound/`: generated data. The generators are in `tools/` (Python: erosion, dunes, roads, cities, baked sunlight, atmosphere, volume-lit clouds and explosions, F-15SA conversion; voices with CMU Flite). The game never runs them.

Quality: LOW and MED suit phones and tablets. The game lowers its internal resolution by itself to hold the screen's refresh rate. `?debug=1` logs the frame rate.

Website: Settings > Pages > Deploy from a branch > `main`, root.
Android: every push to `main` builds the app, starts it on an emulator, flies it, and only then replaces the download above.

## Credits

Aircraft models from Sketchfab, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/):

- [F 15 C (Pixy)](https://sketchfab.com/3d-models/f-15-c-pixy-b31c02e554f74ab68aa8610334c744c3) by Uxman. Changed into an F-15SA: smoothed, repainted, conformal tanks, second seat and weapons added, landing gear removed
- [F22 Raptor FREE](https://sketchfab.com/3d-models/f22-raptor-free-2a64abf0866a405c865466c7642ca689) by NLM
- [su57](https://sketchfab.com/3d-models/su57-469b7d36d6254c30b96d78563a054977) by Collaro_Show
- [F-35A Lightning II](https://sketchfab.com/3d-models/f-35a-lightning-ii-a06d6113cfb44a0aa7b8f17106aca9c4) by shangus930
- [A10 Thunderbolt II](https://sketchfab.com/3d-models/a10-thunderbolt-ii-77f1687fbdf3413aad9557233bb23ade) by blarg

The last four were reduced and repacked, with the landing gear removed. Engine: [three.js](https://threejs.org) (MIT). Voices: [CMU Flite](https://github.com/festvox/flite). All places and enemy forces are fictional.
