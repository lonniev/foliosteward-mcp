---
name: commission-for-asset
description: Commission TaskBooth work against a FolioSteward asset, then record the payout on the folio. FolioSteward prepares inputs; the CPA decides treatment.
---

# Commission for Asset

FolioSteward prepares inputs and flags questions. The CPA decides tax treatment.

- Call `foliosteward_get_by_ref` with the asset ref (`folio://office/<office_id>/asset/<id>`), or `foliosteward_get_asset` with the asset id. Keep the returned `ref`.
- Call `foliosteward_list_vendors` and pick the vendor who will perform the work. If the vendor is missing, call `foliosteward_save_vendor` with `office_id`, `name`, `w9_status`, and `entity_type`.
- Call `taskbooth_draft_task` with `idea` describing the work and `kind` `commission`. Treat `proposed` grades as suggestions; do not post them until the steward accepts them.
- Call `taskbooth_post_task` with `title`, `rubric`, `audience` (the vendor npub), `needed_by` (Unix seconds), and `description` that includes the asset `ref`. `taskbooth_post_task` on TaskBooth main has no `refs` argument; put the folio ref in `description`. When a TaskBooth server accepts `refs`, pass the asset ref there as well.
- After the work is graded and owed, call `taskbooth_request_payout` with `task_id`. The purchaser pays the invoice from their wallet. The performer calls `taskbooth_confirm_paid` with `task_id`.
- Call `taskbooth_task_receipts` with `task_id`. It returns a list of `{kind: deposit|milestone|award, sats, payment_hash, paid_at, payer, payee, refs}`.
- For each receipt, call `foliosteward_record_vendor_payment` with `office_id`, `vendor_id`, and a receipt that copies those fields, sets `source` to `taskbooth:<task_id>`, and keeps the asset ref in `refs`. Recording the same `payment_hash` again changes nothing.
- Call `foliosteward_get_asset` and `foliosteward_report_vendor_roster` to confirm the payment is on the asset history and the vendor roster. Do not decide whether Form 1099-NEC applies.
