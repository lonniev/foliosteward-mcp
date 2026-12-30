"""Office membership, role gates, and the absent save_member tools."""

from __future__ import annotations

import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

# The runtime reads the operator key from the environment on first use.
os.environ.setdefault("TOLLBOOTH_NOSTR_OPERATOR_NSEC", PrivateKey().nsec)

from foliosteward_mcp import access, domain, server
from foliosteward_mcp.errors import FolioError
from tests.memory_groups import MemoryGroupStore

INVITE_NONCE = "quiet-fern-22"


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
    assert accepted["role"] == role


def _npub() -> str:
    return PrivateKey().public_key.bech32()


async def test_folio_group_policy_names_the_four_office_roles():
    policy = server.runtime.team_policy
    assert policy is not None
    assert policy.roles == ("principal", "steward", "staff", "advisor")
    assert policy.owner_role == "principal"
    assert policy.roles_with("manage") == ("principal", "steward")
    assert policy.caps_for("staff") == ("act", "view")
    assert policy.caps_for("advisor") == ("view",)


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
    await _join(owner, staff, office_id, "staff")
    page = await access.list_collection(server.runtime, store, "work_orders", staff, office_id=office_id)
    assert page["total"] == 1
    assert page["your_roles"] == ["staff"]
    assert page["rows"][0]["your_roles"] == ["staff"]
    with pytest.raises(FolioError, match="principal, steward"):
        await access.owner_for_office_write(server.runtime, store, staff, office_id)
    with pytest.raises(FolioError, match="principal, steward, advisor"):
        await access.list_collection(server.runtime, store, "rolodex", staff, office_id=office_id)


async def test_advisor_reads_rolodex_and_not_work_orders(store, groups):
    owner = _npub()
    advisor = _npub()
    saved = await access.save_office(server.runtime, store, owner, name="Ashcombe")
    office_id = saved["office"]["id"]
    await domain.save_rolodex(
        store, owner, office_id=office_id, category="lawyer", name="Counsel", contact_npub=advisor,
    )
    await _join(owner, advisor, office_id, "advisor")
    page = await access.list_collection(server.runtime, store, "rolodex", advisor, office_id=office_id)
    assert page["total"] == 1
    assert page["your_roles"] == ["advisor"]
    with pytest.raises(FolioError, match="principal, steward, staff"):
        await access.list_collection(server.runtime, store, "work_orders", advisor, office_id=office_id)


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
