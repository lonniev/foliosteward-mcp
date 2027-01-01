---
name: dispatch-artisan
description: Dispatch a vetted artisan through TaskBooth, hold the agreed terms, and record the payout on the folio.
---

# Dispatch Vetted Artisan

FolioSteward prepares inputs. The CPA decides tax treatment. TaskBooth never holds the sats; the purchaser pays the performer.

1. Call `foliosteward_list_vendors` with `office_id`, `limit`, and `offset`. Keep the vendor `ref`.
2. If the artisan is new, call `foliosteward_save_vendor` with `office_id`, `name`, `craft`, `vendor_npub`, `w9_status`, and `entity_type`.
3. Call `foliosteward_list_tasks` with `office_id`, `limit`, and `offset`. Keep the `ref` of the FolioSteward Task and its `subject_ref`. It is the household's own record of the work. The TaskBooth Task you post below is the paid one, and names this one in its `refs`.
4. If it has a `subject_ref`, open that with `foliosteward_get_by_ref`.
5. Call `taskbooth_get_artist_profile` with `of_npub` set to the artisan npub when they have invited you.
6. Call `taskbooth_draft_task` with `idea` and `kind` `commission`.
7. Call `taskbooth_post_task` with `title`, `rubric`, `audience` (the artisan npub), `needed_by`, `description`, `refs` set to a list of the FolioSteward Task's `ref` and its `subject_ref`, `deposit_pct` if a deposit was agreed, `milestones` if part-payments were agreed, and `cover` with `escrow` true only when an arbiter, deemed grade, and failure point are set. Escrow needs a mint from `taskbooth_get_operator_properties` (`escrow_mints`). Each ref must be a URI.
8. Find later work on that asset with `taskbooth_list_tasks`, passing `ref` as the asset URI and paging with `limit` and `offset`.
9. Read one task with `taskbooth_get_task`.
10. While nobody has claimed it, change the refs with `taskbooth_edit_task` and `refs`.
11. Call `taskbooth_offer_terms` with `task_id`, then `taskbooth_request_offer_signature` and `taskbooth_receive_offer_signature`.
12. If the job uses escrow, call `taskbooth_escrow_invoice` with `task_id`, pay that invoice, then `taskbooth_escrow_status`.
13. If a deposit was posted, call `taskbooth_request_deposit` with `task_id`. After it is paid, the performer calls `taskbooth_confirm_deposit`.
14. For each due milestone, call `taskbooth_request_milestone` with `task_id` and `index`. The performer calls `taskbooth_confirm_milestone` with `task_id` and `index`.
15. After `taskbooth_mark_done`, call `taskbooth_assess_task` with `task_id` and `grade`, or `taskbooth_inspect_task` with `verdict` and `reasons` when an inspector is named. Inspection is advice; it grades nothing.
16. When the task is owed, call `taskbooth_request_payout` with `task_id`. The performer calls `taskbooth_confirm_paid`.
17. Call `taskbooth_task_receipts` with `task_id`. For each receipt `{kind, sats, payment_hash, paid_at, payer, payee, refs, cover_page_ip_option}`, call `foliosteward_record_vendor_payment` with `office_id`, `vendor_id`, and the receipt fields plus `source` `taskbooth:<task_id>`. The receipt `refs` carry the asset URI so the payment lands on the asset history.
18. When the work is finished, call `foliosteward_save_task` with `office_id`, the FolioSteward `task_id`, and `status` `done`.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
