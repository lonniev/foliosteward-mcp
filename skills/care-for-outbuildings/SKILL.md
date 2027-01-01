---
name: care-for-outbuildings
description: Start looking after a barn, garage, stable block, hangar building, workshop, or greenhouse - what to ask, what to save, a year of jobs, and a sample SOP for a fire-safety walk.
---

# Care for Barns, Garages, and Outbuildings

For a barn, garage, stable block, hangar, boathouse, workshop, greenhouse, gatehouse, or store. What is kept inside has its own guide: `care-for-horses`, `care-for-cars`, `care-for-aircraft`, `care-for-tractors-and-equipment`.

## Things a person can say

- "Add the red barn. There is hay upstairs and two tractors below."
- "The garage holds nine cars. Which door is which?"
- "The hangar door sticks when it is cold. Who do we call?"
- "Write up how we lock the barns at night."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is it called, and what is kept in it?
- Which property does it stand on?
- Does it have power, water, heat, or fuel?
- Who opens it in the morning and closes it at night?

## What to save

- An outbuilding is a zone of its property: `foliosteward_save_zone`. Save it as an asset as well only when it is insured or valued by itself.
- A hoist, hangar door, compressor, or gate motor is an asset.
- Name bays and stalls as zones when people use the names, such as "Bay 3".
- Papers worth asking for: building permits, the insurance schedule, door and hoist manuals, and inspection certificates.
- People worth saving: barn manager, carpenter, door company, electrician, and pest controller.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Walk the building for fire risks | any fixed day | `monthly` | `maintenance` |
| Service the big doors and their openers | before winter | `annual` | `maintenance` |
| Inspect the hoist or lift | by a qualified inspector | `annual` | `maintenance` |
| Check roof, gutters, and footings | after the thaw | `annual` | `maintenance` |
| Shut for the night | every evening | `daily` | `general` |
| Clear out and sweep | spring | `seasonal` | `housekeeping` |
| Check extinguishers | gauge, pin, and date | `monthly` | `maintenance` |

## A sample SOP

Title "Barn fire-safety walk", `cadence` `monthly`, `category` `maintenance`. The details are invented.

```markdown
Look for anything that could start or feed a fire. It takes about twenty minutes.

## Before you start
- Bring a torch, a notebook, and your phone for photos.

## Steps
1. Walk the outside. Keep dry leaves and pallets away from the walls.
2. Check that every door opens fully from the inside.
3. Look at each cord, heater, and charger. Unplug what is worn or not in use.
4. Brush cobwebs and dust off light fittings with the power off.
5. Put a hand near the hay. Look for heat, steam, or a sweet, musty smell.

> ⚠️ If the hay is hot, do not move it. Get people and animals out and call the fire department.

6. Check that fuel is in its own cabinet or store, and not beside the hay.
7. Read the gauge on each extinguisher.
8. Photograph anything that needs work.

## Finish
Each problem has its own Task, and the steward knows about anything urgent.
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

- A hoist, lift, or overhead door can kill. A qualified person does the repair.
- Ask about asbestos and lead paint before anyone drills or sands an old building.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
