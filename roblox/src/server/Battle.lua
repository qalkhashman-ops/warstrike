--!native
-- Online battles. This server flies the bots, every missile, the ships and the launchers, runs the votes and keeps the score.
-- Each pilot's own device flies his jet and tells the server where it is; what hits him is decided here, what that does to his jet is decided there.
local WS = game:GetService("ReplicatedStorage"):WaitForChild("WS"); local Core, Data, World, Maps, Missions, Air, Weapons, AI, Ground, Net, Career = require(WS.Core), require(WS.Data), require(WS.World), require(WS.Maps), require(WS.Missions), require(WS.Aircraft), require(WS.Weapons), require(WS.AI), require(WS.Ground), require(WS.Net), require(WS.Career)
local G, V3, clamp, rand, pick = Core.G, Vector3.new, Core.clamp, Core.rand, Core.pick
local B = { SEATS = 10, MAP = 15, MODE = 15, RESULT = 12, phase = "idle", left = 0, people = {}, roster = {}, votes = {} }
local STEP, NAMES = 1 / 30, { "RAVEN", "COBRA", "JACKAL", "STORM", "LYNX", "TALON", "NOMAD", "BISON", "ORBIT", "VIPER", "ONYX", "FALCON", "DAGGER", "COMET", "WOLF", "EMBER" }
local AIRJETS, BOMBERS = { "f22", "f15ex", "su57", "f35", "j20" }, { "f35", "f15ex", "f22" }
local event, fast, careerOf, saveOf -- set by B.start
local out = {} -- what goes out with the next packet, in order: { for whom (nil: everybody), message }
local units, missiles, jets, nextM = {}, {}, {}, 0 -- by number
local map, mission, lastGoal = nil, nil, 0
local function all(...) out[#out + 1] = { false, { ... } } end
local function one(person, ...) out[#out + 1] = { person, { ... } } end
local function humans() local n = 0; for _ in pairs(B.people) do n = n + 1 end return n end
local turnOf = {}; local function free(t, name) local n = turnOf[name] or 0; for _ = 1, 250 do n = n % 250 + 1; if not t[n] then turnOf[name] = n; return n end end end -- numbers go round, so a late packet never hits the wrong one
-- ---------- what the simulation would draw or say, sent to the players instead ----------
local inBlast = false
local function plain(o) return { ground = o.ground, vel = o.vel, jet = o.jet, doom = o.doom, hit = o.hit, reach = o.reach, power = o.power } end
G.onBlast = function(pos, size, o) inBlast = true; all("blast", pos, size, plain(o), o.by) end
G.fx.explode = function(pos, size, o) if inBlast then inBlast = false; return end; all("x", pos, size, o and plain(o) or nil) end
G.fx.column = function(pos, size, life) all("col", pos, size, life) end
G.fx.dust = function(pos) all("dust", pos) end
local number = {}; for i, b in ipairs(World.buildings) do number[b] = i end
G.fx.wreck = function(b) all("wreck", number[b]) end
G.audio.siren = function() all("siren") end; G.audio.rival = function() all("rival") end
G.onDecoy = function(p, n) if p.net then all("flare", p.net, n) end end
G.onSay = function(text, cls, who) if who == nil then all("say", text, cls) elseif who.remote then one(who.remote, "say", text, cls) end end
G.onPay = function(entry, c, x, text)
	local person = entry.person; if not person then return end; local d = careerOf(person.player); d.credits = d.credits + c; d.xp = d.xp + x; person.dirty = true; one(person, "pay", c, x, text)
end
G.onKill = function(e, src)
	local who = src and src.entry; if who and who.person and src.team ~= e.team then local d = careerOf(who.person.player); d.kills = d.kills + 1; Career.add(d, src.id, { [e.kind == "air" and "air" or e.kind == "msl" and (e.type == "ballistic" and "ballistic" or "cruise") or "ground"] = 1 }, 1) end
	if e.kind == "air" and (e.entry or who) then all("kill", who and who.name or src and src.label or "", src and src.team or -1, e.entry and e.entry.name or e.label, e.team, who and who.person ~= nil, e.entry ~= nil and e.entry.person ~= nil) end
end
-- ---------- pilots ----------
--- The stand-in for a jet that somebody flies on his own device.
local function standIn(person, id, loadout, at)
	local en = person.entry; local p = Air.Aircraft.new(id, en.team, true, loadout); p.remote = person; p.entry = en; p.label = en.name; p:spawn(at.pos, at.dir, at.speed); p.net = free(jets, "a"); jets[p.net] = p; p.shield = 4; p.still = 0
	p.damage = function(self, n, src) if not self.alive or self.shield > 0 then return false end; self.hitBy = src or self.hitBy; self.hitAt = G.time; one(person, "hurt", n, Net.key(src), src and src.label); return true end
	p.struckBy = function(self, m) if not self.alive or self.shield > 0 then return end; self.hitBy = m.owner; self.hitAt = G.time; self.struck = self.struck + 1; one(person, "strike", m.w.id, m.prev, m.vel, Net.key(m.owner), m.owner.label) end
	p.hurtBy = function() end; p.destroy = function() end; p.loseWing = function() return false end; p.fall = function() end
	table.insert(G.aircraft, p); return p
end
local function removeJet(p, quiet) if p.net then jets[p.net] = nil; all("noair", p.net, quiet); p.net = nil end; p.alive = false; for i, a in ipairs(G.aircraft) do if a == p then table.remove(G.aircraft, i); break end end end
local function place(en)
	local i = en.seat; if mission.spawnPoint then return mission:spawnPoint(en.team, i) end; local at = mission.at; local side = V3(-at.dir.Z, 0, at.dir.X); local p = at.pos + side * ((i - 5.5) * 230) + at.dir * (i % 2 * -260) + V3(0, i % 3 * 130, 0); return { pos = V3(p.X, math.max(p.Y, World.surfaceAt(p.X, p.Z) + 450), p.Z), dir = at.dir, speed = at.speed }
end
local function announce(p) all("air", p.net, p.id, p.team, p.label, p.entry and p.entry.person and p.entry.person.player.UserId or nil, p.entry ~= nil, p.ace or nil) end
local function spawnBot(en)
	local ground = mission.def.needs == "ground"; local bomb = (ground and en.seat % 3 ~= 0) or (mission.def.id == "insanity" and en.seat % 3 == 0); en.jet = pick(bomb and BOMBERS or AIRJETS); if B.tier > 4 and math.random() < .3 then en.jet = pick(bomb and { "ngf", "f15ex" } or { "ngf", "j36", "f22" }) end
	local at = place(en); local home = mission.home and (mission.home + at.pos) * .5 or at.pos + at.dir * 6000
	local p = AI.spawn(en.jet, en.team, at.pos, at.dir, { skill = clamp(.24 + B.tier * .06 + rand(-.08, .08), .15, .75), home = V3(home.X, 0, home.Z), range = 7000, reach = 20000, bomber = bomb, basic = B.tier < 3, hunter = en.seat % 3 == 0 }); p.entry = en; p.label = en.name; p.shield = 3; en.ac = p; en.deadT = nil; return p
end
local function newEntry(seat, team) return { seat = seat, team = team, name = "", kills = 0, deaths = 0, score = 0, credits = 0, xp = 0, tally = {} } end
local function makeBot(en) local used = {}; for _, e in ipairs(B.roster) do used[e.name] = true end; local l = {}; for _, n in ipairs(NAMES) do if not used[n] then l[#l + 1] = n end end; en.name = pick(l); en.person = nil; en.kills, en.deaths, en.score, en.frags = 0, 0, 0, 0; en.tally = {}; en.deadT = .5 end
--- Gives a pilot the place of a bot. On the side with fewer people.
local function seat(person)
	local count, best = { [0] = 0, [1] = 0 }, nil; for _, e in ipairs(B.roster) do if e.person then count[e.team] = (count[e.team] or 0) + 1 end end
	for _, e in ipairs(B.roster) do if not e.person and (not best or (count[e.team] or 0) < (count[best.team] or 0)) then best = e end end
	if not best then best = newEntry(#B.roster + 1, 0); table.insert(B.roster, best) end -- more people than seats: he still gets to fly
	if best.ac and best.ac.alive then removeJet(best.ac, true) end; best.ac = nil; best.deadT = nil; best.person = person; best.name = string.upper(string.sub(person.player.DisplayName or person.player.Name, 1, 16)); best.kills, best.deaths, best.score, best.frags = 0, 0, 0, 0; best.credits, best.xp = 0, 0; best.tally = {}; best.since = G.time; person.entry = best; all("seat", best.seat, best.name, best.team, person.player.UserId)
end
local function teamsOf(id) return id == "teams" and function(i) return i % 2 end or id == "duel" and function(i) return i - 1 end or function() return 0 end end
-- ---------- phases ----------
local function board() local l = {}; for i, e in ipairs(B.roster) do l[i] = { e.name, e.team, e.kills, e.deaths, e.score, e.person and e.person.player.UserId or 0, e.jet or "" } end return l end
local function tally(list) local n = {}; for i = 1, #list do n[i] = 0 end; for person, v in pairs(B.votes) do if B.people[person.player] and n[v] then n[v] = n[v] + 1 end end return n end
local function phaseMessage() local m = { name = B.phase, left = B.left, map = map and map.id, people = humans() }; if B.phase == "map" then m.list = B.list; m.votes = tally(B.list) elseif B.phase == "mode" then m.list = B.list; m.votes = tally(B.list) elseif B.phase == "play" then m.mode = mission.def.id; m.tier = B.tier elseif B.phase == "result" then m.mode = mission.def.id; m.result = B.result end return m end
local function winner() local n = tally(B.list); local best, l = -1, {}; for i, k in ipairs(n) do if k > best then best = k; l = { i } elseif k == best then l[#l + 1] = i end end; return B.list[pick(l)] end
local function wipe() AI.clear(); G.aircraft = {}; Ground.clear(); Weapons.clear(); jets, missiles, units = {}, {}, {}; G.mission = nil; mission = nil; for _, e in ipairs(B.roster) do e.ac = nil end; for _, p in pairs(B.people) do p.ac = nil end end
local go = {}
--- One line for the start menu of everybody who is not in the battle yet.
function B.tell() local n = humans(); local s = n == 0 and "10 pilots, bots fill the empty seats" or B.phase == "play" and mission.def.name .. " on " .. map.name .. ", " .. n .. (n == 1 and " player" or " players") or "Voting now, " .. n .. (n == 1 and " player" or " players"); event:SetAttribute("Now", s) end
local function phase(name) go[name](); B.phase = name; B.votes = {}; all("phase", phaseMessage()); B.tell() end
function go.idle() wipe(); B.roster = {}; B.left = 0 end
function go.map() wipe(); B.left = B.MAP; B.list = {}; for i, m in ipairs(Maps.LIST) do B.list[i] = m.id end end
function go.mode() map = Maps.byId(winner()); B.left = B.MODE; B.list = {}; for i, d in ipairs(Missions.on(map, "online")) do B.list[i] = d.id end end
function go.play()
	local id = winner(); local sum, n = 0, 0; for _, p in pairs(B.people) do sum = sum + Career.maxTier(careerOf(p.player)); n = n + 1 end; B.tier = clamp(math.floor(sum / math.max(n, 1) + .5), 1, 6)
	G.time = G.time + 60; mission = Missions.start(id, B.tier, false, { map = map, online = true, humans = n }); local team = teamsOf(id); B.roster = {}; for i = 1, B.SEATS do B.roster[i] = newEntry(i, team(i)); makeBot(B.roster[i]) end
	all("start", map.id, id, B.tier); for _, p in pairs(B.people) do seat(p); p.sent = nil end; B.left = mission.limit or 420
end
function go.result()
	local win, side = mission.over == true, mission.winner; B.left = B.RESULT; table.sort(B.roster, function(a, b) return (mission.def.id == "duel" and (a.frags or 0) ~= (b.frags or 0)) and (a.frags or 0) > (b.frags or 0) or a.score > b.score end); B.result = { win = win, winner = side, board = board(), city = math.floor(mission.city), points = mission.points and { mission.points[0], mission.points[1] } or nil }
	for i, e in ipairs(B.roster) do local p = e.person; if p and G.time - (e.since or 0) > 25 then
		local won = win; if mission.def.id == "teams" then won = side == e.team elseif mission.def.id == "duel" then won = i == 1 end; local c, x = 0, 0; if won then c, x = math.floor(1100 * mission.k + .5), math.floor(420 * mission.k + .5) end
		local d = careerOf(p.player); d.credits = d.credits + c; d.xp = d.xp + x; d.sorties = d.sorties + 1; if won then d.best[mission.def.id] = math.max(d.best[mission.def.id] or 0, B.tier) end; one(p, "earned", won, e.credits + c, e.xp + x); saveOf(p.player); p.dirty = nil
	end end
end
-- ---------- what a pilot's device asks for ----------
local function find(key) if type(key) ~= "string" then return nil end; local k, n = string.match(key, "^(%a)(%d+)$"); n = tonumber(n); return k == "a" and jets[n] or k == "m" and missiles[n] or k == "g" and units[n] or nil end
local function loadoutOf(d, id, want) local o = {}; for i, s in ipairs(Data.AIRCRAFT[id].slots) do local w = type(want) == "table" and want[i]; local ok; for _, q in ipairs(s.opts) do if q == w and Career.hasWeapon(d, q) then ok = q end end; if not ok then for _, q in ipairs(s.opts) do if Career.hasWeapon(d, q) then ok = q end end end; o[i] = ok or s.opts[1] end return o end
local function gone(person, ac, ground) -- his jet is down
	if not ac.credited and ac.hitBy and G.time - (ac.hitAt or -99) < 12 and mission then ac.credited = true; mission:killed(ac, ac.hitBy) end
	person.entry.deaths = person.entry.deaths + 1; local o = { jet = true, ground = ground or nil, vel = not ground and ac.vel or nil, by = ac.net }; if mission then Weapons.blast(ac.pos, ground and 34 or 25, o) end; removeJet(ac); person.ac = nil
end
local function world(person) -- everything there is, for somebody who just came in
	local a, g, m, dead = {}, {}, {}, {}; for _, p in ipairs(G.aircraft) do if p.net then a[#a + 1] = { p.net, p.id, p.team, p.label, p.entry and p.entry.person and p.entry.person.player.UserId or nil, p.entry ~= nil, p.ace or nil } end end
	for _, u in ipairs(G.ground) do if u.net then g[#g + 1] = B.unitInfo(u) end end; for _, q in ipairs(G.missiles) do if q.net then m[#m + 1] = B.missileInfo(q) end end; for i, b in ipairs(World.buildings) do if b.dead then dead[#dead + 1] = i end end
	one(person, "world", map.id, mission.def.id, B.tier, a, g, m, dead)
end
local ask = {}
function ask.jet(person, id, loadout) -- "put me in this jet"
	local d = careerOf(person.player); if B.phase ~= "play" or not mission or mission.over ~= nil or not person.entry or type(id) ~= "string" or not Data.AIRCRAFT[id] or not Career.hasJet(d, id) then return end
	if person.ac then removeJet(person.ac, true) end; local at = place(person.entry); local l = loadoutOf(d, id, loadout); if not person.sent then person.sent = true; world(person); person.skip = #out end
	local p = standIn(person, id, l, at); person.ac = p; person.entry.ac = p; person.entry.jet = id; one(person, "go", p.net, id, l, at.pos, at.dir, at.speed, p.team); announce(p)
end
function ask.fire(person, i, key, t)
	local p = person.ac; if not p or not p.alive or type(i) ~= "number" or not p.weapons[i] then return end; local w = p.weapons[i]; local d = Data.WEAPONS[w.id]; if w.n < 1 then if (w.owe or 0) > 1 then return end; w.owe = (w.owe or 0) + 1; w.n = 1 else w.owe = 0 end; w.gap = 0
	local e = find(key); if e and (not e.alive or (e.team == p.team)) then e = nil end; if not e and d.lock > 0 and not d.dumb and d.type ~= "bomb" then w.n = w.n - 1; return end; Weapons.fire(p, i, e)
end
function ask.flare(person) local p = person.ac; if not p or not p.alive then return end; p.cmT = 0; local r = Weapons.flare(p); if type(r) == "table" then one(person, "judge", { odds = r.odds, time = r.time, side = r.side, heat = r.heat, pull = r.pull, tti = r.tti, stale = r.stale, hit = r.hit, chaff = r.chaff }) end end
function ask.curtain(person, n) local p = person.ac; if p and p.alive and (person.curtainT or 0) < G.time then person.curtainT = G.time + 1; Weapons.curtain(p, n == 12 and 12 or 20) end end
function ask.dodge(person) local p = person.ac; if p and p.alive then p.dodgeCd = p.dodgeCd > 1.5 and p.dodgeCd or 0; p:dodge(); p.special = nil end end
function ask.ability(person) local p = person.ac; if p and p.alive then if p.abilityCd < 2 then p.abilityCd = 0 end; p:useAbility(); p.special = nil end end
function ask.hits(person, list)
	local p = person.ac; if not p or not p.alive or type(list) ~= "table" then return end
	for i, h in ipairs(list) do if i > 24 then break end; local e = type(h) == "table" and find(h[1]); local n = type(h) == "table" and h[2]; if e and e.alive and e.team ~= p.team and type(n) == "number" and n == n and n > 0 and (e.pos - p.pos).Magnitude < 9000 then person.dealt = (person.dealt or 0) + n; if person.dealt < 2600 then e:damage(math.min(n, 700), p) end end end
end
function ask.lost(person) local p = person.ac; if p and not p.credited and mission then p.credited = true; if p.hitBy and G.time - (p.hitAt or -99) < 15 then mission:killed(p, p.hitBy) else G.onKill(p, nil) end end end
function ask.down(person, ground) local p = person.ac; if p then gone(person, p, ground == true) end end
function ask.vote(person, i) if (B.phase == "map" or B.phase == "mode") and type(i) == "number" and B.list[i] and B.votes[person] ~= i then B.votes[person] = i; all("votes", tally(B.list)) end end
function B.message(player, op, ...) local person = B.people[player]; if person and type(op) == "string" and ask[op] then ask[op](person, ...) end end
function B.report(player, s) -- where his jet is, twenty times a second
	local person = B.people[player]; local p = person and person.ac; if not p or not p.alive then return end; local ok, q = pcall(Net.readPilot, type(s) == "buffer" and buffer.tostring(s) or s); if not ok or not q then return end
	local x = q.pos; if math.abs(x.X) > World.SIZE or math.abs(x.Z) > World.SIZE or x.Y > 60000 or x.Y < -200 then return end
	p.pos, p.vel, p.rot = q.pos, q.vel, q.rot; p:axes(); local was = p.quietT; local f = Net.apply(p, q); if was > .5 then p.quietT = was end; p.speed = math.max(q.vel.Magnitude, .01); p.still = 0; p.lockOn = q.lock; p.tgt = find(q.key); p.rwy = nil; p.dying = f.falling and 9 or 0
end
--- Somebody presses PLAY ONLINE, or leaves again.
function B.join(player) if B.people[player] then return end; local person = { player = player }; B.people[player] = person; if B.phase == "idle" then phase("map") elseif B.phase == "play" then seat(person) end; one(person, "phase", phaseMessage()); all("people", humans()); B.tell() end
function B.leave(player)
	local person = B.people[player]; if not person then return end; B.people[player] = nil; B.votes[person] = nil; if person.dirty then saveOf(player) end; if person.ac then removeJet(person.ac, true) end
	local e = person.entry; if e then if e.seat > B.SEATS then for i, q in ipairs(B.roster) do if q == e then table.remove(B.roster, i) end end else makeBot(e); e.ac = nil; all("seat", e.seat, e.name, e.team, 0) end end; if humans() == 0 then phase("idle") end; all("people", humans())
end
-- ---------- telling everybody what is new ----------
function B.unitInfo(u) local i; if u.type == "building" then for k, t in ipairs(World.targets) do if t == u.t then i = k end end end; return { u.net, u.type, u.team, u.pos.X, u.pos.Z, u.face or 0, u.hp, u.maxHp, i, u.ship and { u.hull, u.at.Position.X, u.at.Position.Z, select(2, Net.angles(u.at)), u.label } or nil, u.alive } end
function B.missileInfo(m) if m.strategic then return { m.net, m.type, Net.key(m.owner) or m.owner.label, m.team, m.pos, m.hp, m.maxHp, m.radius, m.aim.pos, m.aim.site and m.aim.site.id, m.label, m.c, m.dur, m.t, m.rv, m.burnt, m.speed } end; return { m.net, m.w.id, Net.key(m.owner) or m.owner.label, m.team, m.pos, m.vel, Net.key(m.target) } end
local seenM, seenU = {}, {}
local function compare()
	for _, p in ipairs(G.aircraft) do if not p.net then p.net = free(jets, "a"); if p.net then jets[p.net] = p; announce(p) end end end
	for n, p in pairs(jets) do if not p.alive and not p.remote then jets[n] = nil; all("noair", n); p.net = nil end end
	local now = {}; for _, m in ipairs(G.missiles) do if m.alive then if not m.net then nextM = nextM % 60000 + 1; m.net = nextM; missiles[m.net] = m; all("msl", B.missileInfo(m)) end; now[m.net] = true; if m.burnt and not m.toldBurnt then m.toldBurnt = true; all("burnt", m.net) end end end; for n in pairs(missiles) do if not now[n] then missiles[n] = nil; all("nomsl", n) end end
	local here = {}; for _, u in ipairs(G.ground) do if not u.net then u.net = free(units, "g"); if u.net then units[u.net] = u; u.toldHp = u.hp; all("gnd", B.unitInfo(u)) end elseif u.hp ~= u.toldHp then u.toldHp = u.hp; all("ghp", u.net, u.hp, u.alive) end; if u.net then here[u.net] = true; if u.type == "tel" and u.toldX ~= u.pos.X then if u.toldX then all("move", u.net, u.pos.X, u.pos.Z) end; u.toldX = u.pos.X end end end; for n in pairs(units) do if not here[n] then units[n] = nil; all("nognd", n) end end
end
local function snapshot(t, slow)
	local a, m, g = {}, {}, {}; for _, p in ipairs(G.aircraft) do if p.net and p.alive then local q = p.pilot; local tg, lk; if q then tg = q.tgt; lk = q.lock else tg = p.tgt; lk = p.lockOn or 0 end; a[#a + 1] = Net.packAir(p, tg and tg.kind == "air" and tg.net or 0, lk) end end
	for _, q in ipairs(G.missiles) do if q.net and q.alive and q.type ~= "ballistic" then m[#m + 1] = Net.packMissile(q, (q.burning and 1 or 0) + (q.decoy and 2 or 0) + ((not q.target and not q.strategic) and 4 or 0)) end end
	if slow then for _, u in ipairs(G.ground) do if u.net and u.alive and (u.scanR and u.scanR > 0 or u.type == "tel" or u.ship) and u.type ~= "radar" then g[#g + 1] = Net.packUnit(u, u.target and u.target.net or 0) end end end
	for kind, l in pairs({ a = a, m = m, g = g }) do for _, s in ipairs(Net.packets(kind, t, l)) do local b = buffer.fromstring(s); for pl, person in pairs(B.people) do if person.sent then fast:FireClient(pl, b) end end end end
end
-- ---------- the clockwork ----------
local function sim(dt)
	G.dt = dt; G.time = G.time + dt
	for _, person in pairs(B.people) do local p = person.ac; person.dealt = math.max(0, (person.dealt or 0) - 900 * dt); if p and p.alive then p.still = p.still + dt; if p.still < .6 then p.pos = p.pos + p.vel * dt end; p.age = p.age + dt; for _, k in ipairs({ "shield", "cmT", "abilityCd", "dodgeCd", "slip", "quietT", "jamT", "bayT", "scanT" }) do if p[k] > 0 then p[k] = math.max(0, p[k] - dt) end end; p.sat = math.max(0, p.sat - dt * .42); Weapons.reload(p, dt * 1.15); if p.still > 20 then gone(person, p, false); one(person, "late") end end end
	Ground.update(dt); AI.update(dt); Weapons.update(dt); Weapons.beams = {}; if mission.over == nil then mission:update(dt) end
	for _, e in ipairs(B.roster) do if not e.person then if e.ac and not e.ac.alive then e.ac = nil; e.deaths = e.deaths + 1; e.deadT = 5 end; if not e.ac then e.deadT = (e.deadT or 1) - dt; if e.deadT <= 0 and mission.over == nil then spawnBot(e) end end end end
end
local acc, shot, slowT, ticks = 0, 0, 0, 0
function B.update(dt)
	if B.phase == "idle" then return B.flush() end; B.left = B.left - dt
	if B.phase == "map" or B.phase == "mode" then if B.left <= 0 then phase(B.phase == "map" and "mode" or "play") end
	elseif B.phase == "result" then if B.left <= 0 then phase("map") end
	elseif B.phase == "play" then
		acc = math.min(acc + dt, .15); local n = 0; while acc >= STEP and n < 4 do acc = acc - STEP; n = n + 1; sim(STEP) end; compare(); shot = shot + dt; slowT = slowT + dt; if shot >= Net.RATE then shot = 0; local slow = slowT > .33; if slow then slowT = 0 end; snapshot(G.time, slow) end
		if G.time - lastGoal > .5 or G.time < lastGoal then lastGoal = G.time; local a, b = mission:goals(); all("goal", a, b, math.floor(mission.city), mission.points and { mission.points[0], mission.points[1] } or nil) end
		if mission.over ~= nil then mission.overT = mission.overT - dt; if mission.overT <= 0 then phase("result") end end
	end; B.flush()
end
local ALWAYS = { phase = true, votes = true, people = true, start = true, seat = true }
function B.flush()
	local o = out; out = {}; if #o == 0 then return end
	for pl, person in pairs(B.people) do local send = {}; local skip = person.skip or 0; person.skip = nil
		for i, q in ipairs(o) do local who, e = q[1], q[2]; if who == person or (not who and ((person.sent and i > skip) or ALWAYS[e[1]])) then send[#send + 1] = e end end; if #send > 0 then event:FireClient(pl, send) end
	end
end
B.board = board
function B.start(o) event, fast, careerOf, saveOf = o.event, o.fast, o.career, o.save; event.OnServerEvent:Connect(B.message); fast.OnServerEvent:Connect(B.report); return B end
return B
