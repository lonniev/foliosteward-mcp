"""Property annual budgets, sub-budgets, and bills against those budgets."""

from __future__ import annotations

import math
from datetime import UTC, datetime
from typing import Any

from foliosteward_mcp.domain import _all_kind_rows, require_subject
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.refs import parse_ref
from foliosteward_mcp.store import FolioStore, new_id
from foliosteward_mcp.validate import (
    BUDGET_CATEGORIES,
    EXPENSE_STATUSES,
    clip,
    one_of,
    optional_id,
    page_cursor,
    require_id,
    require_iso_date,
    require_npub,
    require_slug,
)


def _today() -> str:
    return datetime.now(UTC).date().isoformat()


def _money(value: Any, *, field: str) -> float:
    if value in (None, ""):
        raise FolioError(f"{field} is required")
    if isinstance(value, bool):
        raise FolioError(f"{field} must be a number")
    try:
        number = float(str(value).replace(",", "").strip())
    except ValueError as exc:
        raise FolioError(f"{field} must be a number") from exc
    if not math.isfinite(number) or number < 0:
        raise FolioError(f"{field} must be zero or more")
    return round(number, 2)


def _year(value: Any, *, field: str = "fiscal_year") -> int:
    if value in (None, ""):
        raise FolioError(f"{field} is required")
    if isinstance(value, bool):
        raise FolioError(f"{field} must be a whole year")
    try:
        year = int(str(value).strip())
    except (TypeError, ValueError) as exc:
        raise FolioError(f"{field} must be a whole year") from exc
    if year < 2000 or year > 2100:
        raise FolioError(f"{field} must be between 2000 and 2100")
    return year


def _optional_subject(store_office: str, subject_ref: str) -> str:
    text = (subject_ref or "").strip()
    if not text:
        return ""
    parsed = parse_ref(text)
    if parsed["office_id"] != store_office:
        raise FolioError("subject_ref must belong to this office")
    return parsed["ref"]


async def _check_subject(store: FolioStore, steward: str, office_id: str, subject_ref: str) -> str:
    ref = _optional_subject(office_id, subject_ref)
    if not ref:
        return ""
    await require_subject(store, steward, office_id, ref)
    return ref


def _page(rows: list[dict[str, Any]], limit: int, offset: int, cursor: str) -> dict[str, Any]:
    size, skip = page_cursor(limit, offset, cursor)
    page = rows[skip : skip + size]
    nxt = skip + len(page)
    return {
        "success": True,
        "total": len(rows),
        "limit": size,
        "offset": skip,
        "cursor": str(nxt) if nxt < len(rows) else "",
        "rows": page,
    }


async def list_budgets(
    store: FolioStore,
    steward: str,
    *,
    office_id: str = "all",
    subject_ref: str = "",
    fiscal_year: int | str = 0,
    category: str = "",
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
) -> dict[str, Any]:
    steward = require_npub(steward)
    if office_id and office_id != "all":
        await store.get_row("offices", steward, require_id(office_id, field="office_id"))
        if subject_ref:
            await _check_subject(store, steward, office_id, subject_ref)
    year = _year(fiscal_year) if fiscal_year not in (None, "", 0, "0") else 0
    if category:
        category = require_slug(category, field="category", allowed=BUDGET_CATEGORIES)
    rows = await _all_kind_rows(store, "budgets", steward, office_id="" if office_id == "all" else office_id)
    kept = []
    wanted_ref = parse_ref(subject_ref)["ref"] if subject_ref else ""
    for row in rows:
        if wanted_ref and str(row.get("subject_ref") or "") != wanted_ref:
            continue
        if year and int(row.get("fiscal_year") or 0) != year:
            continue
        if category and str(row.get("category") or "") != category:
            continue
        kept.append(row)
    kept.sort(key=lambda item: (int(item.get("fiscal_year") or 0), str(item.get("category") or ""), str(item.get("id") or "")))
    return _page(kept, limit, offset, cursor)


async def save_budget(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office_id = require_id(str(fields.get("office_id") or ""), field="office_id")
    await store.get_row("offices", steward, office_id)
    budget_id = optional_id(fields.get("budget_id") or fields.get("id"), field="budget_id") or new_id("bdg")
    existing: dict[str, Any] = {}
    try:
        existing = await store.get_row("budgets", steward, budget_id)
    except NotFound:
        existing = {}
    subject_raw = fields.get("subject_ref") if fields.get("subject_ref") not in (None,) else existing.get("subject_ref") or ""
    subject_ref = await _check_subject(store, steward, office_id, str(subject_raw or ""))
    year_raw = fields.get("fiscal_year") if fields.get("fiscal_year") not in (None, "") else existing.get("fiscal_year")
    amount_raw = fields.get("budgeted_usd") if fields.get("budgeted_usd") not in (None, "") else existing.get("budgeted_usd")
    category_raw = fields.get("category") if fields.get("category") not in (None, "") else existing.get("category")
    row = {
        "id": budget_id,
        "office_id": office_id,
        "subject_ref": subject_ref,
        "fiscal_year": _year(year_raw),
        "category": require_slug(str(category_raw or ""), field="category", allowed=BUDGET_CATEGORIES),
        "name": clip(
            fields.get("name") if fields.get("name") not in (None,) else existing.get("name") or "",
            field="name",
        ),
        "budgeted_usd": _money(amount_raw, field="budgeted_usd"),
        "notes": clip(
            fields.get("notes") if fields.get("notes") not in (None,) else existing.get("notes") or "",
            field="notes",
            limit=2000,
        ),
    }
    return {"success": True, "budget": await store.upsert("budgets", steward, row)}


async def delete_budget(store: FolioStore, steward: str, budget_id: str) -> dict[str, Any]:
    budget_id = require_id(budget_id, field="budget_id")
    await store.get_row("budgets", steward, budget_id)
    deleted = await store.delete("budgets", steward, budget_id)
    return {"success": deleted, "budget_id": budget_id}


async def list_expenses(
    store: FolioStore,
    steward: str,
    *,
    office_id: str = "all",
    subject_ref: str = "",
    budget_id: str = "",
    fiscal_year: int | str = 0,
    category: str = "",
    status: str = "",
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
) -> dict[str, Any]:
    steward = require_npub(steward)
    if office_id and office_id != "all":
        await store.get_row("offices", steward, require_id(office_id, field="office_id"))
        if subject_ref:
            await _check_subject(store, steward, office_id, subject_ref)
    year = _year(fiscal_year) if fiscal_year not in (None, "", 0, "0") else 0
    if category:
        category = require_slug(category, field="category", allowed=BUDGET_CATEGORIES)
    if status:
        status = one_of(status, EXPENSE_STATUSES, field="status")
    if budget_id:
        budget_id = require_id(budget_id, field="budget_id")
    rows = await _all_kind_rows(store, "expenses", steward, office_id="" if office_id == "all" else office_id)
    kept = []
    wanted_ref = parse_ref(subject_ref)["ref"] if subject_ref else ""
    for row in rows:
        if wanted_ref and str(row.get("subject_ref") or "") != wanted_ref:
            continue
        if budget_id and str(row.get("budget_id") or "") != budget_id:
            continue
        if year and int(row.get("fiscal_year") or 0) != year:
            continue
        if category and str(row.get("category") or "") != category:
            continue
        if status and str(row.get("status") or "") != status:
            continue
        kept.append(row)
    kept.sort(key=lambda item: (str(item.get("due_date") or ""), str(item.get("id") or "")))
    return _page(kept, limit, offset, cursor)


async def save_expense(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office_id = require_id(str(fields.get("office_id") or ""), field="office_id")
    await store.get_row("offices", steward, office_id)
    expense_id = optional_id(fields.get("expense_id") or fields.get("id"), field="expense_id") or new_id("exp")
    existing: dict[str, Any] = {}
    try:
        existing = await store.get_row("expenses", steward, expense_id)
    except NotFound:
        existing = {}
    budget_id = optional_id(
        fields.get("budget_id") if fields.get("budget_id") not in (None,) else existing.get("budget_id"),
        field="budget_id",
    )
    budget: dict[str, Any] = {}
    if budget_id:
        budget = await store.get_row("budgets", steward, budget_id)
        if str(budget.get("office_id") or "") != office_id:
            raise FolioError("budget_id must belong to this office")
    subject_raw = fields.get("subject_ref") if fields.get("subject_ref") not in (None,) else existing.get("subject_ref") or budget.get("subject_ref") or ""
    subject_ref = await _check_subject(store, steward, office_id, str(subject_raw or ""))
    year_raw = fields.get("fiscal_year") if fields.get("fiscal_year") not in (None, "") else existing.get("fiscal_year") or budget.get("fiscal_year")
    category_raw = fields.get("category") if fields.get("category") not in (None, "") else existing.get("category") or budget.get("category")
    amount_raw = fields.get("amount_usd") if fields.get("amount_usd") not in (None, "") else existing.get("amount_usd")
    status = one_of(
        str(fields.get("status") or existing.get("status") or "planned"),
        EXPENSE_STATUSES,
        field="status",
    )
    paid_date = require_iso_date(
        fields.get("paid_date") if fields.get("paid_date") not in (None,) else existing.get("paid_date") or "",
        field="paid_date",
        required=False,
    )
    if status == "paid" and not paid_date:
        paid_date = _today()
    row = {
        "id": expense_id,
        "office_id": office_id,
        "budget_id": budget_id,
        "subject_ref": subject_ref,
        "category": require_slug(str(category_raw or ""), field="category", allowed=BUDGET_CATEGORIES),
        "fiscal_year": _year(year_raw),
        "vendor": clip(
            fields.get("vendor") if fields.get("vendor") not in (None,) else existing.get("vendor") or "",
            field="vendor",
        ),
        "description": clip(
            fields.get("description") if fields.get("description") not in (None, "") else existing.get("description") or "",
            field="description",
            required=True,
            limit=300,
        ),
        "amount_usd": _money(amount_raw, field="amount_usd"),
        "due_date": require_iso_date(
            fields.get("due_date") if fields.get("due_date") not in (None,) else existing.get("due_date") or "",
            field="due_date",
            required=False,
        ),
        "paid_date": paid_date,
        "status": status,
        "receipt_ref": clip(
            fields.get("receipt_ref") if fields.get("receipt_ref") not in (None,) else existing.get("receipt_ref") or "",
            field="receipt_ref",
            limit=500,
        ),
        "notes": clip(
            fields.get("notes") if fields.get("notes") not in (None,) else existing.get("notes") or "",
            field="notes",
            limit=2000,
        ),
    }
    return {"success": True, "expense": await store.upsert("expenses", steward, row)}


async def delete_expense(store: FolioStore, steward: str, expense_id: str) -> dict[str, Any]:
    expense_id = require_id(expense_id, field="expense_id")
    await store.get_row("expenses", steward, expense_id)
    deleted = await store.delete("expenses", steward, expense_id)
    return {"success": deleted, "expense_id": expense_id}


def _bucket() -> dict[str, float]:
    return {"budgeted": 0.0, "paid": 0.0, "pending": 0.0, "planned": 0.0}


def _finish_bucket(bucket: dict[str, float]) -> dict[str, Any]:
    budgeted = round(bucket["budgeted"], 2)
    paid = round(bucket["paid"], 2)
    pending = round(bucket["pending"], 2)
    planned = round(bucket["planned"], 2)
    remaining = round(budgeted - paid, 2)
    variance_usd = round(paid - budgeted, 2)
    variance_pct = round((variance_usd / budgeted) * 100, 1) if budgeted else None
    return {
        "budgeted": budgeted,
        "paid": paid,
        "pending": pending,
        "planned": planned,
        "remaining": remaining,
        "variance_usd": variance_usd,
        "variance_pct": variance_pct,
    }


async def budget_summary(
    store: FolioStore,
    steward: str,
    *,
    office_id: str,
    subject_ref: str = "",
    fiscal_year: int | str = 0,
) -> dict[str, Any]:
    steward = require_npub(steward)
    office_id = require_id(office_id, field="office_id")
    await store.get_row("offices", steward, office_id)
    wanted_ref = await _check_subject(store, steward, office_id, subject_ref) if subject_ref else ""
    year = _year(fiscal_year) if fiscal_year not in (None, "", 0, "0") else datetime.now(UTC).year
    budgets = await _all_kind_rows(store, "budgets", steward, office_id=office_id)
    expenses = await _all_kind_rows(store, "expenses", steward, office_id=office_id)
    by_id = {str(row.get("id") or ""): row for row in budgets}
    categories: dict[str, dict[str, float]] = {}

    def bucket_for(category: str) -> dict[str, float]:
        if category not in categories:
            categories[category] = _bucket()
        return categories[category]

    for row in budgets:
        if int(row.get("fiscal_year") or 0) != year:
            continue
        if wanted_ref and str(row.get("subject_ref") or "") != wanted_ref:
            continue
        bucket_for(str(row.get("category") or "uncategorized"))["budgeted"] += float(row.get("budgeted_usd") or 0)

    for row in expenses:
        if int(row.get("fiscal_year") or 0) != year:
            continue
        if wanted_ref and str(row.get("subject_ref") or "") != wanted_ref:
            continue
        category = str(row.get("category") or "")
        linked = by_id.get(str(row.get("budget_id") or ""))
        if linked:
            category = str(linked.get("category") or category)
        status = str(row.get("status") or "planned")
        amount = float(row.get("amount_usd") or 0)
        target = bucket_for(category or "uncategorized")
        if status == "paid":
            target["paid"] += amount
        elif status == "pending":
            target["pending"] += amount
        else:
            target["planned"] += amount

    rows = []
    totals = _bucket()
    for category in sorted(categories):
        finished = _finish_bucket(categories[category])
        rows.append({"category": category, **finished})
        for key in totals:
            totals[key] += categories[category][key]
    return {
        "success": True,
        "office_id": office_id,
        "subject_ref": wanted_ref,
        "fiscal_year": year,
        "rows": rows,
        "total": _finish_bucket(totals),
        "columns": ["category", "budgeted", "paid", "pending", "planned", "remaining", "variance_pct"],
    }
