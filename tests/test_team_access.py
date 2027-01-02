"""Team seats and rules about one person, through the real tools."""

from __future__ import annotations

import pytest

from foliosteward_mcp import domain, server
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.refs import format_ref
from tests.test_office_roles import _join, _npub, groups  # noqa: F401


async def _call(tool: str, /, **arguments):
    """The tool itself, without the paid wrapper that turns a refusal into an answer."""
    fn = (await server.mcp.get_tool(f"foliosteward_{tool}")).fn
    return await getattr(fn, "__wrapped__", fn)(**arguments)


@pytest.fixture
async def home(store, groups):  # noqa: F811
    """An office with a garden, a barn, two cars, and nobody but its principal."""
    owner = _npub()
    office = (await _call("save_family_office", name="Home", npub=owner))["office"]["id"]
    found = {"store": store, "owner": owner, "office": office}
    for name in ("garden", "barn"):
        made = await domain.save_property(store, owner, office_id=office, name=name)
        found[name] = format_ref("property", office, made["property"]["id"])
    for name in ("porsche", "volvo"):
        made = await domain.save_asset(store, owner, office_id=office, name=name, tags="Auto")
        found[name] = format_ref("asset", office, made["asset"]["id"])
    for name in ("garden", "barn"):
        made = await _call("save_sop", office_id=office, subject_ref=found[name], title=f"{name} SOP", cadence="monthly", npub=owner)
        found[f"{name}_sop"] = made["sop"]["id"]
    return found


async def _seat(home, team: str) -> str:
    member = _npub()
    await _call("set_person_team", office_id=home["office"], member_npub=member, team=team, npub=home["owner"])
    return member


async def _set(home, who: str, level: str, by: str = "", **what):
    return await _call("set_access", office_id=home["office"], who=who, level=level, npub=by or home["owner"], **what)


async def _sops(home, npub: str) -> set[str]:
    return {row["title"] for row in (await _call("list_sops", office_id=home["office"], npub=npub))["rows"]}


def _trip(home, car: str, **more):
    return {"office_id": home["office"], "subject_ref": home[car], "starts_on": "2097-05-01", "ends_on": "2097-05-02", "holder_name": "Driver", **more}


async def test_a_seat_opens_nothing_until_the_office_sets_a_rule_for_the_team(home):
    al = await _seat(home, "crew")
    with pytest.raises(FolioError):
        await _sops(home, al)
    assert (await _call("list_sops", npub=al))["rows"] == []
    assert (await _call("list_family_offices", npub=al))["rows"] == []
    shown = await _call("list_access", office_id=home["office"], npub=home["owner"])
    assert {row["who"] for row in shown["rows"] if not row["kind"]} == {"principal", "steward"}
    crew = next(row for row in shown["not_yet_open"] if row["team"] == "crew")
    assert [who["npub"] for who in crew["people"]] == [al]
    opened = await _set(home, "crew", "suggested")
    assert [who["npub"] for who in opened["people"]] == [al]
    assert await _sops(home, al) == {"garden SOP", "barn SOP"}
    assert [row["id"] for row in (await _call("list_family_offices", npub=al))["rows"]] == [home["office"]]
    for kind in ("list_budgets", "list_vendors", "list_staff", "list_documents", "list_people"):
        with pytest.raises(FolioError):
            await _call(kind, office_id=home["office"], npub=al)
    shown = await _call("list_access", office_id=home["office"], npub=home["owner"])
    assert "crew" not in {row["team"] for row in shown["not_yet_open"]}


async def test_all_crew_read_the_sops_except_one_person(home):
    al, bob = await _seat(home, "crew"), await _seat(home, "crew")
    await _call("set_person_team", office_id=home["office"], member_npub=bob, team="family", npub=home["owner"])
    await _set(home, "crew", "suggested")
    await _set(home, "family", "suggested")
    await _set(home, bob, "none", kind="sop", note="Watch this one")
    assert await _sops(home, al) == {"garden SOP", "barn SOP"}
    with pytest.raises(FolioError):
        await _sops(home, bob)
    ref = format_ref("sop", home["office"], home["barn_sop"])
    with pytest.raises(FolioError) as refused:
        await _call("get_by_ref", ref=ref, npub=bob)
    assert "Watch" not in str(refused.value)
    with pytest.raises(FolioError):
        await _call("list_access", office_id=home["office"], npub=bob)
    asked = await _call("list_access", office_id=home["office"], person=bob, ref=ref, npub=home["owner"])
    assert (asked["level"], asked["because"]["who"]) == ("none", bob)
    assert len((await _call("list_assets", office_id=home["office"], npub=bob))["rows"]) == 2
    await _set(home, bob, "default", kind="sop")
    assert await _sops(home, bob) == {"garden SOP", "barn SOP"}


async def test_all_family_borrow_the_porsche_except_one_person(home):
    kim, lucy = await _seat(home, "family"), await _seat(home, "family")
    await _set(home, "family", "suggested")
    held = await _call("request_booking", **_trip(home, "porsche"), npub=lucy)
    barred = await _set(home, lucy, "view", at=home["porsche"])
    assert [row["id"] for row in barred["bookings_to_review"]] == [held["booking"]["id"]]
    with pytest.raises(FolioError, match="may not use"):
        await _call("request_booking", **_trip(home, "porsche"), npub=lucy)
    with pytest.raises(FolioError, match="this booking is for"):
        await _call("request_booking", **_trip(home, "porsche", booked_for_npub=lucy), npub=kim)
    contact = await _call("save_person", office_id=home["office"], name="L", category="family", contact_npub=lucy, npub=home["owner"])
    with pytest.raises(FolioError, match="this booking is for"):
        await _call("request_booking", **_trip(home, "porsche", holder_person_id=contact["entry"]["id"]), npub=kim)
    with pytest.raises(FolioError, match="this booking is for"):
        await _call("confirm_booking", booking_id=held["booking"]["id"], npub=home["owner"])
    assert (await _call("request_booking", **_trip(home, "volvo"), npub=lucy))["success"]
    assert (await _call("request_booking", **_trip(home, "porsche"), npub=kim))["success"]
    with pytest.raises(FolioError):
        await _call("confirm_booking", booking_id=held["booking"]["id"], npub=kim)
    assert (await _call("cancel_booking", booking_id=held["booking"]["id"], npub=lucy))["booking"]["status"] == "canceled"


async def test_one_person_manages_the_garden_sops_and_no_others(home):
    ada = await _seat(home, "family")
    await _set(home, ada, "manage", kind="sop", at=home["garden"])
    assert await _sops(home, ada) == {"garden SOP"}
    bed = (await _call("save_zone", office_id=home["office"], property_id=home["garden"].rsplit("/", 1)[1], name="Beds", npub=home["owner"]))["zone"]
    made = await _call(
        "save_sop", office_id=home["office"], subject_ref=format_ref("zone", home["office"], bed["id"]), title="Prune", npub=ada,
    )
    await _call("save_sop", office_id=home["office"], sop_id=made["sop"]["id"], body="Cut above a bud.", npub=ada)
    assert await _sops(home, home["owner"]) == {"garden SOP", "barn SOP", "Prune"}
    for change in (
        {"subject_ref": home["barn"], "title": "New"},
        {"sop_id": home["barn_sop"], "title": "Mine"},
        {"sop_id": home["barn_sop"], "subject_ref": home["garden"]},
        {"sop_id": made["sop"]["id"], "subject_ref": home["barn"]},
    ):
        with pytest.raises(FolioError):
            await _call("save_sop", office_id=home["office"], npub=ada, **change)
    with pytest.raises(FolioError):
        await _call("delete_sop", sop_id=home["barn_sop"], npub=ada)


async def test_crew_complete_an_sop_as_themselves_and_move_only_their_own_task(home):
    office, owner, al = home["office"], home["owner"], _npub()
    staff = await _call("save_staff", office_id=office, name="Al", staff_npub=al, npub=owner)
    await _set(home, "crew", "suggested")
    run = await _call("complete_sop", sop_id=home["garden_sop"], completed_by="Somebody else", npub=al)
    assert run["run"]["completed_by"] == al
    for more in ({"undo_run_id": run["run"]["id"]}, {"next_due": "2099-01-01"}, {"create_task": True}):
        with pytest.raises(FolioError, match="may not manage"):
            await _call("complete_sop", sop_id=home["garden_sop"], npub=al, **more)
    mine = (await _call("save_task", office_id=office, title="Weed", assignee_ref=format_ref("staff", office, staff["staff"]["id"]), npub=owner))["task"]["id"]
    other = (await _call("save_task", office_id=office, title="Mow", npub=owner))["task"]["id"]
    assert (await _call("save_task", office_id=office, task_id=mine, status="done", npub=al))["task"]["status"] == "done"
    for change in ({"task_id": mine, "title": "Rest"}, {"task_id": mine, "due": "2099-01-01"}, {"task_id": mine, "estimated_hours": 9}, {"task_id": mine, "description": "Rest"}, {"task_id": other, "status": "done"}, {"title": "New"}):
        with pytest.raises(FolioError):
            await _call("save_task", office_id=office, npub=al, **change)
    await _call("delete_staff", staff_id=staff["staff"]["id"], npub=owner)
    with pytest.raises(FolioError, match="not a member"):
        await _sops(home, al)


async def test_who_may_set_a_rule_and_about_whom(home):
    office, owner = home["office"], home["owner"]
    sam, pat, al = _npub(), _npub(), await _seat(home, "crew")
    await _join(owner, sam, office, "steward")
    await _join(owner, pat, office, "staff")
    await _set(home, "crew", "suggested", by=sam)
    for who in (sam, "steward", owner, "principal", _npub(), "everyone"):
        with pytest.raises(FolioError):
            await _set(home, who, "view", by=sam)
    for npub in (pat, al):
        with pytest.raises(FolioError):
            await _set(home, al, "manage", by=npub)
    with pytest.raises(FolioError, match="save_document"):
        await _set(home, al, "view", kind="document")
    with pytest.raises((FolioError, NotFound)):
        await _set(home, al, "view", at=format_ref("asset", office, "ast-missing"))
    await _set(home, sam, "none", kind="budget")
    with pytest.raises(FolioError):
        await _call("list_budgets", office_id=office, npub=sam)
    with pytest.raises(FolioError, match="limited your own"):
        await _set(home, al, "manage", by=sam)
    await _set(home, "staff", "none", kind="expense")
    with pytest.raises(FolioError):
        await _call("list_expenses", office_id=office, npub=pat)


async def test_an_invitation_from_a_family_seat_opens_nothing(home):
    kim, friend = await _seat(home, "family"), _npub()
    await _set(home, "family", "suggested")
    await _join(kim, friend, f"{home['office']}:family", "staff")
    with pytest.raises(FolioError):
        await _sops(home, friend)
    assert await _sops(home, kim)


async def test_totals_and_related_records_leave_out_what_a_person_may_not_see(home):
    office, owner, pat = home["office"], home["owner"], _npub()
    await _join(owner, pat, office, "staff")
    for name in ("garden", "barn"):
        await _call("save_budget", office_id=office, fiscal_year=2097, category="upkeep", budgeted_usd=100, subject_ref=home[name], npub=owner)
    await _set(home, pat, "none", at=home["barn"])
    page = await _call("list_budgets", office_id=office, npub=pat)
    assert page["total"] == 1
    assert (await _call("list_budgets", npub=pat))["total"] == 1
    assert {row["name"] for row in (await _call("list_properties", office_id=office, npub=pat))["rows"]} == {"garden"}
    summary = await _call("budget_summary", office_id=office, fiscal_year=2097, npub=pat)
    assert summary["total"]["budgeted"] == 100
    with pytest.raises(FolioError):
        await _call("get_property", property_id=home["barn"].rsplit("/", 1)[1], npub=pat)


async def test_office_changes_tells_a_member_which_kind_of_record_changed(home):
    before = (await _call("office_changes", office_id=home["office"], npub=home["owner"]))["stamps"]
    assert before == (await _call("office_changes", office_id=home["office"], npub=home["owner"]))["stamps"]

    made = await _call("save_task", office_id=home["office"], title="Sweep the barn", npub=home["owner"])
    added = (await _call("office_changes", office_id=home["office"], npub=home["owner"]))["stamps"]
    assert added["tasks"] != before["tasks"]
    assert {kind for kind in added if added[kind] != before[kind]} == {"tasks"}

    await home["store"].delete("tasks", home["owner"], made["task"]["id"])
    removed = (await _call("office_changes", office_id=home["office"], npub=home["owner"]))["stamps"]
    assert removed["tasks"] != added["tasks"]


async def test_office_changes_is_for_members_only(home):
    with pytest.raises((FolioError, NotFound)):
        await _call("office_changes", office_id=home["office"], npub=_npub())


async def _calendar(home, npub: str = "", **more):
    return await _call("office_calendar", office_id=home["office"], npub=npub or home["owner"], **more)


async def test_office_calendar_gives_a_month_in_one_answer(home):
    await _call("request_booking", npub=home["owner"], **_trip(home, "porsche"))
    await _call("request_booking", npub=home["owner"], **_trip(home, "volvo", starts_on="2097-07-01", ends_on="2097-07-02"))
    await _call("save_task", office_id=home["office"], title="Wax", subject_ref=home["porsche"], due="2097-05-20", npub=home["owner"])
    await _call("save_task", office_id=home["office"], title="Overdue", subject_ref=home["volvo"], due="2097-01-05", npub=home["owner"])
    await _call("save_task", office_id=home["office"], title="Later", subject_ref=home["volvo"], due="2097-08-01", npub=home["owner"])
    await _call("save_task", office_id=home["office"], title="No day", npub=home["owner"])
    await _call("save_task", office_id=home["office"], title="Finished", subject_ref=home["porsche"], due="2097-05-03", status="done", npub=home["owner"])

    month = await _calendar(home, starts_on="2097-05-01", ends_on="2097-05-31")

    assert [row["subject_ref"] for row in month["bookings"]] == [home["porsche"]]
    assert month["places"] == {home["porsche"]: "porsche"}
    assert {row["title"] for row in month["tasks"]} == {"Wax", "Overdue"}
    assert month["service_records"] == []

    ahead = await _calendar(home, starts_on="2097-05-01")
    assert len(ahead["bookings"]) == 2
    assert {row["title"] for row in ahead["tasks"]} == {"Wax", "Overdue", "Later"}


async def test_office_calendar_for_one_asset_adds_its_finished_care(home):
    await _call("save_task", office_id=home["office"], title="Finished", subject_ref=home["porsche"], due="2097-05-03", status="done", npub=home["owner"])
    await _call("save_task", office_id=home["office"], title="Other car", subject_ref=home["volvo"], due="2097-05-04", npub=home["owner"])
    await _call("save_service_record", office_id=home["office"], subject_ref=home["porsche"], title="Oil", serviced_on="2097-04-01", npub=home["owner"])

    one = await _calendar(home, starts_on="2097-05-01", subject_ref=home["porsche"])

    assert [row["title"] for row in one["tasks"]] == ["Finished"]
    assert [row["title"] for row in one["service_records"]] == ["Oil"]
    assert [row["title"] for row in (await _calendar(home, starts_on="2097-05-01", subject_ref=home["garden"]))["sops"]] == ["garden SOP"]


async def test_office_calendar_leaves_out_what_the_caller_may_not_see(home):
    al = await _seat(home, "crew")
    await _set(home, "crew", "view", kind="sop")
    await _call("save_task", office_id=home["office"], title="Wax", due="2097-05-20", npub=home["owner"])
    await _call("complete_sop", sop_id=home["garden_sop"], npub=home["owner"])

    seen = await _calendar(home, al)

    assert [row["title"] for row in seen["sops"]] == ["garden SOP"]
    assert seen["tasks"] == []
    assert [row["title"] for row in (await _calendar(home))["tasks"]] == ["Wax"]
    with pytest.raises((FolioError, NotFound)):
        await _calendar(home, _npub())
