# WARSTRIKE

**Play:** https://qalkhashman-ops.github.io/warstrike/ (once GitHub Pages is on)

A 3D air and missile combat game that runs in the browser. Plain HTML, CSS and JavaScript modules with Three.js r170 (included in `lib/`). There is no build step for the web version. The aircraft are real models; terrain, cities, textures and sound are generated in code.

## Android app

**Download:** https://github.com/qalkhashman-ops/warstrike/raw/apk/WARSTRIKE.apk

Every push to `main` builds the APK, starts it on an Android emulator and, if that works, puts it on the `apk` branch. It needs Android 8 or newer, asks for no permissions and works offline.

The APK is signed with `android/sideload.keystore`, which is public because this repo is public. That is fine for installing it yourself. For the Play Store, create a private key first.

## Put it on GitHub Pages

1. Create a repository and upload everything in this folder. `index.html` must sit at the top level.
2. Open **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
4. The game appears at `https://<your-name>.github.io/<repo>/` after a minute or two.

To run it locally, use a web server (`python3 -m http.server`). Browsers block JavaScript modules when `index.html` is opened straight from disk.

## Goal

Bring ENEMY to 0% before CITY reaches 0%. Shoot down jets, intercept cruise and ballistic missiles, and destroy launchers. Destroying enemy radars shortens the range of every enemy SAM.

## Aircraft

Stores are unlimited. The number is how many you can fire before the reload timer starts. Each jet has two loadouts, chosen in the hangar.

| | F-22 | Su-57 | F-35A | A-10C |
|---|---|---|---|---|
| Cannon | M61A2, 480 | GSh-30-1, 150 | GAU-22/A, 180 | GAU-8/A, 1150 |
| Loadout 1 | 6 AIM-120D, 2 AIM-9X, 8 GBU-39 | 4 R-77M, 2 R-74M2, 2 R-37M, 2 Kh-38M | 4 AIM-120D, 8 GBU-39, 2 GBU-31 | 6 AGM-65, 19 APKWS, 4 GBU-12, 2 AIM-9M |
| Loadout 2 | 2 GBU-32 replace the GBU-39s | 2 Kh-59MK2 replace the R-37Ms | 6 AIM-120D, 2 AIM-9X, 2 GBU-31, 2 AGM-158, larger radar signature | 4 GBU-38, 38 Hydra 70, 6 AGM-65, 2 AIM-9X |
| Top dry speed | Mach 1.5 | Mach 1.25 | Mach 1.0 | Mach 0.67 |
| Special (Q) | Vector snap-turn | Cobra | DAS cueing: lock air targets in any direction for 8 s | Flare curtain: breaks every lock |
| Also | Longest radar reach, smallest signature | Infrared search locks stealth jets under 4.6 km without warning them. DIRCM can jam heat-seekers | Marks threats all around you on the HUD | 430 hull, triple flares |

- **Radar missiles** lock stealth jets only at short range. **Infrared missiles** ignore stealth and lock far off the nose, but flares fool them more often.
- **GBU-39**: hold fire and each bomb takes the next target.
- **Cobra** needs 340 to 1400 km/h. It costs a lot of speed.

## Controls

| Action | Keyboard and mouse | Gamepad (PlayStation) | Touch |
|---|---|---|---|
| Steer | Mouse | Left stick | Left stick |
| Direct pitch and roll | W S / A D | | |
| Yaw | Left and right arrows | | |
| Throttle | Up and down arrows | D-pad up and down | Slider, top is afterburner |
| Afterburner | Shift | R1 | BOOST |
| Airbrake | Ctrl or X | L1 | BRAKE |
| Special ability | Q | Cross | SPEC |
| Cannon | Left mouse | R2 | GUN |
| Fire selected weapon | Space or right mouse | L2 | FIRE |
| Choose weapon | 1-4, R or wheel | Square | WPN, or tap its row |
| Next target | T or Tab | Triangle | TGT |
| Flares and chaff | F | Circle | FLARE |
| Camera | V | R3 | VIEW |
| Look back | C | L3 | |
| Mute / pause | M / Esc or P | Options | II |

Tap the radar to change its range. Hollow red arrows are jets outside your own radar cone.

## Files

| Path | Contents |
|---|---|
| `js/config.js` | Aircraft, weapon, map and graphics numbers. Start here to rebalance the game. |
| `js/main.js` | Start-up, game loop, win and lose rules |
| `js/core/` | Textures, sky, shadows, post-processing, input, audio, shared state |
| `js/world/` | Terrain, cities, airbases |
| `js/entities/` | Model loader, flight physics, AI, weapons, launchers, smoke trails, wing vapor, effects, player control |
| `android/` | The Android app: a full-screen shell that runs the same files from inside the APK |
| `models/` | Aircraft. `*.lite.glb` is used on LOW and MED, the full files on HIGH |
| `js/ui/` | Aircraft selector, HUD, radar |

## Graphics

Choose LOW, MED or HIGH in the menu, or add `?q=low` to the address. Phones start on LOW. The status panel shows the frame rate. The game lowers its internal resolution to keep up, and on 90 to 144 Hz screens it gives up some sharpness to go past 60 FPS. The Android app asks for the screen's fastest mode; battery saver can overrule it.

## Using your own aircraft model

Put the `.glb` in `models/` and edit its entry in the `MODEL` table at the top of `js/entities/aircraftModels.js`. The loader scales it to the length you give, centres it and turns the nose forward. GitHub rejects files over 100 MB, and phones struggle well below that.

## Credits

The aircraft models are from Sketchfab, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They were reduced and repacked, and their landing gear was removed. The licence requires this credit to stay in place, here and in the game's CREDITS screen.

- [F22 Raptor FREE](https://sketchfab.com/3d-models/f22-raptor-free-2a64abf0866a405c865466c7642ca689) by NLM
- [su57](https://sketchfab.com/3d-models/su57-469b7d36d6254c30b96d78563a054977) by Collaro_Show
- [F-35A Lightning II](https://sketchfab.com/3d-models/f-35a-lightning-ii-a06d6113cfb44a0aa7b8f17106aca9c4) by shangus930
- [A10 Thunderbolt II](https://sketchfab.com/3d-models/a10-thunderbolt-ii-77f1687fbdf3413aad9557233bb23ade) by blarg
