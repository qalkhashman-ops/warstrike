-- Rain, snow, lightning, searchlights, lit cities and the blur of fast movement.
local WS = game:GetService("ReplicatedStorage"):WaitForChild("WS"); local Core, World = require(WS.Core), require(WS.World); local View, X = require(script.Parent:WaitForChild("View")), require(script.Parent:WaitForChild("JetFx")); local G, S, Q, V3, RGB = Core.G, View.S, View.Q, Vector3.new, Color3.fromRGB; local Light = View.light
local W = {}; local keys = X.keys; local air = Light.state; local falling, lamplit, night = -1, nil, nil
-- ---------- what falls ----------
local cloudBox = View.part({ Name = "Falling", Size = V3(46, 26, 46) * Q, Transparency = 1 })
local function falls(pic, props) local e = X.emitter(cloudBox, pic, props); e.Shape = Enum.ParticleEmitterShape.Box; e.ShapeStyle = Enum.ParticleEmitterShapeStyle.Volume; return e end
local rain = falls("spark", { Rate = 420, Lifetime = NumberRange.new(.28, .42), Speed = NumberRange.new(40 * Q, 52 * Q), EmissionDirection = Enum.NormalId.Bottom, SpreadAngle = Vector2.new(3, 3), Rotation = NumberRange.new(0, 0), Orientation = Enum.ParticleOrientation.VelocityParallel, Squash = NumberSequence.new(1.9), LightInfluence = .6, LightEmission = .1, Color = ColorSequence.new(RGB(190, 204, 220)), Size = NumberSequence.new(.55 * Q), Transparency = keys({ 0, 1 }, { .2, .55 }, { .8, .55 }, { 1, 1 }) })
local snow = falls("glow", { Rate = 300, Lifetime = NumberRange.new(1.4, 2.4), Speed = NumberRange.new(3 * Q, 7 * Q), EmissionDirection = Enum.NormalId.Bottom, SpreadAngle = Vector2.new(50, 50), LightInfluence = 1, LightEmission = 0, Size = keys({ 0, .16 * Q }, { 1, .16 * Q }), Transparency = keys({ 0, 1 }, { .2, .1 }, { .8, .1 }, { 1, 1 }) })
-- ---------- lightning ----------
local boltT, bolts = 3, {}
local function channel(a, b, w, depth, out) -- a jagged line of beams from a to b, in studs
	local pts = { a, b }; for _ = 1, depth do local q = { pts[1] }; for i = 2, #pts do local p, r = pts[i - 1], pts[i]; local L = (r - p).Magnitude; q[#q + 1] = p:Lerp(r, .4 + math.random() * .2) + V3(math.random() - .5, (math.random() - .5) * .4, math.random() - .5) * L * .32; q[#q + 1] = r end; pts = q end
	for i = 2, #pts do local p, r = pts[i - 1], pts[i]; local L = (r - p).Magnitude; local part = View.part({ Name = "Bolt", Size = V3(w, w, L + w), CFrame = CFrame.lookAt((p + r) / 2, r), Color = RGB(214, 226, 255), Material = Enum.Material.Neon }); out[#out + 1] = part end; return pts
end
local function strike()
	local cam = workspace.CurrentCamera.CFrame; local f = cam.LookVector; local a = math.atan2(f.X, f.Z) + (math.random() * 2 - 1) * (math.random() < .7 and .7 or 3.1); local d = 3500 + math.random() * 20000; local x, z = G.camPos.X + math.sin(a) * d, G.camPos.Z + math.cos(a) * d; local y = World.surfaceAt(x, z); local w = .2 + d * .00005; local out = {}
	local pts = channel(V3(x + math.random(-1200, 1200), 8200, z + math.random(-1200, 1200)) * S, V3(x, y, z) * S, w, 5, out); for _ = 1, 3 do local p = pts[math.random(4, #pts - 8)]; channel(p, p + V3(math.random() - .5, -.6, math.random() - .5) * (p.Y * .7), w * .45, 3, out) end
	table.insert(bolts, { parts = out, t = 0 }); Light.strike(math.clamp(1.25 - d / 30000, .35, 1.1)); local n = d < 5000 and 1 or d < 9000 and 2 or d < 15000 and 3 or 4; G.audio.thunder(n, math.clamp(1.15 - d / 32000, .25, 1), math.min(d / 525, 20)); if d < 9000 then G.fx.column(V3(x, y, z), 4, 12) end
end
-- ---------- searchlights and beacons ----------
local lamps
local function buildLamps()
	lamps = {}; local folder = Instance.new("Folder"); folder.Name = "Searchlights"; folder.Parent = View.root; W.lampFolder = folder
	for _, s in ipairs(World.sites) do for i = 1, s.type == "city" and 3 or 2 do
		local a = i * 2.3 + s.x; local r = (s.r or 1500) * .55; local x, z = s.x + math.cos(a) * r, s.z + math.sin(a) * r; local at = V3(x, World.surfaceAt(x, z) + 6, z) * S; local p = View.part({ Name = "Lamp", Size = V3(1, 1, 1), CFrame = CFrame.new(at), Color = RGB(230, 240, 255), Material = Enum.Material.Neon, Shape = Enum.PartType.Ball, Parent = folder }); local a0, a1 = Instance.new("Attachment"), Instance.new("Attachment"); a0.Parent = p; a1.Parent = p
		local b = Instance.new("Beam"); b.Attachment0 = a0; b.Attachment1 = a1; b.Width0 = 1.4; b.Width1 = 52; b.FaceCamera = true; b.Segments = 1; b.LightEmission = 1; b.LightInfluence = 0; b.Brightness = 1.3; b.Color = ColorSequence.new(s.team == 0 and RGB(206, 226, 255) or RGB(255, 226, 196)); b.Transparency = keys({ 0, .55 }, { .25, .86 }, { 1, 1 }); b.Texture = View.img("wisp"); b.TextureMode = Enum.TextureMode.Stretch; b.TextureLength = .6; b.TextureSpeed = .05; b.Parent = p; lamps[#lamps + 1] = { a1 = a1, t = math.random() * 9, k = .10 + math.random() * .08 }
	end end
end
--- Rain or snow, lit windows and searchlights follow the weather. Called every frame, and does something only when it has changed.
function W.set()
	local r = air.rain; if math.abs(r - falling) > .02 or r == 0 and falling ~= 0 or W.winter ~= (View.winter == true) then falling = r; W.winter = View.winter == true; rain.Enabled = r > .02 and not W.winter; snow.Enabled = r > .02 and W.winter; rain.Rate = 420 * r; snow.Rate = 300 * r end
	local on = air.lamps > .45; if on ~= lamplit then lamplit = on; View.cityLights(on) end; local dark = air.night > .6; if dark ~= night then night = dark; if night and not lamps then buildLamps() end; if W.lampFolder then W.lampFolder.Parent = night and View.root or nil end end
end
local oldLook, swing = nil, 0
--- cam: the camera's CFrame in studs. fast: metres per second.
function W.update(dt, cam, fast)
	W.set(); if falling > .02 then cloudBox.CFrame = CFrame.new(cam.Position + cam.LookVector * math.clamp(fast * S * .22, 4 * Q, 30 * Q) + V3(0, 9 * Q, 0)) end
	if air.storm > .5 then boltT = boltT - dt; if boltT < 0 then boltT = 1.8 + math.random() * 6; strike() end end
	for i = #bolts, 1, -1 do local b = bolts[i]; b.t = b.t + dt; local t = b.t; local k = t < .07 and 0 or t < .12 and .8 or t < .2 and .05 or math.min(1, .3 + (t - .2) * 3); for _, p in ipairs(b.parts) do p.Transparency = k end; if t > .45 then for _, p in ipairs(b.parts) do p:Destroy() end; table.remove(bolts, i) end end
	if night and lamps then for _, l in ipairs(lamps) do l.t = l.t + dt * l.k; l.a1.Position = V3(math.sin(l.t * 2.1) * .5, 1, math.cos(l.t * 1.3) * .5).Unit * 430 end end
	local look = cam.LookVector; if oldLook and dt > 0 then local turn = (look - oldLook).Magnitude / dt; swing = swing + (turn - swing) * Core.damp(9, dt) end; oldLook = look; return G.settings.motion ~= false and math.clamp((swing - .55) * 3.2, 0, 4.5) or 0 -- how much fast turning blurs the picture
end
return W
