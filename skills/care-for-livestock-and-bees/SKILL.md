---
name: care-for-livestock-and-bees
description: Start looking after cattle, sheep, goats, pigs, alpacas, deer, exotic animals, and beehives - what to ask, what to save, a year of jobs, and a sample SOP for a hive check.
---

# Care for Livestock and Bees

For cattle, sheep, goats, pigs, alpacas, llamas, park deer, zebra and other exotics, and honeybees.

## Things a person can say

- "We have a small herd of Highland cattle, mostly for looks."
- "Who do we call when a ewe is in trouble at 2 a.m.?"
- "Set up a page for the beehives by the orchard."
- "The sheep go to the far field in May. Put that on the schedule."

## Ask first

One or two at a time. Stop when you have enough to save something.

- Which animals, how many, and what are they for?
- Who sees them every day?
- Who is the vet, and who comes at night?
- Where do they graze, and when do they move?

## What to save

- Save a herd or an apiary as one asset. A bull, a ram, or a prize animal can have its own, with its ear tag or registry number as `registration`.
- Pastures and the apiary are zones.
- Vet visits are service records on the herd or on the animal.
- Papers worth asking for: herd registration, movement papers, medicine records, exotic animal permits, and hive registration.
- People worth saving: stockman, large-animal vet, shearer, hoof trimmer, beekeeper, and butcher.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Look over the herd | every day | `daily` | `general` |
| Check fences and water | any fixed day | `monthly` | `maintenance` |
| Vaccinate and treat for worms | as the vet plans | `annual` | `vendor_protocol` |
| Shear | late spring | `annual` | `vendor_protocol` |
| Move to new grazing | when the stockman says | `seasonal` | `seasonal` |
| Check the hives | warm, still days in season | `monthly` | `maintenance` |
| Ready hives for winter | autumn | `seasonal` | `seasonal` |

## A sample SOP

Title "Hive check", `cadence` `monthly`, `category` `maintenance`. The details are invented.

```markdown
Open each hive and see that the colony is well. Choose a warm, still day.

## Before you start
- Wear the veil, suit, and gloves. Light the smoker.
- Ask about allergies. Nobody with a sting allergy comes near.

## Steps
1. Watch the entrance for a minute. Note how many bees carry pollen.
2. Puff a little smoke at the entrance and wait.
3. Open the lid slowly. Take out an end frame first to make room.
4. Look for eggs. They show that a queen was there this week.
5. Look for queen cells, mites, and anything that smells bad.
6. See how much honey and empty space is left.
7. Close the hive in the same order.

> ⚠️ After a sting, swelling of the face or trouble breathing is an emergency. Call an ambulance at once.

## Finish
Each hive has one line of notes: queen, brood, stores, and worries.

## To confirm
- When do we call the beekeeper before we act?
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

- The vet sets medicines, doses, and how long to wait before milk or meat is used.
- A bull, a stag, and a mother with young are dangerous. Say so in the SOP, and say who may go in.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
