# Changelog

All notable changes to this project will be documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Changes not yet released live in `changelog.d/`, one file per change — see the README there for why, and `scripts/changelog.py` for what folds them in at release time.

## [0.1.0] — 2026-12-29

### Added

- Empty and not-yet-available folio pages now open with a wide decorative Cotswold estate photograph from the gallery set, with a short line and the next action beneath it. Each panel on the same page uses a different scene, and the pictures stay illustrations only, never patron records.
- The phone header stacks the family-office select above the Light and Dark controls so those controls no longer overlap between 320px and 430px.

- FolioSteward now ships the estate-operations MCP: family offices, assets, Nostr rolodex, signed decisions, staff dispatch, FieldData weather, and Apple Home device status, stored in Neon through the SDK vault.

- A family office is a Tollbooth group. The creator is principal, and principal or steward may invite a steward, staff member, or advisor. Office and record answers include the caller's roles. The Steward workbench and Principal gallery show that role and a Members panel for invites, the member list, and pending invites.

- Stewards can look up a property in free public parcel records, save the chosen candidate with geometry and provenance, refresh without overwriting steward edits, and optionally create a GoodEarth plot from the boundary. Vermont VCGI parcels cover Addison County, with deed book and page from VT Property Transfers.

### Changed

- Parcel lookup now calls GoodEarth as the steward, and the steward's GoodEarth balance pays for that lookup. When GoodEarth is down, the address can still be located and a user-drawn boundary can be saved from the map.

- FolioSteward uses the shared Tollbooth site access: strangers land on Welcome, Sign in and Sign out sit in the Profile menu, and the wallet page shows the signed-in patron's balance with no sign-in form.
- A failed live folio call shows "Can't reach the folio right now" with Retry, and labels any fallback cards as sample data instead of mixing them with raw transport text.

### Fixed

- A signed-in folio refusal now says what happened: empty credits point to Buy credits on Tollbooth, a missing proof asks for Profile sign-in, and only a transport failure says the folio cannot be reached.
- Tollbooth top-up tiles use estate names through the shared Wallet decorator, the signed-in header keeps Family Office on one compact row, and the shared Debug log is on so a refused call shows its error code.
- Wallet balance figures sit centered in their tiles, and the Open in wallet primary link keeps a readable label on the sage fill in Light and Dark.
- A pending top-up invoice can be reopened from Tollbooth to pay it after the shared Wallet leaves the invoice view. Cancel returns to that pending invoice; Dismiss hides the reminder.

- Office groups are created through the SDK owner path, pending invites are listed through the SDK, and cross-office lists page past the first hundred rows. A legacy office gets its principal membership when its group is missing.

- A signed-in patron now sees only live folio records. Empty collections show the next action, a refused or failed call shows the honest error with no sample rows behind it, and panels without a live source say they are not yet available.
