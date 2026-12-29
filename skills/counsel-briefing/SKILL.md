---
name: counsel-briefing
description: Assemble a counsel briefing from folio report tools. FolioSteward prepares inputs; counsel decides legal treatment.
---

# Counsel Briefing

FolioSteward prepares inputs and flags questions. Counsel decides legal treatment. Parcel data is a tax-roll record, not proof of title.

- Call `foliosteward_report_asset_inventory` for the office and note any property with no owner of record.
- Call `foliosteward_report_insurance_schedule` and flag assets whose named insured is blank or differs from the owner of record.
- Call `foliosteward_report_deadline_calendar` for the year and keep trustee-report and entity-filing items for the property states.
- Call `foliosteward_list_obligations` for each property state. If the answer says no obligations are recorded yet, say so and use the federal baseline only.
- List open questions for counsel. Do not conclude that title, coverage, or a trust report is sufficient.
