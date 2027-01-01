---
name: asset-from-title
description: Add a vehicle, boat, or aircraft from a photo of its title, with its identifier and owner taken from the page.
---

# Asset from Title

The title photo is filed in the Vault first, then scanned. The scan proposes; the steward confirms before anything is saved to the asset.

1. Call `foliosteward_list_family_offices` and keep the `office_id`.
2. Call `foliosteward_save_document` with `office_id`, `filename`, `title` "Property Title", `category` "title", `mime_type`, `size_bytes`, and `sha256`. Keep the document `id`.
3. Call `foliosteward_request_vault_ticket` with `office_id`, that `doc_id`, and `method` PUT. Send the file's bytes to the returned `url` with an HTTP PUT. A ticket lasts five minutes.
4. Call `foliosteward_scan_asset_document` with `office_id` and `doc_id`. The image goes to the operator's AI provider, so say so first if the steward has not used it before.
5. Show the steward the name, identifiers, owners, liens, and every entry in `warnings`. Compare each identifier with the photo. Never fill in what the scan left empty.
6. If `already_in_folio` names an asset, pass its `asset_id` in the next step, so it is updated and not added twice.
7. Call `foliosteward_save_asset` with `office_id`, `name`, `category` or `tags`, and `identifiers`. An update keeps any identifiers you omit, and replaces the whole list when you send one. Add `image_ref` when the steward wants a display picture: a manufacturer's press photo of the same year, make, and model works. Search by year, make, and model only, never by the identifier.
8. For each owner, call `foliosteward_list_people` and look for the same person, then call `foliosteward_save_stakeholder` with the asset's `ref` as `subject_ref`, `role` "owner" (or "co_owner"), and `person_id` when one matches. Give `ownership_pct` only when the title shows it or there is one owner.
9. Call `foliosteward_save_document` with the `doc_id`, `office_id`, and the asset's `ref` as `subject_ref`, so the title is attached to the asset.
10. Report any lien the scan shows as not released.

Do not copy an identifier, an owner, or a lien into a notes field. If a fact has no field, tell the steward and call `foliosteward_report_issue`.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
