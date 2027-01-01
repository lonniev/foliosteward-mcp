"""One rule shape decides for teams and for single people."""

from __future__ import annotations

import pytest

from foliosteward_mcp import access
from foliosteward_mcp.reach import DEFAULT_RULES
from foliosteward_mcp.refs import KIND_TABLE
from foliosteward_mcp.rules import Level, Rule, level_for

OPERATIONS = ("principal", "steward", "staff")
DIRECTORY = ("principal", "steward", "advisor")
EVERYONE = ("principal", "steward", "staff", "advisor")

#: Who could read each kind before the rules existed.
READERS = {
    "offices": EVERYONE, "documents": EVERYONE,
    "rolodex": DIRECTORY, "governance": DIRECTORY, "decisions": DIRECTORY,
    **dict.fromkeys((
        "estates", "properties", "zones", "assets", "staff", "tasks", "vendors", "valuations",
        "stakeholders", "sops", "service_records", "policies", "budgets", "expenses",
        "commissions",
    ), OPERATIONS),
}


@pytest.mark.parametrize("kind", READERS)
def test_the_starting_rules_keep_each_roles_access(kind):
    assert access.roles_at(Level.VIEW, kind) == READERS[kind]
    assert access.roles_at(Level.MANAGE, kind) == ("principal", "steward")


def test_every_record_kind_has_a_starting_rule_and_only_managers_write_the_office():
    assert set(KIND_TABLE.values()) - {"sop_runs"} <= set(READERS)
    assert access.WRITE_ROLES == ("principal", "steward")


GARDEN, PORSCHE = "property/garden", "asset/porsche"
SOP_IN_GARDEN = ("sops", ("sop/prune", "zone/beds", GARDEN))
SOP_IN_BARN = ("sops", ("sop/stalls", "property/barn"))
RULES = (
    *DEFAULT_RULES,
    Rule("crew", Level.VIEW, "sops"),
    Rule("bob", Level.NONE, "sops"),
    Rule("family", Level.USE, "assets"),
    Rule("family", Level.VIEW, "sops"),
    Rule("lucy", Level.VIEW, at=PORSCHE),
    Rule("ada", Level.MANAGE, "sops", GARDEN),
)


@pytest.mark.parametrize(("npub", "roles", "record", "expected"), [
    ("al", ["crew"], SOP_IN_BARN, Level.VIEW),
    ("bob", ["crew"], SOP_IN_BARN, Level.NONE),
    ("bob", ["crew", "family"], SOP_IN_BARN, Level.NONE),
    ("kim", ["family"], ("assets", (PORSCHE,)), Level.USE),
    ("lucy", ["family"], ("assets", (PORSCHE,)), Level.VIEW),
    ("lucy", ["family"], ("assets", ("asset/volvo",)), Level.USE),
    ("ada", ["family"], SOP_IN_GARDEN, Level.MANAGE),
    ("ada", ["family"], SOP_IN_BARN, Level.VIEW),
    ("ada", ["family"], ("budgets", ("budget/1", GARDEN)), Level.NONE),
    ("sam", ["steward", "crew"], SOP_IN_BARN, Level.MANAGE),
    ("stranger", [], SOP_IN_BARN, Level.NONE),
])
def test_a_rule_about_a_person_overrides_their_teams(npub, roles, record, expected):
    kind, path = record
    assert level_for(RULES, roles, kind, path, npub=npub) == expected


def test_the_narrowest_rule_about_someone_decides_and_a_tie_takes_the_lower_level():
    kind, path = SOP_IN_GARDEN
    widest_first = [
        Rule("al", Level.MANAGE), Rule("al", Level.NONE, "sops"), Rule("al", Level.USE, at=GARDEN),
        Rule("al", Level.VIEW, "sops", GARDEN), Rule("al", Level.USE, at="zone/beds"),
        Rule("al", Level.MANAGE, at="sop/prune"),
    ]
    for count, rule in enumerate(widest_first, start=1):
        assert level_for(reversed(widest_first[:count]), [], kind, path, npub="al") == rule.level
    tied = [Rule("al", Level.USE, "sops"), Rule("al", Level.VIEW, "sops")]
    assert level_for(tied, [], kind, path, npub="al") == Level.VIEW
