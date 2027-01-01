---
name: care-for-digital-holdings
description: Start looking after domain names, photo libraries, online accounts, bitcoin and hardware wallets, royalties, patents, and trademarks - what to ask, what to save, a year of jobs, and a sample SOP for renewing domain names. Never collects passwords or keys.
---

# Care for Digital Holdings

For domain names, family websites, photo and video libraries, online accounts, bitcoin and other digital assets, hardware wallets, royalties, patents, trademarks, and software licenses.

## Things a person can say

- "The family name dot com is ours. Make sure we never lose it."
- "If I am hit by a bus, who knows where the photos are?"
- "We hold some bitcoin. How do I record it without saying too much?"
- "When does the trademark renew?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What is it, and who holds it today?
- What date would lose it if nobody acted?
- Who would take over, and do they know it?
- Which adviser already looks after this?

## What to save

- One asset for each holding, with a tag such as "Domain" or "Digital". A patent or trademark number is `registration`.
- Record that a thing exists, who is responsible, and who steps in. Nothing that opens it.
- For bitcoin, ask the steward whether to record it at all. The fact that it exists is sensitive.
- Papers worth asking for: registrar invoices, trademark and patent certificates, royalty statements, and counsel's letter of instruction.
- People worth saving: technology adviser, intellectual property lawyer, custodian, executor, and archivist.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Renew domain names | two months before they end | `annual` | `general` |
| Test that the photo backup restores | open ten files | `quarterly` | `maintenance` |
| Confirm who takes over each account | any fixed month | `annual` | `general` |
| Check that the hardware wallet still works | by its holder, alone | `annual` | `maintenance` |
| Renew trademarks and patents | with counsel, well before the date | `annual` | `vendor_protocol` |
| Remove access for people who left | the day they leave | `on_demand` | `general` |

## A sample SOP

Title "Renew the family's domain names", `cadence` `annual`, `category` `general`. The details are invented.

```markdown
Keep every name the family owns. Done two months before the first one ends.

## Before you start
- Ask the technology adviser for the list of names and end dates.
- Ask who holds the registrar sign-in. Do not ask for the password.

## Steps
1. Compare the adviser's list with the assets here. Add any that are missing.
2. Ask the family which names to keep. Keep any that carry family email.
3. Have the holder renew each one, for several years when the family agrees.
4. Have the holder check that automatic renewal is on and the payment card is current.
5. Check that the contact email still reaches a person.

> ⚠️ Renewal letters by post or email are often a trick. Go only to the registrar the adviser named.

6. File each receipt in the Vault.

## Finish
Each name has a new end date, and two people know who holds the sign-in.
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

- Never ask for, read, or save a password, a PIN, a private key, or a seed phrase. If someone gives you one, do not repeat it. Tell them to treat it as exposed, and to change it or move the funds.
- Counsel decides how a digital holding passes to heirs.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
