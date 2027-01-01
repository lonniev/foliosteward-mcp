---
name: date-for-seasonal-task
description: Suggest a good date for a job that waits on the season, such as changing a tractor over after the last snow, from past years and the ground's own record, then put it on the steward's schedule.
---

# Date for a Seasonal Task

Some jobs wait on the season and not on the calendar. GoodEarth knows this ground's soil and frost. FolioSteward keeps the schedule. You choose the date and say why.

You need both services. If you cannot reach GoodEarth, say so and ask the steward for a date. Never supply one from memory.

## Find the ground and the job

1. Call `foliosteward_list_sops` with the `office_id` and find the SOP for the job. If there is none, follow the `sop-from-description` playbook first.
2. Call `foliosteward_get_by_ref` with the SOP's `ref`. Its `last_completed_at` and `notes` may already hold last year's date.
3. Find the property where the work is done, and call `foliosteward_get_property`. Its `goodearth_plot_id` names the plot in GoodEarth. If it is empty, `foliosteward_list_goodearth_plots` shows the plots to choose from, and `foliosteward_link_goodearth_plot` links the one the steward picks.

## Look for past years first

4. What the steward did before is the best evidence. Call `goodearth_task_list` with the plot as `region_id`, `timeframe` "all", and a `search` of a few words for the job, such as `tractor|snowblower|loader`.
5. Count only tasks marked done. With one or more past dates, start from them: the same week this year. Then check that week against the ground's record below, and say so if the two disagree.

## Otherwise read the ground

6. Name the sign the job waits for, and ask for that one:

| The job waits for | Ask GoodEarth |
| --- | --- |
| winter to be over: take off a snowblower, pull driveway markers, open a gate | `goodearth_soil_temp_projection`, `band` "planting", `direction` "warming", `threshold` 40 |
| winter to begin: mount a snowblower, set driveway markers | the same with `direction` "cooling" |
| no more freezing nights: fill outdoor taps, start irrigation | `goodearth_frost_window`, `last_spring` |
| the first freezing night: drain hoses, blow out irrigation | `goodearth_frost_window`, `first_frost` |

7. Read `typical`: the `median`, `earliest`, and `latest` dates, and `years_on_record`. `goodearth_frost_window` gives `last_spring` for the spring of the season now running, so move it to the year you are planning.
8. Soil temperature is a sign and not a promise. Snow can still fall after the soil has warmed. `goodearth_almanac` can add day length and sun when the steward wants a second sign.
9. Each call costs the patron a small fee. Ask for one sign, and a second only when the first leaves real doubt.

## Choose the date

10. Ask which mistake costs more.
    - Too early costs more: use the `latest` date. The snowblower is off and it snows.
    - Too late costs more: use the `earliest` date. The pipes are full and it freezes.
    - Neither matters much: use the `median`.
11. If fewer than five years are on record, call the date a rough guess.
12. Give one date, not a range. Say it with its weekday, and offer the nearest weekend if the steward does the work themselves.

## Put it on the schedule

13. Call `foliosteward_save_sop` with `office_id`, `sop_id`, and `next_due`. It then shows on the Schedule page. In `notes`, write the evidence in two sentences: which sign, the three dates, how many years, and the day you asked. Keep any notes already there.
14. If someone is to do it, also call `foliosteward_save_work_order` with `office_id`, `task`, `asset`, `assignee`, `due`, and `sop_id`, or `foliosteward_save_dispatch` with a crew member's `staff_id`. First check with `foliosteward_list_work_orders` or `foliosteward_list_dispatches` that the job is not there already.
15. Tell the steward the date, the reason in one sentence, and to read the ten-day forecast the week before. Move the date if snow or frost is in it.

## Teach next year

16. When the job is done, call `foliosteward_complete_sop` with its `sop_id`. Also record it in GoodEarth with `goodearth_task_save`: the plot as `region_id`, a plain `title`, `due` as the day it was done, and `done` true. Next year step 4 finds it, and the guess becomes a habit.
17. A yearly SOP moves its next date on by exactly one year. Repeat this playbook each year, because the season does not keep to the calendar.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
