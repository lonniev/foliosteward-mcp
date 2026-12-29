"""Parse and evaluate the obligation due-date grammar."""

from __future__ import annotations

import re
from calendar import monthrange
from datetime import date, timedelta
from typing import Any

from foliosteward_mcp.errors import FolioError

FIXED = re.compile(r"^fixed (\d{2}-\d{2}(?:, \d{2}-\d{2})*) annually$")
QUARTER = re.compile(r"^last day of month after quarter end$")
NTH = re.compile(r"^nth day (\d{1,2}) of month after (quarter|year) end$")
WINDOW = re.compile(r"^window (\d{2}-\d{2}) to (\d{2}-\d{2})$")
ROLLS = ("next_business_day", "none", "unknown")


def parse_rule(text: str) -> dict[str, Any]:
    rule = (text or "").strip().lower()
    if rule in {"event", "none"}:
        return {"kind": rule}
    match = FIXED.match(rule)
    if match:
        dates = [_md(part) for part in match.group(1).split(", ")]
        return {"kind": "fixed", "dates": dates}
    if QUARTER.match(rule):
        return {"kind": "quarter_end"}
    match = NTH.match(rule)
    if match:
        day = int(match.group(1))
        if day < 1 or day > 31:
            raise FolioError("nth day must be between 1 and 31")
        return {"kind": "nth", "day": day, "period": match.group(2)}
    match = WINDOW.match(rule)
    if match:
        return {"kind": "window", "start": _md(match.group(1)), "end": _md(match.group(2))}
    raise FolioError(
        "rule must be fixed MM-DD annually, last day of month after quarter end, "
        "nth day D of month after quarter end, window MM-DD to MM-DD, event, or none"
    )


def _md(text: str) -> tuple[int, int]:
    month_s, day_s = text.split("-")
    month, day = int(month_s), int(day_s)
    if month < 1 or month > 12 or day < 1 or day > 31:
        raise FolioError("rule dates must be MM-DD")
    return month, day


def _clamp(year: int, month: int, day: int) -> date:
    return date(year, month, min(day, monthrange(year, month)[1]))


def _next_month(year: int, month: int) -> tuple[int, int]:
    if month == 12:
        return year + 1, 1
    return year, month + 1


def occurrences(rule_text: str, year: int, roll_rule: str) -> list[dict[str, Any]]:
    if roll_rule not in ROLLS:
        raise FolioError("roll_rule must be next_business_day, none, or unknown")
    parsed = parse_rule(rule_text)
    raw_dates: list[tuple[date, str]] = []
    kind = parsed["kind"]
    if kind == "fixed":
        raw_dates = [(_clamp(year, month, day), "") for month, day in parsed["dates"]]
    elif kind == "quarter_end":
        for month in (3, 6, 9, 12):
            due_year, due_month = _next_month(year, month)
            raw_dates.append((_clamp(due_year, due_month, 31), ""))
        # January of the requested year is the prior year's fourth quarter.
        raw_dates.append((_clamp(year, 1, 31), ""))
    elif kind == "nth":
        if parsed["period"] == "year":
            raw_dates.append((_clamp(year, 1, parsed["day"]), ""))
        else:
            for month in (3, 6, 9, 12):
                due_year, due_month = _next_month(year, month)
                raw_dates.append((_clamp(due_year, due_month, parsed["day"]), ""))
            raw_dates.append((_clamp(year, 1, parsed["day"]), ""))
    elif kind == "window":
        start = _clamp(year, *parsed["start"])
        end = _clamp(year, *parsed["end"])
        raw_dates.append((end, start.isoformat()))
    found = []
    seen: set[str] = set()
    for raw, opens in raw_dates:
        if raw.year != year:
            continue
        if raw.isoformat() in seen:
            continue
        seen.add(raw.isoformat())
        found.append(_roll(raw, roll_rule, opens))
    found.sort(key=lambda row: row["statutory"])
    return found


def _roll(raw: date, roll_rule: str, opens: str) -> dict[str, Any]:
    weekend = raw.weekday() >= 5
    due = raw
    flags: list[str] = []
    if weekend and roll_rule == "next_business_day":
        while due.weekday() >= 5:
            due += timedelta(days=1)
    elif weekend and roll_rule == "unknown":
        flags.append("weekend_roll_unverified")
    return {
        "statutory": raw.isoformat(),
        "due": due.isoformat(),
        "opens": opens,
        "weekend": weekend,
        "flags": flags,
    }
