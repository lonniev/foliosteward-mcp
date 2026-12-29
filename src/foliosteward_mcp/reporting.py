"""Deterministic reports over records the folio already stores.

These reports prepare inputs. They do not decide tax or legal treatment.
Collections that the folio does not yet store are named as gaps.
"""

from __future__ import annotations

import csv
import io
from datetime import date
from typing import Any

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.obligations.catalog import ADVISOR_PRINCIPLE, calendar_for
from foliosteward_mcp.payments import all_payments, payments_for_vendor
from foliosteward_mcp.store import FolioStore
from foliosteward_mcp.validate import MAX_PAGE, clip, page_bounds, require_id

FORMATS = ("json", "csv", "markdown")
REPORTS = (
    "expense_register",
    "tax_package",
    "vendor_roster",
    "payroll_summary",
    "asset_inventory",
    "insurance_schedule",
    "deadline_calendar",
)


def _fields(row: dict[str, Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    for entry in row.get("custom_fields") or []:
        if isinstance(entry, dict):
            key = str(entry.get("key") or "").strip().lower()
            if key:
                out[key] = str(entry.get("value") or "").strip()
    payload = row.get("payload")
    if isinstance(payload, dict):
        for key, value in payload.items():
            out.setdefault(str(key).strip().lower(), "" if value is None else str(value).strip())
    return out


def _money(value: str) -> float | None:
    text = (value or "").replace(",", "").replace("$", "").strip()
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


async def _all_rows(store: FolioStore, kind: str, steward: str, office_id: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await store.list_rows(kind, steward, office_id=office_id, limit=MAX_PAGE, offset=offset)
        found.extend(page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return found


def _page(rows: list[dict[str, Any]], limit: int, offset: int) -> tuple[list[dict[str, Any]], int, int, int]:
    size, skip = page_bounds(limit, offset)
    return rows[skip: skip + size], len(rows), size, skip


def render(rows: list[dict[str, Any]], columns: list[str], fmt: str) -> str:
    if fmt == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            writer.writerow({key: "" if row.get(key) is None else row.get(key) for key in columns})
        return buf.getvalue()
    if fmt == "markdown":
        header = "| " + " | ".join(columns) + " |"
        rule = "| " + " | ".join("---" for _ in columns) + " |"
        body = [
            "| " + " | ".join("" if row.get(key) is None else str(row.get(key)).replace("|", "/") for key in columns) + " |"
            for row in rows
        ]
        return "\n".join([header, rule, *body])
    return ""


def _finish(
    *,
    report: str,
    title: str,
    rows: list[dict[str, Any]],
    columns: list[str],
    gaps: list[str],
    questions: list[str],
    fmt: str,
    limit: int,
    offset: int,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    fmt = (fmt or "json").strip().lower()
    if fmt not in FORMATS:
        raise FolioError("format must be json, csv, or markdown")
    page, total, size, skip = _page(rows, limit, offset)
    out = {
        "success": True,
        "report": report,
        "title": title,
        "principle": ADVISOR_PRINCIPLE,
        "format": fmt,
        "total": total,
        "limit": size,
        "offset": skip,
        "rows": page,
        "gaps": gaps,
        "questions": questions,
        "rendered": render(page, columns, fmt) if fmt != "json" else "",
    }
    if extra:
        out.update(extra)
    return out


def _in_period(row: dict[str, Any], year: int, month: int) -> bool:
    for key in ("due", "updated_at", "created_at"):
        text = str(row.get(key) or "")
        if len(text) >= 7 and text[0:4].isdigit():
            try:
                stamp = date.fromisoformat(text[:10]) if len(text) >= 10 and text[4] == "-" else None
            except ValueError:
                stamp = None
            if stamp and stamp.year == year and stamp.month == month:
                return True
            if text[:7] == f"{year:04d}-{month:02d}":
                return True
    return False


async def expense_register(
    store: FolioStore, steward: str, *, office_id: str, year: int, month: int,
    property_id: str = "", fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    if month < 1 or month > 12:
        raise FolioError("month must be between 1 and 12")
    orders = await _all_rows(store, "work_orders", steward, office_id)
    properties = {row["id"]: row for row in await _all_rows(store, "properties", steward, office_id)}
    rows = []
    for order in orders:
        if not _in_period(order, year, month):
            continue
        asset = str(order.get("asset") or "")
        prop = properties.get(asset) or {}
        if property_id and property_id not in {prop.get("id"), prop.get("name"), asset}:
            continue
        amount = _money(str(order.get("amount") or ""))
        rows.append({
            "work_order_id": order["id"],
            "entity": order.get("office_id") or office_id,
            "property": prop.get("name") or asset,
            "task": order.get("task") or "",
            "status": order.get("status") or "",
            "due": order.get("due") or "",
            "amount": amount,
            "repair_or_improvement": "",
        })
    gaps = [
        "The folio does not store a coded expense ledger. This register lists work orders in the month.",
        "Amounts, payer entity, and repair versus improvement are blank unless a later record supplies them.",
    ]
    questions = ["Which work orders should the CPA treat as repairs, and which as improvements?"]
    return _finish(
        report="expense_register", title="Monthly expense register", rows=rows,
        columns=["work_order_id", "entity", "property", "task", "status", "due", "amount", "repair_or_improvement"],
        gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"year": year, "month": month, "office_id": office_id},
    )


async def vendor_roster(
    store: FolioStore, steward: str, *, office_id: str, year: int,
    fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    vendors = await _all_rows(store, "vendors", steward, office_id)
    recorded = await all_payments(store, steward, office_id)
    rows = []
    for vendor in vendors:
        year_payments = [
            item for item in payments_for_vendor(recorded, vendor["id"])
            if str(item.get("paid_at") or "").startswith(f"{year:04d}")
        ]
        sats = sum(int(item.get("sats") or 0) for item in year_payments)
        rows.append({
            "vendor_id": vendor["id"],
            "name": vendor.get("name") or "",
            "craft": vendor.get("craft") or "",
            "w9_status": vendor.get("w9_status") or "",
            "entity_type": vendor.get("entity_type") or "",
            "payments_sats": sats,
            "payment_count": len(year_payments),
            "year": year,
        })
    gaps = []
    if any(not row["w9_status"] for row in rows):
        gaps.append("One or more vendors have no W-9 status on the folio.")
    if any(not row["entity_type"] for row in rows):
        gaps.append("One or more vendors have no entity type on the folio.")
    if any(row["payment_count"] == 0 for row in rows):
        gaps.append("One or more vendors have no recorded payments for this year.")
    questions = ["Which vendors does the CPA treat as reportable for Form 1099-NEC?"]
    return _finish(
        report="vendor_roster", title="Vendor W-9 and payment roster", rows=rows,
        columns=["vendor_id", "name", "craft", "w9_status", "entity_type", "payments_sats", "payment_count", "year"],
        gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"year": year, "office_id": office_id},
    )


async def payroll_summary(
    store: FolioStore, steward: str, *, office_id: str, year: int,
    fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    staff = await _all_rows(store, "staff", steward, office_id)
    rows = []
    for person in staff:
        fields = _fields(person)
        rows.append({
            "staff_id": person["id"],
            "name": person.get("name") or "",
            "role": person.get("role") or "",
            "status": person.get("status") or "",
            "work_location": fields.get("work_location") or fields.get("state") or "",
            "wages": _money(fields.get("wages") or ""),
            "employer_entity": fields.get("employer_entity") or "",
            "year": year,
        })
    gaps = ["Household wage, withholding, and hours are not a first-class folio collection."]
    if any(row["wages"] is None for row in rows):
        gaps.append("One or more staff records have no wages field.")
    if any(not row["work_location"] for row in rows):
        gaps.append("One or more staff records have no work location.")
    questions = ["Which employees does the CPA report on Schedule H, and in which states?"]
    return _finish(
        report="payroll_summary", title="Household payroll summary", rows=rows,
        columns=["staff_id", "name", "role", "status", "work_location", "wages", "employer_entity", "year"],
        gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"year": year, "office_id": office_id},
    )


async def asset_inventory(
    store: FolioStore, steward: str, *, office_id: str, property_id: str = "",
    fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    properties = await _all_rows(store, "properties", steward, office_id)
    assets = await _all_rows(store, "assets", steward, office_id)
    rows = []
    for prop in properties:
        if property_id and prop["id"] != property_id:
            continue
        rows.append({
            "kind": "property",
            "id": prop["id"],
            "name": prop.get("name") or "",
            "owner": prop.get("owner_name") or "",
            "state": prop.get("state") or "",
            "county": prop.get("county") or "",
            "parcel_id": prop.get("parcel_id") or "",
            "deed": " ".join(part for part in (prop.get("deed_book") or "", prop.get("deed_page") or "") if part),
            "assessed_total": prop.get("assessed_total"),
        })
    for asset in assets:
        if property_id and asset.get("property_id") != property_id:
            continue
        fields = _fields(asset)
        rows.append({
            "kind": "asset",
            "id": asset["id"],
            "name": asset.get("name") or "",
            "owner": fields.get("owner") or fields.get("owner_name") or "",
            "state": "",
            "county": "",
            "parcel_id": "",
            "deed": "",
            "assessed_total": None,
            "category": asset.get("category") or "",
            "property_id": asset.get("property_id") or "",
        })
    gaps = []
    if any(row["kind"] == "property" and not row["owner"] for row in rows):
        gaps.append("One or more properties have no owner of record.")
    questions = ["Does the owner of record match the trust, LLC, or individual counsel expects?"]
    return _finish(
        report="asset_inventory", title="Asset and title inventory by owner", rows=rows,
        columns=["kind", "id", "name", "owner", "state", "county", "parcel_id", "deed", "assessed_total"],
        gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"office_id": office_id, "property_id": property_id},
    )


async def insurance_schedule(
    store: FolioStore, steward: str, *, office_id: str, property_id: str = "",
    fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    assets = await _all_rows(store, "assets", steward, office_id)
    rows = []
    for asset in assets:
        if property_id and asset.get("property_id") != property_id:
            continue
        fields = _fields(asset)
        rows.append({
            "asset_id": asset["id"],
            "name": asset.get("name") or "",
            "category": asset.get("category") or "",
            "property_id": asset.get("property_id") or "",
            "carrier": fields.get("insurance_carrier") or fields.get("carrier") or "",
            "named_insured": fields.get("named_insured") or "",
            "policy": fields.get("policy") or fields.get("policy_number") or "",
            "renewal": fields.get("renewal") or fields.get("renewal_date") or "",
            "coverage": fields.get("coverage") or "",
        })
    gaps = []
    if any(not row["carrier"] for row in rows):
        gaps.append("One or more assets have no insurance carrier on the folio.")
    questions = ["Does the named insured match the owner of record?"]
    return _finish(
        report="insurance_schedule", title="Insurance schedule", rows=rows,
        columns=["asset_id", "name", "category", "property_id", "carrier", "named_insured", "policy", "renewal", "coverage"],
        gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"office_id": office_id},
    )


async def tax_package(
    store: FolioStore, steward: str, *, office_id: str, year: int,
    fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    properties = await _all_rows(store, "properties", steward, office_id)
    vendor_rows: list[dict[str, Any]] = []
    vendor_gaps: list[str] = []
    offset_v = 0
    vendor_total = 0
    while True:
        page = await vendor_roster(store, steward, office_id=office_id, year=year, limit=MAX_PAGE, offset=offset_v)
        vendor_rows.extend(page["rows"])
        vendor_gaps = list(page["gaps"])
        vendor_total = int(page["total"])
        offset_v += len(page["rows"])
        if offset_v >= vendor_total or not page["rows"]:
            break
    payroll = await payroll_summary(store, steward, office_id=office_id, year=year, limit=MAX_PAGE, offset=0)
    rows = []
    for prop in properties:
        rows.append({
            "section": "property_tax",
            "id": prop["id"],
            "name": prop.get("name") or "",
            "owner": prop.get("owner_name") or "",
            "parcel_id": prop.get("parcel_id") or "",
            "state": prop.get("state") or "",
            "county": prop.get("county") or "",
            "assessed_total": prop.get("assessed_total"),
            "assessed_year": prop.get("assessed_year"),
        })
    gaps = [
        "Charitable gifts, mileage logs, mortgage interest, and improvement invoices are not stored as folio collections.",
        *vendor_gaps,
        *payroll["gaps"],
    ]
    questions = [
        "Which property-tax payments and improvement costs should enter the year-end package?",
        "Which vendor payments and household wages does the CPA need for information returns?",
    ]
    form_1099_inputs = [
        {
            "vendor_id": row["vendor_id"],
            "name": row["name"],
            "w9_status": row["w9_status"],
            "entity_type": row["entity_type"],
            "payments_sats": row["payments_sats"],
            "payment_count": row["payment_count"],
            "year": year,
        }
        for row in vendor_rows
    ]
    return _finish(
        report="tax_package", title="Year-end CPA tax-package inputs", rows=rows,
        columns=["section", "id", "name", "owner", "parcel_id", "state", "county", "assessed_total", "assessed_year"],
        gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={
            "year": year,
            "office_id": office_id,
            "vendor_count": vendor_total,
            "staff_count": payroll["total"],
            "form_1099_inputs": form_1099_inputs,
        },
    )


async def deadline_calendar(
    store: FolioStore, steward: str, *, office_id: str, year: int, property_id: str = "",
    fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    properties = await _all_rows(store, "properties", steward, office_id)
    if property_id:
        property_id = require_id(property_id, field="property_id")
        properties = [row for row in properties if row["id"] == property_id]
        if not properties:
            raise FolioError("No property answers to that id in this office.")
    if not properties:
        rows = [
            {**row, "property_id": "", "property": "", "jurisdiction": row.get("jurisdiction_code"), "status": row.get("review")}
            for row in await _calendar_rows(store, steward, "", "", year)
        ]
        flag = "No property is saved. The calendar shows the federal baseline only."
        coverage: list[str] = []
    else:
        rows = []
        coverage = []
        for prop in properties:
            state = str(prop.get("state") or "")
            county = str(prop.get("county") or "")
            page = await calendar_for(store, steward, state=state, county=county, year=year, limit=1, offset=0)
            coverage.extend(page.get("coverage") or [])
            for row in await _calendar_rows(store, steward, state, county, year):
                rows.append({
                    **row,
                    "property_id": prop["id"],
                    "property": prop.get("name") or "",
                    "state": state,
                    "county": county,
                    "jurisdiction": row.get("jurisdiction_code") or "",
                    "status": row.get("review") or "",
                    "recipient": row.get("agency") or "",
                })
        flag = " ".join(dict.fromkeys(coverage))
        if flag:
            flag = f"{flag}. See skill://jurisdiction-obligations/SKILL.md."
    gaps = [flag] if flag else []
    questions = ["Which of these dates apply to this household, given the CPA's filing choices?"]
    return _finish(
        report="deadline_calendar", title="Jurisdiction deadline calendar", rows=rows,
        columns=["due", "title", "jurisdiction", "property", "state", "county", "recipient", "status"],
        gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"year": year, "office_id": office_id, "coverage": coverage, "flag": flag},
    )


async def _calendar_rows(store: FolioStore, steward: str, state: str, county: str, year: int) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    offset = 0
    while True:
        page = await calendar_for(store, steward, state=state, county=county, year=year, limit=MAX_PAGE, offset=offset)
        found.extend(page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return found


def require_year(value: int) -> int:
    try:
        year = int(value)
    except (TypeError, ValueError) as exc:
        raise FolioError("year must be an integer") from exc
    if year < 2000 or year > 2100:
        raise FolioError("year must be between 2000 and 2100")
    return year


def require_format(value: str) -> str:
    text = clip(value or "json", field="format", limit=20).lower() or "json"
    if text not in FORMATS:
        raise FolioError("format must be json, csv, or markdown")
    return text
