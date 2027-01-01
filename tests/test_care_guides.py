"""The newcomer's guides: every tool, field, value, and playbook they name is real."""

from __future__ import annotations

import re

import pytest
import yaml

from foliosteward_mcp import catalog, server
from foliosteward_mcp.tags import parse_tags
from foliosteward_mcp.validate import BOOKING_KINDS, SOP_CADENCES, SOP_CATEGORIES

GUIDES = [row["id"] for row in catalog.list_playbooks(limit=100)["rows"] if row["id"].startswith("care-for-")]
SAMPLED = [*GUIDES, "ready-for-an-emergency"]
NEWCOMER = ["get-started", *SAMPLED]
ROW = re.compile(r"^\| [^|]+ \| [^|]+ \| `(\w+)` \| `(\w+)` \|$", re.MULTILINE)
SAMPLE = re.compile(r'^Title "([^"]+)", `cadence` `(\w+)`, `category` `(\w+)`\.', re.MULTILINE)
HEADINGS = [
    "Things a person can say", "Ask first", "What to save", "A year of jobs", "A sample SOP", "Then do this", "Take care",
]


def _body(name: str) -> str:
    return catalog.get_playbook(name)["body"]


@pytest.mark.parametrize("name", NEWCOMER)
async def test_a_guide_names_only_real_tools_fields_and_playbooks(name):
    body = _body(name)
    tools = {tool.name: set(tool.parameters["properties"]) for tool in await server.mcp.list_tools()}
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", body))
    assert named and named <= set(tools)
    known = {row["id"] for row in catalog.list_playbooks(limit=100)["rows"]}
    assert set(re.findall(r"`([a-z]+(?:-[a-z]+)+)`", body)) <= known
    fields = set().union(*(tools[tool] for tool in named))
    values = {*SOP_CADENCES, *SOP_CATEGORIES, *BOOKING_KINDS, "serial_number", "tail_number", "imo_number"}
    words = {word for word in re.findall(r"`([a-z]+(?:_[a-z]+)+)`", body) if not word.startswith("foliosteward_")}
    assert words <= fields | values


@pytest.mark.parametrize("name", SAMPLED)
def test_a_guide_has_every_part_and_its_jobs_can_be_saved(name):
    body = _body(name)
    outside = re.sub(r"```markdown\n.*?```", "", body, flags=re.DOTALL)
    assert re.findall(r"^## (.+)$", outside, re.MULTILINE) == HEADINGS
    jobs = ROW.findall(body)[1:]
    assert len(jobs) >= 5
    title, cadence, category = SAMPLE.search(body).groups()
    assert title
    for when, kind in [*jobs, (cadence, category)]:
        assert when in SOP_CADENCES and kind in SOP_CATEGORIES
    assert body.count("```") == 2 and "## Steps" in body and "## Finish" in body
    assert "Never save" in body and "as it stands" in body
    for tags in re.findall(r'(?:tagged|tag such as|tags:) ((?:"[^"]+"(?:, | or )?)+)', outside):
        assert parse_tags(re.findall(r'"([^"]+)"', tags))


@pytest.mark.parametrize("name", NEWCOMER)
def test_a_guides_front_matter_is_plain_yaml(name):
    front = yaml.safe_load((catalog._skills_root() / name / "SKILL.md").read_text(encoding="utf-8").split("---", 2)[1])
    assert front["name"] == name and len(front["description"]) <= 1024


def test_a_newcomer_finds_every_guide():
    assert catalog.list_playbooks(limit=1)["rows"][0]["id"] == "get-started"
    assert len(GUIDES) == 30
    body = _body("get-started")
    assert all(f"`{name}`" in body for name in SAMPLED)


async def test_the_newcomers_prompts_are_served():
    names = {prompt.name for prompt in await server.mcp.list_prompts()}
    assert {"get_started", "take_care_of", "ready_for_an_emergency"} <= names
    asked = await server.mcp.render_prompt("take_care_of", {"thing": "my trawler"})
    assert "my trawler" in asked.messages[0].content.text


async def test_the_guides_are_served_as_skill_resources():
    uris = {str(resource.uri) for resource in await server.mcp.list_resources()}
    assert {f"skill://{name}/SKILL.md" for name in NEWCOMER} <= uris
