---
name: jurisdiction-obligations
description: Find, verify, and record a jurisdiction's reporting obligations. FolioSteward prepares inputs; the CPA and counsel decide treatment.
---

# Jurisdiction Obligations

FolioSteward prepares inputs and flags questions. The CPA and counsel decide tax and legal treatment.

1. Call `foliosteward_list_obligations` for the jurisdiction. If the answer says no obligations are recorded yet, research that jurisdiction before inventing a date.
2. Check the revenue or tax department, the workforce or unemployment agency, the secretary of state or corporation commission, and the county assessor, recorder, or tax collector.
3. Record only what a primary page states. Put that page's URL in `source_url` and the date you checked it in `as_of`.
4. If the page does not state the rule, record the item with `verified` false and `review` set to `unverified` or `needs_review`. Do not treat a missing search result as proof that no rule exists. Use `none_found`.
5. Use the rule grammar: `fixed MM-DD annually`, `last day of month after quarter end`, `nth day D of month after quarter end`, `window MM-DD to MM-DD`, `event`, or `none`.
6. Set `roll_rule` to `next_business_day` only when the source states that rule. Otherwise use `unknown`.
7. Call `foliosteward_record_obligation` to add the row. Call `foliosteward_update_obligation` only for a row you recorded. Curated seed rows stay as published.

List the folio first with the matching `list_*` tool, then open a record with `get_*` or `get_by_ref`.
