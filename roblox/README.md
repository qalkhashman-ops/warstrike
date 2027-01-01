# WARSTRIKE on Roblox

The solo game, rebuilt in Luau. GitHub builds and publishes it, so no computer and no Roblox Studio is needed.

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

Each flight runs on the player's own device. That is right for solo play. Online play needs the server to decide hits, so `src/server` has to grow before PvP.
