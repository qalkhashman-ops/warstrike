-- All sounds of the game. They share one uploaded file; Sounds.json says where each one starts. Port of js/core/audio.js.
local WS = game:GetService("ReplicatedStorage"):WaitForChild("WS"); local Core, Meta, At, Weapons = require(WS.Core), require(WS.Meta), require(WS.Sounds), require(WS.Weapons); local View, Fx = require(script.Parent.View), require(script.Parent.Fx); local Debris, SoundService, TweenService = game:GetService("Debris"), game:GetService("SoundService"), game:GetService("TweenService")
local G, S, clamp, rand, V3 = Core.G, View.S, Core.clamp, Core.rand, Vector3.new; local A = {}; local function id(n) local i = Meta.assets["snd_" .. n]; return i and "rbxassetid://" .. string.format("%.0f", i) or nil end
local Raid = require(WS.RaidSounds); local FILE, FILE2, PAD = id("sfx"), id("raid"), .12
local function group(name, vol, parent) local g = Instance.new("SoundGroup"); g.Name = name; g.Volume = vol; g.Parent = parent or SoundService; return g end
local master = group("Warstrike", 1); local eng, fx, hot, warn, ui, song = group("Engine", 1, master), group("World", 1, master), group("Close", 1, master), group("Warnings", .9, master), group("Interface", .9, master), group("Music", 1, master)
do local c = Instance.new("CompressorSoundEffect"); c.Threshold = -12; c.Ratio = 6; c.Attack = .005; c.Release = .18; c.GainMakeup = 0; c.Parent = master end
local hull = {}; for _, g in ipairs({ eng, fx, hot }) do local q = Instance.new("EqualizerSoundEffect"); q.LowGain = 0; q.MidGain = 0; q.HighGain = 0; q.Parent = g; hull[#hull + 1] = q end
local BUS = { engine = eng, burner = eng, turbine = eng, wind = eng, buffet = eng, rain = eng, growl = warn, growl2 = warn, locked = warn, launch = warn }
--- Cuts one sound out of the file.
local probe; if FILE2 then probe = Instance.new("Sound"); probe.Name = "RaidFile"; probe.SoundId = FILE2; probe.Volume = 0; probe.Parent = master end
local function raid(name) return Raid[name] ~= nil and probe ~= nil and probe.IsLoaded end -- the second file, once Roblox lets the game have it
local function slice(name, bus, loop, parent) local two = Raid[name] ~= nil; local a = At[name] or Raid[name]; local file = two and FILE2 or not two and FILE or nil; if not file or not a then return nil end; local s = Instance.new("Sound"); s.Name = name; s.SoundId = file; s.PlaybackRegionsEnabled = true; local from, to = a[1], a[1] + a[2]; if loop then from = from + PAD; to = to - PAD; s.Looped = true; s.LoopRegion = NumberRange.new(from, to) end; s.PlaybackRegion = NumberRange.new(from, to); s.SoundGroup = bus; s.Parent = parent or master; return s end
-- ---------- loops ----------
local loops = {}; local function loop(name, vol, rate, key, bus)
	key = key or name; local l = loops[key]; if not l then if vol < .005 then return end; local s = slice(name, bus or BUS[name] or hot, true); if not s then return end; s.Volume = 0; l = { s = s, v = 0, want = 0 }; loops[key] = l end
	l.want = vol; if rate then l.s.PlaybackSpeed = rate end; if vol > .004 and not l.s.Playing then l.s:Play() end
end
local function glide(dt) for _, l in pairs(loops) do local k = l.want > l.v and 22 or 10; l.v = l.v + (l.want - l.v) * Core.damp(k, dt); if l.want <= .004 and l.v < .01 then if l.v ~= 0 then l.v = 0; l.s.Volume = 0; l.s:Stop() end else l.s.Volume = l.v end end end
-- ---------- single sounds ----------
local live, duck, duckT = 0, 0, 0; local function press(k, hold) if k >= duck or duckT <= 0 then duck = k; duckT = hold end end
local function play(name, vol, o)
	o = o or {}; if not FILE or vol < .012 or live > (o.hot and 40 or 24) then return end; live = live + 1
	task.delay(o.late or 0, function()
		local place; if o.at then place = View.part({ Name = "Noise", Size = V3(.1, .1, .1), Transparency = 1, CFrame = CFrame.new(o.at * S) }) end
		local s = slice(name, o.ui and ui or o.dry and warn or o.hot and hot or fx, false, place); if not s then live = live - 1; return end; s.Volume = vol; s.PlaybackSpeed = o.rate or 1
		if place then s.RollOffMode = Enum.RollOffMode.Linear; s.RollOffMinDistance = 9000; s.RollOffMaxDistance = 10000; local d = (o.at - G.camPos).Magnitude; local dull = clamp(d / (o.clear and 5200 or 1900), 0, 2.4); if dull > .12 then local q = Instance.new("EqualizerSoundEffect"); q.HighGain = -dull * 16; q.MidGain = -dull * 4; q.LowGain = 0; q.Parent = s end end -- direction by ear, loudness and dullness by our own rule
		s:Play(); task.delay((At[name] or Raid[name])[2] / (o.rate or 1) + .25, function() live = live - 1; if place then place:Destroy() else s:Destroy() end end)
	end)
end
local last = {}; local function every(k, gap) local t = os.clock(); if (last[k] or 0) > t then return false end; last[k] = t + gap; return true end; local function pick(n, k) return n .. math.random(1, k) end
local level, seen, seenT, wasLock, lastJ = 0, false, 0, false, 0; local a = G.audio
-- ---------- what the game calls ----------
function a.boom(pos, size, o)
	o = o or {}; local d = (pos - G.camPos).Magnitude
	if o.doom then -- a ballistic missile: heard everywhere
		local sky = o.doom == "sky"; local v = clamp((sky and 1.5 or 1.6) - d / (sky and 24000 or 30000), .7, 1.4); local late = math.min(d / 900, 2.2); local small = size < 75 and 1.16 or 1
		if raid("doom") then play(sky and "burst" or "doom", v * 1.5, { rate = small * rand(.95, 1.04), late = late, at = pos, hot = true, clear = true }) else play(pick("big", 3), v * 1.5, { rate = .62 * small, late = late, at = pos, hot = true, clear = true }); play(pick("jet", 3), v, { rate = .6, late = late + .05, at = pos, hot = true, clear = true }); play("thunder" .. math.random(1, 4), v * .8, { rate = .7, late = late + .25 }) end
		task.delay(late, press, .6, .9); return
	end
	local v = clamp(1.45 * size * 30 / (d + size * 18), 0, 1.25); if o.jet then v = math.max(v * 1.15, o.mine and clamp(1.2 - d / 15000, .6, 1.15) or clamp(.85 - d / 8000, 0, .85)) end
	if o.hit then v = math.max(v, o.mine and clamp(1.15 - d / 20000, .65, 1.1) or clamp(.8 - d / 11000, 0, .8)) end; if v < .03 then return end -- your own hits are always heard
	local k; if o.jet then local n = math.random(1, 3); if n == lastJ then n = n % 3 + 1 end; lastJ = n; k = "jet" .. n else k = d > 3400 and not (o.hit and o.mine) and pick("far", 2) or pick(size > 40 and "big" or "blast", 3) end
	local near = o.jet or o.hit or v > .35; local late = math.min(d / 340, .05 + d / 5200, o.hit and .9 or 1.4); play(k, v * (near and 1.3 or 1), { rate = o.jet and rand(.94, 1.05) or clamp(1.2 - size / 170, .74, 1.2) * rand(.93, 1.07), late = late, at = pos, hot = near, clear = o.mine or o.hit }); if v > .4 then task.delay(late, press, math.min(.6, v * .55), .35) end
end
--- The pressure wave reaches your jet. k: 0 a nudge, 1 it nearly breaks you.
function a.shock(k) if not every("shock", .18) then return end; if raid("shock") then play("shock", .35 + k * 1.1, { rate = rand(.94, 1.06) * (1.15 - k * .2), hot = true }) else play("sonic", .25 + k * .9, { rate = rand(.8, .95), hot = true }); if k > .3 then play(pick("struck", 2), k, { rate = .7, hot = true }) end end; if k > .3 then press(.5, .5) end end
local sirenT = 0; function a.siren() sirenT = math.max(sirenT, 21) end
function a.launch(pos, w, mine)
	local d, t = (pos - G.camPos).Magnitude, w.type; if t == "ballistic" then local v, late = clamp(1.3 - d / 30000, .35, 1.2), math.min(d / 340, 1.6); if raid("lift") then return play("lift", v, { rate = rand(.94, 1.04), late = late, at = pos, hot = true, clear = true }) end; return play("sam", v, { rate = .6, late = late, at = pos, hot = true, clear = true }) end; if t == "bomb" or t == "glide" then return end; local own = mine and d < 400; local v = own and 1.15 or clamp(1.05 - d / 4200, 0, 1)
	local k = t == "rocket" and pick("rocket", 2) or t == "cruise" and "cruise" or w.sam and d > 250 and "sam" or w.cls == "ir" and "fox2" or w.heavy and "fox4" or "fox3"; play(k, v * (t == "rocket" and .75 or 1), { rate = rand(.95, 1.05), late = own and 0 or math.min(d / 340, .9), at = not own and pos or nil, hot = own or d < 1200 }); if own and t ~= "rocket" then press(.45, .5) end
end
function a.release() play("release", .9) end; function a.flare(pos) play("flares", clamp(1 - (pos - G.camPos).Magnitude / 900, 0, 1) * .9, { rate = rand(.95, 1.05), at = pos }) end
function a.hit(n) if (n or 0) > 20 then if every("struck", .2) then play(pick("struck", 2), 1.3, { rate = rand(.92, 1.06), hot = true }); press(.6, .5) end elseif every("clank", .09) then play(pick("hit", 2), .95, { rate = rand(.85, 1.15) }) end end
function a.pang(pos) if every("pang", .06) then play(pick("pang", 3), clamp(1.5 - (pos - G.camPos).Magnitude / 1900, .25, 1.3), { rate = rand(.85, 1.2), at = pos, hot = true }) end end
function a.thunder(n, vol, late) play("thunder" .. n, vol, { rate = rand(.9, 1.08), late = late }) end
function a.tear() play("tear", 1) end; function a.sonic() play("sonic", 1) end; function a.whoosh() play("whoosh", 1, { rate = rand(.95, 1.15) }) end; function a.no() if every("no", .2) then play("no", .6, { dry = true }) end end; function a.click() play("click", .5, { ui = true }) end; function a.swish(r, v) play("whoosh", v or .25, { ui = true, rate = r or 1.6 }) end; function a.fitted() play("fit", .85, { ui = true }) end
function a.rival() play("rival", .85, { ui = true }); press(.45, 1.2) end; function a.promoted() play("rank", .95, { ui = true }) end; function a.won() play("order", .9, { ui = true, late = .2 }); play("medal", .6, { ui = true, late = .9 }) end
function a.caution(k) k = k or "pull"; if level == 2 and k ~= "pull" then return end; local gap = k == "pull" and .42 or k == "stall" and .75 or 2.6; if every("caution", gap) then play(k == "damage" and "caution" or k, k == "pull" and .95 or k == "stall" and .55 or .8, { dry = true }) end end
--- Radar warning: 0 silent, 1 somebody is locked on, 2 missile in the air.
function a.rwr(l, tti) tti = tti or 9; if l > 0 and not seen then play("new", .8, { dry = true }) end; if l > 0 then seen = true; seenT = G.time + 6 elseif G.time > seenT then seen = false end; loop("launch", l == 2 and .62 or 0, clamp(1.35 - tti * .05, 1, 1.35)); loop("locked", l == 1 and .34 or 0, 1); level = l end
function a.lockTone(k, cls) local ir = cls == "ir" and k > 0; loop("growl", ir and k < 1 and .16 + k * .10 or 0, .9 + k * .25); loop("growl2", ir and k >= 1 and .24 or 0, 1); if cls ~= "ir" and k >= 1 and not wasLock then play("lock", .6, { dry = true }) end; wasLock = k >= 1 end
-- ---------- every frame ----------
-- each jet's own cannon: sound, loudness, how far the engine steps back while it fires, rounds a second in the recording
local GUN = { f15ex = { "m61", 1, .38, 100 }, ngf = { "laser", .95, .34, 1 }, sr72 = { "etc30", 1.9, .62, 40 }, f22 = { "m61b", .92, .34, 110 }, f35 = { "gau22", 1.25, .46, 55 }, su57 = { "gsh", 1.75, .58, 27.5 }, a10 = { "gau8", 2.6, .8, 65 } }; local function gunOf(p) return GUN[p.id] or (p.spec.gun and (p.spec.gun.laser and GUN.ngf or GUN.f15ex)) end
local wasFiring, mine, other, chain, chainT, kills, over = false, nil, nil, 0, 0, 0, nil
local function cannons(p)
	local g = p.spec.gun and gunOf(p); local f = g and G.time - (p.gun.hot or -9) < .07; if mine and (not g or mine ~= g[1]) then loop(mine, 0) end
	if g then mine = g[1]; loop(mine, f and g[2] or 0, clamp(p.spec.gun.laser and 1 or p.spec.gun.rpm / 60 / g[4], .85, 1.18)); if f then press(g[3], .10) elseif wasFiring then play(mine .. "t", g[2] * .62, { hot = true }) end; wasFiring = f end
	local n, best = nil, 1700; for _, q in ipairs(G.aircraft) do if q ~= p and q.alive and q.gun and G.time - (q.gun.hot or -9) < .09 then local d = (q.pos - G.camPos).Magnitude; if d < best then best = d; n = q end end end; local e = n and gunOf(n); if other and (not e or other ~= e[1]) then loop(other, 0, 1, "far" .. other) end; if e then other = e[1]; loop(other, e[2] * .62 * (1 - best / 1700) ^ 1.3, 1, "far" .. other, fx) end
end
local past = {}; local function near(p, dt) -- jets, missiles and bullets that go by
	local n, best = nil, 1500; for _, m in ipairs(G.missiles) do if m.alive then local d = (m.pos - G.camPos).Magnitude; if m.burning and d < best and m.t and m.t > .5 then best = d; n = m end; if m.owner ~= p and d < 90 and every("miss", 1.2) then a.whoosh(); G.shake = math.max(G.shake or 0, .5) end end end; loop("mroar", n and (1 - best / 1500) ^ 1.8 * (n.target == p and 1.1 or .6) or 0, n and n.target == p and 1.12 or .95)
	local fall, soon = 7000, 99; for _, m in ipairs(G.missiles) do if m.alive and m.type == "ballistic" then soon = math.min(soon, m.eta or 99); if (m.entry or 0) > .2 then fall = math.min(fall, (m.pos - G.camPos).Magnitude) end end end; if soon < 14 then a.siren() end; sirenT = sirenT - dt
	local roar = (1 - fall / 7000) ^ 1.5 * 1.15; if raid("reentry") then loop("reentry", roar, .9 + .25 * (1 - fall / 7000)) else loop("mroar", roar, .6, "fallroar") end; if raid("siren") then loop("siren", sirenT > 0 and clamp(sirenT / 4, 0, 1) * .34 or 0, 1, nil, fx) end
	for _, q in ipairs(G.aircraft) do if q ~= p and q.alive then local d = (q.pos - G.camPos).Magnitude; if d < 240 and (past[q] or 1e9) >= d and (q.vel - p.vel).Magnitude > 140 and every("flyby", 3) then play("flyby", clamp((q.vel - p.vel).Magnitude / 300, .5, 1.1), { rate = rand(.9, 1.2), at = q.pos }) end; past[q] = d end end
	for i, b in ipairs(Weapons.bullets) do if i > 200 then break end; if b.o ~= p and (b.p - G.camPos).Magnitude < 22 and every("snap", .05) then play(pick("snap", 3), 1.4, { rate = rand(.85, 1.2), at = b.p, hot = true }) end end
end
local function news(dt) -- kills in a row ring higher every time
	chainT = chainT - dt; if chainT <= 0 then chain = 0 end; if G.kills > kills then chain = chain + 1; chainT = 12; play("kill", .95, { ui = true, rate = 2 ^ (({ 0, 2, 4, 7, 9, 12, 14, 16 })[math.min(chain, 8)] / 12) }); press(.3, .25) end; kills = G.kills; local m = G.mission; local o = m and m.over; if o ~= over and m then if o == true then a.won() elseif o == false then a.no() end end; over = o
end
function A.update(p, on, view, dt)
	dt = dt or .016; duckT = duckT - dt; local back = duckT > 0 and 1 - duck or 1; eng.Volume = eng.Volume + (back - eng.Volume) * Core.damp(duckT > 0 and 30 or 4, dt)
	if on and p and p.alive then
		local inside = view == 2; for i, q in ipairs(hull) do local w = inside and (i == 3 and -9 or -22) or 0; if q.HighGain ~= w then q.HighGain = w end end
		local h, ab, s, m = p.heat, p.ctl.boost and p.dying <= 0 and 1 or 0, p.speed / 340, inside and .8 or 1; local hog, deep, hush = p.id == "a10", p.id == "b1b" and .86 or 1, p.id == "f117" and .62 or 1
		loop("engine", (.30 + h * .34) * m * hush, (.82 + h * .30) * deep); loop("burner", (p.spec.noAB and 0 or ab * .62 + math.max(0, h - .7) * .3) * m, (.94 + h * .1) * deep); loop("turbine", hog and .26 or .10 + .05 * (1 - h), (hog and .55 or .72) + h * .38); loop("wind", clamp(s * s * .16 + math.max(0, p.g - 4) * .05 + math.max(0, math.abs(p.aoa) - .2) * .5, 0, .6), .8 + clamp(s, 0, 1.6) * .35); loop("buffet", clamp((G.shake or 0) * .55, 0, .9), 1); loop("rain", View.weather == "storm" and not View.winter and .5 or 0, 1); cannons(p); near(p, dt); news(dt); if p.hp / p.maxHp < .3 then a.caution("damage") end
	else for _, l in pairs(loops) do l.want = 0 end; sirenT = 0; level = 0; kills = G.kills or 0; over = nil; wasFiring = false end; glide(dt)
end
-- ---------- music ----------
local music; if id("music") then music = Instance.new("Sound"); music.Name = "HangarMusic"; music.SoundId = id("music"); music.Looped = true; music.Volume = 0; music.SoundGroup = song; music.Parent = master end; local playing = false
function A.music(on) if not music then return end; if G.settings.music == false then on = false end; if on == playing then return end; playing = on; if on and not music.Playing then music:Play() end; TweenService:Create(music, TweenInfo.new(on and 2.5 or 1.4), { Volume = on and .55 or 0 }):Play(); if not on then task.delay(1.6, function() if not playing then music:Pause() end end) end end
--- Roblox keeps uploaded sounds locked until the game is allowed to play them. Says so instead of staying silent.
function A.locked() return FILE ~= nil and music ~= nil and not music.IsLoaded end
Fx.sound = function(_, pos, vol) a.boom(pos, vol * 30) end
return A
