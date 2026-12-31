---
name: year-end-cpa-inputs
description: Assemble year-end CPA inputs from folio report tools. FolioSteward prepares inputs; the CPA decides tax treatment.
---

# Year-End CPA Inputs

FolioSteward prepares inputs and flags questions. The CPA decides tax treatment, including whether a payment needs Form 1099-NEC and whether household wages belong on Schedule H.

1. Call `foliosteward_report_tax_package` for the tax year. Read `form_1099_inputs`: each vendor's `w9_status`, `entity_type`, and `payments_sats` from recorded payments.
2. Call `foliosteward_report_vendor_roster` and list vendors with no `w9_status`, no `entity_type`, or no recorded payments for the year.
3. Call `foliosteward_report_payroll_summary` and list staff with no wages or no work location.
4. Call `foliosteward_report_deadline_calendar` for the filing year and keep the January and April federal dates, plus each property state's payroll and property-tax items.
5. Call `foliosteward_list_obligations` for jurisdiction `US` and include the rows whose cadence is `retention`.
6. Hand the CPA the gaps and questions. Do not classify a cost as a repair or an improvement.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
