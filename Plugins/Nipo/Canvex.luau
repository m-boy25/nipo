local CoreGui = game:GetService("CoreGui")
local HttpService = game:GetService("HttpService")
local UserInputService = game:GetService("UserInputService")

local Canvex = {}
Canvex.isActive = false
Canvex.strokePoints = {}
Canvex.hitTargets = {}
Canvex.capturedImageB64 = nil

local gui = nil
local drawCanvas = nil
local isDrawing = false
local lastPt = nil

local function addNeonGradient(uiObj)
	local g = Instance.new("UIGradient")
	g.Rotation = 45
	g.Color = ColorSequence.new({
		ColorSequenceKeypoint.new(0, Color3.fromRGB(160, 255, 45)),
		ColorSequenceKeypoint.new(1, Color3.fromRGB(25, 220, 75))
	})
	g.Parent = uiObj
	return g
end

local function raycastScreenPoint(x, y)
	local cam = workspace.CurrentCamera
	if not cam then return end
	local unitRay = cam:ViewportPointToRay(x, y)
	local params = RaycastParams.new()
	params.FilterType = Enum.RaycastFilterType.Exclude
	local result = workspace:Raycast(unitRay.Origin, unitRay.Direction * 500, params)
	if result then
		local pos = result.Position
		local key = string.format("%s@(%.1f, %.1f, %.1f)", result.Instance.Name, pos.X, pos.Y, pos.Z)
		if not table.find(Canvex.hitTargets, key) and #Canvex.hitTargets < 12 then
			table.insert(Canvex.hitTargets, key)
		end
	end
end

local function drawLineSegment(p1, p2)
	if not drawCanvas then return end
	local diff = p2 - p1
	local dist = diff.Magnitude
	if dist < 2 then return end

	local mid = (p1 + p2) / 2
	local seg = Instance.new("Frame")
	seg.Size = UDim2.new(0, dist + 3, 0, 4)
	seg.Position = UDim2.new(0, mid.X, 0, mid.Y)
	seg.AnchorPoint = Vector2.new(0.5, 0.5)
	seg.Rotation = math.deg(math.atan2(diff.Y, diff.X))
	seg.BackgroundColor3 = Color3.new(1, 1, 1)
	seg.BorderSizePixel = 0
	seg.ZIndex = 55
	addNeonGradient(seg)

	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(1, 0)
	c.Parent = seg
	seg.Parent = drawCanvas
end

function Canvex.clearStrokes()
	Canvex.strokePoints = {}
	Canvex.hitTargets = {}
	Canvex.capturedImageB64 = nil
	if drawCanvas then
		for _, child in ipairs(drawCanvas:GetChildren()) do
			if child:IsA("Frame") then
				child:Destroy()
			end
		end
	end
end

function Canvex.close()
	Canvex.isActive = false
	isDrawing = false
	lastPt = nil
	if gui then
		gui:Destroy()
		gui = nil
		drawCanvas = nil
	end
end

function Canvex.captureAndClose(helperUrl)
	local summary = ""
	if #Canvex.hitTargets > 0 then
		summary = "Canvex Viewport Annotations (3D Raycast Hits): " .. table.concat(Canvex.hitTargets, ", ")
	end

	-- Snap actual viewport screenshot via NipoHelper.exe while overlay is still visible
	local imgB64 = nil
	local ok, res = pcall(function()
		return HttpService:GetAsync(helperUrl .. "/canvex-capture")
	end)
	if ok then
		local decOk, data = pcall(function()
			return HttpService:JSONDecode(res)
		end)
		if decOk and data and data.ok then
			imgB64 = data.image_b64
		end
	end

	Canvex.close()
	return summary, imgB64
end

function Canvex.open(onCloseCallback)
	if Canvex.isActive then
		Canvex.close()
		if onCloseCallback then onCloseCallback(false) end
		return
	end

	Canvex.isActive = true
	Canvex.clearStrokes()

	local existing = CoreGui:FindFirstChild("NipoCanvexOverlay")
	if existing then existing:Destroy() end

	gui = Instance.new("ScreenGui")
	gui.Name = "NipoCanvexOverlay"
	gui.IgnoreGuiInset = true
	gui.DisplayOrder = 100
	gui.Parent = CoreGui

	-- Snipping-tool style spotlight frame (dark border around viewport, clear center)
	local spotlight = Instance.new("Frame", gui)
	spotlight.Size = UDim2.new(1, -24, 1, -24)
	spotlight.Position = UDim2.new(0, 12, 0, 12)
	spotlight.BackgroundColor3 = Color3.fromRGB(0, 0, 0)
	spotlight.BackgroundTransparency = 0.88 -- Light tint so 3D scene stays crisp

	local corner = Instance.new("UICorner", spotlight)
	corner.CornerRadius = UDim.new(0, 14)

	local stroke = Instance.new("UIStroke", spotlight)
	stroke.Color = Color3.new(1, 1, 1)
	stroke.Thickness = 2.5
	addNeonGradient(stroke)

	-- Top Floating Canvex Toolbar (Clear & Exit — right-click camera orbit still works!)
	local bar = Instance.new("Frame", gui)
	bar.Size = UDim2.new(0, 340, 0, 36)
	bar.Position = UDim2.new(0.5, -170, 0, 22)
	bar.BackgroundColor3 = Color3.fromRGB(12, 12, 15)
	bar.ZIndex = 60
	local bc = Instance.new("UICorner", bar)
	bc.CornerRadius = UDim.new(0, 18)
	local bs = Instance.new("UIStroke", bar)
	bs.Color = Color3.new(1, 1, 1)
	bs.Thickness = 1.5
	addNeonGradient(bs)

	local tip = Instance.new("TextLabel", bar)
	tip.Size = UDim2.new(1, -125, 1, 0)
	tip.Position = UDim2.new(0, 14, 0, 0)
	tip.Text = "Canvex: Left-drag to draw • Right-drag to move"
	tip.TextColor3 = Color3.fromRGB(235, 235, 240)
	tip.Font = Enum.Font.GothamMedium
	tip.TextSize = 11
	tip.BackgroundTransparency = 1
	tip.TextXAlignment = Enum.TextXAlignment.Left
	tip.ZIndex = 61

	local clearBtn = Instance.new("TextButton", bar)
	clearBtn.Size = UDim2.new(0, 50, 0, 24)
	clearBtn.Position = UDim2.new(1, -108, 0.5, -12)
	clearBtn.BackgroundColor3 = Color3.fromRGB(28, 28, 34)
	clearBtn.Text = "Clear"
	clearBtn.TextColor3 = Color3.fromRGB(220, 220, 225)
	clearBtn.Font = Enum.Font.GothamBold
	clearBtn.TextSize = 11
	clearBtn.ZIndex = 61
	Instance.new("UICorner", clearBtn).CornerRadius = UDim.new(0, 8)
	clearBtn.MouseButton1Click:Connect(Canvex.clearStrokes)

	local exitBtn = Instance.new("TextButton", bar)
	exitBtn.Size = UDim2.new(0, 46, 0, 24)
	exitBtn.Position = UDim2.new(1, -52, 0.5, -12)
	exitBtn.BackgroundColor3 = Color3.fromRGB(255, 75, 75)
	exitBtn.Text = "Exit"
	exitBtn.TextColor3 = Color3.new(1, 1, 1)
	exitBtn.Font = Enum.Font.GothamBold
	exitBtn.TextSize = 11
	exitBtn.ZIndex = 61
	Instance.new("UICorner", exitBtn).CornerRadius = UDim.new(0, 8)
	exitBtn.MouseButton1Click:Connect(function()
		Canvex.close()
		if onCloseCallback then onCloseCallback(false) end
	end)

	-- Transparent Drawing Layer (Captures Left-Click drag ONLY; Right-Click camera passes through!)
	drawCanvas = Instance.new("Frame", gui)
	drawCanvas.Size = UDim2.new(1, 0, 1, 0)
	drawCanvas.BackgroundTransparency = 1
	drawCanvas.ZIndex = 50

	drawCanvas.InputBegan:Connect(function(input)
		if input.UserInputType == Enum.UserInputType.MouseButton1 then
			isDrawing = true
			lastPt = Vector2.new(input.Position.X, input.Position.Y)
			raycastScreenPoint(lastPt.X, lastPt.Y)
		end
	end)

	drawCanvas.InputChanged:Connect(function(input)
		if isDrawing and input.UserInputType == Enum.UserInputType.MouseMovement and lastPt then
			local curPt = Vector2.new(input.Position.X, input.Position.Y)
			drawLineSegment(lastPt, curPt)
			if (curPt - lastPt).Magnitude >= 12 then
				raycastScreenPoint(curPt.X, curPt.Y)
				lastPt = curPt
			end
		end
	end)

	UserInputService.InputEnded:Connect(function(input)
		if input.UserInputType == Enum.UserInputType.MouseButton1 then
			isDrawing = false
			lastPt = nil
		end
	end)

	if onCloseCallback then onCloseCallback(true) end
end

return Canvex
