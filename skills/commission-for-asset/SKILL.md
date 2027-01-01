---
name: commission-for-asset
description: Commission TaskBooth work against a FolioSteward asset, then record the payout on the folio. FolioSteward prepares inputs; the CPA decides treatment.
---

# Commission for Asset

FolioSteward prepares inputs and flags questions. The CPA decides tax treatment.

1. Call `foliosteward_get_by_ref` with the asset ref (`folio://office/<office_id>/asset/<id>`), or `foliosteward_get_asset` with the asset id. Keep the returned `ref`.
2. Call `foliosteward_list_vendors` and pick the vendor who will perform the work.
3. If the vendor is missing, call `foliosteward_save_vendor` with `office_id`, `name`, `w9_status`, and `entity_type`.
4. Call `taskbooth_draft_task` with `idea` describing the work and `kind` `commission`. Treat `proposed` grades as suggestions; do not post them until the steward accepts them.
5. Call `taskbooth_post_task` with `title`, `rubric`, `audience` (the vendor npub), `needed_by` (Unix seconds), `description`, and `refs` set to a list that includes the asset `ref`. Each ref must be a URI. TaskBooth stores `refs` and does not interpret them.
6. The commission now lists itself in the folio, because its `refs` name the asset. See it with `foliosteward_list_commissions`, giving `office_id` alone, or `kind` `asset` and `record_id` for this asset's. In TaskBooth itself, `taskbooth_list_tasks` with `ref` as the asset URI finds the same work. To track one that was posted without the asset `ref`, call `foliosteward_save_commission` with `office_id`, `market_url` (its CommissionMarket page), and `subject_ref`.
7. Read one task with `taskbooth_get_task`; it returns the task `refs`.
8. While nobody has claimed the task, change those URIs with `taskbooth_edit_task` and `refs`.
9. After the work is graded and owed, call `taskbooth_request_payout` with `task_id`. The purchaser pays the invoice from their wallet. The performer calls `taskbooth_confirm_paid` with `task_id`.
10. Call `taskbooth_task_receipts` with `task_id`. It returns receipts `{kind: deposit|milestone|award, sats, payment_hash, paid_at, payer, payee, refs, cover_page_ip_option}`.
11. For each receipt, call `foliosteward_record_vendor_payment` with `office_id`, `vendor_id`, and a receipt that copies `kind`, `sats`, `payment_hash`, `paid_at`, `payer`, `payee`, and `refs`, and sets `source` to `taskbooth:<task_id>`. Recording the same `payment_hash` again changes nothing.
12. Call `foliosteward_get_asset` and `foliosteward_report_vendor_roster` to confirm the payment is on the asset history and the vendor roster. Do not decide whether Form 1099-NEC applies.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
