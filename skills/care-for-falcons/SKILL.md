---
name: care-for-falcons
description: Start looking after falcons, hawks, eagles, and owls with their mews and equipment - what to ask, what to save, a year of jobs, and a sample SOP for the daily weighing.
---

# Care for Falcons and Hawks

For falcons, hawks, eagles, and owls kept for falconry, breeding, or education, with their mews, perches, and telemetry.

## Things a person can say

- "We have a peregrine and two Harris's hawks. Omar looks after them."
- "Write up how Omar weighs the birds, because he is away in March."
- "When does the falconry permit renew?"
- "One of the birds is moulting. Take her off the flying list."

## Ask first

One or two at a time. Stop when you have enough to save something.

- Which birds are there, and what is each called?
- Who is the falconer, and who steps in when they are away?
- Who holds the permit, and when does it end?
- Which vet knows raptors?

## What to save

- One asset for each bird, by name, tagged "Falconry". Its leg band is `registration`, and a microchip is `other`.
- The mews and the weathering yard are zones. Scales, telemetry, and hoods share a tag.
- The falconer's own diary holds daily weights. Save here only what the steward wants kept.
- Papers worth asking for: falconry permits, transfer and band records, import papers, and vet records.
- People worth saving: falconer, relief handler, raptor vet, and permit officer.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Weigh and feed | every day at one time | `on_demand` | `general` |
| Clean the mews | as the falconer sets | `on_demand` | `housekeeping` |
| Renew permits and file reports | well before the date | `annual` | `general` |
| Vet check | before the flying season | `annual` | `vendor_protocol` |
| Check jesses, swivels, bells, and telemetry | in the season | `monthly` | `maintenance` |
| Put birds up to moult | when the falconer says | `seasonal` | `seasonal` |
| Bring birds in from a storm or heat | when forecast | `on_demand` | `storm_readiness` |

## A sample SOP

Title "Weigh and feed", `cadence` `on_demand`, `category` `general`. The details are invented.

```markdown
Weigh each bird, feed it, and notice any change. Only the falconer or the named relief handler does this.

## Before you start
- Thaw food fully and keep it cool.
- Have the scales, glove, and weight diary.

## Steps
1. Look at the bird before you enter. Note its stance, eyes, and droppings.
2. Put on the glove and bring the bird to the scales, calmly and at the same time each day.
3. Write down the weight before you feed.
4. Feed the amount the falconer wrote for that weight.

> ⚠️ If the weight is outside the range on the chart, or the bird is fluffed up or not eating, call the falconer, then the vet.

5. Check the jesses, swivel, and leash.
6. Put the bird back, and check the door twice.
7. Clean up what is left of the food.

## Finish
Weights are in the diary and both doors are shut.

## To confirm
- The weight range for each bird.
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

- Keeping a raptor is closely regulated in most places. The permit holder answers for who may handle, move, or sell a bird.
- Never supply a weight, a ration, or a medicine yourself. They come from the falconer and the vet.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- FolioSteward has no daily or weekly cadence. Save such a job as `on_demand`, and put its days and times in the SOP.
