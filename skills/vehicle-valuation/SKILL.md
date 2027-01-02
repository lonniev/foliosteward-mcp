---
name: vehicle-valuation
description: Look up what a vehicle is worth from its VIN, mileage, and condition, then record the market value on the asset.
---

# Vehicle Valuation

You do the looking up, with your own web search or browser. FolioSteward keeps the result. A price guide gives an estimate, not an appraisal.

## Gather the facts

1. Call `foliosteward_list_assets` with the `office_id`, then `foliosteward_get_asset` with the vehicle's `asset_id`. Take the VIN from `identifiers`. If there is none, follow the `asset-from-title` playbook first.
2. Get the trim. A VIN fixes the year, model, engine, and usually the trim. Decode it with the free NHTSA decoder at `https://vpic.nhtsa.dot.gov/api/vins/decodevinvalues/<VIN>?format=json`, and confirm the trim with the steward when the decoder leaves it blank. A wrong trim can move the value by thousands of dollars.
3. Ask the steward for today's odometer reading. If they do not have it, use `latest_usage` from `foliosteward_get_asset`, the reading from the newest service record, and say what day it was read. The reading on a title is from the day it was titled. Do not estimate one.
4. Ask for the condition: excellent, very good, good, fair, or poor. Use the steward's word. Guides name these grades differently: Edmunds uses outstanding, clean, average, and rough.
5. Ask for the ZIP code only if the guide needs one.

Give a guide the VIN, mileage, condition, and ZIP code, and nothing else. Leave out the owner's name, the address, and the title number.

## Look it up

6. Read at least two price guides for that year, trim, mileage, and condition: Kelley Blue Book, Edmunds, or J.D. Power. Note the private-party, trade-in, and dealer retail figures, the mileage each one assumes, and the date.
7. Use the private-party figure as the market value: it is what the owner could sell the vehicle for. Use trade-in or dealer retail only when the steward asks for it.
8. If a guide assumes typical mileage and the vehicle's is well below or above it, enter the real mileage in the guide's own calculator. If you cannot, find three or more listings of the same year and trim near the real mileage, and say how you adjusted. Asking prices run above selling prices.
9. If the guides disagree, report both and record the range. Never average in a figure for another trim or grade without saying so.
10. If you cannot reach a guide, say so and stop. Never supply a value from memory.

## Record it

11. Call `foliosteward_record_valuation` with `office_id`, the asset's `ref` as `subject_ref`, `value_usd`, `kind` "market_estimate", `source` naming the guide and the figure, such as "Kelley Blue Book, private party", and `as_of` as YYYY-MM-DD. Add `condition`, `usage_reading` and `usage_unit` when the value assumes a known reading, and `low_usd` and `high_usd` for the range. When you used listings, give each in `comparables`: `label` (year and trim), `price_usd`, `basis` ("sold" or "asking"), `on`, `detail` (mileage and place), `source`, and its `url`. Use `notes` only to explain an adjustment.
12. Call `foliosteward_save_asset` with `office_id`, `asset_id`, the asset's current `name`, `estimated_value_usd`, `valuation_source`, and `valuation_as_of`, so the folio shows the new value. Everything you omit stays as it is.
13. Tell the steward the value, the range, the guides, the mileage and condition they assume, and anything you could not confirm.

Each valuation is a new row, so the history stays. Repeat this yearly, or before a sale, a claim, or an insurance renewal.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
