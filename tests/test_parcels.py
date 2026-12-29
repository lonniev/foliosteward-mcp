"""Public parcel lookup, Addison County VT fixtures, refresh, and GoodEarth plots."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import pytest

from foliosteward_mcp import domain
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.goodearth import GoodEarthNotConnected
from foliosteward_mcp.parcels.httputil import configure_get_json
from foliosteward_mcp.parcels.lookup import lookup_parcel, parse_description

FIXTURES = Path(__file__).parent / "fixtures" / "parcels"


def _load(name: str) -> Any:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def _params(params: dict[str, Any] | None) -> dict[str, str]:
    return {str(k): str(v) for k, v in (params or {}).items()}


async def fixture_get_json(url: str, params: dict[str, Any] | None = None) -> Any:
    parsed = urlparse(url)
    query = _params(params)
    host = parsed.netloc
    path = parsed.path

    if "geocoding.geo.census.gov" in host:
        address = (query.get("address") or "").lower()
        if "coordinates" in path:
            return _load("census_addison_county_reverse.json")
        if "4029 case" in address:
            return _load("census_middlebury_vt.json")
        if "xyzzy" in address or "not a real" in address:
            return _load("census_nomatch.json")
        if "baldwin" in address:
            return _load("census_baldwin_montpelier.json")
        return _load("census_nomatch.json")

    if "FS_VCGI_VTPARCELS" in path or "FS_VCGI_VTPARCELS" in url:
        where = query.get("where") or ""
        offset = query.get("resultOffset") or "0"
        if "NO-SUCH" in where:
            return _load("vt_empty.geojson")
        if "387-120-11531" in where or "38712011531" in where or "124038" in where:
            return _load("vt_addison_span.geojson")
        if "4029 CASE" in where.upper():
            return _load("vt_addison_address.geojson")
        if "WATSON" in where.upper():
            return _load("vt_addison_owner.geojson")
        if query.get("geometry"):
            geom = json.loads(query["geometry"])
            # Interior point of the Addison fixture parcel.
            if abs(float(geom.get("x", 0)) + 73.0979) < 0.01:
                return _load("vt_addison_interior_point.geojson")
            return _load("vt_addison_point.geojson")
        if "MIDDLEBURY" in where and "PROPTYPE" in where and "LIKE" not in where and "SPAN" not in where:
            return _load("vt_addison_page1.geojson" if offset == "2" else "vt_addison_page0.geojson")
        return _load("vt_empty.geojson")

    if "PTTR" in path or "PTTR" in url:
        return _load("vt_addison_pttr.json")

    if "CAD_ParcelMosaic" in path and path.rstrip("/").endswith("/3/query"):
        return _load("nh_cama_concord.json")
    if "CAD_ParcelMosaic" in path:
        return _load("nh_concord.geojson")
    if "MassachusettsPropertyTaxParcels" in path and "/4/" in path:
        return _load("ma_assess.json")
    if "MassachusettsPropertyTaxParcels" in path:
        return _load("ma_poly.json")
    if "Maine_Parcels_Organized_Towns" in path and "/9/" in path:
        return _load("me_adb.json")
    if "Maine_Parcels_Organized_Towns" in path:
        return _load("me_augusta.geojson")
    if "Connecticut_CAMA" in path:
        return _load("ct_hartford.geojson")
    if "NYS_Tax_Parcels" in path:
        return _load("ny_albany.geojson")
    if "NC1Map_Parcels" in path:
        return _load("nc_raleigh.geojson")
    if "Florida_Statewide_Cadastral" in path:
        return _load("fl_one.geojson")
    if "Wisconsin_Statewide_Parcels" in path:
        return _load("wi_madison.geojson")
    if "Current_Parcels" in path:
        return _load("wa_olympia.geojson")
    raise AssertionError(f"unexpected fixture URL {url} {query}")


@pytest.fixture
def parcel_http():
    configure_get_json(fixture_get_json)
    yield
    configure_get_json(None)


def test_parse_addison_span_and_address():
    span = parse_description("387-120-11531, Middlebury, VT")
    assert span["state"] == "VT"
    assert span["span"] == "387-120-11531"
    address = parse_description("4029 Case Street, Middlebury, VT")
    assert address["kind"] == "address"
    assert address["state"] == "VT"


async def test_addison_county_span_lookup_returns_grand_list_geometry_and_deed(parcel_http):
    result = await lookup_parcel("SPAN 387-120-11531, Middlebury, VT", limit=5, offset=0)
    assert result["status"] == "ok"
    assert result["total"] >= 1
    row = result["rows"][0]
    assert row["parcel_id"] == "387-120-11531"
    assert row["town"] == "MIDDLEBURY"
    assert row["county"] == "Addison County"
    assert row["state"] == "VT"
    assert row["acreage"] == 2
    assert row["assessed_total"] == 234200
    assert row["assessed_year"] == 2025
    assert row["owner"] == "WATSON JOSHUA L"
    assert row["address"] == "4029 CASE STREET"
    assert row["deed_book"] == "318"
    assert row["deed_page"] == "456"
    assert row["geometry"]["type"] == "Polygon"
    assert row["geometry"]["coordinates"][0][0][0] < -73
    sources = {item["source_name"] for item in row["provenance"]}
    assert "Vermont VCGI statewide parcels" in sources
    assert row["retrieved_at"]


async def test_addison_address_lookup_uses_census_and_vcgi(parcel_http):
    result = await lookup_parcel("4029 Case Street, Middlebury, VT")
    assert result["success"] is True
    assert result["geocode"]["county"] == "Addison County"
    assert result["rows"][0]["parcel_id"] == "387-120-11531"


async def test_lookup_not_found_and_no_source_are_plain_outcomes(parcel_http):
    missing = await lookup_parcel("SPAN NO-SUCH, Middlebury, VT")
    assert missing["status"] == "not_found"
    assert "No public parcel matched" in missing["message"]
    rhode = await lookup_parcel("12 Main Street, Newport, RI")
    assert rhode["status"] == "no_source"
    assert "Rhode Island" in rhode["message"]
    nowhere = await lookup_parcel("not a real address xyzzy 99999")
    assert nowhere["status"] in {"need_place", "not_found"}


async def test_lookup_honors_limit_and_offset(parcel_http):
    first = await lookup_parcel("Middlebury, VT parcels", limit=2, offset=0)
    # owner/town path: description without a leading number is owner-like unless town is parsed.
    page = await lookup_parcel("WATSON JOSHUA, Middlebury, VT", limit=2, offset=0)
    assert page["limit"] == 2
    assert page["offset"] == 0
    assert len(page["rows"]) <= 2
    assert first["limit"] == 2


async def test_save_refresh_keeps_steward_values_and_offers_goodearth(store, parcel_http, steward, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt", short="VanZandt", principal="P", place="VT"))["office"]["id"]
    estate = (await domain.save_estate(store, npub, office_id=office, name="VanZandt Family Estate"))["estate"]["id"]
    lookup = await lookup_parcel("387-120-11531, Middlebury, VT")
    candidate = lookup["rows"][0]
    saved = await domain.save_property_from_parcel(
        store, npub, office_id=office, estate_id=estate,
        source_id=candidate["source_id"], record_id=candidate["record_id"],
        name="Case Street parcel",
    )
    prop = saved["property"]
    assert prop["parcel_id"] == "387-120-11531"
    assert prop["acreage"] == 2
    assert prop["geometry"]["type"] == "Polygon"
    assert saved["goodearth_offer"]["action"] == "create_goodearth_plot"
    assert prop.get("goodearth_plot_id") in ("", None)

    edited = await domain.save_property(
        store, npub, office_id=office, estate_id=estate, property_id=prop["id"],
        name="Case Street parcel", address="Steward address",
    )
    assert edited["property"]["address"] == "Steward address"
    refreshed = await domain.refresh_property_record(store, npub, prop["id"])
    assert refreshed["property"]["address"] == "Steward address"
    assert "address" in refreshed["kept_steward_fields"]
    assert refreshed["property"]["assessed_total"] == 234200

    with pytest.raises(GoodEarthNotConnected):
        await domain.create_goodearth_plot(store, goodearth, npub, prop["id"])
    goodearth.connected.add(npub)
    plotted = await domain.create_goodearth_plot(store, goodearth, npub, prop["id"])
    assert plotted["plot_id"]
    assert plotted["property"]["goodearth_plot_id"] == plotted["plot_id"]
    assert goodearth.plots[0]["geometry"]["type"] == "Polygon"


async def test_create_plot_requires_geometry(store, steward, goodearth):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Ashcombe", short="Ashcombe", principal="P", place="UK"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="No bounds"))["property"]
    goodearth.connected.add(npub)
    with pytest.raises(FolioError, match="boundary"):
        await domain.create_goodearth_plot(store, goodearth, npub, prop["id"])
