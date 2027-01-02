"""List tools return light descriptors; get tools return the full record."""

from __future__ import annotations

import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

os.environ.setdefault("TOLLBOOTH_NOSTR_OPERATOR_NSEC", PrivateKey().nsec)

from foliosteward_mcp import access, domain, server, vault
from foliosteward_mcp.errors import FolioError
from tests.memory_groups import MemoryGroupStore


@pytest.fixture
def groups(monkeypatch):
    memory = MemoryGroupStore()

    async def _group_store():
        return memory

    async def _proven(_npub: str):
        return None

    monkeypatch.setattr(server.runtime, "group_store", _group_store)
    monkeypatch.setattr(server.runtime, "require_caller_proof", _proven)

    class _Revocations:
        async def is_revoked(self, *_args, **_kwargs):
            return False

    async def _revocations():
        return _Revocations()

    monkeypatch.setattr(server.runtime, "proof_grant_revocations", _revocations)
    monkeypatch.setattr(server.runtime, "courier", AsyncMock(return_value=SimpleNamespace(_exchange=object())))

    async def _sent(*_args, **_kwargs):
        return {"success": True, "nonce": "quiet-fern-22"}

    async def _collected(*_args, **_kwargs):
        return ApprovalReply(payload={"confirm": "ok"}, patron_sig="ab" * 64, patron_event_id="seal-1", popped=1)

    monkeypatch.setattr("tollbooth.tools.teams.send_approval_request", _sent)
    monkeypatch.setattr("tollbooth.tools.teams.collect_signed_approval", _collected)
    yield memory


async def _body(tool_name: str, **arguments):
    tool = await server.mcp.get_tool(f"foliosteward_{tool_name}")
    return await tool.fn.__wrapped__(**arguments)


async def test_list_properties_returns_light_descriptors_and_get_returns_the_record(store, steward, groups):
    _, npub = steward
    office = (await access.save_office(server.runtime, store, npub, name="VanZandt Family Estate"))["office"]["id"]
    saved = (await domain.save_property(
        store, npub, office_id=office, name="Primary Residence",
        address="205 Ridgeline Road", town="Panton", parcel_id="652-148-10253",
        acreage=21.3, assessed_total=774100, notes="Grand list.",
        boundary_description="Beginning at the southeast corner.",
    ))["property"]
    page = await _body("list_properties", office_id=office, limit=20, offset=0, npub=npub)
    row = page["rows"][0]
    assert row["id"] == saved["id"]
    assert row["name"] == "Primary Residence"
    assert row["ref"].startswith("folio://office/")
    assert "notes" not in row
    assert "boundary_description" not in row
    assert "address" not in row
    assert "geometry" not in row
    assert page["limit"] == 20
    assert page["offset"] == 0
    assert "nextCursor" in page
    full = await _body("get_property", property_id=saved["id"], npub=npub)
    assert full["row"]["notes"] == "Grand list."
    assert full["row"]["boundary_description"] == "Beginning at the southeast corner."
    assert full["row"]["address"] == "205 Ridgeline Road"


async def test_list_properties_says_whether_a_property_is_on_the_map(store, steward, groups):
    """The list leaves the point out, so without this every property read as not located."""
    _, npub = steward
    office = (await access.save_office(server.runtime, store, npub, name="VanZandt Family Estate"))["office"]["id"]
    placed = (await domain.save_property(store, npub, office_id=office, name="Cottage"))["property"]
    await store.upsert("properties", npub, {**placed, "location": {"lat": 44.0, "lon": -73.1, "source": "GoodEarth"}})
    await domain.save_property(store, npub, office_id=office, name="Woodlot")
    rows = (await _body("list_properties", office_id=office, npub=npub))["rows"]
    assert {row["name"]: row["located"] for row in rows} == {"Cottage": True, "Woodlot": False}
    assert all("location" not in row for row in rows)


async def test_list_properties_cursor_and_limit_offset_both_page(store, steward, groups):
    _, npub = steward
    office = (await access.save_office(server.runtime, store, npub, name="VanZandt Family Estate"))["office"]["id"]
    await domain.save_property(store, npub, office_id=office, name="North barn")
    await domain.save_property(store, npub, office_id=office, name="South barn")
    first = await _body("list_properties", office_id=office, limit=1, offset=0, npub=npub)
    assert first["total"] == 2
    assert len(first["rows"]) == 1
    assert first["nextCursor"] == "1"
    second = await _body("list_properties", office_id=office, limit=1, cursor=first["nextCursor"], npub=npub)
    assert len(second["rows"]) == 1
    assert second["rows"][0]["id"] != first["rows"][0]["id"]
    by_offset = await _body("list_properties", office_id=office, limit=1, offset=1, npub=npub)
    assert by_offset["rows"][0]["id"] == second["rows"][0]["id"]


async def test_list_rows_carry_stored_renewal_and_expiry_dates(store, steward, groups):
    _, npub = steward
    office = (await access.save_office(server.runtime, store, npub, name="VanZandt Family Estate"))["office"]["id"]
    asset = (await domain.save_asset(
        store, npub, office_id=office, tags="Auto", name="Land Rover",
        payload={"insurance_carrier": "Sample Mutual", "renewal": "2026-12-31"},
    ))["asset"]
    bare = (await domain.save_asset(
        store, npub, office_id=office, tags="Auto", name="Skiff",
        payload={"renewal": "next spring"},
    ))["asset"]
    listed = await _body("list_assets", office_id=office, limit=20, offset=0, npub=npub)
    by_id = {row["id"]: row for row in listed["rows"]}
    assert by_id[asset["id"]]["renewal"] == "2026-12-31"
    assert "payload" not in by_id[asset["id"]]
    assert "renewal" not in by_id[bare["id"]]
    saved = await vault.save_document(
        store, npub, office_id=office, filename="policy.pdf", title="Hull policy",
        category="insurance", expires_at="2026-12-31", file_url="https://example.com/policy.pdf",
    )
    docs = await _body("list_documents", office_id=office, limit=20, offset=0, npub=npub)
    row = next(item for item in docs["rows"] if item["id"] == saved["document"]["id"])
    assert row["expires_at"] == "2026-12-31"
    assert "notes" not in row


async def test_obligation_list_keeps_what_the_sources_page_shows(store, steward, groups):
    _key, npub = steward
    page = await _body("list_obligations", jurisdiction="VT", limit=50, npub=npub)
    rows = {row["id"]: row for row in page["rows"]}
    homestead = rows["vt-hs"]
    assert homestead["source_url"] == "https://tax.vermont.gov/homestead-declaration"
    assert homestead["source_title"]
    assert homestead["as_of"]
    assert (homestead["verified"], homestead["review"]) == (True, "verified")
    gap = rows["vt-prop"]
    assert (gap["verified"], gap["review"]) == (False, "gap")
    assert "source_url" not in gap
    assert "notes" not in homestead


async def test_obligation_list_for_an_office_is_federal_plus_its_property_states(store, steward, groups, monkeypatch):
    _key, npub = steward
    office = (await access.save_office(server.runtime, store, npub, name="Hill House"))["office"]["id"]
    bare = await _body("list_obligations", office_id=office, limit=100, npub=npub)
    assert {row["jurisdiction_code"] for row in bare["rows"]} == {"US"}
    await domain.save_property(store, npub, office_id=office, name="Farm", state="vt")
    for scope in (office, "all"):
        page = await _body("list_obligations", office_id=scope, limit=100, npub=npub)
        assert {row["jurisdiction_code"] for row in page["rows"]} == {"US", "VT"}
        assert page["coverage"] == ""
    await domain.save_property(store, npub, office_id=office, name="Flat", state="NY")
    page = await _body("list_obligations", office_id=office, limit=100, npub=npub)
    assert page["coverage"] == "no obligations recorded for NY yet"

    async def _unproven(_npub: str):
        return {"success": False, "error": "proof is required"}

    monkeypatch.setattr(server.runtime, "require_caller_proof", _unproven)
    with pytest.raises(FolioError, match="proof is required"):
        await _body("list_obligations", office_id="all", npub=npub)
