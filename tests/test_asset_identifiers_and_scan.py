"""Asset identifiers, the title category, and the scan that proposes an asset."""

from __future__ import annotations

import hashlib
import json
import re
from unittest.mock import AsyncMock

import pytest
from tollbooth.tool_identity import capability_uuid

from foliosteward_mcp import catalog, domain, reporting, scan, server, vault
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.identifiers import parse_identifiers, vin_check_digit_ok
from foliosteward_mcp.refs import format_ref

VIN = "1M8GDM9AXKP042788"  # the published sample VIN
JPEG = b"\xff\xd8\xff\xe0 sample"


async def _office(store, npub):
    return (await domain.save_office(store, npub, name="Ashcombe", short="Ash", principal="P", place="Cotswolds"))["office"]["id"]


def _answer(**over):
    body = {
        "document_kind": "title", "issuer": "Example DMV", "name": "1989 Sample Coach", "category": "auto",
        "year": 1989, "make": "Sample", "model": "Coach", "identifiers": [{"kind": "vin", "value": VIN}],
        "owners": ["DOE, JANE"], "liens": [{"holder": "Example Bank", "released": True}], **over,
    }
    return {"content": [{"type": "text", "text": f"<asset>{json.dumps(body)}</asset>"}]}


def test_vin_check_digit():
    assert vin_check_digit_ok(VIN)
    assert not vin_check_digit_ok("1M8GDM9A1KP042788")
    assert not vin_check_digit_ok("SHORT")


def test_identifiers_are_normalized_and_checked():
    assert parse_identifiers([{"kind": "VIN", "value": " 1m8gdm9axkp042788 "}, {"kind": "vin", "value": VIN}]) == [{"kind": "vin", "value": VIN}]
    assert parse_identifiers('[{"kind": "tail number", "value": "n123ab"}]') == [{"kind": "tail_number", "value": "N123AB"}]
    assert parse_identifiers("") == []
    for bad in ([{"kind": "vin", "value": "1M8GDM9AXKPO42788"}], [{"kind": "color", "value": "white"}], "VIN 123", [{"kind": "vin", "value": ""}], ["x"]):
        with pytest.raises(FolioError):
            parse_identifiers(bad)


async def test_asset_keeps_identifiers_until_told_otherwise(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    made = (await domain.save_asset(store, npub, office_id=office, name="Coach", category="auto", identifiers=[{"kind": "vin", "value": VIN}]))["asset"]
    kept = (await domain.save_asset(store, npub, office_id=office, name="Motor coach", asset_id=made["id"]))["asset"]
    assert kept["identifiers"] == [{"kind": "vin", "value": VIN}]
    cleared = (await domain.save_asset(store, npub, office_id=office, name="Motor coach", asset_id=made["id"], identifiers=[]))["asset"]
    assert cleared["identifiers"] == []


async def test_inventory_names_the_owner_and_identifier(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    made = (await domain.save_asset(store, npub, office_id=office, name="Coach", category="auto", identifiers=[{"kind": "vin", "value": VIN}]))["asset"]
    for name, status in (("Jane Doe", "active"), ("Old Owner", "former")):
        await domain.save_stakeholder(store, npub, office_id=office, subject_ref=format_ref("asset", office, made["id"]), name=name, role="owner", status=status)
    row = (await reporting.asset_inventory(store, npub, office_id=office))["rows"][0]
    assert (row["owner"], row["identifiers"]) == ("Jane Doe", f"vin {VIN}")


async def _doc(store, npub, office, **over):
    fields = {"filename": "t.jpg", "category": "title", "mime_type": "image/jpeg", "sha256": hashlib.sha256(JPEG).hexdigest(), **over}
    return (await vault.save_document(store, npub, office_id=office, **fields))["document"]


async def test_scan_proposes_and_saves_nothing(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    row = await _doc(store, npub, office)
    ask = AsyncMock(return_value=_answer())
    found = await scan.scan_asset_document(store, npub, row, api_key="k", fetch=AsyncMock(return_value=JPEG), ask_model=ask)
    assert found["asset"]["identifiers"] == [{"kind": "vin", "value": VIN}]
    assert found["owners"] == ["DOE, JANE"]
    assert found["liens"] == [{"holder": "Example Bank", "released": True}]
    assert found["warnings"] == [] and found["saved"] is False and found["already_in_folio"] == []
    assert ask.call_args.kwargs["user"][0]["source"]["media_type"] == "image/jpeg"
    assert (await store.list_rows("assets", npub, office_id=office))["total"] == 0

    held = (await domain.save_asset(store, npub, office_id=office, name="Coach", category="auto", identifiers=found["asset"]["identifiers"]))["asset"]
    again = await scan.scan_asset_document(store, npub, row, api_key="k", fetch=AsyncMock(return_value=JPEG), ask_model=ask)
    assert again["already_in_folio"] == [{"asset_id": held["id"], "name": "Coach"}]


def test_scan_answer_is_checked_field_by_field():
    def read(**over):
        return scan.read_answer(scan.tagged(_answer(**over), "asset"))

    misread = read(identifiers=[{"kind": "vin", "value": "1M8GDM9A1KP042788"}])
    assert misread["asset"]["identifiers"] and "check digit" in misread["warnings"][0]
    junk = read(identifiers=[{"kind": "vin", "value": "TOO-SHORT"}, "x"], owners="nobody", category="spaceship", year="soon", liens=[{"holder": "B", "released": "yes"}])
    assert junk["asset"]["identifiers"] == [] and junk["owners"] == []
    assert junk["asset"]["category"] == "" and junk["asset"]["year"] is None
    assert junk["liens"] == [{"holder": "B", "released": None}]
    assert len(junk["warnings"]) == 3
    for bad in ("not json", "[]"):
        with pytest.raises(FolioError):
            scan.read_answer(bad)


async def test_scan_refuses_before_it_spends(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    row = await _doc(store, npub, office)
    ask = AsyncMock()

    async def run(data=JPEG, key="k", doc=row):
        return await scan.scan_asset_document(store, npub, doc, api_key=key, fetch=AsyncMock(return_value=data), ask_model=ask)

    with pytest.raises(FolioError, match="not set up"):
        await run(key="")
    with pytest.raises(FolioError, match="fingerprint"):
        await run(data=JPEG + b"x")
    with pytest.raises(FolioError, match="JPEG"):
        await run(data=b"%PDF-1.7", doc={**row, "sha256": ""})
    with pytest.raises(FolioError, match="external links"):
        await run(doc={**row, "r2_key": ""})
    with pytest.raises(FolioError, match="5 MB"):
        await run(data=b"\xff" * (scan.MAX_SCAN_BYTES + 1))
    ask.assert_not_called()


async def test_a_document_update_keeps_what_it_omits(store, steward, monkeypatch):
    _, npub = steward
    office = await _office(store, npub)
    made = (await domain.save_asset(store, npub, office_id=office, name="Coach", category="auto"))["asset"]
    ref = format_ref("asset", office, made["id"])
    for name, value in {"office_owner": npub, "owner_for_office_write": npub, "roles_in": ["principal"]}.items():
        monkeypatch.setattr(server.access, name, AsyncMock(return_value=value))
    save = server.save_document.__wrapped__
    doc = (await save(office_id=office, filename="t.jpg", category="title", subject_ref=ref, notes="Filed", expires_at="2030-01-01", npub=npub))["document"]
    kept = (await save(office_id=office, doc_id=doc["id"], title="Property Title", npub=npub))["document"]
    assert (kept["category"], kept["subject_ref"], kept["notes"], kept["expires_at"]) == ("title", ref, "Filed", "2030-01-01")
    cleared = (await save(office_id=office, doc_id=doc["id"], subject_ref="", notes="", npub=npub))["document"]
    assert (cleared["category"], cleared["subject_ref"], cleared["notes"]) == ("title", "", "")


async def test_scan_tool_and_playbook_are_live():
    live = {tool.name for tool in await server.mcp.list_tools()}
    assert "foliosteward_scan_asset_document" in live
    assert capability_uuid("scan_asset_document") in server.runtime._tool_registry
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", catalog.get_playbook("asset-from-title")["body"]))
    assert named <= live


async def test_scan_tool_passes_the_operator_key_and_guards_the_office(store, steward, monkeypatch):
    _, npub = steward
    office = await _office(store, npub)
    row = await _doc(store, npub, office)
    monkeypatch.setattr(server.runtime, "load_credentials", AsyncMock(return_value={"llm_api_key": "k"}))
    monkeypatch.setattr(server.access, "owner_for_record", AsyncMock(return_value=(npub, office)))
    monkeypatch.setattr(server.access, "roles_in", AsyncMock(return_value=["principal"]))
    run = AsyncMock(return_value={"success": True})
    monkeypatch.setattr(server.scan, "scan_asset_document", run)
    tool = server.scan_asset_document.__wrapped__
    answer = await tool(office_id=office, doc_id=row["id"], npub=npub)
    assert answer["success"] and run.call_args.kwargs["api_key"] == "k"
    with pytest.raises(FolioError, match="office"):
        await tool(office_id="off-else", doc_id=row["id"], npub=npub)
