-- texlua roblox/test/online.lua [mode] [map] [players] : a server and several players in one process, with delay and lost packets, flown by simple robots.
dofile("roblox/test/mock.lua"); math.randomseed(tonumber(os.getenv("SEED")) or 4); math.clamp = math.clamp or function(v, a, b) return v < a and a or v > b and b or v end; buffer = { fromstring = function(s) return s end, tostring = function(s) return s end }
local wantMode, wantMap, N = arg[1] or "insanity", arg[2] or "alder", tonumber(arg[3]) or 2; local V3 = Vector3.new; local now = 0; local wire, bytes, count = {}, 0, 0
local function size(v) local t = type(v); if t == "string" then return #v + 2 elseif t == "number" then return 9 elseif t == "boolean" then return 2 elseif t == "table" then if getmetatable(v) then return 13 end; local n = 2; for k, x in pairs(v) do n = n + size(x) + (type(k) == "string" and #k or 0) end return n end return 1 end
local function later(f, lossy) if lossy and math.random() < .03 then return end; wire[#wire + 1] = { now + .05 + math.random() * .04, f } end
local function signal() local l = {}; return { Connect = function(_, f) l[#l + 1] = f end, fire = function(_, ...) for _, f in ipairs(l) do f(...) end end } end
local clients = {}; local function remote(lossy) local e = { OnServerEvent = signal(), SetAttribute = function() end }; function e:FireClient(p, x) if lossy then assert(#x <= 1000, "packet too big: " .. #x); if p == clients[1].player then bytes = bytes + #x end elseif p == clients[1].player then bytes = bytes + size(x) end; later(function() p.vm.inbox(x, lossy) end, lossy) end; function e:FireServer(...) error("not on the server") end return e end
local event, fast = remote(false), remote(true); local function run(path, env) local h = assert(io.open(path)); local s = h:read("a"); h:close(); return assert(load(s, "@" .. path, "t", setmetatable(env, { __index = _G, __newindex = function(_, k) error("global " .. k .. " set in " .. path, 2) end })))() end
local function services(get) return { GetService = function(_, n) return { WaitForChild = function(_, c) if c == "WS" then return setmetatable({}, { __index = function(_, k) return "ws:" .. k end }) end return get(c) end } end } end
-- the server
local SV = new_vm(); local careers = {}; local Battle = run("roblox/src/server/Battle.lua", { game = services(function() end), require = SV }); local Career, SG, Data, Maps, Missions = SV "Career", SV("Core").G, SV "Data", SV "Maps", SV "Missions"
Battle.start({ event = event, fast = fast, career = function(p) careers[p] = careers[p] or Career.fresh(); return careers[p] end, save = function() end })
-- the players
local function read(o) local a = { height = 400, touch = false, dx = 0, dy = 0, mx = 0, my = 0, stickX = 0, stickY = 0, pitch = 0, roll = 0, yaw = 0, thr = 0 }; for k, v in pairs(o or {}) do a[k] = v end return a end
local jets = { "f22", "f15ex", "su57", "f35", "ngf", "j20" }
for i = 1, N do
	local R = new_vm(); local pl = { UserId = i, Name = "P" .. i, DisplayName = "Pilot" .. i }; local c = { player = pl, R = R, n = 0 }; pl.vm = c; clients[i] = c; local d = Career.fresh(); d.xp = tonumber(os.getenv("XP")) or 6000; for _, j in ipairs(jets) do d.jets[j] = true end; careers[pl] = d
	local function up(e, lossy) return { OnClientEvent = signal(), FireServer = function(_, ...) local a = { ... }; later(function() e.OnServerEvent:fire(pl, table.unpack(a)) end, lossy) end } end; local ev, fa = up(event), up(fast, true); c.inbox = function(x, l) if l then fa.OnClientEvent:fire(x) else ev.OnClientEvent:fire(x) end end
	c.O = run("roblox/src/client/Online.lua", { game = services(function(n) return n == "Battle" and ev or fa end), require = R }); c.G = R("Core").G; c.pl = R("Player").new(); c.O.start(c.pl); c.O.myName = "PILOT" .. i; c.jet = jets[(i - 1) % #jets + 1]; c.deaths = 0
	c.O.onPhase = function(m) if m.name == "map" then for k, id in ipairs(m.list) do if id == wantMap then c.O.vote(k) end end elseif m.name == "mode" then for k, id in ipairs(m.list) do if id == wantMode then c.O.vote(k) end end elseif m.name == "play" then c.O.fly(c.jet) elseif m.name == "result" then c.result = m.result; if c.pl.p then c.pl:remove() end end end
	c.O.onGo = function(jet, l, at) c.pl:deploy(jet, l, at) end
end
local function call(c) return function(op) if op == "online" then Battle.join(c.player) else Battle.leave(c.player) end end end
local err, errN, worst = 0, 0, 0; local wrong = 0
local function robot(c, dt) -- the simple pilot of sim.lua
	local O, pl, G, R = c.O, c.pl, c.G, c.R; c.n = c.n + 1; local n = c.n; G.dt = dt; G.time = G.time + dt; O.update(dt); local p = pl.p; if O.phase ~= "play" then return end
	if p and not p.alive then c.dead = (c.dead or 0) + dt; if c.dead > 3 then c.dead = 0; c.deaths = c.deaths + 1; O.fly(c.jet) end end
	local Core, D, World, Weapons = R "Core", R "Data", R "World", R "Weapons"; R("Ground").update(dt)
	if p then local want = O.mode and O.mode.needs or nil; local a = read({ thrSet = 1, boost = true })
		if p.alive and p.dying <= 0 then if want and pl:weapon().kind ~= want then for i, w in ipairs(p.weapons) do if D.WEAPONS[w.id].kind == want and D.WEAPONS[w.id].lock > 0 then a.slot = i; break end end end
			local t = pl.target or Core.enemiesOf(0, want)[1]; local dir = t and (t.pos - p.pos).Unit or p.fwd; if t and t.kind == "ground" then local r = t.pos - p.pos; if r.Magnitude < 3500 then dir = V3(p.fwd.X, .3, p.fwd.Z).Unit else dir = V3(r.X, 0, r.Z).Unit; dir = V3(dir.X, (World.surfaceAt(p.pos.X, p.pos.Z) + 1300 - p.pos.Y) / 4000, dir.Z).Unit end end
			for k = 1, 4 do local q = p.pos + p.vel * (k * 1.6); if q.Y < World.surfaceAt(q.X, q.Z) + 250 then dir = V3(p.fwd.X, 1, p.fwd.Z).Unit end end; pl.aim = dir; a.firePress = pl.lock >= 1 and n % 12 == 0; a.gun = pl.lead and Core.angle(pl.lead, p.fwd) < .05 or false; a.flare = pl.rwr == 2 and pl.tti < 2.5; a.dodge = pl.tti < 1; a.ability = n % 400 == 0 and p.spec.ability.id ~= "vtol" end
		pl:update(dt, a); pl:warnings(dt, pl:weapon()) end
	Weapons.update(dt); if p then pl:cam(dt) end; O.after(dt)
	for id, q in pairs(O.air) do assert(q.pos.X == q.pos.X and math.abs(q.pos.X) < 1e6, "bad place"); if q ~= p and q.snapT then for _, s in ipairs(SG.aircraft) do if s.net == id and s.id ~= q.id then wrong = wrong + 1 elseif s.net == id then local e = (s.pos - q.pos).Magnitude; err = err + e; errN = errN + 1; worst = math.max(worst, e) end end end end
end
local cpu, ticks, join2 = 0, 0, 0; Battle.join(clients[1].player); clients[1].O.begin(clients[1].pl, function() end); local started, lastPhase, seats, most = nil, "", 0, 0
local dt = 1 / 30; local limit = tonumber(os.getenv("SECS")) or 480
while now < 45 + limit + 30 do
	now = now + dt; for i = #wire, 1, -1 do if wire[i][1] <= now then local f = table.remove(wire, i)[2]; f() end end
	local t0 = os.clock(); Battle.update(dt); if Battle.phase == "play" then cpu = cpu + os.clock() - t0; ticks = ticks + 1 end
	if Battle.phase ~= lastPhase then lastPhase = Battle.phase; if Battle.phase == "play" then started = now; bytes = 0; Battle.played = SG.mission.def.id end; print(("%6.1f s  phase %s"):format(now, Battle.phase)) end
	if started and now > started + 20 * join2 and join2 < N - 1 then join2 = join2 + 1; local c = clients[join2 + 1]; c.O.begin(c.pl, call(c)); print(("%6.1f s  player %d joins"):format(now, join2 + 1)) end
	if started and N > 2 and not clients[N].left and now > started + 150 then clients[N].left = true; clients[N].O.stop(call(clients[N])); print("the last player leaves again") end
	for _, c in ipairs(clients) do if c.O.on then robot(c, dt) end end
	if Battle.phase == "play" then local n = 0; for _, e in ipairs(Battle.roster) do if (e.ac and e.ac.alive) then n = n + 1 end end; seats = seats + n; most = math.max(most, #SG.aircraft); assert(#Battle.roster == 10, "seats " .. #Battle.roster) end
	if Battle.phase == "result" then break end
end
for _ = 1, 20 do now = now + dt; for i = #wire, 1, -1 do if wire[i][1] <= now then table.remove(wire, i)[2]() end end; Battle.update(dt) end
local secs = now - (started or now); local m = Battle.result or {}; print(("%s on %s, level %d: %s after %.0f s, city %s"):format(Battle.played or "?", wantMap, Battle.tier or 0, m.win and "won" or "lost", secs, tostring(m.city))); if m.points then print("points " .. m.points[1] .. " : " .. m.points[2]) end
for _, e in ipairs(m.board or {}) do print(("  %-10s side %d  kills %2d  deaths %2d  score %5d  %s%s"):format(e[1], e[2], e[3], e[4], e[5], e[7], e[6] > 0 and "  (player)" or "")) end
print(("server %.2f ms a tick in plain Lua, up to %d jets; %.1f KB/s to one player; jets are shown %.0f m from where they are (worst %.0f), %d mixed up; pilots in the air %.1f of 10"):format(cpu / math.max(ticks, 1) * 1000, most, bytes / secs / 1024, err / math.max(errN, 1), worst, wrong, seats / math.max(ticks, 1)))
for i, c in ipairs(clients) do local d = careers[c.player]; print(("player %d: %d credits, %d XP, %d kills, %d respawns"):format(i, d.credits, d.xp, d.kills, c.deaths)) end
