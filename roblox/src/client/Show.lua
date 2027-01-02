-- The five-second look at a map: a real flight over it with two jets, again and again. Used while people choose.
local WS = game:GetService("ReplicatedStorage"):WaitForChild("WS"); local Core, Data, World, Maps = require(WS.Core), require(WS.Data), require(WS.World), require(WS.Maps); local View, Weather, Kit = require(script.Parent:WaitForChild("View")), require(script.Parent:WaitForChild("Weather")), require(script.Parent:WaitForChild("Kit"))
local G, S, V3 = Core.G, View.S, Vector3.new; local Sh = { map = nil, on = false, t = 0, LOOP = 5 }; local jets = {}; local cf
local gui = Kit.new("ScreenGui", { Name = "Fade", IgnoreGuiInset = true, ResetOnSpawn = false, DisplayOrder = 3, ZIndexBehavior = Enum.ZIndexBehavior.Sibling, Enabled = false }, game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")); local veil = Kit.new("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = Color3.new(0, 0, 0), BackgroundTransparency = 1, BorderSizePixel = 0 }, gui)
local function v(a) return V3(a[1], math.max(a[2], World.surfaceAt(a[1], a[3]) + 70), a[3]) end
local ships = {}; local Ground = require(WS.Ground)
local function drop() for _, j in ipairs(jets) do j.view:destroy() end; jets = {}; for _, q in ipairs(ships) do q[1]:destroy() end; ships = {} end
--- The carrier group that belongs to the open sea.
local function sail(map) for _, q in ipairs(ships) do q[1]:destroy() end; ships = {}; local g = map.group; if not g then return end; local keep = G.ground; G.ground = {}; for _, u in ipairs(Ground.battleGroup(g.x, g.z, 2.5, 1, 2, 0)) do local v = View.ship(u); ships[#ships + 1] = { v, u } end; G.ground = keep end
--- Changes season and sky to what this map looks like.
--- weather: one of the six, "changing" on its own, or nothing for clear. seconds: how long the change may take. clock: the shared clock of an online battle.
function Sh.dress(map, sky, weather, seconds, clock)
	if Sh.season ~= map.season then Sh.season = map.season; View.season(map.season) end; local L = View.light; local hour = sky or map.sky; if weather ~= "changing" then L.set(hour, weather or "Clear", seconds) else L.set(hour, "Clear", 0); L.change(true, map.seed or 1, clock) end
end
function Sh.play(map, sky, season, weather) if Sh.on and Sh.map == map and Sh.sky == sky and Sh.wish == season and Sh.weather == weather then return end; local same = Sh.map == map and Sh.on; local hour = same and Sh.sky ~= sky; Sh.map = map; Sh.sky = sky; Sh.wish = season; Sh.weather = weather; Sh.on = true; Sh.dress(season and { season = season, sky = map.sky } or map, sky, weather ~= "changing" and weather or nil, not same and 0 or hour and .9 or 3); if not same then Sh.t = 0; sail(map) end; View.focus(nil); gui.Enabled = true; if #jets == 0 then for i, id in ipairs({ "su57", "f22" }) do jets[i] = { view = View.jet(id, true), at = { ctl = { pitch = 0, roll = 0, yaw = 0, brake = false, boost = true }, aoa = .04, hover = 0, sweep = 0, heat = 1, hyp = 0, g = 1, hp = 1, maxHp = 1, dying = 0, gearK = 0, alive = true } } end end end
function Sh.stop() if not Sh.on then return end; Sh.on = false; drop(); gui.Enabled = false end
--- Returns where the camera is now (in studs).
function Sh.update(dt)
	local f = Sh.map.fly; local was = Sh.t; Sh.t = (Sh.t + dt) % Sh.LOOP; if Sh.t < was then Sh.looped = true end; local k = Sh.t / Sh.LOOP; local a, b, c = v(f[1]), v(f[2]), v(f[3]); local pos = a + (b - a) * k; pos = V3(pos.X, math.max(pos.Y, World.surfaceAt(pos.X, pos.Z) + 45), pos.Z); local way = Core.unit(b - a); local look = Core.toward(Core.unit(c - pos), way, .25); local cam = CFrame.lookAt(V3(), look); cf = CFrame.lookAt(pos * S, (pos + look) * S); G.camPos = pos
	veil.BackgroundTransparency = math.min(1, math.min(Sh.t, Sh.LOOP - Sh.t) / .28)
	for i, j in ipairs(jets) do -- they come from behind and pull away
		local ahead = (i == 1 and -40 or -95) + k * (i == 1 and 190 or 250) + k * k * 60; local p = pos + look * ahead + cam.RightVector * ((i == 1 and -20 or 27) * (1 - k * .3)) + cam.UpVector * (i == 1 and -7 + k * 9 or -13 + k * 15); local bank = math.sin(k * 3.1 + i) * .35; j.at.pos = p; j.at.rot = CFrame.lookAt(V3(), Core.unit(look + cam.UpVector * .05)) * CFrame.Angles(0, 0, bank); j.view:update(j.at, dt, true)
	end
	for _, q in ipairs(ships) do q[1]:update(q[2]) end; return cf, k
end
return Sh
