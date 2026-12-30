"""Document vault metadata, folder filters, expiry, and HMAC tickets."""

from __future__ import annotations

import time

import pytest
from tollbooth.tool_identity import capability_uuid

from foliosteward_mcp import domain, server, vault
from foliosteward_mcp.config import get_settings
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref
from foliosteward_mcp.store import MemoryStore

NEW_TOOLS = {
    "foliosteward_list_documents": capability_uuid("list_documents"),
    "foliosteward_save_document": capability_uuid("save_document"),
    "foliosteward_request_vault_ticket": capability_uuid("request_vault_ticket"),
    "foliosteward_delete_document": capability_uuid("delete_document"),
}

SECRET = "vault-test-secret"


@pytest.fixture
def vault_secret(monkeypatch):
    monkeypatch.setenv("VAULT_SIGNING_SECRET", SECRET)
    get_settings.cache_clear() if hasattr(get_settings, "cache_clear") else None
    monkeypatch.setattr(vault, "vault_secret", lambda: SECRET)
    yield SECRET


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


def test_ticket_round_trip_and_rejects_expiry_and_scope():
    exp = int(time.time()) + 120
    signature = vault.sign_ticket(
        SECRET, method="PUT", office_id="off-1", doc_id="doc-1", r2_key="off-1/doc-1/deed.pdf", exp=exp,
    )
    vault.verify_ticket(
        SECRET, method="PUT", office_id="off-1", doc_id="doc-1", r2_key="off-1/doc-1/deed.pdf",
        exp=exp, signature=signature,
    )
    with pytest.raises(FolioError, match="expired"):
        vault.verify_ticket(
            SECRET, method="PUT", office_id="off-1", doc_id="doc-1", r2_key="off-1/doc-1/deed.pdf",
            exp=exp, signature=signature, now=exp + 1,
        )
    with pytest.raises(FolioError, match="signature"):
        vault.verify_ticket(
            SECRET, method="GET", office_id="off-1", doc_id="doc-1", r2_key="off-1/doc-1/deed.pdf",
            exp=exp, signature=signature,
        )
    with pytest.raises(FolioError, match="signature"):
        vault.verify_ticket(
            SECRET, method="PUT", office_id="off-2", doc_id="doc-1", r2_key="off-1/doc-1/deed.pdf",
            exp=exp, signature=signature,
        )
    with pytest.raises(FolioError, match="signature"):
        vault.verify_ticket(
            SECRET, method="PUT", office_id="off-1", doc_id="doc-1", r2_key="off-1/doc-1/other.pdf",
            exp=exp, signature=signature,
        )


def test_folder_path_normalizes_and_rejects_parent_segments():
    assert vault.normalize_folder_path("Properties/Primary Residence") == "/Properties/Primary Residence"
    assert vault.normalize_folder_path("/Tax & CPA/2026/") == "/Tax & CPA/2026"
    with pytest.raises(FolioError, match="folder_path"):
        vault.normalize_folder_path("/Properties/../secrets")


async def test_save_list_filters_attachments_and_expiring(store, steward, vault_secret):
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
        SECRET,
        method="PUT",
        office_id=office,
        doc_id=deed["document"]["id"],
        r2_key=ticket["r2_key"],
        exp=ticket["exp"],
        signature=ticket["ticket"],
    )
    deleted = await vault.delete_document(store, npub, deed["document"]["id"])
    assert deleted["success"] is True
    leftover = await vault.list_documents(store, npub, office_id=office, subject_ref=ref)
    assert leftover["total"] == 1


async def test_external_url_works_when_signing_secret_is_missing(store, steward, monkeypatch):
    monkeypatch.setattr(vault, "vault_secret", lambda: "")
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
