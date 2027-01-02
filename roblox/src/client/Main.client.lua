-- The main loop: loads everything, shows the start menu, flies alone in Sandbox and with others online.
local RS, RunService, StarterGui = game:GetService("ReplicatedStorage"), game:GetService("RunService"), game:GetService("StarterGui"); local WS = RS:WaitForChild("WS"); local Menu = require(script.Parent:WaitForChild("Menu")); Menu.loading("Reading the map", .05); task.wait()
local Core, Data, World, Maps, Missions, Player, AI, Ground, Weapons, Career = require(WS.Core), require(WS.Data), require(WS.World), require(WS.Maps), require(WS.Missions), require(WS.Player), require(WS.AI), require(WS.Ground), require(WS.Weapons), require(WS.Career); local G, V3, clamp = Core.G, Vector3.new, Core.clamp
local function mine(n) return require(script.Parent:WaitForChild(n)) end; local View, Fx, Input, Sound, Hud, Weather, Show, Online, Tutor = mine("View"), mine("Fx"), mine("Input"), mine("Sound"), mine("Hud"), mine("Weather"), mine("Show"), mine("Online"), mine("Tutor"); local S = View.S; local remote = RS:WaitForChild("CareerCall")
for _, t in ipairs({ Enum.CoreGuiType.PlayerList, Enum.CoreGuiType.Backpack, Enum.CoreGuiType.Health, Enum.CoreGuiType.EmotesMenu }) do pcall(function() StarterGui:SetCoreGuiEnabled(t, false) end) end
pcall(function() game:GetService("GuiService").TouchControlsEnabled = false end)
local function call(...) local args = { ... }; local ok, d, saved = pcall(function() return remote:InvokeServer(table.unpack(args)) end); if ok and d then G.career = d; G.unsaved = not saved end end
Menu.call = call; Menu.status2 = function() return "Version " .. game.PlaceVersion .. ". " .. View.report() end
-- ---------- loading ----------
Sound.music(true); call("get"); task.spawn(function() local l = {}; for name in pairs(require(WS.Meta).assets) do if string.sub(name, 1, 4) == "img_" then local d = Instance.new("Decal"); d.Texture = View.img(string.sub(name, 5)); l[#l + 1] = d end end; pcall(function() game:GetService("ContentProvider"):PreloadAsync(l) end) end)
local imported = View.imported; local t0 = os.clock(); while true do local want, done = imported:GetAttribute("Want"), imported:GetAttribute("Done"); if want and done and done >= want and #imported:GetChildren() >= (imported:GetAttribute("Loaded") or 0) or want == 0 or os.clock() - t0 > 75 then break end; Menu.loading("Bringing out the jets, " .. (done or 0) .. " of " .. (want or "?"), .1 + .5 * (done or 0) / math.max(want or 1, 1)); task.wait(.1) end
task.wait(.5); local step = .6; local function tick_() step = math.min(step + .012, .97); Menu.loading("Raising mountains and cities", step); task.wait() end
View.sea(); View.prepare("snow", tick_); View.land("land", tick_); View.city(tick_); local strip = Missions.runway(); View.runway(strip); View.clouds(); local cam = workspace.CurrentCamera; cam.CameraType = Enum.CameraType.Scriptable
local player = Player.new(); local jets, units = {}, {}; local downT, runMission, paused, asked = 0, nil, false, false; G.frame = 0; local HOME = { season = "land", sky = "golden" }
Online.start(player); local who = game:GetService("Players").LocalPlayer; Online.myName = string.upper(string.sub(who.DisplayName or who.Name, 1, 16)); Menu.myName = Online.myName
-- ---------- the jet behind the start menu ----------
local show, showAt; local function park(id) if show then show:destroy() end; show = View.jet(id, true); local s = Data.AIRCRAFT[id]; local p = strip.pos + strip.dir * 60; showAt = { pos = V3(p.X, World.deckAt(p.X, p.Z) + s.feet, p.Z), rot = CFrame.lookAt(V3(), strip.dir), ctl = { pitch = 0, roll = 0, yaw = 0, brake = false, boost = false }, aoa = 0, hover = 0, sweep = 0, heat = .1, hyp = 0, g = 1, hp = 1, maxHp = 1, dying = 0, gearK = 1, alive = true, rwy = true } end
local function unpark() if show then show:destroy(); show = nil end end
local function clearField() G.mission = nil; runMission = nil; player:remove(); AI.clear(); Ground.clear(); Weapons.clear(); Fx.clear(); for a, v in pairs(jets) do v:destroy(); jets[a] = nil end; for u, v in pairs(units) do v:destroy(); units[u] = nil end end
local function calm() View.blur.Size = 0; View.grade.Saturation = 0; View.grade.Brightness = 0; View.grade.TintColor = Color3.new(1, 1, 1); G.hurt = 0; G.shake = 0; G.flash = 0 end
local function look(map, sky, season, weather) unpark(); Show.play(map, sky, season, weather) end
--- Back to a menu screen. map: show this map behind it, otherwise the jet on the runway.
local function toMenu(where, map) G.mode = "menu"; paused = false; Input.start(false); Hud.gui.Enabled = false; Menu.close(); calm(); Sound.music(true); if map then look(map) else Show.stop(); Show.dress(HOME); if not show then park(Menu.jet) end end; Menu.show(true); Menu.go(where) end
function Menu.onPage(at) if Online.on or G.mode ~= "menu" then return end; if at == "map" or at == "mode" or at == "setup" then look(Maps.byId(Menu.map), Menu.sky, Menu.season, Menu.weather) elseif Show.on then Show.stop(); Show.dress(HOME); park(Menu.jet) end end
Menu.onLook = look; Menu.onJet = function(id) if not Show.on then park(id) end end; Menu.onMusic = function() Sound.music(G.mode == "menu") end; G.onThrottle = function(v, b) Input.throttle(v, b) end
local function takeOff() unpark(); Show.stop(); View.focus(nil); Menu.show(false); Menu.close(); Sound.music(false); Hud.gui.Enabled = true; paused = false; asked = false; downT = 0; G.hurt, G.shake, G.hitMark = 0, 0, 0; G.mode = "play" end
-- ---------- alone: sandbox and training ----------
local DRILL = { "r74", "r77", "kh38" }; local function carry() return Tutor.flying and DRILL or Menu.weapons() end
local function deploy()
	takeOff(); clearField(); G.score, G.kills, G.feed = 0, 0, {}; local a = Data.AIRCRAFT[Menu.jet]; local map = Maps.byId(Menu.map); Show.dress({ season = Menu.season or map.season, seed = math.random(1, 9999) }, Menu.sky or map.sky, Tutor.flying and "Clear" or Menu.weather, 0); runMission = Missions.start(Menu.mission, Menu.tier, Menu.runway, { alone = not a.air, map = map }); Input.start(true); player:deploy(Menu.jet, carry(), runMission.at); if not (Menu.runway and map.runway) then player.thr = .8 end
end
local function again() Menu.close(); Input.start(true); player:deploy(Menu.jet, carry(), runMission:back()); player.p.shield = 6; calm(); downT = 0; asked = false; G.mode = "play" end
local function pause() G.mode = "pause"; Input.start(false); Menu.ask("Paused", runMission.def.name .. ", level " .. runMission.tier, { { "RESUME", function() Menu.close(); local burner, thr = Input.burner, player.thr; Input.start(true); Input.burner = burner; player.thr = thr; G.mode = "play" end }, { "RESTART", deploy }, { "LEAVE", function() clearField(); toMenu("setup", Maps.byId(Menu.map)) end } }) end
Menu.onFly = deploy
-- ---------- online ----------
local function leave() Online.stop(call); clearField(); toMenu("home"); call("get"); Menu.refresh() end
local function enter(mode) -- get into the running battle, with a jet that can do something there
	if Menu.fits(mode, Menu.jet) and Career.hasJet(G.career or Career.fresh(), Menu.jet) then Online.fly(Menu.jet, Menu.weapons()) else Menu.pickJet(mode, function(id) Menu.jet = id; Online.fly(id, Menu.weapons()) end) end
end
Menu.onOnline = function() Menu.mode = "online"; Menu.wait("Joining the battle"); Online.begin(player, call) end; Menu.onLeave = leave; Menu.onVote = function(i) Online.vote(i) end
Online.onVotes = function() Menu.votes(Online.votes) end
Online.onPhase = function(m)
	if m.name == "map" then clearField(); toMenu("wait", Maps.LIST[1]); call("get"); Menu.openVote("map", m); Show.lap = 1
	elseif m.name == "mode" then look(Maps.byId(m.map)); Menu.openVote("mode", m)
	elseif m.name == "play" then look(Maps.byId(m.map)); Menu.wait("Get ready"); enter(Missions.byId(m.mode))
	elseif m.name == "result" then local r = m.result; r.mode = m.mode; r.team = Online.team; r.credits = Online.credits; r.xp = Online.xp; Online.earned = nil; r.news = Career.towards(G.career or Career.fresh(), Menu.jet); r.news = r.news and "Next jet, " .. r.news or nil; clearField(); toMenu("wait", Maps.byId(m.map)); Menu.openResult(r)
	else Menu.wait("Waiting for the server") end
end
Online.onEarned = function(won, c, x) local r = Menu.result(); if r then r.credits = c; r.xp = x; if won then G.audio.won() end; if Menu.at == "result" then Menu.refresh() end end end
local function shared() return workspace:GetServerTimeNow() end -- one clock for everybody, so all pilots fly in the same weather
Online.onGo = function(jet, loadout, at) local o = G.mission; takeOff(); local map = Online.map; Show.dress(map, nil, "changing", 0, shared); G.mission = o; runMission = nil; if not G.feed then G.feed = {} end; Input.start(true); player:deploy(jet, loadout, at); player.thr = 1; Input.burner = true; calm() end
local function battleMenu() paused = true; Input.start(false); Menu.ask("Battle menu", "The battle goes on while this is open.", { { "BACK TO THE FIGHT", function() Menu.close(); paused = false; local t = player.thr; Input.start(true); player.thr = t end }, { "CHANGE JET", function() Menu.pickJet(Online.mode, function(id) Menu.jet = id; paused = false; Online.fly(id, Menu.weapons()) end) end }, { "LEAVE THE BATTLE", leave } }) end
-- ---------- drawing ----------
local function scene(dt, speed) View.air(dt); View.driftClouds(G.camPos, dt); View.flush(); View.trees(G.camPos); View.detail(G.camPos); View.followSea(G.camPos); return Weather.update(dt, cam.CFrame, speed) end
local function draw(dt)
	G.frame = G.frame + 1; local p = player.p
	for _, a in ipairs(G.aircraft) do if a.alive and not a.fresh then local v = jets[a]; if not v then v = View.jet(a.id, a.isPlayer); jets[a] = v end; v.seen = G.frame; v:update(a, dt, (a.pos - G.camPos).Magnitude < 3000); if a.isPlayer then v:show(player.view ~= 2 or a.dying > 0) end end end; for a, v in pairs(jets) do if v.seen ~= G.frame then v:leave(); jets[a] = nil end end
	for _, u in ipairs(G.ground) do if u.type ~= "building" and (u.alive or u.ship) then local v = units[u]; if not v then v = u.ship and View.ship(u) or View.unit(u); units[u] = v end; v.seen = G.frame; v:update(u) end end; for u, v in pairs(units) do if v.seen ~= G.frame then v:destroy(); units[u] = nil end end
	Fx.missiles(dt); Fx.small(dt); Fx.debris(dt); Fx.aftermath(dt); cam.CFrame = View.cf(player.cf, player.cf.Position); cam.FieldOfView = clamp(player.fov, 20, 110); G.hurt = math.max(0, G.hurt - dt * 1.4); local t = p and p.alive and p.tunnel or 0; View.grade.Saturation = -t * 1.0; G.flash = math.max(0, (G.flash or 0) - dt * .55); View.grade.Brightness = -t * .12 + G.flash * .8; View.grade.TintColor = Color3.new(1, 1 - G.hurt * .5, 1 - G.hurt * .55); View.blur.Size = t * 14 + scene(dt, p and p.speed or 0)
end
local function finish(dt, a) local p = player.p; if p and (p.gun.firing or (a.gun and p.spec.gun and not p.gun.jam and p.alive)) then p.gun.hot = G.time end; player:cam(dt); draw(dt); Hud.draw(player); Sound.update(p, true, player.view, dt) end
local function solo(dt)
	local a = Input.read(cam.ViewportSize.Y); if a.pause then if Tutor.flying then return Tutor.stop() end; return pause() end; G.dt = dt; G.time = G.time + dt
	Ground.update(dt); player:update(dt, a); AI.update(dt); Weapons.update(dt); if runMission then runMission:update(dt) end; local p = player.p; G.god = Menu.god or Tutor.flying or false; if (Menu.endless or Tutor.flying) and p.alive then for _, w in ipairs(p.weapons) do w.n = Data.capOf(p.spec, w.id); w.t = 0 end; if p.spec.gun then p.gun.ammo = p.spec.gun.cap; p.gun.jam = false end end; finish(dt, a); if Tutor.flying then Tutor.fly(dt, player, a) end
	if runMission and runMission.over ~= nil then runMission.overT = runMission.overT - dt; if runMission.overT <= 0 then local m = runMission; local map = Maps.byId(Menu.map); G.mode = "down"; Input.start(false); return Menu.ask(m.over and "Mission complete" or "Mission failed", m.def.name .. ", level " .. m.tier .. "\nKills " .. G.kills .. ". Sandbox pays nothing: play online to earn credits.", { { "FLY AGAIN", deploy }, { "LEAVE", function() clearField(); toMenu("setup", map) end } }) end
	elseif not p.alive then downT = downT + dt; if downT > 2.4 then if Tutor.flying then return again() end; G.mode = "down"; Input.start(false); return Menu.ask("Jet lost", "You can fly again as often as you like.", { { "FLY AGAIN", again }, { "RESTART", deploy }, { "LEAVE", function() clearField(); toMenu("setup", Maps.byId(Menu.map)) end } }) end end
end
local function battle(dt)
	local a = Input.read(cam.ViewportSize.Y); if a.pause and not paused and player.p and player.p.alive then battleMenu() end; G.dt = dt; G.time = G.time + dt; G.god = false; Online.update(dt); Ground.update(dt); local p = player.p; if not p then return end; player:update(dt, a); player:warnings(dt, player:weapon()); Weapons.update(dt); Online.after(dt); if player.p ~= p or G.mode ~= "play" then return end; finish(dt, a)
	if not p.alive then downT = downT + dt; if downT > 1.6 and not asked then asked = true; Input.start(false); Menu.ask("You went down", "Respawns are unlimited.", { { "FLY AGAIN", function() downT = 99 end }, { "CHANGE JET", function() downT = -999; Menu.pickJet(Online.mode, function(id) Menu.jet = id; downT = 99 end) end }, { "LEAVE THE BATTLE", leave } }) end; if downT > 6.5 and Online.on then downT = -4; Menu.close(); Online.fly(Menu.jet, Menu.weapons()) end end
end
local angle = .6; local function hangar(dt)
	angle = angle + dt * .10; G.frame = G.frame + 1; if Show.on then local cf, k = Show.update(dt); cam.CFrame = cf; cam.FieldOfView = 62; scene(dt, 300); if Show.looped then Show.looped = false; local v = Menu.voting(); if v and v.kind == "map" and not v.mine then Show.lap = (Show.lap or 1) % #v.list + 1; look(Maps.byId(v.list[Show.lap])); Menu.showMap(Show.lap) end end
	elseif show then show:update(showAt, dt, true); local L = Data.AIRCRAFT[show.spec and show.spec.id or Menu.jet].length; local at = showAt.pos + V3(math.cos(angle) * L * 1.15, L * (.19 + .13 * math.sin(angle * 1.7)), math.sin(angle) * L * 1.15); G.camPos = at; local c = CFrame.lookAt(at * S, showAt.pos * S); cam.CFrame = c * CFrame.new(-L * .22 * S, 0, 0); cam.FieldOfView = 46; scene(dt, 0); View.focus((at - showAt.pos).Magnitude * S) end; Sound.update(nil, false, nil, dt)
end
cam:GetPropertyChangedSignal("CameraType"):Connect(function() if cam.CameraType ~= Enum.CameraType.Scriptable then cam.CameraType = Enum.CameraType.Scriptable end end)
Tutor.setup({ menu = Menu, look = look, call = call, toMenu = toMenu, clear = clearField, begin = function(jet, map) Menu.mode = "sandbox"; Menu.jet = jet; Menu.map = map; Menu.sky = nil; Menu.season = nil; Menu.weather = "changing"; Menu.mission = "range"; Menu.tier = 1; Menu.runway = false; deploy(); runMission.think = function() end; runMission.goals = function() return "", "" end end, show = Show }); Menu.onTeach = function() Tutor.start() end
toMenu("home"); Menu.ready(); if not (G.career and G.career.taught) then Tutor.start() end; local function watch() Menu.soundLocked(Sound.locked()); local now = RS:FindFirstChild("Battle") and RS.Battle:GetAttribute("Now"); if now and now ~= Menu.status then Menu.status = now; if Menu.at == "home" and G.mode == "menu" and not Tutor.on then Menu.refresh() end end; task.delay(4, watch) end; task.delay(3, watch)
local broken = 0; RunService:BindToRenderStep("Warstrike", Enum.RenderPriority.Camera.Value, function(dt) dt = math.min(dt, .066); local ok, e = pcall(function()
	if Online.on and G.mode ~= "play" then G.time = G.time + dt; Online.update(dt); Menu.seconds(Online.left) end
	if G.mode == "play" then if Online.on then battle(dt) else solo(dt) end elseif G.mode == "menu" then hangar(dt) else Sound.update(nil, false, nil, dt) end; Tutor.update(dt) end); if not ok then broken = broken + 1; if broken < 6 then warn("WARSTRIKE: " .. tostring(e)) end end end)
