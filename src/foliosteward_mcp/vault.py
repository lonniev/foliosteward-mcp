"""Document metadata and short-lived R2 vault tickets.

Neon holds the catalog. File bytes live in Cloudflare R2, reached only
through Pages Functions that verify Operator-signed Nostr tickets minted here.
"""

from __future__ import annotations

import base64
import json
import re
import time
from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import quote

from pynostr.event import Event
from tollbooth.nostr_credentials import CourierValidationError, _verify_signed_layer
from tollbooth.nostr_publish import load_private_key
from tollbooth.npub import npub_to_hex

from foliosteward_mcp import access
from foliosteward_mcp.config import get_settings
from foliosteward_mcp.domain import _all_kind_rows
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.guardrails import looks_secret
from foliosteward_mcp.refs import format_ref, parse_ref
from foliosteward_mcp.rules import Level
from foliosteward_mcp.store import FolioStore, new_id
from foliosteward_mcp.validate import (
    DOCUMENT_CATEGORIES,
    FILE_URL,
    SHA256,
    VAULT_METHODS,
    clip,
    one_of,
    optional_id,
    page_cursor,
    require_id,
    require_iso_date,
    require_npub,
)

DOCUMENT_SUBJECT_KINDS = (
    "property",
    "asset",
    "person",
    "vendor",
    "staff",
    "task",
    "budget",
    "expense",
)
DEFAULT_FOLDERS = (
    "/Properties",
    "/Insurance",
    "/Vendors/COIs",
    "/Tax & CPA",
)
TICKET_TTL_SECONDS = 300
MAX_UPLOAD_BYTES = 25 * 1024 * 1024
R2_KEY_LIMIT = 400
VAULT_TICKET_KIND = 24242
DOCUMENT_ATTESTATION_KIND = 24243
MAX_ALLOWED_NPUBS = 40
MAX_SIGNATURES = 40
SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")
FOLDER_SEGMENT = re.compile(r"^[^/\\]{1,80}$")
TICKET_TAGS = ("office_id", "doc_id", "patron_npub", "r2_key", "method", "exp", "created_at")


def _runtime() -> Any:
    from foliosteward_mcp.server import runtime

    return runtime


def vault_public_url() -> str:
    settings = get_settings()
    return str(settings.vault_public_url or "https://foliosteward.tollbooth-dpyc.com").rstrip("/")


def operator_nsec() -> str:
    try:
        return str(_runtime()._get_nsec() or "").strip()
    except (RuntimeError, ValueError, TypeError, OSError):
        return ""


def operator_identity() -> dict[str, str]:
    runtime = _runtime()
    npub = runtime.operator_npub()
    pubkey = runtime.operator_pubkey_hex() or npub_to_hex(npub)
    return {"operator_npub": npub, "operator_pubkey": pubkey}


def vault_ready() -> bool:
    if not operator_nsec():
        return False
    try:
        operator_identity()
    except (RuntimeError, ValueError, TypeError, OSError):
        return False
    return True


def encode_ticket(event: dict[str, Any]) -> str:
    raw = json.dumps(event, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def decode_ticket(token: str) -> dict[str, Any]:
    text = (token or "").strip()
    if not text:
        raise FolioError("ticket is missing")
    pad = "=" * (-len(text) % 4)
    try:
        raw = base64.urlsafe_b64decode(text + pad)
        data = json.loads(raw.decode("utf-8"))
    except (ValueError, json.JSONDecodeError) as exc:
        raise FolioError("ticket is not valid") from exc
    if not isinstance(data, dict):
        raise FolioError("ticket is not valid")
    return data


def _tag_value(event: dict[str, Any], name: str) -> str:
    for tag in event.get("tags") or []:
        if isinstance(tag, list) and tag and str(tag[0]) == name and len(tag) > 1:
            return str(tag[1])
    return ""


def sign_ticket(
    *,
    method: str,
    office_id: str,
    doc_id: str,
    patron_npub: str,
    r2_key: str,
    exp: int,
    created_at: int | None = None,
) -> dict[str, Any]:
    nsec = operator_nsec()
    if not nsec:
        raise FolioError("File storage is not ready yet.")
    key = load_private_key(nsec)
    issued = int(created_at if created_at is not None else time.time())
    event = Event(
        kind=VAULT_TICKET_KIND,
        content="",
        tags=[
            ["office_id", office_id],
            ["doc_id", doc_id],
            ["patron_npub", patron_npub],
            ["r2_key", r2_key],
            ["method", method],
            ["exp", str(int(exp))],
            ["created_at", str(issued)],
        ],
        pubkey=key.public_key.hex(),
        created_at=issued,
    )
    event.sign(key.hex())
    signed = event.to_dict()
    if not isinstance(signed, dict):
        raise FolioError("ticket could not be signed")
    return signed


def verify_ticket(
    ticket: str | dict[str, Any],
    *,
    method: str,
    office_id: str,
    doc_id: str,
    patron_npub: str,
    r2_key: str,
    operator_pubkey: str = "",
    now: int | None = None,
) -> dict[str, Any]:
    event = decode_ticket(ticket) if isinstance(ticket, str) else dict(ticket)
    trusted = (operator_pubkey or "").strip().lower()
    if not trusted:
        trusted = str(operator_identity().get("operator_pubkey") or "").strip().lower()
    if not trusted:
        raise FolioError("File storage is not ready yet.")
    method = (method or "").strip().upper()
    if method not in VAULT_METHODS:
        raise FolioError("ticket method is not allowed")
    try:
        _verify_signed_layer(event, "vault ticket")
    except (CourierValidationError, KeyError, TypeError, ValueError) as exc:
        raise FolioError("ticket signature is not valid") from exc
    if str(event.get("pubkey") or "").strip().lower() != trusted:
        raise FolioError("ticket signature is not valid")
    if int(event.get("kind") or 0) != VAULT_TICKET_KIND:
        raise FolioError("ticket signature is not valid")
    claims = {name: _tag_value(event, name) for name in TICKET_TAGS}
    if any(not claims[name] for name in TICKET_TAGS):
        raise FolioError("ticket is not valid")
    try:
        expiry = int(claims["exp"])
        created = int(claims["created_at"])
    except (TypeError, ValueError) as exc:
        raise FolioError("ticket expiry is malformed") from exc
    if created != int(event.get("created_at") or 0):
        raise FolioError("ticket is not valid")
    current = int(now if now is not None else time.time())
    if expiry < current:
        raise FolioError("ticket has expired")
    if claims["method"] != method:
        raise FolioError("ticket signature is not valid")
    if claims["office_id"] != office_id or claims["doc_id"] != doc_id:
        raise FolioError("ticket signature is not valid")
    if claims["patron_npub"] != patron_npub or claims["r2_key"] != r2_key:
        raise FolioError("ticket signature is not valid")
    require_r2_key(r2_key, patron_npub=patron_npub, office_id=office_id, doc_id=doc_id)
    return event


def safe_filename(name: str) -> str:
    text = (name or "").strip().replace("\\", "/").split("/")[-1]
    text = SAFE_NAME.sub("_", text).strip("._")
    if not text:
        raise FolioError("filename is required")
    if len(text) > 120:
        stem, dot, ext = text.rpartition(".")
        text = (stem[:100] + (dot + ext[:16] if dot else ""))[:120]
    return text


def normalize_folder_path(value: str | None, *, default: str = "/Unfiled") -> str:
    text = (value or "").strip() or default
    text = text.replace("\\", "/")
    if not text.startswith("/"):
        text = "/" + text
    parts: list[str] = []
    for raw in text.split("/"):
        segment = raw.strip()
        if not segment or segment == ".":
            continue
        if segment == ".." or not FOLDER_SEGMENT.match(segment):
            raise FolioError("folder_path must be a normalized POSIX path")
        parts.append(segment)
    path = "/" + "/".join(parts) if parts else "/"
    if len(path) > 200:
        raise FolioError("folder_path must be at most 200 characters")
    return path


def r2_object_key(patron_npub: str, office_id: str, doc_id: str, filename: str) -> str:
    patron_npub = require_npub(patron_npub, field="patron_npub")
    office_id = require_id(office_id, field="office_id")
    doc_id = require_id(doc_id, field="doc_id")
    return f"{patron_npub}/{office_id}/{doc_id}/{safe_filename(filename)}"


def require_r2_key(r2_key: str, *, patron_npub: str, office_id: str, doc_id: str) -> str:
    patron_npub = require_npub(patron_npub, field="patron_npub")
    office_id = require_id(office_id, field="office_id")
    doc_id = require_id(doc_id, field="doc_id")
    key = clip(r2_key, field="r2_key", required=True, limit=R2_KEY_LIMIT)
    if ".." in key or key.startswith("/") or "\\" in key or "//" in key:
        raise FolioError("r2_key must stay inside this patron, office, and document")
    prefix = f"{patron_npub}/{office_id}/{doc_id}/"
    if not key.startswith(prefix):
        raise FolioError("r2_key must stay inside this patron, office, and document")
    filename = key[len(prefix) :]
    if not filename or "/" in filename:
        raise FolioError("r2_key must stay inside this patron, office, and document")
    return key


def folder_for_subject(kind: str, name: str, *, year: int | None = None) -> str:
    label = clip(name or "Record", field="name", limit=80) or "Record"
    label = label.replace("/", "-")
    if kind == "property":
        return normalize_folder_path(f"/Properties/{label}")
    if kind == "asset":
        return normalize_folder_path(f"/Assets/{label}")
    if kind in {"person", "vendor", "staff"}:
        return normalize_folder_path(f"/Vendors/{label}")
    if kind == "task":
        return normalize_folder_path(f"/Tasks/{label}")
    if kind in {"budget", "expense"}:
        stamp = year or datetime.now(UTC).year
        return normalize_folder_path(f"/Budgets/{stamp}")
    return "/Unfiled"


def _refuse_secrets(*values: str) -> None:
    for value in values:
        if looks_secret("", value or ""):
            raise FolioError(
                "FolioSteward never stores alarm codes, gate PINs, camera feeds, or resident schedules."
            )


def _optional_int(value: Any, *, field: str) -> int | None:
    if value in (None, ""):
        return None
    if isinstance(value, bool):
        raise FolioError(f"{field} must be a whole number")
    try:
        number = int(value)
    except (TypeError, ValueError) as exc:
        raise FolioError(f"{field} must be a whole number") from exc
    if number < 0:
        raise FolioError(f"{field} must be zero or more")
    if field == "size_bytes" and number > MAX_UPLOAD_BYTES:
        raise FolioError(f"{field} must be at most {MAX_UPLOAD_BYTES} bytes")
    return number


def _sha256(value: Any) -> str:
    text = clip(str(value or ""), field="sha256", limit=64)
    if not text:
        return ""
    text = text.lower()
    if not SHA256.match(text):
        raise FolioError("sha256 must be 64 hex characters")
    return text


def _json_list(value: Any) -> list[Any]:
    if value in (None, ""):
        return []
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError as exc:
            raise FolioError("that list is not valid JSON") from exc
    if not isinstance(value, list):
        raise FolioError("that value must be a list")
    return value


def parse_visibility(value: Any, *, default: str = "office") -> str:
    text = str(value if value not in (None, "") else default).strip().lower() or default
    if text not in access.DOCUMENT_VISIBILITIES:
        raise FolioError("visibility must be office or selected")
    return text


def parse_allowed_npubs(value: Any) -> list[str]:
    found: list[str] = []
    for item in _json_list(value):
        npub = require_npub(str(item or ""), field="allowed_npubs")
        if npub not in found:
            found.append(npub)
    if len(found) > MAX_ALLOWED_NPUBS:
        raise FolioError(f"allowed_npubs must name at most {MAX_ALLOWED_NPUBS} people")
    return found


def stored_signatures(row: dict[str, Any]) -> list[dict[str, Any]]:
    raw = row.get("signatures") or []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError:
            raw = []
    if not isinstance(raw, list):
        return []
    return [dict(item) for item in raw if isinstance(item, dict)]


def _signature_sha256(entry: dict[str, Any]) -> str:
    tagged = _tag_value(entry, "x")
    if tagged:
        return tagged.lower()
    return str(entry.get("sha256") or "").strip().lower()


def decorate_signature(entry: dict[str, Any], current_sha256: str) -> dict[str, Any]:
    signed_hash = _signature_sha256(entry)
    matches = bool(current_sha256) and signed_hash == current_sha256
    valid = False
    try:
        _verify_signed_layer(entry, "document signature")
        valid = True
    except (CourierValidationError, KeyError, TypeError, ValueError):
        valid = False
    signed_at = entry.get("verified_at") or entry.get("created_at") or ""
    return {
        **entry,
        "signer_npub": str(entry.get("signer_npub") or ""),
        "signed_at": signed_at,
        "sha256": signed_hash,
        "matches_current_sha256": matches,
        "valid": valid and matches,
        "stale": bool(signed_hash) and not matches,
    }


def signature_status(row: dict[str, Any]) -> dict[str, Any]:
    current = str(row.get("sha256") or "").strip().lower()
    decorated = [decorate_signature(item, current) for item in stored_signatures(row)]
    verified = [item for item in decorated if item.get("valid")]
    stale = [item for item in decorated if item.get("stale")]
    return {
        "verified_count": len(verified),
        "unsigned": not decorated,
        "mismatched": bool(stale) and not verified,
        "signatures": decorated,
    }


def is_image_document(row: dict[str, Any]) -> bool:
    mime = str(row.get("mime_type") or "").lower()
    name = str(row.get("filename") or row.get("title") or "").lower()
    if mime.startswith("image/"):
        return True
    return name.endswith((".png", ".jpg", ".jpeg", ".gif", ".webp"))


async def require_display_photo(
    store: FolioStore,
    owner: str,
    *,
    office_id: str,
    property_id: str,
    document_id: str,
    caller: str,
    roles: list[str] | tuple[str, ...],
) -> dict[str, Any]:
    """A vault image in this office that the caller may read, tied to this property."""
    document_id = require_id(document_id, field="display_photo_document_id")
    try:
        row = await store.get_row("documents", owner, document_id)
    except NotFound as exc:
        raise FolioError("That display photo is not in this office.") from exc
    if str(row.get("office_id") or "") != office_id:
        raise FolioError("That display photo is not in this office.")
    access.require_document_read(caller, roles, owner, row)
    if not is_image_document(row):
        raise FolioError("A display photo must be an image.")
    wanted = f"folio://office/{office_id}/property/{property_id}"
    subject = str(row.get("subject_ref") or "")
    if subject and subject != wanted:
        raise FolioError("That display photo belongs to another record.")
    return row


def decorate_document(row: dict[str, Any]) -> dict[str, Any]:
    out = dict(row)
    out["visibility"] = access.document_visibility(out)
    out["allowed_npubs"] = access.document_allowed_npubs(out)
    status = signature_status(out)
    out["signatures"] = status["signatures"]
    out["signature_status"] = {
        "verified_count": status["verified_count"],
        "unsigned": status["unsigned"],
        "mismatched": status["mismatched"],
    }
    out["verified_count"] = status["verified_count"]
    return out


def parse_signature_event(value: Any) -> dict[str, Any]:
    if value in (None, ""):
        return {}
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except json.JSONDecodeError as exc:
            raise FolioError("signature_event is not valid JSON") from exc
    if not isinstance(value, dict):
        raise FolioError("signature_event must be a signed event")
    return dict(value)


def verify_document_signature(
    event: dict[str, Any],
    *,
    caller_npub: str,
    office_id: str,
    doc_id: str,
    filename: str,
    sha256: str,
) -> dict[str, Any]:
    caller_npub = require_npub(caller_npub)
    digest = _sha256(sha256)
    if not digest:
        raise FolioError("this document has no sha256 to sign")
    try:
        _verify_signed_layer(event, "document signature")
    except (CourierValidationError, KeyError, TypeError, ValueError) as exc:
        raise FolioError("document signature is not valid") from exc
    if int(event.get("kind") or 0) != DOCUMENT_ATTESTATION_KIND:
        raise FolioError("document signature is not valid")
    expected_pubkey = npub_to_hex(caller_npub)
    if str(event.get("pubkey") or "").strip().lower() != expected_pubkey:
        raise FolioError("document signature was not signed by the caller")
    tagged_hash = _tag_value(event, "x").strip().lower()
    if tagged_hash != digest:
        raise FolioError("document signature does not match this file")
    if _tag_value(event, "office_id") != office_id:
        raise FolioError("document signature is not valid")
    tagged_doc = _tag_value(event, "doc_id")
    if tagged_doc and tagged_doc != doc_id:
        raise FolioError("document signature is not valid")
    tagged_name = _tag_value(event, "filename")
    if tagged_name and tagged_name != filename:
        raise FolioError("document signature is not valid")
    stored = {
        "id": str(event.get("id") or ""),
        "pubkey": str(event.get("pubkey") or ""),
        "created_at": int(event.get("created_at") or 0),
        "kind": int(event.get("kind") or 0),
        "tags": event.get("tags") or [],
        "content": str(event.get("content") or ""),
        "sig": str(event.get("sig") or ""),
        "signer_npub": caller_npub,
        "verified_at": datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "sha256": digest,
    }
    return stored


def merge_signature(existing: list[dict[str, Any]], incoming: dict[str, Any]) -> list[dict[str, Any]]:
    signer = str(incoming.get("signer_npub") or "")
    digest = _signature_sha256(incoming)
    kept = [
        item for item in existing
        if not (str(item.get("signer_npub") or "") == signer and _signature_sha256(item) == digest)
    ]
    kept.append(incoming)
    if len(kept) > MAX_SIGNATURES:
        raise FolioError(f"a document may keep at most {MAX_SIGNATURES} signatures")
    return kept


def _file_url(value: Any) -> str:
    text = clip(str(value or ""), field="file_url", limit=500)
    if not text:
        return ""
    if not FILE_URL.match(text):
        raise FolioError("file_url must be an http or https URL")
    return text


async def require_document_subject(
    store: FolioStore, steward: str, office_id: str, subject_ref: str,
) -> dict[str, str]:
    office_id = require_id(office_id, field="office_id")
    parsed = parse_ref(subject_ref)
    if parsed["kind"] not in DOCUMENT_SUBJECT_KINDS:
        raise FolioError(
            "subject_ref must point to a property, asset, person, vendor, staff member, task, budget, or expense"
        )
    if parsed["office_id"] != office_id:
        raise FolioError("subject_ref must belong to this office")
    try:
        row = await store.get_row(parsed["table"], steward, parsed["id"])
    except NotFound as exc:
        raise FolioError("subject_ref does not name a record in this office") from exc
    if str(row.get("office_id") or "") != office_id:
        raise FolioError("subject_ref does not name a record in this office")
    return parsed


def _page(rows: list[dict[str, Any]], limit: int, offset: int, cursor: str) -> dict[str, Any]:
    size, skip = page_cursor(limit, offset, cursor)
    page = rows[skip : skip + size]
    nxt = skip + len(page)
    return {
        "success": True,
        "total": len(rows),
        "limit": size,
        "offset": skip,
        "cursor": str(nxt) if nxt < len(rows) else "",
        "rows": page,
        "vault_ready": vault_ready(),
        "folders": list(DEFAULT_FOLDERS),
    }


def _matches_folder(stored: str, wanted: str) -> bool:
    if not wanted:
        return True
    path = normalize_folder_path(wanted, default="/")
    current = normalize_folder_path(stored or "/", default="/")
    return current == path or current.startswith(path.rstrip("/") + "/")


def _matches_query(row: dict[str, Any], query: str) -> bool:
    if not query:
        return True
    needle = query.casefold()
    hay = " ".join(
        str(row.get(key) or "")
        for key in ("filename", "title", "notes", "folder_path", "category", "subject_ref")
    )
    return needle in hay.casefold()


def _matches_name(row: dict[str, Any], name: str) -> bool:
    if not name:
        return True
    needle = name.casefold()
    hay = f"{row.get('title') or ''} {row.get('filename') or ''}"
    return needle in hay.casefold()


def _matches_content(row: dict[str, Any], content: str) -> bool:
    if not content:
        return True
    needle = content.casefold()
    hay = " ".join(
        str(row.get(key) or "")
        for key in ("notes", "category", "folder_path", "subject_ref", "mime_type", "file_url")
    )
    return needle in hay.casefold()


def _document_date(row: dict[str, Any]) -> date | None:
    for key in ("created_at", "updated_at"):
        raw = row.get(key)
        if raw in (None, ""):
            continue
        if isinstance(raw, datetime):
            return raw.date()
        if isinstance(raw, date):
            return raw
        text = str(raw).strip()
        if len(text) >= 10:
            try:
                return date.fromisoformat(text[:10])
            except ValueError:
                continue
    return None


def _matches_date(row: dict[str, Any], date_from: date | None, date_to: date | None) -> bool:
    if date_from is None and date_to is None:
        return True
    stamp = _document_date(row)
    if stamp is None:
        return False
    after_start = date_from is None or stamp >= date_from
    before_end = date_to is None or stamp <= date_to
    return after_start and before_end


def _optional_iso_date(value: str, *, field: str) -> date | None:
    text = require_iso_date(value, field=field, required=False)
    return date.fromisoformat(text) if text else None


def _expiring(row: dict[str, Any], within_days: int, *, today: date) -> bool:
    stamp = str(row.get("expires_at") or "")
    if not stamp:
        return False
    try:
        expires = date.fromisoformat(stamp[:10])
    except ValueError:
        return False
    return expires <= today + timedelta(days=within_days)


async def _cited_by(
    store: FolioStore, steward: str, office_id: str, documents: list[dict[str, Any]],
) -> dict[str, list[dict[str, Any]]]:
    """The properties and assets that point at each of these documents, and through what.

    A document names its own subject, a property may show it as its photo, and a
    service record or a policy may keep it as its paper.
    """
    found: dict[str, dict[str, set[str]]] = {str(row["id"]): {} for row in documents}

    def cite(document_id: Any, ref: Any, via: str) -> None:
        if str(document_id or "") in found and ref:
            found[str(document_id)].setdefault(str(ref), set()).add(via)

    holdings: dict[str, dict[str, str]] = {}
    for kind, table in (("property", "properties"), ("asset", "assets")):
        for row in await _all_kind_rows(store, table, steward, office_id=office_id):
            ref = format_ref(kind, str(row.get("office_id") or ""), str(row["id"]))
            holdings[ref] = {"ref": ref, "kind": kind, "id": str(row["id"]), "name": str(row.get("name") or "")}
            cite(row.get("display_photo_document_id"), ref, "display_photo")
    for row in documents:
        cite(row["id"], row.get("subject_ref"), "document")
    for row in await _all_kind_rows(store, "service_records", steward, office_id=office_id):
        cite(row.get("document_id"), row.get("subject_ref"), "service_record")
    for row in await _all_kind_rows(store, "policies", steward, office_id=office_id):
        for line in row.get("covers") or []:
            cite(row.get("document_id"), line.get("subject_ref"), "policy")
    return {
        document_id: sorted(
            ({**holdings[ref], "via": sorted(via)} for ref, via in cites.items() if ref in holdings),
            key=lambda item: (item["name"].casefold(), item["id"]),
        )
        for document_id, cites in found.items()
    }


async def list_documents(
    store: FolioStore,
    steward: str,
    *,
    office_id: str = "all",
    subject_ref: str = "",
    folder_path: str = "",
    category: str = "",
    expiring_within_days: int | str = 0,
    q: str = "",
    name: str = "",
    date_from: str = "",
    date_to: str = "",
    content: str = "",
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
    caller: str = "",
    roles: list[str] | tuple[str, ...] | None = None,
    owner: str = "",
) -> dict[str, Any]:
    steward = require_npub(steward)
    caller_npub = require_npub(caller) if caller else ""
    caller_roles = list(roles or [])
    office_owner = owner or steward
    if office_id and office_id != "all":
        await store.get_row("offices", steward, require_id(office_id, field="office_id"))
        if subject_ref:
            await require_document_subject(store, steward, office_id, subject_ref)
    if category:
        category = one_of(category, DOCUMENT_CATEGORIES, field="category")
    days = 0
    if expiring_within_days not in (None, "", 0, "0"):
        try:
            days = int(expiring_within_days)
        except (TypeError, ValueError) as exc:
            raise FolioError("expiring_within_days must be a whole number") from exc
        if days < 1 or days > 3650:
            raise FolioError("expiring_within_days must be between 1 and 3650")
    query = clip(q, field="q", limit=120)
    name_query = clip(name, field="name", limit=120)
    content_query = clip(content, field="content", limit=120)
    start = _optional_iso_date(date_from, field="date_from")
    end = _optional_iso_date(date_to, field="date_to")
    if start and end and start > end:
        raise FolioError("date_from must be on or before date_to")
    wanted_ref = parse_ref(subject_ref)["ref"] if subject_ref else ""
    rows = await _all_kind_rows(store, "documents", steward, office_id="" if office_id == "all" else office_id)
    today = datetime.now(UTC).date()
    kept: list[dict[str, Any]] = []
    folders = set(DEFAULT_FOLDERS)
    for row in rows:
        folders.add(normalize_folder_path(str(row.get("folder_path") or "/Unfiled")))
        if wanted_ref and str(row.get("subject_ref") or "") != wanted_ref:
            continue
        if folder_path and not _matches_folder(str(row.get("folder_path") or ""), folder_path):
            continue
        if category and str(row.get("category") or "") != category:
            continue
        if days and not _expiring(row, days, today=today):
            continue
        if not _matches_query(row, query):
            continue
        if not _matches_name(row, name_query):
            continue
        if not _matches_content(row, content_query):
            continue
        if not _matches_date(row, start, end):
            continue
        if caller_npub and not access.can_read_document(caller_npub, caller_roles, office_owner, row):
            continue
        kept.append(decorate_document(row))
    kept.sort(key=lambda item: (str(item.get("folder_path") or ""), str(item.get("title") or ""), str(item.get("id") or "")))
    page = _page(kept, limit, offset, cursor)
    page["folders"] = sorted(folders)
    # An advisor may read a document without being able to open the assets it concerns.
    sees_assets = not caller_npub or access.is_office_principal(caller_npub, office_owner, caller_roles) or any(
        role in access.roles_at(Level.VIEW, "assets") for role in caller_roles
    )
    if page["rows"] and sees_assets:
        cites = await _cited_by(store, steward, "" if office_id == "all" else office_id, page["rows"])
        page["rows"] = [{**row, "cited_by": cites[str(row["id"])]} for row in page["rows"]]
    return page


async def save_document(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office_id = require_id(str(fields.get("office_id") or ""), field="office_id")
    await store.get_row("offices", steward, office_id)
    caller = str(fields.get("caller") or steward)
    caller = require_npub(caller)
    roles = list(fields.get("roles") or [])
    signature_only = bool(fields.get("signature_only"))
    doc_id = optional_id(fields.get("doc_id") or fields.get("id"), field="doc_id") or new_id("doc")
    existing: dict[str, Any] = {}
    try:
        existing = await store.get_row("documents", steward, doc_id)
    except NotFound:
        existing = {}
    if existing and roles:
        if signature_only:
            access.require_document_read(caller, roles, steward, existing)
        else:
            access.require_document_manage(caller, roles, steward, existing)
    if signature_only:
        if not existing:
            raise FolioError("doc_id must name an existing document")
        event = parse_signature_event(fields.get("signature_event"))
        if not event:
            raise FolioError("signature_event is required")
        verified = verify_document_signature(
            event,
            caller_npub=caller,
            office_id=office_id,
            doc_id=doc_id,
            filename=str(existing.get("filename") or ""),
            sha256=str(existing.get("sha256") or ""),
        )
        row = dict(existing)
        row["signatures"] = merge_signature(stored_signatures(existing), verified)
        row["visibility"] = access.document_visibility(existing)
        row["allowed_npubs"] = access.document_allowed_npubs(existing)
        saved = await store.upsert("documents", steward, row)
        return {"success": True, "document": decorate_document(saved), "vault_ready": vault_ready()}
    subject_raw = fields.get("subject_ref") if fields.get("subject_ref") not in (None,) else existing.get("subject_ref") or ""
    subject_ref = ""
    parsed: dict[str, str] | None = None
    if str(subject_raw or "").strip():
        parsed = await require_document_subject(store, steward, office_id, str(subject_raw))
        subject_ref = parsed["ref"]
    filename_raw = fields.get("filename") if fields.get("filename") not in (None, "") else existing.get("filename")
    filename = safe_filename(str(filename_raw or fields.get("title") or existing.get("title") or "document"))
    title = clip(
        fields.get("title") if fields.get("title") not in (None, "") else existing.get("title") or filename,
        field="title",
        required=True,
    )
    folder_raw = fields.get("folder_path") if fields.get("folder_path") not in (None, "") else existing.get("folder_path")
    if not folder_raw and parsed:
        try:
            subject_row = await store.get_row(parsed["table"], steward, parsed["id"])
        except NotFound:
            subject_row = {}
        year = subject_row.get("fiscal_year")
        folder_raw = folder_for_subject(
            parsed["kind"],
            str(subject_row.get("name") or subject_row.get("title") or subject_row.get("description") or parsed["id"]),
            year=int(year) if year not in (None, "") else None,
        )
    folder_path = normalize_folder_path(str(folder_raw or "/Unfiled"))
    category = one_of(
        str(fields.get("category") or existing.get("category") or "other"),
        DOCUMENT_CATEGORIES,
        field="category",
    )
    notes = clip(
        fields.get("notes") if fields.get("notes") not in (None,) else existing.get("notes") or "",
        field="notes",
        limit=2000,
    )
    _refuse_secrets(filename, title, notes, folder_path)
    file_url = _file_url(
        fields.get("file_url") if fields.get("file_url") not in (None, "") else existing.get("file_url") or ""
    )
    r2_key = clip(
        fields.get("r2_key") if fields.get("r2_key") not in (None, "") else existing.get("r2_key") or "",
        field="r2_key",
        limit=R2_KEY_LIMIT,
    )
    expected_key = r2_object_key(steward, office_id, doc_id, filename)
    provided_key = fields.get("r2_key") not in (None, "")
    if r2_key:
        if provided_key or r2_key.startswith(f"{steward}/{office_id}/{doc_id}/"):
            if r2_key != expected_key:
                require_r2_key(r2_key, patron_npub=steward, office_id=office_id, doc_id=doc_id)
        elif not file_url:
            r2_key = expected_key
        else:
            r2_key = ""
    elif not file_url:
        r2_key = expected_key
    mime_type = clip(
        fields.get("mime_type") if fields.get("mime_type") not in (None, "") else existing.get("mime_type") or "",
        field="mime_type",
        limit=120,
    )
    size_raw = fields.get("size_bytes")
    if size_raw in (None, "", 0, "0") and existing.get("size_bytes") not in (None, ""):
        size_raw = existing.get("size_bytes")
    size_bytes = _optional_int(size_raw, field="size_bytes")
    sha256 = _sha256(fields.get("sha256") if fields.get("sha256") not in (None, "") else existing.get("sha256") or "")
    expires_at = require_iso_date(
        fields.get("expires_at") if fields.get("expires_at") not in (None,) else existing.get("expires_at") or "",
        field="expires_at",
        required=False,
    )
    visibility = parse_visibility(
        fields.get("visibility") if fields.get("visibility") not in (None, "") else existing.get("visibility") or "office",
    )
    if fields.get("allowed_npubs") not in (None,):
        allowed_npubs = parse_allowed_npubs(fields.get("allowed_npubs"))
    else:
        allowed_npubs = access.document_allowed_npubs(existing)
    if visibility == "office":
        allowed_npubs = allowed_npubs if fields.get("allowed_npubs") not in (None,) else access.document_allowed_npubs(existing)
    signatures = stored_signatures(existing)
    event = parse_signature_event(fields.get("signature_event"))
    if event:
        verified = verify_document_signature(
            event,
            caller_npub=caller,
            office_id=office_id,
            doc_id=doc_id,
            filename=filename,
            sha256=sha256,
        )
        signatures = merge_signature(signatures, verified)
    row = {
        "id": doc_id,
        "office_id": office_id,
        "subject_ref": subject_ref,
        "folder_path": folder_path,
        "filename": filename,
        "title": title,
        "category": category,
        "mime_type": mime_type,
        "size_bytes": size_bytes if size_bytes is not None else existing.get("size_bytes"),
        "sha256": sha256,
        "r2_key": r2_key,
        "file_url": file_url,
        "expires_at": expires_at,
        "notes": notes,
        "visibility": visibility,
        "allowed_npubs": allowed_npubs,
        "signatures": signatures,
    }
    saved = await store.upsert("documents", steward, row)
    return {"success": True, "document": decorate_document(saved), "vault_ready": vault_ready()}


def mint_ticket(
    *,
    method: str,
    office_id: str,
    doc_id: str,
    patron_npub: str,
    r2_key: str,
    ttl: int = TICKET_TTL_SECONDS,
    now: int | None = None,
) -> dict[str, Any]:
    if not vault_ready():
        raise FolioError("File storage is not ready yet. External links still work.")
    method = (method or "").strip().upper()
    if method not in VAULT_METHODS:
        raise FolioError("method must be PUT, GET, or DELETE")
    office_id = require_id(office_id, field="office_id")
    doc_id = require_id(doc_id, field="doc_id")
    patron_npub = require_npub(patron_npub, field="patron_npub")
    r2_key = require_r2_key(r2_key, patron_npub=patron_npub, office_id=office_id, doc_id=doc_id)
    issued = int(now if now is not None else time.time())
    exp = issued + max(30, min(int(ttl), 900))
    event = sign_ticket(
        method=method,
        office_id=office_id,
        doc_id=doc_id,
        patron_npub=patron_npub,
        r2_key=r2_key,
        exp=exp,
        created_at=issued,
    )
    token = encode_ticket(event)
    filename = r2_key.rsplit("/", 1)[-1]
    identity = operator_identity()
    url = (
        f"{vault_public_url()}/api/vault/{quote(patron_npub)}/{quote(office_id)}/{quote(doc_id)}/{quote(filename)}"
        f"?ticket={quote(token)}&method={method}"
    )
    return {
        "success": True,
        "method": method,
        "office_id": office_id,
        "doc_id": doc_id,
        "patron_npub": patron_npub,
        "r2_key": r2_key,
        "exp": exp,
        "ticket": token,
        "event": event,
        "operator_npub": identity["operator_npub"],
        "url": url,
        "vault_ready": True,
    }


async def request_vault_ticket(
    store: FolioStore,
    steward: str,
    *,
    office_id: str,
    doc_id: str,
    method: str,
    r2_key: str = "",
    caller: str = "",
    roles: list[str] | tuple[str, ...] | None = None,
) -> dict[str, Any]:
    office_id = require_id(office_id, field="office_id")
    doc_id = require_id(doc_id, field="doc_id")
    method = (method or "").strip().upper()
    if method not in VAULT_METHODS:
        raise FolioError("method must be PUT, GET, or DELETE")
    if not vault_ready():
        raise FolioError("File storage is not ready yet. External links still work.")
    row = await store.get_row("documents", steward, doc_id)
    if str(row.get("office_id") or "") != office_id:
        raise FolioError("doc_id must belong to this office")
    if caller:
        caller_roles = list(roles or [])
        if method == "GET":
            access.require_document_read(caller, caller_roles, steward, row)
        else:
            access.require_document_manage(caller, caller_roles, steward, row)
    supplied = clip(r2_key, field="r2_key", limit=R2_KEY_LIMIT)
    stored = clip(str(row.get("r2_key") or ""), field="r2_key", limit=R2_KEY_LIMIT)
    expected = r2_object_key(steward, office_id, doc_id, str(row.get("filename") or "document"))
    if supplied:
        key = require_r2_key(supplied, patron_npub=steward, office_id=office_id, doc_id=doc_id)
    elif stored.startswith(f"{steward}/{office_id}/{doc_id}/"):
        key = stored
    else:
        key = expected
    if method in {"GET", "DELETE"} and not stored and not key:
        raise FolioError("this document has no stored file")
    if method == "GET" and not stored:
        raise FolioError("this document has no stored file")
    return mint_ticket(
        method=method, office_id=office_id, doc_id=doc_id, patron_npub=steward, r2_key=key,
    )


async def delete_document(
    store: FolioStore,
    steward: str,
    doc_id: str,
    *,
    caller: str = "",
    roles: list[str] | tuple[str, ...] | None = None,
) -> dict[str, Any]:
    doc_id = require_id(doc_id, field="doc_id")
    row = await store.get_row("documents", steward, doc_id)
    if caller:
        access.require_document_manage(caller, list(roles or []), steward, row)
    office_id = str(row.get("office_id") or "")
    ticket = None
    r2_key = str(row.get("r2_key") or "")
    if r2_key and vault_ready():
        if not r2_key.startswith(f"{steward}/{office_id}/"):
            r2_key = r2_object_key(steward, office_id, doc_id, str(row.get("filename") or "document"))
        ticket = mint_ticket(
            method="DELETE", office_id=office_id, doc_id=doc_id, patron_npub=steward, r2_key=r2_key,
        )
    deleted = await store.delete("documents", steward, doc_id)
    payload: dict[str, Any] = {
        "success": deleted,
        "doc_id": doc_id,
        "office_id": office_id,
        "r2_key": r2_key,
        "vault_ready": vault_ready(),
    }
    if ticket:
        payload["ticket"] = ticket
    return payload
