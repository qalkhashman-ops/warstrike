-- Active Duty progress: rank, credits, unlocked jets and weapons. Port of js/game/career.js. The server keeps the real copy and checks every purchase.
local Data = require(script.Parent.Data)
local C = {}; C.RANKS = { { "2ND LIEUTENANT", 0 }, { "1ST LIEUTENANT", 900 }, { "CAPTAIN", 2600 }, { "MAJOR", 5600 }, { "LT COLONEL", 10500 }, { "COLONEL", 18000 }, { "BRIG GENERAL", 30000 } }; C.STARTER = "a10"
function C.fresh() return { v = 1, xp = 0, credits = 600, jets = { a10 = true }, weapons = {}, best = {}, sorties = 0, kills = 0 } end
function C.rank(d) local r = 1; for i, k in ipairs(C.RANKS) do if d.xp >= k[2] then r = i end end return r - 1 end -- 0 to 6
function C.maxTier(d) return math.min(6, C.rank(d) + 1) end
--- Some jets are sold for Robux, as a game pass. d.passes is filled in by the server, which asks Roblox.
function C.pass(id) return Data.PASS and Data.PASS[id] or nil end
function C.hasJet(d, id) return d.jets[id] == true or (d.passes ~= nil and d.passes[id] == true) end
function C.hasWeapon(d, id) return (Data.WEAPONS[id].price or 0) == 0 or d.weapons[id] == true end
--- Why an item cannot be bought right now, or nil.
function C.blocked(d, price, rank) if C.rank(d) < (rank or 0) then return "NEEDS " .. C.RANKS[rank + 1][1] end; if d.credits < price then return "NOT ENOUGH CREDITS" end return nil end
function C.buyJet(d, id) local a = Data.AIRCRAFT[id]; if not a or a.hidden or C.pass(id) or C.hasJet(d, id) or C.blocked(d, a.price, a.rank) then return false end; d.credits = d.credits - a.price; d.jets[id] = true; for _, w in ipairs(a.brings or {}) do d.weapons[w] = true end; return true end
function C.buyWeapon(d, id) local w = Data.WEAPONS[id]; if not w or not w.price or C.hasWeapon(d, id) or C.blocked(d, w.price) then return false end; d.credits = d.credits - w.price; d.weapons[id] = true; return true end
function C.finish(d, mission, tier, win, xp, credits, kills) d.sorties = d.sorties + 1; d.kills = d.kills + kills; d.xp = d.xp + xp; d.credits = d.credits + credits; if win then d.best[mission] = math.max(d.best[mission] or 0, tier) end end
return C
