"""Office membership, role gates, and the absent save_member tools."""

from __future__ import annotations

import hashlib
import json
import time

import pytest
from pynostr.key import PrivateKey
from tollbooth.identity_credential import DEFAULT_GROUP_MEMBERSHIP_TTL_SECONDS, sign_group_membership

from foliosteward_mcp import access, domain, server
from foliosteward_mcp.errors import FolioError
from tests.memory_groups import MemoryGroupStore


@pytest.fixture
def groups(monkeypatch):
    key = PrivateKey()
    monkeypatch.setenv("TOLLBOOTH_NOSTR_OPERATOR_NSEC", key.nsec)
    server.runtime._nsec = None
    server.runtime._operator_pubkey_hex = None
    memory = MemoryGroupStore()
    server.runtime._group_store = memory

    async def _proven(_npub: str):
        return None

    monkeypatch.setattr(server.runtime, "require_caller_proof", _proven)

    class _Revocations:
        async def is_revoked(self, *_args, **_kwargs):
            return False

    async def _revocations():
        return _Revocations()

    monkeypatch.setattr(server.runtime, "proof_grant_revocations", _revocations)
    yield memory
    server.runtime._group_store = None
    server.runtime._nsec = None


def _npub() -> str:
    return PrivateKey().public_key.bech32()


async def test_folio_group_policy_names_the_four_office_roles():
    policy = server.runtime.group_policy
    assert policy is not None
    assert policy.roles == ("principal", "steward", "staff", "advisor")
    assert policy.owner_role == "principal"
    assert policy.invite_roles == ("principal", "steward")
    assert policy.remove_roles == ("principal", "steward")


async def test_group_tools_are_registered_and_save_member_is_absent():
    names = {tool.name for tool in await server.mcp.list_tools()}
    for capability in (
        "create_group",
        "list_groups",
        "get_group",
        "invite_group_member",
        "accept_group_invite",
        "decline_group_invite",
        "leave_group",
        "remove_group_member",
        "list_group_members",
        "dissolve_group",
        "list_pending_office_invites",
    ):
        assert f"foliosteward_{capability}" in names
    assert "foliosteward_save_member" not in names
    assert "foliosteward_remove_member" not in names


async def test_creating_an_office_makes_the_creator_principal(store, groups):
    owner = _npub()
    saved = await access.save_office(server.runtime, store, owner, name="Ashcombe", short="Ashcombe")
    office_id = saved["office"]["id"]
    assert saved["your_roles"] == ["principal"]
    assert saved["office"]["your_roles"] == ["principal"]
    group = await groups.get(office_id)
    assert group is not None
    assert group["owner_npub"] == owner
    member = await groups.get_member(office_id, owner)
    assert member is not None
    assert member["role"] == "principal"
    assert member["status"] == "active"


async def test_staff_can_read_work_orders_and_cannot_write(store, groups):
    owner = _npub()
    staff = _npub()
    saved = await access.save_office(server.runtime, store, owner, name="Ashcombe")
    office_id = saved["office"]["id"]
    await domain.save_work_order(store, owner, office_id=office_id, task="Slate ridge")
    envelope_owner = await groups.get_member(office_id, owner)
    assert envelope_owner is not None
    # Activate staff with the owner's signed membership pattern by inviting then
    # writing an active row the runtime can verify.
    challenge = hashlib.sha256(b"staff").hexdigest()
    grant = sign_group_membership(
        staff, owner, server.runtime._get_nsec(),
        group_id=office_id, role="staff", origin="invite",
        challenge_hash=challenge, approver_sig=challenge, approver_event_id="test",
        ttl_seconds=DEFAULT_GROUP_MEMBERSHIP_TTL_SECONDS,
    )
    groups.members[(office_id, staff)] = {
        "group_id": office_id, "member_npub": staff, "role": "staff", "status": "active",
        "invited_by": owner, "expires_at": int(time.time()) + DEFAULT_GROUP_MEMBERSHIP_TTL_SECONDS,
        "envelope": json.dumps({"grant": json.loads(grant)}),
    }
    page = await access.list_collection(server.runtime, store, "work_orders", staff, office_id=office_id)
    assert page["total"] == 1
    assert page["your_roles"] == ["staff"]
    assert page["rows"][0]["your_roles"] == ["staff"]
    with pytest.raises(FolioError, match="principal, steward"):
        await access.owner_for_office_write(server.runtime, store, staff, office_id)
    with pytest.raises(FolioError, match="principal, steward, advisor"):
        await access.list_collection(server.runtime, store, "rolodex", staff, office_id=office_id)


async def test_advisor_reads_rolodex_and_not_devices(store, groups):
    owner = _npub()
    advisor = _npub()
    saved = await access.save_office(server.runtime, store, owner, name="Ashcombe")
    office_id = saved["office"]["id"]
    await domain.save_rolodex(
        store, owner, office_id=office_id, category="lawyer", name="Counsel", contact_npub=advisor,
    )
    challenge = hashlib.sha256(b"advisor").hexdigest()
    grant = sign_group_membership(
        advisor, owner, server.runtime._get_nsec(),
        group_id=office_id, role="advisor", origin="invite",
        challenge_hash=challenge, approver_sig=challenge, approver_event_id="test",
        ttl_seconds=DEFAULT_GROUP_MEMBERSHIP_TTL_SECONDS,
    )
    groups.members[(office_id, advisor)] = {
        "group_id": office_id, "member_npub": advisor, "role": "advisor", "status": "active",
        "invited_by": owner, "expires_at": int(time.time()) + DEFAULT_GROUP_MEMBERSHIP_TTL_SECONDS,
        "envelope": json.dumps({"grant": json.loads(grant)}),
    }
    page = await access.list_collection(server.runtime, store, "rolodex", advisor, office_id=office_id)
    assert page["total"] == 1
    assert page["your_roles"] == ["advisor"]
    with pytest.raises(FolioError, match="principal, steward, staff"):
        await access.list_collection(server.runtime, store, "devices", advisor, office_id=office_id)


async def test_pending_invite_is_listed_for_the_invitee(store, groups):
    owner = _npub()
    invitee = _npub()
    saved = await access.save_office(server.runtime, store, owner, name="Ashcombe")
    office_id = saved["office"]["id"]
    await groups.put_invite(office_id, invitee, role="steward", invited_by=owner, expires_at=2**31)
    page = await access.list_pending_invites(server.runtime, invitee)
    assert page["total"] == 1
    assert page["rows"][0]["group_id"] == office_id
    assert page["rows"][0]["role"] == "steward"


async def test_legacy_office_without_a_group_bootstraps_the_owner(store, groups):
    owner = _npub()
    saved = await domain.save_office(store, owner, name="Ashcombe")
    office_id = saved["office"]["id"]
    assert await groups.get(office_id) is None
    listed = await access.list_offices(server.runtime, store, owner)
    assert listed["total"] == 1
    assert listed["rows"][0]["your_roles"] == ["principal"]
    member = await groups.get_member(office_id, owner)
    assert member is not None
    assert member["role"] == "principal"
    assert member["status"] == "active"
    again = await access.list_offices(server.runtime, store, owner)
    assert again["total"] == 1
    assert await groups.get(office_id) is not None


async def test_bootstrap_pages_past_one_hundred_legacy_offices(store, groups):
    owner = _npub()
    ids = []
    for index in range(101):
        saved = await domain.save_office(store, owner, name=f"Office {index}")
        ids.append(saved["office"]["id"])
    listed = await access.list_offices(server.runtime, store, owner, limit=100, offset=0)
    assert listed["total"] == 101
    rest = await access.list_offices(server.runtime, store, owner, limit=100, offset=100)
    assert len(rest["rows"]) == 1
    for office_id in ids:
        member = await groups.get_member(office_id, owner)
        assert member is not None and member["role"] == "principal"


async def test_cross_office_collection_pages_past_one_hundred_rows(store, groups):
    owner = _npub()
    saved = await access.save_office(server.runtime, store, owner, name="Ashcombe")
    office_id = saved["office"]["id"]
    for index in range(101):
        await domain.save_work_order(store, owner, office_id=office_id, task=f"Task {index}")
    first = await access.list_collection(
        server.runtime, store, "work_orders", owner, office_id="all", limit=100, offset=0,
    )
    rest = await access.list_collection(
        server.runtime, store, "work_orders", owner, office_id="all", limit=100, offset=100,
    )
    assert first["total"] == 101
    assert len(first["rows"]) == 100
    assert rest["total"] == 101
    assert len(rest["rows"]) == 1
    tasks = {row["task"] for row in first["rows"]} | {row["task"] for row in rest["rows"]}
    assert tasks == {f"Task {index}" for index in range(101)}
