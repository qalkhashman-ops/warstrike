-- How jets and missiles are squeezed into small packets, and the clock both sides agree on. Used by the server and by every player's device.
local Core = require(script.Parent.Core)
local clamp, V3 = Core.clamp, Vector3.new; local floor, asin, atan2 = math.floor, math.asin, math.atan2
local N = { RATE = 1 / 15, SEND = 1 / 20, MAX = 900 } -- seconds between two snapshots, seconds between two reports of a pilot, bytes in one packet (Roblox drops more than 1000)
local function int(v, lo, hi) if v ~= v then v = 0 end; return floor(clamp(v, lo, hi) + .5) end
local function byte(v) return int(v * 255, 0, 255) end
--- Nose up, heading and bank of a rotation, in radians.
function N.angles(rot) local f, r, u = rot.LookVector, rot.RightVector, rot.UpVector; return asin(clamp(f.Y, -1, 1)), atan2(-f.X, -f.Z), atan2(r.Y, u.Y) end
local A, M, U, S = "<I1I2i3i3i3i2i2i2i2i2i2I1I1I1I1I1", "<I2I1i3i3i3i2i2i2", "<I1I1I1i2i2", "<di3i3i3i2i2i2i2i2i2I1I1I1I2I1I2I1"
N.SIZE = { a = string.packsize(A), m = string.packsize(M), g = string.packsize(U) }
local function place(p) return int(p.X * 20, -8388600, 8388600), int(p.Y * 20, -8388600, 8388600), int(p.Z * 20, -8388600, 8388600) end
local function fast(v) return int(v.X * 6, -32767, 32767), int(v.Y * 6, -32767, 32767), int(v.Z * 6, -32767, 32767) end
local function turn(rot) local p, y, r = N.angles(rot); return int(p * 10000, -32767, 32767), int(y * 10000, -32767, 32767), int(r * 10000, -32767, 32767) end
--- The yes-or-no facts about a jet, in one number.
local BITS = { "alive", "boost", "brake", "gunOn", "falling", "stall", "gear", "hovering", "wingL", "wingR", "safe", "silent", "quiet", "bay", "jam", "scan" }
function N.flags(p)
	local q = p.pilot; local f = { alive = p.alive, boost = p.ctl.boost, brake = p.ctl.brake, gunOn = p.gunOn or p.gun.firing, falling = p.dying > 0, stall = p.stall, gear = p.gearK > .5, hovering = p.hover > .5, wingL = p.wing < 0, wingR = p.wing > 0, safe = p.shield > 0, silent = q and q.silent, quiet = p.quietT > 0, bay = p.bayT > 0, jam = p.jamT > 0, scan = p.scanT > 0 }
	local n, k = 0, 1; for _, b in ipairs(BITS) do if f[b] then n = n + k end; k = k * 2 end return n
end
function N.unflag(n) local o = {}; for _, b in ipairs(BITS) do o[b] = n % 2 == 1; n = floor(n / 2) end return o end
function N.packAir(p, tgt, lock)
	local x, y, z = place(p.pos); local a, b, c = turn(p.rot); local u, v, w = fast(p.vel); return string.pack(A, p.net, N.flags(p), x, y, z, a, b, c, u, v, w, byte(p.heat), byte(p.hp / p.maxHp), byte(p.hyp), tgt or 0, int(lock * 15, 0, 15) * 16 + int(p.sweep * 15, 0, 15))
end
function N.packMissile(m, flags) local x, y, z = place(m.pos); local u, v, w = fast(m.vel); return string.pack(M, m.net, flags, x, y, z, u, v, w) end
function N.packUnit(u, tgt) return string.pack(U, u.net, tgt or 0, byte(u.type == "tel" and u.raise or u.lock or 0), int(atan2(math.sin(u.yaw or 0), math.cos(u.yaw or 0)) * 10000, -32767, 32767), int((u.tilt or 0) * 10000, -32767, 32767)) end
--- Splits a list of packed things into packets that are small enough. kind: "a", "m" or "g".
function N.packets(kind, t, list)
	local out, size = {}, N.SIZE[kind]; local per = floor((N.MAX - 16) / size); for i = 1, #list, per do local k = math.min(#list, i + per - 1); out[#out + 1] = string.pack("<c1dI1", kind, t, k - i + 1) .. table.concat(list, "", i, k) end return out
end
--- Calls f for everything in a packet. Returns the server's time it was sent at.
function N.read(s, air, missile, unit)
	local kind, t, n, at = string.unpack("<c1dI1", s)
	for _ = 1, n do
		if kind == "a" then local id, fl, x, y, z, a, b, c, u, v, w, heat, hp, hyp, tgt, mix; id, fl, x, y, z, a, b, c, u, v, w, heat, hp, hyp, tgt, mix, at = string.unpack(A, s, at); air(id, t, { flags = fl, pos = V3(x / 20, y / 20, z / 20), rot = CFrame.fromEulerAnglesYXZ(a / 10000, b / 10000, c / 10000), vel = V3(u / 6, v / 6, w / 6), heat = heat / 255, hp = hp / 255, hyp = hyp / 255, tgt = tgt, lock = floor(mix / 16) / 15, sweep = mix % 16 / 15 })
		elseif kind == "m" then local id, fl, x, y, z, u, v, w; id, fl, x, y, z, u, v, w, at = string.unpack(M, s, at); missile(id, t, fl, V3(x / 20, y / 20, z / 20), V3(u / 6, v / 6, w / 6))
		else local id, tgt, k, yaw, tilt; id, tgt, k, yaw, tilt, at = string.unpack(U, s, at); unit(id, tgt, k / 255, yaw / 10000, tilt / 10000) end
	end
	return t
end
local KIND = { air = 1, msl = 2, ground = 3 }; local BACK = { "a", "m", "g" }
--- What a pilot tells the server about his own jet.
function N.packPilot(p, t, target, lock) local x, y, z = place(p.pos); local a, b, c = turn(p.rot); local u, v, w = fast(p.vel); return string.pack(S, t, x, y, z, a, b, c, u, v, w, byte(p.heat), byte(p.hp / p.maxHp), byte(p.hyp), N.flags(p), target and target.net and KIND[target.kind] or 0, target and target.net or 0, int(lock * 15, 0, 15) * 16 + int(p.sweep * 15, 0, 15)) end
function N.readPilot(s)
	if type(s) ~= "string" or #s ~= string.packsize(S) then return nil end; local t, x, y, z, a, b, c, u, v, w, heat, hp, hyp, fl, tk, tid, mix = string.unpack(S, s)
	return { t = t, pos = V3(x / 20, y / 20, z / 20), rot = CFrame.fromEulerAnglesYXZ(a / 10000, b / 10000, c / 10000), vel = V3(u / 6, v / 6, w / 6), heat = heat / 255, hp = hp / 255, hyp = hyp / 255, flags = fl, key = BACK[tk] and BACK[tk] .. tid or nil, lock = floor(mix / 16) / 15, sweep = mix % 16 / 15 }
end
--- Short name of anything that can be shot at: "a12" a jet, "m7" a missile, "g3" something on the ground.
function N.key(e) return e and e.net and BACK[KIND[e.kind] or 0] and BACK[KIND[e.kind]] .. e.net or nil end
--- Copies the facts of a snapshot onto a jet that is flown somewhere else.
function N.apply(p, q)
	local f = N.unflag(q.flags); local c = p.ctl; c.boost = f.boost; c.brake = f.brake; p.gunOn = f.gunOn; p.stall = f.stall; p.gearK = f.gear and 1 or 0; p.hover = f.hovering and 1 or 0; p.wing = f.wingL and -1 or f.wingR and 1 or 0; p.dying = f.falling and 5 or 0
	p.quietT = f.quiet and .5 or 0; p.bayT = f.bay and .5 or 0; p.jamT = f.jam and .5 or 0; p.scanT = f.scan and .5 or 0; p.heat = q.heat; p.hyp = q.hyp; p.sweep = q.sweep; p.hp = q.hp * p.maxHp; p.safe = f.safe; return f
end
return N
