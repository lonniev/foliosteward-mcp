"""FieldData weather, unreachable errors, and signed HomeKit snapshots."""

from __future__ import annotations

import json

import pytest
from pynostr.key import PrivateKey

from foliosteward_mcp import domain
from foliosteward_mcp.devices import alerts_for, ingest_snapshot, parse_snapshot
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.fielddata import FieldDataError
from tests.helpers import sign_event


async def _property(store, npub: str) -> tuple[str, str]:
    office = (await domain.save_office(store, npub, name="Ashcombe", short="Ashcombe", principal="P", place="UK"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Bibury Stone Manor", image_ref="/images/houses.jpg"))["property"]
    return office, prop["id"]


async def test_property_weather_reads_linked_fielddata_station(store, fielddata, steward):
    _, npub = steward
    _office, property_id = await _property(store, npub)
    fielddata.connected.add(npub)
    await domain.link_station(store, npub, property_id, "station-1", "Manor mast")
    weather = await domain.property_weather(store, fielddata, npub, property_id)
    assert weather["success"] is True
    assert weather["source"] == "FieldData"
    assert weather["readings"][0]["sensor_kind"] == "air_temperature"


async def test_fielddata_unreachable_is_a_clean_error(store, fielddata, steward):
    _, npub = steward
    _office, property_id = await _property(store, npub)
    fielddata.connected.add(npub)
    fielddata.unreachable = True
    await domain.link_station(store, npub, property_id, "station-1", "Manor mast")
    with pytest.raises(FieldDataError, match="could not be reached"):
        await domain.property_weather(store, fielddata, npub, property_id)


async def test_snapshot_requires_authorized_signed_bridge(store, steward):
    _, npub = steward
    office, property_id = await _property(store, npub)
    bridge = PrivateKey()
    bridge_npub = bridge.public_key.bech32()
    snapshot = {
        "kind": "home_snapshot",
        "property_id": property_id,
        "devices": [
            {"accessory": "Hall sensor", "room": "Hall", "type": "contact", "reachable": False, "state": {"open": True, "battery": 9}},
            {"accessory": "Front camera", "room": "Drive", "type": "camera", "reachable": True, "state": {"feed": "rtsp://secret"}},
            {"accessory": "Gate", "room": "Gate", "type": "lock", "reachable": True, "state": {"locked": True, "lock_code": "9999"}},
        ],
    }
    event = sign_event(bridge, json.dumps(snapshot))
    with pytest.raises(FolioError, match="not an authorized"):
        await ingest_snapshot(store, steward=npub, office_id=office, bridge_npub=bridge_npub, snapshot=snapshot, event=event)
    await domain.authorize_bridge(store, npub, office, bridge_npub)
    result = await ingest_snapshot(
        store, steward=npub, office_id=office, bridge_npub=bridge_npub, snapshot=snapshot, event=event,
    )
    assert result["accepted"] == 2
    devices = await store.list_rows("devices", npub, office_id=office, limit=20, offset=0)
    blob = json.dumps(devices)
    assert "9999" not in blob
    assert "rtsp://" not in blob
    alerts = alerts_for(devices["rows"])
    reasons = {reason for alert in alerts for reason in alert["reasons"]}
    assert {"offline", "low_battery", "open"} <= reasons


def test_snapshot_parser_drops_camera_and_codes():
    parsed = parse_snapshot({
        "property_id": "prp-1",
        "devices": [
            {"accessory": "Leak", "type": "leak", "state": {"leak": True, "alarm_code": "1111"}},
        ],
    })
    assert parsed["devices"][0]["state"] == {"leak": True}
