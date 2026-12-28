# FolioSteward

FolioSteward is a sovereign estate-operations MCP and frontend for Tollbooth DPYC.

It helps the principal (the asset owner) and the steward or seneschal who manages the estate keep track of physical assets such as houses, yachts, planes, autos, golf courses, and falconries. Estate-management guidance comes from one canonical server-side playbook catalog, so any AI harness (Grok Bot, ChatGPT, Claude, and others) can deliver the same guidance instead of a vendor-locked in-app assistant.

Identity is Nostr-based, with no KYC. CommissionMarket (hiring vetted professionals) and Purser (paying household and team members) are optional Lightning and escrow services for stewards who want discretion.

## Layout

- `frontend/` — the web app, deployed to Cloudflare Pages at [foliosteward.tollbooth-dpyc.com](https://foliosteward.tollbooth-dpyc.com). `frontend/public/images/` holds the Cotswold editorial asset photos.
- The MCP server will live alongside the frontend in this monorepo.

The `frontend/` app is a Vite + React preview of the five FolioSteward surfaces, using illustrative sample data until the live Neon / Horizon MCP is wired. The Tollbooth page is the patron account view: sats balance and ledger, credit tranches, Lightning / NWC wallets, and optional NpubGate sign-in. Rolodex is a Nostr directory with Clergy, optional notes, and custom fields. Decisions is the steward consent queue. A Family Office selector scopes one Principal or opens the Cross-Families View, and Steward includes a Staff roster with task dispatch.
