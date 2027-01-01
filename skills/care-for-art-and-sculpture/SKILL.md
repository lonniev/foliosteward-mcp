---
name: care-for-art-and-sculpture
description: Start looking after paintings, works on paper, photographs, sculpture, outdoor pieces, and digital art - what to ask, what to save, a year of jobs, and a sample SOP for a condition check.
---

# Care for Art and Sculpture

For paintings, drawings, prints, photographs, sculpture, outdoor pieces, tapestries, installations, and video or digital art.

## Things a person can say

- "Here are photos of every picture in the library. Add them."
- "A museum wants to borrow the Hartley for six months. What do we need?"
- "Nobody dusts the bronze in the garden without asking Ana."
- "When was the collection last appraised?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is the work, who made it, and where does it hang?
- Who advises you: a curator, a conservator, a dealer?
- Is there an inventory already?
- Is anything lent, promised, or held by a trust?

## What to save

- One asset for each work, named by artist and title, tagged "Fine art". An inventory number is `other`.
- The room is a zone. When a work moves, change the record the same day.
- Each owner is a stakeholder: `foliosteward_save_stakeholder`. Value comes only from an appraisal or invoice, with `valuation_source` and `valuation_as_of`.
- Papers worth asking for: invoice, provenance, certificate, appraisal, condition report, loan agreement, and export or import papers.
- People worth saving: curator, conservator, art handler, framer, appraiser, and fine-art insurer.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Check condition | the same month each year | `annual` | `maintenance` |
| Read temperature, humidity, and light | any fixed day | `monthly` | `maintenance` |
| Check locations against the inventory | any fixed month | `annual` | `general` |
| Update the appraisal | as the insurer asks | `on_demand` | `vendor_protocol` |
| Wax the outdoor bronze | by the conservator, in warm dry weather | `annual` | `vendor_protocol` |
| Send a work on loan | each loan | `on_demand` | `vendor_protocol` |
| Move art away from fire or flood | practice the order | `annual` | `storm_readiness` |

## A sample SOP

Title "Check the condition of a work", `cadence` `annual`, `category` `maintenance`. The details are invented.

```markdown
Look closely once a year, so that a small change is seen early. Look, and do not touch.

## Before you start
- Open last year's photos.
- Have a torch, a camera, and a notebook. No pens, drinks, or food.

## Steps
1. Photograph the whole work straight on, in the same light as last year.
2. Hold the torch low at one side. Look for lifting, cracks, and ripples.
3. Photograph each change from last year with a ruler beside it. Keep the ruler off the work.
4. Look at the frame, the wire, and the wall fixings.
5. Look for insect dust, damp, and direct sun.

> ⚠️ Never wipe, spray, or push back a loose flake. Close the room and call the conservator.

6. File the photos in the Vault, with the work's name and the date.

## Finish
The work has a dated set of photos, and the conservator has seen anything new.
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

- Only a conservator cleans or repairs. Housekeepers need to know which pieces are not theirs to dust.
- Keep a work's location and value out of outside searches and messages. The CPA and counsel decide on gifts, loans, and taxes.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
