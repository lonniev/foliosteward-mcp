---
name: homedata-homes
description: Link HomeData homes to folio properties and read each home's status.
---

# HomeData homes on a property

1. Connect the caller's npub to HomeData with `foliosteward_homedata_connect`, wait for the Nostr reply, then `foliosteward_homedata_connect_finish`. Finish succeeds only when the proof is held.
2. A property may link zero or more HomeData homes. Pass `homes` to `foliosteward_link_residence_home`, or add one `home_id` with an optional label such as Main house or Barn. A home may sit on more than one property.
3. Old callers may still pass `homedata_home_id`. That value is the first link. Never drop a stored home unless the steward clears the list.
4. Read each linked home with `foliosteward_residence_status`. The office check is linked when any property or asset holds a home, and it reports a NIP-05 mismatch as "HomeData agent key doesn't match its NIP-05."
5. Resolve an office HomeData alias to the agent's current key. Ask HomeData on the union of the NIP-05 relays and the agent's advertised relays.
