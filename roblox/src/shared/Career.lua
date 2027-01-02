-- Active Duty progress: rank, credits, unlocked jets and weapons. Port of js/game/career.js. The server keeps the real copy and checks every purchase.
local Data = require(script.Parent.Data)
local C = {}; C.RANKS = { { "2ND LIEUTENANT", 0 }, { "1ST LIEUTENANT", 900 }, { "CAPTAIN", 2600 }, { "MAJOR", 5600 }, { "LT COLONEL", 10500 }, { "COLONEL", 18000 }, { "BRIG GENERAL", 30000 } }; C.STARTER = "a10"
function C.fresh() return { v = 1, xp = 0, credits = 600, jets = { a10 = true }, weapons = {}, best = {}, sorties = 0, kills = 0, tally = {}, taught = false } end -- tally: what each jet has destroyed, by kind
function C.rank(d) local r = 1; for i, k in ipairs(C.RANKS) do if d.xp >= k[2] then r = i end end return r - 1 end -- 0 to 6
function C.maxTier(d) return math.min(6, C.rank(d) + 1) end
--- Some jets are sold for Robux, as a game pass. d.passes is filled in by the server, which asks Roblox.
function C.pass(id) return Data.PASS and Data.PASS[id] or nil end
function C.hasJet(d, id) return d.jets[id] == true or (d.passes ~= nil and d.passes[id] == true) end
function C.hasWeapon(d, id) return (Data.WEAPONS[id].price or 0) == 0 or d.weapons[id] == true end
--- Why an item cannot be bought right now, or nil.
function C.blocked(d, price, rank) if C.rank(d) < (rank or 0) then return "NEEDS " .. C.RANKS[rank + 1][1] end; if d.credits < price then return "NOT ENOUGH CREDITS" end return nil end
C.WHAT = { air = "JETS SHOT DOWN", ground = "GROUND TARGETS", cruise = "CRUISE MISSILES", ballistic = "BALLISTIC MISSILES" }
function C.commas(n) local t = tostring(math.floor(n)); while true do local u, k = string.gsub(t, "^(%d+)(%d%d%d)", "%1,%2"); t = u; if k == 0 then return t end end end
function C.count(d, jet, what) return d.tally and d.tally[jet] and d.tally[jet][what] or 0 end
--- What a jet asks for: a list of { text, done }, and whether all of it is done.
function C.needs(d, id)
	local a, l, all = Data.AIRCRAFT[id], {}, true; local function add(text, done) l[#l + 1] = { text, done }; all = all and done end
	if (a.rank or 0) > 0 then add("RANK " .. C.RANKS[a.rank + 1][1], C.rank(d) >= a.rank) end
	local q = a.need; if q then local n = C.count(d, q.jet, q.what); add((n < q.n and n .. " / " or "") .. q.n .. " " .. C.WHAT[q.what] .. " WITH " .. string.match(Data.AIRCRAFT[q.jet].name, "^%S+"), n >= q.n) end
	add(C.commas(a.price) .. " CREDITS", d.credits >= a.price); return l, all
end
function C.buyJet(d, id)
	local a = Data.AIRCRAFT[id]; if not a or a.hidden or C.hasJet(d, id) then return false end; local _, all = C.needs(d, id); if not all then return false end
	d.credits = d.credits - a.price; d.jets[id] = true; for _, w in ipairs(a.brings or {}) do d.weapons[w] = true end; return true
end
--- Adds what was destroyed in one flight to the jet that did it. most: no more than this can be true.
function C.add(d, jet, got, most)
	d.tally = d.tally or {}; local t = d.tally[jet] or {}; d.tally[jet] = t; for what in pairs(C.WHAT) do local n = type(got) == "table" and got[what]; if type(n) == "number" and n == n and n > 0 then n = math.min(math.floor(n), most); most = most - n; t[what] = math.min((t[what] or 0) + n, 99999) end end
end
--- The next jet this one is working towards, as one line, or nil.
function C.towards(d, jet) for _, id in ipairs(Data.ORDER) do local q = Data.AIRCRAFT[id].need; if q and q.jet == jet and not C.hasJet(d, id) then local n = C.count(d, jet, q.what); if n < q.n then return Data.AIRCRAFT[id].name .. ": " .. n .. " / " .. q.n .. " " .. string.lower(C.WHAT[q.what]) end end end end
function C.buyWeapon(d, id) local w = Data.WEAPONS[id]; if not w or not w.price or C.hasWeapon(d, id) or C.blocked(d, w.price) then return false end; d.credits = d.credits - w.price; d.weapons[id] = true; return true end
function C.finish(d, mission, tier, win, xp, credits, kills) d.sorties = d.sorties + 1; d.kills = d.kills + kills; d.xp = d.xp + xp; d.credits = d.credits + credits; if win then d.best[mission] = math.max(d.best[mission] or 0, tier) end end
return C
