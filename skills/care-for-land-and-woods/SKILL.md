---
name: care-for-land-and-woods
description: Start looking after woods, fields, trails, ponds, dams, fences, private roads, and conserved land - what to ask, what to save, a year of jobs, and a sample SOP for walking the boundary.
---

# Care for Land and Woods

For forest, meadow, trails, ponds, dams, streams, fences, culverts, private roads, hunting land, and conserved land.

## Things a person can say

- "Add the north woods. We cut firewood there and the neighbor hunts it."
- "Somebody should walk the boundary every fall."
- "Beavers keep blocking the culvert on the back road."
- "There is a conservation easement. Keep its rules where people will see them."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is the land used for, and by whom?
- Who else has a right to cross it, hunt it, or graze it?
- Is there an easement, a forest plan, or a tax program with rules?
- Where does water cause trouble?

## What to save

- A separate parcel is a property: use `property-from-parcel`. A wood, pond, or trail inside it is a zone.
- A dam, bridge, gate, or deer stand is an asset.
- Save the forester, the neighbor with grazing rights, and the land trust as people.
- Papers worth asking for: the deed, survey, easement, forest plan, hunting permissions, and dam inspection reports.
- People worth saving: forester, logger, fencing contractor, road contractor, and land trust contact.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Walk the boundary | after leaf fall | `annual` | `general` |
| Clear culverts and ditches | spring, and after big storms | `seasonal` | `maintenance` |
| Clear and mark the trails | spring | `annual` | `maintenance` |
| Inspect the dam and spillway | low water | `annual` | `maintenance` |
| Renew hunting permissions and signs | before the season | `annual` | `general` |
| Mow the meadow | after ground-nesting birds have left | `annual` | `seasonal` |
| Report to the easement holder or forest program | by its date | `annual` | `general` |

## A sample SOP

Title "Walk the boundary", `cadence` `annual`, `category` `general`. The details are invented.

```markdown
Walk the whole line once a year, so that a small encroachment is found early.

## Before you start
- Bring the survey, a charged phone with an offline map, flagging tape, and a second person.
- Wear orange. It may be hunting season.

## Steps
1. Start at the road and walk the line clockwise.
2. Find each corner marker. Photograph it with something for scale.
3. Retie flagging where the last one is not in sight.
4. Note fallen trees on the fence, new paths, dumping, and stands that are not ours.

> ⚠️ Do not confront anyone you meet. Be polite, note the place and time, and tell the steward.

5. Note each place where water has moved the bank or the road.
6. Put each photo in the Vault with its place in the title.

## Finish
Each problem has its own Task, and missing markers are on a list for the surveyor.
```

## Then do this

1. Call `foliosteward_list_family_offices` and keep the `office_id`. If there is no office yet, follow `onboard-estate` for its first part, then come back.
2. Call `foliosteward_list_properties` and `foliosteward_list_zones` with it. If the place is already there, use that one. Do not save a second.
3. Add a new property with `property-from-parcel`, or with `foliosteward_save_property` when there is no public record. Add a place inside a property with `foliosteward_save_zone`: `office_id`, `property_id`, and `name`. Save a fixture or machine with `foliosteward_save_asset`. Keep each `ref`.
4. Read the person three or four jobs from the table, and ask which they already do, who does them, and when. Call `foliosteward_list_sops` first, so that you do not repeat one.
5. Save each job they choose with `foliosteward_save_sop`: `office_id`, `subject_ref`, `title`, `category`, `cadence`, and `next_due` when they gave a date. Leave `body` out. The app shows it as not written yet.
6. Offer to write one now. Read them the sample, ask "What do you do differently?", and follow `sop-from-description` with their answer. A step goes under Steps only when they said it or agreed to it. Anything else from the sample goes under "To confirm", or is left out.
7. Next: `paper-into-vault` for papers, `assign-crew-work` to give someone a job, and `date-for-seasonal-task` for a job that waits on the weather.

## Take care

- A tax map is not a survey. Never cut a tree or build a fence on its evidence alone.
- Dams, wetlands, and streams often need a permit before any work.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
