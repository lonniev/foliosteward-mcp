"""A service record keeps what an invoice states, and the asset shows its newest reading."""

from __future__ import annotations

import re

import pytest

from foliosteward_mcp import catalog, descriptors, domain, server, servicing, vault
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref, parse_ref


@pytest.fixture
async def shop(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Ashcombe", short="Ash", principal="P", place="Cotswolds"))["office"]["id"]
    asset = (await domain.save_asset(store, npub, office_id=office, name="Field jeep", category="auto"))["asset"]
    vendor = (await domain.save_vendor(store, npub, office_id=office, name="Village Garage"))["vendor"]
    return npub, office, format_ref("asset", office, asset["id"]), vendor["id"], asset


async def test_a_service_record_keeps_what_the_invoice_states(store, shop):
    npub, office, ref, vendor, asset = shop
    document = (await vault.save_document(store, npub, office_id=office, filename="a.jpg", title="Invoice", category="invoice", subject_ref=ref))["document"]
    base = {"office_id": office, "subject_ref": ref, "vendor_id": vendor}
    saved = (await servicing.save_service_record(
        store, npub, **base, title="Brakes", serviced_on="2026-09-02", reference="RO-7", billing="Pre-Invoice",
        usage_reading=41000, usage_unit="Miles", document_id=document["id"],
        items=[{"title": "Pads", "kind": "repair", "outcome": "done", "amount_usd": "228.32"}, {"title": "Battery", "kind": "diagnosis"}],
    ))["service_record"]
    assert saved["total_usd"] is None and saved["billing"] == "pre_invoice" and saved["vendor_name"] == "Village Garage"
    assert [(i["outcome"], i["amount_usd"]) for i in saved["items"]] == [("done", 228.32), ("not_stated", None)]

    # An update keeps what it does not name.
    later = (await servicing.save_service_record(store, npub, office_id=office, service_id=saved["id"], total_usd=0))["service_record"]
    assert later["total_usd"] == 0 and later["items"] == saved["items"] and later["usage_reading"] == 41000

    await servicing.save_service_record(store, npub, **base, title="Wash", serviced_on="2026-10-01")
    page = descriptors.light_page("service_records", await servicing.list_service_records(store, npub, office_id=office, subject_ref=ref))
    assert [row["title"] for row in page["rows"]] == ["Wash", "Brakes"]
    assert parse_ref(page["rows"][1]["ref"])["table"] == "service_records"
    shown = await domain.attach_subject_picture(store, npub, "assets", asset)
    assert shown["last_service"]["title"] == "Wash"
    assert shown["latest_usage"] == {"reading": 41000, "unit": "miles", "read_on": "2026-09-02", "service_id": saved["id"]}

    with pytest.raises(FolioError, match="service_id"):
        await servicing.save_service_record(store, npub, **base, title="Again", serviced_on="2026-09-02", reference="RO-7")
    assert (await servicing.delete_service_record(store, npub, saved["id"]))["success"]


@pytest.mark.parametrize("bad", [
    {"title": ""}, {"serviced_on": "09/02/26"}, {"usage_reading": 5}, {"usage_unit": "miles"}, {"billing": "maybe"},
    {"vendor_id": "vnd-none"}, {"document_id": "doc-none"}, {"service_id": "svc-none"}, {"total_usd": -1},
    {"items": [{"kind": "repair"}]}, {"items": [{"title": "x", "phone": "1"}]}, {"items": [{"title": "x", "amount_usd": "lots"}]}, {"items": "{"},
])
async def test_a_service_record_refuses_what_it_cannot_keep(store, shop, bad):
    npub, office, ref, *_ = shop
    with pytest.raises(FolioError):
        await servicing.save_service_record(store, npub, **{"office_id": office, "subject_ref": ref, "title": "t", "serviced_on": "2026-09-02", **bad})


async def test_deleting_a_property_takes_its_service_records(store, shop):
    npub, office, *_ = shop
    prop = (await domain.save_property(store, npub, office_id=office, name="Barn"))["property"]
    await servicing.save_service_record(store, npub, office_id=office, subject_ref=format_ref("property", office, prop["id"]), title="Roof", serviced_on="2026-09-02")
    await domain.delete_property(store, npub, prop["id"])
    assert (await servicing.list_service_records(store, npub, office_id=office))["total"] == 0


async def test_the_invoice_playbook_names_only_real_tools():
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", catalog.get_playbook("service-from-invoice")["body"]))
    live = {tool.name for tool in await server.mcp.list_tools()}
    assert "foliosteward_save_service_record" in named <= live
