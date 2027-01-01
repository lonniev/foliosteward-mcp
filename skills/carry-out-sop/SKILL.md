---
name: carry-out-sop
description: Walk someone through an SOP (Standard Operating Procedure) one step at a time, then record the run, close the assignment that cited it, and improve the SOP from what was learned.
---

# Carry Out an SOP

Someone is about to do the job, often with their hands full. Read the steps to them, keep their place, and record what happened.

## Open it

1. Call `foliosteward_list_sops` with the `office_id` and find the job. If the work came as an assignment, its `sop_id` names the SOP.
2. Call `foliosteward_get_by_ref` with the SOP's `ref`. Read the `body`, the `notes`, and `recent_runs`, which hold what went wrong before.
3. If `written` is false, the SOP is only a title. Say so, and offer the `sop-from-description` playbook. Never make up the steps.
4. Say what the job needs before it starts: the tools, the open space, the second pair of hands. Mention anything a recent run warns about.
5. For outdoor work, `foliosteward_property_weather` with the `property_id` gives the weather at the property. Say so if it makes the job a poor idea today, and let them decide.

## Walk through it

6. Give one step at a time, in the SOP's own words, and wait. Read a caution before the step it protects.
7. When a step follows another SOP, open that one by its `ref`, finish it, and come back to the same place.
8. Keep short notes as you go: a part that was worn, a step that was skipped and why, a step that was wrong or missing.
9. If something is damaged or unsafe, stop the job there. Do not improvise a repair.

## Record it

10. Ask whether the whole job is done. If it is not, leave the SOP alone and say what is left. A half-finished job is not a run.
11. When it is done, call `foliosteward_complete_sop` with `sop_id`, `completed_at` (YYYY-MM-DD), `completed_by` (the person's name), and your `notes`. It moves the next due date on. Pass `next_due` only when the steward wants a different date.
    If it was recorded by mistake, call it again with `sop_id` and `undo_run_id`, the id of the run in `recent_runs` that has `can_undo`. Ask first. That puts the earlier due date back and removes a work order the run made. It does not reopen an assignment.
12. Close the assignment that cited it, so the job is not still on a list:
    - a crew assignment: find it with `foliosteward_list_dispatches`, then `foliosteward_set_dispatch_status` with `dispatch_id` and `status` "done"
    - a work order: find it with `foliosteward_list_work_orders`, then `foliosteward_save_work_order` with `office_id`, `work_order_id`, and `status` "done"
13. Use `create_work_order` true in step 11 only when no work order exists and the steward wants one on file. It adds a second one otherwise.
14. Save each thing that needs more work as its own work order: `foliosteward_save_work_order` with `office_id`, `task`, `asset` (its exact name), and `priority`.
15. If the SOP was wrong or missing a step, show the steward the change. When they agree, call `foliosteward_save_sop` with `office_id`, `sop_id`, and the whole new `body`.
16. If the job waits on the season, record the day in GoodEarth too, as the last part of the `date-for-seasonal-task` playbook says.

Only a principal or steward can record a run or close an assignment. For a member of the crew, give the steward the notes to record.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
