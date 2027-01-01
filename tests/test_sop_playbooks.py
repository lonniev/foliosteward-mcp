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
