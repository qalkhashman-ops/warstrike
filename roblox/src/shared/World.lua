-- Terrain heights, buildings and sites. Port of js/world/terrain.js and data.js, on a 1025 x 1025 grid (one point every 60 m).
-- The same grid was used to make the terrain meshes, so what you see is exactly what you can hit.
local Core = require(script.Parent.Core)
local Data = require(script.Parent.Data)
local clamp, floor = Core.clamp, math.floor
local SC = Data.SCALE or { map = 1, up = 1, real = 1 }; local K, KV = SC.map, SC.up -- how much wider and higher the land is than in the files
local W = { sites = Data.sites, pads = Data.pads, targets = Data.targets, buildings = {}, SIZE = 61440 * K, HALF = 30720 * K, N = Data.heightN, K = K, KV = KV, REAL = SC.real, TOP = K > 1 and 14000 or 9000 }
if K ~= 1 then
	for _, l in ipairs({ W.sites, W.pads, W.targets }) do for _, s in ipairs(l) do s.x = s.x * K; s.z = s.z * K; if s.h then s.h = s.h * KV end; if s.r then s.r = s.r * K end; if s.w then s.w = s.w * K end; if s.d then s.d = s.d * K end end end
	Data.WORLD.limit = Data.WORLD.limit * K; Data.WORLD.ceiling = Data.WORLD.ceiling * 1.55
end
local CELL, N1 = W.SIZE / W.N, W.N + 1
local H = {}
do -- unpack: one character per point where the land is smooth, three where it jumps (see tools/assets.py)
	local value, k = {}, 0
	for c = 35, 126 do if c ~= 92 and c ~= 93 then value[c] = k; k = k + 1 end end
	local parts = {}
	for i = 1, Data.heightParts do parts[i] = require(script.Parent["Heights" .. i]) end
	local s, p = table.concat(parts), 1
	for _ = 1, N1 do
		local prev = 0
		for _ = 1, N1 do
			local v = value[string.byte(s, p)]
			if v == 89 then prev = value[string.byte(s, p + 1)] * 90 + value[string.byte(s, p + 2)]; p = p + 3 else prev = prev + v - 44; p = p + 1 end
			H[#H + 1] = (prev / 2 - 60) * KV
		end
	end
end
--- Height of the ground, below zero under the sea.
function W.heightAt(x, z)
	local fx, fz = (x + W.HALF) / CELL, (z + W.HALF) / CELL
	if fx < 0 or fz < 0 or fx >= W.N or fz >= W.N then return -60 end -- past the edge there is only sea
	local i, j = floor(fx), floor(fz); local u, v, k = fx - i, fz - j, j * N1 + i + 1
	local a, b, c, d = H[k], H[k + 1], H[k + N1], H[k + N1 + 1]
	if u + v < 1 then return a + (b - a) * u + (c - a) * v end
	return d + (c - d) * (1 - u) + (b - d) * (1 - v) -- exactly the drawn triangle
end
local heightAt = W.heightAt
function W.surfaceAt(x, z) local h = heightAt(x, z); return h > 0 and h or 0 end
local surfaceAt = W.surfaceAt
--- Where wheels stand: the ground, or the top of the tarmac. strip: the runway (Missions sets it), rise: how far its slab stands out of the ground.
function W.deckAt(x, z) local h, r = surfaceAt(x, z), W.strip; if r and r.rise > 0 then local dx, dz = x - r.pos.X, z - r.pos.Z; local a, q = dx * r.dir.X + dz * r.dir.Z, dz * r.dir.X - dx * r.dir.Z; if a > -62 and a < r.len + 180 and math.abs(q) < r.half then h = h + r.rise end end; return h end
function W.waterAt(x, z) return heightAt(x, z) < .5 end
--- Is the straight line between two points clear of terrain?
function W.lineOfSight(a, b, margin)
	margin = margin or 0; local d = (a - b).Magnitude; local n = math.min(48, math.ceil(d / 260))
	for i = 1, n - 1 do
		local t = i / n; local y = a.Y + (b.Y - a.Y) * t
		if y < 2850 * KV and surfaceAt(a.X + (b.X - a.X) * t, a.Z + (b.Z - a.Z) * t) > y + margin then return false end
	end
	return true
end
function W.siteById(id) for _, s in ipairs(W.sites) do if s.id == id then return s end end end
function W.siteWorld(s, u, v) u = u * K; v = v * K; local c, n = math.cos(s.ang), math.sin(s.ang); return s.x + u * c - v * n, s.z + u * n + v * c end
-- ---------- buildings: a spatial hash, so a jet only tests what stands next to it ----------
local CS, hash = 160 * K, {}
local function key(cx, cz) return cx * 4096 + cz end
for i = 1, Data.buildingParts do
	for row in string.gmatch(require(script.Parent["Buildings" .. i]), "[^;]+") do
		local v = {}; for n in string.gmatch(row, "[^,]+") do v[#v + 1] = tonumber(n) end
		local b = { id = v[1], type = v[2], tint = v[3], shade = v[4] / 255, x = v[5] * K, z = v[6] * K, y = v[7] * KV, w = v[8] * K, d = v[9] * K, h = v[10] * KV, rot = v[11], tall = v[10] }
		b.top = b.y + b.h; b.c = math.cos(b.rot); b.s = math.sin(b.rot); W.buildings[#W.buildings + 1] = b
		local r = math.sqrt(b.w * b.w + b.d * b.d) / 2
		for cz = floor((b.z - r) / CS), floor((b.z + r) / CS) do for cx = floor((b.x - r) / CS), floor((b.x + r) / CS) do
			local q = key(cx, cz); hash[q] = hash[q] or {}; table.insert(hash[q], b)
		end end
	end
end
function W.buildingById(id) if id and id >= 0 then for _, b in ipairs(W.buildings) do if b.id == id then return b end end end end
local function inside(b, x, z, m) -- rot turns local +X towards -Z, as in three.js
	local dx, dz = x - b.x, z - b.z; local lx, lz = dx * b.c - dz * b.s, dx * b.s + dz * b.c
	return math.abs(lx) < b.w / 2 + m and math.abs(lz) < b.d / 2 + m
end
function W.hitsBuilding(p, m)
	m = m or 0; local l = hash[key(floor(p.X / CS), floor(p.Z / CS))]; if not l then return nil end
	for _, b in ipairs(l) do if not b.dead and p.Y < b.top + m and p.Y > b.y - 5 and inside(b, p.X, p.Z, m) then return b end end
end
function W.roofAt(x, z, m)
	local l, top = hash[key(floor(x / CS), floor(z / CS))], 0; if not l then return 0 end
	for _, b in ipairs(l) do if not b.dead and b.top > top and inside(b, x, z, m or 0) then top = b.top end end
	return top
end
function W.restore() for _, b in ipairs(W.buildings) do b.dead = false end end
-- ---------- the theatre: the sea west of the highlands belongs to it ----------
W.MAP = { x = 0, z = 0, west = 14000 * K }
function W.reach(p) return math.max(p.X, -p.X - W.MAP.west, math.abs(p.Z)) end
--- How much of the ground here is wood, from 0 to 1.
if Data.woods then W.woods = function(x, z) local i, j = floor((x + W.HALF) / (240 * K)), floor((z + W.HALF) / (240 * K)); if i < 0 or j < 0 or i > 255 or j > 255 then return 0 end; return (string.byte(Data.woods, j * 256 + i + 1) - 48) / 9 end end
return W
