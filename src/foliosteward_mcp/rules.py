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


def _decide(rules: Iterable[Rule], who: str, kind: str, path: Sequence[str]) -> Level | None:
    """What the narrowest rule about ``who`` says, or None when no rule covers the record."""
    found = [
        ((len(path) - path.index(rule.at) if rule.at else 0, bool(rule.kind)), -rule.level)
        for rule in rules
        if rule.who == who and rule.kind in ("", kind) and (not rule.at or rule.at in path)
    ]
    # Two rules equally narrow: the lower level wins.
    return Level(-max(found)[1]) if found else None


def level_for(
    rules: Iterable[Rule], roles: Iterable[str], kind: str, path: Sequence[str] = (), *, npub: str = "",
) -> Level:
    """How far a person may reach one record.

    ``path`` is the record's own ref, then the places that hold it, nearest first.
    A rule about the person decides. Otherwise the most generous of their roles does.
    """
    rules = tuple(rules)
    own = _decide(rules, npub, kind, path) if npub else None
    if own is not None:
        return own
    return max((_decide(rules, role, kind, path) or Level.NONE for role in roles), default=Level.NONE)
