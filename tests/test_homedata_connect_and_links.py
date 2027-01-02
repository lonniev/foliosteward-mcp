"""HomeData connect handshake, NIP-05 mismatch, and many-to-many home links."""

from __future__ import annotations

import pytest
from pynostr.key import PrivateKey

from foliosteward_mcp import domain, server
from foliosteward_mcp.homedata import MISMATCH, homes_of
from foliosteward_mcp.peer import PHRASE_EXPIRED, PHRASE_PENDING, PROOF_MISSING, RELAY_DOWN, PeerMcp, finish_reason
from foliosteward_mcp.services import configure_agent_lookup


def _npub() -> str:
    return PrivateKey().public_key.bech32()


async def _office_with_property(store, npub: str, **fields) -> tuple[str, dict]:
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence", **fields))["property"]
    return office, prop


async def _body(tool_name: str, **arguments):
    tool = await server.mcp.get_tool(f"foliosteward_{tool_name}")
    return await tool.fn.__wrapped__(**arguments)


def test_legacy_homedata_home_id_is_the_first_link():
    assert homes_of({"homedata_home_id": "2b7723d4-1905-44b2-b7fa-a91fd2a40330"}) == [
        {"home_id": "2b7723d4-1905-44b2-b7fa-a91fd2a40330", "label": ""},
    ]
    migrated = homes_of({
        "homedata_home_id": "home-main",
        "homedata_homes": [{"home_id": "home-barn", "label": "Barn"}],
    })
    assert [row["home_id"] for row in migrated] == ["home-main", "home-barn"]


async def test_office_check_is_linked_when_a_property_holds_a_home(store, goodearth, homedata, steward):
    _, npub = steward
    office, prop = await _office_with_property(store, npub)
    await domain.link_residence_home(store, npub, property_id=prop["id"], home_id="2b7723d4-1905-44b2-b7fa-a91fd2a40330")

    def goodearth_for(_url: str):
        return goodearth

    status = await domain.office_services_status(
        store, npub, office, caller=npub, goodearth_for=goodearth_for, homedata=homedata,
    )
    assert status["homedata"]["linked"] is True
    assert status["homedata"]["homes"] == 1
    assert status["homedata"]["properties"] == 1
    assert status["homedata"]["connected"] is False


async def test_a_property_keeps_several_homes_and_a_home_can_sit_on_two_properties(store, steward):
    _, npub = steward
    office, first = await _office_with_property(store, npub)
    second = (await domain.save_property(store, npub, office_id=office, name="Barn"))["property"]
    await domain.link_residence_home(store, npub, property_id=first["id"], home_id="home-main", label="Main house")
    await domain.link_residence_home(store, npub, property_id=first["id"], home_id="home-barn", label="Barn")
    await domain.link_residence_home(store, npub, property_id=second["id"], home_id="home-barn", label="Barn")
    stored = await store.get_row("properties", npub, first["id"])
    assert stored["homedata_home_id"] == "home-main"
    assert stored["homedata_homes"] == [
        {"home_id": "home-main", "label": "Main house"},
        {"home_id": "home-barn", "label": "Barn"},
    ]
    other = await store.get_row("properties", npub, second["id"])
    assert other["homedata_home_id"] == "home-barn"


async def test_save_property_still_accepts_a_lone_homedata_home_id(store, steward):
    _, npub = steward
    office, prop = await _office_with_property(store, npub)
    saved = await domain.save_property(
        store, npub, office_id=office, property_id=prop["id"], name="Primary Residence",
        homedata_home_id="2b7723d4-1905-44b2-b7fa-a91fd2a40330",
    )
    assert saved["property"]["homedata_home_id"] == "2b7723d4-1905-44b2-b7fa-a91fd2a40330"
    assert saved["property"]["homedata_homes"][0]["home_id"] == "2b7723d4-1905-44b2-b7fa-a91fd2a40330"
    again = await domain.save_property(store, npub, office_id=office, property_id=prop["id"], name="Primary Residence")
    assert again["property"]["homedata_home_id"] == "2b7723d4-1905-44b2-b7fa-a91fd2a40330"


async def test_lazy_migration_reads_a_legacy_row_without_dropping_it(store, steward):
    _, npub = steward
    _office, prop = await _office_with_property(store, npub)
    await store.upsert("properties", npub, {**prop, "homedata_home_id": "home-legacy", "homedata_homes": []})
    stored = await store.get_row("properties", npub, prop["id"])
    assert stored["homedata_home_id"] == "home-legacy"
    assert stored["homedata_homes"] == [{"home_id": "home-legacy", "label": ""}]


async def test_residence_status_returns_each_linked_home(store, homedata, steward):
    _, npub = steward
    _office, prop = await _office_with_property(store, npub)
    homedata.connected.add(npub)
    homedata.owners.add(npub)
    homedata.home_status_by_id["home-main"] = {
        "home_id": "home-main", "home": "Main house", "publishing": "live",
        "summary": {"devices": 2, "reachable": 2, "unreachable": 0, "battery_low": 0},
    }
    homedata.home_status_by_id["home-barn"] = {
        "home_id": "home-barn", "home": "Barn", "publishing": "late",
        "summary": {"devices": 1, "reachable": 0, "unreachable": 1, "battery_low": 1},
    }
    await domain.link_residence_home(
        store, npub, property_id=prop["id"],
        homes=[{"home_id": "home-main", "label": "Main house"}, {"home_id": "home-barn", "label": "Barn"}],
    )
    status = await domain.residence_status(store, homedata, npub, npub, property_id=prop["id"])
    assert status["linked"] is True
    assert [row["home_id"] for row in status["homes"]] == ["home-main", "home-barn"]
    assert status["homes"][1]["label"] == "Barn"
    assert status["home_id"] == "home-main"


async def test_connect_finish_succeeds_only_when_the_proof_is_held(homedata):
    npub = _npub()
    started = await homedata.connect(npub)
    assert started["phrase"] == "folio-home-phrase"
    assert "wss://offchain.pub" in started["relays"]
    await homedata.finish_connect(npub, "folio-home-phrase")
    assert await homedata.is_proven(npub) is True


async def test_connect_finish_reports_a_waiting_phrase_an_expiry_and_a_dead_relay(homedata):
    npub = _npub()
    with pytest.raises(Exception, match="not confirmed"):
        await homedata.finish_connect(npub, "wrong-phrase")
    homedata.finish_error = "nonce expired"
    with pytest.raises(Exception, match="expired"):
        await homedata.finish_connect(npub, "folio-home-phrase")
    homedata.finish_error = ""
    homedata.unreachable = True
    with pytest.raises(Exception, match="relay"):
        await homedata.finish_connect(npub, "folio-home-phrase")
    homedata.unreachable = False
    homedata.proof_held = False
    with pytest.raises(Exception, match="did not keep"):
        await homedata.finish_connect(npub, "folio-home-phrase")
    assert await homedata.is_proven(npub) is False


async def test_connect_finish_tool_returns_a_readable_failure(store, homedata):
    owner = _npub()
    failed = await _body("homedata_connect_finish", phrase="not-the-phrase", npub=owner)
    assert failed["success"] is False
    assert failed["error"] == PHRASE_PENDING
    assert "{" not in failed["error"]


async def test_nip05_mismatch_uses_the_current_key_and_says_so(store, goodearth, homedata, steward):
    _, npub = steward
    office, _prop = await _office_with_property(store, npub)
    stale = _npub()
    live = _npub()

    async def lookup(identity: str) -> dict:
        return {
            "npub": live, "alias": identity, "registry_npub": stale,
            "mismatch": True, "relays": ["wss://offchain.pub", "wss://relay.primal.net"], "error": MISMATCH,
        }

    configure_agent_lookup(lookup)
    await domain.save_office_services(store, npub, office, homedata_agent="home-data-agent@tollbooth-dpyc.org")
    homedata.status = {"relays": ["wss://offchain.pub"], "snapshots": 3, "typical_gap_seconds": 300,
                       "newest_at": "2026-12-31T12:20:17Z"}

    def goodearth_for(_url: str):
        return goodearth

    status = await domain.office_services_status(
        store, npub, office, caller=npub, goodearth_for=goodearth_for, homedata=homedata,
    )
    assert status["homedata"]["mismatch"] is True
    assert status["homedata"]["error"] == MISMATCH
    assert status["homedata"]["npub"] == live
    assert homedata.calls[-1][2]["agent_npub"] == live
    assert "wss://offchain.pub" in status["homedata"]["relays"]


def test_finish_reason_never_returns_raw_json():
    assert finish_reason({"success": False, "error": "No reply found on the pinned relay"}) == PHRASE_PENDING
    assert finish_reason(error="phrase expired") == PHRASE_EXPIRED
    assert finish_reason(error="relay unreachable") == RELAY_DOWN
    assert finish_reason({"success": False, "error": '{"raw":true}'}) == PHRASE_PENDING
    assert PROOF_MISSING.startswith("HomeData did not keep")


async def test_peer_finish_requires_a_valid_proof(monkeypatch):
    from foliosteward_mcp.homedata import HOMEDATA

    held = {"tokens": {"client_id": "c", "access_token": "a", "refresh_token": "r", "expires_at": "9999999999"}}

    async def load(_npub: str):
        return held["tokens"]

    async def keep(_npub: str, _tokens: dict):
        return True

    answers = {
        "receive_npub_proof": {"success": True, "proven_npub": "npub1"},
        "check_proof_status": {"success": True, "status": "not_held"},
    }

    async def fake_post(_peer, _token, tool, _args):
        return dict(answers[tool])

    monkeypatch.setattr("foliosteward_mcp.peer.post_tool", fake_post)
    client = PeerMcp(HOMEDATA, load, keep)
    with pytest.raises(Exception, match="did not keep"):
        await client.finish_connect(_npub(), "live-yarn-28")
    answers["check_proof_status"] = {"success": True, "status": "valid"}
    await client.finish_connect(_npub(), "live-yarn-28")
    answers["receive_npub_proof"] = {"success": False, "error": "No reply found on the pinned relay (wss://relay.tollbooth-dpyc.org)."}
    with pytest.raises(Exception, match="not confirmed"):
        await client.finish_connect(_npub(), "live-yarn-28")


def test_an_owner_sees_what_each_device_reads():
    from foliosteward_mcp.homedata import residence_view

    def reading(characteristic, value, service="8A", unit=None):
        return {"characteristic_type": f"{characteristic:0>8}-0000-1000-8000-0026BB765291",
                "service_type": f"{service:0>8}-0000-1000-8000-0026BB765291", "value": value, "unit": unit}

    view = residence_view({"home": "Farmhouse", "devices": [
        {"accessory": "OfficeTado", "room": "Office", "readings": [
            reading("11", 20.5, "4A", "°C"), reading("35", 21, "4A", "°C"), reading("F", 1, "4A"), reading("23", "OfficeTado")]},
        {"accessory": "Power strip", "room": "Office", "readings": [reading("25", False, "47"), reading("25", True, "47")]},
        {"accessory": "tado Bridge", "room": "Office", "readings": []},
        {"accessory": "Front Door Lock", "room": "Hall", "readings": [reading("1D", 1, "45")]},
    ]})
    tado, strip, bridge = view["devices"]
    assert tado["type"] == "thermostat"
    assert tado["readings"] == [
        {"kind": "temperature", "value": 20.5, "unit": "°C"},
        {"kind": "target_temperature", "value": 21.0, "unit": "°C"},
        {"kind": "heating", "value": 1.0, "unit": ""},
    ]
    assert (strip["type"], strip["readings"]) == ("outlet", [{"kind": "power", "value": 1, "unit": ""}])
    assert (bridge["type"], bridge["readings"]) == ("", [])
    assert view["rooms"][0]["devices"][0] == tado
