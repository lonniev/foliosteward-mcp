"""A machine keeps its implements and its purchase, and a policy keeps what it covers."""

from __future__ import annotations

import re

import pytest
from pynostr.key import PrivateKey

from foliosteward_mcp import catalog, descriptors, domain, policies, reporting, server, servicing, vault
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
    mower = (await domain.save_asset(store, npub, office_id=office, name="Mower", tags="implement", parent_asset_id=tractor["id"]))["asset"]
    return npub, office, tractor, mower


def _policy(office: str, *refs: str, **extra):
    return {
        "office_id": office, "policy_number": "P-1", "carrier": "Sample Mutual", "coverage": "Physical Damage",
        "effective_on": "2026-01-27", "expires_on": "2027-01-27",
        "covers": [{"subject_ref": ref, "limit_usd": 1500} for ref in refs], **extra,
    }


async def test_an_asset_keeps_its_purchase_and_its_implements(store, farm):
    npub, office, tractor, mower = farm
    assert (tractor["purchased_on"], tractor["purchase_price_usd"], tractor["seller_name"]) == ("2018-08-29", 18000, "Village Tractors")
    # An update keeps what it does not name, and a blank clears.
    again = (await domain.save_asset(store, npub, office_id=office, asset_id=mower["id"], name="Deck"))["asset"]
    assert again["parent_asset_id"] == tractor["id"]
    kept = (await domain.save_asset(store, npub, office_id=office, asset_id=tractor["id"], name="Tractor", purchase_price_usd=""))["asset"]
    assert kept["purchased_on"] == "2018-08-29" and kept["purchase_price_usd"] is None
    shown = await domain.attach_subject_picture(store, npub, "assets", kept)
    assert [row["name"] for row in shown["attached_assets"]] == ["Deck"]
    assert descriptors.light_row("assets", again)["parent_asset_id"] == tractor["id"]
    loose = (await domain.save_asset(store, npub, office_id=office, asset_id=mower["id"], name="Deck", parent_asset_id=""))["asset"]
    assert loose["parent_asset_id"] == ""


async def test_attachment_is_one_level_and_inside_one_office(store, farm):
    npub, office, tractor, mower = farm
    other = (await domain.save_office(store, npub, name="Else", short="E", principal="P", place="X"))["office"]["id"]
    for asset_id, parent, where in (
        (tractor["id"], tractor["id"], office), (tractor["id"], mower["id"], office), ("", mower["id"], office),
        ("", "ast-none", office), ("", tractor["id"], other),
    ):
        with pytest.raises(FolioError):
            await domain.save_asset(store, npub, office_id=where, asset_id=asset_id, name="x", tags="t", parent_asset_id=parent)
    third = (await domain.save_asset(store, npub, office_id=office, name="Car", tags="auto"))["asset"]
    with pytest.raises(FolioError, match="others attached"):
        await domain.save_asset(store, npub, office_id=office, asset_id=tractor["id"], name="x", parent_asset_id=third["id"])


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


async def test_a_vault_file_names_every_asset_that_cites_it(store, farm):
    npub, office, tractor, mower = farm
    refs = {row["name"]: format_ref("asset", office, row["id"]) for row in (tractor, mower)}

    async def file(title, **extra):
        return (await vault.save_document(
            store, npub, office_id=office, title=title, filename=f"{title}.pdf", folder_path="/Insurance", **extra,
        ))["document"]["id"]

    declarations, invoice, photo, loose = await file("declarations", subject_ref=refs["Tractor"]), await file("invoice"), await file("photo"), await file("loose")
    await policies.save_policy(store, npub, **_policy(office, *refs.values(), document_id=declarations))
    await servicing.save_service_record(
        store, npub, office_id=office, subject_ref=refs["Mower"], title="Blades", serviced_on="2026-05-01", document_id=invoice,
    )
    barn = (await domain.save_property(store, npub, office_id=office, name="Barn", display_photo_document_id=photo))["property"]

    page = descriptors.light_page("documents", await vault.list_documents(store, npub, office_id=office))
    rows = {row["id"]: row for row in page["rows"]}
    cites = {key: [(one["name"], one["via"]) for one in row["cited_by"]] for key, row in rows.items()}
    assert cites == {
        declarations: [("Mower", ["policy"]), ("Tractor", ["document", "policy"])],
        invoice: [("Mower", ["service_record"])],
        photo: [("Barn", ["display_photo"])],
        loose: [],
    }
    assert rows[photo]["cited_by"][0]["id"] == barn["id"] and rows[photo]["cited_by"][0]["kind"] == "property"
    # The list also carries what the Vault table shows: where the file is kept and whether it is signed.
    assert rows[loose]["folder_path"] == "/Insurance" and rows[loose]["signature_status"]["unsigned"] is True

    # An advisor allowed to read the file is not told which assets it concerns.
    advisor = PrivateKey().public_key.bech32()
    await vault.save_document(store, npub, office_id=office, doc_id=declarations, visibility="selected", allowed_npubs=[advisor])
    seen = await vault.list_documents(store, npub, office_id=office, caller=advisor, roles=["advisor"], owner=npub)
    assert [row["id"] for row in seen["rows"]] == [declarations] and "cited_by" not in seen["rows"][0]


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
