"""How far one person reaches in one office: the access rules applied to folio records.

``rules`` decides. This module knows where the rules come from, which roles and
team seats a person holds, and which places hold a record.
"""

from __future__ import annotations

import asyncio
import hashlib
from typing import Any

from foliosteward_mcp import teams
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.refs import TABLE_KIND, format_ref, parse_ref
from foliosteward_mcp.rules import Level, Rule, deciding_rule, level_for
from foliosteward_mcp.store import FolioStore
from foliosteward_mcp.validate import MAX_PAGE, page_bounds

ALL_ROLES = teams.FOLIO_TEAM_POLICY.roles

# Every office starts with these rules. Staff keep the operations folio and may book.
# Advisors keep the directory and consents.
_STAFF_VIEWS = (
    "offices", "estates", "zones", "staff", "tasks", "vendors",
    "valuations", "stakeholders", "sops", "service_records", "policies",
    "budgets", "expenses", "documents", "commissions",
)
# An advisor reaches the Vault for the files that name them; can_read_document decides each one.
_ADVISOR_VIEWS = ("offices", "rolodex", "governance", "decisions", "documents")
DEFAULT_RULES: tuple[Rule, ...] = (
    *(Rule(role, Level.MANAGE) for role in teams.FOLIO_TEAM_POLICY.roles_with("manage")),
    *(Rule("staff", Level.VIEW, kind) for kind in _STAFF_VIEWS),
    *(Rule("staff", Level.USE, kind) for kind in ("properties", "assets")),
    *(Rule("advisor", Level.VIEW, kind) for kind in _ADVISOR_VIEWS),
)

# A team reaches nothing until the office sets a rule for it. These are the ones to offer first.
SUGGESTED_RULES: tuple[Rule, ...] = (
    *(Rule("crew", Level.VIEW, kind) for kind in ("estates", "properties", "zones", "assets", "tasks")),
    Rule("crew", Level.USE, "sops"),
    *(Rule("family", Level.VIEW, kind) for kind in ("estates", "zones", "sops")),
    *(Rule("family", Level.USE, kind) for kind in ("properties", "assets")),
)

#: Kinds a rule can name. Records outside this set belong to one of these, or to no one in particular.
RULED_KINDS = (*(kind for kind in TABLE_KIND if kind not in {"offices", "sop_runs"}), "governance", "decisions", "valuations", "stakeholders")
_PART_OF = {"sop_runs": ("sops", "sop", "sop_id"), "vendor_payments": ("vendors", "vendor", "vendor_id")}
_ASSIGNEE_TABLES = {"staff", "rolodex", "vendors"}


def roles_at(level: Level, kind: str = "") -> tuple[str, ...]:
    """The roles that start at ``level`` on a kind of record, or on the whole office when kind is blank."""
    return tuple(role for role in ALL_ROLES if level_for(DEFAULT_RULES, [role], kind) >= level)


def _ref(value: Any) -> str:
    try:
        return parse_ref(str(value or ""))["ref"]
    except FolioError:
        return ""


async def _seated(runtime: Any, npub: str, office_id: str, label: str) -> bool:
    """Whether the principal or a steward gave this person the seat.

    A Family seat is signed as a principal of its own team, so its holder can invite people
    to that team. Such an invitation opens nothing in the office.
    """
    team = teams.team_id(office_id, label)
    if not await runtime.your_roles_in(npub, team):
        return False
    row = await (await runtime.group_store()).get_member(team, npub) or {}
    giver = str(row.get("invited_by") or "")
    return bool(giver and set(await runtime.your_roles_in(giver, office_id)) & set(roles_at(Level.MANAGE)))


async def groups_of(runtime: Any, npub: str, office_id: str) -> tuple[str, ...]:
    """The office role, then the team seats, this npub holds. Each is a signed, live membership."""
    role = await runtime.your_roles_in(npub, office_id)
    if set(role) & set(roles_at(Level.MANAGE)):
        return tuple(role)
    seats = await asyncio.gather(*(_seated(runtime, npub, office_id, label) for label in teams.TEAM_LABELS))
    return (*role, *(label for label, seat in zip(teams.TEAM_LABELS, seats, strict=True) if seat))


def rule_id(office_id: str, rule: Rule) -> str:
    """One rule for each who and what, so setting it again replaces it."""
    return "acl-" + hashlib.sha256(f"{office_id}|{rule.who}|{rule.kind}|{rule.at}".encode()).hexdigest()[:16]


async def rows_of(folio: FolioStore, kind: str, owner: str, office_id: str) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    while True:
        page = await folio.list_rows(kind, owner, office_id=office_id, limit=MAX_PAGE, offset=len(found))
        found.extend(page["rows"])
        if len(found) >= int(page["total"]) or not page["rows"]:
            return found


async def stored_rules(folio: FolioStore, owner: str, office_id: str) -> list[dict[str, Any]]:
    return await rows_of(folio, "access_rules", owner, office_id)


def as_rule(row: dict[str, Any]) -> Rule:
    return Rule(str(row["who"]), Level[str(row["level"]).upper()], str(row.get("kind") or ""), str(row.get("at_ref") or ""))


def starting_rules(stored: tuple[Rule, ...]) -> tuple[Rule, ...]:
    """The rules every office starts with, less those this office has set again."""
    named = {(rule.who, rule.kind, rule.at) for rule in stored}
    return tuple(rule for rule in DEFAULT_RULES if (rule.who, rule.kind, rule.at) not in named)


class Reach:
    """One person in one office."""

    def __init__(
        self, folio: FolioStore, owner: str, office_id: str, npub: str, groups: tuple[str, ...], rules: tuple[Rule, ...],
    ) -> None:
        self.folio, self.owner, self.office_id, self.npub, self.groups = folio, owner, office_id, npub, groups
        self.principal = "principal" in groups
        # A rule about someone who holds no role and no seat here does nothing.
        self.rules = tuple(rule for rule in rules if rule.who == npub or rule.who in groups) if groups else ()
        self._by_place = any(rule.at for rule in self.rules)
        self._held_by: dict[str, list[str]] | None = None
        self._mine: dict[str, bool] = {}

    @property
    def standing(self) -> bool:
        """Whether this person has any way into the office."""
        return self.principal or any(rule.level > Level.NONE for rule in self.rules)

    def may_see_some(self, kind: str) -> bool:
        """Whether a list of this kind could hold anything for them."""
        if kind in {"offices", "bookings"}:
            return self.standing
        about = [rule for rule in self.rules if rule.kind in ("", kind)]
        own = [rule for rule in about if rule.who == self.npub]
        if any(not rule.at for rule in own):
            about = own  # their own rule settles every record of this kind, so their teams' do not count
        return self.principal or any(rule.level > Level.NONE for rule in about)

    async def _holders(self, ref: str) -> list[str]:
        """The places that hold a record, nearest first."""
        if self._held_by is None:
            self._held_by = {}
            for kind, field, parent in (
                ("zones", "property_id", "property"), ("assets", "property_id", "property"), ("properties", "estate_id", "estate"),
            ):
                for row in await rows_of(self.folio, kind, self.owner, self.office_id):
                    if row.get(field):
                        own = format_ref(TABLE_KIND[kind], self.office_id, row["id"])
                        self._held_by[own] = [format_ref(parent, self.office_id, row[field])]
            for row in await rows_of(self.folio, "sops", self.owner, self.office_id):
                if subject := _ref(row.get("subject_ref")):
                    self._held_by[format_ref("sop", self.office_id, row["id"])] = [subject]
        found: list[str] = []
        queue = list(self._held_by.get(ref, []))
        while queue:
            place = queue.pop(0)
            if place not in found:
                found.append(place)
                queue.extend(self._held_by.get(place, []))
        return found

    async def _path(self, kind: str, row: dict[str, Any]) -> list[str]:
        if not self._by_place:
            return []
        own = format_ref(TABLE_KIND[kind], self.office_id, row["id"]) if kind in TABLE_KIND and row.get("id") else ""
        named = [_ref(row.get("subject_ref")), *(_ref(item.get("subject_ref")) for item in row.get("covers") or [])]
        for field, parent in (("property_id", "property"), ("estate_id", "estate")):
            if row.get(field):
                named.append(_ref(f"folio://office/{self.office_id}/{parent}/{row[field]}"))
        path = [own] if own else []
        for place in filter(None, named):
            path += [ref for ref in (place, *await self._holders(place)) if ref not in path]
        return path

    async def _assigned_here(self, ref: str) -> bool:
        """Whether an assignee ref is this person."""
        ref = _ref(ref)
        if ref and ref not in self._mine:
            parsed = parse_ref(ref)
            self._mine[ref] = False
            if parsed["table"] in _ASSIGNEE_TABLES:
                try:
                    row = await self.folio.get_row(parsed["table"], self.owner, parsed["id"])
                    self._mine[ref] = self.npub in {str(row.get("npub") or ""), str(row.get("member_npub") or "")}
                except NotFound:
                    pass
        return self._mine.get(ref, False)

    async def why(self, kind: str, row: dict[str, Any] | None = None) -> tuple[Level, Rule | None]:
        """How far they reach one record, and the rule that says so."""
        row = row or {}
        if self.principal:
            return Level.MANAGE, None
        if kind in _PART_OF:
            whole, ref_kind, field = _PART_OF[kind]
            part_of = {"id": row.get(field)}
            if self._by_place and row.get(field):
                holders = await self._holders(format_ref(ref_kind, self.office_id, str(row[field])))
                part_of["subject_ref"] = holders[0] if holders else ""
            return await self.why(whole, part_of)
        if kind == "bookings":
            return await self._booking(row)
        rule = deciding_rule(self.rules, self.groups, kind, await self._path(kind, row), npub=self.npub)
        level = rule.level if rule else Level.NONE
        if kind == "offices" and self.standing:
            return max(level, Level.VIEW), rule
        # A team that sees Tasks lets each of its people move their own along.
        if kind == "tasks" and rule and level == Level.VIEW and rule.who != self.npub and await self._assigned_here(row.get("assignee_ref")):
            return Level.USE, rule
        return level, rule

    async def _booking(self, row: dict[str, Any]) -> tuple[Level, Rule | None]:
        """A booking is reached as far as the asset or property it is for. Your own stays in sight."""
        ref = _ref(row.get("subject_ref"))
        level, rule = Level.NONE, None
        if ref and (parsed := parse_ref(ref))["table"] in {"properties", "assets"}:
            holders = await self._holders(ref) if self._by_place else []
            level, rule = await self.why(parsed["table"], {"id": parsed["id"], "subject_ref": holders[0] if holders else ""})
        if level < Level.VIEW and self.standing and self.npub in {row.get("created_by"), row.get("booked_for_npub")}:
            return Level.VIEW, None
        return level, rule

    async def level(self, kind: str, row: dict[str, Any] | None = None) -> Level:
        return (await self.why(kind, row))[0]

    def refuse(self, level: Level, kind: str) -> FolioError:
        if not self.groups:
            return FolioError("You are not a member of that group.")
        return FolioError(
            f"You may not {level.name.lower()} these {kind.replace('_', ' ')} records. These roles start with that: "
            f"{', '.join(roles_at(level, kind))}. Ask the principal or steward for access."
        )

    async def require(self, level: Level, kind: str, *rows: dict[str, Any]) -> None:
        for row in rows or ({},):
            if await self.level(kind, row) < level:
                raise self.refuse(level, kind)

    def view(self) -> Any:
        """The office's store with everything this person may not see left out. For reads only."""
        return self.folio if self.principal else _SeenStore(self)


class _SeenStore:
    """A store that answers reads as if the records this person may not see were not there."""

    def __init__(self, reach: Reach) -> None:
        self._reach, self._folio = reach, reach.folio

    def __getattr__(self, name: str) -> Any:
        return getattr(self._folio, name)

    def _ruled(self, kind: str) -> bool:
        return kind in RULED_KINDS or kind in _PART_OF or kind in {"offices", "bookings"}

    async def _sees(self, kind: str, row: dict[str, Any]) -> bool:
        return not self._ruled(kind) or await self._reach.level(kind, row) >= Level.VIEW

    async def get_row(self, kind: str, steward: str, row_id: str) -> dict[str, Any]:
        row = await self._folio.get_row(kind, steward, row_id)
        if not await self._sees(kind, row):
            raise NotFound(f"No {kind} row answers to {row_id}")
        return row

    async def list_rows(
        self, kind: str, steward: str, *, office_id: str = "", limit: int = 20, offset: int = 0,
        filters: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        size, skip = page_bounds(limit, offset)
        alike = not self._reach._by_place and kind not in {"tasks", "bookings"}
        if not self._ruled(kind) or (alike and await self._sees(kind, {})):
            return await self._folio.list_rows(kind, steward, office_id=office_id, limit=limit, offset=offset, filters=filters)
        kept: list[dict[str, Any]] = []
        seen = 0
        while self._reach.may_see_some(_PART_OF[kind][0] if kind in _PART_OF else kind):
            page = await self._folio.list_rows(kind, steward, office_id=office_id, limit=MAX_PAGE, offset=seen, filters=filters)
            kept += [row for row in page["rows"] if await self._sees(kind, row)]
            seen += len(page["rows"])
            if seen >= int(page["total"]) or not page["rows"]:
                break
        return {"success": True, "total": len(kept), "limit": size, "offset": skip, "rows": kept[skip : skip + size]}


async def reach_for(runtime: Any, folio: FolioStore, npub: str, office_id: str, owner: str) -> Reach:
    """This person's reach, once the connection has proven the npub."""
    refused = await runtime.require_caller_proof(npub)
    if refused is not None:
        raise FolioError(str(refused.get("error") or "Prove this npub first."))
    return await reach_of(runtime, folio, npub, office_id, owner)


async def reach_of(runtime: Any, folio: FolioStore, npub: str, office_id: str, owner: str) -> Reach:
    """Anyone's reach, with no proof asked. For checks about a person who is not the caller."""
    groups = await groups_of(runtime, npub, office_id)
    rules = () if "principal" in groups or not groups else tuple(as_rule(row) for row in await stored_rules(folio, owner, office_id))
    return Reach(folio, owner, office_id, npub, groups, (*starting_rules(rules), *rules))
