---
name: equipment-valuation
description: Estimate what a tractor, implement, or other equipment is worth from comparable listings, then record the market value on each asset.
---

# Equipment Valuation

Use this for a machine that has no VIN and no consumer price guide: a tractor, its implements, a mower, a trailer, a generator. For a car or a truck, follow `vehicle-valuation`. You do the looking up, with your own web search or browser. FolioSteward keeps the result. The figure is an estimate, not an appraisal.

## Gather the facts

1. Call `foliosteward_list_assets` with the `office_id`, then `foliosteward_get_asset` with the machine's `asset_id`. Its implements are the assets that share a tag with it, so list again with that tag. If you are not sure which belong, ask the steward. Value each one as its own asset.
2. Take the full model number of each. A suffix can name another machine or transmission.
3. Ask the steward for the hour meter reading and the condition: excellent, very good, good, fair, or poor. `latest_usage` holds the newest reading from a service record. If you have neither, go on with a stated assumption, and say so in `notes`.

Search by model, year, and hours. Leave out the serial number, the owner's name, and the address.

## Look it up

4. Find at least three comparable listings for the machine, close in year and hours. For each, note the year, hours, price, place, and everything included. Open the listing: a mower deck, a backhoe, or a cab changes the price.
5. Prefer a sold price to an asking price. Many auction pages hide the sold price, so never read a bid date as a sale. eBay does not allow bots to read its pages without permission: ask the steward to look at eBay's sold listings and give you the prices.
6. Dealer asking prices run above private sale prices. Take 10 to 15 percent off for a private sale, and say that you did. This is a rule of thumb.
7. For an implement with few used listings, bound it: a new one sets the ceiling, and a used one of a similar model shows the discount. Say that no direct match was found.
8. Do not use a value site that only depreciates the list price, or that gives no source for its figures.
9. If you cannot find comparable prices, say so and stop. Never supply a value from memory.

## Do not count anything twice

10. Listings often price a tractor with its loader. When the loader is its own asset, work out the pair first, then the loader, and record the machine as the difference. Say so in the `notes` of both.
11. Leave out any part that has no asset of its own, such as a fitting kit, or name it in the `notes` of the asset that carries it.

## Record it

12. For each asset, call `foliosteward_record_valuation` with `office_id`, the asset's `ref` as `subject_ref`, `value_usd`, `low_usd`, `high_usd`, `kind` "market_estimate", `source` naming the kind of prices used, and `as_of` as YYYY-MM-DD. Give `comparables`, one entry for each listing: `label` (year and model), `price_usd`, `basis` ("sold" or "asking"), `on`, `detail` (hours, place, what is included), `source`, and its `url`. Put every assumption in `notes`. Give `condition`, and `usage_reading` with `usage_unit` "hours", only when the steward or a service record supplied them.
13. Call `foliosteward_save_asset` with `office_id`, `asset_id`, the asset's current `name`, `estimated_value_usd`, `valuation_source`, and `valuation_as_of`, so the folio shows the new value. Everything you omit stays as it is.
14. Tell the steward each value and range, the total, what you assumed, and which figure is the least certain.

Each valuation is a new row, so the history stays. Record a new one when the steward gives the hours, and before a sale, a claim, or an insurance renewal.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
