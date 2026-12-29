"""Manual property details without a public record, and per-office connected services."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.groups import ApprovalReply

from foliosteward_mcp import access, domain, server
from foliosteward_mcp.errors import FolioError
from tests.memory_groups import MemoryGroupStore


def _npub() -> str:
    return PrivateKey().public_key.bech32()


async def _office(store, npub: str) -> str:
    return (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]


async def test_manual_property_keeps_every_detail_the_model_holds(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    saved = (await domain.save_property(
        store, npub, office_id=office, name="North pasture barn", address="12 Town Hill Rd",
        town="Middlebury", county="Addison County", state="VT", owner_name="VanZandt Family",
        acreage="12.5", land_use="Barn", assessed_total="234,200", assessed_year="2025",
        deed_book="318", deed_page="44",
    ))["property"]
    assert saved["acreage"] == 12.5
    assert saved["assessed_total"] == 234200
    assert saved["assessed_year"] == 2025
    assert saved["deed_book"] == "318"
    assert saved["land_use"] == "Barn"
    assert not saved.get("source_id")
    assert saved["geometry"] is None
    listed = await store.list_rows("properties", npub, office_id=office)
    assert [row["name"] for row in listed["rows"]] == ["North pasture barn"]


async def test_manual_property_needs_only_a_name(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    saved = (await domain.save_property(store, npub, office_id=office, name="Lake cabin"))["property"]
    assert saved["name"] == "Lake cabin"
    assert saved["acreage"] is None


@pytest.mark.parametrize("fields", [{"acreage": "twelve"}, {"assessed_total": -5}, {"assessed_year": 2025.5}])
async def test_manual_property_refuses_bad_numbers(store, steward, fields):
    _, npub = steward
    office = await _office(store, npub)
    with pytest.raises(FolioError):
        await domain.save_property(store, npub, office_id=office, name="Bad", **fields)


async def test_office_services_start_empty_and_keep_aliases(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    empty = (await domain.get_office_services(store, npub, office))["services"]
    assert empty == {"office_id": office, "goodearth_service": "", "homedata_agent": "", "updated_at": ""}

    saved = (await domain.save_office_services(
        store, npub, office, goodearth_service=" GoodEarth@Tollbooth-DPYC.org ",
        homedata_agent="home-data-agent@tollbooth-dpyc.org",
    ))["services"]
    assert saved["goodearth_service"] == "goodearth@tollbooth-dpyc.org"
    assert saved["homedata_agent"] == "home-data-agent@tollbooth-dpyc.org"

    # Omitting a link leaves it; an empty string unlinks it.
    only_home = (await domain.save_office_services(store, npub, office, homedata_agent=""))["services"]
    assert only_home["goodearth_service"] == "goodearth@tollbooth-dpyc.org"
    assert only_home["homedata_agent"] == ""

    agent = _npub()
    by_npub = (await domain.save_office_services(store, npub, office, homedata_agent=agent))["services"]
    assert by_npub["homedata_agent"] == agent
    assert (await domain.get_office_services(store, npub, office))["services"]["homedata_agent"] == agent


async def test_office_services_refuse_what_is_neither_alias_nor_npub(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    with pytest.raises(FolioError, match="NIP-05 alias"):
        await domain.save_office_services(store, npub, office, goodearth_service="not an alias")
    with pytest.raises(FolioError):
        await domain.save_office_services(store, npub, office, homedata_agent="npub1broken")


async def test_renaming_the_office_keeps_its_connected_services(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    await domain.save_office_services(store, npub, office, homedata_agent="home-data-agent@tollbooth-dpyc.org")
    await domain.save_office(store, npub, office_id=office, name="VanZandt Estate")
    assert (await domain.get_office_services(store, npub, office))["services"]["homedata_agent"] == "home-data-agent@tollbooth-dpyc.org"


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

    monkeypatch.setattr("tollbooth.tools.groups.send_approval_request", _sent)
    monkeypatch.setattr("tollbooth.tools.groups.collect_signed_approval", _collected)
    yield memory


async def _call(tool_name: str, **arguments):
    tool = await server.mcp.get_tool(f"foliosteward_{tool_name}")
    assert tool is not None
    return await tool.fn(**arguments)


async def _join(owner: str, member: str, office_id: str, role: str) -> None:
    invited = await _call("invite_group_member", npub=owner, group_id=office_id, member_npub=member, role=role)
    assert invited["success"], invited
    accepted = await _call("accept_group_invite", npub=member, group_id=office_id, nonce=invited["nonce"])
    assert accepted["success"], accepted


async def test_principal_and_steward_link_services_staff_cannot(store, groups):
    owner, steward, staff = _npub(), _npub(), _npub()
    office = (await access.save_office(server.runtime, store, owner, name="Ashcombe"))["office"]["id"]
    await _join(owner, steward, office, "steward")
    await _join(owner, staff, office, "staff")

    # The tools gate on these access checks: writes need principal or steward,
    # and so does reading the links.
    holder = await access.owner_for_office_write(server.runtime, store, steward, office)
    assert holder == owner
    saved = await domain.save_office_services(
        store, holder, office, homedata_agent="home-data-agent@tollbooth-dpyc.org",
    )
    assert saved["services"]["homedata_agent"] == "home-data-agent@tollbooth-dpyc.org"
    await access.require_office_role(server.runtime, owner, office, *access.WRITE_ROLES)

    with pytest.raises(FolioError, match="principal, steward"):
        await access.owner_for_office_write(server.runtime, store, staff, office)
    with pytest.raises(FolioError, match="principal, steward"):
        await access.require_office_role(server.runtime, staff, office, *access.WRITE_ROLES)
    assert (await domain.get_office_services(store, owner, office))["services"]["goodearth_service"] == ""


async def test_manual_property_tool_takes_details_without_a_public_record(store, groups, monkeypatch):
    owner = _npub()
    office = (await access.save_office(server.runtime, store, owner, name="Ashcombe"))["office"]["id"]
    tool = await server.mcp.get_tool("foliosteward_save_property")
    params = tool.parameters["properties"]
    for field in ("address", "acreage", "land_use", "assessed_total", "assessed_year", "deed_book", "deed_page"):
        assert field in params
    assert "source_id" not in tool.parameters.get("required", [])
    holder = await access.owner_for_office_write(server.runtime, store, owner, office)
    saved = await domain.save_property(
        store, holder, office_id=office, name="Yacht berth", address="Burlington Harbor", acreage=0.5, assessed_year=2026,
    )
    assert saved["property"]["address"] == "Burlington Harbor"
    assert saved["property"]["acreage"] == 0.5
    assert saved["property"]["assessed_year"] == 2026


async def test_connected_service_tools_are_registered():
    names = {tool.name for tool in await server.mcp.list_tools()}
    assert "foliosteward_get_office_services" in names
    assert "foliosteward_save_office_services" in names
