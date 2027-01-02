--[[ LightingController: sun, sky, clouds, air and camera look, in one place.

	local Light = require(path.LightingController)
	Light.start({ loop = true })              -- makes everything and runs by itself
	Light.setWeather("Thunderstorm", 20)      -- Clear, Cloudy, Foggy, Haze, Rainy or Thunderstorm, over 20 seconds
	Light.setTime("sunset", 1)                -- golden (16.4, the default), dawn, day, sunset or night
	Light.change(true)                        -- lets the weather change on its own every few minutes
	Light.strike(1)                           -- one flash of lightning
	Light.focus(12)                           -- soft background behind something 12 studs away (menus only); Light.focus() for flight

	Any change can interrupt another one: it always starts from what is on screen. ]]
local Lighting = game:GetService("Lighting"); local RGB, V3 = Color3.fromRGB, Vector3.new; local C = { time = "golden", weather = "Clear", state = {} }

-- ---------- 1. what never changes ----------
local FIXED = { GlobalShadows = true, ShadowSoftness = .15, EnvironmentDiffuseScale = 1, EnvironmentSpecularScale = 1, GeographicLatitude = 35 }
local BLOOM = { Intensity = .55, Size = 24, Threshold = 1.6 } -- above 1.6 only fire, flares, tracers and the sun are left
local RAYS = { Intensity = .15, Spread = .75 }
local DEPTH = { Enabled = false, FarIntensity = .3, NearIntensity = 0, InFocusRadius = 14 }

-- ---------- 2. the time of day ----------
-- air, decay: the colour of the painted horizon under the sun and opposite it. shade: light in the shadows outdoors. top: warmth on sunlit surfaces. level: how bright grey weather is at that hour
-- sun: where the sun stood when the sky was painted. near, far, glow, sea: for the cloud cards and the water of the game
C.TIMES = {
	golden = { clock = 16.4, bright = 2.8, expose = -.1, air = RGB(240, 214, 180), decay = RGB(150, 160, 174), shade = RGB(52, 66, 94), inside = RGB(26, 33, 47), top = RGB(92, 48, 2), tint = RGB(255, 251, 244), disc = 12, level = 1, sun = V3(-.8952, .3986, .1994), near = RGB(255, 242, 222), far = RGB(226, 216, 208), glow = RGB(255, 246, 222), sea = RGB(22, 72, 92), shine = .2, night = 0 },
	dawn = { clock = 6.62, bright = 2.5, expose = -.05, air = RGB(244, 206, 160), decay = RGB(148, 150, 164), shade = RGB(54, 64, 90), inside = RGB(26, 32, 45), top = RGB(112, 54, 0), tint = RGB(255, 250, 241), disc = 14, level = .94, sun = V3(.967, .1584, .1994), near = RGB(255, 230, 196), far = RGB(240, 204, 172), glow = RGB(255, 240, 200), sea = RGB(28, 72, 90), shine = .2, night = 0 },
	day = { clock = 13.9, bright = 3, expose = -.1, air = RGB(200, 217, 230), decay = RGB(146, 166, 188), shade = RGB(54, 70, 100), inside = RGB(27, 34, 48), top = RGB(34, 20, 2), tint = RGB(255, 253, 249), disc = 11, level = 1, sun = V3(-.4676, .8612, .1994), near = RGB(255, 255, 255), far = RGB(210, 228, 242), glow = RGB(255, 253, 244), sea = RGB(18, 86, 114), shine = .17, night = 0 },
	sunset = { clock = 17.42, bright = 2.4, expose = -.04, air = RGB(246, 188, 146), decay = RGB(142, 130, 148), shade = RGB(54, 58, 86), inside = RGB(26, 29, 43), top = RGB(124, 50, 0), tint = RGB(255, 249, 243), disc = 14, level = .86, sun = V3(-.9686, .1482, .1994), near = RGB(255, 220, 200), far = RGB(230, 184, 174), glow = RGB(255, 236, 206), sea = RGB(22, 54, 70), shine = .2, night = .12 },
	night = { clock = .5, bright = 2, expose = .25, air = RGB(40, 76, 98), decay = RGB(14, 28, 46), shade = RGB(30, 48, 66), inside = RGB(14, 18, 26), top = RGB(0, 10, 8), tint = RGB(216, 236, 250), disc = 11, level = .2, near = RGB(58, 84, 100), far = RGB(34, 62, 78), glow = RGB(90, 120, 130), sea = RGB(8, 26, 36), shine = .32, night = 1, glare = 0, rays = 0 } }

-- ---------- 3. the weather ----------
-- bright: share of the sunlight that comes through. expose: added to the hour's own. mix: how far air and clouds turn from the hour's colours to the grey ones here
-- cover, thick, cloud: the Clouds object. cards: share of the drawn clouds you fly past. closed: the blue sky is gone. rain, storm: for whoever lets it fall and strikes lightning
C.WEATHER = {
	Clear = { bright = 1, expose = 0, density = .28, haze = .9, glare = .35, cover = .52, thick = .34, cloud = RGB(255, 252, 246), mix = 0, air = RGB(200, 210, 220), decay = RGB(140, 150, 165), shade = RGB(86, 96, 116), tint = RGB(255, 255, 255), contrast = .14, color = .02, rays = 1, cards = .4, rain = 0, storm = 0, dim = 0, wind = 8 },
	Cloudy = { bright = .74, expose = .03, density = .33, haze = 1.35, glare = .16, cover = .78, thick = .62, cloud = RGB(226, 230, 236), mix = .5, air = RGB(198, 206, 216), decay = RGB(136, 147, 160), shade = RGB(70, 82, 104), tint = RGB(248, 251, 255), contrast = .14, color = -.01, rays = .4, cards = .85, rain = 0, storm = 0, dim = .05, wind = 16 },
	Haze = { bright = .86, expose = 0, density = .44, haze = 2.5, glare = .5, cover = .46, thick = .24, cloud = RGB(255, 242, 222), mix = .5, air = RGB(232, 208, 172), decay = RGB(164, 154, 142), shade = RGB(74, 76, 88), tint = RGB(255, 249, 238), contrast = .11, color = -.02, rays = .7, cards = .3, rain = 0, storm = 0, dim = .03, wind = 5 },
	Foggy = { bright = .5, expose = .04, density = .7, haze = 3.2, glare = 0, cover = .92, thick = .7, cloud = RGB(206, 211, 217), mix = .92, air = RGB(184, 191, 198), decay = RGB(156, 163, 171), shade = RGB(112, 119, 130), tint = RGB(247, 250, 255), contrast = .08, color = -.07, rays = 0, cards = 0, rain = 0, storm = 0, dim = .12, wind = 4, closed = true },
	Rainy = { bright = .45, expose = .04, density = .52, haze = 2.4, glare = 0, cover = .96, thick = .86, cloud = RGB(150, 157, 167), mix = .94, air = RGB(146, 156, 167), decay = RGB(102, 112, 124), shade = RGB(92, 102, 118), tint = RGB(232, 241, 252), contrast = .13, color = -.08, rays = 0, cards = .9, rain = .75, storm = 0, dim = .22, wind = 26, closed = true },
	Thunderstorm = { bright = .34, expose = .02, density = .6, haze = 2.7, glare = 0, cover = 1, thick = 1, cloud = RGB(96, 102, 113), mix = 1, air = RGB(110, 119, 131), decay = RGB(58, 66, 78), shade = RGB(78, 89, 107), tint = RGB(220, 232, 248), contrast = .17, color = -.12, rays = 0, cards = 1, rain = 1, storm = 1, dim = .3, wind = 42, closed = true } }
C.ORDER = { "Clear", "Cloudy", "Haze", "Foggy", "Rainy", "Thunderstorm" }
local CHANCE = { Clear = 30, Cloudy = 22, Haze = 14, Rainy = 14, Thunderstorm = 12, Foggy = 8 } -- of 100, when it changes on its own
local SLOT, EASE = 150, 24 -- seconds from one change to the next, and how long it takes

-- ---------- what is in the game ----------
local air, bloom, rays, grade, lens, clouds; local skies, shown, image = {}, nil, nil
local function make(class, props, parent) -- uses one that is already there
	parent = parent or Lighting; local e = parent:FindFirstChild("LC_" .. class); if not e then e = Instance.new(class); e.Name = "LC_" .. class end; for k, x in pairs(props) do e[k] = x end; e.Parent = parent; return e
end
local FACES = { SkyboxFt = "ft", SkyboxBk = "bk", SkyboxLf = "lf", SkyboxRt = "rt", SkyboxUp = "up", SkyboxDn = "dn" }
--- The sky of an hour, or a closed one. Falls back to the older paintings while the new pictures are still being checked by Roblox.
local function sky(name)
	if skies[name] then return skies[name] end; local s = Instance.new("Sky"); s.Name = "Sky_" .. name; s.CelestialBodiesShown = true; local t = C.TIMES[name]; s.SunAngularSize = t and t.disc or 0; s.MoonAngularSize = name == "night" and 9 or 0; s.StarCount = name == "night" and 3000 or 0; local all = image ~= nil
	if image then for _, f in pairs(FACES) do if image("dome_" .. name .. "_" .. f) == "" then all = false end end end
	if all then for face, f in pairs(FACES) do s[face] = image("dome_" .. name .. "_" .. f) end elseif image then local old = ({ golden = "dawn", overcast = "storm", murk = "storm" })[name] or name; local side, up, down = image(old .. "_side"), image(old .. "_up"), image(old .. "_down"); if side ~= "" then s.SkyboxFt = side; s.SkyboxBk = side; s.SkyboxLf = side; s.SkyboxRt = side; s.SkyboxUp = up; s.SkyboxDn = down end end
	if image and image("sun") ~= "" then s.SunTextureId = image("sun") end; skies[name] = s; return s
end
local function skyFor(time, weather) return C.WEATHER[weather].closed and (time == "night" and "murk" or "overcast") or time end
--- Puts up a sky, and turns it until its painted glow stands behind the real sun.
local function raise(name)
	if shown == name then return end; local s = sky(name); for k, q in pairs(skies) do if k ~= name then q.Parent = nil end end; shown = name; local t = C.TIMES[name]
	if t and t.sun then local d = Lighting:GetSunDirection(); if math.abs(d.X) + math.abs(d.Z) > .05 then local off = math.deg(math.atan2(d.X, d.Z) - math.atan2(t.sun.X, t.sun.Z)); off = (off + 180) % 360 - 180; if math.abs(off) > 1.5 then pcall(function() s.SkyboxOrientation = V3(0, off, 0) end) end end end
	s.Parent = Lighting
end

-- ---------- mixing an hour with a weather ----------
local function dimmed(c, k) return Color3.new(c.R * k, c.G * k, c.B * k) end
local function times(a, b) return Color3.new(a.R * b.R, a.G * b.G, a.B * b.B) end
local function blend(time, weather)
	local t, w = C.TIMES[time], C.WEATHER[weather]; local m, L = w.mix, t.level; local function grey(a, b) return a:Lerp(dimmed(b, L), m) end; local under = w.closed and .58 or 1 -- under a closed sky the cards are scraps of dark cloud
	return { bright = t.bright * w.bright, expose = t.expose + w.expose, density = w.density, haze = w.haze, glare = w.glare * (t.glare or 1), air = grey(t.air, w.air), decay = grey(t.decay, w.decay), shade = t.shade:Lerp(dimmed(w.shade, .35 + .65 * L), m), inside = t.inside, top = dimmed(t.top, w.bright ^ 2), tint = times(t.tint, w.tint), contrast = w.contrast, color = w.color, rays = RAYS.Intensity * w.rays * (t.rays or 1), bloom = BLOOM.Intensity,
		cover = w.cover, thick = w.thick, cloud = times(t.near:Lerp(Color3.new(L, L, L), m), w.cloud), cards = w.cards * (.5 + .5 * L), near = dimmed(grey(t.near, w.cloud), under), far = dimmed(grey(t.far, w.air), w.closed and .8 or 1), glow = dimmed(grey(t.glow, w.cloud), under), sea = t.sea:Lerp(dimmed(RGB(36, 54, 64), L), m * .7), shine = t.shine, rain = w.rain, storm = w.storm, night = math.max(t.night, w.dim), lamps = math.max(t.night, w.rain, w.closed and .5 or 0), wind = w.wind }
end
local now, move = nil, nil; local lastShut, lastDark = 0, 0; local flash, flashT, flashP, lit = 0, 9, 0, false
local function rise(a, b, x) local k = math.clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) end
--- Writes the mixture into the game. shut: 0 to 1, the clouds close while the painted sky behind them is exchanged. dark: a short blink when the hour changes.
local function apply(shut, dark)
	lastShut, lastDark = shut, dark; local n = now; Lighting.Brightness = n.bright + flash * 3.2; Lighting.ExposureCompensation = n.expose + flash * .9 - dark * 4; Lighting.OutdoorAmbient = n.shade; Lighting.Ambient = n.inside; Lighting.ColorShift_Top = n.top
	air.Density = n.density; air.Haze = math.max(n.haze, 3 * shut); air.Glare = n.glare; air.Color = n.air; air.Decay = n.decay; grade.TintColor = n.tint; grade.Contrast = n.contrast; grade.Saturation = n.color; rays.Intensity = n.rays * (1 - shut)
	if clouds then clouds.Cover = n.cover + (1 - n.cover) * shut; clouds.Density = n.thick + (1 - n.thick) * shut; clouds.Color = n.cloud end
	local s = C.state; for k, x in pairs(n) do s[k] = x end; s.cards = n.cards + (1 - n.cards) * shut * .5; s.version = (s.version or 0) + 1
end
local function go(time, weather, seconds)
	assert(C.TIMES[time], "no such time of day: " .. tostring(time)); assert(C.WEATHER[weather], "no such weather: " .. tostring(weather)); local hour = time ~= C.time or not now; C.time = time; C.weather = weather; local to = blend(time, weather); local behind = skyFor(time, weather)
	if not now or (seconds or 0) <= 0 then now = to; move = nil; Lighting.ClockTime = C.TIMES[time].clock; raise(behind); apply(0, 0); return end
	local from = {}; for k, x in pairs(now) do from[k] = x end; move = { from = from, to = to, t = 0, T = seconds, sky = behind, swap = behind ~= shown, hour = hour or (move and move.hour and not move.done), shut = lastShut, dark = lastDark }
end

-- ---------- what others call ----------
function C.setWeather(name, seconds) C.changing = nil; if name ~= C.weather then go(C.time, name, seconds or 12) end end
function C.setTime(name, seconds) if name ~= C.time then go(name, C.weather, seconds or 1) end end
--- Both at once.
function C.set(time, weather, seconds) C.changing = nil; if time ~= C.time or weather ~= C.weather or not now then go(time, weather, seconds or 0) end end
--- The weather at a moment. Every player works it out from the same clock, so a whole server sees the same sky.
function C.forecast(seed, slot) local r = (seed * 7919 + slot * 104729 + 1) % 2147483647; for _ = 1, 4 do r = r * 16807 % 2147483647 end; r = r / 2147483647 * 100; for _, name in ipairs(C.ORDER) do r = r - CHANCE[name]; if r < 0 then return name end end; return "Clear" end
--- Lets the weather change by itself. clock: a function with the time in seconds (one clock for the whole server when it is shared); without it the weather starts clear.
function C.change(on, seed, clock) if not on then C.changing = nil; return end; local t0 = os.clock(); C.changing = { seed = seed or 1, clock = clock, t0 = t0, look = 0 }; if clock then go(C.time, C.forecast(C.changing.seed, math.floor(clock() / SLOT)), 0) elseif C.weather ~= "Clear" then go(C.time, "Clear", 0) end end
--- A flash of lightning: two short pulses. power: 0 to 1, weaker when it is far away.
function C.strike(power) flashT = 0; flashP = math.clamp(power or 1, 0, 1.1) end
--- Soft background for menus. Without a distance it is off, so that a dogfight stays sharp.
function C.focus(d) lens.Enabled = d ~= nil; if d then lens.FocusDistance = d end end
--- Call once per frame, unless it was started with loop = true.
function C.step(dt)
	local ch = C.changing; if ch then ch.look = ch.look - dt; if ch.look <= 0 then ch.look = 1; local slot = math.floor((ch.clock and ch.clock() or os.clock() - ch.t0) / SLOT); local want = not ch.clock and slot == 0 and "Clear" or C.forecast(ch.seed, slot); if want ~= C.weather then go(C.time, want, EASE) end end end
	if flashT < .7 then flashT = flashT + dt; local t = flashT; flash = flashP * math.max(math.exp(-t * 11), t > .15 and .8 * math.exp(-(t - .15) * 9) or 0); if flashT >= .7 then flash = 0 end; lit = true end
	if move then
		local m = move; m.t = m.t + dt; local k = math.min(m.t / m.T, 1); local s = k * k * (3 - 2 * k); for name, b in pairs(m.to) do local a = m.from[name]; if type(b) == "number" then now[name] = a + (b - a) * s else now[name] = a:Lerp(b, s) end end
		local shut, dark = 0, 0; if m.hour then dark = rise(0, .46, k) * (1 - rise(.54, 1, k)) elseif m.swap then shut = rise(0, .42, k) * (1 - rise(.58, 1, k)) end
		local let = 1 - rise(0, .4, k); shut = math.max(shut, m.shut * let); dark = math.max(dark, m.dark * let)
		if k >= .5 and not m.done then m.done = true; if m.hour then Lighting.ClockTime = C.TIMES[C.time].clock end; raise(m.sky) end; apply(shut, dark); lit = false; if k >= 1 then move = nil end
	elseif lit then lit = flash > 0; Lighting.Brightness = now.bright + flash * 3.2; Lighting.ExposureCompensation = now.expose + flash * .9 end
end
--- opts.image: a function that gives the address of an uploaded picture by name. opts.loop: run on its own. opts.time, opts.weather: how to begin.
function C.start(opts)
	opts = opts or {}; image = opts.image; for k, x in pairs(FIXED) do Lighting[k] = x end
	pcall(function() Lighting.LightingStyle = Enum.LightingStyle.Realistic end); pcall(function() Lighting.PrioritizeLightingQuality = true end) -- the place file has both as well, in case a script may not
	for _, o in ipairs(Lighting:GetChildren()) do if o:IsA("Sky") or o:IsA("Atmosphere") then o:Destroy() end end -- only one of each can work
	air = make("Atmosphere", { Offset = .25 }); pcall(function() air.StartDistance = 60 end); -- no haze between you and your own jet
	 bloom = make("BloomEffect", BLOOM); rays = make("SunRaysEffect", RAYS); grade = make("ColorCorrectionEffect", {}); lens = make("DepthOfFieldEffect", DEPTH)
	local ground = workspace:FindFirstChildOfClass("Terrain"); if ground then clouds = ground:FindFirstChildOfClass("Clouds") or Instance.new("Clouds"); clouds.Enabled = true; clouds.Parent = ground end
	go(opts.time or C.time, opts.weather or C.weather, 0); if opts.loop then game:GetService("RunService").Heartbeat:Connect(C.step) end; return C
end
return C
