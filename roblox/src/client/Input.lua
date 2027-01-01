-- Keyboard and mouse, touch and gamepad, merged into one table. Port of js/core/input.js.
local UIS = game:GetService("UserInputService"); local K = Enum.KeyCode; local I = { touch = UIS.TouchEnabled and not UIS.MouseEnabled, active = false, burner = false }
local down, edge, dx, dy, finger, lastPos, mouse, thrSet, slot, btn = {}, {}, 0, 0, nil, nil, {}, nil, nil, {}; local stick = Vector2.new()
UIS.InputBegan:Connect(function(i, used)
	if i.UserInputType == Enum.UserInputType.Touch then I.touch = true; if not used and I.active and not finger then finger = i; lastPos = i.Position end; return end
	if i.UserInputType == Enum.UserInputType.MouseButton1 and not used then mouse[1] = true elseif i.UserInputType == Enum.UserInputType.MouseButton2 and not used then mouse[2] = true; edge.fire = true elseif i.KeyCode ~= K.Unknown then down[i.KeyCode] = true; edge[i.KeyCode] = true end
end)
UIS.InputChanged:Connect(function(i)
	if i == finger then dx = dx + i.Position.X - lastPos.X; dy = dy + i.Position.Y - lastPos.Y; lastPos = i.Position elseif i.UserInputType == Enum.UserInputType.MouseMovement and not I.touch then dx = dx + i.Delta.X; dy = dy + i.Delta.Y elseif i.KeyCode == K.Thumbstick1 then stick = Vector2.new(i.Position.X, -i.Position.Y); if stick.Magnitude < .16 then stick = Vector2.new() end end
end)
UIS.InputEnded:Connect(function(i) if i == finger then finger = nil elseif i.UserInputType == Enum.UserInputType.MouseButton1 then mouse[1] = false elseif i.UserInputType == Enum.UserInputType.MouseButton2 then mouse[2] = false elseif i.KeyCode ~= K.Unknown then down[i.KeyCode] = nil; if i.KeyCode == K.Thumbstick1 then stick = Vector2.new() end end end)
UIS.WindowFocusReleased:Connect(function() I.release() end)
function I.release() down = {}; edge = {}; mouse = {}; btn = {}; finger = nil; dx, dy = 0, 0; stick = Vector2.new() end
function I.start(on) I.active = on; I.release(); thrSet = nil; slot = nil; I.burner = false; UIS.MouseBehavior = on and not I.touch and Enum.MouseBehavior.LockCenter or Enum.MouseBehavior.Default; UIS.MouseIconEnabled = not (on and not I.touch) end
function I.button(name, on) btn[name] = on or nil; if on then edge[name] = true end end -- from the on-screen buttons
function I.throttle(v, burner) thrSet = v; I.burner = burner end
function I.slot(i) slot = i end
local function b(x) return x and 1 or 0 end
function I.read(height)
	local d, e = down, edge; local a = { height = height, touch = I.touch, drag = finger ~= nil, dx = finger and dx or 0, dy = finger and dy or 0, mx = (not I.touch) and dx or 0, my = (not I.touch) and dy or 0, stickX = stick.X, stickY = stick.Y, pitch = b(d[K.S]) - b(d[K.W]), roll = b(d[K.D]) - b(d[K.A]), yaw = b(d[K.Right]) - b(d[K.Left]), thr = b(d[K.Up] or d[K.DPadUp]) - b(d[K.Down] or d[K.DPadDown]), thrSet = thrSet, burner = I.burner, slot = slot }
	a.boost = d[K.LeftShift] or d[K.ButtonR1] or false; a.brake = d[K.X] or d[K.LeftControl] or d[K.ButtonL1] or btn.brake or false; a.gun = mouse[1] or d[K.ButtonR2] or btn.gun or false; a.fire = mouse[2] or d[K.Space] or d[K.ButtonL2] or btn.fire or false; a.firePress = e.fire or e[K.Space] or e[K.ButtonL2] or false
	a.flare = e[K.F] or e[K.ButtonA] or e.flare or false; a.dodge = e[K.G] or e[K.ButtonB] or e.dodge or false; a.ability = e[K.Q] or e[K.ButtonX] or e.ability or false; a.target = e[K.T] or e[K.ButtonY] or false; a.next = e[K.R] or e[K.DPadRight] or false; a.view = e[K.V] or e[K.ButtonR3] or e.view or false; a.look = d[K.C] or d[K.ButtonL3] or false; a.pause = e[K.P] or e[K.ButtonStart] or e.pause or false
	for i, k in ipairs({ K.One, K.Two, K.Three, K.Four, K.Five, K.Six }) do if e[k] then a.slot = i end end; dx, dy = 0, 0; edge = {}; thrSet = nil; slot = nil; return a
end
return I
