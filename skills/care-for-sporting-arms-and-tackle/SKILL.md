---
name: care-for-sporting-arms-and-tackle
description: Start looking after shotguns, rifles, historic arms, archery gear, fishing tackle, and shooting days - what to ask, what to save, a year of jobs, and a sample SOP for a check of the gun room.
---

# Care for Sporting Arms and Tackle

For sporting shotguns and rifles, antique arms and armor, archery gear, fly rods, and the gun room. For a range or a clay ground see `care-for-sport-grounds`.

## Things a person can say

- "My father left a pair of side-by-sides. What do we have to do first?"
- "Who holds the gun room keys?"
- "We have a shooting day in November. Work backwards from that."
- "The fly rods need new lines before the salmon trip."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is there, and who owns each one?
- Is everything locked up now, and who holds the keys?
- Who may use them?
- Have any been inherited or brought in from another state or country?

## What to save

- One asset for each arm, or for a matched pair. The identifier kind is `serial_number`. Save its owner with `foliosteward_save_stakeholder`.
- Save who holds the keys. Never save where the keys or the combination are.
- Tackle can be one asset for each set, tagged "Fishing".
- Papers worth asking for: licenses, transfer papers, certificates, appraisal, insurance, and maker's letters.
- People worth saving: gunsmith, gamekeeper, licensed dealer, shooting instructor, and ghillie or guide.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Check the gun room | any fixed day | `monthly` | `general` |
| Renew licenses | well before the date | `annual` | `general` |
| Service by the gunsmith | after the season | `annual` | `vendor_protocol` |
| Ready a shooting day | each day | `on_demand` | `general` |
| Refresher with the instructor | before the season | `annual` | `general` |
| Check rods, reels, and waders | before the trip | `annual` | `maintenance` |

## A sample SOP

Title "Check the gun room", `cadence` `monthly`, `category` `general`. The details are invented.

```markdown
Confirm that everything is there and locked. Two authorized people do this together.

## Before you start
- Have the list. Both people are authorized by law and by the owner.

## Steps
1. Check the door, the cabinet, and the alarm contact for signs of force.
2. Count against the list. Do not handle more than you must.

> ⚠️ Treat every firearm as loaded. If you are not trained to check it, do not touch it.

3. Check that ammunition is locked away in its own place.
4. Read the humidity and look for rust.
5. Sign and date the list, both of you.
6. Lock up, and each of you tests the door.

> ⚠️ If one is missing, lock the room, touch nothing, and call the owner and counsel at once.

## Finish
Two signatures and a locked door.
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

- Ownership, storage, inheritance, and travel laws differ by state and country. Counsel or a licensed dealer answers first.
- If anyone in the house may be at risk of harming themselves or others, moving the arms off the property comes before every other job.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
