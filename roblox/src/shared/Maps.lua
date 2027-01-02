-- The battle areas. Each is a part of the big map with its own season, sky, friendly side and enemy side.
-- home: where the friendly side starts (x, z). e: the way to the enemy. far: how far away the enemy comes from.
-- cities: what enemy missiles aim at. plant, fleet, pads: what there is to attack. fly: the five-second look at the map (camera from, to, and what it looks at; x, height, z).
local World = require(script.Parent.World)
local M = {}
local GROUP = { id = "group", name = "THE CARRIER GROUP", type = "fleet", team = 0, x = -27000, z = 7000, r = 900, h = 12, ang = 0 } -- the friendly ships on the open sea
M.LIST = {
	{ id = "alder", name = "PORT ALDER", short = "CITY AND COAST", season = "land", sky = "dawn", home = { -9000, 5000 }, e = { 1, 0 }, far = 20000, cities = { "marsa", "marsa", "saqr" }, plant = "forge", fleet = { -31000, 1500, -2.9 }, runway = true,
		text = "A harbour city between the sea and the mountains. Towers to hide behind, open water to the west.", fly = { { -7700, 520, 2300 }, { -9300, 380, 3300 }, { -10900, 230, 4300 } } },
	{ id = "north", name = "NORTHMERE", short = "ARCTIC NIGHT", season = "snow", sky = "night", home = { -10800, -15000 }, e = { .97, .24 }, far = 19000, cities = { "salim" }, plant = "depot", fleet = { -30500, -15500, -2.6 },
		text = "A frozen city under the northern lights. Dark sky, bright burners, ice on the water.", fly = { { -10200, 560, -13300 }, { -11300, 420, -14200 }, { -12700, 240, -15600 } } },
	{ id = "iron", name = "IRON MOUNTAINS", short = "HIGH PEAKS", season = "snow", sky = "day", home = { 20300, 12600 }, e = { -.93, -.37 }, far = 19000, cities = { "karn" }, plant = "forge",
		text = "Peaks over two kilometres high around Karn Airfield. Fly through the valleys and no missile will find you.", fly = { { -345, 710, 180 }, { 818, 853, 1126 }, { 4443, 1500, 2452 } } },
	{ id = "sea", name = "OPEN SEA", short = "CARRIER WAR", season = "land", sky = "sunset", home = { -27000, 7000 }, e = { -.58, -.81 }, far = 15500, group = GROUP, cities = { "group" }, fleet = { -36500, -7200, .6 }, pads = { { x = -40500, z = -9500 }, { x = -38000, z = -15500 }, { x = -31500, z = -17500 } },
		text = "Nothing but water. Your carrier group on one side, theirs on the other. Nowhere to hide except low.", fly = { { -26400, 150, 7900 }, { -26900, 95, 7300 }, { -28200, 60, 5600 } } },
}
for i, m in ipairs(M.LIST) do
	m.i = i; local l = math.sqrt(m.e[1] ^ 2 + m.e[2] ^ 2); m.e = { m.e[1] / l, m.e[2] / l }
	if not m.pads then m.pads = {}; for _, p in ipairs(World.pads) do local d = math.sqrt((p.x - m.home[1]) ^ 2 + (p.z - m.home[2]) ^ 2); if d > 12500 and d < 36000 then m.pads[#m.pads + 1] = p end end end
end
function M.byId(id) for _, m in ipairs(M.LIST) do if m.id == id then return m end end return M.LIST[1] end
--- A place on the map: metres towards the enemy, metres to the right of that.
function M.at(m, along, across) return m.home[1] + m.e[1] * along - m.e[2] * across, m.home[2] + m.e[2] * along + m.e[1] * across end
function M.dir(m, back) local k = back and -1 or 1; return Vector3.new(m.e[1] * k, 0, m.e[2] * k) end
function M.site(m, id) if m.group and m.group.id == id then return m.group end; return World.siteById(id) end
--- Does this place belong to the friendly side here?
function M.ours(m, s) for _, id in ipairs(m.cities) do if id == s.id then return true end end return false end
return M
