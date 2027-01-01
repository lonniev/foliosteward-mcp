---
name: care-for-poultry-and-pigeons
description: Start looking after chickens, ducks, geese, peafowl, swans, and pigeons - what to ask, what to save, a year of jobs, and a sample SOP for shutting up the coop.
---

# Care for Poultry and Pigeons

For chickens, ducks, geese, turkeys, guinea fowl, peafowl, swans, and racing, show, or homing pigeons.

## Things a person can say

- "We have thirty hens and a fox problem."
- "The pigeons race from May. Keep track of the good ones."
- "Who shuts the coop when we are away?"
- "The peacocks wake the guests. Where do they go in June?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What birds, and roughly how many?
- Who feeds them, and who closes them in?
- What has been getting at them?
- Are they pets, layers, racers, or show birds?

## What to save

- Save a flock or a loft as one asset, tagged "Poultry" or "Pigeons". Save a bird by itself only when it is valuable or named. Its leg band is `registration`.
- The coop or the loft is a zone.
- Put head counts and losses in the SOP run's notes.
- Papers worth asking for: flock registration, vet records, race and pedigree papers, and hatchery receipts.
- People worth saving: keeper, poultry or avian vet, race club secretary, and feed store.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Let out and feed | every morning | `on_demand` | `general` |
| Shut up for the night | every dusk | `on_demand` | `general` |
| Clean out the coop or loft | any fixed day | `monthly` | `housekeeping` |
| Check for mites, lice, and bumblefoot | any fixed day | `monthly` | `maintenance` |
| Vaccinate the racing team | as the vet plans, before the season | `annual` | `vendor_protocol` |
| Winter the coop | before the first hard freeze | `seasonal` | `seasonal` |
| Walk the fence for holes | any fixed day | `monthly` | `maintenance` |

## A sample SOP

Title "Shut up the coop for the night", `cadence` `on_demand`, `category` `general`. The details are invented.

```markdown
Get every bird in and safe at dusk. Takes ten minutes.

## Before you start
- Bring a torch and a bucket.

## Steps
1. Wait until the birds have gone in by themselves.
2. Count them. The number is on the coop door.
3. Look for one that is hunched, limping, or alone.
4. Collect the last eggs.
5. Lift the feed, so that it does not draw rats.
6. Close and latch the pop door and the keeper's door. Pull each one to test it.

> ⚠️ Several sick or dead birds at once can be bird flu. Touch nothing, keep people away, and call the vet.

## Finish
The count is right, both latches are tested, and your boots are scrubbed.

## To confirm
- What do we do when one is missing?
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

- Wash hands and change boots between flocks. Keep poultry boots away from falcons and wild birds.
- Local rules may limit roosters, numbers, and sales. Ask before adding birds.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- FolioSteward has no daily or weekly cadence. Save such a job as `on_demand`, and put its days and times in the SOP.
