"""One person per contact, staff row, or team seat.

A rolodex entry, a staff row, and a team membership stay in their own stores.
This module only reads them together. Two records become one person when they
share an npub, or when the name matches exactly and an email or phone matches.
Anything less stays separate. Listing writes nothing and deletes nothing.
"""

from __future__ import annotations

import math
from typing import Any

from foliosteward_mcp import domain, teams, whereabouts
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.store import FolioStore, now_iso
from foliosteward_mcp.validate import clip, optional_npub, page_bounds, require_npub

TEAM_LABELS = teams.TEAM_LABELS
LOCATION_ROLES = ("principal", "steward")
_EMAIL_KEYS = {"email", "e-mail", "mail"}
_PHONE_KEYS = {"phone", "tel", "telephone", "mobile", "cell"}


def _fields(row: dict[str, Any]) -> list[dict[str, str]]:
    raw = row.get("custom_fields") or []
    if not isinstance(raw, list):
        return []
    out = []
    for item in raw:
        if isinstance(item, dict):
            out.append({"key": str(item.get("key") or ""), "value": str(item.get("value") or "")})
    return out


def person_sign_in(npub: str | None) -> bool:
    """A person can sign in only when the directory row carries a Nostr npub."""
    return bool(str(npub or "").strip())


def contact_bits(row: dict[str, Any]) -> dict[str, str]:
    email = ""
    phone = ""
    for field in _fields(row):
        key = field["key"].strip().lower()
        value = field["value"].strip()
        if not value:
            continue
        if key in _EMAIL_KEYS and not email:
            email = value.lower()
        if key in _PHONE_KEYS and not phone:
            phone = "".join(ch for ch in value if ch.isdigit())
    return {"email": email, "phone": phone}


def same_person(left: dict[str, Any], right: dict[str, Any]) -> bool:
    left_npub = str(left.get("npub") or "").strip()
    right_npub = str(right.get("npub") or "").strip()
    if left_npub and right_npub and left_npub == right_npub:
        return True
    left_name = str(left.get("name") or "").strip()
    right_name = str(right.get("name") or "").strip()
    if not left_name or left_name != right_name:
        return False
    left_bits = contact_bits(left) if "email" not in left else {"email": str(left.get("email") or ""), "phone": str(left.get("phone") or "")}
    right_bits = contact_bits(right) if "email" not in right else {"email": str(right.get("email") or ""), "phone": str(right.get("phone") or "")}
    if left_bits["email"] and left_bits["email"] == right_bits["email"]:
        return True
    return bool(left_bits["phone"] and left_bits["phone"] == right_bits["phone"])


def _blank(office_id: str) -> dict[str, Any]:
    return {
        "id": "",
        "office_id": office_id,
        "name": "",
        "role": "",
        "npub": "",
        "nip05": "",
        "notes": "",
        "email": "",
        "phone": "",
        "category": "",
        "custom_fields": [],
        "teams": [],
        "rolodex_id": "",
        "staff_id": "",
        "display_photo_document_id": "",
        "location": None,
        "sign_in": False,
    }


def _absorb(person: dict[str, Any], row: dict[str, Any]) -> None:
    if not person["name"]:
        person["name"] = str(row.get("name") or "")
    if not person["role"]:
        person["role"] = str(row.get("role") or "")
    if not person["npub"]:
        person["npub"] = str(row.get("npub") or row.get("member_npub") or "")
    if not person["nip05"]:
        person["nip05"] = str(row.get("nip05") or "")
    if not person["notes"]:
        person["notes"] = str(row.get("notes") or "")
    bits = contact_bits(row)
    if not person["email"]:
        person["email"] = bits["email"]
    if not person["phone"]:
        person["phone"] = bits["phone"]
    if not person["custom_fields"]:
        person["custom_fields"] = _fields(row)
    if not person["display_photo_document_id"]:
        person["display_photo_document_id"] = str(row.get("display_photo_document_id") or "")
    if row.get("category") and not person["category"]:
        person["category"] = str(row.get("category") or "")


def _find(people: list[dict[str, Any]], row: dict[str, Any]) -> dict[str, Any] | None:
    probe = {
        "name": row.get("name") or "",
        "npub": row.get("npub") or row.get("member_npub") or "",
        **contact_bits(row),
    }
    for person in people:
        if person["office_id"] == row.get("office_id") and same_person(person, probe):
            return person
    return None


def _add_team(person: dict[str, Any], label: str) -> None:
    if label and label not in person["teams"]:
        person["teams"].append(label)


async def _all_rows(store: FolioStore, kind: str, owner: str, office_id: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await domain.list_collection(store, kind, owner, office_id=office_id, limit=100, offset=offset)
        rows.extend(page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return rows


async def _principals(runtime: Any, store: FolioStore, owner: str, office_id: str) -> list[dict[str, Any]]:
    """The office's principals. They head the family, whether or not they also hold a Family seat."""
    groups = await runtime.group_store()
    group = await groups.get(office_id)
    if group is None:
        return []
    head = str(group.get("owner_npub") or "")
    npubs = [head] if head else []
    offset = 0
    while True:
        page = await groups.list_members(office_id, limit=100, offset=offset, status="active")
        members = page.get("members") or []
        npubs += [str(row["member_npub"]) for row in members if row.get("role") == "principal" and row["member_npub"] not in npubs]
        offset += len(members)
        if offset >= int(page.get("total") or 0) or not members:
            break
    try:
        named = str((await store.get_row("offices", owner, office_id)).get("principal") or "")
    except NotFound:
        named = ""
    # An office saved without a principal's name holds the word itself.
    named = "" if named.strip().lower() == "principal" else named
    return [{"office_id": office_id, "npub": npub, "role": "principal", "name": named if npub == head else ""} for npub in npubs]


async def assemble(runtime: Any, store: FolioStore, owner: str, office_id: str) -> list[dict[str, Any]]:
    """Read contacts, staff, and team seats into one list. Does not write."""
    found: list[dict[str, Any]] = []
    for row in await _all_rows(store, "rolodex", owner, office_id):
        person = _blank(str(row.get("office_id") or office_id))
        person["id"] = str(row["id"])
        person["rolodex_id"] = str(row["id"])
        _absorb(person, row)
        found.append(person)
    for row in await _all_rows(store, "staff", owner, office_id):
        match = _find(found, row)
        if match is None:
            match = _blank(str(row.get("office_id") or office_id))
            match["id"] = str(row["id"])
            found.append(match)
        match["staff_id"] = str(row["id"])
        _absorb(match, row)
        _add_team(match, "crew")
    offices = sorted({person["office_id"] for person in found if person["office_id"]})
    if office_id and office_id != "all":
        offices = [office_id]
    for oid in offices:
        for row in await _principals(runtime, store, owner, oid):
            match = _find(found, row)
            if match is None:
                match = _blank(oid)
                match["id"] = f"{oid}:family:{row['npub']}"
                found.append(match)
            _absorb(match, row)
            _add_team(match, "family")
        for label in TEAM_LABELS:
            page = await teams.list_members(runtime, oid, label, limit=100, offset=0)
            for member in page.get("members") or []:
                row = {
                    "office_id": oid,
                    "name": "",
                    "npub": member.get("member_npub") or "",
                    "member_npub": member.get("member_npub") or "",
                    "role": member.get("role") or "",
                }
                match = _find(found, row)
                if match is None:
                    match = _blank(oid)
                    match["id"] = f"{oid}:{label}:{row['npub']}"
                    match["npub"] = str(row["npub"])
                    match["role"] = str(row["role"])
                    found.append(match)
                _add_team(match, label)
                if not match["role"]:
                    match["role"] = str(row["role"])
    found.sort(key=lambda row: (row["name"].lower(), row["id"]))
    places = {
        (str(row.get("office_id") or ""), str(row.get("npub") or "")): row.get("location")
        for row in await _all_rows(store, "person_locations", owner, office_id)
    }
    for person in found:
        person["sign_in"] = person_sign_in(person.get("npub"))
        if person["npub"]:
            person["location"] = places.get((person["office_id"], person["npub"]))
    placed = [person for person in found if person["location"]]
    homes = await _all_rows(store, "properties", owner, office_id) if placed else []
    for person in placed:
        nearby = [row for row in homes if row.get("office_id") == person["office_id"]]
        person["location"] = {**person["location"], "place": whereabouts.describe(person["location"], nearby)}
    return found


async def list_people(
    runtime: Any,
    store: FolioStore,
    owner: str,
    *,
    office_id: str = "all",
    team: str = "",
    limit: int = 20,
    offset: int = 0,
) -> dict[str, Any]:
    limit, offset = page_bounds(limit, offset)
    if team and team not in TEAM_LABELS:
        raise FolioError(f"team must be one of {', '.join(TEAM_LABELS)}")
    rows = await assemble(runtime, store, owner, office_id)
    if team:
        # Family saved without a seat, such as a child with no npub, is still family. It opens nothing for them.
        rows = [row for row in rows if team in row["teams"] or (team == "family" and row["category"] == "family")]
    page = rows[offset : offset + limit]
    return {"success": True, "rows": page, "total": len(rows), "limit": limit, "offset": offset}


def hide_locations(rows: list[dict[str, Any]], caller: str, roles: Any) -> list[dict[str, Any]]:
    """Where someone is shows to the people who run the office, and to that person."""
    if any(role in LOCATION_ROLES for role in roles or ()):
        return rows
    return [row if row.get("npub") == caller else {**row, "location": None} for row in rows]


async def share_location(
    store: FolioStore, owner: str, office_id: str, caller: str, *,
    lat: float | None, lon: float | None, accuracy_m: float | None = None, town: str = "",
) -> dict[str, Any]:
    """Keep the caller's own position, replacing the last one. No trail of earlier places is kept."""
    if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise FolioError("lat must be from -90 to 90, and lon from -180 to 180")
    if accuracy_m is not None and not (math.isfinite(accuracy_m) and accuracy_m >= 0):
        raise FolioError("accuracy_m must be zero or more")
    location = {"lat": round(lat, 6), "lon": round(lon, 6), "located_at": now_iso()}
    if accuracy_m is not None:
        location["accuracy_m"] = round(accuracy_m)
    if town.strip():
        location["town"] = clip(town, field="town", limit=120)
    await store.upsert("person_locations", owner, {
        "id": _location_id(office_id, caller), "office_id": office_id, "npub": caller, "location": location,
    })
    return {"success": True, "sharing": True, "location": location}


async def stop_sharing_location(store: FolioStore, owner: str, office_id: str, caller: str) -> dict[str, Any]:
    await store.delete("person_locations", owner, _location_id(office_id, caller))
    return {"success": True, "sharing": False, "location": None}


def _location_id(office_id: str, npub: str) -> str:
    return f"{office_id}:{require_npub(npub)}"


async def save_person(store: FolioStore, owner: str, **fields: Any) -> dict[str, Any]:
    """Save the contact record. A field left out keeps what is stored. A blank npub is allowed and grants no sign-in."""
    entry_id = str(fields.get("entry_id") or "").strip()
    fields["contact_npub"] = await _own_npub(store, owner, str(fields.get("office_id") or ""), entry_id, fields.get("contact_npub"))
    if not entry_id and not fields.get("category"):
        fields["category"] = "vendor"
    saved = await domain.save_rolodex(store, owner, **fields)
    return {"success": True, "entry": saved["entry"], "sign_in": person_sign_in(saved["entry"].get("npub"))}


async def _own_npub(store: FolioStore, owner: str, office_id: str, entry_id: str, given: str | None) -> str | None:
    """The npub being saved, refused when another person in the office already holds it."""
    if given is None:
        return None
    npub = optional_npub(given, field="contact npub")
    if npub:
        for row in await _all_rows(store, "rolodex", owner, office_id):
            if row.get("npub") == npub and row["id"] != entry_id:
                raise FolioError(f"{row['name']} already holds that npub. Pass entry_id {row['id']} to update them.")
    return npub


async def set_team(
    runtime: Any,
    office_id: str,
    owner: str,
    member_npub: str,
    label: str,
    *,
    present: bool,
) -> dict[str, Any]:
    """Add or remove one labeled-team seat. The owner seat stays."""
    if label not in TEAM_LABELS:
        raise FolioError(f"team must be one of {', '.join(TEAM_LABELS)}")
    member_npub = optional_npub(member_npub, field="member npub")
    if not member_npub:
        raise FolioError("A Nostr key (npub) is required before assigning a signed team seat.")
    if present:
        member = await teams.seat_member(runtime, office_id, owner, label, member_npub)
        return {"success": True, "member": member}
    team = await teams.get_team(runtime, office_id, label)
    if team and member_npub == team.get("owner_npub"):
        raise FolioError("The team owner stays on the team.")
    removed = await (await runtime.group_store()).remove_member(teams.team_id(office_id, label), member_npub)
    return {"success": True, "removed": removed}
