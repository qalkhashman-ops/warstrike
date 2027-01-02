-- node roblox/test/parity.mjs > /tmp/a.txt; texlua roblox/test/parity.lua /tmp/a.txt
dofile("roblox/test/mock.lua"); load_module("Data").SCALE = nil; local Air, V3 = load_module "Aircraft", Vector3.new; local W = load_module "World"; math.random = function() return .25 end
local plans = { pull = function() return 1, 0, 0, true, 1 end, weave = function(t) return .6 * math.sin(t), math.sin(t * .7), .3 * math.cos(t), t > 4, .8 end, climb = function(t) return t < 2 and .5 or .02, t < 1 and .3 or 0, 0, false, 1 end, dodge = function() return 0, 0, 0, false, .9 end }
local worst, n = 0, 0; local OFF = -25000 -- over the sea west of the coast, where the ground is at zero like in the other half of this test
for line in io.lines(arg[1]) do local w = {}; for x in line:gmatch("%S+") do w[#w + 1] = x end
	local p = Air.Aircraft.new(w[1], 0, true); p:spawn(V3(0, 3000, 0), V3(0, 0, -1), math.min(230, p.spec.vmax * .9)); if w[2] == "dodge" and p.spec.tvc > .5 then p:dodge() end
	for i = 0, 599 do local t = i / 60; local a, b, c, d, e = plans[w[2]](t); local q = p.ctl; q.pitch, q.roll, q.yaw, q.boost, q.thr, q.over = a, b, c, d and not p.spec.noAB, e, 0; p.off = 99; p.age = t; p:physics(1 / 60) end
	local err = (p.pos - V3(tonumber(w[3]), tonumber(w[4]), tonumber(w[5]))).Magnitude; n = n + 1; worst = math.max(worst, err); if err > 1 then print(("%s %s: %.1f m apart, speed %.1f and %.1f"):format(w[1], w[2], err, p.speed, tonumber(w[6]))) end end
print(("%d flights of 10 seconds, largest difference %.4f m"):format(n, worst))
if n ~= 44 or worst > 1 then print("The Roblox flight no longer matches the web game"); os.exit(1) end
