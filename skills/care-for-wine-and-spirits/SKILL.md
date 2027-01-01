---
name: care-for-wine-and-spirits
description: Start looking after a wine cellar, rare spirits, or a humidor - what to ask, what to save, a year of jobs, and a sample SOP for bringing up wine for dinner.
---

# Care for Wine, Spirits, and Cigars

For a wine cellar, a wine fridge, bottles stored with a merchant, casks, rare spirits, and humidors.

## Things a person can say

- "We have about two thousand bottles and no list."
- "Nobody opens the 1982s without asking me."
- "The cellar alarm went off while we were in Paris. What should the housekeeper do?"
- "Dinner for twelve on Saturday. What should come up, and when?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- Where is the wine kept, at home or with a merchant?
- Is there a list or a cellar app already?
- Which bottles are for every day, and which are not?
- What cools the cellar, and who repairs it?

## What to save

- Save the cellar as one asset, with a tag such as "Wine". Save a case or a bottle by itself only when it is insured by itself.
- Keep the bottle list in the cellar app or in a Vault file, and say in the SOP which one is right.
- The cooling unit is its own asset, because it is what fails.
- Papers worth asking for: the bottle list, storage account, purchase invoices, insurance schedule, and cooling unit manual.
- People worth saving: sommelier or cellar consultant, merchant, butler, and refrigeration engineer.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Bring up wine for dinner | each dinner | `on_demand` | `housekeeping` |
| Check temperature and humidity | any fixed day | `monthly` | `maintenance` |
| Answer the cellar alarm | when it sounds | `on_demand` | `storm_readiness` |
| Service the cooling unit | before summer | `annual` | `maintenance` |
| Count the cellar against the list | winter | `annual` | `general` |
| Plan what to drink, buy, and sell | after the count | `annual` | `general` |
| Check humidor water and hygrometer | any fixed day | `monthly` | `maintenance` |

## A sample SOP

Title "Bring up wine for dinner", `cadence` `on_demand`, `category` `housekeeping`. The details are invented.

```markdown
The right bottles, at the right temperature, and the list kept true.

## Before you start
- Have the menu, the number of guests, and the host's choice in writing.

## Steps
1. The morning before, find each bottle on the list and then on the rack.
2. If a bottle is marked "ask first", ask, even when the host chose it.
3. Carry old bottles level, and stand them up so that the sediment settles.
4. Put whites and champagne to chill at the time the sommelier gave.
5. Open one bottle and smell it before the guests sit down.
6. Have one spare of each ready.
7. Take every opened bottle off the list that night.

## Finish
The list matches the racks, and unopened bottles are back in their places.

## To confirm
- Which bottles are decanted, and how long before?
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

- Selling or shipping alcohol is regulated. Ask the merchant.
- A failed cooling unit is urgent in summer. Name the person to call at night.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
