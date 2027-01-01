"""The SOP playbooks name only real tools, and only fields those tools take."""

from __future__ import annotations

import re

import pytest

from foliosteward_mcp import catalog, server


@pytest.mark.parametrize("name", ["sop-from-description", "date-for-seasonal-task"])
async def test_the_playbook_names_only_real_tools(name):
    body = catalog.get_playbook(name)["body"]
    live = {tool.name for tool in await server.mcp.list_tools()}
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", body))
    assert {"foliosteward_save_sop", "foliosteward_get_by_ref"} <= named <= live
    assert name.replace("-", "_") in {prompt.name for prompt in await server.mcp.list_prompts()}


async def test_the_fields_the_playbooks_teach_are_ones_the_tools_take():
    tools = {tool.name: set(tool.parameters["properties"]) for tool in await server.mcp.list_tools()}
    assert {"body", "sop_id", "next_due", "assignee", "cadence", "category", "notes"} <= tools["foliosteward_save_sop"]
    assert {"sop_id", "asset", "assignee", "due"} <= tools["foliosteward_save_work_order"]
    assert {"sop_id", "staff_id"} <= tools["foliosteward_save_dispatch"]


@pytest.mark.parametrize("name", [
    "carry-out-sop", "assign-crew-work", "steward-week-ahead", "expense-from-receipt",
    "paper-into-vault", "prepare-for-a-stay", "grounds-walkthrough", "onboard-estate",
])
async def test_a_stewards_playbook_names_only_real_tools_and_playbooks(name):
    body = catalog.get_playbook(name)["body"]
    live = {tool.name for tool in await server.mcp.list_tools()}
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", body))
    assert named and named <= live
    known = {row["id"] for row in catalog.list_playbooks(limit=100)["rows"]}
    assert set(re.findall(r"`([a-z]+(?:-[a-z]+)+)`", body)) <= known
    assert name.replace("-", "_") in {prompt.name for prompt in await server.mcp.list_prompts()}


async def test_every_field_a_playbook_passes_is_one_its_tools_take():
    """A backticked snake_case word is a field of some tool the playbook names, or a value or answer key listed here."""
    tools = {tool.name: set(tool.parameters["properties"]) for tool in await server.mcp.list_tools()}
    spoken = {
        "get_by_ref", "recent_runs", "can_undo", "off_duty", "in_progress", "family_stay", "grounds_landscaping", "preventive_maintenance",
        "household_operations", "insurance_taxes", "capital_projects",
    }
    for name in (
        "carry-out-sop", "assign-crew-work", "steward-week-ahead", "expense-from-receipt",
        "paper-into-vault", "prepare-for-a-stay", "grounds-walkthrough", "onboard-estate",
    ):
        body = catalog.get_playbook(name)["body"]
        taken = set().union(*(tools[tool] for tool in re.findall(r"`(foliosteward_[a-z_]+)`", body)))
        words = {word for word in re.findall(r"`([a-z]+(?:_[a-z]+)+)`", body) if not word.startswith("foliosteward_")}
        assert words <= taken | spoken, name
