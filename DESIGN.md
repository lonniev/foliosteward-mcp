# Folio refs, vendor payments, and reporting

## Reference URIs

The grammar is defined in `foliosteward_mcp.refs`:

- `folio://office/<office_id>`
- `folio://office/<office_id>/<kind>/<id>` where `kind` is `estate`, `property`, `zone`, `asset`, `staff`, `vendor`, `task`, `sop`, `sop_run`, `budget`, `expense`, `person`, or `document`

`work_order` and `dispatch` are what a `task` was called before the two became one record. A ref with either still resolves, to the task with the same id.

Every covered record the tools return carries `ref`. `foliosteward_get_by_ref(ref)` parses that grammar and applies the same office-role checks as the record's get path.

## Vendor payments

A commission is work the office hires out on CommissionMarket, which keeps its terms, dates, and payments. `foliosteward_list_commissions` lists the ones an office tracks, each with its `href` there. One whose TaskBooth `refs` name the office or a record in it lists itself. `foliosteward_save_commission` relates any other from its CommissionMarket link, and `foliosteward_delete_commission` stops tracking it.

`foliosteward_record_vendor_payment(office_id, vendor_id, receipt)` stores `sats`, `payment_hash`, `paid_at`, `payer`, `payee`, `refs`, `source`, and an optional `note`. A TaskBooth receipt row (`kind` deposit|milestone|award plus those payment fields) is accepted. The write is idempotent on `payment_hash`. The payment is kept on the vendor history and on the history of any assets named in `refs`. Vendors also carry first-class `w9_status` and `entity_type`. `report_vendor_roster` and `report_tax_package` read those fields and the recorded payments. FolioSteward prepares inputs only; the CPA decides treatment.

# Reporting design (PR A)

Report tools assemble folio records into a data package. These pages are not tax or legal advice.

The product is one generic obligation model. State modules are seed data in that model, not separate code paths. An agent uses the same tools for any jurisdiction.

## Obligation record

Each obligation has:

- `obligation_type`: `payroll_withholding`, `unemployment_insurance`, `new_hire_report`, `estimated_tax`, `fiduciary_return`, `trustee_report`, `property_tax_assessment`, `property_tax_exemption`, `property_tax_payment`, `entity_annual_report`, `ownership_transfer_filing`, `estate_gift_tax`, or `other`
- `jurisdiction_level`: `federal`, `state`, `county`, or `locality`
- `jurisdiction_code`: `US`, `CA`, `CA/Alameda`, or a locality name
- `agency`, `applies_to` (`household_employer`, `trust`, `llc`, `property_owner`, `individual`)
- `cadence`, `title`, `notes`
- `rule`: a due-date rule in the grammar below
- `roll_rule`: `next_business_day`, `none`, or `unknown`
- `source_url`, `source_title`, `verified` (true only when a primary source was checked), `as_of`, and `review` (`verified`, `unverified`, `needs_review`, `none_found`, `gap`)

Curated seed rows ship with the server. Rows recorded later through `record_obligation` are stored in the folio and listed beside the seed. Seed rows are not overwritten by a recorded row with the same id.

## Rule grammar

A rule is one line:

- `fixed MM-DD annually`
- `last day of month after quarter end`
- `nth day D of month after period end` — period is the quarter or the year, named in the rule
- `window MM-DD to MM-DD`
- `event` — no calendar date; the notes say when it applies
- `none` — recorded so the gap is visible

The roll rule is separate from the date rule. If the computed date falls on a Saturday or Sunday and `roll_rule` is `next_business_day`, the due date moves to Monday. If `roll_rule` is `unknown`, the statutory date stays and the calendar sets `weekend_roll_unverified`.

## Tools

Read tools, paginated:

- `list_obligations` (with `office_id`, the federal rows plus the states where that office has property), `get_obligation`
- `report_expense_register`, `report_payroll_summary`, `report_vendor_roster`, `report_asset_inventory`, `report_insurance_schedule`, `report_tax_package`
- `report_deadline_calendar` — federal obligations, plus obligations for each property's state, county, and locality. If a jurisdiction has no obligations, the calendar says `no obligations recorded for <jurisdiction> yet` and points to the research skill.

Write tools, priced and gated like the other folio writes:

- `record_obligation`, `update_obligation`

Writes require a parseable rule, a source URL, and an `as_of` date. An unverified item must say so in `review`.

## Skill

`jurisdiction-obligations` teaches an agent how to find, verify, and record obligations: which agency types to check, how to cite and date a source, and how to flag an unverified item. Counsel briefing, family-council packet, and year-end CPA inputs stay as they are.

## Seed

The federal baseline is curated seed data. California, Texas, Florida, Virginia, and Vermont are seed data and test fixtures in the same format, each with an `as_of` date. Items the research could not confirm stay `verified: false` with review `unverified` or `needs_review`.
