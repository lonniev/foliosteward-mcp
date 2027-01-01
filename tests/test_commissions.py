"""The commissions an office tracks, through the real tools. CommissionMarket runs them; the folio keeps the link."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest

from foliosteward_mcp import domain
from foliosteward_mcp.commissions import market_task_id
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.refs import format_ref
from tests.test_office_roles import _npub, groups  # noqa: F401
from tests.test_team_access import _call, _seat, home  # noqa: F401

LINK = "https://commissionmarket.tollbooth-dpyc.com/commissions/"


def _at(day: str) -> int:
    return int(datetime.fromisoformat(day).replace(tzinfo=UTC).timestamp())


def _task(task_id: str, title: str, *refs: str, **more) -> dict:
    return {
        "task_id": task_id, "title": title, "created_at": _at("2097-01-05"), "needed_by": _at("2097-06-01"),
        "standing": "posted", "performer": None, "audience": [_npub(), _npub()], "refs": list(refs), **more,
    }


@pytest.fixture
def market(home, taskbooth):  # noqa: F811
    taskbooth.connected.add(home["owner"])
    return taskbooth


async def _list(home, npub: str = "", **where):  # noqa: F811
    return await _call("list_commissions", office_id=home["office"], npub=npub or home["owner"], **where)


async def _relate(home, **fields):  # noqa: F811
    return (await _call("save_commission", office_id=home["office"], npub=home["owner"], **fields))["commission"]


async def test_the_office_lists_only_commissions_and_never_what_could_become_one(home, market):  # noqa: F811
    assert (await _list(home))["rows"] == []


async def test_relating_one_by_its_link_reads_the_rest_from_commissionmarket(home, market):  # noqa: F811
    market.tasks = [_task("t1", "Statuary for the Upper Gardens")]
    saved = await _relate(home, market_url=f"{LINK}t1", subject_ref=home["garden"])
    assert (saved["title"], saved["created_on"], saved["due"]) == ("Statuary for the Upper Gardens", "2097-01-05", "2097-06-01")
    row = (await _list(home))["rows"][0]
    assert row["href"] == f"{LINK}t1"
    assert (row["subject"], row["status"], row["invited"]) == ("garden", "posted", 2)
    assert row["ref"] == format_ref("commission", home["office"], saved["id"])
    assert [item["id"] for item in (await _list(home, kind="property", record_id=home["garden"].rsplit("/", 1)[1]))["rows"]] == [saved["id"]]
    assert (await _list(home, kind="property", record_id=home["barn"].rsplit("/", 1)[1]))["rows"] == []


async def test_one_opened_from_the_folio_lists_itself(home, market):  # noqa: F811
    office = home["office"]
    market.tasks = [
        _task("t1", "Barn roof", home["barn"]),
        _task("t2", "Estate survey", f"folio://office/{office}"),
        _task("t3", "Another family's", "folio://office/other"),
        _task("t4", "Nobody's"),
    ]
    rows = {row["title"]: row for row in (await _list(home))["rows"]}
    assert set(rows) == {"Barn roof", "Estate survey"}
    assert (rows["Barn roof"]["subject_ref"], rows["Barn roof"]["subject"]) == (home["barn"], "barn")
    assert "id" not in rows["Barn roof"] and "ref" not in rows["Barn roof"]
    assert rows["Barn roof"]["named_here"] is True


async def test_people_are_those_on_file_and_whoever_claimed_it(home, market):  # noqa: F811
    sculptor = _npub()
    vendor = (await domain.save_vendor(home["store"], home["owner"], office_id=home["office"], name="Ada Sculptor", vendor_npub=sculptor))["vendor"]
    keeper = (await domain.save_staff(home["store"], home["owner"], office_id=home["office"], name="Lee", role="Grounds", staff_npub=_npub()))["staff"]
    market.tasks = [_task("t1", "Statuary", standing="claimed", performer=sculptor)]
    await _relate(home, market_url=f"{LINK}t1", people=format_ref("staff", home["office"], keeper["id"]))
    row = (await _list(home))["rows"][0]
    assert [person["name"] for person in row["people"]] == ["Ada Sculptor", "Lee"]
    assert row["people"][0]["ref"] == format_ref("vendor", home["office"], vendor["id"])
    assert "invited" not in row


async def test_when_commissionmarket_cannot_be_read_what_is_on_file_still_shows(home, market):  # noqa: F811
    market.tasks = [_task("t1", "Statuary")]
    await _relate(home, market_url=f"{LINK}t1")
    market.unreachable = True
    listed = await _list(home)
    assert [row["title"] for row in listed["rows"]] == ["Statuary"]
    assert "status" not in listed["rows"][0]
    assert listed["market_error_code"] == "taskbooth_unavailable"
    with pytest.raises(FolioError, match="title"):
        await _relate(home, market_url=f"{LINK}t2")
    assert (await _relate(home, market_url=f"{LINK}t2", title="Gate", due="2097-03-01"))["due"] == "2097-03-01"
    market.unreachable = False
    market.connected.clear()
    assert (await _list(home))["market_error_code"] == "taskbooth_connect"


async def test_ended_work_sorts_last(home, market):  # noqa: F811
    office = f"folio://office/{home['office']}"
    market.tasks = [
        _task("t1", "Paid", office, standing="paid", needed_by=_at("2097-01-10")),
        _task("t2", "Later", office, needed_by=_at("2097-09-01")),
        _task("t3", "Sooner", office, needed_by=_at("2097-02-01")),
    ]
    assert [row["title"] for row in (await _list(home))["rows"]] == ["Sooner", "Later", "Paid"]


async def test_an_edit_keeps_what_it_leaves_out_and_removing_leaves_the_market_alone(home, market):  # noqa: F811
    market.tasks = [_task("t1", "Statuary")]
    saved = await _relate(home, market_url=f"{LINK}t1", subject_ref=home["garden"])
    with pytest.raises(FolioError, match="already tracks"):
        await _relate(home, market_url=f"{LINK}t1")
    assert (await _relate(home, commission_id=saved["id"], people=""))["subject"] == "garden"
    assert (await _relate(home, commission_id=saved["id"], subject_ref=""))["subject_ref"] == ""
    await _call("delete_commission", commission_id=saved["id"], npub=home["owner"])
    assert (await _list(home))["rows"] == []
    assert len(market.tasks) == 1
    with pytest.raises(NotFound):
        await _relate(home, commission_id=saved["id"], people="")


async def test_someone_with_no_rule_for_commissions_reads_none_and_relates_none(home, market):  # noqa: F811
    market.tasks = [_task("t1", "Statuary")]
    await _relate(home, market_url=f"{LINK}t1", subject_ref=home["garden"])
    al = await _seat(home, "crew")
    with pytest.raises(FolioError):
        await _list(home, al)
    await _call("set_access", office_id=home["office"], who="crew", level="view", kind="commission", at=home["garden"], npub=home["owner"])
    assert [row["title"] for row in (await _list(home, al))["rows"]] == ["Statuary"]
    with pytest.raises(FolioError):
        await _call("save_commission", office_id=home["office"], market_url=f"{LINK}t2", title="Gate", npub=al)


async def test_all_offices_take_one_read_of_the_market(home, market):  # noqa: F811
    second = (await _call("save_family_office", name="Away", npub=home["owner"]))["office"]["id"]
    market.tasks = [_task("t1", "Here", f"folio://office/{home['office']}"), _task("t2", "There", f"folio://office/{second}")]
    market.calls.clear()
    rows = (await _call("list_commissions", npub=home["owner"]))["rows"]
    assert {(row["title"], row["office_id"]) for row in rows} == {("Here", home["office"]), ("There", second)}
    assert len(market.calls) == 1


@pytest.mark.parametrize("given", [f"{LINK}abc", f"{LINK}abc/edit?x=1", f"{LINK}abc/", "commissionmarket.tollbooth-dpyc.com/commissions/abc", "abc"])
def test_a_commission_link_gives_its_id(given):
    assert market_task_id(given) == "abc"


@pytest.mark.parametrize("given", ["", f"{LINK}new", "https://example.com/commissions/abc", "https://commissionmarket.tollbooth-dpyc.com/orgs/abc"])
def test_any_other_link_is_refused(given):
    with pytest.raises(FolioError):
        market_task_id(given)
