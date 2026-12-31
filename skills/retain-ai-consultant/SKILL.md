---
name: retain-ai-consultant
description: Retain an AI consultant through TaskBooth and record each payout on the folio. FolioSteward prepares inputs; the CPA decides treatment.
---

# Retain AI Consultant

FolioSteward prepares inputs and flags questions. The CPA decides tax treatment, including whether a payment needs Form 1099-NEC.

1. Call `foliosteward_save_vendor` with `office_id`, `name`, `craft` (for example `ai-consultant`), `vendor_npub`, `w9_status`, and `entity_type`. Keep the vendor `ref`.
2. Call `taskbooth_get_artist_profile` with `of_npub` set to the consultant npub, if they have invited you to read it.
3. Call `taskbooth_list_pitches` with `role` `received`. If a pitch is open, call `taskbooth_get_pitch` with `pitch_id`.
4. If there is no accepted pitch, call `taskbooth_draft_task` with `idea` and `kind` `commission`. Then call `taskbooth_post_task` with `title`, `rubric`, `audience` (the consultant npub), `needed_by`, `description`, `cover` so the job uses the Standard Terms (`taskbooth_standard_terms`), and `refs` set to a list that includes the vendor `ref`. If accepting a pitch, pass `pitch_id` and an empty `audience` or only the artist.
5. Call `taskbooth_offer_terms` with `task_id`. Sign with `taskbooth_request_offer_signature` then `taskbooth_receive_offer_signature`, or `taskbooth_sign_offer` with `statement_hash` when the client signs locally.
6. After the consultant claims (`taskbooth_claim_task`) and marks done (`taskbooth_mark_done`), call `taskbooth_assess_task` with `task_id` and `grade`.
7. When the task is owed, call `taskbooth_request_payout` with `task_id`. After the sats arrive, the performer calls `taskbooth_confirm_paid`.
8. Call `taskbooth_task_receipts` with `task_id`. For each receipt `{kind, sats, payment_hash, paid_at, payer, payee, refs, cover_page_ip_option}`, call `foliosteward_record_vendor_payment` with `office_id`, `vendor_id`, and the receipt fields plus `source` `taskbooth:<task_id>`. Keep the vendor ref in `refs` when recording.
9. Call `foliosteward_report_tax_package` for the year and hand the CPA the `form_1099_inputs`. Do not decide tax treatment.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
