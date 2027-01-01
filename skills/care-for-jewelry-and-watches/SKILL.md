---
name: care-for-jewelry-and-watches
description: Start looking after jewelry, watches, tiaras, couture, furs, and handbags - what to ask, what to save, a year of jobs, and a sample SOP for taking a piece out for an evening.
---

# Care for Jewelry, Watches, and Wardrobe

For jewelry, loose stones, watches, tiaras, couture, wedding gowns, furs, and handbags.

## Things a person can say

- "Add my grandmother's emerald ring. Here is the appraisal."
- "Which watches are due for service?"
- "When a piece leaves the safe, I want to know who has it."
- "The furs go to cold storage in April."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is the piece, and whose is it?
- Is it kept at home, at a bank, or at a jeweler?
- Is there an appraisal, and how old is it?
- Who besides you may take it out?

## What to save

- One asset for each piece worth insuring by itself. A watch has a `serial_number`. A stone's laboratory report number is `other`.
- Save the owner with `foliosteward_save_stakeholder`, because these pieces often belong to one person and not to the household.
- Say who can open the safe. Never save where the safe is, or its code.
- Papers worth asking for: appraisal, stone report, receipt, service papers, and insurance schedule.
- People worth saving: jeweler, watchmaker, appraiser, furrier, textile conservator, and lady's maid or valet.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Take a piece out and return it | each time | `on_demand` | `general` |
| Count the pieces against the list | two people together | `quarterly` | `general` |
| Check prongs and clasps | by the jeweler | `annual` | `vendor_protocol` |
| Service the watches | as each maker says | `on_demand` | `vendor_protocol` |
| Update appraisals | as the insurer asks | `on_demand` | `vendor_protocol` |
| Send furs to cold storage | spring | `seasonal` | `seasonal` |
| Air and check stored couture | autumn | `annual` | `housekeeping` |

## A sample SOP

Title "Take a piece out for an evening", `cadence` `on_demand`, `category` `general`. The details are invented.

```markdown
Know where each piece is, and get it home again.

## Before you start
- The owner, or the person the owner named, has asked for the piece.

## Steps
1. Two people open the safe together.
2. Photograph the piece, front and clasp.
3. Write down the piece, who is taking it, and the day it comes back.
4. Check the clasp and the stones. If anything moves, it stays home.
5. Hand it over in its own case.
6. For travel abroad, ask the insurer whether the piece is covered there.

### When it comes back
1. Compare it with the photo.
2. Wipe it with the soft cloth in its case, and nothing else.
3. Return it to the safe, and close the line in the log.

> ⚠️ If a piece is not back by its day, tell the owner the same morning.

## Finish
Every line in the log has a return date.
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

- Never write a safe's place or code, or the days that the house is empty.
- Ask the jeweler before any cleaning. Pearls, opals, and emeralds are easily spoiled.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
