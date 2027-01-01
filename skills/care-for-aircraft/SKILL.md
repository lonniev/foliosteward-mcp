---
name: care-for-aircraft
description: Start looking after a plane, helicopter, jet, glider, balloon, or drone - what to ask, what to save, a year of jobs, and a sample SOP for a family departure.
---

# Care for Aircraft

For a private jet, turboprop, piston plane, helicopter, seaplane, glider, balloon, warbird, or drone. For the hangar building see `care-for-outbuildings`. For a jet card or a share see `care-for-memberships-and-shares`.

## Things a person can say

- "Add my Cessna. Here is the registration certificate."
- "When is the annual due?"
- "We fly to Nantucket on Friday at ten. What has to happen?"
- "Who is allowed to fly the helicopter?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is it, and what is its tail number?
- Who flies it, and who maintains it?
- Does a management company run it?
- Where is it based, and is the hangar owned or rented?

## What to save

- One asset for each aircraft. The identifier kind is `tail_number`. Engines and propellers have a `serial_number`.
- Flight hours go in a service record (`foliosteward_save_service_record`), as `usage_reading` with `usage_unit` "hours".
- The legal logbooks stay with the maintainer. FolioSteward keeps scans, due dates, and costs. It never decides whether an aircraft is fit to fly.
- Papers worth asking for: the registration, airworthiness certificate, insurance with its named pilots, hangar lease, management agreement, and logbook scans.
- People worth saving: chief pilot, maintenance shop, management company, fuel supplier, and aviation lawyer.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Family departure | each trip | `on_demand` | `general` |
| Annual or phase inspection | the month the maintainer gives | `annual` | `vendor_protocol` |
| Renew registration, charts, and databases | before they lapse | `annual` | `vendor_protocol` |
| Review pilot currency and medicals with the chief pilot | any fixed month | `quarterly` | `general` |
| Check the hangar | doors, heat, fire equipment | `monthly` | `maintenance` |
| Wash and interior care | as the maker allows | `quarterly` | `housekeeping` |
| Move or secure for a storm | when one is forecast | `on_demand` | `storm_readiness` |

## A sample SOP

Title "Family departure", `cadence` `on_demand`, `category` `general`. The details are invented.

```markdown
The ground side of a flight. The pilot in command decides everything about the flight itself.

## Before you start
- Confirm the date, the airports, and the number of people with the pilot.

## Steps
1. The day before, send the pilot the passenger count, luggage weight, and pets.
2. Order catering, and cars at both ends.
3. Three hours before, ask the pilot whether the time still holds.
4. Load luggage only when the crew says so.

> ⚠️ Stay clear of propellers and rotors at all times. Walk only where the crew leads you.

5. Tell the house at the other end when the aircraft leaves.

> ⚠️ Never press a pilot to go. If the pilot says no, the answer is no.

## Finish
The arrival is confirmed, and the crew's hours and fuel receipt are filed.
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

- Only the pilot and a certified mechanic judge airworthiness. Never answer that question from a due date here.
- Keep passenger names and travel times out of SOPs and titles.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
