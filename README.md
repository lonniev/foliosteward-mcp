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

## Domain

A steward npub may manage several family offices. Each office holds estates, properties, zones, and assets (house, yacht, plane, auto, golf, falconry) with an image reference. The rolodex is Nostr-native (`npub`, optional `nip05`) with categories accountant, lawyer, bank, family_poa, decision_maker, clergy, and vendor. Governance records who holds POA and who decides. Decisions travel over Secure Courier with the same approval gift-wrap tag Pricing Studio Watch already understands; the signed response event id is stored. Staff, assignments (staff tasks; stored as dispatches, `queued` / `dispatched` / `in_progress` / `done`), work orders, and vendors serve the Steward workbench.

FolioSteward never returns alarm codes, gate PINs, camera feeds, or resident schedules. Every call is logged against the calling npub.

## Public records

A steward can add a property from a free-text description: street address, SPAN or parcel id, or owner plus town. `foliosteward_lookup_parcel` asks GoodEarth `parcel_outline` as the steward, and GoodEarth debits that steward's GoodEarth balance. `foliosteward_save_property_from_parcel` stores the chosen candidate, geometry, and provenance. Refresh updates record fields and leaves steward-entered values in place. If GoodEarth cannot answer, `foliosteward_locate_address` still geocodes the address with the US Census geocoder, and `foliosteward_save_user_drawn_boundary` saves a pin or a drawn boundary labeled user-drawn. After save, FolioSteward offers a GoodEarth plot; `foliosteward_create_goodearth_plot` runs only when the steward asks.

## FieldData weather

A property may link to a FieldData station (`https://fielddata.tollbooth-dpyc.com`). The steward proves their npub into a FieldData holder (`foliosteward_fielddata_connect` / `_finish`), lists stations, links one with `foliosteward_link_property_station`, and reads current onsite weather with `foliosteward_property_weather`. If FieldData is unreachable the tool returns a clean error, not raw JSON.

## Apple Home snapshot contract

A server cannot reach HomeKit. An iOS HomeKit bridge (for example a later Pricing Studio screen) posts `foliosteward_ingest_device_snapshot`:

```json
{
  "kind": "home_snapshot",
  "property_id": "prp-…",
  "captured_at": "2026-12-28T08:00:00Z",
  "devices": [
    {
      "accessory": "Hall contact",
      "room": "Hall",
      "type": "contact",
      "reachable": true,
      "state": { "open": false, "battery": 88 },
      "last_seen": "2026-12-28T08:00:00Z"
    }
  ]
}
```

The call also carries `office_id`, `bridge_npub`, and `event` — a signed Nostr event whose content is that JSON, signed by an npub previously authorized with `foliosteward_authorize_home_bridge`. Accepted `state` keys are `on`, `open`, `locked`, `reachable`, `battery`, `battery_low`, `leak`, `motion`, `temperature`, `humidity`, `contact`, and `occupancy_detected`. Camera accessories, lock codes, and feeds are dropped. Read status with `foliosteward_list_devices` and alerts (offline, low battery, open, leak) with `foliosteward_list_device_alerts`.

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
              Neon (Authority) · Secure Courier · FieldData · Home snapshots
                              │
                    frontend /mcp proxy  →  foliosteward.tollbooth-dpyc.com
```

<!-- dpyc-family -->
## Part of Tollbooth DPYC™

This service is one of the Tollbooth DPYC™ family of MCP servers.
Browse them all in the [MCP catalog](https://cafe.tollbooth-dpyc.com/collections/mcps).
The [DPYC Oracle](https://dpyc-oracle.fastmcp.app/mcp) lists the live network with its free `list_services` tool.

