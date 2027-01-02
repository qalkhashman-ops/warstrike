-- texlua roblox/test/sim.lua : flies every jet and plays every mission without Roblox.
dofile("roblox/test/mock.lua"); math.randomseed(tonumber(arg and arg[1]) or 7)
local M = load_module; local Core, Data, World, Air, Weapons, AI, Ground, Missions, Career, Player = M "Core", M "Data", M "World", M "Aircraft", M "Weapons", M "AI", M "Ground", M "Missions", M "Career", M "Player"
local G, V3 = Core.G, Vector3.new; local function finite(v) return v.X == v.X and math.abs(v.X) < 1e6 and math.abs(v.Y) < 1e6 and math.abs(v.Z) < 1e6 end
print(("ground at the air base %.0f m (site says 277), buildings %d"):format(World.heightAt(-9300 * World.K, 14300 * World.K), #World.buildings))
local function read(o) local a = { height = 400, touch = false, dx = 0, dy = 0, mx = 0, my = 0, stickX = 0, stickY = 0, pitch = 0, roll = 0, yaw = 0, thr = 0 }; for k, v in pairs(o or {}) do a[k] = v end return a end
-- 1. flight: top speed and the best turn each jet can hold, against the numbers in the web game
print("jet      top speed m/s (spec)   hard turn deg/s  speed after 8 s")
for _, id in ipairs(Data.ORDER) do
	G.aircraft = {}; G.mission = nil; local p = Air.Aircraft.new(id, 0, false); p:spawn(V3(-20000, 1000, -5000), V3(0, 0, 1), p.spec.cruise); local top = 0
	if not p.spec.hyper then for _ = 1, 60 * 90 do p.pos = V3(-20000, 30, -5000); p.ctl.boost = true; p.ctl.thr = 1; Air.steer(p, V3(0, 0, 1)); p:physics(1 / 60); top = p:ias() end end
	p:spawn(V3(-20000, 1500, -5000), V3(0, 0, 1), math.min(250, p.spec.vmax * .8)); local turned, last = 0, p.vel.Unit
	for i = 1, 60 * 8 do p.ctl.boost = true; p.ctl.thr = 1; local f = V3(p.fwd.X, 0, p.fwd.Z).Unit; Air.steer(p, (f * .2 + f:Cross(V3(0, 1, 0))).Unit); p.ctl.boost = true; p:physics(1 / 60); assert(finite(p.pos), id); if i <= 300 then turned = turned + math.acos(math.min(1, last:Dot(p.vel.Unit))); last = p.vel.Unit end end
	print(("%-8s %4.0f (%3.0f)              %4.1f            %3.0f m/s, %.1f g"):format(id, top, p.spec.vmax, turned / 5 * 57.3, p:ias(), p.g))
end
-- 2. take-off from the runway
for _, id in ipairs({ "a10", "f22", "b1b" }) do
	G.aircraft = {}; local pl = Player.new(); G.mission = nil; pl:deploy(id, nil, { rwy = Missions.runway() }); local t = 0; while pl.p.rwy and t < 60 do pl:update(1 / 60, read({ boost = true, pitch = t > 8 and 1 or 0 })); pl:cam(1 / 60); t = t + 1 / 60 end; assert(not pl.p.rwy and pl.p.alive, id .. " never took off")
	for _ = 1, 600 do pl:update(1 / 60, read({ boost = true })) end; print(("%s took off after %.1f s and is at %.0f m ten seconds later"):format(id, t, pl.p.pos.Y - World.surfaceAt(pl.p.pos.X, pl.p.pos.Z))); assert(pl.p.alive, id .. " crashed after take-off")
end
-- 3. every mission with a simple robot at the controls
local wins, clock = {}, os.clock(); local frames, respawns = 0, 0
local Maps = M "Maps"; local onlyMap, onlyMode, tiers = arg and arg[2], arg and arg[3], arg and arg[4] and { tonumber(arg[4]) } or { 1, 4, 6 }
for _, map in ipairs(Maps.LIST) do if not onlyMap or onlyMap == "all" or onlyMap == map.id then for _, d in ipairs(Missions.on(map, "solo")) do if not onlyMode or onlyMode == "all" or onlyMode == d.id then for _, tier in ipairs(tiers) do
	local id = d.needs == "ground" and ({ "f35", "b1b", "f15ex" })[tier > 4 and 3 or tier > 1 and 2 or 1] or ({ "f22", "ngf", "f15ex" })[tier > 4 and 3 or tier > 1 and 2 or 1]
	G.aircraft = {}; Weapons.clear(); G.kills = 0; G.time = G.time + 100; local pl = Player.new(); local m = Missions.start(d.id, tier, false, { alone = not Data.AIRCRAFT[id].air, map = map }); pl:deploy(id, nil, m.at); local lives, n = 40, 0
	local wantKind = d.needs; while m.over == nil and n < 20 * (tonumber(os.getenv('SECS')) or 540) do
		n = n + 1; frames = frames + 1; local dt = 1 / 20; G.dt = dt; G.time = G.time + dt; local p = pl.p
		if not p.alive then respawns = respawns + 1; lives = lives - 1; if lives < 0 then break end; pl:deploy(id, nil, m:back()); p = pl.p end
		local a = read({ thrSet = 1, boost = true }); if not p.rwy and p.dying <= 0 then
			if wantKind and pl:weapon().kind ~= wantKind then a.slot = nil; for i, w in ipairs(p.weapons) do if Data.WEAPONS[w.id].kind == wantKind and Data.WEAPONS[w.id].lock > 0 then a.slot = i; break end end end
			local t = pl.target or Core.enemiesOf(0, wantKind)[1]; local dir = t and (t.pos - p.pos).Unit or p.fwd; if t and t.kind == "ground" then local r = t.pos - p.pos; if r.Magnitude < 3500 then dir = V3(p.fwd.X, .3, p.fwd.Z).Unit else dir = V3(r.X, 0, r.Z).Unit; dir = V3(dir.X, (World.surfaceAt(p.pos.X, p.pos.Z) + 1300 - p.pos.Y) / 4000, dir.Z).Unit end end
			for k = 1, 4 do local q = p.pos + p.vel * (k * 1.6); if q.Y < World.surfaceAt(q.X, q.Z) + 250 then dir = V3(p.fwd.X, 1, p.fwd.Z).Unit end end; pl.aim = dir; a.firePress = pl.lock >= 1 and n % 12 == 0; a.gun = pl.lead and Core.angle(pl.lead, p.fwd) < .05 or false; a.flare = pl.rwr == 2 and pl.tti < 2.5; a.dodge = pl.tti < 1; a.ability = n % 400 == 0 and p.spec.ability.id ~= "vtol"
		end
		Ground.update(dt); pl:update(dt, a); AI.update(dt); Weapons.update(dt); m:update(dt); pl:cam(dt); m:goals(); Weapons.beams = {}; assert(finite(pl.cf.Position), "camera"); for _, q in ipairs(G.aircraft) do assert(finite(q.pos), q.label) end
	end
	wins[#wins + 1] = map.id .. " " .. ("%-10s level %d %-6s %-9s after %3.0f s  kills %2d  credits %5d  lost %d jets  city %d"):format(d.id, tier, id, m.over == true and "won" or m.over == false and "lost" or "open", n / 20, G.kills, m.credits, 40 - lives, math.floor(m.city))
end end end end end
for _, w in ipairs(wins) do print(w) end; local spent = os.clock() - clock; print(("%.2f ms per step in plain Lua"):format(spent / frames * 1000))
-- 4. career
local d = Career.fresh(); assert(Career.maxTier(d) == 1 and not Career.buyJet(d, "f22")); Career.finish(d, "sweep", 1, true, 20000, 20000, 5); d.credits = 95000; assert(Career.rank(d) == 5 and not Career.buyJet(d, "f22")); Career.add(d, "f35", { air = 10 }, 50); assert(Career.buyJet(d, "f22") and d.credits == 5000 and not Career.buyJet(d, "f22") and Career.buyWeapon(d, "aim9x") and not Career.buyWeapon(d, "nonsense")); print("career ok")
