## What to tell a person about FolioSteward

FolioSteward is estate operations for a principal (the asset owner) and the steward who keeps the folio. It covers houses, yachts, planes, autos, golf courses, and falconries.

What a person gets:

- **Folio.** One signed-in page with a Principal / Steward lens. Principal is the gallery of properties and assets. Steward is the operational view: properties, assets, the Schedule, Tasks, SOPs, and budgets. A Family Office selector scopes one office or opens the Cross-Families View.
- **People.** One list of contacts and team seats: Crew, Family, Advisors, and Craftsmen. An npub is optional and is what grants sign-in.
- **Decisions.** Write a question for a named person, ask it over Secure Courier, and record their signed answer. The decider can answer by reply, in Pricing Studio Watch, or on this page with their own key. Withdraw keeps the record; delete removes it.
- **Bring-your-own AI.** One canonical playbook catalog any harness can follow.
- **No-KYC identity.** Patron npub, Lightning pay-as-you-go credits, optional CommissionMarket and Purser rails.

A good one-line pitch: *"Your estate. Your AI. Your keys."*

## For agents

`tools/list` and each tool's description carry the arguments. Prove the patron npub, then call the FolioSteward tools. List first: every `list_*` tool returns light descriptors (`id`, `ref`, `name`, tags, a photo ref, one headline) and pages with `cursor` / `nextCursor`, while `limit` and `offset` still work. Open a record with `get_*` or `foliosteward_get_by_ref` for the full row. Covered records carry a `ref` (`folio://office/<office_id>` or `folio://office/<office_id>/<kind>/<id>`). Playbooks are served three ways: `SkillCatalogProvider` (`skill://` resources), `@mcp.prompt` templates, and thin read-only `foliosteward_list_playbooks` / `foliosteward_get_playbook` tools.

## Pages

Strangers land on `/` (Welcome). Sign in is `/signin`, reached from the Profile avatar. `/harness` is open to everyone: it explains bringing your own AI, and shows every playbook without signing in. Signed-in folio pages: `/` `/folio/properties` `/folio/tasks` `/folio/sops` `/folio/budgets` `/folio/commissions` `/folio/purser` `/people` `/decisions` `/reporting` `/sources` `/harness` `/integrations` `/tollbooth` `/profile`. `/` opens Properties. `/folio` redirects to `/folio/properties`. `/folio/work-orders` and `/folio/assignments` redirect to `/folio/tasks`. `/folio/renewals` redirects to `/folio/sops`. `/steward` redirects to `/?lens=steward`. `/rolodex` redirects to `/people`. `/deadlines` redirects to `/reporting?report=deadlines`.

Reporting shows upcoming due dates beside the report chips, and the Deadlines chip stays one of those chips. Reporting and Sources show the package structure Prepare generates. A steward can copy the Prompt for your Agents text, which names the office, property, period, recorded jurisdiction, and the matching `foliosteward_report_*` tool with `period` as mm/yy and `address` as the property street address.
