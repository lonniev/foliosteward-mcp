---
name: onboard-estate
description: Set up a family office from nothing - its properties, people, belongings, papers, and the first year of recurring jobs - a short sitting at a time.
---

# Onboard a New Estate

Do this in sittings. After each part, say what is done and what comes next, and stop if the steward has had enough. An honest gap is better than a guess.

## The office and its places

1. Call `foliosteward_list_family_offices`. If the office is there, go on from what it already holds. Otherwise call `foliosteward_save_family_office` with `name`, `short`, `principal`, and `place`. Keep the `office_id`.
2. Call `foliosteward_save_estate` with `office_id` and `name` when the family groups its properties.
3. Add each property with the `property-from-parcel` playbook. When no public record is found, call `foliosteward_save_property` with what the steward knows.
4. Name the places people talk about, such as the barn or the pump house, with `foliosteward_save_zone`.

## The people

5. Call `foliosteward_save_person` for family, advisors, and craftsmen: `name`, `category`, and `role`. A blank `contact_npub` is fine, and gives no sign-in. When you have their portrait, follow `family-member-from-photo`.
6. Call `foliosteward_save_staff` for the crew. It needs each person's own npub and gives them a seat in the office, so ask the steward before each one.
7. Call `foliosteward_save_governance` for who decides what, and who holds a power of attorney. Record what the steward says. Counsel decides what it means.

## What they own

8. Ask for papers before you ask questions. A photo answers most of them:
   - a vehicle, boat, or aircraft title: `asset-from-title`
   - an equipment sales agreement: `equipment-from-sales-agreement`
   - an insurance declarations page: `policy-from-declarations`
   - a service invoice: `service-from-invoice`
   - anything else: `paper-into-vault`
9. Add the rest with `foliosteward_save_asset`. Use `tags` to group things that belong together.

## The first year

10. Ask, for each property: what must happen every spring, every autumn, and before anyone arrives? Save each as an SOP with `foliosteward_save_sop`. A title and a `next_due` are enough today. The `sop-from-description` playbook writes the steps later.
11. Use `date-for-seasonal-task` for the jobs that wait on the season.
12. Call `foliosteward_save_budget` for each category the steward wants to watch: `office_id`, `fiscal_year`, `category`, and `budgeted_usd`.
13. Find the filings for each state with `jurisdiction-obligations`, and run `renewal-audit` for covers about to end.

## Close

14. Call `foliosteward_report_asset_inventory` and show it. Name what is still missing: a property with no policy, an asset with no identifier, an SOP with no steps.
15. Offer `steward-week-ahead` as the weekly habit from here.

If a fact has no field, tell the steward and call `foliosteward_report_issue`. Do not put it in `notes`.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
