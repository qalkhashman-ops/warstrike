-- Who can see whom. Port of js/entities/sensors.js: nobody can lock, shoot at or display a jet their side has not detected.
local Core = require(script.Parent.Core)
local World = require(script.Parent.World)
local G, clamp = Core.G, Core.clamp
local S, RADAR, MEMORY = {}, 42000, 3.5
--- Radar range factor of `t` seen from `from`: stealth works best nose-on, open weapon bays spoil it.
function S.signature(t, from)
	if not t.spec then return t.strategic and .6 or .35 end
	local s = t.spec; local cs, stealthy, quiet = math.abs(Core.unit(from - t.pos):Dot(t.fwd)), s.rcs < .5, t.quietT > 0
	return s.rcs * (1 + (stealthy and 1 or .2) * (1 - cs)) * (t.bayT > 0 and stealthy and not quiet and 2.6 or 1) * (quiet and (s.ability.id == "ghost" and .16 or .38) or 1) * (1 + t.hover * 1.5) * (1 + 11 * t.hyp) * (t.wing ~= 0 and 2 or 1)
end
function S.canSee(o, t)
	local v = t.pos - o.pos; local d, s = v.Magnitude, o.spec; if d > 60000 then return false end
	local ang = Core.angle(v, o.fwd)
	local radar = ang < (s.round and 3.2 or (s.das or o.scanT > 0) and 1.9 or 1.05) and d < RADAR * s.radar * (o.scanT > 0 and 1.35 or 1) * S.signature(t, o.pos)
	local heat = (.45 + t.heat * .8) * (t.spec.dark and .5 - .25 * G.night or 1) * (t.quietT > 0 and .3 or 1) * (1 + t.hyp * 3.5)
	local eyes = d < ((s.das or s.irst) and 9500 or 4200) * heat and (s.das or ang < 2)
	return (radar or eyes) and World.lineOfSight(o.pos, t.pos, 5)
end
function S.knows(team, t) return not t.spec or t.team == team or (not t.rwy and G.time - (t.known[team] or -99) < MEMORY) end
local function mark(t, team) if t.known then t.known[team] = G.time; if t.isPlayer and team ~= t.team then t.seenT = G.time end end end
local nextLook = 0
function S.sense()
	if G.time < nextLook and nextLook - G.time < 1 then return end
	nextLook = G.time + .3
	for _, o in ipairs(G.aircraft) do if o.alive and o.dying <= 0 then for _, t in ipairs(G.aircraft) do if t.alive and t.team ~= o.team and S.canSee(o, t) then mark(t, o.team) end end end end
	for _, u in ipairs(G.ground) do if u.alive and (u.scanR or 0) > 0 then for _, t in ipairs(G.aircraft) do if t.alive and t.team ~= u.team and (u.pos - t.pos).Magnitude < u.scanR * S.signature(t, u.pos) and World.lineOfSight(u.pos, t.pos) then mark(t, u.team) end end end end
end
--- Launching a missile gives away roughly where you are.
function S.reveal(p, to) if to and to.team ~= nil and p.quietT <= 0 then mark(p, to.team) end end
return S
