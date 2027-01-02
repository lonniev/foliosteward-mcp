# FolioSteward

FolioSteward is a sovereign estate-operations MCP and frontend for Tollbooth DPYC™.

It helps the principal (the asset owner) and the steward who manages the estate keep track of physical assets such as houses, yachts, planes, autos, golf courses, and falconries. Estate-management guidance comes from one canonical server-side playbook catalog, so any AI harness (Grok Bot, ChatGPT, Claude, and others) can deliver the same guidance instead of a vendor-locked in-app assistant.

Identity is Nostr-based, with no KYC. CommissionMarket (hiring vetted professionals) and Purser (paying household and team members) are optional Lightning and escrow services for stewards who want discretion.

- **For principals and stewards:** the web app at <https://foliosteward.tollbooth-dpyc.com>
- **For AI agents:** the MCP server at `https://foliosteward-mcp.fastmcp.app/mcp`

## Layout

- `frontend/` — the web app on Cloudflare Pages. Strangers land on the Welcome page. Sign in and Sign out sit in the Profile menu in the upper right, the same site access as the other Tollbooth DPYC™ front ends. The live Neon record loads through the same-origin `/mcp` proxy.
- `src/foliosteward_mcp/` — the Horizon MCP. Standard DPYC tools come from `tollbooth-dpyc`. Domain tables live in the Authority-provisioned Neon vault.
- `skills/` — canonical `SKILL.md` playbooks, also served as `skill://` resources, `@mcp.prompt` templates, and `foliosteward_list_playbooks` / `foliosteward_get_playbook`.

## Connect an AI agent

Any MCP client that takes a remote server URL can connect.

| Client | How |
|---|---|
| Claude.ai / Claude Desktop | Customize → Connectors → Add custom connector → `https://foliosteward-mcp.fastmcp.app/mcp` |
| Cursor | `.cursor/mcp.json`: `{"mcpServers": {"foliosteward": {"url": "https://foliosteward-mcp.fastmcp.app/mcp"}}}` |

`server.json` is the official MCP Registry entry `com.tollbooth-dpyc/foliosteward-mcp`.

### First connection

1. Ask the steward for their **Nostr npub** — never their nsec.
2. `foliosteward_request_npub_proof` / `foliosteward_receive_npub_proof`.
3. `foliosteward_check_balance`; top up with `foliosteward_purchase_credits`.
4. `foliosteward_list_family_offices` — every later query takes `office_id`, or `all` for the cross-families view. Collection tools take `limit` and `offset`.

## Access

One rule says who reaches what, and how far. Who is a role (`steward`, `staff`, `advisor`), a team (`crew`, `family`, `craftsmen`, `advisors`), or one person's npub. What is the whole office, one kind of record, one place, or one record. How far is `none`, `view`, `use` (book it, complete it, move one's own Task along), or `manage`. The principal always reaches everything. A rule about a person beats the rules of their teams. Otherwise their most generous team or role decides, and for each of them the narrowest rule wins. With no rule, there is no access, so a team seat opens nothing until the office sets a rule for that team.

`foliosteward_list_access` shows the rules, the people, and the teams that reach nothing yet with the rules suggested for them, or explains how far one person reaches one record. `foliosteward_set_access` sets or clears a rule. For example, `who=crew level=view kind=sop`, then `who=<npub> level=none kind=sop`, lets all crew but one person read the SOPs. Bookings follow the asset or property, and check the person the booking is for as well as the one who asks. Each Vault file still names who may open it.

`foliosteward_office_changes` is free. It returns one short stamp for each kind of record in an office, and a stamp changes when a record of that kind is added, edited or removed. A client that keeps answers can compare stamps before it pays to read a list again.

`foliosteward_office_calendar` gives what a calendar shows for a span of days in one answer: the bookings that touch the span, the unfinished Tasks due by its end, and the SOPs due by its end. With `subject_ref` it covers one asset or property and adds its finished Tasks and service records.

## Domain

A steward npub may manage several family offices. Each office holds estates, properties, zones, and assets (house, yacht, plane, auto, golf, falconry) with an image reference. People is the directory (formerly the rolodex). A contact may carry an optional `npub` and `nip05` with categories accountant, lawyer, bank, family_poa, decision_maker, clergy, vendor, owner, and family. Placeholder people with a blank npub can be saved; a signed team seat still needs an npub. Governance records who holds POA and who decides. Decisions travel over Secure Courier with the same approval gift-wrap tag Pricing Studio Watch already understands; the signed response event id is stored. `save_decision` files a draft, `request_decision` sends it, and `collect_decision` records the signed answer: a courier reply, or an event the decider signs in the web app (`signed_event`, kind 24244). Once asked, the question, options, and decider stay as they are. `withdraw_decision` keeps the record and `delete_decision` removes it. Staff, vendors, and Tasks serve the Steward workbench. A Task is work for someone to do (`assignee_ref`: staff, person, or vendor), on an asset or a place (`subject_ref`), by a date (`due`), following an SOP (`sop_id`). Its status is `open`, `assigned`, `in_progress`, `waiting`, or `done`. Tasks replaced the separate dispatches and work orders; refs to those still open the Task.

FolioSteward never returns alarm codes, gate PINs, camera feeds, or resident schedules. Every call is logged against the calling npub.

The Vault keeps document metadata in Neon and file bytes in Cloudflare R2. Horizon mints short-lived Operator-signed Nostr tickets with the same `TOLLBOOTH_NOSTR_OPERATOR_NSEC` keypair; Pages Functions verify those tickets against the Operator public key and store each object under `<patron_npub>/<office_id>/...`. The same files appear in folders and as attachments on a property, asset, person, Task, or expense. External `file_url` records still work when R2 is not configured.

Covered records carry a `ref`. Offices use `folio://office/<office_id>`. Estates, properties, zones, assets, staff, vendors, and Tasks use `folio://office/<office_id>/<kind>/<id>`. `foliosteward_get_by_ref` resolves a ref with the same permission checks as that record's get path. Vendor payments are recorded with `foliosteward_record_vendor_payment`; the same `payment_hash` is stored once.

An asset carries `identifiers` such as a VIN, hull number, tail number, or serial number. FolioSteward runs no AI of its own. To add an asset from a photo of its title, the calling agent reads the photo and saves what it found, following the `asset-from-title` playbook.

A person carries a name, a role, an npub, a NIP-05 alias, and a display photo from the Vault. An update keeps the fields it leaves out, and each npub belongs to one person in an office. The `family-member-from-photo` playbook tells the calling agent how to add or update a family member from a portrait.

An asset can also carry `purchased_on`, `purchase_price_usd`, and `seller_vendor_id`. Assets that belong together, such as a tractor and its implements, share a tag. The `equipment-from-sales-agreement` playbook tells the calling agent how to add a machine and its implements from the dealer's paperwork.

A valuation records what a property or asset is worth: the figure, its range, the date, and up to 12 `comparables`, each marked sold or asking. FolioSteward looks nothing up itself. The `property-valuation`, `vehicle-valuation`, and `equipment-valuation` playbooks tell the calling agent where to look, and which sites do not allow it.

An insurance policy is one record for each term: the carrier, the number, the dates, the amounts, who to call, and each property or asset it covers. Its page in the Vault, the insurance schedule, and each covered asset read it. An SOP such as "Renew tractor insurance" carries the date to act. The `policy-from-declarations` playbook tells the calling agent how to read a declarations page, save the policy, and set its renewal task.

A service record holds work already done on an asset or property: the date, the vendor, the job lines, the odometer or hour reading, and the invoice in the Vault. The newest reading shows on the asset as `latest_usage`. The `service-from-invoice` playbook tells the calling agent how to read an invoice and save one.

## Reporting

An SOP is one page of markdown about an asset, property, or zone: numbered steps, cautions, emoji, web links, calendar dates, and links to people, places, equipment, Vault files, and other SOPs. A link's address is the record's `folio://` ref, and a save refuses one that is not in the office. The app shows the page, edits it, and exports it as a PDF. A Task cites an SOP by `sop_id`. The `sop-from-description` playbook teaches the calling agent to write one from a steward's account, and `date-for-seasonal-task` to choose its date from past years and the GoodEarth plot.

A person who is new can ask their agent "What can I say?", "What is an SOP?", or "Take care of my trawler." The `get-started` playbook answers in plain words and names a `care-for-*` guide for each kind of possession: houses and land, vehicles and vessels, animals, art and collections, memberships, and digital holdings. Each guide is one `SKILL.md` with things to say, what to ask, what to save, a year of jobs, and a sample SOP from an invented household. The guides are files in `skills/`. They write nothing to an office, and reading them needs no sign-in.

Report tools assemble folio records into a data package. A steward can ask an agent: `Generate for me the Expenses data for 12/26 for <address>`. Each report tool accepts `period` as mm/yy and `address` as the property street address. These pages assemble folio records. They are not tax or legal advice. Obligations live in one catalog: `foliosteward_list_obligations` and `foliosteward_get_obligation`. A steward can record a newly researched obligation with `foliosteward_record_obligation`. The federal baseline is curated seed data. California, Texas, Florida, Virginia, and Vermont ship as dated seed rows, and unconfirmed items stay unverified. A jurisdiction with no obligations returns `no obligations recorded for <jurisdiction> yet` and points to the `jurisdiction-obligations` playbook. Narrative packets are playbooks: counsel briefing, family-council packet, and year-end CPA inputs.

## Public records

A steward can add a property from a free-text description: street address, SPAN or parcel id, or owner plus town. `foliosteward_lookup_parcel` asks GoodEarth `parcel_outline` as the steward, and GoodEarth debits that steward's GoodEarth balance. `foliosteward_save_property_from_parcel` stores the chosen candidate, geometry, and provenance. Refresh updates record fields and leaves steward-entered values in place. If GoodEarth cannot answer, `foliosteward_locate_address` still geocodes the address with the US Census geocoder, and `foliosteward_save_user_drawn_boundary` saves a pin or a drawn boundary labeled user-drawn. After save, FolioSteward offers a GoodEarth plot; `foliosteward_create_goodearth_plot` runs only when the steward asks. `foliosteward_list_goodearth_plots` lists plots already saved on GoodEarth, and `foliosteward_link_goodearth_plot` attaches one of those plots to a property. `foliosteward_delete_property` removes a property and the zones, valuations, stakeholders, and bookings keyed by it.

## FieldData weather

A property may link to a FieldData station (`https://fielddata.tollbooth-dpyc.com`). The steward proves their npub into a FieldData holder (`foliosteward_fielddata_connect` / `_finish`), lists stations, links one with `foliosteward_link_property_station`, and reads current onsite weather with `foliosteward_property_weather`. When a property is linked to a GoodEarth plot that already has a FieldData station, `foliosteward_property_weather` uses that station. If FieldData or GoodEarth is unreachable the tool returns a clean error, not raw JSON.

## Connected services: GoodEarth and HomeData

The principal or steward can name a different service for a family office on the Integrations page (`foliosteward_save_office_services`), by NIP-05 alias or npub. FolioSteward resolves an alias with the Tollbooth NIP-05 resolver. `foliosteward_check_office_services` resolves each link, makes one free call to it, and reports whether you have connected your npub there.

**GoodEarth.** The link names a GoodEarth operator; blank means the public GoodEarth. FolioSteward looks that operator up in the DPYC registry and calls the MCP endpoint the registry lists. Parcel lookup, saving from a parcel, plots, and geolocation all go to that endpoint, billed to the calling member's npub through their own GoodEarth connection (`foliosteward_goodearth_connect` / `_finish`, one Nostr approval per endpoint). `foliosteward_save_property` places a property on the map when it has an address, or a parcel id and town, and no location yet; a failed locate never fails the save. `foliosteward_locate_property` does the same on demand. The property keeps `location` (lat, lon, source GoodEarth, matched address) and, when exactly one parcel matches and none is held, its outline.

**HomeData.** The office link names a HomeData agent (for example `home-data-agent@tollbooth-dpyc.org`). FolioSteward resolves that alias to the agent's current key and reports `HomeData agent key doesn't match its NIP-05` when the registry still lists an older key. A property may link zero or more homes (`foliosteward_link_residence_home`); a home may sit on more than one property. `homedata_home_id` remains the first link for older callers. `foliosteward_check_office_services` is linked when the office names an agent or any property holds a home, and it returns home counts. `foliosteward_homedata_connect_finish` returns success only when the npub proof is held. `foliosteward_residence_status` reads each linked home. The caller must have connected their npub to HomeData and be listed as an owner or reader of the home in the HomeData app.

## Operator onboarding

Horizon needs only `TOLLBOOTH_NOSTR_OPERATOR_NSEC`. Neon is provisioned by the Authority, the same path Agentic Pay and Good Earth use.

1. Register with an Authority (Neon is provided automatically).
2. Deliver BTCPay secrets via Secure Courier.
3. Create the Horizon server from this repo (`fastmcp.json`).
4. Set prices in Pricing Studio.
5. Publish `com.tollbooth-dpyc/foliosteward-mcp` on a `v*` tag.

## What you're building

```
      YOU (operator)
        │ set prices          │ deliver BTCPay secrets
        ▼                     ▼
  Pricing Studio        FolioSteward MCP  (Horizon)
                              │
              Neon (Authority) · Secure Courier · FieldData · GoodEarth · HomeData
                              │
                    frontend /mcp proxy  →  foliosteward.tollbooth-dpyc.com
```

<!-- dpyc-family -->
## Part of Tollbooth DPYC™

This service is one of the Tollbooth DPYC™ family of MCP servers.
Browse them all in the [MCP catalog](https://cafe.tollbooth-dpyc.com/collections/mcps).
The [DPYC Oracle](https://dpyc-oracle.fastmcp.app/mcp) lists the live network with its free `list_services` tool.

