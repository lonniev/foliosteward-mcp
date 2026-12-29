"""Generic obligation grammar, seed, and recording."""

from __future__ import annotations

import pytest

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.obligations import catalog
from foliosteward_mcp.obligations.rules import occurrences, parse_rule
from foliosteward_mcp.obligations.seed import seed_obligations


def test_rule_grammar_accepts_the_published_forms():
    assert parse_rule("fixed 04-15 annually")["kind"] == "fixed"
    assert parse_rule("last day of month after quarter end")["kind"] == "quarter_end"
    assert parse_rule("nth day 15 of month after year end")["day"] == 15
    assert parse_rule("window 01-01 to 05-01")["kind"] == "window"
    assert parse_rule("event")["kind"] == "event"
    with pytest.raises(FolioError):
        parse_rule("sometime in April")


def test_quarter_rule_matches_the_january_and_april_dates():
    dates = [row["statutory"] for row in occurrences("last day of month after quarter end", 2026, "next_business_day")]
    assert dates == ["2026-01-31", "2026-04-30", "2026-07-31", "2026-10-31"]


def test_unknown_roll_flags_a_weekend_and_does_not_move_it():
    rows = occurrences("fixed 04-10 annually", 2027, "unknown")
    assert rows[0]["statutory"] == "2027-04-10"
    assert rows[0]["due"] == "2027-04-10"
    assert rows[0]["flags"] == ["weekend_roll_unverified"]


def test_seed_keeps_unverified_state_items_unverified():
    rows = {row["id"]: row for row in seed_obligations()}
    for item_id in ("fl-hire", "va-hire", "fl-rt7", "va-fid-est", "vt-ccc", "vt-wh-hh"):
        assert rows[item_id]["verified"] is False
        assert rows[item_id]["review"] in {"unverified", "needs_review"}
        assert rows[item_id]["as_of"] == "2026-12-29"
    assert rows["tx-pcor"]["review"] == "none_found"
    assert rows["fed-w2"]["verified"] is True
    assert rows["fed-w2"]["source_url"].startswith("https://")


async def test_missing_state_reports_honest_coverage(store, steward):
    _key, npub = steward
    listed = await catalog.list_obligations(store, npub, jurisdiction="NY", limit=20, offset=0)
    assert listed["total"] == 0
    assert listed["coverage"] == "no obligations recorded for NY yet"
    assert listed["research_skill"].startswith("skill://jurisdiction-obligations/")


async def test_record_obligation_validates_rule_url_and_as_of(store, steward):
    _key, npub = steward
    with pytest.raises(FolioError):
        await catalog.record_obligation(
            store, npub, title="Local bill", obligation_type="property_tax_payment",
            jurisdiction_level="locality", jurisdiction_code="NY/Example", agency="Town",
            applies_to="property_owner", cadence="annual", rule="sometime",
            source_url="https://example.gov/tax", as_of="2026-12-29",
        )
    saved = await catalog.record_obligation(
        store, npub, title="Local bill", obligation_type="property_tax_payment",
        jurisdiction_level="locality", jurisdiction_code="NY/Example", agency="Town",
        applies_to="property_owner", cadence="annual", rule="fixed 01-31 annually",
        source_url="https://example.gov/tax", as_of="2026-12-29", review="unverified",
    )
    assert saved["obligation"]["verified"] is False
    listed = await catalog.list_obligations(store, npub, jurisdiction="NY/Example", limit=20, offset=0)
    assert listed["total"] == 1
    assert listed["coverage"] == ""
