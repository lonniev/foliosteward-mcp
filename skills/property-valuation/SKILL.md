---
name: property-valuation
description: Estimate what a house or land would sell for from recorded sales nearby, then record the value with the sales it rests on.
---

# Property Valuation

You do the looking up, with your own web search, browser, or code. FolioSteward keeps the result. The figure is an estimate, not an appraisal. For a loan, an estate return, a divorce, or a sale, tell the steward to hire a licensed appraiser.

## Gather the facts

1. Call `foliosteward_list_properties` with the `office_id`, then `foliosteward_get_property` with the `property_id`. Note the town, county, state, acreage, and the assessment with its year.
2. Ask the steward for what the record does not hold: living area, bedrooms and baths, year built, condition, and anything rare, such as frontage on water, a view, or a guest house.

Search by town, acreage, and kind of house. Do not give a website the owner's name. Give it the street address only after the steward agrees.

## Where to look

3. Start with recorded sales, which are what buyers paid. Many states, counties, or towns publish deed transfers or assessor sales files. Search for "property transfers" or "assessor sales" with the state and county.
   - Vermont publishes every deed transfer since January 2019, refreshed weekly: search for "VT Property Transfers" on `geodata.vermont.gov`. Each row has the price, the closing date, the acreage, the kind of building, and the town's assessment. Its dates are numbers such as 20261009120000, year first.
   - Some states, such as Texas, do not make sale prices public. There, say so, and use listings.
4. A licensed data service, such as RentCast or HouseCanary, returns an estimate with comparables. Use one only when the steward has an account. Check whether its comparables are sales or listings.
5. Zillow's terms forbid automated queries, so do not read its pages with a tool. Ask the steward to open the page and tell you the figure. A Zestimate is one more estimate, never a comparable.
6. If you find no sales you can cite, say so and stop. Never supply a value from memory.

## Choose the comparables

7. Take three to eight sales from the last 24 months, in the same town first, then the towns beside it. Match the kind of house, the acreage, and the assessment.
8. Leave out a transfer between family members, to the owner's own trust, of a part interest, or of a timeshare. Leave out a price far below the assessment unless you can explain it: it is seldom an open sale.
9. Waterfront compares only with waterfront, and a working farm only with a farm.
10. Check the result a second way. For ordinary sales in the same town and the same assessment year, divide each price by its assessment, take the middle ratio, and multiply it by this property's assessment for that year. Never mix years across a town reappraisal. If the two answers disagree by more than 15 percent, widen the range and say why.
11. For a house with few true peers, say that the range is wide. Do not narrow it to look certain.

## Record it

12. Call `foliosteward_record_valuation` with `office_id`, the property's `ref` as `subject_ref`, `value_usd`, `low_usd`, `high_usd`, `kind` "market_estimate", `source` naming the records used, such as "Recorded sales, Vermont Property Transfers", and `as_of` as YYYY-MM-DD. Give `comparables`, one entry for each sale: `label` (the road and town), `price_usd`, `basis` ("sold", or "asking" for a listing), `on` (the closing date), `detail` (acreage and kind of house), `source`, and a `url` when there is one. Leave out the names of buyers and sellers. Put the method and every assumption in `notes`.
13. Call `foliosteward_save_property` with `office_id`, `property_id`, the property's current `name`, `estimated_value_usd`, `valuation_source`, and `valuation_as_of`, so the folio shows the new value. Everything you omit stays as it is. Do not change the assessment: it is the town's figure.
14. Tell the steward the value and range, the sales it rests on, what you assumed, and what would change it most.

Each valuation is a new row, so the history stays. Repeat it yearly, and before a sale, an insurance renewal, or an assessment appeal.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
