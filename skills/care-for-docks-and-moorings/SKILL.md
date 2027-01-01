---
name: care-for-docks-and-moorings
description: Start looking after a dock, slip, boat lift, mooring, seawall, or boathouse - what to ask, what to save, a year of jobs, and a sample SOP for putting the dock in.
---

# Care for Docks and Moorings

For a fixed or floating dock, boat lift, slip, mooring, seawall, boathouse, swim raft, or seaplane ramp.

## Things a person can say

- "The dock goes in when the ice is out and comes out in October."
- "We rent slip 14 at the marina. When is it due?"
- "Who last dived on the mooring?"
- "The boat lift groans. Get somebody to look at it."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is there, and what ties up to it?
- Does it come out for winter?
- Is there power or water on it?
- Who holds the permit or the lease?

## What to save

- The dock, the lift, and the mooring are assets at the property. A rented slip is an asset too, with its contract in the Vault.
- Put the mooring's size, chain, and position in its SOP, as the mooring company gave them.
- Papers worth asking for: shoreline permits, the mooring permit, the slip contract, and inspection reports.
- People worth saving: dock company, diver, mooring company, marine electrician, and harbor master.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Put the dock in | after the ice is out | `seasonal` | `seasonal` |
| Take the dock out | before ice | `seasonal` | `seasonal` |
| Inspect the mooring | by a diver or when lifted | `annual` | `maintenance` |
| Test dock power and its ground-fault protection | by a marine electrician, before swimming | `annual` | `maintenance` |
| Service the boat lift | before launch | `annual` | `maintenance` |
| Renew the slip or mooring permit | before its date | `annual` | `general` |
| Secure the dock for a storm | when one is forecast | `on_demand` | `storm_readiness` |

## A sample SOP

Title "Put the dock in", `cadence` `seasonal`, `category` `seasonal`. The details are invented.

```markdown
Set the dock sections in the spring. Needs three people and a calm day.

## Before you start
- Check that the ice is gone and the water level is normal.
- Have waders, life jackets, a level, and the box of pins.

## Steps
1. Turn off dock power at the house. Hang a tag on the switch.

> ⚠️ Nobody goes in the water while the dock has power.

2. Look over each section on shore. Replace soft boards and bent pins.
3. Set the first section and level it.
4. Carry out each next section. Pin it before anyone steps on it.
5. Fit the ladder, the bumpers, and the cleats.
6. Walk the whole dock. Nothing should rock.
7. Have the electrician test the power before it goes back on.

## Finish
The dock is level, the spare pins are boxed, and the electrician's note is in the Vault.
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

- Stray current in the water can kill a swimmer. No swimming near a powered dock.
- New posts, sections, or dredging usually need a permit.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
