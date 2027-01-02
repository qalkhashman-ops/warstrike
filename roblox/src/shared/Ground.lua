-- Launchers, radars, marked buildings, ships, cruise and ballistic missiles. Port of js/entities/launchers.js and navy.js.
local Core = require(script.Parent.Core)
local Data = require(script.Parent.Data)
local World = require(script.Parent.World)
local Sensors = require(script.Parent.Sensors)
local Weapons = require(script.Parent.Weapons)
local G, clamp, damp, rand, say, unit, smooth = Core.G, Core.clamp, Core.damp, Core.rand, Core.say, Core.unit, Core.smooth
local V3, UP = Vector3.new, Vector3.new(0, 1, 0); local min, max, sin, cos, atan2 = math.min, math.max, math.sin, math.cos, math.atan2
local surfaceAt = World.surfaceAt; local M = {}
local function mission(name, ...) local m = G.mission; if m and m[name] then return m[name](m, ...) end end
--- A random point inside a site, carried with the site it belongs to.
function M.aimAt(s, spread) local a, r = rand(6.283), math.sqrt(math.random()) * s.r * (spread or .4); return { pos = V3(s.x + cos(a) * r, s.h, s.z + sin(a) * r), site = s } end
local S = {}; S.__index = S -- cruise and ballistic missiles
local function strategic(type, owner, aim) return setmetatable({ kind = "msl", strategic = true, type = type, owner = owner, team = owner.team, aim = aim, alive = true, t = 0, vel = UP, dir = UP, w = {}, radius = 7 }, S) end
function S:damage(n, src)
	if not self.alive then return false end; self.hp = self.hp - n; if self.hp > 0 then if self.type == "ballistic" and not self.burnt then self.burnt = true; if src and src.isPlayer then say("HIT, BUT IT IS STILL COMING", "warn", src) end end; return true end
	self.alive = false; local big, you = self.type == "ballistic", src and src.isPlayer; local o = { vel = self.vel * (big and .25 or 1), mine = you, hit = true, doom = big and "sky" or nil }; if big then o.reach = self.rv and 800 or 1500; o.power = self.rv and 62 or 92 else o.reach = 420; o.power = 34 end -- close to a warhead you had better not be
	Weapons.blast(self.pos, big and (self.rv and 48 or 82) or 26, o); mission("killed", self, src); return true
end
function S:hit(size)
	self.alive = false; local big = self.type == "ballistic"; Weapons.blast(self.pos, size, { ground = true, doom = big and "ground" or nil, reach = big and (self.rv and 1700 or 3000) or 750, power = big and (self.rv and 75 or 115) or 46, flatten = (big and (self.rv and 190 or 340) or 70) * (World.K > 1 and 1.7 or 1), hit = true }); G.fx.column(self.pos, big and 26 or 14, 60)
	for _, e in ipairs(Core.enemiesOf(self.team)) do local k = (e.pos - self.pos).Magnitude; if k < size * 2 and e ~= self then e:damage(120 * (1 - k / (size * 2)), self.owner) end end; mission("struck", self)
end
function M.cruise(from, aim, speed, launched)
	local m = strategic("cruise", launched or { team = 1, label = "CRUISE MISSILE" }, aim); m.label = "CRUISE MSL"; m.hp = 40; m.maxHp = 40; m.pos = from + UP * 14; m.top = (speed or 240) * 1.35; m.speed = launched and 120 or speed; m.t = launched and 0 or 3; m.head = atan2(aim.pos.X - from.X, aim.pos.Z - from.Z); m.vel = V3(sin(m.head) * 120, 70, cos(m.head) * 120); m.dodge = 0; m.look = 0; table.insert(G.missiles, m); return m
end
--- Flies nap-of-the-earth: looks ahead, climbs early over ridges and picks the lowest of five headings.
function S:flyCruise(dt)
	local a, p = self.aim.pos, self.pos; local dx, dz = a.X - p.X, a.Z - p.Z; local d = math.sqrt(dx * dx + dz * dz); self.speed = min(self.top, 120 + self.t * 60); local sp, want = self.speed, atan2(dx, dz)
	if d > 700 then self.look = self.look - dt; if self.look <= 0 then self.look = .4; local best, go = 1e9, 0; for _, o in ipairs(self.t > 30 and { 0, -.35, .35, -.7, .7 } or { 0 }) do local top = 0; for k = 1, 4 do top = max(top, surfaceAt(p.X + sin(want + o) * k * 420, p.Z + cos(want + o) * k * 420)) end; local cost = top + math.abs(o) * 90 + math.abs(o - self.dodge) * 60; if cost < best then best = cost; go = o end end; self.dodge = go end; want = want + self.dodge end
	local da = want - self.head; da = atan2(sin(da), cos(da)); self.head = self.head + clamp(da, -.5 * dt, .5 * dt); local top = 0
	for k = 0, 5 do local x, z = p.X + sin(self.head) * k * 175, p.Z + cos(self.head) * k * 175; top = max(top, surfaceAt(x, z), d < 700 and 0 or World.roofAt(x, z, 14)) end
	local alt = d < 520 and a.Y + d * .12 or top + 42; local climb = clamp((alt - p.Y) * 1.6, -90, 150); self.vel = V3(sin(self.head) * sp, self.vel.Y + (climb - self.vel.Y) * damp(3, dt), cos(self.head) * sp); self.pos = p + self.vel * dt; self.dir = unit(self.vel)
	if d < 30 or self.pos.Y < surfaceAt(self.pos.X, self.pos.Z) + 1 or World.hitsBuilding(self.pos) then self:hit(52) elseif self.t > 420 then self.alive = false end
end
--- A big one: straight up out of the mountains, over the top and down on its target.
--- o: hp, fast (1 is normal), split (how many warheads it lets go on the way down), owner
function M.ballistic(from, aim, o)
	o = o or {}; local m = strategic("ballistic", o.owner or { team = 1, label = "BALLISTIC MISSILE" }, aim); m.label = "BALLISTIC MSL"; m.hp = o.hp or 60; m.maxHp = m.hp; m.radius = 22; m.split = o.split; m.pos = from; local a = aim.pos; a = V3(a.X, surfaceAt(a.X, a.Z) + 4, a.Z); aim.pos = a; local p = from
	m.c = { p, p + UP * 7600, V3(a.X * .9 + p.X * .1, World.K > 1 and 11000 or 8600, a.Z * .9 + p.Z * .1), a }; m.dur = (27 + (p - a).Magnitude / (World.K > 1 and 2100 or 1400)) / (o.fast or 1); m.eta = m.dur; m.entry = 0; table.insert(G.missiles, m); if G.fx.liftoff then G.fx.liftoff(from) end; return m
end
--- One warhead of a missile that has come apart. It falls faster than the missile did.
local function warhead(bus, aim, late)
	local m = strategic("ballistic", bus.owner, aim); m.rv = true; m.label = "WARHEAD"; m.hp = 40; m.maxHp = 40; m.radius = 15; m.pos = bus.pos; m.vel = bus.vel; m.dir = bus.dir; local a = aim.pos; a = V3(a.X, surfaceAt(a.X, a.Z) + 4, a.Z); aim.pos = a; local p = bus.pos; m.dur = max(8, bus.dur - bus.t) * late; m.eta = m.dur; m.entry = bus.entry
	m.c = { p, p + bus.vel * (m.dur / 3) + V3(rand(-500, 500), rand(-200, 300), rand(-500, 500)), V3(a.X * .9 + p.X * .1, max(p.Y * .72, 3000), a.Z * .9 + p.Z * .1), a }; table.insert(G.missiles, m); return m
end
function S:flyBallistic(dt)
	local k = self.t / self.dur; local u = self.rv and k or k < .25 and k * k * 2 or .125 + (k - .25) * (1 + (k - .25) * .2222); self.burning = not self.rv and k < .40; self.eta = self.dur - self.t; if u >= 1 then self.pos = self.aim.pos; return self:hit(self.rv and 68 or 110) end
	local c, i, old = self.c, 1 - u, self.pos; self.pos = c[1] * (i * i * i) + c[2] * (3 * i * i * u) + c[3] * (3 * i * u * u) + c[4] * (u * u * u); self.vel = (self.pos - old) / max(dt, 1e-4); if self.vel.Magnitude > .5 then self.dir = unit(self.vel) end
	self.entry = self.rv and min(1, self.entry + dt * .5) or smooth(.55, .72, k) -- how hot it glows on the way down
	if self.split and k > .54 then
		local n = self.split; self.split = nil; local s = self.aim.site; self.alive = false; G.fx.explode(self.pos, 16, { vel = self.vel }); say("IT SPLIT INTO " .. n .. " WARHEADS", "bad"); for q = 1, n do warhead(self, q == 1 and self.aim or M.aimAt(s, .7), q == 1 and 1 or rand(.94, 1.16)) end; mission("split", self, n)
	end
end
--- Online: the same missile on a player's device. It flies the same curve; only the server decides when it ends.
function M.mirror(o) local m = strategic(o.type, o.owner, o.aim); for k, v in pairs(o) do m[k] = v end; return m end
function S:update(dt) self.t = self.t + dt; if self.type == "cruise" then self:flyCruise(dt) else self:flyBallistic(dt) end end
-- ---------- vehicles and radars ----------
local HP = { sam = 130, sam2 = 190, tel = 170, cruise = 150, radar = 240 }; local NAME = { sam = "SAM SITE", sam2 = "LONG RANGE SAM", tel = "MISSILE LAUNCHER", cruise = "CRUISE BATTERY", radar = "EARLY WARNING RADAR" }
local U = {}; U.__index = U
function M.addUnit(type, team, x, z, face)
	local u = setmetatable({ kind = "ground", type = type, team = team, label = NAME[type], pos = V3(x, World.heightAt(x, z) + (type == "radar" and 24 or 6), z), radius = type == "radar" and 24 or 17, hp = HP[type], maxHp = HP[type], w = type, alive = true, lock = 0, raise = 0, face = face or 0, yaw = 0, tilt = 0, scan = 0, scanR = ({ radar = 55000, sam = 16000, sam2 = 30000 })[type] or 0,
		cool = type == "sam" and rand(3, 9) or type == "sam2" and rand(5, 12) or type == "tel" and rand(55, 100) or type == "cruise" and rand(20, 45) or 0 }, U); table.insert(G.ground, u); return u
end
function U:damage(n, src) if not self.alive then return false end; self.hp = self.hp - n; if self.hp > 0 then return true end; self.alive = false; local big = self.type == "tel"; Weapons.blast(self.pos, big and 52 or 34, { ground = true, mine = src and src.isPlayer, hit = true }); G.fx.column(self.pos, big and 13 or 9, 60); mission("killed", self, src); return true end
function U:relocate(x, z) self.pos = V3(x, World.heightAt(x, z) + 6, z); self.raise = 0 end
function U:update(dt)
	if not self.alive then return end; self.cool = self.cool - dt; if self.type == "radar" then self.yaw = self.yaw + dt * 1.1; return end; if self.scanR > 0 then return self:sam(dt) end
	local near = self.cool < 22; self.raise = self.raise + ((near and 1 or 0) - self.raise) * damp(near and .35 or .6, dt); if near and not self.told then self.told = true; mission("erecting", self) end
	if self.cool <= 0 then local city = {}; for _, s in ipairs(World.sites) do if s.type == "city" then city[#city + 1] = s end end; if G.mission and G.mission.town then city = { G.mission:town() } end; local aim = M.aimAt(Core.pick(city)); local m = self.type == "tel" and M.ballistic(self.pos + UP * 24, aim, { owner = self, hp = 60 }) or M.cruise(self.pos, aim, 240, self); self.cool = rand(70, 110); self.told = false; G.audio.launch(self.pos, { type = "ballistic" }); G.fx.dust(self.pos); mission("launched", self, m) end
end
local function aimedAt(t) local n = 0; for _, m in ipairs(G.missiles) do if m.target == t and m.w.sam then n = n + 1 end end return n end
function U:sam(dt) -- SAMs share one network: a working radar lets every launcher reach further, and hills hide you from all of them
	local net = false; for _, g in ipairs(G.ground) do if g.type == "radar" and g.team == self.team and g.alive then net = true end end; local far = self.type == "sam2"; local range = (far and 17000 or 9500) * (net and 1 or .6); self.scan = self.scan - dt
	if not (self.target and self.target.alive) or self.scan < 0 then self.scan = 1; local b = 1e9; self.target = nil; for _, a in ipairs(G.aircraft) do if a.alive and a.dying <= 0 and a.team ~= self.team then local d = (a.pos - self.pos).Magnitude; if d < range * min(1.1, Sensors.signature(a, self.pos) * 1.3) and d < b and World.lineOfSight(self.pos, a.pos, 0) then b = d; self.target = a end end end end
	local t = self.target; if not t then self.lock = max(0, self.lock - dt); return end; local d = t.pos - self.pos; local dy = atan2(-d.X, -d.Z) - self.face - self.yaw; self.yaw = self.yaw + atan2(sin(dy), cos(dy)) * damp(3, dt); self.tilt = clamp(atan2(d.Y, math.sqrt(d.X * d.X + d.Z * d.Z)), .15, 1.2)
	if t.jamT > 0 then self.lock = 0 end; self.lock = min(1, self.lock + dt / (far and 5 or 3.6) * min(1, .35 + Sensors.signature(t, self.pos) * .7)); if self.cool <= 0 and self.lock >= 1 and aimedAt(t) < (G.mission and G.mission.salvo or 1) and not (t.isPlayer and t.age < 6) then self.cool = rand(8, 14) * (far and 1.5 or 1); Weapons.sam(self, t) end
end
-- ---------- marked buildings ----------
local TOUGH = { factory = 460, powerplant = 400, warehouse = 260, depot = 210, bunker = 480, ["command bunker"] = 560, ["fuel farm"] = 280 }; local BLAST = { factory = 72, powerplant = 62, warehouse = 60, depot = 66, bunker = 58, ["command bunker"] = 60, ["fuel farm"] = 84 }
local K = {}; K.__index = K
function M.addStrike(t) local s = World.siteById(t.site); local hp = TOUGH[t.kind] or 300; local u = setmetatable({ kind = "ground", type = "building", hard = true, team = 1, t = t, what = t.kind, label = string.upper(t.kind), site = s, pos = V3(t.x, s.h + t.h * .5, t.z), radius = max(t.w, t.d) * (World.K > 1 and .2 or .42), hp = hp, maxHp = hp, alive = true, cool = 0, b = World.buildingById(t.b) }, K); table.insert(G.ground, u); return u end
function K:update() end
function K:damage(n, src) if not self.alive then return false end; self.hp = self.hp - n; if self.hp > 0 then return true end; self.alive = false; local z = BLAST[self.what] or 55; Weapons.blast(self.pos, z, { ground = true, mine = src and src.isPlayer, hit = true }); G.fx.column(self.pos, z * .32, 120); if self.b then self.b.dead = true; G.fx.wreck(self.b) end; mission("killed", self, src); return true end
-- ---------- ships ----------
local UPSIZE = 1.2; local CLASS = { cvk = { label = "AIRCRAFT CARRIER", type = "carrier", hp = 2100, sam = "sam", reach = 7600, every = 11, half = 36, deck = 21, z0 = -152, z1 = 150 }, ddg = { label = "DESTROYER", type = "warship", hp = 640, sam = "sam2", reach = 16000, every = 12, half = 9.8, deck = 14, z0 = -77, z1 = 78 }, ffg = { label = "FRIGATE", type = "warship", hp = 390, sam = "sam", reach = 9500, every = 9, half = 6.9, deck = 10, z0 = -56, z1 = 56 } }
local NAMES = { cvk = { "CARRIER TYRANT", "CARRIER VORAX" }, ddg = { "DESTROYER HALVARD", "DESTROYER KRESS", "DESTROYER MORN" }, ffg = { "FRIGATE SKARN", "FRIGATE ODIL", "FRIGATE BRANT", "FRIGATE ULFAR" } }
local H = {}; H.__index = H
local function addShip(kind, x, z, head, name, side) local c = CLASS[kind]; local s = setmetatable({ kind = "ground", ship = true, hull = kind, c = c, type = c.type, hard = true, team = side or 1, label = name, w = c.sam, up = true, alive = true, hp = c.hp, maxHp = c.hp, radius = (c.z1 - c.z0) * .5 * UPSIZE * .62, at = CFrame.new(x, 0, z) * CFrame.fromAxisAngle(UP, head), cool = rand(3, 9), lock = 0, scan = 0, down = 0, t = 0, gunT = 0, gunOn = false, acc = 0 }, H); s.pos = s:world(0, c.deck + 3, 4); table.insert(G.ground, s); return s end
function H:world(x, y, z) return self.at:PointToWorldSpace(V3(x, y, z) * UPSIZE) end
function H:solid(p, m) local q, c = self.at:PointToObjectSpace(p) / UPSIZE, self.c; m = m or 0; if math.abs(q.X) > c.half + m or q.Z < c.z0 - m or q.Z > c.z1 + m then return false end; local tall = c.type == "carrier" and q.X > 18 and q.Z > -16 and q.Z < 63 and 32 or c.type ~= "carrier" and q.Z > -37 and q.Z < 48 and 12 or 0; return q.Y < c.deck + tall + m end
function H:gap(p) local q, c = self.at:PointToObjectSpace(p) / UPSIZE, self.c; local x, y, z = max(math.abs(q.X) - c.half, 0), max(q.Y - c.deck, 0), max(c.z0 - q.Z, q.Z - c.z1, 0); return math.sqrt(x * x + y * y + z * z) * UPSIZE end
function H:touch(a, b) local n = min(12, math.ceil((a - b).Magnitude / 6)); for i = 1, n do if self:solid(a + (b - a) * (i / n), 2.5) then return true end end return false end
function H:spot() local c = self.c; return self:world(rand(-.4, .4) * c.half, c.deck * rand(.55, 1.05), rand(c.z0 * .62, c.z1 * .62)) end
function H:damage(n, src) if not self.alive then return false end; self.hp = self.hp - n; if n > 60 then G.fx.column(self:spot(), 6, 60) end; if self.hp > 0 then if src and src.isPlayer and n > 60 then say(self.label .. " HIT  " .. max(1, math.floor(self.hp / self.maxHp * 100 + .5)) .. "%", "good", src) end; return true end; self.alive = false; local big = self.type == "carrier"; Weapons.blast(self.pos, big and 84 or 54, { mine = src and src.isPlayer, hit = true }); G.fx.column(self.pos, big and 20 or 13, 60); mission("killed", self, src); return true end
function H:update(dt)
	if not self.alive then self.t = self.t + dt; self.down = clamp((self.t - 2.5) / (self.type == "carrier" and 62 or 40), 0, 1); return end; self.cool = self.cool - dt; self.scan = self.scan - dt; local c = self.c
	if not (self.target and self.target.alive) or self.scan < 0 then self.scan = 1; local b = 1e9; self.target = nil; for _, a in ipairs(G.aircraft) do if a.alive and a.dying <= 0 and a.team ~= self.team and not a.rwy then local d, low = (a.pos - self.pos).Magnitude, .42 + .58 * smooth(35, 260, a.pos.Y); if d < c.reach * low * min(1.1, Sensors.signature(a, self.pos) * 1.3) and d < b then b = d; self.target = a end end end end -- the sea hides whatever flies close to it
	local t = self.target; if t then if t.jamT > 0 then self.lock = 0 end; self.lock = min(1, self.lock + dt / (c.sam == "sam2" and 5 or 3.6) * min(1, .35 + Sensors.signature(t, self.pos) * .7)); if self.cool <= 0 and self.lock >= 1 and aimedAt(t) < (G.mission and G.mission.salvo or 1) and not (t.isPlayer and t.age < 6) then self.cool = c.every * rand(.8, 1.4); Weapons.sam(self, t) end else self.lock = max(0, self.lock - dt) end; self:guns(dt)
end
--- Close-in cannons: a stream of shells at a missile in its last second, or at a jet that comes too near.
function H:guns(dt)
	local tier, aim, near = G.mission and G.mission.tier or 3, nil, 1900
	for _, m in ipairs(G.missiles) do if m.alive and not m.strategic and m.target == self then local d = (m.pos - self.pos).Magnitude; if d < near then near = d; aim = m end; if d < 1100 and not m.tried then m.tried = true; local easy = m.w.type == "cruise" and .16 or (m.w.type == "bomb" or m.w.type == "glide") and .05 or .10; if math.random() < easy + tier * .012 then m.doom = rand(.15, .5) end end; if m.doom then m.doom = m.doom - dt; if m.doom < 0 then m:damage(99, self); if m.owner.isPlayer then say("SHIP SHOT DOWN YOUR MISSILE", "warn", m.owner) end end end end end
	if not aim then local b = 2100; for _, a in ipairs(G.aircraft) do if (a.isPlayer or a.entry) and a.alive and a.team ~= self.team and a.dying <= 0 and a.shield <= 0 then local d = (a.pos - self.pos).Magnitude; if d < b then b = d; aim = a end end end end; if not aim then self.gunOn = false; return end
	self.gunT = self.gunT - dt; if self.gunT < 0 then self.gunOn = not self.gunOn; self.gunT = self.gunOn and rand(.7, 1.4) or rand(1, 2.2) * (aim.fwd and 1.5 - tier * .1 or .5) end; if not self.gunOn then return end
	local p = self:world(0, self.c.deck + 6, self.c.z0 * .4); local d = unit(aim.pos + aim.vel * ((aim.pos - p).Magnitude / 1500) - p); local wide = aim.fwd and .030 - tier * .0025 or .010; self.acc = self.acc + dt * 42; while self.acc >= 1 do self.acc = self.acc - 1; Weapons.bullet(p, unit(d + V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)) * wide) * 1500, 3.2, self, 1.1) end
end
M.addShip = addShip
--- An enemy battle group round a point: carrier first, then its escorts.
function M.battleGroup(x, z, head, ddg, ffg, side)
	local l = {}; local function put(k, dx, dz, i) local c, s = cos(head), sin(head); l[#l + 1] = addShip(k, x + dx * c + dz * s, z - dx * s + dz * c, head + (k == "cvk" and 0 or rand(-.12, .12)), side == 0 and (k == "cvk" and "OUR CARRIER" or k == "ddg" and "OUR DESTROYER" or "OUR FRIGATE") or NAMES[k][i % #NAMES[k] + 1], side) end
	put("cvk", 0, 0, 0); local at = { { 950, -900 }, { -1050, -300 }, { 820, 850 }, { -780, 1150 }, { 60, -1750 }, { 1500, 150 } }; local k = 0; for i = 0, ddg - 1 do k = k + 1; put("ddg", at[k][1], at[k][2], i) end; for i = 0, ffg - 1 do k = k % #at + 1; put("ffg", at[k][1], at[k][2], i) end; return l
end
function M.update(dt) local g = G.ground; for i = #g, 1, -1 do local u = g[i]; u:update(dt); if not u.alive and (not u.ship or u.down >= 1) then table.remove(g, i) end end end
function M.clear() G.ground = {} end
return M
