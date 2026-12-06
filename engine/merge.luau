--!nocheck
-- Backlot birleştirme motoru (Lune): buluttan indirilen place dosyasında yalnız Rojo'nun yönettiği düğümleri
-- (proje dosyasındaki "$path" düğümleri) rojo build çıktısıyla değiştirir. Harita, Lighting, Terrain'e dokunmaz.
--   lune run merge.luau <place.rbxl> <kod.rbxl> <proje.json> <çıktı.rbxl | -> <rapor.json>
-- Çıktı "-" ise dosya yazılmaz (yalnız rapor: ne değişecek).
-- Rojo kuralları: "$path" düğümü bütünüyle değişir; yalnız "$className" düğümü varsa korunur, yoksa oluşturulur,
-- "$properties" uygulanır, bilinmeyen çocukları kalır.
local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")
local serde = require("@lune/serde")

local placePath, codePath, projectPath, outPath, reportPath = table.unpack(process.args)
assert(placePath and codePath and projectPath and outPath and reportPath, "usage: merge.luau <place> <code> <project> <out|-> <report>")

local place = roblox.deserializePlace(fs.readFile(placePath))
local code = roblox.deserializePlace(fs.readFile(codePath))
local project = serde.decode("json", fs.readFile(projectPath))

local SCRIPT_CLASSES = { Script = true, LocalScript = true, ModuleScript = true }

local function norm(source: string): string
	return (string.gsub(source, "\r\n", "\n"))
end

-- Bir alt ağaçtaki script'ler: göreli yol -> kaynak (aynı adlı kardeşler "#2" ile ayrılır)
local function collectScripts(root, prefix: string, into)
	local function visit(inst, path: string)
		if SCRIPT_CLASSES[inst.ClassName] then
			local key = path
			local n = 1
			while into[key] ~= nil do
				n += 1
				key = path .. "#" .. n
			end
			into[key] = norm(inst.Source)
		end
		for _, child in inst:GetChildren() do
			visit(child, path .. "/" .. child.Name)
		end
	end
	visit(root, prefix)
end

local function countClasses(root, into, skip)
	for _, child in root:GetChildren() do
		if not skip[child] then
			into[child.ClassName] = (into[child.ClassName] or 0) + 1
			countClasses(child, into, skip)
		end
	end
end

local report = {
	managed = {}, -- { path, existed, scriptsBefore, scriptsAfter }
	created = {}, -- oluşturulan "$className" düğümleri
	properties = {}, -- uygulanan "$properties"
	duplicatesRemoved = {},
	scripts = { added = {}, removed = {}, changed = {}, unchanged = 0 },
	warnings = {},
}

local before, after = {}, {}
local replacements = {} -- { parent, name, source, path }

local function isLeafNode(node): boolean
	for key in node do
		if string.sub(key, 1, 1) ~= "$" then
			return false
		end
	end
	return true
end

-- Yürüyüş: hedef (place) ve kaynak (rojo build) aynı proje ağacıyla birlikte gezilir
local KNOWN = { ["$className"] = true, ["$path"] = true, ["$properties"] = true, ["$ignoreUnknownInstances"] = true }

local function walk(node, target, source, path: string, depth: number)
	-- Desteklenmeyen proje anahtarı sessizce atlanmaz, raporda uyarı olur
	for key, value in node do
		if string.sub(key, 1, 1) == "$" and not KNOWN[key] then
			table.insert(report.warnings, path .. ": " .. key .. " is not applied by the merge")
		elseif key == "$ignoreUnknownInstances" and value == false and node["$path"] == nil then
			table.insert(report.warnings, path .. ": $ignoreUnknownInstances = false is not applied (unknown instances are kept)")
		end
	end
	for key, childNode in node do
		if string.sub(key, 1, 1) == "$" or type(childNode) ~= "table" then
			continue
		end
		local childPath = path .. "/" .. key
		local sourceChild = source and source:FindFirstChild(key)
		if childNode["$path"] ~= nil then
			if not sourceChild then
				table.insert(report.warnings, childPath .. ": missing from the rojo build output, skipped")
				continue
			end
			table.insert(replacements, { parent = target, name = key, source = sourceChild, path = childPath })
		else
			local targetChild = target:FindFirstChild(key)
			-- "$className" yoksa Rojo sınıfı addan çıkarır (servis, StarterPlayerScripts...): var olan öğenin sınıfı kabul edilir
			local className = childNode["$className"]
				or (if targetChild then targetChild.ClassName elseif depth == 0 or string.sub(key, 1, 7) == "Starter" then key else "Folder")
			if not targetChild then
				if depth == 0 then
					targetChild = place:GetService(className)
				else
					targetChild = roblox.Instance.new(className)
					targetChild.Name = key
					targetChild.Parent = target
				end
				table.insert(report.created, childPath .. " (" .. className .. ")")
			elseif targetChild.ClassName ~= className and depth > 0 then
				-- Sınıfı değişen yaprak (ör. RemoteEvent -> RemoteFunction): yenisiyle değişir
				if isLeafNode(childNode) then
					targetChild:Destroy()
					targetChild = roblox.Instance.new(className)
					targetChild.Name = key
					targetChild.Parent = target
					table.insert(report.created, childPath .. " (" .. className .. ", class changed)")
				else
					table.insert(report.warnings, childPath .. ": class is " .. targetChild.ClassName .. ", project says " .. className)
				end
			end
			if childNode["$properties"] and sourceChild then
				for prop in childNode["$properties"] do
					local ok, err = pcall(function()
						targetChild[prop] = sourceChild[prop]
					end)
					if ok then
						table.insert(report.properties, childPath .. "." .. prop)
					else
						table.insert(report.warnings, childPath .. "." .. prop .. ": " .. tostring(err))
					end
				end
			end
			walk(childNode, targetChild, sourceChild, childPath, depth + 1)
		end
	end
end

walk(project.tree, place, code, "", 0)

-- Yönetilen düğümlerin dışında kalan her şeyin sınıf sayımı (önce / sonra aynı kalmalı)
local skipBefore = {}
for _, r in replacements do
	for _, child in r.parent:GetChildren() do
		if child.Name == r.name then
			skipBefore[child] = true
		end
	end
end
local outsideBefore = {}
countClasses(place, outsideBefore, skipBefore)

local skipAfter = {}
for _, r in replacements do
	local existing = {}
	for _, child in r.parent:GetChildren() do
		if child.Name == r.name then
			table.insert(existing, child)
		end
	end
	local entry = { path = r.path, existed = #existing > 0 }
	local countBefore = 0
	for _, old in existing do
		local scripts = {}
		collectScripts(old, r.path, scripts)
		for key, src in scripts do
			if before[key] == nil then
				before[key] = src
			end
			countBefore += 1
		end
	end
	if #existing > 1 then
		table.insert(report.duplicatesRemoved, r.path .. " x" .. #existing)
	end
	for _, old in existing do
		old:Destroy()
	end
	local fresh = r.source:Clone()
	fresh.Parent = r.parent
	skipAfter[fresh] = true
	local scripts = {}
	collectScripts(fresh, r.path, scripts)
	local countAfter = 0
	for key, src in scripts do
		after[key] = src
		countAfter += 1
	end
	entry.scriptsBefore = countBefore
	entry.scriptsAfter = countAfter
	table.insert(report.managed, entry)
end

local outsideAfter = {}
countClasses(place, outsideAfter, skipAfter)

-- Dışarıdaki fark: yalnız "created" düğümleri olmalı
local outsideDiff = {}
for class, n in outsideAfter do
	if (outsideBefore[class] or 0) ~= n then
		outsideDiff[class] = { before = outsideBefore[class] or 0, after = n }
	end
end
for class, n in outsideBefore do
	if outsideAfter[class] == nil then
		outsideDiff[class] = { before = n, after = 0 }
	end
end
report.outsideDiff = outsideDiff
local total = 0
for _, n in outsideAfter do
	total += n
end
report.outsideInstances = total

for key, src in after do
	if before[key] == nil then
		table.insert(report.scripts.added, key)
	elseif before[key] ~= src then
		table.insert(report.scripts.changed, key)
	else
		report.scripts.unchanged += 1
	end
end
for key in before do
	if after[key] == nil then
		table.insert(report.scripts.removed, key)
	end
end
table.sort(report.scripts.added)
table.sort(report.scripts.changed)
table.sort(report.scripts.removed)

if outPath ~= "-" then
	fs.writeFile(outPath, roblox.serializePlace(place))
	report.written = true
end
fs.writeFile(reportPath, serde.encode("json", report, true))
