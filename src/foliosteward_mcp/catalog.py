"""Canonical playbook catalog served as SKILL.md, prompts, and thin tools."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from foliosteward_mcp.errors import NotFound
from foliosteward_mcp.validate import page_bounds

FIRST = "get-started"
_STEP = re.compile(r"^(?:- |\d+\. )(.*)$")


def _skills_root() -> Path:
    here = Path(__file__).resolve()
    for candidate in (here.parents[2] / "skills", Path.cwd() / "skills"):
        if candidate.is_dir():
            return candidate
    return here.parents[2] / "skills"


def _skill_dirs() -> list[Path]:
    root = _skills_root()
    if not root.is_dir():
        return []
    found = (path for path in root.iterdir() if (path / "SKILL.md").is_file())
    return sorted(found, key=lambda path: (path.name != FIRST, path.name))


def _parse_skill(path: Path) -> dict[str, Any]:
    text = (path / "SKILL.md").read_text(encoding="utf-8")
    title = path.name
    summary = ""
    body = text
    if text.startswith("---"):
        parts = text.split("---", 2)
        if len(parts) >= 3:
            for line in parts[1].splitlines():
                if line.startswith("name:"):
                    title = line.split(":", 1)[1].strip() or title
                elif line.startswith("description:"):
                    summary = line.split(":", 1)[1].strip()
            body = parts[2].strip()
    steps = [match.group(1).strip() for line in body.splitlines() if (match := _STEP.match(line))]
    return {
        "id": path.name,
        "title": title.replace("-", " ").title() if title == path.name else title,
        "summary": summary,
        "steps": steps,
        "body": body,
        "uri": f"skill://{path.name}/SKILL.md",
    }


def list_playbooks(*, limit: int = 20, offset: int = 0) -> dict[str, Any]:
    size, skip = page_bounds(limit, offset)
    rows = [_parse_skill(path) for path in _skill_dirs()]
    page = rows[skip : skip + size]
    public = [{k: row[k] for k in ("id", "title", "summary", "steps", "body", "uri")} for row in page]
    return {"success": True, "total": len(rows), "limit": size, "offset": skip, "rows": public}


def get_playbook(playbook_id: str) -> dict[str, Any]:
    wanted = (playbook_id or "").strip()
    for path in _skill_dirs():
        if path.name == wanted:
            row = _parse_skill(path)
            return {"success": True, **{k: row[k] for k in ("id", "title", "summary", "steps", "body", "uri")}}
    raise NotFound(f"No playbook named {wanted}")


def skill_objects() -> list[Any]:
    from fastmcp.skills import Skill

    return [Skill.from_directory(path) for path in _skill_dirs()]
