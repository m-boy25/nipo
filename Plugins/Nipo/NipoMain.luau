local HttpService = game:GetService("HttpService")
local Selection = game:GetService("Selection")
local CoreGui = game:GetService("CoreGui")
local ServerStorage = game:GetService("ServerStorage")
local StudioTestService = game:GetService("StudioTestService")

local Config = require(script.Parent:WaitForChild("Config"))
local Icons = require(script.Parent:WaitForChild("Icons"))
local Builder = require(script.Parent:WaitForChild("Builder"))
local Canvex = require(script.Parent:WaitForChild("Canvex"))

-- Palette & Diagonal Lime-to-Neon Gradient
local BG_DARK = Color3.fromRGB(10, 10, 12)
local SIDEBAR_BG = Color3.fromRGB(15, 15, 18)
local CARD_BG = Color3.fromRGB(20, 20, 24)
local INPUT_BG = Color3.fromRGB(13, 13, 16)
local LIME_START = Color3.fromRGB(160, 255, 45)
local NEON_END = Color3.fromRGB(25, 220, 75)
local NEON_GREEN = Color3.fromRGB(46, 232, 46)
local BORDER_DIM = Color3.fromRGB(42, 42, 48)
local TEXT_WHITE = Color3.fromRGB(240, 240, 245)
local TEXT_DIM = Color3.fromRGB(145, 145, 155)

-- 3 Canvex Icon Tint States (using your single white icon)
local CANVEX_OFFLINE = Color3.fromRGB(70, 70, 78)   -- Dark gray when NipoHelper is offline
local CANVEX_IDLE    = Color3.fromRGB(165, 165, 175) -- Gray when ready
local CANVEX_HOVER   = Color3.fromRGB(255, 255, 255) -- White base so UIGradient shines neon-lime!

local currentProvider = plugin:GetSetting("NipoProvider") or "Groq"
local savedKeys = plugin:GetSetting("NipoApiKeys") or {}
local customInstructions = plugin:GetSetting("NipoInstructions") or ""
local attachedContext = nil
local isWorking = false
local helperOnline = false
local isHoveringCanvex = false

local function addCorner(parent, r)
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, r)
	c.Parent = parent
end

local function addDiagonalGradient(parent)
	local g = Instance.new("UIGradient")
	g.Rotation = 45
	g.Color = ColorSequence.new({
		ColorSequenceKeypoint.new(0, LIME_START),
		ColorSequenceKeypoint.new(1, NEON_END)
	})
	g.Parent = parent
	return g
end

local function addNeonStroke(parent, thick)
	local s = Instance.new("UIStroke")
	s.Color = Color3.new(1, 1, 1)
	s.Thickness = thick or 1.5
	s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	s.Parent = parent
	addDiagonalGradient(s)
	return s
end

local function addDimStroke(parent, col, thick)
	local s = Instance.new("UIStroke")
	s.Color = col or BORDER_DIM
	s.Thickness = thick or 1
	s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border
	s.Parent = parent
	return s
end

local function checkHelperHealth()
	local ok, res = pcall(function()
		return HttpService:GetAsync(Config.HELPER_URL .. "/health")
	end)
	if ok then
		local pOk, data = pcall(function() return HttpService:JSONDecode(res) end)
		helperOnline = (pOk and data and data.status == "ok")
		return helperOnline, data
	end
	helperOnline = false
	return false, nil
end

-- Toolbar & Widgets
local toolbar = plugin:CreateToolbar("Nipo AI")
local toggleBtn = toolbar:CreateButton("Nipo", "Open Nipo Dashboard", Icons.Cube)
local settingsBtn = toolbar:CreateButton("Settings", "Nipo Settings", Icons.Gear)

local mainWidget = plugin:CreateDockWidgetPluginGui("NipoMainV7", DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Right, false, false, 340, 520, 280, 380))
mainWidget.Title = "Nipo"

local settingsWidget = plugin:CreateDockWidgetPluginGui("NipoSettingsV7", DockWidgetPluginGuiInfo.new(Enum.InitialDockState.Float, false, false, 640, 450, 520, 360))
settingsWidget.Title = "Nipo — Settings"

toggleBtn.Click:Connect(function() mainWidget.Enabled = not mainWidget.Enabled end)
settingsBtn.Click:Connect(function() settingsWidget.Enabled = not settingsWidget.Enabled end)

-- ============================================================================
-- SETTINGS WINDOW & POPUPS (With Exit Button on Onboarding!)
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
Instance.new("UIListLayout", navList).Padding = UDim.new(0, 4)

local contentArea = Instance.new("Frame", setRoot)
contentArea.Size = UDim2.new(1, -181, 1, 0)
contentArea.Position = UDim2.new(0, 181, 0, 0)
contentArea.BackgroundColor3 = BG_DARK
contentArea.BorderSizePixel = 0

-- Setup Guide Modal
local modalBackdrop = Instance.new("Frame", setRoot)
modalBackdrop.Size = UDim2.new(1, 0, 1, 0)
modalBackdrop.BackgroundColor3 = Color3.new(0, 0, 0)
modalBackdrop.BackgroundTransparency = 0.35
modalBackdrop.Visible = false
modalBackdrop.ZIndex = 20

local modalCard = Instance.new("Frame", modalBackdrop)
modalCard.Size = UDim2.new(0, 440, 0, 315)
modalCard.Position = UDim2.new(0.5, -220, 0.5, -157)
modalCard.BackgroundColor3 = CARD_BG
modalCard.ZIndex = 21
addCorner(modalCard, 16)
addNeonStroke(modalCard, 1.5)

local modalTitle = Instance.new("TextLabel", modalCard)
modalTitle.Size = UDim2.new(1, -50, 0, 32)
modalTitle.Position = UDim2.new(0, 18, 0, 12)
modalTitle.Text = "NipoHelper Setup Guide"
modalTitle.TextColor3 = NEON_GREEN
modalTitle.Font = Enum.Font.GothamBold
modalTitle.TextSize = 15
modalTitle.BackgroundTransparency = 1
modalTitle.TextXAlignment = Enum.TextXAlignment.Left
modalTitle.ZIndex = 22

local modalCloseBtn = Instance.new("ImageButton", modalCard)
modalCloseBtn.Size = UDim2.new(0, 20, 0, 20)
modalCloseBtn.Position = UDim2.new(1, -32, 0, 16)
modalCloseBtn.BackgroundTransparency = 1
modalCloseBtn.Image = Icons.Close
modalCloseBtn.ImageColor3 = CANVEX_IDLE
modalCloseBtn.ZIndex = 22
modalCloseBtn.MouseButton1Click:Connect(function() modalBackdrop.Visible = false end)

local modalSteps = Instance.new("TextLabel", modalCard)
modalSteps.Size = UDim2.new(1, -36, 0, 138)
modalSteps.Position = UDim2.new(0, 18, 0, 46)
modalSteps.TextColor3 = TEXT_WHITE
modalSteps.Font = Enum.Font.Gotham
modalSteps.TextSize = 12
modalSteps.TextWrapped = true
modalSteps.BackgroundTransparency = 1
modalSteps.TextXAlignment = Enum.TextXAlignment.Left
modalSteps.TextYAlignment = Enum.TextYAlignment.Top
modalSteps.ZIndex = 22

local modalLinkBox = Instance.new("TextBox", modalCard)
modalLinkBox.Size = UDim2.new(1, -36, 0, 32)
modalLinkBox.Position = UDim2.new(0, 18, 0, 204)
modalLinkBox.BackgroundColor3 = INPUT_BG
modalLinkBox.TextColor3 = NEON_GREEN
modalLinkBox.Text = Config.RELEASE_URL
modalLinkBox.TextEditable = false
modalLinkBox.ClearTextOnFocus = false
modalLinkBox.Font = Enum.Font.Gotham
modalLinkBox.TextSize = 11
modalLinkBox.ZIndex = 22
addCorner(modalLinkBox, 8)
addDimStroke(modalLinkBox, BORDER_DIM, 1)

local modalTestBtn = Instance.new("TextButton", modalCard)
modalTestBtn.Size = UDim2.new(0, 175, 0, 34)
modalTestBtn.Position = UDim2.new(0, 18, 1, -48)
modalTestBtn.BackgroundColor3 = Color3.new(1, 1, 1)
modalTestBtn.TextColor3 = BG_DARK
modalTestBtn.Font = Enum.Font.GothamBold
modalTestBtn.TextSize = 12
modalTestBtn.Text = "Test Helper Connection"
modalTestBtn.ZIndex = 22
addCorner(modalTestBtn, 8)
addDiagonalGradient(modalTestBtn)

local modalStatusLbl = Instance.new("TextLabel", modalCard)
modalStatusLbl.Size = UDim2.new(1, -215, 0, 34)
modalStatusLbl.Position = UDim2.new(0, 202, 1, -48)
modalStatusLbl.Text = "Status: Not detected"
modalStatusLbl.TextColor3 = TEXT_DIM
modalStatusLbl.Font = Enum.Font.GothamMedium
modalStatusLbl.TextSize = 11
modalStatusLbl.TextWrapped = true
modalStatusLbl.BackgroundTransparency = 1
modalStatusLbl.TextXAlignment = Enum.TextXAlignment.Left
modalStatusLbl.ZIndex = 22

local function openGuidePopup(featureName)
	settingsWidget.Enabled = true
	modalBackdrop.Visible = true
	modalTitle.Text = "Setup Guide: " .. featureName
	modalSteps.Text = "1. Copy the GitHub Releases link below and download NipoHelper.exe (no Python needed).\n\n2. Double-click NipoHelper.exe once to run it silently in the background.\n\n3. Click 'Test Helper Connection' below to unlock " .. featureName .. "!"
	task.spawn(function()
		local ok = checkHelperHealth()
		modalStatusLbl.Text = ok and "? Connected! NipoHelper is active." or "? Offline. Launch NipoHelper.exe first!"
		modalStatusLbl.TextColor3 = ok and NEON_GREEN or Color3.fromRGB(255, 95, 95)
	end)
end

modalTestBtn.MouseButton1Click:Connect(function()
	modalStatusLbl.Text = "Pinging NipoHelper..."
	task.spawn(function()
		local ok = checkHelperHealth()
		if ok then
			modalStatusLbl.Text = "? Connected!"
			modalStatusLbl.TextColor3 = NEON_GREEN
			task.wait(0.6)
			modalBackdrop.Visible = false
		else
			modalStatusLbl.Text = "? Still offline. Double-click NipoHelper.exe."
			modalStatusLbl.TextColor3 = Color3.fromRGB(255, 95, 95)
		end
	end)
end)

-- Settings Pages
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
		b.ico.ImageColor3 = (n == tabName) and NEON_GREEN or CANVEX_IDLE
	end
end

local function addNav(name, iconId)
	local btn = Instance.new("TextButton", navList)
	btn.Size = UDim2.new(1, 0, 0, 34)
	btn.BackgroundColor3 = SIDEBAR_BG
	btn.Text = ""
	addCorner(btn, 8)
	local ico = Icons.create(btn, iconId, 16, CANVEX_IDLE)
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
addNav("Migration", Icons.Terminal)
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
	local st = addDimStroke(card, BORDER_DIM, 1)

	local t = Instance.new("TextLabel", card)
	t.Size = UDim2.new(1, -130, 0, 24)
	t.Position = UDim2.new(0, 14, 0, 10)
	t.Text = prov.name
	t.TextColor3 = TEXT_WHITE
	t.Font = Enum.Font.GothamBold
	t.TextSize = 13
	t.BackgroundTransparency = 1
	t.TextXAlignment = Enum.TextXAlignment.Left

	local d = Instance.new("TextLabel", card)
	d.Size = UDim2.new(1, -130, 0, 32)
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
		addDimStroke(k, BORDER_DIM, 1)
		k.FocusLost:Connect(function()
			savedKeys[prov.id] = k.Text
			plugin:SetSetting("NipoApiKeys", savedKeys)
		end)
	end

	btn.MouseButton1Click:Connect(function()
		currentProvider = prov.id
		plugin:SetSetting("NipoProvider", currentProvider)
		refreshBadges()
		if prov.mode == "cli" and not helperOnline then
			openGuidePopup(prov.name)
		end
	end)
	providerCards[prov.id] = { stroke = st, btn = btn }
end
refreshBadges()

local migPage = createPage("Migration")
local migCard = Instance.new("Frame", migPage)
migCard.Size = UDim2.new(1, -4, 0, 120)
migCard.BackgroundColor3 = CARD_BG
addCorner(migCard, 12)
addDimStroke(migCard, BORDER_DIM, 1)

local migDesc = Instance.new("TextLabel", migCard)
migDesc.Size = UDim2.new(1, -28, 0, 48)
migDesc.Position = UDim2.new(0, 14, 0, 12)
migDesc.Text = "Import past conversations from Roblox Studio's built-in Assistant directly into Nipo."
migDesc.TextColor3 = TEXT_DIM
migDesc.Font = Enum.Font.Gotham
migDesc.TextSize = 12
migDesc.TextWrapped = true
migDesc.BackgroundTransparency = 1
migDesc.TextXAlignment = Enum.TextXAlignment.Left

local migBtn = Instance.new("TextButton", migCard)
migBtn.Size = UDim2.new(0, 210, 0, 34)
migBtn.Position = UDim2.new(0, 14, 0, 68)
migBtn.BackgroundColor3 = Color3.new(1, 1, 1)
migBtn.TextColor3 = BG_DARK
migBtn.Font = Enum.Font.GothamBold
migBtn.TextSize = 12
migBtn.Text = "Import Roblox Assistant Chat"
addCorner(migBtn, 8)
addDiagonalGradient(migBtn)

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

local aboutPage = createPage("About")
local aboutLbl = Instance.new("TextLabel", aboutPage)
aboutLbl.Size = UDim2.new(1, -4, 0, 100)
aboutLbl.Text = "Nipo v0.7 — Silent Roblox Studio Co-Builder with Canvex Spatial Annotator."
aboutLbl.TextColor3 = TEXT_DIM
aboutLbl.Font = Enum.Font.Gotham
aboutLbl.TextSize = 13
aboutLbl.TextWrapped = true
aboutLbl.BackgroundTransparency = 1
aboutLbl.TextXAlignment = Enum.TextXAlignment.Left

switchTab("Providers")

-- ============================================================================
-- DOCKED MISSION CONTROL DASHBOARD & FLOATING VIEWPORT PILL
-- ============================================================================
local root = Instance.new("Frame", mainWidget)
root.Size = UDim2.new(1, 0, 1, 0)
root.BackgroundColor3 = BG_DARK

local header = Instance.new("Frame", root)
header.Size = UDim2.new(1, 0, 0, 38)
header.BackgroundTransparency = 1

local headerTitle = Instance.new("TextLabel", header)
headerTitle.Size = UDim2.new(1, -90, 1, 0)
headerTitle.Position = UDim2.new(0, 14, 0, 0)
headerTitle.Text = "ready to build..."
headerTitle.TextColor3 = TEXT_WHITE
headerTitle.Font = Enum.Font.GothamMedium
headerTitle.TextSize = 13
headerTitle.BackgroundTransparency = 1
headerTitle.TextXAlignment = Enum.TextXAlignment.Left

local undockBtn = Instance.new("ImageButton", header)
undockBtn.Size = UDim2.new(0, 18, 0, 18)
undockBtn.Position = UDim2.new(1, -56, 0.5, -9)
undockBtn.BackgroundTransparency = 1
undockBtn.Image = Icons.Undock
undockBtn.ImageColor3 = CANVEX_IDLE

local gearBtn = Instance.new("ImageButton", header)
gearBtn.Size = UDim2.new(0, 20, 0, 20)
gearBtn.Position = UDim2.new(1, -30, 0.5, -10)
gearBtn.BackgroundTransparency = 1
gearBtn.Image = Icons.Gear
gearBtn.ImageColor3 = CANVEX_IDLE
gearBtn.MouseButton1Click:Connect(function() settingsWidget.Enabled = not settingsWidget.Enabled end)

local mainCard = Instance.new("Frame", root)
mainCard.Size = UDim2.new(1, -16, 1, -46)
mainCard.Position = UDim2.new(0, 8, 0, 38)
mainCard.BackgroundColor3 = BG_DARK
addCorner(mainCard, 18)
addNeonStroke(mainCard, 1.5)

-- Prompt Propositions Bar (1-click ideas)
local propBar = Instance.new("Frame", mainCard)
propBar.Size = UDim2.new(1, -20, 0, 26)
propBar.Position = UDim2.new(0, 10, 0, 8)
propBar.BackgroundTransparency = 1

local propLayout = Instance.new("UIListLayout", propBar)
propLayout.FillDirection = Enum.FillDirection.Horizontal
propLayout.Padding = UDim.new(0, 6)

local feedScroll = Instance.new("ScrollingFrame", mainCard)
feedScroll.Size = UDim2.new(1, -20, 1, -142)
feedScroll.Position = UDim2.new(0, 10, 0, 40)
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
	pill.BackgroundColor3 = Color3.new(1, 1, 1)
	pill.TextColor3 = BG_DARK
	pill.Font = Enum.Font.GothamBold
	pill.TextSize = 12
	pill.Text = "  " .. text .. "  "
	pill.TextWrapped = true
	pill.TextXAlignment = Enum.TextXAlignment.Right
	addCorner(pill, 14)
	addDiagonalGradient(pill)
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

-- Staging Action Bar (Accept, Discard, and 1-Click Playtest)
local stagingBar = Instance.new("Frame", mainCard)
stagingBar.Size = UDim2.new(1, -20, 0, 28)
stagingBar.Position = UDim2.new(0, 10, 1, -104)
stagingBar.BackgroundTransparency = 1
stagingBar.Visible = false

local acceptBtn = Instance.new("TextButton", stagingBar)
acceptBtn.Size = UDim2.new(0.46, 0, 1, 0)
acceptBtn.BackgroundColor3 = Color3.new(1, 1, 1)
acceptBtn.TextColor3 = BG_DARK
acceptBtn.Font = Enum.Font.GothamBold
acceptBtn.TextSize = 11
acceptBtn.Text = "Accept"
addCorner(acceptBtn, 10)
addDiagonalGradient(acceptBtn)

local playBtn = Instance.new("TextButton", stagingBar)
playBtn.Size = UDim2.new(0.25, 0, 1, 0)
playBtn.Position = UDim2.new(0.49, 0, 0, 0)
playBtn.BackgroundColor3 = CARD_BG
playBtn.TextColor3 = NEON_GREEN
playBtn.Font = Enum.Font.GothamBold
playBtn.TextSize = 11
playBtn.Text = "? Test"
addCorner(playBtn, 10)
addDimStroke(playBtn, NEON_GREEN, 1)

local discardBtn = Instance.new("TextButton", stagingBar)
discardBtn.Size = UDim2.new(0.23, 0, 1, 0)
discardBtn.Position = UDim2.new(0.77, 0, 0, 0)
discardBtn.BackgroundColor3 = CARD_BG
discardBtn.TextColor3 = Color3.fromRGB(255, 85, 85)
discardBtn.Font = Enum.Font.GothamBold
discardBtn.TextSize = 11
discardBtn.Text = "Clear"
addCorner(discardBtn, 10)
addDimStroke(discardBtn, Color3.fromRGB(255, 85, 85), 1)

acceptBtn.MouseButton1Click:Connect(function()
	if Builder.acceptStaging() then addStepLog("merged build into Workspace!", false) end
	stagingBar.Visible = false
	headerTitle.Text = "ready to build..."
end)

playBtn.MouseButton1Click:Connect(function()
	if Builder.acceptStaging() then addStepLog("merged & starting playtest...", false) end
	stagingBar.Visible = false
	task.spawn(function()
		pcall(function() StudioTestService:ExecutePlayModeAsync({}) end)
	end)
end)

discardBtn.MouseButton1Click:Connect(function()
	if Builder.discardStaging() then addStepLog("discarded staging build.", true) end
	stagingBar.Visible = false
	headerTitle.Text = "ready to build..."
end)

-- Input Pill (+ button, 3-State White Canvex Button, Neon Send Button)
local inputPill = Instance.new("Frame", mainCard)
inputPill.Size = UDim2.new(1, -16, 0, 68)
inputPill.Position = UDim2.new(0, 8, 1, -76)
inputPill.BackgroundColor3 = BG_DARK
addCorner(inputPill, 18)
addNeonStroke(inputPill, 1.5)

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
plusBtn.ImageColor3 = CANVEX_IDLE

-- 3-State Canvex Button (right next to "+")
local canvexBtn = Instance.new("ImageButton", inputPill)
canvexBtn.Size = UDim2.new(0, 20, 0, 20)
canvexBtn.Position = UDim2.new(0, 38, 1, -30)
canvexBtn.BackgroundTransparency = 1
canvexBtn.Image = Icons.CanvexWhite
canvexBtn.ImageColor3 = CANVEX_OFFLINE

local canvexGrad = addDiagonalGradient(canvexBtn)
canvexGrad.Enabled = false

local function updateCanvexVisual()
	if not helperOnline then
		canvexGrad.Enabled = false
		canvexBtn.ImageColor3 = CANVEX_OFFLINE
	elseif isHoveringCanvex or Canvex.isActive then
		canvexBtn.ImageColor3 = CANVEX_HOVER
		canvexGrad.Enabled = true
	else
		canvexGrad.Enabled = false
		canvexBtn.ImageColor3 = CANVEX_IDLE
	end
end

canvexBtn.MouseEnter:Connect(function()
	isHoveringCanvex = true
	updateCanvexVisual()
end)

canvexBtn.MouseLeave:Connect(function()
	isHoveringCanvex = false
	updateCanvexVisual()
end)

local contextBadge = Instance.new("TextLabel", inputPill)
contextBadge.Size = UDim2.new(1, -112, 0, 20)
contextBadge.Position = UDim2.new(0, 64, 1, -30)
contextBadge.BackgroundTransparency = 1
contextBadge.Text = ""
contextBadge.TextColor3 = NEON_GREEN
contextBadge.Font = Enum.Font.Gotham
contextBadge.TextSize = 11
contextBadge.TextXAlignment = Enum.TextXAlignment.Left

canvexBtn.MouseButton1Click:Connect(function()
	if not helperOnline then
		openGuidePopup("Canvex Viewport Annotator")
		return
	end
	Canvex.open(function(opened)
		updateCanvexVisual()
		contextBadge.Text = opened and "canvex active: draw & hit send" or ""
	end)
end)

local sendBtn = Instance.new("ImageButton", inputPill)
sendBtn.Size = UDim2.new(0, 30, 0, 30)
sendBtn.Position = UDim2.new(1, -38, 1, -36)
sendBtn.BackgroundColor3 = Color3.new(1, 1, 1)
sendBtn.Image = Icons.ArrowUp
sendBtn.ImageColor3 = BG_DARK
addCorner(sendBtn, 15)
addDiagonalGradient(sendBtn)

-- Populate Prompt Proposition Chips
local propositions = { "Coin system", "Neon checkpoint", "Speed coil" }
for _, pText in ipairs(propositions) do
	local chip = Instance.new("TextButton", propBar)
	chip.Size = UDim2.new(0, 92, 1, 0)
	chip.BackgroundColor3 = CARD_BG
	chip.Text = pText
	chip.TextColor3 = TEXT_DIM
	chip.Font = Enum.Font.GothamMedium
	chip.TextSize = 10
	addCorner(chip, 10)
	addDimStroke(chip, BORDER_DIM, 1)
	chip.MouseButton1Click:Connect(function()
		inputBox.Text = "Build a working " .. string.lower(pText)
	end)
end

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

-- Undock Floating Pill Mode (CoreGui Draggable Overlay)
local floatingGui = nil
local function toggleUndockPill()
	if floatingGui then
		floatingGui:Destroy()
		floatingGui = nil
		mainWidget.Enabled = true
		return
	end

	mainWidget.Enabled = false
	floatingGui = Instance.new("ScreenGui")
	floatingGui.Name = "NipoFloatingPill"
	floatingGui.IgnoreGuiInset = true
	floatingGui.DisplayOrder = 90
	floatingGui.Parent = CoreGui

	local pill = Instance.new("Frame", floatingGui)
	pill.Size = UDim2.new(0, 320, 0, 74)
	pill.Position = UDim2.new(0, 24, 1, -104)
	pill.BackgroundColor3 = BG_DARK
	pill.Active = true
	pill.Draggable = true
	addCorner(pill, 18)
	addNeonStroke(pill, 1.5)

	local dockBackBtn = Instance.new("TextButton", pill)
	dockBackBtn.Size = UDim2.new(0, 48, 0, 18)
	dockBackBtn.Position = UDim2.new(1, -56, 0, -22)
	dockBackBtn.BackgroundColor3 = CARD_BG
	dockBackBtn.Text = "Dock"
	dockBackBtn.TextColor3 = NEON_GREEN
	dockBackBtn.Font = Enum.Font.GothamBold
	dockBackBtn.TextSize = 10
	addCorner(dockBackBtn, 6)
	addDimStroke(dockBackBtn, NEON_GREEN, 1)
	dockBackBtn.MouseButton1Click:Connect(toggleUndockPill)

	local fBox = Instance.new("TextBox", pill)
	fBox.Size = UDim2.new(1, -56, 0, 48)
	fBox.Position = UDim2.new(0, 14, 0.5, -24)
	fBox.BackgroundTransparency = 1
	fBox.PlaceholderText = "say something to me (drag to move)"
	fBox.PlaceholderColor3 = TEXT_DIM
	fBox.Text = ""
	fBox.TextColor3 = TEXT_WHITE
	fBox.Font = Enum.Font.GothamMedium
	fBox.TextSize = 12
	fBox.TextWrapped = true
	fBox.TextXAlignment = Enum.TextXAlignment.Left

	local fSend = Instance.new("ImageButton", pill)
	fSend.Size = UDim2.new(0, 30, 0, 30)
	fSend.Position = UDim2.new(1, -38, 0.5, -15)
	fSend.BackgroundColor3 = Color3.new(1, 1, 1)
	fSend.Image = Icons.ArrowUp
	fSend.ImageColor3 = BG_DARK
	addCorner(fSend, 15)
	addDiagonalGradient(fSend)

	fSend.MouseButton1Click:Connect(function()
		if fBox.Text ~= "" then
			inputBox.Text = fBox.Text
			fBox.Text = ""
			sendBtn.MouseButton1Click:Fire()
		end
	end)
end

undockBtn.MouseButton1Click:Connect(toggleUndockPill)

-- Prompt Execution (With Canvex Spatial Data + Screenshot Capture!)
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
	headerTitle.Text = string.sub(userPrompt, 1, 24) .. "..."

	addUserBubble(userPrompt)
	addStepLog("okay, i'll first analyze your request...", false)

	local extraNotes = {}
	if attachedContext then
		table.insert(extraNotes, attachedContext)
		attachedContext = nil
	end

	-- Capture Canvex drawing + 3D raycast hits if Canvex is active!
	local canvexImg = nil
	if Canvex.isActive then
		addStepLog("capturing Canvex viewport annotations...", true)
		local spatialSummary, imgB64 = Canvex.captureAndClose(Config.HELPER_URL)
		updateCanvexVisual()
		if spatialSummary ~= "" then
			table.insert(extraNotes, spatialSummary)
		end
		canvexImg = imgB64
	end
	contextBadge.Text = ""

	local fullPrompt = (#extraNotes > 0) and (table.concat(extraNotes, "\n") .. "\n\nRequest: " .. userPrompt) or userPrompt

	local sysPrompt = [[You are Nipo, a silent Roblox Studio builder. Return ONLY a JSON object: {"actions": [...]}.
If Canvex 3D coordinates are provided, position created parts/models near those exact coordinates!
Actions:
1. {"action": "create_model", "name": "ModelName", "parent": "Staging"}
2. {"action": "create_part", "name": "PartName", "parent": "Staging or ModelName", "size": [4, 1, 4], "color": [46, 232, 46], "position": [0, 5, 0], "material": "Neon"}
3. {"action": "create_script", "name": "ScriptName", "parent": "Staging or PartName", "script_type": "Script", "code": "..."}]]

	if customInstructions ~= "" then sysPrompt ..= "\nRules:\n" .. customInstructions end

	task.spawn(function()
		addStepLog("building via " .. prov.name .. "...", true)
		local targetUrl = Config.getFullUrl(prov)

		local ok, res = pcall(function()
			if prov.mode == "cli" then
				return HttpService:PostAsync(targetUrl, HttpService:JSONEncode({
					prompt = fullPrompt,
					image_b64 = canvexImg
				}), Enum.HttpContentType.ApplicationJson)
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
			addStepLog("connection error (check Settings).", false)
		end

		isWorking = false
	end)
end

sendBtn.MouseButton1Click:Connect(runPrompt)
inputBox.FocusLost:Connect(function(enter) if enter then runPrompt() end end)

-- ============================================================================
-- ONBOARDING POPUP (With Exit Button!) & HELPER HEARTBEAT
-- ============================================================================
local onboardBackdrop = Instance.new("Frame", setRoot)
onboardBackdrop.Size = UDim2.new(1, 0, 1, 0)
onboardBackdrop.BackgroundColor3 = Color3.new(0, 0, 0)
onboardBackdrop.BackgroundTransparency = 0.3
onboardBackdrop.Visible = false
onboardBackdrop.ZIndex = 25

local onboardCard = Instance.new("Frame", onboardBackdrop)
onboardCard.Size = UDim2.new(0, 450, 0, 355)
onboardCard.Position = UDim2.new(0.5, -225, 0.5, -177)
onboardCard.BackgroundColor3 = CARD_BG
onboardCard.ZIndex = 26
addCorner(onboardCard, 16)
addNeonStroke(onboardCard, 1.5)

local obTitle = Instance.new("TextLabel", onboardCard)
obTitle.Size = UDim2.new(1, -50, 0, 32)
obTitle.Position = UDim2.new(0, 18, 0, 12)
obTitle.Text = "NipoHelper Connected! What do you want to set up?"
obTitle.TextColor3 = NEON_GREEN
obTitle.Font = Enum.Font.GothamBold
obTitle.TextSize = 14
obTitle.BackgroundTransparency = 1
obTitle.TextXAlignment = Enum.TextXAlignment.Left
obTitle.ZIndex = 27

local obClose = Instance.new("ImageButton", onboardCard)
obClose.Size = UDim2.new(0, 20, 0, 20)
obClose.Position = UDim2.new(1, -32, 0, 16)
obClose.BackgroundTransparency = 1
obClose.Image = Icons.Close
obClose.ImageColor3 = CANVEX_IDLE
obClose.ZIndex = 27
obClose.MouseButton1Click:Connect(function() onboardBackdrop.Visible = false end)

local obOptions = {
	{
		title = "1. Migrate Roblox Assistant Chat",
		desc = "Scan and import old Roblox Studio AI conversations into Nipo.",
		action = function() onboardBackdrop.Visible = false; switchTab("Migration") end
	},
	{
		title = "2. Use OpenCode CLI (Free — No API Key)",
		desc = "Connect Nipo directly to local OpenCode free coding models.",
		action = function()
			currentProvider = "OpenCodeCLI"
			plugin:SetSetting("NipoProvider", currentProvider)
			refreshBadges()
			onboardBackdrop.Visible = false
			settingsWidget.Enabled = false
			mainWidget.Enabled = true
		end
	},
	{
		title = "3. Connect Claude Code / Codex CLI (Existing Plan)",
		desc = "Use your ChatGPT Plus/Pro or Claude Pro subscription.",
		action = function() onboardBackdrop.Visible = false; switchTab("Providers") end
	}
}

for i, opt in ipairs(obOptions) do
	local row = Instance.new("TextButton", onboardCard)
	row.Size = UDim2.new(1, -36, 0, 56)
	row.Position = UDim2.new(0, 18, 0, 48 + (i - 1) * 64)
	row.BackgroundColor3 = INPUT_BG
	row.Text = ""
	row.ZIndex = 27
	addCorner(row, 10)
	addDimStroke(row, BORDER_DIM, 1)

	local rt = Instance.new("TextLabel", row)
	rt.Size = UDim2.new(1, -24, 0, 22)
	rt.Position = UDim2.new(0, 12, 0, 6)
	rt.Text = opt.title
	rt.TextColor3 = TEXT_WHITE
	rt.Font = Enum.Font.GothamBold
	rt.TextSize = 12
	rt.BackgroundTransparency = 1
	rt.TextXAlignment = Enum.TextXAlignment.Left
	rt.ZIndex = 28

	local rd = Instance.new("TextLabel", row)
	rd.Size = UDim2.new(1, -24, 0, 20)
	rd.Position = UDim2.new(0, 12, 0, 28)
	rd.Text = opt.desc
	rd.TextColor3 = TEXT_DIM
	rd.Font = Enum.Font.Gotham
	rd.TextSize = 11
	rd.BackgroundTransparency = 1
	rd.TextXAlignment = Enum.TextXAlignment.Left
	rd.ZIndex = 28

	row.MouseButton1Click:Connect(opt.action)
end

-- Dedicated Exit Button (for users who only installed NipoHelper for Canvex!)
local obExitBtn = Instance.new("TextButton", onboardCard)
obExitBtn.Size = UDim2.new(1, -36, 0, 36)
obExitBtn.Position = UDim2.new(0, 18, 1, -50)
obExitBtn.BackgroundColor3 = Color3.new(1, 1, 1)
obExitBtn.TextColor3 = BG_DARK
obExitBtn.Font = Enum.Font.GothamBold
obExitBtn.TextSize = 13
obExitBtn.Text = "Exit Setup (Ready for Canvex & Building)"
obExitBtn.ZIndex = 27
addCorner(obExitBtn, 10)
addDiagonalGradient(obExitBtn)
obExitBtn.MouseButton1Click:Connect(function()
	onboardBackdrop.Visible = false
	settingsWidget.Enabled = false
	mainWidget.Enabled = true
end)

-- Heartbeat Loop (Updates 3-state Canvex icon color & detects NipoHelper launch)
task.spawn(function()
	while true do
		local ok, data = checkHelperHealth()
		updateCanvexVisual()
		if ok and data and data.trigger_onboarding then
			mainWidget.Enabled = true
			settingsWidget.Enabled = true
			onboardBackdrop.Visible = true
		end
		task.wait(2)
	end
end)
