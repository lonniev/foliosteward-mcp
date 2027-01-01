---
name: care-for-horses
description: Start looking after horses, ponies, and their stable, tack, and trailers - what to ask, what to save, a year of jobs, and a sample SOP for the morning round.
---

# Care for Horses

For riding, show, race, polo, driving, and retired horses, ponies, and donkeys, with their tack and trailers. For the stable building see `care-for-outbuildings`.

## Things a person can say

- "We have five horses. Let me tell you about each one."
- "Juniper gets her pill in the morning feed, never at night."
- "When is the farrier due?"
- "The girls are showing in Saratoga in July. What papers do the horses need?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is each horse called, and what does each one do?
- Who feeds, and at what times?
- Who are the vet and the farrier?
- What should a stranger know before walking into each stall?

## What to save

- One asset for each horse, by its barn name, tagged "Horse". A breed registry number is `registration`. A microchip is `other`.
- Each vet or farrier visit is a service record on that horse: `foliosteward_save_service_record`.
- A trailer has a `vin`. A good saddle can be an asset too.
- Papers worth asking for: registration papers, blood test and health certificates, vaccination records, purchase exam, and mortality insurance.
- People worth saving: barn manager, groom, vet, farrier, equine dentist, trainer, and hay supplier.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Morning round | every morning | `on_demand` | `general` |
| Evening round | every evening | `on_demand` | `general` |
| Farrier visit | the interval the farrier sets | `on_demand` | `vendor_protocol` |
| Vaccinations and blood tests | spring, as the vet plans | `annual` | `vendor_protocol` |
| Check teeth | by the vet or dentist | `annual` | `vendor_protocol` |
| Order the winter's hay | at first cutting | `annual` | `general` |
| Get the horses out in an emergency | practice it | `annual` | `storm_readiness` |

## A sample SOP

Title "Morning round", `cadence` `on_demand`, `category` `general`. The details are invented.

```markdown
Feed, water, and look at every horse. Starts at 7:00, every day of the year.

## Before you start
- Read the whiteboard for overnight notes and medicines.

## Steps
1. Stand and look at each horse before you feed. Ears, eyes, legs, and manure tell you most of it.

> ⚠️ A horse that is rolling, sweating, pawing, or not eating may have colic. Take the feed away and call the vet now.

2. Give hay first, then grain from the feed chart.
3. Give medicines from the chart. Tick each one as you give it.
4. Scrub and fill the water. In winter, break the ice.
5. Pick out feet and check for heat or a loose shoe.
6. Turn out in the order on the board.
7. Muck out, and sweep the aisle.

## Finish
Every horse is ticked, and anything odd is on the whiteboard and told to the barn manager.

## To confirm
- Which horses must not go out together?
```

## Then do this

1. Call `foliosteward_list_family_offices` and keep the `office_id`. If there is no office yet, follow `onboard-estate` for its first part, then come back.
2. Call `foliosteward_list_assets` with it. If the thing is already there, keep its id and pass it as `asset_id`. Do not save a second.
3. Call `foliosteward_save_asset` with `office_id`, `name`, `tags`, `property_id` when it lives at a property on file, and `identifiers` as a list of `kind` and `value`. Save what the person said or a paper shows, and nothing else. Keep the `ref`.
4. Read the person three or four jobs from the table, and ask which they already do, who does them, and when. Call `foliosteward_list_sops` first, so that you do not repeat one.
5. Save each job they choose with `foliosteward_save_sop`: `office_id`, `subject_ref`, `title`, `category`, `cadence`, and `next_due` when they gave a date. Leave `body` out. The app shows it as not written yet.
6. Offer to write one now. Read them the sample, ask "What do you do differently?", and follow `sop-from-description` with their answer. A step goes under Steps only when they said it or agreed to it. Anything else from the sample goes under "To confirm", or is left out.
7. Next: `paper-into-vault` for papers, `assign-crew-work` to give someone a job, and `date-for-seasonal-task` for a job that waits on the weather.

## Take care

- The vet sets every medicine and dose. Copy it from the label or the vet's note, and never supply one.
- Some papers must be dated within months of travel. Ask the vet or the show.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- FolioSteward has no daily or weekly cadence. Save such a job as `on_demand`, and put its days and times in the SOP.
