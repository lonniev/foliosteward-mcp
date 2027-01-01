---
name: care-for-anything
description: Start looking after something no other care guide covers, such as a telescope, a railway carriage, a family chapel, or a hot-air balloon - five questions that turn any possession into a record, a year of jobs, and an SOP.
---

# Care for Anything Else

For any possession that the other care guides miss. Look in the table in `get-started` first, because a submarine is in `care-for-yachts` and a bronze lion is in `care-for-art-and-sculpture`.

## Things a person can say

- "We have an observatory on the hill. Can you look after that?"
- "I own a railway carriage. Is that silly?"
- "There is a family chapel, and a bell that has to be rung on Founders' Day."
- "I do not know what this is, but my aunt said never to lose it."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is it, and what do you call it?
- Where is it, and who touches it?
- What would ruin it: water, cold, sun, neglect, a missed date?
- What happens every week, every season, and every year?
- Who would you call if it broke tonight?

## What to save

- One asset, with the name the family uses and one or two plain tags. If it is a place, save a zone or a property.
- Any number stamped on it is a `serial_number`, a `registration`, or `other`.
- The answer to "what would ruin it" is the first SOP to write.
- Papers worth asking for: the receipt, the manual, the insurance, photos, and the story of how it came to the family.
- People worth saving: the one person who understands it, and the one who would learn from them.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Look it over | any fixed day | `monthly` | `general` |
| Protect it for the hard season | before that season | `seasonal` | `seasonal` |
| Bring it back into use | after that season | `seasonal` | `seasonal` |
| Have a specialist inspect it | the same month each year | `annual` | `vendor_protocol` |
| Renew its papers and insurance | before they end | `annual` | `general` |
| What to do when it breaks | when it happens | `on_demand` | `general` |

## A sample SOP

Title "Open the observatory for an evening", `cadence` `on_demand`, `category` `general`. The details are invented.

```markdown
Show guests the sky without harm to the telescope.

## Before you start
- Look at the cloud forecast at noon. Cancel early if it is poor.

## Steps
1. Open the dome an hour before, so that the air inside cools.
2. Take the cover off the telescope and hang it up.
3. Turn on the red lights, and no others.
4. Point the telescope at the moon or a bright planet first.
5. Let guests look, and not touch.

> ⚠️ Never point it at the sun. It blinds at once.

6. Park the telescope, cover it, and close the dome.

## Finish
The dome is shut, the heater is on, and the guest book is signed.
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

- If you do not know the thing, say so. Ask the person who does, and do not fill gaps with likely guesses.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
