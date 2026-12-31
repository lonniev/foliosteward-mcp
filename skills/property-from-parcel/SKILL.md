---
name: property-from-parcel
description: Add a property from a public parcel lookup, link its GoodEarth plot, and give the steward the plot's permalink.
---

# Property from Parcel

Parcel data is a tax-roll record, not proof of title. GoodEarth bills the lookup to the caller's npub.

1. Call `foliosteward_list_family_offices` and keep the `office_id`. Call `foliosteward_list_properties` with it. If the property is already there, keep its id and pass it as `property_id` in step 4, so it is updated and not added twice.
2. Call `foliosteward_lookup_parcel` with `office_id` and `description`: a street address with town, a SPAN or parcel id, or an owner plus town. Pass `state` when it is known.
3. Read `status`. On `ok`, confirm the parcel with the steward. On `ambiguous`, show each row's parcel id, owner, address, and acreage, and wait for the steward to choose. On `not_found`, say so and ask for a better description. On `connect`, call `foliosteward_goodearth_connect` with `office_id`, wait until the steward has replied to the Nostr message, call `foliosteward_goodearth_connect_finish` once with the `phrase`, then look up again. On `needs_funding`, ask the steward to top up GoodEarth. On `unavailable`, stop and try later. Never invent a boundary.
4. Call `foliosteward_save_property_from_parcel` with `office_id`, and the chosen row's `source_id` and `record_id`. Add `name` when the steward has one. Keep the returned property `id`. A lookup row is held for 24 hours; after that, look up again.
5. If the property already has a `goodearth_plot_id`, go to step 8.
6. Call `foliosteward_list_goodearth_plots` with `office_id`, and page with `limit` and `offset`. Ignore the worked example, `example-champlain`. If the steward says one of these plots is this ground, call `foliosteward_link_goodearth_plot` with `office_id`, `property_id`, and that `plot_id` as `goodearth_plot_id`.
7. Otherwise ask the steward whether to create a plot. Only after a yes, call `foliosteward_create_goodearth_plot` with `property_id`. The plot is saved under the npub that owns the family office, and that npub must have connected GoodEarth.
8. Give the steward the plot's permalink. A new plot returns it as `block.permalink`. For a linked plot on the public GoodEarth, it is `https://goodearth.tollbooth-dpyc.com/#/plots?block=<goodearth_plot_id>`, with the id URL-encoded. The property keeps the plot id, so do not copy the URL into its notes.
9. Say who the permalink opens for: only the npub the plot belongs to, after sign-in. It is an address, not a grant of access.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
