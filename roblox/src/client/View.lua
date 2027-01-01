-- Turns metres into studs and builds jets, ships, land, sea and cities out of the imported models.
local RS = game:GetService("ReplicatedStorage"); local WS = RS:WaitForChild("WS"); local Core, Data, World, Meta = require(WS.Core), require(WS.Data), require(WS.World), require(WS.Meta)
local S = .25 -- studs per metre. The whole map is 15,360 studs wide
local G, clamp, V3 = Core.G, Core.clamp, Vector3.new; local V = { S = S, imported = RS:WaitForChild("Imported"), root = nil }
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
local function take(by, base, name, info, scale)
	local p = by[name]; if not p then return nil end; local turn = (base:Inverse() * p.CFrame).Rotation; local s = info.s; local q = p:Clone(); q.Size = absV(turn:VectorToObjectSpace(V3(s[1], s[2], s[3]))) * scale; q.Anchored = true; q.CanCollide = false; q.CanQuery = false; q.CanTouch = false; return q, turn
end
-- ---------- jets ----------
local function v(a) return V3(a[1], a[2], a[3]) end
local function beam(hub, a0, a1, w0, w1, c, t) local b = Instance.new("Beam"); b.Attachment0 = a0; b.Attachment1 = a1; b.Width0 = w0; b.Width1 = w1; b.FaceCamera = true; b.LightEmission = 1; b.LightInfluence = 0; b.Brightness = 3; b.Segments = 1; b.Color = c; b.Transparency = t; b.Enabled = false; b.Parent = hub; return b end
local function attach(hub, pos) local a = Instance.new("Attachment"); a.Position = pos; a.Parent = hub; return a end
function V.trail(hub, a, b, life, color, t0, grow) local t = Instance.new("Trail"); t.Attachment0 = a; t.Attachment1 = b; t.Lifetime = life; t.FaceCamera = true; t.LightInfluence = 1; t.LightEmission = .15; t.Color = ColorSequence.new(color); t.Transparency = NumberSequence.new({ NumberSequenceKeypoint.new(0, t0), NumberSequenceKeypoint.new(.6, t0 + (1 - t0) * .5), NumberSequenceKeypoint.new(1, 1) }); t.WidthScale = NumberSequence.new(1, grow or 1); t.MinLength = .4; t.Enabled = false; t.Parent = hub; return t end
local function simple(add, spec) -- a plain jet out of blocks, until the real model has loaded
	local L = spec.length; local c = Color3.fromRGB(120, 128, 136); local w = spec.tips[1].X; add(V3(1.6, 1.3, L * .8), V3(0, 0, L * .05), c); add(V3(.8, .8, L * .2), V3(0, 0, -L * .42), c); add(V3(w * 2, .18, L * .25), V3(0, 0, L * .1), c); add(V3(w * .9, .15, L * .12), V3(0, 0, L * .42), c); add(V3(.15, 2.6, L * .14), V3(1.3, 1.5, L * .36), c); add(V3(.15, 2.6, L * .14), V3(-1.3, 1.5, L * .36), c)
end
local J = {}; J.__index = J
function V.jet(id, hero)
	local spec = Data.AIRCRAFT[id]; local k = spec.meshScale * S; local j = setmetatable({ spec = spec, hero = hero, list = {}, flames = {}, flap = 0, tvp = 0, tvy = 0, shown = true, t = math.random() * 9 }, J); local f = Instance.new("Folder"); f.Name = id; j.folder = f
	local model = V.imported:FindFirstChild("jet_" .. spec.mesh); local by, base; if model then by, base = measure(model) end
	if by then for name, info in pairs(Meta.jets[spec.mesh]) do
		local p, turn = take(by, base, name, info, k); if p then
			if info.g then p.Material = Enum.Material.Glass; p.Color = Color3.fromRGB(38, 34, 28); p.Transparency = .25; p.Reflectance = .25 end; p.CastShadow = not info.g; p.Parent = f; local hinge = info.p and v(info.p) or nil
			table.insert(j.list, { part = p, name = info.n, at = CFrame.new((v(info.c) - (hinge or V3())) * k) * turn, hinge = hinge and hinge * k, axis = info.a and v(info.a).Unit, side = string.sub(info.n, -1) == "L" and 1 or -1 })
		end
	end end
	if #j.list == 0 then simple(function(size, at, c) local p = V.part({ Size = size * S, Color = c, Material = Enum.Material.Metal, CastShadow = true, Parent = f }); table.insert(j.list, { part = p, name = "body", at = CFrame.new(at * S), side = 1 }) end, spec) end
	local hub = V.part({ Name = "Hub", Size = V3(.1, .1, .1), Transparency = 1, Parent = f }); j.hub = hub; local r = spec.burner.r * S
	if not spec.noAB then
		local hot = ColorSequence.new({ ColorSequenceKeypoint.new(0, Color3.fromRGB(255, 214, 190)), ColorSequenceKeypoint.new(.25, Color3.fromRGB(255, 130, 110)), ColorSequenceKeypoint.new(1, Color3.fromRGB(120, 80, 220)) }); local cool = ColorSequence.new(Color3.fromRGB(255, 120, 70), Color3.fromRGB(110, 90, 230)); local seq = function(a, b) return NumberSequence.new({ NumberSequenceKeypoint.new(0, a), NumberSequenceKeypoint.new(.5, b), NumberSequenceKeypoint.new(1, 1) }) end
		for _, e in ipairs(spec.exits) do local a, b, c = attach(hub, e * S - V3(0, 0, r)), attach(hub, e * S), attach(hub, e * S); table.insert(j.flames, { at = e * S, r = r, a = a, core = beam(hub, a, b, r * 1.2, r * .2, hot, seq(0, .35)), sheath = beam(hub, a, c, r * 2.0, r * .9, cool, seq(.45, .8)), b = b, c = c }) end
	end
	local light = Instance.new("PointLight"); light.Color = Color3.fromRGB(255, 150, 90); light.Range = 7; light.Brightness = 0; light.Parent = attach(hub, (spec.exits[1] or V3()) * S * V3(0, 1, 1) + V3(0, 0, 1)); j.light = light; j.vapor = {}
	for i = 1, math.min(2, #spec.tips) do local t = spec.tips[i] * S; table.insert(j.vapor, V.trail(hub, attach(hub, t + V3(0, .03, 0)), attach(hub, t - V3(0, .03, 0)), 1.1, Color3.new(1, 1, 1), .55)) end
	j.smoke = V.trail(hub, attach(hub, V3(0, .35, 1)), attach(hub, V3(0, -.35, 1)), 3.5, Color3.fromRGB(45, 42, 40), .15, 3); if hero and spec.gear then j:buildGear() end; f.Parent = root; return j
end
function J:buildGear() -- three legs with wheels; they fold by shrinking into the belly
	local g, s = self.spec.gear, 1.25; self.gear = {}; local foot = -self.spec.feet; local function leg(x, z, r) local rad = r * s; local top = -self.spec.belly * .45; table.insert(self.gear, { x = x * s, z = z * s, top = top, foot = foot, r = rad, strut = V.part({ Size = V3(.16, 1, .16) * S, Color = Color3.fromRGB(200, 203, 205), Material = Enum.Material.Metal, CastShadow = true, Parent = self.folder }), wheel = V.part({ Shape = Enum.PartType.Cylinder, Size = V3(.32, rad * 2, rad * 2) * S, Color = Color3.fromRGB(24, 24, 26), CastShadow = true, Parent = self.folder }) }) end
	leg(g.nose[1], g.nose[2], g.nose[3]); leg(g.main[1], g.main[2], g.main[3]); leg(-g.main[1], g.main[2], g.main[3])
end
--- Places the jet. p: the aircraft from the simulation, or a table with the same fields.
function J:update(p, dt, near)
	local cf = V.cf(p.rot, p.pos); local c, tv, A = p.ctl, self.spec.tv, CFrame.fromAxisAngle; V.move(self.hub, cf)
	if near then local m = Core.damp(12, dt); self.flap = self.flap + (clamp(p.aoa * .8, -.05, .3) - self.flap) * Core.damp(7, dt); self.tvp = self.tvp + (clamp(c.pitch, -1, 1) * tv[1] - self.tvp) * m; self.tvy = self.tvy + (clamp(c.yaw + c.roll * .25, -1, 1) * tv[2] - self.tvy) * m end
	for _, q in ipairs(self.list) do
		if not q.hinge then V.move(q.part, cf * q.at) else
			local n, sd, turn = q.name, q.side, 0; local first, three = string.sub(n, 1, 1), string.sub(n, 1, 3); local rot
			if near then
				if first == "e" or first == "p" then turn = -c.pitch * .34 - (first == "e" and c.roll * .15 * sd or 0) elseif three == "can" then turn = clamp(c.pitch * .34 - p.aoa * .5, -.45, .35) + c.roll * .08 * sd elseif string.sub(n, 1, 4) == "flap" then turn = self.flap + c.roll * .22 * sd elseif three == "ail" then turn = c.roll * .4 * sd
				elseif three == "rud" or three == "fin" then turn = c.yaw * (first == "f" and .28 or .42) + (c.brake and .3 * sd or 0) elseif three == "noz" then rot = A(V3(0, 1, 0), self.tvy) * A(V3(1, 0, 0), -self.tvp + p.hover * 1.62) end
			end
			if string.sub(n, 1, 4) == "wing" then turn = p.sweep * .916 * sd end; V.move(q.part, cf * CFrame.new(q.hinge) * (rot or A(q.axis, turn)) * q.at)
		end
	end
	self.t = self.t + dt; local h = clamp((p.heat - .55) / .45, 0, 1); if not p.alive then h = 0 end
	for _, f in ipairs(self.flames) do local on = h > .02; f.core.Enabled = on; f.sheath.Enabled = on; if on then local L = f.r * (6 + h * 15 + p.hyp * 20) * (1 + .05 * math.sin(self.t * 61) + .04 * math.sin(self.t * 37)); local d = CFrame.fromEulerAnglesYXZ(-self.tvp, self.tvy, 0):VectorToWorldSpace(V3(0, 0, 1)); f.b.Position = f.at + d * L * .62; f.c.Position = f.at + d * L end end
	self.light.Brightness = h * 2.5; local pull = p.alive and p.g > 5.5 and not p.rwy; for _, t in ipairs(self.vapor) do t.Enabled = pull end; self.smoke.Enabled = p.alive and (p.hp / p.maxHp < .5 or p.dying > 0)
	if self.gear then local k = p.gearK; for _, l in ipairs(self.gear) do local low = l.top + (l.foot + l.r - l.top) * k; l.strut.Size = V3(.16, math.max(l.top - low, .2), .16) * S; V.move(l.strut, cf * CFrame.new(V3(l.x, (l.top + low) / 2, l.z) * S)); V.move(l.wheel, cf * CFrame.new(V3(l.x, low, l.z) * S)); local hide = (k < .03 or not self.shown) and 1 or 0; l.strut.Transparency = hide; l.wheel.Transparency = hide end end
end
function J:show(on) if self.shown == on then return end; self.shown = on; for _, q in ipairs(self.list) do q.part.LocalTransparencyModifier = on and 0 or 1 end end
function J:destroy() self.folder:Destroy() end
--- Ends the trails gently instead of cutting them off.
function J:leave() for _, q in ipairs(self.list) do q.part:Destroy() end; for _, f in ipairs(self.flames) do f.core.Enabled = false; f.sheath.Enabled = false end; self.light.Brightness = 0; self.smoke.Enabled = false; for _, t in ipairs(self.vapor) do t.Enabled = false end; task.delay(4, function() self.folder:Destroy() end) end
-- ---------- ships and vehicles ----------
function V.ship(u)
	local f = Instance.new("Folder"); local list = {}; local k = 1.2 * S; local model = V.imported:FindFirstChild("ships"); local by, base; if model then by, base = measure(model) end
	if by then for name, info in pairs(Meta.ships[u.hull]) do local p, turn = take(by, base, name, info, k); if p then p.CastShadow = true; p.Parent = f; table.insert(list, { p, CFrame.new(v(info.c) * k) * turn }) end end end
	if #list == 0 then local c = u.c; local function b(size, at) table.insert(list, { V.part({ Size = size * k, Color = Color3.fromRGB(96, 104, 110), Material = Enum.Material.Metal, CastShadow = true, Parent = f }), CFrame.new(at * k) }) end; b(V3(c.half * 2, c.deck, c.z1 - c.z0), V3(0, c.deck / 2, 0)); b(V3(c.half * .6, 14, 40), V3(c.type == "carrier" and c.half * .7 or 0, c.deck + 7, 10)) end
	local wake = V.part({ Size = V3(u.c.half * 2.6 * k, .05, (u.c.z1 - u.c.z0) * 3 * k), Color = Color3.fromRGB(190, 210, 218), Transparency = .72, Material = Enum.Material.SmoothPlastic, Parent = f }); wake.CFrame = V.cf(u.at, u.at.Position) * CFrame.new(0, .12, (u.c.z1 - u.c.z0) * k); f.Parent = root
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
function V.land(tick)
	local have = false; for _, key in ipairs({ "land_00", "land_01", "land_10", "land_11" }) do local model = V.imported:FindFirstChild(key); local by, base; if model then by, base = measure(model) end; if by then have = true; for name, info in pairs(Meta.land[key]) do local p, turn = take(by, base, name, info, 16 * S); if p then p.CFrame = CFrame.new(v(info.c) * 16 * S) * turn; p.CastShadow = false; p.Name = name; p.Parent = root end end; tick() end end
	if have then return true end; local f = Instance.new("Folder"); f.Name = "PlainLand"; local n = 48; local st = World.SIZE / n; local function at(i, j) local x, z = -World.HALF + i * st, -World.HALF + j * st; return V3(x, World.heightAt(math.min(x, World.HALF - 1), math.min(z, World.HALF - 1)), z) * S end
	for j = 0, n - 1 do for i = 0, n - 1 do local a, b, c, d = at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1); local top = math.max(a.Y, b.Y, c.Y, d.Y) / S; if top > 0 then local col = top > 2000 and Color3.fromRGB(225, 228, 232) or top > 1300 and Color3.fromRGB(116, 108, 98) or Color3.fromRGB(78, 98, 56); triangle(a, c, b, col, f); triangle(b, c, d, col, f) end end; if j % 4 == 0 then tick() end end; f.Parent = root; return false
end
local sea = {}
function V.sea() for j = -3, 3 do for i = -3, 3 do table.insert(sea, { V.part({ Name = "Sea", Size = V3(2048, 1, 2048), Color = Color3.fromRGB(22, 54, 72), Material = Enum.Material.SmoothPlastic, Reflectance = .18 }), i * 2048, j * 2048 }) end end end
local sx, sz
function V.followSea(p) local x, z = math.floor(p.X * S / 2048 + .5) * 2048, math.floor(p.Z * S / 2048 + .5) * 2048; if x == sx and z == sz then return end; sx, sz = x, z; for _, t in ipairs(sea) do t[1].CFrame = CFrame.new(x + t[2], -.5, z + t[3]) end end
local houses = {}
function V.city(tick)
	local M, f = Enum.Material, Instance.new("Folder"); f.Name = "City"; local look = { [0] = { M.Brick, 196, 178, 156 }, [1] = { M.Concrete, 186, 182, 174 }, [2] = { M.Glass, 92, 120, 140 }, [3] = { M.Marble, 190, 184, 172 }, [4] = { M.Glass, 104, 124, 136 }, [5] = { M.Glass, 120, 136, 146 }, [6] = { M.CorrodedMetal, 150, 150, 148 }, [7] = { M.Metal, 196, 196, 192 }, [8] = { M.Ground, 110, 104, 84 }, [9] = { M.Concrete, 164, 160, 152 }, [10] = { M.Concrete, 176, 120, 104 }, [11] = { M.Metal, 180, 60, 52 }, [12] = { M.Brick, 178, 124, 104 }, [13] = { M.WoodPlanks, 146, 82, 66 }, [15] = { M.Glass, 110, 132, 150 }, [17] = { M.Metal, 150, 96, 70 }, [18] = { M.Concrete, 190, 190, 188 } }; look[6][1] = M.DiamondPlate
	for i, b in ipairs(World.buildings) do
		local l = look[b.type] or look[1]; local k = .72 + .42 * b.shade; local round = b.type == 5 or b.type == 7 or b.type == 10 or b.type == 11; local h = b.h + 4; local p = Instance.new("Part"); p.Anchored = true; p.CanCollide = false; p.CanQuery = false; p.CanTouch = false; p.Material = l[1]; p.Color = Color3.fromRGB(math.min(255, l[2] * k), math.min(255, l[3] * k), math.min(255, l[4] * k)); if l[1] == M.Glass then p.Reflectance = .12 end; p.CastShadow = b.h > 24
		local at = CFrame.new(V3(b.x, b.y + b.h / 2 - 2, b.z) * S) * CFrame.Angles(0, b.rot, 0); if round then p.Shape = Enum.PartType.Cylinder; p.Size = V3(h, b.w, b.w) * S; p.CFrame = at * CFrame.Angles(0, 0, math.pi / 2) else p.Size = V3(b.w, h, b.d) * S; p.CFrame = at end; p.Parent = f; houses[b] = { p, p.Size, p.CFrame, p.Color }; if i % 400 == 0 then tick() end
	end; f.Parent = root
end
function V.wreck(b) local h = houses[b]; if not h then return end; local p = h[1]; local s = h[2]; p.Color = Color3.fromRGB(38, 34, 32); if p.Shape == Enum.PartType.Block then p.Size = V3(s.X, s.Y * .3, s.Z); p.CFrame = h[3] * CFrame.new(0, -s.Y * .35, 0) * CFrame.Angles(.05, 0, .04) end end
function V.restore() for _, h in pairs(houses) do if h[1].Color ~= h[4] then h[1].Size = h[2]; h[1].CFrame = h[3]; h[1].Color = h[4] end end end
--- A clean runway on top of the photo, which is too coarse to roll on.
function V.runway(r)
	local len = r.len + 120; local mid = r.pos + r.dir * (r.len / 2 - 60); local y = -1e9; for d = -60, r.len, 60 do local q = r.pos + r.dir * d; y = math.max(y, World.surfaceAt(q.X, q.Z)) end
	for d = -60, r.len - 60, 120 do local a, b = r.pos + r.dir * d, r.pos + r.dir * (d + 120); a = V3(a.X, World.surfaceAt(a.X, a.Z), a.Z); b = V3(b.X, World.surfaceAt(b.X, b.Z), b.Z); local cf = CFrame.lookAt((a + b) / 2 * S, b * S); local L = (b - a).Magnitude * S + .1; V.part({ Size = V3(r.half * 2 * S, .1, L), CFrame = cf * CFrame.new(0, -.03, 0), Color = Color3.fromRGB(52, 54, 57), Material = Enum.Material.Asphalt }); V.part({ Size = V3(.9 * S, .1, L * .5), CFrame = cf * CFrame.new(0, -.02, 0), Color = Color3.fromRGB(228, 228, 222), Material = Enum.Material.SmoothPlastic })
		for s = -1, 1, 2 do V.part({ Size = V3(.6 * S, .1, L), CFrame = cf * CFrame.new(s * (r.half - 2) * S, -.02, 0), Color = Color3.fromRGB(228, 228, 222), Material = Enum.Material.SmoothPlastic }); V.part({ Size = V3(.7, .7, .7) * S, CFrame = cf * CFrame.new(s * (r.half + 1) * S, .08, 0), Color = Color3.fromRGB(255, 226, 170), Material = Enum.Material.Neon }) end end
	return len, mid, y
end
-- ---------- light ----------
local Lighting = game:GetService("Lighting"); local function effect(class, props) local e = Instance.new(class); for k, x in pairs(props) do e[k] = x end; e.Parent = Lighting; return e end
local air = effect("Atmosphere", { Density = .28, Offset = .1, Color = Color3.fromRGB(190, 208, 230), Decay = Color3.fromRGB(110, 130, 160), Glare = .2, Haze = 1.4 }); local bloom = effect("BloomEffect", { Intensity = .55, Size = 28, Threshold = 1.6 }); local rays = effect("SunRaysEffect", { Intensity = .06, Spread = .7 }); V.grade = effect("ColorCorrectionEffect", { Contrast = .08, Saturation = .06 }); V.blur = effect("BlurEffect", { Size = 0 })
local clouds = Instance.new("Clouds"); clouds.Cover = .52; clouds.Density = .6; clouds.Color = Color3.fromRGB(255, 255, 255); clouds.Parent = workspace:FindFirstChildOfClass("Terrain")
local SKY = { day = { 10.5, 3, .20, 1.1, Color3.fromRGB(190, 208, 230), Color3.fromRGB(110, 130, 160), .52, 0 }, sunset = { 17.75, 2.4, .24, 1.8, Color3.fromRGB(236, 186, 150), Color3.fromRGB(150, 90, 90), .58, 0 }, night = { 0.5, 1.6, .22, 1, Color3.fromRGB(60, 76, 110), Color3.fromRGB(20, 26, 44), .4, 1 }, storm = { 13, 1.5, .34, 2.4, Color3.fromRGB(140, 148, 156), Color3.fromRGB(70, 76, 84), .95, .25 } }
function V.sky(name) local s = SKY[name] or SKY.day; Lighting.ClockTime = s[1]; Lighting.Brightness = s[2]; air.Density = s[3]; air.Haze = s[4]; air.Color = s[5]; air.Decay = s[6]; clouds.Cover = s[7]; clouds.Color = name == "storm" and Color3.fromRGB(120, 124, 130) or name == "night" and Color3.fromRGB(60, 66, 84) or Color3.fromRGB(255, 255, 255); G.night = s[8]; Lighting.OutdoorAmbient = name == "night" and Color3.fromRGB(44, 54, 82) or Color3.fromRGB(108, 118, 138); Lighting.ExposureCompensation = name == "night" and .5 or 0 end
return V
