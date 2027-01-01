"""Access rules: who may reach what, and how far.

One rule shape covers a team and a person, and a grant and a restriction:
``who`` (a role, or one npub), what (``kind`` and ``at``), and a ``level``.
Nothing here knows FolioSteward's records, so any Operator could use it.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from enum import IntEnum


class Level(IntEnum):
    """Each level includes the ones below it."""

    NONE = 0
    VIEW = 1
    USE = 2
    MANAGE = 3


@dataclass(frozen=True)
class Rule:
    """A blank ``kind`` is every kind. A blank ``at`` is everywhere in the office."""

    who: str
    level: Level
    kind: str = ""
    at: str = ""


def _narrowest(rules: Iterable[Rule], who: str, kind: str, path: Sequence[str]) -> Rule | None:
    """The narrowest rule about ``who`` that covers the record. Of two equally narrow, the lower level."""
    found = [
        rule for rule in rules
        if rule.who == who and rule.kind in ("", kind) and (not rule.at or rule.at in path)
    ]
    return max(found, default=None, key=lambda rule: (
        len(path) - path.index(rule.at) if rule.at else 0, bool(rule.kind), -rule.level,
    ))


def deciding_rule(
    rules: Iterable[Rule], roles: Iterable[str], kind: str, path: Sequence[str] = (), *, npub: str = "",
) -> Rule | None:
    """The rule that settles how far a person may reach one record, or None when no rule covers it.

    ``path`` is the record's own ref, then the places that hold it, nearest first.
    A rule about the person decides. Otherwise the most generous of their roles does.
    """
    rules = tuple(rules)
    if npub and (own := _narrowest(rules, npub, kind, path)):
        return own
    found = [rule for role in roles if (rule := _narrowest(rules, role, kind, path))]
    return max(found, default=None, key=lambda rule: rule.level)


def level_for(
    rules: Iterable[Rule], roles: Iterable[str], kind: str, path: Sequence[str] = (), *, npub: str = "",
) -> Level:
    """How far a person may reach one record. No rule means not at all."""
    rule = deciding_rule(rules, roles, kind, path, npub=npub)
    return rule.level if rule else Level.NONE
