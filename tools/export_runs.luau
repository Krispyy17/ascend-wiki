-- Run logs straight from Studio, no Open Cloud key: paste into the MCP execute_luau tool (Edit), save what it returns
-- to a file and merge it with `python tools/runs.py --merge <file>`. Fill SKIP with the keys data/runs.json already has
-- (`python tools/runs.py --keys` prints them as a Luau list) and run it again while Left is above 0.
local HttpService = game:GetService("HttpService")
local Store = game:GetService("DataStoreService"):GetDataStore("RunLogs")

local SKIP = {}
local MOST = 40

local Skip = {}
for _, Key in SKIP do
	Skip[Key] = true
end

local Keys = {}
local Pages = Store:ListKeysAsync(nil, 100)
while true do
	for _, Item in Pages:GetCurrentPage() do
		if not Skip[Item.KeyName] then
			table.insert(Keys, Item.KeyName)
		end
	end
	if Pages.IsFinished then
		break
	end
	Pages:AdvanceToNextPageAsync()
end

local Runs = {}
for Index = 1, math.min(#Keys, MOST) do
	local Ok, Value = pcall(Store.GetAsync, Store, Keys[Index])
	if Ok and type(Value) == "table" and Value.Key then
		table.insert(Runs, Value)
	end
end
return HttpService:JSONEncode({ Runs = Runs, Left = math.max(#Keys - MOST, 0) })
