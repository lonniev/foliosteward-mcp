"""Document vault metadata, folder filters, expiry, and Schnorr tickets."""

from __future__ import annotations

import json
import time

import pytest
from pynostr.key import PrivateKey
from tollbooth.tool_identity import capability_uuid

from foliosteward_mcp import domain, server, vault
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref
from foliosteward_mcp.store import MemoryStore

NEW_TOOLS = {
    "foliosteward_list_documents": capability_uuid("list_documents"),
    "foliosteward_save_document": capability_uuid("save_document"),
    "foliosteward_request_vault_ticket": capability_uuid("request_vault_ticket"),
    "foliosteward_delete_document": capability_uuid("delete_document"),
}


def _reset_operator(runtime) -> None:
    runtime._nsec = None
    runtime._operator_npub = None
    runtime._operator_pubkey_hex = None


@pytest.fixture
def operator_key(monkeypatch):
    key = PrivateKey()
    monkeypatch.setenv("TOLLBOOTH_NOSTR_OPERATOR_NSEC", key.nsec)
    _reset_operator(server.runtime)
    yield key
    _reset_operator(server.runtime)


async def _office(store: MemoryStore, npub: str) -> str:
    saved = await domain.save_office(
        store, npub, name="Ashcombe", short="Ash", principal="Principal", place="Cotswolds",
    )
    return saved["office"]["id"]


async def _property(store: MemoryStore, npub: str, office: str):
    saved = await domain.save_property(store, npub, office_id=office, name="Primary Residence")
    return saved["property"]


async def test_new_tools_are_registered_with_stable_uuids_and_pagination():
    tools = await server.mcp.list_tools()
    by_name = {tool.name: tool for tool in tools}
    registry = server.runtime._tool_registry
    for name, tool_id in NEW_TOOLS.items():
        assert name in by_name
        assert tool_id in registry
        schema = by_name[name].parameters if hasattr(by_name[name], "parameters") else by_name[name].inputSchema
        properties = schema.get("properties", schema)
        if name == "foliosteward_list_documents":
            assert "limit" in properties
            assert "offset" in properties
            assert "cursor" in properties
            assert "folder_path" in properties
            assert "expiring_within_days" in properties
            assert "q" in properties
            assert "name" in properties
            assert "date_from" in properties
            assert "date_to" in properties
            assert "content" in properties
        if name == "foliosteward_save_document":
            assert "visibility" in properties
            assert "allowed_npubs" in properties
            assert "signature_event" in properties


def test_ticket_round_trip_and_rejects_expiry_method_and_scope(operator_key, steward):
    _, patron = steward
    office_id = "off-1"
    doc_id = "doc-1"
    r2_key = vault.r2_object_key(patron, office_id, doc_id, "deed.pdf")
    minted = vault.mint_ticket(
        method="PUT", office_id=office_id, doc_id=doc_id, patron_npub=patron, r2_key=r2_key,
    )
    event = vault.verify_ticket(
        minted["ticket"],
        method="PUT",
        office_id=office_id,
        doc_id=doc_id,
        patron_npub=patron,
        r2_key=r2_key,
        operator_pubkey=operator_key.public_key.hex(),
    )
    assert event["kind"] == vault.VAULT_TICKET_KIND
    assert event["pubkey"] == operator_key.public_key.hex()
    assert minted["r2_key"].startswith(f"{patron}/{office_id}/")
    assert f"/api/vault/{patron}/{office_id}/{doc_id}/deed.pdf" in minted["url"]
    with pytest.raises(FolioError, match="expired"):
        vault.verify_ticket(
            minted["ticket"], method="PUT", office_id=office_id, doc_id=doc_id,
            patron_npub=patron, r2_key=r2_key, now=minted["exp"] + 1,
        )
    with pytest.raises(FolioError, match="signature"):
        vault.verify_ticket(
            minted["ticket"], method="GET", office_id=office_id, doc_id=doc_id,
            patron_npub=patron, r2_key=r2_key,
        )
    with pytest.raises(FolioError, match="signature"):
        vault.verify_ticket(
            minted["ticket"], method="PUT", office_id="off-2", doc_id=doc_id,
            patron_npub=patron, r2_key=r2_key,
        )
    tampered = dict(minted["event"])
    tampered["tags"] = [list(tag) for tag in tampered["tags"]]
    for tag in tampered["tags"]:
        if tag[0] == "r2_key":
            tag[1] = vault.r2_object_key(patron, office_id, doc_id, "other.pdf")
    with pytest.raises(FolioError, match="signature"):
        vault.verify_ticket(
            tampered, method="PUT", office_id=office_id, doc_id=doc_id,
            patron_npub=patron, r2_key=r2_key,
        )
    other = PrivateKey()
    with pytest.raises(FolioError, match="signature"):
        vault.verify_ticket(
            minted["ticket"], method="PUT", office_id=office_id, doc_id=doc_id,
            patron_npub=patron, r2_key=r2_key, operator_pubkey=other.public_key.hex(),
        )


def test_r2_key_isolation_rejects_traversal_and_wrong_prefix(steward):
    _, patron = steward
    other = PrivateKey().public_key.bech32()
    key = vault.r2_object_key(patron, "off-1", "doc-1", "deed.pdf")
    assert key == f"{patron}/off-1/doc-1/deed.pdf"
    with pytest.raises(FolioError, match="r2_key"):
        vault.require_r2_key(f"{patron}/off-1/doc-1/../secret.pdf", patron_npub=patron, office_id="off-1", doc_id="doc-1")
    with pytest.raises(FolioError, match="r2_key"):
        vault.require_r2_key("/off-1/doc-1/deed.pdf", patron_npub=patron, office_id="off-1", doc_id="doc-1")
    with pytest.raises(FolioError, match="r2_key"):
        vault.require_r2_key(f"{other}/off-1/doc-1/deed.pdf", patron_npub=patron, office_id="off-1", doc_id="doc-1")
    with pytest.raises(FolioError, match="r2_key"):
        vault.require_r2_key("off-1/doc-1/deed.pdf", patron_npub=patron, office_id="off-1", doc_id="doc-1")


def test_folder_path_normalizes_and_rejects_parent_segments():
    assert vault.normalize_folder_path("Properties/Primary Residence") == "/Properties/Primary Residence"
    assert vault.normalize_folder_path("/Tax & CPA/2026/") == "/Tax & CPA/2026"
    with pytest.raises(FolioError, match="folder_path"):
        vault.normalize_folder_path("/Properties/../secrets")


def test_operator_discovery_exposes_npub(operator_key):
    payload = server._operator_discovery()
    assert payload["status"] == "ok"
    assert payload["operator_npub"] == operator_key.public_key.bech32()
    assert payload["operator_pubkey"] == operator_key.public_key.hex()
    assert payload["vault_ticket"] == "nostr-schnorr"


async def test_save_list_filters_attachments_and_expiring(store, steward, operator_key):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    ref = format_ref("property", office, prop["id"])
    deed = await vault.save_document(
        store, npub, office_id=office, filename="deed.pdf", title="Deed", category="deed",
        subject_ref=ref, mime_type="application/pdf",
    )
    assert deed["document"]["id"].startswith("doc-")
    assert deed["document"]["folder_path"] == "/Properties/Primary Residence"
    assert deed["document"]["r2_key"] == f"{npub}/{office}/{deed['document']['id']}/deed.pdf"
    await vault.save_document(
        store, npub, office_id=office, filename="coi.pdf", title="Vendor COI", category="coi",
        folder_path="/Vendors/COIs", expires_at="2026-01-15", file_url="https://example.com/coi.pdf",
    )
    await vault.save_document(
        store, npub, office_id=office, filename="manual.pdf", title="Boiler manual", category="manual",
        folder_path="/Properties/Primary Residence", subject_ref=ref,
    )
    attached = await vault.list_documents(store, npub, office_id=office, subject_ref=ref)
    assert attached["total"] == 2
    folder = await vault.list_documents(store, npub, office_id=office, folder_path="/Vendors")
    assert folder["total"] == 1
    assert folder["rows"][0]["category"] == "coi"
    search = await vault.list_documents(store, npub, office_id=office, q="boiler")
    assert search["total"] == 1
    soon = await vault.list_documents(store, npub, office_id=office, expiring_within_days=30)
    assert soon["total"] == 1
    assert soon["rows"][0]["title"] == "Vendor COI"
    ticket = await vault.request_vault_ticket(
        store, npub, office_id=office, doc_id=deed["document"]["id"], method="PUT",
    )
    vault.verify_ticket(
        ticket["ticket"],
        method="PUT",
        office_id=office,
        doc_id=deed["document"]["id"],
        patron_npub=npub,
        r2_key=ticket["r2_key"],
        operator_pubkey=operator_key.public_key.hex(),
    )
    with pytest.raises(FolioError, match="r2_key"):
        await vault.request_vault_ticket(
            store, npub, office_id=office, doc_id=deed["document"]["id"], method="PUT",
            r2_key="off-1/doc-1/deed.pdf",
        )
    deleted = await vault.delete_document(store, npub, deed["document"]["id"])
    assert deleted["success"] is True
    leftover = await vault.list_documents(store, npub, office_id=office, subject_ref=ref)
    assert leftover["total"] == 1


def _stamp_created(store: MemoryStore, doc_id: str, created_at: str) -> None:
    for row in store.tables["documents"]:
        if row.get("id") == doc_id:
            row["created_at"] = created_at
            return
    raise AssertionError(f"missing document {doc_id}")


async def test_list_documents_filters_by_name_date_and_content(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    deed = await vault.save_document(
        store, npub, office_id=office, filename="Warranty-Deed.pdf", title="Warranty Deed",
        category="deed", folder_path="/Properties/Primary Residence",
        notes="Recorded with the county clerk",
    )
    policy = await vault.save_document(
        store, npub, office_id=office, filename="home-policy.pdf", title="Homeowners policy",
        category="insurance", folder_path="/Insurance",
        notes="Flood endorsement and jewelry rider",
    )
    invoice = await vault.save_document(
        store, npub, office_id=office, filename="boiler-invoice.pdf", title="Boiler invoice",
        category="invoice", folder_path="/Vendors/Acme",
        notes="Paid by ACH",
    )
    extra = await vault.save_document(
        store, npub, office_id=office, filename="tax-letter.pdf", title="CPA letter",
        category="tax", folder_path="/Tax & CPA",
        notes="Estimated payment schedule",
    )
    _stamp_created(store, deed["document"]["id"], "2024-03-12T09:00:00+00:00")
    _stamp_created(store, policy["document"]["id"], "2026-11-02T09:00:00+00:00")
    _stamp_created(store, invoice["document"]["id"], "2026-12-20T09:00:00+00:00")
    _stamp_created(store, extra["document"]["id"], "2026-12-28T09:00:00+00:00")

    by_name = await vault.list_documents(store, npub, office_id=office, name="deed")
    assert by_name["total"] == 1
    assert by_name["rows"][0]["filename"] == "Warranty-Deed.pdf"

    by_filename = await vault.list_documents(store, npub, office_id=office, name="HOME-POLICY")
    assert by_filename["total"] == 1
    assert by_filename["rows"][0]["title"] == "Homeowners policy"

    by_content = await vault.list_documents(store, npub, office_id=office, content="flood")
    assert by_content["total"] == 1
    assert by_content["rows"][0]["title"] == "Homeowners policy"

    by_category_text = await vault.list_documents(store, npub, office_id=office, content="insurance")
    assert by_category_text["total"] == 1

    by_date = await vault.list_documents(
        store, npub, office_id=office, date_from="2026-12-01", date_to="2026-12-31",
    )
    assert {row["title"] for row in by_date["rows"]} == {"Boiler invoice", "CPA letter"}

    combined = await vault.list_documents(
        store, npub, office_id=office, name="invoice", content="ach",
        date_from="2026-12-01", date_to="2026-12-31", folder_path="/Vendors",
    )
    assert combined["total"] == 1
    assert combined["rows"][0]["title"] == "Boiler invoice"

    page = await vault.list_documents(
        store, npub, office_id=office, date_from="2026-11-01", date_to="2026-12-31",
        limit=1, offset=0,
    )
    assert page["total"] == 3
    assert len(page["rows"]) == 1
    next_page = await vault.list_documents(
        store, npub, office_id=office, date_from="2026-11-01", date_to="2026-12-31",
        limit=1, offset=1,
    )
    assert next_page["total"] == 3
    assert next_page["rows"][0]["id"] != page["rows"][0]["id"]

    legacy = await vault.list_documents(store, npub, office_id=office, q="boiler")
    assert legacy["total"] == 1
    soon = await vault.list_documents(store, npub, office_id=office, expiring_within_days=30)
    assert soon["total"] == 0

    with pytest.raises(FolioError, match="date_from"):
        await vault.list_documents(store, npub, office_id=office, date_from="12/01/2026")
    with pytest.raises(FolioError, match="date_from must be on or before date_to"):
        await vault.list_documents(
            store, npub, office_id=office, date_from="2026-12-31", date_to="2026-12-01",
        )


async def test_external_url_works_when_operator_key_is_missing(store, steward, monkeypatch):
    monkeypatch.delenv("TOLLBOOTH_NOSTR_OPERATOR_NSEC", raising=False)
    _reset_operator(server.runtime)
    monkeypatch.setattr(vault, "operator_nsec", lambda: "")
    _, npub = steward
    office = await _office(store, npub)
    saved = await vault.save_document(
        store, npub, office_id=office, filename="policy.pdf", title="Policy", category="insurance",
        folder_path="/Insurance", file_url="https://example.com/policy.pdf", expires_at="2027-06-01",
    )
    assert saved["document"]["file_url"].startswith("https://")
    assert saved["vault_ready"] is False
    with pytest.raises(FolioError, match="not ready"):
        await vault.request_vault_ticket(
            store, npub, office_id=office, doc_id=saved["document"]["id"], method="GET",
        )


async def test_secret_notes_are_refused(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    with pytest.raises(FolioError, match="alarm codes"):
        await vault.save_document(
            store, npub, office_id=office, filename="gate.pdf", title="Gate", category="other",
            notes="gate pin 4455",
        )


def test_minted_ticket_json_is_a_nostr_event(operator_key, steward, tmp_path):
    _, patron = steward
    r2_key = vault.r2_object_key(patron, "off-1", "doc-1", "deed.pdf")
    minted = vault.mint_ticket(
        method="GET", office_id="off-1", doc_id="doc-1", patron_npub=patron, r2_key=r2_key,
        now=int(time.time()),
    )
    event = minted["event"]
    assert set(event) >= {"id", "pubkey", "created_at", "kind", "tags", "content", "sig"}
    decoded = vault.decode_ticket(minted["ticket"])
    assert decoded["id"] == event["id"]
    fixture = {
        "operator_npub": operator_key.public_key.bech32(),
        "operator_pubkey": operator_key.public_key.hex(),
        "patron_npub": patron,
        "ticket": minted["ticket"],
        "event": event,
        "r2_key": r2_key,
    }
    (tmp_path / "ticket.json").write_text(json.dumps(fixture), encoding="utf-8")
    assert json.loads((tmp_path / "ticket.json").read_text())["event"]["sig"]
