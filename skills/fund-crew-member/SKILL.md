---
name: fund-crew-member
description: Save a staff member, then fund them through Purser and a peer grant at each Operator. Capped allowances are coming later.
---

# Fund Crew Member

Capped allowances are coming later. This playbook records the person, the Purser books, and the peer grant. It does not set a spend cap.

1. Call `foliosteward_save_staff` with `office_id`, `name`, and `staff_npub`. Keep the staff `ref`.
2. Call `purser_list_organizations`. If the household has no Organization, call `purser_save_organization` with `name`.
3. Call `purser_save_member` with `org_id`, `staff_npub`, and `label`.
4. Call `purser_save_project` with `org_id`, `name`, `budget_sats`, and `period` (`month`, `quarter`, `year`, or `none`).
5. Call `purser_assign_member` with `org_id`, `project_id`, and `staff_npub`.
6. Call `purser_get_organization` with `org_id` and read the Operators list.
7. If the Operators the member uses are missing, call `purser_set_operators` with `org_id` and `operators` as `{url, name}` pairs from the Oracle `list_services` tool.
8. At each Operator the member uses, complete a peer grant: the member calls that Operator's `request_peer_grant` with `patron_npub` (the member) and `peer_npub` (the Organization owner), the owner replies to the Nostr DM, then the member calls `receive_peer_grant` with `patron_npub`, `peer_npub`, and the `nonce` from the request. FolioSteward's tools are `foliosteward_request_peer_grant` and `foliosteward_receive_peer_grant`. TaskBooth's are `taskbooth_request_peer_grant` and `taskbooth_receive_peer_grant`. Purser's are `purser_request_peer_grant` and `purser_receive_peer_grant`.
9. Call `purser_record_funding` only after a top-up invoice has settled, with `org_id`, `project_id`, `staff_npub`, `operator_url`, `invoice_id`, and `sats`.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
