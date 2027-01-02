"""Family-office records in the operator's Neon, through the SDK vault.

Production uses ``runtime.vault()`` (NeonVault provisioned by the Authority).
Tests use MemoryStore. Every query is scoped to the calling steward npub.
"""

from __future__ import annotations

import hashlib
import json
import logging
import uuid
from collections import defaultdict
from datetime import UTC, datetime
from typing import Any, Protocol

from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.guardrails import redact_mapping
from foliosteward_mcp.validate import page_bounds, require_npub

logger = logging.getLogger(__name__)

TABLES = {
    "offices": "foliosteward_offices",
    "estates": "foliosteward_estates",
    "properties": "foliosteward_properties",
    "zones": "foliosteward_zones",
    "assets": "foliosteward_assets",
    "rolodex": "foliosteward_rolodex",
    "person_locations": "foliosteward_person_locations",
    "governance": "foliosteward_governance",
    "decisions": "foliosteward_decisions",
    "staff": "foliosteward_staff",
    "tasks": "foliosteward_tasks",
    "commissions": "foliosteward_commissions",
    "vendors": "foliosteward_vendors",
    "vendor_payments": "foliosteward_vendor_payments",
    "office_services": "foliosteward_office_services",
    "obligations": "foliosteward_obligations",
    "valuations": "foliosteward_valuations",
    "stakeholders": "foliosteward_stakeholders",
    "bookings": "foliosteward_bookings",
    "sops": "foliosteward_sops",
    "sop_runs": "foliosteward_sop_runs",
    "budgets": "foliosteward_budgets",
    "expenses": "foliosteward_expenses",
    "documents": "foliosteward_documents",
    "service_records": "foliosteward_service_records",
    "policies": "foliosteward_policies",
    "call_log": "foliosteward_call_log",
    "access_rules": "foliosteward_access_rules",
    "parcel_candidates": "foliosteward_parcel_candidates",
}

# Where Tasks were kept before they were one record. Read once by _TASK_MOVES, never written to again.
RETIRED_TABLES = ("foliosteward_dispatches", "foliosteward_work_orders")

PARCEL_CANDIDATE_TTL_SECONDS = 24 * 60 * 60

# What an office's change stamps cover: every collection kept by office that a save touches.
STAMPED = tuple(
    kind for kind in TABLES if kind not in {"offices", "obligations", "call_log", "parcel_candidates"}
)


def change_stamp(count: Any, latest: Any) -> str:
    """A short word that changes whenever a row is added, changed, or removed. It says nothing of the rows."""
    return hashlib.sha256(f"{int(count or 0)}:{latest or ''}".encode()).hexdigest()[:12]

_DDL = [
    """CREATE TABLE IF NOT EXISTS foliosteward_offices (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, name TEXT NOT NULL,
        short TEXT NOT NULL, principal TEXT NOT NULL, place TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_estates (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        name TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_properties (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        estate_id TEXT, name TEXT NOT NULL, image_ref TEXT,
        fielddata_station_id TEXT, fielddata_station_name TEXT,
        address TEXT, town TEXT, county TEXT, state TEXT, parcel_id TEXT,
        acreage DOUBLE PRECISION, land_use TEXT,
        assessed_land DOUBLE PRECISION, assessed_improvements DOUBLE PRECISION,
        assessed_total DOUBLE PRECISION, assessed_year INTEGER,
        deed_book TEXT, deed_page TEXT, owner_name TEXT,
        geometry JSONB, provenance JSONB, field_sources JSONB, steward_fields JSONB,
        source_id TEXT, record_id TEXT, goodearth_plot_id TEXT, location JSONB,
        homedata_home_id TEXT, homedata_homes JSONB, display_photo_document_id TEXT,
        estimated_value_usd DOUBLE PRECISION, valuation_source TEXT, valuation_as_of TEXT,
        monthly_income_usd DOUBLE PRECISION, monthly_carrying_cost_usd DOUBLE PRECISION,
        boundary_description TEXT, notes TEXT, tags JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_zones (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        property_id TEXT NOT NULL, name TEXT NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_assets (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        property_id TEXT, category TEXT NOT NULL, name TEXT NOT NULL,
        image_ref TEXT, payload JSONB, homedata_home_id TEXT, homedata_homes JSONB, tags JSONB, identifiers JSONB,
        estimated_value_usd DOUBLE PRECISION, valuation_source TEXT, valuation_as_of TEXT,
        monthly_income_usd DOUBLE PRECISION, monthly_carrying_cost_usd DOUBLE PRECISION,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_rolodex (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        category TEXT NOT NULL, name TEXT NOT NULL, role TEXT,
        npub TEXT NOT NULL, nip05 TEXT, notes TEXT, custom_fields JSONB,
        display_photo_document_id TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_person_locations (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        npub TEXT NOT NULL, location JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_governance (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        name TEXT NOT NULL, seat TEXT, npub TEXT, poa TEXT, poa_status TEXT,
        authority TEXT, decision_maker BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_decisions (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        title TEXT NOT NULL, matter TEXT, question TEXT NOT NULL, options JSONB,
        requested_by TEXT NOT NULL, decider_npub TEXT NOT NULL, decider_id TEXT,
        status TEXT NOT NULL, urgency TEXT, due TEXT, delivery TEXT,
        requested_at TIMESTAMPTZ, responded_at TIMESTAMPTZ,
        response_choice TEXT, response_note TEXT, signed_event_id TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_staff (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        name TEXT NOT NULL, role TEXT, npub TEXT NOT NULL, status TEXT NOT NULL,
        team_id TEXT, member_npub TEXT,
        notes TEXT, custom_fields JSONB, created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_tasks (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        title TEXT NOT NULL, subject_ref TEXT, subject TEXT, assignee_ref TEXT, assignee TEXT,
        priority TEXT, status TEXT NOT NULL, due TEXT, completed_on TEXT, sop_id TEXT,
        description TEXT, crew TEXT, estimated_hours DOUBLE PRECISION,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_commissions (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        task_id TEXT NOT NULL, title TEXT NOT NULL, created_on TEXT, due TEXT,
        subject_ref TEXT, subject TEXT, people JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_dispatches (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        title TEXT NOT NULL, estate TEXT, staff_id TEXT NOT NULL, status TEXT NOT NULL,
        due TEXT, sop_id TEXT, created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_work_orders (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        asset TEXT, task TEXT NOT NULL, priority TEXT, assignee TEXT, due TEXT,
        status TEXT NOT NULL, vendor_id TEXT, sop_id TEXT, created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_vendors (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        name TEXT NOT NULL, craft TEXT, npub TEXT, notes TEXT, custom_fields JSONB,
        w9_status TEXT, entity_type TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_vendor_payments (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        vendor_id TEXT NOT NULL, kind TEXT, sats INTEGER NOT NULL,
        payment_hash TEXT NOT NULL, paid_at TEXT NOT NULL, payer TEXT NOT NULL,
        payee TEXT NOT NULL, refs JSONB, source TEXT NOT NULL, note TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id),
        UNIQUE (steward_npub, office_id, payment_hash))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_office_services (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        goodearth_service TEXT, homedata_agent TEXT, homedata_property_id TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_obligations (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT,
        title TEXT NOT NULL, obligation_type TEXT NOT NULL,
        jurisdiction_level TEXT NOT NULL, jurisdiction_code TEXT NOT NULL,
        agency TEXT, applies_to TEXT, cadence TEXT, rule TEXT NOT NULL,
        roll_rule TEXT NOT NULL, source_url TEXT, source_title TEXT,
        verified BOOLEAN, review TEXT, as_of TEXT, notes TEXT, source_year TEXT,
        seed BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_valuations (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        subject_ref TEXT NOT NULL, value_usd DOUBLE PRECISION NOT NULL, kind TEXT NOT NULL,
        source TEXT, as_of TEXT, notes TEXT, condition TEXT,
        usage_reading DOUBLE PRECISION, usage_unit TEXT, low_usd DOUBLE PRECISION, high_usd DOUBLE PRECISION,
        comparables JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_stakeholders (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        subject_ref TEXT NOT NULL, person_id TEXT, name TEXT NOT NULL, npub TEXT,
        role TEXT NOT NULL, ownership_pct DOUBLE PRECISION,
        status TEXT NOT NULL DEFAULT 'active', notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_bookings (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        subject_ref TEXT NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT NOT NULL,
        holder_person_id TEXT, holder_name TEXT NOT NULL, kind TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'confirmed', notes TEXT,
        timezone TEXT, purpose TEXT, created_by TEXT, booked_for_npub TEXT, zone_ids JSONB, guests JSONB, co_holder_ids JSONB,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_sops (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        subject_ref TEXT NOT NULL, zone TEXT, title TEXT NOT NULL, category TEXT NOT NULL,
        cadence TEXT NOT NULL, next_due TEXT, last_completed_at TEXT, steps JSONB, body TEXT,
        assignee TEXT, notes TEXT, archived BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_sop_runs (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        sop_id TEXT NOT NULL, completed_at TEXT NOT NULL, completed_by TEXT,
        notes TEXT, task_id TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_budgets (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        subject_ref TEXT, fiscal_year INTEGER NOT NULL, category TEXT NOT NULL,
        name TEXT, budgeted_usd DOUBLE PRECISION NOT NULL, notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_expenses (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        budget_id TEXT, subject_ref TEXT, category TEXT NOT NULL, fiscal_year INTEGER NOT NULL,
        vendor TEXT, description TEXT, amount_usd DOUBLE PRECISION NOT NULL,
        due_date TEXT, paid_date TEXT, status TEXT NOT NULL, receipt_ref TEXT, notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_documents (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        subject_ref TEXT, folder_path TEXT NOT NULL, filename TEXT NOT NULL,
        title TEXT NOT NULL, category TEXT NOT NULL, mime_type TEXT, size_bytes BIGINT,
        sha256 TEXT, r2_key TEXT, file_url TEXT, expires_at TEXT, notes TEXT,
        visibility TEXT NOT NULL DEFAULT 'office',
        allowed_npubs JSONB NOT NULL DEFAULT '[]'::jsonb,
        signatures JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_service_records (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        subject_ref TEXT NOT NULL, title TEXT NOT NULL, serviced_on TEXT NOT NULL,
        vendor_id TEXT, vendor_name TEXT, reference TEXT, billing TEXT, total_usd DOUBLE PRECISION,
        usage_reading DOUBLE PRECISION, usage_unit TEXT, items JSONB, document_id TEXT, notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_policies (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        policy_number TEXT NOT NULL, coverage TEXT NOT NULL, carrier TEXT NOT NULL, named_insured TEXT,
        effective_on TEXT NOT NULL, expires_on TEXT NOT NULL,
        premium_usd DOUBLE PRECISION, deductible_usd DOUBLE PRECISION, limit_usd DOUBLE PRECISION,
        other_limits JSONB, covers JSONB, exclusions TEXT, vendor_id TEXT, vendor_name TEXT,
        document_id TEXT, notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_access_rules (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, office_id TEXT NOT NULL,
        who TEXT NOT NULL, level TEXT NOT NULL, kind TEXT, at_ref TEXT, note TEXT, set_by TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_call_log (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, tool TEXT NOT NULL,
        office_id TEXT, created_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (id))""",
    """CREATE TABLE IF NOT EXISTS foliosteward_parcel_candidates (
        id TEXT NOT NULL, steward_npub TEXT NOT NULL, source_id TEXT NOT NULL,
        record_id TEXT NOT NULL, candidate_id TEXT NOT NULL, parcel_id TEXT,
        payload JSONB NOT NULL, retrieved_at TIMESTAMPTZ DEFAULT NOW(),
        PRIMARY KEY (steward_npub, id))""",
]

_INDEXES = [
    "CREATE INDEX IF NOT EXISTS fs_estates_office_idx ON foliosteward_estates (steward_npub, office_id)",
    "CREATE INDEX IF NOT EXISTS fs_properties_office_idx ON foliosteward_properties (steward_npub, office_id)",
    "CREATE INDEX IF NOT EXISTS fs_assets_office_idx ON foliosteward_assets (steward_npub, office_id)",
    "CREATE INDEX IF NOT EXISTS fs_rolodex_office_idx ON foliosteward_rolodex (steward_npub, office_id, category)",
    "CREATE INDEX IF NOT EXISTS fs_decisions_office_idx ON foliosteward_decisions (steward_npub, office_id, status)",
    "CREATE INDEX IF NOT EXISTS fs_staff_office_idx ON foliosteward_staff (steward_npub, office_id)",
    "CREATE INDEX IF NOT EXISTS fs_tasks_office_idx ON foliosteward_tasks (steward_npub, office_id, status)",
    "CREATE INDEX IF NOT EXISTS fs_tasks_subject_idx ON foliosteward_tasks (steward_npub, office_id, subject_ref)",
    "CREATE INDEX IF NOT EXISTS fs_commissions_office_idx ON foliosteward_commissions (steward_npub, office_id)",
    "CREATE INDEX IF NOT EXISTS fs_call_log_npub_idx ON foliosteward_call_log (steward_npub, created_at)",
    "CREATE INDEX IF NOT EXISTS fs_vendor_payments_office_idx ON foliosteward_vendor_payments (steward_npub, office_id, vendor_id)",
    "CREATE UNIQUE INDEX IF NOT EXISTS fs_vendor_payments_hash_idx ON foliosteward_vendor_payments (steward_npub, office_id, payment_hash)",
    "CREATE INDEX IF NOT EXISTS fs_valuations_subject_idx ON foliosteward_valuations (steward_npub, office_id, subject_ref)",
    "CREATE INDEX IF NOT EXISTS fs_stakeholders_subject_idx ON foliosteward_stakeholders (steward_npub, office_id, subject_ref)",
    "CREATE INDEX IF NOT EXISTS fs_bookings_subject_idx ON foliosteward_bookings (steward_npub, office_id, subject_ref)",
    "CREATE INDEX IF NOT EXISTS fs_sops_office_idx ON foliosteward_sops (steward_npub, office_id, subject_ref)",
    "CREATE INDEX IF NOT EXISTS fs_sops_due_idx ON foliosteward_sops (steward_npub, office_id, next_due)",
    "CREATE INDEX IF NOT EXISTS fs_sop_runs_sop_idx ON foliosteward_sop_runs (steward_npub, office_id, sop_id)",
    "CREATE INDEX IF NOT EXISTS fs_budgets_office_idx ON foliosteward_budgets (steward_npub, office_id, fiscal_year)",
    "CREATE INDEX IF NOT EXISTS fs_budgets_subject_idx ON foliosteward_budgets (steward_npub, office_id, subject_ref)",
    "CREATE INDEX IF NOT EXISTS fs_expenses_office_idx ON foliosteward_expenses (steward_npub, office_id, fiscal_year)",
    "CREATE INDEX IF NOT EXISTS fs_expenses_budget_idx ON foliosteward_expenses (steward_npub, office_id, budget_id)",
    "CREATE INDEX IF NOT EXISTS fs_expenses_subject_idx ON foliosteward_expenses (steward_npub, office_id, subject_ref)",
    "CREATE INDEX IF NOT EXISTS fs_documents_office_idx ON foliosteward_documents (steward_npub, office_id)",
    "CREATE INDEX IF NOT EXISTS fs_documents_subject_idx ON foliosteward_documents (steward_npub, office_id, subject_ref)",
    "CREATE INDEX IF NOT EXISTS fs_documents_folder_idx ON foliosteward_documents (steward_npub, office_id, folder_path)",
    "CREATE INDEX IF NOT EXISTS fs_documents_category_idx ON foliosteward_documents (steward_npub, office_id, category)",
    "CREATE INDEX IF NOT EXISTS fs_documents_expires_idx ON foliosteward_documents (steward_npub, office_id, expires_at)",
    "CREATE INDEX IF NOT EXISTS fs_service_records_subject_idx ON foliosteward_service_records (steward_npub, office_id, subject_ref)",
    "CREATE INDEX IF NOT EXISTS fs_policies_expires_idx ON foliosteward_policies (steward_npub, office_id, expires_on)",
    "CREATE INDEX IF NOT EXISTS fs_parcel_candidates_record_idx ON foliosteward_parcel_candidates (steward_npub, record_id)",
    "CREATE INDEX IF NOT EXISTS fs_parcel_candidates_candidate_idx ON foliosteward_parcel_candidates (steward_npub, candidate_id)",
]


def parcel_candidate_id(source_id: str, record_id: str) -> str:
    return f"{source_id}:{record_id}"


def parcel_candidate_fresh(retrieved_at: Any, *, now: datetime | None = None) -> bool:
    if retrieved_at in (None, ""):
        return False
    if isinstance(retrieved_at, datetime):
        stamp = retrieved_at if retrieved_at.tzinfo else retrieved_at.replace(tzinfo=UTC)
    else:
        text = str(retrieved_at).replace("Z", "+00:00")
        try:
            stamp = datetime.fromisoformat(text)
        except ValueError:
            return False
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=UTC)
    current = now or datetime.now(UTC)
    return (current - stamp).total_seconds() <= PARCEL_CANDIDATE_TTL_SECONDS


_PROPERTY_COLUMNS = [
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS address TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS town TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS county TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS state TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS parcel_id TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS acreage DOUBLE PRECISION",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS land_use TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS assessed_land DOUBLE PRECISION",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS assessed_improvements DOUBLE PRECISION",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS assessed_total DOUBLE PRECISION",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS assessed_year INTEGER",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS deed_book TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS deed_page TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS owner_name TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS geometry JSONB",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS provenance JSONB",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS field_sources JSONB",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS steward_fields JSONB",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS source_id TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS record_id TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS goodearth_plot_id TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS location JSONB",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS homedata_home_id TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS homedata_homes JSONB",
    "ALTER TABLE foliosteward_vendors ADD COLUMN IF NOT EXISTS w9_status TEXT",
    "ALTER TABLE foliosteward_vendors ADD COLUMN IF NOT EXISTS entity_type TEXT",
    "ALTER TABLE foliosteward_staff ADD COLUMN IF NOT EXISTS team_id TEXT",
    "ALTER TABLE foliosteward_staff ADD COLUMN IF NOT EXISTS member_npub TEXT",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS homedata_home_id TEXT",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS homedata_homes JSONB",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS estimated_value_usd DOUBLE PRECISION",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS valuation_source TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS valuation_as_of TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS monthly_income_usd DOUBLE PRECISION",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS monthly_carrying_cost_usd DOUBLE PRECISION",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS estimated_value_usd DOUBLE PRECISION",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS valuation_source TEXT",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS valuation_as_of TEXT",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS monthly_income_usd DOUBLE PRECISION",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS monthly_carrying_cost_usd DOUBLE PRECISION",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS boundary_description TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS notes TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS display_photo_document_id TEXT",
    "ALTER TABLE foliosteward_rolodex ADD COLUMN IF NOT EXISTS display_photo_document_id TEXT",
    "ALTER TABLE foliosteward_properties ADD COLUMN IF NOT EXISTS tags JSONB",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS tags JSONB",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS identifiers JSONB",
    "ALTER TABLE foliosteward_assets DROP COLUMN IF EXISTS parent_asset_id",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS purchased_on TEXT",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS purchase_price_usd DOUBLE PRECISION",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS seller_vendor_id TEXT",
    "ALTER TABLE foliosteward_assets ADD COLUMN IF NOT EXISTS seller_name TEXT",
    "ALTER TABLE foliosteward_valuations ADD COLUMN IF NOT EXISTS condition TEXT",
    "ALTER TABLE foliosteward_valuations ADD COLUMN IF NOT EXISTS usage_reading DOUBLE PRECISION",
    "ALTER TABLE foliosteward_valuations ADD COLUMN IF NOT EXISTS usage_unit TEXT",
    "ALTER TABLE foliosteward_valuations ADD COLUMN IF NOT EXISTS low_usd DOUBLE PRECISION",
    "ALTER TABLE foliosteward_valuations ADD COLUMN IF NOT EXISTS high_usd DOUBLE PRECISION",
    "ALTER TABLE foliosteward_valuations ADD COLUMN IF NOT EXISTS comparables JSONB",
    "ALTER TABLE foliosteward_documents ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'office'",
    "ALTER TABLE foliosteward_documents ADD COLUMN IF NOT EXISTS allowed_npubs JSONB NOT NULL DEFAULT '[]'::jsonb",
    "ALTER TABLE foliosteward_documents ADD COLUMN IF NOT EXISTS signatures JSONB NOT NULL DEFAULT '[]'::jsonb",
    "ALTER TABLE foliosteward_bookings ADD COLUMN IF NOT EXISTS timezone TEXT",
    "ALTER TABLE foliosteward_bookings ADD COLUMN IF NOT EXISTS purpose TEXT",
    "ALTER TABLE foliosteward_bookings ADD COLUMN IF NOT EXISTS created_by TEXT",
    "ALTER TABLE foliosteward_bookings ADD COLUMN IF NOT EXISTS booked_for_npub TEXT",
    "ALTER TABLE foliosteward_bookings ADD COLUMN IF NOT EXISTS zone_ids JSONB",
    "ALTER TABLE foliosteward_bookings ADD COLUMN IF NOT EXISTS guests JSONB",
    "ALTER TABLE foliosteward_bookings ADD COLUMN IF NOT EXISTS co_holder_ids JSONB",
    "ALTER TABLE foliosteward_sops ADD COLUMN IF NOT EXISTS body TEXT",
    "ALTER TABLE foliosteward_sop_runs ADD COLUMN IF NOT EXISTS next_due TEXT",
    "ALTER TABLE foliosteward_sop_runs ADD COLUMN IF NOT EXISTS prior_next_due TEXT",
    "ALTER TABLE foliosteward_sop_runs ADD COLUMN IF NOT EXISTS prior_completed_at TEXT",
    "ALTER TABLE foliosteward_dispatches ADD COLUMN IF NOT EXISTS sop_id TEXT",
    "ALTER TABLE foliosteward_work_orders ADD COLUMN IF NOT EXISTS sop_id TEXT",
    "ALTER TABLE foliosteward_dispatches ADD COLUMN IF NOT EXISTS moved_at TIMESTAMPTZ",
    "ALTER TABLE foliosteward_work_orders ADD COLUMN IF NOT EXISTS moved_at TIMESTAMPTZ",
    "ALTER TABLE foliosteward_sop_runs ADD COLUMN IF NOT EXISTS work_order_id TEXT",
    "ALTER TABLE foliosteward_sop_runs ADD COLUMN IF NOT EXISTS task_id TEXT",
    "ALTER TABLE foliosteward_tasks ADD COLUMN IF NOT EXISTS description TEXT",
    "ALTER TABLE foliosteward_tasks ADD COLUMN IF NOT EXISTS crew TEXT",
    "ALTER TABLE foliosteward_tasks ADD COLUMN IF NOT EXISTS estimated_hours DOUBLE PRECISION",
]

# The records an old free-text field may have named.
_SUBJECTS = """
    SELECT steward_npub, office_id, id, name, 'folio://office/' || office_id || '/property/' || id AS ref FROM foliosteward_properties
    UNION ALL SELECT steward_npub, office_id, id, name, 'folio://office/' || office_id || '/asset/' || id FROM foliosteward_assets
    UNION ALL SELECT steward_npub, office_id, id, name, 'folio://office/' || office_id || '/zone/' || id FROM foliosteward_zones
    UNION ALL SELECT steward_npub, office_id, id, name, 'folio://office/' || office_id || '/estate/' || id FROM foliosteward_estates"""
_ASSIGNEES = """
    SELECT steward_npub, office_id, id, name, 'folio://office/' || office_id || '/staff/' || id AS ref, 1 AS rank,
        COALESCE(NULLIF(npub, ''), 'staff/' || id) AS who FROM foliosteward_staff
    UNION ALL SELECT steward_npub, office_id, id, name, 'folio://office/' || office_id || '/person/' || id, 2,
        COALESCE(NULLIF(npub, ''), 'person/' || id) FROM foliosteward_rolodex
    UNION ALL SELECT steward_npub, office_id, id, name, 'folio://office/' || office_id || '/vendor/' || id, 3,
        COALESCE(NULLIF(npub, ''), 'vendor/' || id) FROM foliosteward_vendors"""


def _task_move(table: str, *, title: str, subject: str, assignee: str, assignee_id: str, priority: str) -> str:
    """One statement that copies a retired table's rows into Tasks and marks them moved.

    Text becomes a link only when it names exactly one record. Otherwise the text is kept and
    the link is left empty. ``moved_at`` keeps a Task deleted later from coming back.
    """
    return f"""WITH old AS (
        UPDATE {table} SET moved_at = NOW() WHERE moved_at IS NULL RETURNING *
    ), subjects AS ({_SUBJECTS}
    ), assignees AS ({_ASSIGNEES}
    ), linked AS (
        SELECT old.*,
            CASE WHEN s.n = 1 THEN s.ref ELSE '' END AS s_ref,
            CASE WHEN s.n = 1 THEN s.name ELSE COALESCE({subject}, '') END AS s_text,
            COALESCE(CASE WHEN a.n = 1 THEN a.ref END, '') AS a_ref,
            COALESCE(NULLIF({assignee}, ''), a.name, {assignee_id}, '') AS a_text
        FROM old
        LEFT JOIN LATERAL (
            SELECT COUNT(*) AS n, MIN(ref) AS ref, MIN(name) AS name FROM subjects
            WHERE subjects.steward_npub = old.steward_npub AND subjects.office_id = old.office_id
                AND (subjects.id = {subject} OR subjects.ref = {subject} OR LOWER(TRIM(subjects.name)) = LOWER(TRIM({subject})))
        ) s ON TRUE
        LEFT JOIN LATERAL (
            SELECT COUNT(DISTINCT who) AS n, (ARRAY_AGG(ref ORDER BY rank))[1] AS ref,
                (ARRAY_AGG(name ORDER BY rank))[1] AS name FROM assignees
            WHERE assignees.steward_npub = old.steward_npub AND assignees.office_id = old.office_id
                AND CASE WHEN COALESCE({assignee_id}, '') <> '' THEN assignees.id = {assignee_id}
                    ELSE LOWER(TRIM(assignees.name)) = LOWER(TRIM({assignee})) END
        ) a ON TRUE
    )
    INSERT INTO foliosteward_tasks (
        id, steward_npub, office_id, title, subject_ref, subject, assignee_ref, assignee,
        priority, status, due, completed_on, sop_id, created_at, updated_at)
    SELECT id, steward_npub, office_id, {title}, s_ref, s_text, a_ref, a_text, {priority},
        CASE WHEN status IN ('in_progress', 'waiting', 'done') THEN status
            WHEN status IN ('booked', 'dispatched') OR a_text <> '' THEN 'assigned' ELSE 'open' END,
        due, '', sop_id, created_at, updated_at
    FROM linked ON CONFLICT (steward_npub, id) DO NOTHING"""


_TASK_MOVES = [
    _task_move(
        "foliosteward_work_orders", title="task", subject="old.asset", assignee="old.assignee",
        assignee_id="old.vendor_id", priority="COALESCE(NULLIF(priority, ''), 'medium')",
    ),
    _task_move(
        "foliosteward_dispatches", title="title", subject="old.estate", assignee="NULL",
        assignee_id="old.staff_id", priority="'medium'",
    ),
    "UPDATE foliosteward_sop_runs SET task_id = work_order_id WHERE task_id IS NULL AND work_order_id <> ''",
    """UPDATE foliosteward_documents SET subject_ref = REGEXP_REPLACE(subject_ref, '/(work_order|dispatch)/', '/task/')
        WHERE subject_ref ~ '/(work_order|dispatch)/'""",
]


# The columns a list may be filtered by. Both stores check it, so a test meets the same refusal as Neon.
FILTERS = {
    "category", "status", "property_id", "estate_id", "staff_id", "priority",
    "jurisdiction_code", "obligation_type", "review", "vendor_id",
    "subject_ref", "assignee_ref", "crew", "kind", "role", "archived", "cadence", "sop_id",
    "fiscal_year", "budget_id", "folder_path", "reference", "policy_number",
}


def now_iso() -> str:
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:16]}"


def _json(value: Any) -> Any:
    if isinstance(value, str):
        try:
            return json.loads(value)
        except json.JSONDecodeError:
            return value
    return value


def public_row(row: dict[str, Any]) -> dict[str, Any]:
    out = dict(row)
    for key in (
        "payload", "custom_fields", "options", "state", "geometry", "provenance",
        "field_sources", "steward_fields", "location", "refs", "steps",
        "allowed_npubs", "signatures", "tags", "homedata_homes", "identifiers", "items",
        "covers", "other_limits", "people", "comparables",
    ):
        if key in out:
            out[key] = _json(out[key])
    if "homedata_home_id" in out or "homedata_homes" in out:
        from foliosteward_mcp.homedata import apply_homes, homes_of
        apply_homes(out, homes_of(out))
    return redact_mapping(out)


class FolioStore(Protocol):
    async def ensure_schema(self) -> None: ...
    async def list_rows(
        self, kind: str, steward: str, *, office_id: str = "", limit: int = 20, offset: int = 0,
        filters: dict[str, Any] | None = None,
    ) -> dict[str, Any]: ...
    async def get_row(self, kind: str, steward: str, row_id: str) -> dict[str, Any]: ...
    async def find_row(self, kind: str, row_id: str) -> dict[str, Any]: ...
    async def upsert(self, kind: str, steward: str, row: dict[str, Any]) -> dict[str, Any]: ...
    async def delete(self, kind: str, steward: str, row_id: str) -> bool: ...
    async def change_stamps(self, steward: str, office_id: str) -> dict[str, str]: ...
    async def log_call(self, steward: str, tool: str, office_id: str = "") -> None: ...
    async def remember_parcel_candidates(self, steward: str, rows: list[dict[str, Any]]) -> None: ...
    async def find_parcel_candidate(
        self, steward: str, *, source_id: str = "", record_id: str = "", candidate_id: str = "",
    ) -> dict[str, Any] | None: ...


class MemoryStore:
    """In-process store for tests. Same scoping and pagination as Neon."""

    def __init__(self) -> None:
        self.tables: dict[str, list[dict[str, Any]]] = defaultdict(list)

    async def ensure_schema(self) -> None:
        return None

    def _match(self, row: dict[str, Any], steward: str, office_id: str, filters: dict[str, Any] | None) -> bool:
        if row.get("steward_npub") != steward:
            return False
        if office_id and office_id != "all" and "office_id" in row and row.get("office_id") != office_id:
            return False
        if filters:
            for key, value in filters.items():
                if value in (None, "", "all"):
                    continue
                if key not in FILTERS:
                    raise FolioError(f"cannot filter by {key}")
                if str(row.get(key) or "") != str(value):
                    return False
        return True

    async def list_rows(
        self, kind: str, steward: str, *, office_id: str = "", limit: int = 20, offset: int = 0,
        filters: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        size, skip = page_bounds(limit, offset)
        steward = require_npub(steward)
        rows = [public_row(row) for row in self.tables[kind] if self._match(row, steward, office_id, filters)]
        if kind == "offices" and office_id and office_id != "all":
            rows = [row for row in rows if row.get("id") == office_id]
        page = rows[skip : skip + size]
        return {"success": True, "total": len(rows), "limit": size, "offset": skip, "rows": page}

    async def get_row(self, kind: str, steward: str, row_id: str) -> dict[str, Any]:
        steward = require_npub(steward)
        for row in self.tables[kind]:
            if row.get("steward_npub") == steward and row.get("id") == row_id:
                return public_row(row)
        raise NotFound(f"No {kind} row answers to {row_id}")

    async def find_row(self, kind: str, row_id: str) -> dict[str, Any]:
        for row in self.tables[kind]:
            if row.get("id") == row_id:
                return public_row(row)
        raise NotFound(f"No {kind} row answers to {row_id}")

    async def upsert(self, kind: str, steward: str, row: dict[str, Any]) -> dict[str, Any]:
        steward = require_npub(steward)
        stored = dict(row)
        stored["steward_npub"] = steward
        stored.setdefault("id", new_id(kind[:3]))
        stored["updated_at"] = now_iso()
        stored.setdefault("created_at", stored["updated_at"])
        rows = self.tables[kind]
        for index, existing in enumerate(rows):
            if existing.get("steward_npub") == steward and existing.get("id") == stored["id"]:
                stored["created_at"] = existing.get("created_at", stored["created_at"])
                rows[index] = stored
                return public_row(stored)
        rows.append(stored)
        return public_row(stored)

    async def delete(self, kind: str, steward: str, row_id: str) -> bool:
        steward = require_npub(steward)
        before = len(self.tables[kind])
        self.tables[kind] = [
            row for row in self.tables[kind]
            if not (row.get("steward_npub") == steward and row.get("id") == row_id)
        ]
        return len(self.tables[kind]) < before

    async def change_stamps(self, steward: str, office_id: str) -> dict[str, str]:
        steward = require_npub(steward)

        def stamp(kind: str, key: str) -> str:
            rows = [row for row in self.tables[kind] if row.get("steward_npub") == steward and row.get(key) == office_id]
            return change_stamp(len(rows), max((str(row.get("updated_at") or "") for row in rows), default=""))

        return {"offices": stamp("offices", "id"), **{kind: stamp(kind, "office_id") for kind in STAMPED}}

    async def log_call(self, steward: str, tool: str, office_id: str = "") -> None:
        self.tables["call_log"].append({
            "id": new_id("log"),
            "steward_npub": require_npub(steward),
            "tool": tool,
            "office_id": office_id,
            "created_at": now_iso(),
        })

    async def remember_parcel_candidates(self, steward: str, rows: list[dict[str, Any]]) -> None:
        steward = require_npub(steward)
        kept = [
            row for row in self.tables["parcel_candidates"]
            if row.get("steward_npub") != steward or parcel_candidate_fresh(row.get("retrieved_at"))
        ]
        by_id = {
            (row.get("steward_npub"), row.get("id")): index
            for index, row in enumerate(kept)
        }
        stamp = now_iso()
        for raw in rows:
            source_id = str(raw.get("source_id") or "").strip()
            record_id = str(raw.get("record_id") or "").strip()
            if not source_id or not record_id:
                continue
            stored = {
                "id": parcel_candidate_id(source_id, record_id),
                "steward_npub": steward,
                "source_id": source_id,
                "record_id": record_id,
                "candidate_id": str(raw.get("candidate_id") or parcel_candidate_id(source_id, record_id)),
                "parcel_id": str(raw.get("parcel_id") or ""),
                "payload": dict(raw),
                "retrieved_at": stamp,
            }
            key = (steward, stored["id"])
            if key in by_id:
                kept[by_id[key]] = stored
            else:
                by_id[key] = len(kept)
                kept.append(stored)
        self.tables["parcel_candidates"] = kept

    async def find_parcel_candidate(
        self, steward: str, *, source_id: str = "", record_id: str = "", candidate_id: str = "",
    ) -> dict[str, Any] | None:
        steward = require_npub(steward)
        source_id = (source_id or "").strip()
        record_id = (record_id or "").strip()
        candidate_id = (candidate_id or "").strip()
        wildcard_source = source_id in {"", "goodearth"}
        for row in self.tables["parcel_candidates"]:
            if row.get("steward_npub") != steward or not parcel_candidate_fresh(row.get("retrieved_at")):
                continue
            if candidate_id and str(row.get("candidate_id") or "") == candidate_id:
                return dict(row.get("payload") or {})
            if record_id and str(row.get("record_id") or "") == record_id and (
                wildcard_source or str(row.get("source_id") or "") == source_id
            ):
                return dict(row.get("payload") or {})
        return None



class NeonStore:
    """Neon Postgres through the SDK vault's SQL-over-HTTP client."""

    def __init__(self, vault: Any) -> None:
        self._vault = vault
        self._schema_done = False

    def _t(self, table: str) -> str:
        qualify = getattr(self._vault, "_t", None)
        return qualify(table) if callable(qualify) else table

    async def _execute(self, sql: str, params: list[Any] | None = None) -> list[dict[str, Any]]:
        result = await self._vault._execute(sql, params or [])
        return list(result.get("rows") or [])

    async def ensure_schema(self) -> None:
        if self._schema_done:
            return
        ok = True
        for stmt in (*_DDL, *_INDEXES, *_PROPERTY_COLUMNS, *_TASK_MOVES):
            qualified = stmt
            for table in (*TABLES.values(), *RETIRED_TABLES):
                qualified = qualified.replace(table, self._t(table))
            try:
                await self._execute(qualified)
            except Exception as exc:  # noqa: BLE001
                ok = False
                logger.error("folio schema statement failed: %s — %s", stmt[:70], exc)
        self._schema_done = ok
        if not ok:
            raise FolioError("FolioSteward storage is not ready. Try again shortly.")

    def _table(self, kind: str) -> str:
        if kind not in TABLES:
            raise FolioError(f"unknown collection {kind}")
        return self._t(TABLES[kind])

    async def list_rows(
        self, kind: str, steward: str, *, office_id: str = "", limit: int = 20, offset: int = 0,
        filters: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        size, skip = page_bounds(limit, offset)
        steward = require_npub(steward)
        table = self._table(kind)
        where = ["steward_npub = $1"]
        args: list[Any] = [steward]
        if kind == "offices" and office_id and office_id != "all":
            args.append(office_id)
            where.append(f"id = ${len(args)}")
        elif office_id and office_id != "all" and kind != "call_log":
            args.append(office_id)
            where.append(f"office_id = ${len(args)}")
        if filters:
            for key, value in filters.items():
                if value in (None, "", "all"):
                    continue
                if key not in FILTERS:
                    raise FolioError(f"cannot filter by {key}")
                args.append(value)
                where.append(f"{key} = ${len(args)}")
        clause = " AND ".join(where)
        total_rows = await self._execute(f"SELECT COUNT(*) AS n FROM {table} WHERE {clause}", args)
        total = int((total_rows[0] if total_rows else {}).get("n") or 0)
        args.extend([size, skip])
        rows = await self._execute(
            f"SELECT * FROM {table} WHERE {clause} ORDER BY updated_at DESC NULLS LAST, id ASC "
            f"LIMIT ${len(args) - 1} OFFSET ${len(args)}",
            args,
        )
        return {
            "success": True,
            "total": total,
            "limit": size,
            "offset": skip,
            "rows": [public_row(row) for row in rows],
        }

    async def get_row(self, kind: str, steward: str, row_id: str) -> dict[str, Any]:
        steward = require_npub(steward)
        rows = await self._execute(
            f"SELECT * FROM {self._table(kind)} WHERE steward_npub = $1 AND id = $2",
            [steward, row_id],
        )
        if not rows:
            raise NotFound(f"No {kind} row answers to {row_id}")
        return public_row(rows[0])

    async def find_row(self, kind: str, row_id: str) -> dict[str, Any]:
        rows = await self._execute(
            f"SELECT * FROM {self._table(kind)} WHERE id = $1 LIMIT 1",
            [row_id],
        )
        if not rows:
            raise NotFound(f"No {kind} row answers to {row_id}")
        return public_row(rows[0])

    async def upsert(self, kind: str, steward: str, row: dict[str, Any]) -> dict[str, Any]:
        steward = require_npub(steward)
        stored = dict(row)
        stored["steward_npub"] = steward
        stored.setdefault("id", new_id(kind[:3]))
        columns = [key for key in stored if key not in {"created_at", "updated_at"}]
        values = []
        for key in columns:
            value = stored[key]
            if isinstance(value, (dict, list)):
                value = json.dumps(value)
            values.append(value)
        placeholders = ", ".join(f"${i + 1}" for i in range(len(columns)))
        assignments = ", ".join(
            f"{key} = EXCLUDED.{key}" for key in columns if key not in {"id", "steward_npub"}
        )
        table = self._table(kind)
        await self._execute(
            f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({placeholders}) "
            f"ON CONFLICT (steward_npub, id) DO UPDATE SET {assignments}, updated_at = NOW() "
            f"WHERE {table}.steward_npub = EXCLUDED.steward_npub",
            values,
        )
        return await self.get_row(kind, steward, stored["id"])

    async def delete(self, kind: str, steward: str, row_id: str) -> bool:
        steward = require_npub(steward)
        result = await self._vault._execute(
            f"DELETE FROM {self._table(kind)} WHERE steward_npub = $1 AND id = $2",
            [steward, row_id],
        )
        return bool(result.get("rowCount") or result.get("rowcount") or 0)

    async def change_stamps(self, steward: str, office_id: str) -> dict[str, str]:
        steward = require_npub(steward)
        parts = [f"SELECT 'offices' AS kind, COUNT(*) AS n, MAX(updated_at) AS latest FROM {self._table('offices')} WHERE steward_npub = $1 AND id = $2"]
        parts += [
            f"SELECT '{kind}' AS kind, COUNT(*) AS n, MAX(updated_at) AS latest FROM {self._table(kind)} "
            "WHERE steward_npub = $1 AND office_id = $2"
            for kind in STAMPED
        ]
        rows = await self._execute(" UNION ALL ".join(parts), [steward, office_id])
        return {str(row["kind"]): change_stamp(row.get("n"), row.get("latest")) for row in rows}

    async def log_call(self, steward: str, tool: str, office_id: str = "") -> None:
        await self._execute(
            f"INSERT INTO {self._table('call_log')} (id, steward_npub, tool, office_id) "
            "VALUES ($1, $2, $3, $4)",
            [new_id("log"), require_npub(steward), tool, office_id],
        )

    async def remember_parcel_candidates(self, steward: str, rows: list[dict[str, Any]]) -> None:
        steward = require_npub(steward)
        table = self._table("parcel_candidates")
        await self._execute(
            f"DELETE FROM {table} WHERE steward_npub = $1 AND retrieved_at < NOW() - ($2 * INTERVAL '1 second')",
            [steward, PARCEL_CANDIDATE_TTL_SECONDS],
        )
        for raw in rows:
            source_id = str(raw.get("source_id") or "").strip()
            record_id = str(raw.get("record_id") or "").strip()
            if not source_id or not record_id:
                continue
            await self._execute(
                f"INSERT INTO {table} (id, steward_npub, source_id, record_id, candidate_id, parcel_id, payload, retrieved_at) "
                "VALUES ($1, $2, $3, $4, $5, $6, $7, NOW()) "
                "ON CONFLICT (steward_npub, id) DO UPDATE SET "
                "source_id = EXCLUDED.source_id, record_id = EXCLUDED.record_id, "
                "candidate_id = EXCLUDED.candidate_id, parcel_id = EXCLUDED.parcel_id, "
                "payload = EXCLUDED.payload, retrieved_at = NOW()",
                [
                    parcel_candidate_id(source_id, record_id),
                    steward,
                    source_id,
                    record_id,
                    str(raw.get("candidate_id") or parcel_candidate_id(source_id, record_id)),
                    str(raw.get("parcel_id") or ""),
                    json.dumps(raw),
                ],
            )

    async def find_parcel_candidate(
        self, steward: str, *, source_id: str = "", record_id: str = "", candidate_id: str = "",
    ) -> dict[str, Any] | None:
        steward = require_npub(steward)
        source_id = (source_id or "").strip()
        record_id = (record_id or "").strip()
        candidate_id = (candidate_id or "").strip()
        table = self._table("parcel_candidates")
        rows = await self._execute(
            f"SELECT payload FROM {table} WHERE steward_npub = $1 "
            f"AND retrieved_at >= NOW() - ($2 * INTERVAL '1 second') "
            "AND ("
            "($3 <> '' AND candidate_id = $3) OR "
            "($4 <> '' AND record_id = $4 AND ($5 = '' OR $5 = 'goodearth' OR source_id = $5))"
            ") ORDER BY retrieved_at DESC LIMIT 1",
            [steward, PARCEL_CANDIDATE_TTL_SECONDS, candidate_id, record_id, source_id],
        )
        if not rows:
            return None
        payload = _json(rows[0].get("payload"))
        return dict(payload) if isinstance(payload, dict) else None



_store: FolioStore | None = None


def configure_store(store: FolioStore) -> None:
    global _store
    _store = store


def reset_store() -> None:
    global _store
    _store = None


async def get_store(runtime: Any | None = None) -> FolioStore:
    """Return the process store. Production tables live on the Authority vault."""
    global _store
    if _store is not None:
        await _store.ensure_schema()
        return _store
    if runtime is None:
        _store = MemoryStore()
    else:
        vault = await runtime.vault()
        _store = NeonStore(vault)
    await _store.ensure_schema()
    return _store
