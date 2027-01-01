---
name: steward-week-ahead
description: Brief the steward on the coming week - what is late, what is due, who is staying, who is working, and what is waiting on a decision.
---

# The Steward's Week Ahead

One page the steward can read over coffee. Read everything first, then write only what needs them.

## Read

1. Ask for the `office_id` only if `foliosteward_list_family_offices` shows more than one. Settle today's date and the date seven days on.
2. Call these for that office, and page with `offset` until you have every row:
   - `foliosteward_list_sops` with `due_before` set to the last day. A `next_due` before today is late. A `daily` or `weekly` one shows only its next day, so put those on one line. When one is late, its round may be done and not recorded, so ask.
   - `foliosteward_list_tasks`. Skip those marked `done`.
   - `foliosteward_list_bookings` with `starts_on` and `ends_on`. One that is `requested` is waiting for a yes.
   - `foliosteward_list_decisions` with `status` "pending"
   - `foliosteward_list_expenses` with `status` "pending"
   - `foliosteward_list_policies` and `foliosteward_list_documents`, each with `expiring_within_days` 30
   - `foliosteward_report_deadline_calendar` with the `year`, for filings due this week
3. For a property with outdoor work today, call `foliosteward_property_weather` with its `property_id`. It gives the weather now and not a forecast.
4. If a call is refused or fails, name what you could not read. An empty section must mean that there is nothing, not that you could not look.

## Look for what collides

5. Work on a house or an asset on the days someone is staying in it or using it.
6. Two jobs for one person on one day.
7. A guest who arrives before the job that makes the place ready.
8. An SOP or a Task due this week that nobody is assigned to, or whose `written` is false.
9. A policy near its end with no renewal task.

## Write

10. Start with the two or three things that need the steward today, each with the question they must answer.
11. Then list by day: who arrives or leaves, and what is due. Leave out an empty day.
12. Then what is late, oldest first, with the number of days.
13. Give names and dates, not ids. Call a date by its weekday. Link an SOP by its name when you can.
14. Leave out anything that is on track and needs nothing. If the week is clear, say so in one line.

## Act only when asked

15. Reading changes nothing. When the steward answers, use the playbook that fits: `assign-crew-work`, `prepare-for-a-stay`, `carry-out-sop`, or `renewal-audit`. Move a date with `foliosteward_save_sop` and `next_due`, or with `foliosteward_save_task` and `due`.

FolioSteward prepares inputs. The CPA and counsel decide tax and legal treatment.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
