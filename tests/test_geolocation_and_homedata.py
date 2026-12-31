"""GoodEarth geolocation, connected-service resolution, and HomeData as a peer."""

from __future__ import annotations

from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from pynostr.key import PrivateKey
from tollbooth.nip05 import Nip05ResolutionError
from tollbooth.registry import RegistryError

from foliosteward_mcp import domain, peer, services
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.goodearth import MCP_URL as GOODEARTH_MCP_URL
from foliosteward_mcp.homedata import HOMEDATA, HomeDataError, agent_presence, summarize_snapshot

OUTLINE = {"type": "Polygon", "coordinates": [[[-73.1, 44.0], [-73.09, 44.0], [-73.09, 44.01], [-73.1, 44.01], [-73.1, 44.0]]]}
AGENT = PrivateKey().public_key.bech32()
OPERATOR = PrivateKey().public_key.bech32()
ALIASES = {"home-data-agent@tollbooth-dpyc.org": AGENT, "goodearth@tollbooth-dpyc.org": OPERATOR}

# The SPEC.md example snapshot, with a second Eve Room for a range.
SNAPSHOT = {
    "snapshot_id": "d2ef82e2-345a-4b30-936b-4d558a6e4659",
    "taken_at": "2026-12-28T23:20:00Z",
    "home": "Farmhouse",
    "devices": [
        {"device_id": "a", "accessory": "Mudroom Sensor", "room": "Mudroom", "reachable": True,
         "battery": {"level": 82, "low": False, "charging": None},
         "readings": [
             {"characteristic_type": "00000011-0000-1000-8000-0026BB765291", "value": 18.4, "unit": "°C"},
             {"characteristic_type": "00000010-0000-1000-8000-0026BB765291", "value": 41, "unit": "%"},
         ]},
        {"device_id": "b", "accessory": "Parlour Sensor", "room": "Parlour", "reachable": True, "battery": None,
         "readings": [{"characteristic_type": "00000011-0000-1000-8000-0026BB765291", "value": 21.2, "unit": "°C"}]},
        {"device_id": "c", "accessory": "Barn Door", "room": "Barn", "reachable": False,
         "battery": {"level": 9, "low": True, "charging": None},
         "readings": [
             {"characteristic_type": "0000006A-0000-1000-8000-0026BB765291", "value": 1, "unit": None},
             {"characteristic_type": "0000FFFF-0000-1000-8000-0026BB765291", "value": 3, "unit": None},
         ]},
    ],
}


@pytest.fixture(autouse=True)
def _aliases(monkeypatch):
    def resolve(address: str) -> str:
        if address not in ALIASES:
            raise Nip05ResolutionError(f"no NIP-05 name for {address}")
        return ALIASES[address]

    class Registry:
        async def check_membership(self, npub: str) -> dict:
            if npub != OPERATOR:
                raise RegistryError(f"npub {npub} not found in DPYC registry.")
            return {"npub": npub, "status": "active", "services": [{"url": "https://goodearth-2.example/mcp"}]}

    monkeypatch.setattr(services, "resolve_nip05", resolve)
    monkeypatch.setattr(services, "_dpyc_registry", Registry)


async def _office_with_property(store, npub: str, **fields) -> tuple[str, dict]:
    office = (await domain.save_office(store, npub, name="VanZandt Family Estate"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Farmhouse", **fields))["property"]
    return office, prop


# --- resolution -------------------------------------------------------------


async def test_alias_resolves_through_nip05_and_an_npub_passes_through():
    assert await services.resolve_npub("home-data-agent@tollbooth-dpyc.org", field="homedata_agent") == AGENT
    assert await services.resolve_npub(AGENT, field="homedata_agent") == AGENT
    with pytest.raises(FolioError, match="homedata_agent: no NIP-05 name"):
        await services.resolve_npub("nobody@tollbooth-dpyc.org", field="homedata_agent")


async def test_goodearth_link_picks_the_operators_registered_endpoint():
    assert await services.goodearth_endpoint("") == GOODEARTH_MCP_URL
    assert await services.goodearth_endpoint("goodearth@tollbooth-dpyc.org") == "https://goodearth-2.example/mcp"
    with pytest.raises(FolioError, match="not an active DPYC operator"):
        await services.goodearth_endpoint(AGENT)


# --- GoodEarth geolocation --------------------------------------------------


def test_place_prefers_goodearths_geocode_and_falls_back_to_the_one_parcel():
    row = {"address": "4029 CASE STREET", "geometry": OUTLINE}
    geocoded = domain.place_from_outline_answer({
        "status": "ok", "rows": [row],
        "geocode": {"lat": 44.0287, "lon": -73.0976, "matched_address": "4029 CASE ST, MIDDLEBURY, VT"},
    })
    assert (geocoded["lat"], geocoded["lon"]) == (44.0287, -73.0976)
    assert geocoded["outline"] == OUTLINE
    centre = domain.place_from_outline_answer({"status": "ok", "rows": [row], "geocode": None})
    assert centre["lat"] == pytest.approx(44.005)
    assert centre["lon"] == pytest.approx(-73.095)
    assert centre["matched_address"] == "4029 CASE STREET"
    assert domain.place_from_outline_answer({"status": "ambiguous", "rows": [row, row], "geocode": None}) is None
    assert domain.place_from_outline_answer({"status": "not_found", "rows": [], "geocode": None}) is None


async def test_locate_stores_the_point_and_the_outline_it_lacked(store, goodearth, steward):
    _, npub = steward
    _office, prop = await _office_with_property(store, npub, address="4029 Case Street", town="Middlebury", state="VT")
    goodearth.connected.add(npub)
    goodearth.parcel = {"record_id": "124038", "parcel_id": "387-120-11531", "address": "4029 CASE STREET",
                        "geometry": OUTLINE}
    goodearth.geocode = {"lat": 44.0287, "lon": -73.0976, "matched_address": "4029 CASE ST, MIDDLEBURY, VT"}
    located = await domain.locate_property(store, goodearth, npub, prop["id"], npub)
    assert located["status"] == "located"
    stored = await store.get_row("properties", npub, prop["id"])
    assert stored["location"]["lat"] == 44.0287
    assert stored["location"]["source"] == "GoodEarth"
    assert stored["location"]["matched_address"] == "4029 CASE ST, MIDDLEBURY, VT"
    assert stored["location"]["located_at"].startswith("20")
    assert stored["geometry"] == OUTLINE
    payer, tool, args = goodearth.calls[-1]
    assert (payer, tool) == (npub, "parcel_outline")
    assert args["address"] == "4029 Case Street, Middlebury, VT"


async def test_locate_by_parcel_id_keeps_a_held_outline(store, goodearth, steward):
    _, npub = steward
    _office, prop = await _office_with_property(store, npub, parcel_id="387-120-11531", town="Middlebury")
    held = {**OUTLINE, "coordinates": [[[-72.0, 43.0], [-71.9, 43.0], [-71.9, 43.1], [-72.0, 43.0]]]}
    await store.upsert("properties", npub, {**prop, "geometry": held})
    goodearth.connected.add(npub)
    goodearth.parcel = {"record_id": "124038", "parcel_id": "387-120-11531", "address": "", "geometry": OUTLINE}
    await domain.locate_property(store, goodearth, npub, prop["id"], npub)
    stored = await store.get_row("properties", npub, prop["id"])
    assert stored["geometry"] == held
    assert stored["location"]["lat"] == pytest.approx(44.005)
    assert goodearth.calls[-1][2]["parcel_id"] == "387-120-11531"


async def test_locate_names_what_it_needs_and_what_it_could_not_place(store, goodearth, steward):
    _, npub = steward
    _office, bare = await _office_with_property(store, npub)
    goodearth.connected.add(npub)
    with pytest.raises(FolioError, match="street address, or a parcel id and town"):
        await domain.locate_property(store, goodearth, npub, bare["id"], npub)
    _office, prop = await _office_with_property(store, npub, address="1 Nowhere Lane", town="Middlebury", state="VT")
    missed = await domain.locate_property(store, goodearth, npub, prop["id"], npub)
    assert missed["status"] == "not_found"
    assert (await store.get_row("properties", npub, prop["id"]))["location"] is None


async def test_saving_a_public_parcel_locates_the_property(store, goodearth, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Ashcombe"))["office"]["id"]
    goodearth.connected.add(npub)
    goodearth.parcel = {"record_id": "124038", "source_id": "vt-vcgi", "parcel_id": "387-120-11531",
                        "address": "4029 CASE STREET", "geometry": OUTLINE}
    saved = await domain.save_property_from_parcel(
        store, npub, goodearth, npub, office_id=office, source_id="vt-vcgi", record_id="124038",
    )
    assert saved["property"]["location"]["source"] == "GoodEarth"
    assert saved["property"]["location"]["lon"] == pytest.approx(-73.095)


# --- HomeData ---------------------------------------------------------------


def test_snapshot_summary_counts_and_ranges_without_names():
    summary = summarize_snapshot(SNAPSHOT)
    assert summary["home"] == "Farmhouse"
    assert (summary["devices"], summary["reachable"], summary["unreachable"], summary["low_battery"]) == (3, 2, 1, 1)
    by_kind = {s["kind"]: s for s in summary["sensors"]}
    assert by_kind["temperature"] == {"kind": "temperature", "label": "Temperature", "count": 2,
                                      "min": 18.4, "max": 21.2, "unit": "°C"}
    assert by_kind["humidity"]["count"] == 1
    assert by_kind["contact"] == {"kind": "contact", "label": "Contact", "count": 1, "active": 1, "active_label": "open"}
    assert set(by_kind) == {"temperature", "humidity", "contact"}
    assert "Barn" not in str(summary)


def test_agent_presence_is_live_quiet_or_silent():
    now = datetime(2026, 12, 29, 12, 0, tzinfo=UTC)
    live = agent_presence({"newest_at": "2026-12-29T11:50:00Z", "typical_gap_seconds": 300, "snapshots": 12}, now)
    assert (live["state"], live["snapshots"]) == ("live", 12)
    quiet = agent_presence({"newest_at": "2026-12-29T09:00:00Z", "typical_gap_seconds": 300, "snapshots": 4}, now)
    assert quiet["state"] == "quiet"
    silent = agent_presence({"relays": [], "snapshots": 0, "times": [], "note": "no relay list"}, now)
    assert (silent["state"], silent["note"]) == ("silent", "no relay list")


def _publishing(homedata) -> None:
    homedata.status = {"relays": ["wss://relay.example"], "snapshots": 3, "typical_gap_seconds": 300,
                       "newest_at": datetime.now(UTC).replace(microsecond=0).isoformat()}
    homedata.snapshot = SNAPSHOT


async def test_property_lights_up_from_the_offices_homedata_agent(store, homedata, steward):
    _, npub = steward
    office, prop = await _office_with_property(store, npub)
    assert (await domain.property_home(store, homedata, npub, prop["id"], npub))["linked"] is False

    await domain.save_office_services(store, npub, office, homedata_agent="home-data-agent@tollbooth-dpyc.org")
    _publishing(homedata)
    unconnected = await domain.property_home(store, homedata, npub, prop["id"], npub)
    assert unconnected["linked"] is True
    assert unconnected["agent_npub"] == AGENT
    assert unconnected["presence"]["state"] == "live"
    assert (unconnected["summary"], unconnected["summary_error"]) == (None, "homedata_connect")
    assert homedata.calls[0] == ("", "agent_status", {"agent_npub": AGENT})

    homedata.connected.add(npub)
    not_owner = await domain.property_home(store, homedata, npub, prop["id"], npub)
    assert not_owner["summary_error"] == "homedata_refused"
    assert "not an owner" in not_owner["summary_message"]

    homedata.owners.add(npub)
    lit = await domain.property_home(store, homedata, npub, prop["id"], npub)
    assert lit["summary"]["devices"] == 3
    assert homedata.calls[-1] == (npub, "latest_snapshot", {"agent_npub": AGENT, "within_hours": 120})


async def test_a_silent_agent_is_not_read_and_another_property_is_not_lit(store, homedata, steward):
    _, npub = steward
    office, prop = await _office_with_property(store, npub)
    other = (await domain.save_property(store, npub, office_id=office, name="Lake cabin"))["property"]
    await domain.save_office_services(store, npub, office, homedata_agent=AGENT, homedata_property_id=prop["id"])
    homedata.connected.add(npub)
    silent = await domain.property_home(store, homedata, npub, prop["id"], npub)
    assert silent["presence"]["state"] == "silent"
    assert [c[1] for c in homedata.calls] == ["agent_status"]
    assert (await domain.property_home(store, homedata, npub, other["id"], npub))["linked"] is False


async def test_homedata_property_must_belong_to_the_office(store, steward):
    _, npub = steward
    office, _prop = await _office_with_property(store, npub)
    _elsewhere, foreign = await _office_with_property(store, npub)
    with pytest.raises(NotFound, match="not in this family office"):
        await domain.save_office_services(store, npub, office, homedata_property_id=foreign["id"])


async def test_services_status_resolves_and_answers(store, goodearth, homedata, steward):
    _, npub = steward
    office, _prop = await _office_with_property(store, npub)
    goodearth.connected.add(npub)
    endpoints: list[str] = []

    def goodearth_for(url: str):
        endpoints.append(url)
        return goodearth

    status = await domain.office_services_status(store, npub, office, caller=npub, goodearth_for=goodearth_for, homedata=homedata)
    assert status["goodearth"] == {"linked": False, "link": "", "npub": "", "endpoint": GOODEARTH_MCP_URL,
                                   "ok": True, "version": "test", "connected": True}
    assert status["homedata"]["linked"] is False
    assert status["homedata"]["ok"] is True
    assert status["homedata"]["connected"] is False
    assert status["homedata"]["homes"] == 0

    await domain.save_office_services(store, npub, office, goodearth_service="goodearth@tollbooth-dpyc.org",
                                      homedata_agent="home-data-agent@tollbooth-dpyc.org")
    _publishing(homedata)
    status = await domain.office_services_status(store, npub, office, caller=npub, goodearth_for=goodearth_for, homedata=homedata)
    assert (status["goodearth"]["npub"], status["goodearth"]["endpoint"]) == (OPERATOR, "https://goodearth-2.example/mcp")
    assert endpoints[-1] == "https://goodearth-2.example/mcp"
    assert status["homedata"]["ok"] is True
    assert status["homedata"]["presence"]["state"] == "live"
    assert status["homedata"]["connected"] is False

    homedata.unreachable = True
    await domain.save_office_services(store, npub, office, goodearth_service="nobody@tollbooth-dpyc.org")
    status = await domain.office_services_status(store, npub, office, caller=npub, goodearth_for=goodearth_for, homedata=homedata)
    assert status["goodearth"]["ok"] is False
    assert "no NIP-05 name" in status["goodearth"]["error"]
    assert status["homedata"]["linked"] is True
    assert status["homedata"]["link"] == "home-data-agent@tollbooth-dpyc.org"
    assert status["homedata"]["npub"] == AGENT
    assert status["homedata"]["ok"] is False
    assert status["homedata"]["error"] == "HomeData could not be reached. Try again shortly."


# --- the live peer client's error mapping -----------------------------------


class _FakeClient:
    def __init__(self, result) -> None:
        self.result = result
        self.called: list[tuple[str, dict]] = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_exc) -> None:
        return None

    async def call_tool(self, name: str, args: dict, raise_on_error: bool = True):
        self.called.append((name, args))
        return self.result


async def test_a_refused_peer_tool_carries_its_message(monkeypatch):
    refused = SimpleNamespace(is_error=True, structured_content=None, data=None,
                              content=[SimpleNamespace(text="this npub is not an owner of that home")])
    client = _FakeClient(refused)
    monkeypatch.setattr(peer, "service_client", lambda _url: client)
    with pytest.raises(HomeDataError, match="not an owner") as caught:
        await peer.post_tool(HOMEDATA, "", "latest_snapshot", {"agent_npub": AGENT})
    assert caught.value.code == "homedata_refused"
    assert client.called == [("homedata_latest_snapshot", {"agent_npub": AGENT})]

    client.result = SimpleNamespace(is_error=False, structured_content={"snapshots": 2}, data=None, content=[])
    assert await peer.post_tool(HOMEDATA, "", "agent_status", {}) == {"snapshots": 2}
