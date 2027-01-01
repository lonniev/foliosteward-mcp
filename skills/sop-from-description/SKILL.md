---
name: sop-from-description
description: Turn a steward's own account of how a job is done into a clear SOP (Standard Operating Procedure) with links to the people, places, equipment, files, and other SOPs it names.
---

# SOP from Description

The steward tells you how the job is done. You turn that into a page the crew can follow with cold hands and no questions. You do the writing. FolioSteward keeps the SOP, shows it in the app, and exports it as a PDF.

## Read the account

1. Read the whole account before you write. Note the job, what sets it off ("after the last spring snow"), how often, who does it, each piece of equipment, each place, and every other procedure it mentions.
2. Keep to what the steward said. You may split a long sentence into steps and put them in working order. Do not add a torque, a pressure, a part number, a lubricant, or a safety claim that they did not give. If a step seems missing or out of order, ask, or write it as a question under "To confirm".

## Find the records

3. Call `foliosteward_list_family_offices` if you do not have the `office_id`. Then find each thing the account names:
   - equipment: `foliosteward_list_assets`
   - properties and places on them: `foliosteward_list_properties` and `foliosteward_list_zones`
   - people: `foliosteward_list_people`
   - manuals, photos, and receipts: `foliosteward_list_documents`
   - other procedures: `foliosteward_list_sops`
4. Keep the `ref` of each match. Match on what the record says, such as the model, and not on a likely guess. If two records fit, ask which one.
5. If a place has no record, such as a storage pallet, write it in plain words. Add one with `foliosteward_save_zone` only when the steward says it should be a named place.
6. If the same SOP already exists, change that one. Do not save a second.

## Save the SOPs it points to

7. When the account says "see the SOP for ..." and there is none, call `foliosteward_save_sop` with only `office_id`, `subject_ref`, `title`, `category`, and `cadence` "on_demand". Leave `body` out. That saves a title that the app marks as not written yet, and it gives you a `ref` to link to. Never make up its steps. Tell the steward which ones are waiting to be written.

## Write it in markdown

8. Write `body` in simple markdown. Leave the title out, because the page already shows it. Use this shape, and drop a section that would be empty:
   - One or two sentences: what this job does and when it is done.
   - `## Before you start`: what to have at hand, and the SOPs to know first.
   - `## Steps`: one numbered list. Under `###` headings when the job moves between places or machines. Each heading starts its own list at 1.
   - `## Finish`: how the crew knows it is done, and which SOP comes next.
   - `## To confirm`: open questions, only if there are any.
9. Write each step as one action that starts with a verb. Put a caution before the step it protects, as a quote: `> ⚠️ The blower is heavy. Keep feet clear while it comes down.` Use a warning only for a danger the steward named or that the step makes plain.
10. Use an emoji where it helps someone find their place on the page: one on a heading, ⚠️ on a caution. Not on every line.
11. Link to records with an ordinary markdown link whose address is the record's `ref`:
    - equipment or place: `[the snowblower](folio://office/<office_id>/asset/<id>)`
    - person: `[Pat](folio://office/<office_id>/person/<id>)`
    - another SOP: `[Tractor Equipment Repair](folio://office/<office_id>/sop/<id>)`
    - Vault file: `[the operator's manual](folio://office/<office_id>/document/<id>)`
    - a Vault photo shown on the page: `![Coupler locks](folio://office/<office_id>/document/<id>)`
    - a web page: its https address
12. Link a record the first time it comes up, not every time. Write calendar dates as YYYY-MM-DD and the app shows them in words. Leave the next due date out of `body`: it belongs in `next_due`, where the schedule reads it.
13. Keep gate codes, alarm codes, and passwords out of an SOP. Say who holds them.

## Save and check

14. Call `foliosteward_save_sop` with `office_id`, `title`, `subject_ref` (the main asset or property), `category`, `cadence`, `assignee`, and `body`. To change an SOP, add its `sop_id` and only what changed. Everything you omit stays as it is, and `body` is replaced whole, so read it first with `foliosteward_get_by_ref`.
15. The save refuses a link that is not a record in this office. Fix the link. Do not remove it to get the save through. Check `citations` in the answer: each name should be the thing you meant.
16. If the other direction of the job is its own procedure, such as putting the equipment back in autumn, link the two both ways.
17. A job done every day or every week has `cadence` "daily" or "weekly", and a `next_due` for its first day. If the job has a season, follow the `date-for-seasonal-task` playbook to choose `next_due`.
18. Show the steward the finished SOP, and say what you linked, what you left as a title, and what you need them to confirm.

To give the work to someone, cite the SOP: pass `sop_id` to `foliosteward_save_task`. The Task then links to the page.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
