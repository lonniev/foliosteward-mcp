---
name: family-council-packet
description: Assemble a family-council operations packet from folio report tools. FolioSteward prepares inputs; advisors decide tax and legal treatment.
---

# Family Council Packet

FolioSteward prepares inputs and flags questions. The CPA and counsel decide tax and legal treatment. Investment performance and consolidated net worth stay with the investment side.

1. Call `foliosteward_report_expense_register` for the latest closed month and show work orders by property.
2. Call `foliosteward_report_insurance_schedule` and list coverage gaps the folio can see.
3. Call `foliosteward_report_deadline_calendar` for the next dates that fall in the coming quarter.
4. Call `foliosteward_list_decisions` for decisions still waiting on the principal.
5. Name every gap the reports return. Do not fill a missing amount or due date with an estimate.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
