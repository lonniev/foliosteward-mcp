---
name: care-for-dogs-and-companions
description: Start looking after family dogs, cats, parrots, aquariums, and working dogs - what to ask, what to save, a year of jobs, and a sample SOP for a pet sitter.
---

# Care for Dogs and Companion Animals

For family dogs and cats, hounds, gun dogs, protection dogs, parrots, reptiles, and aquariums.

## Things a person can say

- "Biscuit is a nine-year-old Labrador who will eat anything."
- "We are away for two weeks. Write a page for the dog sitter."
- "When are the dogs' shots due?"
- "The parrot will outlive me. Who takes him?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- Who are they, and how old?
- What do they eat, and what must they never eat?
- Who is the vet, and who goes in an emergency?
- Do they travel with you?

## What to save

- One asset for each animal, by name, with a tag such as "Dog". A microchip is `other`. A pedigree number is `registration`. An aquarium is one asset.
- Vet visits are service records.
- A pet is family to most people. Use its name, and never ask what it is worth unless the steward raises it.
- Papers worth asking for: vaccination certificates, microchip record, pedigree, insurance, and travel papers.
- People worth saving: vet, emergency animal hospital, walker, groomer, trainer, and sitter.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Look after the dogs while we are away | each trip | `on_demand` | `general` |
| Vet check and vaccinations | the same month each year | `annual` | `vendor_protocol` |
| Flea, tick, and heartworm treatment | as the vet says | `monthly` | `general` |
| Groom | as the breed needs | `quarterly` | `vendor_protocol` |
| Renew licenses and update the microchip | each year, and after a move | `annual` | `general` |
| Prepare travel papers | as soon as a trip is planned | `on_demand` | `general` |
| Service the aquarium | as the aquarist sets | `monthly` | `vendor_protocol` |

## A sample SOP

Title "Look after Biscuit while we are away", `cadence` `on_demand`, `category` `general`. The details are invented.

```markdown
Everything a sitter needs for one old Labrador.

## Before you start
- Meet Biscuit once while the family is home.
- Put the vet's number in your phone.

## Steps
### Morning, 7:00
1. Let him out on the lead. He is slow on the steps.
2. Feed him from the labeled box. One box is one meal.
3. Give the pill in a piece of cheese. Watch him swallow it.

### Evening, 6:00
1. Feed him the evening box.
2. Walk the meadow loop, on the lead.

> ⚠️ No chocolate, grapes, onions, or cooked bones. If he eats one, call the vet at once.

3. Send the family one photo.

## Finish
He is in the kitchen, the gate is shut, and the lamp is on.

## To confirm
- How much may the vet spend before calling you?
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

- The vet sets medicines. Copy the label exactly.
- Tell any visitor about a dog that guards or bites, before they arrive.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
