-- The player's side of an online battle: shows the jets, missiles and ships the server tells us about, flies them smoothly between two packets, and reports our own jet.
-- Everything from the server becomes an ordinary jet, missile or ship of the simulation, so locks, warnings, radar, drawing and sound work exactly as in Sandbox.
local RS = game:GetService("ReplicatedStorage"); local WS = RS:WaitForChild("WS"); local Core, Data, World, Maps, Missions, Air, Weapons, Ground, Sensors, Net = require(WS.Core), require(WS.Data), require(WS.World), require(WS.Maps), require(WS.Missions), require(WS.Aircraft), require(WS.Weapons), require(WS.Ground), require(WS.Sensors), require(WS.Net)
local G, V3, clamp, damp, say = Core.G, Vector3.new, Core.clamp, Core.damp, Core.say; local nop = function() end
local O = { on = false, phase = nil, left = 0, board = nil, air = {}, msl = {}, gnd = {}, team = 0, people = 1, credits = 0, xp = 0 }
local event, fast, pl -- pl: the local pilot (Player)
local hits, hitT, sendT, offset, lastReport = {}, 0, 0, nil, 0
local function side(t) if t == O.team then return 0 elseif t == 0 then return O.team == 0 and 0 or O.team end return t end -- on every device its own side is side 0
local function send(...) event:FireServer(...) end
O.send = send
local function find(key) if not key then return nil end; local k, n = string.match(key, "^(%a)(%d+)$"); n = tonumber(n); if k == "a" then return O.air[n] elseif k == "m" then return O.msl[n] elseif k == "g" then return O.gnd[n] end; return nil end
--- We hit something: the server is told a few times a second.
local function report(e, n) local k = Net.key(e); if k then hits[k] = (hits[k] or 0) + n end end
local function hurtable(e) e.damage = function(self, n, src) if not self.alive or src ~= G.player or src == nil then return false end; if (self.safe or false) then return false end; report(self, n); return true end end
-- ---------- jets ----------
local function addAir(id, jet, team, label, uid, pilot, ace)
	if id == O.me then O.air[id] = pl.p; return end; if O.air[id] then O.air[id].alive = false end
	local p = Air.Aircraft.new(jet, side(team), false); p.alive = true; p.net = id; p.label = label; p.uid = uid; p.pilotName = pilot; p.ace = ace; p.pos = V3(0, -5000, 0); p:axes(); p.pilot = { lock = 0, tgt = nil, silent = false, fireT = 0, over = 0 }; p.remote = true; p.fresh = true; p.known[0] = -99; hurtable(p)
	p.struckBy = nop; p.loseWing = nop; p.fall = nop; p.destroy = nop; p.hurtBy = nop; O.air[id] = p; table.insert(G.aircraft, p)
end
local function dropAir(id) local p = O.air[id]; O.air[id] = nil; if p and p ~= pl.p then p.alive = false; for i, a in ipairs(G.aircraft) do if a == p then table.remove(G.aircraft, i); break end end end end
local function airSnap(id, t, q)
	local p = O.air[id]; if not p or not p.pilot or (p.snapT and t <= p.snapT) then return end; if p.snapT then local dt = t - p.snapT; if dt > .01 and dt < 1 then local a = (q.vel - p.sv) / dt + V3(0, 9.81, 0); p.gWant = clamp(a.Magnitude / 9.81 / Data.PACE.speed, 0, 12) end end
	p.snapT = t; p.sp, p.sv, p.sr = q.pos, q.vel, q.rot; Net.apply(p, q); p.pilot.tgt = O.air[q.tgt]; p.pilot.lock = q.lock; if p.fresh then p.fresh = false; p.pos = q.pos; p.vel = q.vel; p.rot = q.rot; p:axes() end
end
--- Carries every jet on to the present moment; small errors melt away instead of jumping.
local function flyAir(now, dt)
	for id, p in pairs(O.air) do if p.pilot and p.snapT then
		local late = clamp(now - p.snapT, 0, .6); local want = p.sp + p.sv * late; local off = want - (p.pos + p.sv * dt); p.pos = off.Magnitude > 260 and want or p.pos + p.sv * dt + off * damp(9, dt); p.vel = p.sv; p.rot = p.rot:Lerp(p.sr, damp(13, dt)); p:axes(); p.speed = math.max(p.vel.Magnitude, .01); p.age = p.age + dt; p.g = p.g + ((p.gWant or 1) - p.g) * damp(5, dt)
		local L = p.rot:VectorToObjectSpace(p.vel); p.aoa = math.atan2(-L.Y, math.max(-L.Z, .001)); local w = p.rot:VectorToObjectSpace(p.sr.LookVector); p.ctl.pitch = clamp(w.Y * 5, -1, 1); p.ctl.roll = clamp(math.atan2(p.up:Dot(p.sr.RightVector), p.up:Dot(p.sr.UpVector)) * 3, -1, 1); p.power = p.heat
		if p.gunOn and p.spec.gun and (p.pos - G.camPos).Magnitude < 4000 then p.gun.ammo = p.spec.gun.cap; p.gun.jam = false; p.gun.hot = G.time; Weapons.gun(p, dt) end; p.gun.firing = false
	end end
end
-- ---------- missiles ----------
local function owner(key, team) return find(key) or { kind = "ground", team = team, label = key or "ENEMY", pos = V3(), alive = false } end
local function addMissile(i)
	local weapon = Data.WEAPONS[i[2]]
	if weapon then local own = owner(i[3], side(i[4])); local m = { kind = "msl", net = i[1], w = weapon, owner = own, team = side(i[4]), target = find(i[7]), alive = true, t = 0, radius = 3, label = weapon.name, hp = 6, notch = 0, pos = i[5], prev = i[5], vel = i[6], dir = Core.unit(i[6]), born = true, sv = i[6], sp = i[5] }
		hurtable(m); m.lose = nop; m.update = function(self, dt) self.t = self.t + dt; self.prev = self.pos; if self.snapT then local want = self.sp + self.sv * clamp(O.now - self.snapT, 0, .6); local off = want - (self.pos + self.sv * dt); self.pos = off.Magnitude > 300 and want or self.pos + self.sv * dt + off * damp(10, dt) else self.pos = self.pos + self.vel * dt end; self.vel = self.sv; if self.vel.Magnitude > 1 then self.dir = Core.toward(self.dir, Core.unit(self.vel), damp(14, dt)) end; if self.burning and not self.lit then self.lit = true; G.audio.launch(self.pos, self.w, self.owner == G.player) end; if self.gone then self.alive = false end end
		O.msl[i[1]] = m; table.insert(G.missiles, m); return end
	local site = i[10] and Maps.site(O.map, i[10]) or nil; local m
	if i[2] == "ballistic" then m = Ground.mirror({ type = "ballistic", owner = owner(i[3], side(i[4])), team = side(i[4]), aim = { pos = i[9], site = site }, c = i[12], dur = i[13], t = i[14], rv = i[15], pos = i[5], radius = i[8], eta = i[13] - i[14], entry = i[15] and 1 or 0, burnt = i[16] }); if i[14] < 1 then if not i[15] then G.fx.liftoff(i[5]); G.audio.launch(i[5], { type = "ballistic" }) end end
		m.update = function(self, dt) if self.t + dt < self.dur - .02 then self.t = self.t + dt; self:flyBallistic(dt) end; if self.gone then self.alive = false end end
	else m = Ground.mirror({ type = "cruise", owner = owner(i[3], side(i[4])), team = side(i[4]), aim = { pos = i[9], site = site }, pos = i[5], radius = i[8], speed = i[17] or 230, t = i[14] or 0 }); m.sp = i[5]; m.sv = V3(0, 0, 0); m.update = function(self, dt) self.t = self.t + dt; if self.snapT then local want = self.sp + self.sv * clamp(O.now - self.snapT, 0, .6); local off = want - (self.pos + self.sv * dt); self.pos = off.Magnitude > 300 and want or self.pos + self.sv * dt + off * damp(8, dt); self.vel = self.sv; if self.vel.Magnitude > 1 then self.dir = Core.unit(self.vel); self.speed = self.vel.Magnitude end end; if self.gone then self.alive = false end end end
	m.net = i[1]; m.hp = i[6]; m.maxHp = i[7]; m.label = i[11]; hurtable(m); m.hit = nop; O.msl[i[1]] = m; table.insert(G.missiles, m)
end
local function missileSnap(id, t, flags, pos, vel) local m = O.msl[id]; if not m or m.type == "ballistic" or (m.snapT and t <= m.snapT) then return end; m.snapT = t; m.sp = pos; m.sv = vel; if not m.strategic then m.burning = flags % 2 == 1; m.decoy = math.floor(flags / 2) % 2 == 1 or nil; if math.floor(flags / 4) % 2 == 1 then m.target = nil end end end
-- ---------- ground and ships ----------
local function addGround(i)
	local u; local kind = i[2]; if i[10] then u = Ground.addShip(i[10][1], i[10][2], i[10][3], i[10][4], i[10][5], side(i[3])); u.alive = i[11] elseif kind == "building" then u = Ground.addStrike(World.targets[i[9]]); u.team = side(i[3]) else u = Ground.addUnit(kind, side(i[3]), i[4], i[5], i[6]) end
	u.net = i[1]; u.hp = i[7]; u.maxHp = i[8]; u.target = nil; u.lock = 0; hurtable(u); local was = u.update; if u.ship then u.update = function(self, dt) if self.alive then self:guns(dt) else was(self, dt) end end elseif kind == "radar" then u.update = function(self, dt) self.yaw = self.yaw + dt * 1.1 end else u.update = function(self, dt) if self.wantYaw then local d = self.wantYaw - self.yaw; self.yaw = self.yaw + math.atan2(math.sin(d), math.cos(d)) * damp(4, dt); self.tilt = self.tilt + (self.wantTilt - self.tilt) * damp(4, dt) end end end
	O.gnd[i[1]] = u
end
local function unitSnap(id, tgt, k, yaw, tilt) local u = O.gnd[id]; if not u or not u.alive then return end; if u.type == "tel" then u.raise = k else u.lock = k; u.target = O.air[tgt]; u.wantYaw = yaw; u.wantTilt = tilt end end
-- ---------- what the server says ----------
local GOALS = { "", "" }
local function newMission(mapId, id, tier)
	O.map = Maps.byId(mapId); O.mode = Missions.byId(id); G.mission = { online = true, tier = tier, map = O.map, def = O.mode, salvo = 1, city = 100, credits = 0, xp = 0, tally = {}, over = nil, goals = function() return GOALS[1], GOALS[2] end, killed = nop, pay = nop, dodged = nop, struck = nop }; GOALS = { "", "" }
end
local function clear() for _, p in pairs(O.air) do if p ~= pl.p then p.alive = false end end; O.air, O.msl, O.gnd = {}, {}, {}; for i = #G.aircraft, 1, -1 do if G.aircraft[i] ~= pl.p then table.remove(G.aircraft, i) end end; Ground.clear(); Weapons.clear(); World.restore(); G.fx.restore(); hits = {} end
O.clear = clear
local on = {}
function on.phase(m) O.phase = m.name; O.left = m.left; O.info = m; O.people = m.people or O.people; if m.name ~= "play" then O.votes = m.votes; O.list = m.list end; if m.name == "map" or m.name == "idle" then O.myVote = nil end; if m.name == "mode" then O.myVote = nil; O.map = Maps.byId(m.map) end; if m.name == "result" then O.result = m.result end; if O.onPhase then O.onPhase(m) end end
function on.votes(v) O.votes = v; if O.onVotes then O.onVotes() end end
function on.people(n) O.people = n end
function on.start(mapId, id, tier) O.pending = { mapId, id, tier }; O.credits, O.xp = 0, 0; G.kills = 0 end
function on.seat(_, name, _, uid) if O.onSeat and uid ~= 0 then O.onSeat(name, uid) end end
function on.world(mapId, id, tier, a, g, m, dead)
	clear(); O.pending = nil; newMission(mapId, id, tier); for _, i in ipairs(a) do addAir(table.unpack(i, 1, 7)) end; for _, i in ipairs(g) do addGround(i) end; for _, i in ipairs(m) do addMissile(i) end; for _, i in ipairs(dead) do local b = World.buildings[i]; if b then b.dead = true; G.fx.wreck(b) end end
end
function on.go(id, jet, loadout, pos, dir, speed, team)
	local was = O.team; O.team = team; if was ~= team then for _, t in ipairs({ O.air, O.msl, O.gnd }) do for _, e in pairs(t) do local raw = e.team == 0 and was or e.team == was and 0 or e.team; e.team = side(raw) end end end -- same people, seen from the other side
	if O.me then O.air[O.me] = nil end; O.me = id; if O.onGo then O.onGo(jet, loadout, { pos = pos, dir = dir, speed = speed }) end; local p = pl.p; p.net = id; p.shield = 4; O.air[id] = p; O.told = false; O.lostTold = false; sendT = 0
end
on.air = addAir; on.noair = function(id) if id ~= O.me then dropAir(id) end end
on.msl = addMissile; on.nomsl = function(id) local m = O.msl[id]; if m then m.gone = true; O.msl[id] = nil end end
on.burnt = function(id) local m = O.msl[id]; if m then m.burnt = true end end
on.gnd = addGround; on.nognd = function(id) local u = O.gnd[id]; if u then O.gnd[id] = nil; for i, g in ipairs(G.ground) do if g == u and not u.ship then table.remove(G.ground, i); break end end; u.alive = false end end
on.ghp = function(id, hp, alive) local u = O.gnd[id]; if u then u.hp = hp; if alive == false then u.alive = false; u.t = 0 end end end
on.move = function(id, x, z) local u = O.gnd[id]; if u and u.relocate then u:relocate(x, z) end end
on.blast = function(pos, size, o, by) if by and by == O.me and o.jet then return end; o.mine = by ~= nil and by == O.me; Weapons.blast(pos, size, o) end
on.x = function(pos, size, o) G.fx.explode(pos, size, o) end; on.col = function(p, s, l) G.fx.column(p, s, l) end; on.dust = function(p) G.fx.dust(p) end; on.siren = function() if G.audio.siren then G.audio.siren() end end; on.rival = function() G.audio.rival() end
on.wreck = function(i) local b = World.buildings[i]; if b and not b.dead then b.dead = true; G.fx.wreck(b) end end
on.flare = function(id, n) local p = O.air[id]; if p and p ~= pl.p then Weapons.decoy(p, n); G.audio.flare(p.pos) end end
on.say = function(text, cls) say(text, cls) end
on.pay = function(c, x, text) O.credits = O.credits + c; O.xp = O.xp + x; if G.mission then G.mission.credits = O.credits; G.mission.xp = O.xp end; if G.career then G.career.credits = G.career.credits + c; G.career.xp = G.career.xp + x end; if text then G.hitMark = .3; say(text .. "  +" .. c, "good") end end
on.kill = function(killer, victim, team, _, human, victimHuman) local me = pl.p and pl.p.label; if killer ~= "" and team == O.team and O.myName == killer then G.kills = G.kills + 1 end; if human or victimHuman then say(killer == "" and victim .. " CRASHED" or killer .. " SHOT DOWN " .. victim, killer == O.myName and "good" or "") end end
on.goal = function(a, b, city, points) GOALS[1] = a; GOALS[2] = b; if points then local mine, theirs = points[O.team + 1], points[2 - O.team]; GOALS[1] = "TEAM " .. mine .. "  ENEMY " .. theirs; GOALS[2] = a .. "   " .. b end; if G.mission then G.mission.city = city end end
on.hurt = function(n, key, label) local p = pl.p; if p and p.alive then p:damage(n, find(key) or (label and { label = label, team = -1 }) or nil) end end
on.strike = function(wid, prev, vel, key, label) local p = pl.p; if p and p.alive then Weapons.strike(p, { w = Data.WEAPONS[wid], owner = find(key) or { label = label or "A MISSILE", team = -1 }, prev = prev, vel = vel }) end end
on.judge = function(r) r.till = G.time + 2.6; pl.judge = r end
on.earned = function(won, c, x) O.earned = { won, c, x }; if O.onEarned then O.onEarned(won, c, x) end end
on.late = function() say("CONNECTION LOST FOR A MOMENT", "warn") end
function O.receive(list) for _, e in ipairs(list) do local f = on[e[1]]; if f then f(table.unpack(e, 2, 18)) end end end
function O.packet(b) if not G.mission or not O.map then return end; local t = Net.read(type(b) == "string" and b or buffer.tostring(b), airSnap, missileSnap, unitSnap); local off = t - O.clock; if not offset or off > offset or math.abs(off - offset) > 3 then offset = off end end
-- ---------- every frame ----------
O.net = { send = send, fire = function(p, slot, target, d) send("fire", slot, Net.key(target)); if not d.quiet then p.bayT = 2.4 end; if d.type ~= "rocket" then G.shake = math.max(G.shake, .16); if d.type == "bomb" or d.type == "glide" then G.audio.release() end end; return true end }
O.clock = 0; O.now = 0
--- Before the pilot moves: where everybody is right now.
function O.update(dt)
	O.clock = O.clock + dt; O.left = math.max(0, O.left - dt); if offset then offset = offset - dt * .004 end; O.now = O.clock + (offset or 0); if not G.mission then return end; flyAir(O.now, dt); Sensors.sense()
end
--- After the pilot moved: tell the server.
function O.after(dt)
	local p = pl.p; if not p or p.net ~= O.me or not O.me then return end
	if (p.credited or p.dying > 0) and not O.lostTold then O.lostTold = true; send("lost") end
	if not p.alive then if not O.told then O.told = true; fast:FireServer(buffer.fromstring(Net.packPilot(p, O.now, nil, 0))); send("down", p.pos.Y - World.surfaceAt(p.pos.X, p.pos.Z) < 12); O.air[O.me] = nil; O.me = nil end; return end
	sendT = sendT - dt; if sendT <= 0 then sendT = Net.SEND; fast:FireServer(buffer.fromstring(Net.packPilot(p, O.now, pl.target, pl.lock))) end
	hitT = hitT - dt; if hitT <= 0 then hitT = .1; local l = {}; for k, n in pairs(hits) do l[#l + 1] = { k, n } end; if #l > 0 then hits = {}; send("hits", l) end end
end
function O.vote(i) O.myVote = i; send("vote", i) end
function O.fly(id, loadout) send("jet", id, loadout) end
function O.begin(pilot, call) pl = pilot; O.on = true; O.phase = nil; offset = nil; O.me = nil; O.team = 0; G.net = O.net; call("online") end
function O.stop(call) O.on = false; if G.player then pl:remove() end; clear(); G.net = nil; G.mission = nil; O.me = nil; O.phase = nil; call("offline") end
function O.start(pilot) pl = pilot; event, fast = RS:WaitForChild("Battle"), RS:WaitForChild("BattleFast"); event.OnClientEvent:Connect(function(l) if O.on then O.receive(l) end end); fast.OnClientEvent:Connect(function(b) if O.on then O.packet(b) end end) end
return O
