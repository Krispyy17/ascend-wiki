-- Ascend wiki exporter: run in Studio (Edit) through the MCP execute_luau tool; returns compact JSON of the game's
-- config data. Modules are loaded fresh with loadstring (require caches stale copies in Edit). SKIP: heavy keys that
-- are animation or presentation data, never shown on the wiki. Paste the result into data/game.json (build.py).
local HttpService = game:GetService("HttpService")
local Services = game.ReplicatedStorage.SharedServices

local SKIP = {
	Motion = true, Clips = true, Poses = true, Pose = true, Hold = true, Reload = true, Recoil = true, Bolt = true,
	Effects = true, Sounds = true, Summon = true, Rig = true, Gait = true, Layout = true, Parts = true, Look = false,
}
local MAX_DEPTH = 5

local Cache = {}
local function Load(Module: ModuleScript)
	if Cache[Module] ~= nil then
		return Cache[Module]
	end
	local Fn = assert(loadstring(Module.Source, Module:GetFullName()))
	setfenv(Fn, setmetatable({ script = Module, require = Load }, { __index = getfenv(1) }))
	local Ok, Result = pcall(Fn)
	Cache[Module] = if Ok then Result else false
	return Cache[Module]
end

local function Round(Value: number): number
	return math.round(Value * 1000) / 1000
end

local Clean
local function CleanTable(Value, Depth: number)
	if Depth > MAX_DEPTH then
		return nil
	end
	local Out = {}
	local IsArray = #Value > 0
	for Key, Item in Value do
		if not (type(Key) == "string" and SKIP[Key]) then
			local Cleaned = Clean(Item, Depth + 1)
			if Cleaned ~= nil then
				if IsArray and type(Key) == "number" then
					table.insert(Out, Cleaned)
				else
					Out[tostring(Key)] = Cleaned
				end
			end
		end
	end
	return Out
end

Clean = function(Value, Depth: number)
	local Kind = typeof(Value)
	if Kind == "number" then
		return if Value ~= Value or math.abs(Value) == math.huge then tostring(Value) else Round(Value)
	elseif Kind == "string" or Kind == "boolean" then
		return Value
	elseif Kind == "Color3" then
		return "#" .. Value:ToHex()
	elseif Kind == "Vector3" then
		return { Round(Value.X), Round(Value.Y), Round(Value.Z) }
	elseif Kind == "NumberRange" then
		return { Round(Value.Min), Round(Value.Max) }
	elseif Kind == "EnumItem" then
		return Value.Name
	elseif Kind == "table" then
		return CleanTable(Value, Depth)
	end
	return nil
end

-- Every config module in Container, keyed by module name. With NestKey, modules in subfolders count too and get the
-- subfolder's name under NestKey (HammerConfigs/AK47/SplitShot -> Gun = "AK47").
local function AddModules(Out, Container: Instance, NestKey: string?, Nest: string?)
	for _, Child in Container:GetChildren() do
		if Child:IsA("ModuleScript") then
			local Data = Load(Child)
			if type(Data) == "table" then
				local Cleaned = Clean(Data, 0)
				if NestKey and Nest then
					Cleaned[NestKey] = Nest
				end
				Out[Child.Name] = Cleaned
			end
		elseif Child:IsA("Folder") and NestKey then
			AddModules(Out, Child, NestKey, Child.Name)
		end
	end
end

local function Folder(Service: string, Kind: string, NestKey: string?)
	local Found = Services[Service].Shared.Configs:FindFirstChild(Kind)
	local Out = {}
	if Found then
		AddModules(Out, Found, NestKey, nil)
	end
	return Out
end

local function Pick(Module: ModuleScript, Keys: { string })
	local Data = Load(Module)
	local Out = {}
	for _, Key in Keys do
		Out[Key] = Clean(Data[Key], 0)
	end
	return Out
end

local Data = {
	Exported = os.date("!%Y-%m-%d %H:%M UTC"),
	Engines = Folder("BuildService", "EngineConfigs"),
	Relics = Folder("BuildService", "RelicConfigs"),
	Events = Folder("BuildService", "EventConfigs"),
	Hammer = Folder("BuildService", "HammerConfigs", "Gun"),
	Throws = Folder("BuildService", "ThrowConfigs"),
	Keywords = Folder("BuildService", "KeywordConfigs"),
	Enemies = Folder("EnemyService", "EnemyConfigs"),
	Variants = Folder("EnemyService", "VariantConfigs"),
	Affixes = Folder("EnemyService", "AffixConfigs"),
	Statuses = Folder("EnemyService", "StatusConfigs"),
	Weapons = Folder("WeaponService", "WeaponConfigs"),
	Kinds = Folder("RoomService", "KindConfigs"),
	Encounters = Folder("RoomService", "EncounterConfigs"),
	Rewards = Folder("RoomService", "RewardConfigs"),
	Scaling = Folder("RoomService", "ScalingConfigs"),
	Items = Folder("ShopService", "ItemConfigs"),
	Shops = Folder("ShopService", "ShopConfigs"),
	Ascension = Folder("AscensionService", "AscensionConfigs"),
	Build = Pick(Services.BuildService.Shared.Constants, {
		"SLOTS", "FAMILIES", "RARITY_ORDER", "RARITIES", "LEVEL_STEP", "CHOICES", "COLORS",
		"DASH_CHARGES", "CHARGE_TIME", "BURN_TICK", "ARMOR_CAP", "RIDER_DEPTH", "REST_HEAL", "HIT_PERCENT",
	}),
	Enemy = Pick(Services.EnemyService.Shared.Constants, { "CHILL" }),
	Weapon = Pick(Services.WeaponService.Shared.Constants, { "DEFAULT_WEAPON" }),
	Room = Pick(Services.RoomService.Shared.Constants, { "ICON_GLOW_SCALE" }),
}

local Rooms = {}
for _, Module in Services.RoomService.Shared.Configs.RoomConfigs:GetChildren() do
	local Room = Load(Module)
	if type(Room) == "table" then
		Rooms[Module.Name] = { Kinds = Clean(Room.Kinds, 0), Kind = Clean(Room.Kind, 0), Size = Clean(Room.Size, 0), Bosses = Clean(Room.Bosses, 0) }
	end
end
Data.Rooms = Rooms

local Husk = game.ReplicatedStorage.Assets.Enemies.Husk
local Body = {}
for _, Part in Husk:GetChildren() do
	if Part:IsA("BasePart") and Part.Transparency < 1 then
		local Offset = Husk.HumanoidRootPart.CFrame:ToObjectSpace(Part.CFrame)
		Body[Part.Name] = {
			Size = Clean(Part.Size, 0),
			Position = Clean(Offset.Position, 0),
			Color = Clean(Part.Color, 0),
			Neon = Part.Material == Enum.Material.Neon,
		}
	end
end
Data.Body = Body

return HttpService:JSONEncode(Data)
