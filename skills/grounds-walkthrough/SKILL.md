---
name: grounds-walkthrough
description: Walk a property with the steward at the turn of a season, note what each place needs, and turn the findings into assigned work.
---

# Seasonal Grounds Walkthrough

The steward walks and talks. You keep the list, and turn it into work that someone owns.

## Before the walk

1. Call `foliosteward_get_property` for the property, and `foliosteward_list_zones` with its `property_id`. The zones are the stops. Ask the steward for the order, and for any place that has no zone.
2. Call `foliosteward_list_tasks`, and keep what is not `done`. These are the things to look at again.
3. Call `foliosteward_list_sops` with the property's `ref` as `subject_ref` for the jobs due this season.
4. Call `foliosteward_property_weather` for the day of the walk.

## On the walk

5. Take one place at a time. Say what is already open there, then ask what the steward sees.
6. Write each finding in their words: what, where, and how soon. Do not judge how serious a crack or a leak is from a description. Ask.
7. File a photo with the `paper-into-vault` playbook, `category` "photo", with the property or asset as its `subject_ref`.

## After the walk

8. Read the list back before you save it. Merge anything that is already a Task, and close what the walk showed to be finished.
9. Save each new finding with `foliosteward_save_task`: `office_id`, a `title` that starts with a verb and names the place, `subject_ref` (the `ref` of the zone, asset, or property), `priority`, and `due`. `priority` "high" is for danger, or for damage that grows by the day.
10. Give each one to someone, as the `assign-crew-work` playbook says.
11. When a finding comes back every year, it is an SOP. Offer `sop-from-description`, and `date-for-seasonal-task` for its date.
12. Tell the steward what is new, what was carried over, what was closed, and what nobody has yet.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
