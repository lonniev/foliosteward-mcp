---
name: care-for-boats
description: Start looking after a trawler, sailboat, runabout, fishing boat, tender, or jet ski - what to ask, what to save, a year of jobs, and a sample SOP for leaving the boat on its mooring.
---

# Care for a Boat

For a trawler, sailboat, runabout, center console, wooden classic, canoe, tender, or jet ski that the family runs itself. With a paid crew, see `care-for-yachts`. For its dock see `care-for-docks-and-moorings`.

## Things a person can say

- "Take care of my trawler. She is a 42-foot Grand Banks called Second Wind."
- "Here is a photo of her registration."
- "Before anyone takes the boat out, they should check six things. Let me tell you what they are."
- "When was the bottom last painted?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is she, and what is her name?
- Where does she live in summer, and where in winter?
- Who may take her out?
- Which yard looks after her, and what is worrying you about her?

## What to save

- One asset for the boat, by name and model. Identifier kinds are `hin` for the hull number and `registration` for the numbers on the bow.
- The engine, the trailer, and the tender can be assets that share the boat's name as a tag.
- Engine hours go in a service record (`foliosteward_save_service_record`), as `usage_reading` with `usage_unit` "hours".
- Papers worth asking for: the title or documentation certificate, registration, survey, insurance, yard invoices, and engine manuals.
- People worth saving: boatyard, diesel mechanic, rigger, sailmaker, surveyor, and harbor master.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Launch and commission | when the yard opens | `seasonal` | `seasonal` |
| Leaving the dock | every trip | `on_demand` | `general` |
| Leaving her on the mooring | after every trip | `on_demand` | `general` |
| Check bilge, batteries, and lines | while afloat | `monthly` | `maintenance` |
| Haul out and winterize | before the first hard freeze | `seasonal` | `seasonal` |
| Check flares, life jackets, and extinguishers | before launch | `annual` | `maintenance` |
| Inspect the bottom, anodes, and propeller | when hauled | `annual` | `maintenance` |

## A sample SOP

Title "Leave the boat safe on her mooring", `cadence` `on_demand`, `category` `general`. The details are invented.

```markdown
Leave her so that she looks after herself until the next visit. Takes about thirty minutes.

## Before you start
- Look at the forecast for the next five days.

## Steps
### Engine and below
1. Let the engine cool down, then stop it.
2. Write down engine hours and fuel.
3. Close each seacock on the list. Leave the cockpit drains open.
4. Look in the bilge. Note how much water is there and its color.

> ⚠️ Never switch off the battery that feeds the bilge pump.

5. Leave the bilge pump switch on automatic.

### On deck
1. Check both mooring lines and their chafe guards.
2. Lash or stow anything the wind could take.
3. Close the hatches and lock up.

## Finish
Hours, fuel, and bilge level are in the run's notes.

## To confirm
- Which seacocks are on the list?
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

- Fuel vapor, shore power, and carbon monoxide are the killers aboard. Keep those checks in every trip page.
- The captain of the day decides whether to go. No schedule here overrides the weather.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
