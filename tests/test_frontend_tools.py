"""The frontend must call tools the server actually registers."""

from __future__ import annotations

import re
from pathlib import Path

from foliosteward_mcp import server

MCP = Path(__file__).resolve().parents[1] / "frontend" / "src" / "lib" / "mcp.ts"
CALL = re.compile(r"""(?:callTool(?:<[^>]+>)?|page(?:<[^>]+>)?)\(\s*["']([a-z0-9_]+)["']""")


async def test_frontend_tool_names_are_registered_on_the_server():
    source = MCP.read_text()
    called = set(CALL.findall(source))
    assert "list_people" in called
    assert "save_person" in called
    assert "set_person_team" in called
    registered = {tool.name for tool in await server.mcp.list_tools()}
    missing = sorted(name for name in called if f"foliosteward_{name}" not in registered and name not in registered)
    assert missing == []
    for name in (
        "foliosteward_delete_property",
        "foliosteward_list_goodearth_plots",
        "foliosteward_link_goodearth_plot",
        "foliosteward_property_weather",
        "foliosteward_save_person",
        "foliosteward_list_people",
        "foliosteward_set_person_team",
    ):
        assert name in registered
