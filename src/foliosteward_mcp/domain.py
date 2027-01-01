"""FolioSteward domain operations. Tools stay thin wrappers around these."""

from __future__ import annotations

import asyncio
import math
from datetime import UTC, datetime
from typing import Any

from foliosteward_mcp.courier import (
    REQUEST_KIND,
    answer_from_event,
    settle_choice,
    verify_signed_reply,
)
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.fielddata import FieldDataError, FieldDataNotConnected
from foliosteward_mcp.geometry import as_polygon, centre_of, require_boundary, require_polygon
from foliosteward_mcp.goodearth import GoodEarthError, GoodEarthNotConnected
from foliosteward_mcp.guardrails import refuse_secret_fields
from foliosteward_mcp.homedata import (
    MISMATCH,
    NO_ACCESS,
    WITHIN_HOURS,
    HomeDataError,
    HomeDataNotConnected,
    agent_presence,
    apply_homes,
    cached_home_status,
    homes_of,
    is_missing_tool,
    is_no_access,
    publishing_label,
    residence_view,
    summarize_snapshot,
)
from foliosteward_mcp.homedata import UNAVAILABLE as HOMEDATA_UNAVAILABLE
from foliosteward_mcp.identifiers import UNIQUE_KINDS, identifier_warnings, parse_identifiers, stored_identifiers
from foliosteward_mcp.purser import UNAVAILABLE as PURSER_UNAVAILABLE
from foliosteward_mcp.purser import PurserError, PurserNotConnected, fund_href, sponsorship_from_orgs
from foliosteward_mcp.refs import KIND_TABLE, format_ref, parse_ref
from foliosteward_mcp.services import goodearth_endpoint, peer_proven, resolve_homedata_agent, resolve_npub
from foliosteward_mcp.store import FolioStore, new_id, now_iso
from foliosteward_mcp.tags import (
    category_from_tags,
    derive_tags,
    legacy_wanted_tags,
    parse_match,
    parse_tags,
    tags_in_use,
    tags_match,
    with_tags,
)
from foliosteward_mcp.taskbooth import UNAVAILABLE as TASKBOOTH_UNAVAILABLE
from foliosteward_mcp.taskbooth import TaskBoothError, TaskBoothNotConnected, craftsman_npub, task_team_ref
from foliosteward_mcp.validate import (
    ASSET_CONDITIONS,
    MAX_PAGE,
    PRIORITIES,
    ROLODEX_CATEGORIES,
    STAFF_STATUSES,
    STAKEHOLDER_ROLES,
    STAKEHOLDER_STATUSES,
    TASK_STATUSES,
    USAGE_UNITS,
    VALUATION_KINDS,
    clip,
    custom_fields,
    one_of,
    optional_id,
    optional_nip05,
    optional_npub,
    options_list,
    page_bounds,
    require_id,
    require_iso_date,
    require_npub,
    when_key,
)


async def _office(store: FolioStore, steward: str, office_id: str) -> dict[str, Any]:
    office_id = require_id(office_id, field="office_id")
    return await store.get_row("offices", steward, office_id)


async def list_collection(
    store: FolioStore,
    kind: str,
    steward: str,
    *,
    office_id: str = "",
    limit: int = 20,
    offset: int = 0,
    filters: dict[str, Any] | None = None,
) -> dict[str, Any]:
    steward = require_npub(steward)
    if office_id and office_id != "all" and kind != "offices":
        await _office(store, steward, office_id)
    if kind in {"properties", "assets"}:
        return await list_tagged(
            store, kind, steward, office_id=office_id, limit=limit, offset=offset, filters=filters,
        )
    return await store.list_rows(
        kind, steward, office_id=office_id, limit=limit, offset=offset, filters=filters,
    )


async def _all_kind_rows(
    store: FolioStore, kind: str, steward: str, *, office_id: str = "", filters: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        chunk = await store.list_rows(
            kind, steward, office_id=office_id, limit=MAX_PAGE, offset=offset, filters=filters,
        )
        found.extend(chunk["rows"])
        offset += len(chunk["rows"])
        if offset >= int(chunk["total"]) or not chunk["rows"]:
            return found


async def list_tagged(
    store: FolioStore,
    kind: str,
    steward: str,
    *,
    office_id: str = "",
    limit: int = 20,
    offset: int = 0,
    filters: dict[str, Any] | None = None,
) -> dict[str, Any]:
    raw = dict(filters or {})
    wanted = legacy_wanted_tags(tags=raw.pop("tags", ""), category=str(raw.pop("category", "") or ""))
    match = parse_match(str(raw.pop("match", "") or "all"))
    store_filters = {key: value for key, value in raw.items() if value not in (None, "", "all")}
    rows = [with_tags(kind, row) for row in await _all_kind_rows(
        store, kind, steward, office_id=office_id, filters=store_filters or None,
    )]
    catalog = tags_in_use(rows)
    matched = [row for row in rows if tags_match(list(row.get("tags") or []), wanted, match)]
    size, skip = page_bounds(limit, offset)
    return {
        "success": True,
        "total": len(matched),
        "limit": size,
        "offset": skip,
        "rows": matched[skip : skip + size],
        "tags_in_use": catalog,
        "match": match,
    }


async def save_office(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    steward = require_npub(steward)
    row = {
        "id": optional_id(fields.get("office_id") or fields.get("id"), field="office_id") or new_id("off"),
        "name": clip(fields.get("name"), field="name", required=True),
        "short": clip(fields.get("short") or fields.get("name"), field="short", required=True, limit=40),
        "principal": clip(fields.get("principal") or "Principal", field="principal", required=True),
        "place": clip(fields.get("place") or "", field="place"),
    }
    return {"success": True, "office": await store.upsert("offices", steward, row)}


async def save_estate(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    row = {
        "id": optional_id(fields.get("estate_id") or fields.get("id"), field="estate_id") or new_id("est"),
        "office_id": office["id"],
        "name": clip(fields.get("name"), field="name", required=True),
    }
    return {"success": True, "estate": await store.upsert("estates", steward, row)}


RECORD_FIELDS = (
    "address", "town", "county", "state", "parcel_id", "acreage", "land_use",
    "assessed_land", "assessed_improvements", "assessed_total", "assessed_year",
    "deed_book", "deed_page", "owner_name",
)


def _blank_record() -> dict[str, Any]:
    return {
        "address": "",
        "town": "",
        "county": "",
        "state": "",
        "parcel_id": "",
        "acreage": None,
        "land_use": "",
        "assessed_land": None,
        "assessed_improvements": None,
        "assessed_total": None,
        "assessed_year": None,
        "deed_book": "",
        "deed_page": "",
        "owner_name": "",
        "geometry": None,
        "provenance": [],
        "field_sources": {},
        "steward_fields": [],
        "source_id": "",
        "record_id": "",
        "goodearth_plot_id": "",
        "location": None,
        "homedata_home_id": "",
        "homedata_homes": [],
        "display_photo_document_id": "",
        "estimated_value_usd": None,
        "valuation_source": "",
        "valuation_as_of": "",
        "monthly_income_usd": None,
        "monthly_carrying_cost_usd": None,
        "boundary_description": "",
        "notes": "",
        "tags": None,
    }


STEWARD_TEXT_FIELDS = ("boundary_description", "notes")


ECONOMIC_NUMBER_FIELDS = (
    "estimated_value_usd",
    "monthly_income_usd",
    "monthly_carrying_cost_usd",
)
ECONOMIC_TEXT_FIELDS = ("valuation_source", "valuation_as_of")


def net_monthly_cash_flow(row: dict[str, Any]) -> float | None:
    income = row.get("monthly_income_usd")
    cost = row.get("monthly_carrying_cost_usd")
    if income is None and cost is None:
        return None
    return float(income or 0) - float(cost or 0)


def _apply_economics(row: dict[str, Any], existing: dict[str, Any], fields: dict[str, Any]) -> None:
    for key in ECONOMIC_NUMBER_FIELDS:
        if key in fields and fields.get(key) not in (None, ""):
            row[key] = _record_number(fields.get(key), field=key)
        elif key in existing and existing.get(key) is not None:
            row[key] = existing.get(key)
        else:
            row[key] = None
    for key in ECONOMIC_TEXT_FIELDS:
        if key in fields and fields.get(key) not in (None, ""):
            if key == "valuation_as_of":
                row[key] = require_iso_date(str(fields.get(key)), field=key)
            else:
                row[key] = clip(str(fields.get(key)), field=key)
        elif key in existing:
            row[key] = existing.get(key) or ""
        else:
            row[key] = ""


def _record_number(value: Any, *, field: str, whole: bool = False) -> float | int | None:
    """A steward-entered acreage or assessment. Blank clears nothing; callers skip blanks."""
    if isinstance(value, bool):
        raise FolioError(f"{field} must be a number")
    try:
        number = float(str(value).replace(",", "").strip())
    except ValueError as exc:
        raise FolioError(f"{field} must be a number") from exc
    if not math.isfinite(number) or number < 0:
        raise FolioError(f"{field} must be zero or more")
    if whole:
        if number != int(number):
            raise FolioError(f"{field} must be a whole year")
        return int(number)
    return number


NUMBER_RECORD_FIELDS = {"acreage": False, "assessed_land": False, "assessed_improvements": False,
                        "assessed_total": False, "assessed_year": True}


async def save_property(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    estate_id = optional_id(fields.get("estate_id"), field="estate_id")
    if estate_id:
        await store.get_row("estates", steward, estate_id)
    property_id = optional_id(fields.get("property_id") or fields.get("id"), field="property_id") or new_id("prp")
    existing: dict[str, Any] = {}
    try:
        existing = await store.get_row("properties", steward, property_id)
    except NotFound:
        existing = {}
    steward_fields = list(existing.get("steward_fields") or [])
    row = {
        **_blank_record(),
        **{key: existing.get(key) for key in (*_blank_record(), "fielddata_station_id", "fielddata_station_name", "homedata_home_id", "homedata_homes", "display_photo_document_id") if key in existing},
        "id": property_id,
        "office_id": office["id"],
        "estate_id": estate_id or existing.get("estate_id") or "",
        "name": clip(fields.get("name"), field="name", required=True),
        "image_ref": clip(fields.get("image_ref") or existing.get("image_ref") or "", field="image_ref", limit=300),
        "fielddata_station_id": clip(
            fields.get("fielddata_station_id") or existing.get("fielddata_station_id") or "",
            field="fielddata_station_id", limit=80,
        ),
        "fielddata_station_name": clip(
            fields.get("fielddata_station_name") or existing.get("fielddata_station_name") or "",
            field="fielddata_station_name",
        ),
    }
    if existing and existing.get("name") and row["name"] != existing.get("name") and "name" not in steward_fields:
        steward_fields.append("name")
    for key in RECORD_FIELDS:
        if key in fields and fields.get(key) not in (None, ""):
            value = fields.get(key)
            if key in NUMBER_RECORD_FIELDS:
                value = _record_number(value, field=key, whole=NUMBER_RECORD_FIELDS[key])
            elif not isinstance(value, str):
                value = clip(str(value), field=key)
            else:
                value = clip(value, field=key)
            row[key] = value
            if key not in steward_fields:
                steward_fields.append(key)
    _apply_economics(row, existing, fields)
    for key in STEWARD_TEXT_FIELDS:
        if key in fields and fields.get(key) not in (None, ""):
            row[key] = clip(str(fields.get(key)), field=key, limit=2000)
        elif key in existing:
            row[key] = existing.get(key) or ""
        else:
            row[key] = ""
    if "display_photo_document_id" in fields:
        raw = fields.get("display_photo_document_id")
        row["display_photo_document_id"] = "" if raw in (None, "") else clip(str(raw), field="display_photo_document_id", limit=80)
    elif existing:
        row["display_photo_document_id"] = str(existing.get("display_photo_document_id") or "")
    else:
        row["display_photo_document_id"] = ""
    if "tags" in fields:
        row["tags"] = parse_tags(fields.get("tags"))
    else:
        row["tags"] = derive_tags("properties", existing or row)
    row["steward_fields"] = steward_fields
    apply_homes(row, _homes_from_fields(fields, existing or row))
    saved = with_tags("properties", await store.upsert("properties", steward, row))
    return {"success": True, "property": saved}


def _homes_from_fields(fields: dict[str, Any], existing: dict[str, Any]) -> list[dict[str, str]]:
    """New home list from a save. ``homedata_homes`` replaces; a lone id is added."""
    if "homedata_homes" in fields and fields.get("homedata_homes") is not None:
        return homes_of({"homedata_homes": fields.get("homedata_homes"), "homedata_home_id": ""})
    homes = homes_of(existing)
    if "homedata_home_id" in fields:
        home_id = clip(fields.get("homedata_home_id") or "", field="homedata_home_id", limit=80)
        if not home_id:
            return []
        if home_id.startswith("npub1"):
            raise FolioError("Link a residence with the home's home.id, not an agent npub.")
        if not any(item["home_id"] == home_id for item in homes):
            homes.append({"home_id": home_id, "label": str(fields.get("homedata_label") or "")})
        elif len(homes) == 1:
            homes = [{"home_id": home_id, "label": homes[0].get("label") or ""}]
    return homes


def _candidate_values(candidate: dict[str, Any]) -> dict[str, Any]:
    return {
        "address": candidate.get("address") or "",
        "town": candidate.get("town") or "",
        "county": candidate.get("county") or "",
        "state": candidate.get("state") or "",
        "parcel_id": candidate.get("parcel_id") or "",
        "acreage": candidate.get("acreage"),
        "land_use": candidate.get("land_use") or "",
        "assessed_land": candidate.get("assessed_land"),
        "assessed_improvements": candidate.get("assessed_improvements"),
        "assessed_total": candidate.get("assessed_total"),
        "assessed_year": candidate.get("assessed_year"),
        "deed_book": candidate.get("deed_book") or "",
        "deed_page": candidate.get("deed_page") or "",
        "owner_name": candidate.get("owner") or "",
        "geometry": candidate.get("geometry"),
        "provenance": candidate.get("provenance") or [],
        "source_id": candidate.get("source_id") or "",
        "record_id": candidate.get("record_id") or "",
    }


def split_parcel_ref(source_id: str, record_id: str) -> tuple[str, str, str]:
    """Accept source_id + record_id, or a candidate_id such as vt-vcgi:159832."""
    source_id = clip(source_id, field="source_id", limit=80)
    record_id = clip(record_id, field="record_id", required=True, limit=80)
    candidate_id = ""
    if ":" in record_id:
        left, right = record_id.split(":", 1)
        if left and right:
            candidate_id = record_id
            if not source_id or source_id in {left, "goodearth"}:
                source_id = left
            record_id = right
    elif source_id and source_id != "goodearth":
        candidate_id = f"{source_id}:{record_id}"
    return source_id, record_id, candidate_id


def _parcel_row_matches(
    row: dict[str, Any], *, source_id: str, record_id: str, candidate_id: str, parcel_id: str = "",
) -> bool:
    row_source = str(row.get("source_id") or "")
    row_record = str(row.get("record_id") or "")
    row_candidate = str(row.get("candidate_id") or "")
    row_parcel = str(row.get("parcel_id") or "")
    source_ok = not source_id or source_id == "goodearth" or not row_source or row_source == source_id
    if candidate_id and row_candidate == candidate_id:
        return True
    if record_id and row_record == record_id and source_ok:
        return True
    if record_id and row_parcel == record_id:
        return True
    return bool(parcel_id and row_parcel == parcel_id)


def _span_like(value: str) -> bool:
    return bool(value) and "-" in value


async def _parcel_candidate(
    goodearth: Any,
    payer: str,
    *,
    source_id: str,
    record_id: str,
    state: str = "",
    store: FolioStore | None = None,
    parcel_id: str = "",
    use_cache: bool = True,
) -> dict[str, Any]:
    source_id, record_id, candidate_id = split_parcel_ref(source_id, record_id)
    parcel_id = clip(parcel_id, field="parcel_id", limit=80)
    if use_cache and store is not None and payer:
        cached = await store.find_parcel_candidate(
            payer, source_id=source_id, record_id=record_id, candidate_id=candidate_id,
        )
        if cached:
            return cached
    queries: list[dict[str, Any]] = []
    page = {"state": state, "page": 0, "page_size": 20}
    if parcel_id:
        queries.append({**page, "parcel_id": parcel_id, "description": parcel_id})
    if _span_like(record_id):
        queries.append({**page, "parcel_id": record_id, "description": record_id})
    if candidate_id:
        queries.append({**page, "description": candidate_id})
    queries.append({**page, "description": record_id, "parcel_id": record_id})
    seen: set[tuple[tuple[str, str], ...]] = set()
    for query in queries:
        key = tuple(sorted((str(k), str(v)) for k, v in query.items()))
        if key in seen:
            continue
        seen.add(key)
        answer = await goodearth.call(payer, "parcel_outline", query)
        for row in answer.get("rows") or []:
            if isinstance(row, dict) and _parcel_row_matches(
                row, source_id=source_id, record_id=record_id, candidate_id=candidate_id, parcel_id=parcel_id,
            ):
                if store is not None and payer:
                    await store.remember_parcel_candidates(payer, [row])
                return row
    raise FolioError("That public parcel record is no longer available.")


async def save_property_from_parcel(
    store: FolioStore,
    steward: str,
    goodearth: Any,
    payer: str,
    *,
    office_id: str,
    source_id: str,
    record_id: str,
    estate_id: str = "",
    name: str = "",
    property_id: str = "",
    **fields: Any,
) -> dict[str, Any]:
    candidate = await _parcel_candidate(
        goodearth, payer, source_id=source_id, record_id=record_id, store=store,
    )
    values = _candidate_values(candidate)
    label = name or candidate.get("address") or candidate.get("parcel_id") or "Property"
    extra = {
        key: fields[key]
        for key in (
            *STEWARD_TEXT_FIELDS,
            *ECONOMIC_NUMBER_FIELDS,
            *ECONOMIC_TEXT_FIELDS,
            "assessed_land",
            "assessed_improvements",
            "assessed_total",
        )
        if key in fields
    }
    saved = await save_property(
        store, steward, office_id=office_id, estate_id=estate_id, name=label, property_id=property_id, **extra,
    )
    prop = saved["property"]
    steward_fields = set(prop.get("steward_fields") or [])
    field_sources = dict(prop.get("field_sources") or {})
    for key, value in values.items():
        if key in steward_fields:
            continue
        prop[key] = value
        if key in RECORD_FIELDS:
            field_sources[key] = {
                "source_name": candidate.get("source_name"),
                "source_url": candidate.get("source_url"),
                "record_id": candidate.get("record_id"),
                "retrieved_at": candidate.get("retrieved_at"),
            }
    prop["field_sources"] = field_sources
    prop["geometry"] = values["geometry"]
    if centre := centre_of(values["geometry"]):
        prop["location"] = _location(*centre, source=GOODEARTH, matched=candidate.get("address") or "")
    prop["provenance"] = values["provenance"]
    prop["source_id"] = values["source_id"]
    prop["record_id"] = values["record_id"]
    stored = await store.upsert("properties", steward, prop)
    offer = None
    if stored.get("geometry") and not stored.get("goodearth_plot_id"):
        offer = {
            "action": "create_goodearth_plot",
            "property_id": stored["id"],
            "message": "Create a GoodEarth plot from this parcel boundary?",
        }
    return {"success": True, "property": stored, "candidate": candidate, "goodearth_offer": offer}


async def refresh_property_record(
    store: FolioStore, steward: str, property_id: str, goodearth: Any, payer: str,
) -> dict[str, Any]:
    prop = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
    source_id = str(prop.get("source_id") or "")
    record_id = str(prop.get("record_id") or "")
    if not source_id or not record_id or source_id == "user-drawn":
        raise FolioError("This property has no public-record provenance to refresh.")
    candidate = await _parcel_candidate(
        goodearth, payer, source_id=source_id, record_id=record_id, state=str(prop.get("state") or ""),
        store=store, parcel_id=str(prop.get("parcel_id") or ""), use_cache=False,
    )
    values = _candidate_values(candidate)
    steward_fields = set(prop.get("steward_fields") or [])
    field_sources = dict(prop.get("field_sources") or {})
    kept = []
    updated = []
    for key, value in values.items():
        if key in steward_fields:
            kept.append(key)
            continue
        prop[key] = value
        if key in RECORD_FIELDS:
            updated.append(key)
            field_sources[key] = {
                "source_name": candidate.get("source_name"),
                "source_url": candidate.get("source_url"),
                "record_id": candidate.get("record_id"),
                "retrieved_at": candidate.get("retrieved_at"),
            }
    prop["field_sources"] = field_sources
    prop["geometry"] = values["geometry"] if "geometry" not in steward_fields else prop.get("geometry")
    prop["provenance"] = values["provenance"]
    stored = await store.upsert("properties", steward, prop)
    return {
        "success": True,
        "property": stored,
        "updated": updated,
        "kept_steward_fields": kept,
        "candidate": candidate,
    }


async def create_goodearth_plot(
    store: FolioStore, goodearth: Any, steward: str, property_id: str,
) -> dict[str, Any]:
    prop = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
    geometry = require_polygon(prop.get("geometry"))
    answer = await goodearth.call(steward, "block_save", {
        "name": prop.get("name") or "Property",
        "geometry": geometry,
        "block": prop.get("goodearth_plot_id") or "",
    })
    block = answer.get("block") if isinstance(answer.get("block"), dict) else {}
    plot_id = str(
        answer.get("block_id")
        or block.get("block_id")
        or block.get("id")
        or answer.get("id")
        or ""
    )
    if not plot_id:
        raise FolioError("GoodEarth saved the plot but returned no plot id.")
    prop["goodearth_plot_id"] = plot_id
    stored = await store.upsert("properties", steward, prop)
    return {"success": True, "property": stored, "plot_id": plot_id, "block": block or answer}


GOODEARTH_UNAVAILABLE = "GoodEarth is not available. Try later."


def _plot_id(row: dict[str, Any]) -> str:
    return str(row.get("block_id") or row.get("plot_id") or row.get("id") or row.get("block") or "")


def _plot_station_bits(answer: dict[str, Any] | None) -> tuple[str, str]:
    """FieldData station id and name from a GoodEarth plot or plot_station answer."""
    if not isinstance(answer, dict):
        return "", ""
    nested = answer.get("station") if isinstance(answer.get("station"), dict) else {}
    station_id = str(
        answer.get("station_id")
        or answer.get("fielddata_station_id")
        or nested.get("station_id")
        or nested.get("id")
        or (answer.get("station") if isinstance(answer.get("station"), str) else "")
        or ""
    ).strip()
    station_name = str(
        answer.get("station_name")
        or answer.get("fielddata_station_name")
        or nested.get("name")
        or nested.get("station_name")
        or ""
    ).strip()
    if station_id and not station_name:
        station_name = str(answer.get("name") or "").strip()
    return station_id, station_name


def _plot_row(row: dict[str, Any]) -> dict[str, Any]:
    station_id, station_name = _plot_station_bits(row)
    return {
        "plot_id": _plot_id(row),
        "name": str(row.get("name") or ""),
        "example": bool(row.get("example") or row.get("worked_example")),
        "station_id": station_id,
        "station_name": station_name,
        "groups": row.get("groups") or [],
    }


async def _all_kind_rows(
    store: FolioStore, kind: str, steward: str, *, office_id: str = "", filters: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await store.list_rows(kind, steward, office_id=office_id, limit=100, offset=offset, filters=filters)
        batch = page.get("rows") or []
        rows.extend(batch)
        offset += len(batch)
        if offset >= int(page.get("total") or 0) or not batch:
            return rows


async def delete_property(store: FolioStore, steward: str, property_id: str) -> dict[str, Any]:
    """Delete a property and the child rows keyed by it."""
    prop = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
    office_id = str(prop.get("office_id") or "")
    subject_ref = format_ref("property", office_id, prop["id"])
    for zone in await _all_kind_rows(store, "zones", steward, office_id=office_id, filters={"property_id": prop["id"]}):
        zone_ref = format_ref("zone", office_id, zone["id"])
        for row in await _all_kind_rows(store, "sops", steward, office_id=office_id, filters={"subject_ref": zone_ref}):
            for run in await _all_kind_rows(store, "sop_runs", steward, office_id=office_id, filters={"sop_id": row["id"]}):
                await store.delete("sop_runs", steward, run["id"])
            await store.delete("sops", steward, row["id"])
        await store.delete("zones", steward, zone["id"])
    for kind in ("valuations", "stakeholders", "bookings", "sops", "budgets", "expenses", "documents", "service_records"):
        for row in await _all_kind_rows(store, kind, steward, office_id=office_id, filters={"subject_ref": subject_ref}):
            if kind == "sops":
                for run in await _all_kind_rows(store, "sop_runs", steward, office_id=office_id, filters={"sop_id": row["id"]}):
                    await store.delete("sop_runs", steward, run["id"])
            await store.delete(kind, steward, row["id"])
    for asset in await _all_kind_rows(store, "assets", steward, office_id=office_id, filters={"property_id": prop["id"]}):
        asset["property_id"] = ""
        await store.upsert("assets", steward, asset)
    try:
        services = await store.get_row("office_services", steward, office_id)
    except NotFound:
        services = None
    if services and str(services.get("homedata_property_id") or "") == prop["id"]:
        services["homedata_property_id"] = ""
        await store.upsert("office_services", steward, services)
    deleted = await store.delete("properties", steward, prop["id"])
    return {"success": deleted, "property_id": prop["id"], "office_id": office_id}


async def list_goodearth_plots(
    goodearth: Any, caller: str, *, limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    """One page of GoodEarth plots for linking an existing plot to a property."""
    size, skip = page_bounds(limit, offset)
    try:
        answer = await goodearth.call(caller, "block_list", {})
    except GoodEarthNotConnected as exc:
        return {"success": False, "error": str(exc), "error_code": "goodearth_connect"}
    except GoodEarthError:
        return {"success": False, "error": GOODEARTH_UNAVAILABLE, "error_code": "goodearth_unavailable"}
    plots = []
    for row in answer.get("blocks") or answer.get("rows") or answer.get("plots") or []:
        if isinstance(row, dict) and _plot_id(row):
            plots.append(_plot_row(row))
    return {
        "success": True,
        "total": int(answer.get("total") or len(plots)),
        "limit": size,
        "offset": skip,
        "rows": plots[skip : skip + size],
    }


async def _resolve_plot_station(goodearth: Any, caller: str, plot_id: str) -> tuple[str, str]:
    if not plot_id or goodearth is None:
        return "", ""
    try:
        answer = await goodearth.call(caller, "plot_station", {"block": plot_id})
    except (GoodEarthNotConnected, GoodEarthError):
        return "", ""
    return _plot_station_bits(answer if isinstance(answer, dict) else {})


async def link_goodearth_plot(
    store: FolioStore,
    goodearth: Any,
    steward: str,
    caller: str,
    *,
    office_id: str,
    property_id: str,
    goodearth_plot_id: str,
) -> dict[str, Any]:
    """Attach an existing GoodEarth plot to a property. Blank plot id clears the link."""
    office = await _office(store, steward, office_id)
    prop = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
    if prop.get("office_id") != office["id"]:
        raise NotFound("That property is not in this family office.")
    plot_id = clip(goodearth_plot_id, field="goodearth_plot_id", limit=80)
    station_id = ""
    station_name = ""
    if plot_id:
        try:
            listed = await goodearth.call(caller, "block_list", {})
            known = {
                _plot_id(row)
                for row in (listed.get("blocks") or listed.get("rows") or listed.get("plots") or [])
                if isinstance(row, dict)
            }
            names = {
                str(row.get("name") or "")
                for row in (listed.get("blocks") or listed.get("rows") or listed.get("plots") or [])
                if isinstance(row, dict)
            }
            if known and plot_id not in known and plot_id not in names:
                raise FolioError("That GoodEarth plot is not in the saved plots for this connection.")
        except (GoodEarthNotConnected, GoodEarthError):
            listed = {}
        except FolioError:
            raise
        station_id, station_name = await _resolve_plot_station(goodearth, caller, plot_id)
        if not station_id:
            for row in (listed.get("blocks") or listed.get("rows") or listed.get("plots") or []):
                if isinstance(row, dict) and (_plot_id(row) == plot_id or str(row.get("name") or "") == plot_id):
                    station_id, station_name = _plot_station_bits(row)
                    break
    prop["goodearth_plot_id"] = plot_id
    if station_id:
        prop["fielddata_station_id"] = clip(station_id, field="station_id", limit=80)
        prop["fielddata_station_name"] = clip(station_name or station_id, field="station_name")
    stored = await store.upsert("properties", steward, prop)
    return {
        "success": True,
        "property": stored,
        "goodearth_plot_id": plot_id,
        "fielddata_station_id": stored.get("fielddata_station_id") or "",
        "fielddata_station_name": stored.get("fielddata_station_name") or "",
        "ref": format_ref("property", stored["office_id"], stored["id"]),
    }


def parcel_sources_page(*, limit: int = 20, offset: int = 0) -> dict[str, Any]:
    size, skip = page_bounds(limit, offset)
    rows = [{
        "id": "goodearth",
        "name": "GoodEarth parcel outline",
        "coverage": "Public parcel records served by GoodEarth.",
    }]
    return {"success": True, "total": len(rows), "limit": size, "offset": skip, "rows": rows[skip : skip + size]}


async def lookup_public_parcel(
    goodearth: Any, payer: str, description: str, *, limit: int = 20, offset: int = 0, state: str = "",
    store: FolioStore | None = None,
) -> dict[str, Any]:
    size, skip = page_bounds(limit, offset)
    text = clip(description, field="description", required=True, limit=300)
    page = skip // size if size and skip % size == 0 else 0
    page_size = size if skip % size == 0 else min(100, skip + size)
    try:
        answer = await goodearth.call(payer, "parcel_outline", {
            "description": text,
            "state": state,
            "page": page,
            "page_size": page_size,
        })
    except GoodEarthNotConnected as exc:
        return {
            "success": False,
            "status": "connect",
            "error": str(exc),
            "error_code": "goodearth_connect",
            "message": "Connect GoodEarth.",
        }
    except GoodEarthError as exc:
        code = getattr(exc, "code", "goodearth_unavailable")
        if code in {"insufficient_balance", "payment_required"}:
            return {
                "success": False,
                "status": "needs_funding",
                "error": "Needs funding.",
                "error_code": "insufficient_balance",
                "message": "Needs funding.",
            }
        return {
            "success": False,
            "status": "unavailable",
            "error": "Parcel service not available. Try later.",
            "error_code": "parcel_unavailable",
            "message": "Parcel service not available. Try later.",
        }
    rows = list(answer.get("rows") or [])
    if skip % size:
        rows = rows[skip : skip + size]
    if store is not None and rows:
        await store.remember_parcel_candidates(payer, [row for row in rows if isinstance(row, dict)])
    return {
        "success": True,
        "status": answer.get("status") or "ok",
        "message": answer.get("message") or "",
        "total": int(answer.get("total") or len(rows)),
        "limit": size,
        "offset": skip,
        "rows": rows,
        "query": answer.get("query"),
        "geocode": answer.get("geocode"),
    }


async def save_user_drawn_boundary(
    store: FolioStore,
    steward: str,
    *,
    office_id: str,
    name: str,
    geometry: Any,
    estate_id: str = "",
    property_id: str = "",
    address: str = "",
) -> dict[str, Any]:
    boundary = require_boundary(geometry)
    label = clip(name, field="name", required=True)
    saved = await save_property(
        store, steward, office_id=office_id, estate_id=estate_id, name=label, property_id=property_id,
    )
    prop = saved["property"]
    prop["geometry"] = boundary
    prop["location"] = _location(*centre_of(boundary), source="Drawn on map")
    prop["source_id"] = "user-drawn"
    prop["record_id"] = "user-drawn"
    if address:
        prop["address"] = clip(address, field="address")
    prop["provenance"] = [{
        "source_name": "User-drawn boundary",
        "source_url": "",
        "record_id": "user-drawn",
        "retrieved_at": now_iso(),
    }]
    stored = await store.upsert("properties", steward, prop)
    offer = None
    if stored.get("geometry", {}).get("type") == "Polygon" and not stored.get("goodearth_plot_id"):
        offer = {
            "action": "create_goodearth_plot",
            "property_id": stored["id"],
            "message": "Create a GoodEarth plot from this user-drawn boundary?",
        }
    return {"success": True, "property": stored, "goodearth_offer": offer}


GOODEARTH = "GoodEarth"


def _location(lat: float, lon: float, *, source: str, matched: str = "") -> dict[str, Any]:
    return {
        "lat": round(float(lat), 6),
        "lon": round(float(lon), 6),
        "source": source,
        "matched_address": matched,
        "located_at": now_iso(),
    }


def _locate_query(prop: dict[str, Any]) -> dict[str, Any]:
    """What GoodEarth is asked: the street address, else the parcel id and town."""
    town, state = str(prop.get("town") or ""), str(prop.get("state") or "")
    if prop.get("address"):
        return {"address": ", ".join(p for p in (str(prop["address"]), town, state) if p), "town": town, "state": state}
    if prop.get("parcel_id") and town:
        return {"parcel_id": str(prop["parcel_id"]), "town": town, "state": state}
    raise FolioError("Add a street address, or a parcel id and town, to locate this property.")


def place_from_outline_answer(answer: dict[str, Any]) -> dict[str, Any] | None:
    """lat/lon from GoodEarth's parcel_outline: its geocode, else the one parcel's centre.

    The outline comes back too when exactly one parcel matched.
    """
    rows = [r for r in answer.get("rows") or [] if isinstance(r, dict)]
    outline = as_polygon(rows[0].get("geometry")) if answer.get("status") == "ok" and len(rows) == 1 else None
    geocode = answer.get("geocode") if isinstance(answer.get("geocode"), dict) else {}
    try:
        lat, lon = float(geocode["lat"]), float(geocode["lon"])
        matched = str(geocode.get("matched_address") or "")
    except (KeyError, TypeError, ValueError):
        centre = centre_of(outline)
        if centre is None:
            return None
        (lat, lon), matched = centre, str(rows[0].get("address") or "")
    return {"lat": lat, "lon": lon, "matched_address": matched, "outline": outline}


async def locate_property(
    store: FolioStore, goodearth: Any, steward: str, property_id: str, payer: str,
) -> dict[str, Any]:
    """Ask GoodEarth where this property is; keep the point, and the outline when none is held."""
    prop = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
    answer = await goodearth.call(payer, "parcel_outline", {**_locate_query(prop), "page": 0, "page_size": 5})
    place = place_from_outline_answer(answer)
    if place is None:
        return {
            "success": True, "status": "not_found", "property": prop,
            "message": str(answer.get("message") or "GoodEarth could not place this property."),
        }
    prop["location"] = _location(place["lat"], place["lon"], source=GOODEARTH, matched=place["matched_address"])
    if place["outline"] and not prop.get("geometry"):
        prop["geometry"] = place["outline"]
    return {"success": True, "status": "located", "property": await store.upsert("properties", steward, prop)}


async def _goodearth_status(link: str, caller: str, goodearth_for: Any) -> dict[str, Any]:
    out: dict[str, Any] = {"linked": bool(link), "link": link, "npub": "", "endpoint": ""}
    try:
        if link:
            out["npub"] = await resolve_npub(link, field="goodearth_service")
        out["endpoint"] = await goodearth_endpoint(link)
        client = goodearth_for(out["endpoint"])
        answer = await client.free("service_status")
        return {**out, "ok": True, "version": str(answer.get("version") or ""),
                "connected": await client.is_connected(caller)}
    except FolioError as exc:
        return {**out, "ok": False, "error": str(exc)}


async def _office_home_links(store: FolioStore, steward: str, office_id: str) -> tuple[int, int]:
    """How many properties and homes this office has linked. Pages; never loads the world."""
    properties = 0
    homes = 0
    for kind in ("properties", "assets"):
        offset = 0
        while True:
            page = await store.list_rows(kind, steward, office_id=office_id, limit=50, offset=offset)
            rows = list(page.get("rows") or [])
            for row in rows:
                linked = homes_of(row)
                if not linked:
                    continue
                homes += len(linked)
                if kind == "properties":
                    properties += 1
            offset += len(rows)
            if not rows or offset >= int(page.get("total") or 0):
                break
    return properties, homes


async def _homedata_status(
    link: str, homedata: Any, caller: str, *, properties: int = 0, homes: int = 0,
) -> dict[str, Any]:
    linked = bool(link) or homes > 0
    out: dict[str, Any] = {
        "linked": linked, "link": link, "npub": "",
        "properties": properties, "homes": homes,
        "connected": await peer_proven(homedata, caller),
    }
    if not link:
        return {**out, "ok": True}
    try:
        resolved = await resolve_homedata_agent(link)
        out["npub"] = resolved["npub"]
        out["registry_npub"] = resolved.get("registry_npub") or ""
        out["relays"] = list(resolved.get("relays") or [])
        out["mismatch"] = bool(resolved.get("mismatch"))
        presence = agent_presence(await homedata.free("agent_status", {"agent_npub": out["npub"]}))
        result = {**out, "ok": True, "presence": presence}
        if resolved.get("mismatch"):
            result["error"] = MISMATCH
        return result
    except FolioError as exc:
        return {**out, "ok": False, "error": str(exc)}


async def office_services_status(
    store: FolioStore, steward: str, office_id: str, *, caller: str, goodearth_for: Any, homedata: Any,
) -> dict[str, Any]:
    """Resolve each link and make one free call to it: green when it answers."""
    links = (await get_office_services(store, steward, office_id))["services"]
    properties, homes = await _office_home_links(store, steward, office_id)
    goodearth, home = await asyncio.gather(
        _goodearth_status(links["goodearth_service"], caller, goodearth_for),
        _homedata_status(links["homedata_agent"], homedata, caller, properties=properties, homes=homes),
    )
    return {"success": True, "office_id": links["office_id"], "goodearth": goodearth, "homedata": home}


async def property_home(store: FolioStore, homedata: Any, steward: str, property_id: str, caller: str) -> dict[str, Any]:
    """The office's HomeData agent as this property's badge: presence (free), then counts (the caller's read)."""
    prop = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
    links = (await get_office_services(store, steward, prop["office_id"]))["services"]
    homes = homes_of(prop)
    home_id = homes[0]["home_id"] if homes else ""
    shown_on = links["homedata_property_id"]
    if not home_id and (not links["homedata_agent"] or (shown_on and shown_on != prop["id"])):
        return {"success": True, "property_id": prop["id"], "linked": False, "homes": []}
    agent_npub = ""
    mismatch = False
    if links["homedata_agent"]:
        resolved = await resolve_homedata_agent(links["homedata_agent"])
        agent_npub = resolved["npub"]
        mismatch = bool(resolved.get("mismatch"))
    presence = {"state": "silent", "last_seen": "", "snapshots": 0, "typical_gap_seconds": None, "relays": [], "note": ""}
    if agent_npub:
        try:
            presence = agent_presence(await homedata.free("agent_status", {"agent_npub": agent_npub}))
        except HomeDataError as exc:
            return {
                "success": True, "property_id": prop["id"], "linked": True,
                "home_id": home_id, "homes": homes, "agent": links["homedata_agent"], "agent_npub": agent_npub,
                "presence": presence, "summary": None, "mismatch": mismatch,
                "summary_error": "homedata_unavailable",
                "summary_message": MISMATCH if mismatch else (str(exc) or "HomeData is not available. Try later."),
            }
    out: dict[str, Any] = {
        "success": True, "property_id": prop["id"], "linked": True,
        "home_id": home_id, "homes": homes, "agent": links["homedata_agent"], "agent_npub": agent_npub, "presence": presence,
        "summary": None, "summary_error": "", "summary_message": MISMATCH if mismatch else "", "mismatch": mismatch,
    }
    if presence["state"] == "silent" and not home_id:
        return out
    snap_args: dict[str, Any] = {"within_hours": WITHIN_HOURS}
    if home_id:
        snap_args["home_id"] = home_id
    elif agent_npub:
        snap_args["agent_npub"] = agent_npub
    try:
        snapshot = await homedata.call(caller, "latest_snapshot", snap_args)
        out["summary"] = summarize_snapshot(snapshot)
    except HomeDataNotConnected as exc:
        out |= {"summary_error": "homedata_connect", "summary_message": str(exc)}
    except HomeDataError as exc:
        out |= {"summary_error": exc.code or "homedata_unavailable", "summary_message": str(exc) or "HomeData is not available. Try later."}
    return out


async def save_zone(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    property_id = require_id(str(fields.get("property_id") or ""), field="property_id")
    await store.get_row("properties", steward, property_id)
    row = {
        "id": optional_id(fields.get("zone_id") or fields.get("id"), field="zone_id") or new_id("zon"),
        "office_id": office["id"],
        "property_id": property_id,
        "name": clip(fields.get("name"), field="name", required=True),
    }
    return {"success": True, "zone": await store.upsert("zones", steward, row)}


async def _refuse_held_identifier(
    store: FolioStore, steward: str, office_id: str, asset_id: str, identifiers: list[dict[str, str]],
) -> None:
    wanted = {item["value"]: item["kind"] for item in identifiers if item["kind"] in UNIQUE_KINDS}
    offset = 0
    while wanted:
        page = await store.list_rows("assets", steward, office_id=office_id, limit=MAX_PAGE, offset=offset)
        for row in page["rows"]:
            for item in stored_identifiers(row) if row["id"] != asset_id else []:
                if wanted.get(str(item.get("value"))) == item.get("kind"):
                    raise FolioError(
                        f"{row.get('name')} ({row['id']}) already holds that {item['kind']}. Pass its asset_id to update it."
                    )
        offset += len(page["rows"])
        if not page["rows"] or offset >= int(page["total"]):
            return


async def _apply_purchase(
    store: FolioStore, steward: str, row: dict[str, Any], existing: dict[str, Any], fields: dict[str, Any],
) -> None:
    """When, for how much, and from whom an asset was bought. Omitted keeps what is stored; blank clears it."""
    for key in ("purchased_on", "purchase_price_usd", "seller_vendor_id"):
        value = fields[key] if key in fields else existing.get(key)
        if key == "purchase_price_usd":
            row[key] = None if value in (None, "") else _record_number(value, field=key)
        elif key == "purchased_on":
            row[key] = require_iso_date(value, field=key, required=False)
        else:
            row[key] = optional_id(value, field=key)
    row["seller_name"] = ""
    if row["seller_vendor_id"]:
        vendor = await _linked(store, steward, "vendors", row["seller_vendor_id"], row["office_id"], field="seller_vendor_id")
        row["seller_name"] = str(vendor.get("name") or "")


async def save_asset(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    property_id = optional_id(fields.get("property_id"), field="property_id")
    if property_id:
        await store.get_row("properties", steward, property_id)
    payload = fields.get("payload") if isinstance(fields.get("payload"), dict) else {}
    asset_id = optional_id(fields.get("asset_id") or fields.get("id"), field="asset_id") or new_id("ast")
    existing: dict[str, Any] = {}
    try:
        existing = await store.get_row("assets", steward, asset_id)
    except NotFound:
        existing = {}
    given_category = str(fields.get("category") or existing.get("category") or "")
    if "tags" in fields:
        tags = parse_tags(fields.get("tags"))
    elif fields.get("category"):
        tags = derive_tags("assets", {"category": fields.get("category")})
    elif existing:
        tags = derive_tags("assets", existing)
    else:
        raise FolioError("Give the asset tags, or a legacy category.")
    if not tags and not given_category:
        raise FolioError("Give the asset tags, or a legacy category.")
    row = {
        "id": asset_id,
        "office_id": office["id"],
        "property_id": property_id or existing.get("property_id") or "",
        "category": category_from_tags(tags, given=str(fields.get("category") or ""), existing=str(existing.get("category") or "")),
        "name": clip(fields.get("name"), field="name", required=True),
        "image_ref": clip(fields.get("image_ref") or existing.get("image_ref") or "", field="image_ref", limit=300),
        "payload": payload or existing.get("payload") or {},
        "homedata_home_id": clip(fields.get("homedata_home_id") or existing.get("homedata_home_id") or "", field="homedata_home_id", limit=80),
        "homedata_homes": existing.get("homedata_homes") or [],
        "tags": tags,
        "identifiers": parse_identifiers(fields["identifiers"]) if "identifiers" in fields else stored_identifiers(existing),
    }
    apply_homes(row, _homes_from_fields(fields, existing or row))
    _apply_economics(row, existing, fields)
    await _apply_purchase(store, steward, row, existing, fields)
    given = row["identifiers"] if "identifiers" in fields else []
    await _refuse_held_identifier(store, steward, office["id"], asset_id, given)
    saved = with_tags("assets", await store.upsert("assets", steward, row))
    return {"success": True, "asset": saved, "warnings": identifier_warnings(given)}


async def save_rolodex(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    extras = custom_fields(fields.get("custom_fields"))
    refuse_secret_fields(extras)
    entry_id = optional_id(fields.get("entry_id") or fields.get("id"), field="entry_id")
    photo = fields.get("display_photo_document_id")
    if photo is None and entry_id:
        try:
            photo = (await store.get_row("rolodex", steward, entry_id)).get("display_photo_document_id")
        except NotFound:
            photo = ""
    row = {
        "id": entry_id or new_id("rol"),
        "office_id": office["id"],
        "category": one_of(str(fields.get("category") or ""), ROLODEX_CATEGORIES, field="category"),
        "name": clip(fields.get("name"), field="name", required=True),
        "role": clip(fields.get("role") or "", field="role"),
        "npub": optional_npub(fields.get("entry_npub") or fields.get("contact_npub"), field="contact npub"),
        "nip05": optional_nip05(fields.get("nip05")),
        "notes": clip(fields.get("notes") or "", field="notes", limit=2000),
        "custom_fields": extras,
        "display_photo_document_id": clip(photo or "", field="display_photo_document_id", limit=80),
    }
    return {"success": True, "entry": await store.upsert("rolodex", steward, row)}


async def save_governance(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    row = {
        "id": optional_id(fields.get("seat_id") or fields.get("id"), field="seat_id") or new_id("gov"),
        "office_id": office["id"],
        "name": clip(fields.get("name"), field="name", required=True),
        "seat": clip(fields.get("seat") or "", field="seat"),
        "npub": optional_npub(fields.get("member_npub") or fields.get("npub_member"), field="member npub"),
        "poa": clip(fields.get("poa") or "", field="poa"),
        "poa_status": clip(fields.get("poa_status") or "", field="poa_status"),
        "authority": clip(fields.get("authority") or "", field="authority", limit=300),
        "decision_maker": bool(fields.get("decision_maker")),
    }
    return {"success": True, "seat": await store.upsert("governance", steward, row)}


async def _decider(
    store: FolioStore, steward: str, office_id: str, held: dict[str, Any], decider_id: Any, decider_npub: Any,
) -> tuple[str, str]:
    """Who is asked, as a directory or crew record and an npub. Naming the record alone is enough."""
    if not decider_id and not decider_npub:
        if not held:
            raise FolioError("say who decides: decider_id or decider_npub")
        return str(held.get("decider_id") or ""), str(held["decider_npub"])
    who = optional_id(decider_id, field="decider_id")
    if held.get("requested_at") and not decider_npub and who == held.get("decider_id"):
        return who, str(held["decider_npub"])
    if decider_npub:
        return who, require_npub(str(decider_npub), field="decider_npub")
    for kind in ("rolodex", "staff"):
        try:
            row = await store.get_row(kind, steward, who)
        except NotFound:
            continue
        if str(row.get("office_id") or "") != office_id:
            break
        npub = str(row.get("npub") or "")
        if not npub:
            raise FolioError(f"{row.get('name')} has no npub yet. Add one to their record, so their answer can be signed")
        return who, require_npub(npub, field="decider npub")
    raise FolioError("decider_id does not name a person in this office")


async def save_decision(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    given = optional_id(fields.get("decision_id") or fields.get("id"), field="decision_id")
    held = await _on_file(store, "decisions", steward, given)
    if held and held.get("status") != "pending":
        raise FolioError("this decision is closed. Ask a new one instead")
    decider_id, decider_npub = await _decider(
        store, steward, office["id"], held, fields.get("decider_id"), fields.get("decider_npub"),
    )
    asked = {
        "title": clip(fields.get("title") or held.get("title"), field="title", required=True),
        "question": clip(fields.get("question") or held.get("question"), field="question", required=True, limit=1000),
        "options": options_list(fields.get("options") or held.get("options")),
        "decider_npub": decider_npub,
    }
    if held.get("requested_at") and any(held.get(name) != value for name, value in asked.items()):
        raise FolioError("this was already asked, so its title, question, options and decider stay. Withdraw it and ask a new one")
    row = {
        **asked,
        "id": given or new_id("dec"),
        "office_id": office["id"],
        "matter": clip(_kept(fields, held, "matter"), field="matter"),
        "requested_by": held.get("requested_by") or require_npub(str(fields.get("requested_by") or steward), field="requested_by"),
        "decider_id": decider_id,
        "status": "pending",
        "urgency": one_of(str(fields.get("urgency") or held.get("urgency") or "medium"), PRIORITIES, field="urgency"),
        "due": clip(_kept(fields, held, "due"), field="due", limit=40),
        "delivery": clip(fields.get("delivery") or held.get("delivery") or "Secure Courier", field="delivery"),
        "requested_at": held.get("requested_at") or None,
        "responded_at": None,
        "response_choice": "",
        "response_note": "",
        "signed_event_id": "",
    }
    return {"success": True, "decision": await store.upsert("decisions", steward, row)}


async def request_decision(store: FolioStore, courier: Any, steward: str, decision_id: str) -> dict[str, Any]:
    decision = await store.get_row("decisions", steward, require_id(decision_id, field="decision_id"))
    if decision.get("status") != "pending":
        raise FolioError("only a pending decision can be sent")
    decision["requested_at"] = decision.get("requested_at") or now_iso()
    payload = {
        "kind": REQUEST_KIND,
        "request_id": decision["id"],
        "title": decision["title"],
        "question": decision["question"],
        "options": decision.get("options") or [],
        "office_id": decision["office_id"],
        "requested_by": decision["requested_by"],
        "requested_at": decision["requested_at"],
    }
    delivered = await courier.dispatch(decision["decider_npub"], payload)
    return {"success": True, "decision": await store.upsert("decisions", steward, decision), **delivered}


async def collect_decision(
    store: FolioStore, courier: Any, steward: str, decision_id: str, signed_event: Any = None,
) -> dict[str, Any]:
    """Record the decider's signed answer: the one given here, or else one waiting on the relays."""
    decision = await store.get_row("decisions", steward, require_id(decision_id, field="decision_id"))
    if decision.get("status") != "pending":
        if signed_event:
            raise FolioError("this decision is closed")
        return {"success": True, "decision": decision, "status": decision.get("status")}
    options = decision.get("options") or []
    reply = (
        answer_from_event(signed_event, decision) if signed_event
        else await courier.collect(decision["decider_npub"], decision["id"], options)
    )
    if reply is None:
        return {"success": True, "decision": decision, "status": "pending"}
    verified = verify_signed_reply(reply, decision["decider_npub"])
    choice, status = settle_choice(verified["choice"], options)
    decision.update({
        "status": status,
        "responded_at": now_iso(),
        "response_choice": choice,
        "response_note": clip(verified["note"], field="note", limit=2000),
        "signed_event_id": verified["event_id"],
    })
    saved = await store.upsert("decisions", steward, decision)
    return {"success": True, "decision": saved, "status": status}


async def delete_decision(store: FolioStore, steward: str, decision_id: str) -> dict[str, Any]:
    decision_id = require_id(decision_id, field="decision_id")
    await store.get_row("decisions", steward, decision_id)
    return {"success": await store.delete("decisions", steward, decision_id), "decision_id": decision_id}


async def withdraw_decision(store: FolioStore, steward: str, decision_id: str, note: str = "") -> dict[str, Any]:
    decision = await store.get_row("decisions", steward, require_id(decision_id, field="decision_id"))
    if decision.get("status") != "pending":
        raise FolioError("only a pending decision can be withdrawn")
    decision.update({
        "status": "withdrawn",
        "responded_at": now_iso(),
        "response_note": clip(note or "Withdrawn.", field="note", limit=2000),
    })
    return {"success": True, "decision": await store.upsert("decisions", steward, decision)}


async def save_staff(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    given = optional_id(fields.get("staff_id") or fields.get("id"), field="staff_id")
    held = await _on_file(store, "staff", steward, given)
    extras = list(held.get("custom_fields") or []) if fields.get("custom_fields") is None else custom_fields(fields.get("custom_fields"))
    refuse_secret_fields(extras)
    row = {
        "id": given or new_id("stf"),
        "office_id": office["id"],
        "name": clip(fields.get("name"), field="name", required=True),
        "role": clip(_kept(fields, held, "role"), field="role"),
        "npub": require_npub(str(fields.get("staff_npub") or fields.get("member_npub") or ""), field="staff npub"),
        "status": one_of(_kept(fields, held, "status", "available"), STAFF_STATUSES, field="status"),
        "notes": clip(_kept(fields, held, "notes"), field="notes", limit=2000),
        "custom_fields": extras,
        "team_id": clip(fields.get("team_id") or "", field="team_id", limit=80),
        "member_npub": require_npub(str(fields.get("member_npub") or fields.get("staff_npub") or ""), field="staff npub"),
    }
    return {"success": True, "staff": await store.upsert("staff", steward, row)}


async def _on_file(store: FolioStore, kind: str, steward: str, row_id: str) -> dict[str, Any]:
    """The stored row an update changes, or an empty one when it is new."""
    if not row_id:
        return {}
    try:
        return await store.get_row(kind, steward, row_id)
    except NotFound:
        return {}


def _kept(fields: dict[str, Any], held: dict[str, Any], name: str, default: str = "") -> str:
    """A field left out keeps what is stored. An empty one clears it."""
    value = fields.get(name)
    return str(held.get(name) or default) if value is None else str(value or default)


async def _cited_sop(
    store: FolioStore, steward: str, held: dict[str, Any], office_id: str, sop_id: str | None,
) -> str:
    """The SOP a Task follows. None keeps the one on file, and "" removes it."""
    if sop_id is None:
        return str(held.get("sop_id") or "")
    wanted = optional_id(sop_id, field="sop_id")
    if not wanted:
        return ""
    try:
        sop = await store.get_row("sops", steward, wanted)
    except NotFound as exc:
        raise FolioError("sop_id does not name an SOP in this office") from exc
    if str(sop.get("office_id") or "") != office_id:
        raise FolioError("sop_id does not name an SOP in this office")
    return wanted


TASK_SUBJECT_KINDS = ("property", "asset", "zone", "estate")
TASK_ASSIGNEE_KINDS = ("staff", "person", "vendor")


async def _task_link(
    store: FolioStore, steward: str, office_id: str, fields: dict[str, Any], held: dict[str, Any],
    name: str, kinds: tuple[str, ...],
) -> tuple[str, str]:
    """A Task's link to a record, as its ref and its name.

    Text that is the name of exactly one record links to it. Any other text is kept with no link.
    """
    ref, text = fields.get(f"{name}_ref"), fields.get(name)
    on_file = str(held.get(f"{name}_ref") or ""), str(held.get(name) or "")
    if ref is None and text is None:
        return on_file
    if ref:
        parsed = parse_ref(ref)
        refusal = f"{name}_ref does not name a {', '.join(kinds[:-1])}, or {kinds[-1]} in this office"
        if parsed["kind"] not in kinds or parsed["office_id"] != office_id:
            raise FolioError(refusal)
        try:
            row = await store.get_row(parsed["table"], steward, parsed["id"])
        except NotFound as exc:
            raise FolioError(refusal) from exc
        if str(row.get("office_id") or "") != office_id:
            raise FolioError(refusal)
        return parsed["ref"], str(row.get("name") or "")
    wanted = clip(text, field=name)
    if not wanted or wanted == on_file[1]:
        return on_file if wanted else ("", "")
    found = [
        (format_ref(kind, office_id, row["id"]), str(row["name"]))
        for kind in kinds
        for row in await _all_kind_rows(store, KIND_TABLE[kind], steward, office_id=office_id)
        if wanted == row["id"] or str(row.get("name") or "").strip().lower() == wanted.lower()
    ]
    return found[0] if len(found) == 1 else ("", wanted)


async def save_task(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    given = optional_id(fields.get("task_id"), field="task_id")
    held = await _on_file(store, "tasks", steward, given)
    subject_ref, subject = await _task_link(store, steward, office["id"], fields, held, "subject", TASK_SUBJECT_KINDS)
    assignee_ref, assignee = await _task_link(store, steward, office["id"], fields, held, "assignee", TASK_ASSIGNEE_KINDS)
    status = one_of(_kept(fields, held, "status", "open"), TASK_STATUSES, field="status")
    moved = not held or assignee != str(held.get("assignee") or "")
    if moved and not fields.get("status") and status in {"open", "assigned"}:
        status = "assigned" if assignee else "open"
    completed_on = ""
    if status == "done":
        completed_on = require_iso_date(
            _kept(fields, held, "completed_on") or ("" if held.get("status") == "done" else now_iso()[:10]),
            field="completed_on", required=False,
        )
    saved = await store.upsert("tasks", steward, {
        "id": given or new_id("tsk"),
        "office_id": office["id"],
        "title": clip(fields.get("title") or held.get("title"), field="title", required=True, limit=300),
        "subject_ref": subject_ref,
        "subject": subject,
        "assignee_ref": assignee_ref,
        "assignee": assignee,
        "priority": one_of(_kept(fields, held, "priority", "medium"), PRIORITIES, field="priority"),
        "status": status,
        "due": clip(_kept(fields, held, "due"), field="due", limit=40),
        "completed_on": completed_on,
        "sop_id": await _cited_sop(store, steward, held, office["id"], fields.get("sop_id")),
    })
    if status != "done" and "/staff/" in assignee_ref:
        staff = await store.get_row("staff", steward, parse_ref(assignee_ref)["id"])
        await store.upsert("staff", steward, {**staff, "status": "dispatched"})
    return {"success": True, "task": saved}


async def save_vendor(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    extras = custom_fields(fields.get("custom_fields"))
    refuse_secret_fields(extras)
    vendor_id = optional_id(fields.get("vendor_id") or fields.get("id"), field="vendor_id") or new_id("vnd")
    existing: dict[str, Any] = {}
    try:
        existing = await store.get_row("vendors", steward, vendor_id)
    except NotFound:
        existing = {}
    w9_status = fields.get("w9_status")
    entity_type = fields.get("entity_type")
    row = {
        "id": vendor_id,
        "office_id": office["id"],
        "name": clip(fields.get("name"), field="name", required=True),
        "craft": clip(fields.get("craft") or existing.get("craft") or "", field="craft"),
        "npub": optional_npub(fields.get("vendor_npub") or existing.get("npub"), field="vendor npub"),
        "notes": clip(fields.get("notes") if fields.get("notes") not in (None, "") else existing.get("notes") or "", field="notes", limit=2000),
        "custom_fields": extras if extras or not existing else list(existing.get("custom_fields") or []),
        "w9_status": clip(
            str(w9_status) if w9_status not in (None, "") else str(existing.get("w9_status") or ""),
            field="w9_status", limit=40,
        ),
        "entity_type": clip(
            str(entity_type) if entity_type not in (None, "") else str(existing.get("entity_type") or ""),
            field="entity_type", limit=40,
        ),
    }
    return {"success": True, "vendor": await store.upsert("vendors", steward, row)}


async def link_station(
    store: FolioStore, steward: str, property_id: str, station_id: str, station_name: str = "",
) -> dict[str, Any]:
    prop = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
    prop["fielddata_station_id"] = clip(station_id, field="station_id", limit=80)
    prop["fielddata_station_name"] = clip(station_name or station_id, field="station_name")
    return {"success": True, "property": await store.upsert("properties", steward, prop)}


async def property_weather(
    store: FolioStore,
    fielddata: Any,
    steward: str,
    property_id: str,
    *,
    goodearth: Any = None,
    caller: str = "",
) -> dict[str, Any]:
    prop = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
    station_id = str(prop.get("fielddata_station_id") or "")
    station_name = str(prop.get("fielddata_station_name") or "")
    plot_id = str(prop.get("goodearth_plot_id") or "")
    payer = caller or steward
    if not station_id and plot_id and goodearth is not None:
        station_id, resolved_name = await _resolve_plot_station(goodearth, payer, plot_id)
        if station_id:
            station_name = resolved_name or station_id
            prop["fielddata_station_id"] = clip(station_id, field="station_id", limit=80)
            prop["fielddata_station_name"] = clip(station_name, field="station_name")
            prop = await store.upsert("properties", steward, prop)
    if station_id:
        try:
            answer = await fielddata.call(steward, "current", {"station": station_id})
            readings = answer.get("readings") or []
            return {
                "success": True,
                "property_id": prop["id"],
                "station": {
                    "station_id": station_id,
                    "name": station_name or station_id,
                },
                "readings": readings,
                "observed_at": max((str(r.get("observed_at") or "") for r in readings), default=""),
                "source": "FieldData",
            }
        except FieldDataNotConnected:
            if not plot_id or goodearth is None:
                raise
        except FieldDataError:
            if not plot_id or goodearth is None:
                raise
    if plot_id and goodearth is not None:
        try:
            answer = await goodearth.call(payer, "plot_conditions", {"block": plot_id})
        except GoodEarthNotConnected as exc:
            raise FolioError(str(exc)) from exc
        except GoodEarthError as exc:
            raise FolioError(GOODEARTH_UNAVAILABLE) from exc
        readings = answer.get("readings") or []
        plot_station_id, plot_station_name = _plot_station_bits(answer)
        return {
            "success": True,
            "property_id": prop["id"],
            "station": {
                "station_id": plot_station_id or station_id,
                "name": plot_station_name or station_name or plot_station_id or station_id or plot_id,
            },
            "readings": readings,
            "observed_at": str(answer.get("observed_at") or max((str(r.get("observed_at") or "") for r in readings), default="")),
            "source": "GoodEarth",
            "plot_id": plot_id,
        }
    if plot_id:
        raise FolioError("This property has a GoodEarth plot and no FieldData station yet. Connect FieldData, or link a station with link_property_station.")
    raise FolioError("This property has no FieldData station. Link one with link_property_station.")


async def get_or_404(store: FolioStore, kind: str, steward: str, row_id: str) -> dict[str, Any]:
    row = await store.get_row(kind, steward, require_id(row_id))
    return {"success": True, "row": row}


async def _office_property(store: FolioStore, steward: str, office_id: str, property_id: str) -> str:
    """A property of this office, or blank."""
    if not property_id.strip():
        return ""
    prop = await store.get_row("properties", steward, require_id(property_id, field="homedata_property_id"))
    if prop.get("office_id") != office_id:
        raise NotFound("That property is not in this family office.")
    return prop["id"]


def service_identity(value: str | None, *, field: str) -> str:
    """A connected service named by NIP-05 alias (preferred) or npub. Blank unlinks it."""
    text = (value or "").strip()
    if not text:
        return ""
    if text.lower().startswith("npub1"):
        return require_npub(text, field=field)
    try:
        return optional_nip05(text.lower())
    except FolioError as exc:
        raise FolioError(f"{field} must be a NIP-05 alias like name@domain, or an npub") from exc


def _services_view(office_id: str, row: dict[str, Any] | None) -> dict[str, Any]:
    row = row or {}
    return {
        "office_id": office_id,
        "goodearth_service": row.get("goodearth_service") or "",
        "homedata_agent": row.get("homedata_agent") or "",
        "homedata_property_id": row.get("homedata_property_id") or "",
        "updated_at": row.get("updated_at") or "",
    }


async def get_office_services(store: FolioStore, steward: str, office_id: str) -> dict[str, Any]:
    office = await _office(store, steward, office_id)
    try:
        row = await store.get_row("office_services", steward, office["id"])
    except NotFound:
        row = None
    return {"success": True, "services": _services_view(office["id"], row)}


async def save_office_services(
    store: FolioStore,
    steward: str,
    office_id: str,
    *,
    goodearth_service: str | None = None,
    homedata_agent: str | None = None,
    homedata_property_id: str | None = None,
) -> dict[str, Any]:
    """Link the office to its GoodEarth service and HomeData agent. None leaves a link as it is.

    homedata_property_id picks the property the HomeData agent's home is; blank shows it on every property.
    """
    office = await _office(store, steward, office_id)
    try:
        existing = await store.get_row("office_services", steward, office["id"])
    except NotFound:
        existing = {}
    row = {
        "id": office["id"],
        "office_id": office["id"],
        "goodearth_service": existing.get("goodearth_service") or "",
        "homedata_agent": existing.get("homedata_agent") or "",
        "homedata_property_id": existing.get("homedata_property_id") or "",
    }
    if goodearth_service is not None:
        row["goodearth_service"] = service_identity(goodearth_service, field="goodearth_service")
    if homedata_agent is not None:
        row["homedata_agent"] = service_identity(homedata_agent, field="homedata_agent")
    if homedata_property_id is not None:
        row["homedata_property_id"] = await _office_property(store, steward, office["id"], homedata_property_id)
    saved = await store.upsert("office_services", steward, row)
    return {"success": True, "services": _services_view(office["id"], saved)}


def _peer_down(message: str) -> dict[str, Any]:
    return {"ok": False, "error": message, "error_code": "unavailable"}


_FUNDED_CODES = {"insufficient_balance", "payment_required", "needs_funding"}


def _goodearth_site_fault(exc: Exception) -> tuple[str, str]:
    """Name a GoodEarth site fault without calling a credit or connect miss unavailable."""
    code = str(getattr(exc, "code", "") or "")
    if isinstance(exc, GoodEarthNotConnected) or code == "goodearth_connect":
        return str(exc) or "Connect GoodEarth.", "goodearth_connect"
    if code in _FUNDED_CODES or "insufficient balance" in str(exc).lower():
        return "Needs funding.", "insufficient_balance"
    return "GoodEarth is not available. Try later.", "goodearth_unavailable"


async def property_site(
    store: FolioStore, goodearth: Any, steward: str, property_id: str, caller: str,
) -> dict[str, Any]:
    """GoodEarth site data for a property: parcel, terrain, soil, climate.

    A linked ``goodearth_plot_id`` is enough to read the plot. Blank office-level
    ``goodearth_service`` means the public GoodEarth, not that the plot is missing.
    """
    prop = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
    ref = format_ref("property", prop["office_id"], prop["id"])
    plot = str(prop.get("goodearth_plot_id") or "")
    out: dict[str, Any] = {
        "success": True,
        "property_id": prop["id"],
        "ref": ref,
        "parcel": None,
        "terrain": None,
        "soil": None,
        "climate": None,
        "plot_id": plot,
        "linked": bool(plot),
        "errors": {},
    }
    parcel_id = str(prop.get("parcel_id") or prop.get("record_id") or "")
    if parcel_id or prop.get("address"):
        try:
            answer = await goodearth.call(caller, "parcel_outline", {
                "parcel_id": parcel_id,
                "address": prop.get("address") or "",
                "town": prop.get("town") or "",
                "state": prop.get("state") or "",
                "description": parcel_id or prop.get("address") or "",
                "page": 0,
                "page_size": 5,
            })
            rows = answer.get("rows") or []
            out["parcel"] = rows[0] if rows else {
                "parcel_id": prop.get("parcel_id") or "",
                "address": prop.get("address") or "",
                "acreage": prop.get("acreage"),
            }
        except (GoodEarthNotConnected, GoodEarthError) as exc:
            message, code = _goodearth_site_fault(exc)
            out["errors"]["parcel"] = message
            out["site_code"] = code
    else:
        out["parcel"] = {
            "parcel_id": prop.get("parcel_id") or "",
            "address": prop.get("address") or "",
            "acreage": prop.get("acreage"),
        }
    if not plot:
        out["site_note"] = "Save a GoodEarth plot to read terrain, soil, and climate for this ground."
        return out
    for key, tool in (("terrain", "terrain_view"), ("soil", "soil_profile"), ("climate", "almanac")):
        try:
            out[key] = await goodearth.call(caller, tool, {"block": plot})
        except (GoodEarthNotConnected, GoodEarthError) as exc:
            message, code = _goodearth_site_fault(exc)
            out["errors"][key] = message
            out["site_code"] = code
    return out


def _link_homes(row: dict[str, Any], *, home_id: str = "", label: str = "", homes: Any = None) -> list[dict[str, str]]:
    if homes is not None:
        return homes_of({"homedata_homes": homes, "homedata_home_id": ""})
    home_id = clip(home_id, field="home_id", limit=80)
    if home_id.startswith("npub1"):
        raise FolioError("Link a residence with the home's home.id, not an agent npub.")
    current = homes_of(row)
    if not home_id:
        return []
    label = clip(label or "", field="label", limit=80)
    for item in current:
        if item["home_id"] == home_id:
            if label:
                item["label"] = label
            return current
    current.append({"home_id": home_id, "label": label})
    return current


async def link_residence_home(
    store: FolioStore, steward: str, *, property_id: str = "", asset_id: str = "",
    home_id: str = "", label: str = "", homes: Any = None,
) -> dict[str, Any]:
    """Link a residence to one or more HomeData home.id values.

    A lone ``home_id`` is added. Blank ``home_id`` with no ``homes`` list clears
    every link. ``homes`` replaces the list. ``homedata_home_id`` stays the first.
    """
    if property_id:
        row = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
        apply_homes(row, _link_homes(row, home_id=home_id, label=label, homes=homes))
        saved = await store.upsert("properties", steward, row)
        return {
            "success": True, "property": saved, "home_id": saved.get("homedata_home_id") or "",
            "homes": homes_of(saved), "ref": format_ref("property", saved["office_id"], saved["id"]),
        }
    if asset_id:
        row = await store.get_row("assets", steward, require_id(asset_id, field="asset_id"))
        apply_homes(row, _link_homes(row, home_id=home_id, label=label, homes=homes))
        saved = await store.upsert("assets", steward, row)
        return {
            "success": True, "asset": saved, "home_id": saved.get("homedata_home_id") or "",
            "homes": homes_of(saved), "ref": format_ref("asset", saved["office_id"], saved["id"]),
        }
    raise FolioError("property_id or asset_id is required")


async def list_my_homes(homedata: Any, caller: str, *, limit: int = 20, offset: int = 0) -> dict[str, Any]:
    """One page of HomeData homes for the residence link picker. Never fetches every page."""
    size, skip = page_bounds(limit, offset)
    try:
        answer = await homedata.call(caller, "my_homes", {"limit": size, "offset": skip})
    except HomeDataNotConnected as exc:
        return {"success": False, "error": str(exc), "error_code": "homedata_connect"}
    except HomeDataError:
        return {"success": False, "error": HOMEDATA_UNAVAILABLE, "error_code": "homedata_unavailable"}
    homes = []
    for home in answer.get("homes") or answer.get("rows") or []:
        if not isinstance(home, dict):
            continue
        homes.append({
            "home_id": str(home.get("home_id") or ""),
            "home": str(home.get("home") or ""),
            "label": str(home.get("label") or ""),
            "role": str(home.get("role") or ""),
            "key": str(home.get("key") or home.get("home_id") or ""),
            "agent_npub": str(home.get("agent_npub") or ""),
            "publishing": str(home.get("publishing") or ""),
        })
    return {
        "success": True,
        "total": int(answer.get("total") or len(homes)),
        "limit": size,
        "offset": skip,
        "rows": homes,
        "homes": homes,
    }


def _homedata_fault(exc: Exception) -> tuple[str, str]:
    code = str(getattr(exc, "code", "") or "")
    if isinstance(exc, HomeDataNotConnected) or code == "homedata_connect":
        return str(exc) or "Connect HomeData.", "homedata_connect"
    if code in _FUNDED_CODES or "insufficient balance" in str(exc).lower():
        return "Needs funding.", "insufficient_balance"
    return HOMEDATA_UNAVAILABLE, "homedata_unavailable"


def _residence_from_snapshot(snapshot: dict[str, Any], home_id: str) -> dict[str, Any]:
    """Residence card shape from latest_snapshot, used when home_status is missing."""
    view = residence_view(snapshot)
    summary = dict(view.get("summary") or {})
    ranges: dict[str, dict[str, Any]] = {}
    for sensor in summary.get("sensors") or []:
        if not isinstance(sensor, dict) or "min" not in sensor:
            continue
        ranges[str(sensor.get("kind") or sensor.get("label") or "sensor")] = {
            "min": sensor["min"],
            "max": sensor["max"],
            "unit": sensor.get("unit") or "",
            "sensors": sensor.get("count") or 0,
        }
    attention = []
    for device in view.get("devices") or []:
        flags = []
        if device.get("reachable") is False:
            flags.append("unreachable")
        if device.get("low_battery"):
            flags.append("low battery")
        if flags:
            attention.append({"accessory": device.get("name") or "Device", "room": device.get("room") or "", "flags": flags})
    taken = str(view.get("taken_at") or "")
    publishing = "live" if taken else "silent"
    return {
        "home": str(view.get("home") or ""),
        "home_id": str(view.get("home_id") or home_id),
        "role": "owner",
        "access": "owner",
        "last_snapshot_at": taken,
        "publishing": publishing,
        "publishing_label": publishing_label(publishing),
        "summary": {
            "devices": int(summary.get("devices") or 0),
            "reachable": int(summary.get("reachable") or 0),
            "unreachable": int(summary.get("unreachable") or 0),
            "battery_low": int(summary.get("low_battery") or 0),
            "ranges": ranges,
            "attention": attention,
            "rooms": view.get("rooms") or [],
            "device_rows": view.get("devices") or [],
        },
    }


async def _residence_snapshot_fallback(homedata: Any, caller: str, home_id: str) -> dict[str, Any]:
    snapshot = await homedata.call(caller, "latest_snapshot", {"home_id": home_id, "within_hours": WITHIN_HOURS})
    return _residence_from_snapshot(snapshot, home_id)


async def residence_status(
    store: FolioStore, homedata: Any, steward: str, caller: str, *, property_id: str = "", asset_id: str = "",
) -> dict[str, Any]:
    """HomeData status for a residence linked by home.id.

    Prefers ``home_status``. When that tool is missing, falls back to
    ``latest_snapshot`` so a linked ``homedata_home_id`` still lights the card.
    Blank office-level ``homedata_agent`` does not hide a property home link.
    """
    homes: list[dict[str, str]] = []
    record_id = ""
    office_id = ""
    kind = ""
    if property_id:
        row = await store.get_row("properties", steward, require_id(property_id, field="property_id"))
        homes = homes_of(row)
        record_id = row["id"]
        office_id = row["office_id"]
        kind = "property"
    elif asset_id:
        row = await store.get_row("assets", steward, require_id(asset_id, field="asset_id"))
        homes = homes_of(row)
        record_id = row["id"]
        office_id = row["office_id"]
        kind = "asset"
        if not homes and row.get("property_id"):
            try:
                prop = await store.get_row("properties", steward, row["property_id"])
                homes = homes_of(prop)
            except NotFound:
                pass
    else:
        raise FolioError("property_id or asset_id is required")
    ref = format_ref(kind, office_id, record_id)
    if not homes:
        return {"success": True, "linked": False, "ref": ref, "record_id": record_id, "kind": kind, "homes": []}
    readings = []
    first_error: dict[str, Any] | None = None
    for item in homes:
        reading = await _residence_one(homedata, caller, item["home_id"])
        reading["label"] = item.get("label") or ""
        readings.append(reading)
        if first_error is None and reading.get("success") is False:
            first_error = reading
    primary = readings[0]
    out = {
        "success": first_error is None or primary.get("success") is not False,
        "linked": True, "ref": ref, "record_id": record_id, "kind": kind,
        "home_id": homes[0]["home_id"], "homes": readings,
        **{key: value for key, value in primary.items() if key not in {"success", "linked", "home_id"}},
    }
    if first_error and primary.get("success") is False:
        out["success"] = False
        out["error"] = first_error.get("error") or ""
        out["error_code"] = first_error.get("error_code") or ""
    return out


async def _residence_one(homedata: Any, caller: str, home_id: str) -> dict[str, Any]:
    """One linked home's status, with the same fallbacks as the old single-home card."""
    try:
        status = await cached_home_status(homedata, caller, home_id)
    except HomeDataNotConnected as exc:
        return {"success": False, "home_id": home_id, "error": str(exc), "error_code": "homedata_connect"}
    except HomeDataError as exc:
        if is_no_access(exc):
            return {"success": True, "home_id": home_id, "access": "none", "message": NO_ACCESS}
        if is_missing_tool(exc) or str(getattr(exc, "code", "") or "") == "homedata_unavailable":
            try:
                status = await _residence_snapshot_fallback(homedata, caller, home_id)
            except HomeDataNotConnected as fallback:
                return {"success": False, "home_id": home_id, "error": str(fallback), "error_code": "homedata_connect"}
            except HomeDataError as fallback:
                if is_no_access(fallback):
                    return {"success": True, "home_id": home_id, "access": "none", "message": NO_ACCESS}
                message, code = _homedata_fault(fallback)
                return {"success": False, "home_id": home_id, "error": message, "error_code": code}
        else:
            message, code = _homedata_fault(exc)
            return {"success": False, "home_id": home_id, "error": message, "error_code": code}
    summary = dict(status.get("summary") or {})
    if (status.get("role") or status.get("access")) == "owner" and not summary.get("rooms"):
        try:
            filled = await _residence_snapshot_fallback(homedata, caller, home_id)
            filled_summary = dict(filled.get("summary") or {})
            if filled_summary.get("rooms"):
                summary["rooms"] = filled_summary["rooms"]
                summary["device_rows"] = filled_summary.get("device_rows") or []
                status = {**status, "summary": summary}
        except HomeDataError:
            pass
    return {"success": True, "home_id": home_id, "access": status.get("role") or status.get("access") or "", **status}


async def member_purser(purser: Any, caller: str, member_npub: str) -> dict[str, Any]:
    """Read a team member's Purser sponsorship. FolioSteward never moves sats."""
    member_npub = require_npub(member_npub, field="member_npub")
    href = fund_href(member_npub)
    try:
        listed = await purser.call(caller, "list_organizations", {})
    except PurserNotConnected as exc:
        return {"success": False, "error": str(exc), "error_code": "purser_connect", "href": href, "member_npub": member_npub}
    except PurserError:
        return {"success": False, "error": PURSER_UNAVAILABLE, "error_code": "purser_unavailable", "href": href, "member_npub": member_npub}
    orgs = []
    for item in listed.get("organizations") or []:
        org_id = str(item.get("org_id") or item.get("id") or "")
        if not org_id:
            continue
        try:
            orgs.append(await purser.call(caller, "get_organization", {"org_id": org_id}))
        except PurserError:
            continue
    sponsorship = sponsorship_from_orgs(orgs, member_npub)
    return {
        "success": True,
        "member_npub": member_npub,
        "href": href,
        "moves_sats": False,
        **sponsorship,
    }


async def list_commissions(
    store: FolioStore, taskbooth: Any, steward: str, caller: str, *,
    office_id: str, kind: str, record_id: str, seat: Any = None, check: Any = None,
    limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    """TaskBooth commissions whose refs include this folio URI. Seats craftsmen on the time-boxed team."""
    if kind not in {"property", "asset"}:
        raise FolioError("commissions are listed for a property or an asset")
    table = "properties" if kind == "property" else "assets"
    row = await store.get_row(table, steward, require_id(record_id, field="id"))
    if row.get("office_id") != office_id:
        raise NotFound(f"No {table} row answers to {record_id}")
    ref = format_ref(kind, office_id, record_id)
    try:
        answer = await taskbooth.call(caller, "list_tasks", {"ref": ref, "limit": limit, "offset": offset})
    except TaskBoothNotConnected as exc:
        return {"success": False, "ref": ref, "error": str(exc), "error_code": "taskbooth_connect"}
    except TaskBoothError:
        return {"success": False, "ref": ref, "error": TASKBOOTH_UNAVAILABLE, "error_code": "taskbooth_unavailable"}
    tasks = answer.get("tasks") or answer.get("rows") or []
    seated = []
    checks = []
    for task in tasks:
        payload = task if isinstance(task, dict) else {}
        npub = craftsman_npub(payload)
        if not npub:
            continue
        hosted = task_team_ref(payload)
        if hosted and check is not None:
            verdict = await check(hosted, npub)
            checks.append({"team_ref": hosted, "member_npub": npub, **verdict})
            if verdict.get("success") is not True:
                continue
        if seat is None:
            continue
        member = await seat(office_id, steward, npub)
        seated.append(member)
    out = {
        "success": True,
        "ref": ref,
        "total": int(answer.get("total") or len(tasks)),
        "limit": limit,
        "offset": offset,
        "rows": tasks,
        "craftsmen": seated,
    }
    if checks:
        out["team_checks"] = checks
    return out


SUBJECT_KINDS = ("property", "asset")


async def _all_subject_rows(
    store: FolioStore, kind: str, steward: str, office_id: str, subject_ref: str = "",
) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset = 0
    filters = {"subject_ref": subject_ref} if subject_ref else None
    while True:
        page = await store.list_rows(
            kind, steward, office_id=office_id, limit=MAX_PAGE, offset=offset, filters=filters,
        )
        found.extend(page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return found


async def require_subject(store: FolioStore, steward: str, office_id: str, subject_ref: str) -> dict[str, str]:
    office_id = require_id(office_id, field="office_id")
    parsed = parse_ref(subject_ref)
    if parsed["kind"] not in SUBJECT_KINDS:
        raise FolioError("subject_ref must point to a property or an asset")
    if parsed["office_id"] != office_id:
        raise FolioError("subject_ref must belong to this office")
    try:
        row = await store.get_row(parsed["table"], steward, parsed["id"])
    except NotFound as exc:
        raise FolioError("subject_ref does not name a property or asset in this office") from exc
    if str(row.get("office_id") or "") != office_id:
        raise FolioError("subject_ref does not name a property or asset in this office")
    return parsed


async def _linked(store: FolioStore, steward: str, kind: str, row_id: str, office_id: str, *, field: str) -> dict[str, Any]:
    try:
        row = await store.get_row(kind, steward, row_id)
    except NotFound as exc:
        raise FolioError(f"{field} does not name a record in this office") from exc
    if str(row.get("office_id") or "") != office_id:
        raise FolioError(f"{field} does not name a record in this office")
    return row


def economics_summary(row: dict[str, Any], *, valuations_count: int = 0) -> dict[str, Any]:
    return {
        "estimated_value_usd": row.get("estimated_value_usd"),
        "valuation_source": row.get("valuation_source") or "",
        "valuation_as_of": row.get("valuation_as_of") or "",
        "monthly_income_usd": row.get("monthly_income_usd"),
        "monthly_carrying_cost_usd": row.get("monthly_carrying_cost_usd"),
        "net_monthly_cash_flow_usd": net_monthly_cash_flow(row),
        "valuations_count": valuations_count,
    }


def _stakeholder_summary(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row.get("id"),
        "name": row.get("name") or "",
        "role": row.get("role") or "",
        "ownership_pct": row.get("ownership_pct"),
        "status": row.get("status") or "",
        "person_id": row.get("person_id") or "",
    }


def _service_summary(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row.get("id"),
        "title": row.get("title") or "",
        "serviced_on": row.get("serviced_on") or "",
        "vendor_name": row.get("vendor_name") or "",
    }


def _booking_summary(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row.get("id"),
        "starts_on": row.get("starts_on") or "",
        "ends_on": row.get("ends_on") or "",
        "holder_name": row.get("holder_name") or "",
        "kind": row.get("kind") or "",
        "status": row.get("status") or "",
    }


def _today() -> str:
    return datetime.now(UTC).date().isoformat()


async def attach_subject_picture(
    store: FolioStore, steward: str, kind: str, row: dict[str, Any],
) -> dict[str, Any]:
    """Add economics, stakeholders, and upcoming bookings to a property or asset."""
    if kind not in {"properties", "assets"}:
        return row
    office_id = str(row.get("office_id") or "")
    record_kind = "property" if kind == "properties" else "asset"
    subject_ref = format_ref(record_kind, office_id, str(row.get("id") or ""))
    valuations = await _all_subject_rows(store, "valuations", steward, office_id, subject_ref)
    stakeholders = await _all_subject_rows(store, "stakeholders", steward, office_id, subject_ref)
    bookings = await _all_subject_rows(store, "bookings", steward, office_id, subject_ref)
    today = _today()
    upcoming = [
        _booking_summary(item)
        for item in bookings
        if str(item.get("status") or "") != "canceled" and when_key(str(item.get("ends_on") or "")) >= when_key(today)
    ]
    upcoming.sort(key=lambda item: (when_key(str(item.get("starts_on") or "")), str(item.get("id") or "")))
    out = dict(row)
    out["economics"] = economics_summary(row, valuations_count=len(valuations))
    out["stakeholders"] = [_stakeholder_summary(item) for item in stakeholders]
    out["upcoming_bookings"] = upcoming
    services = await _all_subject_rows(store, "service_records", steward, office_id, subject_ref)
    services.sort(key=lambda item: str(item.get("serviced_on") or ""), reverse=True)
    out["last_service"] = _service_summary(services[0]) if services else None
    read = next((item for item in services if item.get("usage_reading") is not None), None)
    out["latest_usage"] = {
        "reading": read["usage_reading"], "unit": read.get("usage_unit") or "",
        "read_on": read.get("serviced_on") or "", "service_id": read.get("id"),
    } if read else None
    out["policies"] = sorted((
        {key: item.get(key) for key in ("id", "policy_number", "coverage", "carrier", "effective_on", "expires_on")}
        for item in await _all_kind_rows(store, "policies", steward, office_id=office_id)
        if str(item.get("expires_on") or "") > today
        and any(line.get("subject_ref") == subject_ref for line in item.get("covers") or [])
    ), key=lambda item: str(item["expires_on"]))
    return out


async def list_valuations(
    store: FolioStore, steward: str, *, office_id: str = "all", subject_ref: str = "",
    limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    if subject_ref and office_id and office_id != "all":
        await require_subject(store, steward, office_id, subject_ref)
    filters = {"subject_ref": subject_ref} if subject_ref else None
    return await list_collection(
        store, "valuations", steward, office_id=office_id, limit=limit, offset=offset, filters=filters,
    )


async def record_valuation(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    subject_ref = clip(fields.get("subject_ref"), field="subject_ref", required=True, limit=200)
    await require_subject(store, steward, office["id"], subject_ref)
    value = fields.get("value_usd")
    if value in (None, ""):
        raise FolioError("value_usd is required")
    amounts = {
        key: None if fields.get(key) in (None, "") else _record_number(fields[key], field=key)
        for key in ("low_usd", "high_usd", "usage_reading")
    }
    if any(amount is not None and amount < 0 for amount in amounts.values()):
        raise FolioError("low_usd, high_usd, and usage_reading must be zero or more")
    if amounts["low_usd"] is not None and amounts["high_usd"] is not None and amounts["low_usd"] > amounts["high_usd"]:
        raise FolioError("low_usd must not be more than high_usd")
    unit = str(fields.get("usage_unit") or "").strip().lower()
    if (amounts["usage_reading"] is None) != (not unit):
        raise FolioError("Give usage_reading and usage_unit together")
    condition = str(fields.get("condition") or "").strip().lower().replace(" ", "_")
    row = {
        "id": optional_id(fields.get("valuation_id") or fields.get("id"), field="valuation_id") or new_id("val"),
        "office_id": office["id"],
        "subject_ref": parse_ref(subject_ref)["ref"],
        "value_usd": _record_number(value, field="value_usd"),
        "kind": one_of(str(fields.get("kind") or ""), VALUATION_KINDS, field="kind"),
        "source": clip(fields.get("source") or "", field="source"),
        "as_of": require_iso_date(fields.get("as_of"), field="as_of", required=False),
        "notes": clip(fields.get("notes") or "", field="notes", limit=2000),
        "condition": one_of(condition, ASSET_CONDITIONS, field="condition") if condition else "",
        "usage_unit": one_of(unit, USAGE_UNITS, field="usage_unit") if unit else "",
        **amounts,
    }
    return {"success": True, "valuation": await store.upsert("valuations", steward, row)}


async def list_stakeholders(
    store: FolioStore, steward: str, *, office_id: str = "all", subject_ref: str = "",
    limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    if subject_ref and office_id and office_id != "all":
        await require_subject(store, steward, office_id, subject_ref)
    filters = {"subject_ref": subject_ref} if subject_ref else None
    return await list_collection(
        store, "stakeholders", steward, office_id=office_id, limit=limit, offset=offset, filters=filters,
    )


def _ownership_pct(value: Any) -> float | None:
    if value in (None, ""):
        return None
    if isinstance(value, bool):
        raise FolioError("ownership_pct must be a number")
    try:
        number = float(str(value).replace(",", "").strip())
    except ValueError as exc:
        raise FolioError("ownership_pct must be a number") from exc
    if not math.isfinite(number) or number < 0 or number > 100:
        raise FolioError("ownership_pct must be between 0 and 100")
    return number


async def save_stakeholder(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office = await _office(store, steward, str(fields.get("office_id") or ""))
    subject_ref = clip(fields.get("subject_ref"), field="subject_ref", required=True, limit=200)
    await require_subject(store, steward, office["id"], subject_ref)
    row = {
        "id": optional_id(fields.get("stakeholder_id") or fields.get("id"), field="stakeholder_id") or new_id("stk"),
        "office_id": office["id"],
        "subject_ref": parse_ref(subject_ref)["ref"],
        "person_id": optional_id(fields.get("person_id"), field="person_id"),
        "name": clip(fields.get("name"), field="name", required=True),
        "npub": optional_npub(fields.get("stakeholder_npub") or fields.get("npub_holder"), field="stakeholder npub"),
        "role": one_of(str(fields.get("role") or ""), STAKEHOLDER_ROLES, field="role"),
        "ownership_pct": _ownership_pct(fields.get("ownership_pct")),
        "status": one_of(str(fields.get("status") or "active"), STAKEHOLDER_STATUSES, field="status"),
        "notes": clip(fields.get("notes") or "", field="notes", limit=2000),
    }
    return {"success": True, "stakeholder": await store.upsert("stakeholders", steward, row)}
