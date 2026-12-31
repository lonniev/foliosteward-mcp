"""Manual property details without a public record, and per-office connected services."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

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
    assert empty == {
        "office_id": office, "goodearth_service": "", "homedata_agent": "", "homedata_property_id": "", "updated_at": "",
    }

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

    monkeypatch.setattr("tollbooth.tools.teams.send_approval_request", _sent)
    monkeypatch.setattr("tollbooth.tools.teams.collect_signed_approval", _collected)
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
    for name in ("get_office_services", "save_office_services", "check_office_services", "locate_property",
                 "property_home_status", "homedata_connect", "homedata_connect_finish"):
        assert f"foliosteward_{name}" in names
    for retired in ("authorize_home_bridge", "ingest_device_snapshot", "list_devices", "list_device_alerts"):
        assert f"foliosteward_{retired}" not in names


async def _body(tool_name: str, **arguments):
    """The tool's own body, without the ledger debit the paid wrapper adds."""
    tool = await server.mcp.get_tool(f"foliosteward_{tool_name}")
    return await tool.fn.__wrapped__(**arguments)


async def test_saving_a_property_with_an_address_locates_it_through_goodearth(store, groups, goodearth):
    owner = _npub()
    office = (await access.save_office(server.runtime, store, owner, name="Ashcombe"))["office"]["id"]
    goodearth.connected.add(owner)
    goodearth.geocode = {"lat": 44.0287, "lon": -73.0976, "matched_address": "4029 CASE ST, MIDDLEBURY, VT"}
    saved = await _body("save_property", office_id=office, name="Case Street", address="4029 Case Street",
                        town="Middlebury", state="VT", npub=owner)
    assert saved["locate"]["status"] == "located"
    assert saved["property"]["location"]["source"] == "GoodEarth"
    assert goodearth.calls[-1][:2] == (owner, "parcel_outline")

    # A second save of a located property does not ask GoodEarth again.
    calls = len(goodearth.calls)
    again = await _body("save_property", office_id=office, name="Case Street", property_id=saved["property"]["id"],
                        npub=owner)
    assert "locate" not in again
    assert len(goodearth.calls) == calls


async def test_a_property_saves_even_when_goodearth_is_not_connected(store, groups, goodearth):
    owner = _npub()
    office = (await access.save_office(server.runtime, store, owner, name="Ashcombe"))["office"]["id"]
    saved = await _body("save_property", office_id=office, name="Lake cabin", address="1 Shore Rd",
                        town="Salisbury", state="VT", npub=owner)
    assert saved["success"] is True
    assert saved["property"]["location"] is None
    assert saved["locate"]["error_code"] == "goodearth_connect"
    nameless = await _body("save_property", office_id=office, name="Back forty", npub=owner)
    assert "locate" not in nameless


async def test_locate_tool_needs_write_rights(store, groups, goodearth):
    owner, staff = _npub(), _npub()
    office = (await access.save_office(server.runtime, store, owner, name="Ashcombe"))["office"]["id"]
    await _join(owner, staff, office, "staff")
    prop = (await domain.save_property(store, owner, office_id=office, name="Barn", address="12 Town Hill Rd",
                                       town="Middlebury", state="VT"))["property"]
    with pytest.raises(FolioError, match="principal, steward"):
        await _body("locate_property", property_id=prop["id"], npub=staff)
    goodearth.connected.add(owner)
    goodearth.geocode = {"lat": 44.01, "lon": -73.17, "matched_address": "12 TOWN HILL RD"}
    located = await _body("locate_property", property_id=prop["id"], npub=owner)
    assert located["property"]["location"]["lat"] == 44.01
    assert located["your_roles"] == ["principal"]


async def test_a_linked_goodearth_keeps_its_own_connection(monkeypatch):
    services_read: list[str] = []

    async def load(npub: str, service: str = ""):
        services_read.append(service)
        return None, None

    monkeypatch.setattr(server.runtime, "load_patron_session", load)
    server.configure_goodearth(None)
    npub = _npub()
    assert await server._goodearth().is_connected(npub) is False
    assert await server._goodearth("https://goodearth-2.example/mcp").is_connected(npub) is False
    assert services_read == ["goodearth-connection", "goodearth-connection:https://goodearth-2.example/mcp"]
    assert server._goodearth("https://goodearth-2.example/mcp").peer.mcp_url == "https://goodearth-2.example/mcp"


async def test_home_status_and_service_checks_through_the_tools(store, groups, goodearth, homedata):
    owner, advisor = _npub(), _npub()
    office = (await access.save_office(server.runtime, store, owner, name="Ashcombe"))["office"]["id"]
    await _join(owner, advisor, office, "advisor")
    prop = (await domain.save_property(store, owner, office_id=office, name="Farmhouse"))["property"]
    agent = _npub()
    await domain.save_office_services(store, owner, office, homedata_agent=agent)
    homedata.status = {"relays": ["wss://relay.example"], "snapshots": 0, "times": []}
    home = await _body("property_home_status", property_id=prop["id"], npub=owner)
    assert (home["linked"], home["presence"]["state"]) == (True, "silent")
    refused = await _body("property_home_status", property_id=prop["id"], npub=advisor)
    assert refused["success"] is False

    checked = await _body("check_office_services", office_id=office, npub=owner)
    assert checked["goodearth"]["ok"] is True
    assert checked["homedata"]["npub"] == agent
    with pytest.raises(FolioError, match="principal, steward"):
        await _body("check_office_services", office_id=office, npub=advisor)


async def test_homedata_connect_round_trip(store, homedata):
    npub = _npub()
    started = await _body("homedata_connect", npub=npub)
    assert started["success"] is True
    assert started["phrase"] == "folio-home-phrase"
    assert started["relay"] == "wss://relay.example"
    assert await _body("homedata_connect_finish", phrase="folio-home-phrase", npub=npub) == {"success": True, "connected": True}
    assert npub in homedata.connected
