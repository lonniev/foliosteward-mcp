---
name: care-for-remote-retreats
description: Start looking after an island, ranch, ski lodge, hunting camp, or safari house that is hard to reach - what to ask, what to save, a year of jobs, and a sample SOP for a caretaker's check-in.
---

# Care for a Remote Retreat

For a private island, ranch, ski lodge, fishing or hunting camp, desert house, or safari lodge. Everything in `care-for-a-house` applies too. This guide adds what distance changes.

## Things a person can say

- "Add the island. The mail boat goes twice a week."
- "If the satellite link is down, how do we know the caretaker is all right?"
- "The lodge needs the roof cleared after big snow."
- "We fly in on the 3rd with eight guests. Work backwards from that."

## Ask first

One or two at a time. Stop when you have enough to save something.

- How do people and supplies get there, and what stops them?
- Who lives there or nearby?
- What makes its power, water, and heat?
- Where is the nearest hospital, and how would someone be moved?

## What to save

- The place is a property. The landing, the airstrip, and the fuel store are zones.
- Save the caretaker, the boat or bush pilot, and the nearest clinic as people or vendors.
- Generator, water maker, and radio are assets. See `care-for-building-systems`.
- Papers worth asking for: the deed or lease, landing and mooring permits, evacuation cover, fuel permits, and customs papers.
- People worth saving: caretaker couple, charter boat or pilot, fuel supplier, and doctor on call.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Caretaker check-in | the agreed days | `weekly` | `general` |
| Order the season's fuel and stores | before the route closes | `seasonal` | `general` |
| Open the camp | when the route opens | `seasonal` | `seasonal` |
| Close the camp | before the route closes | `seasonal` | `seasonal` |
| Test the satellite phone and radios | any fixed day | `monthly` | `maintenance` |
| Check the airstrip, helipad, or landing | before each arrival | `on_demand` | `maintenance` |
| Restock the medical kit | before guests | `annual` | `general` |

## A sample SOP

Title "Caretaker check-in", `cadence` `weekly`, `category` `general`. The details are invented.

```markdown
Know that the people and the place are all right. Use the days and time agreed with the caretaker.

## Before you start
- Have the caretaker's numbers in order: satellite phone, radio, then neighbor.

## Steps
1. Call at the agreed time.
2. Ask about the people first, then power, water, fuel, and weather.
3. Write down the fuel level and anything that needs a part.
4. Agree the next call before you hang up.

> ⚠️ If there is no answer, try again after one hour by each number on the list. Then call the steward. Do not wait for the next day.

## Finish
Each need has its own Task, and the next call has a date.

## To confirm
- Who is sent if nobody can be reached, and after how long?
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

- Never record when the family is away or due in a place that others can read. FolioSteward keeps bookings for that, with access rules.
- Medical evacuation needs a plan before the trip. Ask who arranges it.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
