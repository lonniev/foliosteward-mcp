"""Holding tags: normalize, migrate legacy kinds, and filter with pagination."""

from __future__ import annotations

import pytest

from foliosteward_mcp import domain
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.store import MemoryStore
from foliosteward_mcp.tags import derive_tags, parse_tags, tag_key, tags_match


async def _office(store: MemoryStore, npub: str) -> str:
    saved = await domain.save_office(
        store, npub, name="Ashcombe", short="Ash", principal="Principal", place="Cotswolds"
    )
    return saved["office"]["id"]


def test_tag_normalization_is_case_insensitive_and_strips_hashes():
    assert parse_tags("#Property, property,  Fine   art") == ["Property", "Fine art"]
    assert tag_key("#Yacht") == "yacht"
    with pytest.raises(FolioError, match="tag"):
        parse_tags("bad/tag")


def test_legacy_kinds_derive_initial_tags():
    assert derive_tags("properties", {"name": "Primary Residence"}) == ["Property"]
    assert derive_tags("assets", {"category": "yacht"}) == ["Yacht"]
    assert derive_tags("assets", {"category": "fine_art"}) == ["Fine art"]
    assert derive_tags("assets", {"category": "real_estate"}) == ["Real estate"]
    assert derive_tags("assets", {"tags": ["Vehicle"], "category": "auto"}) == ["Vehicle"]


def test_match_all_and_any():
    held = ["Property", "House"]
    assert tags_match(held, ["property", "house"], "all")
    assert not tags_match(held, ["Property", "Yacht"], "all")
    assert tags_match(held, ["Yacht", "House"], "any")
    assert tags_match(held, [], "all")


async def test_save_maps_legacy_category_and_keeps_the_field(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    yacht = (await domain.save_asset(store, npub, office_id=office, tags="Yacht", name="Harbor launch"))["asset"]
    assert yacht["category"] == "yacht"
    assert yacht["tags"] == ["Yacht"]
    tagged = (
        await domain.save_asset(
            store, npub, office_id=office, name="Field jeep", tags="#Vehicle, auto",
        )
    )["asset"]
    assert tagged["tags"] == ["Vehicle", "auto"]
    assert tagged["category"] == "auto"
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    assert prop["tags"] == ["Property"]
    kept = (
        await domain.save_property(
            store, npub, office_id=office, name="Primary Residence", property_id=prop["id"], tags="Property, House",
        )
    )["property"]
    assert kept["tags"] == ["Property", "House"]


async def test_list_reads_unmigrated_rows_without_rewriting_them(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    await store.upsert("properties", npub, {
        "id": "prp-legacy",
        "office_id": office,
        "name": "Primary Residence",
    })
    await store.upsert("assets", npub, {
        "id": "ast-legacy",
        "office_id": office,
        "category": "yacht",
        "name": "Harbor launch",
        "image_ref": "",
        "payload": {},
    })
    properties = await domain.list_collection(store, "properties", npub, office_id=office, limit=20, offset=0)
    assets = await domain.list_collection(store, "assets", npub, office_id=office, limit=20, offset=0)
    assert properties["rows"][0]["tags"] == ["Property"]
    assert assets["rows"][0]["tags"] == ["Yacht"]
    raw_property = await store.get_row("properties", npub, "prp-legacy")
    raw_asset = await store.get_row("assets", npub, "ast-legacy")
    assert raw_property.get("tags") in (None, [])
    assert raw_asset.get("tags") in (None, [])
    assert raw_asset["category"] == "yacht"
    assert {item["tag"] for item in properties["tags_in_use"]} == {"Property"}
    assert {item["tag"] for item in assets["tags_in_use"]} == {"Yacht"}


async def test_tag_filter_all_any_and_pagination(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    await domain.save_asset(store, npub, office_id=office, name="Launch", tags="Yacht, Vehicle")
    await domain.save_asset(store, npub, office_id=office, name="Chase boat", tags="Yacht, Vehicle")
    await domain.save_asset(store, npub, office_id=office, name="Tender", tags="Boat, Vehicle")
    await domain.save_asset(store, npub, office_id=office, name="Jeep", tags="Auto, Vehicle")
    await store.upsert("assets", npub, {"id": "ast-old", "office_id": office, "category": "yacht", "name": "Legacy yacht"})
    all_vehicle_yacht = await domain.list_collection(
        store, "assets", npub, office_id=office, limit=1, offset=0,
        filters={"tags": "Vehicle, Yacht", "match": "all"},
    )
    assert all_vehicle_yacht["total"] == 2
    assert len(all_vehicle_yacht["rows"]) == 1
    rest = await domain.list_collection(
        store, "assets", npub, office_id=office, limit=1, offset=1,
        filters={"tags": "Vehicle, Yacht", "match": "all"},
    )
    assert rest["total"] == 2
    assert rest["rows"][0]["id"] != all_vehicle_yacht["rows"][0]["id"]
    any_boat_auto = await domain.list_collection(
        store, "assets", npub, office_id=office, limit=20, offset=0,
        filters={"tags": "Boat, Auto", "match": "any"},
    )
    assert {row["name"] for row in any_boat_auto["rows"]} == {"Tender", "Jeep"}
    legacy = await domain.list_collection(
        store, "assets", npub, office_id=office, limit=20, offset=0, filters={"tags": "Yacht"},
    )
    assert {row["name"] for row in legacy["rows"]} == {"Launch", "Chase boat", "Legacy yacht"}
    counts = {item["tag"]: item["count"] for item in legacy["tags_in_use"]}
    assert counts["Vehicle"] == 4
    assert counts["Yacht"] == 3


async def test_a_new_asset_may_have_no_tags_but_must_say_so(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    bare = (await domain.save_asset(store, npub, office_id=office, name="Crate", tags=""))["asset"]
    assert (bare["tags"], bare["category"]) == ([], "asset")
    with pytest.raises(FolioError, match="tags"):
        await domain.save_asset(store, npub, office_id=office, name="Crate")


async def test_property_tag_filter_includes_legacy_property_kind(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    await store.upsert("properties", npub, {
        "id": "prp-home",
        "office_id": office,
        "name": "Primary Residence",
    })
    await domain.save_property(store, npub, office_id=office, name="Barn", tags="Property, Farm")
    page = await domain.list_collection(
        store, "properties", npub, office_id=office, limit=20, offset=0, filters={"tags": "Property"},
    )
    assert page["total"] == 2
    farm = await domain.list_collection(
        store, "properties", npub, office_id=office, limit=20, offset=0, filters={"tags": "Farm"},
    )
    assert farm["total"] == 1
    assert farm["rows"][0]["name"] == "Barn"
