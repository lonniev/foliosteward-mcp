---
name: care-for-memberships-and-shares
description: Start looking after club memberships, jet cards, fractional aircraft and homes, boxes and season seats, timeshares, and burial plots - what to ask, what to save, a year of jobs, and a sample SOP for booking a jet card flight.
---

# Care for Memberships and Shares

For club and golf memberships, jet cards, shares in an aircraft, yacht, horse, or house, timeshares, theater boxes, season seats, medical concierge plans, storage units, and family burial plots.

## Things a person can say

- "We have a jet card with hours that run out in March."
- "Which clubs do we still pay for and never use?"
- "My son wants the box on Friday. Is it free?"
- "We own an eighth of a house in Tuscany. Which weeks are ours?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is it, and in whose name?
- What does it cost each year, and when is it billed?
- What runs out, and when?
- Who in the family may use it, and how do they book?

## What to save

- One asset for each membership or share, with a tag such as "Club" or "Share". A member or contract number is `other`. Leave out a card number, a PIN, or a login.
- Put the contract in the Vault with `foliosteward_save_document` and its end date as `expires_at`.
- Turns to use it are bookings: `foliosteward_request_booking`.
- Papers worth asking for: the contract, rules, fee schedule, share certificate, and usage statement.
- People worth saving: club secretary, account manager, co-owners, family assistant, and concierge doctor.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Book a flight on the jet card | each trip | `on_demand` | `vendor_protocol` |
| Check hours, points, and guest passes left | any fixed month | `quarterly` | `general` |
| Decide which to keep | before the notice date | `annual` | `general` |
| Choose next year's weeks | when the schedule opens | `annual` | `general` |
| Update who may use it | after a birthday, wedding, or divorce | `on_demand` | `general` |
| Visit and tend the family plot | spring | `annual` | `general` |

## A sample SOP

Title "Book a flight on the jet card", `cadence` `on_demand`, `category` `vendor_protocol`. The details are invented.

```markdown
Get the right aircraft at the contract rate.

## Before you start
- Know the travelers, the luggage, any pets, and how flexible the time is.
- Read how many hours are left and when they end.

## Steps
1. Check the date against the contract's peak days. They cost more and need longer notice.
2. Call the desk. Give the airports, the time, and the number of people.
3. Ask for the aircraft type, the hours it will use, and the last time to cancel free of charge.
4. Get the confirmation in writing.
5. Put the cancel-by time in the steward's calendar.
6. After the trip, compare the statement with the hours you were told.

## Finish
The confirmation is filed, and the hours left are written in the run's notes.

## To confirm
- Who may approve a peak-day flight?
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

- Look for automatic renewal and its notice date first. It is where money is lost.
- Counsel reads a shared-ownership agreement before a share is sold, lent, or left to someone.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
