"""Asset identifiers, the title category, and the playbook that adds an asset from its title."""

from __future__ import annotations

import re
from unittest.mock import AsyncMock

import pytest

from foliosteward_mcp import catalog, domain, reporting, server
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.identifiers import IDENTIFIER_KINDS, parse_identifiers, vin_check_digit_ok
from foliosteward_mcp.refs import format_ref

VIN = "1M8GDM9AXKP042788"  # the published sample VIN


async def _office(store, npub):
    return (await domain.save_office(store, npub, name="Ashcombe", short="Ash", principal="P", place="Cotswolds"))["office"]["id"]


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


async def test_a_document_update_keeps_what_it_omits(store, steward, monkeypatch):
    _, npub = steward
    office = await _office(store, npub)
    made = (await domain.save_asset(store, npub, office_id=office, name="Coach", category="auto"))["asset"]
    ref = format_ref("asset", office, made["id"])
    for name, value in {"office_owner": npub, "owner_for_office_write": npub, "owner_for_save": npub, "roles_in": ["principal"]}.items():
        monkeypatch.setattr(server.access, name, AsyncMock(return_value=value))
    save = server.save_document.__wrapped__
    doc = (await save(office_id=office, filename="t.jpg", category="title", subject_ref=ref, notes="Filed", expires_at="2030-01-01", npub=npub))["document"]
    kept = (await save(office_id=office, doc_id=doc["id"], title="Property Title", npub=npub))["document"]
    assert (kept["category"], kept["subject_ref"], kept["notes"], kept["expires_at"]) == ("title", ref, "Filed", "2030-01-01")
    cleared = (await save(office_id=office, doc_id=doc["id"], subject_ref="", notes="", npub=npub))["document"]
    assert (cleared["category"], cleared["subject_ref"], cleared["notes"]) == ("title", "", "")


async def test_the_title_playbook_names_only_real_tools_and_categories():
    live = {tool.name for tool in await server.mcp.list_tools()}
    body = catalog.get_playbook("asset-from-title")["body"]
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", body))
    assert {"foliosteward_save_asset", "foliosteward_save_stakeholder", "foliosteward_save_document"} <= named <= live
    for kind in IDENTIFIER_KINDS:
        assert f"`{kind}`" in body


async def test_a_shared_vin_is_refused_and_a_bad_check_digit_is_flagged(store, steward):
    _, npub = steward
    office = await _office(store, npub)

    async def save(kind, value, **over):
        return await domain.save_asset(store, npub, office_id=office, **{"name": "Coach", "category": "auto", "identifiers": [{"kind": kind, "value": value}], **over})

    first = await save("vin", VIN)
    assert first["warnings"] == []
    with pytest.raises(FolioError, match=first["asset"]["id"]):
        await save("vin", VIN)
    assert (await save("vin", VIN, asset_id=first["asset"]["id"]))["success"]
    assert "check digit" in (await save("vin", "1M8GDM9A1KP042788"))["warnings"][0]
    await save("serial_number", "100")
    assert (await save("serial_number", "100"))["success"]
