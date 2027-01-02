-- The missions. Port of js/game/missions.js. `tier` 1-6 scales numbers, defences, enemy skill and how many missiles may chase you at once.
local Core = require(script.Parent.Core)
local Data = require(script.Parent.Data)
local World = require(script.Parent.World)
local AI = require(script.Parent.AI)
local Ground = require(script.Parent.Ground)
local Maps = require(script.Parent.Maps)
local G, clamp, rand, say, pick, unit = Core.G, Core.clamp, Core.rand, Core.say, Core.pick, Core.unit
local Weapons = require(script.Parent.Weapons); local V3 = Vector3.new; local floor, min, max = math.floor, math.min, math.max; local surfaceAt, siteById = World.surfaceAt, World.siteById
local function above(x, z, h) return V3(x, surfaceAt(x, z) + h, z) end
local function shuffle(a) for i = #a, 2, -1 do local j = math.random(1, i); a[i], a[j] = a[j], a[i] end return a end
local function copy(a) local o = {}; for i, v in ipairs(a) do o[i] = v end return o end
local function round(x) return floor(x + .5) end
local function clock(t) t = max(t, 0); return string.format("%d:%02d", floor(t / 60), floor(t % 60)) end
local PAY = { air = { 420, 130 }, cruise = { 260, 80 }, ballistic = { 700, 220 }, sam = { 320, 90 }, sam2 = { 520, 150 }, tel = { 600, 180 }, radar = { 380, 110 }, building = { 340, 100 }, msl = { 45, 18 }, carrier = { 2600, 850 }, warship = { 620, 190 } }
--- The home base, looking along the runway.
local function runway() local b, at = siteById("saqr"), 1080; local x, z = World.siteWorld(b, at, -260); local x1, z1 = World.siteWorld(b, at - 1000, -260); return { pos = V3(x, surfaceAt(x, z), z), dir = unit(V3(x1 - x, 0, z1 - z)), len = (at + 1830) * World.K, half = World.K > 1 and 46 or 29, rise = World.K > 1 and .8 or 0 } end; World.strip = runway()
local Base = {}; Base.__index = Base
local function class() local c = setmetatable({}, { __index = Base }); c.__index = c; return c end
function Base:start() AI.clear(); Ground.clear(); World.restore(); G.fx.restore(); if self.map.group then local g = self.map.group; Ground.battleGroup(g.x, g.z, 2.5, 1, 2, 0) end; self:begin(); self.air = self.at; if self.rwy then self.at = { rwy = runway() } end; if self.escort then local p = self.rwy and self.at.rwy.pos or self.at.pos; self:wingmen(2, p.X, p.Z, self.rwy and 700 or 1500); say("TWO FIGHTERS ARE COVERING YOU", "good") end end
--- After losing a jet: back in from where this mission starts in the air, a little higher.
function Base:back() local p = self.air.pos; return { pos = V3(p.X, max(p.Y, surfaceAt(p.X, p.Z) + 700), p.Z), dir = self.air.dir, speed = self.air.speed } end
function Base:pay(kind, n, text, who)
	local p = PAY[kind] or { 100, 30 }; n = n or 1; local c, x = round(p[1] * self.k * n), round(p[2] * self.k * n)
	if self.online then if who then who.credits = who.credits + c; who.xp = who.xp + x; who.score = who.score + x; if G.onPay then G.onPay(who, c, x, text) end end; return end
	self.credits = self.credits + c; self.xp = self.xp + x; G.score = G.score + x * 4; if text then say(text .. "  +" .. c, "good") end
end
local function kindOf(e) return e.kind == "air" and "air" or e.kind == "msl" and (e.type == "ballistic" and "ballistic" or "cruise") or "ground" end
function Base:reward(e, who) if e.kind == "air" then self:pay("air", e.ace and 2.5 or 1, "SPLASH " .. e.label, who) elseif e.kind == "msl" then self:pay(e.type, e.rv and .5 or 1, e.label .. " INTERCEPTED", who) else self:pay(e.type, (e.what == "command bunker" or e.what == "fuel farm") and 1.5 or 1, e.label .. (e.ship and " SUNK" or " DESTROYED"), who) end end
--- Anything destroyed ends up here. `src` is who did it.
function Base:killed(e, src)
	if self.online then -- on the server: every pilot has an entry with his own score
		local who = src and src.entry; if who and src.team ~= e.team then who.kills = who.kills + 1; local w = kindOf(e); who.tally[w] = (who.tally[w] or 0) + 1; self:reward(e, who) end; if G.onKill then G.onKill(e, src) end
	else if e.isPlayer then return end; if src and src.isPlayer then G.kills = G.kills + 1; if e.team ~= 0 then local w = kindOf(e); self.tally[w] = (self.tally[w] or 0) + 1 end; self:reward(e) end end
	if self.lost then self:lost(e, src) end
end
function Base:dodged(_, shot, who) self:pay("msl", shot and 1.5 or 1, nil, who and who.entry) end
function Base:struck(m) local s = m.aim.site; if m.team ~= 1 or not s or not Maps.ours(self.map, s) or (m.pos - m.aim.pos).Magnitude > 1500 then return end; self.city = max(0, self.city - (m.type == "ballistic" and (18 + 1.7 * self.tier) * (m.rv and .5 or 1) or self.hit or 22) * (self.soft or 1)); say(s.name .. " HIT", "bad") end
function Base:erecting() say("LAUNCHER IS RAISING ITS MISSILE", "warn") end
function Base:launched() say("LAUNCH DETECTED", "bad") end
function Base:finish(win) if self.over ~= nil then return end; self.over = win; self.overT = 3.2; if self.online then return end; say(win and "MISSION COMPLETE" or "MISSION FAILED", win and "good" or "bad"); if win then self.credits = self.credits + round(1100 * self.k); self.xp = self.xp + round(420 * self.k) end end
function Base:update(dt) if G.player and G.player.rwy then return end; self.t = self.t + dt; if self.over == nil then self:think(dt); if self.city <= 0 then self:finish(false) elseif self.limit and self.t > self.limit then self:finish(self.timeWins or false) end end end
function Base:bandits() local n = 0; for _, a in ipairs(G.aircraft) do if a.alive and not a.isPlayer and a.team ~= 0 and a.dying <= 0 then n = n + 1 end end return n end
function Base:jets(n, where, o) -- the Su-35 and the Typhoon are left out of the Roblox version: their models may not be used commercially
	o = o or {}; n = n > 0 and max(1, round(n * (self.n or 1))) or 0; for i = 0, n - 1 do
		local x, z, h = where(i); local p = above(x, z, h); local to = G.player and G.player.pos - p or Maps.dir(self.map, true); local ids = self.tier < 3 and { "su57" } or { "su57", "su57", "j20", "f35", "f22", "f15ex" }; if self.tier > 4 then ids[#ids + 1] = "j36" end
		local q = { skill = clamp(self.skill + rand(-.1, .08), .15, 1), basic = self.tier < 3, home = V3(x, 0, z), range = 5000 }; for k, v in pairs(o) do q[k] = v end; AI.spawn(o.id or pick(ids), o.team or 1, p, unit(V3(to.X, 0, to.Z)), q)
	end
end
function Base:wingmen(n, x, z, h) if self.online then return end; for i = 0, n - 1 do AI.spawn(pick({ "f15ex", "f35", "f22" }), 0, above(x - 250 - i * 220, z + (i % 2 == 1 and -1 or 1) * (260 + i * 120), h), self.at.dir or self.at.rwy.dir, { skill = .6, home = self.home or V3(x, 0, z), range = 6000 }) end end
--- A place on this map: metres towards the enemy, metres to the right, metres above the ground.
function Base:spot(along, across, h) local x, z = Maps.at(self.map, along, across); return above(x, z, h or 0) end
function Base:town() return Maps.site(self.map, pick(self.map.cities)) end
function Base:more(n) return max(1, round(n * (self.n or 1))) end
function Base:defence(x, z, sams, big, spread) for i = 0, sams + big - 1 do for k = 0, 29 do local a, r = rand(6.283), rand(.55, 1) * spread; local px, pz = x + math.cos(a) * r, z + math.sin(a) * r; local h = surfaceAt(px, pz); local bad = h < 5 or math.abs(surfaceAt(px + 25, pz) - h) > 6 or math.abs(surfaceAt(px, pz + 25) - h) > 6; if not bad or k == 29 then Ground.addUnit(i < big and "sam2" or "sam", 1, px, pz, rand(6)); break end end end end

local Intercept = class() -- cruise missiles hug the terrain towards the coast; stop them before they arrive
function Intercept:size(i) return 3 + round(self.tier * .7) + floor(i / 2) end
function Intercept:begin()
	self.at = { pos = self:spot(-400, rand(-900, 900), 800), dir = unit(Maps.dir(self.map) + V3(0, .08, 0)), speed = 245 }; self.waves = min(4, 2 + floor(self.tier / 3)) + (self.online and 1 or 0); self.wave = 0; self.next = self.online and 6 or 2; self.down = 0; self.total = 0; self.live = {}; self.hit = (14 + 2 * self.tier) / (self.online and self.n * 3.6 or 1); for i = 0, self.waves - 1 do self.total = self.total + self:more(self:size(i)) end
	if self.tier > 2 then self:wingmen(self.tier > 4 and 2 or 1, self.at.pos.X, self.at.pos.Z, 900) end; say("CRUISE MISSILES INBOUND, STAY LOW AND LOOK AHEAD", "warn")
end
function Intercept:think(dt)
	self.live = {}; for _, m in ipairs(G.missiles) do if m.alive and m.strategic and m.team == 1 then table.insert(self.live, m) end end; self.next = self.next - dt
	if self.next < 0 and self.wave < self.waves then
		local n, c0, far = self:more(self:size(self.wave)), rand(-6500, 6500), self.map.far; for i = 0, n - 1 do table.insert(self.live, Ground.cruise(self:spot(rand(.92, 1.14) * far, c0 + (i - n / 2) * 900 + rand(-300, 300), 90), Ground.aimAt(self:town(), .5), 215 + self.tier * 9 + rand(-8, 8))) end
		if self.tier > 1 or self.online then self:jets(min(4, (self.tier > 2 and 1 or 0) + max(1, floor(self.tier / 2))), function(i) local p = self:spot(rand(.9, 1.1) * far, c0 + i * 700); return p.X, p.Z, 1500 end, { home = self:spot(far * .35, c0 * .5), range = 7000 }) end; if self.wave > 0 then say("WAVE " .. self.wave + 1 .. " OF " .. self.waves, "warn") end; self.wave = self.wave + 1; self.next = 62 - self.tier * 3
	end
	if self.wave >= self.waves and #self.live == 0 and self.t > 10 then self:finish(true) elseif #self.live == 0 and self.wave < self.waves then self.next = min(self.next, 5) end
end
function Intercept:lost(e) if e.kind == "msl" and e.strategic then self.down = self.down + 1 end end
function Intercept:goals() local eta = 1e9; for _, m in ipairs(self.live) do eta = min(eta, (m.pos - m.aim.pos).Magnitude / max(m.speed or 230, 100)) end; return "STOP THE CRUISE MISSILES  " .. self.down .. "/" .. self.total, eta < 1e9 and "FIRST IMPACT IN " .. clock(eta) or "NEXT WAVE FORMING" end

local Barrage = class() -- ballistic missiles out of the mountains: big, fast, and the city is under them
function Barrage:plan(i) return min(4, 1 + floor((self.tier + i) / 3)) end -- how many come in wave i
function Barrage:begin()
	self.at = { pos = self:spot(1400, rand(-600, 600), 2600), dir = unit(Maps.dir(self.map) + V3(0, .10, 0)), speed = 270 }; local x, z = self.at.pos.X, self.at.pos.Z; self.home = V3(x, 0, z); self.waves = 3 + floor(self.tier / 3) + (self.online and 1 or 0); self.wave = 0; self.next = self.online and 7 or 4; self.queue = {}; self.live = {}; self.down = 0; self.total = 0; self.hit = (10 + 1.5 * self.tier) / (self.online and self.n * 1.5 or 1); self.soft = self.online and .35 / self.n or 1
	self.sites = self.map.pads; for i = 0, self.waves - 1 do self.total = self.total + self:more(self:plan(i)) + (self:cruises(i) > 0 and self:more(self:cruises(i)) or 0) end
	if self.tier > 2 then self:wingmen(self.tier > 4 and 2 or 1, x, z, 2400) end; say(self:orders(), "warn")
end
function Barrage:cruises() return 0 end
function Barrage:orders() return "BALLISTIC MISSILES ARE BEING FUELLED, CLIMB AND LOOK EAST" end
function Barrage:shoot()
	local p, t = pick(self.sites), self.tier; local city = self:town(); local hp = t < 3 and 60 or t < 5 and 90 or 120; local split = t > 2 and math.random() < .25 + .12 * (t - 3) and (t > 4 and 3 or 2) or nil; if split then hp = min(hp, 100) end
	local m = Ground.ballistic(V3(p.x, surfaceAt(p.x, p.z) + 24, p.z), Ground.aimAt(city, .45), { hp = hp, split = split, fast = .86 + .03 * t }); G.audio.launch(m.pos, { type = "ballistic" }); self.live[#self.live + 1] = m; say("BALLISTIC LAUNCH, TARGET " .. city.name, "bad")
end
function Barrage:think(dt)
	self.live = {}; for _, m in ipairs(G.missiles) do if m.alive and m.strategic and m.team == 1 then self.live[#self.live + 1] = m end end
	for i = #self.queue, 1, -1 do self.queue[i] = self.queue[i] - dt; if self.queue[i] < 0 then table.remove(self.queue, i); self:shoot() end end; self.next = self.next - dt
	if self.next < 0 and self.wave < self.waves then
		local i = self.wave; for k = 0, self:more(self:plan(i)) - 1 do self.queue[#self.queue + 1] = k * rand(4.5, 8.5) end; local n = self:cruises(i); n = n > 0 and self:more(n) or 0; if n > 0 then local c0 = rand(-6500, 6500); for k = 0, n - 1 do Ground.cruise(self:spot(rand(.82, 1) * self.map.far, c0 + (k - n / 2) * 900 + rand(-300, 300), 90), Ground.aimAt(self:town(), .5), 215 + self.tier * 9 + rand(-8, 8)) end end
		if (self.tier > 1 or self.online) and i % 2 == 1 then self:jets(min(3, max(1, floor(self.tier / 2))), function(q) local p = self:spot(rand(.7, .9) * self.map.far, rand(-6000, 6000) + q * 600); return p.X, p.Z, rand(2500, 4500) end, { home = self:spot(self.map.far * .45, 0), range = 9000 }); say("FIGHTERS ARE COVERING THE RAID", "warn") end
		self.wave = i + 1; if i > 0 then say("WAVE " .. self.wave .. " OF " .. self.waves, "warn") end; self.next = 74 - self.tier * 4; if G.audio.siren then G.audio.siren() end
	end
	if #self.live == 0 and #self.queue == 0 then if self.wave >= self.waves and self.t > 12 then self:finish(true) elseif self.wave < self.waves then self.next = min(self.next, 6) end end
end
function Barrage:split(_, n) self.total = self.total + n - 1 end
function Barrage:lost(e) if e.kind == "msl" and e.strategic then self.down = self.down + 1 end end
function Barrage:clock() local eta = 1e9; for _, m in ipairs(self.live) do eta = min(eta, m.eta or (m.pos - m.aim.pos).Magnitude / max(m.speed or 230, 100)) end; return eta < 1e9 and "FIRST IMPACT IN " .. clock(eta) or "NEXT LAUNCH ANY SECOND" end
function Barrage:goals() return "STOP THE BALLISTIC MISSILES  " .. self.down .. "/" .. self.total, self:clock() end

local Both = setmetatable({}, { __index = Barrage }); Both.__index = Both -- the same, with cruise missiles sneaking in underneath
function Both:plan(i) return max(1, Barrage.plan(self, i) - (self.tier > 2 and 1 or 0)) end
function Both:cruises(i) return 2 + floor((self.tier + i) / 3) end
function Both:orders() return "TWO RAIDS AT ONCE: CRUISE MISSILES LOW, BALLISTIC MISSILES HIGH" end
function Both:goals() local b, c = 0, 0; for _, m in ipairs(self.live) do if m.type == "ballistic" then b = b + 1 else c = c + 1 end end; return "STOP EVERYTHING  " .. self.down .. "/" .. self.total, (b + c > 0 and b .. " HIGH  " .. c .. " LOW  " or "") .. self:clock() end

local Strike = class() -- hit marked buildings inside a defended weapons plant
function Strike:begin()
	local s = siteById(self.solo and self.map.id == "alder" and pick(self.rwy and { "forge", "works" } or { "forge", "works", "depot" }) or self.map.plant); self.site = s; local all, want, list = {}, self:more((3 + self.tier) * (self.online and 1.5 or 1)), {}; for _, t in ipairs(World.targets) do if t.site == s.id then all[#all + 1] = t end end; shuffle(all)
	for _, k in ipairs({ "factory", "fuel farm", self.tier > 2 and "command bunker" or "warehouse" }) do for i, t in ipairs(all) do if t.kind == k then list[#list + 1] = table.remove(all, i); break end end end; while #list < want and #all > 0 do list[#list + 1] = table.remove(all) end
	self.targets = {}; for i, t in ipairs(list) do self.targets[i] = Ground.addStrike(t) end; self.home = V3(s.x, 0, s.z); self:defence(s.x, s.z, self:more(1 + round(self.tier * .7)), self.tier > 3 and 1 or 0, World.K > 1 and 5600 or 3600); if self.tier > 1 then Ground.addUnit("radar", 1, s.x + 1500, s.z - 1300, 0) end
	local d = unit(V3(self.map.home[1] - s.x, 0, self.map.home[2] - s.z)); d = unit(d + V3(-d.Z, 0, d.X) * rand(-.35, .35)); local away = self.online and 13000 or 17000; local px, pz = s.x + d.X * away, s.z + d.Z * away; self.at = { pos = V3(px, max(surfaceAt(px, pz) + 1500, s.h + 1400), pz), dir = -d, speed = 265 }; self:jets((self.tier > 1 or self.online) and 1 + floor(self.tier / 2) or 0, function(i) return s.x - 2000 + i * 600, s.z + (i % 2 == 1 and 1 or -1) * 2500, 2200 end, { home = self.home }); if self.tier > 2 then self:wingmen(1, px, pz, 1500) end; say("TARGET: " .. s.name, "warn")
end
local function dead(l) local n = 0; for _, t in ipairs(l) do if not t.alive then n = n + 1 end end return n end
function Strike:think() if dead(self.targets) == #self.targets then self:finish(true) end end
function Strike:goals() return "DESTROY MARKED BUILDINGS  " .. dead(self.targets) .. "/" .. #self.targets, self.site.name end

local Hunt = class() -- find launchers before their countdown ends; they move after every shot
function Hunt:begin()
	self.pads = shuffle(copy(self.map.pads)); local nt = min(self:more(2 + floor(self.tier / 2)), #self.pads - 2); local ns = self:more(2 + self.tier); self.tels = {}; self.moves = {}; local P = self.pads
	for i = 0, nt - 1 do local p = P[i + 1]; local u = Ground.addUnit("tel", 1, p.x - 30, p.z, rand(6)); u.cool = 80 + i * 32 - self.tier * 4; u.pad = i + 1; self.tels[i + 1] = u end; for i = 0, ns - 1 do local p = P[i % min(#P, nt + 2) + 1]; Ground.addUnit(i > 3 and i % 3 == 0 and "sam2" or "sam", 1, p.x + 70 * math.cos(i * 2.1), p.z + 80 * math.sin(i * 2.1 + 1), rand(6)) end
	local r = P[nt + 1]; self.radars = { Ground.addUnit("radar", 1, r.x, r.z - 60, 0) }; if self.tier > 3 and P[nt + 2] then local q = P[nt + 2]; self.radars[2] = Ground.addUnit("radar", 1, q.x, q.z - 60, 0) end
	local cx, cz = 0, 0; for _, u in ipairs(self.tels) do cx = cx + u.pos.X / nt; cz = cz + u.pos.Z / nt end; self.home = V3(cx, 0, cz); local d = unit(V3(self.map.home[1] - cx, 0, self.map.home[2] - cz)); local px, pz = cx + d.X * 13000, cz + d.Z * 13000; self.at = { pos = V3(px, max(surfaceAt(px, pz) + 900, 1500), pz), dir = -d, speed = 265 }; self.hit = 30
	self:jets((self.tier > 1 or self.online) and max(1, floor(self.tier / 2)) or 0, function() return cx + rand(-2000, 2000), cz + rand(-3000, 3000), 2000 end, { home = self.home }); say("KILL THE RADARS TO CUT SAM RANGE", "warn")
end
function Hunt:launched(u) say("LAUNCH DETECTED", "bad"); table.insert(self.moves, { u = u, t = 9 }) end
function Hunt:think(dt)
	for i = #self.moves, 1, -1 do local m = self.moves[i]; m.t = m.t - dt; if m.t <= 0 then table.remove(self.moves, i); if m.u.alive then local free = {}; for k = 1, #self.pads do local used = false; for _, t in ipairs(self.tels) do if t.alive and t.pad == k then used = true end end; if not used then free[#free + 1] = k end end; if #free > 0 then m.u.pad = pick(free); m.u:relocate(self.pads[m.u.pad].x - 30, self.pads[m.u.pad].z); say("LAUNCHER IS MOVING", "warn") end end end end
	if dead(self.tels) == #self.tels and dead(self.radars) == #self.radars then self:finish(true) end
end
function Hunt:goals() local nxt = 1e9; for _, t in ipairs(self.tels) do if t.alive then nxt = min(nxt, t.cool) end end; return "DESTROY LAUNCHERS " .. dead(self.tels) .. "/" .. #self.tels .. "  RADARS " .. dead(self.radars) .. "/" .. #self.radars, nxt < 1e9 and "NEXT LAUNCH IN " .. clock(nxt) or "LAUNCHERS ARE DOWN" end

local Sweep = class() -- clear the sky, then meet their ace
function Sweep:begin() self.home = self:spot(self.map.far * .6, 0); self.at = { pos = self:spot(0, 0, 2700), dir = Maps.dir(self.map), speed = 275 }; self.need = self:more(3 + self.tier * 2); self.down = 0; self.out = 0; self.next = 0; if self.tier > 1 then self:wingmen(self.tier > 3 and 2 or 1, self.at.pos.X, self.at.pos.Z, 2400) end end
function Sweep:think(dt)
	self.next = self.next - dt; if self.next < 0 and self:bandits() < min(self.online and 9 or 6, self:more(2 + floor(self.tier / 2))) and self.out < self.need then self.next = self.online and 3 or 6; local ace = self.out == self.need - 1; self.out = self.out + 1; local o = { home = self.home, range = 8000 }; if ace then o = { home = self.home, ace = true, name = pick({ 'ACE "VOLKOV"', 'ACE "REAPER"', 'ACE "KESTREL"' }), skill = clamp(self.skill + .25, 0, 1), id = self.tier > 5 and "ngf" or self.tier > 2 and "f22" or "su57", basic = false }; say("ENEMY ACE ENTERING THE AREA", "warn"); G.audio.rival() end; local one = self.n; self.n = 1; self:jets(1, function() local p = self:spot(self.map.far * rand(.88, 1.05), rand(-8000, 8000)); return p.X, p.Z, rand(1500, 3000) end, o); self.n = one end
	if self.down >= self.need then self:finish(true) end
end
function Sweep:lost(e) if e.kind == "air" and e.team ~= 0 then self.down = self.down + 1 end end
function Sweep:goals() return "SHOOT DOWN ENEMY FIGHTERS  " .. self.down .. "/" .. self.need, self:bandits() .. " IN THE AREA" end

local Arena = class() -- everyone against everyone, in waves that keep getting better
function Arena:begin() self.home = self:spot(self.map.far * .45, 0); self.at = { pos = self:spot(self.map.far * .18, 0, 2600), dir = Maps.dir(self.map), speed = 270 }; self.wave = 0; self.goal = 4; self.team = 10; self.next = 0 end
function Arena:think(dt)
	if self:bandits() > 0 then return end; self.next = self.next - dt; if self.next >= 0 then return end; if self.wave >= self.goal then return self:finish(true) end; self.wave = self.wave + 1; self.next = 3; local n = min(9, 3 + self.tier + self.wave - 1); local ids = { "su57", "f22", "f35", "su57" }; if self.tier > 4 then ids = { "su57", "f22", "f35", "f15ex", "j36", "ngf" } end
	for i = 0, n - 1 do local a = i / n * 6.283 + rand(.4); self.team = self.team + 1; self:jets(1, function() return self.home.X + math.cos(a) * 7500, self.home.Z + math.sin(a) * 7500, rand(1500, 3200) end, { team = self.team, id = pick(ids), skill = clamp(self.skill + (self.wave - 1) * .07 + rand(-.12, .1), .15, 1), home = self.home, range = 4500, basic = self.tier < 3 and self.wave < 3 }) end; say("WAVE " .. self.wave .. " OF " .. self.goal, "warn")
end
function Arena:goals() return "FREE FOR ALL  WAVE " .. self.wave .. "/" .. self.goal, self:bandits() .. " FIGHTERS LEFT" end

local Fleet = class() -- sink the carrier and everything that guards it
function Fleet:begin()
	local f, t = self.map.fleet, self.tier; local x, z, h = f[1], f[2], f[3]; self.ships = Ground.battleGroup(x, z, h, (t > 4 and 2 or t > 1 and 1 or 0) + (self.online and 1 or 0), min(4, ({ 1, 1, 2, 2, 3, 4 })[t] + (self.online and 2 or 0))); if self.online then for _, q in ipairs(self.ships) do q.hp = q.hp * (1 + .35 * self.n); q.maxHp = q.hp end end; self.flag = self.ships[1]; self.home = V3(x, 0, z); self.next = 14
	local d = unit(V3(self.map.home[1] - x, 0, self.map.home[2] - z)); local p = self.home + d * (self.online and 13000 or 16500); self.at = { pos = V3(p.X, max(surfaceAt(p.X, p.Z) + 700, 1100), p.Z), dir = -d, speed = 265 }; self:jets((t > 1 or self.online) and 1 + floor(t / 4) or 0, function(i) return x + d.X * 3000 + i * 500, z + d.Z * 3000 - i * 600, 1900 end, { home = self.home, range = 5500 }); if t > 2 then self:wingmen(t > 4 and 2 or 1, p.X, p.Z, 1100) end; say("FLY LOW, THE SHIPS SEE YOU LATE", "warn")
end
function Fleet:think(dt) if dead(self.ships) == #self.ships then return self:finish(true) end; if self.flag.alive then self.next = self.next - dt; if self.next < 0 then self.next = 48 - self.tier * 3; if self:bandits() < self:more(min(4, 1 + floor(self.tier / 2))) then local o = self.flag:world(0, 0, -200); self:jets(1, function() return o.X, o.Z, 300 end, { home = self.home, range = 6500, id = "su57" }); say("THE CARRIER IS LAUNCHING FIGHTERS", "warn") end end end end
function Fleet:lost(e) if e == self.flag then say("THE CARRIER IS GOING DOWN", "good") end end
function Fleet:goals() return "SINK THE CARRIER  " .. (self.flag.alive and math.ceil(self.flag.hp / self.flag.maxHp * 100) .. "%" or "DONE"), "WARSHIPS SUNK " .. dead(self.ships) - (self.flag.alive and 0 or 1) .. "/" .. #self.ships - 1 end

local Insanity = class() -- everything at the same time, until the clock runs out
function Insanity:begin()
	local m, t = self.map, self.tier; local f = m.fleet; self.limit = self.online and 330 or 300; self.timeWins = true; self.at = { pos = self:spot(600, rand(-500, 500), 1900), dir = unit(Maps.dir(m) + V3(0, .06, 0)), speed = 270 }; self.home = self:spot(m.far * .5, 0); self.hit = (9 + t) / (self.online and self.n * 1.6 or 1.5); self.soft = self.online and .2 / self.n or .36
	self.ships = f and Ground.battleGroup(f[1], f[2], f[3], 1 + floor(t / 3), 2 + floor(t / 3)) or {}; self.flag = self.ships[1]; self.sites = m.pads; self.queue = {}; self.live = {}; self.cruiseT = 9; self.bigT = 22; self.jetT = 5; self.aceT = 80; self.deckT = 40; self.down = 0; self.tels = {}
	if not m.group then local P = shuffle(copy(m.pads)); for i = 1, min(3 + floor(t / 2), #P) do local p = P[i]; self.tels[i] = Ground.addUnit(i % 3 == 0 and "radar" or i % 3 == 1 and "tel" or "sam", 1, p.x, p.z, rand(6)) end end
	if m.plant then local l = {}; for _, q in ipairs(World.targets) do if q.site == m.plant then l[#l + 1] = q end end; shuffle(l); for i = 1, min(5, #l) do Ground.addStrike(l[i]) end end
	if t > 2 then self:wingmen(2, self.at.pos.X, self.at.pos.Z, 1900) end; say("EVERYTHING IS COMING. HOLD ON UNTIL THE CLOCK RUNS OUT", "bad"); if G.audio.siren then G.audio.siren() end
end
Insanity.shoot = Barrage.shoot
function Insanity:think(dt)
	local m, t, far = self.map, self.tier, self.map.far; self.live = {}; for _, q in ipairs(G.missiles) do if q.alive and q.strategic and q.team == 1 then self.live[#self.live + 1] = q end end
	for i = #self.queue, 1, -1 do self.queue[i] = self.queue[i] - dt; if self.queue[i] < 0 then table.remove(self.queue, i); self:shoot() end end
	self.cruiseT = self.cruiseT - dt; if self.cruiseT < 0 then self.cruiseT = 44 - t * 2; local n, c0 = self:more(2 + floor(t / 2)), rand(-7000, 7000); for k = 0, n - 1 do Ground.cruise(self:spot(rand(.85, 1.1) * far, c0 + (k - n / 2) * 900, 90), Ground.aimAt(self:town(), .5), 215 + t * 9 + rand(-8, 8)) end; say("CRUISE MISSILES LOW", "warn") end
	self.bigT = self.bigT - dt; if self.bigT < 0 then self.bigT = 52 - t * 3; for k = 0, self:more(1 + floor(t / 3)) - 1 do self.queue[#self.queue + 1] = k * rand(3, 6) end; if G.audio.siren then G.audio.siren() end end
	self.jetT = self.jetT - dt; if self.jetT < 0 then self.jetT = 7; if self:bandits() < min(self.online and 9 or 5, self:more(2 + floor(t / 2))) then local one = self.n; self.n = 1; self:jets(2, function(i) local p = self:spot(far * rand(.7, 1), rand(-8000, 8000) + i * 500); return p.X, p.Z, rand(1500, 4000) end, { home = self:spot(far * .35, 0), range = 9000 }); self.n = one end end
	self.aceT = self.aceT - dt; if self.aceT < 0 then self.aceT = 95; local one = self.n; self.n = 1; self:jets(1, function() local p = self:spot(far * .9, rand(-4000, 4000)); return p.X, p.Z, 3000 end, { home = self:spot(far * .3, 0), range = 9000, ace = true, name = pick({ 'ACE "VOLKOV"', 'ACE "REAPER"', 'ACE "KESTREL"' }), skill = clamp(self.skill + .25, 0, 1), id = t > 4 and "ngf" or "f22", basic = false }); self.n = one; say("ENEMY ACE ENTERING THE AREA", "warn"); G.audio.rival() end
	if self.flag and self.flag.alive then self.deckT = self.deckT - dt; if self.deckT < 0 then self.deckT = 60; if self:bandits() < 9 then local o = self.flag:world(0, 0, -200); local one = self.n; self.n = 1; self:jets(1, function() return o.X, o.Z, 300 end, { home = self.home, range = 9000, id = "su57" }); self.n = one end end end
end
function Insanity:lost(e) if e == self.flag then say("THE CARRIER IS GOING DOWN", "good") end end
function Insanity:goals() local b, c, s = 0, 0, 0; for _, q in ipairs(self.live) do if q.type == "ballistic" then b = b + 1 else c = c + 1 end end; for _, q in ipairs(self.ships) do if q.alive then s = s + 1 end end; return "SURVIVE  " .. clock(self.limit - self.t), b .. " BALLISTIC  " .. c .. " CRUISE  " .. self:bandits() .. " JETS  " .. s .. " SHIPS" end

local Teams = class() -- online only: five against five
function Teams:begin() self.limit = 300; self.need = 30; self.points = { [0] = 0, [1] = 0 }; self.home = self:spot(self.map.far * .5, 0); self.at = { pos = self:spot(self.map.far * .5 - 6500, 0, 2400), dir = Maps.dir(self.map), speed = 275 }; say("FIRST TEAM TO " .. self.need .. " KILLS WINS", "warn") end
function Teams:spawnPoint(team, i) local s = team == 1 and 1 or -1; return { pos = self:spot(self.map.far * .5 + s * 6500, (i - 3) * 420, 2100 + (i % 3) * 260), dir = Maps.dir(self.map, team == 1), speed = 275 } end
function Teams:think() if self.points[0] >= self.need or self.points[1] >= self.need then self:stop() end end
function Teams:stop() self.winner = self.points[0] > self.points[1] and 0 or self.points[1] > self.points[0] and 1 or -1; self:finish(true) end
function Teams:update(dt) self.t = self.t + dt; if self.over == nil then self:think(dt); if self.t > self.limit then self:stop() end end end
function Teams:lost(e, src) if e.kind == "air" and e.entry and src and src.team ~= e.team and self.points[src.team] then self.points[src.team] = self.points[src.team] + 1 end end
function Teams:goals() return "TEAM BATTLE  TO " .. self.need, clock(self.limit - self.t) end

local Duel = class() -- online only: everyone for himself
function Duel:begin() self.limit = 300; self.need = 15; self.best = 0; self.home = self:spot(self.map.far * .5, 0); self.at = self:spawnPoint(0, 1); say("FIRST TO " .. self.need .. " KILLS WINS", "warn") end
function Duel:spawnPoint(_, i) local a = i * .6283 + self.t * .13; local d = V3(math.cos(a), 0, math.sin(a)); local p = self.home + d * 7000; return { pos = V3(p.X, surfaceAt(p.X, p.Z) + 2000 + (i % 4) * 300, p.Z), dir = -d, speed = 270 } end
function Duel:think() if self.best >= self.need then self:finish(true) end end
function Duel:update(dt) self.t = self.t + dt; if self.over == nil then self:think(dt); if self.t > self.limit then self:finish(true) end end end
function Duel:lost(e, src) local w = src and src.entry; if e.kind == "air" and w and src.team ~= e.team then w.frags = (w.frags or 0) + 1; self.best = max(self.best, w.frags) end end
function Duel:goals() return "FREE FOR ALL  TO " .. self.need, clock(self.limit - self.t) end

local Theater = class() -- sandbox only: the whole war at once, without an end
function Theater:begin()
	local f = self.map.fleet; self.at = { pos = self:spot(0, 0, 900), dir = Maps.dir(self.map), speed = 260 }; local x, z = self.at.pos.X, self.at.pos.Z; self.home = self:spot(self.map.far * .7, 0); self.next = 20; self.raid = 45; self.ships = f and Ground.battleGroup(f[1], f[2], f[3], 2, 2) or {}
	for i, p in ipairs(self.map.pads) do local k = i - 1; Ground.addUnit(k % 3 == 0 and "tel" or k % 3 == 1 and "radar" or "sam", 1, p.x, p.z, k); if k % 2 == 1 then Ground.addUnit(k % 4 == 1 and "sam2" or "sam", 1, p.x + 90, p.z + 70, k) end end; for _, t in ipairs(World.targets) do if self.map.plant == t.site or self.map.id == "alder" then Ground.addStrike(t) end end; self:wingmen(2, x, z, 900)
end
function Theater:think(dt)
	self.city = 100; self.next = self.next - dt; if self.next < 0 then self.next = 22; if self:bandits() < 3 + self.tier then self:jets(1, function() local p = self:spot(self.map.far * rand(.8, 1.1), rand(-12000, 12000)); return p.X, p.Z, rand(1500, 3500) end, { home = self.home, range = 12000 }) end end
	self.raid = self.raid - dt; if self.raid < 0 then self.raid = 80; local c0 = rand(-7000, 7000); for i = 0, 1 + self.tier do Ground.cruise(self:spot(self.map.far * rand(.9, 1.1), c0 + i * 800, 90), Ground.aimAt(self:town(), .5), 235) end; say("CRUISE MISSILE RAID", "warn") end
end
function Theater:goals() local s, n = 0, 0; for _, g in ipairs(G.ground) do if g.alive then if g.ship then s = s + 1 else n = n + 1 end end end; return "OPEN THEATER", self:bandits() .. " BANDITS  " .. s .. " SHIPS  " .. n .. " GROUND TARGETS" end

local Range = class() -- sandbox only: things to shoot at that never shoot back
function Range:begin() self.home = self:spot(6000, 0); self.at = { pos = self:spot(0, 0, 1500), dir = Maps.dir(self.map), speed = 250 }; self.next = 0; self.yard = 0; self.shot = 0 end
function Range:think(dt)
	self.city = 100; self.next = self.next - dt
	if self.next < 0 then self.next = 3; if self:bandits() < 4 then self:jets(1, function() return self.home.X + rand(-4000, 4000), self.home.Z + rand(-4000, 4000), rand(700, 1800) end, { skill = .15, reach = 0, home = self.home, range = 5000, id = pick({ "su57", "f22", "f15ex", "b1b", "a10" }) }) end end
	self.yard = self.yard - dt; if self.yard < 0 then self.yard = 25; local n = 0; for _, g in ipairs(G.ground) do if g.alive then n = n + 1 end end; for _ = n + 1, 5 do local x, z = self.home.X + rand(-2500, 2500), self.home.Z + rand(-2500, 2500); if surfaceAt(x, z) > 5 then Ground.addUnit("radar", 1, x, z, rand(6)) end end end
end
function Range:lost() self.shot = self.shot + 1 end
function Range:goals() return "TEST RANGE", self.shot .. " TARGETS DESTROYED" end

local M = { runway = runway }
--- where: "online", "solo" or both. fits: what a map needs for it ("fleet", "plant").
M.LIST = {
	{ id = "insanity", needs = nil, fits = "fleet", name = "INSANITY", cls = Insanity, text = "Everything at once: cruise missiles, ballistic missiles, warships, a carrier, launchers, fighters and their aces. Keep the city alive until the clock runs out." },
	{ id = "teams", needs = "air", where = "online", name = "TEAM BATTLE", cls = Teams, text = "Five against five. Every jet you shoot down is a point for your team. First team to 30 wins." },
	{ id = "duel", needs = "air", where = "online", name = "FREE FOR ALL", cls = Duel, text = "Ten pilots, no friends. First to 15 kills wins." },
	{ id = "intercept", needs = "air", name = "CRUISE MISSILES", cls = Intercept, text = "Low-flying cruise missiles come in waves between the hills. Shoot them down before they reach the city." },
	{ id = "ballistic", needs = "air", name = "BALLISTIC MISSILES", cls = Barrage, text = "They arc up and fall on the city at huge speed. Hit them early and stay clear of the blast. Later ones split into warheads." },
	{ id = "raid", needs = "air", name = "DOUBLE RAID", cls = Both, text = "Cruise missiles low and ballistic missiles high at the same time. Choose what you stop first." },
	{ id = "sweep", needs = "air", name = "AIR SUPERIORITY", cls = Sweep, text = "Clear the sky of enemy fighters. Their ace shows up last." },
	{ id = "strike", needs = "ground", fits = "plant", name = "FACTORY STRIKE", cls = Strike, text = "Break into a defended weapons plant and flatten the marked buildings." },
	{ id = "hunt", needs = "ground", fits = "plant", name = "LAUNCHER HUNT", cls = Hunt, text = "Missile launchers are counting down under a SAM umbrella. Kill the radars and find the launchers before they fire." },
	{ id = "fleet", needs = "ground", fits = "fleet", name = "CARRIER STRIKE", cls = Fleet, text = "Sink an enemy carrier and its warships. The carrier keeps launching fighters until it goes down." },
	{ id = "ffa", needs = "air", where = "solo", name = "LAST ONE FLYING", cls = Arena, text = "You against four waves of fighters that also fight each other. Each wave is better than the one before." },
	{ id = "range", where = "solo", name = "TEST RANGE", cls = Range, text = "Jets and radars that never shoot back. They keep coming, so try any jet, weapon or flare you like." },
	{ id = "open", where = "solo", fits = "fleet", name = "OPEN THEATER", cls = Theater, text = "The whole war at once: raids, fighters, SAM sites, every plant and an enemy fleet. No end, no failure." },
}
function M.byId(id) for _, d in ipairs(M.LIST) do if d.id == id then return d end end return M.LIST[1] end
--- The modes that can be played on a map. kind: "online" or "solo".
function M.on(map, kind) local l = {}; for _, d in ipairs(M.LIST) do if (not d.where or d.where == kind) and (not d.fits or map[d.fits]) then l[#l + 1] = d end end return l end
--- o: map (from Maps), alone (this jet cannot defend itself in the air, so two fighters come along), online (on the server, for ten pilots)
function M.start(id, tier, onRunway, o)
	if type(o) ~= "table" then o = { alone = o } end; local d = M.byId(id); local map = o.map or Maps.LIST[1]; if d.fits and not map[d.fits] then map = Maps.LIST[1] end
	local m = setmetatable({ def = d, tier = tier, map = map, k = 1 + .24 * (tier - 1), t = 0, over = nil, credits = 0, xp = 0, tally = {}, city = 100, salvo = 1 + floor((tier - 1) / 2), skill = clamp(.19 + tier * .1, .28, .9), rwy = onRunway and map.runway or false, escort = o.alone and id ~= "ffa", online = o.online, n = o.online and 1.5 + .14 * (o.humans or 1) or nil, solo = not o.online }, d.cls); if o.online then m.limit = 420 end; G.mission = m; m:start(); return m
end
return M
