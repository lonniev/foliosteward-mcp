---
name: care-for-collections
description: Start looking after rare books, manuscripts, furniture, rugs, silver, coins, stamps, maps, memorabilia, and family archives - what to ask, what to save, a year of jobs, and a sample SOP for packing the silver.
---

# Care for Collections and Heirlooms

For rare books, manuscripts, maps, antique furniture, rugs, silver, porcelain, clocks, coins, bullion, stamps, toys, memorabilia, natural history, and family letters and photographs. For paintings see `care-for-art-and-sculpture`.

## Things a person can say

- "My father collected maps. I do not know what half of them are."
- "The silver comes out at Thanksgiving, and some always goes missing."
- "Three boxes of family letters are in the attic. Where do we start?"
- "The tall clock is wound on Sundays by one person only."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is the collection, and who started it?
- Is there a list, even an old one?
- Which five pieces matter most, and why?
- Who should have it one day?

## What to save

- Begin with the collection as one asset. Then add the pieces that matter most, each with the collection's name as a tag.
- Record the family's story of a piece in words the family used. Put letters and labels in the Vault.
- Who should inherit is a question for counsel. Save the wish as a question, and not as a fact.
- Papers worth asking for: old inventories, receipts, appraisals, auction records, letters, and insurance schedule.
- People worth saving: specialist dealer, appraiser, conservator, archivist, clockmaker, and rug cleaner.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Set out and put away the silver | each large dinner | `on_demand` | `housekeeping` |
| Look for moth, worm, and damp | spring and autumn | `seasonal` | `maintenance` |
| Turn rugs and check the pads | any fixed month | `annual` | `housekeeping` |
| Oil and regulate the clocks | by the clockmaker | `on_demand` | `vendor_protocol` |
| Count against the list | winter | `annual` | `general` |
| Scan a box of the archive | one box at a time | `quarterly` | `general` |
| Update the appraisal | as the insurer asks | `on_demand` | `vendor_protocol` |

## A sample SOP

Title "Put away the silver after dinner", `cadence` `on_demand`, `category` `housekeeping`. The details are invented.

```markdown
Count every piece back in before anyone goes home.

## Before you start
- Have the count card from when the silver came out.
- Keep a lined tray for each kind of piece.

## Steps
1. Gather the silver before the plates are scraped.
2. Look in the napkins and the rubbish. That is where pieces go missing.
3. Count each kind against the card.

> ⚠️ No dishwasher. Keep hollow-handled knives out of soaking water.

4. Wash by hand in warm water with mild soap. Dry at once.

5. Roll each set in its own cloth.
6. Put the card in the chest with tonight's date and your initials.

## Finish
The card and the chest agree. If not, tell the butler tonight, and keep the rubbish until morning.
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

- Some old pieces hold ivory, tortoiseshell, feathers, or relics. Selling or moving them may be against the law, so ask counsel first.
- Old is not the same as dirty. Ask a conservator before anyone polishes, glues, or refinishes.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
