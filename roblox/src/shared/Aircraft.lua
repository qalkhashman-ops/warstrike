-- The flight model. Port of js/entities/aircraft.js, number for number.
-- Lift, weight, thrust and drag act on each jet in real units. A turn is paid for with speed, and speed comes back only from the engines or from height.
local Core = require(script.Parent.Core)
local Data = require(script.Parent.Data)
local World = require(script.Parent.World)
local Sensors = require(script.Parent.Sensors)
local G, clamp, damp, lerp, smooth, rand, say, unit = Core.G, Core.clamp, Core.damp, Core.lerp, Core.smooth, Core.rand, Core.say, Core.unit
local V3, UP, ZERO = Vector3.new, Vector3.new(0, 1, 0), Vector3.new(0, 0, 0)
local sin, cos, abs, sqrt, exp, atan2, min, max = math.sin, math.cos, math.abs, math.sqrt, math.exp, math.atan2, math.min, math.max
local GRAV, MACH, PS, WORLD = 9.81, Data.MACH, Data.PACE.speed, Data.WORLD; local REAL, TURN, PUSH = Data.SCALE and Data.SCALE.real or 1, Data.SCALE and Data.SCALE.turn or 1, Data.SCALE and Data.SCALE.push or 1 -- what a metre here is worth on the instruments
local surfaceAt, heightAt, waterAt = World.surfaceAt, World.heightAt, World.waterAt
local function cross(a, b) return a:Cross(b) end
local A = {}; A.__index = A
local M = { Aircraft = A }

function A.new(id, team, isPlayer, loadout)
	local s = Data.AIRCRAFT[id]
	local p = setmetatable({ kind = "air", id = id, spec = s, team = team, isPlayer = isPlayer or false, label = s.short, radius = s.size or 12, rcs = s.rcs }, A)
	p.pos, p.vel, p.rot, p.omega, p.sag, p.turnA = ZERO, ZERO, CFrame.new(), ZERO, ZERO, 99
	p.ctl = { pitch = 0, roll = 0, yaw = 0, over = 0, boost = false, brake = false, speed = s.cruise, thr = nil }
	p.cd0 = s.ab / (s.vmax / 250) ^ 2; p.mil = s.ab * (s.dry or (s.noAB and .92 or .6)); p.peak = clamp(p.mil / (p.cd0 * (s.vmil / 250) ^ 2), 1, 1.95)
	p.weapons = {}
	for i, q in ipairs(s.slots) do p.weapons[i] = { id = loadout and loadout[i] or q.opts[#q.opts], n = 0, t = 0, gap = 0, idle = 0, side = 0 } end
	p.gun = { ammo = 0, jam = false, acc = 0, idle = 0, firing = false }; p.alive = false; p.maxHp = s.hp; p.feet = s.feet
	p:reset(); return p
end
function A:reset()
	self.hp = self.maxHp; self.dying = 0; self.heat = .3; self.g = 1; self.aoa = 0; self.speed = 0; self.shield = self.isPlayer and 3 or 0; self.age = 0; self.hitBy = nil; self.struck = 0; self.stall = false; self.stallT = 0; self.wingDrop = 1
	self.credited = false; self.gStrain = 0; self.tunnel = 0; self.wing = 0; self.spin = 0; self.tumble = 0; self.hovering = false; self.hover = 0; self.hoverHead = 0; self.landed = false; self.rwy = nil; self.off = 99; self.gearK = 0; self.bayT = 0; self.known = {}; self.seenT = -99
	self.ctl.boost, self.ctl.brake, self.ctl.pitch, self.ctl.roll, self.ctl.yaw, self.ctl.thr, self.ctl.over = false, false, 0, 0, 0, nil, 0
	self.quietT = 0; self.sweep = 0; self.mush = 0; self.cmT = 0; self.sat = 0; self.abilityCd = 0; self.dodgeCd = 0; self.slip = 0; self.ask = 0; self.acc = 0; self.special = nil; self.ram = 0; self.hyp = 0; self.jamT = 0; self.swatT = 0; self.burnAt = nil; self.cueT = 0; self.scanT = 0; self.wasHit = 0; self.calm = 0; self.bend = .85; self.power = .5
	self.gun.ammo = self.spec.gun and self.spec.gun.cap or 0; self.gun.jam = false
	for _, w in ipairs(self.weapons) do w.n = Data.capOf(self.spec, w.id); w.t, w.gap, w.idle = 0, 0, 0 end
end
function A:axes() self.fwd = self.rot.LookVector; self.up = self.rot.UpVector; self.right = self.rot.RightVector end
function A:face(dir, up) self.rot = CFrame.lookAt(ZERO, dir, up or UP); self:axes() end
function A:spawn(pos, dir, speed)
	speed = min(speed or self.spec.cruise, self.spec.vmax * .95) * PS; self:reset(); self.pos = pos; self:face(dir); self.vel = unit(dir) * speed; self.omega = ZERO; self.speed = speed; self.alive = true
end
--- Parks the jet on a runway: pos where the tyres stand, dir which way it points, len metres ahead, half its half width.
function A:spawnGround(r)
	self:spawn(r.pos, r.dir, 0); local s = self.spec
	self.rwy = { pos = r.pos, dir = r.dir, len = r.len, half = r.half, s = 0, q = 0, psi = 0, th = 0, v = 0, over = 0, vr = sqrt(GRAV / (s.clA * s.aMax)) * 250 * 1.22 * PS }
	self.gearK = 1; self.speed = .01; self.vel = ZERO; self:taxi(0)
end
function A:burnHeat(ab, dt) local s = self.spec; self.heat = self.heat + ((s.noAB and .2 + self.power * .35 or ab and 1 or .10 + self.power * .72) - self.heat) * damp(ab and 5 or 2.6, dt) end
--- Rolling on the wheels. Fast enough and pulled, or simply fast enough for a while, it flies.
function A:taxi(dt)
	local r, s, c = self.rwy, self.spec, self.ctl; local left, need = r.len - r.s, r.vr * r.vr / (2 * s.ab * PS)
	if left < need * 1.15 and r.v < r.vr and r.v > 12 then c.boost = true; c.brake = false end -- never runs out of runway
	local ab = c.boost and not c.brake; local push = c.brake and 0 or ab and s.ab * 1.18 or self.mil * (c.thr or 0) * 1.05
	r.v = max(0, r.v + (push * PS * PUSH - (push > .4 and .3 or 1.2) - (c.brake and 24 or 0) - r.v * r.v * 2.2e-5 * (1 + r.th * 6)) * dt); self.acc = push * PS; local fast = r.v > r.vr
	local steer, grip = clamp(c.steer or 0, -1, 1), 1 / (1 + (r.v / 45) ^ 2); local want = steer * (.42 * grip + .035) - (steer ~= 0 and 0 or clamp(r.q * .012, -.05, .05)); local edge = clamp((abs(r.q) - r.half * .55) / (r.half * .4), 0, 1)
	if edge > 0 and Core.sign(want) == Core.sign(r.q) then want = want * (1 - edge) end; if edge >= 1 then want = -Core.sign(r.q) * .06 end
	r.psi = r.psi + (want - r.psi) * damp(3, dt) * clamp(r.v / 3, 0, 1); r.s = r.s + cos(r.psi) * r.v * dt; r.q = r.q + sin(r.psi) * r.v * dt; r.over = fast and r.over + dt or 0
	local pull = max(clamp(c.pull or 0, 0, 1), smooth(1.4, 2.4, r.over)); r.th = r.th + ((r.v > r.vr * .86 and pull * .20 or 0) - r.th) * damp(2.6, dt)
	local side = V3(-r.dir.Z, 0, r.dir.X); local p = r.pos + r.dir * r.s + side * r.q; self.pos = V3(p.X, World.deckAt(p.X, p.Z) + self.feet + sin(r.th) * 2.2, p.Z)
	local d = CFrame.fromAxisAngle(UP, -r.psi):VectorToWorldSpace(r.dir); self.rot = CFrame.fromEulerAnglesYXZ(r.th - .004, atan2(-d.X, -d.Z), -(steer * grip) * .03 * min(1, r.v / 12)); self:axes(); self.vel = d * r.v; self.omega = ZERO
	self.speed = max(r.v, .01); self.aoa = r.th; self.g = self.g + (1 - self.g) * damp(6, dt); self.power = push / s.ab; self:burnHeat(ab, dt); self.stall = false; self.shield = 3
	if self.isPlayer and r.v > 6 then G.shake = max(G.shake, .02 + min(.10, r.v / 1500) + (ab and .05 or 0)) end
	if fast and r.th > .105 then self.rwy = nil; self.off = 0; local v = self.fwd * r.v; self.vel = V3(v.X, max(v.Y, 7), v.Z); self.shield = 4; if self.isPlayer and G.onAirborne then G.onAirborne() end end
end
--- Speed as the wing feels it: the real aircraft's number, before PACE stretches the world.
function A:ias() return self.speed / PS end
function A:mach() return self.speed * REAL / (MACH * (1 - min(self.pos.Y * REAL, 11000) * 1.2e-5)) end
--- Signature manoeuvre or system. Returns a reason if it cannot run now, or nil on success.
function A:useAbility()
	local a, sp = self.spec.ability, self:ias(); if not self.alive or self.dying > 0 then return "" end; if self.abilityCd > 0 then return a.name .. " RECHARGING" end
	local id = a.id
	if id == "snap" then if sp < 85 then return "TOO SLOW" end; self.special = { id = "snap", t = 1.35 }
	elseif id == "vtol" then if not self.hovering and sp > 150 then return "SLOW DOWN TO 540 KM/H TO HOVER" end; self.hovering = not self.hovering; if self.hovering then self.hoverHead = atan2(-self.fwd.X, -self.fwd.Z) end
	elseif id == "dash" then if sp < 100 then return "TOO SLOW" end; self.special = { id = "dash", t = 9, cm = 0 }
	elseif id == "ambush" then self.quietT = 11
	elseif id == "ghost" then
		self.quietT = 15; for _, e in ipairs(G.aircraft) do if e.pilot and e.pilot.tgt == self then e.pilot.lock = 0; e.pilot.tgt = nil end end
		for _, g in ipairs(G.ground) do if g.target == self then g.lock = 0; g.target = nil end end
		for _, m in ipairs(G.missiles) do if m.alive and m.target == self and m.w.cls == "radar" then m:lose("MISSILE LOST YOU") end end; self.known = {}
	elseif id == "drones" then local r = G.drones and G.drones(self, a.n); if r then return r end
	elseif id == "jammer" then self:blackout(a.t or 9) elseif id == "aesa" then self.scanT = 12 elseif id == "curtain" then G.weapons.curtain(self) end; if G.net and self.isPlayer and not ({ snap = 1, dash = 1, vtol = 1, curtain = 1 })[id] then G.net.send("ability") end
	self.abilityCd = a.cd; return nil
end
--- Electronic attack: every radar lock on this jet breaks and radar missiles on their way go blind.
function A:blackout(t)
	self.jamT = t; for _, e in ipairs(G.aircraft) do if e.pilot and e.pilot.tgt == self then e.pilot.lock = 0; e.pilot.fireT = max(e.pilot.fireT, 3) end end
	for _, g in ipairs(G.ground) do if g.target == self then g.lock = 0; g.cool = max(g.cool or 0, 4) end end; local n = 0
	for _, m in ipairs(G.missiles) do if m.alive and m.target == self and m.w.cls == "radar" and not m.decoy and math.random() < .9 then m:lose(); n = n + 1 end end
	if n > 0 and self.isPlayer then say(n > 1 and n .. " MISSILES JAMMED" or "MISSILE JAMMED", "good", self); if G.mission then G.mission:pay("msl", n, nil, self.entry) end end
end
--- Thrust vectoring's stall dodge: the nose goes past the vertical, the belly becomes an air brake, and whatever was about to hit flies past.
function A:dodge()
	local s = self.spec; if not self.alive or self.dying > 0 or s.tvc <= .5 then return "" end; if self.dodgeCd > 0 then return "NOZZLES RESETTING" end; if self.special and self.special.id == "dodge" then return "" end; if self:ias() < 78 then return "TOO SLOW TO DODGE" end
	self.special = { id = "dodge", t = 4, phase = 0, pt = 0, w = 0, top = 1.9, rate = 3.5, dir = unit(self.vel) }; self.dodgeCd = 7
	for _, m in ipairs(G.missiles) do if m.alive and m.target == self and not m.strategic then local r = self.pos - m.pos; local d = r.Magnitude; local tti = d / max(80, (m.vel - self.vel):Dot(r / max(d, 1))); if tti < 3.4 then m.slip = max(.12, tti - .5); m.past = self end end end
	if G.net and self.isPlayer then G.net.send("dodge") end; self.slip = 1.5 -- no fuse can judge a target that stops like this
	for _, a in ipairs(G.aircraft) do if a ~= self and a.alive and a.team ~= self.team and a.pilot and a.pilot.tgt == self then local r = self.pos - a.pos; local d = r.Magnitude; if d < 2200 and r:Dot(a.fwd) > d * .7 then a.pilot.over = 2.6; a.pilot.lock = 0; a.pilot.fireT = max(a.pilot.fireT, 3.5) end end end
	return nil
end
function A:physics(dt)
	local you, s, c, v = self.isPlayer, self.spec, self.ctl, self.vel; local real = max(v.Magnitude, 1); local sp = real / PS
	local rho = exp(-max(self.pos.Y, 0) * REAL / 9300); local qd, Mn, sx = rho * (sp / 250) ^ 2, sp / MACH, self.special; local sid = sx and sx.id
	local post, snap, dash, sw, dying, vector = sid == "dodge", sid == "snap", sid == "dash", self.sweep, self.dying > 0, s.tvc > .5
	local CL = s.clA * (1 - (1 - (s.swing or 1)) * 4 * sw); local L = self.rot:VectorToObjectSpace(v) -- airflow in body axes
	local aoa = post and atan2(-L.Y, -L.Z) or atan2(-L.Y, max(-L.Z, .001)); local aabs, beta, aMax = abs(aoa), atan2(L.X, max(-L.Z, .001)), snap and .85 or s.aMax; local vs = sqrt(GRAV / (CL * TURN * aMax * rho)) * 250 -- vs: 1 g stall speed
	-- the limiter. Fly-by-wire holds the wing just short of its stall. Keep hauling against it when slow and it gives in.
	self.ask = clamp(self.ask + ((you and (c.over or 0) > .5 and aabs > aMax * .8 and sp < vs * 1.62 and not post and not snap) and dt or -dt * 2.5), 0, 2.4); local hold = aMax * (s.tame or .96 + .55 * smooth(.9, 1.9, self.ask))
	-- stalled? Lift collapses, controls go soft, a wing drops and the nose falls until there is speed again.
	local slow = sp < vs * 1.04 and self.off > 5; local deep = not post and not dying and (aabs > aMax * 1.12 or slow)
	if deep and not self.stall then self.stall = true; self.stallT = 0; self.wingDrop = math.random() < .5 and -1 or 1 end
	if self.stall then self.stallT = self.stallT + dt; if post or dying or (self.stallT > .9 and aabs < aMax * .75 and sp > vs * 1.12) then self.stall = false; self.ask = 0 end end
	local st = self.stall and not dying
	-- weight. The flight computer carries it with the wings level and in a gentle bank. Past about 35 degrees you have to pull for it.
	local D = v / real; local low = post and 1 - smooth(160, 420, self.pos.Y - surfaceAt(self.pos.X, self.pos.Z)) or 0; local flat = sqrt(max(1 - D.Y * D.Y, 0)); local cb, slope = clamp(self.up.Y / max(flat, .05), 0, 1), qd * CL
	local carry = (post or dying) and 0 or flat * smooth(0, .82, cb) / max(cb, .82) * (1 - self.mush * .8); local trim = clamp(GRAV * carry / max(slope * TURN, 1), 0, aMax * .7); local held = trim * slope * TURN / GRAV
	local N = self.up * held - UP; N = (N - D * N:Dot(D)) * (GRAV * PS); self.sag = N -- what is left over bends the path by this much
	-- rotation. The stick asks for G: limited by the structure when fast, by the wing's stall angle when slow.
	local bite = clamp(sqrt(qd) / .62, s.tvc * .8, 1) * (st and (vector and .7 or .34) or 1); local gl = (snap and 15 or lerp(s.gsafe, s.gpeak, smooth(.86, 1, c.pitch))) * (1 - .45 * self.hyp); local stiff = (1 - .28 * smooth(1.05, 1.9, Mn)) * (1 - .55 * self.hyp); local quick = s.pitch * TURN * bite * (snap and 1.9 or 1)
	local ask, full = clamp(c.pitch, -.45, 1) * gl * GRAV / max(slope, 1), hold * .97 - trim; local angle = clamp(ask, -aMax * .4, max(full, .02)); local path = clamp(slope * aoa, -gl * GRAV * .4, gl * GRAV) * TURN / max(sp, 70)
	self.turnA = min(gl * GRAV, slope * aMax * .97) * PS * TURN; self.bend = self.turnA / max(real, 100)
	local R = c.roll * s.roll * TURN * (you and 1.15 or 1) * (1 - .5 * clamp(aabs / aMax, 0, 1)) * bite * stiff -- the roll is about the flight path, so a rolling jet at high alpha does not skid
	local wx, wy, wz; local torn = self.wing ~= 0
	if dying then wx = torn and .35 * sin(self.age * 1.7) - .3 or -.18; wz = -self.spin * bite; wy = torn and -self.wing * .55 + self.tumble or -c.yaw * s.yaw * bite
	else wx = clamp(path + (angle - aoa) * min(3.4, s.resp * .42) * TURN, -quick * .8, quick); wz = -R * cos(aoa); wy = -c.yaw * s.yaw * bite - R * sin(clamp(aoa, -.7, .7)) * .8 end
	local resp = snap and 13 or s.resp * TURN * (you and 1.35 or 1) * (1 - .62 * self.hyp); local rollResp = resp + 1.5
	if not post and not dying and self.off > 5 then local x = cross(D, N) / real; local m = x.Magnitude; if m > .55 then x = x * (.55 / m) end; x = self.rot:VectorToObjectSpace(x); wx = wx + x.X; wy = wy + x.Y end
	if st then
		local k, t = vector and .35 or 1, self.stallT; wx = wx * (vector and .75 or .3) - (vector and .18 or .42) * clamp(.35 + aabs / aMax, 0, 1.4) * (self.up.Y > -.2 and 1 or .4)
		local vane = (vector and .7 or 1.5) * clamp(sp / 90, .4, 1.6); wx = wx + clamp(L.Y / real, -.8, .8) * vane; wy = wy - clamp(L.X / real, -.8, .8) * vane -- tail feathers: it swings round to face the wind
		wz = wz + (sin(t * 6.3) * .8 + self.wingDrop * 1.5 * exp(-t * 1.3)) * k; wy = wy + sin(t * 3.1 + 1) * .22 * k
	end
	local fall = (post or dying or self.off < 7) and 0 or smooth(1.42, .95, sp / vs) * (vector and .7 or 1.15)
	if fall > .01 then local x = self.rot:VectorToObjectSpace(-UP); wx = wx + (x.Y - .3) * fall; wy = wy - x.X * fall end -- no speed, no lift: the heavy nose falls through the horizon
	if post then -- the nose has weight: the nozzles first have to get it moving, then to catch it again at the top
		sx.pt = sx.pt + dt; resp = 15; local jam, a = smooth(.5, 1.3, aoa), self.age; local want, swing
		if sx.phase == 0 then want = min(sx.rate, sqrt(max(0, 2 * 11 * (sx.top - aoa)))); swing = sx.rate * 4.2; if aoa > sx.top - .10 or sx.pt > 1.5 then sx.phase = 1; sx.pt = 0 end
		elseif sx.phase == 1 then want = -.25; swing = 12; if sx.pt > .26 then sx.phase = 2; sx.pt = 0 end
		else want = -min(2.8, sqrt(max(.02, 2 * 7 * (aoa + .06)))); swing = sx.pt < .5 and 6.5 or 14; if aoa < .03 or sx.pt > 2.2 then sx.t = 0 end end
		sx.w = sx.w + clamp(want - sx.w, -swing * dt, swing * dt); wx = sx.w; local k = sx.phase == 2 and .55 * (1 - jam) or .12
		wz = wz * k + (sin(a * 6.1) * .42 + sin(a * 10.7 + 1) * .22) * jam; wy = wy * k + sin(a * 3.7 + 2) * .17 * jam
		sx.dir = Core.toward(sx.dir, D, damp(4, dt)); if you then G.shake = max(G.shake, (.25 + .55 * jam) * clamp(qd * 1.6, .35, 1)) end
	end
	local o, kr = self.omega, damp(resp, dt); o = V3(o.X + (wx - o.X) * kr, o.Y + (wy - o.Y) * kr, o.Z + (wz - o.Z) * damp(rollResp, dt)); self.omega = o
	local w = o.Magnitude; if w > 1e-5 then self.rot = (self.rot * CFrame.fromAxisAngle(o / w, w * dt)):Orthonormalize() end; self:axes()
	-- forces, as accelerations
	local al = aoa + trim; local aa = abs(al); if not post and aa > aMax then al = Core.sign(al) * aMax * max(.26, 1 - (aa - aMax) * 2.6) end; if st then al = al * .72 end
	local gm = (snap and 15 or s.gpeak * 1.03) * GRAV; local plate = post and min(qd * 105, gm) * sin(aoa) or 0; local drop = post and sx.phase == 2 and .4 * smooth(0, .4, sx.pt) * (1 - low) or 0
	local lift = post and plate * cos(aoa) * (.42 - drop) or clamp(slope * al, -gm * .4, gm) * (torn and .10 or dying and .45 or 1 - self.mush * .7); local n, load = lift / GRAV, smooth(.70, 1, aa / aMax)
	local acc = unit(cross(self.right, D)) * (lift * PS * TURN) - self.right * (clamp(beta * slope * .45, -40, 40) * PS)
	local wave = lerp(lerp(.6, self.peak, smooth(.88, 1.05, Mn)), 1, smooth(1.2, s.vmax / MACH, Mn)); local induced = s.ki * .6 * n * n / max(qd, .14) * (snap and .4 or 1) * (1 + 1.6 * load) -- the price of lift
	local drag = self.cd0 * wave * (s.swing and 1 + .55 * (1 - sw) * smooth(.4, .75, Mn) or 1) * qd + induced + ((not post and aa > aMax) and 60 * qd * (aa - aMax) or 0) + (c.brake and 7 * qd + 1 or 0) + (torn and 3.4 * qd or 0)
	if post and sp > 78 then acc = acc - D * (plate * sin(aoa) * PS * .5 + real * .78 * sin(aoa) ^ 2) end
	local ab = (c.boost or dash) and not dying; local dry = c.thr == nil and clamp(self.cd0 * wave * qd + (c.speed - sp) * .35, s.idle, self.mil) or s.idle + (self.mil - s.idle) * (c.thr or 0); local thrust = dying and 1 or ab and s.ab or c.brake and s.idle or dry; self.power = thrust / s.ab
	-- the scramjet: past full throttle it takes over and pushes evenly all the way to Mach 10 in about ten seconds
	local free = 1
	if s.hyper then
		local hy, c0 = s.hyper, real / max(self:mach(), .01); local m0, m1, lit = hy.from * c0, hy.top * c0, ab and not post and not self.stall
		self.ram = clamp(self.ram + ((lit and real > hy.on * c0) and dt / 1.1 or -dt * 2), 0, 1); self.hyp = dying and 0 or clamp((real - m0) / (m1 - m0), 0, 1); local over = max(self.ram, smooth(m0, m0 * 1.06, real)); free = 1 - over
		if over > 0 then acc = acc + D * (over * (lit and (m1 - m0) / 9 * PUSH * self.ram * clamp((m1 - real) / (60 * c0 / 330) / 3, -1, 1) or -max(real - m0, 0) * (c.brake and .62 or .40) - (real > m0 and 22 or 0))) end
		if you and (self.hyp > .004 or self.ram > .1) then G.shake = max(G.shake, .16 * self.ram + .62 * smooth(0, .9, self.hyp) * (.55 + .45 * self.ram)) end
	end
	local pull = free * thrust * ((s.hyper and ab) and 1.35 or 1) * (dash and 1.7 or (self.quietT > 0 and s.ability.id == "ambush") and 1.3 or 1) * rho ^ .72 * (post and .66 - drop or 1); if PUSH > 1 and not post and not dying then acc = acc + D * (max(0, pull * self.fwd:Dot(D) - drag * free) * (PUSH - 1) * PS) end -- only what is left over after the drag counts more, so top speeds stay
	acc = acc - D * (drag * PS * free) + self.fwd * (pull * PS) - UP * (GRAV * PS) -- height is energy: a climb spends speed, a dive buys it back
	if dying then local h = exp(-dt * .10); v = V3(v.X * h, v.Y, v.Z * h); if torn and v.Y > -20 then acc = acc - UP * 5 end end
	self.vel = v + acc * dt; self.pos = self.pos + self.vel * dt
	self.acc = self.acc + (acc:Dot(D) - self.acc) * damp(4, dt); self.speed = real; self.aoa = aoa; local felt = post and plate / GRAV * .95 + .5 or held + (n - slope * trim / GRAV) * .92; self.g = self.g + (clamp(felt, -9, 16) - self.g) * damp(7, dt)
	self.heat = self.heat + ((s.noAB and .2 + self.power * .35 or (ab or snap) and 1 or .08 + self.power * .72) - self.heat) * damp(ab and 5 or 2.6, dt)
	if post then self.mush = 1 - low else self.mush = max(0, self.mush - dt * .9) end
	if sx then sx.t = sx.t - dt; if sx.t <= 0 then self.special = nil end end
end
--- Vertical flight on the lift fan. c.hv: turn, move (forward +) and climb, each -1 to 1.
function A:hoverFlight(dt)
	local c, v = self.ctl, self.vel; local h = c.hv or { turn = 0, move = 0, climb = 0 }; local floor_ = World.deckAt(self.pos.X, self.pos.Z); local feet = self.feet; local agl = self.pos.Y - floor_ - feet
	self.hoverHead = self.hoverHead - h.turn * .85 * dt; local sn, cs = sin(self.hoverHead), cos(self.hoverHead); local d, x = V3(-sn, 0, -cs), V3(cs, 0, -sn); local out, vf, vsd = not self.hovering, v:Dot(d), v:Dot(x); local want = out and 130 * PS or h.move > 0 and h.move * 62 or h.move * 16
	local af, as = clamp((want - vf) * .7, -7.5 - max(0, vf - 60) * .16, out and 24 or 9), clamp(-vsd * .9, -6, 6); local climb = out and 5 or h.climb > 0 and h.climb * 22 or h.climb * max(3, min(16, agl * .35 + 1.5)); local av = clamp((climb - v.Y) * 1.8, -7, 8); local p = self.pos
	if self.landed and h.climb < .15 and not out then v = ZERO; p = V3(p.X, floor_ + feet, p.Z) else self.landed = false; v = v + d * (af * dt) + x * (as * dt) + UP * (av * dt); p = p + v * dt end
	self.pos, self.vel = p, v
	if p.Y <= floor_ + feet + .02 and v.Y <= .01 and not self.landed then
		if waterAt(p.X, p.Z) or -v.Y > 7.5 or sqrt(vf * vf + vsd * vsd) > 16 then return self:crash(floor_) end
		self.pos = V3(p.X, floor_ + feet, p.Z); if h.climb <= .15 then self.landed = true; self.vel = ZERO; if self.isPlayer then say("LANDED", "good") end else self.vel = V3(v.X, max(v.Y, 0), v.Z) end
	end
	local tilt = self.landed and 0 or clamp(-af * .028, -.24, .20); local lean = self.landed and 0 or clamp(-as * .02 - h.turn * max(vf, 0) * .004, -.3, .3)
	self.rot = self.rot:Lerp(CFrame.fromEulerAnglesYXZ(tilt, self.hoverHead, lean), damp(3.2, dt)); self:axes(); self.omega = ZERO
	self.speed = max(self.vel.Magnitude, .01); self.aoa = 0; self.stall = false; self.g = self.g + (1 + av / GRAV - self.g) * damp(5, dt); self.power = .8; self.heat = self.heat + ((self.landed and .3 or .72) - self.heat) * damp(2, dt)
	if out and vf > 88 * PS then self.hover = 0; return end
	if self.isPlayer then if self.landed then self.hp = min(self.maxHp, self.hp + self.maxHp * .10 * dt); for _, w in ipairs(self.weapons) do w.idle = w.idle + dt * 3 end end; G.shake = max(G.shake, .05) end
end
local TIMERS = { "shield", "cmT", "wasHit", "abilityCd", "dodgeCd", "slip", "cueT", "scanT", "quietT", "jamT", "swatT", "bayT" }
function A:update(dt)
	if not self.alive then return end; local vt = self.spec.ability.id == "vtol"
	if vt then self.hover = clamp(self.hover + (self.hovering and dt / 2.4 or self:ias() > 88 and -dt / 1.6 or 0), 0, 1) end
	self.off = self.off + dt
	if self.rwy then self:taxi(dt) elseif vt and (self.hovering or self.hover > 0) and self.dying <= 0 then self:hoverFlight(dt); if not self.alive then return end
	else local n = max(1, math.ceil(dt / .022)); for _ = 1, n do self:physics(dt / n) end end
	for _, k in ipairs(TIMERS) do if self[k] > 0 then self[k] = max(0, self[k] - dt) end end; self.sat = max(0, self.sat - dt * .42); self.age = self.age + dt
	if self.spec.swing then local d = self.special and self.special.id == "dash"; local w = d and 1 or (self.rwy or self.off < 9 or self.dying > 0) and 0 or smooth(.82, 1.22, self:mach()); self.sweep = self.sweep + clamp(w - self.sweep, -dt * .45, dt * (d and 1.6 or .45)) end
	if self.special and self.special.id == "dash" then self.special.cm = self.special.cm - dt; if self.special.cm < 0 then self.special.cm = 1.5; G.weapons.curtain(self, 12) end end
	if self.isPlayer then self:strain(dt) end
	local p = self.pos; local ground = surfaceAt(p.X, p.Z); local lowH = p.Y - ground
	local down = self.rwy or (self.off < 6 and lowH < 26) or (self.hover > .35 and lowH < 90); self.gearK = clamp(self.gearK + (down and dt / 1.8 or -dt / 2.4), 0, 1)
	local rolling = self.off < 6 and self.gearK > .3
	if rolling and not self.rwy and lowH < self.feet and not waterAt(p.X, p.Z) then self.pos = V3(p.X, ground + self.feet, p.Z); if self.vel.Y < 1 then self.vel = V3(self.vel.X, 1, self.vel.Z) end end
	if not self.rwy and not rolling and self.pos.Y < ground + (self.hover > 0 and 0 or 3) then return self:crash(ground) end
	if World.hitsBuilding(self.pos, 2) and not self.rwy then return self:crash(self.pos.Y) end
	if self.dying <= 0 and not self.rwy and G.weapons then G.weapons.guard(self, dt) end
	if self.dying > 0 then self.dying = self.dying - dt; if self.dying <= 0 then self:destroy() end end
end
--- What G does to the crew: pulling hard for seconds on end drains the picture of colour. It clears when you ease off.
function A:strain(dt)
	local s, g = self.spec, self.g; self.calm = self.calm + dt; if self.calm > 8 then self.hp = min(self.maxHp, self.hp + self.maxHp * .02 * dt) end
	self.gStrain = clamp(self.gStrain + (g > 7 and min(.16, .05 + (g - 7) * .035) or -.6) * dt, 0, 1); self.tunnel = smooth(.30, 1, self.gStrain); local m = self:mach()
	local buffet = clamp((abs(self.aoa) / s.aMax - .7) * .4, 0, .2) * clamp(self:ias() / 200, .2, 1) + clamp((g - 7) * .015, 0, .06) + (self.ctl.boost and .05 or 0) + (self.stall and .42 or 0) + smooth(.94, 1, m) * smooth(1.07, 1, m) * .22; if buffet > .02 then G.shake = max(G.shake, buffet) end
	if (self.wasM or 0) < 1 and m >= 1 and G.time > (self.sb or 0) then self.sb = G.time + 9; G.audio.sonic(); G.shake = max(G.shake, .9) end; self.wasM = m
end
--- A missile took a wing. The jet rolls towards the missing side and falls until it hits the ground.
function A:loseWing(side, src)
	if not self.alive or self.wing ~= 0 or self.shield > 0 then return false end; if src then self.hitBy = src end; self.wing = side; self.dying = 90; self.hovering = false; self.special = nil; self.hp = min(self.hp, self.maxHp * .2); self.spin = side * rand(2.6, 4.6); self.tumble = rand(-.5, .5); self.wasHit = 1
	G.fx.explode(self.pos + self.right * (side * 7), 9, { vel = self.vel }); if self.isPlayer then G.audio.tear(); say("WING GONE, NO CONTROL", "bad"); G.shake = 2 end; self:credit(); return true
end
function A:damage(n, src)
	if not self.alive or self.shield > 0 then return false end
	if self.isPlayer and G.god then self:hurtBy(n * .3, src); return true end -- the sandbox switch
	if self.isPlayer then n = n * (.34 + .08 * (G.mission and G.mission.tier or 4)) end; self.hp = self.hp - n; self:hurtBy(n, src); if self.dying > 0 then return true end
	if self.hp <= 0 then self:credit(); local r = math.random(); if r < .4 then self:destroy() elseif r < .7 then self:loseWing(math.random() < .5 and -1 or 1, src) else self:fall(src) end end; return true
end
function A:hurtBy(n, src) self.wasHit = .5; self.calm = 0; if src then self.hitBy = src end; if self.isPlayer then G.hurt = min(1, G.hurt + n / 45); G.shake = max(G.shake, min(1.4, n / 34)); G.audio.hit(n) end end
function A:fall(src) if self.dying > 0 then return end; if src then self.hitBy = src end; self:credit(); self.dying = 90; self.spin = rand(-3, 3); self.special = nil; self.hovering = false; G.fx.explode(self.pos, 13, { vel = self.vel }); if self.isPlayer then say("ON FIRE, NO CONTROL", "bad"); G.shake = 1.6 end end
function A:credit() local s = self.hitBy; if self.credited then return end; self.credited = true; if self.isPlayer then say("SHOT DOWN BY " .. (s and s.label or "GROUND FIRE"), "bad") end; if G.mission then G.mission:killed(self, s) end end
function A:crash(y)
	self.pos = V3(self.pos.X, y + 3, self.pos.Z); if self.isPlayer and self.hp > 0 then say(waterAt(self.pos.X, self.pos.Z) and "CRASHED INTO THE WATER" or "IMPACT WITH TERRAIN", "bad") end
	if not self.credited and (self.wasHit > 0 or not self.isPlayer) then self:credit() end; self:destroy(true)
end
function A:destroy(ground)
	if not self.alive then return end; self.alive = false; self.hp = 0; (G.blast or G.fx.explode)(self.pos, ground and 34 or 25, { vel = not ground and self.vel or nil, ground = ground, jet = true, mine = self.hitBy and self.hitBy.isPlayer or self.isPlayer }); if ground then G.fx.column(self.pos, 12, 40) end; if self.isPlayer and G.onPlayerDown then G.onPlayerDown() end
end

--- Autopilot shared by the aim circle and the AI: rolls the lift vector onto a world direction and pulls.
local CRISP, EARLY = TURN > 1 and 1.5 or 1, TURN > 1 and 2 or 1 -- a quicker jet may also be flown with a firmer hand
function M.steer(p, dir, gain, carry)
	gain = (gain or 1) * CRISP; local L = p.rot:VectorToObjectSpace(dir); local off, c = math.acos(clamp(-L.Z, -1, 1)), p.ctl; local N = p.rot:VectorToObjectSpace(p.sag) * -(carry or 1)
	local want = max(min(1, off * 3.4 * gain) * p.turnA, 1); local k = sqrt(L.X * L.X + L.Y * L.Y) / want -- the lift has to hold the jet up as well as turn it
	local bank, turn, agg = atan2(p.right.Y, p.up.Y), atan2(L.X + N.X * k, L.Y + N.Y * k + .06 + (L.Y > 0 and .05 or 0)), clamp((off - .015 / EARLY) / (.13 / EARLY), 0, 1); local level = abs(p.fwd.Y) > .94 and 0 or bank
	c.roll = clamp((level * (1 - agg) + turn * agg) * 1.8 * gain + p.omega.Z * .17, -1, 1); local el = L.Z < 0 and atan2(L.Y, -L.Z) or 1.5; local align = agg > .6 and clamp(cos(turn) * 1.2, .06, 1) or 1
	c.over = clamp((el * 3.4 * align * gain - 1.4) / .3, 0, 1); c.pitch = clamp((el * 3.4 * align - p.omega.X * .35) * gain + clamp(N.Y / max(p.turnA, 20), -.1, .5), -.65, 1); c.yaw = clamp(atan2(L.X, max(-L.Z, .2)) * 2.2, -1, 1) * (1 - agg * .6); return off
end
function M.outOfBounds(p, fast) return World.reach(p) > WORLD.limit * (fast and 1.25 or 1) or p.Y > WORLD.ceiling * (fast and 1.7 or 1) end
--- How far away `p` can lock `t` with weapon `w`. Stealth shrinks radar range; infrared seekers see hot tails further and cold noses less.
function M.lockRange(p, w, t)
	if w.cls == "ground" then return w.range end
	if w.cls == "ir" then if not t.fwd then return w.range * (t.strategic and .8 or .7) end; local tail = unit(t.pos - p.pos):Dot(t.fwd); return w.range * clamp(.5 + t.heat * .4 + tail * .22, .4, 1.15) * (1 + t.hyp * 1.5) * (t.spec.dark and .6 or 1) * (t.quietT > 0 and .5 or 1) end
	local r = w.range * min(1.25, p.spec.radar * (p.scanT > 0 and 1.4 or 1)); if not t.spec then return min(w.range, r * (t.strategic and .8 or .5)) end; return min(w.range * 1.15, r * min(1.1, Sensors.signature(t, p.pos) * 1.25))
end
return M
