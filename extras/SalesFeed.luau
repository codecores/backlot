--!strict
-- Backlot live sales feed. Roblox does not expose sale history to API keys, so the game reports each completed sale
-- itself: one entry in a MemoryStore sorted map, which Backlot reads through Open Cloud every 15 seconds
-- (key scope: memory-store.sorted-map read). Entries expire on their own after EXPIRY.
--
-- Rules this module keeps:
--   * it never delays or breaks a purchase (separate thread + pcall);
--   * the same receipt written twice lands on the same key (one record);
--   * Studio test purchases are flagged and ignored by Backlot.
-- Only sales completed on a game server are reported; a game pass bought on the website never reaches the game.
--
-- Setup: see docs/live-sales.md. Put this in ServerScriptService and call SalesFeed.record from the two places below.
local MarketplaceService = game:GetService("MarketplaceService")
local MemoryStoreService = game:GetService("MemoryStoreService")
local RunService = game:GetService("RunService")

local SalesFeed = {}

SalesFeed.MAP_NAME = "BacklotSales" -- must match "Live sales list" in Backlot's game settings
local EXPIRY = 14 * 86400

local map = MemoryStoreService:GetSortedMap(SalesFeed.MAP_NAME)

export type Kind = "product" | "pass" | "ad"

-- kind: "product" (developer product paid with Robux), "pass" (game pass),
--       "ad" (a product granted by a rewarded video ad: counted, never added to revenue)
-- id: developer product id or game pass id.  sku: your own name for it (shown if the product name cannot be read).
-- price: Robux paid; leave nil for a game pass and the price is asked from Roblox.
-- uniqueId: the receipt's PurchaseId, so a retried receipt is stored once.
function SalesFeed.record(player: Player, kind: Kind, id: number, sku: string, price: number?, uniqueId: string?)
	local userId = player.UserId
	task.spawn(function()
		local ok, err = pcall(function()
			local robux = price
			if robux == nil and kind == "pass" then
				local info = MarketplaceService:GetProductInfo(id, Enum.InfoType.GamePass)
				robux = if info then info.PriceInRobux else nil
			end
			local now = DateTime.now().UnixTimestampMillis
			local key = if uniqueId then `{kind}_{uniqueId}` else `{kind}_{userId}_{id}_{now}`
			map:SetAsync(key, {
				t = now,
				u = userId,
				k = kind,
				id = id,
				s = sku,
				p = robux or 0,
				pl = game.PlaceId,
				st = if RunService:IsStudio() then true else nil,
			}, EXPIRY, now)
		end)
		if not ok then
			warn("[SalesFeed] could not record sale:", kind, id, err)
		end
	end)
end

return SalesFeed
