-- The look of every screen: colours, letters, buttons, cards. Everything that is drawn flat uses this.
local K = { spots = {} }; local rgb = Color3.fromRGB; local TweenService = game:GetService("TweenService"); local WS = game:GetService("ReplicatedStorage"):WaitForChild("WS"); local G = require(WS.Core).G
K.NIGHT, K.PANEL, K.RAISED, K.LINE = rgb(8, 12, 22), rgb(15, 22, 38), rgb(28, 39, 64), rgb(126, 154, 204); K.TEXT, K.DIM = rgb(240, 245, 252), rgb(158, 173, 200); K.FIRE, K.GOLD, K.BLUE, K.RED, K.GREEN = rgb(255, 118, 44), rgb(255, 194, 104), rgb(96, 182, 255), rgb(255, 92, 76), rgb(104, 224, 148)
K.TITLE, K.HEAD, K.BODY, K.MID, K.BOLD = Enum.Font.Michroma, Enum.Font.Oswald, Enum.Font.BuilderSans, Enum.Font.BuilderSansMedium, Enum.Font.BuilderSansBold
function K.new(class, props, parent) local o = Instance.new(class); for k, v in pairs(props) do o[k] = v end; if parent then o.Parent = parent end; return o end
local new = K.new
function K.round(o, r) new("UICorner", { CornerRadius = UDim.new(0, r or 5) }, o); return o end
function K.edge(o, color, see, thick) return new("UIStroke", { Color = color or K.LINE, Transparency = see or .72, Thickness = thick or 1, ApplyStrokeMode = Enum.ApplyStrokeMode.Border }, o) end
--- A screen that keeps its proportions: 430 units high on a phone, buttons stay thumb-sized on a tablet.
function K.screen(name, order)
	local gui = new("ScreenGui", { Name = name, IgnoreGuiInset = true, ResetOnSpawn = false, DisplayOrder = order, ZIndexBehavior = Enum.ZIndexBehavior.Sibling, Enabled = false }, game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")); local page = new("Frame", { Name = "Page", Size = UDim2.fromScale(1, 1), BackgroundTransparency = 1 }, gui); local z = new("UIScale", {}, page)
	local function fit() local v = workspace.CurrentCamera.ViewportSize; local k = math.clamp(math.min(v.Y / 430, v.X / 790), .7, 1.9); z.Scale = k; page.Size = UDim2.fromScale(1 / k, 1 / k) end; fit(); workspace.CurrentCamera:GetPropertyChangedSignal("ViewportSize"):Connect(fit); return gui, page
end
function K.box(props, parent) local p = { BackgroundColor3 = K.PANEL, BackgroundTransparency = .14, BorderSizePixel = 0 }; for k, v in pairs(props) do p[k] = v end; return K.round(new("Frame", p, parent)) end
function K.hold(props, parent) local p = { BackgroundTransparency = 1, BorderSizePixel = 0 }; for k, v in pairs(props) do p[k] = v end; return new("Frame", p, parent) end
function K.text(s, size, props, parent)
	local p = { BackgroundTransparency = 1, Font = K.BODY, TextSize = size, TextColor3 = K.TEXT, Text = s, TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Center, Size = UDim2.new(1, 0, 0, size + 6) }; for k, v in pairs(props or {}) do p[k] = v end; return new("TextLabel", p, parent)
end
local function press(b, click) b.Activated:Connect(function() G.audio.click(); click(b) end) end
--- A button. kind: "fire" (the one thing to press), "plain" or "quiet".
function K.button(s, props, parent, click, kind)
	local fire, quiet = kind == "fire", kind == "quiet"; local p = { AutoButtonColor = true, BackgroundColor3 = fire and rgb(255, 255, 255) or K.RAISED, BackgroundTransparency = quiet and .55 or fire and 0 or .08, BorderSizePixel = 0, Font = K.HEAD, TextSize = 18, TextColor3 = fire and K.NIGHT or K.TEXT, Text = s }; for k, v in pairs(props) do p[k] = v end
	local b = K.round(new("TextButton", p, parent)); if fire then new("UIGradient", { Rotation = 90, Color = ColorSequence.new(rgb(255, 176, 84), rgb(255, 112, 40)) }, b) else K.edge(b, K.LINE, quiet and .82 or .66) end; if click then press(b, click) end; return b
end
--- A big button with a line of explanation under its name.
function K.door(head, body, props, parent, click, kind) local b = K.button("", props, parent, click, kind); local dark = kind == "fire"; local tall = props.Size.Y.Offset; local hs = tall > 66 and 33 or 23; K.text(head, hs, { Font = K.HEAD, TextColor3 = dark and K.NIGHT or K.TEXT, Position = UDim2.fromOffset(18, tall > 66 and 7 or 4), Size = UDim2.new(1, -30, 0, hs + 4) }, b); K.text(body, 14, { Font = K.MID, TextColor3 = dark and rgb(84, 36, 8) or K.DIM, Position = UDim2.new(0, 18, 1, tall > 66 and -28 or -24), Size = UDim2.new(1, -30, 0, 16) }, b); return b end
--- A card that can be chosen. on: chosen right now.
function K.card(props, parent, click, on)
	local p = { AutoButtonColor = true, BackgroundColor3 = on and rgb(74, 42, 24) or K.PANEL, BackgroundTransparency = on and .04 or .16, BorderSizePixel = 0, Text = "", ClipsDescendants = true }; for k, v in pairs(props) do p[k] = v end; local b = K.round(new("TextButton", p, parent)); K.edge(b, on and K.FIRE or K.LINE, on and 0 or .76, on and 2 or 1); if click then press(b, click) end; return b
end
--- A row of small choices next to each other. list: { { value, text }, … }
function K.chips(list, value, props, parent, pickIt) local h = K.hold(props, parent); local n = #list; for i, c in ipairs(list) do local on = c[1] == value; local b = K.button(c[2], { Position = UDim2.new((i - 1) / n, i > 1 and 3 or 0, 0, 0), Size = UDim2.new(1 / n, i == 1 and -3 or i == n and -3 or -6, 1, 0), TextSize = 15 }, h, function() pickIt(c[1]) end, on and "fire" or "quiet"); b.Name = "Chip" .. i end; return h end
function K.bar(value, color, props, parent) local p = { BackgroundColor3 = K.LINE, BackgroundTransparency = .8, BorderSizePixel = 0 }; for k, v in pairs(props) do p[k] = v end; local f = K.round(new("Frame", p, parent), 2); local g = K.round(new("Frame", { Name = "Fill", Size = UDim2.fromScale(math.clamp(value, 0, 1), 1), BackgroundColor3 = color, BorderSizePixel = 0 }, f), 2); return f, g end
function K.list(props, parent, gap) local p = { BackgroundTransparency = 1, BorderSizePixel = 0, ScrollBarThickness = 3, ScrollBarImageColor3 = K.LINE, AutomaticCanvasSize = Enum.AutomaticSize.Y, CanvasSize = UDim2.new() }; for k, v in pairs(props) do p[k] = v end; local f = new("ScrollingFrame", p, parent); new("UIListLayout", { Padding = UDim.new(0, gap or 6), SortOrder = Enum.SortOrder.LayoutOrder }, f); new("UIPadding", { PaddingTop = UDim.new(0, 2), PaddingLeft = UDim.new(0, 2), PaddingRight = UDim.new(0, 8), PaddingBottom = UDim.new(0, 16) }, f); return f end
function K.wipe(o) for _, c in ipairs(o:GetChildren()) do if c:IsA("GuiObject") then c:Destroy() end end end
--- Darkens one side of the picture so that words on it can be read. turn: which way it fades.
function K.shade(parent, turn, from, to, props) local p = { Size = UDim2.fromScale(1, 1), BackgroundColor3 = K.NIGHT, BorderSizePixel = 0, ZIndex = 0 }; for k, v in pairs(props or {}) do p[k] = v end; local f = new("Frame", p, parent); new("UIGradient", { Rotation = turn, Transparency = NumberSequence.new(from, to) }, f); return f end
function K.move(o, t, goal) TweenService:Create(o, TweenInfo.new(t), goal):Play() end
--- Remembers where something is, so that the tutorial can point at it.
K.last = {} -- where a spot made of several pieces ends
function K.spot(name, o) K.spots[name] = o; return o end
function K.clock(t) t = math.max(0, t); return string.format("%d:%02d", math.floor(t / 60), math.floor(t % 60)) end
return K
