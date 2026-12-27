local ServerStorage = game:GetService("ServerStorage")
local ChangeHistoryService = game:GetService("ChangeHistoryService")

local Builder = {}

function Builder.getStagingFolder()
	local folder = ServerStorage:FindFirstChild("_NipoStaging")
	if not folder then
		folder = Instance.new("Folder")
		folder.Name = "_NipoStaging"
		folder.Parent = ServerStorage
	end
	return folder
end

function Builder.executeActions(actions, logCallback)
	local staging = Builder.getStagingFolder()
	local createdMap = { ["Staging"] = staging }

	for _, item in ipairs(actions) do
		local targetParent = createdMap[item.parent] or staging

		if item.action == "create_model" then
			local m = Instance.new("Model")
			m.Name = item.name or "NipoModel"
			m.Parent = targetParent
			createdMap[m.Name] = m
			logCallback("generated model: " .. m.Name, true)

		elseif item.action == "create_part" then
			local p = Instance.new("Part")
			p.Name = item.name or "NipoPart"
			p.Size = Vector3.new(unpack(item.size or {4, 1, 4}))
			p.Position = Vector3.new(unpack(item.position or {0, 5, 0}))
			local c = item.color or {46, 232, 46}
			p.Color = Color3.fromRGB(c[1], c[2], c[3])
			if item.material and Enum.Material[item.material] then
				p.Material = Enum.Material[item.material]
			end
			p.Anchored = true
			p.Parent = targetParent
			createdMap[p.Name] = p
			logCallback("generated part: " .. p.Name, true)

		elseif item.action == "create_script" then
			local s = Instance.new(item.script_type or "Script")
			s.Name = item.name or "NipoScript"
			s.Source = item.code or ""
			s.Parent = targetParent
			createdMap[s.Name] = s
			logCallback("generated script: " .. s.Name, true)
		end
	end

	ChangeHistoryService:SetWaypoint("Nipo Build")
end

function Builder.acceptStaging()
	local staging = ServerStorage:FindFirstChild("_NipoStaging")
	if not staging then return false end
	for _, child in ipairs(staging:GetChildren()) do
		child.Parent = workspace
	end
	staging:Destroy()
	ChangeHistoryService:SetWaypoint("Nipo Accepted Build")
	return true
end

function Builder.discardStaging()
	local staging = ServerStorage:FindFirstChild("_NipoStaging")
	if staging then
		staging:Destroy()
		return true
	end
	return false
end

return Builder
