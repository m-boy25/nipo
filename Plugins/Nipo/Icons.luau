local Icons = {
	Gear        = "rbxassetid://6031280882",
	Search      = "rbxassetid://6031154871",
	Plus        = "rbxassetid://6035047409",
	ArrowUp     = "rbxassetid://6031094670",
	Cube        = "rbxassetid://6034287594",
	File        = "rbxassetid://6031068421",
	Info        = "rbxassetid://6026568227",
	Check       = "rbxassetid://6031094667",
	Close       = "rbxassetid://6031094678",
	Terminal    = "rbxassetid://6034281909",
	Undock      = "rbxassetid://6031094687",
	Play        = "rbxassetid://6026663699",

	-- Paste your white Canvex icon Asset ID here:
	CanvexWhite = "rbxassetid://129008507850346"
}

function Icons.create(parent, iconId, size, color)
	local img = Instance.new("ImageLabel")
	img.Size = UDim2.new(0, size, 0, size)
	img.BackgroundTransparency = 1
	img.Image = iconId
	img.ImageColor3 = color or Color3.fromRGB(255, 255, 255)
	img.ScaleType = Enum.ScaleType.Fit
	img.Parent = parent
	return img
end

return Icons
