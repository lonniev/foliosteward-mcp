"""An asset keeps its purchase, and a policy keeps what it covers."""

from __future__ import annotations

import re

import pytest

from foliosteward_mcp import catalog, descriptors, domain, policies, reporting, server
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref, parse_ref


@pytest.fixture
async def farm(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Ashcombe", short="Ash", principal="P", place="Cotswolds"))["office"]["id"]
    dealer = (await domain.save_vendor(store, npub, office_id=office, name="Village Tractors"))["vendor"]["id"]
    tractor = (await domain.save_asset(
        store, npub, office_id=office, name="Tractor", tags="tractor", purchased_on="2018-08-29",
        purchase_price_usd="18,000", seller_vendor_id=dealer,
    ))["asset"]
    mower = (await domain.save_asset(store, npub, office_id=office, name="Mower", tags="implement"))["asset"]
    return npub, office, tractor, mower


def _policy(office: str, *refs: str, **extra):
    return {
        "office_id": office, "policy_number": "P-1", "carrier": "Sample Mutual", "coverage": "Physical Damage",
        "effective_on": "2026-01-27", "expires_on": "2027-01-27",
        "covers": [{"subject_ref": ref, "limit_usd": 1500} for ref in refs], **extra,
    }


async def test_an_asset_keeps_its_purchase(store, farm):
    npub, office, tractor, _ = farm
    assert (tractor["purchased_on"], tractor["purchase_price_usd"], tractor["seller_name"]) == ("2018-08-29", 18000, "Village Tractors")
    # An update keeps what it does not name, and a blank clears.
    kept = (await domain.save_asset(store, npub, office_id=office, asset_id=tractor["id"], name="Tractor", purchase_price_usd=""))["asset"]
    assert kept["purchased_on"] == "2018-08-29" and kept["purchase_price_usd"] is None


async def test_a_policy_shows_on_all_it_covers_until_it_ends(store, farm, monkeypatch):
    npub, office, tractor, mower = farm
    refs = [format_ref("asset", office, row["id"]) for row in (tractor, mower)]
    monkeypatch.setattr(policies, "_today", lambda: "2027-01-26")
    monkeypatch.setattr(domain, "_today", lambda: "2027-01-26")
    monkeypatch.setattr(reporting, "_today", lambda: "2027-01-26")
    saved = (await policies.save_policy(store, npub, **_policy(office, *refs, other_limits=[{"label": "Transport", "amount_usd": 1000}])))["policy"]
    assert saved["coverage"] == "physical_damage" and saved["premium_usd"] is None
    later = (await policies.save_policy(store, npub, office_id=office, policy_id=saved["id"], premium_usd=562))["policy"]
    assert later["covers"] == saved["covers"] and later["other_limits"] == saved["other_limits"] and later["premium_usd"] == 562

    page = descriptors.light_page("policies", await policies.list_policies(store, npub, office_id=office, subject_ref=refs[1], expiring_within_days=5))
    assert page["rows"][0]["name"] == "P-1" and parse_ref(page["rows"][0]["ref"])["table"] == "policies"
    shown = await domain.attach_subject_picture(store, npub, "assets", mower)
    assert shown["policies"][0]["expires_on"] == "2027-01-27"
    schedule = (await reporting.insurance_schedule(store, npub, office_id=office))["rows"]
    assert {(row["name"], row["renewal"], row["limit_usd"]) for row in schedule} == {("Tractor", "2027-01-27", 1500), ("Mower", "2027-01-27", 1500)}

    with pytest.raises(FolioError, match="policy_id"):
        await policies.save_policy(store, npub, **_policy(office, *refs))
    await policies.save_policy(store, npub, **_policy(office, refs[0], effective_on="2027-01-27", expires_on="2028-01-27"))

    # Cover ends as the last date begins.
    monkeypatch.setattr(policies, "_today", lambda: "2027-01-27")
    assert (await policies.list_policies(store, npub, office_id=office))["total"] == 1
    assert (await policies.list_policies(store, npub, office_id=office, include_expired=True))["total"] == 2
    assert (await policies.delete_policy(store, npub, saved["id"]))["success"]


@pytest.mark.parametrize("bad", [
    {"covers": []}, {"covers": [{"label": "x"}]}, {"covers": "{"}, {"policy_number": ""}, {"carrier": ""}, {"coverage": "maybe"},
    {"expires_on": "2026-01-27"}, {"expires_on": "01/27/2027"}, {"premium_usd": -1}, {"vendor_id": "vnd-none"}, {"document_id": "doc-none"},
    {"other_limits": [{"amount_usd": 5}]}, {"other_limits": [{"label": "x", "phone": "1"}]}, {"policy_id": "pol-none"},
])
async def test_a_policy_refuses_what_it_cannot_keep(store, farm, bad):
    npub, office, tractor, _ = farm
    with pytest.raises(FolioError):
        await policies.save_policy(store, npub, **{**_policy(office, format_ref("asset", office, tractor["id"])), **bad})


@pytest.mark.parametrize("playbook", ["equipment-from-sales-agreement", "equipment-valuation", "policy-from-declarations", "renewal-audit"])
async def test_the_playbooks_name_only_real_tools(playbook):
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", catalog.get_playbook(playbook)["body"]))
    assert named and named <= {tool.name for tool in await server.mcp.list_tools()}
