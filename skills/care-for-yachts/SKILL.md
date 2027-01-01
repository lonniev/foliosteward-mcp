---
name: care-for-yachts
description: Start looking after a crewed yacht and her tenders and toys - what to ask, what to save, a year of jobs, and a sample SOP for a guest arrival.
---

# Care for a Yacht

For a crewed motor or sailing yacht, an expedition yacht, and the tenders, toys, and submersibles she carries. For a boat the family runs itself, see `care-for-boats`.

## Things a person can say

- "Add the yacht. Captain Ines runs her, and a manager in Antibes does the papers."
- "We charter her for six weeks. Keep those weeks off the family calendar."
- "What does my wife like on board? Write it down once."
- "When is the next yard period, and who approves the work list?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is her name, and who is the captain?
- Who manages her, and what do they already keep?
- Where does she spend each season?
- Is she chartered?

## What to save

- One asset for the yacht. Identifier kinds are `imo_number`, `registration`, and `hin`. Each tender is its own asset, tagged with her name.
- Do not copy the ship's own systems. The captain's safety and maintenance records stay aboard. Keep the owner's side here: papers, dates, costs, and decisions.
- Family weeks, charters, and yard periods are bookings: `foliosteward_request_booking` with `kind` "family_stay", "charter", or "maintenance_hold".
- Papers worth asking for: the registry certificate, class and flag certificates, insurance, management and charter agreements, and the survey.
- People worth saving: captain, yacht manager, charter broker, surveyor, agent in each port, and maritime lawyer.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Guest arrival | each trip | `on_demand` | `housekeeping` |
| Review certificates with the manager | before any lapses | `quarterly` | `vendor_protocol` |
| Agree the yard list and budget | months before the yard period | `annual` | `vendor_protocol` |
| Review crew contracts and leave | with the captain | `annual` | `general` |
| Owner's monthly report | from the captain | `monthly` | `vendor_protocol` |
| Plan the season's route and berths | the winter before | `annual` | `general` |
| Storm plan for her home port | before the storm season | `annual` | `storm_readiness` |

## A sample SOP

Title "Guest arrival", `cadence` `on_demand`, `category` `housekeeping`. The details are invented.

```markdown
The owner's side of an arrival. The captain's own procedures govern the ship.

## Before you start
- Confirm the port, the time, and the names with the captain.

## Steps
1. Seven days before, send the captain the guest list, allergies, and preferences.
2. Ask each guest for what the port agent needs. They send it to the agent, and not to us.
3. Three days before, confirm cars, berth, and tender plan.
4. On the day, tell the captain when the cars leave the airport.
5. Shoes come off at the gangway. Luggage goes with the crew.
6. The captain gives the safety briefing before the lines are let go.

> ⚠️ If the captain says the weather is wrong, the plan changes. Nobody argues the point with guests listening.

## Finish
The captain has confirmed everyone is aboard.

## To confirm
- Who tells guests when the plan changes?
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

- The captain has the last word on safety, the flag state on the law, and the manager on certificates.
- Keep passports, crew medical papers, and her live position out of FolioSteward.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
