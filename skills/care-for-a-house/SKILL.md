---
name: care-for-a-house
description: Start looking after a house, guest house, apartment, or historic home - what to ask, what to save, a year of jobs, and a sample SOP for closing it up.
---

# Care for a House

For a main residence, guest house, townhouse, apartment, historic house, or chapel. For its boiler, generator, or lift see `care-for-building-systems`. For a barn or garage see `care-for-outbuildings`. For an island, ranch, or ski lodge see `care-for-remote-retreats`.

## Things a person can say

- "Add our house on Mill Lane. We are there from May to October."
- "Every time we leave, somebody has to turn off the water and empty the fridge. Write that down properly."
- "My daughter arrives on the 14th. What has to be ready?"
- "The slate roof needs looking at every spring. Remind us."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What do you call it, and what is the address?
- Who is there, and when does it stand empty?
- Who looks after it now, and what do they do without being asked?
- What has gone wrong there before?

## What to save

- The house is a property, not an asset. Use the name the family says out loud.
- Each place people talk about, such as the kitchen, the cellar, or the east wing, is a zone: `foliosteward_save_zone`.
- A roof, a range, or a chandelier that has its own service history is an asset at that property.
- To value it from recorded sales nearby, use `property-valuation`.
- Papers worth asking for: the deed, survey, insurance declarations, appraisal, paint and finish schedule, and appliance manuals.
- People worth saving: housekeeper, caretaker, roofer, chimney sweep, plumber, and electrician.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Open the house for the season | a week before the first arrival | `seasonal` | `housekeeping` |
| Close the house | each time it will stand empty | `on_demand` | `housekeeping` |
| Walk through the empty house | while nobody is there | `monthly` | `general` |
| Test smoke and carbon monoxide alarms | any fixed day | `monthly` | `maintenance` |
| Sweep and inspect the chimneys | before the first fire | `annual` | `maintenance` |
| Check the roof and clear the gutters | spring, and again after leaf fall | `seasonal` | `maintenance` |
| Update the contents list and photos | before the policy renews | `annual` | `general` |

## A sample SOP

Title "Close the house", `cadence` `on_demand`, `category` `housekeeping`. The details are invented.

```markdown
Leave the house safe to stand empty. Do this on the day the family leaves.

## Before you start
- Ask the steward for the next arrival date.
- Have the plant list and a cool box for food that will be given away.

## Steps
### Kitchen
1. Empty the refrigerator and wipe it dry.
2. Run the dishwasher, then leave its door ajar.
3. Take out all rubbish and recycling.

### Throughout
1. Close and latch every window. Note any that does not latch.
2. Strip the beds and start the laundry.
3. Set the thermostat to the level the steward gave you for an empty house.
4. Close the main water valve.

> ⚠️ Do not close the water if the heating or a fire sprinkler depends on it. Ask first.

### Last
1. Photograph each room from its doorway.
2. Lock up, set the alarm, and tell the steward.

## Finish
The water is off, the photos are sent, and the next walk-through has a date.

## To confirm
- Who waters the plants?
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

- In a historic or listed house, ask before any change to windows, stone, plaster, or paint. It may need consent.
- Work on gas, mains wiring, or a roof belongs to a licensed trade.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
