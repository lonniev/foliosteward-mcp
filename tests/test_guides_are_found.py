"""An agent that has only just connected finds the how-to guides on the server itself."""

from __future__ import annotations

from fastmcp import Client
from fastmcp.skills.client import SkillsClientExtension

from foliosteward_mcp import server


async def test_the_guide_tools_lead_the_list_and_answer_the_words_people_search_for():
    async with Client(server.mcp) as client:
        tools = await client.list_tools()
    assert [tool.name for tool in tools[:2]] == ["foliosteward_get_playbook", "foliosteward_list_playbooks"]
    assert len({tool.name for tool in tools}) == len(tools)
    for tool in tools[:2]:
        words = f"{tool.title} {tool.description}".lower()
        for word in ("skill", "how-to", "guide", "help", "playbook", "skill.md", "sep-2640", "get-started", "not a copy from github"):
            assert word in words, (tool.name, word)


async def test_opening_a_guide_with_no_id_gives_the_welcome_and_needs_no_sign_in():
    async with Client(server.mcp) as client:
        opened = await client.call_tool("foliosteward_get_playbook", {})
    assert opened.structured_content["id"] == "get-started"


async def test_the_server_declares_the_skills_extension_and_its_instructions_lead_with_the_guides():
    async with Client(server.mcp, extensions=[SkillsClientExtension()]) as client:
        assert "io.modelcontextprotocol/skills" in client.session.server_capabilities.extensions
        assert "skill://get-started/SKILL.md" in {str(skill.uri) for skill in await client.list_skills()}
    text = server.mcp.instructions
    assert text.index("foliosteward_get_playbook") < text.index("## Scope")
    assert "skill://get-started/SKILL.md" in text and "GitHub" in text
