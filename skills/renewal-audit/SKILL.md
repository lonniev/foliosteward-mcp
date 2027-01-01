---
name: renewal-audit
description: Surface every cover that expires inside ninety days.
---

# 90-Day Renewal & Warranty Audit

1. Call `foliosteward_list_policies` with `office_id` and `expiring_within_days` 90. It lists the policies soonest to expire first.
2. Call it again with `include_expired` true. Flag a policy that has run out with no later term for the same items.
3. Call `foliosteward_list_documents` with `expiring_within_days` 90 for warranties and other dated papers.
4. Match each cover to an asset. `foliosteward_report_insurance_schedule` also names the assets with no policy.
5. Check that each policy has a renewal task in `foliosteward_list_sops`, due before the cover ends.
6. Flag premiums above the steward cap.
7. Queue Watch consent where needed.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
