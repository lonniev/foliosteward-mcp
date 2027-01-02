---
name: assign-crew-work
description: Record a chore or job as a Task from a plain request, with its place, crew, person, due date, labor estimate, and instructions, then follow it until it is done.
---

# Assign Crew Work

Use this when someone says "add a chore", "have the crew do this", or "put this on someone's list". A Task says who, what, where, by when, and how. An SOP is the how for work that repeats. The Task's own `description` is the how for work that happens once.

For an outside craftsman who is paid for the job through TaskBooth, follow the `dispatch-artisan` playbook.

## Read the request

Sort what was said into these fields. Each fact goes in its own field, and nothing goes in the wrong one because there was no better place.

- `title`: the job in a few words, starting with a verb. "Buck the fallen tree on the orchard path".
- `description`: what to do, where on the place, and what to do with what is left over. Keep the details the person gave, and add none of your own.
- `subject_ref`: the property, zone, or asset the work is on.
- `crew`: the crew whose work it is, such as "Grounds Crew".
- `assignee_ref`: the one person who has the job. A crew and a person can both be named, and they are two fields.
- `due`: the day it must be finished, as YYYY-MM-DD. Work out "by Sunday" from today's date where the place is. If a weekday and a date disagree, ask.
- `estimated_hours`: the labor expected, in hours. Half an hour is 0.5. Leave it out when nobody gave one.
- `priority`: `high`, `medium`, or `low`, when the person said how urgent it is.

Ask only for what the job cannot be recorded without. That is the office, when there is more than one, and the work itself. A follow-up in another season, such as collecting wood in the spring, is mentioned in the `description`. Offer a second Task for it. Do not add one unasked.

## Find the records

1. Find the place with `foliosteward_list_properties`, or `foliosteward_list_zones` for a part of one, and keep its `ref`. A name that is close to one property, such as a slip of spelling, is that property. Say which one you took. If two could fit, ask.
2. Find the person. `foliosteward_list_staff` has the crew, `foliosteward_list_people` the rest of the directory, and `foliosteward_list_vendors` the vendors. Keep the `ref`. A crew `status` of `off_duty` is worth saying before you assign.
3. If the person has no record, pass their name as `assignee`. Do not make a crew record for them: `foliosteward_save_staff` needs the person's own npub, so never supply one.
4. Call `foliosteward_list_tasks` with the `office_id` and read every page. If the job is already there, change that one. Do not save a second. Use a crew's name as the other Tasks spell it.
5. Call `foliosteward_list_sops` when the work is the kind that repeats, and look for the SOP that fits. If its `written` is false, or there is none, offer the `sop-from-description` playbook. The job can still be assigned without one.

## Save the Task

6. Call `foliosteward_save_task` with `office_id`, `title`, and the fields above that you have, and `sop_id` when an SOP fits.
   With `subject_ref`, the job shows on that page. Leave out `assignee_ref` when nobody has the job yet, and the Task stays open until someone does.
   Then open the new Task with `foliosteward_get_by_ref` and check that each field holds what was asked.
7. If the job takes an asset or a house out of use, check `foliosteward_list_bookings` with its `subject_ref` and the dates. When nobody has it booked, `foliosteward_request_booking` with `kind` "maintenance_hold" keeps it free.
8. Tell the steward what was recorded: the job, the place, the person, the crew, the day, and the estimate. FolioSteward does not send the person a message. Say so, and offer a short note they can send.

## Follow it

9. Move a Task on with `foliosteward_save_task`, `office_id`, `task_id`, and `status`: `open`, `assigned`, `in_progress`, `waiting`, then `done`. `waiting` is for a job held up by a part, the weather, or an answer.
10. To change a date or a person, call it with the `task_id` and only what changed. Everything you omit stays as it is.
11. When the job is done, follow the last part of the `carry-out-sop` playbook, so that the SOP records the run. Then, if a member of the crew has nothing else open, call `foliosteward_save_staff` with `office_id`, `staff_id`, `name`, `staff_npub`, and `status` "available".

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
