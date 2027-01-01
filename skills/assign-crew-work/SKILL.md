---
name: assign-crew-work
description: Give a job to a member of the household crew with a due date and the SOP to follow, then follow it until it is done.
---

# Assign Crew Work

A good assignment says who, what, by when, and how. The SOP is the how.

For an outside craftsman who is paid for the job, follow the `dispatch-artisan` playbook.

## Choose who and how

1. Call `foliosteward_list_staff` with `office_id`. Match the person the steward named. A `status` of `off_duty` is worth saying before you assign.
2. If the person is not on the crew, ask the steward. `foliosteward_save_staff` needs the person's own npub, so never supply one. Without one, use a work order instead and put the person's name in `assignee`.
3. Call `foliosteward_list_sops` and look for the SOP that fits the job. If its `written` is false, or there is none, offer the `sop-from-description` playbook. The job can still be assigned without one.
4. Call `foliosteward_list_dispatches` and `foliosteward_list_work_orders` to check that the job is not already given to someone. Change that one. Do not save a second.

## Choose the record

| The job | Save it as |
| --- | --- |
| one task for one member of the crew | a dispatch |
| work on a property or asset that has no crew member yet, or that a vendor will do | a work order |

5. For a dispatch, call `foliosteward_save_dispatch` with `office_id`, `title`, `staff_id`, `due` (YYYY-MM-DD), and `sop_id`. Saving it marks the person as dispatched.
6. For a work order, call `foliosteward_save_work_order` with `office_id`, `task`, `asset`, `priority`, `assignee`, `due`, and `sop_id`.
   `asset` is the name of the asset or property exactly as its record gives it, so that the job shows on its page.
7. Start the title with a verb: "Change the tractor over to the front loader". Keep the method in the SOP and not in the title.
8. If the job takes an asset or a house out of use, check `foliosteward_list_bookings` with its `subject_ref` and the dates. When nobody has it booked, `foliosteward_request_booking` with `kind` "maintenance_hold" keeps it free.
9. FolioSteward does not send the person a message. Tell the steward so, and offer a short note they can send, with the job, the date, and the SOP's name.

## Follow it

10. Move a dispatch on with `foliosteward_set_dispatch_status`: `queued`, `dispatched`, `in_progress`, then `done`.
11. To change a date or a person, call the same save tool with the record's id and only what changed. Everything you omit stays as it is.
12. When the job is done, follow the last part of the `carry-out-sop` playbook, so that the SOP records the run. Then, if they have nothing else open, call `foliosteward_save_staff` with `office_id`, `staff_id`, `name`, `staff_npub`, and `status` "available".

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
