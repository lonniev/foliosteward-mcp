"""Property display photo: vault image id on the property, separate from parcel imagery."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

from foliosteward_mcp import access, domain, server, vault
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref
from foliosteward_mcp.store import _PROPERTY_COLUMNS, MemoryStore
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


async def _image(store: MemoryStore, owner: str, office_id: str, property_id: str, **extra):
    return (await vault.save_document(
        store, owner, office_id=office_id, title="Front door", filename="front.jpg",
        category="photo", mime_type="image/jpeg",
        subject_ref=format_ref("property", office_id, property_id),
        caller=owner, roles=["principal"], **extra,
    ))["document"]


def test_schema_adds_display_photo_column():
    assert any("display_photo_document_id" in stmt for stmt in _PROPERTY_COLUMNS)


async def test_save_property_sets_and_clears_display_photo(store, groups):
    _, owner = _person()
    office_id = await _office(store, owner)
    prop = (await _call("save_property", npub=owner, office_id=office_id, name="Primary Residence"))["property"]
    photo = await _image(store, owner, office_id, prop["id"])
    saved = await _call(
        "save_property", npub=owner, office_id=office_id, name="Primary Residence",
        property_id=prop["id"], display_photo_document_id=photo["id"],
    )
    assert saved["success"] is True
    assert saved["property"]["display_photo_document_id"] == photo["id"]
    cleared = await _call(
        "save_property", npub=owner, office_id=office_id, name="Primary Residence",
        property_id=prop["id"], display_photo_document_id="",
    )
    assert cleared["property"]["display_photo_document_id"] == ""
    kept = await _call(
        "save_property", npub=owner, office_id=office_id, name="Primary Residence",
        property_id=prop["id"],
    )
    assert kept["property"]["display_photo_document_id"] == ""


async def test_display_photo_must_be_an_image_in_the_same_office(store, groups):
    _, owner = _person()
    office_id = await _office(store, owner)
    other = await _office(store, owner)
    prop = (await _call("save_property", npub=owner, office_id=office_id, name="Primary Residence"))["property"]
    pdf = (await vault.save_document(
        store, owner, office_id=office_id, title="Deed", filename="deed.pdf",
        category="deed", mime_type="application/pdf",
        subject_ref=format_ref("property", office_id, prop["id"]),
        caller=owner, roles=["principal"],
    ))["document"]
    with pytest.raises(FolioError, match="image"):
        await _call(
            "save_property", npub=owner, office_id=office_id, name="Primary Residence",
            property_id=prop["id"], display_photo_document_id=pdf["id"],
        )
    other_prop = (await _call("save_property", npub=owner, office_id=other, name="Other house"))["property"]
    foreign = await _image(store, owner, other, other_prop["id"])
    with pytest.raises(FolioError, match="office"):
        await _call(
            "save_property", npub=owner, office_id=office_id, name="Primary Residence",
            property_id=prop["id"], display_photo_document_id=foreign["id"],
        )


async def test_display_photo_respects_selected_visibility(store, groups):
    _, owner = _person()
    _, steward = _person()
    _, advisor = _person()
    office_id = await _office(store, owner)
    await _join(owner, steward, office_id, "steward")
    await _join(owner, advisor, office_id, "advisor")
    prop = (await _call("save_property", npub=owner, office_id=office_id, name="Primary Residence"))["property"]
    photo = await _image(
        store, owner, office_id, prop["id"], visibility="selected", allowed_npubs=[steward],
    )
    saved = await _call(
        "save_property", npub=steward, office_id=office_id, name="Primary Residence",
        property_id=prop["id"], display_photo_document_id=photo["id"],
    )
    assert saved["property"]["display_photo_document_id"] == photo["id"]
    with pytest.raises(FolioError, match="cannot open"):
        await vault.require_display_photo(
            store, owner, office_id=office_id, subject_ref=format_ref("property", office_id, prop["id"]),
            document_id=photo["id"], caller=advisor, roles=["advisor"],
        )
    listed = await vault.list_documents(
        store, owner, office_id=office_id, caller=advisor, roles=["advisor"], owner=owner,
    )
    assert photo["id"] not in {row["id"] for row in listed["rows"]}


async def test_domain_keeps_photo_when_the_field_is_omitted(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="VanZandt"))["office"]["id"]
    prop = (await domain.save_property(store, npub, office_id=office, name="Primary Residence"))["property"]
    await domain.save_property(
        store, npub, office_id=office, name="Primary Residence", property_id=prop["id"],
        display_photo_document_id="doc-photo",
    )
    again = (await domain.save_property(
        store, npub, office_id=office, name="Primary Residence", property_id=prop["id"],
    ))["property"]
    assert again["display_photo_document_id"] == "doc-photo"
