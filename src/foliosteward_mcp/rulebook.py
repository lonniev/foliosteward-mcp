"""The two things a manager does with access rules: read them, and set one."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from foliosteward_mcp import access, bookings, teams
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.reach import (
    RULED_KINDS,
    SUGGESTED_RULES,
    Reach,
    as_rule,
    groups_of,
    reach_of,
    rows_of,
    rule_id,
    starting_rules,
    stored_rules,
)
from foliosteward_mcp.refs import TABLE_KIND, parse_ref
from foliosteward_mcp.rules import Level, Rule
from foliosteward_mcp.store import FolioStore
from foliosteward_mcp.validate import MAX_PAGE, clip, one_of, page_cursor, require_npub

#: The singular word a rule takes for each kind of record, as folio refs say it.
_SINGULAR = {"governance": "governance", "decisions": "decision", "valuations": "valuation", "stakeholders": "stakeholder"}
KINDS = {_SINGULAR.get(table) or TABLE_KIND[table]: table for table in RULED_KINDS}
_KIND_NAMES = {"": "", "offices": "office", **{table: kind for kind, table in KINDS.items()}}
LEVELS = tuple(level.name.lower() for level in Level)
GROUPS = (*(role for role in access.ALL_ROLES if role != "principal"), *teams.TEAM_LABELS)


def _shown(rule: Rule, **more: Any) -> dict[str, Any]:
    return {
        "who": rule.who, "level": rule.level.name.lower(), "kind": _KIND_NAMES[rule.kind], "at": rule.at, **more,
    }


def suggested(team: str) -> tuple[Rule, ...]:
    return tuple(rule for rule in SUGGESTED_RULES if rule.who == team)


async def _people(runtime: Any, folio: FolioStore, owner: str, office_id: str) -> list[dict[str, Any]]:
    """Everyone with a role or a seat here that counts, with the name their record gives."""
    names: dict[str, str] = {}
    for kind in ("staff", "rolodex"):
        for row in await rows_of(folio, kind, owner, office_id):
            if row.get("npub"):
                names[str(row["npub"])] = str(row.get("name") or "")
    store = await runtime.group_store()
    members: list[str] = []
    for group_id in (office_id, *(teams.team_id(office_id, label) for label in teams.TEAM_LABELS)):
        offset = 0
        while await store.get(group_id) is not None:
            page = await store.list_members(group_id, limit=MAX_PAGE, offset=offset, status="active")
            members += [str(row["member_npub"]) for row in page["members"]]
            offset += len(page["members"])
            if offset >= int(page["total"]) or not page["members"]:
                break
    found = []
    for npub in dict.fromkeys(members):
        if groups := await groups_of(runtime, npub, office_id):
            found.append({"npub": npub, "name": names.get(npub, ""), "groups": list(groups)})
    return found


async def _explained(mine: Reach, ref: str) -> dict[str, Any]:
    """How far one person reaches, in one record or kind by kind, and the rule that settles each."""
    async def say(kind: str, row: dict[str, Any] | None = None) -> dict[str, Any]:
        level, rule = await mine.why(kind, row)
        return {"level": level.name.lower(), "because": _shown(rule) if rule else None}

    if ref:
        parsed, row = await _placed(mine.folio, mine.owner, mine.office_id, ref)
        return {"ref": parsed["ref"], **await say(parsed["table"], row)}
    return {"kinds": {kind: await say(table) for kind, table in KINDS.items()}}


async def _placed(folio: FolioStore, owner: str, office_id: str, ref: str) -> tuple[dict[str, str], dict[str, Any]]:
    parsed = parse_ref(ref)
    if parsed["office_id"] != office_id or parsed["table"] not in RULED_KINDS:
        raise FolioError("That ref must name a place or a record in this office.")
    row = await folio.get_row(parsed["table"], owner, parsed["id"])
    if str(row.get("office_id") or "") != office_id:
        raise NotFound(f"No record in this office answers to {parsed['ref']}")
    return parsed, row


async def list_access(
    runtime: Any, folio: FolioStore, npub: str, *, office_id: str, person: str = "", ref: str = "",
    limit: int = 20, offset: int = 0, cursor: str = "",
) -> dict[str, Any]:
    owner = await access.owner_for_office_write(runtime, folio, npub, office_id)
    if ref and not person:
        raise FolioError("Pass person with ref, to ask how far that person reaches it.")
    if person:
        person = require_npub(person, field="person")
        mine = await reach_of(runtime, folio, person, office_id, owner)
        return {
            "success": True, "person": person, "groups": list(mine.groups),
            "standing": mine.standing, **await _explained(mine, ref),
        }
    stored = await stored_rules(folio, owner, office_id)
    rules = [
        _shown(as_rule(row), source="office", note=row.get("note") or "", set_by=row.get("set_by") or "", set_at=str(row.get("updated_at") or ""))
        for row in stored
    ] + [_shown(rule, source="starting", note="", set_by="", set_at="") for rule in starting_rules(tuple(map(as_rule, stored)))]
    people = await _people(runtime, folio, owner, office_id)
    size, skip = page_cursor(limit, offset, cursor)
    return {
        "success": True, "total": len(rules), "limit": size, "offset": skip, "rows": rules[skip : skip + size],
        "people": people,
        "not_yet_open": [
            {
                "team": team,
                "people": [who for who in people if team in who["groups"]],
                "suggested": [_shown(rule) for rule in suggested(team)],
            }
            for team in teams.TEAM_LABELS if not any(row["who"] == team for row in stored)
        ],
    }


async def _bookings_to_review(folio: FolioStore, mine: Reach) -> list[dict[str, Any]]:
    """Coming bookings held by someone who may no longer use what they booked."""
    contacts = {
        str(row["id"]) for row in await rows_of(folio, "rolodex", mine.owner, mine.office_id) if row.get("npub") == mine.npub
    }
    found = []
    for raw in await rows_of(folio, "bookings", mine.owner, mine.office_id):
        row = bookings.normalize_booking(raw)
        theirs = row["booked_for_npub"] == mine.npub or contacts & {row["holder_person_id"], *row["co_holder_ids"]}
        if not theirs or row["status"] == "canceled" or bookings.booking_interval(row)[1] < datetime.now(UTC):
            continue
        if await mine.level("bookings", row) < Level.USE:
            found.append({key: row[key] for key in ("id", "subject_ref", "starts_on", "ends_on", "status", "holder_name")})
    return found


async def set_access(
    runtime: Any, folio: FolioStore, npub: str, *, office_id: str, who: str, level: str,
    kind: str = "", at: str = "", note: str = "",
) -> dict[str, Any]:
    owner = await access.owner_for_office_write(runtime, folio, npub, office_id)
    caller = await reach_of(runtime, folio, npub, office_id, owner)
    who, level = str(who or "").strip(), one_of(level, (*LEVELS, "default", "suggested"), field="level")
    person = who not in GROUPS
    if person:
        if who == "principal":
            raise FolioError("The principal always reaches everything.")
        if not who.startswith("npub1"):
            raise FolioError(f"who must be an npub or one of {', '.join(GROUPS)}")
        who = require_npub(who, field="who")
    groups = await groups_of(runtime, who, office_id) if person else (who,)
    if "principal" in groups:
        raise FolioError("The principal always reaches everything.")
    if not caller.principal:
        if "steward" in groups:
            raise FolioError("Only the principal sets rules about a steward.")
        if any(rule.level < Level.MANAGE and rule.who in (npub, "steward") for rule in caller.rules):
            raise FolioError("The principal has limited your own access, so only the principal sets rules here.")
    if person and not groups and level != "default":
        raise FolioError("That person holds no role or team seat here. Invite them or give them a seat first.")

    if level == "suggested":
        rules = suggested(who)
        if not rules or kind or at:
            raise FolioError("level suggested takes only who, and who is crew or family")
    else:
        kind = one_of(kind, tuple(KINDS), field="kind") if kind else ""
        place = ""
        if at and level == "default":
            place = parse_ref(at)["ref"]
        elif at:
            place = (await _placed(folio, owner, office_id, at))[0]["ref"]
        target = Rule(who, Level.NONE if level == "default" else Level[level.upper()], KINDS.get(kind, ""), place)
        vault = target.kind == "documents" or "/document/" in target.at
        if vault and target.level > Level.NONE:
            raise FolioError("Each Vault file still names who may open it. Set that on the file with save_document.")
        rules = (target,)

    for rule in rules:
        key = rule_id(office_id, rule)
        if level == "default":
            await folio.delete("access_rules", owner, key)
        else:
            await folio.upsert("access_rules", owner, {
                "id": key, "office_id": office_id, "who": rule.who, "level": rule.level.name.lower(),
                "kind": rule.kind, "at_ref": rule.at, "note": clip(note, field="note", limit=500), "set_by": npub,
            })
    out: dict[str, Any] = {"success": True, "rules": [_shown(rule) for rule in rules], "cleared": level == "default"}
    if person:
        mine = await reach_of(runtime, folio, who, office_id, owner)
        out["bookings_to_review"] = await _bookings_to_review(folio, mine)
    else:
        out["people"] = [one for one in await _people(runtime, folio, owner, office_id) if who in one["groups"]]
    return out
