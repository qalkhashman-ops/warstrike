-- Turns input into flight commands, manages locks, warnings and the chase camera. Port of js/entities/player.js.
-- The crosshair is the nose of the jet and never leaves the centre of the screen. A swipe moves the aim circle; the jet banks and pulls until the nose gets there.
local Core = require(script.Parent.Core)
local Data = require(script.Parent.Data)
local World = require(script.Parent.World)
local Sensors = require(script.Parent.Sensors)
local Air = require(script.Parent.Aircraft)
local Weapons = require(script.Parent.Weapons)
local G, clamp, damp, lerp, say, unit, angle, toward, enemiesOf = Core.G, Core.clamp, Core.damp, Core.lerp, Core.say, Core.unit, Core.angle, Core.toward, Core.enemiesOf
local V3, UP = Vector3.new, Vector3.new(0, 1, 0); local sin, cos, tan, atan2, abs, min, max, sqrt = math.sin, math.cos, math.tan, math.atan2, math.abs, math.min, math.max, math.sqrt
local WEAPONS, surfaceAt, knows, lockRange = Data.WEAPONS, World.surfaceAt, Sensors.knows, Air.lockRange
local LET_GO, CIRCLE = .10, .50 -- after a swipe the circle springs back this close to the nose; how far it can go, in radians
local P = { view = 0 }; P.__index = P
local function flat(v) return unit(V3(v.X, 0, v.Z)) end
function P.new() local pl = setmetatable({ aim = V3(0, 0, -1), lag = V3(0, 0, -1), camDir = V3(0, 0, -1), camUp = UP, tilt = UP, heave = 0, ox = 0, oy = 0, slot = 1, lock = 0, fov = 60, threats = {}, deadT = 0, thr = .7, eyeT = 0, asK = 0, saveT = 0, noLock = 0, why = "", oob = 0, sink = 99, sinkS = 99, sinkT = 0, losT = 0, findT = 0, flashT = 0, rwr = 0, tti = 99, view = 0, cf = CFrame.new() }, P); G.pl = pl; return pl end
function P:deploy(id, loadout, at)
	self:remove(); local p = Air.Aircraft.new(id, 0, true, loadout); self.p = p; G.player = p; p.label = "YOU"; table.insert(G.aircraft, 1, p); if at.rwy then p:spawnGround(at.rwy) else p:spawn(at.pos, at.dir, at.speed) end
	self.aim, self.lag, self.camDir, self.eye, self.camUp, self.tilt = p.fwd, p.fwd, p.fwd, p.fwd, UP, UP; self.slot = 1; self.lock = 0; self.target = nil; self.deadT = 0; self.oob = 0; self.ox = 0; self.oy = 0; self.sink = 99; self.sinkS = 99; self.thr = at.rwy and 0 or .75; self.gunT = nil; self.lead = nil; self.impact = nil; self.judge = nil; self.dist2 = nil; self.eyeT = 0; self.climb = false; self.rwr = 0; self.threats = {}; self:cam(0, true)
end
function P:remove() if not self.p then return end; self.p.alive = false; for i, a in ipairs(G.aircraft) do if a == self.p then table.remove(G.aircraft, i); break end end; self.p = nil; G.player = nil end
function P:weapon() return WEAPONS[self.p.weapons[self.slot].id] end
local function dead(v, z) return abs(v) < z and 0 or (v - Core.sign(v) * z) / (1 - z) end
--- a: drag, dx, dy (finger), mx, my (mouse), stickX, stickY, pitch, roll, yaw (keys), all merged by the input script.
function P:steerInput(dt, a)
	local p = self.p; local c, sx = p.ctl, p.special; local R = unit(self.camDir:Cross(self.camUp)); local U2 = unit(R:Cross(self.camDir)); local k, stick = self.fov * .01745 / (a.height or 800) * (G.settings.sens or 1), a.stickX ~= 0 or a.stickY ~= 0; local touch, mouse = a.touch, a.mx ~= 0 or a.my ~= 0
	local function place() local l = sqrt(self.ox ^ 2 + self.oy ^ 2); if l > CIRCLE then self.ox = self.ox * CIRCLE / l; self.oy = self.oy * CIRCLE / l end; self.aim = unit(self.camDir + R * tan(self.ox) + U2 * tan(self.oy)) end
	local function read() local z = max(self.aim:Dot(self.camDir), .05); self.ox = atan2(self.aim:Dot(R), z); self.oy = atan2(self.aim:Dot(U2), z) end
	if p.rwy or p.hovering then -- on the wheels or in the hover the circle is a lever
		if stick then self.ox = a.stickX * CIRCLE; self.oy = -a.stickY * CIRCLE elseif a.drag or mouse then self.ox = self.ox + (a.drag and a.dx or a.mx) * k * 1.5; self.oy = self.oy - (a.drag and a.dy or a.my) * k * 1.5 end
		if not a.drag and not stick then local f = 1 - damp(mouse and 0 or touch and 7 or 1.5, dt); self.ox = self.ox * f; self.oy = self.oy * f end; if p.rwy then self.oy = max(self.oy, -.06) end; place()
		if p.rwy then c.steer = clamp(dead(self.ox / CIRCLE, .06) + a.roll + a.yaw, -1, 1); c.pull = clamp(dead(self.oy / CIRCLE, .06) * 2.4 + max(0, a.pitch), 0, 1); c.pitch = c.pull; c.roll = 0; c.yaw = c.steer
		else local u = self.thr * 2 - 1; c.hv = { turn = clamp(dead(self.ox / CIRCLE, .09) + a.roll, -1, 1), move = a.brake and 0 or clamp(dead(self.oy / CIRCLE, .09) - a.pitch, -1, 1), climb = abs(u) < .14 and 0 or (u - Core.sign(u) * .14) / .86 }; c.pitch = 0; c.roll = 0 end
		self.dragging = a.drag; return
	end
	local manual = a.pitch ~= 0 or a.roll ~= 0; if p.off < 5 and p.dying <= 0 then if stick or a.drag or mouse or manual then if p.off > .5 then self.climb = false end elseif p.off < .1 then self.climb = true end else self.climb = false end -- hands off after take-off: climb away straight ahead
	if self.climb then self.aim = toward(self.aim, unit(flat(p.fwd) + UP * .20), damp(5, dt)); read()
	elseif stick then self.ox = a.stickX * CIRCLE; self.oy = -a.stickY * CIRCLE; place()
	elseif a.drag then if not self.dragging then read() end; self.ox = self.ox + a.dx * k * 1.5; self.oy = self.oy - a.dy * k * 1.5; place()
	elseif mouse then read(); self.ox = self.ox + a.mx * k * .9; self.oy = self.oy - a.my * k * .9; place()
	elseif sx and sx.dir then read() -- the circle waits where you were going
	else local an, mx = angle(self.aim, p.fwd), touch and LET_GO or .95; if an > mx then self.aim = toward(self.aim, p.fwd, (1 - mx / an) * (touch and damp(17, dt) or 1)) end; read() end
	self.dragging = a.drag
	if manual then c.over = a.pitch > .5 and 1 or 0; c.pitch = c.pitch + (a.pitch - c.pitch) * damp(10, dt); c.roll = c.roll + (a.roll - c.roll) * damp(10, dt); if not (sx and sx.dir) then self.aim = toward(self.aim, p.fwd, damp(9, dt)) end else self:assist(dt, a); Air.steer(p, self.aim, 1.12) end
	if a.yaw ~= 0 then c.yaw = a.yaw elseif manual then c.yaw = 0 end
	if G.settings.gcas ~= false and self.sink < .35 and p.dying <= 0 and not sx then local w = unit(flat(p.fwd) + UP * .75); Air.steer(p, w, 1.5); c.over = 1; self.saveT = .5; self.aim = toward(self.aim, w, damp(6, dt)) else self.saveT = max(0, self.saveT - dt) end -- automatic pull-up
end
--- Gun help: once the gun circle shows, the nose drifts onto it by itself, harder while the trigger is held, and lets go when you steer elsewhere.
function P:assist(dt, a)
	local p, L = self.p, self.lead; local t, q = self.gunT or (a.gun and self.target or nil), G.settings.aim or .6; if q == 0 or not L or not t or p.special or (t.kind == "ground" and (not a.gun or self.sink < 1.4)) then self.asT = nil; self.asK = 0; return end
	if self.asT ~= t then self.asT = t; self.asL = L; self.asR = V3() end; if dt > 0 then self.asR = self.asR + ((L - self.asL) / dt - self.asR) * damp(9, dt); self.asL = L end; local v = unit(L + self.asR * .17) -- where the circle will be when the nose gets there
	local hold = a.gun and 1 or .62; local reach = (.20 + .34 * hold) * min(1.25, q); local want = min(.94, q * hold) * clamp((reach - angle(v, p.fwd)) / (reach * .5), 0, 1) * clamp((.60 - angle(v, self.aim)) / .28, 0, 1); self.asK = self.asK + (want - self.asK) * damp(9, dt); if self.asK > .01 then self.aim = toward(self.aim, v, self.asK) end
end
local function why(self, text, t) self.why = text; self.noLock = t or .8; G.audio.no() end
function P:update(dt, a)
	local p = self.p; local c = p.ctl; if not p.alive then self.deadT = self.deadT + dt; return end; self:steerInput(dt, a); if p.dying > 0 then self.lead = nil; self.target = nil; self.threats = {}; self.rwr = 0; p:update(dt); return end
	if a.thrSet then self.thr = a.thrSet end; self.thr = clamp(self.thr + a.thr * dt * .7, 0, 1); c.boost = (a.boost or a.burner) and not p.spec.dark or false; c.brake = a.brake and not c.boost or false; c.thr = self.thr; local armed = not p.rwy
	if p.spec.hyper then local on = p.ram > .5; if on and not self.wasRam then say("SCRAMJET LIT", "warn"); G.audio.sonic() end; self.wasRam = on or (p.ram > 0 and self.wasRam) end
	if armed and a.ability and p.spec.ability.id ~= "none" then local r = p:useAbility(); if r then if r ~= "" then say(r, "warn") end else local v = p.spec.ability.id == "vtol"; if v then self.thr = p.hovering and .5 or 1; self.ox = 0; self.oy = 0; self.aim = p.fwd; if G.onThrottle then G.onThrottle(self.thr, false) end end; say(v and (p.hovering and "HOVER MODE" or "WINGBORNE FLIGHT") or p.spec.ability.name, "good") end end
	if armed and a.dodge and p.spec.tvc > .5 then local r = p:dodge(); if r then if r ~= "" then why(self, r) end else self.aim = p.fwd; self.ox = 0; self.oy = 0; G.audio.whoosh() end end
	if Air.outOfBounds(p.pos, p.spec.hyper) then self.oob = self.oob + dt; if self.oob > 6 then local hi = p.pos.Y > Data.WORLD.ceiling; self.aim = toward(self.aim, unit(flat(-p.pos) + UP * (hi and -.4 or 0)), damp(1.6, dt)) end else self.oob = 0 end
	local n = #p.weapons; if a.slot and a.slot <= n then if a.slot == self.slot then self:smartLock() else self:swap(a.slot) end end; if a.next then self:swap(self.slot % n + 1) end; if a.target then self:smartLock() end
	self:track(dt); local w = self:weapon(); self:gunSight()
	if a.gun and armed then if not p.spec.gun then why(self, "THIS JET HAS NO GUN") else local aim; if self.lead and angle(self.lead, p.fwd) < .034 + .066 * (G.settings.aim or .6) then aim = self.lead end; Weapons.gun(p, dt, aim) end end
	self:fall(w); local salvo = p.spec.salvo and w.kind == "air"; local multi, locked = w.multi or salvo or (p.spec.multi and w.type == "bomb"), self.lock >= 1 and self.target ~= nil; self.noLock = max(0, self.noLock - dt)
	if armed then
		if w.dumb then if a.fire then Weapons.fire(p, self.slot, w.g > 0 and locked and self.target or nil) end
		elseif a.firePress or (a.fire and multi and locked and not (salvo and self:chased(self.target))) then
			if p.weapons[self.slot].n < 1 then if a.firePress then why(self, "RELOADING") end elseif locked then if Weapons.fire(p, self.slot, self.target) and multi then self:ripple(w) end elseif a.firePress then why(self, not self.target and "NO TARGET" or not self.inRange and "OUT OF RANGE" or not self.sight and "NO LINE OF SIGHT" or "NOT LOCKED", 1) end
		end
		if a.flare then local r = Weapons.flare(p); if type(r) == "table" then r.till = G.time + 2.6; self.judge = r elseif r then self.judge = nil end end
	end
	if a.view then self.view = (self.view + 1) % 3 end; self.look = a.look; p:update(dt); if not p.alive then return end; Weapons.cool(p, dt); Weapons.reload(p, dt); self:warnings(dt, w)
end
--- Where an unguided bomb would land if it left now.
function P:fall(w) if w.type ~= "bomb" or not w.dumb or self.p.rwy then self.impact = nil; return end; local p = self.p; local v, q = p.vel - p.up * 7, p.pos; for i = 1, 150 do v = v - UP * ((i < 2 and 13 or 9.8) * .3); local s = v.Magnitude; if s > w.speed then v = v * ((s + (w.speed - s) * .3) / s) end; q = q + v * .3; local g = surfaceAt(q.X, q.Z); if q.Y < g then q = V3(q.X, g, q.Z); break end end; self.impact = q end
function P:warnings(dt, w)
	local p, tti = self.p, 99; self.threats = {}
	for _, m in ipairs(G.missiles) do if m.alive and m.target == p and not m.decoy and not m.strategic then local r = p.pos - m.pos; local d = max(r.Magnitude, 1); local t = d / max(60, (m.vel - p.vel):Dot(r / d)); tti = min(tti, t); table.insert(self.threats, { e = m, level = 2, tti = t }) end end
	for _, e in ipairs(G.aircraft) do local q = e.pilot; if e.alive and q and q.tgt == p and q.lock > .12 and (not q.silent or p.spec.das) then table.insert(self.threats, { e = e, level = 1 }) end end; for _, g in ipairs(G.ground) do if g.alive and g.target == p and g.lock > .1 then table.insert(self.threats, { e = g, level = 1 }) end end
	self.rwr = tti < 99 and 2 or #self.threats > 0 and 1 or 0; self.tti = tti; G.audio.rwr(self.rwr, tti); G.audio.lockTone(w.lock > 0 and self.target and self.lock or 0, w.cls)
	self.sinkT = self.sinkT - dt; if self.sinkT < 0 then self.sinkT = .08; self.sinkS = self:room() elseif self.sinkS < 9 then self.sinkS = self.sinkS - dt end; self.sink = (p.hover > 0 or p.rwy or p.off < 6) and 99 or self.sinkS; self.pull = self.sink < 2.1; if self.pull or p.stall then G.audio.caution(self.pull and "pull" or "stall") end
end
--- Seconds left before it is too late to miss the ground. It plays the rescue through for this jet, at this speed and bank.
function P:room()
	local p = self.p; local v = max(p.speed, 60); local f = p.vel / v; local fl = max(sqrt(f.X * f.X + f.Z * f.Z), .02); local fx, fz, g = f.X / fl, f.Z / fl, 9.81 * 1.53; local w, late = max(p.turnA * .88 - g * .9, g * .5) / v, .55 + math.acos(clamp(p.up.Y, -1, 1)) / (p.spec.roll * .9); local hold = clamp(p.spec.ab / 9.81 * .62 - .12, .08, .8); local top, dive = min(hold + .45 * (p:ias() / 230) ^ 2, .95), math.asin(clamp(f.Y, -1, 1))
	if p.pos.Y - surfaceAt(p.pos.X, p.pos.Z) > 400 and f.Y > .05 then local q = p.pos + p.vel * 4; if q.Y > surfaceAt(q.X, q.Z) + 60 then return 99 end end
	for _, wait in ipairs({ 0, .4, .9, 1.5, 2.3, 3.2 }) do
		local a, t = dive, wait + late; local x, z, y = p.pos.X + f.X * v * t, p.pos.Z + f.Z * v * t, p.pos.Y + f.Y * v * t - .25 * g * late * late; if y < surfaceAt(x, z) + 14 then return wait end
		for _ = 1, 7 do local s = max(.35, (top - dive) / w / 7); a = min(a + w * s, top); local d = cos(a) * v * s; x = x + fx * d; z = z + fz * d; y = y + sin(a) * v * s; if y < surfaceAt(x, z) + 14 then return wait end end
		for i = 1, 4 do local b = max(top * (1 - i * .16), hold); x = x + fx * cos(b) * v * 1.17; z = z + fz * cos(b) * v * 1.17; y = y + sin(b) * v * 1.17; if y < surfaceAt(x, z) + 14 then return wait end end
	end
	return 99
end
function P:swap(i) if i == self.slot then return end; local k = self:weapon().kind; self.slot = i; self.lock = 0; if self:weapon().kind ~= k then self.target = nil end; if not self.target then self.target = self:nearest(false) end; G.audio.click() end
--- Everything the selected weapon could be fired at, including missiles that are coming for you.
function P:candidates() local w, l = self:weapon(), {}; for _, e in ipairs(enemiesOf(0, w.kind)) do if knows(0, e) then l[#l + 1] = e end end; if w.kind == "air" then for _, m in ipairs(G.missiles) do if m.alive and not m.strategic and m.team ~= 0 and m.w.kind == "air" and m.target and (m.target.isPlayer or m.target.team == 0) then l[#l + 1] = m end end end return l end
function P:nearest(strict) local p, w = self.p, self:weapon(); local cone, b, t = max(w.cone, .9), 1e9, nil; for _, e in ipairs(self:candidates()) do local r = e.pos - p.pos; local d = r.Magnitude; local a = angle(r, p.fwd); if (e.dying or 0) <= 0 and a <= cone and d <= max(w.range * 1.6, 9000) then local reach = lockRange(p, w, e); local c = a + (d > reach and .35 + d / reach * .1 or 0) + (strict and not World.lineOfSight(p.pos, e.pos, 5) and .5 or 0); if c < b then b = c; t = e end end end return t end
--- Second tap on a weapon: lock whatever is closest to the crosshair, at once.
function P:smartLock() local p, w, t = self.p, self:weapon(), self:nearest(true); if not t then if w.lock > 0 then why(self, "NOTHING NEAR THE CROSSHAIR", 1.1) end; return end; self.target = t; local r = t.pos - p.pos; self.lock = (r.Magnitude < lockRange(p, w, t) and angle(r, p.fwd) < w.cone and World.lineOfSight(p.pos, t.pos, 5)) and 1 or .35; self.flashT = .35; G.audio.click() end
--- After a salvo round, move on to the nearest target that has none on its way, keeping the lock.
function P:ripple(w) local p, busy, b, t = self.p, {}, 1e9, nil; for _, m in ipairs(G.missiles) do if m.owner == p and m.target then busy[m.target] = true end end; for _, e in ipairs(enemiesOf(0, w.kind)) do local r = e.pos - p.pos; if not busy[e] and r.Magnitude < w.range and angle(r, p.fwd) < w.cone and (w.kind ~= "air" or ((e.dying or 0) <= 0 and knows(0, e))) then local k = (e.pos - self.target.pos).Magnitude; if k < b then b = k; t = e end end end; if t then self.target = t end end
function P:chased(t) for _, m in ipairs(G.missiles) do if m.alive and m.target == t and m.owner == self.p then return true end end return false end
function P:track(dt)
	local p, w, t = self.p, self:weapon(), self.target; self.flashT = max(0, self.flashT - dt); if t and (not t.alive or not knows(0, t) or (t.pos - p.pos).Magnitude > 48000) then self.target = nil; self.lock = 0 end; if not self.target then self.findT = self.findT - dt; if self.findT < 0 then self.findT = .4; self.target = self:nearest(true) end end
	t = self.target; if not t or w.lock == 0 then self.lock = 0; self.inRange = t ~= nil and (t.pos - p.pos).Magnitude < w.range; return end; local r = t.pos - p.pos; self.reach = lockRange(p, w, t); self.dist = r.Magnitude; self.inRange = self.dist < self.reach; self.losT = self.losT - dt; if self.losT < 0 or self.sightOf ~= t then self.losT = .25; self.sightOf = t; self.sight = World.lineOfSight(p.pos, t.pos, 5) end
	local ok = self.inRange and self.sight and angle(r, p.fwd) < w.cone; self.lock = clamp(self.lock + (ok and dt / w.lock * (p.spec.track or 1) * (p.scanT > 0 and 1.8 or 1) or -dt * (self.sight and 1.2 or 2.5)), 0, 1)
end
--- Gun sight, separate from the missile target: the nearest enemy inside cannon range, and the direction the nose must point to hit it.
function P:gunSight()
	self.lead = nil; self.gunT = nil; local p, w = self.p, self:weapon(); if not p.spec.gun and w.type ~= "rocket" then return end; local mx, best, rk = p.spec.gun and p.spec.gun.reach or 2400 + 4200 * p.hyp, 1e9, w.type == "rocket"; self.gunMax = mx
	for _, e in ipairs(enemiesOf(0, "air")) do local r = e.pos - p.pos; local d = r.Magnitude; if d < mx and knows(0, e) then local an = angle(r, p.fwd); local k = d * (1 + an * 2.5) * (e == self.asT and .6 or 1) * ((e.dying or 0) > 0 and 5 or 1); if an < .8 and k < best then best = k; self.gunT = e end end end
	local t = self.gunT; if not t then local g = self.target; if g and g.kind == "ground" and (g.pos - p.pos).Magnitude < max(3200, mx) then t = g else return end end; local ground = t.kind == "ground"; local s = rk and ground and w.speed * .97 or p.spec.gun and p.spec.gun.speed or 1000; local d = (t.pos - p.pos).Magnitude; local tt, l = d / s, nil
	for _ = 1, 4 do l = t.pos - p.pos; if t.vel then l = l + t.vel * tt end; if not rk or not ground then l = l - p.vel * tt end; tt = l.Magnitude / s end; if not (p.spec.gun and p.spec.gun.laser) or rk then l = l + UP * (4.9 * tt * tt) end; self.gunD = d; self.lead = unit(l)
end
--- The chase camera. Sets self.cf (in metres) and self.fov.
function P:cam(dt, snap)
	local p = self.p; if not p then return end; local post = p.special and p.special.dir; local function k(r) return snap and 1 or damp(r, dt) end
	if snap then self.eye = p.fwd elseif post then self.eyeT = 1.1; self.eye = toward(self.eye, unit(post + p.fwd * .24), damp(7, dt)) elseif self.eyeT > 0 then self.eyeT = self.eyeT - dt; self.eye = toward(self.eye, p.fwd, damp(2.5 + (1 - self.eyeT / 1.1) * 16, dt)) else self.eye = p.fwd end
	self.fov = lerp(self.fov, not p.alive and 55 or (p.hover > .3 and 60 or (p.ctl.boost and 79 or p.ctl.brake and 60 or 66) + clamp(p:ias() / 420, 0, 1.2) * 7 + p.hyp * 15), k(3)); local pos, look, up
	if not p.alive then local t = self.deadT * .22; local v = p.pos + V3(cos(t) * 150, 60, sin(t) * 150); v = V3(v.X, max(v.Y, surfaceAt(v.X, v.Z) + 25), v.Z); pos = self.cf.Position:Lerp(v, k(1.6)); look = p.pos; up = UP
	elseif p.dying > 0 then self.lag = toward(self.lag, unit(p.vel), k(1.8)); pos = p.pos - self.lag * 52 + UP * 15; look = p.pos; up = UP -- out of control: watch it from outside
	else -- carry the camera's up along with the turn, so loops stay smooth, and let it drift back to the horizon
		local nose = self.eye; self.camDir = nose; self.camUp = unit(self.camUp - nose * self.camUp:Dot(nose)); local w = UP - nose * nose.Y; if w.Magnitude > .15 then self.camUp = toward(self.camUp, unit(w), snap and 1 or damp(2.6 * clamp((.97 - abs(nose.Y)) / .3, 0, 1), dt)) end
		local lean = self.camUp + (p.up - self.camUp) * .16; lean = lean - nose * lean:Dot(nose); if lean.Magnitude > .15 then self.tilt = toward(self.tilt, unit(lean), k(4)); self.tilt = unit(self.tilt - nose * self.tilt:Dot(nose)) end; self.lag = toward(self.lag, nose, k(7)); local big = p.spec.length / 24
		if self.view == 2 then pos = p.pos + p.rot:VectorToWorldSpace(V3(0, 1.3, -p.spec.length * .27)); up = p.up; look = pos + (self.look and -p.fwd or p.fwd)
		else
			local back = (self.view == 1 and 20 or 31) * big + (p.ctl.boost and 5 or 0) + p.hyp * 9 + (post and 10 or p.special and 6 or 0) + clamp(p.acc * .07, post and -12 or -8, 7); self.dist2 = lerp(self.dist2 or back, back, k(2.4)); local d = self.look and -nose or self.lag; self.heave = lerp(self.heave, snap and 0 or clamp((p.g - 1) * .22, -1.1, 1.9) * big, k(3.2)) -- weight: a pull presses the jet down in the picture
			pos = p.pos - d * self.dist2 + self.tilt * ((self.view == 1 and 4.4 or 7) * big + self.heave); up = self.tilt; look = pos + (self.look and d or nose)
		end
	end
	local g = surfaceAt(pos.X, pos.Z) + 4; if pos.Y < g then look = look + UP * (g - pos.Y); pos = V3(pos.X, g, pos.Z) end; local cf = CFrame.lookAt(pos, look, up); local s = G.shake
	if s > .001 then local t = G.time * 38; cf = cf * CFrame.Angles((sin(t * 1.1) + sin(t * 2.3)) * s * .0055, (sin(t * 1.7 + 1) + sin(t * .9)) * s * .0055, sin(t * 1.3 + 2) * s * .009) end; G.shake = max(0, s - dt * (1.1 + s)); self.cf = cf; G.camPos = pos
end
return P
