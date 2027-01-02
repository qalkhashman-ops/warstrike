-- What the air and the engines do around a jet: vapour over the wings, wingtip vortices, burner, smoke, contrails, spray close to the ground.
local WS = game:GetService("ReplicatedStorage"):WaitForChild("WS"); local Core, World = require(WS.Core), require(WS.World); local View = require(script.Parent:WaitForChild("View")); local G, clamp, S, Q, V3, RGB = Core.G, Core.clamp, View.S, View.Q, Vector3.new, Color3.fromRGB -- Q: for sizes written in studs
local X = {}; local WHITE = ColorSequence.new(Color3.new(1, 1, 1))
function X.keys(...) local t = {}; for _, k in ipairs({ ... }) do t[#t + 1] = NumberSequenceKeypoint.new(k[1], k[2]) end return NumberSequence.new(t) end
local keys = X.keys
function X.pic(name, other) local id = View.img(name); return id ~= "" and id or other or "rbxasset://textures/particles/smoke_main.dds" end
local SHEET = { smoke = Enum.ParticleFlipbookMode.OneShot, fire = Enum.ParticleFlipbookMode.OneShot, vapor = Enum.ParticleFlipbookMode.Loop }
--- A particle emitter that is off until somebody turns it on. pic: one of our own pictures.
function X.emitter(at, pic, props)
	local e = Instance.new("ParticleEmitter"); e.Enabled = false; e.Rate = 0; e.Texture = X.pic(pic); e.Rotation = NumberRange.new(0, 360); e.SpreadAngle = Vector2.new(180, 180); e.Speed = NumberRange.new(0, 0); e.LightInfluence = 1
	if SHEET[pic] and View.img(pic) ~= "" then e.FlipbookLayout = Enum.ParticleFlipbookLayout.Grid4x4; e.FlipbookMode = SHEET[pic]; if pic == "vapor" then e.FlipbookFramerate = NumberRange.new(0, 0); e.FlipbookStartRandom = true end end
	for k, v in pairs(props) do e[k] = v end; e.Parent = at; return e
end
--- A smoke line without gaps at any speed: the emitting box stretches from where it was to where it is.
local Wake = {}; Wake.__index = Wake
function X.wake(width, pic, props, perStud, parent)
	local p = View.part({ Name = "Wake", Size = V3(width, width, .05), Transparency = 1, Parent = parent }); local e = X.emitter(p, pic, props); e.Shape = Enum.ParticleEmitterShape.Box; e.ShapeStyle = Enum.ParticleEmitterShapeStyle.Volume; return setmetatable({ p = p, e = e, w = width, per = perStud / Q, most = 220 }, Wake)
end
function Wake:to(pos, on, dt, k) -- pos in studs
	local from = self.last; self.last = pos; if not on or not from then if self.on then self.on = false; self.e.Enabled = false end; if not on then self.last = nil end; return end
	local d = pos - from; local L = d.Magnitude; if L > 60 or L < .001 then return end; self.p.Size = V3(self.w, self.w, math.max(L, .02)); self.p.CFrame = CFrame.lookAt((pos + from) / 2, pos + d); self.e.Rate = math.min(L / math.max(dt, .004) * self.per * (k or 1), self.most); if not self.on then self.on = true; self.e.Enabled = true end
end
function Wake:off() self.e.Enabled = false; self.on = false; self.last = nil end
-- ---------- one jet ----------
local function att(hub, pos) local a = Instance.new("Attachment"); a.Position = pos; a.Parent = hub; return a end
--- A ribbon with torn, soft edges.
local function strand(hub, a, b, life, alpha, grow, len) local t = Instance.new("Trail"); t.Attachment0 = a; t.Attachment1 = b; t.Lifetime = life; t.FaceCamera = true; t.LightInfluence = .7; t.LightEmission = .1; t.Color = WHITE; t.Texture = View.img("wisp"); t.TextureMode = Enum.TextureMode.Static; t.TextureLength = len; t.Transparency = keys({ 0, 1 }, { .03, alpha }, { .5, alpha + (1 - alpha) * .45 }, { 1, 1 }); t.WidthScale = NumberSequence.new(1, grow); t.MinLength = .25 * Q; t.Enabled = false; t.Parent = hub; return t end
local function box(name, size, parent) return View.part({ Name = name, Size = size, Transparency = 1, Parent = parent }) end
function X.new(j)
	local spec, hub, f = j.spec, j.hub, j.folder; local x = { k = 0, cone = 0, wash = 0, t = 0 }; local tip = spec.tips[1] * S; local L = spec.length * S
	-- cloud over each wing and over the back: it is carried along, streams backwards and dissolves
	x.cloud = {}; for i = -1, 1 do
		local wide = i == 0 and tip.X * .5 or tip.X * .62; local b = box("Vapor", V3(wide, .12 * Q, L * (i == 0 and .34 or .17)), f); local r = clamp(tip.X * .36, .5 * Q, 1.5 * Q)
		local e = X.emitter(b, "vapor", { LockedToPart = true, EmissionDirection = Enum.NormalId.Back, SpreadAngle = Vector2.new(5, 9), Speed = NumberRange.new(L * 1.1, L * 2.1), Lifetime = NumberRange.new(.16, .34), Size = keys({ 0, r * .8 }, { .4, r * 1.7 }, { 1, r * 2.5 }), Transparency = keys({ 0, 1 }, { .2, .5 }, { .6, .7 }, { 1, 1 }), RotSpeed = NumberRange.new(-60, 60), LightEmission = .12 }); e.Shape = Enum.ParticleEmitterShape.Box; e.ShapeStyle = Enum.ParticleEmitterShapeStyle.Volume
		table.insert(x.cloud, { p = b, e = e, at = CFrame.new(i * tip.X * .5, tip.Y + (i == 0 and .42 or .16) * Q, i == 0 and L * .02 or tip.Z * .62) })
	end
	-- separated air behind a stalled wing stays where it was and rolls up into smoke
	x.torn = X.wake(tip.X * .9, "smoke", { Lifetime = NumberRange.new(.8, 1.7), Speed = NumberRange.new(.4 * Q, 2.2 * Q), Drag = 1.5, Size = keys({ 0, 1.6 * Q }, { .3, 3.6 * Q }, { 1, 7 * Q }), Transparency = keys({ 0, 1 }, { .08, .55 }, { .5, .8 }, { 1, 1 }), RotSpeed = NumberRange.new(-50, 50), LightEmission = .1 }, 1.4, f)
	-- the collar at Mach 1
	local cone = box("Cone", V3(L * .2, tip.X * .8, tip.X * .8), f); cone.Shape = Enum.PartType.Cylinder; x.conePart = cone; x.coneE = X.emitter(cone, "vapor", { LockedToPart = true, EmissionDirection = Enum.NormalId.Right, SpreadAngle = Vector2.new(10, 10), Speed = NumberRange.new(L * .6, L * 1.3), Lifetime = NumberRange.new(.14, .26), Size = keys({ 0, .7 * Q }, { 1, 2.6 * Q }), Transparency = keys({ 0, 1 }, { .25, .6 }, { 1, 1 }) }); x.coneE.Shape = Enum.ParticleEmitterShape.Cylinder; x.coneE.ShapeStyle = Enum.ParticleEmitterShapeStyle.Surface
	x.vort = {}; for i = 1, math.min(2, #spec.tips) do local t = spec.tips[i] * S; table.insert(x.vort, strand(hub, att(hub, t + V3(0, .07 * Q, 0)), att(hub, t - V3(0, .07 * Q, 0)), 1.9, .2, 4.5, 14 * Q)); local q = V3(t.X * .34, t.Y + .12 * Q, -L * .06); local s = strand(hub, att(hub, q + V3(0, .05 * Q, 0)), att(hub, q - V3(0, .05 * Q, 0)), .5, .3, 6, 9 * Q); s.Name = "Strake"; table.insert(x.vort, s) end
	x.con = {}; for i, e in ipairs(spec.exits) do if i <= 2 then local q = e * S + V3(0, 0, 2 * Q); table.insert(x.con, strand(hub, att(hub, q + V3(0, .14 * Q, 0)), att(hub, q - V3(0, .14 * Q, 0)), j.hero and 16 or 9, .25, 11, 40 * Q)) end end
	-- engines: glow in the nozzle, sparks of heat, and an orange light
	x.glow = {}; if not spec.noAB then for _, e in ipairs(spec.exits) do local g = X.emitter(att(hub, e * S + V3(0, 0, .05 * Q)), "glow", { LockedToPart = true, Rate = 20, Lifetime = NumberRange.new(.09, .12), LightInfluence = 0, LightEmission = .9, Brightness = 1, Color = ColorSequence.new(RGB(255, 150, 96)), Size = NumberSequence.new(spec.burner.r * S * 4.2), Transparency = NumberSequence.new(.78), ZOffset = .3 * Q }); table.insert(x.glow, g) end end
	x.burn = X.wake(.5 * Q, "smoke", { Lifetime = NumberRange.new(2.4, 4.6), Speed = NumberRange.new(.1 * Q, .8 * Q), RotSpeed = NumberRange.new(-25, 25), Size = keys({ 0, 1.1 * Q }, { .2, 3 * Q }, { 1, 8 * Q }), Transparency = keys({ 0, .35 }, { .3, .35 }, { 1, 1 }), Color = ColorSequence.new(RGB(38, 34, 32), RGB(96, 92, 90)) }, 1.1, f)
	x.fire = X.wake(.5 * Q, "fire", { Lifetime = NumberRange.new(.35, .7), Speed = NumberRange.new(.2 * Q, 1 * Q), LightInfluence = 0, LightEmission = .3, Brightness = 1.6, RotSpeed = NumberRange.new(-60, 60), Size = keys({ 0, 1.6 * Q }, { 1, 3.6 * Q }), Transparency = keys({ 0, .05 }, { .7, .3 }, { 1, 1 }) }, 1.3, f)
	if spec.gun then local m = att(hub, spec.muzzle * S - V3(0, 0, .25 * Q)); x.flash = X.emitter(m, "muzzle", { LockedToPart = true, Lifetime = NumberRange.new(.03, .05), LightInfluence = 0, LightEmission = 1, Brightness = 1.4, Size = NumberSequence.new(.9 * Q, 1.4 * Q), Transparency = NumberSequence.new(.1, .6) }); local l = Instance.new("PointLight"); l.Color = RGB(255, 196, 120); l.Range = 9 * Q; l.Brightness = 0; l.Parent = m; x.flashL = l; x.gunSmoke = X.wake(.2 * Q, "smoke", { Lifetime = NumberRange.new(.5, 1), Speed = NumberRange.new(.1 * Q, .6 * Q), Size = keys({ 0, .4 * Q }, { 1, 2.2 * Q }), Transparency = keys({ 0, .6 }, { 1, 1 }) }, .8, f) end
	x.spray = X.emitter(View.part({ Name = "Spray", Size = V3(4 * Q, .1, 4 * Q), Transparency = 1, Parent = f }), "smoke", { Lifetime = NumberRange.new(.8, 1.9), Speed = NumberRange.new(4 * Q, 11 * Q), SpreadAngle = Vector2.new(70, 70), Drag = 2.2, Acceleration = V3(0, -3 * Q, 0), Size = keys({ 0, 1.5 * Q }, { 1, 8 * Q }), Transparency = keys({ 0, .5 }, { .4, .65 }, { 1, 1 }) }); return x
end
local function smooth(a, b, v) v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v) end
function X.update(j, p, dt, cf, heat)
	local x = j.fx; local far = (p.pos - G.camPos).Magnitude; x.t = x.t + dt; local fly = p.alive and p.vel ~= nil and not p.rwy; local see = fly and far < 6500; local aoa, g = math.abs(p.aoa or 0), math.abs(p.g or 1); local ias = fly and p:ias() or 0; local mach = fly and p:mach() or 0; local humid = clamp(1.3 - p.pos.Y / 12000, .35, 1)
	-- lift on the wing makes cloud, and so does a high nose at low speed, which is what makes a stall smoke
	local load = (clamp((g - 4.2) / 4.5, 0, 1) ^ 1.1 + clamp((aoa - .28) * 1.9, 0, 1) * clamp((ias - 45) / 70, 0, 1)) * humid; if p.stall then load = math.max(load, .55 * humid) end; local want = see and p.dying <= 0 and clamp(load, 0, 1) or 0; x.k = x.k + (want - x.k) * Core.damp(want > x.k and 10 or 4.5, dt); local on = x.k > .05
	for i, c in ipairs(x.cloud) do if on then View.move(c.p, cf * c.at); c.e.Rate = (i == 2 and 70 or 150) * x.k * (far < 1500 and 1 or .4) end; if c.on ~= on then c.on = on; c.e.Enabled = on end end
	x.torn:to((cf * CFrame.new(0, .1 * Q, j.spec.length * S * .3)).Position, see and far < 3500 and (p.stall or aoa > .5) and ias > 30, dt, clamp(aoa * 1.1 + (p.stall and .3 or 0), .3, 1))
	local near1 = see and math.exp(-((mach - 1) / .045) ^ 2) or 0; x.hang = clamp((x.hang or 0) + (near1 > .15 and dt or -dt * 1.5), 0, 4); local tr = near1 * humid * clamp((3.4 - x.hang) / 1.4, 0, 1); x.cone = x.cone + (tr - x.cone) * Core.damp(5, dt); local co = x.cone > .05; if co then View.move(x.conePart, cf * CFrame.new(0, 0, -j.spec.length * S * .05) * CFrame.Angles(0, -math.pi / 2, 0)); x.coneE.Rate = 260 * x.cone end; if x.coneOn ~= co then x.coneOn = co; x.coneE.Enabled = co end
	local pull = see and (g > 4.6 or aoa > .3); for _, t in ipairs(x.vort) do t.Enabled = pull and (t.Name ~= "Strake" or far < 1500) end; local high = fly and p.pos.Y > 6800 and ias > 120; for _, t in ipairs(x.con) do t.Enabled = high end
	for _, e in ipairs(x.glow) do local lit = heat > .03 and j.shown; if e.Enabled ~= lit then e.Enabled = lit end end
	local hurt = p.alive and fly and (p.hp / p.maxHp < .5 or p.dying > 0) and far < 14000; local tail = (cf * CFrame.new(0, .1 * Q, j.spec.length * S * .3)).Position; x.burn:to(tail, hurt, dt); x.fire:to(tail, hurt and (p.dying > 0 or p.hp / p.maxHp < .22), dt)
	if x.flash then local fire = p.alive and p.gun and p.gun.firing and not j.spec.gun.laser and far < 4000 or false; if x.flash.Enabled ~= fire then x.flash.Enabled = fire; x.flash.Rate = 45 end; x.flashL.Brightness = fire and math.random() * 3 or 0; x.gunSmoke:to(cf:PointToWorldSpace(j.spec.muzzle * S), fire, dt) end
	local low = false; if see and far < 2500 then local y = World.surfaceAt(p.pos.X, p.pos.Z); local h = p.pos.Y - y; low = h < 55 and ias > 60; if low then local wet = World.waterAt(p.pos.X, p.pos.Z); if x.wet ~= wet then x.wet = wet; x.spray.Color = ColorSequence.new(wet and RGB(236, 244, 248) or RGB(172, 160, 138)) end; View.move(x.spray.Parent, CFrame.new(V3(p.pos.X, y, p.pos.Z) * S - p.fwd * 3 * Q)); x.spray.Rate = 60 * (1 - h / 60) end end; if x.low ~= low then x.low = low; x.spray.Enabled = low end
end
function X.stop(j) local x = j.fx; for _, d in ipairs(j.folder:GetDescendants()) do if d:IsA("ParticleEmitter") or d:IsA("Trail") or d:IsA("Beam") then d.Enabled = false end end; if x.flashL then x.flashL.Brightness = 0 end end
View.jetFx = X
return X
