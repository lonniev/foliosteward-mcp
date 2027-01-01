---
name: care-for-farms-and-vineyards
description: Start looking after a working farm, vineyard, orchard, market garden, or greenhouse crop - what to ask, what to save, a year of jobs, and a sample SOP for a frost night.
---

# Care for a Farm or Vineyard

For a vineyard, orchard, hayfield, market garden, flower farm, sugarbush, or other ground that earns. For animals see `care-for-livestock-and-bees`. For machines see `care-for-tractors-and-equipment`.

## Things a person can say

- "We have six acres of Pinot and a manager who keeps it all in his head."
- "Who gets called when frost is coming in May?"
- "Set up a page for each hayfield."
- "The organic inspector comes in August. What do we need ready?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What grows there, and who manages it?
- Is it a business, and which entity runs it?
- Which three jobs must never be late?
- Who buys the crop, and what records do they want?

## What to save

- The farm is a property. Each field or block is a zone.
- A press, a tank, a cold store, or a wind machine is an asset.
- GoodEarth holds crop, frost, and soil records for a linked plot. FolioSteward holds the people, the papers, and the schedule.
- Papers worth asking for: leases, organic or other certificates, spray records, soil tests, crop insurance, and buyer contracts.
- People worth saving: farm or vineyard manager, agronomist, seasonal crew leader, and equipment dealer.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Prune the vines or trees | dormant season | `annual` | `seasonal` |
| Frost watch | spring nights near freezing | `on_demand` | `storm_readiness` |
| Service the harvest equipment | a month before harvest | `annual` | `maintenance` |
| Test the soil | same month each year | `annual` | `maintenance` |
| Prepare for the certifier | six weeks before the visit | `annual` | `vendor_protocol` |
| Check worker housing, water, and first aid | before the crew arrives | `annual` | `general` |
| Close the season's records | after harvest | `annual` | `general` |

## A sample SOP

Title "Frost night", `cadence` `on_demand`, `category` `storm_readiness`. The details are invented.

```markdown
Protect the crop on a night when frost is forecast. Used between bud break and the last frost.

## Before you start
- Read the block's own thermometer, and not only the town forecast.
- Agree who stays up and who can be woken.

## Steps
1. At sunset, text the crew that tonight is a frost watch.
2. Check fuel in the wind machine or the water supply for the sprinklers.
3. Read the lowest thermometer every thirty minutes after midnight.

> ⚠️ Keep clear of a running wind machine. Never work on it alone.

4. Start protection at the temperature the manager set for this growth stage.

5. Keep going until the sun is up and the temperature is rising.
6. Write down the lowest reading, the start and stop times, and the fuel used.

## Finish
The readings are on the run's notes, and someone checks the buds two days later.

## To confirm
- The start temperature for each growth stage.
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

- Spraying, water use, and labor have legal rules. Ask the manager which apply, and do not supply them from memory.
- The CPA decides how the farm is taxed.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
