"""Family asset reservations: overlap, authorization, pagination, time zones."""

from __future__ import annotations

import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from pynostr.key import PrivateKey
from tollbooth.tools.proof import ApprovalReply

os.environ.setdefault("TOLLBOOTH_NOSTR_OPERATOR_NSEC", PrivateKey().nsec)

from foliosteward_mcp import access, bookings, domain, server, sops
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref
from tests.memory_groups import MemoryGroupStore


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
        return {"success": True, "nonce": "quiet-fern-22"}

    async def _collected(*_args, **_kwargs):
        return ApprovalReply(payload={"confirm": "ok"}, patron_sig="ab" * 64, patron_event_id="seal-1", popped=1)

    monkeypatch.setattr("tollbooth.tools.teams.send_approval_request", _sent)
    monkeypatch.setattr("tollbooth.tools.teams.collect_signed_approval", _collected)
    yield memory


def _npub() -> str:
    return PrivateKey().public_key.bech32()


async def _call(name: str, **arguments):
    tool = await server.mcp.get_tool(f"foliosteward_{name}")
    assert tool is not None
    fn = tool.fn
    wrapped = getattr(fn, "__wrapped__", fn)
    return await wrapped(**arguments)


async def _join(owner: str, member: str, office_id: str, role: str) -> None:
    invited = await _call(
        "invite_team_member", npub=owner, team_ref=office_id, member_npub=member, role=role,
    )
    assert invited["success"], invited
    accepted = await _call(
        "accept_team_invite", npub=member, team_ref=office_id, nonce=invited["nonce"],
    )
    assert accepted["success"], accepted


async def _office_with_asset(store, owner: str) -> tuple[str, str, str]:
    office = (await access.save_office(server.runtime, store, owner, name="Ashcombe"))["office"]["id"]
    asset = (await domain.save_asset(
        store, owner, office_id=office, tags="Auto", name="Land Rover",
    ))["asset"]
    return office, asset["id"], format_ref("asset", office, asset["id"])


async def test_request_rejects_overlap_with_a_confirmed_booking(store, groups):
    owner = _npub()
    office, asset_id, _ref = await _office_with_asset(store, owner)
    first = await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-06-01", ends_on="2027-06-10", holder_name="Ada",
        timezone="America/New_York", confirm=True, can_confirm=True,
    )
    assert first["booking"]["status"] == "confirmed"
    with pytest.raises(bookings.BookingConflict, match="Ada") as caught:
        await bookings.request_booking(
            store, owner, office_id=office, created_by=owner, asset_id=asset_id,
            starts_on="2027-06-08", ends_on="2027-06-12", holder_name="Bea",
            timezone="America/New_York",
        )
    assert caught.value.conflict["id"] == first["booking"]["id"]
    assert caught.value.conflict["starts_on"] == "2027-06-01"
    requested = await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-07-01", ends_on="2027-07-03", holder_name="Cam",
        timezone="America/New_York",
    )
    assert requested["booking"]["status"] == "requested"
    neighbor = await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-06-11", ends_on="2027-06-12", holder_name="Dee",
        timezone="America/New_York",
    )
    assert neighbor["booking"]["holder_name"] == "Dee"


async def test_requested_bookings_may_overlap_until_one_is_confirmed(store, groups):
    owner = _npub()
    office, asset_id, _ref = await _office_with_asset(store, owner)
    first = await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-08-01T10:00:00", ends_on="2027-08-01T14:00:00",
        holder_name="Ada", timezone="America/Chicago",
    )
    second = await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-08-01T12:00:00", ends_on="2027-08-01T16:00:00",
        holder_name="Bea", timezone="America/Chicago",
    )
    confirmed = await bookings.confirm_booking(store, owner, booking_id=first["booking"]["id"])
    assert confirmed["booking"]["status"] == "confirmed"
    with pytest.raises(bookings.BookingConflict, match="Ada"):
        await bookings.confirm_booking(store, owner, booking_id=second["booking"]["id"])


async def test_adjacent_datetimes_do_not_overlap_and_zones_are_honored(store, groups):
    owner = _npub()
    office, asset_id, _ref = await _office_with_asset(store, owner)
    await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-09-01T10:00:00", ends_on="2027-09-01T12:00:00",
        holder_name="Ada", timezone="America/New_York", confirm=True, can_confirm=True,
    )
    later = await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-09-01T12:00:00", ends_on="2027-09-01T14:00:00",
        holder_name="Bea", timezone="America/New_York", confirm=True, can_confirm=True,
    )
    assert later["booking"]["status"] == "confirmed"
    # 09:00 Chicago is 10:00 New York, so this overlaps Ada.
    with pytest.raises(bookings.BookingConflict, match="Ada"):
        await bookings.request_booking(
            store, owner, office_id=office, created_by=owner, asset_id=asset_id,
            starts_on="2027-09-01T09:00:00", ends_on="2027-09-01T11:00:00",
            holder_name="Cam", timezone="America/Chicago",
        )
    # 13:00 Chicago is 14:00 New York, so this starts when Bea ends.
    chicago = await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-09-01T13:00:00", ends_on="2027-09-01T15:00:00",
        holder_name="Cam", timezone="America/Chicago", confirm=True, can_confirm=True,
    )
    assert chicago["booking"]["timezone"] == "America/Chicago"
    assert chicago["booking"]["status"] == "confirmed"
    with pytest.raises(FolioError, match="timezone"):
        await bookings.request_booking(
            store, owner, office_id=office, created_by=owner, asset_id=asset_id,
            starts_on="2027-10-01", ends_on="2027-10-02", holder_name="Dee",
            timezone="Not/AZone",
        )
    with pytest.raises(FolioError, match="starts_on"):
        await bookings.request_booking(
            store, owner, office_id=office, created_by=owner, asset_id=asset_id,
            starts_on="2027-10-02T15:00:00", ends_on="2027-10-02T15:00:00",
            holder_name="Eve", timezone="UTC",
        )


async def test_member_can_request_and_cancel_own_staff_cannot_confirm(store, groups):
    owner = _npub()
    member = _npub()
    other = _npub()
    office, asset_id, _ref = await _office_with_asset(store, owner)
    await _join(owner, member, office, "staff")
    await _join(owner, other, office, "staff")
    asked = await _call(
        "request_booking", office_id=office, asset_id=asset_id, npub=member,
        starts_on="2027-05-01", ends_on="2027-05-03", holder_name="Member",
        timezone="UTC", purpose="Weekend",
    )
    assert asked["success"] is True
    assert asked["booking"]["status"] == "requested"
    assert asked["booking"]["created_by"] == member
    listed = await _call("list_bookings", office_id=office, asset_id=asset_id, npub=member)
    assert listed["total"] == 1
    assert listed["rows"][0]["holder_name"] == "Member"
    assert "notes" not in listed["rows"][0]
    full = await _call("get_booking", booking_id=asked["booking"]["id"], npub=member)
    assert full["booking"]["purpose"] == "Weekend"
    with pytest.raises(FolioError, match="principal or steward"):
        await _call("confirm_booking", booking_id=asked["booking"]["id"], npub=member)
    with pytest.raises(FolioError, match="your own"):
        await _call("cancel_booking", booking_id=asked["booking"]["id"], npub=other)
    canceled = await _call("cancel_booking", booking_id=asked["booking"]["id"], npub=member)
    assert canceled["booking"]["status"] == "canceled"
    confirmed = await _call(
        "request_booking", office_id=office, asset_id=asset_id, npub=owner,
        starts_on="2027-05-10", ends_on="2027-05-12", holder_name="Principal",
        confirm=True,
    )
    assert confirmed["booking"]["status"] == "confirmed"
    pending = await _call(
        "request_booking", office_id=office, asset_id=asset_id, npub=member,
        starts_on="2027-05-20", ends_on="2027-05-21", holder_name="Member",
    )
    done = await _call("confirm_booking", booking_id=pending["booking"]["id"], npub=owner)
    assert done["booking"]["status"] == "confirmed"


async def test_list_bookings_pages_with_cursor_and_date_range(store, groups):
    owner = _npub()
    office, asset_id, _ref = await _office_with_asset(store, owner)
    for day in range(1, 6):
        await bookings.request_booking(
            store, owner, office_id=office, created_by=owner, asset_id=asset_id,
            starts_on=f"2027-04-0{day}", ends_on=f"2027-04-0{day}",
            holder_name=f"Guest {day}", confirm=True, can_confirm=True,
        )
    first = await _call(
        "list_bookings", office_id=office, asset_id=asset_id, npub=owner, limit=2, offset=0,
    )
    assert first["total"] == 5
    assert len(first["rows"]) == 2
    assert first["nextCursor"] == "2"
    rest = await _call(
        "list_bookings", office_id=office, asset_id=asset_id, npub=owner, limit=2, cursor=first["nextCursor"],
    )
    assert len(rest["rows"]) == 2
    window = await _call(
        "list_bookings", office_id=office, asset_id=asset_id, npub=owner,
        starts_on="2027-04-03", ends_on="2027-04-04", limit=20,
    )
    assert window["total"] == 2
    assert {row["starts_on"] for row in window["rows"]} == {"2027-04-03", "2027-04-04"}


@pytest.mark.parametrize("zone", ["UTC", "America/New_York", "Asia/Tokyo"])
async def test_list_bookings_with_one_open_end_keeps_the_rows(store, groups, zone):
    """The property calendar asks from the first of the month onward, with no end."""
    owner = _npub()
    office, asset_id, _ref = await _office_with_asset(store, owner)
    await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-04-03", ends_on="2027-04-05", holder_name="Guest", timezone=zone,
    )

    async def total(**window):
        page = await _call(
            "list_bookings", office_id=office, asset_id=asset_id, npub=owner, timezone=zone, **window,
        )
        return page["total"]

    assert await total(starts_on="2027-04-01") == 1
    assert await total(starts_on="2027-04-05") == 1
    assert await total(starts_on="2027-04-06") == 0
    assert await total(ends_on="2027-04-30") == 1
    assert await total(ends_on="2027-04-03") == 1
    assert await total(ends_on="2027-04-02") == 0


async def test_a_date_past_the_calendar_is_refused_by_name(store, groups):
    owner = _npub()
    office, asset_id, _ref = await _office_with_asset(store, owner)
    with pytest.raises(FolioError, match="out of range"):
        await bookings.request_booking(
            store, owner, office_id=office, created_by=owner, asset_id=asset_id,
            starts_on="2027-04-03", ends_on="9999-12-31", holder_name="Guest",
        )


async def test_maintenance_window_blocks_a_booking_until_principal_overrides(store, groups):
    owner = _npub()
    member = _npub()
    office, asset_id, ref = await _office_with_asset(store, owner)
    await _join(owner, member, office, "staff")
    asset = await store.get_row("assets", owner, asset_id)
    await domain.save_task(
        store, owner, office_id=office, title="Yard service", subject=asset["name"], due="2027-06-05",
    )
    with pytest.raises(bookings.BookingConflict, match="Yard service") as caught:
        await bookings.request_booking(
            store, owner, office_id=office, created_by=member, asset_id=asset_id,
            starts_on="2027-06-01", ends_on="2027-06-10", holder_name="Member",
        )
    assert caught.value.conflict["due"] == "2027-06-05"
    with pytest.raises(bookings.BookingConflict, match="Yard service"):
        await bookings.request_booking(
            store, owner, office_id=office, created_by=member, asset_id=asset_id,
            starts_on="2027-06-01", ends_on="2027-06-10", holder_name="Member",
            override=True, can_confirm=False,
        )
    saved = await bookings.request_booking(
        store, owner, office_id=office, created_by=owner, asset_id=asset_id,
        starts_on="2027-06-01", ends_on="2027-06-10", holder_name="Principal",
        confirm=True, can_confirm=True, override=True,
    )
    assert saved["booking"]["status"] == "confirmed"
    await sops.save_sop(
        store, owner, office_id=office, subject_ref=ref, title="Oil change",
        category="maintenance", cadence="on_demand", next_due="2027-07-04",
    )
    with pytest.raises(bookings.BookingConflict, match="Oil change"):
        await bookings.request_booking(
            store, owner, office_id=office, created_by=member, subject_ref=ref,
            starts_on="2027-07-04", ends_on="2027-07-04", holder_name="Member",
        )
    for cadence in ("daily", "weekly"):
        await sops.save_sop(
            store, owner, office_id=office, subject_ref=ref, title=f"{cadence} round", cadence=cadence, next_due="2027-08-04",
        )
    lived_around = await bookings.request_booking(
        store, owner, office_id=office, created_by=member, subject_ref=ref,
        starts_on="2027-08-04", ends_on="2027-08-04", holder_name="Member",
    )
    assert lived_around["success"]


async def test_save_booking_is_absent_and_new_tools_keep_stable_ids():
    names = {tool.name for tool in await server.mcp.list_tools()}
    assert "foliosteward_save_booking" not in names
    assert "foliosteward_request_booking" in names
    assert "foliosteward_update_booking" in names


async def test_new_booking_tools_are_registered_with_stable_ids():
    tools = {tool.name: tool for tool in await server.mcp.list_tools()}
    registry = server.runtime._tool_registry
    expected = {
        "foliosteward_get_booking": server.GET_BOOKING_UUID,
        "foliosteward_request_booking": server.REQUEST_BOOKING_UUID,
        "foliosteward_update_booking": server.UPDATE_BOOKING_UUID,
        "foliosteward_cancel_booking": server.CANCEL_BOOKING_UUID,
        "foliosteward_confirm_booking": server.CONFIRM_BOOKING_UUID,
    }
    for name, tool_id in expected.items():
        assert name in tools
        assert tool_id in registry
    schema = tools["foliosteward_list_bookings"].parameters
    properties = schema.get("properties", schema)
    for field in ("limit", "offset", "cursor", "asset_id", "starts_on", "ends_on"):
        assert field in properties


async def _cottage(store, owner: str) -> tuple[str, str, list[str], list[str]]:
    office = (await access.save_office(server.runtime, store, owner, name="Ashcombe"))["office"]["id"]
    homes = [
        (await store.upsert("properties", owner, {"id": f"prp-{name}", "office_id": office, "name": name}))["id"]
        for name in ("cottage", "lodge")
    ]
    zones = [
        (await domain.save_zone(store, owner, office_id=office, property_id=home, name=name))["zone"]["id"]
        for home, name in ((homes[0], "East Room"), (homes[0], "West Room"), (homes[1], "Loft"))
    ]
    return office, format_ref("property", office, homes[0]), zones, homes


async def test_a_booking_holds_rooms_and_names_guests(store, groups):
    owner = _npub()
    office, cottage, (east, west, loft), _homes = await _cottage(store, owner)
    _o, asset_id, _ref = office, *(await _office_with_asset(store, owner))[1:]
    stay = {"npub": owner, "office_id": office, "subject_ref": cottage, "starts_on": "2027-06-04",
            "ends_on": "2027-06-06", "timezone": "America/New_York", "confirm": True}
    ada = await _call("request_booking", **stay, holder_name="Ada", zone_ids=[east, east], guests=["Bea"])
    assert ada["booking"]["zone_ids"] == [east]
    assert ada["booking"]["rooms"] == ["East Room"]
    assert ada["booking"]["guests"] == ["Bea"]

    # The other room is free, and so is the house as a whole. The same room is not.
    cam = await _call("request_booking", **stay, holder_name="Cam", zone_ids=[west])
    assert cam["booking"]["status"] == "confirmed"
    with pytest.raises(bookings.BookingConflict, match="Ada"):
        await _call("request_booking", **stay, holder_name="Dee", zone_ids=[east])
    whole = await _call("request_booking", **stay, holder_name="Dee")
    assert whole["booking"]["status"] == "confirmed"
    with pytest.raises(bookings.BookingConflict, match="Dee"):
        await _call("request_booking", **stay, holder_name="Fay")
    with pytest.raises(bookings.BookingConflict):
        await _call("request_booking", **stay, holder_name="Roof", kind="blackout")
    await _call("cancel_booking", npub=owner, booking_id=whole["booking"]["id"])
    with pytest.raises(bookings.BookingConflict, match="Cam"):
        await _call("update_booking", npub=owner, booking_id=ada["booking"]["id"], zone_ids=[east, west])

    # A change that leaves the rooms and guests out keeps them. An empty list clears them.
    kept = await _call("update_booking", npub=owner, booking_id=ada["booking"]["id"], purpose="Visit")
    assert (kept["booking"]["rooms"], kept["booking"]["guests"]) == (["East Room"], ["Bea"])
    alone = await _call("update_booking", npub=owner, booking_id=ada["booking"]["id"], guests=[])
    assert alone["booking"]["guests"] == []
    rows = (await _call("list_bookings", npub=owner, office_id=office, status="confirmed"))["rows"]
    assert sorted(row["rooms"][0] for row in rows) == ["East Room", "West Room"]

    with pytest.raises(FolioError, match="zone of that property"):
        await _call("request_booking", **stay, holder_name="Eve", zone_ids=[loft])
    with pytest.raises(FolioError, match="names a property"):
        await bookings.request_booking(
            store, owner, office_id=(await store.get_row("assets", owner, asset_id))["office_id"], created_by=owner,
            asset_id=asset_id, starts_on="2027-06-04", ends_on="2027-06-06", holder_name="Eve", zone_ids=[east],
        )


async def test_work_in_a_booked_room_is_a_maintenance_conflict(store, groups):
    owner = _npub()
    office, cottage, (east, west, _loft), _homes = await _cottage(store, owner)
    await store.upsert("tasks", owner, {
        "id": "wrk-1", "office_id": office, "title": "Paint", "due": "2027-06-05", "status": "open",
        "subject_ref": format_ref("zone", office, east),
    })
    stay = {"office_id": office, "created_by": owner, "subject_ref": cottage, "starts_on": "2027-06-04",
            "ends_on": "2027-06-06", "holder_name": "Ada"}
    with pytest.raises(bookings.BookingConflict, match="Paint"):
        await bookings.request_booking(store, owner, **stay, zone_ids=[east])
    assert (await bookings.request_booking(store, owner, **stay, zone_ids=[west]))["success"]


async def test_the_people_who_live_there_share_one_booking_around_stays_and_upkeep(store, groups):
    owner = _npub()
    office, cottage, (east, _west, _loft), _homes = await _cottage(store, owner)
    ada, bea = [
        (await store.upsert("rolodex", owner, {"office_id": office, "name": name, "category": "family"}))["id"]
        for name in ("Ada Ash", "Bea Ash")
    ]
    await store.upsert("tasks", owner, {
        "id": "wrk-1", "office_id": office, "title": "Paint", "due": "2027-06-05", "status": "open", "subject_ref": cottage,
    })
    home = {"npub": owner, "office_id": office, "subject_ref": cottage, "confirm": True}
    lived = (await _call(
        "request_booking", **home, starts_on="2027-01-01", ends_on="2027-12-31", kind="residence",
        holder_person_id=ada, co_holder_ids=[bea, ada], purpose="Owners in Residence",
    ))["booking"]
    assert (lived["holder_name"], lived["co_holders"], lived["status"]) == ("Ada Ash", ["Bea Ash"], "confirmed")

    stay = await _call("request_booking", **home, starts_on="2027-01-08", ends_on="2027-01-10", holder_name="Cam", zone_ids=[east])
    assert stay["booking"]["status"] == "confirmed"
    rows = (await _call("list_bookings", npub=owner, office_id=office))["rows"]
    assert [(row["booking_kind"], row["co_holders"]) for row in rows] == [("residence", ["Bea Ash"]), ("family_stay", [])]
    kept = await _call("update_booking", npub=owner, booking_id=lived["id"], notes="Home")
    assert kept["booking"]["co_holders"] == ["Bea Ash"]
    with pytest.raises(FolioError, match="person in this office"):
        await _call("update_booking", npub=owner, booking_id=lived["id"], co_holder_ids=["rol-nobody"])
