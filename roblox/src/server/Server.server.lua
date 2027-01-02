-- Loads the uploaded models once for everybody, and keeps each player's rank, credits, jets and weapons.
local InsertService, DataStoreService, Players, RS = game:GetService("InsertService"), game:GetService("DataStoreService"), game:GetService("Players"), game:GetService("ReplicatedStorage")
local WS = RS:WaitForChild("WS"); local Meta, Data, Career = require(WS.Meta), require(WS.Data), require(WS.Career)
local folder = RS:WaitForChild("Imported"); local remote = Instance.new("RemoteFunction"); remote.Name = "CareerCall"; remote.Parent = RS
-- ---------- models ----------
local want, done, loaded = 0, 0, 0; for name in pairs(Meta.assets) do if string.sub(name, 1, 4) ~= "snd_" and string.sub(name, 1, 4) ~= "img_" then want = want + 1 end end; folder:SetAttribute("Want", want); folder:SetAttribute("Done", 0)
for name, id in pairs(Meta.assets) do if string.sub(name, 1, 4) ~= "snd_" and string.sub(name, 1, 4) ~= "img_" then task.spawn(function()
	for try = 1, 4 do
		local ok, model = pcall(function() return InsertService:LoadAsset(id) end)
		if ok and model then for _, d in ipairs(model:GetDescendants()) do if d:IsA("LuaSourceContainer") then d:Destroy() elseif d:IsA("BasePart") then d.Anchored = true; d.CanCollide = false; d.CanQuery = false; d.CanTouch = false end end; model.Name = name; model.Parent = folder; loaded = loaded + 1; folder:SetAttribute("Loaded", loaded); break end
		warn("WARSTRIKE: could not load " .. name .. " (" .. tostring(id) .. "): " .. tostring(model)); folder:SetAttribute("Trouble", name .. ": " .. string.sub(tostring(model), 1, 140)); task.wait(try * 2)
	end
	done = done + 1; folder:SetAttribute("Done", done)
end) end end
-- ---------- careers ----------
local store; do local ok, s = pcall(function() return DataStoreService:GetDataStore("WarstrikeCareer1") end); if ok then store = s end end
local careers, safe = {}, {} -- safe: this career was really read, so it may be written back
local function load(player)
	if careers[player] then return careers[player] end; local d, ok = nil, false
	if store then for try = 1, 3 do ok, d = pcall(function() return store:GetAsync("p" .. player.UserId) end); if ok then break end; task.wait(try) end end
	if careers[player] then return careers[player] end; local c = Career.fresh(); if ok and type(d) == "table" and d.v == 1 then for k in pairs(c) do if d[k] ~= nil then c[k] = d[k] end end end; c.jets[Career.STARTER] = true; careers[player] = c; safe[player] = ok; return c
end
local function save(player) local d = careers[player]; if not d or not safe[player] then return false end; local ok, e = pcall(function() store:SetAsync("p" .. player.UserId, d) end); if not ok then warn("WARSTRIKE: save failed: " .. tostring(e)) end; return ok end
-- ---------- jets for Robux ----------
local Market = game:GetService("MarketplaceService"); local asked = {}
--- Asks Roblox which passes this player owns. The maker of the game has them all.
local function passes(player, only)
	local d = careers[player]; if not d then return end; d.passes = d.passes or {}; local maker = game.CreatorType == Enum.CreatorType.User and player.UserId == game.CreatorId
	local open = 0; for id, pass in pairs(Data.PASS or {}) do if not d.passes[id] and (not only or only == id) then open = open + 1; task.spawn(function()
		local first = true; for try = 1, 6 do
			local ok, own = maker, maker; if not ok then ok, own = pcall(function() return Market:UserOwnsGamePassAsync(player.UserId, pass) end) end
			if ok and own and careers[player] == d then d.passes[id] = true; for _, w in ipairs(Data.AIRCRAFT[id].brings or {}) do d.weapons[w] = true end end
			if first then first = false; open = open - 1 end; if ok or careers[player] ~= d then return end; task.wait(try * 2) -- Roblox did not answer: ask again later, the player need not wait for it
		end
	end) end end
	local t = os.clock(); while open > 0 and os.clock() - t < 5 do task.wait(.05) end
end
Market.PromptGamePassPurchaseFinished:Connect(function(player, pass, bought) if bought then for id, p in pairs(Data.PASS or {}) do if p == pass then load(player); passes(player, id) end end end end)
local function number(v, top) return type(v) == "number" and v == v and math.clamp(math.floor(v), 0, top) or 0 end
-- ---------- online battles ----------
local event = Instance.new("RemoteEvent"); event.Name = "Battle"; event.Parent = RS; local fast = Instance.new("UnreliableRemoteEvent"); fast.Name = "BattleFast"; fast.Parent = RS
local Battle = require(script.Parent:WaitForChild("Battle")); Battle.start({ event = event, fast = fast, career = load, save = function(p) task.spawn(save, p) end }); game:GetService("RunService").Heartbeat:Connect(function(dt) Battle.update(dt) end)
remote.OnServerInvoke = function(player, op, a)
	local d = load(player); if not d.passes then passes(player) end
	if op == "pass" and Data.PASS and Data.PASS[a] and os.clock() > (asked[player] or 0) then asked[player] = os.clock() + .8; passes(player, a)
	elseif op == "jet" and type(a) == "string" then if Career.buyJet(d, a) then task.spawn(save, player) end
	elseif op == "weapon" and type(a) == "string" then if Career.buyWeapon(d, a) then task.spawn(save, player) end
	elseif op == "online" then Battle.join(player) elseif op == "offline" then Battle.leave(player)
	elseif op == "taught" then d.taught = true; task.spawn(save, player) end
	return d, safe[player]
end
Players.PlayerAdded:Connect(load); for _, p in ipairs(Players:GetPlayers()) do task.spawn(load, p) end
Players.PlayerRemoving:Connect(function(p) Battle.leave(p); save(p); careers[p] = nil; safe[p] = nil; asked[p] = nil end)
game:BindToClose(function() local left = 0; for p in pairs(careers) do left = left + 1; task.spawn(function() save(p); left = left - 1 end) end; local t = os.clock(); while left > 0 and os.clock() - t < 20 do task.wait(.1) end end)
