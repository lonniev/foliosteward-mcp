---
name: care-for-musical-instruments
description: Start looking after pianos, organs, violins, guitars, and recording equipment - what to ask, what to save, a year of jobs, and a sample SOP for getting the piano ready for a recital.
---

# Care for Musical Instruments

For pianos, organs, harpsichords, violins and cellos with their bows, harps, guitars, historic instruments, and recording studios.

## Things a person can say

- "The Steinway has to be perfect on the 12th. A friend is playing."
- "We lend the cello to a young player. Keep the agreement with it."
- "Who tunes the harpsichord now that Mr. Albrecht has retired?"
- "Nobody puts a glass on the piano. Write it down."

## Ask first

One or two at a time. Stop when you have enough to save something.

- Which instruments, and who plays them?
- Who tunes or looks after each one?
- Is any of them lent out?
- How dry does the room get in winter?

## What to save

- One asset for each instrument, by maker and year. The identifier kind is `serial_number`.
- A fine bow is its own asset, tagged with its violin's name.
- A loan is a booking when it has dates: `foliosteward_request_booking`. Put the agreement in the Vault.
- Papers worth asking for: certificate of authenticity, appraisal, loan agreement, tuning history, and instrument insurance.
- People worth saving: piano technician, organ builder, luthier, player or borrower, and music dealer.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Ready the piano for a recital | each event | `on_demand` | `vendor_protocol` |
| Tune the piano | as the technician advises | `seasonal` | `vendor_protocol` |
| Check room humidity | any fixed day | `monthly` | `maintenance` |
| Check strings, seams, and cases | by the luthier | `annual` | `vendor_protocol` |
| Regulate and voice the piano | as the technician advises | `on_demand` | `vendor_protocol` |
| Renew the loan agreement and insurance | before its date | `annual` | `general` |

## A sample SOP

Title "Ready the piano for a recital", `cadence` `on_demand`, `category` `vendor_protocol`. The details are invented.

```markdown
The piano in tune, in its place, and the room quiet.

## Before you start
- Ask the player what they will play, and when they want to practice.
- Book the technician for the day of the recital.

## Steps
1. A week before, set the room's heating and humidity, and leave them alone.
2. Move the piano only with the movers the technician trusts. Move it before tuning, never after.
3. Keep it out of sun and drafts.
4. Tune on the day, with the room closed and quiet.
5. Give the player an hour alone with it.
6. Open the lid as the player asks. Check the bench height and the light.

> ⚠️ Nothing stands on the piano. No flowers, no glasses, no candles.

## Finish
Lid and keys are closed afterward, and the technician's notes are on the run.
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

- Some old instruments and bows hold ivory, tortoiseshell, or protected wood. Ask before they cross a border.
- A sudden crack or an open seam is for the luthier. Loosen nothing and glue nothing.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
