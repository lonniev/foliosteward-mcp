"""Per-person vault access and Nostr document signatures."""

from __future__ import annotations

import os
import time
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.event import Event
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

os.environ.setdefault("TOLLBOOTH_NOSTR_OPERATOR_NSEC", PrivateKey().nsec)

from foliosteward_mcp import access, server, vault
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.rules import Level
from foliosteward_mcp.store import _PROPERTY_COLUMNS, MemoryStore
from tests.memory_groups import MemoryGroupStore

INVITE_NONCE = "quiet-fern-22"
SHA_A = "a" * 64
SHA_B = "b" * 64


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


@pytest.fixture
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


def _person() -> tuple[PrivateKey, str]:
    key = PrivateKey()
    return key, key.public_key.bech32()


async def _call(name: str, **arguments):
    tool = await server.mcp.get_tool(f"foliosteward_{name}")
    assert tool is not None
    return await tool.fn(**arguments)


async def _join(owner: str, member: str, office_id: str, role: str) -> None:
    invited = await _call(
        "invite_group_member", npub=owner, group_id=office_id, member_npub=member, role=role,
    )
    assert invited["success"], invited
    accepted = await _call(
        "accept_group_invite", npub=member, group_id=office_id, nonce=invited["nonce"],
    )
    assert accepted["success"], accepted


async def _office(store: MemoryStore, npub: str) -> str:
    saved = await access.save_office(server.runtime, store, npub, name="Ashcombe", short="Ash")
    return saved["office"]["id"]


async def list_as(store: MemoryStore, npub: str, office_id: str, **kwargs):
    owner = await access.office_owner(server.runtime, store, office_id, npub)
    await access.require_office_role(server.runtime, npub, office_id, *access.roles_at(Level.VIEW, "documents"))
    roles = await access.roles_in(server.runtime, npub, office_id)
    return await vault.list_documents(
        store, owner, office_id=office_id, caller=npub, roles=roles, owner=owner, **kwargs,
    )


async def save_as(store: MemoryStore, npub: str, **fields):
    office_id = fields["office_id"]
    owner = await access.office_owner(server.runtime, store, office_id, npub)
    roles = await access.roles_in(server.runtime, npub, office_id)
    signature_event = fields.get("signature_event")
    doc_id = fields.get("doc_id") or ""
    if not any(role in access.WRITE_ROLES for role in roles):
        if not signature_event or not doc_id:
            raise FolioError("Only a principal or steward can save a document. A member who can read it may attach a signature.")
        await access.require_office_role(server.runtime, npub, office_id, *access.roles_at(Level.VIEW, "documents"))
        return await vault.save_document(
            store, owner, office_id=office_id, doc_id=doc_id, signature_event=signature_event,
            caller=npub, roles=roles, signature_only=True,
        )
    owner = await access.owner_for_office_write(server.runtime, store, npub, office_id)
    if doc_id:
        try:
            existing = await store.get_row("documents", owner, doc_id)
        except NotFound:
            existing = {}
        if existing:
            access.require_document_manage(npub, roles, owner, existing)
    return await vault.save_document(store, owner, caller=npub, roles=roles, **fields)


async def ticket_as(store: MemoryStore, npub: str, office_id: str, doc_id: str, method: str):
    write = method.upper() in {"PUT", "DELETE"}
    owner, found_office = await access.owner_for_record(
        server.runtime, store, "documents", npub, doc_id, write=write,
    )
    if found_office != office_id:
        raise FolioError("doc_id must belong to this office")
    roles = await access.roles_in(server.runtime, npub, office_id)
    return await vault.request_vault_ticket(
        store, owner, office_id=office_id, doc_id=doc_id, method=method, caller=npub, roles=roles,
    )


async def delete_as(store: MemoryStore, npub: str, doc_id: str):
    owner, office_id = await access.owner_for_record(
        server.runtime, store, "documents", npub, doc_id, write=True,
    )
    roles = await access.roles_in(server.runtime, npub, office_id)
    return await vault.delete_document(store, owner, doc_id, caller=npub, roles=roles)


def _sign_doc(key: PrivateKey, *, office_id: str, doc_id: str, filename: str, sha256: str) -> dict:
    event = Event(
        kind=vault.DOCUMENT_ATTESTATION_KIND,
        content="",
        tags=[
            ["x", sha256],
            ["office_id", office_id],
            ["doc_id", doc_id],
            ["filename", filename],
        ],
        pubkey=key.public_key.hex(),
        created_at=int(time.time()),
    )
    event.sign(key.hex())
    signed = event.to_dict()
    assert isinstance(signed, dict)
    return signed


def test_document_schema_migrations_are_idempotent():
    joined = "\n".join(_PROPERTY_COLUMNS)
    assert "ALTER TABLE foliosteward_documents ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'office'" in joined
    assert "ALTER TABLE foliosteward_documents ADD COLUMN IF NOT EXISTS allowed_npubs JSONB NOT NULL DEFAULT '[]'::jsonb" in joined
    assert "ALTER TABLE foliosteward_documents ADD COLUMN IF NOT EXISTS signatures JSONB NOT NULL DEFAULT '[]'::jsonb" in joined


async def test_office_visibility_keeps_staff_read_and_hides_from_advisor(store, groups):
    _, owner = _person()
    _, staff = _person()
    _, advisor = _person()
    office = await _office(store, owner)
    await _join(owner, staff, office, "staff")
    await _join(owner, advisor, office, "advisor")
    saved = await save_as(
        store, owner, office_id=office, filename="deed.pdf", title="Deed",
        category="deed", sha256=SHA_A,
    )
    doc_id = saved["document"]["id"]
    assert saved["document"]["visibility"] == "office"
    staff_page = await list_as(store, staff, office)
    assert staff_page["total"] == 1
    advisor_page = await list_as(store, advisor, office)
    assert advisor_page["total"] == 0
    assert advisor_page["rows"] == []
    with pytest.raises(FolioError, match="cannot open"):
        await ticket_as(store, advisor, office, doc_id, "GET")


async def test_selected_visibility_filters_before_pagination_and_keeps_principal(store, groups, operator_key):
    _, owner = _person()
    _, steward = _person()
    _, staff = _person()
    _, advisor = _person()
    office = await _office(store, owner)
    await _join(owner, steward, office, "steward")
    await _join(owner, staff, office, "staff")
    await _join(owner, advisor, office, "advisor")
    open_doc = await save_as(
        store, owner, office_id=office, filename="open.pdf", title="Open file",
        category="other", sha256=SHA_A,
    )
    secret = await save_as(
        store, owner, office_id=office, filename="tax.pdf", title="Tax packet",
        category="tax", sha256=SHA_B, visibility="selected", allowed_npubs=[advisor],
    )
    secret_id = secret["document"]["id"]
    principal_page = await list_as(store, owner, office, limit=1, offset=0)
    assert principal_page["total"] == 2
    staff_page = await list_as(store, staff, office, limit=1, offset=0)
    assert staff_page["total"] == 1
    assert staff_page["rows"][0]["id"] == open_doc["document"]["id"]
    steward_page = await list_as(store, steward, office)
    assert steward_page["total"] == 1
    advisor_page = await list_as(store, advisor, office)
    assert advisor_page["total"] == 1
    assert advisor_page["rows"][0]["id"] == secret_id
    ticket = await ticket_as(store, advisor, office, secret_id, "GET")
    assert ticket["success"] is True
    vault.verify_ticket(
        ticket["ticket"], method="GET", office_id=office, doc_id=secret_id,
        patron_npub=owner, r2_key=ticket["r2_key"], operator_pubkey=operator_key.public_key.hex(),
    )
    with pytest.raises(FolioError, match="cannot open"):
        await ticket_as(store, staff, office, secret_id, "GET")
    for method in ("PUT", "DELETE"):
        with pytest.raises(FolioError, match="cannot change|principal, steward"):
            await ticket_as(store, staff, office, secret_id, method)
    for method in ("GET", "PUT", "DELETE"):
        with pytest.raises(FolioError, match="cannot open|cannot change"):
            await ticket_as(store, steward, office, secret_id, method)
    with pytest.raises(FolioError, match="cannot change|principal, steward"):
        await delete_as(store, staff, secret_id)
    with pytest.raises(FolioError, match="cannot change"):
        await delete_as(store, steward, secret_id)
    principal_get = await ticket_as(store, owner, office, secret_id, "GET")
    assert principal_get["method"] == "GET"


async def test_listed_steward_can_manage_and_staff_cannot_change_acl(store, groups):
    _, owner = _person()
    _, steward = _person()
    _, staff = _person()
    office = await _office(store, owner)
    await _join(owner, steward, office, "steward")
    await _join(owner, staff, office, "staff")
    saved = await save_as(
        store, owner, office_id=office, filename="nda.pdf", title="NDA",
        category="nda", sha256=SHA_A, visibility="selected", allowed_npubs=[steward],
    )
    doc_id = saved["document"]["id"]
    updated = await save_as(
        store, steward, office_id=office, doc_id=doc_id, title="NDA",
        filename="nda.pdf", visibility="selected", allowed_npubs=[steward, staff],
    )
    assert staff in updated["document"]["allowed_npubs"]
    with pytest.raises(FolioError, match="principal or steward|signature"):
        await save_as(
            store, staff, office_id=office, doc_id=doc_id,
            visibility="office", allowed_npubs=[],
        )


async def test_valid_signature_persists_and_rejects_tampering(store, groups):
    owner_key, owner = _person()
    office = await _office(store, owner)
    saved = await save_as(
        store, owner, office_id=office, filename="deed.pdf", title="Deed",
        category="deed", sha256=SHA_A,
    )
    doc = saved["document"]
    event = _sign_doc(owner_key, office_id=office, doc_id=doc["id"], filename="deed.pdf", sha256=SHA_A)
    signed = await save_as(
        store, owner, office_id=office, doc_id=doc["id"], signature_event=event,
        filename="deed.pdf", title="Deed",
    )
    document = signed["document"]
    assert document["verified_count"] == 1
    assert document["signature_status"]["unsigned"] is False
    assert document["signatures"][0]["signer_npub"] == owner
    assert document["signatures"][0]["valid"] is True
    assert document["signatures"][0]["matches_current_sha256"] is True

    tampered_hash = dict(event)
    tampered_hash["tags"] = [list(tag) for tag in event["tags"]]
    for tag in tampered_hash["tags"]:
        if tag[0] == "x":
            tag[1] = SHA_B
    with pytest.raises(FolioError, match="signature"):
        await save_as(
            store, owner, office_id=office, doc_id=doc["id"],
            signature_event=tampered_hash, filename="deed.pdf", title="Deed",
        )

    tampered_sig = dict(event)
    tampered_sig["sig"] = "00" * 64
    with pytest.raises(FolioError, match="signature"):
        await save_as(
            store, owner, office_id=office, doc_id=doc["id"],
            signature_event=tampered_sig, filename="deed.pdf", title="Deed",
        )

    other_key, other = _person()
    await _join(owner, other, office, "steward")
    foreign = _sign_doc(other_key, office_id=office, doc_id=doc["id"], filename="deed.pdf", sha256=SHA_A)
    with pytest.raises(FolioError, match="caller|signature"):
        await save_as(
            store, owner, office_id=office, doc_id=doc["id"],
            signature_event=foreign, filename="deed.pdf", title="Deed",
        )


async def test_replaced_file_marks_prior_signature_stale_and_cosign_appends(store, groups):
    owner_key, owner = _person()
    advisor_key, advisor = _person()
    office = await _office(store, owner)
    await _join(owner, advisor, office, "advisor")
    saved = await save_as(
        store, owner, office_id=office, filename="opinion.pdf", title="Opinion",
        category="other", sha256=SHA_A, visibility="selected", allowed_npubs=[advisor],
    )
    doc_id = saved["document"]["id"]
    owner_event = _sign_doc(owner_key, office_id=office, doc_id=doc_id, filename="opinion.pdf", sha256=SHA_A)
    await save_as(
        store, owner, office_id=office, doc_id=doc_id, signature_event=owner_event,
        filename="opinion.pdf", title="Opinion",
    )
    advisor_event = _sign_doc(advisor_key, office_id=office, doc_id=doc_id, filename="opinion.pdf", sha256=SHA_A)
    cosigned = await save_as(
        store, advisor, office_id=office, doc_id=doc_id, signature_event=advisor_event,
    )
    assert cosigned["document"]["verified_count"] == 2
    signers = {item["signer_npub"] for item in cosigned["document"]["signatures"]}
    assert signers == {owner, advisor}

    replaced = await save_as(
        store, owner, office_id=office, doc_id=doc_id, filename="opinion.pdf",
        title="Opinion", sha256=SHA_B,
    )
    document = replaced["document"]
    assert document["verified_count"] == 0
    assert document["signature_status"]["mismatched"] is True
    assert all(item["matches_current_sha256"] is False for item in document["signatures"])
    assert all(item["stale"] is True for item in document["signatures"])

    fresh = _sign_doc(owner_key, office_id=office, doc_id=doc_id, filename="opinion.pdf", sha256=SHA_B)
    resigned = await save_as(
        store, owner, office_id=office, doc_id=doc_id, filename="opinion.pdf",
        title="Opinion", signature_event=fresh,
    )
    current = [item for item in resigned["document"]["signatures"] if item["matches_current_sha256"]]
    assert len(current) == 1
    assert resigned["document"]["verified_count"] == 1
    assert len(resigned["document"]["signatures"]) == 3
