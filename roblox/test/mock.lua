-- Just enough of Roblox's Vector3, CFrame and module system to run the game logic in plain Lua.
math.atan2 = math.atan2 or function(y, x) return math.atan(y, x) end; table.unpack = table.unpack or unpack
local V = {}; local function new(x, y, z) return setmetatable({ X = x or 0, Y = y or 0, Z = z or 0 }, V) end
local VM = { Dot = function(a, b) return a.X * b.X + a.Y * b.Y + a.Z * b.Z end, Cross = function(a, b) return new(a.Y * b.Z - a.Z * b.Y, a.Z * b.X - a.X * b.Z, a.X * b.Y - a.Y * b.X) end, Lerp = function(a, b, t) return a + (b - a) * t end }
V.__index = function(v, k) if k == "Magnitude" then return math.sqrt(v.X ^ 2 + v.Y ^ 2 + v.Z ^ 2) elseif k == "Unit" then return v / v.Magnitude end; local m = VM[k]; if not m then error("Vector3 has no " .. tostring(k), 2) end return m end
V.__newindex = function() error("Vector3 cannot be changed", 2) end
V.__add = function(a, b) return new(a.X + b.X, a.Y + b.Y, a.Z + b.Z) end; V.__sub = function(a, b) return new(a.X - b.X, a.Y - b.Y, a.Z - b.Z) end; V.__unm = function(a) return new(-a.X, -a.Y, -a.Z) end; V.__eq = function(a, b) return a.X == b.X and a.Y == b.Y and a.Z == b.Z end
V.__mul = function(a, b) if type(a) == "number" then return new(a * b.X, a * b.Y, a * b.Z) elseif type(b) == "number" then return new(a.X * b, a.Y * b, a.Z * b) end return new(a.X * b.X, a.Y * b.Y, a.Z * b.Z) end; V.__div = function(a, b) return new(a.X / b, a.Y / b, a.Z / b) end
Vector3 = { new = new }; Vector3.zero = new()
local C = {}; local function cf(p, r, u, b) return setmetatable({ p = p, r = r, u = u, b = b }, C) end -- columns: right, up, back
local function rv(c, v) return c.r * v.X + c.u * v.Y + c.b * v.Z end; local function iv(c, v) return new(c.r:Dot(v), c.u:Dot(v), c.b:Dot(v)) end
local CM = { VectorToWorldSpace = rv, VectorToObjectSpace = iv, PointToWorldSpace = function(c, v) return rv(c, v) + c.p end, PointToObjectSpace = function(c, v) return iv(c, v - c.p) end, Inverse = function(c) local r, u, b = new(c.r.X, c.u.X, c.b.X), new(c.r.Y, c.u.Y, c.b.Y), new(c.r.Z, c.u.Z, c.b.Z); return cf(-iv(c, c.p), r, u, b) end }
function CM.Orthonormalize(c) local b = c.b.Unit; local r = c.u:Cross(b).Unit; return cf(c.p, r, b:Cross(r), b) end
function CM.Lerp(a, b, t) return CM.Orthonormalize(cf(a.p + (b.p - a.p) * t, a.r + (b.r - a.r) * t, a.u + (b.u - a.u) * t, a.b + (b.b - a.b) * t)) end
C.__index = function(c, k) if k == "LookVector" then return -c.b elseif k == "UpVector" then return c.u elseif k == "RightVector" then return c.r elseif k == "Position" then return c.p elseif k == "Rotation" then return cf(new(), c.r, c.u, c.b) end; local m = CM[k]; if not m then error("CFrame has no " .. tostring(k), 2) end return m end
C.__mul = function(a, b) if getmetatable(b) == V then return rv(a, b) + a.p end return cf(rv(a, b.p) + a.p, rv(a, b.r), rv(a, b.u), rv(a, b.b)) end; C.__add = function(a, v) return cf(a.p + v, a.r, a.u, a.b) end; C.__sub = function(a, v) return cf(a.p - v, a.r, a.u, a.b) end
local function axis(a, t) a = a.Unit; local c, s = math.cos(t), math.sin(t); local function rot(v) return v * c + a:Cross(v) * s + a * (a:Dot(v) * (1 - c)) end return cf(new(), rot(new(1, 0, 0)), rot(new(0, 1, 0)), rot(new(0, 0, 1))) end
CFrame = { new = function(x, y, z) if x == nil then x = new() elseif type(x) == "number" then x = new(x, y, z) end return cf(x, new(1, 0, 0), new(0, 1, 0), new(0, 0, 1)) end, fromAxisAngle = axis, fromMatrix = function(p, r, u, b) return cf(p, r, u, b or r:Cross(u)) end }
function CFrame.lookAt(p, t, up) local b = (p - t).Unit; local r = (up or new(0, 1, 0)):Cross(b); if r.Magnitude < 1e-6 then r = new(1, 0, 0) end; r = r.Unit; return cf(p, r, b:Cross(r), b) end
local X, Y, Z = new(1, 0, 0), new(0, 1, 0), new(0, 0, 1)
function CFrame.fromEulerAnglesYXZ(x, y, z) return axis(Y, y) * axis(X, x) * axis(Z, z) end; function CFrame.Angles(x, y, z) return axis(X, x) * axis(Y, y) * axis(Z, z) end; CFrame.fromEulerAnglesXYZ = CFrame.Angles
-- modules
local cache, real = {}, require; HERE = HERE or "roblox"
local function node(name) return setmetatable({}, { __index = function(_, k) if k == "Parent" then return setmetatable({}, { __index = function(_, c) return "ws:" .. c end }) end end }) end
function load_module(name) if cache[name] ~= nil then return cache[name] end; local f = io.open(HERE .. "/out/gen/" .. name .. ".lua") and HERE .. "/out/gen/" .. name .. ".lua" or HERE .. "/src/shared/" .. name .. ".lua"; local h = assert(io.open(f), "no module " .. name); local s = h:read("a"); h:close(); local fn = assert(load(s, "@" .. name, "t", setmetatable({ script = node(name), require = require }, { __index = _G, __newindex = function(_, k) error("global " .. k .. " set in " .. name, 2) end }))); cache[name] = fn(); return cache[name] end
function require(n) if type(n) == "string" and n:sub(1, 3) == "ws:" then return load_module(n:sub(4)) end return real(n) end
--- A separate Lua world, like the server's and each player's in Roblox: its modules share nothing with the others.
function new_vm() local mine = {}; return function(name) if type(name) == "string" then name = name:gsub("^ws:", "") end; local keep = cache; cache = mine; local ok, m = pcall(load_module, name); cache = keep; if not ok then error(m, 2) end; return m end end
