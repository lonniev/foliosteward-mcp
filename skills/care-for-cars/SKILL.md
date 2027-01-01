---
name: care-for-cars
description: Start looking after cars, collector cars, motorcycles, and motorhomes - what to ask, what to save, a year of jobs, and a sample SOP for waking a stored car.
---

# Care for Cars

For daily cars, collector and race cars, motorcycles, motorhomes, carriages, golf carts, and trailers. To add one from a photo of its title, use `asset-from-title`. To value one, use `vehicle-valuation`.

## Things a person can say

- "Here is a photo of the title for the Land Rover."
- "The 1967 Porsche only comes out in summer. How should we store it?"
- "Which cars are due for inspection this month?"
- "Nobody but Marcus drives the Ferrari. Write that down."

## Ask first

One or two at a time. Stop when you have enough to save something.

- Which cars are driven, and which are kept?
- Where does each one live, and where are its keys?
- Who may drive it?
- Who services it?

## What to save

- One asset for each car, named by year, make, and model. Identifier kinds are `vin` and `registration`.
- Useful tags: "Auto", "Collector", "Motorcycle". Cars kept together can share the garage's name as a tag.
- Mileage goes in a service record (`foliosteward_save_service_record`), as `usage_reading` with `usage_unit` "miles" or "km".
- Papers worth asking for: the title, registration, insurance card, service invoices, build sheet, and history file.
- People worth saving: chauffeur, mechanic, marque specialist, detailer, and transport company.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Wake a stored car | before the first drive of spring | `seasonal` | `seasonal` |
| Put a car into storage | before salt goes on the roads | `seasonal` | `seasonal` |
| Start and check stored cars | in winter, if the specialist advises it | `monthly` | `maintenance` |
| Renew registration and inspection | before the month it ends | `annual` | `general` |
| Service | by date or miles, as the maker says | `annual` | `maintenance` |
| Change to winter or summer tires | when nights turn | `seasonal` | `seasonal` |
| Update the agreed value | before the policy renews | `annual` | `general` |

## A sample SOP

Title "Wake a stored car", `cadence` `seasonal`, `category` `seasonal`. The details are invented.

```markdown
Bring a collector car out of winter storage without harm.

## Before you start
- Read the storage notes: what was drained, disconnected, or stuffed with a rag.
- Have a tire gauge, a battery tester, a torch, and clean cloths.

## Steps
1. Take out every rag or plug from the intake and the exhaust. Count them against the notes.
2. Look under the car for leaks and nests.
3. Check oil, coolant, and brake fluid.
4. Set the tires to the pressure in the owner's manual.
5. Reconnect the battery.

> ⚠️ Open the garage door before you start the engine.

6. Start it and watch the oil pressure. Stop at once if it does not rise.
7. Move a car's length and test the brakes before the road.
8. Drive gently for twenty minutes, then look for leaks again.

## Finish
Mileage is recorded, and the cover is dry and folded.

## To confirm
- Does this car have a fuel tap or a battery switch?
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

- A hybrid or electric car has high voltage. Only a trained technician opens it.
- Never put a VIN or a plate in an outside search unless `vehicle-valuation` calls for it and the steward agrees.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
