---
name: care-for-tractors-and-equipment
description: Start looking after tractors, mowers, snowblowers, utility vehicles, snowmobiles, and power tools - what to ask, what to save, a year of jobs, and a sample SOP for changing an attachment.
---

# Care for Tractors and Equipment

For tractors, loaders, mowers, snowblowers, utility vehicles, snowmobiles, chippers, chainsaws, and trailers. To add one from the dealer's paperwork, use `equipment-from-sales-agreement`. To value one, use `equipment-valuation`.

## Things a person can say

- "Every spring I take the snowblower off the tractor and put the loader on. Let me tell you how."
- "Here is the sales agreement for the new mower."
- "How many hours are on the tractor?"
- "Who is allowed to run the chipper?"

## Ask first

One or two at a time. Stop when you have enough to save something.

- What machines are there, and what goes with each one?
- What changes over between summer and winter?
- Who may run it, and who taught them?
- Who repairs it?

## What to save

- The machine is one asset. Each attachment is another, and they share a tag such as the model.
- The plate gives a `serial_number`. Engine hours go in a service record (`foliosteward_save_service_record`), as `usage_reading` with `usage_unit` "hours".
- Say where each attachment is parked. A zone such as "Machine shed" helps.
- Papers worth asking for: the sales agreement, operator's manual, parts list, and warranty.
- People worth saving: dealer, field mechanic, and operator.

## A year of jobs

| Job | When | `cadence` | `category` |
| --- | --- | --- | --- |
| Change over to summer equipment | after the last snow | `seasonal` | `seasonal` |
| Change over to winter equipment | before the first snow | `seasonal` | `seasonal` |
| Grease and check over | in the working season | `monthly` | `maintenance` |
| Change oil and filters | by hours, as the maker says | `annual` | `maintenance` |
| Sharpen and balance mower blades | in the mowing season | `monthly` | `maintenance` |
| Store small engines | end of season | `seasonal` | `seasonal` |
| Check guards and safety switches | before the season | `annual` | `maintenance` |

## A sample SOP

Title "Mount the front loader", `cadence` `seasonal`, `category` `seasonal`. The details are invented.

```markdown
Put the loader on the tractor for summer. Needs level ground and two people.

## Before you start
- Finish the SOP that takes the snowblower off.
- Have gloves, rags, and the operator's manual.

## Steps
1. Drive slowly between the loader arms until the frame meets its mounts.
2. Set the parking brake, stop the engine, and take the key.
3. Wipe each hydraulic coupler, then connect it by its color mark.

> ⚠️ Keep hands and feet out from under the arms. Never reach across them while the engine runs.

4. Start the engine. Move the arms a little to seat the frame.
5. Stop the engine and put in both locking pins.
6. Fold up the stands.
7. Raise and lower the arms twice. Look for leaks.

## Finish
Both pins are in, nothing leaks, and the blower is covered on its pallet.

## To confirm
- Does the rear ballast go on before or after the loader?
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

- Roll-overs, spinning shafts, and raised loads kill. Keep every guard, belt, and roll bar in the SOP.
- Only trained adults run it. Ask who they are and write their names.
- The sample and the table show what other households do. They are not advice about this one. Never save the sample as it stands.
- Give a daily or weekly SOP a `next_due`, so that it starts. Put its time of day in the SOP. Morning and evening are two SOPs.
