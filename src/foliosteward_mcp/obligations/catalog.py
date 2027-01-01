"""List, record, and calendar obligations. No per-state code paths."""

from __future__ import annotations

from typing import Any
from urllib.parse import urlparse

from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.obligations.rules import ROLLS, occurrences, parse_rule
from foliosteward_mcp.obligations.seed import seed_obligations
from foliosteward_mcp.store import FolioStore, new_id
from foliosteward_mcp.validate import clip, page_bounds, require_id

TYPES = (
    "payroll_withholding",
    "unemployment_insurance",
    "new_hire_report",
    "estimated_tax",
    "fiduciary_return",
    "trustee_report",
    "property_tax_assessment",
    "property_tax_exemption",
    "property_tax_payment",
    "entity_annual_report",
    "ownership_transfer_filing",
    "estate_gift_tax",
    "other",
)
LEVELS = ("federal", "state", "county", "locality")
REVIEWS = ("verified", "unverified", "needs_review", "none_found", "gap")
APPLIES = ("household_employer", "trust", "llc", "property_owner", "individual")
RESEARCH_SKILL = "skill://jurisdiction-obligations/SKILL.md"
ADVISOR_PRINCIPLE = (
    "FolioSteward prepares inputs and flags questions. "
    "The CPA and counsel decide tax and legal treatment."
)


def _seed_index() -> dict[str, dict[str, Any]]:
    return {row["id"]: row for row in seed_obligations()}


async def _recorded(store: FolioStore, steward: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await store.list_rows("obligations", steward, office_id="", limit=100, offset=offset)
        found.extend(page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return found


def _matches(row: dict[str, Any], jurisdiction: str, obligation_type: str) -> bool:
    if obligation_type and row.get("obligation_type") != obligation_type:
        return False
    if not jurisdiction or jurisdiction == "all":
        return True
    code = str(row.get("jurisdiction_code") or "")
    wanted = jurisdiction.strip()
    return code == wanted or code.startswith(wanted + "/") or wanted.startswith(code + "/")


async def list_obligations(
    store: FolioStore | None,
    steward: str,
    *,
    jurisdiction: str = "",
    obligation_type: str = "",
    states: list[str] | None = None,
    limit: int = 20,
    offset: int = 0,
) -> dict[str, Any]:
    """Obligations for one jurisdiction, or for federal plus ``states`` when given."""
    size, skip = page_bounds(limit, offset)
    rows = list(seed_obligations())
    if store is not None and steward:
        recorded = await _recorded(store, steward)
        seed_ids = {row["id"] for row in rows}
        rows.extend(row for row in recorded if row.get("id") not in seed_ids)
    places = [jurisdiction] if states is None else ["US", *states]
    rows = [row for row in rows if any(_matches(row, place, obligation_type) for place in places)]
    rows.sort(key=lambda row: (str(row.get("jurisdiction_code") or ""), str(row.get("id") or "")))
    page = rows[skip: skip + size]
    coverage = ""
    if jurisdiction and jurisdiction not in {"", "all", "US"} and not rows:
        coverage = f"no obligations recorded for {jurisdiction} yet"
    bare = [state for state in states or [] if not any(_matches(row, state, "") for row in rows)]
    if bare:
        coverage = f"no obligations recorded for {', '.join(bare)} yet"
    return {
        "success": True,
        "principle": ADVISOR_PRINCIPLE,
        "total": len(rows),
        "limit": size,
        "offset": skip,
        "rows": page,
        "coverage": coverage,
        "research_skill": RESEARCH_SKILL if coverage else "",
    }


async def get_obligation(store: FolioStore | None, steward: str, obligation_id: str) -> dict[str, Any]:
    wanted = require_id(obligation_id, field="obligation_id")
    seed = _seed_index().get(wanted)
    if seed:
        return {"success": True, "obligation": seed, "principle": ADVISOR_PRINCIPLE}
    if store is None or not steward:
        raise NotFound(f"No obligation answers to {wanted}")
    row = await store.get_row("obligations", steward, wanted)
    return {"success": True, "obligation": row, "principle": ADVISOR_PRINCIPLE}


def _url(value: str) -> str:
    text = clip(value, field="source_url", required=True, limit=300)
    parsed = urlparse(text)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise FolioError("source_url must be an http or https URL")
    return text


def _as_of(value: str) -> str:
    text = clip(value, field="as_of", required=True, limit=10)
    if len(text) != 10 or text[4] != "-" or text[7] != "-":
        raise FolioError("as_of must be YYYY-MM-DD")
    return text


def validate_obligation(fields: dict[str, Any], *, obligation_id: str = "") -> dict[str, Any]:
    obligation_type = clip(str(fields.get("obligation_type") or ""), field="obligation_type", required=True).lower()
    if obligation_type not in TYPES:
        raise FolioError("obligation_type is not in the obligation model")
    level = clip(str(fields.get("jurisdiction_level") or ""), field="jurisdiction_level", required=True).lower()
    if level not in LEVELS:
        raise FolioError("jurisdiction_level must be federal, state, county, or locality")
    review = clip(str(fields.get("review") or "unverified"), field="review").lower() or "unverified"
    if review not in REVIEWS:
        raise FolioError("review must be verified, unverified, needs_review, none_found, or gap")
    applies = clip(str(fields.get("applies_to") or ""), field="applies_to", required=True).lower()
    if applies not in APPLIES:
        raise FolioError("applies_to is not in the obligation model")
    roll = clip(str(fields.get("roll_rule") or "unknown"), field="roll_rule").lower() or "unknown"
    if roll not in ROLLS:
        raise FolioError("roll_rule must be next_business_day, none, or unknown")
    rule = clip(str(fields.get("rule") or ""), field="rule", required=True, limit=120)
    parse_rule(rule)
    verified = bool(fields.get("verified"))
    if verified and review != "verified":
        raise FolioError("verified may be true only when review is verified")
    if review == "verified" and not verified:
        raise FolioError("review verified requires verified true")
    return {
        "id": obligation_id or new_id("obl"),
        "title": clip(str(fields.get("title") or ""), field="title", required=True),
        "obligation_type": obligation_type,
        "jurisdiction_level": level,
        "jurisdiction_code": clip(str(fields.get("jurisdiction_code") or ""), field="jurisdiction_code", required=True, limit=80),
        "agency": clip(str(fields.get("agency") or ""), field="agency", required=True),
        "applies_to": applies,
        "cadence": clip(str(fields.get("cadence") or ""), field="cadence", required=True, limit=40),
        "rule": rule,
        "roll_rule": roll,
        "source_url": _url(str(fields.get("source_url") or "")),
        "source_title": clip(str(fields.get("source_title") or ""), field="source_title", limit=200),
        "verified": verified,
        "review": review,
        "as_of": _as_of(str(fields.get("as_of") or "")),
        "notes": clip(str(fields.get("notes") or ""), field="notes", limit=2000),
        "source_year": clip(str(fields.get("source_year") or ""), field="source_year", limit=10),
        "office_id": "",
        "seed": False,
    }


async def record_obligation(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    row = validate_obligation(fields)
    if row["id"] in _seed_index():
        raise FolioError("That id belongs to a curated seed obligation.")
    saved = await store.upsert("obligations", steward, row)
    return {"success": True, "obligation": saved, "principle": ADVISOR_PRINCIPLE}


async def update_obligation(store: FolioStore, steward: str, obligation_id: str, **fields: Any) -> dict[str, Any]:
    wanted = require_id(obligation_id, field="obligation_id")
    if wanted in _seed_index():
        raise FolioError("A curated seed obligation is updated by recording a replacement note, not by rewriting the seed.")
    existing = await store.get_row("obligations", steward, wanted)
    merged = {**existing, **{key: value for key, value in fields.items() if value not in (None, "")}}
    row = validate_obligation(merged, obligation_id=wanted)
    saved = await store.upsert("obligations", steward, row)
    return {"success": True, "obligation": saved, "principle": ADVISOR_PRINCIPLE}


def _codes_for(state: str, county: str, locality: str) -> list[str]:
    codes = ["US"]
    state = (state or "").strip().upper()
    if state and state != "US":
        codes.append(state)
        if county:
            codes.append(f"{state}/{county.strip()}")
        if locality:
            codes.append(f"{state}/{locality.strip()}")
    return codes


async def calendar_for(
    store: FolioStore | None,
    steward: str,
    *,
    state: str,
    county: str = "",
    locality: str = "",
    year: int,
    limit: int = 20,
    offset: int = 0,
) -> dict[str, Any]:
    size, skip = page_bounds(limit, offset)
    listed = await list_obligations(store, steward, jurisdiction="all", limit=100, offset=0)
    # list_obligations pages; gather the rest
    rows = list(listed["rows"])
    offset_all = len(rows)
    while offset_all < int(listed["total"]):
        more = await list_obligations(store, steward, jurisdiction="all", limit=100, offset=offset_all)
        rows.extend(more["rows"])
        offset_all += len(more["rows"])
        if not more["rows"]:
            break
    codes = _codes_for(state, county, locality)
    matched = [
        row for row in rows
        if row.get("cadence") != "retention"
        and (
            row.get("jurisdiction_code") in codes
            or any(str(row.get("jurisdiction_code") or "").startswith(code) for code in codes if code != "US")
        )
    ]
    missing = []
    for code in codes:
        if code == "US":
            continue
        if not any(str(row.get("jurisdiction_code") or "") == code or str(row.get("jurisdiction_code") or "").startswith(code) for row in matched):
            missing.append(f"no obligations recorded for {code} yet")
    calendar = []
    for row in matched:
        dates = occurrences(str(row.get("rule") or "none"), year, str(row.get("roll_rule") or "unknown"))
        if not dates:
            calendar.append({**row, "due": "", "statutory": "", "flags": []})
            continue
        for occurrence in dates:
            status = row.get("review") or "unverified"
            flags = list(occurrence.get("flags") or [])
            if flags and status == "verified":
                status = "needs_review"
            calendar.append({
                **row,
                "due": occurrence["due"],
                "statutory": occurrence["statutory"],
                "opens": occurrence.get("opens") or "",
                "flags": flags,
                "review": status,
            })
    calendar.sort(key=lambda row: (row.get("due") or "9999", str(row.get("id") or "")))
    page = calendar[skip: skip + size]
    return {
        "success": True,
        "principle": ADVISOR_PRINCIPLE,
        "year": year,
        "jurisdictions": codes,
        "coverage": missing,
        "research_skill": RESEARCH_SKILL if missing else "",
        "total": len(calendar),
        "limit": size,
        "offset": skip,
        "rows": page,
    }
