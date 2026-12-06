# Live sales

Out of the box Backlot shows **daily revenue from Roblox analytics** (net Robux per day, split by source, device and
country). That needs nothing in your game, only an API key with `universe.analytics: read`. Roblox publishes those
numbers about two days late and never per product.

To see **each sale as it happens** (product, price, map, a notification with sound) the game has to report its own
sales, because Roblox does not give sale history to API keys. That is what `extras/SalesFeed.luau` does.

## Setup

1. Copy `extras/SalesFeed.luau` into your game's server code (ServerScriptService).
2. Developer products: in your `ProcessReceipt` handler, after the grant succeeded:

   ```lua
   local rewardedAd = receipt.ProductPurchaseChannel == Enum.ProductPurchaseChannel.AdReward
   if rewardedAd then
       SalesFeed.record(player, "ad", receipt.ProductId, sku, 0, receipt.PurchaseId)
   else
       SalesFeed.record(player, "product", receipt.ProductId, sku, receipt.CurrencySpent, receipt.PurchaseId)
   end
   ```

3. Game passes:

   ```lua
   MarketplaceService.PromptGamePassPurchaseFinished:Connect(function(player, passId, purchased)
       if purchased then
           SalesFeed.record(player, "pass", passId, "Pass_" .. passId)
       end
   end)
   ```

4. Publish the game. Servers that were already running keep the old code until they restart.
5. In Backlot: Settings > Games > Edit > **Live sales list** = `BacklotSales` (the module's `MAP_NAME`).
6. Add an API key with `memory-store.sorted-map: read` for that experience.

## Fill in the history

The feed starts with the first sale after you publish the module. To add the sales from before that:

1. In Creator Hub open **Finances > Transactions** (the *Virtual* tab).
2. Pick the date range and press the **download** button at the top right of the list. Roblox saves a CSV file.
3. In Backlot open **Revenue** > **Import sales export** and choose that file.

Backlot merges the two sources: a sale that is in both the export and the live feed is counted once. You only need to do
this once; after that the live feed keeps the record complete while Backlot is running.

## What to expect

- Studio's MemoryStore is separate from production: a test purchase in Studio never shows up. The first real sale
  after publishing is the end-to-end test.
- Only sales completed on a game server are reported. A game pass bought on the website is missing here (it is still
  in the daily analytics total).
- Entries live in MemoryStore for 14 days; Backlot keeps its own permanent copy on your computer while it runs. If the
  app stays closed for more than 14 days, the sales in between are only in the daily totals.
- Earnings are computed the way Roblox pays them: 70% of the price, rounded for game passes and rounded up for
  developer products, from the list price.
- Rewarded-ad grants are counted ("ads watched today") but carry no revenue: Roblox does not report ad earnings per view.
