local HttpService = game:GetService("HttpService")
local Selection = game:GetService("Selection")

local Config = require(script.Parent:WaitForChild("Config"))
local Icons = require(script.Parent:WaitForChild("Icons"))
local Builder = require(script.Parent:WaitForChild("Builder"))

-- Theme Palette
local BG_DARK = Color3.fromRGB(10, 10, 12)
local SIDEBAR_BG = Color3.fromRGB(15, 15, 18)
local CARD_BG = Color3.fromRGB(20, 20, 24)
local INPUT_BG = Color3.fromRGB(13, 13, 16)
local NEON_GREEN = Color3.fromRGB(46, 232, 46)
local BORDER_DIM = Color3.fromRGB(42, 42, 48)
local TEXT_WHITE = Color3.fromRGB(240, 240, 245)
local TEXT_DIM = Color3.fromRGB(145, 145, 155)
local ICON_GRAY = Color3.fromRGB(155, 155, 165)

local currentProvider = plugin:GetSetting("NipoProvider") or "OpenCode"
local savedKeys = plugin:GetSetting("NipoApiKeys") or {}
local customInstructions = plugin:GetSetting("NipoInstructions") or ""
local attachedContext = nil
local isWorking = false

local function addCorner(parent, r)
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, r)
	c.Parent = parent
end

local function addStroke(parent, col, thick)
	local s = Instance.new("UIStroke")
	s.Color = col
	s.Thickness = thick or 1
	s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	s.Parent = parent
	return s
end

-- Toolbar & Widgets
local toolbar = plugin:CreateToolbar("Nipo AI")
local toggleBtn = toolbar:CreateButton("Nipo", "Open Nipo", Icons.Cube)
local settingsBtn = toolbar:CreateButton("Settings", "Nipo Settings", Icons.Gear)

local mainWidget = plugin:CreateDockWidgetPluginGui("NipoMainV4", DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Right, false, false, 340, 500, 280, 360))
mainWidget.Title = "Nipo"

local settingsWidget = plugin:CreateDockWidgetPluginGui("NipoSettingsV4", DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Float, false, false, 640, 440, 520, 360))
settingsWidget.Title = "Nipo — Settings"

toggleBtn.Click:Connect(function() mainWidget.Enabled = not mainWidget.Enabled end)
settingsBtn.Click:Connect(function() settingsWidget.Enabled = not settingsWidget.Enabled end)

-- ============================================================================
-- SETTINGS WINDOW (Two-Column Sidebar + Gray Icons)
-- ============================================================================
local setRoot = Instance.new("Frame", settingsWidget)
setRoot.Size = UDim2.new(1, 0, 1, 0)
setRoot.BackgroundColor3 = BG_DARK

local sidebar = Instance.new("Frame", setRoot)
sidebar.Size = UDim2.new(0, 180, 1, 0)
sidebar.BackgroundColor3 = SIDEBAR_BG
sidebar.BorderSizePixel = 0

local sideTitle = Instance.new("TextLabel", sidebar)
sideTitle.Size = UDim2.new(1, -24, 0, 42)
sideTitle.Position = UDim2.new(0, 14, 0, 6)
sideTitle.Text = "‹  Settings"
sideTitle.TextColor3 = TEXT_WHITE
sideTitle.Font = Enum.Font.GothamBold
sideTitle.TextSize = 15
sideTitle.BackgroundTransparency = 1
sideTitle.TextXAlignment = Enum.TextXAlignment.Left

local navList = Instance.new("Frame", sidebar)
navList.Size = UDim2.new(1, -16, 1, -54)
navList.Position = UDim2.new(0, 8, 0, 50)
navList.BackgroundTransparency = 1
local navLayout = Instance.new("UIListLayout", navList)
navLayout.Padding = UDim.new(0, 4)

local contentArea = Instance.new("Frame", setRoot)
contentArea.Size = UDim2.new(1, -181, 1, 0)
contentArea.Position = UDim2.new(0, 181, 0, 0)
contentArea.BackgroundColor3 = BG_DARK
contentArea.BorderSizePixel = 0

local pages, navBtns = {}, {}
local function createPage(name)
	local scroll = Instance.new("ScrollingFrame", contentArea)
	scroll.Size = UDim2.new(1, -36, 1, -24)
	scroll.Position = UDim2.new(0, 18, 0, 12)
	scroll.BackgroundTransparency = 1
	scroll.BorderSizePixel = 0
	scroll.ScrollBarThickness = 4
	scroll.ScrollBarImageColor3 = NEON_GREEN
	scroll.AutomaticCanvasSize = Enum.AutomaticSize.Y
	scroll.Visible = false
	local l = Instance.new("UIListLayout", scroll)
	l.Padding = UDim.new(0, 12)
	l.SortOrder = Enum.SortOrder.LayoutOrder
	local t = Instance.new("TextLabel", scroll)
	t.Size = UDim2.new(1, 0, 0, 30)
	t.Text = name
	t.TextColor3 = TEXT_WHITE
	t.Font = Enum.Font.GothamBold
	t.TextSize = 18
	t.BackgroundTransparency = 1
	t.TextXAlignment = Enum.TextXAlignment.Left
	pages[name] = scroll
	return scroll
end

local function switchTab(tabName)
	for n, p in pairs(pages) do p.Visible = (n == tabName) end
	for n, b in pairs(navBtns) do
		b.btn.BackgroundColor3 = (n == tabName) and CARD_BG or SIDEBAR_BG
		b.lbl.TextColor3 = (n == tabName) and NEON_GREEN or TEXT_DIM
		b.ico.ImageColor3 = (n == tabName) and NEON_GREEN or ICON_GRAY
	end
end

local function addNav(name, iconId)
	local btn = Instance.new("TextButton", navList)
	btn.Size = UDim2.new(1, 0, 0, 34)
	btn.BackgroundColor3 = SIDEBAR_BG
	btn.Text = ""
	addCorner(btn, 8)
	local ico = Icons.create(btn, iconId, 16, ICON_GRAY)
	ico.Position = UDim2.new(0, 10, 0.5, -8)
	local lbl = Instance.new("TextLabel", btn)
	lbl.Size = UDim2.new(1, -36, 1, 0)
	lbl.Position = UDim2.new(0, 34, 0, 0)
	lbl.Text = name
	lbl.TextColor3 = TEXT_DIM
	lbl.Font = Enum.Font.GothamMedium
	lbl.TextSize = 13
	lbl.BackgroundTransparency = 1
	lbl.TextXAlignment = Enum.TextXAlignment.Left
	btn.MouseButton1Click:Connect(function() switchTab(name) end)
	navBtns[name] = { btn = btn, lbl = lbl, ico = ico }
end

addNav("Providers", Icons.Gear)
addNav("3D & Media", Icons.Cube)
addNav("Instructions", Icons.File)
addNav("About", Icons.Info)

local provPage = createPage("Providers")
local providerCards = {}
local function refreshBadges()
	for id, info in pairs(providerCards) do
		local active = (currentProvider == id)
		info.stroke.Color = active and NEON_GREEN or BORDER_DIM
		info.btn.BackgroundColor3 = active and NEON_GREEN or TEXT_WHITE
		info.btn.Text = active and "Active" or "Select"
	end
end

for idx, prov in ipairs(Config.PROVIDERS) do
	local card = Instance.new("Frame", provPage)
	card.Size = UDim2.new(1, -4, 0, prov.needsKey and 112 or 82)
	card.BackgroundColor3 = CARD_BG
	card.LayoutOrder = idx + 1
	addCorner(card, 12)
	local st = addStroke(card, BORDER_DIM, 1)

	local t = Instance.new("TextLabel", card)
	t.Size = UDim2.new(1, -120, 0, 24)
	t.Position = UDim2.new(0, 14, 0, 10)
	t.Text = prov.name
	t.TextColor3 = TEXT_WHITE
	t.Font = Enum.Font.GothamBold
	t.TextSize = 13
	t.BackgroundTransparency = 1
	t.TextXAlignment = Enum.TextXAlignment.Left

	local d = Instance.new("TextLabel", card)
	d.Size = UDim2.new(1, -125, 0, 32)
	d.Position = UDim2.new(0, 14, 0, 34)
	d.Text = prov.desc
	d.TextColor3 = TEXT_DIM
	d.Font = Enum.Font.Gotham
	d.TextSize = 11
	d.TextWrapped = true
	d.BackgroundTransparency = 1
	d.TextXAlignment = Enum.TextXAlignment.Left

	local btn = Instance.new("TextButton", card)
	btn.Size = UDim2.new(0, 95, 0, 28)
	btn.Position = UDim2.new(1, -108, 0, 12)
	btn.BackgroundColor3 = TEXT_WHITE
	btn.TextColor3 = BG_DARK
	btn.Font = Enum.Font.GothamBold
	btn.TextSize = 12
	addCorner(btn, 8)

	if prov.needsKey then
		local k = Instance.new("TextBox", card)
		k.Size = UDim2.new(1, -28, 0, 28)
		k.Position = UDim2.new(0, 14, 1, -38)
		k.BackgroundColor3 = INPUT_BG
		k.TextColor3 = TEXT_WHITE
		k.PlaceholderText = "  Paste " .. prov.id .. " API key..."
		k.PlaceholderColor3 = TEXT_DIM
		k.Text = savedKeys[prov.id] or ""
		k.Font = Enum.Font.Gotham
		k.TextSize = 12
		k.TextXAlignment = Enum.TextXAlignment.Left
		addCorner(k, 8)
		addStroke(k, BORDER_DIM, 1)
		k.FocusLost:Connect(function()
			savedKeys[prov.id] = k.Text
			plugin:SetSetting("NipoApiKeys", savedKeys)
		end)
	end

	btn.MouseButton1Click:Connect(function()
		currentProvider = prov.id
		plugin:SetSetting("NipoProvider", currentProvider)
		refreshBadges()
	end)
	providerCards[prov.id] = { stroke = st, btn = btn }
end
refreshBadges()

createPage("3D & Media")
local instPage = createPage("Instructions")
local instBox = Instance.new("TextBox", instPage)
instBox.Size = UDim2.new(1, -4, 0, 150)
instBox.BackgroundColor3 = CARD_BG
instBox.TextColor3 = TEXT_WHITE
instBox.PlaceholderText = "Custom rules for Nipo..."
instBox.Text = customInstructions
instBox.Font = Enum.Font.Gotham
instBox.TextSize = 12
instBox.TextWrapped = true
addCorner(instBox, 12)
instBox.FocusLost:Connect(function()
	customInstructions = instBox.Text
	plugin:SetSetting("NipoInstructions", customInstructions)
end)
createPage("About")
switchTab("Providers")

-- ============================================================================
-- MAIN CHAT WINDOW (Photopea Theme + Gray Icons, NO Mic)
-- ============================================================================
local root = Instance.new("Frame", mainWidget)
root.Size = UDim2.new(1, 0, 1, 0)
root.BackgroundColor3 = BG_DARK

local header = Instance.new("Frame", root)
header.Size = UDim2.new(1, 0, 0, 38)
header.BackgroundTransparency = 1

local headerTitle = Instance.new("TextLabel", header)
headerTitle.Size = UDim2.new(1, -60, 1, 0)
headerTitle.Position = UDim2.new(0, 14, 0, 0)
headerTitle.Text = "ready to build..."
headerTitle.TextColor3 = TEXT_WHITE
headerTitle.Font = Enum.Font.GothamMedium
headerTitle.TextSize = 13
headerTitle.BackgroundTransparency = 1
headerTitle.TextXAlignment = Enum.TextXAlignment.Left

local gearBtn = Instance.new("ImageButton", header)
gearBtn.Size = UDim2.new(0, 20, 0, 20)
gearBtn.Position = UDim2.new(1, -30, 0.5, -10)
gearBtn.BackgroundTransparency = 1
gearBtn.Image = Icons.Gear
gearBtn.ImageColor3 = ICON_GRAY
gearBtn.MouseButton1Click:Connect(function() settingsWidget.Enabled = not settingsWidget.Enabled end)

local mainCard = Instance.new("Frame", root)
mainCard.Size = UDim2.new(1, -16, 1, -46)
mainCard.Position = UDim2.new(0, 8, 0, 38)
mainCard.BackgroundColor3 = BG_DARK
addCorner(mainCard, 18)
addStroke(mainCard, NEON_GREEN, 1.5)

local feedScroll = Instance.new("ScrollingFrame", mainCard)
feedScroll.Size = UDim2.new(1, -20, 1, -110)
feedScroll.Position = UDim2.new(0, 10, 0, 10)
feedScroll.BackgroundTransparency = 1
feedScroll.BorderSizePixel = 0
feedScroll.ScrollBarThickness = 3
feedScroll.ScrollBarImageColor3 = NEON_GREEN
feedScroll.AutomaticCanvasSize = Enum.AutomaticSize.Y
local feedLayout = Instance.new("UIListLayout", feedScroll)
feedLayout.Padding = UDim.new(0, 8)
feedLayout.SortOrder = Enum.SortOrder.LayoutOrder

local msgOrder = 0
local function addUserBubble(text)
	msgOrder += 1
	local holder = Instance.new("Frame", feedScroll)
	holder.Size = UDim2.new(1, 0, 0, 32)
	holder.BackgroundTransparency = 1
	holder.LayoutOrder = msgOrder
	local pill = Instance.new("TextLabel", holder)
	pill.Size = UDim2.new(0.85, 0, 0, 28)
	pill.Position = UDim2.new(0.15, 0, 0, 2)
	pill.BackgroundColor3 = NEON_GREEN
	pill.TextColor3 = BG_DARK
	pill.Font = Enum.Font.GothamBold
	pill.TextSize = 12
	pill.Text = "  " .. text .. "  "
	pill.TextWrapped = true
	pill.TextXAlignment = Enum.TextXAlignment.Right
	addCorner(pill, 14)
end

local function addStepLog(text, isDim)
	msgOrder += 1
	local lbl = Instance.new("TextLabel", feedScroll)
	lbl.Size = UDim2.new(1, -8, 0, 18)
	lbl.BackgroundTransparency = 1
	lbl.Text = (isDim and "    " or "") .. text
	lbl.TextColor3 = isDim and TEXT_DIM or TEXT_WHITE
	lbl.Font = Enum.Font.GothamMedium
	lbl.TextSize = 12
	lbl.TextWrapped = true
	lbl.AutomaticSize = Enum.AutomaticSize.Y
	lbl.TextXAlignment = Enum.TextXAlignment.Left
	lbl.LayoutOrder = msgOrder
	feedScroll.CanvasPosition = Vector2.new(0, 99999)
end

-- Accept / Discard Bar
local stagingBar = Instance.new("Frame", mainCard)
stagingBar.Size = UDim2.new(1, -20, 0, 28)
stagingBar.Position = UDim2.new(0, 10, 1, -104)
stagingBar.BackgroundTransparency = 1
stagingBar.Visible = false

local acceptBtn = Instance.new("TextButton", stagingBar)
acceptBtn.Size = UDim2.new(0.62, 0, 1, 0)
acceptBtn.BackgroundColor3 = NEON_GREEN
acceptBtn.TextColor3 = BG_DARK
acceptBtn.Font = Enum.Font.GothamBold
acceptBtn.TextSize = 12
acceptBtn.Text = "Accept to Workspace"
addCorner(acceptBtn, 12)

local discardBtn = Instance.new("TextButton", stagingBar)
discardBtn.Size = UDim2.new(0.35, 0, 1, 0)
discardBtn.Position = UDim2.new(0.65, 0, 0, 0)
discardBtn.BackgroundColor3 = CARD_BG
discardBtn.TextColor3 = Color3.fromRGB(255, 85, 85)
discardBtn.Font = Enum.Font.GothamBold
discardBtn.TextSize = 12
discardBtn.Text = "Discard"
addCorner(discardBtn, 12)
addStroke(discardBtn, Color3.fromRGB(255, 85, 85), 1)

acceptBtn.MouseButton1Click:Connect(function()
	if Builder.acceptStaging() then addStepLog("merged build into Workspace!", false) end
	stagingBar.Visible = false
	headerTitle.Text = "ready to build..."
end)

discardBtn.MouseButton1Click:Connect(function()
	if Builder.discardStaging() then addStepLog("discarded staging build.", true) end
	stagingBar.Visible = false
	headerTitle.Text = "ready to build..."
end)

-- Input Pill (Gray "+" icon, NO mic icon, Neon Arrow-Up icon)
local inputPill = Instance.new("Frame", mainCard)
inputPill.Size = UDim2.new(1, -16, 0, 68)
inputPill.Position = UDim2.new(0, 8, 1, -76)
inputPill.BackgroundColor3 = BG_DARK
addCorner(inputPill, 18)
addStroke(inputPill, NEON_GREEN, 1.5)

local inputBox = Instance.new("TextBox", inputPill)
inputBox.Size = UDim2.new(1, -24, 0, 26)
inputBox.Position = UDim2.new(0, 12, 0, 6)
inputBox.BackgroundTransparency = 1
inputBox.PlaceholderText = "say something to me"
inputBox.PlaceholderColor3 = TEXT_DIM
inputBox.Text = ""
inputBox.TextColor3 = TEXT_WHITE
inputBox.Font = Enum.Font.GothamMedium
inputBox.TextSize = 13
inputBox.TextXAlignment = Enum.TextXAlignment.Left
inputBox.ClearTextOnFocus = false

local plusBtn = Instance.new("ImageButton", inputPill)
plusBtn.Size = UDim2.new(0, 20, 0, 20)
plusBtn.Position = UDim2.new(0, 12, 1, -30)
plusBtn.BackgroundTransparency = 1
plusBtn.Image = Icons.Plus
plusBtn.ImageColor3 = ICON_GRAY

local contextBadge = Instance.new("TextLabel", inputPill)
contextBadge.Size = UDim2.new(1, -86, 0, 20)
contextBadge.Position = UDim2.new(0, 38, 1, -30)
contextBadge.BackgroundTransparency = 1
contextBadge.Text = ""
contextBadge.TextColor3 = NEON_GREEN
contextBadge.Font = Enum.Font.Gotham
contextBadge.TextSize = 11
contextBadge.TextXAlignment = Enum.TextXAlignment.Left

local sendBtn = Instance.new("ImageButton", inputPill)
sendBtn.Size = UDim2.new(0, 30, 0, 30)
sendBtn.Position = UDim2.new(1, -38, 1, -36)
sendBtn.BackgroundColor3 = NEON_GREEN
sendBtn.Image = Icons.ArrowUp
sendBtn.ImageColor3 = BG_DARK
addCorner(sendBtn, 15)

plusBtn.MouseButton1Click:Connect(function()
	local sel = Selection:Get()
	if #sel > 0 then
		attachedContext = "Selected Instance: " .. sel[1].Name .. " (" .. sel[1].ClassName .. ")"
		contextBadge.Text = "attached: " .. sel[1].Name
	else
		attachedContext = nil
		contextBadge.Text = ""
	end
end)

local function getActiveProv()
	for _, p in ipairs(Config.PROVIDERS) do
		if p.id == currentProvider then return p end
	end
	return Config.PROVIDERS[1]
end

local function runPrompt()
	if isWorking or inputBox.Text == "" then return end
	local prov = getActiveProv()
	local key = savedKeys[currentProvider] or ""

	if prov.needsKey and key == "" then
		settingsWidget.Enabled = true
		switchTab("Providers")
		addStepLog("please enter your " .. currentProvider .. " API key in Settings!", false)
		return
	end

	isWorking = true
	local userPrompt = inputBox.Text
	inputBox.Text = ""
	sendBtn.BackgroundColor3 = ICON_GRAY
	headerTitle.Text = string.sub(userPrompt, 1, 24) .. "..."

	addUserBubble(userPrompt)
	addStepLog("okay, i'll first analyze your request...", false)

	local fullPrompt = attachedContext and (attachedContext .. "\n\nRequest: " .. userPrompt) or userPrompt
	attachedContext = nil
	contextBadge.Text = ""

	local sysPrompt = [[You are Nipo, a silent Roblox Studio builder. Return ONLY a JSON object: {"actions": [...]}.
Actions:
1. {"action": "create_model", "name": "ModelName", "parent": "Staging"}
2. {"action": "create_part", "name": "PartName", "parent": "Staging or ModelName", "size": [4, 1, 4], "color": [46, 232, 46], "position": [0, 5, 0], "material": "Neon"}
3. {"action": "create_script", "name": "ScriptName", "parent": "Staging or PartName", "script_type": "Script", "code": "..."}]]

	if customInstructions ~= "" then sysPrompt ..= "\nRules:\n" .. customInstructions end

	task.spawn(function()
		addStepLog("running via " .. prov.name .. "...", true)
		local targetUrl = Config.getFullUrl(prov)

		local ok, res = pcall(function()
			if prov.mode == "cli" then
				return HttpService:PostAsync(targetUrl, HttpService:JSONEncode({ prompt = fullPrompt }), Enum.HttpContentType.ApplicationJson)
			else
				local headers = { ["Content-Type"] = "application/json" }
				if key ~= "" then headers["Authorization"] = "Bearer " .. key end
				return HttpService:PostAsync(targetUrl, HttpService:JSONEncode({
					model = prov.model,
					messages = { { role = "system", content = sysPrompt }, { role = "user", content = fullPrompt } },
					temperature = 0.2
				}), Enum.HttpContentType.ApplicationJson, false, headers)
			end
		end)

		if ok then
			local parsedOk, data = pcall(function()
				local outer = HttpService:JSONDecode(res)
				if outer.actions then return outer end
				local content = outer.choices[1].message.content:gsub("```json", ""):gsub("```", ""):match("^%s*(.-)%s*$")
				return HttpService:JSONDecode(content)
			end)
			if parsedOk and data and data.actions then
				Builder.executeActions(data.actions, addStepLog)
				stagingBar.Visible = true
				headerTitle.Text = "ready to review"
			else
				warn("Nipo Parse Error:", res)
				addStepLog("failed to parse AI response.", false)
			end
		else
			warn("Nipo HTTP Error:", res)
			addStepLog("connection error (if using CLI, make sure local runner is active).", false)
		end

		isWorking = false
		sendBtn.BackgroundColor3 = NEON_GREEN
	end)
end

sendBtn.MouseButton1Click:Connect(runPrompt)
inputBox.FocusLost:Connect(function(enter) if enter then runPrompt() end end)

