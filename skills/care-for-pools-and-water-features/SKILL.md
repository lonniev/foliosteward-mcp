---
name: care-for-pools-and-water-features
description: Start looking after a swimming pool, spa, sauna, fountain, koi pond, or ice rink - what to ask, what to save, a year of jobs, and a sample SOP for opening the pool.
---

# Care for Pools, Spas, and Water Features

For a pool, plunge pool, spa, sauna, steam room, fountain, koi pond, or backyard ice rink. For a lake, dam, or stream see `care-for-land-and-woods`.

## Things a person can say

- "We want to swim by Memorial Day. What has to happen first?"
- "Who checks the spa when the house is empty?"
- "The fountain has to be drained before it freezes."
- "Add the koi pond. My wife knows every fish by name."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What kind is it, and is it heated or covered?
- Is it salt, chlorine, or something else?
- Who tests the water, and how often?
- Do children or guests use it, and how is it fenced?

## What to save

- The pool is an asset. Its pump, heater, and cover can be assets too, sharing a tag such as "Pool".
- Write the water targets in the SOP exactly as the pool company gave them.
- For koi, save the pond as the asset. Save a fish by itself only when it is valuable or named.
- Papers worth asking for: equipment manuals, the cover warranty, fence and barrier permits, and water test results.
- People worth saving: pool company, electrician, and a fish vet for koi.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Open the pool | before the first swim | `seasonal` | `seasonal` |
| Close the pool | after the last swim | `seasonal` | `seasonal` |
| Test and balance the water | as often as the pool company says | `weekly` | `maintenance` |
| Drain the fountain | before the first freezing night | `seasonal` | `seasonal` |
| Check the fence, gate latch, and alarm | in season | `monthly` | `maintenance` |
| Check drain covers and safety gear | at opening | `annual` | `maintenance` |
| Refresh the spa water | as the maker says | `quarterly` | `maintenance` |

## A sample SOP

Title "Open the pool", `cadence` `seasonal`, `category` `seasonal`. The details are invented.

```markdown
Take the pool from winter cover to safe water. Allow several days.

## Before you start
- Book the pool company for the first water test.
- Have the cover pump, a soft brush, and the storage bag.

## Steps
1. Pump the standing water off the cover.
2. Lift the cover off with two people. Clean it, dry it, and store it.
3. Check the fence, the gate latch, and the rescue pole.
4. Fit the ladders and check that they do not move.
5. Fill to the middle of the skimmer.
6. Start the pump and look for leaks.

> ⚠️ Never mix pool chemicals, and never add water to a chemical. Add the chemical to the water.

7. Let the pool company balance the water.

> ⚠️ Nobody swims until the main drain is clearly visible and the company says the water is safe.

## Finish
The water test is in the Vault, and the steward has told the family.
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

- Drowning is quick and quiet. Put the fence, latch, and cover ahead of every other job.
- Local law often sets fence and drain-cover rules. Ask the pool company what applies.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
