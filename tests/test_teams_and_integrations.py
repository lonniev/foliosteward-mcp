"""Teams, GoodEarth site data, HomeData residence, Purser Fund, and commissions by ref."""

from __future__ import annotations

import os
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

os.environ.setdefault("TOLLBOOTH_NOSTR_OPERATOR_NSEC", PrivateKey().nsec)

from foliosteward_mcp import access, commissions, domain, server, teams
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref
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


def test_role_capabilities_map_manage_act_view_fund():
    assert list(teams.FOLIO_TEAM_POLICY.caps_for("principal")) == ["manage", "act", "view", "fund"]
    assert list(teams.FOLIO_TEAM_POLICY.caps_for("steward")) == ["manage", "act", "view", "fund"]
    assert list(teams.FOLIO_TEAM_POLICY.caps_for("staff")) == ["act", "view"]
    assert list(teams.FOLIO_TEAM_POLICY.caps_for("advisor")) == ["view"]


async def test_list_teams_members_roles_and_purser_funding_stay_put(store, groups, purser):
    """Pin the office team listing, member roles, and Purser fund read."""
    owner = _npub()
    crew = _npub()
    office_id = await _office(store, owner)
    await teams.seat_member(server.runtime, office_id, owner, "crew", crew, role="staff")

    listed = []
    for label in teams.TEAM_LABELS:
        group = await teams.get_team(server.runtime, office_id, label)
        page = await teams.list_members(server.runtime, office_id, label, limit=100, offset=0)
        listed.append({
            "team_id": teams.team_id(office_id, label),
            "office_id": office_id,
            "label": label,
            "name": (group or {}).get("name") or label,
            "member_count": int(page.get("total") or 0),
        })
    assert [row["label"] for row in listed] == ["crew", "family", "craftsmen", "advisors"]
    assert listed[0]["team_id"] == f"{office_id}:crew"
    assert listed[0]["member_count"] == 2
    assert listed[1]["member_count"] == 1

    crew_page = await teams.list_members(server.runtime, office_id, "crew")
    by_npub = {row["member_npub"]: row for row in crew_page["members"]}
    member = by_npub[crew]
    assert member["role"] == "staff"
    assert member["status"] == "active"
    assert member["capabilities"] == ["act", "view"]
    assert member["team_id"] == f"{office_id}:crew"
    assert member["label"] == "crew"
    assert by_npub[owner]["role"] == "principal"
    assert by_npub[owner]["capabilities"] == ["manage", "act", "view", "fund"]

    family = await teams.list_members(server.runtime, office_id, "family")
    assert family["members"][0]["member_npub"] == owner
    assert family["members"][0]["role"] == "principal"
    assert family["members"][0]["capabilities"] == ["manage", "act", "view", "fund"]

    purser.connected.add(owner)
    purser.orgs = [{
        "org_id": "org-1",
        "name": "Ashcombe",
        "members": [{"staff_npub": crew, "label": "Lee"}],
        "projects": [{"name": "Household"}],
        "operators": [],
        "organization": {"org_id": "org-1", "name": "Ashcombe"},
    }]
    funded = await domain.member_purser(purser, owner, crew)
    assert funded["success"] is True
    assert funded["member_npub"] == crew
    assert funded["sponsored"] is True
    assert funded["moves_sats"] is False
    assert funded["org_id"] == "org-1"
    assert "purser.tollbooth-dpyc.com/people?open=" in funded["href"]
    assert all(call[1] != "record_funding" for call in purser.calls)


def test_teams_adapter_is_the_only_group_rename_surface():
    source = Path(teams.__file__).read_text(encoding="utf-8")
    assert "create_owned_team" in source
    assert "FOLIO_TEAM_POLICY" in source
    assert "create_owned_group" not in source


async def test_saving_an_office_creates_labeled_teams(store, groups):
    owner = _npub()
    office_id = await _office(store, owner)
    rows = []
    for label in teams.TEAM_LABELS:
        page = await teams.list_members(server.runtime, office_id, label)
        rows.append(label)
        if label == "family":
            assert page["members"][0]["member_npub"] == owner
            assert "fund" in page["members"][0]["capabilities"]
    assert rows == ["crew", "family", "craftsmen", "advisors"]


async def test_staff_row_points_at_crew_membership(store, groups):
    owner = _npub()
    crew = _npub()
    office_id = await _office(store, owner)
    await teams.seat_member(server.runtime, office_id, owner, "crew", crew, role="staff")
    staff = await domain.save_staff(
        store, owner, office_id=office_id, name="Lee", staff_npub=crew, role="House",
        team_id=f"{office_id}:crew", member_npub=crew,
    )
    resolved = await teams.resolve_staff_membership(server.runtime, office_id, staff["staff"])
    assert resolved["team_id"] == f"{office_id}:crew"
    assert resolved["member_npub"] == crew
    listed = await access.list_collection(server.runtime, store, "staff", owner, office_id=office_id)
    assert listed["rows"][0]["npub"] == crew
    member = await groups.get_member(f"{office_id}:crew", crew)
    assert member is not None
    assert member["status"] == "active"


async def test_legacy_staff_without_membership_still_lists(store, groups):
    owner = _npub()
    saved = await access.save_office(server.runtime, store, owner, name="Ashcombe")
    office_id = saved["office"]["id"]
    await domain.save_staff(store, owner, office_id=office_id, name="Carlo", staff_npub=owner, role="Pilot")
    listed = await access.list_collection(server.runtime, store, "staff", owner, office_id=office_id)
    assert listed["rows"][0]["npub"] == owner
    assert listed["rows"][0]["name"] == "Carlo"


async def test_property_site_reads_goodearth_tools(store, groups, goodearth):
    owner = _npub()
    goodearth.connected.add(owner)
    goodearth.parcel = {
        "parcel_id": "SPAN-1", "record_id": "rec-1", "address": "12 Town Hill Rd",
        "acreage": 12.5, "source_id": "vt",
    }
    office_id = await _office(store, owner)
    prop = (await domain.save_property(
        store, owner, office_id=office_id, name="Farmhouse", parcel_id="SPAN-1", address="12 Town Hill Rd",
    ))["property"]
    prop["goodearth_plot_id"] = "blk-farm"
    await store.upsert("properties", owner, prop)
    site = await domain.property_site(store, goodearth, owner, prop["id"], owner)
    assert site["success"]
    assert site["ref"] == format_ref("property", office_id, prop["id"])
    tools = [call[1] for call in goodearth.calls]
    assert "parcel_outline" in tools
    assert "terrain_view" in tools
    assert "soil_profile" in tools
    assert "almanac" in tools
    assert site["terrain"]["elevation_m"]["max"] == 148


async def test_property_site_when_goodearth_is_down(store, groups, goodearth):
    owner = _npub()
    goodearth.connected.add(owner)
    goodearth.unreachable = True
    office_id = await _office(store, owner)
    prop = (await domain.save_property(
        store, owner, office_id=office_id, name="Farmhouse", parcel_id="SPAN-1",
    ))["property"]
    site = await domain.property_site(store, goodearth, owner, prop["id"], owner)
    assert site["success"]
    assert "Try later" in (site["errors"].get("parcel") or "")


async def test_residence_unlinked_is_honest_empty(store, groups, homedata):
    owner = _npub()
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    status = await domain.residence_status(store, homedata, owner, owner, property_id=prop["id"])
    assert status["success"]
    assert status["linked"] is False


def _status(*, publishing: str, role_attention: bool = True) -> dict:
    summary = {
        "devices": 2, "reachable": 1, "unreachable": 1, "battery_low": 1,
        "ranges": {"temperature": {"min": 18.4, "max": 18.4, "unit": "°C", "sensors": 1}},
        "states": {"contact": {"active": 1, "sensors": 1}},
    }
    if role_attention:
        summary["attention"] = [{"accessory": "Barn Door", "room": "Barn", "flags": ["unreachable"]}]
    return {
        "key": "home-farm", "home_id": "home-farm", "home": "Farmhouse",
        "last_snapshot_at": "2026-12-28T23:20:00Z", "typical_gap_seconds": 300,
        "publishing": publishing,
        "agents": [{"agent_npub": "npub1agent", "platform": "macCatalyst", "version": "1.2",
                    "last_snapshot_at": "2026-12-28T23:20:00Z", "typical_gap_seconds": 300, "publishing": publishing}],
        "summary": summary,
    }


async def test_residence_reads_home_status_by_home_id(store, groups, homedata):
    owner = _npub()
    homedata.connected.add(owner)
    homedata.owners.add(owner)
    homedata.home_status_by_id["home-farm"] = _status(publishing="live")
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    linked = await domain.link_residence_home(store, owner, property_id=prop["id"], home_id="home-farm")
    assert linked["home_id"] == "home-farm"
    status = await domain.residence_status(store, homedata, owner, owner, property_id=prop["id"])
    assert status["linked"] is True
    assert status["publishing"] == "live"
    assert status["publishing_label"] == "Live"
    assert status["role"] == "owner"
    assert status["summary"]["attention"][0]["accessory"] == "Barn Door"
    assert any(call[1] == "home_status" and call[2].get("home_id") == "home-farm" for call in homedata.calls)
    again = await domain.residence_status(store, homedata, owner, owner, property_id=prop["id"])
    assert again["home"] == "Farmhouse"
    assert sum(1 for call in homedata.calls if call[1] == "home_status") == 1


async def test_residence_shows_late_as_stale_and_silent(store, groups, homedata):
    owner = _npub()
    homedata.connected.add(owner)
    homedata.owners.add(owner)
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    await domain.link_residence_home(store, owner, property_id=prop["id"], home_id="home-farm")
    homedata.home_status_by_id["home-farm"] = _status(publishing="late")
    late = await domain.residence_status(store, homedata, owner, owner, property_id=prop["id"])
    assert late["publishing"] == "late"
    assert late["publishing_label"] == "Stale"
    from foliosteward_mcp.homedata import reset_status_cache
    reset_status_cache()
    homedata.home_status_by_id["home-farm"] = _status(publishing="silent")
    silent = await domain.residence_status(store, homedata, owner, owner, property_id=prop["id"])
    assert silent["publishing"] == "silent"
    assert silent["publishing_label"] == "Silent"


async def test_reader_sees_status_without_attention(store, groups, homedata):
    reader = _npub()
    homedata.connected.add(reader)
    homedata.readers.add(reader)
    homedata.home_status_by_id["home-farm"] = _status(publishing="live")
    owner = _npub()
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    await domain.link_residence_home(store, owner, property_id=prop["id"], home_id="home-farm")
    status = await domain.residence_status(store, homedata, owner, reader, property_id=prop["id"])
    assert status["role"] == "reader"
    assert "attention" not in status["summary"]
    assert "Barn Door" not in str(status)


async def test_non_member_is_honest_no_access(store, groups, homedata):
    stranger = _npub()
    homedata.connected.add(stranger)
    homedata.home_status_by_id["home-farm"] = _status(publishing="live")
    owner = _npub()
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    await domain.link_residence_home(store, owner, property_id=prop["id"], home_id="home-farm")
    status = await domain.residence_status(store, homedata, owner, stranger, property_id=prop["id"])
    assert status["success"] is True
    assert status["access"] == "none"
    assert "owner or a reader" in status["message"]
    assert "error" not in status
    assert "error_code" not in status


async def test_link_refuses_an_agent_npub(store, groups):
    owner = _npub()
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    with pytest.raises(FolioError, match="home.id"):
        await domain.link_residence_home(store, owner, property_id=prop["id"], home_id=owner)


async def test_my_homes_pages_and_keeps_role(homedata):
    owner = _npub()
    homedata.connected.add(owner)
    homedata.homes = [
        {"home_id": "home-a", "home": "A", "role": "owner", "agent_npub": owner, "key": "home-a"},
        {"home_id": "home-b", "home": "B", "role": "reader", "agent_npub": owner, "key": "home-b"},
        {"home_id": "", "home": "Old", "role": "owner", "agent_npub": owner, "key": owner},
    ]
    first = await domain.list_my_homes(homedata, owner, limit=1, offset=0)
    second = await domain.list_my_homes(homedata, owner, limit=1, offset=1)
    assert first["total"] == 3 and first["homes"][0]["home_id"] == "home-a"
    assert second["homes"][0]["role"] == "reader"
    assert first["limit"] == 1 and second["offset"] == 1


async def test_residence_when_homedata_is_down(store, groups, homedata):
    owner = _npub()
    homedata.connected.add(owner)
    homedata.unreachable = True
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    await domain.link_residence_home(store, owner, property_id=prop["id"], home_id="home-farm")
    status = await domain.residence_status(store, homedata, owner, owner, property_id=prop["id"])
    assert status["success"] is False
    assert status["error"] == "HomeData is not available. Try later."
    homedata.unreachable = False
    homedata.missing_home_status = True
    homedata.connected.add(owner)
    homedata.owners.add(owner)
    homedata.snapshot = {
        "home": {"id": "home-farm", "name": "Farmhouse"},
        "home_id": "home-farm",
        "taken_at": "2026-12-28T23:20:00Z",
        "devices": [
            {"accessory": "Barn Door", "room": "Barn", "reachable": False, "battery": {"low": True}, "readings": []},
            {"accessory": "Hall", "room": "Hall", "reachable": True, "readings": []},
        ],
    }
    missing = await domain.residence_status(store, homedata, owner, owner, property_id=prop["id"])
    assert missing["success"] is True
    assert missing["linked"] is True
    assert missing["home_id"] == "home-farm"
    assert missing["summary"]["devices"] == 2
    assert any(call[1] == "latest_snapshot" for call in homedata.calls)


async def test_my_homes_lists_homes_for_the_picker(homedata):
    owner = _npub()
    homedata.connected.add(owner)
    homedata.homes = [{"home_id": "home-farm", "home": "Farmhouse", "role": "owner", "agent_npub": owner}]
    listed = await domain.list_my_homes(homedata, owner)
    assert listed["homes"][0]["home_id"] == "home-farm"
    assert listed["homes"][0]["role"] == "owner"


async def test_member_purser_shows_sponsorship_and_never_moves_sats(purser):
    owner = _npub()
    member = _npub()
    purser.connected.add(owner)
    purser.orgs = [{
        "org_id": "org-1",
        "name": "Ashcombe",
        "members": [{"staff_npub": member, "label": "Lee"}],
        "projects": [{"name": "Household"}],
        "operators": [],
        "organization": {"org_id": "org-1", "name": "Ashcombe"},
    }]
    status = await domain.member_purser(purser, owner, member)
    assert status["success"]
    assert status["sponsored"] is True
    assert status["moves_sats"] is False
    assert "purser.tollbooth-dpyc.com/people?open=" in status["href"]
    assert all(call[1] != "record_funding" for call in purser.calls)


async def test_member_purser_when_down(purser):
    owner = _npub()
    purser.unreachable = True
    status = await domain.member_purser(purser, owner, _npub())
    assert status["success"] is False
    assert status["error"] == "Purser is not available. Try later."


async def test_commissions_filter_by_ref_and_seat_craftsmen(store, groups, taskbooth):
    owner = _npub()
    craftsman = _npub()
    taskbooth.connected.add(owner)
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    ref = format_ref("property", office_id, prop["id"])
    taskbooth.tasks = [
        {"task_id": "t1", "title": "Barn roof", "status": "open", "refs": [ref], "performer": craftsman},
        {"task_id": "t2", "title": "Other", "refs": ["folio://office/other/property/x"]},
    ]

    async def _seat(oid: str, steward: str, npub: str):
        return await teams.seat_member(server.runtime, oid, steward, "craftsmen", npub)

    listed = await commissions.list_commissions(
        [(store, owner, office_id)], taskbooth, owner, subject_ref=format_ref("property", office_id, prop["id"]), seat=_seat,
    )
    assert listed["success"]
    assert listed["ref"] == ref
    assert listed["total"] == 1
    assert listed["rows"][0]["title"] == "Barn roof"
    member = await groups.get_member(f"{office_id}:craftsmen", craftsman)
    assert member is not None
    assert member["status"] == "active"
    assert any(call[1] == "list_tasks" and call[2].get("ref") == ref for call in taskbooth.calls)


async def test_commissions_verify_a_taskbooth_hosted_team(store, groups, taskbooth):
    owner = _npub()
    craftsman = _npub()
    stranger = _npub()
    taskbooth.connected.add(owner)
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    ref = format_ref("property", office_id, prop["id"])
    hosted = taskbooth.host_member("crew-span", craftsman)
    taskbooth.tasks = [
        {"task_id": "t1", "title": "Barn roof", "refs": [ref], "performer": craftsman, "team_ref": hosted},
        {"task_id": "t2", "title": "Fence", "refs": [ref], "performer": stranger, "team_ref": hosted},
    ]

    async def _seat(oid: str, steward: str, npub: str):
        return await teams.seat_member(server.runtime, oid, steward, "craftsmen", npub)

    async def _check(team_ref: str, member_npub: str):
        from tollbooth.team_check import verify_team_capability

        from foliosteward_mcp.taskbooth import team_cache

        async def fetch(team: str, member: str, nonce: str):
            return await taskbooth.check_member(team, member, nonce, aud=server.runtime.operator_npub())

        return await verify_team_capability(
            team_ref=team_ref, member_npub=member_npub, capability="view",
            aud=server.runtime.operator_npub(), fetch=fetch, cache=team_cache(), home_label="TaskBooth",
        )

    listed = await commissions.list_commissions(
        [(store, owner, office_id)], taskbooth, owner, subject_ref=format_ref("property", office_id, prop["id"]),
        seat=_seat, check=_check,
    )
    assert listed["success"]
    seated = {row["member_npub"] for row in listed["craftsmen"]}
    assert craftsman in seated
    assert stranger not in seated
    assert any(call[1] == "check_team_member" for call in taskbooth.calls)


async def test_taskbooth_team_check_degrades_when_the_peer_is_down(store, groups, taskbooth):
    owner = _npub()
    craftsman = _npub()
    taskbooth.connected.add(owner)
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    ref = format_ref("property", office_id, prop["id"])
    hosted = taskbooth.host_member("crew-span", craftsman)
    taskbooth.tasks = [
        {"task_id": "t1", "title": "Barn roof", "refs": [ref], "performer": craftsman, "team_ref": hosted},
    ]
    taskbooth.check_down = True

    async def _check(team_ref: str, member_npub: str):
        from tollbooth.team_check import verify_team_capability

        from foliosteward_mcp.taskbooth import team_cache

        async def fetch(team: str, member: str, nonce: str):
            return await taskbooth.check_member(team, member, nonce, aud=server.runtime.operator_npub())

        return await verify_team_capability(
            team_ref=team_ref, member_npub=member_npub, capability="view",
            aud=server.runtime.operator_npub(), fetch=fetch, cache=team_cache(), home_label="TaskBooth",
        )

    listed = await commissions.list_commissions(
        [(store, owner, office_id)], taskbooth, owner, subject_ref=format_ref("property", office_id, prop["id"]),
        check=_check,
    )
    assert listed["success"] is True
    assert listed["rows"][0]["title"] == "Barn roof"
    assert listed["team_checks"][0]["success"] is False
    assert "try later" in listed["team_checks"][0]["error"]


async def test_commissions_when_taskbooth_is_down(store, groups, taskbooth):
    owner = _npub()
    taskbooth.unreachable = True
    office_id = await _office(store, owner)
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Farmhouse"))["property"]
    listed = await commissions.list_commissions(
        [(store, owner, office_id)], taskbooth, owner, subject_ref=format_ref("property", office_id, prop["id"]),
    )
    assert (listed["success"], listed["rows"]) == (True, [])
    assert listed["market_error"] == "TaskBooth is not available. Try later."


async def test_property_site_reads_a_linked_plot_without_office_service_override(store, groups, goodearth):
    owner = _npub()
    goodearth.connected.add(owner)
    office_id = await _office(store, owner)
    services = (await domain.get_office_services(store, owner, office_id))["services"]
    assert services["goodearth_service"] == ""
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Primary Residence"))["property"]
    prop["goodearth_plot_id"] = "map-mtgjwprp"
    await store.upsert("properties", owner, prop)
    site = await domain.property_site(store, goodearth, owner, prop["id"], owner)
    assert site["success"] is True
    assert site["linked"] is True
    assert site["plot_id"] == "map-mtgjwprp"
    tools = [call[1] for call in goodearth.calls]
    assert "terrain_view" in tools
    assert "soil_profile" in tools
    assert "almanac" in tools
    assert site["terrain"]["elevation_m"]["max"] == 148


async def test_property_site_names_funding_instead_of_unavailable(store, groups, goodearth):
    owner = _npub()
    goodearth.connected.add(owner)
    goodearth.unfunded = True
    office_id = await _office(store, owner)
    prop = (await domain.save_property(
        store, owner, office_id=office_id, name="Primary Residence", parcel_id="SPAN-1",
    ))["property"]
    prop["goodearth_plot_id"] = "map-mtgjwprp"
    await store.upsert("properties", owner, prop)
    site = await domain.property_site(store, goodearth, owner, prop["id"], owner)
    assert site["success"] is True
    assert site["site_code"] == "insufficient_balance"
    assert "error_code" not in site
    assert site["errors"]["parcel"] == "Needs funding."
    assert "not available" not in (site["errors"].get("terrain") or "").lower()


async def test_residence_reads_a_linked_home_without_office_homedata_agent(store, groups, homedata):
    owner = _npub()
    homedata.connected.add(owner)
    homedata.owners.add(owner)
    homedata.home_status_by_id["2b7723d4-1905-44b2-b7fa-a91fd2a40330"] = _status(publishing="live")
    office_id = await _office(store, owner)
    services = (await domain.get_office_services(store, owner, office_id))["services"]
    assert services["homedata_agent"] == ""
    prop = (await domain.save_property(store, owner, office_id=office_id, name="Primary Residence"))["property"]
    await domain.link_residence_home(
        store, owner, property_id=prop["id"], home_id="2b7723d4-1905-44b2-b7fa-a91fd2a40330",
    )
    status = await domain.residence_status(store, homedata, owner, owner, property_id=prop["id"])
    assert status["success"] is True
    assert status["linked"] is True
    assert status["publishing"] == "live"
    stored = await store.get_row("properties", owner, prop["id"])
    assert stored["homedata_home_id"] == "2b7723d4-1905-44b2-b7fa-a91fd2a40330"
    home = await domain.property_home(store, homedata, owner, prop["id"], owner)
    assert home["linked"] is True
    assert home["home_id"] == "2b7723d4-1905-44b2-b7fa-a91fd2a40330"
