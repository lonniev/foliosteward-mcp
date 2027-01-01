"""Deterministic reports over records the folio already stores.

These reports prepare inputs. They do not decide tax or legal treatment.
Collections that the folio does not yet store are named as gaps.
"""

from __future__ import annotations

import csv
import io
import re
from typing import Any

from foliosteward_mcp.domain import _today, net_monthly_cash_flow
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.identifiers import identifiers_text
from foliosteward_mcp.obligations.catalog import ADVISOR_PRINCIPLE, calendar_for
from foliosteward_mcp.payments import all_payments, payments_for_vendor
from foliosteward_mcp.refs import format_ref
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
REPORT_ALIASES = {
    "expense_register": "expense_register",
    "expenses": "expense_register",
    "expense register": "expense_register",
    "report_expense_register": "expense_register",
    "tax_package": "tax_package",
    "tax package": "tax_package",
    "report_tax_package": "tax_package",
    "vendor_roster": "vendor_roster",
    "vendors": "vendor_roster",
    "vendor roster": "vendor_roster",
    "report_vendor_roster": "vendor_roster",
    "payroll_summary": "payroll_summary",
    "payroll": "payroll_summary",
    "report_payroll_summary": "payroll_summary",
    "asset_inventory": "asset_inventory",
    "assets": "asset_inventory",
    "asset inventory": "asset_inventory",
    "report_asset_inventory": "asset_inventory",
    "insurance_schedule": "insurance_schedule",
    "insurance": "insurance_schedule",
    "insurance schedule": "insurance_schedule",
    "report_insurance_schedule": "insurance_schedule",
    "deadline_calendar": "deadline_calendar",
    "deadlines": "deadline_calendar",
    "deadline calendar": "deadline_calendar",
    "report_deadline_calendar": "deadline_calendar",
}
PERIOD = re.compile(r"^\s*(\d{1,2})\s*[/-]\s*(\d{2}|\d{4})\s*$")
ISO_PERIOD = re.compile(r"^\s*(\d{4})-(\d{2})\s*$")
NEEDS_MONTH = {"expense_register"}
NEEDS_YEAR = {
    "expense_register",
    "tax_package",
    "vendor_roster",
    "payroll_summary",
    "deadline_calendar",
}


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


def _net_cash_flow(row: dict[str, Any]) -> float | None:
    return net_monthly_cash_flow(row)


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


def _missing(code: str, text: str, href: str, link: str) -> dict[str, str]:
    return {"code": code, "text": text, "href": href, "link": link}


def _section(
    section_id: str,
    title: str,
    columns: list[str],
    rows: list[dict[str, Any]],
    *,
    total: int | None = None,
) -> dict[str, Any]:
    return {
        "id": section_id,
        "title": title,
        "columns": columns,
        "rows": rows,
        "total": len(rows) if total is None else total,
    }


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
    missing: list[dict[str, str]] | None = None,
    sections: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    fmt = (fmt or "json").strip().lower()
    if fmt not in FORMATS:
        raise FolioError("format must be json, csv, or markdown")
    page, total, size, skip = _page(rows, limit, offset)
    package_sections = sections or [_section(report, title, columns, page, total=total)]
    out = {
        "success": True,
        "report": report,
        "title": title,
        "principle": ADVISOR_PRINCIPLE,
        "format": fmt,
        "total": total,
        "limit": size,
        "offset": skip,
        "columns": columns,
        "rows": page,
        "sections": package_sections,
        "gaps": gaps,
        "missing": missing or [],
        "questions": questions,
        "rendered": render(page, columns, fmt) if fmt != "json" else "",
    }
    if extra:
        out.update(extra)
    return out


def _expense_date(row: dict[str, Any]) -> str:
    """The day an expense counts on: when it was paid, or when it falls due if it is not paid yet."""
    paid = str(row.get("paid_date") or "") if row.get("status") == "paid" else ""
    return (paid or str(row.get("due_date") or ""))[:10]


async def expense_register(
    store: FolioStore, steward: str, *, office_id: str, year: int, month: int,
    property_id: str = "", fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    """Recorded expenses paid in the month, and the unpaid ones that fall due in it."""
    if month < 1 or month > 12:
        raise FolioError("month must be between 1 and 12")
    expenses = await _all_rows(store, "expenses", steward, office_id)
    subjects: dict[str, tuple[str, str]] = {}
    for kind, table in (("property", "properties"), ("asset", "assets"), ("zone", "zones")):
        for row in await _all_rows(store, table, steward, office_id):
            place = row["id"] if kind == "property" else str(row.get("property_id") or "")
            subjects[format_ref(kind, office_id, row["id"])] = (str(row.get("name") or ""), place)
    rows = []
    undated = False
    totals = {"paid": 0.0, "pending": 0.0, "planned": 0.0}
    for expense in expenses:
        name, place = subjects.get(str(expense.get("subject_ref") or ""), ("", ""))
        if property_id and place != property_id:
            continue
        day = _expense_date(expense)
        if not day:
            undated = undated or int(expense.get("fiscal_year") or 0) == year
            continue
        if day[:7] != f"{year:04d}-{month:02d}":
            continue
        amount = float(expense.get("amount_usd") or 0)
        status = str(expense.get("status") or "planned")
        totals[status] = round(totals.get(status, 0.0) + amount, 2)
        rows.append({
            "expense_id": expense["id"],
            "date": day,
            "description": expense.get("description") or "",
            "vendor": expense.get("vendor") or "",
            "category": expense.get("category") or "",
            "subject": name,
            "status": status,
            "amount_usd": amount,
            "receipt_ref": expense.get("receipt_ref") or "",
        })
    rows.sort(key=lambda row: (row["date"], row["expense_id"]))
    gaps = ["The folio does not record whether an expense is a repair or an improvement."]
    missing = []
    if not rows:
        missing.append(_missing("expense.none", "No expenses are dated in this month.", "/folio/budgets?lens=steward", "Budgets"))
    if undated:
        gaps.append("One or more expenses this year have no date, so no month shows them.")
        missing.append(_missing("expense.no_date", "One or more expenses this year have no date, so no month shows them.", "/folio/budgets?lens=steward", "Budgets"))
    questions = ["Which of these expenses should the CPA treat as repairs, and which as improvements?"] if rows else []
    columns = ["expense_id", "date", "description", "vendor", "category", "subject", "status", "amount_usd", "receipt_ref"]
    return _finish(
        report="expense_register", title="Monthly expense register", rows=rows,
        columns=columns, gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"year": year, "month": month, "office_id": office_id, "totals": totals},
        missing=missing,
    )


async def vendor_roster(
    store: FolioStore, steward: str, *, office_id: str, year: int, property_id: str = "",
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
    missing = []
    if not rows:
        missing.append(_missing("vendor.none", "No vendors on this folio.", "", ""))
    else:
        if any(not row["w9_status"] for row in rows):
            missing.append(_missing("vendor.no_w9", "One or more vendors have no W-9 status.", "", ""))
        if any(not row["entity_type"] for row in rows):
            missing.append(_missing("vendor.no_entity", "One or more vendors have no entity type.", "", ""))
        if any(row["payment_count"] == 0 for row in rows):
            missing.append(_missing("vendor.no_payments", "One or more vendors have no payments this year.", "", ""))
    columns = ["vendor_id", "name", "craft", "w9_status", "entity_type", "payments_sats", "payment_count", "year"]
    return _finish(
        report="vendor_roster", title="Vendor W-9 and payment roster", rows=rows,
        columns=columns, gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"year": year, "office_id": office_id, "property_id": property_id},
        missing=missing,
    )


async def payroll_summary(
    store: FolioStore, steward: str, *, office_id: str, year: int, property_id: str = "",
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
    missing = []
    if not rows:
        missing.append(_missing("payroll.none", "No staff on this folio.", "/folio/purser?lens=steward", "Purser"))
    else:
        if any(row["wages"] is None for row in rows):
            missing.append(_missing("payroll.no_wages", "One or more staff records have no wages.", "", ""))
        if any(not row["work_location"] for row in rows):
            missing.append(_missing("payroll.no_location", "One or more staff records have no work location.", "", ""))
    columns = ["staff_id", "name", "role", "status", "work_location", "wages", "employer_entity", "year"]
    return _finish(
        report="payroll_summary", title="Household payroll summary", rows=rows,
        columns=columns, gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"year": year, "office_id": office_id, "property_id": property_id},
        missing=missing,
    )


async def asset_inventory(
    store: FolioStore, steward: str, *, office_id: str, property_id: str = "",
    fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    properties = await _all_rows(store, "properties", steward, office_id)
    assets = await _all_rows(store, "assets", steward, office_id)
    owners: dict[str, list[str]] = {}
    for holder in await _all_rows(store, "stakeholders", steward, office_id):
        if holder.get("role") in {"owner", "co_owner"} and holder.get("status") == "active":
            owners.setdefault(str(holder.get("subject_ref") or ""), []).append(str(holder.get("name") or ""))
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
            "identifiers": "",
            "deed": " ".join(part for part in (prop.get("deed_book") or "", prop.get("deed_page") or "") if part),
            "assessed_total": prop.get("assessed_total"),
            "purchased_on": "",
            "purchase_price_usd": None,
            "estimated_value_usd": prop.get("estimated_value_usd"),
            "valuation_source": prop.get("valuation_source") or "",
            "valuation_as_of": prop.get("valuation_as_of") or "",
            "net_monthly_cash_flow_usd": _net_cash_flow(prop),
        })
    for asset in assets:
        if property_id and asset.get("property_id") != property_id:
            continue
        fields = _fields(asset)
        rows.append({
            "kind": "asset",
            "id": asset["id"],
            "name": asset.get("name") or "",
            "owner": "; ".join(owners.get(format_ref("asset", asset["office_id"], asset["id"]), []))
            or fields.get("owner") or fields.get("owner_name") or "",
            "state": "",
            "county": "",
            "parcel_id": "",
            "identifiers": identifiers_text(asset),
            "deed": "",
            "assessed_total": None,
            "category": asset.get("category") or "",
            "property_id": asset.get("property_id") or "",
            "purchased_on": asset.get("purchased_on") or "",
            "purchase_price_usd": asset.get("purchase_price_usd"),
            "estimated_value_usd": asset.get("estimated_value_usd"),
            "valuation_source": asset.get("valuation_source") or "",
            "valuation_as_of": asset.get("valuation_as_of") or "",
            "net_monthly_cash_flow_usd": _net_cash_flow(asset),
        })
    gaps = []
    if any(row["kind"] == "property" and not row["owner"] for row in rows):
        gaps.append("One or more properties have no owner of record.")
    questions = ["Does the owner of record match the trust, LLC, or individual counsel expects?"]
    missing = []
    if not rows:
        missing.append(_missing("assets.none", "No properties or assets on this folio.", "/folio/properties?lens=steward", "Assets"))
    elif any(row["kind"] == "property" and not row["owner"] for row in rows):
        missing.append(_missing("assets.no_owner", "One or more properties have no owner of record.", "/folio/properties?lens=steward", "Assets"))
    columns = [
        "kind", "id", "name", "owner", "state", "county", "parcel_id", "identifiers", "deed", "assessed_total",
        "purchased_on", "purchase_price_usd", "estimated_value_usd", "valuation_source", "valuation_as_of", "net_monthly_cash_flow_usd",
    ]
    return _finish(
        report="asset_inventory", title="Asset and title inventory by owner", rows=rows,
        columns=columns, gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"office_id": office_id, "property_id": property_id},
        missing=missing,
    )


async def insurance_schedule(
    store: FolioStore, steward: str, *, office_id: str, property_id: str = "",
    fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    """One row for each thing a policy in force covers, and one for each asset with no policy."""
    assets = await _all_rows(store, "assets", steward, office_id)
    properties = await _all_rows(store, "properties", steward, office_id)
    today = _today()
    in_force = [row for row in await _all_rows(store, "policies", steward, office_id) if str(row.get("expires_on") or "") > today]
    subjects = [(format_ref("property", office_id, row["id"]), row, row["id"]) for row in properties]
    subjects += [(format_ref("asset", office_id, row["id"]), row, str(row.get("property_id") or "")) for row in assets]
    rows = []
    for ref, subject, place in subjects:
        if property_id and place != property_id:
            continue
        base = {
            "asset_id": subject["id"], "name": subject.get("name") or "",
            "category": subject.get("category") or "", "property_id": place,
        }
        lines = [(policy, line) for policy in in_force for line in policy.get("covers") or [] if line.get("subject_ref") == ref]
        for policy, line in lines:
            rows.append({
                **base,
                "name": line.get("label") or base["name"],
                "carrier": policy.get("carrier") or "",
                "named_insured": policy.get("named_insured") or "",
                "policy": policy.get("policy_number") or "",
                "renewal": policy.get("expires_on") or "",
                "coverage": str(policy.get("coverage") or "").replace("_", " "),
                "limit_usd": line.get("limit_usd"),
            })
        if lines or "/property/" in ref:
            continue
        # Assets saved before policies had records of their own keep these on the asset.
        fields = _fields(subject)
        rows.append({
            **base,
            "carrier": fields.get("insurance_carrier") or fields.get("carrier") or "",
            "named_insured": fields.get("named_insured") or "",
            "policy": fields.get("policy") or fields.get("policy_number") or "",
            "renewal": fields.get("renewal") or fields.get("renewal_date") or "",
            "coverage": fields.get("coverage") or "",
            "limit_usd": None,
        })
    gaps = []
    if any(not row["carrier"] for row in rows):
        gaps.append("One or more assets have no insurance carrier on the folio.")
    questions = ["Does the named insured match the owner of record?"]
    missing = []
    if not rows:
        missing.append(_missing("insurance.none", "No assets on this folio.", "/folio/properties?lens=steward", "Assets"))
    elif any(not row["carrier"] for row in rows):
        missing.append(_missing("insurance.no_carrier", "One or more assets have no insurance carrier.", "/vault", "Vault"))
    columns = ["asset_id", "name", "category", "property_id", "carrier", "named_insured", "policy", "renewal", "coverage", "limit_usd"]
    return _finish(
        report="insurance_schedule", title="Insurance schedule", rows=rows,
        columns=columns, gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"office_id": office_id, "property_id": property_id},
        missing=missing,
    )


async def tax_package(
    store: FolioStore, steward: str, *, office_id: str, year: int, property_id: str = "",
    fmt: str = "json", limit: int = 20, offset: int = 0,
) -> dict[str, Any]:
    properties = await _all_rows(store, "properties", steward, office_id)
    if property_id:
        properties = [row for row in properties if row["id"] == property_id]
    vendor_rows: list[dict[str, Any]] = []
    vendor_gaps: list[str] = []
    vendor_missing: list[dict[str, str]] = []
    offset_v = 0
    vendor_total = 0
    while True:
        page = await vendor_roster(store, steward, office_id=office_id, year=year, limit=MAX_PAGE, offset=offset_v)
        vendor_rows.extend(page["rows"])
        vendor_gaps = list(page["gaps"])
        vendor_missing = list(page.get("missing") or [])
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
    property_columns = ["section", "id", "name", "owner", "parcel_id", "state", "county", "assessed_total", "assessed_year"]
    vendor_columns = ["vendor_id", "name", "w9_status", "entity_type", "payments_sats", "payment_count", "year"]
    payroll_columns = ["staff_id", "name", "role", "status", "work_location", "wages", "employer_entity", "year"]
    page, total, _size, skip = _page(rows, limit, offset)
    vendor_page = vendor_rows[skip: skip + len(page)] if page else vendor_rows[:limit]
    payroll_page = list(payroll["rows"])
    missing = []
    if not rows:
        missing.append(_missing("tax.no_properties", "No properties on this folio.", "/folio/properties?lens=steward", "Assets"))
    missing.extend(vendor_missing)
    missing.extend(payroll.get("missing") or [])
    return _finish(
        report="tax_package", title="Year-end tax-package inputs", rows=rows,
        columns=property_columns, gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={
            "year": year,
            "office_id": office_id,
            "property_id": property_id,
            "vendor_count": vendor_total,
            "staff_count": payroll["total"],
            "form_1099_inputs": form_1099_inputs,
        },
        missing=missing,
        sections=[
            _section("property_tax", "Property tax", property_columns, page, total=total),
            _section("form_1099", "Vendor payments", vendor_columns, vendor_page, total=vendor_total),
            _section("payroll", "Household payroll", payroll_columns, payroll_page, total=int(payroll["total"])),
        ],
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
    missing = []
    if not properties:
        missing.append(_missing(
            "deadlines.no_property",
            "No property is saved. The calendar shows the federal baseline.",
            "/folio/properties?lens=steward", "Assets",
        ))
    if coverage:
        missing.append(_missing(
            "deadlines.no_obligations",
            "A jurisdiction on this calendar has no recorded obligations.",
            "/sources", "Sources",
        ))
    columns = ["due", "title", "jurisdiction", "property", "state", "county", "recipient", "status"]
    return _finish(
        report="deadline_calendar", title="Jurisdiction deadline calendar", rows=rows,
        columns=columns, gaps=gaps, questions=questions, fmt=fmt, limit=limit, offset=offset,
        extra={"year": year, "office_id": office_id, "coverage": coverage, "flag": flag},
        missing=missing,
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


def parse_period(period: str) -> tuple[int, int]:
    text = clip(period, field="period", limit=20)
    if not text:
        raise FolioError("period must be mm/yy")
    iso = ISO_PERIOD.match(text)
    if iso:
        year, month = int(iso.group(1)), int(iso.group(2))
    else:
        match = PERIOD.match(text)
        if not match:
            raise FolioError("period must be mm/yy")
        month = int(match.group(1))
        year = int(match.group(2))
        if year < 100:
            year += 2000
    if month < 1 or month > 12:
        raise FolioError("month must be between 1 and 12")
    return require_year(year), month


def resolve_year_month(
    *,
    year: int = 0,
    month: int = 0,
    period: str = "",
    need_month: bool = False,
    need_year: bool = True,
) -> tuple[int, int]:
    parsed_year = 0
    parsed_month = 0
    if (period or "").strip():
        parsed_year, parsed_month = parse_period(period)
    resolved_year = int(year or 0) or parsed_year
    resolved_month = int(month or 0) or parsed_month
    if need_year:
        if not resolved_year:
            raise FolioError("year or period is required")
        resolved_year = require_year(resolved_year)
    if need_month and (resolved_month < 1 or resolved_month > 12):
        raise FolioError("month or period is required")
    return resolved_year, resolved_month


def require_report(value: str) -> str:
    key = clip(value, field="report", limit=80).lower().replace("-", " ")
    key = " ".join(key.split())
    report = REPORT_ALIASES.get(key) or REPORT_ALIASES.get(key.replace(" ", "_"))
    if not report:
        raise FolioError("report must name a folio report")
    return report


def _property_haystack(row: dict[str, Any]) -> str:
    parts = [
        str(row.get("address") or ""),
        str(row.get("name") or ""),
        str(row.get("town") or ""),
        str(row.get("state") or ""),
        str(row.get("parcel_id") or ""),
    ]
    full = ", ".join(part for part in (row.get("address"), row.get("town"), row.get("state")) if part)
    return " ".join([*parts, full]).lower()


async def resolve_property_id(
    store: FolioStore,
    steward: str,
    office_id: str,
    *,
    property_id: str = "",
    address: str = "",
) -> str:
    wanted_id = clip(property_id, field="property_id", limit=80)
    wanted_address = clip(address, field="address", limit=200)
    if not wanted_id and not wanted_address:
        return ""
    properties = await _all_rows(store, "properties", steward, office_id)
    if wanted_id:
        for row in properties:
            if wanted_id in {row.get("id"), row.get("name")}:
                return str(row["id"])
        raise FolioError("No property answers to that id in this office.")
    needle = wanted_address.lower()
    matches = [
        row for row in properties
        if needle == str(row.get("address") or "").strip().lower()
        or needle in _property_haystack(row)
    ]
    if len(matches) == 1:
        return str(matches[0]["id"])
    if not matches:
        raise FolioError("No property answers to that address in this office.")
    raise FolioError("Several properties answer to that address.")


async def preview_package(
    store: FolioStore,
    steward: str,
    *,
    report: str,
    office_id: str,
    year: int = 0,
    month: int = 0,
    period: str = "",
    property_id: str = "",
    address: str = "",
    fmt: str = "json",
    limit: int = 20,
    offset: int = 0,
) -> dict[str, Any]:
    """Build the same package Prepare generates, including empty structure."""
    name = require_report(report)
    year, month = resolve_year_month(
        year=year, month=month, period=period,
        need_month=name in NEEDS_MONTH, need_year=name in NEEDS_YEAR,
    )
    property_id = await resolve_property_id(
        store, steward, office_id, property_id=property_id, address=address,
    )
    fmt = require_format(fmt)
    if name == "expense_register":
        return await expense_register(
            store, steward, office_id=office_id, year=year, month=month,
            property_id=property_id, fmt=fmt, limit=limit, offset=offset,
        )
    if name == "tax_package":
        return await tax_package(
            store, steward, office_id=office_id, year=year, property_id=property_id,
            fmt=fmt, limit=limit, offset=offset,
        )
    if name == "vendor_roster":
        return await vendor_roster(
            store, steward, office_id=office_id, year=year, property_id=property_id,
            fmt=fmt, limit=limit, offset=offset,
        )
    if name == "payroll_summary":
        return await payroll_summary(
            store, steward, office_id=office_id, year=year, property_id=property_id,
            fmt=fmt, limit=limit, offset=offset,
        )
    if name == "asset_inventory":
        return await asset_inventory(
            store, steward, office_id=office_id, property_id=property_id,
            fmt=fmt, limit=limit, offset=offset,
        )
    if name == "insurance_schedule":
        return await insurance_schedule(
            store, steward, office_id=office_id, property_id=property_id,
            fmt=fmt, limit=limit, offset=offset,
        )
    return await deadline_calendar(
        store, steward, office_id=office_id, year=year, property_id=property_id,
        fmt=fmt, limit=limit, offset=offset,
    )
