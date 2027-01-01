---
name: ready-for-an-emergency
description: Plan for a storm, fire, flood, freeze, or long power cut across the whole estate - who is called, what moves first, how the animals get out - with a sample SOP for a storm.
---

# Ready for an Emergency

Use this to plan on a quiet day. If the emergency is happening now, tell them to call the emergency number first, get people out, and leave belongings behind. Do not start an interview.

## Things a person can say

- "A hurricane is coming on Thursday. What do we do, and in what order?"
- "If the house is on fire, which pictures does the fire crew take?"
- "Who gets the horses out if the barn manager is away?"
- "The power was out for four days last winter. Write down what we learned."

## Ask first

One or two at a time. Stop when you have enough to save something.

- What has happened there before, and what do you fear most?
- Who is on the property at night, and who cannot move quickly?
- Which animals have to be moved, and where would they go?
- After people and animals, what are the five things you would save?
- Who decides to leave, and who decides if that person cannot be reached?

## What to save

- Use one SOP for each danger at each property, with `category` `storm_readiness`. Put the order of work in it: people, animals, then things.
- Link the people it names, so that a phone number is one tap away.
- Put the contents list, photos, and insurance pages in the Vault before they are needed. `paper-into-vault` and `policy-from-declarations` do that.
- Save the place the animals go, the art handler, and the yard that hauls the boat as vendors: `foliosteward_save_vendor`.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Storm is coming | when one is forecast | `on_demand` | `storm_readiness` |
| Fire: get out | practice it with everyone who sleeps there | `annual` | `storm_readiness` |
| Load the animals | practice it | `annual` | `storm_readiness` |
| Long power cut in winter | when it happens | `on_demand` | `storm_readiness` |
| Restock water, food, fuel, and first aid | before the hard season | `annual` | `storm_readiness` |
| Check the call list | dial every number | `quarterly` | `storm_readiness` |
| After the storm | when it is safe | `on_demand` | `storm_readiness` |

## A sample SOP

Title "Storm is coming", `cadence` `on_demand`, `category` `storm_readiness`. The details are invented.

```markdown
What to do from three days before a big storm. The steward says when it starts.

## Before you start
- If officials tell us to leave, we leave. This page stops there.

## Steps
### Three days before
1. Call everyone on the list. Say who stays and who goes.
2. Move the horses to the farm inland. Papers and feed for a week go with them.
3. Have the yard haul the boat, or double her lines.

### The day before
1. Fill the generator and the cars.
2. Bring in furniture, pots, flags, and bins.
3. Close the shutters. Lift rugs and pictures off the lowest floor.
4. Photograph every room, and the outside from each corner.

> ⚠️ Nobody goes on a roof, a ladder, or the dock once the wind is up.

### During
1. Stay inside, away from glass.
2. Everyone checks in with the steward at the agreed times.

## Finish
Each person has checked in. Then the SOP "After the storm" begins.

## To confirm
- Who decides if the steward cannot be reached?
```

## Then do this

1. Call `foliosteward_list_family_offices` and keep the `office_id`. Call `foliosteward_list_properties` with it, and do one property at a time.
2. Call `foliosteward_list_sops` with `category` `storm_readiness`, so that you do not repeat one.
3. Ask which danger to plan for first. Read them the sample, ask "What is different at your place?", and follow `sop-from-description` with their answer. A step goes under Steps only when they said it or agreed to it.
4. Save the rest as titles with `foliosteward_save_sop`: `office_id`, `subject_ref`, `title`, `category`, and `cadence`. Leave `body` out.
5. Give each part to a named person with `assign-crew-work`. A plan nobody has read does not work, so offer a practice day.
6. Offer a printed copy. The app exports an SOP as a PDF, and the network may be down when it is needed.

## Take care

- People first, then animals, then things. Never write a step that sends someone back into a building.
- Local officials, the fire service, and the vet know more than this page. Ask them to read the plan.
- FolioSteward does not watch the weather or sound an alarm. Say so.
- The sample is from an invented household. Never save it as it stands.
