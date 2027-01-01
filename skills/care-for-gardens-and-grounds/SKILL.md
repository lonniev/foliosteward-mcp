---
name: care-for-gardens-and-grounds
description: Start looking after gardens, lawns, hedges, orchards, drives, and outdoor lighting - what to ask, what to save, a year of jobs, and a sample SOP for putting the rose garden to bed.
---

# Care for Gardens and Grounds

For flower and kitchen gardens, lawns, hedges, topiary, orchards, drives, paths, gates, and garden lighting. For woods and fields see `care-for-land-and-woods`. For crops or vines see `care-for-farms-and-vineyards`.

## Things a person can say

- "The rose garden was my mother's. Nobody prunes it without asking me."
- "When should we plant the tulips this year?"
- "We have a garden party on June 20. Work backwards from that."
- "The irrigation must be blown out before the first freeze."

## Ask first

One or two at a time. Stop when you have enough to save something.

- Which gardens have names?
- Which plants or trees must never be lost?
- Who does the work, and how many days a week?
- Is anything opened to visitors or used for events?

## What to save

- Each named garden is a zone of its property.
- A specimen tree, an irrigation system, or a garden gate can be an asset.
- When the property has a GoodEarth plot, its frost and soil records choose the dates: `date-for-seasonal-task`.
- Papers worth asking for: planting plans, irrigation maps, tree reports, soil tests, and nursery invoices.
- People worth saving: head gardener, arborist, irrigation company, and lawn company.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Start the irrigation | after the last hard frost | `seasonal` | `seasonal` |
| Blow out the irrigation | before the first freezing night | `seasonal` | `seasonal` |
| Prune the roses | when the head gardener says | `seasonal` | `seasonal` |
| Inspect the big trees | by an arborist | `annual` | `maintenance` |
| Cut the hedges | after nesting season | `annual` | `maintenance` |
| Clear the drive of snow | each snowfall | `on_demand` | `storm_readiness` |
| Test the soil | autumn | `annual` | `maintenance` |

## A sample SOP

Title "Put the rose garden to bed", `cadence` `seasonal`, `category` `seasonal`. The details are invented.

```markdown
Protect the roses for winter. Do this once the plants are dormant.

## Before you start
- Read last year's notes on this page.
- Have clean secateurs, gloves, a barrow, and compost.

## Steps
1. Pick up every fallen leaf under the roses. Bag them, and keep them out of the compost.
2. Cut out dead and broken canes only. The real pruning is a spring job.
3. Tie long canes so that the wind does not rock them.
4. Mound compost over the base of each plant to the height the head gardener gives.
5. Check that each name label is readable. Replace the ones that are not.
6. Drain and store the hoses.

## Finish
Beds are clean, labels are readable, and each loss is photographed and noted.

## To confirm
- Which roses get a burlap screen?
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

- Ask about pets, children, bees, and wells before anyone sprays. Some products need a licensed applicator.
- Work in a tall tree belongs to an insured arborist.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
