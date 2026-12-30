"""Document metadata and short-lived R2 vault tickets.

Neon holds the catalog. File bytes live in Cloudflare R2, reached only
through Pages Functions that verify HMAC tickets minted here.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import time
from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import quote

from foliosteward_mcp.config import get_settings
from foliosteward_mcp.domain import _all_kind_rows
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.guardrails import looks_secret
from foliosteward_mcp.refs import parse_ref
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
    "work_order",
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
SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")
FOLDER_SEGMENT = re.compile(r"^[^/\\]{1,80}$")


def vault_secret() -> str:
    settings = get_settings()
    return str(settings.vault_signing_secret or os.environ.get("VAULT_SIGNING_SECRET") or "").strip()


def vault_public_url() -> str:
    settings = get_settings()
    return str(settings.vault_public_url or "https://foliosteward.tollbooth-dpyc.com").rstrip("/")


def vault_ready() -> bool:
    return bool(vault_secret())


def canonical_ticket(method: str, office_id: str, doc_id: str, r2_key: str, exp: int) -> str:
    return "\n".join(("v1", method, office_id, doc_id, r2_key, str(int(exp))))


def sign_ticket(
    secret: str,
    *,
    method: str,
    office_id: str,
    doc_id: str,
    r2_key: str,
    exp: int,
) -> str:
    payload = canonical_ticket(method, office_id, doc_id, r2_key, exp)
    return hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()


def verify_ticket(
    secret: str,
    *,
    method: str,
    office_id: str,
    doc_id: str,
    r2_key: str,
    exp: int,
    signature: str,
    now: int | None = None,
) -> None:
    if not secret:
        raise FolioError("File storage is not ready yet.")
    method = (method or "").strip().upper()
    if method not in VAULT_METHODS:
        raise FolioError("ticket method is not allowed")
    try:
        expiry = int(exp)
    except (TypeError, ValueError) as exc:
        raise FolioError("ticket expiry is malformed") from exc
    current = int(now if now is not None else time.time())
    if expiry < current:
        raise FolioError("ticket has expired")
    expected = sign_ticket(
        secret, method=method, office_id=office_id, doc_id=doc_id, r2_key=r2_key, exp=expiry,
    )
    given = (signature or "").strip().lower()
    if not given or not hmac.compare_digest(expected, given):
        raise FolioError("ticket signature is not valid")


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


def r2_object_key(office_id: str, doc_id: str, filename: str) -> str:
    office_id = require_id(office_id, field="office_id")
    doc_id = require_id(doc_id, field="doc_id")
    return f"{office_id}/{doc_id}/{safe_filename(filename)}"


def folder_for_subject(kind: str, name: str, *, year: int | None = None) -> str:
    label = clip(name or "Record", field="name", limit=80) or "Record"
    label = label.replace("/", "-")
    if kind == "property":
        return normalize_folder_path(f"/Properties/{label}")
    if kind == "asset":
        return normalize_folder_path(f"/Assets/{label}")
    if kind in {"person", "vendor", "staff"}:
        return normalize_folder_path(f"/Vendors/{label}")
    if kind == "work_order":
        return normalize_folder_path(f"/Work orders/{label}")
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
            "subject_ref must point to a property, asset, person, vendor, work order, budget, or expense"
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


def _expiring(row: dict[str, Any], within_days: int, *, today: date) -> bool:
    stamp = str(row.get("expires_at") or "")
    if not stamp:
        return False
    try:
        expires = date.fromisoformat(stamp[:10])
    except ValueError:
        return False
    return expires <= today + timedelta(days=within_days)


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
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
) -> dict[str, Any]:
    steward = require_npub(steward)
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
        kept.append(row)
    kept.sort(key=lambda item: (str(item.get("folder_path") or ""), str(item.get("title") or ""), str(item.get("id") or "")))
    page = _page(kept, limit, offset, cursor)
    page["folders"] = sorted(folders)
    return page


async def save_document(store: FolioStore, steward: str, **fields: Any) -> dict[str, Any]:
    office_id = require_id(str(fields.get("office_id") or ""), field="office_id")
    await store.get_row("offices", steward, office_id)
    doc_id = optional_id(fields.get("doc_id") or fields.get("id"), field="doc_id") or new_id("doc")
    existing: dict[str, Any] = {}
    try:
        existing = await store.get_row("documents", steward, doc_id)
    except NotFound:
        existing = {}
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
        limit=240,
    )
    if r2_key:
        expected = r2_object_key(office_id, doc_id, filename)
        if r2_key != expected and not r2_key.startswith(f"{office_id}/{doc_id}/"):
            raise FolioError("r2_key must stay inside this office and document")
    elif not file_url:
        r2_key = r2_object_key(office_id, doc_id, filename)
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
    }
    saved = await store.upsert("documents", steward, row)
    return {"success": True, "document": saved, "vault_ready": vault_ready()}


def mint_ticket(
    *,
    method: str,
    office_id: str,
    doc_id: str,
    r2_key: str,
    ttl: int = TICKET_TTL_SECONDS,
    now: int | None = None,
) -> dict[str, Any]:
    secret = vault_secret()
    if not secret:
        raise FolioError("File storage is not ready yet. External links still work.")
    method = (method or "").strip().upper()
    if method not in VAULT_METHODS:
        raise FolioError("method must be PUT, GET, or DELETE")
    office_id = require_id(office_id, field="office_id")
    doc_id = require_id(doc_id, field="doc_id")
    r2_key = clip(r2_key, field="r2_key", required=True, limit=240)
    if ".." in r2_key or r2_key.startswith("/") or not r2_key.startswith(f"{office_id}/{doc_id}/"):
        raise FolioError("r2_key must stay inside this office and document")
    issued = int(now if now is not None else time.time())
    exp = issued + max(30, min(int(ttl), 900))
    signature = sign_ticket(
        secret, method=method, office_id=office_id, doc_id=doc_id, r2_key=r2_key, exp=exp,
    )
    filename = r2_key.rsplit("/", 1)[-1]
    url = (
        f"{vault_public_url()}/api/vault/{quote(office_id)}/{quote(doc_id)}/{quote(filename)}"
        f"?ticket={signature}&exp={exp}&method={method}"
    )
    return {
        "success": True,
        "method": method,
        "office_id": office_id,
        "doc_id": doc_id,
        "r2_key": r2_key,
        "exp": exp,
        "ticket": signature,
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
    key = clip(r2_key or str(row.get("r2_key") or ""), field="r2_key", limit=240)
    if not key:
        key = r2_object_key(office_id, doc_id, str(row.get("filename") or "document"))
    if method in {"GET", "DELETE"} and not row.get("r2_key") and not key:
        raise FolioError("this document has no stored file")
    if method == "GET" and not row.get("r2_key"):
        raise FolioError("this document has no stored file")
    return mint_ticket(method=method, office_id=office_id, doc_id=doc_id, r2_key=key)


async def delete_document(store: FolioStore, steward: str, doc_id: str) -> dict[str, Any]:
    doc_id = require_id(doc_id, field="doc_id")
    row = await store.get_row("documents", steward, doc_id)
    office_id = str(row.get("office_id") or "")
    ticket = None
    r2_key = str(row.get("r2_key") or "")
    if r2_key and vault_ready():
        ticket = mint_ticket(method="DELETE", office_id=office_id, doc_id=doc_id, r2_key=r2_key)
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
