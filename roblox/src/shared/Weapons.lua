-- Missiles, bombs, guns, flares. Port of js/entities/weapons.js.
local Core = require(script.Parent.Core)
local Data = require(script.Parent.Data)
local World = require(script.Parent.World); local AGILE = Data.SCALE and 1 + ((Data.SCALE.turn or 1) - 1) * .7 or 1 -- missiles keep up with the quicker jets
local Sensors = require(script.Parent.Sensors)
local G, clamp, damp, smooth, rand, say, unit, enemiesOf, angle = Core.G, Core.clamp, Core.damp, Core.smooth, Core.rand, Core.say, Core.unit, Core.enemiesOf, Core.angle
local V3, UP = Vector3.new, Vector3.new(0, 1, 0); local min, max, sqrt, exp, abs = math.min, math.max, math.sqrt, math.exp, math.abs
local WEAPONS, surfaceAt = Data.WEAPONS, World.surfaceAt
local W = { bullets = {}, beams = {}, flares = {} }
local COVER = .88 -- the share of missiles that miss a jet right down on the ground
--- Closest distance from point p to segment a-b.
local function segDist(a, b, p) local d = b - a; local l = d:Dot(d); local t = l > 0 and clamp((p - a):Dot(d) / l, 0, 1) or 0; return (a + d * t - p).Magnitude end
W.segDist = segDist
local function mission(name, ...) local m = G.mission; if m and m[name] then return m[name](m, ...) end end
--- Can this seeker be fooled right now, and how badly? Timing, angle, heat and pull all count.
function W.flareOdds(p, m)
	local r = m.pos - p.pos; local d = max(r.Magnitude, 1); r = r / d; local close = max(-(m.vel - p.vel):Dot(r), 60); local tti, cs = d / close, abs(p.fwd:Dot(r))
	local you, turn, across = p.isPlayer, clamp((abs(p.g) - 1.5) / 4.5, 0, 1), max(1 - cs * cs, 0) ^ .8 -- your flares burn hotter than theirs and forgive more
	local time = you and smooth(8.5, 4.5, tti) * smooth(.15, .5, tti) or smooth(6, 3.2, tti) * smooth(.3, .8, tti); local side = you and .5 + .5 * across or .10 + .90 * across
	local heat = you and clamp(1.35 - p.heat * .72, .42, 1.15) or clamp(1.28 - p.heat * 1.02, .16, 1.15); local pull = you and .74 + .26 * turn or .5 + .5 * turn
	return { odds = clamp((you and 2.0 or 1.55) * time * side * heat * pull * (p.spec.irShield and 1.15 or 1) * (m.w.ccm or 1) ^ .8, 0, .97), time = time, side = side, heat = heat, pull = pull, tti = tti }
end
--- How well the ground hides a jet from a missile, 0 to 1. Nothing above 650 metres, nearly everything below 45.
function W.cover(p) return smooth(650, 45, p.pos.Y - surfaceAt(p.pos.X, p.pos.Z)) end
local function power(w, e) if not w.arm then return 1 end; if e.type == "sam" or e.type == "sam2" or e.type == "radar" then return 1.8 end; return e.ship and 1.25 or .45 end
local function hurt(e, n, owner) if owner and e.kind == "ground" and e.hard and n < 60 then n = n * .12 end; if e:damage(n, owner) and owner and owner.isPlayer then G.hitMark = .25 end end
--- A missile against a jet. One hit usually ends it, two always do.
local function strike(e, m)
	if e.remote then return e:struckBy(m) end -- online: the pilot's own device decides what the hit does to his jet
	local o, tier, you = m.owner, G.mission and G.mission.tier or 3, e.isPlayer; local dir = unit(m.vel); local v = m.prev + dir * (e.pos - m.prev):Dot(dir) - e.pos; local miss, side = v.Magnitude, v:Dot(e.right) + rand(-3, 3) < 0 and -1 or 1
	if e.shield > 0 then return end; if you and G.god then e:hurtBy(m.w.dmg * .3, o); return end; if o and o.isPlayer then G.hitMark = .3 end; if o then e.hitBy = o end; if e.dying > 0 then e.hp = 0; e:destroy(); return end
	e.struck = e.struck + 1; local first = you and .22 + .05 * tier or (m.w.heavy or m.w.dmg > 110) and 1 or (e.ace and .45 or .68) + (miss < 5 and .2 or 0)
	if e.struck < 2 and math.random() > first then e.hp = min(e.hp, e.maxHp * .5 * .7); e:hurtBy(m.w.dmg, o); return end
	local r = math.random(); e.hp = min(e.hp, 1)
	if (miss < 5 and r < .6) or (miss >= 5 and r < .25) then e.hp = 0; e:credit(); if o and o.isPlayer then say("DIRECT HIT", "good", o) end; if you then e:hurtBy(1, o) end; e:destroy()
	elseif r < .8 then if e:loseWing(side, o) and o and o.isPlayer then say("WING OFF, HE IS GOING DOWN", "good", o) end else e:fall(o) end
end
W.strike = strike
-- ---------- blasts ----------
W.waves = {}; local SPEED = 480 -- metres a second: how fast a pressure wave spreads
--- Every explosion goes through here: the fireball, and a pressure wave that travels outwards and throws about whatever it reaches.
--- o: reach (metres), power (metres a second at the centre), flatten (buildings fall inside this radius), ground, vel, mine, hit, big
function W.blast(pos, size, o)
	o = o or {}; if G.onBlast then G.onBlast(pos, size, o) end; G.fx.explode(pos, size, o); if size < 12 then return end; local reach, power = o.reach or size * 11, o.power or size * 1.05; local w = { pos = pos, r = 0, reach = reach, power = power, done = {}, mine = o.mine, size = size }
	if o.flatten then local l = {}; for _, b in ipairs(World.buildings) do if not b.dead then local d = sqrt((b.x - pos.X) ^ 2 + (b.z - pos.Z) ^ 2); if d < o.flatten and math.random() > (d / o.flatten) ^ 3 * .8 then l[#l + 1] = { b = b, d = d } end end end; table.sort(l, function(x, y) return x.d < y.d end); w.fall = l; w.next = 1 end
	table.insert(W.waves, w); if G.fx.shock then G.fx.shock(pos, reach, SPEED, power, o.ground) end
end
G.blast = W.blast
local function shove(a, w, d) -- d: how far the jet is from the centre
	local k = (1 - d / w.reach) ^ 1.5; local push = w.power * k; if push < .6 or a.rwy or a.shield > 0 or a.remote then return end
	local dir = d > 1 and (a.pos - w.pos) / d or UP; a.vel = a.vel + dir * push; local L = a.rot:VectorToObjectSpace(dir); local spin = min(push * .045, 2.6); a.omega = a.omega + V3(L.Y * spin * .5, -L.X * spin * .4, (L.X + rand(-.35, .35)) * spin * 1.3) -- it pushes, and it rolls you away from the blast
	if a.isPlayer then G.shake = max(G.shake, min(2.8, push / 17)); if G.audio.shock then G.audio.shock(clamp(push / 45, .12, 1)) end; if push > 34 then a:damage((push - 34) * 1.1, nil); say("SHOCKWAVE", "bad") end elseif push > 55 and a.dying <= 0 then a:damage((push - 55) * 1.2, nil) end
end
local function waves(dt)
	for i = #W.waves, 1, -1 do
		local w = W.waves[i]; w.r = w.r + SPEED * dt; for _, a in ipairs(G.aircraft) do if a.alive and not w.done[a] then local d = (a.pos - w.pos).Magnitude; if d < w.r then w.done[a] = true; if d < w.reach then shove(a, w, d) end end end end
		for _, f in ipairs(W.flares) do if not w.done[f] then local v = f.pos - w.pos; local d = v.Magnitude; if d < w.r then w.done[f] = true; if d < w.reach and d > 1 then f.vel = f.vel + v / d * (w.power * (1 - d / w.reach)) end end end end
		if w.fall then local n = 0; while w.next <= #w.fall and w.fall[w.next].d < w.r and n < 5 do local b = w.fall[w.next].b; w.next = w.next + 1; n = n + 1; if not b.dead and w.next < 72 then b.dead = true; G.fx.wreck(b) end end end
		if w.r > w.reach and not (w.fall and w.next <= #w.fall and w.next < 72) then table.remove(W.waves, i) end
	end
end
-- ---------- missiles ----------
local Mi = {}; Mi.__index = Mi
local function newMissile(w, owner, target, pos, vel)
	local sp = max(vel.Magnitude, 60)
	return setmetatable({ kind = "msl", w = w, owner = owner, team = owner.team, target = target, alive = true, t = 0, radius = 3, label = w.name, lostT = 0, hp = 6, notch = 0, los = 0, low = nil, pos = pos, prev = pos, vel = vel, dir = unit(vel), sp = sp, vmax = max(w.speed, sp + 260), last = target and target.pos or pos,
		drop = (w.type == "missile" or w.type == "cruise") and (owner.kind == "air" and (w.cls == "ir" and .10 or .30) or 0) or w.type == "rocket" and 0 or .4, burn = w.burn or w.life, powered = w.type ~= "bomb" and w.type ~= "glide", lit = false }, Mi)
end
function Mi:update(dt)
	local w = self.w; self.t = self.t + dt; if self.t > w.life then self.alive = false; return end; local free = self.t < self.drop
	if free then self.vel = self.vel - UP * (13 * dt) -- falls clear before the motor lights
	else
		if self.powered and not self.lit then self.lit = true; G.audio.launch(self.pos, w, self.owner.isPlayer) end
		if w.type == "bomb" then local v = self.vel - UP * (9.8 * dt); local s = v.Magnitude; if s > w.speed then v = v * ((s + (w.speed - s) * dt) / s) end; self.vel = v
		elseif w.type == "glide" then local v = self.vel - UP * (1.6 * dt); local s = v.Magnitude; self.vel = v * ((s + (w.speed - s) * dt * .5) / s)
		elseif w.type == "missile" then -- motor, then a coast that slowly runs out of energy
			self.burning = self.t - self.drop < self.burn; local rho = exp(-max(self.pos.Y, 0) * World.REAL / 9300)
			if self.burning then self.sp = min(self.sp + w.accel * dt, self.vmax) else self.sp = self.sp - (self.sp / 1600) ^ 2 * 100 * rho * dt end
			self.vel = unit(self.vel) * self.sp; if not self.burning and self.sp < 380 and w.kind == "air" then self.alive = false; return end
		else self.sp = self.sp + (w.speed - self.sp) * dt * 1.8; self.vel = unit(self.vel) * self.sp; self.burning = true end
		self:guide(dt); if not self.alive then return end
	end
	self.prev = self.pos; self.pos = self.pos + self.vel * dt; self.dir = Core.toward(self.dir, unit(self.vel), free and .06 or .35)
	if self.t > .3 then -- proximity fuse along the whole step, so fast missiles cannot tunnel through a target
		for _, e in ipairs(enemiesOf(self.team, w.kind)) do if (e.slip or 0) <= 0 and e ~= self.past then
			local hit; if e.ship then hit = e:touch(self.prev, self.pos) else hit = segDist(self.prev, self.pos, e.pos) < e.radius + (w.kind == "air" and 9 or 0) end; if hit then return self:detonate(e) end
		end end
		local t = self.target; if t and t.kind == "msl" and not t.strategic and t.alive and t ~= self.past and segDist(self.prev, self.pos, t.pos) < (w.auto and 34 or 26) then return self:detonate(t) end
	end
	local g = surfaceAt(self.pos.X, self.pos.Z); if self.pos.Y < g + 1 then self.pos = V3(self.pos.X, g + 2, self.pos.Z); return self:detonate(nil, true) end
	if (self.pos.Y < 1500 or w.kind == "ground") and World.hitsBuilding(self.pos) then return self:detonate(nil) end
end
function Mi:guide(dt)
	local w, t = self.w, self.target
	if (self.slip or 0) > 0 then self.slip = self.slip - dt; if self.slip <= 0 then return self:lose("MISSILE OVERSHOT", "TARGET STALLED, MISSILE OVERSHOT") end end
	if w.g == 0 then return end; local tg; if self.decoy then tg = self.decoy.t > 0 and self.decoy.pos or nil elseif t and t.alive then tg = t.pos end
	if t and not t.alive and t.kind == "ground" then tg = self.last end; if not tg then return end
	if t and t.ship and t.alive and not self.decoy then self.mark = self.mark or t:spot(); tg = self.mark end; self.last = tg; local d, cs = max((self.pos - tg).Magnitude, .1), max(self.vel.Magnitude, 100); local jet = t and t.fwd and not self.decoy
	if w.kind == "air" and jet then
		if self:jam(t, d) then return end
		if t.hyp > .05 then if (self.pos - t.pos):Dot(self.vel - t.vel) > 0 then self.behind = (self.behind or 0) + dt; if self.behind > 1.1 then return self:lose("YOU OUTRAN THE MISSILE", "HE OUTRAN YOUR MISSILE") end else self.behind = 0 end end
		if w.cls == "radar" then -- radar missiles can be notched, shaken off behind terrain, or lured with chaff
			local across = smooth(.30, .10, abs((self.pos - t.pos):Dot(t.vel) / (d * max(t.speed, 1)))); local low = (self.pos.Y > t.pos.Y + 60 or t.pos.Y - surfaceAt(t.pos.X, t.pos.Z) < 700) and 1.25 or .55
			self.notch = max(0, self.notch + (across > .4 and across * low * w.ccm or -.5) * dt); if self.notch > 2.6 and d > 900 and math.random() < dt * .9 then return self:lose("MISSILE NOTCHED", "TARGET NOTCHED YOUR MISSILE") end
		end
		self.los = self.los - dt; if self.los < 0 then self.los = .4; if d > 600 and not World.lineOfSight(self.pos, t.pos) then self.blind = (self.blind or 0) + .4; if self.blind > 1.1 then return self:lose("MISSILE LOST YOU BEHIND TERRAIN", "MISSILE LOST SIGHT OF TARGET") end else self.blind = 0 end end
		local c = t.rwy and 0 or W.cover(t); self.low = self.low == nil and c or self.low + (c - self.low) * damp(1.6, dt) -- the last second and a half decides: does it still see the jet, or a tree beside it?
		if not self.sure and d / cs < 1.5 then self.sure = true; if math.random() < self.low * COVER then self.past = t; self.miss = unit(V3(rand(-1, 1), rand(-.5, .2), rand(-1, 1))) * rand(38, 70); if t.isPlayer then say("GROUND HID YOU FROM THE MISSILE", "good", t); mission("dodged", self, nil, t) elseif self.owner.isPlayer then say("TARGET TOO LOW, MISSILE LOST IT", "warn", self.owner) end end end
	end
	local tv = self.decoy and self.decoy.vel or t and t.vel; local aim = tg + (self.miss or V3()); if tv then aim = aim + tv * clamp(d / cs, 0, w.kind == "air" and 9 or 5) end; local y = 0
	if w.loft and d > 3500 then y = y + min(d * w.loft, 9000) end; if w.cls == "radar" and d > 5000 then y = y + min(d * .10, 1500) end -- long shots climb for reach
	if (w.type == "bomb" or w.type == "glide") and d > 500 then y = y + d * (w.type == "glide" and .1 or .14) end; if w.type == "missile" and t and t.kind == "ground" and d > 1200 then y = y + 120 end; aim = aim + UP * y
	if w.skim and d > 900 then local top = 0; for k = 0, 4 do local f = k * 260 / cs; local x, z = self.pos.X + self.vel.X * f, self.pos.Z + self.vel.Z * f; top = max(top, surfaceAt(x, z), World.roofAt(x, z, 16)) end; aim = V3(aim.X, self.pos.Y + clamp((top + w.skim - self.pos.Y) * 3, -d * .5, d * .8), aim.Z) end
	aim = unit(aim - self.pos); local ang = angle(self.vel, aim); if w.kind == "air" and ang > (w.cls == "ir" and 1.5 or 1.15) and self.t > 2.6 then self.lostT = self.lostT + dt; if self.lostT > .35 then self.target = nil; self.decoy = nil end; return end
	-- fins need speed; while the motor burns, its exhaust steers as well
	local full = w.type == "missile" and w.speed * .85 or cs; local vane = w.type == "missile" and self.t - self.drop < self.burn and (w.cls == "ir" and .62 or .42) or .12
	local k = w.g * 9.81 * Data.PACE.missile * 1.3 * AGILE * clamp((cs / full) ^ 2, vane, 1) / cs * dt * clamp((self.t - self.drop) * 2.2, .15, 1); if ang > 1e-4 then self.vel = Core.toward(unit(self.vel), aim, min(1, k / ang)) * self.vel.Magnitude end
	if w.type == "missile" and not self.decoy then self.sp = self.sp - min(ang, k) * self.sp * .16 end -- hard turning costs the missile speed too
	if w.cls == "ir" and jet and t.spec.dircm and not self.jammed and d < 1300 then self.jammed = true; if math.random() < t.spec.dircm then self:lose(nil, "MISSILE JAMMED BY LASER") end end
end
--- What the newest jets do to a radar missile on its way in: fill its seeker with noise. Once per missile.
function Mi:jam(t, d) local j = t.spec.jam; if not j or self.jammed or d > 7500 or self.w.cls ~= "radar" then return false end; if ((self.pos - t.pos) / d):Dot(t.fwd) < j.cone then return false end; self.jammed = true; if math.random() > j.p then return false end; self:lose("MISSILE JAMMED", "MISSILE JAMMED"); return true end
--- The seeker lets go. First message for a player who was the target, second for a player who fired it.
function Mi:lose(victim, shooter) if victim and self.target and self.target.isPlayer then say(victim, "good", self.target); mission("dodged", self, nil, self.target) elseif shooter and self.owner.isPlayer then say(shooter, "warn", self.owner) end; self.target = nil; self.decoy = nil end
function Mi:detonate(direct, ground)
	local w = self.w; local r = w.blast; W.blast(self.pos, w.kind == "air" and (w.heavy and 17 or 14) or clamp(r * .5, 15, 74), { ground = ground, mine = self.owner.isPlayer, hit = direct ~= nil or ground and self.owner.isPlayer }); if ground and r > 40 then G.fx.column(self.pos, clamp(r * .1, 4, 12), 18) end
	if direct and direct.fwd then strike(direct, self) elseif direct then hurt(direct, w.dmg * power(w, direct), self.owner) end
	for _, e in ipairs(enemiesOf(self.team, w.kind == "air" and "air" or nil)) do if e ~= direct and (e.slip or 0) <= 0 and e ~= self.past then local d = e.ship and e:gap(self.pos) or (e.pos - self.pos).Magnitude - e.radius * .5; if d < r then hurt(e, w.dmg * power(w, e) * .7 * (1 - max(d, 0) / r), self.owner) end end end
	self.alive = false
end
--- Missiles are targets too: a gun burst or another missile can stop one.
function Mi:damage(n, src) if not self.alive then return false end; self.hp = self.hp - n; if self.hp > 0 then return true end; W.blast(self.pos, 12, { vel = self.vel, mine = src and src.isPlayer, hit = true }); if src and src.isPlayer then say("MISSILE INTERCEPTED", "good", src); mission("dodged", self, true, src) end; self.alive = false; return true end
-- ---------- guns ----------
function W.bullet(pos, vel, dmg, owner, size) if #W.bullets < 600 then table.insert(W.bullets, { p = pos, v = vel, t = 2.1, d = dmg, o = owner, s = size }) end end
local foeList, foeTime = {}, {}
local function foes(team) -- everything a bullet of this side can hit, listed once a frame
	if foeTime[team] == G.time then return foeList[team] end; foeTime[team] = G.time; local l = enemiesOf(team); for _, m in ipairs(G.missiles) do if not m.strategic and m.team ~= team and m.w.kind == "air" and m.alive then l[#l + 1] = m end end; foeList[team] = l; return l
end
--- Fires the cannon this frame. The drum empties, then the barrels cool and it refills.
function W.gun(p, dt, aim)
	local s, g = p.spec.gun, p.gun; g.firing = false; if not s or g.jam or not p.alive or p.dying > 0 then return false end; if s.laser then return W.laser(p, dt, aim) end
	g.firing = true; g.idle = 0; local rps = s.rpm / 60; g.ammo = g.ammo - rps * dt; if g.ammo <= 0 then g.ammo = 0; g.jam = true end; g.acc = g.acc + rps / s.per * dt
	local m, dir = p.pos + p.rot:VectorToWorldSpace(p.spec.muzzle), aim or p.fwd
	while g.acc >= 1 do g.acc = g.acc - 1; local v = unit(dir + V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)) * s.spread) * s.speed + p.vel; W.bullet(m + v * (g.acc * s.per / rps), v, s.dmg, p, s.size) end
	if p.isPlayer then G.shake = max(G.shake, s.shake); if p.id == "a10" then p.vel = p.vel - p.fwd * (2.2 * dt) end end; return true
end
--- A beam instead of bullets: it arrives at once, without drop or lead. Too long, and the laser has to cool down.
function W.laser(p, dt, aim)
	local s, g, you = p.spec.gun, p.gun, p.isPlayer; g.firing = true; g.idle = 0; g.ammo = g.ammo - s.cap / s.run * dt; if g.ammo <= 0 then g.ammo = 0; g.jam = true; if you then say("LASER TOO HOT", "warn", p) end end
	local m, d = p.pos + p.rot:VectorToWorldSpace(p.spec.muzzle), unit(aim or p.fwd); local far, hit = s.reach, nil
	for _, e in ipairs(foes(p.team)) do if e.alive then local v = e.pos - m; local a = v:Dot(d); if a > 5 and a < far + e.radius then local fat = e.ship and 40 or e.kind == "air" and (you and 9 + a * .006 or 5) or e.kind == "msl" and 10 + a * .006 or e.radius * .8; if (v - d * a).Magnitude < fat then far = a; hit = e end end end end
	table.insert(W.beams, { a = m, b = hit and hit.kind ~= "ground" and hit.pos or m + d * far }); if hit and not (G.net and not you) and hit:damage(s.dps * dt * (hit.kind == "ground" and (hit.hard and .5 or .9) or 1), p) and you then G.hitMark = .12 end; return true
end
--- Close defence of the sixth-generation jets, without a button.
function W.guard(p, dt)
	local s, b = p.spec, p.burnAt
	if b then b.t = b.t - dt; if not b.m.alive then p.burnAt = nil else table.insert(W.beams, { a = p.pos, b = b.m.pos }); if b.t <= 0 then p.burnAt = nil; b.m:damage(99, p) end end end
	if p.auto == nil then p.auto = false; for i, w in ipairs(p.weapons) do if WEAPONS[w.id].auto then p.auto = i end end end; if not s.swat and not p.auto then return end; p.gdT = (p.gdT or 0) - dt; if p.gdT > 0 then return end; p.gdT = .12
	for _, m in ipairs(G.missiles) do if m.alive and m.target == p and not m.decoy and not m.strategic and m.w.kind == "air" then
		local d = (m.pos - p.pos).Magnitude
		if s.swat and not b and p.swatT <= 0 and d < s.swat.range then p.swatT = s.swat.cd; b = { m = m, t = .30 }; p.burnAt = b
		elseif p.auto and d < 4200 and not (m.hunter and m.hunter.alive) and (m.tried or 0) < 2 and W.ready(p, p.auto) then local i = W.fire(p, p.auto, m); if i and i ~= true then m.hunter = i; m.tried = (m.tried or 0) + 1; if math.random() < .22 then i.past = m end; if p.isPlayer then say("INTERCEPTOR AWAY", "good", p) end end end
	end end
end
function W.cool(p, dt) local g, s = p.gun, p.spec.gun; if not s then return end; if not g.firing then g.idle = g.idle + dt; if g.jam or g.idle > (s.laser and .18 or .9) then g.ammo = min(s.cap, g.ammo + s.cap / s.cool * dt) end; if g.jam and g.ammo >= s.cap then g.jam = false end end; g.firing = false end
--- Empty magazines run the reload timer; a half-used one tops itself up after a quiet spell.
function W.reload(p, dt) for _, w in ipairs(p.weapons) do local d = WEAPONS[w.id]; local cap = Data.capOf(p.spec, w.id); w.gap = max(0, w.gap - dt); w.idle = w.idle + dt; if w.n <= 0 or (w.n < cap and w.idle > d.reload * .8) then w.t = w.t + dt / (p.spec.loader or 1); if w.t >= d.reload * (w.n > 0 and .5 or 1) then w.t = 0; w.n = cap end else w.t = 0 end end end
function W.ready(p, slot) local w = p.weapons[slot]; return p.alive and p.dying <= 0 and w ~= nil and w.n > 0 and w.gap <= 0 end
function W.fire(p, slot, target)
	if not W.ready(p, slot) then return nil end; local w = p.weapons[slot]; local d = WEAPONS[w.id]; w.n = w.n - 1; w.gap = d.gap; w.idle = 0; w.t = 0; w.side = 1 - w.side
	if G.net and p.isPlayer then return G.net.fire(p, slot, target, d) end -- online: the server flies every missile
	local pos = p.pos + p.rot:VectorToWorldSpace(V3((w.side == 1 and 1 or -1) * (d.type == "rocket" and 5.6 or d.cls == "ir" and 3 or 1.4), -1.8, 0)); local vel = p.vel
	if d.type == "rocket" then vel = vel + (p.fwd + p.right * rand(-.008, .008) + p.up * rand(-.006, .01)) * 300 else vel = vel - p.up * 7 end
	local m = newMissile(d, p, target, pos, vel); table.insert(G.missiles, m); if not d.quiet then p.bayT = 2.4; Sensors.reveal(p, target) end; if p.isPlayer and d.type ~= "rocket" then G.shake = max(G.shake, .16); if not m.powered then G.audio.release() end end; return m
end
function W.sam(site, target)
	local p = site.pos + UP * 7; local d = unit(target.pos - p); d = unit(V3(d.X, max(d.Y, site.up and 1.6 or .55), d.Z)); local m = newMissile(WEAPONS[site.w], site, target, p, d * 120); table.insert(G.missiles, m); G.fx.dust(p); return m
end
--- One flare press. Mashing the button makes each further flare worth less.
function W.flare(p)
	if G.net and p.isPlayer then if p.cmT > 0 or not p.alive or p.dying > 0 then return false end; p.cmT = .16; p.sat = min(6, p.sat + 1); W.decoy(p, 2); G.audio.flare(p.pos); G.net.send("flare"); return false end
	if p.cmT > 0 or not p.alive or p.dying > 0 then return false end; p.cmT = .16; local f = W.decoy(p, 2); local stale = 1 / (1 + p.sat * (p.isPlayer and .35 or .85)); p.sat = min(6, p.sat + 1); G.audio.flare(p.pos); local best
	for _, m in ipairs(G.missiles) do if m.alive and m.target == p and not m.decoy and not m.strategic and m.w.kind == "air" and (m.pos - p.pos).Magnitude < 6000 then
		local o = W.flareOdds(p, m); if m.w.cls == "radar" then local cs = abs(p.fwd:Dot(unit(m.pos - p.pos))); o.odds = o.odds * (p.isPlayer and .45 + .45 * smooth(.9, .3, cs) or .55 * smooth(.6, .15, cs)); o.chaff = true end
		o.odds = o.odds * stale; o.stale = stale; o.hit = math.random() < o.odds; if o.hit then m.decoy = f; if p.isPlayer then mission("dodged", m, nil, p) end end; if not best or o.tti < best.tti then best = o end
	end end; return best or true
end
function W.decoy(p, n) if G.onDecoy then G.onDecoy(p, n) end; local first; for i = 1, n do local f = { pos = p.pos - p.up * 2, vel = p.vel * .8 + p.right * ((i % 2 == 0 and 1 or -1) * rand(14, 30)) - p.up * rand(10, 26), t = rand(3.2, 4.4) }; table.insert(W.flares, f); first = first or f end; return first end
--- A wall of flares and chaff that breaks most locks.
function W.curtain(p, n)
	n = n or 20; local f = W.decoy(p, n); G.audio.flare(p.pos); if G.net then if p.isPlayer then G.net.send("curtain", n) end; return end; for _, m in ipairs(G.missiles) do if m.alive and m.target == p and not m.strategic and math.random() < .85 then m.decoy = f end end
	for _, a in ipairs(G.aircraft) do if a.pilot and a.pilot.tgt == p then a.pilot.lock = 0; a.pilot.fireT = max(a.pilot.fireT, 5) end end; for _, g in ipairs(G.ground) do if g.target == p then g.lock = 0; g.cool = max(g.cool, 5) end end
end
function W.update(dt)
	waves(dt)
	local a = G.missiles; for i = #a, 1, -1 do local m = a[i]; if m.alive then m:update(dt) end; if not m.alive then table.remove(a, i) end end
	for i = #W.flares, 1, -1 do local f = W.flares[i]; f.t = f.t - dt; f.vel = f.vel * exp(-dt * .9) - UP * (9.8 * dt); f.pos = f.pos + f.vel * dt; if f.t <= 0 then table.remove(W.flares, i) end end
	local B, n = W.bullets, 0
	for i = 1, #B do
		local b = B[i]; b.t = b.t - dt; local from = b.p; b.v = b.v - UP * (9.8 * dt); b.p = from + b.v * dt; local dead, you = b.t <= 0, b.o.isPlayer
		if not dead then for _, e in ipairs(foes(b.o.team)) do if e.alive and abs(e.pos.X - b.p.X) < 80 + e.radius * (e.ship and 2 or 1) then
			local hit; if e.ship then hit = e:solid(b.p, 1) else hit = segDist(from, b.p, e.pos) < (e.kind == "air" and (you and 13 or 8.5) or e.kind == "msl" and e.radius + 2 or e.radius * .8) end
			if hit then if not G.net or you then hurt(e, b.d * (e.kind == "ground" and (b.o.spec and b.o.spec.gun.armor or .8) or you and 1.7 or 1), b.o) end; G.fx.spark(b.p); if b.o.isPlayer then G.audio.pang(b.p) end; dead = true; break end
		end end end
		if not dead then local h = surfaceAt(b.p.X, b.p.Z); if b.p.Y < h then G.fx.spark(V3(b.p.X, h, b.p.Z), true); dead = true elseif b.p.Y < 1300 and World.hitsBuilding(b.p) then G.fx.spark(b.p); dead = true end end
		if not dead then n = n + 1; B[n] = b end
	end
	for i = #B, n + 1, -1 do B[i] = nil end
end
function W.clear() G.missiles = {}; W.bullets = {}; W.beams = {}; W.flares = {}; W.waves = {} end
G.weapons = W
return W
