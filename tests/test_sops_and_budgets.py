"""SOPs, run completion, budgets, expenses, and budget-vs-actual math."""

from __future__ import annotations

import pytest
from tollbooth.tool_identity import capability_uuid

from foliosteward_mcp import budgets, domain, server, sops
from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.refs import format_ref
from foliosteward_mcp.store import MemoryStore

NEW_TOOLS = {
    "foliosteward_list_sops": capability_uuid("list_sops"),
    "foliosteward_save_sop": capability_uuid("save_sop"),
    "foliosteward_delete_sop": capability_uuid("delete_sop"),
    "foliosteward_complete_sop": capability_uuid("complete_sop"),
    "foliosteward_list_budgets": capability_uuid("list_budgets"),
    "foliosteward_save_budget": capability_uuid("save_budget"),
    "foliosteward_delete_budget": capability_uuid("delete_budget"),
    "foliosteward_list_expenses": capability_uuid("list_expenses"),
    "foliosteward_save_expense": capability_uuid("save_expense"),
    "foliosteward_delete_expense": capability_uuid("delete_expense"),
    "foliosteward_budget_summary": capability_uuid("budget_summary"),
}


async def _office(store: MemoryStore, npub: str) -> str:
    saved = await domain.save_office(
        store, npub, name="Ashcombe", short="Ash", principal="Principal", place="Cotswolds",
    )
    return saved["office"]["id"]


async def _property(store: MemoryStore, npub: str, office: str):
    saved = await domain.save_property(store, npub, office_id=office, name="Manor")
    return saved["property"]


async def test_new_tools_are_registered_with_stable_uuids_and_pagination():
    tools = await server.mcp.list_tools()
    by_name = {tool.name: tool for tool in tools}
    registry = server.runtime._tool_registry
    for name, tool_id in NEW_TOOLS.items():
        assert name in by_name
        assert tool_id in registry
        schema = by_name[name].parameters if hasattr(by_name[name], "parameters") else by_name[name].inputSchema
        properties = schema.get("properties", schema)
        if name.startswith("foliosteward_list_"):
            assert "limit" in properties
            assert "offset" in properties
            assert "cursor" in properties


async def test_sop_crud_filters_and_archive(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    zone = (await domain.save_zone(store, npub, office_id=office, property_id=prop["id"], name="North lawn"))["zone"]
    ref = format_ref("property", office, prop["id"])
    zone_ref = format_ref("zone", office, zone["id"])
    saved = await sops.save_sop(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        title="Boiler service",
        category="maintenance",
        cadence="quarterly",
        next_due="2026-03-01",
        body="1. Bleed radiators\n2. Check pressure",
        assignee="Lee",
    )
    assert saved["sop"]["id"].startswith("sop-")
    assert saved["sop"]["body"] == "1. Bleed radiators\n2. Check pressure"
    await sops.save_sop(
        store,
        npub,
        office_id=office,
        subject_ref=zone_ref,
        title="Lawn feed",
        category="seasonal",
        cadence="seasonal",
        next_due="2026-04-15",
        body="1. Spread feed",
    )
    page = await sops.list_sops(store, npub, office_id=office, subject_ref=ref)
    assert page["total"] == 1
    due = await sops.list_sops(store, npub, office_id=office, due_before="2026-03-15")
    assert {row["title"] for row in due["rows"]} == {"Boiler service"}
    updated = await sops.save_sop(
        store,
        npub,
        office_id=office,
        sop_id=saved["sop"]["id"],
        subject_ref=ref,
        title="Boiler service",
        notes="Use the north plant room",
        category="maintenance",
        cadence="quarterly",
        next_due="2026-03-01",
        body="1. Bleed radiators\n2. Check pressure",
    )
    assert updated["sop"]["notes"] == "Use the north plant room"
    archived = await sops.delete_sop(store, npub, saved["sop"]["id"], archive=True)
    assert archived["archived"] is True
    hidden = await sops.list_sops(store, npub, office_id=office)
    assert all(row["id"] != saved["sop"]["id"] for row in hidden["rows"])
    shown = await sops.list_sops(store, npub, office_id=office, include_archived=True)
    assert any(row["id"] == saved["sop"]["id"] for row in shown["rows"])
    gone = await sops.delete_sop(store, npub, saved["sop"]["id"], archive=False)
    assert gone["success"] is True
    with pytest.raises(FolioError, match="property, zone, or asset"):
        await sops.save_sop(
            store, npub, office_id=office, subject_ref=format_ref("office", office), title="Nope",
        )


async def test_sop_body_is_markdown_and_an_edit_keeps_what_it_leaves_out(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    ref = format_ref("property", office, prop["id"])
    stub = await sops.save_sop(store, npub, office_id=office, subject_ref=ref, title="Mount the loader")
    assert stub["sop"]["written"] is False
    peer = format_ref("sop", office, stub["sop"]["id"])
    body = f"# Changeover 🚜\n\n1. Park at [the manor]({ref}).\n2. Then [mount the loader]({peer}).\n\nDue 2027-04-15, see https://example.com/manual"
    saved = await sops.save_sop(
        store, npub, office_id=office, subject_ref=ref, title="Changeover", body=body,
        category="seasonal", cadence="annual", next_due="2027-04-15", assignee="Lee", notes="Mind the hoses",
    )
    assert saved["sop"]["body"] == body
    assert saved["citations"] == [
        {"ref": ref, "kind": "property", "name": "Manor"},
        {"ref": peer, "kind": "sop", "name": "Mount the loader"},
    ]
    edited = (await sops.save_sop(store, npub, office_id=office, sop_id=saved["sop"]["id"], title="Spring changeover"))["sop"]
    kept = ("body", "category", "cadence", "next_due", "assignee", "notes", "subject_ref", "archived")
    assert {key: edited[key] for key in kept} == {key: saved["sop"][key] for key in kept}
    cleared = (await sops.save_sop(store, npub, office_id=office, sop_id=saved["sop"]["id"], next_due="", body=""))["sop"]
    assert cleared["next_due"] == "" and cleared["written"] is False and cleared["assignee"] == "Lee"


@pytest.mark.parametrize(("link", "message"), [
    ("folio://office/{office}/person/rol-missing", "not in this office"),
    ("folio://office/off-other/property/{prop}", "not in this office"),
    ("folio://office/{office}/boat/{prop}", "not a folio ref"),
])
async def test_sop_refuses_a_link_that_leads_nowhere(store, steward, link, message):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    target = link.format(office=office, prop=prop["id"])
    with pytest.raises(FolioError, match=message):
        await sops.save_sop(
            store, npub, office_id=office, subject_ref=format_ref("property", office, prop["id"]),
            title="Changeover", body=f"See [this]({target}).",
        )


async def test_an_sop_saved_as_steps_reads_as_markdown(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    await store.upsert("sops", npub, {
        "id": "sop-old", "office_id": office, "subject_ref": format_ref("property", office, prop["id"]),
        "title": "Old", "category": "general", "cadence": "annual", "steps": ["First", "Second"],
    })
    edited = await sops.save_sop(store, npub, office_id=office, sop_id="sop-old", notes="Checked")
    assert edited["sop"]["body"] == "1. First\n2. Second"
    assert edited["sop"]["cadence"] == "annual"


async def test_a_task_cites_an_sop(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    sop = (await sops.save_sop(
        store, npub, office_id=office, subject_ref=format_ref("property", office, prop["id"]), title="Changeover",
    ))["sop"]
    task = (await domain.save_task(store, npub, office_id=office, title="Change over", sop_id=sop["id"]))["task"]
    later = (await domain.save_task(store, npub, office_id=office, task_id=task["id"], status="done"))["task"]
    assert task["sop_id"] == later["sop_id"] == sop["id"]
    dropped = await domain.save_task(store, npub, office_id=office, task_id=task["id"], sop_id="")
    assert dropped["task"]["sop_id"] == ""
    with pytest.raises(FolioError, match="does not name an SOP"):
        await domain.save_task(store, npub, office_id=office, title="Nope", sop_id="sop-missing")
    done = await sops.complete_sop(store, npub, sop_id=sop["id"], create_task=True)
    assert (done["task"]["sop_id"], done["task"]["subject_ref"]) == (sop["id"], sop["subject_ref"])


async def test_complete_sop_advances_next_due_and_can_file_a_task(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    ref = format_ref("property", office, prop["id"])
    saved = await sops.save_sop(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        title="Gutter clean",
        category="maintenance",
        cadence="monthly",
        next_due="2026-01-31",
        body="1. Clear downpipes",
        assignee="Lee",
    )
    done = await sops.complete_sop(
        store,
        npub,
        sop_id=saved["sop"]["id"],
        completed_at="2026-01-31T12:00:00Z",
        notes="Cleared",
        create_task=True,
    )
    assert done["sop"]["last_completed_at"].startswith("2026-01-31")
    assert done["sop"]["next_due"] == "2026-02-28"
    assert done["run"]["sop_id"] == saved["sop"]["id"]
    assert done["run"]["notes"] == "Cleared"
    assert done["task"]["title"] == "Gutter clean"
    assert done["run"]["task_id"] == done["task"]["id"]
    assert done["task"]["completed_on"] == "2026-01-31"
    explicit = await sops.complete_sop(
        store,
        npub,
        sop_id=saved["sop"]["id"],
        completed_at="2026-02-28",
        next_due="2026-04-01",
    )
    assert explicit["sop"]["next_due"] == "2026-04-01"
    on_demand = await sops.save_sop(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        title="Storm shutters",
        category="storm_readiness",
        cadence="on_demand",
        body="1. Fit shutters",
    )
    closed = await sops.complete_sop(store, npub, sop_id=on_demand["sop"]["id"], completed_at="2026-09-01")
    assert closed["sop"]["next_due"] == ""


async def test_budget_expense_crud_and_variance_math(store, steward):
    _, npub = steward
    office = await _office(store, npub)
    prop = await _property(store, npub, office)
    ref = format_ref("property", office, prop["id"])
    budget = await budgets.save_budget(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        fiscal_year=2026,
        category="grounds_landscaping",
        name="Grounds",
        budgeted_usd=1000,
    )
    assert budget["budget"]["id"].startswith("bdg-")
    await budgets.save_budget(
        store,
        npub,
        office_id=office,
        fiscal_year=2026,
        category="utilities",
        budgeted_usd=400,
    )
    paid = await budgets.save_expense(
        store,
        npub,
        office_id=office,
        budget_id=budget["budget"]["id"],
        subject_ref=ref,
        description="Hedge cut",
        amount_usd=250,
        status="paid",
        vendor="Oak Arbor",
        fiscal_year=2026,
        category="grounds_landscaping",
    )
    assert paid["expense"]["id"].startswith("exp-")
    assert paid["expense"]["paid_date"]
    await budgets.save_expense(
        store,
        npub,
        office_id=office,
        budget_id=budget["budget"]["id"],
        subject_ref=ref,
        description="Mulch",
        amount_usd=100,
        status="pending",
        fiscal_year=2026,
        category="grounds_landscaping",
    )
    await budgets.save_expense(
        store,
        npub,
        office_id=office,
        subject_ref=ref,
        description="Spring seed",
        amount_usd=50,
        status="planned",
        fiscal_year=2026,
        category="grounds_landscaping",
    )
    listed = await budgets.list_expenses(store, npub, office_id=office, fiscal_year=2026, status="paid")
    assert listed["total"] == 1
    summary = await budgets.budget_summary(store, npub, office_id=office, fiscal_year=2026)
    grounds = next(row for row in summary["rows"] if row["category"] == "grounds_landscaping")
    assert grounds["budgeted"] == 1000
    assert grounds["paid"] == 250
    assert grounds["pending"] == 100
    assert grounds["planned"] == 50
    assert grounds["remaining"] == 750
    assert grounds["variance_pct"] == -75.0
    assert summary["total"]["budgeted"] == 1400
    assert summary["total"]["paid"] == 250
    assert summary["total"]["remaining"] == 1150
    scoped = await budgets.budget_summary(store, npub, office_id=office, subject_ref=ref, fiscal_year=2026)
    assert scoped["total"]["budgeted"] == 1000
    updated = await budgets.save_budget(
        store,
        npub,
        office_id=office,
        budget_id=budget["budget"]["id"],
        fiscal_year=2026,
        category="grounds_landscaping",
        budgeted_usd=1200,
        name="Grounds",
        subject_ref=ref,
    )
    assert updated["budget"]["budgeted_usd"] == 1200
    await budgets.delete_expense(store, npub, paid["expense"]["id"])
    await budgets.delete_budget(store, npub, budget["budget"]["id"])
    remaining = await budgets.list_budgets(store, npub, office_id=office, fiscal_year=2026)
    assert remaining["total"] == 1
    with pytest.raises(FolioError, match="budgeted_usd"):
        await budgets.save_budget(
            store, npub, office_id=office, fiscal_year=2026, category="utilities", budgeted_usd=-1,
        )


def test_advance_due_by_days():
    assert sops.advance_due("daily", "2027-01-31", completed_on="2027-01-31") == "2027-02-01"
    assert sops.advance_due("daily", "", completed_on="2027-01-31") == "2027-02-01"
    # Missed days are not owed, and a second record on the same day keeps tomorrow.
    assert sops.advance_due("daily", "2026-12-25", completed_on="2027-01-02") == "2027-01-03"
    assert sops.advance_due("daily", "2027-01-02", completed_on="2027-01-01") == "2027-01-02"
    # A weekly job keeps its weekday, done early, on time, or late.
    for done in ("2026-12-31", "2027-01-01", "2027-01-07"):
        assert sops.advance_due("weekly", "2027-01-01", completed_on=done) == "2027-01-08"
    assert sops.advance_due("weekly", "2027-01-01", completed_on="2027-01-08") == "2027-01-15"


def test_advance_due_handles_month_end_and_seasonal():
    assert sops.advance_due("monthly", "2026-01-31", completed_on="2026-01-31") == "2026-02-28"
    assert sops.advance_due("quarterly", "2026-01-15", completed_on="2026-01-15") == "2026-04-15"
    assert sops.advance_due("annual", "2026-06-01", completed_on="2026-06-01") == "2027-06-01"
    assert sops.advance_due("seasonal", "2026-03-01", completed_on="2026-03-01") == "2026-06-01"
    assert sops.advance_due("on_demand", "2026-03-01", completed_on="2026-03-01") == ""


async def test_an_update_keeps_what_it_leaves_out(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Hill Office"))["office"]["id"]
    staff = (await domain.save_staff(store, npub, office_id=office, name="Pat", staff_npub=npub, role="Grounds", notes="Mornings"))["staff"]
    task = (await domain.save_task(
        store, npub, office_id=office, title="Mend the gate", subject="Gate", priority="high", assignee="Pat", due="2027-04-19",
    ))["task"]
    assert task["assignee_ref"].endswith(f"/staff/{staff['id']}")
    done = (await domain.save_task(store, npub, office_id=office, task_id=task["id"], status="done"))["task"]
    for field in ("title", "subject", "priority", "assignee", "assignee_ref", "due"):
        assert done[field] == task[field]
    assert done["status"] == "done"
    cleared = (await domain.save_task(store, npub, office_id=office, task_id=task["id"], due=""))["task"]
    assert (cleared["due"], cleared["status"]) == ("", "done")

    free = (await domain.save_staff(store, npub, office_id=office, staff_id=staff["id"], name="Pat", staff_npub=npub, status="available"))["staff"]
    assert (free["role"], free["notes"], free["status"]) == ("Grounds", "Mornings", "available")


async def test_recent_runs_are_newest_first(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Hill Office"))["office"]["id"]
    place = (await domain.save_property(store, npub, office_id=office, name="Cottage"))["property"]
    sop = (await sops.save_sop(store, npub, office_id=office, subject_ref=f"folio://office/{office}/property/{place['id']}", title="Open up"))["sop"]
    for day in ("2025-04-12", "2026-04-17"):
        await sops.complete_sop(store, npub, sop_id=sop["id"], completed_at=day, completed_by="Pat", notes=f"Done {day}")
    runs = await sops.recent_runs(store, npub, office, sop["id"])
    assert [run["completed_at"] for run in runs] == ["2026-04-17", "2025-04-12"]
    assert runs[0]["notes"] == "Done 2026-04-17"


async def test_save_tools_do_not_send_a_blank_for_a_field_left_out():
    """A default of "" would clear a stored value on every update that left the field out."""
    tools = {tool.name: tool.parameters["properties"] for tool in await server.mcp.list_tools()}
    for tool, fields in {
        "save_task": ("subject_ref", "subject", "assignee_ref", "assignee", "priority", "due", "completed_on", "status", "sop_id"),
        "save_staff": ("role", "status", "notes", "custom_fields"),
        "save_budget": ("subject_ref", "name", "notes"),
        "save_expense": ("budget_id", "subject_ref", "vendor", "due_date", "paid_date", "receipt_ref", "notes", "fiscal_year"),
    }.items():
        for field in fields:
            assert tools[f"foliosteward_{tool}"][field]["default"] is None, (tool, field)


async def test_a_run_can_be_undone(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Hill Office"))["office"]["id"]
    place = (await domain.save_property(store, npub, office_id=office, name="Cottage"))["property"]
    about = f"folio://office/{office}/property/{place['id']}"
    sop = (await sops.save_sop(store, npub, office_id=office, subject_ref=about, title="Open up", cadence="annual", next_due="2027-04-19"))["sop"]
    first = (await sops.complete_sop(store, npub, sop_id=sop["id"], completed_at="2027-01-01"))["run"]
    second = (await sops.complete_sop(store, npub, sop_id=sop["id"], completed_at="2027-01-02", create_task=True))["run"]
    assert [run["can_undo"] for run in await sops.recent_runs(store, npub, office, sop["id"])] == [True, False]
    with pytest.raises(FolioError, match="later ones first"):
        await sops.undo_run(store, npub, sop_id=sop["id"], run_id=first["id"])

    back = await sops.undo_run(store, npub, sop_id=sop["id"], run_id=second["id"])
    assert (back["sop"]["next_due"], back["sop"]["last_completed_at"]) == ("2028-04-19", "2027-01-01")
    assert (await store.list_rows("tasks", npub, office_id=office))["total"] == 0
    back = await sops.undo_run(store, npub, sop_id=sop["id"], run_id=first["id"])
    assert (back["sop"]["next_due"], back["sop"]["last_completed_at"]) == ("2027-04-19", "")
    assert await sops.recent_runs(store, npub, office, sop["id"]) == []
    with pytest.raises(FolioError, match="already be undone"):
        await sops.undo_run(store, npub, sop_id=sop["id"], run_id=first["id"])


async def test_undo_keeps_a_due_date_it_did_not_set(store, steward):
    _, npub = steward
    office = (await domain.save_office(store, npub, name="Hill Office"))["office"]["id"]
    place = (await domain.save_property(store, npub, office_id=office, name="Cottage"))["property"]
    about = f"folio://office/{office}/property/{place['id']}"
    sop = (await sops.save_sop(store, npub, office_id=office, subject_ref=about, title="Open up", cadence="annual", next_due="2027-04-19"))["sop"]
    run = (await sops.complete_sop(store, npub, sop_id=sop["id"], completed_at="2027-04-18"))["run"]
    await sops.save_sop(store, npub, office_id=office, sop_id=sop["id"], next_due="2028-05-01")
    back = await sops.undo_run(store, npub, sop_id=sop["id"], run_id=run["id"])
    assert (back["next_due_restored"], back["sop"]["next_due"]) == (False, "2028-05-01")

    old = (await sops.complete_sop(store, npub, sop_id=sop["id"], completed_at="2028-05-01"))["run"]
    await store.upsert("sop_runs", npub, {**old, "next_due": None, "prior_next_due": None, "prior_completed_at": None})
    back = await sops.undo_run(store, npub, sop_id=sop["id"], run_id=old["id"])
    assert (back["next_due_restored"], back["sop"]["next_due"], back["sop"]["last_completed_at"]) == (False, "2029-05-01", "")
