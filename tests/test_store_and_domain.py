"""Family-office scoping, pagination, rolodex, decisions, staff, and guardrails."""

from __future__ import annotations

import pytest

from foliosteward_mcp import domain
from foliosteward_mcp.descriptors import light_page
from foliosteward_mcp.errors import FolioError, GuardrailError
from foliosteward_mcp.store import MemoryStore
from tests.helpers import signed_decision_reply


async def _office(store: MemoryStore, npub: str, name: str = "Ashcombe") -> str:
    saved = await domain.save_office(store, npub, name=name, short=name, principal="Principal", place="Cotswolds")
    return saved["office"]["id"]


async def test_offices_are_scoped_to_the_steward_and_paginated(store, steward):
    _, npub = steward
    first = await _office(store, npub, "Ashcombe")
    await _office(store, npub, "San Mateo")
    page = await domain.list_collection(store, "offices", npub, office_id="all", limit=1, offset=0)
    assert page["total"] == 2
    assert len(page["rows"]) == 1
    scoped = await domain.list_collection(store, "offices", npub, office_id=first, limit=20, offset=0)
    assert scoped["total"] == 1
    assert scoped["rows"][0]["id"] == first


async def test_cross_office_assets_and_single_office_filter(store, steward):
    _, npub = steward
    ash = await _office(store, npub, "Ashcombe")
    san = await _office(store, npub, "San Mateo")
    await domain.save_asset(store, npub, office_id=ash, tags="House", name="Bibury Stone Manor", image_ref="/images/houses.jpg")
    await domain.save_asset(store, npub, office_id=san, tags="House", name="Rancho San Mateo", image_ref="/images/houses.jpg")
    all_rows = await domain.list_collection(store, "assets", npub, office_id="all", limit=20, offset=0)
    one = await domain.list_collection(store, "assets", npub, office_id=ash, limit=20, offset=0)
    assert all_rows["total"] == 2
    assert one["total"] == 1
    assert one["rows"][0]["image_ref"] == "/images/houses.jpg"


async def test_rolodex_is_nostr_native_and_rejects_secret_fields(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    saved = await domain.save_rolodex(
        store, npub, office_id=office, category="clergy", name="Fr. Hale",
        contact_npub=npub, nip05="chaplain@bibury.example", notes="Chapel offices",
        custom_fields=[{"key": "Chapel", "value": "Bibury"}],
    )
    assert saved["entry"]["npub"] == npub
    assert "email" not in saved["entry"]
    with pytest.raises(GuardrailError):
        await domain.save_rolodex(
            store, npub, office_id=office, category="vendor", name="Gate Co",
            contact_npub=npub, custom_fields=[{"key": "gate PIN", "value": "1234"}],
        )


async def test_decision_round_trip_records_signed_event(store, courier, steward):
    key, npub = steward
    office = await _office(store, npub)
    saved = await domain.save_decision(
        store, npub, office_id=office, title="Roof escrow", question="Authorise the roof?",
        decider_npub=npub, options=["Approve", "Decline", "Defer"],
    )
    decision_id = saved["decision"]["id"]
    sent = await domain.request_decision(store, courier, npub, decision_id)
    assert sent["delivered"] is True
    pending = await domain.collect_decision(store, courier, npub, decision_id)
    assert pending["status"] == "pending"
    courier.put_reply(npub, decision_id, signed_decision_reply(key, decision_id, "Approve", "Proceed."))
    collected = await domain.collect_decision(store, courier, npub, decision_id)
    assert collected["status"] == "approved"
    assert collected["decision"]["signed_event_id"]
    assert collected["decision"]["response_note"] == "Proceed."


async def test_a_task_links_who_does_it_to_what_it_is_on(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    carlo = (await domain.save_staff(store, npub, office_id=office, name="Carlo", staff_npub=npub, role="Pilot"))["staff"]
    manor = (await domain.save_property(store, npub, office_id=office, name="Manor"))["property"]
    staff_ref, place_ref = f"folio://office/{office}/staff/{carlo['id']}", f"folio://office/{office}/property/{manor['id']}"

    plain = (await domain.save_task(store, npub, office_id=office, title="Slate ridge inspection"))["task"]
    assert (plain["status"], plain["priority"], plain["subject_ref"], plain["assignee_ref"]) == ("open", "medium", "", "")
    given = (await domain.save_task(store, npub, office_id=office, task_id=plain["id"], subject_ref=place_ref, assignee_ref=staff_ref))["task"]
    assert (given["subject"], given["assignee"], given["status"]) == ("Manor", "Carlo", "assigned")
    assert (await store.get_row("staff", npub, carlo["id"]))["status"] == "dispatched"

    # A name that is exactly one record links to it. Any other text is kept as it was typed.
    named = (await domain.save_task(store, npub, office_id=office, title="Gutters", subject="manor", assignee="A. Mason"))["task"]
    assert (named["subject_ref"], named["subject"]) == (place_ref, "Manor")
    assert (named["assignee_ref"], named["assignee"], named["status"]) == ("", "A. Mason", "assigned")
    await domain.save_asset(store, npub, office_id=office, tags="House", name="Manor")
    unsure = (await domain.save_task(store, npub, office_id=office, title="Roof", subject="Manor"))["task"]
    assert (unsure["subject_ref"], unsure["subject"]) == ("", "Manor")

    for bad in (staff_ref, place_ref.replace(manor["id"], "gone"), place_ref.replace(office, "off-other")):
        with pytest.raises(FolioError, match="subject_ref does not name"):
            await domain.save_task(store, npub, office_id=office, title="Nope", subject_ref=bad)


async def test_a_task_keeps_the_day_it_was_finished(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    task = (await domain.save_task(store, npub, office_id=office, title="Rake", assignee="Pat"))["task"]
    done = (await domain.save_task(store, npub, office_id=office, task_id=task["id"], status="done", completed_on="2026-10-02"))["task"]
    assert done["completed_on"] == "2026-10-02"
    kept = (await domain.save_task(store, npub, office_id=office, task_id=task["id"], due="2026-10-01"))["task"]
    assert (kept["status"], kept["completed_on"]) == ("done", "2026-10-02")
    again = (await domain.save_task(store, npub, office_id=office, task_id=task["id"], status="open"))["task"]
    assert (again["status"], again["completed_on"]) == ("open", "")
    later = (await domain.save_task(store, npub, office_id=office, task_id=task["id"], priority="high"))["task"]
    assert later["status"] == "open"
    today = (await domain.save_task(store, npub, office_id=office, task_id=task["id"], status="done"))["task"]
    assert len(today["completed_on"]) == 10


async def test_a_task_holds_its_instructions_its_crew_and_its_estimate(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    made = (await domain.save_task(
        store, npub, office_id=office, title="Buck the fallen tree", crew="Grounds Crew", estimated_hours=1.5,
        description="Cut it to length.\nStack it by the path.",
    ))["task"]
    assert (made["crew"], made["estimated_hours"], made["status"]) == ("Grounds Crew", 1.5, "open")
    kept = (await domain.save_task(store, npub, office_id=office, task_id=made["id"], due="2027-01-03"))["task"]
    assert all(kept[key] == made[key] for key in ("crew", "estimated_hours", "description"))

    # One crew is one filter, however it is typed, and a list leaves the instructions to get_by_ref.
    await domain.save_task(store, npub, office_id=office, title="Rake", crew="grounds crew")
    page = await store.list_rows("tasks", npub, office_id=office, filters={"crew": "Grounds Crew"})
    assert page["total"] == 2
    row = next(row for row in light_page("tasks", page)["rows"] if row["id"] == made["id"])
    assert row["estimated_hours"] == 1.5 and "description" not in row

    bare = (await domain.save_task(store, npub, office_id=office, task_id=made["id"], crew="", estimated_hours=0, description=""))["task"]
    assert (bare["crew"], bare["estimated_hours"], bare["description"]) == ("", None, "")
    with pytest.raises(FolioError, match="estimated_hours"):
        await domain.save_task(store, npub, office_id=office, title="Nope", estimated_hours=-1)


async def test_pagination_rejects_unbounded_pages(store, steward):
    _, npub = steward
    with pytest.raises(FolioError):
        await domain.list_collection(store, "offices", npub, limit=0, offset=0)
    with pytest.raises(FolioError):
        await domain.list_collection(store, "offices", npub, limit=500, offset=0)


async def test_call_log_records_the_calling_npub(store, steward):
    _, npub = steward
    await store.log_call(npub, "list_assets", "all")
    logged = await store.list_rows("call_log", npub, limit=20, offset=0)
    assert logged["total"] == 1
    assert logged["rows"][0]["tool"] == "list_assets"
