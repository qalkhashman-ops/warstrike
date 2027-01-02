-- Turns metres into studs and builds jets, ships, land, sea and cities out of the imported models.
local RS = game:GetService("ReplicatedStorage"); local WS = RS:WaitForChild("WS"); local Core, Data, World, Meta = require(WS.Core), require(WS.Data), require(WS.World), require(WS.Meta)
local S, Q = .1, .4 -- studs per metre. The map is 153 km and 15,360 studs wide: Roblox stops drawing after a number of studs, so small studs let you see further. Q: the size of small things, which were first made for .25
local K, KV = World.K, World.KV
local G, clamp, V3 = Core.G, Core.clamp, Vector3.new; local V = { S = S, Q = Q, imported = RS:WaitForChild("Imported"), root = nil }
local root = Instance.new("Folder"); root.Name = "Warstrike"; root.Parent = workspace; V.root = root
function V.part(props) local p = Instance.new("Part"); p.Anchored = true; p.CanCollide = false; p.CanQuery = false; p.CanTouch = false; p.CastShadow = false; p.TopSurface = Enum.SurfaceType.Smooth; p.BottomSurface = Enum.SurfaceType.Smooth; for k, v in pairs(props) do p[k] = v end; if not props.Parent then p.Parent = root end; return p end
function V.cf(c, pos) return c.Rotation + (pos or c.Position) * S end
-- moving things are collected and moved in one call per frame
local parts, cfs, n = {}, {}, 0
function V.move(p, cf) n = n + 1; parts[n] = p; cfs[n] = cf end
function V.flush() for i = #parts, n + 1, -1 do parts[i] = nil; cfs[i] = nil end; if n > 0 then workspace:BulkMoveTo(parts, cfs, Enum.BulkMoveMode.FireCFrameChanged) end; n = 0 end
--- Reads the three markers in an imported file and returns where each part really belongs, whatever the importer did to the model.
local function measure(model)
	local by = {}; for _, d in ipairs(model:GetDescendants()) do if d:IsA("BasePart") then by[d.Name] = d end end; local o, x, z = by.mk_o, by.mk_x, by.mk_z; if not (o and x and z) then return nil end
	local r, b = (x.Position - o.Position).Unit, -(z.Position - o.Position).Unit; return by, CFrame.fromMatrix(o.Position, r, b:Cross(r), b)
end
local function absV(v) return V3(math.abs(v.X), math.abs(v.Y), math.abs(v.Z)) end
--- One part of an imported file, at its true size. Returns the part and how it is turned inside the model.
local function take(by, base, name, info, scale, up) -- up: how much taller it gets than wide
	local p = by[name]; if not p then return nil end; local turn = (base:Inverse() * p.CFrame).Rotation; local s = info.s; local q = p:Clone(); q.Size = absV(turn:VectorToObjectSpace(V3(s[1], s[2] * (up or 1), s[3]))) * scale; q.Anchored = true; q.CanCollide = false; q.CanQuery = false; q.CanTouch = false; return q, turn
end
--- The address of an uploaded picture.
function V.img(name) local id = Meta.assets["img_" .. name]; return id and "rbxassetid://" .. string.format("%.0f", id) or "" end
--- One shape of a file (city, props), ready to be copied at any size.
local shapes = {}
function V.shape(file, name)
	local k = file .. "/" .. name; if shapes[k] ~= nil then return shapes[k] or nil end; local model = V.imported:FindFirstChild(file); local by, base; if model then by, base = measure(model) end; local info = Meta[file] and Meta[file][name]; local p = by and info and by[name]; if not p then shapes[k] = false; return nil end
	p = p:Clone(); p.Anchored = true; p.CanCollide = false; p.CanQuery = false; p.CanTouch = false; p.CastShadow = false; local t = { part = p, turn = (base:Inverse() * by[name].CFrame).Rotation, size = V3(info.s[1], info.s[2], info.s[3]), mid = V3(info.c[1], info.c[2], info.c[3]) }; shapes[k] = t; return t
end
--- A copy with the given measures in studs. Returns the part and its turn.
function V.copy(t, size) local p = t.part:Clone(); p.Size = absV(t.turn:VectorToObjectSpace(size)); return p, t.turn end
-- ---------- jets ----------
local function v(a) return V3(a[1], a[2], a[3]) end
local function beam(hub, a0, a1, w0, w1, c, t) local b = Instance.new("Beam"); b.Attachment0 = a0; b.Attachment1 = a1; b.Width0 = w0; b.Width1 = w1; b.FaceCamera = true; b.LightEmission = 1; b.LightInfluence = 0; b.Brightness = 3; b.Segments = 1; b.Color = c; b.Transparency = t; b.Enabled = false; b.Parent = hub; return b end
--- Lays the drawn exhaust flame over a beam.
function V.flame(b, pic) local id = V.img(pic or "flame"); if id ~= "" then b.Texture = id; b.TextureMode = Enum.TextureMode.Stretch; b.TextureLength = 1; b.TextureSpeed = 0 end; return b end
local function attach(hub, pos) local a = Instance.new("Attachment"); a.Position = pos; a.Parent = hub; return a end
function V.trail(hub, a, b, life, color, t0, grow) local t = Instance.new("Trail"); t.Attachment0 = a; t.Attachment1 = b; t.Lifetime = life; t.FaceCamera = true; t.LightInfluence = 1; t.LightEmission = .15; t.Color = ColorSequence.new(color); t.Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, t0), NumberSequenceKeypoint.new(.6, t0 + (1 - t0) * .5), NumberSequenceKeypoint.new(1, 1) }); t.WidthScale = NumberSequence.new(1, grow or 1); t.MinLength = .4 * Q; t.Enabled = false; t.Parent = hub; return t end
local function simple(add, spec) -- a plain jet out of blocks, until the real model has loaded
	local L = spec.length; local c = Color3.fromRGB(120, 128, 136); local w = spec.tips[1].X; add(V3(1.6, 1.3, L * .8), V3(0, 0, L * .05), c); add(V3(.8, .8, L * .2), V3(0, 0, -L * .42), c); add(V3(w * 2, .18, L * .25), V3(0, 0, L * .1), c); add(V3(w * .9, .15, L * .12), V3(0, 0, L * .42), c); add(V3(.15, 2.6, L * .14), V3(1.3, 1.5, L * .36), c); add(V3(.15, 2.6, L * .14), V3(-1.3, 1.5, L * .36), c)
end
local J = {}; J.__index = J
function V.jet(id, hero)
	local spec = Data.AIRCRAFT[id]; local k = spec.meshScale * S; local j = setmetatable({ spec = spec, hero = hero, list = {}, flames = {}, flap = 0, tvp = 0, tvy = 0, shown = true, t = math.random() * 9 }, J); local f = Instance.new("Folder"); f.Name = id; j.folder = f
	local model = V.imported:FindFirstChild("jet_" .. spec.mesh); local by, base; if model then by, base = measure(model) end
	if by then for name, info in pairs(Meta.jets[spec.mesh]) do
		local p, turn = take(by, base, name, info, k); if p then
			if info.g then p.Material = Enum.Material.Glass; p.Color = info.g == 2 and Color3.fromRGB(214, 142, 52) or Color3.fromRGB(38, 34, 28); p.Transparency = info.g == 2 and .55 or .25; p.Reflectance = .25 end; -- 2: a gold canopy you can see the pilot through
			if info.n == "body" and not info.g and not j.paint then j.paint = p:FindFirstChildOfClass("SurfaceAppearance") end; p.CastShadow = not info.g; p.Parent = f; local hinge = info.p and v(info.p) or nil
			table.insert(j.list, { part = p, name = info.n, at = CFrame.new((v(info.c) - (hinge or V3())) * k) * turn, hinge = hinge and hinge * k, axis = info.a and v(info.a).Unit, open = info.o, side = string.sub(info.n, -1) == "L" and 1 or -1 })
		end
	end end
	if #j.list == 0 then simple(function(size, at, c) local p = V.part({ Size = size * S, Color = c, Material = Enum.Material.Metal, CastShadow = true, Parent = f }); table.insert(j.list, { part = p, name = "body", at = CFrame.new(at * S), side = 1 }) end, spec) end
	local hub = V.part({ Name = "Hub", Size = V3(.1, .1, .1), Transparency = 1, Parent = f }); j.hub = hub; local r = spec.burner.r * S
	j.rings = {}; for _, e in ipairs(spec.exits) do table.insert(j.rings, { at = CFrame.new(e * S - V3(0, 0, r * .5)) * CFrame.Angles(0, math.pi / 2, 0), part = V.part({ Name = "Nozzle", Shape = Enum.PartType.Cylinder, Size = V3(.03 * Q, r * 1.5, r * 1.5), Color = Color3.fromRGB(255, 120, 60), Material = Enum.Material.Neon, Transparency = 1, Parent = f }) }) end
	if not spec.noAB then
		local hot = ColorSequence.new({ ColorSequenceKeypoint.new(0, Color3.fromRGB(255, 214, 190)), ColorSequenceKeypoint.new(.25, Color3.fromRGB(255, 130, 110)), ColorSequenceKeypoint.new(1, Color3.fromRGB(120, 80, 220)) }); local cool = ColorSequence.new(Color3.fromRGB(255, 120, 70), Color3.fromRGB(110, 90, 230)); local seq = function(a, b) return NumberSequence.new({ NumberSequenceKeypoint.new(0, a), NumberSequenceKeypoint.new(.5, b), NumberSequenceKeypoint.new(1, 1) }) end
		for _, e in ipairs(spec.exits) do local a, b, c = attach(hub, e * S - V3(0, 0, r)), attach(hub, e * S), attach(hub, e * S); table.insert(j.flames, { at = e * S, r = r, a = a, core = V.flame(beam(hub, a, b, r * 2.5, r * 1.7, V.img("burner") ~= "" and ColorSequence.new(Color3.new(1, 1, 1)) or hot, NumberSequence.new(.05, .25)), "burner"), sheath = beam(hub, a, c, r * 2.0, r * .9, cool, seq(.82, .93)), b = b, c = c }); local fl = j.flames[#j.flames]; fl.core.Brightness = 1.15; fl.core.LightEmission = .75; fl.sheath.Brightness = .8; fl.sheath.LightEmission = .6 end
	end
	local light = Instance.new("PointLight"); light.Color = Color3.fromRGB(255, 150, 90); light.Range = 7 * Q; light.Brightness = 0; light.Parent = attach(hub, (spec.exits[1] or V3()) * S * V3(0, 1, 1) + V3(0, 0, Q)); j.light = light; f.Parent = root; if V.jetFx then j.fx = V.jetFx.new(j) end; return j
end
--- The landing gear: three legs with their wheels, the open bays and the doors. Built the first time a jet has it out (roblox/tools/gear.py made the shapes).
function J:buildGear()
	self.gear = {}; local id = self.spec.mesh; local info, model = Meta.gear and Meta.gear[id], V.imported:FindFirstChild("gear_" .. id); local by, base; if model then by, base = measure(model) end; if not (info and by) then self.gear = nil; self.noGear = (self.noGear or 0) + 1; return end
	local k = self.spec.meshScale * S; local f = Instance.new("Folder"); f.Name = "Gear"; self.gearFolder = f
	local function part(name, cast) local q = info.parts[name]; local p, turn = take(by, base, name, q, k); if not p then return nil end; p.CastShadow = cast and true or false; p.Parent = f; return { part = p, at = CFrame.new(v(q.c) * k) * turn } end
	for i, l in ipairs(info.legs) do
		local hinge = v(l.p) * k; local e = { hinge = hinge, aft = l.aft, side = l.side, r = l.r * k, leg = part("leg" .. i, true), wheels = {}, doors = {}, bay = part("bay" .. i) }
		for _, w in ipairs(l.at) do local q = part(l.wheel, true); if q then q.axle = V3(w[1], -l.len, w[2]) * k; table.insert(e.wheels, q) end end
		for n, d in ipairs(l.doors) do local inside, skin = part("in" .. i .. n, true), part("skin" .. i .. n, true); if inside and skin then
			if self.paint then for _, c in ipairs(skin.part:GetChildren()) do if c:IsA("SurfaceAppearance") then c:Destroy() end end; self.paint:Clone().Parent = skin.part end -- the door is a piece of the jet's own painted belly
			table.insert(e.doors, { parts = { inside, skin }, hinge = V3(d[1], d[2], 0) * k, turn = d[3] }) end end
		if l.lamp and self.hero then e.lamps = {}; for _, x in ipairs({ -1, 1 }) do table.insert(e.lamps, { part = V.part({ Shape = Enum.PartType.Cylinder, Size = V3(.01 * k, l.lamp[4] * 2 * k, l.lamp[4] * 2 * k), Color = Color3.fromRGB(255, 244, 220), Material = Enum.Material.Neon, Parent = f }), at = CFrame.new(V3(l.lamp[1] * x, l.lamp[2], l.lamp[3]) * k) * CFrame.Angles(0, math.pi / 2, 0) }) end
			local b = Instance.new("SpotLight"); b.Face = Enum.NormalId.Right; b.Angle = 50; b.Range = 30; b.Brightness = 0; b.Color = Color3.fromRGB(255, 244, 220); b.Parent = e.lamps[1].part; self.beamLight = b end
		table.insert(self.gear, e)
	end
	f.Parent = self.folder
end
local function ease(a, b, x) local t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) end
--- k: 0 up and locked, 1 down and locked. The doors open first, then the legs swing out.
function J:moveGear(p, dt, cf, k)
	local A, X, Z = CFrame.fromAxisAngle, V3(1, 0, 0), V3(0, 0, 1); local open, down = ease(0, .3, k), ease(.22, .98, k); self.rolled = ((self.rolled or 0) + (type(p.rwy) == "table" and p.rwy.v or 0) * dt * S) % 1000
	for _, e in ipairs(self.gear) do
		local at = cf * CFrame.new(e.hinge); local leg = at * A(Z, (1 - down) * e.side * .1) * A(X, (1 - down) * (e.aft and -1.66 or 1.72)); local out = k > .08
		if out ~= e.out then e.out = out; if e.leg then e.leg.part.Parent = out and self.gearFolder or nil end; for _, w in ipairs(e.wheels) do w.part.Parent = out and self.gearFolder or nil end; for _, l in ipairs(e.lamps or {}) do l.part.Parent = out and self.gearFolder or nil end end
		if out then if e.leg then V.move(e.leg.part, leg * e.leg.at) end; for _, w in ipairs(e.wheels) do V.move(w.part, leg * CFrame.new(w.axle) * A(X, -self.rolled / e.r) * w.at) end; for _, l in ipairs(e.lamps or {}) do V.move(l.part, leg * l.at) end end
		if e.bay then V.move(e.bay.part, at * e.bay.at) end; for _, d in ipairs(e.doors) do local h = at * CFrame.new(d.hinge) * A(Z, d.turn * open); for _, q in ipairs(d.parts) do V.move(q.part, h * q.at) end end
	end
	if self.beamLight then local on = k > .8 and (G.night or 0) or 0; self.beamLight.Brightness = on * 3 end
end
--- Places the jet. p: the aircraft from the simulation, or a table with the same fields.
function J:update(p, dt, near)
	local cf = V.cf(p.rot, p.pos); local c, tv, A = p.ctl, self.spec.tv, CFrame.fromAxisAngle; V.move(self.hub, cf)
	if near then local m = Core.damp(12, dt); self.flap = self.flap + (clamp(p.aoa * .8, -.05, .3) - self.flap) * Core.damp(7, dt); self.tvp = self.tvp + (clamp(c.pitch, -1, 1) * tv[1] - self.tvp) * m; self.tvy = self.tvy + (clamp(c.yaw + c.roll * .25, -1, 1) * tv[2] - self.tvy) * m end
	local want = p.gearK or 0; self.gk = self.gk and self.gk + clamp(want - self.gk, -dt / 1.5, dt / 1.5) or want; self.gearOpen = self.spec.gear and ease(0, .3, self.gk) or 0; -- other pilots only report up or down, so it moves here
	local bay = (p.bayT or 0) > 0 and 1 or 0; self.bay = clamp((self.bay or 0) + clamp(bay - (self.bay or 0), -dt * 1.6, dt * 3.2), 0, 1)
	for _, q in ipairs(self.list) do
		if not q.hinge then V.move(q.part, cf * q.at) else
			local n, sd, turn = q.name, q.side, 0; local first, three = string.sub(n, 1, 1), string.sub(n, 1, 3); local rot
			if near then
				if first == "e" or first == "p" then turn = -c.pitch * .34 - (first == "e" and c.roll * .15 * sd or 0) elseif three == "can" then turn = clamp(c.pitch * .34 - p.aoa * .5, -.45, .35) + c.roll * .08 * sd elseif string.sub(n, 1, 4) == "flap" then turn = self.flap + c.roll * .22 * sd elseif three == "ail" then turn = c.roll * .4 * sd
				elseif three == "rud" or three == "fin" then turn = c.yaw * (first == "f" and .28 or .42) + (c.brake and .3 * sd or 0) elseif three == "noz" then rot = A(V3(0, 1, 0), self.tvy) * A(V3(1, 0, 0), -self.tvp + p.hover * 1.62) end
			end
			if string.sub(n, 1, 4) == "wing" then turn = p.sweep * .916 * sd elseif three == "lef" then turn = clamp(p.aoa * 1.3, 0, .4) elseif three == "gdo" then turn = q.open * self.gearOpen elseif three == "bdo" then turn = q.open * self.bay end; V.move(q.part, cf * CFrame.new(q.hinge) * (rot or A(q.axis, turn)) * q.at)
		end
	end
	self.t = self.t + dt; local h = clamp((p.heat - .55) / .45, 0, 1); if not p.alive then h = 0 end
	for _, f in ipairs(self.flames) do local on = h > .02; f.core.Enabled = on; f.sheath.Enabled = on; if on then local L = f.r * (4 + h * 11 + p.hyp * 20) * (1 + .05 * math.sin(self.t * 61) + .04 * math.sin(self.t * 37)); local d = CFrame.fromEulerAnglesYXZ(-self.tvp, self.tvy, 0):VectorToWorldSpace(V3(0, 0, 1)); f.b.Position = f.at + d * L * 1.15; f.c.Position = f.at + d * L * .8 end end
	self.light.Brightness = h * 1.2; local warm = p.alive and self.shown and clamp((p.heat - .22) / .5, 0, 1) or 0; for _, q in ipairs(self.rings) do V.move(q.part, cf * q.at); if math.abs((q.w or -1) - warm) > .02 then q.w = warm; q.part.Transparency = 1 - warm * .7; q.part.Color = Color3.fromRGB(150 + 60 * h, 52 + 70 * h, 22 + 46 * h) end end; if self.fx then V.jetFx.update(self, p, dt, cf, h) end
	local k = self.spec.gear and p.alive and self.gk or 0; if k > .004 and self.shown and near then if not self.gear and (self.noGear or 0) < 3 then self:buildGear() end; if self.gear then if self.gearFolder.Parent ~= self.folder then self.gearFolder.Parent = self.folder end; self:moveGear(p, dt, cf, k) end elseif self.gear and self.gearFolder.Parent then self.gearFolder.Parent = nil end
end
function J:show(on) if self.shown == on then return end; self.shown = on; for _, q in ipairs(self.list) do q.part.LocalTransparencyModifier = on and 0 or 1 end end
function J:destroy() self.folder:Destroy(); if self.gearFolder then self.gearFolder:Destroy() end end
--- Ends the trails gently instead of cutting them off.
function J:leave() if self.gearFolder then self.gearFolder:Destroy(); self.gearFolder = nil; self.gear = nil end; for _, q in ipairs(self.list) do q.part:Destroy() end; for _, q in ipairs(self.rings) do q.part:Destroy() end; self.light.Brightness = 0; if self.fx then V.jetFx.stop(self) end; task.delay(4, function() self.folder:Destroy() end) end
-- ---------- ships and vehicles ----------
function V.ship(u)
	local f = Instance.new("Folder"); local list = {}; local k = 1.2 * S; local model = V.imported:FindFirstChild("ships"); local by, base; if model then by, base = measure(model) end
	if by then for name, info in pairs(Meta.ships[u.hull]) do local p, turn = take(by, base, name, info, k); if p then p.CastShadow = true; p.Parent = f; table.insert(list, { p, CFrame.new(v(info.c) * k) * turn }) end end end
	if #list == 0 then local c = u.c; local function b(size, at) table.insert(list, { V.part({ Size = size * k, Color = Color3.fromRGB(96, 104, 110), Material = Enum.Material.Metal, CastShadow = true, Parent = f }), CFrame.new(at * k) }) end; b(V3(c.half * 2, c.deck, c.z1 - c.z0), V3(0, c.deck / 2, 0)); b(V3(c.half * .6, 14, 40), V3(c.type == "carrier" and c.half * .7 or 0, c.deck + 7, 10)) end
	local wake = V.part({ Size = V3(u.c.half * 2.6 * k, .05, (u.c.z1 - u.c.z0) * 3 * k), Color = Color3.fromRGB(190, 210, 218), Transparency = .72, Material = Enum.Material.SmoothPlastic, Parent = f }); wake.CFrame = V.cf(u.at, u.at.Position) * CFrame.new(0, .06, (u.c.z1 - u.c.z0) * k); f.Parent = root
	return { update = function(_, q) local at = V.cf(q.at, q.at.Position) * CFrame.new(0, -q.down * 60 * S, 0) * CFrame.Angles(q.down * .12, 0, q.down * .4); for _, e in ipairs(list) do V.move(e[1], at * e[2]) end; if not q.alive then wake.Transparency = 1 end end, destroy = function() f:Destroy() end }
end
function V.unit(u)
	local f = Instance.new("Folder"); local green, dark = Color3.fromRGB(74, 80, 58), Color3.fromRGB(34, 36, 34); local fixed, turret = {}, {}; local function add(t, size, at, c, shape) local p = V.part({ Size = size * S, Color = c or green, Material = Enum.Material.Metal, CastShadow = true, Parent = f }); if shape then p.Shape = shape end; table.insert(t, { p, CFrame.new(at * S) }) end
	local low = u.type == "radar" and 24 or 6
	if u.type == "radar" then add(fixed, V3(16, 14, 16), V3(0, 7, 0), Color3.fromRGB(150, 148, 140)); add(fixed, V3(5, 14, 5), V3(0, 19, 0)); add(turret, V3(30, 12, 2), V3(0, 27, 0), dark)
	else add(fixed, V3(5, 2.6, 17), V3(0, 2.6, 0)); add(fixed, V3(5, 3, 4), V3(0, 4.6, -7)); for z = -6, 6, 4 do add(fixed, V3(5.6, 2, 2), V3(0, 1, z), dark) end; if u.type == "tel" then add(turret, V3(2, 2, 15), V3(0, 1.6, -7), Color3.fromRGB(120, 124, 108)) else for x = -1, 1, 2 do for y = 0, 1 do add(turret, V3(1.6, 1.6, 9), V3(x * 1.1, 1 + y * 1.8, -1), dark) end end end end; f.Parent = root
	return { update = function(_, q) local at = CFrame.new((q.pos - V3(0, low, 0)) * S) * CFrame.Angles(0, q.face, 0); for _, e in ipairs(fixed) do V.move(e[1], at * e[2]) end; local t; if q.type == "radar" then t = at * CFrame.Angles(0, q.yaw, 0) elseif q.type == "tel" then t = at * CFrame.new(0, 4.5 * S, 7.5 * S) * CFrame.Angles(1.5 * q.raise, 0, 0) else t = at * CFrame.new(0, 5 * S, 3 * S) * CFrame.Angles(0, q.yaw, 0) * CFrame.Angles(q.tilt, 0, 0) end; for _, e in ipairs(turret) do V.move(e[1], t * e[2]) end end, destroy = function() f:Destroy() end }
end
-- ---------- the land ----------
local function triangle(a, b, c, color, parent) -- two wedges, for the plain land that stands in until the real one has loaded
	local ab, ac, bc = b - a, c - a, c - b; if ab.Magnitude > ac.Magnitude and ab.Magnitude > bc.Magnitude then c, a = a, c elseif ac.Magnitude > bc.Magnitude and ac.Magnitude > ab.Magnitude then a, b = b, a end
	ab, ac, bc = b - a, c - a, c - b; local right = ac:Cross(ab).Unit; local up = bc:Cross(right).Unit; local back = bc.Unit; local h = math.abs(ab:Dot(up))
	for _, w in ipairs({ { ab, V3(.2, h, math.abs(ab:Dot(back))), CFrame.fromMatrix((a + b) / 2, right, up, back) }, { ac, V3(.2, h, math.abs(ac:Dot(back))), CFrame.fromMatrix((a + c) / 2, -right, up, -back) } }) do if w[2].Y > .05 and w[2].Z > .05 then local p = Instance.new("WedgePart"); p.Anchored = true; p.CanCollide = false; p.CanQuery = false; p.CanTouch = false; p.CastShadow = false; p.Material = Enum.Material.Grass; p.Color = color; p.Size = w[2]; p.CFrame = w[3]; p.Parent = parent end end
end
local sets, ice, season = {}, nil, nil; local dressLandLater = function() end; local clumps, spot = {}, {}; local lastI, lastJ, parked
--- Lays out the land of one season. Each keeps its own folder, and only the one in use is in the world.
local function build(which, tick)
	local f = Instance.new("Folder"); f.Name = "Land_" .. which; local files, have = {}, false; for k in pairs(Meta[which] or {}) do files[#files + 1] = k end; table.sort(files)
	for _, key in ipairs(files) do local model = V.imported:FindFirstChild(key); local by, base; if model then by, base = measure(model) end; if by then have = true; for name, info in pairs(Meta[which][key]) do local p, turn = take(by, base, name, info, 16 * K * S, KV / K); if p then p.CFrame = CFrame.new(v(info.c) * V3(1, KV / K, 1) * 16 * K * S) * turn; p.CastShadow = true; p.Name = name; p.Parent = f end end end; if tick then tick() end end; return have and f or nil
end
local function floes()
	local f = Instance.new("Folder"); f.Name = "Ice"; for _, q in ipairs(Data.ice or {}) do local t = V.shape("ice", "ice" .. q[3]); if t then local k = 16 * S; local p, turn = V.copy(t, t.size * k); p.CFrame = CFrame.new(q[1] * K * S, 0, q[2] * K * S) * CFrame.Angles(0, q[4], 0) * CFrame.new(t.mid * k) * turn; p.Parent = f end end; return f
end
--- Builds the land of a season without showing it.
function V.prepare(which, tick) if sets[which] == nil then sets[which] = build(which, tick) or false end; return sets[which] end
-- Now and then Roblox does not hand out the picture of a piece of ground. Such a piece is laid again; if that fails too, it gets its plain picture without the relief.
local lost, stale = {}, { land = {}, snow = {} }; V.mended, V.plain = 0, 0
local function mend(which, name)
	local set = sets[which]; local old = set and set:FindFirstChild(name); if not old then return end; local skin = old:FindFirstChildOfClass("SurfaceAppearance")
	if (lost[which .. name] or 0) < 2 then
		for key, l in pairs(Meta[which]) do local info, model = l[name], V.imported:FindFirstChild(key); if info and model then local by, base = measure(model); local p = by and take(by, base, name, info, 16 * K * S, KV / K); if p then p.CFrame = old.CFrame; p.CastShadow = true; p.Name = name; local q = p:FindFirstChildOfClass("SurfaceAppearance"); if q and skin then q.Color = skin.Color end; old:Destroy(); p.Parent = set; V.mended = V.mended + 1 end; return end end
	elseif skin then local ok = pcall(function() local c = skin.ColorMapContent; assert(c.Uri and c.Uri ~= ""); old.TextureContent = c end); if ok then skin:Destroy(); V.plain = V.plain + 1 end end
end
game:GetService("LogService").MessageOut:Connect(function(s)
	local which, name = string.match(s, "Failed to load Workspace%.Warstrike%.Land_(%a+)%.(t%d+)%.SurfaceAppearance"); if not which or not stale[which] then return end
	local n = (lost[which .. name] or 0) + 1; lost[which .. name] = n; if n > 3 then return end; task.delay(1 + n * 2 + math.random() * 4, function() if season == which then mend(which, name) else stale[which][name] = true end end)
end)
function V.season(which, tick)
	if not V.prepare(which, tick) then return season ~= nil end; if season and sets[season] then sets[season].Parent = nil end; season = which; for name in pairs(stale[which]) do mend(which, name) end; stale[which] = {}; sets[which].Parent = root
	if which == "snow" and not ice then ice = floes() end; if ice then ice.Parent = which == "snow" and root or nil end; V.clearTrees(which); dressLandLater(); return true
end
-- ---------- the fine layer: rock cracks, tree crowns, tussocks and snow ripples, only where the camera is close (roblox/tools/grain.py) ----------
local quilt, lookT, NEAR, WHITE, FARTHER = nil, 0, 9500, Color3.new(1, 1, 1), Color3.fromRGB(236, 236, 236) -- the layer darkens what it covers a little, so the land without it is toned down as much
local function picture(kind) return V.img(kind == "open" and (season == "snow" and "grain_snow" or "grain_field") or "grain_" .. kind) end
local function tone(id, near) local t = sets[season] and sets[season]:FindFirstChild("t" .. id); if not t then return end; local skin = t:FindFirstChildOfClass("SurfaceAppearance"); if skin then skin.Color = near and WHITE or FARTHER end end
--- Without its picture the layer would be a grey sheet over the land, so it waits until all four have really arrived.
local arrived = false; task.spawn(function()
	local CP, l, ids = game:GetService("ContentProvider"), {}, {}; for _, n in ipairs({ "grain_rock", "grain_wood", "grain_field", "grain_snow" }) do if V.img(n) == "" then return end; local d = Instance.new("Decal"); d.Texture = V.img(n); l[#l + 1] = d; ids[#ids + 1] = string.match(V.img(n), "%d+") end
	for try = 1, 20 do
		local got = {}; pcall(function() CP:PreloadAsync(l, function(id, status) local n = string.match(tostring(id), "%d+"); if n and status == Enum.AssetFetchStatus.Success then got[n] = true end end) end)
		local all = true; for _, n in ipairs(ids) do all = all and got[n] or false end; if all then arrived = true; return end; task.wait(try < 5 and 4 or 30)
	end
end)
local function sew()
	quilt = {}; local wide = World.SIZE / 16
	for key, l in pairs(Meta.grain or {}) do local model = V.imported:FindFirstChild(key); local by, base; if model then by, base = measure(model) end
		if by then for name, info in pairs(l) do local id, kind = string.match(name, "^g(%d%d%d%d)_(%a+)"); local q = quilt[id]; if not q then q = { x = -World.HALF + (tonumber(string.sub(id, 1, 2)) + .5) * wide, z = -World.HALF + (tonumber(string.sub(id, 3, 4)) + .5) * wide, half = wide / 2, l = {} }; quilt[id] = q end; table.insert(q.l, { by = by, base = base, name = name, info = info, kind = kind }) end end
	end
end
local flaw; local function safely(f, ...) -- if this layer ever fails, the game goes on without it
	if flaw then return end; local ok, e = pcall(f, ...); if not ok then flaw = tostring(e); for _, o in ipairs(root:GetChildren()) do if o.Name == "Grain" then o.Parent = nil end end; warn("WARSTRIKE: fine ground: " .. flaw) end
end
local function dress() if not quilt or not next(quilt) then return end; for id, q in pairs(quilt) do tone(id, q.on and not q.rise); for _, e in ipairs(q.l) do if e.part then e.part.TextureID = picture(e.kind) end end end end
dressLandLater = function() safely(dress) end
local function unroll(q, id) q.on = false; q.rise = nil; for _, e in ipairs(q.l) do if e.part then e.part.Parent = nil end end; tone(id, false) end
local function detail(cam)
	if G.settings.fine == false then if quilt then for id, q in pairs(quilt) do if q.on then unroll(q, id) end end; for _, t in ipairs(sets[season] and sets[season]:GetChildren() or {}) do local skin = t:FindFirstChildOfClass("SurfaceAppearance"); if skin then skin.Color = WHITE end end; quilt = nil end; return end
	if not arrived then return end; if not quilt then if not season then return end; sew(); dressLandLater() end; local now_ = os.clock(); if now_ < lookT then return end; lookT = now_ + .1; local high = cam.Y - World.surfaceAt(cam.X, cam.Z) > 8000; local made = 0
	for id, q in pairs(quilt) do
		local far = math.max(math.abs(cam.X - q.x), math.abs(cam.Z - q.z)) - q.half; local want = not high and far < (q.on and NEAR + 1500 or NEAR)
		if want and not q.on then
			local ready = true; for _, e in ipairs(q.l) do if not e.part then if made < 2 then made = made + 1; local p, turn = take(e.by, e.base, e.name, e.info, 16 * K * S, KV / K); for _, c in ipairs(p:GetChildren()) do c:Destroy() end; p.Name = "Grain"; p.Material = Enum.Material.SmoothPlastic; p.CastShadow = false; p.Transparency = .02; p.TextureID = picture(e.kind); e.at = CFrame.new(v(e.info.c) * V3(1, KV / K, 1) * 16 * K * S + V3(0, .1, 0)) * turn; e.part = p else ready = false end end end
			if ready then q.on = true; q.rise = now_ + 1; for _, e in ipairs(q.l) do e.part.CFrame = e.at - V3(0, 6, 0); e.part.Parent = root end end -- the first second it lies under the ground, while the phone gets it ready
		elseif q.on and not want then unroll(q, id) elseif q.rise and now_ > q.rise then q.rise = nil; for _, e in ipairs(q.l) do e.part.CFrame = e.at end; tone(id, true) end
	end
end
function V.detail(cam) safely(detail, cam) end
--- One line about the ground for the settings page.
function V.report()
	local n, t = 0, nil; for _, o in ipairs(root:GetChildren()) do if o.Name == "Grain" then n = n + 1 end end; if season and sets[season] then t = sets[season]:GetChildren()[1] end
	return "Ground " .. tostring(season) .. (t and ", " .. t.RenderFidelity.Name or "") .. ", fine " .. (flaw and "failed" or not arrived and "pictures not here yet" or n .. " pieces") .. ", laid again " .. V.mended .. ", plain " .. V.plain
end
function V.land(which, tick)
	local have = V.season(which, tick) or V.season(which == "snow" and "land" or "snow", tick)
	if have then return true end; local f = Instance.new("Folder"); f.Name = "PlainLand"; local n = 48; local st = World.SIZE / n; local function at(i, j) local x, z = -World.HALF + i * st, -World.HALF + j * st; return V3(x, World.heightAt(math.min(x, World.HALF - 1), math.min(z, World.HALF - 1)), z) * S end
	for j = 0, n - 1 do for i = 0, n - 1 do local a, b, c, d = at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1); local top = math.max(a.Y, b.Y, c.Y, d.Y) / S / KV; if top > 0 then local col = top > 2000 and Color3.fromRGB(225, 228, 232) or top > 1300 and Color3.fromRGB(116, 108, 98) or Color3.fromRGB(78, 98, 56); triangle(a, c, b, col, f); triangle(b, c, d, col, f) end end; if j % 4 == 0 then tick() end end; f.Parent = root; return false
end
local sea = {}
function V.sea()
	local pic = V.img("water"); for j = -4, 4 do for i = -4, 4 do
		local p = V.part({ Name = "Sea", Size = V3(2048, 1, 2048), Color = Color3.fromRGB(38, 122, 146), Material = Enum.Material.SmoothPlastic, Reflectance = .1 })
		if pic ~= "" then for k = 1, 2 do local t = Instance.new("Texture"); t.Face = Enum.NormalId.Top; t.Texture = pic; t.StudsPerTileU = k == 1 and 56 or 330; t.StudsPerTileV = t.StudsPerTileU; t.Transparency = k == 1 and .72 or .68; t.ZIndex = k; t.Parent = p end end; table.insert(sea, { p, i * 2048, j * 2048 })
	end end
end
local sx, sz
function V.followSea(p) local x, z = math.floor(p.X * S / 2048 + .5) * 2048, math.floor(p.Z * S / 2048 + .5) * 2048; if x == sx and z == sz then return end; sx, sz = x, z; for _, t in ipairs(sea) do t[1].CFrame = CFrame.new(x + t[2], -.5, z + t[3]) end end
local houses = {}
local PLAIN = { [11] = { Enum.Material.Metal, 180, 60, 52 }, [17] = { Enum.Material.Metal, 150, 96, 70 } }
local function shapeOf(b) -- which drawn building stands for this one
	local t, v = b.type, math.floor(b.shade * 997) % 6; if PLAIN[t] then return nil end
	if t == 12 or t == 0 then return "house" .. v % 4 elseif t == 13 then return "barn" elseif t == 6 or t == 18 then return "hall" elseif t == 7 then return "tank", true elseif t == 8 then return "bunker" elseif t == 10 then return "stack", true elseif t == 5 or t == 4 then return "round" .. v % 3, true elseif t == 2 or t == 15 then return "glass" .. v % 3 elseif t == 3 then return "stone" .. v % 3 elseif t == 9 and b.tall < 7 then return "block" end
	if b.tall > 60 then return "stone" .. v % 3 end; return (b.tall > 17 and "mid" or "low") .. v
end
function V.city(tick)
	local f = Instance.new("Folder"); f.Name = "City"
	for i, b in ipairs(World.buildings) do
		local name, round = shapeOf(b); local h = b.h + 10; local at = CFrame.new(V3(b.x, b.y + b.h / 2 - 5, b.z) * S) * CFrame.Angles(0, b.rot, 0); local t = name and V.shape("city", name); local p
		if t then local turn; p, turn = V.copy(t, V3(b.w, h, round and b.w or b.d) * S); p.CFrame = at * turn
		else local l = PLAIN[b.type] or { Enum.Material.Concrete, 186, 182, 174 }; local k = .72 + .42 * b.shade; p = Instance.new("Part"); p.Anchored = true; p.CanCollide = false; p.CanQuery = false; p.CanTouch = false; p.Material = l[1]; p.Color = Color3.fromRGB(math.min(255, l[2] * k), math.min(255, l[3] * k), math.min(255, l[4] * k)); p.Size = V3(b.w, h, b.d) * S; p.CFrame = at end
		p.CastShadow = b.tall > 9; p.Parent = f; houses[b] = { part = p, at = at, size = V3(b.w, h, b.d) * S, name = t and name, wide = V3(b.w, h, round and b.w or b.d) * S }; if i % 300 == 0 then tick() end
	end; f.Parent = root; V.cityFolder = f
end
workspace.Gravity = 9 * Q -- real gravity at this scale; only loose pieces feel it
local loose = {}
--- Throws solid pieces that tumble, hit the ground and each other. at, spread: studs.
function V.rubble(at, count, size, push, color, material, life)
	if #loose > 110 then return end; local y = World.surfaceAt(at.X / S, at.Z / S) * S; local n = Vector3.new(World.surfaceAt(at.X / S - 20, at.Z / S) - World.surfaceAt(at.X / S + 20, at.Z / S), 40, World.surfaceAt(at.X / S, at.Z / S - 20) - World.surfaceAt(at.X / S, at.Z / S + 20)).Unit
	local floor = V.part({ Name = "Floor", Size = V3(90, 2, 90), Transparency = 1, CanCollide = true, CFrame = CFrame.new(at.X, y, at.Z) * CFrame.fromMatrix(V3(), n:Cross(V3(0, 0, 1)).Unit, n) * CFrame.new(0, -1, 0) }); game:GetService("Debris"):AddItem(floor, life + 1)
	for _ = 1, count do
		local k = size * (.35 + math.random() * .9); local p = V.part({ Name = "Rubble", Size = V3(k * (.5 + math.random()), k * (.3 + math.random() * .7), k * (.5 + math.random())), Color = color, Material = material or Enum.Material.Concrete, CastShadow = true, CanCollide = true, CFrame = CFrame.new(at + V3(math.random() - .5, .3 + math.random() * .7, math.random() - .5) * size * 2.4) * CFrame.Angles(math.random() * 6, math.random() * 6, 0) })
		p.Anchored = false; p.AssemblyLinearVelocity = (V3(math.random() - .5, math.random() * .9 + .15, math.random() - .5) * 2) * push; p.AssemblyAngularVelocity = V3(math.random() - .5, math.random() - .5, math.random() - .5) * 16; loose[#loose + 1] = p
	end
	task.delay(life, function() for i = #loose, 1, -1 do if loose[i].Parent == nil then table.remove(loose, i) end end end); for i = #loose - count + 1, #loose do if loose[i] then game:GetService("Debris"):AddItem(loose[i], life * (.7 + math.random() * .3)) end end
end
--- A pressure wave throws the loose pieces. at, reach: studs; push: studs a second.
function V.push(at, from, to, push) for _, p in ipairs(loose) do if p.Parent and not p.Anchored then local d = p.Position - at; local r = d.Magnitude; if r >= from and r < to and r > .5 then p.AssemblyLinearVelocity = p.AssemblyLinearVelocity + (d / r + V3(0, .5, 0)) * push end end end end
function V.wreck(b) local h = houses[b]; if not h or h.ruin then return end; h.part.Parent = nil; if h.glow then h.glow.Parent = nil end; h.ruin = V.part({ Size = V3(h.size.X, h.size.Y * .3, h.size.Z), CFrame = h.at * CFrame.new(0, -h.size.Y * .35, 0) * CFrame.Angles(.05, 0, .04), Color = Color3.fromRGB(38, 34, 32), Material = Enum.Material.Slate, CastShadow = true }); V.rubble(h.at.Position, 14, math.clamp(h.size.Magnitude * .07, .5 * Q, 3.4 * Q), math.clamp(h.size.Magnitude * .5, 5 * Q, 16 * Q), Color3.fromRGB(122, 114, 104), nil, 9) end
function V.restore() for _, h in pairs(houses) do if h.ruin then h.ruin:Destroy(); h.ruin = nil; h.part.Parent = V.cityFolder; if h.glow then h.glow.Parent = V.glowFolder end end end end
--- Lit windows: their own glowing shapes, made the first time night falls.
function V.cityLights(on)
	if on and not V.glowFolder then V.glowFolder = Instance.new("Folder"); V.glowFolder.Name = "CityLights"; local warm = { Color3.fromRGB(255, 190, 110), Color3.fromRGB(255, 214, 150), Color3.fromRGB(214, 228, 255) }; local i = 0
		for b, h in pairs(houses) do local t = h.name and V.shape("city", "lit_" .. h.name); if t then i = i + 1; local full = V.shape("city", h.name).size; local q = V3(t.size.X / full.X * h.wide.X, t.size.Y / full.Y * h.wide.Y, t.size.Z / full.Z * h.wide.Z); local p, turn = V.copy(t, q); for _, c in ipairs(p:GetChildren()) do c:Destroy() end; p.TextureID = ""; p.Material = Enum.Material.Neon; p.Color = warm[string.find(h.name, "glass") and 3 or i % 2 + 1]; p.CFrame = h.at * CFrame.new(t.mid * h.wide) * turn; h.glow = p; if not h.ruin then p.Parent = V.glowFolder end end end end
	if V.glowFolder then V.glowFolder.Parent = on and root or nil end
end
-- ---------- trees: clumps around the camera, only where the picture of the ground shows a wood ----------
local STEP, RING, TREE = 102, 28, 16 -- metres between clumps, clumps across
local winter = false; function V.clearTrees(which) winter = which == "snow"; V.winter = winter; for k, p in pairs(clumps) do p[1]:Destroy(); clumps[k] = nil end; spot = {}; lastI = nil end
local function hash(i, j, k) local v = math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - math.floor(v) end
function V.trees(cam)
	if not World.woods then return end; local low = cam.Y - World.surfaceAt(cam.X, cam.Z) < 2400
	if not low then if not parked then parked = true; lastI = nil; for k, p in pairs(clumps) do p[1].CFrame = CFrame.new(0, -8000, 0); spot[k] = nil end end; return end
	parked = false; local ci, cj = math.floor(cam.X / STEP), math.floor(cam.Z / STEP); if ci == lastI and cj == lastJ then return end; lastI, lastJ = ci, cj; local moved, where = {}, {}
	for j = cj - RING / 2, cj + RING / 2 - 1 do for i = ci - RING / 2, ci + RING / 2 - 1 do
		local k = (j % RING) * RING + i % RING; local id = j * 4096 + i
		if spot[k] ~= id then
			spot[k] = id; local x, z = (i + .15 + hash(i, j, 1) * .7) * STEP, (j + .15 + hash(i, j, 2) * .7) * STEP; local cf
			if hash(i, j, 3) < World.woods(x, z) * 1.5 then local y = World.heightAt(x, z); if y > 4 and math.abs(World.heightAt(x + 32, z) - y) < 18 and math.abs(World.heightAt(x, z + 32) - y) < 18 then cf = CFrame.new(V3(x, y, z) * S) * CFrame.Angles(0, hash(i, j, 4) * 6.28, 0) end end
			local p = clumps[k]; if cf and not p then local t = V.shape("props", (winter and "wtrees" or "trees") .. k % 3); if t then local q, turn = V.copy(t, t.size * TREE * S); local skin = q:FindFirstChildOfClass("SurfaceAppearance"); q.CastShadow = true; if skin and winter then skin.Color = Color3.fromRGB(150, 176, 176) end; q.Parent = root; p = { q, CFrame.new(t.mid * TREE * S) * turn }; clumps[k] = p end end
			if p then moved[#moved + 1] = p[1]; where[#where + 1] = cf and cf * p[2] or CFrame.new(0, -8000, 0) end
		end
	end end
	if #moved > 0 then workspace:BulkMoveTo(moved, where, Enum.BulkMoveMode.FireCFrameChanged) end
end
--- A clean runway on top of the photo, which is too coarse to roll on.
function V.runway(r)
	local len = r.len + 120; local mid = r.pos + r.dir * (r.len / 2 - 60); local y = -1e9; for d = -60, r.len, 60 do local q = r.pos + r.dir * d; y = math.max(y, World.surfaceAt(q.X, q.Z)) end; local M = Enum.Material.SmoothPlastic; local pic = V.img("tarmac"); local white = Color3.fromRGB(206, 206, 200)
	for d = -60, r.len - 60, 240 do
		local a, b = r.pos + r.dir * d, r.pos + r.dir * (d + 240); a = V3(a.X, World.surfaceAt(a.X, a.Z), a.Z); b = V3(b.X, World.surfaceAt(b.X, b.Z), b.Z); local cf = CFrame.lookAt((a + b) / 2 * S, b * S); local L = (b - a).Magnitude * S + .1
		local slab = V.part({ Name = "Runway", Size = V3(r.half * 2 * S, .1, L), CFrame = cf * CFrame.new(0, .03, 0), Color = Color3.fromRGB(56, 57, 60), Material = M }); if pic ~= "" then local t = Instance.new("Texture"); t.Face = Enum.NormalId.Top; t.Texture = pic; t.StudsPerTileU = r.half * 2 * S; t.StudsPerTileV = r.half * 2 * S; t.Parent = slab end
		V.part({ Size = V3(.55 * S, .1, 66 * S), CFrame = cf * CFrame.new(0, .045, -L * .25), Color = white, Material = M }); V.part({ Size = V3(.55 * S, .1, 66 * S), CFrame = cf * CFrame.new(0, .045, L * .25), Color = white, Material = M })
		if d < 700 or d > r.len - 700 then for q = -1, 1, 2 do V.part({ Size = V3(3.4 * S, .1, L), CFrame = cf * CFrame.new(q * 3.6 * S, .038, 0), Color = Color3.fromRGB(16, 16, 18), Transparency = .62, Material = M }) end end -- rubber
		for q = -1, 1, 2 do V.part({ Size = V3(.7 * S, .1, L), CFrame = cf * CFrame.new(q * (r.half - 2) * S, .045, 0), Color = white, Material = M }); for e = 0, 1 do V.part({ Name = "Lamp", Shape = Enum.PartType.Ball, Size = V3(.55, .55, .55) * S, CFrame = cf * CFrame.new(q * (r.half + 1.5) * S, .07, (e - .25) * L * .5), Color = Color3.fromRGB(226, 190, 128), Material = Enum.Material.Neon }) end end
	end
	for _, d in ipairs({ 8, r.len - 90 }) do local a = r.pos + r.dir * d; a = V3(a.X, World.surfaceAt(a.X, a.Z), a.Z); local cf = CFrame.lookAt(a * S, (a + r.dir) * S); for q = -5.5, 5.5 do V.part({ Size = V3(1.9 * S, .1, 30 * S), CFrame = cf * CFrame.new(q * 4 * S, .046, -15 * S), Color = white, Material = M }) end end -- the piano keys at both ends
	return len, mid, y
end
-- ---------- light ----------
local Lighting = game:GetService("Lighting"); local function effect(class, props) local e = Instance.new(class); for k, x in pairs(props) do e[k] = x end; e.Parent = Lighting; return e end
local air = effect("Atmosphere", { Density = .28, Offset = .2, Color = Color3.fromRGB(190, 208, 230), Decay = Color3.fromRGB(110, 130, 160), Glare = .2, Haze = 1.4 }); local bloom = effect("BloomEffect", { Intensity = .28, Size = 20, Threshold = 2.3 }); local rays = effect("SunRaysEffect", { Intensity = .035, Spread = .55 }); V.grade = effect("ColorCorrectionEffect", { Contrast = .1, Saturation = 0 }); V.blur = effect("BlurEffect", { Size = 0 }); local mood = effect("ColorCorrectionEffect", { Contrast = .05 }); local lens = effect("DepthOfFieldEffect", { Enabled = false, FarIntensity = .35, NearIntensity = 0, InFocusRadius = 14 })
--- Blurs what lies behind the jet in the hangar. d: distance to the jet in studs, or nothing to switch it off.
function V.focus(d) lens.Enabled = d ~= nil; if d then lens.FocusDistance = d end end
local clouds = Instance.new("Clouds"); clouds.Cover = .9; clouds.Density = .6; clouds.Enabled = false; clouds.Parent = workspace:FindFirstChildOfClass("Terrain")
local RGB = Color3.fromRGB; local domes = {}
-- sun: how high it stands, in degrees. near, far, glow: the clouds close by, at the horizon, and in front of the sun
local SKY = {
	sunset = { sun = 8.5, clock = 17.35, bright = 2.5, expose = .02, density = .255, haze = 1.05, glare = .08, air = RGB(226, 190, 186), decay = RGB(108, 102, 132), shade = RGB(84, 84, 108), top = RGB(34, 15, 5), tint = RGB(255, 250, 246), color = -.02, contrast = .1, near = RGB(248, 222, 212), far = RGB(226, 184, 184), glow = RGB(255, 240, 220), many = .75, sea = RGB(20, 54, 68), shine = .2, disc = 13, night = .12 },
	day = { sun = 34, clock = 9.1, bright = 2.8, expose = .04, density = .235, haze = .55, glare = 0, air = RGB(198, 218, 236), decay = RGB(96, 126, 166), shade = RGB(58, 74, 102), top = RGB(26, 16, 2), tint = RGB(255, 252, 246), color = .02, contrast = .1, near = RGB(255, 255, 255), far = RGB(206, 228, 244), glow = RGB(255, 252, 240), many = 1, sea = RGB(18, 92, 122), shine = .16, disc = 11, night = 0 },
	dawn = { sun = 9, clock = 17.35, bright = 2.6, expose = .02, density = .27, haze = 1.2, glare = .12, air = RGB(230, 204, 168), decay = RGB(112, 120, 142), shade = RGB(82, 90, 108), top = RGB(32, 18, 3), tint = RGB(255, 251, 242), color = 0, contrast = .1, near = RGB(255, 226, 190), far = RGB(246, 200, 160), glow = RGB(255, 240, 196), many = .7, sea = RGB(28, 74, 92), shine = .2, disc = 14, night = 0 },
	night = { clock = .5, bright = 2, expose = .3, density = .28, haze = 1, glare = 0, air = RGB(40, 76, 98), decay = RGB(14, 28, 46), shade = RGB(30, 48, 66), top = RGB(0, 10, 8), tint = RGB(214, 236, 250), color = .05, contrast = .1, near = RGB(58, 84, 100), far = RGB(34, 62, 78), glow = RGB(90, 120, 130), many = .35, sea = RGB(8, 26, 36), shine = .32, disc = 11, night = 1 },
	storm = { clock = 13, bright = 1.1, expose = .05, density = .46, haze = 2.3, glare = 0, air = RGB(112, 122, 133), decay = RGB(52, 59, 69), shade = RGB(84, 94, 108), top = RGB(0, 0, 0), tint = RGB(226, 236, 246), color = -.14, contrast = .1, near = RGB(112, 119, 130), far = RGB(96, 105, 116), glow = RGB(120, 126, 136), many = 1, sea = RGB(26, 44, 54), shine = .16, disc = 11, night = .3 } }
for name, q in pairs(SKY) do if V.img(name .. "_side") ~= "" then local k, a, u, d = Instance.new("Sky"), V.img(name .. "_side"), V.img(name .. "_up"), V.img(name .. "_down"); k.Name = name; k.SkyboxBk = a; k.SkyboxFt = a; k.SkyboxLf = a; k.SkyboxRt = a; k.SkyboxUp = u; k.SkyboxDn = d; k.StarCount = name == "night" and 3000 or 0; k.SunAngularSize = q.disc; if V.img("sun") ~= "" then k.SunTextureId = V.img("sun") end; domes[name] = k end end
local now, sunDir = SKY.day, V3(-.8, .15, .58).Unit
--- Turns the clock in the afternoon until the sun stands at the wanted height.
local function raise(deg, clock)
	Lighting.GeographicLatitude = 35; local want, lo, hi = math.sin(math.rad(deg)), 12, 18.4; for _ = 1, 14 do local m = (lo + hi) / 2; Lighting.ClockTime = m; if Lighting:GetSunDirection().Y > want then lo = m else hi = m end end; if math.abs(Lighting:GetSunDirection().Y - want) > .04 then Lighting.ClockTime = clock end
end
function V.sky(name)
	local s = SKY[name] or SKY.day; now = s; if s.sun then raise(s.sun, s.clock) else Lighting.ClockTime = s.clock end; local d = Lighting:GetSunDirection(); if d.Magnitude > .5 then sunDir = d end
	Lighting.Brightness = s.bright; Lighting.ExposureCompensation = s.expose; Lighting.OutdoorAmbient = s.shade; Lighting.Ambient = RGB(14, 17, 24); Lighting.ColorShift_Top = s.top; Lighting.EnvironmentDiffuseScale = .85; Lighting.EnvironmentSpecularScale = 1; air.Density = s.density; air.Haze = s.haze; air.Glare = s.glare; air.Color = s.air; air.Decay = s.decay; air.Offset = .15; pcall(function() air.StartDistance = 60 end)
	mood.TintColor = s.tint; mood.Saturation = s.color; mood.Contrast = s.contrast; clouds.Enabled = name == "storm" and not domes.storm; clouds.Color = RGB(112, 117, 124); G.night = s.night; V.weather = name; for k, q in pairs(domes) do q.Parent = k == name and Lighting or nil end; for _, t in ipairs(sea) do t[1].Color = s.sea; t[1].Reflectance = s.shine end
end
-- ---------- clouds: drawn pictures that always turn towards you ----------
local puffs, WIDE = {}, 130000 -- metres; they come round again after this
function V.clouds()
	if V.img("cloud0") == "" then return end; local r = Random.new(11)
	for i = 1, 96 do
		local big = i <= 30; local w = (big and r:NextNumber(7000, 13000) or r:NextNumber(2000, 5200)) * S; local p = V.part({ Name = "Cloud", Size = V3(w, w / 2, .1), Transparency = 1 }); local g = Instance.new("SurfaceGui"); g.Face = Enum.NormalId.Front; g.SizingMode = Enum.SurfaceGuiSizingMode.FixedSize; g.CanvasSize = Vector2.new(1024, 512); g.LightInfluence = 0; g.MaxDistance = 0; g.Parent = p
		local im = Instance.new("ImageLabel"); im.BackgroundTransparency = 1; im.Size = UDim2.fromScale(1, 1); im.Image = V.img("cloud" .. i % 4); im.Parent = g; local a, d = i * 2.399963, math.sqrt(i * 7 % 96 / 96 + .004) * WIDE / 2; table.insert(puffs, { p = p, im = im, w = w, rank = (i * 5 % 96) / 96, at = V3(math.cos(a) * d, big and r:NextNumber(5600, 8200) or r:NextNumber(3800, 6800), math.sin(a) * d) * S })
	end
end
local wind = 0
function V.driftClouds(eye, dt)
	wind = (wind + dt * 14 * S) % (WIDE * S); local wide = WIDE * S; local e = eye * S
	for _, c in ipairs(puffs) do
		local x = (c.at.X + wind - e.X + wide / 2) % wide - wide / 2 + e.X; local z = (c.at.Z - e.Z + wide / 2) % wide - wide / 2 + e.Z; local pos = V3(x, c.at.Y, z); local to = e - pos; local d = to.Magnitude; local flat = V3(to.X, math.clamp(to.Y, -d * .45, d * .45), to.Z)
		if flat.Magnitude > .1 and math.abs(flat.X) + math.abs(flat.Z) > .01 then V.move(c.p, CFrame.lookAt(pos, pos + flat)) end
		local far = math.clamp(d / (wide * .5), 0, 1); local hide = c.rank > now.many and 1 or math.max(1 - math.clamp((d / c.w - .12) / .5, 0, 1), math.clamp((far - .72) / .26, 0, 1)); if c.hide ~= hide then c.hide = hide; c.im.ImageTransparency = hide end
		local front = math.max(0, -to.Unit:Dot(sunDir)) ^ 4; c.im.ImageColor3 = now.near:Lerp(now.far, math.clamp(far * 1.05, 0, .85)):Lerp(now.glow, front * .8)
	end
end
return V
