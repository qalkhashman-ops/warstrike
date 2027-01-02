# WARSTRIKE on Roblox

The game rebuilt in Luau, with online battles for ten pilots. GitHub builds and publishes it, so no computer and no Roblox Studio is needed.

## Setting it up, from a phone or tablet

1. The game it publishes into (place 110840960585884) and the owner (user 1193269217) are written in `.github/workflows/roblox.yml`. **Everything in that game is replaced.**
2. Create an API key at create.roblox.com/dashboard/credentials under your own account, with **assets** (read, write) and **universe** (publish, for that game). Leave "Restrict IP addresses" off: GitHub's machines change address.
3. In this repository: Settings > Secrets and variables > Actions > New repository secret, named `ROBLOX_API_KEY`. Never put the key anywhere else.
4. Actions > Publish to Roblox > Run workflow.
5. For other people to play, fill in the maturity questionnaire on the Creator Dashboard and make the experience public.

## How it is made

- `build.mjs` takes weapons and jets from `js/config.js` and `js/aircraft/`, so changes there reach both versions.
- `src/shared`: the simulation, in metres, ported file by file. `src/client`: drawing, HUD, touch, menu, sound. `src/server`: loads models, keeps careers.
- `tools/assets.py` repacks models and terrain. `publish.mjs` uploads only what changed.
- `test/parity.*` flies 44 manoeuvres in both versions and compares them. `test/sim.lua` plays every mission. `test/client.lua` runs the interface against Roblox's own list of classes and properties.

## Not in the Roblox version

Typhoon, Su-35S and F/A-18F (their models may not be used commercially), the open ocean map, rain and lightning, trees and traffic, wings that visibly tear off.

## Online battles

`src/server/Battle.lua` runs the round: map vote, mode vote, battle, result. The server flies the bots, missiles, ships and launchers and hands out credits. Each player's device flies his own jet and reports where it is, and decides what a hit does to it. `src/shared/Net.lua` packs positions into small packets. `test/online.lua` plays whole rounds with simulated players. Sandbox and the tutorial run on the player's own device and pay nothing.

## Size

`D.SCALE` in `build.mjs` makes the land 2.5 times wider and 2 times higher than in the web game; `World.lua` applies it to hills, houses and places, `Maps.lua` to the battles. `turn` and `push` make every jet turn and speed up 1.5 times faster without changing top speeds. Jets cover ground 1.53 times faster than real ones, so the instruments show metres divided by that. `View.S` is the number of studs per metre; `View.Q` scales sizes written in studs. `tools/grain.py` adds the fine layer of rock, trees and snow near the camera. The parity test switches all of this off.
