"""FolioSteward reference URIs.

The grammar is defined once here. Tools stamp ``ref`` on returned records
and ``get_by_ref`` parses the same strings.

Office::

    folio://office/<office_id>

Every other covered record::

    folio://office/<office_id>/<kind>/<id>

``kind`` is one of: estate, property, zone, asset, staff, vendor,
task, sop, sop_run, budget, expense, person, document, service_record,
policy, commission. A ref written when a Task was still a ``work_order`` or a
``dispatch`` is read as the ``task`` with the same id.
"""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import unquote

from foliosteward_mcp.errors import FolioError
from foliosteward_mcp.validate import require_id

SCHEME = "folio"
OFFICE_KIND = "office"

# URI kind -> store collection
KIND_TABLE: dict[str, str] = {
    "office": "offices",
    "estate": "estates",
    "property": "properties",
    "zone": "zones",
    "asset": "assets",
    "staff": "staff",
    "vendor": "vendors",
    "task": "tasks",
    "sop": "sops",
    "sop_run": "sop_runs",
    "budget": "budgets",
    "expense": "expenses",
    "person": "rolodex",
    "document": "documents",
    "service_record": "service_records",
    "policy": "policies",
    "commission": "commissions",
}

# Kinds a Task had before they were one record. Refs already handed out keep working.
RETIRED_KINDS: dict[str, str] = {"work_order": "task", "dispatch": "task"}

TABLE_KIND: dict[str, str] = {table: kind for kind, table in KIND_TABLE.items()}

# Nested keys that save/get tools return
PAYLOAD_KEYS: dict[str, str] = {
    "office": "offices",
    "estate": "estates",
    "property": "properties",
    "zone": "zones",
    "asset": "assets",
    "staff": "staff",
    "vendor": "vendors",
    "task": "tasks",
    "sop": "sops",
    "sop_run": "sop_runs",
    "run": "sop_runs",
    "budget": "budgets",
    "expense": "expenses",
    "person": "rolodex",
    "document": "documents",
    "service_record": "service_records",
    "policy": "policies",
    "commission": "commissions",
}

_OFFICE_RE = re.compile(
    r"^folio://office/(?P<office_id>[A-Za-z0-9._:-]{1,80})$",
)
_RECORD_RE = re.compile(
    r"^folio://office/(?P<office_id>[A-Za-z0-9._:-]{1,80})"
    rf"/(?P<kind>{'|'.join(kind for kind in (*KIND_TABLE, *RETIRED_KINDS) if kind != OFFICE_KIND)})"
    r"/(?P<record_id>[A-Za-z0-9._:-]{1,80})$",
)

GRAMMAR = (
    "folio://office/<office_id>",
    "folio://office/<office_id>/<kind>/<id>",
)


def format_ref(kind: str, office_id: str, record_id: str = "") -> str:
    """Build a folio URI for one record."""
    office_id = require_id(office_id, field="office_id")
    if kind == OFFICE_KIND:
        return f"folio://office/{office_id}"
    if kind not in KIND_TABLE:
        raise FolioError(f"unknown folio kind {kind}")
    record_id = require_id(record_id, field="id")
    return f"folio://office/{office_id}/{kind}/{record_id}"


def parse_ref(value: str) -> dict[str, str]:
    """Parse a folio URI. Raises FolioError when the string is not in the grammar."""
    text = unquote((value or "").strip())
    office = _OFFICE_RE.match(text)
    if office:
        office_id = office.group("office_id")
        return {
            "ref": format_ref(OFFICE_KIND, office_id),
            "kind": OFFICE_KIND,
            "table": "offices",
            "office_id": office_id,
            "id": office_id,
        }
    record = _RECORD_RE.match(text)
    if record:
        kind = RETIRED_KINDS.get(record.group("kind"), record.group("kind"))
        office_id = record.group("office_id")
        record_id = record.group("record_id")
        return {
            "ref": format_ref(kind, office_id, record_id),
            "kind": kind,
            "table": KIND_TABLE[kind],
            "office_id": office_id,
            "id": record_id,
        }
    raise FolioError(
        "ref must be folio://office/<office_id> or "
        "folio://office/<office_id>/<kind>/<id> with kind estate, property, "
        "zone, asset, staff, vendor, task, sop, sop_run, budget, expense, "
        "person, document, service_record, policy, or commission"
    )


def stamp(kind: str, row: dict[str, Any]) -> dict[str, Any]:
    """Return a copy of ``row`` with its folio ``ref``."""
    out = dict(row)
    table_kind = TABLE_KIND.get(kind, kind)
    if table_kind == OFFICE_KIND or kind == "offices":
        office_id = str(out.get("id") or "")
        if office_id:
            out["ref"] = format_ref(OFFICE_KIND, office_id)
        return out
    office_id = str(out.get("office_id") or "")
    record_id = str(out.get("id") or "")
    if office_id and record_id and table_kind in KIND_TABLE:
        out["ref"] = format_ref(table_kind, office_id, record_id)
    return out


def stamp_payload(payload: dict[str, Any], *, row_kind: str = "") -> dict[str, Any]:
    """Stamp ``ref`` on every covered record nested in a tool payload."""
    out = dict(payload)
    if isinstance(out.get("office"), dict):
        out["office"] = stamp("offices", out["office"])
    for key, table in PAYLOAD_KEYS.items():
        if key == "office":
            continue
        if isinstance(out.get(key), dict):
            out[key] = stamp(table, out[key])
    if isinstance(out.get("row"), dict) and row_kind:
        out["row"] = stamp(row_kind, out["row"])
    if isinstance(out.get("rows"), list) and row_kind:
        out["rows"] = [stamp(row_kind, row) if isinstance(row, dict) else row for row in out["rows"]]
    return out
