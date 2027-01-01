---
name: assign-crew-work
description: Give someone a Task with a place, a due date, and the SOP to follow, then follow it until it is done.
---

# Assign Crew Work

A Task says who, what, where, by when, and how. The SOP is the how.

For an outside craftsman who is paid for the job through TaskBooth, follow the `dispatch-artisan` playbook.

## Choose who and how

1. Find the person the steward named. `foliosteward_list_staff` has the crew, `foliosteward_list_people` the rest of the directory, and `foliosteward_list_vendors` the vendors. Keep the `ref`. A crew `status` of `off_duty` is worth saying before you assign.
2. If the person has no record, pass their name as `assignee`. Do not make a crew record for them: `foliosteward_save_staff` needs the person's own npub, so never supply one.
3. Call `foliosteward_list_sops` and look for the SOP that fits the job. If its `written` is false, or there is none, offer the `sop-from-description` playbook. The job can still be assigned without one.
4. Call `foliosteward_list_tasks` to check that the job is not already there. Change that one. Do not save a second.

## Save the Task

5. Call `foliosteward_save_task` with `office_id`, `title`, `subject_ref`, `assignee_ref`, `due` (YYYY-MM-DD), `priority`, and `sop_id`.
   `subject_ref` is the `ref` of the asset, property, or zone the work is on. With it, the job shows on that page.
   Leave out `assignee_ref` when nobody has the job yet. The Task then stays open until someone does.
6. Start the title with a verb: "Change the tractor over to the front loader". Keep the method in the SOP and not in the title.
7. If the job takes an asset or a house out of use, check `foliosteward_list_bookings` with its `subject_ref` and the dates. When nobody has it booked, `foliosteward_request_booking` with `kind` "maintenance_hold" keeps it free.
8. FolioSteward does not send the person a message. Tell the steward so, and offer a short note they can send, with the job, the date, and the SOP's name.

## Follow it

9. Move a Task on with `foliosteward_save_task`, `office_id`, `task_id`, and `status`: `open`, `assigned`, `in_progress`, `waiting`, then `done`. `waiting` is for a job held up by a part, the weather, or an answer.
10. To change a date or a person, call it with the `task_id` and only what changed. Everything you omit stays as it is.
11. When the job is done, follow the last part of the `carry-out-sop` playbook, so that the SOP records the run. Then, if a member of the crew has nothing else open, call `foliosteward_save_staff` with `office_id`, `staff_id`, `name`, `staff_npub`, and `status` "available".

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
