"""Deterministic folio reports and the generic obligation calendar."""

from __future__ import annotations

from datetime import date

import pytest

from foliosteward_mcp import budgets, domain, reporting
from foliosteward_mcp.obligations import catalog
from foliosteward_mcp.obligations.seed import seed_obligations
from foliosteward_mcp.payments import record_vendor_payment
from foliosteward_mcp.refs import format_ref


def _seed() -> dict[str, dict]:
    return {row["id"]: row for row in seed_obligations()}


async def _calendar(store, steward: str, state: str, year: int, county: str = "") -> list[dict]:
    _key, npub = steward
    found: list[dict] = []
    offset = 0
    while True:
        page = await catalog.calendar_for(
            store, npub, state=state, county=county, year=year, limit=100, offset=offset,
        )
        found.extend(page["rows"])
        offset += len(page["rows"])
        if offset >= int(page["total"]) or not page["rows"]:
            return found


def test_seed_rows_use_the_generic_obligation_fields():
    required = {
        "obligation_type", "jurisdiction_level", "jurisdiction_code", "agency",
        "applies_to", "cadence", "rule", "roll_rule", "source_url", "verified",
        "as_of", "review",
    }
    rows = seed_obligations()
    assert rows
    for row in rows:
        assert required <= set(row)
        assert row["as_of"] == "2026-12-29"
        if row["verified"]:
            assert row["review"] == "verified"
            assert row["source_url"].startswith("https://")


async def test_january_31_2027_moves_to_the_next_business_day(store, steward):
    rows = await _calendar(store, steward, "VT", 2027)
    w2 = next(row for row in rows if row["id"] == "fed-w2")
    assert w2["statutory"] == "2027-01-31"
    assert w2["due"] == "2027-02-01"
    assert date(2027, 1, 31).weekday() == 6


async def test_california_property_tax_dates_are_on_the_state_calendar(store, steward):
    rows = await _calendar(store, steward, "CA", 2026, county="Alameda")
    first = next(row for row in rows if row["id"] == "ca-prop-1")
    second = next(row for row in rows if row["id"] == "ca-prop-2")
    assert first["statutory"] == "2026-12-10"
    assert second["statutory"] == "2026-04-10"
    assert first["jurisdiction_code"] == "CA"


async def test_vermont_unemployment_dates_match_the_labor_department(store, steward):
    rows = await _calendar(store, steward, "VT", 2026)
    dues = sorted(row["statutory"] for row in rows if row["id"] == "vt-ui")
    assert dues == ["2026-01-31", "2026-04-30", "2026-07-31", "2026-10-31"]


def test_unverified_items_are_surfaced_and_not_marked_verified():
    rows = _seed()
    for item_id in ("fl-hire", "va-hire", "fl-rt7", "va-fid-est", "vt-ccc", "vt-wh-hh"):
        row = rows[item_id]
        assert row["verified"] is False
        assert row["review"] in {"unverified", "needs_review"}
        assert row["review"] != "verified"


def test_california_older_sources_carry_year_and_refresh_note():
    rows = _seed()
    fiduciary = rows["ca-541es"]
    payroll = rows["ca-ui"]
    assert fiduciary["source_year"] == "2025"
    assert fiduciary["review"] == "needs_review"
    assert "2026" in fiduciary["notes"]
    assert payroll["source_year"] == "2026"
    assert "2027" in payroll["notes"]


async def test_unverified_weekend_roll_is_flagged_on_the_statutory_date(store, steward):
    florida = await _calendar(store, steward, "FL", 2027)
    annual = next(row for row in florida if row["id"] == "fl-annual")
    assert annual["statutory"] == "2027-05-01"
    assert annual["due"] == "2027-05-01"
    assert "weekend_roll_unverified" in annual["flags"]
    assert annual["review"] == "needs_review"
    california = await _calendar(store, steward, "CA", 2027)
    second = next(row for row in california if row["id"] == "ca-prop-2")
    assert second["statutory"] == "2027-04-10"
    assert second["due"] == "2027-04-10"
    assert "weekend_roll_unverified" in second["flags"]
    assert second["roll_rule"] == "unknown"


def test_none_found_and_retention_gaps_stay_flagged():
    rows = _seed()
    for item_id in ("tx-pcor", "fl-pcor"):
        row = rows[item_id]
        assert row["review"] == "none_found"
        assert "was found" in row["notes"].lower()
        assert row["verified"] is False
    for item_id in ("tx-retention", "fl-retention", "va-retention", "vt-retention"):
        assert rows[item_id]["review"] == "gap"
    for item_id in ("tx-disability", "fl-disability", "va-disability"):
        assert rows[item_id]["review"] == "unverified"
    assert rows["fed-employment"]["cadence"] == "retention"
    assert "4 years" in rows["fed-employment"]["notes"]


async def test_missing_state_calendar_keeps_the_federal_baseline(store, steward):
    _key, npub = steward
    page = await catalog.calendar_for(store, npub, state="NY", year=2026, limit=100, offset=0)
    assert "no obligations recorded for NY yet" in page["coverage"]
    assert page["research_skill"].startswith("skill://jurisdiction-obligations/")
    assert page["rows"]
    assert all(row["jurisdiction_code"] == "US" for row in page["rows"])


def test_virginia_property_tax_is_a_named_gap():
    row = _seed()["va-prop"]
    assert row["review"] == "gap"
    assert "due dates" in row["title"].lower()


async def test_obligation_list_is_paginated(store, steward):
    _key, npub = steward
    page = await catalog.list_obligations(store, npub, jurisdiction="US", limit=5, offset=0)
    assert page["limit"] == 5
    assert page["total"] > 5
    assert len(page["rows"]) == 5
    later = await catalog.list_obligations(store, npub, jurisdiction="VT", limit=100, offset=0)
    assert later["total"] > 0
    assert all(row["jurisdiction_code"] == "VT" for row in later["rows"])


@pytest.fixture
async def folio(store, steward):
    _key, npub = steward
    office = await domain.save_office(store, npub, name="Hill House", short="Hill", principal="Pat")
    office_id = office["office"]["id"]
    prop = await domain.save_property(
        store, npub, office_id=office_id, name="Middlebury", state="VT", county="Addison",
        parcel_id="VT-1", owner_name="Hill Trust", deed_book="12", deed_page="4",
    )
    vendor = await domain.save_vendor(
        store, npub, office_id=office_id, name="Oak Arbor", craft="grounds",
        w9_status="on_file", entity_type="llc",
    )
    await record_vendor_payment(
        store, npub, office_id=office_id, vendor_id=vendor["vendor"]["id"],
        receipt={
            "sats": 2400,
            "payment_hash": "aa" * 16,
            "paid_at": "2026-06-01T12:00:00Z",
            "payer": npub,
            "payee": npub,
            "refs": [],
            "source": "manual",
        },
    )
    await domain.save_staff(
        store, npub, office_id=office_id, name="Lee", role="house", staff_npub=npub,
        custom_fields=[{"key": "wages", "value": "18000"}, {"key": "work_location", "value": "VT"}],
    )
    await domain.save_task(
        store, npub, office_id=office_id, title="Gutter repair", subject=prop["property"]["id"],
        due="2026-03-12", status="done",
    )
    await domain.save_asset(
        store, npub, office_id=office_id, tags="House", name="Manor",
        property_id=prop["property"]["id"],
        payload={"insurance_carrier": "Sample Mutual", "named_insured": "Hill Trust", "renewal": "2026-11-01"},
    )
    return npub, office_id, prop["property"]["id"]


async def test_vendor_roster_reads_stored_w9_and_payments(store, folio):
    npub, office_id, _property_id = folio
    report = await reporting.vendor_roster(store, npub, office_id=office_id, year=2026, fmt="csv")
    assert report["total"] == 1
    assert report["rows"][0]["w9_status"] == "on_file"
    assert report["rows"][0]["entity_type"] == "llc"
    assert report["rows"][0]["payments_sats"] == 2400
    assert "Oak Arbor" in report["rendered"]
    assert "CPA" in report["principle"]


async def test_payroll_summary_flags_missing_wages(store, steward):
    _key, npub = steward
    office = await domain.save_office(store, npub, name="Hill House")
    await domain.save_staff(store, npub, office_id=office["office"]["id"], name="Lee", staff_npub=npub)
    report = await reporting.payroll_summary(store, npub, office_id=office["office"]["id"], year=2026)
    assert report["rows"][0]["wages"] is None
    assert any("wages" in gap for gap in report["gaps"])


async def _spend(store, npub: str, office_id: str, description: str, amount: float, **fields) -> None:
    await budgets.save_expense(
        store, npub, office_id=office_id, description=description, amount_usd=amount,
        category="preventive_maintenance", fiscal_year=2026, **fields,
    )


async def test_expense_register_lists_recorded_expenses_and_not_tasks(store, folio):
    npub, office_id, property_id = folio
    manor = (await store.list_rows("assets", npub, office_id=office_id, limit=10, offset=0))["rows"][0]
    await _spend(store, npub, office_id, "Gutter bill", 420, status="paid", paid_date="2026-03-20", due_date="2026-02-28",
                 subject_ref=format_ref("property", office_id, property_id))
    await _spend(store, npub, office_id, "Chimney sweep", 180.5, status="pending", due_date="2026-03-02",
                 subject_ref=format_ref("asset", office_id, manor["id"]))
    await _spend(store, npub, office_id, "Office software", 30, status="paid", paid_date="2026-03-05")
    await _spend(store, npub, office_id, "New roof", 9000, status="planned")
    march = await reporting.expense_register(store, npub, office_id=office_id, year=2026, month=3, fmt="markdown")
    assert [row["description"] for row in march["rows"]] == ["Chimney sweep", "Office software", "Gutter bill"]
    assert march["rows"][0]["subject"] == "Manor"
    assert march["totals"] == {"paid": 450.0, "pending": 180.5, "planned": 0.0}
    assert "Gutter bill" in march["rendered"]
    assert "Gutter repair" not in march["rendered"]
    assert {item["code"] for item in march["missing"]} == {"expense.no_date"}
    here = await reporting.expense_register(store, npub, office_id=office_id, year=2026, month=3, property_id=property_id)
    assert [row["description"] for row in here["rows"]] == ["Chimney sweep", "Gutter bill"]
    february = await reporting.expense_register(store, npub, office_id=office_id, year=2026, month=2)
    assert february["total"] == 0


async def test_asset_inventory_and_insurance_use_stored_owner_and_carrier(store, folio):
    npub, office_id, property_id = folio
    inventory = await reporting.asset_inventory(store, npub, office_id=office_id, property_id=property_id)
    owners = {row["owner"] for row in inventory["rows"] if row["kind"] == "property"}
    assert owners == {"Hill Trust"}
    insurance = await reporting.insurance_schedule(store, npub, office_id=office_id)
    assert insurance["rows"][0]["carrier"] == "Sample Mutual"
    assert insurance["rows"][0]["named_insured"] == "Hill Trust"


async def test_tax_package_and_deadline_calendar_page_their_rows(store, folio):
    npub, office_id, property_id = folio
    package = await reporting.tax_package(store, npub, office_id=office_id, year=2026, limit=1, offset=0)
    assert package["total"] == 1
    assert package["rows"][0]["parcel_id"] == "VT-1"
    assert package["form_1099_inputs"][0]["w9_status"] == "on_file"
    assert package["form_1099_inputs"][0]["payments_sats"] == 2400
    calendar = await reporting.deadline_calendar(
        store, npub, office_id=office_id, year=2026, property_id=property_id, limit=2, offset=0,
    )
    assert calendar["limit"] == 2
    assert len(calendar["rows"]) == 2
    assert calendar["total"] > 2
    assert calendar["coverage"] == ["no obligations recorded for VT/Addison yet"]
    full = await reporting.deadline_calendar(
        store, npub, office_id=office_id, year=2026, property_id=property_id, limit=100, offset=0,
    )
    assert any(row["id"] == "vt-ui" for row in full["rows"])
    assert all(row.get("cadence") != "retention" for row in full["rows"])


async def test_deadline_calendar_flags_a_state_without_obligations(store, steward):
    _key, npub = steward
    office = await domain.save_office(store, npub, name="Harbor")
    office_id = office["office"]["id"]
    await domain.save_property(store, npub, office_id=office_id, name="Pier", state="NY")
    calendar = await reporting.deadline_calendar(store, npub, office_id=office_id, year=2026, limit=100)
    assert "no obligations recorded for NY yet" in calendar["flag"]
    assert "jurisdiction-obligations" in calendar["flag"]
    assert all(row["jurisdiction"] == "US" or row["review"] in {"gap", "unverified", "needs_review", "none_found"} for row in calendar["rows"])


async def test_empty_expense_register_still_returns_package_columns(store, steward):
    _key, npub = steward
    office = await domain.save_office(store, npub, name="Hill House")
    report = await reporting.expense_register(
        store, npub, office_id=office["office"]["id"], year=2026, month=4,
    )
    assert report["total"] == 0
    assert report["columns"] == [
        "expense_id", "date", "description", "vendor", "category", "subject", "status", "amount_usd", "receipt_ref",
    ]
    assert report["sections"][0]["columns"] == report["columns"]
    assert report["rows"] == []
    assert any(item["href"] == "/folio/budgets?lens=steward" for item in report["missing"])
    assert all("Sample" not in item["text"] for item in report["missing"])


async def test_preview_package_reuses_prepare_and_accepts_period_and_address(store, folio):
    npub, office_id, property_id = folio
    await domain.save_property(
        store, npub, office_id=office_id, property_id=property_id, name="Middlebury",
        address="14 Main Street", town="Middlebury", state="VT", county="Addison",
        parcel_id="VT-1", owner_name="Hill Trust", deed_book="12", deed_page="4",
    )
    await _spend(store, npub, office_id, "Gutter bill", 420, status="paid", paid_date="2026-03-20",
                 subject_ref=format_ref("property", office_id, property_id))
    prepared = await reporting.expense_register(
        store, npub, office_id=office_id, year=2026, month=3, property_id=property_id,
    )
    preview = await reporting.preview_package(
        store, npub, report="Expenses", office_id=office_id, period="03/26", address="14 Main Street",
    )
    assert preview["columns"] == prepared["columns"]
    assert preview["rows"] == prepared["rows"]
    assert preview["rows"][0]["description"] == "Gutter bill"
    tax = await reporting.preview_package(
        store, npub, report="Tax package", office_id=office_id, period="12/26", address="14 Main Street, Middlebury, VT",
    )
    assert [section["id"] for section in tax["sections"]] == ["property_tax", "form_1099", "payroll"]
    assert tax["sections"][1]["rows"][0]["w9_status"] == "on_file"


def test_period_parser_reads_mm_yy():
    assert reporting.parse_period("03/26") == (2026, 3)
    assert reporting.parse_period("12/2026") == (2026, 12)
    assert reporting.resolve_year_month(period="03/26", need_month=True) == (2026, 3)
