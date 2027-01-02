---
name: prepare-for-a-stay
description: Book a family stay or a guest at a property, make sure nothing collides with it, and assign the jobs that open the house before and close it after.
---

# Prepare for a Stay

Someone is coming. Book the days, then work back from the arrival so that the house is ready.

## Book it

1. Find the property with `foliosteward_list_properties`, and the person with `foliosteward_list_people`. Ask for the arrival and the departure if you do not have both.
2. Call `foliosteward_list_bookings` with `office_id`, the property's `ref` as `subject_ref`, `starts_on`, and `ends_on`. Also check each vehicle or boat they want. If they want only some rooms, call `foliosteward_list_zones` with `office_id` and `property_id`. Add a room that is missing with `foliosteward_save_zone`, by the name the family uses for it. Ask for that name if you do not have it.
3. If the days are taken, say by whom and offer the nearest free ones. Pass `override` only when the steward has seen the clash and says so.
4. Call `foliosteward_request_booking` with `office_id`, `subject_ref`, `starts_on`, `ends_on`, `holder_name` or `holder_person_id`, `purpose`, and `kind`: `family_stay` or `guest`. Pass `zone_ids` to book only those rooms. Leave it out to book the house as a whole. Rooms can be booked while someone has the whole house, but the same room cannot be booked twice. When two people share the booking, pass the second as `co_holder_ids`. For the people who live there, use `kind` `residence`. Pass `guests` with the name of each person who comes along, so that nobody is buried in a note. Book each vehicle or boat on its own.
5. A new booking is only requested. Call `foliosteward_confirm_booking` when the principal or steward says yes.

## Work back from the arrival

6. Call `foliosteward_list_sops` with the property's `ref` as `subject_ref`. Look for the ones that open and close the house. If there are none, ask the steward how it is done and follow the `sop-from-description` playbook.
7. Call `foliosteward_list_tasks` for anything unfinished at the property. A guest should know about it, or it should be done first.
8. In the cold months, ask about heat and water before anything else. `foliosteward_property_home_status` tells you how the house itself is, when it is linked. `foliosteward_property_weather` gives the weather there now and not a forecast.
9. Ask what this guest needs: beds, food, a car at the airport, the boat in the water. Do not assume it from an earlier stay.
10. Assign each job as the `assign-crew-work` playbook says, citing its SOP. Opening jobs are due the day before the arrival. Closing jobs are due the day after the departure.
11. Move other noisy or disruptive work out of those days. Ask before you move it.

## Tell the steward

12. Give a short list by day: what happens, who does it, and what is still open.
13. Keep gate codes, alarm codes, and passwords out of bookings, notes, and Tasks. Say who holds them.
14. If the dates change, call `foliosteward_update_booking`, then move each job with its own save tool. If the stay is off, call `foliosteward_cancel_booking` and ask about the jobs.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
