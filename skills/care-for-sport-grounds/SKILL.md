---
name: care-for-sport-grounds
description: Start looking after a golf course, tennis or padel court, polo field, riding arena, range, ski run, gym, bowling alley, or helipad - what to ask, what to save, a year of jobs, and a sample SOP for a court before play.
---

# Care for Sport Grounds

For a golf hole or course, tennis, padel, squash, and croquet courts, polo field, riding arena, clay ground or range, private ski run, skate park, gym, bowling alley, and helipad.

## Things a person can say

- "The clay court must be ready by nine on Saturdays."
- "We have three golf holes and a greenkeeper named Joe."
- "Who looks at the gym machines?"
- "The helipad light is out. Who fixes that?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is there, and who plays?
- Who keeps it, and how often?
- When does its season open and close?
- Do guests or a club use it, and under what insurance?

## What to save

- Each court, course, or field is a zone of its property. Save it as an asset too when it has a value or an insurance line of its own.
- Rollers, nets, ball machines, and gym machines are assets with a shared tag.
- Play by guests or a club is a booking: `foliosteward_request_booking`.
- Papers worth asking for: builder's plans, surface warranty, liability cover, guest waivers, and range or helipad permits.
- People worth saving: greenkeeper, court builder, coach or professional, range officer, and fitness technician.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Ready the court for play | each day of play | `on_demand` | `maintenance` |
| Open the courts | after the last hard frost | `seasonal` | `seasonal` |
| Close the courts | before the first hard freeze | `seasonal` | `seasonal` |
| Inspect gym machines | any fixed day | `quarterly` | `maintenance` |
| Core and topdress the greens | when the greenkeeper says | `seasonal` | `seasonal` |
| Check range safety and signs | before the season | `annual` | `general` |
| Inspect the helipad | before each use | `on_demand` | `maintenance` |

## A sample SOP

Title "Ready the clay court for play", `cadence` `on_demand`, `category` `maintenance`. The details are invented.

```markdown
A smooth, damp court with clean lines. Starts an hour before play.

## Before you start
- Look at the sky. Heavy rain means no play today.

## Steps
1. Walk the court and pick up leaves, twigs, and stones.
2. Fill and tamp any hole with the same clay.
3. Drag the court in slow circles, from the outside in.
4. Water it evenly until it darkens. Stop before puddles form.
5. Roll it when a shoe leaves no mark.
6. Sweep the lines.
7. Set the net to its height at the center strap.
8. Put out water, towels, and a can of new balls.

> ⚠️ Close the court if a line tape or nail stands up. It will trip someone.

## Finish
Lines are white, the net is right, and the drag is back on its hook.

## To confirm
- Who decides that the court is too wet?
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

- A range, a ski run, and a helipad need a trained person in charge. Name them in the SOP.
- Ask the insurer before outside players, a club, or an event use the ground.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
