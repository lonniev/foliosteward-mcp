---
name: care-for-rental-properties
description: Start looking after a house, cottage, shop, or farm that is let to others - what to ask, what to save, a year of jobs, and a sample SOP for a change of tenant.
---

# Care for a Rented Property

For a let house, cottage, apartment building, shop, farm lease, or holiday rental that the family owns.

## Things a person can say

- "We let the gatehouse to the Kowalskis. The lease ends in June."
- "Who do the tenants call when the boiler stops?"
- "The beach house is rented by the week in summer. Write up the turnover."
- "What does each rental cost us to keep?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is let, to whom, and until when?
- Who do the tenants call, day or night?
- What does the lease make us responsible for?
- Does an agent manage it?

## What to save

- The building is a property. Save `monthly_income_usd` and `monthly_carrying_cost_usd` only when the steward gives them.
- Save the tenant and the agent as people, and the lease in the Vault with `foliosteward_save_document` and its end date as `expires_at`.
- Leave a tenant's identity papers, bank details, and credit report out.
- Papers worth asking for: the lease, deposit receipt, condition photos, safety certificates, and the landlord's policy.
- People worth saving: letting agent, tenant, cleaner, and handyman.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Change of tenant | each time | `on_demand` | `housekeeping` |
| Decide on the renewal | well before the lease's notice date | `annual` | `general` |
| Inspect the property | with the notice the lease requires | `annual` | `maintenance` |
| Renew safety certificates | before they lapse | `annual` | `maintenance` |
| Turn over a holiday let | between guests | `on_demand` | `housekeeping` |
| Review rent and costs | before the budget | `annual` | `general` |

## A sample SOP

Title "Change of tenant", `cadence` `on_demand`, `category` `housekeeping`. The details are invented.

```markdown
Hand the property from one tenant to the next with no argument about its condition.

## Before you start
- Read the lease for the notice, the deposit, and what must be left.
- Have the photos from the day the last tenant moved in.

## Steps
### Moving out
1. Walk through with the tenant and the old photos.
2. Photograph every room, meter, and any damage.
3. Take meter readings and count the keys.

### Between
1. Have the locks changed or recoded. Do not write the code here.
2. Book cleaning and repairs.
3. Test the alarms, the heating, and the hot water.

### Moving in
1. Photograph every room again.
2. Walk through with the new tenant and show the shut-offs.
3. Give them one number to call.

## Finish
Both sets of photos and the signed lease are in the Vault.

## To confirm
- The deadline for returning the deposit.
```

## Then do this

1. Call `foliosteward_list_family_offices` and keep the `office_id`. If there is no office yet, follow `onboard-estate` for its first part, then come back.
2. Call `foliosteward_list_properties` and `foliosteward_list_zones` with it. If the place is already there, use that one. Do not save a second.
3. Add a new property with `property-from-parcel`, or with `foliosteward_save_property` when there is no public record. Add a place inside a property with `foliosteward_save_zone`: `office_id`, `property_id`, and `name`. Save a fixture or machine with `foliosteward_save_asset`. Keep each `ref`.
4. Read the person three or four jobs from the table, and ask which they already do, who does them, and when. Call `foliosteward_list_sops` first, so that you do not repeat one.
5. Save each job they choose with `foliosteward_save_sop`: `office_id`, `subject_ref`, `title`, `category`, `cadence`, and `next_due` when they gave a date. Leave `body` out. The app shows it as not written yet.
6. Offer to write one now. Read them the sample, ask "What do you do differently?", and follow `sop-from-description` with their answer. A step goes under Steps only when they said it or agreed to it. Anything else from the sample goes under "To confirm", or is left out.
7. Next: `paper-into-vault` for papers, `assign-crew-work` to give someone a job, and `date-for-seasonal-task` for a job that waits on the weather.

## Take care

- Deposits, notice, entry, and eviction are set by local law. Counsel or the letting agent decides.
- Choose tenants only through the agent or counsel. Do not screen or rank people here.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
