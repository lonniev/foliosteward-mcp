"""Family reservations for office assets.

A booking names one property or asset, the person it is for, a local
start and end, and a status of requested, confirmed, or canceled.
Confirmed bookings on the same subject cannot overlap. Requested
bookings may overlap until a principal or steward confirms one.
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from foliosteward_mcp.domain import _all_subject_rows, require_subject
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.refs import format_ref, parse_ref
from foliosteward_mcp.store import FolioStore, new_id
from foliosteward_mcp.validate import (
    BOOKING_KINDS,
    BOOKING_STATUSES,
    MAX_PAGE,
    clip,
    one_of,
    optional_id,
    optional_npub,
    page_cursor,
    require_id,
    require_when,
)

DEFAULT_TIMEZONE = "UTC"
DEFAULT_KIND = "family_stay"


class BookingConflict(FolioError):
    """A confirmed booking already holds this subject for part of the range."""

    def __init__(self, message: str, conflict: dict[str, Any]) -> None:
        super().__init__(message)
        self.conflict = conflict


def require_timezone(value: str | None) -> str:
    text = (value or DEFAULT_TIMEZONE).strip() or DEFAULT_TIMEZONE
    try:
        ZoneInfo(text)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise FolioError("timezone must be an IANA time zone") from exc
    return text


def _date_only(value: str) -> bool:
    return len((value or "").strip()) == 10


def instant(value: str, timezone: str, *, end: bool) -> datetime:
    """UTC instant for a local date or timestamp.

    A date-only end is exclusive of the next local midnight, so a stay
    through 10 June still occupies that calendar day. A timestamp end is
    exclusive, so 12:00–14:00 does not collide with 14:00–16:00.
    """
    tz = ZoneInfo(require_timezone(timezone))
    text = (value or "").strip().replace(" ", "T")
    try:
        if _date_only(text):
            day = date.fromisoformat(text)
            local = datetime.combine(day + (timedelta(days=1) if end else timedelta()), datetime.min.time(), tzinfo=tz)
            return local.astimezone(UTC)
        stamp = datetime.fromisoformat(text)
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=tz)
        return stamp.astimezone(UTC)
    except OverflowError as exc:
        raise FolioError(f"{text} is out of range") from exc


def booking_interval(row: dict[str, Any]) -> tuple[datetime, datetime]:
    timezone = str(row.get("timezone") or DEFAULT_TIMEZONE)
    starts_on = str(row.get("starts_on") or "")
    ends_on = str(row.get("ends_on") or "")
    start = instant(starts_on, timezone, end=False)
    end = instant(ends_on, timezone, end=True)
    if start >= end:
        raise FolioError("starts_on must be before ends_on")
    return start, end


def ranges_overlap(left: dict[str, Any], right: dict[str, Any]) -> bool:
    start_a, end_a = booking_interval(left)
    start_b, end_b = booking_interval(right)
    return start_a < end_b and start_b < end_a


def conflict_summary(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row.get("id"),
        "office_id": row.get("office_id"),
        "subject_ref": row.get("subject_ref"),
        "starts_on": row.get("starts_on"),
        "ends_on": row.get("ends_on"),
        "timezone": row.get("timezone") or DEFAULT_TIMEZONE,
        "holder_name": row.get("holder_name") or "",
        "booked_for_npub": row.get("booked_for_npub") or "",
        "status": row.get("status") or "",
    }


def conflict_message(row: dict[str, Any]) -> str:
    holder = row.get("holder_name") or "another booking"
    return (
        f"Conflicts with {holder} from {row.get('starts_on')} to {row.get('ends_on')}"
    )


def normalize_booking(row: dict[str, Any]) -> dict[str, Any]:
    out = dict(row)
    out["timezone"] = str(out.get("timezone") or DEFAULT_TIMEZONE)
    out["purpose"] = str(out.get("purpose") or "")
    out["notes"] = str(out.get("notes") or "")
    out["created_by"] = str(out.get("created_by") or "")
    out["booked_for_npub"] = str(out.get("booked_for_npub") or "")
    out["holder_person_id"] = str(out.get("holder_person_id") or "")
    out["holder_name"] = str(out.get("holder_name") or "")
    out["kind"] = str(out.get("kind") or DEFAULT_KIND)
    out["status"] = str(out.get("status") or "confirmed")
    return out


async def _office(store: FolioStore, steward: str, office_id: str) -> dict[str, Any]:
    return await store.get_row("offices", steward, require_id(office_id, field="office_id"))


async def _all_office_bookings(store: FolioStore, steward: str, office_id: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await store.list_rows("bookings", steward, office_id=office_id, limit=MAX_PAGE, offset=offset)
        found.extend(normalize_booking(row) for row in page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return found


def _subject_from_asset(office_id: str, asset_id: str, subject_ref: str) -> str:
    if subject_ref:
        return subject_ref
    if asset_id:
        return format_ref("asset", office_id, require_id(asset_id, field="asset_id"))
    return ""


def _in_range(row: dict[str, Any], starts_on: str, ends_on: str, timezone: str) -> bool:
    """Whether a booking touches the window. A missing end of the window is open."""
    if not starts_on and not ends_on:
        return True
    if starts_on and ends_on:
        return ranges_overlap(row, {"starts_on": starts_on, "ends_on": ends_on, "timezone": timezone})
    start, end = booking_interval(row)
    if starts_on:
        return instant(starts_on, timezone, end=False) < end
    return start < instant(ends_on, timezone, end=True)


def _day(value: str) -> str:
    return (value or "").strip()[:10]


def _covers_day(starts_on: str, ends_on: str, day: str) -> bool:
    start = _day(starts_on)
    end = _day(ends_on)
    return bool(start and end and day and start <= day <= end)


def _asset_matches(order_asset: str, subject_ref: str, subject_id: str, subject_name: str) -> bool:
    text = (order_asset or "").strip()
    if not text:
        return False
    names = {subject_ref, subject_id, subject_name, subject_name.lower()}
    return text in names or text.lower() == subject_name.lower()


async def _office_rows(store: FolioStore, kind: str, steward: str, office_id: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await store.list_rows(kind, steward, office_id=office_id, limit=MAX_PAGE, offset=offset)
        found.extend(page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return found


async def find_maintenance_conflict(
    store: FolioStore,
    steward: str,
    office_id: str,
    candidate: dict[str, Any],
) -> dict[str, Any] | None:
    """A work-order due day or SOP next_due on the same subject inside the booking."""
    subject_ref = str(candidate.get("subject_ref") or "")
    parsed = parse_ref(subject_ref)
    try:
        subject = await store.get_row(parsed["table"], steward, parsed["id"])
    except NotFound:
        return None
    subject_name = str(subject.get("name") or "")
    subject_id = str(subject.get("id") or "")
    for order in await _office_rows(store, "work_orders", steward, office_id):
        if str(order.get("status") or "") == "done":
            continue
        due = _day(str(order.get("due") or ""))
        if not due or not _covers_day(str(candidate.get("starts_on") or ""), str(candidate.get("ends_on") or ""), due):
            continue
        if _asset_matches(str(order.get("asset") or ""), subject_ref, subject_id, subject_name):
            return {
                "kind": "work_order",
                "id": order.get("id"),
                "title": order.get("task") or "Work order",
                "due": due,
                "asset": order.get("asset") or "",
            }
    for sop in await _office_rows(store, "sops", steward, office_id):
        if sop.get("archived"):
            continue
        due = _day(str(sop.get("next_due") or ""))
        if not due or str(sop.get("subject_ref") or "") != subject_ref:
            continue
        if _covers_day(str(candidate.get("starts_on") or ""), str(candidate.get("ends_on") or ""), due):
            return {
                "kind": "sop",
                "id": sop.get("id"),
                "title": sop.get("title") or "SOP",
                "due": due,
                "asset": subject_name,
            }
    return None


def maintenance_message(row: dict[str, Any]) -> str:
    title = row.get("title") or "Maintenance"
    return f"Conflicts with maintenance {title} on {row.get('due')}"


async def require_no_maintenance_conflict(
    store: FolioStore,
    steward: str,
    office_id: str,
    candidate: dict[str, Any],
    *,
    override: bool = False,
) -> None:
    if override:
        return
    found = await find_maintenance_conflict(store, steward, office_id, candidate)
    if found is None:
        return
    raise BookingConflict(maintenance_message(found), found)


async def find_confirmed_conflict(
    store: FolioStore,
    steward: str,
    office_id: str,
    candidate: dict[str, Any],
    *,
    ignore_id: str = "",
) -> dict[str, Any] | None:
    existing = await _all_subject_rows(
        store, "bookings", steward, office_id, str(candidate.get("subject_ref") or ""),
    )
    for item in existing:
        row = normalize_booking(item)
        if ignore_id and str(row.get("id") or "") == ignore_id:
            continue
        if str(row.get("status") or "") != "confirmed":
            continue
        if ranges_overlap(candidate, row):
            return row
    return None


async def require_no_confirmed_conflict(
    store: FolioStore,
    steward: str,
    office_id: str,
    candidate: dict[str, Any],
    *,
    ignore_id: str = "",
) -> None:
    found = await find_confirmed_conflict(store, steward, office_id, candidate, ignore_id=ignore_id)
    if found is None:
        return
    raise BookingConflict(conflict_message(found), conflict_summary(found))


def _require_span(starts_on: str, ends_on: str, timezone: str) -> None:
    start = instant(starts_on, timezone, end=False)
    end = instant(ends_on, timezone, end=True)
    if start >= end:
        raise FolioError("starts_on must be before ends_on")


async def list_bookings(
    store: FolioStore,
    steward: str,
    *,
    office_id: str,
    subject_ref: str = "",
    asset_id: str = "",
    starts_on: str = "",
    ends_on: str = "",
    status: str = "",
    timezone: str = "",
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
) -> dict[str, Any]:
    office = await _office(store, steward, office_id)
    wanted_ref = _subject_from_asset(office["id"], asset_id, subject_ref)
    if wanted_ref:
        parsed = parse_ref(wanted_ref)
        if parsed["office_id"] != office["id"]:
            size, skip = page_cursor(limit, offset, cursor)
            return {"success": True, "total": 0, "limit": size, "offset": skip, "rows": []}
        if asset_id and not subject_ref:
            try:
                asset = await store.get_row("assets", steward, require_id(asset_id, field="asset_id"))
            except NotFound:
                size, skip = page_cursor(limit, offset, cursor)
                return {"success": True, "total": 0, "limit": size, "offset": skip, "rows": []}
            if str(asset.get("office_id") or "") != office["id"]:
                size, skip = page_cursor(limit, offset, cursor)
                return {"success": True, "total": 0, "limit": size, "offset": skip, "rows": []}
        await require_subject(store, steward, office["id"], wanted_ref)
        wanted_ref = parsed["ref"]
    if starts_on:
        starts_on = require_when(starts_on, field="starts_on")
    if ends_on:
        ends_on = require_when(ends_on, field="ends_on")
    zone = require_timezone(timezone) if timezone else DEFAULT_TIMEZONE
    wanted_status = one_of(status, BOOKING_STATUSES, field="status") if status else ""
    rows = await _all_office_bookings(store, steward, office["id"])
    matched = []
    for row in rows:
        if wanted_ref and str(row.get("subject_ref") or "") != wanted_ref:
            continue
        if wanted_status and str(row.get("status") or "") != wanted_status:
            continue
        if not _in_range(row, starts_on, ends_on, zone):
            continue
        matched.append(row)
    matched.sort(key=lambda item: (str(item.get("starts_on") or ""), str(item.get("id") or "")))
    size, skip = page_cursor(limit, offset, cursor)
    page = matched[skip : skip + size]
    return {
        "success": True,
        "total": len(matched),
        "limit": size,
        "offset": skip,
        "rows": page,
    }


async def get_booking(store: FolioStore, steward: str, booking_id: str) -> dict[str, Any]:
    row = normalize_booking(await store.get_row("bookings", steward, require_id(booking_id, field="booking_id")))
    return {"success": True, "booking": row, "row": row}


async def _holder_name(store: FolioStore, steward: str, office_id: str, person_id: str, holder_name: str) -> str:
    name = clip(holder_name or "", field="holder_name")
    if name:
        return name
    if person_id:
        try:
            person = await store.get_row("rolodex", steward, person_id)
        except NotFound as exc:
            raise FolioError("holder_person_id does not name a person in this office") from exc
        if str(person.get("office_id") or "") != office_id:
            raise FolioError("holder_person_id does not name a person in this office")
        found = clip(person.get("name") or "", field="holder_name")
        if found:
            return found
    raise FolioError("holder_name is required")


async def request_booking(
    store: FolioStore,
    steward: str,
    *,
    office_id: str,
    created_by: str,
    subject_ref: str = "",
    asset_id: str = "",
    starts_on: str,
    ends_on: str,
    holder_name: str = "",
    holder_person_id: str = "",
    booked_for_npub: str = "",
    timezone: str = "",
    purpose: str = "",
    notes: str = "",
    kind: str = "",
    confirm: bool = False,
    can_confirm: bool = False,
    override: bool = False,
) -> dict[str, Any]:
    office = await _office(store, steward, office_id)
    wanted_ref = _subject_from_asset(office["id"], asset_id, subject_ref)
    if not wanted_ref:
        raise FolioError("asset_id or subject_ref is required")
    parsed = await require_subject(store, steward, office["id"], wanted_ref)
    zone = require_timezone(timezone)
    start = require_when(starts_on, field="starts_on")
    end = require_when(ends_on, field="ends_on")
    _require_span(start, end, zone)
    person_id = optional_id(holder_person_id, field="holder_person_id")
    name = await _holder_name(store, steward, office["id"], person_id, holder_name)
    booked_for = optional_npub(booked_for_npub, field="booked_for_npub") or created_by
    status = "confirmed" if confirm and can_confirm else "requested"
    row = {
        "id": new_id("bkg"),
        "office_id": office["id"],
        "subject_ref": parsed["ref"],
        "starts_on": start,
        "ends_on": end,
        "timezone": zone,
        "holder_person_id": person_id,
        "holder_name": name,
        "booked_for_npub": booked_for,
        "kind": one_of(kind or DEFAULT_KIND, BOOKING_KINDS, field="kind"),
        "status": status,
        "purpose": clip(purpose or "", field="purpose", limit=500),
        "notes": clip(notes or "", field="notes", limit=2000),
        "created_by": created_by,
    }
    conflict = await find_confirmed_conflict(store, steward, office["id"], row)
    if conflict is not None:
        raise BookingConflict(conflict_message(conflict), conflict_summary(conflict))
    await require_no_maintenance_conflict(
        store, steward, office["id"], row, override=bool(override and can_confirm),
    )
    saved = normalize_booking(await store.upsert("bookings", steward, row))
    return {"success": True, "booking": saved}


def is_own_booking(row: dict[str, Any], caller: str) -> bool:
    if not caller:
        return False
    return caller in {str(row.get("created_by") or ""), str(row.get("booked_for_npub") or "")}


async def update_booking(
    store: FolioStore,
    steward: str,
    *,
    booking_id: str,
    caller: str,
    can_manage: bool,
    starts_on: str = "",
    ends_on: str = "",
    holder_name: str = "",
    holder_person_id: str = "",
    booked_for_npub: str = "",
    timezone: str = "",
    purpose: str | None = None,
    notes: str | None = None,
    kind: str = "",
) -> dict[str, Any]:
    current = normalize_booking(await store.get_row("bookings", steward, require_id(booking_id, field="booking_id")))
    if str(current.get("status") or "") == "canceled":
        raise FolioError("A canceled booking cannot be updated")
    if not can_manage:
        if not is_own_booking(current, caller):
            raise FolioError("You can update only your own booking.")
        if str(current.get("status") or "") != "requested":
            raise FolioError("Only a requested booking can be changed by the member who asked.")
    zone = require_timezone(timezone or current.get("timezone"))
    start = require_when(starts_on, field="starts_on") if starts_on else str(current.get("starts_on") or "")
    end = require_when(ends_on, field="ends_on") if ends_on else str(current.get("ends_on") or "")
    _require_span(start, end, zone)
    person_id = optional_id(holder_person_id, field="holder_person_id") if holder_person_id else str(current.get("holder_person_id") or "")
    name = await _holder_name(
        store, steward, str(current.get("office_id") or ""), person_id, holder_name or str(current.get("holder_name") or ""),
    )
    booked_for = optional_npub(booked_for_npub, field="booked_for_npub") if booked_for_npub else str(current.get("booked_for_npub") or "")
    row = {
        **current,
        "starts_on": start,
        "ends_on": end,
        "timezone": zone,
        "holder_person_id": person_id,
        "holder_name": name,
        "booked_for_npub": booked_for,
        "kind": one_of(kind, BOOKING_KINDS, field="kind") if kind else str(current.get("kind") or DEFAULT_KIND),
        "purpose": clip(purpose, field="purpose", limit=500) if purpose is not None else str(current.get("purpose") or ""),
        "notes": clip(notes, field="notes", limit=2000) if notes is not None else str(current.get("notes") or ""),
    }
    await require_no_confirmed_conflict(
        store, steward, str(row.get("office_id") or ""), row, ignore_id=str(row.get("id") or ""),
    )
    await require_no_maintenance_conflict(
        store, steward, str(row.get("office_id") or ""), row, override=can_manage,
    )
    saved = normalize_booking(await store.upsert("bookings", steward, row))
    return {"success": True, "booking": saved}


async def cancel_booking(
    store: FolioStore,
    steward: str,
    *,
    booking_id: str,
    caller: str,
    can_manage: bool,
) -> dict[str, Any]:
    current = normalize_booking(await store.get_row("bookings", steward, require_id(booking_id, field="booking_id")))
    if not can_manage and not is_own_booking(current, caller):
        raise FolioError("You can cancel only your own booking.")
    if str(current.get("status") or "") == "canceled":
        return {"success": True, "booking": current}
    current["status"] = "canceled"
    saved = normalize_booking(await store.upsert("bookings", steward, current))
    return {"success": True, "booking": saved}


async def confirm_booking(
    store: FolioStore,
    steward: str,
    *,
    booking_id: str,
    override: bool = False,
) -> dict[str, Any]:
    current = normalize_booking(await store.get_row("bookings", steward, require_id(booking_id, field="booking_id")))
    if str(current.get("status") or "") == "canceled":
        raise FolioError("A canceled booking cannot be confirmed")
    if str(current.get("status") or "") == "confirmed":
        return {"success": True, "booking": current}
    await require_no_confirmed_conflict(
        store, steward, str(current.get("office_id") or ""), current, ignore_id=str(current.get("id") or ""),
    )
    await require_no_maintenance_conflict(
        store, steward, str(current.get("office_id") or ""), current, override=override,
    )
    current["status"] = "confirmed"
    saved = normalize_booking(await store.upsert("bookings", steward, current))
    return {"success": True, "booking": saved}
