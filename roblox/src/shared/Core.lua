-- Shared game state and small maths helpers. Port of js/core/state.js.
-- The whole simulation runs in metres, like the original. Only the drawing code turns metres into studs.
local G = {
	time = 0, dt = 0, mode = "menu", player = nil, pl = nil, aircraft = {}, ground = {}, missiles = {}, feed = {},
	shake = 0, hurt = 0, hitMark = 0, score = 0, kills = 0, mission = nil, camPos = Vector3.new(), night = 0, settings = {},
}
local nop = function() end
-- The drawing and sound code replaces these. Without it (on a server, or in the tests) the game runs silently.
G.fx = setmetatable({}, { __index = function() return nop end })
G.audio = setmetatable({}, { __index = function() return nop end })
local M = { G = G }
function M.clamp(v, a, b) if v < a then return a elseif v > b then return b end return v end
function M.lerp(a, b, t) return a + (b - a) * t end
function M.smooth(a, b, x) local t = (x - a) / (b - a); if t < 0 then t = 0 elseif t > 1 then t = 1 end return t * t * (3 - 2 * t) end
function M.rand(a, b) if a == nil then return math.random() elseif b == nil then return math.random() * a end return a + math.random() * (b - a) end
function M.damp(k, dt) return 1 - math.exp(-k * dt) end
function M.sign(v) return v > 0 and 1 or v < 0 and -1 or 0 end
function M.pick(t) return t[math.random(1, #t)] end
function M.unit(v) local m = v.Magnitude; if m < 1e-9 then return Vector3.new(0, 0, -1) end return v / m end
function M.angle(a, b) local m = a.Magnitude * b.Magnitude; if m < 1e-9 then return 0 end return math.acos(M.clamp(a:Dot(b) / m, -1, 1)) end
function M.toward(a, b, t) return M.unit(a + (b - a) * t) end
function M.randDir() return M.unit(Vector3.new(math.random() - .5, math.random() - .5, math.random() - .5)) end
--- who: the jet this message is for. Online, the server passes it on to that pilot; without who, everybody hears it.
function M.say(text, cls, who) if G.onSay then return G.onSay(text, cls, who) end; table.insert(G.feed, { text = text, cls = cls or "", t = G.time }); if #G.feed > 5 then table.remove(G.feed, 1) end end
--- Every living thing that `team` can shoot at. kind: "air", "ground" or nil for both.
function M.enemiesOf(team, kind)
	local out = {}
	if kind ~= "ground" then
		for _, a in ipairs(G.aircraft) do if a.alive and a.team ~= team then out[#out + 1] = a end end
		for _, m in ipairs(G.missiles) do if m.alive and m.strategic and m.team ~= team then out[#out + 1] = m end end
	end
	if kind ~= "air" then for _, g in ipairs(G.ground) do if g.alive and g.team ~= team then out[#out + 1] = g end end end
	return out
end
return M
