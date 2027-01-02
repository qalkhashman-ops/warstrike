-- Enemy and friendly pilots. Port of js/entities/ai.js.
local Core = require(script.Parent.Core)
local Data = require(script.Parent.Data)
local World = require(script.Parent.World)
local Sensors = require(script.Parent.Sensors)
local Air = require(script.Parent.Aircraft)
local Weapons = require(script.Parent.Weapons)
local G, clamp, rand, unit, enemiesOf, angle = Core.G, Core.clamp, Core.rand, Core.unit, Core.enemiesOf, Core.angle
local V3, UP = Vector3.new, Vector3.new(0, 1, 0); local min, max, sin, cos = math.min, math.max, math.sin, math.cos
local surfaceAt, knows = World.surfaceAt, Sensors.knows
local P = {}; P.__index = P; local M = {}
--- Skill (0-1) decides how well a pilot times flares, cools his engine, notches radar missiles, manages speed and aims.
local function pilot(p, o)
	local q = setmetatable({ p = p, skill = clamp(o.skill or .6, .15, 1), home = o.home or V3(), range = o.range or 6000, reach = o.reach or 24000, slot = o.slot, of = o.lead, bomber = o.bomber or false, hunter = o.hunter or false, think = rand(.5), lock = 0, fireT = rand(3, 9), evade = 0, burst = 0, flareT = 0, over = 0, crank = 0, dgT = 0, abT = 0, wayT = 0 }, P); p.pilot = q; q:pickWay(); return q
end
function P:pickWay() local a, r = rand(6.283), rand(.2, 1) * self.range; local x, z = self.home.X + cos(a) * r, self.home.Z + sin(a) * r; self.way = V3(x, surfaceAt(x, z) + rand(1300, 3200), z); self.wayT = rand(20, 40) end
--- A drone's leader: whoever launched it, or the jet you fly now.
function P:boss() local l = self.of; if not l then return nil end; if l.isPlayer then return l.remote and (l.alive and l or nil) or G.player end; return l.alive and l or nil end
function P:near() -- the missile that will be here first
	local p, near = self.p, 9000; self.inbound = nil; for _, m in ipairs(G.missiles) do if m.alive and m.target == p and not m.decoy and not m.strategic then local d = (m.pos - p.pos).Magnitude; if d < near then near = d; self.inbound = m end end end
end
function P:choose()
	local p, b = self.p, self:boss(); self:near()
	if b and b.alive then self.home = b.pos; local t; if b.remote then t = b.tgt elseif b.isPlayer then t = G.pl and G.pl.target else t = b.pilot and b.pilot.tgt end; if t and t.alive and t.kind ~= "ground" and t.team ~= p.team and knows(p.team, t) and (t.pos - p.pos).Magnitude < 20000 then self.tgt = t; return end end
	self.tgt = nil; local best = 1e9; if self.bomber then self:pickGround() end
	local most = self.bomber and 7000 or self.reach; for _, e in ipairs(enemiesOf(p.team, "air")) do
		local c = (e.pos - p.pos).Magnitude
		if c <= most and knows(p.team, e) and not (b and b.alive and (e.pos - b.pos).Magnitude > 9000) and not (e.strategic and (p.team == 1 or e.type == "ballistic" and not self.hunter)) then
			if e.strategic then c = c * .8 + 800 end
			if e.fwd then local n = 0; for _, a in ipairs(G.aircraft) do if a.alive and a ~= p and a.pilot and a.pilot.tgt == e then n = n + 1 end end; c = c + n * (e.isPlayer and 3800 - (G.mission and G.mission.salvo or 1) * 700 or 2600); if e.isPlayer and e.age < 6 then c = c + 9000 end; if e.dying > 0 then c = c + 9000 end end
			c = c * (1.35 - unit(e.pos - p.pos):Dot(p.fwd) * .35); if c < best then best = c; self.tgt = e end
		end
	end
end
--- Bots with bombs: the nearest enemy vehicle, building or ship, and a weapon that can hit it.
function P:pickGround()
	local p = self.p; self.gt = nil; local slot; for i, w in ipairs(p.weapons) do local q = Data.WEAPONS[w.id]; if q.kind == "ground" and q.lock > 0 and not q.dumb and Weapons.ready(p, i) then slot = i; break end end; if not slot then return end
	local b = 30000; for _, e in ipairs(enemiesOf(p.team, "ground")) do local d = (e.pos - p.pos).Magnitude * ((e.type == "sam" or e.type == "sam2") and .7 or 1); if d < b then b = d; self.gt = e end end; self.gslot = slot
end
function P:bomb(dt, c)
	local p, t = self.p, self.gt; local v = t.pos - p.pos; local d = v.Magnitude; local w = Data.WEAPONS[p.weapons[self.gslot].id]; local over = surfaceAt(p.pos.X, p.pos.Z)
	if (self.away or 0) > 0 then self.away = self.away - dt; self.glock = 0; local f = unit(V3(-v.X, 0, -v.Z)); return unit(f + V3(-f.Z, 0, f.X) * .4 + UP * .12) end
	if d < 2300 then self.away = 9 end; local reach = min(w.range, 15000) * .75; local top = w.skim and 350 or 1500; local dir = unit(V3(v.X, 0, v.Z)); if d < reach and angle(p.fwd, v) < w.cone * .7 and World.lineOfSight(p.pos, t.pos, 20) then self.glock = (self.glock or 0) + dt / 2.2; if self.glock >= 1 and self.fireT < 0 then Weapons.fire(p, self.gslot, t); self.glock = 0; self.fireT = rand(4, 8); self.salvo = (self.salvo or 0) + 1; if self.salvo % 2 == 0 then self.away = 8 end end end
	c.boost = d > 9000; return unit(V3(dir.X, clamp((max(over, t.pos.Y) + top - p.pos.Y) / 2500, -.3, .35), dir.Z))
end
--- Beam it, cool the engine, wait for the right moment, then flare. Poor pilots panic early with the burner lit.
function P:defend(m, dt, c)
	local p, s = self.p, self.skill; local v = unit(m.pos - p.pos); local dir = unit(v:Cross(UP)); if dir:Dot(p.fwd) < 0 then dir = -dir end; local o = Weapons.flareOdds(p, m); local y
	if m.w.cls == "ir" then y = o.tti < 2.6 and .55 * sin(s * 40) or -.15; c.boost = s < .5 or o.tti > 4.5; if not c.boost then c.speed = p.spec.cruise * .6 end; dir = V3(dir.X, y, dir.Z); if o.tti < 3 then dir = dir + v * .35 end
	else y = p.pos.Y > surfaceAt(p.pos.X, p.pos.Z) + 900 and -.35 or .02; c.boost = o.tti > 3; dir = V3(dir.X, y, dir.Z) end
	self.flareT = self.flareT - dt; if self.flareT < 0 and o.tti < 7 and (o.odds > .18 + s * .32 or (s < .55 and o.tti < 6) or o.tti < .7) then Weapons.flare(p); self.flareT = Core.lerp(1.5, .55, s) * rand(.8, 1.3) end
	return unit(dir)
end
local function tails(p) for _, e in ipairs(enemiesOf(p.team, "air")) do if e.fwd then local r = p.pos - e.pos; local d = r.Magnitude; if d < 650 and r:Dot(e.fwd) > .96 * d then return true end end end return false end
function P:update(dt)
	local p = self.p; local c = p.ctl; if p.dying > 0 then return end; self.think = self.think - dt; if self.think < 0 then self.think = .35; self:choose() end; self.fireT = self.fireT - dt; self.evade = self.evade - dt
	local gain, alt, sp, m, dir = .82 + self.skill * .3, p.pos.Y - surfaceAt(p.pos.X, p.pos.Z), p:ias(), self.inbound, p.fwd; c.brake = false; c.speed = p.spec.cruise * 1.1; local b = self:boss()
	if p.spec.tvc > .5 and p.dodgeCd <= 0 and sp > 120 and alt > 450 then self.dgT = self.dgT - dt; if self.dgT < 0 then self.dgT = .25
		local near = m and m.alive and m.target == p and (m.pos - p.pos).Magnitude / max(120, m.vel.Magnitude - p.speed * .3) or 99; if near < 1.3 and math.random() < self.skill * .30 then p:dodge() elseif self.skill > .35 and math.random() < .10 * self.skill and tails(p) then p:dodge() end end end
	local t = self.tgt
	if self.over > 0 then self.over = self.over - dt; self.lock = 0; dir = unit(p.fwd + UP * .02); c.boost = true -- he stopped in front of us and we shot past
	elseif m and m.alive and m.target == p then dir = self:defend(m, dt, c)
	elseif self.gt and self.gt.alive and not (t and t.alive and (t.pos - p.pos).Magnitude < 4500) then dir = self:bomb(dt, c)
	elseif t and t.alive then
		local v = t.pos - p.pos; local d = max(v.Magnitude, 1); v = v / d; local nose = p.fwd:Dot(v); dir = unit(t.pos + t.vel * clamp(d / (d < 1300 and p.spec.gun and p.spec.gun.speed or 900), 0, 4) - p.pos)
		if self.crank > 0 then self.crank = self.crank - dt; dir = unit(dir * .62 + v:Cross(UP) * (self.side * .7)) -- turn away from the return shot while the missile flies
		elseif (d < 230 and nose > .2) or self.evade > 0 then if self.evade <= 0 then self.evade = rand(1.2, 2.2); self.br = unit(V3(rand(-1, 1), rand(-.1, .6), rand(-1, 1))) end; dir = unit(p.fwd + self.br * .9) -- break off before a collision
		elseif sp < (self.dive and 185 or 140) and not p.spec.noAB and alt > 700 then self.dive = true; dir = unit(V3(p.fwd.X, -.35, p.fwd.Z)) end -- out of energy: unload and dive for speed
		if sp > 190 then self.dive = false end; c.boost = d > 2500 or sp < p.spec.cruise * .95; c.brake = d < 450 and nose > .85 and p.speed > t.vel.Magnitude * 1.3; local slot, spare
		for i, w in ipairs(p.weapons) do local q = Data.WEAPONS[w.id]; if q.kind == "air" and Weapons.ready(p, i) then if not slot and (q.cls == "ir") == (d < 5200) then slot = i end; if not spare and (q.cls ~= "ir" or d < 6000) then spare = i end end end; slot = slot or spare
		if slot then
			local w = Data.WEAPONS[p.weapons[slot].id]; local reach = min(Air.lockRange(p, w, t), 21000) * (.62 + self.skill * .2); self.silent = (p.spec.irst or 0) > 0 and d < p.spec.irst -- infrared search gives the victim no radar warning
			if math.acos(clamp(nose, -1, 1)) < min(w.cone * .7, .6) and d < reach and d > 420 then
				if (t.jamT or 0) > 0 and w.cls == "radar" then self.lock = 0 end; self.lock = min(1, self.lock + dt / (3.2 - self.skill * 1.6) * (p.spec.track or 1))
				if self.lock >= 1 and self.fireT < 0 then
					local n = 0; for _, q in ipairs(G.missiles) do if q.target == t and not q.decoy and not q.strategic then n = n + 1 end end
					if n < (t.isPlayer and (G.mission and G.mission.salvo or 1) or 2) and not (t.isPlayer and t.shield > 0) and World.lineOfSight(p.pos, t.pos) then Weapons.fire(p, slot, t); self.fireT = rand(7, 15) - self.skill * 4.5 + max(0, 3 - (G.mission and G.mission.tier or 3)) * 3; self.lock = 0; if w.cls == "radar" and self.skill > .45 then self.crank = 5; self.side = math.random() < .5 and -1 or 1 end end
				end
			else self.lock = max(0, self.lock - dt) end
		end
		if p.abilityCd <= 0 then self.abT = self.abT - dt; if self.abT < 0 then self.abT = .5; local id = p.spec.ability.id; if (id == "snap" and d < 1800 and nose < .6 and math.random() < .4 * self.skill) or (id == "aesa" and d > 6000) or (id == "ambush" and d > 3500 and d < 15000 and self.lock > .4) then p:useAbility() end end end
		if d < 450 + self.skill * 600 and p.fwd:Dot(dir) > .9935 and p.spec.gun and not p.gun.jam then self.burst = .3 end; self.burst = self.burst - dt; if self.burst > 0 then local e = .031 * (1.2 - self.skill); Weapons.gun(p, dt, p.fwd + V3(rand(-1, 1) * e, rand(-1, 1) * e, 0)) end
	elseif b and b.alive and not b.rwy then -- in formation, a little ahead and to the side
		local s = self.slot or 1; self.lock = 0; local at = b.pos + b.right * (s * 42) + b.fwd * 74; local gap, to = (at - p.pos):Dot(b.fwd), at + b.up * 7 + b.vel * .9 - p.pos; dir = Core.toward(unit(to), b.fwd, clamp(1 - to.Magnitude / 900, 0, .82)); c.speed = b:ias() + clamp(gap * .22, -60, 170); c.boost = gap > 320 or b:ias() > p.spec.vmil * .97; c.brake = gap < -140
	else self.lock = 0; self.wayT = self.wayT - dt; if self.wayT < 0 or (p.pos - self.way).Magnitude < 900 then self:pickWay() end; dir = unit(self.way - p.pos); c.boost = false end
	if World.reach(p.pos) > Data.WORLD.limit then dir = unit(V3(-p.pos.X, 0, -p.pos.Z)) end; if p.pos.Y > World.TOP then dir = V3(dir.X, min(dir.Y, -.15), dir.Z) end
	local need, far = -1e9, clamp(.85 / max(p.bend, .01), 1, 3); for _, k in ipairs({ 1, 2.4, 4.4, 7 }) do local w = p.pos + p.vel * (k * far); need = max(need, max(surfaceAt(w.X, w.Z), World.roofAt(w.X, w.Z, 40)) + 150 + k * 14 - w.Y) end -- the ground always gets the last word
	if need > 0 then local k = clamp(need / 260, .15, 1); local f = unit(V3(p.fwd.X, 0, p.fwd.Z)); dir = dir + (f - dir) * (k * .6); dir = unit(V3(dir.X, max(dir.Y, .25 + k * .9), dir.Z)); gain = 1.3; c.brake = false; if k > .6 then c.boost = true end end
	Air.steer(p, dir, gain); if c.pitch > .9 and self.skill < .85 then c.pitch = .9 end
end
--- o: skill, home, range (patrol radius), reach (how far it looks for a fight), ace, name, basic
function M.spawn(id, team, pos, dir, o)
	o = o or {}; local load; if o.basic then load = {}; for i, s in ipairs(Data.AIRCRAFT[id].slots) do load[i] = s.opts[1] end end
	local p = Air.Aircraft.new(id, team, false, load); pilot(p, o); p.ace = o.ace or false; if p.ace then p.label = o.name or "ACE"; p.maxHp = p.maxHp * 1.35 end; local g = surfaceAt(pos.X, pos.Z) + 500; if pos.Y < g then pos = V3(pos.X, g, pos.Z) end; p:spawn(pos, dir); table.insert(G.aircraft, p); return p
end
--- SPEC on the sixth-generation jets: stealth drones drop from the bay and fly with you.
G.drones = function(p, n)
	local have = {}; for _, a in ipairs(G.aircraft) do local l = a.pilot and a.pilot.of; if a.alive and a.dying <= 0 and l and (l == p or (p.isPlayer and l.isPlayer)) then have[a.pilot.slot] = true end end; local out = 0
	for i, s in ipairs({ 1, -1 }) do if i <= n and not have[s] then out = out + 1; local q = p.pos + p.right * (s * 15) - p.up * 11 + p.fwd * 6; local d = M.spawn("ucav", p.team, q, p.fwd, { lead = p, slot = s, skill = .82, home = p.pos, range = 3000, reach = 16000 }); d.pos = q; d.vel = p.vel + p.right * (s * 16) - p.up * 8; d.speed = p.speed; d.shield = 2; d.label = "DRONE"; d.pilot.fireT = 2.5 end end
	if out == 0 then return "DRONES ARE STILL WITH YOU" end; p.bayT = 2.4; return nil
end
function M.clear() local l = {}; for _, a in ipairs(G.aircraft) do if a.isPlayer then l[#l + 1] = a end end; G.aircraft = l end
function M.update(dt)
	Sensors.sense(); local A = G.aircraft
	for i = #A, 1, -1 do local p = A[i]; if not p.isPlayer then if not p.alive then table.remove(A, i) else p.pilot:update(dt); p:update(dt); Weapons.cool(p, dt); Weapons.reload(p, dt) end end end
end
return M
