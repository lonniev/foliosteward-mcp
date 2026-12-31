"""Edit-property save: vault document tool argument order, blank optional npubs, photo attach."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

from foliosteward_mcp import access, domain, server
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref
from foliosteward_mcp.store import MemoryStore
from foliosteward_mcp.validate import optional_npub
from tests.memory_groups import MemoryGroupStore

INVITE_NONCE = "quiet-fern-22"


@pytest.fixture(autouse=True)
def operator_key(monkeypatch):
    key = PrivateKey()
    monkeypatch.setenv("TOLLBOOTH_NOSTR_OPERATOR_NSEC", key.nsec)
    server.runtime._nsec = None
    server.runtime._operator_npub = None
    server.runtime._operator_pubkey_hex = None
    yield key
    server.runtime._nsec = None
    server.runtime._operator_npub = None
    server.runtime._operator_pubkey_hex = None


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
        return {"success": True, "nonce": INVITE_NONCE}

    async def _collected(*_args, **_kwargs):
        return ApprovalReply(payload={"confirm": "ok"}, patron_sig="ab" * 64, patron_event_id="seal-1", popped=1)

    monkeypatch.setattr("tollbooth.tools.teams.send_approval_request", _sent)
    monkeypatch.setattr("tollbooth.tools.teams.collect_signed_approval", _collected)
    yield memory


def _person() -> tuple[PrivateKey, str]:
    key = PrivateKey()
    return key, key.public_key.bech32()


async def _call(tool_name: str, **arguments):
    tool = await server.mcp.get_tool(f"foliosteward_{tool_name}")
    assert tool is not None
    fn = getattr(tool.fn, "__wrapped__", tool.fn)
    return await fn(**arguments)


async def _office(store: MemoryStore, npub: str) -> str:
    saved = await access.save_office(server.runtime, store, npub, name="Ashcombe", short="Ash")
    return saved["office"]["id"]


def test_optional_npub_blank_passes_and_present_value_is_checked():
    assert optional_npub("", field="stakeholder npub") == ""
    assert optional_npub(None, field="contact npub") == ""
    key = PrivateKey()
    assert optional_npub(key.public_key.bech32(), field="stakeholder npub") == key.public_key.bech32()
    with pytest.raises(FolioError, match="stakeholder npub"):
        optional_npub("not-an-npub", field="stakeholder npub")


async def test_blank_stakeholder_npub_saves(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    saved = await domain.save_stakeholder(
        store, npub, office_id=office, subject_ref=format_ref("property", office, prop["id"]),
        name="Family owner", role="owner", stakeholder_npub="",
    )
    assert saved["success"] is True
    assert saved["stakeholder"]["npub"] == ""


async def test_save_document_tool_creates_a_property_photo(store, groups):
    _, owner = _person()
    office_id = await _office(store, owner)
    prop = (await _call("save_property", npub=owner, office_id=office_id, name="Primary Residence"))["property"]
    saved = await _call(
        "save_document",
        npub=owner,
        office_id=office_id,
        subject_ref=format_ref("property", office_id, prop["id"]),
        title="Primary Residence photo",
        filename="att.MoQ_photo.jpeg",
        category="photo",
        folder_path="/Properties/Primary Residence",
        mime_type="image/jpeg",
    )
    assert saved["success"] is True, saved
    doc = saved["document"]
    assert doc["category"] == "photo"
    assert doc["r2_key"].startswith(f"{owner}/{office_id}/{doc['id']}/")
    attached = await _call(
        "save_property",
        npub=owner,
        office_id=office_id,
        name="Primary Residence",
        property_id=prop["id"],
        display_photo_document_id=doc["id"],
        assessed_total=774100,
    )
    assert attached["success"] is True, attached
    assert attached["property"]["display_photo_document_id"] == doc["id"]
    assert attached["property"]["assessed_total"] == 774100


async def test_save_document_tool_refuses_a_blank_caller(store, groups):
    _, owner = _person()
    office_id = await _office(store, owner)
    with pytest.raises(FolioError):
        await _call(
            "save_document",
            npub="",
            office_id=office_id,
            title="Photo",
            filename="front.jpg",
            category="photo",
        )


async def test_office_owner_rejects_an_npub_passed_as_office_id(store, groups):
    _, owner = _person()
    office_id = await _office(store, owner)
    with pytest.raises(FolioError, match="office_id"):
        await access.office_owner(server.runtime, store, owner, office_id)
    found = await access.office_owner(server.runtime, store, office_id, owner)
    assert found == owner


SCREENSHOT_BOUNDARY = """Primary Residence, 205 Ridgeline Road, Panton, VT — Vermont VCGI parcel SPAN 462-146-10253.
Beginning at the southeast corner, thence clockwise (true north):
1. S 73°48' W (azimuth 253.8°), 1,420.6 ft along the south line to the southwest corner;
2. N 7°14' E (azimuth 7.2°), 734.4 ft along the west line;
3. N 12°19' E (azimuth 12.3°), 62.1 ft to the northwest corner;
4. N 82°02' E (azimuth 82.0°), 1,503.4 ft along the north line to the northeast corner;
5. S 10°32' W (azimuth 190.5°), 184.7 ft along the east line;
6. S 29°25' W (azimuth 209.4°), 315.8 ft;
7. S 16°02' W (azimuth 196.0°), 150.3 ft to the southeast corner, the point of beginning.
Perimeter 4,371.6 ft. Listed acreage 21.8 acres; acreage computed from the polygon 21.80 acres.
Caveat: derived from the Vermont VCGI public GIS parcel polygon, not a surveyed deed description. Nearly collinear GIS vertices were combined into single courses."""

SCREENSHOT_NOTES = (
    "2025 Vermont VCGI grand list assessment: land $228,100, improvements $546,000, "
    "total $774,100. No public Zillow sale Zestimate available."
)


async def test_screenshot_property_values_save_and_link(store, groups, goodearth):
    _, owner = _person()
    goodearth.connected.add(owner)
    goodearth.plots.append({"block_id": "map-mtgjwprp", "name": "Primary Residence"})
    office_id = await _office(store, owner)
    created = await _call(
        "save_property",
        npub=owner,
        office_id=office_id,
        name="Primary Residence",
        address="205 RIDGELINE ROAD",
        town="PANTON",
        county="Addison County",
        state="VT",
        parcel_id="462-146-10253",
        acreage=21.8,
        land_use="R2",
        owner_name="VANZANDT III LONNIE L",
        assessed_land=228100,
        assessed_improvements=546000,
        assessed_total=774100,
        assessed_year=2025,
        boundary_description=SCREENSHOT_BOUNDARY,
        notes=SCREENSHOT_NOTES,
        tags="Property",
    )
    assert created["success"] is True, created
    prop = created["property"]
    linked_plot = await _call(
        "link_goodearth_plot",
        npub=owner,
        office_id=office_id,
        property_id=prop["id"],
        goodearth_plot_id="map-mtgjwprp",
    )
    assert linked_plot["success"] is True, linked_plot
    linked_home = await _call(
        "link_residence_home",
        npub=owner,
        property_id=prop["id"],
        home_id="2b7723d4-1905-44b2-b7fa-a91fd2a40330",
    )
    assert linked_home["success"] is True, linked_home
    linked_station = await _call(
        "link_property_station",
        npub=owner,
        property_id=prop["id"],
        station_id="ec6d3180-df8b-5d66-9ec4-1fd715563bf3",
        station_name="TheDellie",
    )
    assert linked_station["success"] is True, linked_station
    saved = await _call(
        "save_property",
        npub=owner,
        office_id=office_id,
        property_id=prop["id"],
        name="Primary Residence",
        address="205 RIDGELINE ROAD",
        town="PANTON",
        county="Addison County",
        state="VT",
        parcel_id="462-146-10253",
        acreage=21.8,
        land_use="R2",
        owner_name="VANZANDT III LONNIE L",
        assessed_land=228100,
        assessed_improvements=546000,
        assessed_total=774100,
        assessed_year=2025,
        boundary_description=SCREENSHOT_BOUNDARY,
        notes=SCREENSHOT_NOTES,
        tags="Property",
    )
    assert saved["success"] is True, saved
    row = saved["property"]
    assert row["boundary_description"] == SCREENSHOT_BOUNDARY
    assert row["notes"] == SCREENSHOT_NOTES
    stored = await store.get_row("properties", owner, prop["id"])
    assert stored["goodearth_plot_id"] == "map-mtgjwprp"
    assert stored["homedata_home_id"] == "2b7723d4-1905-44b2-b7fa-a91fd2a40330"
    assert stored["fielddata_station_id"] == "ec6d3180-df8b-5d66-9ec4-1fd715563bf3"
    assert stored["fielddata_station_name"] == "TheDellie"
    assert len(SCREENSHOT_BOUNDARY) < 2000


async def test_overlong_boundary_is_refused_with_a_clear_limit(store, groups):
    _, owner = _person()
    office_id = await _office(store, owner)
    prop = (await _call("save_property", npub=owner, office_id=office_id, name="Primary Residence"))["property"]
    with pytest.raises(FolioError, match="boundary_description must be at most 2000 characters"):
        await _call(
            "save_property",
            npub=owner,
            office_id=office_id,
            property_id=prop["id"],
            name="Primary Residence",
            boundary_description="x" * 2001,
        )
