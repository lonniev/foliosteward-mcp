"""People keeps every rolodex contact and team member, and links only a clear match."""

from __future__ import annotations

import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

os.environ.setdefault("TOLLBOOTH_NOSTR_OPERATOR_NSEC", PrivateKey().nsec)

from foliosteward_mcp import access, domain, people, server, teams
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


def _npub() -> str:
    return PrivateKey().public_key.bech32()


async def _office(store, owner: str) -> str:
    saved = await access.save_office(server.runtime, store, owner, name="Ashcombe", short="Ashcombe")
    return saved["office"]["id"]


async def test_rolodex_staff_and_team_rows_stay_readable(store, groups):
    """Pin the records People must keep: a contact, a crew seat, and a family seat."""
    owner = _npub()
    contact = _npub()
    crew = _npub()
    family = _npub()
    office_id = await _office(store, owner)
    saved = await domain.save_rolodex(
        store, owner, office_id=office_id, category="lawyer", name="Ada Counsel",
        contact_npub=contact, custom_fields=[{"key": "email", "value": "ada@example.test"}],
    )
    await domain.save_staff(store, owner, office_id=office_id, name="Bea Crew", staff_npub=crew, role="Housekeeper")
    await teams.seat_member(server.runtime, office_id, owner, "crew", crew, role="staff")
    await teams.seat_member(server.runtime, office_id, owner, "family", family, role="principal")

    contacts = await domain.list_collection(store, "rolodex", owner, office_id=office_id, limit=20, offset=0)
    staff = await domain.list_collection(store, "staff", owner, office_id=office_id, limit=20, offset=0)
    crew_page = await teams.list_members(server.runtime, office_id, "crew", limit=20, offset=0)
    family_page = await teams.list_members(server.runtime, office_id, "family", limit=20, offset=0)

    assert contacts["rows"][0]["id"] == saved["entry"]["id"]
    assert contacts["rows"][0]["npub"] == contact
    assert staff["rows"][0]["npub"] == crew
    assert any(row["member_npub"] == crew for row in crew_page["members"])
    assert any(row["member_npub"] == family for row in family_page["members"])


def test_same_person_only_on_npub_or_name_plus_contact():
    left = {"name": "Ada Counsel", "npub": "", "email": "ada@example.test", "phone": ""}
    same_mail = {"name": "Ada Counsel", "npub": "", "email": "ada@example.test", "phone": ""}
    name_only = {"name": "Ada Counsel", "npub": "", "email": "", "phone": ""}
    other_mail = {"name": "Ada Counsel", "npub": "", "email": "other@example.test", "phone": ""}
    npub = _npub()
    assert people.same_person(left, same_mail)
    assert people.same_person({"name": "A", "npub": npub}, {"name": "B", "npub": npub})
    assert not people.same_person(left, name_only)
    assert not people.same_person(left, other_mail)


async def test_list_people_keeps_unmatched_records_and_links_a_clear_match(store, groups):
    owner = _npub()
    shared = _npub()
    office_id = await _office(store, owner)
    await domain.save_rolodex(
        store, owner, office_id=office_id, category="lawyer", name="Ada Counsel",
        contact_npub=shared, custom_fields=[{"key": "email", "value": "ada@example.test"}],
    )
    await domain.save_staff(
        store, owner, office_id=office_id, name="Ada Counsel", staff_npub=shared, role="Counsel",
        custom_fields=[{"key": "email", "value": "ada@example.test"}],
    )
    await teams.seat_member(server.runtime, office_id, owner, "crew", shared, role="staff")
    loner = _npub()
    await domain.save_rolodex(
        store, owner, office_id=office_id, category="clergy", name="Ada Counsel",
        contact_npub=loner, custom_fields=[{"key": "phone", "value": "555-0100"}],
    )

    page = await people.list_people(server.runtime, store, owner, office_id=office_id, limit=50, offset=0)
    names = [row["name"] for row in page["rows"]]
    assert names.count("Ada Counsel") == 2
    linked = next(row for row in page["rows"] if row["npub"] == shared)
    assert "crew" in linked["teams"]
    assert linked["staff_id"]
    separate = next(row for row in page["rows"] if row["npub"] == loner)
    assert separate["teams"] == []

    again = await people.list_people(server.runtime, store, owner, office_id=office_id, limit=50, offset=0)
    assert [row["id"] for row in again["rows"]] == [row["id"] for row in page["rows"]]
    contacts = await domain.list_collection(store, "rolodex", owner, office_id=office_id, limit=20, offset=0)
    staff = await domain.list_collection(store, "staff", owner, office_id=office_id, limit=20, offset=0)
    assert contacts["total"] == 2
    assert staff["total"] == 1


async def test_save_person_and_list_people_agree_on_sign_in(store, groups):
    owner = _npub()
    keyed = _npub()
    office_id = await _office(store, owner)
    with_key = await people.save_person(
        store, owner, office_id=office_id, name="Pat Owner", category="owner",
        contact_npub=keyed,
    )
    blank = await people.save_person(
        store, owner, office_id=office_id, name="Family Cousin", category="family",
        contact_npub="",
    )
    assert with_key["sign_in"] is True
    assert blank["sign_in"] is False
    page = await people.list_people(server.runtime, store, owner, office_id=office_id, limit=20, offset=0)
    by_name = {row["name"]: row for row in page["rows"]}
    assert by_name["Pat Owner"]["sign_in"] is True
    assert by_name["Family Cousin"]["sign_in"] is False
    assert by_name["Pat Owner"]["sign_in"] is with_key["sign_in"]
    assert by_name["Family Cousin"]["sign_in"] is blank["sign_in"]
    assert people.person_sign_in(keyed) is True
    assert people.person_sign_in("") is False
