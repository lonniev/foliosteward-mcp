"""FolioSteward — sovereign estate operations MCP server.

Standard DPYC tools (check_balance, purchase_credits, Secure Courier,
Oracle, pricing, constraints) come from ``register_standard_tools``.
Only domain tools are defined here.

Run locally:
    python -m foliosteward_mcp.server
"""

from __future__ import annotations

import logging
from typing import Any

from fastmcp import FastMCP
from fastmcp.server.middleware import CallNext, Middleware, MiddlewareContext
from fastmcp.skills.provider import SkillCatalogProvider
from mcp.types import Icon
from starlette.requests import Request
from starlette.responses import JSONResponse
from tollbooth.credential_templates import CredentialTemplate, FieldSpec
from tollbooth.credential_validators import validate_btcpay_creds
from tollbooth.params import PatronNpub
from tollbooth.runtime import OperatorRuntime, register_standard_tools
from tollbooth.tool_identity import (
    DELETES,
    READS,
    READS_REMOTE,
    STANDARD_IDENTITIES,
    WRITES,
    WRITES_REMOTE,
    ToolIdentity,
)

from foliosteward_mcp import (
    __version__,
    access,
    bookings,
    budgets,
    catalog,
    commissions,
    descriptors,
    domain,
    payments,
    people,
    policies,
    reporting,
    rulebook,
    servicing,
    sops,
    teams,
    vault,
)
from foliosteward_mcp.courier import get_courier
from foliosteward_mcp.errors import FolioError, NotFound
from foliosteward_mcp.fielddata import FIELDDATA
from foliosteward_mcp.geocode import locate_address as geocode_address
from foliosteward_mcp.goodearth import MCP_URL as GOODEARTH_MCP_URL
from foliosteward_mcp.goodearth import goodearth_peer
from foliosteward_mcp.homedata import HOMEDATA
from foliosteward_mcp.obligations import catalog as obligations
from foliosteward_mcp.peer import Peer, PeerMcp
from foliosteward_mcp.purser import PURSER
from foliosteward_mcp.reach import rows_of
from foliosteward_mcp.refs import format_ref
from foliosteward_mcp.rules import Level
from foliosteward_mcp.services import goodearth_endpoint
from foliosteward_mcp.store import get_store
from foliosteward_mcp.taskbooth import TASKBOOTH
from foliosteward_mcp.taskbooth import check_hosted_member as taskbooth_check
from foliosteward_mcp.taskbooth import team_cache as taskbooth_cache
from foliosteward_mcp.validate import MAX_PAGE, optional_npub, page_cursor, require_id

logger = logging.getLogger(__name__)

mcp = FastMCP(
    "foliosteward-mcp",
    version=__version__,
    website_url="https://foliosteward.tollbooth-dpyc.com",
    icons=[Icon(src="https://foliosteward.tollbooth-dpyc.com/favicon.svg", mimeType="image/svg+xml")],
    instructions=(
        "FolioSteward — sovereign estate operations for a principal and the steward "
        "who keeps the folio. Monetized via Tollbooth DPYC Bitcoin Lightning micropayments.\n\n"
        "## Skills, guides, and how to start\n"
        "This server holds its own how-to guides, as Agent Skills (SKILL.md). Before you explain "
        "how to do something here, open the guide: call foliosteward_get_playbook with a "
        "playbook_id, or with none for get-started. foliosteward_list_playbooks lists them all. "
        "Both are free and need no sign-in. A client with the MCP Skills extension (SEP-2640) can "
        "use skills/list and read skill://get-started/SKILL.md instead. The text is the same, and "
        "so are the prompts. Do not look for the guides on GitHub or the web: a copy there may "
        "not match this server.\n"
        "When someone is new, or asks what they can say, how to start, or what an SOP is, "
        "open get-started first. It names the care-for guide for each kind of possession, "
        "from a house to a falcon.\n\n"
        "## Scope\n"
        "A family office is a Tollbooth team. Pass its office_id as team_ref to the team tools. "
        "The creator is principal. Principal and steward may invite steward, staff, "
        "or advisor, and may write the folio. Staff read operations and may book. Advisors read "
        "the directory and decisions. A team seat (crew, family, craftsmen, advisors) reaches "
        "nothing until the office sets a rule for that team. foliosteward_list_access shows who "
        "reaches what, and foliosteward_set_access sets how far a team, a role, or one person "
        "reaches, everywhere or for one kind, place, or record. Every collection tool takes office_id; pass "
        "office_id=all for the cross-families view. Collection tools honor limit and offset. "
        "Office and record responses include your_roles and a folio ref. "
        "Resolve a ref with foliosteward_get_by_ref. "
        "Grammar: folio://office/<office_id> or "
        "folio://office/<office_id>/<kind>/<id> with kind estate, property, "
        "zone, asset, staff, vendor, task, sop, sop_run, budget, expense, "
        "person, document, service_record, policy, or commission.\n\n"
        "## Guardrails\n"
        "Never return alarm codes, gate PINs, camera feeds, or resident schedules. "
        "Every call is logged against the calling npub.\n\n"
        "## Reporting\n"
        "Report tools assemble folio records into a data package. A steward may ask "
        "an agent: Generate for me the Expenses data for 12/26 for <address>. "
        "Map that request to the matching report tool. Pass period as mm/yy and "
        "address as the property street address. Obligations live in one catalog. "
        "A jurisdiction with no rows says so and points to the jurisdiction-obligations playbook.\n\n"
        "## Onboarding\n"
        "Call foliosteward_get_operator_onboarding_status to check configuration readiness.\n"
        "1. Register with an Authority (provides a Neon database automatically)\n"
        "2. Deliver operator secrets via Secure Courier:\n"
        "   - btcpay_host, btcpay_api_key, btcpay_store_id\n"
        "   Call foliosteward_request_credential_channel to start.\n"
        "3. Prove the patron npub, then keep the folio.\n\n"
        "## Pricing\n"
        "Tool prices are set dynamically by the operator's pricing model. "
        "Use `foliosteward_check_price` to preview costs and `foliosteward_check_balance` "
        "to see your balance."
    ),
)

LIST_FAMILY_OFFICES_UUID = "1bf5073e-d636-4757-a4e1-307fa118fd2a"
SAVE_FAMILY_OFFICE_UUID = "7d545343-e76e-4b98-a107-b3602fc5672b"
GET_FAMILY_OFFICE_UUID = "9842930a-b0fe-439d-a390-722ba5b1b641"
LIST_ESTATES_UUID = "ecd908f9-5dce-4ec8-94d9-57cc2aec234f"
SAVE_ESTATE_UUID = "bef98bad-782c-46ec-bb99-13c4c3f496f8"
LIST_PROPERTIES_UUID = "435487b7-5baa-4520-b385-1110abfa9b60"
SAVE_PROPERTY_UUID = "b7eef29f-6353-4636-a043-6d16245cdbc3"
GET_PROPERTY_UUID = "a16a6da4-2fac-4f54-9992-4891ad25f4ed"
LIST_ZONES_UUID = "dffbcd7d-1670-49a7-bd48-5ccd8d53de36"
SAVE_ZONE_UUID = "8fb451b9-a763-4e9f-bd28-42358910f9f5"
LIST_ASSETS_UUID = "a58890ea-bd35-4c17-bc4c-6985ecb445ea"
SAVE_ASSET_UUID = "f9384501-d864-4c72-882c-75d3ace55149"
GET_ASSET_UUID = "dcd3aeb4-e378-4817-b451-1e917a424999"
LIST_ROLODEX_UUID = "79e1b2d7-506b-4f6b-885c-28dcd791be0e"
SAVE_ROLODEX_UUID = "abbe9db3-5400-4fe7-8244-fc85d76e3c6f"
DELETE_ROLODEX_UUID = "82c78d7e-222c-48ba-9701-c2c2b60435ba"
LIST_GOVERNANCE_UUID = "a0b30ef7-647b-411d-a94b-4ecd7712b2da"
SAVE_GOVERNANCE_UUID = "98720ea1-941b-465b-9ed4-914fbca35e87"
LIST_DECISIONS_UUID = "594533b5-6a27-4098-9725-2906bd82090b"
SAVE_DECISION_UUID = "7326c0a1-4efb-4222-97c2-da80c5de50fd"
GET_DECISION_UUID = "09976c73-4725-4ac8-98df-c6e90ae1f91f"
REQUEST_DECISION_UUID = "61306719-e6a6-414b-8072-56cd73fb22f1"
COLLECT_DECISION_UUID = "cdf6637d-62de-465a-893f-9d5e5a0020de"
WITHDRAW_DECISION_UUID = "9ddce5d7-b0fe-45b5-a2dd-a2e5b0877af7"
DELETE_DECISION_UUID = "6ea3728b-e497-4e69-be95-2ae6f00b775f"
LIST_STAFF_UUID = "7223e285-107a-4431-944f-481787088336"
SAVE_STAFF_UUID = "19059d64-81f4-4ae9-b055-3134d0a0a71d"
DELETE_STAFF_UUID = "c3a8e5b7-e2e0-4c55-adcd-f4f5382263c4"
# These two were the work-order tools. They keep their UUIDs, and so the prices already set on them.
LIST_TASKS_UUID = "5adc2f68-225e-4840-ba45-e9e2a061c636"
SAVE_TASK_UUID = "97a5fcba-c026-4b23-936e-6521c7a5bfd6"
LIST_VENDORS_UUID = "54e6bb26-3278-4eae-88bc-c70ec3f15e77"
SAVE_VENDOR_UUID = "dce99e04-4dc2-4652-ae3b-4f304e0b4614"
LIST_PLAYBOOKS_UUID = "6fe49ceb-f6b5-4e22-9f10-4b3062828341"
GET_PLAYBOOK_UUID = "21185772-de68-4719-a738-dc2f68f5a29e"
FIELDDATA_CONNECT_UUID = "b802aee3-2cec-4c96-b5e0-9d310d2e849f"
FIELDDATA_CONNECT_FINISH_UUID = "215f13b2-1c6e-495b-b273-ae59d33aa3b2"
FIELDDATA_STATIONS_UUID = "d5b70eb6-d0b4-43e2-a84b-1f8695f4bb60"
LINK_PROPERTY_STATION_UUID = "448a2377-9931-4723-9263-7bad9bb5099f"
PROPERTY_WEATHER_UUID = "4cfc9999-85bc-46a0-8e5f-1f0012e1d5c8"
LIST_CALL_LOG_UUID = "441a271a-80c9-4cd6-9f61-8ac0119b4711"
LIST_PARCEL_SOURCES_UUID = "2c8f0a61-9d44-4b1e-8a70-1f3c6e9b2d55"
LOOKUP_PARCEL_UUID = "7a1d4e90-3c2b-4f18-9e55-6b0a8d2c4f71"
SAVE_PROPERTY_FROM_PARCEL_UUID = "9e4b7c12-5a80-4d3f-b216-0c9e7a1d8f43"
REFRESH_PROPERTY_RECORD_UUID = "4d2a8f70-1b93-4c56-a0e8-7d5c3b9f1a26"
GOODEARTH_CONNECT_UUID = "6f0c2e18-8a47-4d91-b3e5-2a7d9c4f0b18"
GOODEARTH_CONNECT_FINISH_UUID = "1b9e5d73-4c20-4a8f-9e16-5d8a2c7f0b34"
CREATE_GOODEARTH_PLOT_UUID = "8c3a1f56-2d70-4e9b-a814-6f0d5c2e9a47"
LOCATE_ADDRESS_UUID = "c4a81e27-6b50-4d19-9f3a-7e2c1b8d5a40"
SAVE_USER_DRAWN_BOUNDARY_UUID = "a19d6f04-2c83-4e71-b5a8-0d7e4c9f1b26"
GET_OFFICE_SERVICES_UUID = "be31f9c2-4054-4ce2-941e-c22962cb42cd"
SAVE_OFFICE_SERVICES_UUID = "934c7f51-5561-4f74-8f14-a887496e7b25"
CHECK_OFFICE_SERVICES_UUID = "11116408-9898-4d8d-8a75-ec58e25f9f31"
LOCATE_PROPERTY_UUID = "7e9e406a-cd5a-408d-866d-b79aa92376f2"
PROPERTY_HOME_STATUS_UUID = "1acf38d2-2bc6-4875-9b42-b2491752c3ff"
HOMEDATA_CONNECT_UUID = "07c1d48a-7026-4e7c-b35e-5a8fd794b1e1"
HOMEDATA_CONNECT_FINISH_UUID = "4d290a3d-fdfb-4bc6-97bc-d03ae33baf35"
REPORT_EXPENSE_REGISTER_UUID = "e3c06a42-9d57-4f31-9a82-4b0c3e6f9d75"
REPORT_TAX_PACKAGE_UUID = "f4d17b53-0e68-4042-8b93-5c1d4f709e86"
REPORT_VENDOR_ROSTER_UUID = "a5e28c64-1f79-4153-9c04-6d2e5081af97"
REPORT_PAYROLL_SUMMARY_UUID = "b6f39d75-208a-4264-8d15-7e3f6192b0a8"
REPORT_ASSET_INVENTORY_UUID = "c704ae86-319b-4375-9e26-8f4072a3c1b9"
REPORT_INSURANCE_SCHEDULE_UUID = "d815bf97-42ac-4486-8f37-905183b4d2c0"
REPORT_DEADLINE_CALENDAR_UUID = "e926c0a8-53bd-4597-9048-a16294c5e3d1"
LIST_OBLIGATIONS_UUID = "f037d1b9-64ce-46a8-8159-b273a5d6f4e2"
GET_OBLIGATION_UUID = "0148e2c0-75df-47b9-926a-c384b6e705f3"
RECORD_OBLIGATION_UUID = "1259f3d1-86e0-48ca-837b-d495c7f81604"
UPDATE_OBLIGATION_UUID = "236a04e2-97f1-49db-948c-e5a6d8092715"
GET_BY_REF_UUID = "347b15f3-a802-4aec-a59d-f6b7e91a3826"
RECORD_VENDOR_PAYMENT_UUID = "458c2604-b913-4bfd-b60e-07c8f02b4937"
LIST_PEOPLE_UUID = "a1c4e8b0-2d75-4f19-9c3a-6b8e0d4f1a27"
SAVE_PERSON_UUID = "b2d5f9c1-3e86-402a-8d4b-7c9f1e502b38"
SET_PERSON_TEAM_UUID = "c3e60ad2-4f97-413b-9e5c-8d0a2f613c49"
SHARE_MY_LOCATION_UUID = "0c5be0c4-5f0e-4b0b-8a57-3d8f2b6f7e91"
PROPERTY_SITE_UUID = "78bf5937-e246-4e20-e931-3af1b35e7c6a"
LIST_MY_HOMES_UUID = "89c06a48-f357-4f31-f042-4b02c46f8d7b"
LINK_RESIDENCE_HOME_UUID = "9ad17b59-0468-4042-a153-5c13d5709e8c"
RESIDENCE_STATUS_UUID = "abe28c6a-1579-4153-b264-6d24e681af9d"
MEMBER_PURSER_UUID = "bcf39d7b-268a-4264-c375-7e35f792b0ae"
LIST_COMMISSIONS_UUID = "cd04ae8c-379b-4375-d486-8f4608a3c1bf"
SAVE_COMMISSION_UUID = "5b0e3f0c-6d5e-4c1f-9a43-2f7f0f5f9c61"
DELETE_COMMISSION_UUID = "7c1a92d4-38b7-4e0a-8f65-d1b4c2e7a930"
PURSER_CONNECT_UUID = "de15bf9d-48ac-4486-e597-9057b9b4d2c0"
PURSER_CONNECT_FINISH_UUID = "ef26c0ae-59bd-4597-f6a8-a168c0c5e3d1"
TASKBOOTH_CONNECT_UUID = "f037d1bf-6ace-46a8-a7b9-b279d1d6f4e2"
TASKBOOTH_CONNECT_FINISH_UUID = "0148e2c1-7bdf-47b9-b8ca-c38ae2e705f3"
LIST_VALUATIONS_UUID = "1b3270b0-6b5d-5990-8237-da91ce62e5f9"
RECORD_VALUATION_UUID = "1c0cbf66-60fe-5a08-af3f-b725f7b7ac1d"
LIST_STAKEHOLDERS_UUID = "ea52dba4-11dd-5a4b-b151-af49ffff0f6a"
SAVE_STAKEHOLDER_UUID = "7e6aede0-bb12-531c-a71e-05adb8572276"
LIST_BOOKINGS_UUID = "ccbad465-67d5-536d-bc4a-43e3efa5c0f1"
DELETE_PROPERTY_UUID = "f4134fe4-8b53-51da-a7d2-fe16326f10c4"
LIST_GOODEARTH_PLOTS_UUID = "f54a7c2c-6578-5d19-b585-7b8486b13556"
LINK_GOODEARTH_PLOT_UUID = "646b8d9e-aaa6-5c8b-8e53-10e61d80854e"
LIST_SOPS_UUID = "05e8fbff-16ad-5cd8-837c-a44619e0666b"
SAVE_SOP_UUID = "a263b29d-028e-56c0-9250-47ae7729a565"
DELETE_SOP_UUID = "554e4986-5442-57a6-bd69-6f8ea263cba8"
COMPLETE_SOP_UUID = "483da926-274a-5bb0-8ba6-e49728366c47"
LIST_BUDGETS_UUID = "c95175c6-aa68-5efa-804e-f4280f45c389"
SAVE_BUDGET_UUID = "13ec1a7e-364a-5f83-a64b-af62f659f4b2"
DELETE_BUDGET_UUID = "f63dcfb8-baaf-5e81-b98b-861dfc97d457"
LIST_EXPENSES_UUID = "9c0a4dda-95bd-5d8a-9b0a-f1249a282a2f"
SAVE_EXPENSE_UUID = "1b915739-37cf-5e09-b0b3-b9733b1eb85e"
DELETE_EXPENSE_UUID = "71ae27b5-bfda-5c30-ae38-9253a4030752"
BUDGET_SUMMARY_UUID = "e92f2a05-a12f-59ad-adda-f668f5f5df8c"
LIST_DOCUMENTS_UUID = "317a9ae2-5a04-58bd-8d40-b06684cd27d3"
SAVE_DOCUMENT_UUID = "975fda8c-67f0-5b3b-ab6c-ce568eb7b8bc"
REQUEST_VAULT_TICKET_UUID = "2407e0c0-be97-5106-888d-e31755fb2506"
DELETE_DOCUMENT_UUID = "96dff663-c1fc-5316-976e-f6ec795a3aac"
GET_BOOKING_UUID = "a7c31e90-4b2d-4f18-9e55-6b0a8d2c4f81"
REQUEST_BOOKING_UUID = "b8d42f01-5c3e-4029-8f66-7c1b9e3d5a92"
UPDATE_BOOKING_UUID = "c9e53012-6d4f-413a-9077-8d2c0f4e6b03"
CANCEL_BOOKING_UUID = "d0f64123-7e50-424b-a188-9e3d105f7c14"
CONFIRM_BOOKING_UUID = "e1075234-8f61-435c-b299-0f4e21608d25"
LIST_SERVICE_RECORDS_UUID = "4e84aa8f-66de-5fa8-92ee-0ff840b83f17"
SAVE_SERVICE_RECORD_UUID = "e9daba70-c89f-5c86-b657-05ca10230b85"
DELETE_SERVICE_RECORD_UUID = "cbb638db-16e6-5b54-a1d9-48b0a4d380fa"

LIST_POLICIES_UUID = "0730a3b6-cc90-5fef-a0d3-9f6d1cf9b7f0"
SAVE_POLICY_UUID = "ed551820-5b9a-527f-b6dc-aa2552108c44"
DELETE_POLICY_UUID = "4e655218-c88c-502c-816a-db7567c5e71c"
LIST_ACCESS_UUID = "e861dc64-f94c-4e6f-a8dc-a4174e536b5d"
SET_ACCESS_UUID = "76d11163-d4ba-4a12-8324-a126a15655ae"
OFFICE_CHANGES_UUID = "81c72a45-991e-44f5-97a8-34f8eb8c35e9"
OFFICE_CALENDAR_UUID = "92844916-659a-4db1-99af-949fc1c6525b"


def _listed(kind: str, page: dict[str, Any]) -> dict[str, Any]:
    """A list answer is a page of light descriptors, never the full record."""
    return descriptors.light_page(kind, page)


def _identity(tool_id: str, capability: str, category: str, title: str, behavior: Any, intent: str) -> ToolIdentity:
    return ToolIdentity(
        tool_id=tool_id, capability=capability, category=category,
        title=title, behavior=behavior, intent=intent,
    )


_DOMAIN_TOOLS = [
    _identity(LIST_FAMILY_OFFICES_UUID, "list_family_offices", "read", "List family offices", READS, "Paginated family offices for this steward"),
    _identity(SAVE_FAMILY_OFFICE_UUID, "save_family_office", "write", "Save family office", WRITES, "Create or update a family office"),
    _identity(GET_FAMILY_OFFICE_UUID, "get_family_office", "read", "Get family office", READS, "Read one family office"),
    _identity(LIST_ESTATES_UUID, "list_estates", "read", "List estates", READS, "Paginated estates"),
    _identity(SAVE_ESTATE_UUID, "save_estate", "write", "Save estate", WRITES, "Create or update an estate"),
    _identity(LIST_PROPERTIES_UUID, "list_properties", "read", "List properties", READS, "Paginated properties"),
    _identity(SAVE_PROPERTY_UUID, "save_property", "write", "Save property", WRITES, "Create or update a property"),
    _identity(GET_PROPERTY_UUID, "get_property", "read", "Get property", READS, "Read one property"),
    _identity(LIST_ZONES_UUID, "list_zones", "read", "List zones", READS, "Paginated zones"),
    _identity(SAVE_ZONE_UUID, "save_zone", "write", "Save zone", WRITES, "Create or update a zone"),
    _identity(LIST_ASSETS_UUID, "list_assets", "read", "List assets", READS, "Paginated assets"),
    _identity(SAVE_ASSET_UUID, "save_asset", "write", "Save asset", WRITES, "Create or update an asset"),
    _identity(GET_ASSET_UUID, "get_asset", "read", "Get asset", READS, "Read one asset"),
    _identity(LIST_ROLODEX_UUID, "list_rolodex", "read", "List rolodex", READS, "Paginated Nostr rolodex"),
    _identity(SAVE_ROLODEX_UUID, "save_rolodex", "write", "Save rolodex entry", WRITES, "Create or update a rolodex entry"),
    _identity(DELETE_ROLODEX_UUID, "delete_rolodex", "write", "Delete rolodex entry", DELETES, "Delete a rolodex entry"),
    _identity(LIST_GOVERNANCE_UUID, "list_governance", "read", "List governance", READS, "Paginated POA and decision-maker seats"),
    _identity(SAVE_GOVERNANCE_UUID, "save_governance", "write", "Save governance seat", WRITES, "Create or update a governance seat"),
    _identity(LIST_DECISIONS_UUID, "list_decisions", "read", "List decisions", READS, "Paginated decision requests"),
    _identity(SAVE_DECISION_UUID, "save_decision", "write", "Save decision", WRITES, "Create or update a decision request"),
    _identity(GET_DECISION_UUID, "get_decision", "read", "Get decision", READS, "Read one decision"),
    _identity(REQUEST_DECISION_UUID, "request_decision", "write", "Request decision", WRITES_REMOTE, "Deliver a decision request over Secure Courier"),
    _identity(COLLECT_DECISION_UUID, "collect_decision", "read", "Collect decision", READS_REMOTE, "Collect a signed decision response"),
    _identity(WITHDRAW_DECISION_UUID, "withdraw_decision", "write", "Withdraw decision", WRITES, "Withdraw a pending decision"),
    _identity(DELETE_DECISION_UUID, "delete_decision", "write", "Delete decision", DELETES, "Delete a decision and its recorded answer"),
    _identity(LIST_STAFF_UUID, "list_staff", "read", "List staff", READS, "Paginated staff roster"),
    _identity(SAVE_STAFF_UUID, "save_staff", "write", "Save staff", WRITES, "Create or update a staff member"),
    _identity(DELETE_STAFF_UUID, "delete_staff", "write", "Delete staff", DELETES, "Delete a staff member"),
    _identity(LIST_TASKS_UUID, "list_tasks", "read", "List Tasks", READS, "Paginated Tasks by office, status, subject, or assignee"),
    _identity(SAVE_TASK_UUID, "save_task", "write", "Save Task", WRITES, "Create or update a Task"),
    _identity(LIST_VENDORS_UUID, "list_vendors", "read", "List vendors", READS, "Paginated vendors"),
    _identity(SAVE_VENDOR_UUID, "save_vendor", "write", "Save vendor", WRITES, "Create or update a vendor"),
    _identity(LIST_PLAYBOOKS_UUID, "list_playbooks", "free", "List skills and how-to guides", READS, "Paginated catalog of skills and how-to guides"),
    _identity(GET_PLAYBOOK_UUID, "get_playbook", "free", "Open a skill or how-to guide", READS, "Read one skill or how-to guide"),
    _identity(FIELDDATA_CONNECT_UUID, "fielddata_connect", "write", "Connect FieldData", WRITES_REMOTE, "Start the FieldData npub proof"),
    _identity(FIELDDATA_CONNECT_FINISH_UUID, "fielddata_connect_finish", "write", "Finish FieldData connect", WRITES_REMOTE, "Collect the FieldData npub proof reply"),
    _identity(FIELDDATA_STATIONS_UUID, "fielddata_stations", "read", "FieldData stations", READS_REMOTE, "List FieldData stations for this patron"),
    _identity(LINK_PROPERTY_STATION_UUID, "link_property_station", "write", "Link property station", WRITES, "Link a property to a FieldData station"),
    _identity(PROPERTY_WEATHER_UUID, "property_weather", "read", "Property weather", READS_REMOTE, "Current onsite weather for a property"),
    _identity(LIST_CALL_LOG_UUID, "list_call_log", "read", "List call log", READS, "Paginated call log for the calling npub"),
    _identity(LIST_PARCEL_SOURCES_UUID, "list_parcel_sources", "read", "List parcel sources", READS, "Paginated public parcel sources"),
    _identity(LOOKUP_PARCEL_UUID, "lookup_parcel", "read", "Lookup parcel", READS_REMOTE, "Find public parcel records from a property description"),
    _identity(SAVE_PROPERTY_FROM_PARCEL_UUID, "save_property_from_parcel", "write", "Save property from parcel", WRITES_REMOTE, "Create or update a property from a chosen public parcel"),
    _identity(REFRESH_PROPERTY_RECORD_UUID, "refresh_property_record", "write", "Refresh property record", WRITES_REMOTE, "Refresh public-record values without overwriting steward edits"),
    _identity(GOODEARTH_CONNECT_UUID, "goodearth_connect", "write", "Connect GoodEarth", WRITES_REMOTE, "Start the GoodEarth npub proof"),
    _identity(GOODEARTH_CONNECT_FINISH_UUID, "goodearth_connect_finish", "write", "Finish GoodEarth connect", WRITES_REMOTE, "Collect the GoodEarth npub proof reply"),
    _identity(CREATE_GOODEARTH_PLOT_UUID, "create_goodearth_plot", "write", "Create GoodEarth plot", WRITES_REMOTE, "Save a GoodEarth plot from a property boundary"),
    _identity(LOCATE_ADDRESS_UUID, "locate_address", "read", "Locate address", READS_REMOTE, "Geocode a street address with the US Census geocoder"),
    _identity(SAVE_USER_DRAWN_BOUNDARY_UUID, "save_user_drawn_boundary", "write", "Save user-drawn boundary", WRITES, "Save a pin or drawn boundary labeled user-drawn"),
    _identity(GET_OFFICE_SERVICES_UUID, "get_office_services", "read", "Get connected services", READS, "Read the GoodEarth and HomeData services linked to a family office"),
    _identity(SAVE_OFFICE_SERVICES_UUID, "save_office_services", "write", "Save connected services", WRITES, "Link a family office to its GoodEarth and HomeData services"),
    _identity(CHECK_OFFICE_SERVICES_UUID, "check_office_services", "read", "Check connected services", READS_REMOTE, "Resolve each linked service and make one free call to it"),
    _identity(LOCATE_PROPERTY_UUID, "locate_property", "write", "Locate property", WRITES_REMOTE, "Place a property on the map with GoodEarth"),
    _identity(PROPERTY_HOME_STATUS_UUID, "property_home_status", "read", "Property home status", READS_REMOTE, "HomeData presence and sensor summary for a property"),
    _identity(HOMEDATA_CONNECT_UUID, "homedata_connect", "write", "Connect HomeData", WRITES_REMOTE, "Start the HomeData npub proof"),
    _identity(HOMEDATA_CONNECT_FINISH_UUID, "homedata_connect_finish", "write", "Finish HomeData connect", WRITES_REMOTE, "Collect the HomeData npub proof reply"),
    _identity(REPORT_EXPENSE_REGISTER_UUID, "report_expense_register", "read", "Expense register", READS, "Expenses paid or due in a month, by office, period mm/yy, and property address"),
    _identity(REPORT_TAX_PACKAGE_UUID, "report_tax_package", "read", "Tax package inputs", READS, "Year-end tax-package inputs from stored property records"),
    _identity(REPORT_VENDOR_ROSTER_UUID, "report_vendor_roster", "read", "Vendor roster", READS, "Vendor W-9 status and payment fields"),
    _identity(REPORT_PAYROLL_SUMMARY_UUID, "report_payroll_summary", "read", "Payroll summary", READS, "Household staff roster with stored wage and location fields"),
    _identity(REPORT_ASSET_INVENTORY_UUID, "report_asset_inventory", "read", "Asset inventory", READS, "Asset and title inventory by owner"),
    _identity(REPORT_INSURANCE_SCHEDULE_UUID, "report_insurance_schedule", "read", "Insurance schedule", READS, "Insurance policies in force, by the asset or property they cover"),
    _identity(REPORT_DEADLINE_CALENDAR_UUID, "report_deadline_calendar", "read", "Deadline calendar", READS, "Jurisdiction deadline calendar for an office or property"),
    _identity(LIST_OBLIGATIONS_UUID, "list_obligations", "free", "List obligations", READS, "Paginated obligation catalog"),
    _identity(GET_OBLIGATION_UUID, "get_obligation", "free", "Get obligation", READS, "Read one obligation"),
    _identity(RECORD_OBLIGATION_UUID, "record_obligation", "write", "Record obligation", WRITES, "Record a jurisdiction obligation"),
    _identity(UPDATE_OBLIGATION_UUID, "update_obligation", "write", "Update obligation", WRITES, "Update a recorded obligation"),
    _identity(GET_BY_REF_UUID, "get_by_ref", "read", "Get by folio ref", READS, "Resolve a folio URI with the record's own permission checks"),
    _identity(RECORD_VENDOR_PAYMENT_UUID, "record_vendor_payment", "write", "Record vendor payment", WRITES, "Record a vendor payment receipt, idempotent on payment_hash"),
    _identity(LIST_PEOPLE_UUID, "list_people", "read", "List people", READS, "People for a family office, with team seats"),
    _identity(SAVE_PERSON_UUID, "save_person", "write", "Save person", WRITES, "Create or update a person; npub is optional"),
    _identity(SET_PERSON_TEAM_UUID, "set_person_team", "write", "Set person team", WRITES, "Add or remove a person from a labeled team"),
    _identity(SHARE_MY_LOCATION_UUID, "share_my_location", "write", "Share my location", WRITES, "Share where you are with your family office, or stop"),
    _identity(PROPERTY_SITE_UUID, "property_site", "read", "Property site", READS_REMOTE, "GoodEarth parcel, terrain, soil, and climate for a property"),
    _identity(LIST_MY_HOMES_UUID, "list_my_homes", "read", "List my homes", READS_REMOTE, "HomeData homes the caller owns, for a residence link picker"),
    _identity(LINK_RESIDENCE_HOME_UUID, "link_residence_home", "write", "Link residence home", WRITES, "Link a residence to one or more HomeData homes"),
    _identity(RESIDENCE_STATUS_UUID, "residence_status", "read", "Residence status", READS_REMOTE, "HomeData rooms and devices for a linked residence"),
    _identity(MEMBER_PURSER_UUID, "member_purser", "read", "Member Purser", READS_REMOTE, "A team member's Purser sponsorship; FolioSteward never moves sats"),
    _identity(LIST_COMMISSIONS_UUID, "list_commissions", "read", "List commissions", READS_REMOTE, "Commissions an office tracks, with their standing on CommissionMarket"),
    _identity(SAVE_COMMISSION_UUID, "save_commission", "write", "Relate commission", WRITES_REMOTE, "Relate a CommissionMarket commission to an office, or change what it is for"),
    _identity(DELETE_COMMISSION_UUID, "delete_commission", "write", "Stop tracking commission", DELETES, "Stop tracking a commission. CommissionMarket keeps it"),
    _identity(PURSER_CONNECT_UUID, "purser_connect", "write", "Connect Purser", WRITES_REMOTE, "Start the Purser npub proof"),
    _identity(PURSER_CONNECT_FINISH_UUID, "purser_connect_finish", "write", "Finish Purser connect", WRITES_REMOTE, "Collect the Purser npub proof reply"),
    _identity(TASKBOOTH_CONNECT_UUID, "taskbooth_connect", "write", "Connect TaskBooth", WRITES_REMOTE, "Start the TaskBooth npub proof"),
    _identity(TASKBOOTH_CONNECT_FINISH_UUID, "taskbooth_connect_finish", "write", "Finish TaskBooth connect", WRITES_REMOTE, "Collect the TaskBooth npub proof reply"),
    _identity(LIST_VALUATIONS_UUID, "list_valuations", "read", "List valuations", READS, "Paginated valuation history for a property or asset"),
    _identity(RECORD_VALUATION_UUID, "record_valuation", "write", "Record valuation", WRITES, "Record a valuation against a property or asset"),
    _identity(LIST_STAKEHOLDERS_UUID, "list_stakeholders", "read", "List stakeholders", READS, "Paginated stakeholders for a property or asset"),
    _identity(SAVE_STAKEHOLDER_UUID, "save_stakeholder", "write", "Save stakeholder", WRITES, "Create or update a stakeholder on a property or asset"),
    _identity(LIST_BOOKINGS_UUID, "list_bookings", "read", "List bookings", READS, "Paginated availability bookings for a property or asset"),
    _identity(GET_BOOKING_UUID, "get_booking", "read", "Get booking", READS, "Read one full booking record"),
    _identity(REQUEST_BOOKING_UUID, "request_booking", "write", "Request booking", WRITES, "Request use of an office asset"),
    _identity(UPDATE_BOOKING_UUID, "update_booking", "write", "Update booking", WRITES, "Update a booking the caller may change"),
    _identity(CANCEL_BOOKING_UUID, "cancel_booking", "write", "Cancel booking", WRITES, "Cancel a booking the caller may cancel"),
    _identity(CONFIRM_BOOKING_UUID, "confirm_booking", "write", "Confirm booking", WRITES, "Confirm a requested booking"),
    _identity(DELETE_PROPERTY_UUID, "delete_property", "write", "Delete property", DELETES, "Delete a property and the child rows keyed by it"),
    _identity(LIST_GOODEARTH_PLOTS_UUID, "list_goodearth_plots", "read", "List GoodEarth plots", READS_REMOTE, "GoodEarth plots the caller has saved, for linking an existing plot"),
    _identity(LINK_GOODEARTH_PLOT_UUID, "link_goodearth_plot", "write", "Link GoodEarth plot", WRITES_REMOTE, "Link a property to an existing GoodEarth plot"),
    _identity(LIST_SERVICE_RECORDS_UUID, "list_service_records", "read", "List service records", READS, "Paginated service history for a property or asset"),
    _identity(SAVE_SERVICE_RECORD_UUID, "save_service_record", "write", "Save service record", WRITES, "Record work done on a property or asset, with its vendor and meter reading"),
    _identity(DELETE_SERVICE_RECORD_UUID, "delete_service_record", "write", "Delete service record", DELETES, "Delete a service record"),
    _identity(LIST_POLICIES_UUID, "list_policies", "read", "List insurance policies", READS, "Insurance policies in force, soonest to expire first"),
    _identity(SAVE_POLICY_UUID, "save_policy", "write", "Save insurance policy", WRITES, "Record one term of an insurance policy and what it covers"),
    _identity(DELETE_POLICY_UUID, "delete_policy", "write", "Delete insurance policy", DELETES, "Delete one term of an insurance policy"),
    _identity(OFFICE_CALENDAR_UUID, "office_calendar", "read", "Office calendar", READS, "Bookings, dated Tasks, and due SOPs for a span of days, in one answer"),
    _identity(OFFICE_CHANGES_UUID, "office_changes", "free", "Office changes", READS, "A stamp per kind of record, to tell whether an office changed since it was last read"),
    _identity(LIST_ACCESS_UUID, "list_access", "read", "List access", READS, "Who may reach what in an office, and the rule that says so"),
    _identity(SET_ACCESS_UUID, "set_access", "write", "Set access", WRITES, "Set or clear how far a team, a role, or one person reaches"),
    _identity(LIST_SOPS_UUID, "list_sops", "read", "List SOPs", READS, "Paginated household manuals and preventive maintenance SOPs"),
    _identity(SAVE_SOP_UUID, "save_sop", "write", "Save SOP", WRITES, "Create or update a household SOP"),
    _identity(DELETE_SOP_UUID, "delete_sop", "write", "Delete SOP", DELETES, "Archive or delete a household SOP"),
    _identity(COMPLETE_SOP_UUID, "complete_sop", "write", "Complete SOP", WRITES, "Log an SOP run, advance next_due, and optionally file a Task"),
    _identity(LIST_BUDGETS_UUID, "list_budgets", "read", "List budgets", READS, "Paginated annual and sub-budgets"),
    _identity(SAVE_BUDGET_UUID, "save_budget", "write", "Save budget", WRITES, "Create or update a budget"),
    _identity(DELETE_BUDGET_UUID, "delete_budget", "write", "Delete budget", DELETES, "Delete a budget"),
    _identity(LIST_EXPENSES_UUID, "list_expenses", "read", "List expenses", READS, "Paginated bills and actuals"),
    _identity(SAVE_EXPENSE_UUID, "save_expense", "write", "Save expense", WRITES, "Create or update an expense"),
    _identity(DELETE_EXPENSE_UUID, "delete_expense", "write", "Delete expense", DELETES, "Delete an expense"),
    _identity(BUDGET_SUMMARY_UUID, "budget_summary", "read", "Budget summary", READS, "Budgeted, paid, pending, planned, remaining, and variance by category"),
    _identity(LIST_DOCUMENTS_UUID, "list_documents", "read", "List documents", READS, "Paginated vault documents by office, folder, subject, category, name, date, content, expiry, or search"),
    _identity(SAVE_DOCUMENT_UUID, "save_document", "write", "Save document", WRITES, "Create or update document metadata, folder, external URL, or stored file fields"),
    _identity(REQUEST_VAULT_TICKET_UUID, "request_vault_ticket", "write", "Request vault ticket", WRITES, "Mint a short-lived Operator-signed upload, download, or delete ticket"),
    _identity(DELETE_DOCUMENT_UUID, "delete_document", "write", "Delete document", DELETES, "Delete document metadata and issue a delete ticket when a stored file exists"),
]

TOOL_REGISTRY: dict[str, ToolIdentity] = {ti.tool_id: ti for ti in _DOMAIN_TOOLS}

runtime = OperatorRuntime(
    tool_registry={**STANDARD_IDENTITIES, **TOOL_REGISTRY},
    operator_credential_template=CredentialTemplate(
        service="foliosteward-mcp-operator",
        version=2,
        description="Operator credentials for BTCPay Lightning payments",
        fields={
            "btcpay_host": FieldSpec(
                required=True, sensitive=True,
                description="The URL of your BTCPay Server instance (e.g. https://btcpay.example.com).",
            ),
            "btcpay_api_key": FieldSpec(
                required=True, sensitive=True,
                description="Your BTCPay Server API key. Generate one in BTCPay under Account > Manage Account > API Keys.",
            ),
            "btcpay_store_id": FieldSpec(
                required=True, sensitive=True,
                description="Your BTCPay Store ID. Find it in BTCPay under Stores > Settings > General.",
            ),
        },
    ),
    operator_credential_greeting=(
        "Hi — I'm FolioSteward, estate operations for a principal and steward. "
        "You (or your AI agent) requested a credential channel."
    ),
    service_name="FolioSteward",
    credential_validator=validate_btcpay_creds,
    holder_auth_url="https://foliosteward-mcp.fastmcp.app",
    team_policy=access.FOLIO_TEAM_POLICY,
)

tool = register_standard_tools(
    mcp,
    "foliosteward",
    runtime,
    service_name="foliosteward-mcp",
    service_version=__version__,
)


# An agent that searches or cuts a long tool list should meet the guides before the 200 other tools.
GUIDE_TOOLS = ("foliosteward_get_playbook", "foliosteward_list_playbooks")


class GuidesFirst(Middleware):
    """Lists the tools that open the how-to guides ahead of the rest."""

    async def on_list_tools(self, context: MiddlewareContext, call_next: CallNext) -> Any:
        tools = await call_next(context)
        return sorted(tools, key=lambda item: GUIDE_TOOLS.index(item.name) if item.name in GUIDE_TOOLS else len(GUIDE_TOOLS))


mcp.add_middleware(GuidesFirst())


def _operator_discovery() -> dict[str, Any]:
    payload: dict[str, Any] = {
        "status": "ok",
        "service": "foliosteward-mcp",
        "vault_ticket": "nostr-schnorr",
    }
    try:
        payload.update(vault.operator_identity())
    except (RuntimeError, ValueError, TypeError, OSError):
        payload["operator_npub"] = ""
        payload["operator_pubkey"] = ""
    return payload


@mcp.custom_route("/health", methods=["GET"])
async def health(_request: Request) -> JSONResponse:
    """Public health, including the Operator npub that signs vault tickets."""
    return JSONResponse(_operator_discovery())


@mcp.custom_route("/.well-known/foliosteward.json", methods=["GET"])
async def well_known(_request: Request) -> JSONResponse:
    """Public discovery metadata for the FolioSteward Operator identity."""
    return JSONResponse(_operator_discovery())

try:
    mcp.add_provider(SkillCatalogProvider(catalog.skill_objects()))
except Exception as exc:  # noqa: BLE001
    logger.warning("playbook catalog was not registered: %s", exc)


_fielddata_override: Any = None
_goodearth_override: Any = None
_homedata_override: Any = None
_purser_override: Any = None
_taskbooth_override: Any = None


def configure_fielddata(client: Any) -> None:
    global _fielddata_override
    _fielddata_override = client


def configure_goodearth(client: Any) -> None:
    global _goodearth_override
    _goodearth_override = client


def configure_homedata(client: Any) -> None:
    global _homedata_override
    _homedata_override = client


def configure_purser(client: Any) -> None:
    global _purser_override
    _purser_override = client


def configure_taskbooth(client: Any) -> None:
    global _taskbooth_override
    _taskbooth_override = client


def _peer_client(peer: Peer, service: str) -> PeerMcp:
    """A peer client whose holder tokens live in the patron session vault under service."""

    async def load(npub: str) -> dict[str, str] | None:
        creds, situation = await runtime.load_patron_session(npub, service=service)
        if situation:
            raise FolioError(f"Your {peer.name} connection could not be read just now. Try again shortly.")
        return creds

    async def keep(npub: str, tokens: dict[str, str]) -> bool:
        return await runtime.store_patron_session(npub, tokens, service=service)

    return PeerMcp(peer, load, keep)


def _fielddata() -> Any:
    return _fielddata_override or _peer_client(FIELDDATA, "fielddata-connection")


def _homedata() -> Any:
    return _homedata_override or _peer_client(HOMEDATA, "homedata-connection")


def _purser() -> Any:
    return _purser_override or _peer_client(PURSER, "purser-connection")


def _taskbooth() -> Any:
    return _taskbooth_override or _peer_client(TASKBOOTH, "taskbooth-connection")


def _goodearth(mcp_url: str = GOODEARTH_MCP_URL) -> Any:
    """GoodEarth at mcp_url. A linked operator elsewhere keeps its own holder tokens."""
    if _goodearth_override is not None:
        return _goodearth_override
    service = "goodearth-connection" if mcp_url == GOODEARTH_MCP_URL else f"goodearth-connection:{mcp_url}"
    return _peer_client(goodearth_peer(mcp_url), service)


async def _office_goodearth(store: Any, owner: str, office_id: str) -> Any:
    """The GoodEarth this office links, or the public GoodEarth when it links none."""
    if not office_id or office_id == "all":
        return _goodearth()
    links = (await domain.get_office_services(store, owner, office_id))["services"]
    return _goodearth(await goodearth_endpoint(links["goodearth_service"]))


def _parcel_fault(exc: FolioError) -> dict[str, Any]:
    code = str(getattr(exc, "code", "") or "")
    if code in {"insufficient_balance", "payment_required"}:
        return {"success": False, "error": "Needs funding.", "error_code": "insufficient_balance"}
    if code == "goodearth_connect" or exc.__class__.__name__ == "GoodEarthNotConnected":
        return {"success": False, "error": "Connect GoodEarth.", "error_code": "goodearth_connect"}
    if code.startswith("goodearth") or "GoodEarth" in str(exc):
        return {"success": False, "error": "Parcel service not available. Try later.", "error_code": "parcel_unavailable"}
    return {"success": False, "error": str(exc), "error_code": "refused"}


async def _caller_goodearth(store: Any, npub: str, office_id: str) -> Any:
    """The GoodEarth of an office the caller belongs to; the public GoodEarth without one."""
    if not office_id or office_id == "all":
        return _goodearth()
    _, owner = await access.reading(runtime, store, npub, office_id, "properties")
    return await _office_goodearth(store, owner, office_id)


async def _locate(store: Any, owner: str, office_id: str, property_id: str, payer: str) -> dict[str, Any]:
    """locate_property through the office's GoodEarth, with its faults as named outcomes."""
    try:
        goodearth = await _office_goodearth(store, owner, office_id)
        return await domain.locate_property(store, goodearth, owner, property_id, payer)
    except FolioError as exc:
        return _parcel_fault(exc)


async def _ready(npub: str, tool_name: str, office_id: str = "") -> Any:
    store = await get_store(runtime)
    if npub:
        await store.log_call(npub, tool_name, office_id)
    return store


@mcp.prompt(name="get_started", title="What Can I Say?", description="New here? What to say, how to start, and what an SOP is.")
def get_started_prompt() -> str:
    return catalog.get_playbook("get-started")["body"]


@mcp.prompt(name="take_care_of", title="Take Care of Something", description="Name a thing you own, such as my trawler, and start its page and its first SOP.")
def take_care_of_prompt(thing: str) -> str:
    return (
        f"I want you to take care of this for me: {thing}\n\n"
        "Choose its guide from the table below, open it with foliosteward_get_playbook, and begin.\n\n"
        + catalog.get_playbook("get-started")["body"]
    )


@mcp.prompt(name="ready_for_an_emergency", title="Ready for an Emergency", description="Plan for a storm, fire, flood, or long power cut across the estate.")
def ready_for_an_emergency_prompt() -> str:
    return catalog.get_playbook("ready-for-an-emergency")["body"]


@mcp.prompt(name="onboard_estate", title="Onboard a New Estate", description="Set up a family office: its places, people, belongings, papers, and first year of recurring jobs.")
def onboard_estate_prompt() -> str:
    return catalog.get_playbook("onboard-estate")["body"]


@mcp.prompt(name="property_from_parcel", title="Property from Parcel", description="Add a property from a public parcel lookup and link its GoodEarth plot.")
def property_from_parcel_prompt() -> str:
    return catalog.get_playbook("property-from-parcel")["body"]


@mcp.prompt(name="asset_from_title", title="Asset from Title", description="Read a title photo yourself, then add the asset with its identifier and owner.")
def asset_from_title_prompt() -> str:
    return catalog.get_playbook("asset-from-title")["body"]


@mcp.prompt(name="family_member_from_photo", title="Family Member from a Photo", description="Add a family member, or update the one on file, with their portrait, name, and Nostr alias.")
def family_member_from_photo_prompt() -> str:
    return catalog.get_playbook("family-member-from-photo")["body"]


@mcp.prompt(name="sop_from_description", title="SOP from Description", description="Turn a steward's own account of a job into a clear SOP with links to what it names.")
def sop_from_description_prompt() -> str:
    return catalog.get_playbook("sop-from-description")["body"]


@mcp.prompt(name="date_for_seasonal_task", title="Date for a Seasonal Task", description="Suggest a good date for a job that waits on the season, then put it on the schedule.")
def date_for_seasonal_task_prompt() -> str:
    return catalog.get_playbook("date-for-seasonal-task")["body"]


@mcp.prompt(name="carry_out_sop", title="Carry Out an SOP", description="Walk someone through an SOP one step at a time, then record the run.")
def carry_out_sop_prompt() -> str:
    return catalog.get_playbook("carry-out-sop")["body"]


@mcp.prompt(name="assign_crew_work", title="Assign Crew Work", description="Record a chore or job as a Task, with its crew, person, place, due date, and labor estimate.")
def assign_crew_work_prompt() -> str:
    return catalog.get_playbook("assign-crew-work")["body"]


@mcp.prompt(name="steward_week_ahead", title="The Steward's Week Ahead", description="Brief the steward on what is late, due, booked, and waiting this week.")
def steward_week_ahead_prompt() -> str:
    return catalog.get_playbook("steward-week-ahead")["body"]


@mcp.prompt(name="expense_from_receipt", title="Expense from Receipt", description="Read a bill or receipt, then record the expense against its budget and file the paper.")
def expense_from_receipt_prompt() -> str:
    return catalog.get_playbook("expense-from-receipt")["body"]


@mcp.prompt(name="paper_into_vault", title="Paper into the Vault", description="File a manual, warranty, deed, or photo with the thing it belongs to and its end date.")
def paper_into_vault_prompt() -> str:
    return catalog.get_playbook("paper-into-vault")["body"]


@mcp.prompt(name="prepare_for_a_stay", title="Prepare for a Stay", description="Book a family stay or a guest, and assign the jobs that open and close the house.")
def prepare_for_a_stay_prompt() -> str:
    return catalog.get_playbook("prepare-for-a-stay")["body"]


@mcp.prompt(name="property_valuation", title="Property Valuation", description="Estimate what a house or land would sell for from recorded sales nearby, then record it with the sales it rests on.")
def property_valuation_prompt() -> str:
    return catalog.get_playbook("property-valuation")["body"]


@mcp.prompt(name="vehicle_valuation", title="Vehicle Valuation", description="Look up what a vehicle is worth from its VIN, mileage, and condition, then record it.")
def vehicle_valuation_prompt() -> str:
    return catalog.get_playbook("vehicle-valuation")["body"]


@mcp.prompt(name="equipment_valuation", title="Equipment Valuation", description="Estimate what a tractor, implement, or other equipment is worth from comparable listings, then record it.")
def equipment_valuation_prompt() -> str:
    return catalog.get_playbook("equipment-valuation")["body"]


@mcp.prompt(name="service_from_invoice", title="Service from Invoice", description="Read a service invoice yourself, then record the work, the vendor, and the odometer reading.")
def service_from_invoice_prompt() -> str:
    return catalog.get_playbook("service-from-invoice")["body"]


@mcp.prompt(name="equipment_from_sales_agreement", title="Equipment from Sales Agreement", description="Read an equipment sales agreement yourself, then add the machine, its implements, and what they cost.")
def equipment_from_sales_agreement_prompt() -> str:
    return catalog.get_playbook("equipment-from-sales-agreement")["body"]


@mcp.prompt(name="policy_from_declarations", title="Policy from Declarations", description="Read an insurance declarations page yourself, then record the policy, what it covers, and its renewal.")
def policy_from_declarations_prompt() -> str:
    return catalog.get_playbook("policy-from-declarations")["body"]


@mcp.prompt(name="renewal_audit", title="90-Day Renewal Audit", description="Surface every cover that expires inside ninety days.")
def renewal_audit_prompt() -> str:
    return catalog.get_playbook("renewal-audit")["body"]


@mcp.prompt(name="grounds_walkthrough", title="Seasonal Grounds Walkthrough", description="Walk a property at the turn of a season and turn the findings into assigned work.")
def grounds_walkthrough_prompt() -> str:
    return catalog.get_playbook("grounds-walkthrough")["body"]


@mcp.prompt(name="dispatch_artisan", title="Dispatch Vetted Artisan", description="Invite a known specialist and hold Lightning escrow.")
def dispatch_artisan_prompt() -> str:
    return catalog.get_playbook("dispatch-artisan")["body"]


@mcp.prompt(name="counsel_briefing", title="Counsel Briefing", description="Assemble a counsel briefing from folio report tools.")
def counsel_briefing_prompt() -> str:
    return catalog.get_playbook("counsel-briefing")["body"]


@mcp.prompt(name="family_council_packet", title="Family Council Packet", description="Assemble a family-council operations packet from folio report tools.")
def family_council_packet_prompt() -> str:
    return catalog.get_playbook("family-council-packet")["body"]


@mcp.prompt(name="year_end_cpa_inputs", title="Year-End CPA Inputs", description="Assemble year-end CPA inputs from folio report tools.")
def year_end_cpa_inputs_prompt() -> str:
    return catalog.get_playbook("year-end-cpa-inputs")["body"]


@mcp.prompt(name="jurisdiction_obligations", title="Jurisdiction Obligations", description="Find, verify, and record a jurisdiction's reporting obligations.")
def jurisdiction_obligations_prompt() -> str:
    return catalog.get_playbook("jurisdiction-obligations")["body"]


@mcp.prompt(name="commission_for_asset", title="Commission for Asset", description="Commission TaskBooth work against a FolioSteward asset and record the payout.")
def commission_for_asset_prompt() -> str:
    return catalog.get_playbook("commission-for-asset")["body"]


@mcp.prompt(name="fund_crew_member", title="Fund Crew Member", description="Save a staff member, then fund them through Purser and peer grants.")
def fund_crew_member_prompt() -> str:
    return catalog.get_playbook("fund-crew-member")["body"]


@mcp.prompt(name="retain_ai_consultant", title="Retain AI Consultant", description="Retain an AI consultant through TaskBooth and record the payout on the folio.")
def retain_ai_consultant_prompt() -> str:
    return catalog.get_playbook("retain-ai-consultant")["body"]


async def _report_scope(npub: str, office_id: str, tool_name: str) -> tuple[Any, str]:
    store = await _ready(npub, tool_name, office_id)
    return await access.reading(runtime, store, npub, office_id, "properties")


async def _report_inputs(
    store: Any,
    owner: str,
    office_id: str,
    *,
    year: int = 0,
    month: int = 0,
    period: str = "",
    property_id: str = "",
    address: str = "",
    need_month: bool = False,
    need_year: bool = True,
) -> tuple[int, int, str]:
    year, month = reporting.resolve_year_month(
        year=year, month=month, period=period, need_month=need_month, need_year=need_year,
    )
    property_id = await reporting.resolve_property_id(
        store, owner, office_id, property_id=property_id, address=address,
    )
    return year, month, property_id


@tool
@runtime.paid_tool(LIST_FAMILY_OFFICES_UUID)
async def list_family_offices(office_id: str = "all", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Light family-office descriptors. Open one with get_family_office. office_id=all is the cross-families view.

    Pass cursor from nextCursor, or limit and offset. A list is not the full office record.
    """
    try:
        store = await _ready(npub, "list_family_offices", office_id)
        limit, offset = page_cursor(limit, offset, cursor)
        return _listed("offices", await access.list_offices(runtime, store, npub, office_id=office_id, limit=limit, offset=offset))
    except FolioError as exc:
        raise FolioError(str(exc)) from exc


@tool
@runtime.paid_tool(SAVE_FAMILY_OFFICE_UUID)
async def save_family_office(
    name: str, short: str = "", principal: str = "Principal", place: str = "",
    office_id: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a family office."""
    store = await _ready(npub, "save_family_office", office_id)
    return await access.save_office(runtime, store, npub, name=name, short=short, principal=principal, place=place, office_id=office_id)


@tool
@runtime.paid_tool(GET_FAMILY_OFFICE_UUID)
async def get_family_office(office_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Read one family office."""
    store = await _ready(npub, "get_family_office", office_id)
    return await access.get_office(runtime, store, npub, office_id)


@tool
@runtime.paid_tool(GET_BY_REF_UUID)
async def get_by_ref(ref: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Resolve a folio URI to the full record. List first, then get.

    Grammar: ``folio://office/<office_id>`` or
    ``folio://office/<office_id>/<kind>/<id>`` where kind is estate, property,
    zone, asset, staff, vendor, task, sop, sop_run, budget, expense, person, document, service_record, policy, or commission. Permission checks
    match the record's own get path. An SOP also carries ``recent_runs``, the last ten
    times it was completed, newest first.
    """
    store = await _ready(npub, "get_by_ref")
    return await access.get_by_ref(runtime, store, npub, ref)


@tool
@runtime.paid_tool(LIST_ESTATES_UUID)
async def list_estates(office_id: str = "all", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Light estate descriptors. Open one with get_by_ref. office_id=all is the cross-families view."""
    store = await _ready(npub, "list_estates", office_id)
    return _listed("estates", await access.list_collection(runtime, store, "estates", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor))


@tool
@runtime.paid_tool(SAVE_ESTATE_UUID)
async def save_estate(office_id: str, name: str, estate_id: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Create or update an estate."""
    store = await _ready(npub, "save_estate", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "estates", estate_id)
    saved = await domain.save_estate(store, owner, office_id=office_id, name=name, estate_id=estate_id)
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_PROPERTIES_UUID)
async def list_properties(
    office_id: str = "all", tags: str = "", match: str = "all",
    limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light property descriptors for navigation. Open one with get_property or get_by_ref.

    Filter by tags with match all (default) or any. ``tags`` is a comma-separated
    list or a JSON array. Each row carries id, ref, name, tags, a photo ref, town,
    one headline figure, and ``located``: whether it has a point on the map.
    Parcel, boundary, notes, location, and geometry stay on the get.
    Pass cursor from nextCursor, or limit and offset.
    """
    store = await _ready(npub, "list_properties", office_id)
    filters = {"tags": tags, "match": match} if tags or (match and match != "all") else None
    return _listed("properties", await access.list_collection(
        runtime, store, "properties", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor, filters=filters,
    ))


@tool
@runtime.paid_tool(SAVE_PROPERTY_UUID)
async def save_property(
    office_id: str, name: str, estate_id: str = "", image_ref: str = "",
    property_id: str = "", address: str = "", town: str = "", county: str = "",
    state: str = "", parcel_id: str = "", owner_name: str = "",
    acreage: float | None = None, land_use: str = "", assessed_total: float | None = None,
    assessed_land: float | None = None, assessed_improvements: float | None = None,
    assessed_year: int | None = None, deed_book: str = "", deed_page: str = "",
    estimated_value_usd: float | None = None, valuation_source: str = "",
    valuation_as_of: str = "", monthly_income_usd: float | None = None,
    monthly_carrying_cost_usd: float | None = None,
    boundary_description: str = "", notes: str = "",
    display_photo_document_id: str | None = None,
    tags: str | None = None,
    homedata_home_id: str | None = None,
    homedata_homes: list[dict[str, str]] | str | None = None,
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a property by hand. No public record is needed.

    A property saved with an address, or a parcel id and town, and no map
    location yet is located with GoodEarth (see locate_property); the outcome
    is in ``locate`` and never stops the save.

    image_ref is a photo path or URL, never a camera feed. Steward-entered
    details (address, town, county, state, parcel_id, owner_name, acreage,
    land_use, assessed_land, assessed_improvements, assessed_total,
    assessed_year, deed_book, deed_page, boundary_description, notes) are kept
    on refresh. Optional economics (estimated_value_usd, valuation_source,
    valuation_as_of, monthly_income_usd, monthly_carrying_cost_usd) stay
    unchanged when omitted on update. Blank boundary_description or notes
    leave the stored text as it is.

    display_photo_document_id names a vault image in this office that the
    caller can read. Blank clears the photo. Omit it to leave the stored photo.

    tags is a comma-separated list or JSON array of free-form labels, shown as
    #Property. Omit tags on update to keep the stored list. A new property
    with no tags starts as Property.

    homedata_home_id still links one HomeData home.id. homedata_homes is the
    full list of homes on this property, each with home_id and an optional
    label. A home may be linked to more than one property.
    """
    store = await _ready(npub, "save_property", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "properties", property_id, estate_id=estate_id or None)
    extra = {
        key: value for key, value in {
            "address": address, "town": town, "county": county, "state": state,
            "parcel_id": parcel_id, "owner_name": owner_name,
            "acreage": acreage, "land_use": land_use, "assessed_total": assessed_total,
            "assessed_land": assessed_land, "assessed_improvements": assessed_improvements,
            "assessed_year": assessed_year, "deed_book": deed_book, "deed_page": deed_page,
            "estimated_value_usd": estimated_value_usd, "valuation_source": valuation_source,
            "valuation_as_of": valuation_as_of, "monthly_income_usd": monthly_income_usd,
            "monthly_carrying_cost_usd": monthly_carrying_cost_usd,
            "boundary_description": boundary_description, "notes": notes,
        }.items() if value not in (None, "")
    }
    photo_id = property_id
    if display_photo_document_id is not None:
        photo = str(display_photo_document_id).strip()
        extra["display_photo_document_id"] = photo
        if photo:
            if not photo_id:
                raise FolioError("Save the property before attaching a display photo.")
            roles = await access.roles_in(runtime, npub, office_id)
            await vault.require_display_photo(
                store, owner, office_id=office_id, subject_ref=format_ref("property", office_id, photo_id),
                document_id=photo, caller=npub, roles=roles,
            )
    if tags is not None:
        extra["tags"] = tags
    if homedata_home_id is not None:
        extra["homedata_home_id"] = homedata_home_id
    if homedata_homes is not None:
        extra["homedata_homes"] = homedata_homes
    saved = await domain.save_property(
        store, owner, office_id=office_id, name=name, estate_id=estate_id,
        image_ref=image_ref, property_id=property_id, **extra,
    )
    prop = saved["property"]
    if not prop.get("location") and (prop.get("address") or (prop.get("parcel_id") and prop.get("town"))):
        located = await _locate(store, owner, office_id, prop["id"], npub)
        saved["property"] = located.pop("property", prop)
        saved["locate"] = located
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(GET_PROPERTY_UUID)
async def get_property(property_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Read one full property record. List first with list_properties, then get this priced detail."""
    store = await _ready(npub, "get_property")
    return await access.get_record(runtime, store, "properties", npub, property_id)


@tool
@runtime.paid_tool(DELETE_PROPERTY_UUID)
async def delete_property(property_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Delete a property. Zones, valuations, stakeholders, and bookings for that property go with it. Assets stay, unlinked."""
    store = await _ready(npub, "delete_property")
    owner, office_id = await access.owner_for_record(runtime, store, "properties", npub, property_id, write=True)
    deleted = await domain.delete_property(store, owner, property_id)
    return await access.with_roles(runtime, npub, office_id, deleted)


@tool
@runtime.paid_tool(LIST_ZONES_UUID)
async def list_zones(office_id: str = "all", property_id: str = "", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Paginated zones."""
    store = await _ready(npub, "list_zones", office_id)
    filters = {"property_id": property_id} if property_id else None
    return _listed("zones", await access.list_collection(runtime, store, "zones", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor, filters=filters))


@tool
@runtime.paid_tool(SAVE_ZONE_UUID)
async def save_zone(office_id: str, property_id: str, name: str, zone_id: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Create or update a zone."""
    store = await _ready(npub, "save_zone", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "zones", zone_id, property_id=property_id)
    return await access.with_roles(runtime, npub, office_id, await domain.save_zone(store, owner, office_id=office_id, property_id=property_id, name=name, zone_id=zone_id))


@tool
@runtime.paid_tool(LIST_ASSETS_UUID)
async def list_assets(
    office_id: str = "all", tags: str = "", match: str = "all",
    limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light asset descriptors. Open one with get_asset. Filter by tags with match all (default) or any.

    ``tags`` is a comma-separated list or a JSON array. Each row carries ``tags``. The page
    also returns ``tags_in_use`` with counts.
    """
    store = await _ready(npub, "list_assets", office_id)
    filters: dict[str, Any] = {}
    if tags:
        filters["tags"] = tags
        filters["match"] = match or "all"
    elif match and match != "all":
        filters["match"] = match
    return _listed("assets", await access.list_collection(
        runtime, store, "assets", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor,
        filters=filters or None,
    ))


@tool
@runtime.paid_tool(SAVE_ASSET_UUID)
async def save_asset(
    office_id: str, name: str, tags: str | None = None, property_id: str = "",
    image_ref: str = "", asset_id: str = "", estimated_value_usd: float | None = None,
    valuation_source: str = "", valuation_as_of: str = "", monthly_income_usd: float | None = None,
    monthly_carrying_cost_usd: float | None = None, identifiers: list[dict[str, str]] | str | None = None,
    purchased_on: str | None = None,
    purchase_price_usd: float | str | None = None, seller_vendor_id: str | None = None,
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update an asset. image_ref is a still photo reference.

    tags is a comma-separated list or JSON array of free-form labels that say what
    it is, such as Yacht, Auto, or Fine art. Give them on a new asset. Optional
    economics stay unchanged when omitted on update.

    identifiers is what tells this asset from every other: a list of
    {"kind", "value"}, where kind is vin, hin, tail_number, imo_number,
    serial_number, registration, or other. Omit it to keep what is stored;
    an empty list clears it. A VIN, hull, tail, or IMO number another asset in
    the office holds is refused, naming that asset. warnings says when a VIN
    fails its check digit. Record an owner with save_stakeholder. To add an
    asset from a photo of its title, follow the asset-from-title playbook.

    purchased_on (YYYY-MM-DD), purchase_price_usd, and seller_vendor_id (from
    save_vendor) say how it was bought. Omit any of these three to keep what
    is stored; blank clears it. Assets that belong together, such as a tractor
    and its implements, share a tag.
    To add a machine and its implements from a sales agreement, follow the
    equipment-from-sales-agreement playbook.
    """
    store = await _ready(npub, "save_asset", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "assets", asset_id, property_id=property_id or None)
    extra = {
        key: value for key, value in {
            "estimated_value_usd": estimated_value_usd, "valuation_source": valuation_source,
            "valuation_as_of": valuation_as_of, "monthly_income_usd": monthly_income_usd,
            "monthly_carrying_cost_usd": monthly_carrying_cost_usd,
        }.items() if value not in (None, "")
    }
    if tags is not None:
        extra["tags"] = tags
    if identifiers is not None:
        extra["identifiers"] = identifiers
    extra.update({
        key: value for key, value in {
            "purchased_on": purchased_on,
            "purchase_price_usd": purchase_price_usd, "seller_vendor_id": seller_vendor_id,
        }.items() if value is not None
    })
    saved = await domain.save_asset(
        store, owner, office_id=office_id, name=name,
        property_id=property_id, image_ref=image_ref, asset_id=asset_id, **extra,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(GET_ASSET_UUID)
async def get_asset(asset_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Read one full asset record, with its last service, latest odometer or hour reading, and the policies in force. List first with list_assets, then get this priced detail."""
    store = await _ready(npub, "get_asset")
    return await access.get_record(runtime, store, "assets", npub, asset_id)


@tool
@runtime.paid_tool(LIST_VALUATIONS_UUID)
async def list_valuations(
    office_id: str = "all", subject_ref: str = "", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light valuation descriptors. Open the subject with get_property, get_asset, or get_by_ref."""
    store = await _ready(npub, "list_valuations", office_id)
    if office_id and office_id != "all":
        seen, owner = await access.reading(runtime, store, npub, office_id, "valuations")
        page = await domain.list_valuations(
            seen, owner, office_id=office_id, subject_ref=subject_ref, limit=limit, offset=offset,
        )
        return _listed("valuations", await access.with_roles(runtime, npub, office_id, page, row_kind="valuations"))
    return _listed("valuations", await access.list_collection(
        runtime, store, "valuations", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor,
        filters={"subject_ref": subject_ref} if subject_ref else None,
    ))


@tool
@runtime.paid_tool(RECORD_VALUATION_UUID)
async def record_valuation(
    office_id: str, subject_ref: str, value_usd: float, kind: str, source: str = "",
    as_of: str = "", notes: str = "", valuation_id: str = "", condition: str = "",
    usage_reading: float | None = None, usage_unit: str = "", low_usd: float | None = None,
    high_usd: float | None = None, comparables: list[dict[str, Any]] | str | None = None, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Record a valuation in the history of a property or asset.

    kind is retail_comp, market_estimate (a price guide), appraisal, assessed,
    purchase, or insured. condition is excellent, very_good, good, fair, or
    poor. usage_reading with usage_unit (miles, km, or hours) is the odometer
    or hour meter the value assumes. low_usd and high_usd bound the value.
    comparables are up to 12 sales or listings the value rests on, each with
    label, price_usd, and basis (sold, or asking for a listing that has not
    sold), and when known on (YYYY-MM-DD), detail, source, and an https url.
    The value shown on the asset itself is estimated_value_usd on save_asset.
    To value a house or land, follow the property-valuation playbook; for a
    vehicle, vehicle-valuation; for a tractor or other equipment,
    equipment-valuation.
    """
    store = await _ready(npub, "record_valuation", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "valuations", valuation_id, subject_ref=subject_ref)
    saved = await domain.record_valuation(
        store, owner, office_id=office_id, subject_ref=subject_ref, value_usd=value_usd,
        kind=kind, source=source, as_of=as_of, notes=notes, valuation_id=valuation_id,
        condition=condition, usage_reading=usage_reading, usage_unit=usage_unit, low_usd=low_usd, high_usd=high_usd,
        comparables=comparables,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_STAKEHOLDERS_UUID)
async def list_stakeholders(
    office_id: str = "all", subject_ref: str = "", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light stakeholder descriptors. subject_ref is a property or asset folio URI."""
    store = await _ready(npub, "list_stakeholders", office_id)
    if office_id and office_id != "all":
        seen, owner = await access.reading(runtime, store, npub, office_id, "stakeholders")
        page = await domain.list_stakeholders(
            seen, owner, office_id=office_id, subject_ref=subject_ref, limit=limit, offset=offset,
        )
        return _listed("stakeholders", await access.with_roles(runtime, npub, office_id, page, row_kind="stakeholders"))
    return _listed("stakeholders", await access.list_collection(
        runtime, store, "stakeholders", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor,
        filters={"subject_ref": subject_ref} if subject_ref else None,
    ))


@tool
@runtime.paid_tool(SAVE_STAKEHOLDER_UUID)
async def save_stakeholder(
    office_id: str, subject_ref: str, name: str, role: str, person_id: str = "",
    stakeholder_npub: str = "", ownership_pct: float | None = None, status: str = "active",
    notes: str = "", stakeholder_id: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a stakeholder. ownership_pct is 0 to 100 when given."""
    store = await _ready(npub, "save_stakeholder", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "stakeholders", stakeholder_id, subject_ref=subject_ref)
    saved = await domain.save_stakeholder(
        store, owner, office_id=office_id, subject_ref=subject_ref, name=name, role=role,
        person_id=person_id, stakeholder_npub=stakeholder_npub, ownership_pct=ownership_pct,
        status=status, notes=notes, stakeholder_id=stakeholder_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_BOOKINGS_UUID)
async def list_bookings(
    office_id: str = "all", subject_ref: str = "", asset_id: str = "",
    starts_on: str = "", ends_on: str = "", status: str = "", timezone: str = "",
    limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light booking descriptors. Filter by asset, subject, status, and date range."""
    store = await _ready(npub, "list_bookings", office_id)
    if office_id and office_id != "all":
        seen, owner = await access.reading(runtime, store, npub, office_id, "bookings")
        page = await bookings.list_bookings(
            seen, owner, office_id=office_id, subject_ref=subject_ref, asset_id=asset_id,
            starts_on=starts_on, ends_on=ends_on, status=status, timezone=timezone,
            limit=limit, offset=offset, cursor=cursor,
        )
        return _listed("bookings", await access.with_roles(runtime, npub, office_id, page, row_kind="bookings"))
    gathered: list[dict[str, Any]] = []
    for office, mine in await access.member_reaches(runtime, store, npub):
        seen, skip_office = mine.view(), 0
        while True:
            page = await bookings.list_bookings(
                seen, mine.owner, office_id=office["id"], subject_ref=subject_ref, asset_id=asset_id,
                starts_on=starts_on, ends_on=ends_on, status=status, timezone=timezone,
                limit=MAX_PAGE, offset=skip_office,
            )
            gathered.extend({**row, "your_roles": office["your_roles"]} for row in page["rows"])
            skip_office += len(page["rows"])
            if skip_office >= int(page["total"]) or not page["rows"]:
                break
    size, skip = page_cursor(limit, offset, cursor)
    return _listed("bookings", {
        "success": True, "total": len(gathered), "limit": size, "offset": skip,
        "rows": gathered[skip : skip + size], "your_roles": [],
    })


@tool
@runtime.paid_tool(GET_BOOKING_UUID)
async def get_booking(booking_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Read one full booking. List first with list_bookings."""
    store = await _ready(npub, "get_booking")
    row = await store.find_row("bookings", booking_id)
    office_id = str(row.get("office_id") or "")
    mine = await access.reach(runtime, store, npub, office_id)
    await mine.require(Level.VIEW, "bookings", row)
    found = await bookings.get_booking(store, mine.owner, booking_id)
    return await access.with_roles(runtime, npub, office_id, found, row_kind="bookings")


@tool
@runtime.paid_tool(REQUEST_BOOKING_UUID)
async def request_booking(
    office_id: str, starts_on: str, ends_on: str, holder_name: str = "",
    subject_ref: str = "", asset_id: str = "", holder_person_id: str = "",
    booked_for_npub: str = "", timezone: str = "", purpose: str = "", notes: str = "",
    kind: str = "", zone_ids: list[str] | None = None, guests: list[str] | None = None,
    co_holder_ids: list[str] | None = None, confirm: bool = False, override: bool = False, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Request use of an asset you may use, for yourself or someone else who may. A confirmed overlap or maintenance window is refused and named.

    zone_ids books only those zones of a property, such as its guest rooms; list them with list_zones. Without it
    the booking is for the property as a whole. A room and the whole may be booked for the same days. The same room
    twice, or the whole twice, may not. kind is family_stay, guest, charter, residence, maintenance_hold or blackout.
    residence is for the people who live there, and upkeep never conflicts with it. The last two, on the whole
    property, close every room. co_holder_ids are the rolodex ids of people who share the booking with its holder.
    guests names the people who come along."""
    store = await _ready(npub, "request_booking", office_id)
    mine = await access.reach(runtime, store, npub, office_id)
    wanted = bookings.subject_of(office_id, asset_id, subject_ref)
    await mine.require(Level.USE, "bookings", {"subject_ref": wanted})
    can_confirm = await mine.level("bookings", {"subject_ref": wanted}) >= Level.MANAGE
    if not (override and can_confirm):
        await access.refuse_holder(runtime, store, mine, wanted, booked_for_npub, holder_person_id, *(co_holder_ids or []))
    saved = await bookings.request_booking(
        store, mine.owner, office_id=office_id, created_by=npub, subject_ref=subject_ref,
        asset_id=asset_id, starts_on=starts_on, ends_on=ends_on, holder_name=holder_name,
        holder_person_id=holder_person_id, booked_for_npub=booked_for_npub, timezone=timezone,
        purpose=purpose, notes=notes, kind=kind, zone_ids=zone_ids, guests=guests, co_holder_ids=co_holder_ids, confirm=confirm, can_confirm=can_confirm,
        override=override,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(UPDATE_BOOKING_UUID)
async def update_booking(
    booking_id: str, starts_on: str = "", ends_on: str = "", holder_name: str = "",
    holder_person_id: str = "", booked_for_npub: str = "", timezone: str = "",
    purpose: str = "", notes: str = "", kind: str = "", zone_ids: list[str] | None = None,
    guests: list[str] | None = None, co_holder_ids: list[str] | None = None, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Update a booking. Someone who may use the asset may change their own request. Someone who manages it may change any.

    zone_ids, guests and co_holder_ids replace what is held. Leave one out to keep it. An empty zone_ids books the
    property as a whole."""
    store = await _ready(npub, "update_booking")
    row = await store.find_row("bookings", booking_id)
    office_id = str(row.get("office_id") or "")
    mine = await access.reach(runtime, store, npub, office_id)
    await mine.require(Level.USE, "bookings", row)
    await access.refuse_holder(runtime, store, mine, str(row.get("subject_ref") or ""), booked_for_npub, holder_person_id, *(co_holder_ids or []))
    saved = await bookings.update_booking(
        store, mine.owner, booking_id=booking_id, caller=npub,
        can_manage=await mine.level("bookings", row) >= Level.MANAGE,
        starts_on=starts_on, ends_on=ends_on, holder_name=holder_name,
        holder_person_id=holder_person_id, booked_for_npub=booked_for_npub,
        timezone=timezone, purpose=purpose if purpose else None, notes=notes if notes else None,
        kind=kind, zone_ids=zone_ids, guests=guests, co_holder_ids=co_holder_ids,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(CANCEL_BOOKING_UUID)
async def cancel_booking(booking_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Cancel a booking. Anyone may cancel their own. Someone who manages the asset may cancel any."""
    store = await _ready(npub, "cancel_booking")
    row = await store.find_row("bookings", booking_id)
    office_id = str(row.get("office_id") or "")
    mine = await access.reach(runtime, store, npub, office_id)
    if not mine.groups:
        raise mine.refuse(Level.VIEW, "bookings")
    saved = await bookings.cancel_booking(
        store, mine.owner, booking_id=booking_id, caller=npub,
        can_manage=await mine.level("bookings", row) >= Level.MANAGE,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(CONFIRM_BOOKING_UUID)
async def confirm_booking(booking_id: str, override: bool = False, npub: PatronNpub = "") -> dict[str, Any]:
    """Confirm a requested booking, for someone who manages the asset. An overlap is refused. A maintenance window, or a person who may not use the asset, is refused unless override."""
    store = await _ready(npub, "confirm_booking")
    row = await store.find_row("bookings", booking_id)
    office_id = str(row.get("office_id") or "")
    mine = await access.reach(runtime, store, npub, office_id)
    await mine.require(Level.MANAGE, "bookings", row)
    if not override:
        await access.refuse_holder(
            runtime, store, mine, str(row.get("subject_ref") or ""),
            str(row.get("booked_for_npub") or ""), str(row.get("holder_person_id") or ""),
            *(row.get("co_holder_ids") or []),
        )
    saved = await bookings.confirm_booking(store, mine.owner, booking_id=booking_id, override=override)
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_ROLODEX_UUID)
async def list_rolodex(
    office_id: str = "all", category: str = "", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light rolodex descriptors. Open one with get_by_ref. Categories include accountant, lawyer, bank, family_poa, decision_maker, clergy, vendor, owner, family."""
    store = await _ready(npub, "list_rolodex", office_id)
    filters = {"category": category} if category else None
    return _listed("rolodex", await access.list_collection(runtime, store, "rolodex", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor, filters=filters))


@tool
@runtime.paid_tool(SAVE_ROLODEX_UUID)
async def save_rolodex(
    office_id: str, category: str, name: str, contact_npub: str, role: str | None = None,
    nip05: str | None = None, notes: str | None = None, custom_fields: str | None = None, entry_id: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a rolodex entry. Email and phone are optional custom fields, never required. With entry_id, a role, nip05, notes, or custom_fields you omit keeps what is stored."""
    store = await _ready(npub, "save_rolodex", office_id)
    if not str(contact_npub or "").strip():
        raise FolioError("contact npub must be a Nostr npub")
    owner = await access.owner_for_save(runtime, store, npub, office_id, "rolodex", entry_id)
    saved = await domain.save_rolodex(
        store, owner, office_id=office_id, category=category, name=name, contact_npub=contact_npub,
        role=role, nip05=nip05, notes=notes, custom_fields=custom_fields, entry_id=entry_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(DELETE_ROLODEX_UUID)
async def delete_rolodex(entry_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Delete a rolodex entry."""
    store = await _ready(npub, "delete_rolodex")
    owner, _office_id = await access.owner_for_record(runtime, store, "rolodex", npub, entry_id, write=True)
    deleted = await store.delete("rolodex", owner, entry_id)
    return {"success": deleted, "entry_id": entry_id}


@tool
@runtime.paid_tool(LIST_GOVERNANCE_UUID)
async def list_governance(office_id: str = "all", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Paginated POA holders and decision-makers."""
    store = await _ready(npub, "list_governance", office_id)
    return _listed("governance", await access.list_collection(runtime, store, "governance", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor))


@tool
@runtime.paid_tool(SAVE_GOVERNANCE_UUID)
async def save_governance(
    office_id: str, name: str, seat: str = "", member_npub: str = "", poa: str = "",
    poa_status: str = "", authority: str = "", decision_maker: bool = False,
    seat_id: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Record who holds POA and who has decision-making responsibility."""
    store = await _ready(npub, "save_governance", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "governance", seat_id)
    saved = await domain.save_governance(
        store, owner, office_id=office_id, name=name, seat=seat, member_npub=member_npub,
        poa=poa, poa_status=poa_status, authority=authority, decision_maker=decision_maker, seat_id=seat_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_DECISIONS_UUID)
async def list_decisions(
    office_id: str = "all", status: str = "", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light decision descriptors. Open one with get_decision."""
    store = await _ready(npub, "list_decisions", office_id)
    filters = {"status": status} if status else None
    return _listed("decisions", await access.list_collection(runtime, store, "decisions", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor, filters=filters))


@tool
@runtime.paid_tool(SAVE_DECISION_UUID)
async def save_decision(
    office_id: str, title: str = "", question: str = "", decider_npub: str = "", matter: str | None = None,
    options: str = "", requested_by: str = "", decider_id: str = "", urgency: str = "",
    due: str | None = None, delivery: str = "", decision_id: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a question for someone to decide. It is not sent until request_decision.

    A new one needs title, question, and who decides: decider_id (a directory or crew record
    that has an npub) or decider_npub. options is a comma list; it starts as Approve, Decline,
    Defer. With decision_id, a field you omit keeps what is stored, and "" clears matter or due.
    Once asked, only matter, urgency, and due can change. Once answered or withdrawn, nothing can.
    """
    store = await _ready(npub, "save_decision", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "decisions", decision_id)
    saved = await domain.save_decision(
        store, owner, office_id=office_id, title=title, question=question, decider_npub=decider_npub,
        matter=matter, options=options, requested_by=requested_by or npub, decider_id=decider_id,
        urgency=urgency, due=due, delivery=delivery, decision_id=decision_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(GET_DECISION_UUID)
async def get_decision(decision_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Read one decision, including signed response event id when present."""
    store = await _ready(npub, "get_decision")
    return await access.get_record(runtime, store, "decisions", npub, decision_id)


@tool
@runtime.paid_tool(REQUEST_DECISION_UUID)
async def request_decision(decision_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Deliver a pending decision to the decider over Secure Courier. Pricing Studio Watch sees the approval tag."""
    store = await _ready(npub, "request_decision")
    owner, office_id = await access.owner_for_record(runtime, store, "decisions", npub, decision_id, write=True)
    courier = await get_courier(runtime)
    return await access.with_roles(runtime, npub, office_id, await domain.request_decision(store, courier, owner, decision_id))


@tool
@runtime.paid_tool(COLLECT_DECISION_UUID)
async def collect_decision(
    decision_id: str, signed_event: dict[str, Any] | str | None = None, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Collect the decider's signed answer. Do not ask the decider to reply in chat.

    Leave signed_event out to look for their Secure Courier reply. The web app passes one when
    the decider answers there: a Nostr event of kind 24244, signed by the decider, whose content
    is JSON with request_id (the decision_id), question, choice, and note.
    """
    store = await _ready(npub, "collect_decision")
    owner, office_id = await access.owner_for_record(runtime, store, "decisions", npub, decision_id, write=False)
    courier = await get_courier(runtime)
    return await access.with_roles(runtime, npub, office_id, await domain.collect_decision(store, courier, owner, decision_id, signed_event))


@tool
@runtime.paid_tool(WITHDRAW_DECISION_UUID)
async def withdraw_decision(decision_id: str, note: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Withdraw a pending decision."""
    store = await _ready(npub, "withdraw_decision")
    owner, office_id = await access.owner_for_record(runtime, store, "decisions", npub, decision_id, write=True)
    return await access.with_roles(runtime, npub, office_id, await domain.withdraw_decision(store, owner, decision_id, note))


@tool
@runtime.paid_tool(DELETE_DECISION_UUID)
async def delete_decision(decision_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Delete a decision and its recorded answer. To keep the record, use withdraw_decision."""
    store = await _ready(npub, "delete_decision")
    owner, office_id = await access.owner_for_record(runtime, store, "decisions", npub, decision_id, write=True)
    return await access.with_roles(runtime, npub, office_id, await domain.delete_decision(store, owner, decision_id))


@tool
@runtime.paid_tool(LIST_STAFF_UUID)
async def list_staff(office_id: str = "all", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Paginated staff roster."""
    store = await _ready(npub, "list_staff", office_id)
    return _listed("staff", await access.list_collection(runtime, store, "staff", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor))


async def _leave_crew(store: Any, owner: str, office_id: str, member_npub: str) -> None:
    """Take back the crew seat of someone no staff record names any more."""
    if all(row.get("npub") != member_npub for row in await rows_of(store, "staff", owner, office_id)):
        await teams.unseat(runtime, office_id, "crew", member_npub)


@tool
@runtime.paid_tool(SAVE_STAFF_UUID)
async def save_staff(
    office_id: str, name: str, staff_npub: str, role: str | None = None, status: str | None = None,
    notes: str | None = None, custom_fields: str | None = None, staff_id: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a staff member. With staff_id, a role, status, notes, or custom_fields you omit keeps what is stored."""
    store = await _ready(npub, "save_staff", office_id)
    owner = await access.owner_for_office_write(runtime, store, npub, office_id)
    crew_id = teams.team_id(office_id, "crew")
    was = next((row["npub"] for row in await rows_of(store, "staff", owner, office_id) if row["id"] == staff_id), "")
    await teams.seat_member(runtime, office_id, owner, "crew", staff_npub, role="staff")
    saved = await domain.save_staff(
        store, owner, office_id=office_id, name=name, staff_npub=staff_npub, role=role,
        status=status, notes=notes, custom_fields=custom_fields, staff_id=staff_id,
        team_id=crew_id, member_npub=staff_npub,
    )
    await _leave_crew(store, owner, office_id, was)
    saved["staff"] = await teams.resolve_staff_membership(runtime, office_id, saved["staff"])
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(DELETE_STAFF_UUID)
async def delete_staff(staff_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Delete a staff member, and take back the crew seat that came with the record."""
    store = await _ready(npub, "delete_staff")
    owner = await access.owner_for_office_write(
        runtime, store, npub, str((await store.find_row("staff", staff_id)).get("office_id") or ""),
    )
    row = await store.get_row("staff", owner, staff_id)
    deleted = await store.delete("staff", owner, staff_id)
    await _leave_crew(store, owner, str(row["office_id"]), str(row.get("npub") or ""))
    return {"success": deleted, "staff_id": staff_id}


@tool
@runtime.paid_tool(LIST_TASKS_UUID)
async def list_tasks(
    office_id: str = "all", status: str = "", subject_ref: str = "", assignee_ref: str = "", crew: str = "",
    limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light Task descriptors: who does what, to which asset or place, by when.

    ``crew`` is the crew's name as the Tasks spell it. Open one with get_by_ref for its description.
    """
    store = await _ready(npub, "list_tasks", office_id)
    filters = {"status": status, "subject_ref": subject_ref, "assignee_ref": assignee_ref, "crew": crew}
    return _listed("tasks", await access.list_collection(runtime, store, "tasks", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor, filters=filters))


@tool
@runtime.paid_tool(SAVE_TASK_UUID)
async def save_task(
    office_id: str, title: str = "", subject_ref: str | None = None, subject: str | None = None,
    assignee_ref: str | None = None, assignee: str | None = None, priority: str | None = None,
    status: str | None = None, due: str | None = None, completed_on: str | None = None,
    sop_id: str | None = None, description: str | None = None, crew: str | None = None,
    estimated_hours: float | None = None, task_id: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a Task: work for someone to do, on an asset or a place, by a date.

    A new one needs only title. ``subject_ref`` is the ref of the asset, property, zone, or
    estate the work is on, and ``assignee_ref`` the ref of the staff member, person, or vendor
    who does it. Pass ``subject`` or ``assignee`` instead for a name with no record here.
    status is open, assigned, in_progress, waiting, or done. Leave it out on a new
    Task, or when you change who does it, and it is assigned with an assignee and open without. Done sets ``completed_on`` to
    today unless you give the day. priority is high, medium, or low. ``sop_id`` cites the SOP to
    follow. ``description`` says what to do and where on the place, for a job with no SOP or
    with something particular to this time. ``crew`` names the crew whose work it is, such as
    Grounds Crew, whether or not one person has it yet. ``estimated_hours`` is the labor
    expected, in hours: 0.5 is half an hour, and 0 clears it.
    With task_id, a field you omit keeps what is stored, and "" clears it.
    The person a Task is assigned to may move it along: pass only task_id with status or completed_on.
    """
    store = await _ready(npub, "save_task", office_id)
    moves_only = bool(task_id) and not title and all(
        value is None for value in (subject_ref, subject, assignee_ref, assignee, priority, due, sop_id, description, crew, estimated_hours)
    )
    if moves_only:
        owner, held_in = await access.owner_for_record(runtime, store, "tasks", npub, task_id, write=True, level=Level.USE)
        if held_in != office_id:
            raise FolioError("task_id must belong to this office")
    else:
        owner = await access.owner_for_save(runtime, store, npub, office_id, "tasks", task_id, subject_ref=subject_ref)
    saved = await domain.save_task(
        store, owner, office_id=office_id, title=title, subject_ref=subject_ref, subject=subject,
        assignee_ref=assignee_ref, assignee=assignee, priority=priority, status=status, due=due,
        completed_on=completed_on, sop_id=sop_id, description=description, crew=crew,
        estimated_hours=estimated_hours, task_id=task_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_VENDORS_UUID)
async def list_vendors(office_id: str = "all", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Paginated vendors."""
    store = await _ready(npub, "list_vendors", office_id)
    return _listed("vendors", await access.list_collection(runtime, store, "vendors", npub, office_id=office_id, limit=limit, offset=offset, cursor=cursor))


@tool
@runtime.paid_tool(SAVE_VENDOR_UUID)
async def save_vendor(
    office_id: str, name: str, craft: str = "", vendor_npub: str = "", notes: str = "",
    custom_fields: str = "", vendor_id: str = "", w9_status: str = "", entity_type: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a vendor. w9_status and entity_type are first-class fields."""
    store = await _ready(npub, "save_vendor", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "vendors", vendor_id)
    saved = await domain.save_vendor(
        store, owner, office_id=office_id, name=name, craft=craft, vendor_npub=vendor_npub,
        notes=notes, custom_fields=custom_fields, vendor_id=vendor_id,
        w9_status=w9_status, entity_type=entity_type,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(RECORD_VENDOR_PAYMENT_UUID)
async def record_vendor_payment(
    office_id: str, vendor_id: str, receipt: dict[str, Any] | str, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Record a vendor payment receipt.

    Receipt fields: sats, payment_hash, paid_at, payer, payee, refs, source
    (for example ``taskbooth:<task_id>``), and an optional note. A TaskBooth
    receipt row ``{kind, sats, payment_hash, paid_at, payer, payee, refs}`` is
    accepted; pass ``source`` as ``taskbooth:<task_id>``. Idempotent on
    payment_hash. Writes the payment to the vendor history and to the history
    of any assets the refs name. FolioSteward prepares inputs only; the CPA
    decides treatment.
    """
    store = await _ready(npub, "record_vendor_payment", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "vendors", vendor_id)
    saved = await payments.record_vendor_payment(
        store, owner, office_id=office_id, vendor_id=vendor_id, receipt=receipt,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_PLAYBOOKS_UUID)
async def list_playbooks(limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """List this server's skills: how-to guides and playbooks for agents, each a SKILL.md.

    Use it to find help on how to do something here. Each row has an id, a title, and a
    summary. Open one with get_playbook. For someone new, skip the list and open
    get-started. Free, with no sign-in. The same files are skill:// resources (MCP Skills
    extension, SEP-2640). Use these and not a copy from GitHub or the web.
    """
    if npub:
        store = await get_store(runtime)
        await store.log_call(npub, "list_playbooks")
    limit, offset = page_cursor(limit, offset, cursor)
    return _listed("playbooks", catalog.list_playbooks(limit=limit, offset=offset))


@tool
@runtime.paid_tool(GET_PLAYBOOK_UUID)
async def get_playbook(playbook_id: str = catalog.FIRST, npub: PatronNpub = "") -> dict[str, Any]:
    """Open one skill, how-to guide, or playbook and read its whole SKILL.md text.

    Start here for help. With no playbook_id it opens get-started, the welcome guide for
    someone new who asks "what can I say?", "how do I start?", or "what is an SOP?". That
    guide names the others: care-for-boats, care-for-horses, and one for each kind of
    possession, ready-for-an-emergency, asset-from-title, sop-from-description, and more.
    Free, with no sign-in. The same text is at skill://<playbook_id>/SKILL.md (MCP Skills
    extension, SEP-2640). Use this and not a copy from GitHub or the web.
    """
    if npub:
        store = await get_store(runtime)
        await store.log_call(npub, "get_playbook")
    return catalog.get_playbook(playbook_id)


@tool
@runtime.paid_tool(FIELDDATA_CONNECT_UUID)
async def fielddata_connect(npub: PatronNpub = "") -> dict[str, Any]:
    """Send the Nostr message that lets FolioSteward read your FieldData stations."""
    await _ready(npub, "fielddata_connect")
    return {"success": True, **await _fielddata().connect(npub)}


@tool
@runtime.paid_tool(FIELDDATA_CONNECT_FINISH_UUID)
async def fielddata_connect_finish(phrase: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Collect your reply to the FieldData message. Call it once, after you have replied."""
    await _ready(npub, "fielddata_connect_finish")
    await _fielddata().finish_connect(npub, phrase)
    return {"success": True}


@tool
@runtime.paid_tool(FIELDDATA_STATIONS_UUID)
async def fielddata_stations(limit: int = 20, offset: int = 0, npub: PatronNpub = "") -> dict[str, Any]:
    """Paginated FieldData stations this patron tracks."""
    await _ready(npub, "fielddata_stations")
    answer = await _fielddata().call(npub, "list_stations")
    stations = answer.get("stations") or []
    size = max(1, min(int(limit), 100))
    skip = max(0, int(offset))
    page = stations[skip : skip + size]
    return {"success": True, "total": len(stations), "limit": size, "offset": skip, "rows": page}


@tool
@runtime.paid_tool(LINK_PROPERTY_STATION_UUID)
async def link_property_station(
    property_id: str, station_id: str, station_name: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Link a property to a FieldData station."""
    store = await _ready(npub, "link_property_station")
    owner, office_id = await access.owner_for_record(runtime, store, "properties", npub, property_id, write=True)
    return await access.with_roles(runtime, npub, office_id, await domain.link_station(store, owner, property_id, station_id, station_name))


@tool
@runtime.paid_tool(PROPERTY_WEATHER_UUID)
async def property_weather(property_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Current onsite weather for a property from its linked FieldData station."""
    store = await _ready(npub, "property_weather")
    try:
        owner, office_id = await access.owner_for_record(runtime, store, "properties", npub, property_id, write=False)
        goodearth = await _office_goodearth(store, owner, office_id)
        weather = await domain.property_weather(
            store, _fielddata(), owner, property_id, goodearth=goodearth, caller=npub,
        )
        return await access.with_roles(runtime, npub, office_id, weather)
    except FolioError as exc:
        code = str(getattr(exc, "code", "") or "")
        if not code:
            text = str(exc)
            if "GoodEarth" in text or "Connect GoodEarth" in text:
                code = "goodearth_connect" if "Connect GoodEarth" in text else "goodearth_unavailable"
            else:
                code = "fielddata_unavailable"
        return {"success": False, "error": str(exc), "error_code": code}


@tool
@runtime.paid_tool(LIST_CALL_LOG_UUID)
async def list_call_log(limit: int = 20, offset: int = 0, npub: PatronNpub = "") -> dict[str, Any]:
    """Paginated call log for the calling npub."""
    store = await _ready(npub, "list_call_log")
    return await store.list_rows("call_log", npub, limit=limit, offset=offset)


@tool
@runtime.paid_tool(LIST_PARCEL_SOURCES_UUID)
async def list_parcel_sources(limit: int = 20, offset: int = 0, npub: PatronNpub = "") -> dict[str, Any]:
    """Paginated public parcel sources this lookup can query."""
    if npub:
        store = await get_store(runtime)
        await store.log_call(npub, "list_parcel_sources")
    return domain.parcel_sources_page(limit=limit, offset=offset)


@tool
@runtime.paid_tool(LOOKUP_PARCEL_UUID)
async def lookup_parcel(
    description: str, state: str = "", limit: int = 20, offset: int = 0, office_id: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Find public parcel records from a street address, SPAN/APN, or owner plus town.

    Returns candidates with values, WGS84 geometry, and provenance. Ambiguous
    and not-found results are named outcomes, not raw upstream JSON. With
    office_id, the office's linked GoodEarth answers.
    """
    store = await _ready(npub, "lookup_parcel", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "properties") if office_id else npub
    try:
        goodearth = await _office_goodearth(store, owner, office_id)
    except FolioError as exc:
        return _parcel_fault(exc)
    return await domain.lookup_public_parcel(
        goodearth, npub, description, limit=limit, offset=offset, state=state, store=store,
    )


@tool
@runtime.paid_tool(SAVE_PROPERTY_FROM_PARCEL_UUID)
async def save_property_from_parcel(
    office_id: str, source_id: str, record_id: str, estate_id: str = "",
    name: str = "", property_id: str = "",
    estimated_value_usd: float | None = None, valuation_source: str = "",
    valuation_as_of: str = "", monthly_income_usd: float | None = None,
    monthly_carrying_cost_usd: float | None = None,
    assessed_land: float | None = None, assessed_improvements: float | None = None,
    boundary_description: str = "", notes: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a property from a chosen public parcel candidate.

    Stores geometry and provenance. After saving, goodearth_offer asks whether
    to create a GoodEarth plot; that plot is never created automatically.
    Optional economics, assessed_land, assessed_improvements,
    boundary_description, and notes stay unchanged when omitted on update.
    """
    store = await _ready(npub, "save_property_from_parcel", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "properties", property_id, estate_id=estate_id or None)
    extra = {
        key: value for key, value in {
            "estimated_value_usd": estimated_value_usd, "valuation_source": valuation_source,
            "valuation_as_of": valuation_as_of, "monthly_income_usd": monthly_income_usd,
            "monthly_carrying_cost_usd": monthly_carrying_cost_usd,
            "assessed_land": assessed_land, "assessed_improvements": assessed_improvements,
            "boundary_description": boundary_description, "notes": notes,
        }.items() if value not in (None, "")
    }
    try:
        saved = await domain.save_property_from_parcel(
            store, owner, await _office_goodearth(store, owner, office_id), npub, office_id=office_id, source_id=source_id, record_id=record_id,
            estate_id=estate_id, name=name, property_id=property_id, **extra,
        )
    except FolioError as exc:
        return _parcel_fault(exc)
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(REFRESH_PROPERTY_RECORD_UUID)
async def refresh_property_record(property_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Refresh public-record values. Steward-entered fields stay as the steward left them."""
    store = await _ready(npub, "refresh_property_record")
    owner, office_id = await access.owner_for_record(runtime, store, "properties", npub, property_id, write=True)
    try:
        goodearth = await _office_goodearth(store, owner, office_id)
        refreshed = await domain.refresh_property_record(store, owner, property_id, goodearth, npub)
    except FolioError as exc:
        return _parcel_fault(exc)
    return await access.with_roles(runtime, npub, office_id, refreshed)


@tool
@runtime.paid_tool(GOODEARTH_CONNECT_UUID)
async def goodearth_connect(office_id: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Send the Nostr message that lets FolioSteward use GoodEarth as you: parcels, locating, plots.

    With office_id, it connects you to the GoodEarth that office links.
    """
    store = await _ready(npub, "goodearth_connect", office_id)
    return {"success": True, **await (await _caller_goodearth(store, npub, office_id)).connect(npub)}


@tool
@runtime.paid_tool(GOODEARTH_CONNECT_FINISH_UUID)
async def goodearth_connect_finish(phrase: str, office_id: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Collect your reply to the GoodEarth message. Call it once, after you have replied."""
    store = await _ready(npub, "goodearth_connect_finish", office_id)
    await (await _caller_goodearth(store, npub, office_id)).finish_connect(npub, phrase)
    return {"success": True}


@tool
@runtime.paid_tool(CREATE_GOODEARTH_PLOT_UUID)
async def create_goodearth_plot(property_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Create a GoodEarth plot from this property's parcel boundary. Explicit steward action."""
    store = await _ready(npub, "create_goodearth_plot")
    try:
        owner, office_id = await access.owner_for_record(runtime, store, "properties", npub, property_id, write=True)
        goodearth = await _office_goodearth(store, owner, office_id)
        return await access.with_roles(runtime, npub, office_id, await domain.create_goodearth_plot(store, goodearth, owner, property_id))
    except FolioError as exc:
        return {"success": False, "error": str(exc), "error_code": "goodearth_unavailable"}


@tool
@runtime.paid_tool(LIST_GOODEARTH_PLOTS_UUID)
async def list_goodearth_plots(
    office_id: str = "", limit: int = 20, offset: int = 0, npub: PatronNpub = "",
) -> dict[str, Any]:
    """One page of GoodEarth plots this caller has saved, for linking an existing plot to a property."""
    store = await _ready(npub, "list_goodearth_plots", office_id)
    try:
        goodearth = await _caller_goodearth(store, npub, office_id)
    except FolioError as exc:
        return {"success": False, "error": str(exc), "error_code": getattr(exc, "code", "") or "goodearth_unavailable"}
    return await domain.list_goodearth_plots(goodearth, npub, limit=limit, offset=offset)


@tool
@runtime.paid_tool(LINK_GOODEARTH_PLOT_UUID)
async def link_goodearth_plot(
    office_id: str, property_id: str, goodearth_plot_id: str, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Link a property to an existing GoodEarth plot. Blank goodearth_plot_id clears the link.

    When the plot already names a FieldData station, that station is stored on
    the property. Missing station metadata never stops the link.
    """
    store = await _ready(npub, "link_goodearth_plot", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "properties", property_id)
    try:
        goodearth = await _office_goodearth(store, owner, office_id)
        saved = await domain.link_goodearth_plot(
            store, goodearth, owner, npub,
            office_id=office_id, property_id=property_id, goodearth_plot_id=goodearth_plot_id,
        )
    except FolioError as exc:
        code = str(getattr(exc, "code", "") or "")
        if code in {"goodearth_connect", "goodearth_unavailable"} or "GoodEarth" in str(exc):
            return {"success": False, "error": str(exc), "error_code": code or "goodearth_unavailable"}
        raise
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LOCATE_ADDRESS_UUID)
async def locate_address(address: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Find a street address with the US Census geocoder. Does not call GoodEarth."""
    await _ready(npub, "locate_address")
    try:
        return await geocode_address(address)
    except FolioError as exc:
        return {"success": False, "error": str(exc), "error_code": "address_unavailable"}


@tool
@runtime.paid_tool(SAVE_USER_DRAWN_BOUNDARY_UUID)
async def save_user_drawn_boundary(
    office_id: str, name: str, geometry: dict[str, Any], estate_id: str = "",
    property_id: str = "", address: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Save a pin or a drawn boundary. The property is labeled user-drawn."""
    store = await _ready(npub, "save_user_drawn_boundary", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "properties", property_id, estate_id=estate_id or None)
    saved = await domain.save_user_drawn_boundary(
        store, owner, office_id=office_id, name=name, geometry=geometry,
        estate_id=estate_id, property_id=property_id, address=address,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(GET_OFFICE_SERVICES_UUID)
async def get_office_services(office_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Read the GoodEarth service and HomeData agent linked to a family office."""
    store = await _ready(npub, "get_office_services", office_id)
    owner = await access.office_owner(runtime, store, office_id, npub)
    await access.require_office_role(runtime, npub, office_id, *access.WRITE_ROLES)
    return await access.with_roles(runtime, npub, office_id, await domain.get_office_services(store, owner, office_id))


@tool
@runtime.paid_tool(SAVE_OFFICE_SERVICES_UUID)
async def save_office_services(
    office_id: str, goodearth_service: str | None = None, homedata_agent: str | None = None,
    homedata_property_id: str | None = None, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Link a family office to its GoodEarth service and HomeData agent.

    goodearth_service names the GoodEarth operator (default: the public
    GoodEarth); homedata_agent names the npub the HomeData app shows for the
    home's install. Each is a NIP-05 alias (preferred) or an npub.
    homedata_property_id is the property that home is; blank shows it on every
    property. Omit a field to leave it as it is; pass an empty string to clear
    it. Only the principal or steward may save.
    """
    store = await _ready(npub, "save_office_services", office_id)
    owner = await access.owner_for_office_write(runtime, store, npub, office_id)
    saved = await domain.save_office_services(
        store, owner, office_id, goodearth_service=goodearth_service, homedata_agent=homedata_agent,
        homedata_property_id=homedata_property_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(CHECK_OFFICE_SERVICES_UUID)
async def check_office_services(office_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Resolve each connected service's NIP-05 and make one free call to it.

    goodearth: its npub, the MCP endpoint the DPYC registry names for it, and
    ok when its service_status answers. homedata: linked when the office names
    an agent or any property or asset holds a home, with property and home
    counts. The agent is resolved to its current key; a NIP-05 mismatch is
    reported as "HomeData agent key doesn't match its NIP-05." Presence comes
    from HomeData's free agent_status. connected says whether your npub proof
    is held at that service.
    """
    store = await _ready(npub, "check_office_services", office_id)
    owner = await access.office_owner(runtime, store, office_id, npub)
    await access.require_office_role(runtime, npub, office_id, *access.WRITE_ROLES)
    status = await domain.office_services_status(
        store, owner, office_id, caller=npub, goodearth_for=_goodearth, homedata=_homedata(),
    )
    return await access.with_roles(runtime, npub, office_id, status)


@tool
@runtime.paid_tool(LOCATE_PROPERTY_UUID)
async def locate_property(property_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Place a property on the map with GoodEarth, from its address or its parcel id and town.

    Stores location (lat, lon, source GoodEarth, matched address) and, when
    exactly one parcel matches and none is held, its outline. GoodEarth bills
    your npub through your GoodEarth connection.
    """
    store = await _ready(npub, "locate_property")
    owner, office_id = await access.owner_for_record(runtime, store, "properties", npub, property_id, write=True)
    located = await _locate(store, owner, office_id, property_id, npub)
    return await access.with_roles(runtime, npub, office_id, located) if located.get("success") else located


@tool
@runtime.paid_tool(PROPERTY_HOME_STATUS_UUID)
async def property_home_status(property_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """The office's HomeData home on this property: is its agent publishing, and what it reads.

    presence comes from HomeData's free agent_status. summary (device,
    reachable, low-battery and per-sensor counts, with ranges) needs your
    HomeData connection, your npub among the home's owners in the HomeData
    app, and is billed by HomeData; summary_error says which is missing.
    """
    store = await _ready(npub, "property_home_status")
    try:
        owner, office_id = await access.owner_for_record(runtime, store, "properties", npub, property_id, write=False)
        home = await domain.property_home(store, _homedata(), owner, property_id, npub)
    except FolioError as exc:
        return {"success": False, "error": str(exc), "error_code": getattr(exc, "code", "") or "homedata_unavailable"}
    return await access.with_roles(runtime, npub, office_id, home)


@tool
@runtime.paid_tool(HOMEDATA_CONNECT_UUID)
async def homedata_connect(npub: PatronNpub = "") -> dict[str, Any]:
    """Send the Nostr message that lets FolioSteward read HomeData as you."""
    await _ready(npub, "homedata_connect")
    return {"success": True, **await _homedata().connect(npub)}


@tool
@runtime.paid_tool(HOMEDATA_CONNECT_FINISH_UUID)
async def homedata_connect_finish(phrase: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Collect your reply to the HomeData message. Call it once, after you have replied.

    Success is returned only when HomeData holds the npub proof. Otherwise the
    error says the phrase is still waiting, has expired, or the relay could
    not be reached.
    """
    await _ready(npub, "homedata_connect_finish")
    try:
        await _homedata().finish_connect(npub, phrase)
    except FolioError as exc:
        from foliosteward_mcp.peer import finish_reason
        return {
            "success": False,
            "error": finish_reason(error=str(exc)),
            "error_code": getattr(exc, "code", "") or "homedata_connect",
        }
    client = _homedata()
    proven = getattr(client, "is_proven", None)
    if proven is not None and not await proven(npub):
        return {
            "success": False,
            "error": "HomeData did not keep that connection. Connect again.",
            "error_code": "homedata_connect",
        }
    return {"success": True, "connected": True}


@tool
@runtime.paid_tool(REPORT_EXPENSE_REGISTER_UUID)
async def report_expense_register(
    office_id: str, year: int = 0, month: int = 0, property_id: str = "", format: str = "json",
    period: str = "", address: str = "",
    limit: int = 20, offset: int = 0, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Monthly register of recorded expenses by office and property.

    Use this when a steward asks an agent: Generate for me the Expenses data for 12/26
    for <address>. Pass period as mm/yy and address as the property street address.
    year and month may be given instead of period. The package lists expenses paid in the
    month, and unpaid ones due in it, with totals by status. format may be json, csv, or markdown.
    """
    store, owner = await _report_scope(npub, office_id, "report_expense_register")
    year, month, property_id = await _report_inputs(
        store, owner, office_id, year=year, month=month, period=period,
        property_id=property_id, address=address, need_month=True,
    )
    saved = await reporting.expense_register(
        store, owner, office_id=office_id, year=year, month=month,
        property_id=property_id, fmt=reporting.require_format(format), limit=limit, offset=offset,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(REPORT_TAX_PACKAGE_UUID)
async def report_tax_package(
    office_id: str, year: int = 0, format: str = "json", period: str = "", address: str = "",
    property_id: str = "", limit: int = 20, offset: int = 0, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Year-end tax-package inputs from stored property, vendor, and staff records.

    Use this when a steward asks an agent: Generate for me the Tax package data for 12/26
    for <address>. Pass period as mm/yy and address as the property street address.
    year may be given instead of period.
    """
    store, owner = await _report_scope(npub, office_id, "report_tax_package")
    year, _month, property_id = await _report_inputs(
        store, owner, office_id, year=year, period=period, property_id=property_id, address=address,
    )
    saved = await reporting.tax_package(
        store, owner, office_id=office_id, year=year, property_id=property_id,
        fmt=reporting.require_format(format), limit=limit, offset=offset,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(REPORT_VENDOR_ROSTER_UUID)
async def report_vendor_roster(
    office_id: str, year: int = 0, format: str = "json", period: str = "", address: str = "",
    property_id: str = "", limit: int = 20, offset: int = 0, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Vendor roster with first-class W-9 status, entity type, and recorded payments.

    Use this when a steward asks an agent: Generate for me the Vendors data for 12/26
    for <address>. Pass period as mm/yy and address as the property street address.
    year may be given instead of period.
    """
    store, owner = await _report_scope(npub, office_id, "report_vendor_roster")
    year, _month, property_id = await _report_inputs(
        store, owner, office_id, year=year, period=period, property_id=property_id, address=address,
    )
    saved = await reporting.vendor_roster(
        store, owner, office_id=office_id, year=year, property_id=property_id,
        fmt=reporting.require_format(format), limit=limit, offset=offset,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(REPORT_PAYROLL_SUMMARY_UUID)
async def report_payroll_summary(
    office_id: str, year: int = 0, format: str = "json", period: str = "", address: str = "",
    property_id: str = "", limit: int = 20, offset: int = 0, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Household staff roster with wage and work-location fields stored on each staff record.

    Use this when a steward asks an agent: Generate for me the Payroll data for 12/26
    for <address>. Pass period as mm/yy and address as the property street address.
    year may be given instead of period.
    """
    store, owner = await _report_scope(npub, office_id, "report_payroll_summary")
    year, _month, property_id = await _report_inputs(
        store, owner, office_id, year=year, period=period, property_id=property_id, address=address,
    )
    saved = await reporting.payroll_summary(
        store, owner, office_id=office_id, year=year, property_id=property_id,
        fmt=reporting.require_format(format), limit=limit, offset=offset,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(REPORT_ASSET_INVENTORY_UUID)
async def report_asset_inventory(
    office_id: str, property_id: str = "", format: str = "json", period: str = "", address: str = "",
    limit: int = 20, offset: int = 0, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Asset and title inventory by owner of record.

    Use this when a steward asks an agent: Generate for me the Assets data for 12/26
    for <address>. Pass period as mm/yy and address as the property street address.
    Parcel data is a tax-roll record, not proof of title.
    """
    store, owner = await _report_scope(npub, office_id, "report_asset_inventory")
    _year, _month, property_id = await _report_inputs(
        store, owner, office_id, period=period, property_id=property_id, address=address, need_year=False,
    )
    saved = await reporting.asset_inventory(
        store, owner, office_id=office_id, property_id=property_id,
        fmt=reporting.require_format(format), limit=limit, offset=offset,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(REPORT_INSURANCE_SCHEDULE_UUID)
async def report_insurance_schedule(
    office_id: str, property_id: str = "", format: str = "json", period: str = "", address: str = "",
    limit: int = 20, offset: int = 0, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Each thing an insurance policy in force covers, and each asset with no policy.

    Use this when a steward asks an agent: Generate for me the Insurance data for 12/26
    for <address>. Pass period as mm/yy and address as the property street address.
    """
    store, owner = await _report_scope(npub, office_id, "report_insurance_schedule")
    _year, _month, property_id = await _report_inputs(
        store, owner, office_id, period=period, property_id=property_id, address=address, need_year=False,
    )
    saved = await reporting.insurance_schedule(
        store, owner, office_id=office_id, property_id=property_id,
        fmt=reporting.require_format(format), limit=limit, offset=offset,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(REPORT_DEADLINE_CALENDAR_UUID)
async def report_deadline_calendar(
    office_id: str, year: int = 0, property_id: str = "", format: str = "json",
    period: str = "", address: str = "",
    limit: int = 20, offset: int = 0, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Deadline calendar from the obligations that apply to an office's properties.

    Use this when a steward asks an agent: Generate for me the Deadlines data for 12/26
    for <address>. Pass period as mm/yy and address as the property street address.
    year may be given instead of period. A jurisdiction with no recorded obligations is
    named, and the calendar points to the research playbook.
    """
    store, owner = await _report_scope(npub, office_id, "report_deadline_calendar")
    year, _month, property_id = await _report_inputs(
        store, owner, office_id, year=year, period=period, property_id=property_id, address=address,
    )
    saved = await reporting.deadline_calendar(
        store, owner, office_id=office_id, year=year, property_id=property_id,
        fmt=reporting.require_format(format), limit=limit, offset=offset,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_OBLIGATIONS_UUID)
async def list_obligations(
    jurisdiction: str = "", obligation_type: str = "", office_id: str = "",
    limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Paginated obligations. Seed rows and obligations recorded by this caller.

    Sources lists each obligation with place, as-of date, review flag, and source.
    Pass office_id, or all for every office you belong to, to get the federal rows plus
    the rows for the states where that office's properties are. jurisdiction overrides it.
    """
    store = await get_store(runtime)
    if npub:
        await store.log_call(npub, "list_obligations")
    limit, offset = page_cursor(limit, offset, cursor)
    states = None
    if office_id and not jurisdiction:
        states = await access.property_states(runtime, store, npub, office_id)
    return _listed("obligations", await obligations.list_obligations(
        store, npub, jurisdiction=jurisdiction, obligation_type=obligation_type, states=states, limit=limit, offset=offset,
    ))


@tool
@runtime.paid_tool(GET_OBLIGATION_UUID)
async def get_obligation(obligation_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Read one seed or recorded obligation."""
    store = await get_store(runtime)
    if npub:
        await store.log_call(npub, "get_obligation")
    return await obligations.get_obligation(store, npub, obligation_id)


@tool
@runtime.paid_tool(RECORD_OBLIGATION_UUID)
async def record_obligation(
    title: str, obligation_type: str, jurisdiction_level: str, jurisdiction_code: str,
    agency: str, applies_to: str, cadence: str, rule: str, source_url: str, as_of: str,
    roll_rule: str = "unknown", source_title: str = "", verified: bool = False,
    review: str = "unverified", notes: str = "", source_year: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Record a jurisdiction obligation. Requires a parseable rule, a source URL, and an as_of date.

    FolioSteward prepares inputs and flags questions. The CPA and counsel decide tax and legal treatment.
    """
    store = await _ready(npub, "record_obligation")
    return await obligations.record_obligation(
        store, npub, title=title, obligation_type=obligation_type, jurisdiction_level=jurisdiction_level,
        jurisdiction_code=jurisdiction_code, agency=agency, applies_to=applies_to, cadence=cadence,
        rule=rule, source_url=source_url, as_of=as_of, roll_rule=roll_rule, source_title=source_title,
        verified=verified, review=review, notes=notes, source_year=source_year,
    )


@tool
@runtime.paid_tool(UPDATE_OBLIGATION_UUID)
async def update_obligation(
    obligation_id: str, title: str = "", obligation_type: str = "", jurisdiction_level: str = "",
    jurisdiction_code: str = "", agency: str = "", applies_to: str = "", cadence: str = "",
    rule: str = "", source_url: str = "", as_of: str = "", roll_rule: str = "",
    source_title: str = "", review: str = "", notes: str = "", source_year: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Update an obligation this caller recorded. Curated seed rows stay unchanged."""
    store = await _ready(npub, "update_obligation")
    return await obligations.update_obligation(
        store, npub, obligation_id, title=title, obligation_type=obligation_type,
        jurisdiction_level=jurisdiction_level, jurisdiction_code=jurisdiction_code, agency=agency,
        applies_to=applies_to, cadence=cadence, rule=rule, source_url=source_url, as_of=as_of,
        roll_rule=roll_rule, source_title=source_title, review=review, notes=notes, source_year=source_year,
    )


@tool
@runtime.paid_tool(LIST_PEOPLE_UUID)
async def list_people(
    office_id: str = "all", team: str = "", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light people descriptors. Open one with get_by_ref. team filters crew, family, craftsmen, or advisors."""
    store = await _ready(npub, "list_people", office_id)
    if office_id and office_id != "all":
        seen, owner = await access.reading(runtime, store, npub, office_id, "rolodex")
        limit, offset = page_cursor(limit, offset, cursor)
        page = await people.list_people(runtime, seen, owner, office_id=office_id, team=team, limit=limit, offset=offset)
        page["rows"] = people.hide_locations(page["rows"], npub, await access.roles_in(runtime, npub, office_id))
        return _listed("people", await access.with_roles(runtime, npub, office_id, page))
    rows: list[dict[str, Any]] = []
    for office, mine in await access.member_reaches(runtime, store, npub):
        if not mine.may_see_some("rolodex"):
            continue
        page = await people.list_people(runtime, mine.view(), mine.owner, office_id=office["id"], team=team, limit=100, offset=0)
        rows.extend(people.hide_locations(page["rows"], npub, mine.groups))
    limit_n, offset_n = page_cursor(limit, offset, cursor)
    return _listed("people", {"success": True, "rows": rows[offset_n : offset_n + limit_n], "total": len(rows), "limit": limit_n, "offset": offset_n})


@tool
@runtime.paid_tool(SAVE_PERSON_UUID)
async def save_person(
    office_id: str, name: str | None = None, category: str | None = None, role: str | None = None,
    contact_npub: str | None = None, nip05: str | None = None, notes: str | None = None,
    custom_fields: str | None = None, entry_id: str = "",
    display_photo_document_id: str | None = None, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a person. Categories include owner and family; a new person is a vendor unless you say.

    With entry_id, a field you omit keeps what is stored, and a blank one
    clears it. A new person needs a name. contact_npub is their npub, or a
    NIP-05 alias to look it up from; without one they cannot sign in. Each
    npub belongs to one person in an office. nip05 is the alias to show.
    display_photo_document_id names a vault image in this office that the
    caller can read. To add someone from a photo, follow the
    family-member-from-photo playbook.
    """
    store = await _ready(npub, "save_person", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "rolodex", entry_id)
    photo = None if display_photo_document_id is None else display_photo_document_id.strip()
    if photo:
        if not entry_id:
            raise FolioError("Save the person before attaching a display photo.")
        await vault.require_display_photo(
            store, owner, office_id=office_id, subject_ref=format_ref("person", office_id, entry_id),
            document_id=photo, caller=npub, roles=await access.roles_in(runtime, npub, office_id),
        )
    saved = await people.save_person(
        store, owner, office_id=office_id, name=name, category=category, role=role,
        contact_npub=contact_npub, nip05=nip05, notes=notes,
        custom_fields=custom_fields, entry_id=entry_id, display_photo_document_id=photo,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(SHARE_MY_LOCATION_UUID)
async def share_my_location(
    office_id: str, lat: float | None = None, lon: float | None = None, accuracy_m: float | None = None,
    town: str = "", share: bool = True, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Share your own GPS position with your family office, or stop with share false.

    It records only the npub that calls. Each call replaces the last position, and
    share false deletes it. Principals and stewards see it on your entry in People.
    town is what people call the place, such as "Panton, Vermont". At one of the office's
    properties, the property's name is shown instead.
    """
    store = await _ready(npub, "share_my_location", office_id)
    owner = await access.office_owner(runtime, store, office_id, npub)
    if not share:
        # Someone who has left the office can still take their position back.
        return await people.stop_sharing_location(store, owner, office_id, npub)
    if not await access.roles_in(runtime, npub, office_id):
        raise FolioError("You are not a member of that office.")
    return await people.share_location(store, owner, office_id, npub, lat=lat, lon=lon, accuracy_m=accuracy_m, town=town)


@tool
@runtime.paid_tool(SET_PERSON_TEAM_UUID)
async def set_person_team(
    office_id: str, member_npub: str, team: str, present: bool = True, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Add or remove a person from crew, family, craftsmen, or advisors. A signed seat needs an npub."""
    store = await _ready(npub, "set_person_team", office_id)
    owner = await access.owner_for_office_write(runtime, store, npub, office_id)
    saved = await people.set_team(
        runtime, office_id, owner, optional_npub(member_npub, field="member npub"), team, present=present,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_ACCESS_UUID)
async def list_access(
    office_id: str, person: str = "", ref: str = "", limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Who may reach what in an office. For the principal and stewards.

    With only office_id: the rules, each with its source
    (office when someone set it here, starting when every office has it) and note;
    the people who hold a role or a team seat; and not_yet_open, the teams that reach
    nothing yet, with who is on each and the rules suggested for it.
    With person (an npub): how far that person reaches each kind of record, and the
    rule behind it. Add ref for one place or record.
    """
    store = await _ready(npub, "list_access", office_id)
    found = await rulebook.list_access(
        runtime, store, npub, office_id=office_id, person=person, ref=ref, limit=limit, offset=offset, cursor=cursor,
    )
    return await access.with_roles(runtime, npub, office_id, found)


@tool
@runtime.paid_tool(OFFICE_CHANGES_UUID)
async def office_changes(office_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Whether anything in an office changed since you last read it. Free.

    stamps has one short word per kind of record (tasks, assets, bookings, and so on).
    A word changes when a record of that kind is added, changed, or removed, and says
    nothing else about the records. Keep the words beside what you read; while a word
    is the same, the list you hold is still current and need not be read again.
    """
    store = await get_store(runtime)
    return await access.office_changes(runtime, store, npub, office_id)


@tool
@runtime.paid_tool(OFFICE_CALENDAR_UUID)
async def office_calendar(
    office_id: str, starts_on: str = "", ends_on: str = "", subject_ref: str = "", timezone: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """What a calendar shows for a span of days, in one answer: bookings, dated Tasks, and due SOPs.

    starts_on and ends_on bound the span, as in list_bookings; leave ends_on out for everything
    from starts_on onward. subject_ref narrows the answer to one asset or property, and then adds
    its finished Tasks and its service_records, for when it was last cared for.

    bookings are the ones that touch the span. tasks are the unfinished ones with a due date up
    to the end of the span, so overdue work stays in view. sops are the ones with a next_due up to
    the end of the span, or for one subject every SOP it has. places names the asset or property of
    each booking by its ref. A kind the caller may not see comes back empty. Rows are the same
    light descriptors the list tools give.
    """
    store = await _ready(npub, "office_calendar", office_id)
    mine = await access.reach(runtime, store, npub, office_id)
    if not mine.standing:
        raise mine.refuse(Level.VIEW, "bookings")
    seen, owner = mine.view(), mine.owner
    last = (ends_on or "").strip()[:10]

    async def whole(kind: str, read) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        while mine.may_see_some(kind):
            page = await read(len(rows))
            rows.extend(page["rows"])
            if not page["rows"] or len(rows) >= int(page["total"]):
                break
        return rows

    async def owned(kind: str, read) -> list[dict[str, Any]]:
        rows = await whole(kind, lambda skip: read(seen, owner, skip))
        return _listed(kind, await access.with_roles(runtime, npub, office_id, {"rows": rows}, row_kind=kind))["rows"]

    async def collected(kind: str, filters: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        rows = await whole(kind, lambda skip: access.list_collection(
            runtime, store, kind, npub, office_id=office_id, limit=MAX_PAGE, offset=skip, filters=filters,
        ))
        return _listed(kind, {"rows": rows})["rows"]

    def due_by(day: str) -> bool:
        return bool(day) and (not last or day[:10] <= last)

    booked = await owned("bookings", lambda folio, who, skip: bookings.list_bookings(
        folio, who, office_id=office_id, subject_ref=subject_ref, starts_on=starts_on, ends_on=ends_on,
        timezone=timezone, limit=MAX_PAGE, offset=skip,
    ))
    tasks = await collected("tasks", {"subject_ref": subject_ref} if subject_ref else None)
    routines = await owned("sops", lambda folio, who, skip: sops.list_sops(
        folio, who, office_id=office_id, subject_ref=subject_ref, limit=MAX_PAGE, offset=skip,
    ))
    serviced = await owned("service_records", lambda folio, who, skip: servicing.list_service_records(
        folio, who, office_id=office_id, subject_ref=subject_ref, limit=MAX_PAGE, offset=skip,
    )) if subject_ref else []

    wanted = {str(row.get("subject_ref") or "") for row in booked}
    places = {
        ref: str(row.get("name") or "")
        for kind, table in (("asset", "assets"), ("property", "properties"))
        for row in (await collected(table) if wanted else [])
        if (ref := format_ref(kind, office_id, row["id"])) in wanted
    }
    return {
        "success": True,
        "office_id": office_id,
        "starts_on": starts_on,
        "ends_on": ends_on,
        "subject_ref": subject_ref,
        "bookings": booked,
        "tasks": [
            row for row in tasks
            if (bool(subject_ref) if row.get("status") == "done" else due_by(str(row.get("due") or "")))
        ],
        "sops": [row for row in routines if subject_ref or due_by(str(row.get("next_due") or ""))],
        "service_records": serviced,
        "places": places,
    }


@tool
@runtime.paid_tool(SET_ACCESS_UUID)
async def set_access(
    office_id: str, who: str, level: str, kind: str = "", at: str = "", note: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Set how far a team, a role, or one person reaches. For the principal and stewards.

    who is crew, family, craftsmen, advisors, steward, staff, advisor, or one person's
    npub. level is none, view, use (book it, complete it, move one's own Task along), or
    manage (create, change, delete); each includes the ones before it. default takes the rule away again,
    and suggested gives crew or family the rules list_access suggests.
    kind narrows it to one kind of record: estate, property, zone, asset, staff, vendor,
    task, sop, budget, expense, person, document, service_record, policy, commission, governance,
    decision, valuation, or stakeholder. at narrows it to one place or record by its ref,
    and covers what is kept there. Bookings follow the asset or property they are for.

    A rule about a person beats the rules of their teams, and the narrowest rule about
    them wins. So crew view sop, then one npub none sop, lets all crew but that person
    read SOPs. Only the principal sets rules about a steward. note is for the principal
    and stewards alone. The answer says who is on the team, or for one person,
    bookings_to_review: coming bookings they may no longer use.
    """
    store = await _ready(npub, "set_access", office_id)
    saved = await rulebook.set_access(
        runtime, store, npub, office_id=office_id, who=who, level=level, kind=kind, at=at, note=note,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(PROPERTY_SITE_UUID)
async def property_site(property_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """GoodEarth parcel, terrain, soil, and climate for a property, keyed by its folio ref and parcel."""
    store = await _ready(npub, "property_site")
    try:
        owner, office_id = await access.owner_for_record(runtime, store, "properties", npub, property_id, write=False)
        site = await domain.property_site(store, await server_office_goodearth(store, owner, office_id), owner, property_id, npub)
    except FolioError as exc:
        return {"success": False, "error": str(exc), "error_code": getattr(exc, "code", "") or "goodearth_unavailable"}
    return await access.with_roles(runtime, npub, office_id, site)


async def server_office_goodearth(store: Any, owner: str, office_id: str) -> Any:
    return await _office_goodearth(store, owner, office_id)


@tool
@runtime.paid_tool(LIST_MY_HOMES_UUID)
async def list_my_homes(limit: int = 20, offset: int = 0, npub: PatronNpub = "") -> dict[str, Any]:
    """One page of HomeData homes this caller owns or reads, for linking a residence."""
    await _ready(npub, "list_my_homes")
    return await domain.list_my_homes(_homedata(), npub, limit=limit, offset=offset)


@tool
@runtime.paid_tool(LINK_RESIDENCE_HOME_UUID)
async def link_residence_home(
    home_id: str = "", property_id: str = "", asset_id: str = "",
    label: str = "", homes: list[dict[str, str]] | str | None = None, npub: PatronNpub = "",
) -> dict[str, Any]:
    """Link a residence to one or more HomeData homes.

    home_id adds that home.id (optional label such as Main house or Barn).
    homes replaces the list. Blank home_id with no homes list clears every
    link. A home may sit on more than one property. Old callers that pass
    only home_id still work; homedata_home_id stays the first link.
    """
    store = await _ready(npub, "link_residence_home")
    kind = "properties" if property_id else "assets"
    row_id = property_id or asset_id
    owner, office_id = await access.owner_for_record(runtime, store, kind, npub, row_id, write=True)
    saved = await domain.link_residence_home(
        store, owner, property_id=property_id, asset_id=asset_id, home_id=home_id, label=label, homes=homes,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(RESIDENCE_STATUS_UUID)
async def residence_status(property_id: str = "", asset_id: str = "", npub: PatronNpub = "") -> dict[str, Any]:
    """Latest HomeData snapshot for a linked residence: rooms, devices, what each device reads, and taken_at."""
    store = await _ready(npub, "residence_status")
    try:
        kind = "properties" if property_id else "assets"
        row_id = property_id or asset_id
        owner, office_id = await access.owner_for_record(runtime, store, kind, npub, row_id, write=False)
        status = await domain.residence_status(
            store, _homedata(), owner, npub, property_id=property_id, asset_id=asset_id,
        )
    except FolioError as exc:
        return {"success": False, "error": str(exc) or "HomeData is not available. Try later.", "error_code": getattr(exc, "code", "") or "homedata_unavailable"}
    if status.get("success") is False:
        return status
    return await access.with_roles(runtime, npub, office_id, status)


@tool
@runtime.paid_tool(MEMBER_PURSER_UUID)
async def member_purser(member_npub: str, npub: PatronNpub = "") -> dict[str, Any]:
    """A team member's Purser sponsorship. FolioSteward never moves sats."""
    await _ready(npub, "member_purser")
    return await domain.member_purser(_purser(), npub, member_npub)


@tool
@runtime.paid_tool(LIST_COMMISSIONS_UUID)
async def list_commissions(
    office_id: str = "all", kind: str = "", record_id: str = "", limit: int = 20, offset: int = 0, cursor: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """The commissions an office tracks: work let on CommissionMarket, with its dates, people, and standing.

    Each row links to its CommissionMarket page. A commission opened with an office's ref, or the ref of
    a record in it, is listed by itself; relate any other with save_commission. Work still going comes first.
    Give kind (property or asset) and record_id for one record's commissions; its craftsmen join the
    time-boxed team. Titles, dates, and standing are read from TaskBooth as you. When that fails the
    tracked rows are still listed, and market_error says why.
    """
    store = await _ready(npub, "list_commissions", office_id)
    limit, offset = page_cursor(limit, offset, cursor)
    if not kind and not record_id:
        if office_id and office_id != "all":
            mine = await access.reach(runtime, store, npub, office_id)
            if not mine.may_see_some("commissions"):
                raise mine.refuse(Level.VIEW, "commissions")
            offices = [(mine.view(), mine.owner, office_id)]
        else:
            offices = [
                (mine.view(), mine.owner, str(office["id"]))
                for office, mine in await access.member_reaches(runtime, store, npub) if mine.may_see_some("commissions")
            ]
        listed = await commissions.list_commissions(offices, _taskbooth(), npub, limit=limit, offset=offset)
        return _listed("commissions", listed)

    if kind not in {"property", "asset"}:
        raise FolioError("kind is property or asset, with its record_id")
    table = "assets" if kind == "asset" else "properties"
    mine = await access.reach(runtime, store, npub, office_id)
    await mine.require(Level.VIEW, table, {"id": record_id})
    seen, owner = mine.view(), mine.owner
    if (await seen.get_row(table, owner, require_id(record_id, field="record_id"))).get("office_id") != office_id:
        raise NotFound(f"No {table} row answers to {record_id}")

    async def _seat(oid: str, steward: str, craftsman: str) -> dict[str, Any]:
        return await teams.seat_member(runtime, oid, steward, "craftsmen", craftsman)

    async def _check(team_ref: str, member_npub: str) -> dict[str, Any]:
        booth = _taskbooth()
        if hasattr(booth, "check_member"):
            from tollbooth.team_check import verify_team_capability

            async def fetch(ref: str, member: str, nonce: str) -> dict[str, Any]:
                return await booth.check_member(ref, member, nonce, aud=runtime.operator_npub())

            return await verify_team_capability(
                team_ref=team_ref, member_npub=member_npub, capability="view",
                aud=runtime.operator_npub(), fetch=fetch, cache=taskbooth_cache(),
                home_label="TaskBooth",
            )
        return await taskbooth_check(runtime, team_ref, member_npub)

    listed = await commissions.list_commissions(
        [(seen, owner, office_id)], _taskbooth(), npub, subject_ref=format_ref(kind, office_id, record_id),
        seat=_seat, check=_check, limit=limit, offset=offset,
    )
    return _listed("commissions", await access.with_roles(runtime, npub, office_id, listed))


@tool
@runtime.paid_tool(SAVE_COMMISSION_UUID)
async def save_commission(
    office_id: str, market_url: str = "", subject_ref: str | None = None, people: str | None = None,
    title: str | None = None, created_on: str | None = None, due: str | None = None,
    commission_id: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Relate a CommissionMarket commission to this office, so the folio tracks it.

    market_url is the commission's own page on CommissionMarket. That is all a new one needs: its title
    and dates are read there as you. Give title, created_on, and due (YYYY-MM-DD) only for one you cannot
    read there. subject_ref is the ref of the property, asset, zone, or estate it is for. people is a
    comma-separated list of refs (staff, person, or vendor) for who is on it; the professional who
    claimed it is shown without being named here. With commission_id, a field you omit keeps what
    is stored, and "" clears it. It changes nothing on CommissionMarket.
    """
    store = await _ready(npub, "save_commission", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "commissions", commission_id, subject_ref=subject_ref)
    saved = await commissions.save_commission(
        store, _taskbooth(), owner, npub, office_id=office_id, market_url=market_url, subject_ref=subject_ref,
        people=people, title=title, created_on=created_on, due=due, commission_id=commission_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(DELETE_COMMISSION_UUID)
async def delete_commission(commission_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Stop tracking a commission in the folio. The commission itself stays on CommissionMarket."""
    store = await _ready(npub, "delete_commission")
    owner, office_id = await access.owner_for_record(runtime, store, "commissions", npub, commission_id, write=True)
    deleted = await commissions.delete_commission(store, owner, commission_id)
    return await access.with_roles(runtime, npub, office_id, deleted)


@tool
@runtime.paid_tool(PURSER_CONNECT_UUID)
async def purser_connect(npub: PatronNpub = "") -> dict[str, Any]:
    """Send the Nostr message that lets FolioSteward read Purser as you."""
    await _ready(npub, "purser_connect")
    return {"success": True, **await _purser().connect(npub)}


@tool
@runtime.paid_tool(PURSER_CONNECT_FINISH_UUID)
async def purser_connect_finish(phrase: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Collect your reply to the Purser message. Call it once, after you have replied."""
    await _ready(npub, "purser_connect_finish")
    await _purser().finish_connect(npub, phrase)
    return {"success": True}


@tool
@runtime.paid_tool(TASKBOOTH_CONNECT_UUID)
async def taskbooth_connect(npub: PatronNpub = "") -> dict[str, Any]:
    """Send the Nostr message that lets FolioSteward read TaskBooth as you."""
    await _ready(npub, "taskbooth_connect")
    return {"success": True, **await _taskbooth().connect(npub)}


@tool
@runtime.paid_tool(TASKBOOTH_CONNECT_FINISH_UUID)
async def taskbooth_connect_finish(phrase: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Collect your reply to the TaskBooth message. Call it once, after you have replied."""
    await _ready(npub, "taskbooth_connect_finish")
    await _taskbooth().finish_connect(npub, phrase)
    return {"success": True}


async def _owned_page(
    npub: str,
    office_id: str,
    kind: str,
    loader,
    *,
    limit: int,
    offset: int,
    cursor: str,
) -> dict[str, Any]:
    store = await get_store(runtime)
    if office_id and office_id != "all":
        seen, owner = await access.reading(runtime, store, npub, office_id, kind)
        page = await loader(seen, owner, office_id)
        return _listed(kind, await access.with_roles(runtime, npub, office_id, page, row_kind=kind))
    gathered: list[dict[str, Any]] = []
    for office, mine in await access.member_reaches(runtime, store, npub):
        if not mine.may_see_some(kind):
            continue
        seen, chunk_offset = mine.view(), 0
        while True:
            chunk = await loader(seen, mine.owner, office["id"], limit=100, offset=chunk_offset, cursor="")
            gathered.extend({**row, "your_roles": office["your_roles"]} for row in chunk["rows"])
            chunk_offset += len(chunk["rows"])
            if chunk_offset >= int(chunk["total"]) or not chunk["rows"]:
                break
    size, skip = page_cursor(limit, offset, cursor)
    page = gathered[skip : skip + size]
    nxt = skip + len(page)
    return _listed(kind, {
        "success": True,
        "total": len(gathered),
        "limit": size,
        "offset": skip,
        "cursor": str(nxt) if nxt < len(gathered) else "",
        "rows": page,
        "your_roles": [],
    })


@tool
@runtime.paid_tool(LIST_SERVICE_RECORDS_UUID)
async def list_service_records(
    office_id: str = "all", subject_ref: str = "", vendor_id: str = "",
    limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light service history, latest first. Filter by subject_ref or vendor_id. Open one with get_by_ref for its job lines."""
    await _ready(npub, "list_service_records", office_id)

    async def _load(folio, owner, oid, limit=limit, offset=offset, cursor=cursor):
        return await servicing.list_service_records(
            folio, owner, office_id=oid, subject_ref=subject_ref, vendor_id=vendor_id,
            limit=limit, offset=offset, cursor=cursor,
        )

    return await _owned_page(npub, office_id, "service_records", _load, limit=limit, offset=offset, cursor=cursor)


@tool
@runtime.paid_tool(SAVE_SERVICE_RECORD_UUID)
async def save_service_record(
    office_id: str, subject_ref: str = "", title: str = "", serviced_on: str = "", vendor_id: str = "",
    reference: str = "", billing: str = "", total_usd: float | None = None,
    usage_reading: float | None = None, usage_unit: str = "", items: list[dict[str, Any]] | str | None = None,
    document_id: str = "", notes: str = "", service_id: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Record work already done on a property or asset, as its invoice states it.

    subject_ref, title, and serviced_on (YYYY-MM-DD) are required on a new
    record. vendor_id is from save_vendor. reference is the shop's invoice or
    repair order number. billing is estimate, pre_invoice, invoiced, paid,
    no_charge, or not_stated. Leave total_usd out when the page prints no
    total. usage_reading with usage_unit (miles, km, or hours) is the meter
    that day. Each of items has a title, a kind (maintenance, repair,
    diagnosis, inspection, or other), an outcome (done, declined, or
    not_stated), and optional details and amount_usd. document_id is the
    invoice in the Vault. With service_id, a field you omit keeps what is
    stored. To read an invoice, follow the service-from-invoice playbook.
    """
    store = await _ready(npub, "save_service_record", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "service_records", service_id, subject_ref=subject_ref or None)
    saved = await servicing.save_service_record(
        store, owner, office_id=office_id, subject_ref=subject_ref, title=title, serviced_on=serviced_on,
        vendor_id=vendor_id, reference=reference, billing=billing, total_usd=total_usd,
        usage_reading=usage_reading, usage_unit=usage_unit, items=items, document_id=document_id,
        notes=notes, service_id=service_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(DELETE_SERVICE_RECORD_UUID)
async def delete_service_record(service_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Delete a service record. Its vendor and its Vault document stay."""
    store = await _ready(npub, "delete_service_record")
    owner, office_id = await access.owner_for_record(runtime, store, "service_records", npub, service_id, write=True)
    deleted = await servicing.delete_service_record(store, owner, service_id)
    return await access.with_roles(runtime, npub, office_id, deleted)


@tool
@runtime.paid_tool(LIST_POLICIES_UUID)
async def list_policies(
    office_id: str = "all", subject_ref: str = "", expiring_within_days: int = 0, include_expired: bool = False,
    limit: int = 20, offset: int = 0, cursor: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Insurance policies in force, soonest to expire first. Filter by subject_ref or expiring_within_days. include_expired adds past terms. Open one with get_by_ref."""
    await _ready(npub, "list_policies", office_id)

    async def _load(folio, owner, oid, limit=limit, offset=offset, cursor=cursor):
        return await policies.list_policies(
            folio, owner, office_id=oid, subject_ref=subject_ref, expiring_within_days=expiring_within_days,
            include_expired=include_expired, limit=limit, offset=offset, cursor=cursor,
        )

    return await _owned_page(npub, office_id, "policies", _load, limit=limit, offset=offset, cursor=cursor)


@tool
@runtime.paid_tool(SAVE_POLICY_UUID)
async def save_policy(
    office_id: str, policy_number: str = "", carrier: str = "", effective_on: str = "", expires_on: str = "",
    covers: list[dict[str, Any]] | str | None = None, coverage: str = "", named_insured: str = "",
    premium_usd: float | None = None, deductible_usd: float | None = None, limit_usd: float | None = None,
    other_limits: list[dict[str, Any]] | str | None = None, exclusions: str = "", vendor_id: str = "",
    document_id: str = "", notes: str = "", policy_id: str = "", npub: PatronNpub = "",
) -> dict[str, Any]:
    """Record one term of an insurance policy, as its declarations page states it.

    policy_number, carrier, effective_on, expires_on (YYYY-MM-DD), and covers
    are required on a new record. Each of covers has the subject_ref of a
    property or asset, and optional label (the line as printed) and limit_usd.
    An item with no record of its own takes the subject_ref of what it is
    fitted to, and its label. coverage is physical_damage, liability, auto,
    homeowners, umbrella, flood, marine, aviation, fine_art, or other.
    limit_usd is the limit for one occurrence. Each of other_limits has a
    label and amount_usd. exclusions is what the page says it does not cover.
    vendor_id is the agent or administrator to call, from save_vendor.
    document_id is the page in the Vault. With policy_id, a field you omit
    keeps what is stored. A renewal is a new record, so leave policy_id out.
    To read a declarations page, follow the policy-from-declarations playbook.
    """
    store = await _ready(npub, "save_policy", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "policies", policy_id, covers=policies.covered(covers))
    saved = await policies.save_policy(
        store, owner, office_id=office_id, policy_number=policy_number, carrier=carrier,
        effective_on=effective_on, expires_on=expires_on, covers=covers, coverage=coverage,
        named_insured=named_insured, premium_usd=premium_usd, deductible_usd=deductible_usd, limit_usd=limit_usd,
        other_limits=other_limits, exclusions=exclusions, vendor_id=vendor_id, document_id=document_id,
        notes=notes, policy_id=policy_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(DELETE_POLICY_UUID)
async def delete_policy(policy_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Delete one term of an insurance policy. What it covered and its Vault document stay."""
    store = await _ready(npub, "delete_policy")
    owner, office_id = await access.owner_for_record(runtime, store, "policies", npub, policy_id, write=True)
    deleted = await policies.delete_policy(store, owner, policy_id)
    return await access.with_roles(runtime, npub, office_id, deleted)


@tool
@runtime.paid_tool(LIST_SOPS_UUID)
async def list_sops(
    office_id: str = "all",
    subject_ref: str = "",
    category: str = "",
    due_before: str = "",
    include_archived: bool = False,
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Light SOP descriptors. Open one with get_by_ref to read its markdown body.

    Filter by office_id, subject_ref, category, due_before, and include_archived.
    ``written`` is false while an SOP has only a title.
    """
    await _ready(npub, "list_sops", office_id)

    async def _load(folio, owner, oid, limit=limit, offset=offset, cursor=cursor):
        return await sops.list_sops(
            folio, owner, office_id=oid, subject_ref=subject_ref, category=category,
            due_before=due_before, include_archived=include_archived, limit=limit, offset=offset, cursor=cursor,
        )

    return await _owned_page(npub, office_id, "sops", _load, limit=limit, offset=offset, cursor=cursor)


@tool
@runtime.paid_tool(SAVE_SOP_UUID)
async def save_sop(
    office_id: str,
    subject_ref: str = "",
    title: str = "",
    body: str | None = None,
    category: str | None = None,
    cadence: str | None = None,
    next_due: str | None = None,
    zone: str | None = None,
    assignee: str | None = None,
    notes: str | None = None,
    archived: bool | None = None,
    sop_id: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a household SOP on a property, zone, or asset.

    ``body`` is the whole procedure in markdown: headings, numbered steps, checklists,
    emoji, and web links. Cite a folio record with an ordinary link to its ref, such as
    ``[Mount the loader](folio://office/<office_id>/sop/<id>)``. People, places, Vault
    files, assets, vendors, and other SOPs all work, and ``![caption](<document ref>)``
    shows a Vault photo in place. Write a calendar date as 2027-04-15. A link to a record
    that is not in this office is refused. The answer lists what the body cites.

    With ``sop_id``, only the fields you pass change, and "" clears one. A title with no
    body is kept as an SOP nobody has written yet, so other SOPs can already link to it.

    ``cadence`` is daily, weekly, monthly, quarterly, annual, seasonal, or on_demand. Two
    rounds in one day, such as morning and evening, are two SOPs. A daily or weekly one
    does not stop anyone booking the place.
    """
    store = await _ready(npub, "save_sop", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "sops", sop_id, subject_ref=subject_ref or None)
    saved = await sops.save_sop(
        store, owner, office_id=office_id, subject_ref=subject_ref, title=title, body=body, category=category,
        cadence=cadence, next_due=next_due, zone=zone, assignee=assignee, notes=notes,
        archived=archived, sop_id=sop_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(DELETE_SOP_UUID)
async def delete_sop(sop_id: str, archive: bool = True, npub: PatronNpub = "") -> dict[str, Any]:
    """Archive an SOP by default, or delete it when archive is false."""
    store = await _ready(npub, "delete_sop")
    owner, office_id = await access.owner_for_record(runtime, store, "sops", npub, sop_id, write=True)
    deleted = await sops.delete_sop(store, owner, sop_id, archive=archive)
    return await access.with_roles(runtime, npub, office_id, deleted)


@tool
@runtime.paid_tool(COMPLETE_SOP_UUID)
async def complete_sop(
    sop_id: str,
    notes: str = "",
    completed_at: str = "",
    completed_by: str = "",
    next_due: str = "",
    create_task: bool = False,
    undo_run_id: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Log a completed SOP run, update last_completed_at, and advance next_due.

    Anyone who may use the SOP can complete it, under their own npub. Setting next_due,
    filing a Task, and undoing a run need manage. Give completed_at as the day it was done
    where the work is: without it, the day is read in UTC.

    To take a run back, pass ``undo_run_id`` with the ``sop_id`` and nothing else. It
    removes the run and the Task the run filed, and puts back the earlier due date
    and last completion. Only the last run can be undone: it is the one with ``can_undo``
    in the SOP's ``recent_runs``. ``next_due_restored`` is false when the due date was
    changed after the run, or the run is too old to know it, and the date stays as it is.
    """
    store = await _ready(npub, "complete_sop")
    row = await store.find_row("sops", sop_id)
    office_id = str(row.get("office_id") or "")
    mine = await access.reach(runtime, store, npub, office_id)
    await mine.require(Level.MANAGE if undo_run_id or next_due else Level.USE, "sops", row)
    if create_task:
        await mine.require(Level.MANAGE, "tasks", {"subject_ref": row.get("subject_ref")})
    owner = mine.owner
    if await mine.level("sops", row) < Level.MANAGE:
        completed_by = npub
    if undo_run_id:
        undone = await sops.undo_run(store, owner, sop_id=sop_id, run_id=undo_run_id)
        return await access.with_roles(runtime, npub, office_id, undone)
    saved = await sops.complete_sop(
        store, owner, sop_id=sop_id, notes=notes, completed_at=completed_at,
        completed_by=completed_by or npub, next_due=next_due, create_task=create_task,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(LIST_BUDGETS_UUID)
async def list_budgets(
    office_id: str = "all",
    subject_ref: str = "",
    fiscal_year: int = 0,
    category: str = "",
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Paginated budgets. subject_ref is a property or asset, or blank for office-level rows."""
    await _ready(npub, "list_budgets", office_id)

    async def _load(folio, owner, oid, limit=limit, offset=offset, cursor=cursor):
        return await budgets.list_budgets(
            folio, owner, office_id=oid, subject_ref=subject_ref, fiscal_year=fiscal_year,
            category=category, limit=limit, offset=offset, cursor=cursor,
        )

    return await _owned_page(npub, office_id, "budgets", _load, limit=limit, offset=offset, cursor=cursor)


@tool
@runtime.paid_tool(SAVE_BUDGET_UUID)
async def save_budget(
    office_id: str,
    fiscal_year: int,
    category: str,
    budgeted_usd: float,
    subject_ref: str | None = None,
    name: str | None = None,
    notes: str | None = None,
    budget_id: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update an annual or sub-budget."""
    store = await _ready(npub, "save_budget", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "budgets", budget_id, subject_ref=subject_ref)
    saved = await budgets.save_budget(
        store, owner, office_id=office_id, fiscal_year=fiscal_year, category=category,
        budgeted_usd=budgeted_usd, subject_ref=subject_ref, name=name, notes=notes, budget_id=budget_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(DELETE_BUDGET_UUID)
async def delete_budget(budget_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Delete a budget."""
    store = await _ready(npub, "delete_budget")
    owner, office_id = await access.owner_for_record(runtime, store, "budgets", npub, budget_id, write=True)
    deleted = await budgets.delete_budget(store, owner, budget_id)
    return await access.with_roles(runtime, npub, office_id, deleted)


@tool
@runtime.paid_tool(LIST_EXPENSES_UUID)
async def list_expenses(
    office_id: str = "all",
    subject_ref: str = "",
    budget_id: str = "",
    fiscal_year: int = 0,
    category: str = "",
    status: str = "",
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Paginated expenses. Status is planned, pending, or paid."""
    await _ready(npub, "list_expenses", office_id)

    async def _load(folio, owner, oid, limit=limit, offset=offset, cursor=cursor):
        return await budgets.list_expenses(
            folio, owner, office_id=oid, subject_ref=subject_ref, budget_id=budget_id,
            fiscal_year=fiscal_year, category=category, status=status, limit=limit, offset=offset, cursor=cursor,
        )

    return await _owned_page(npub, office_id, "expenses", _load, limit=limit, offset=offset, cursor=cursor)


@tool
@runtime.paid_tool(SAVE_EXPENSE_UUID)
async def save_expense(
    office_id: str,
    description: str = "",
    amount_usd: float | None = None,
    category: str = "",
    fiscal_year: int | None = None,
    budget_id: str | None = None,
    subject_ref: str | None = None,
    vendor: str | None = None,
    due_date: str | None = None,
    paid_date: str | None = None,
    status: str = "",
    receipt_ref: str | None = None,
    notes: str | None = None,
    expense_id: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update a bill or actual against a budget.

    A new one needs description, amount_usd, category, and fiscal_year, and starts planned;
    a budget_id supplies the last two. With expense_id, a field you omit keeps what is stored,
    and "" clears budget_id, subject_ref, vendor, due_date, paid_date, receipt_ref, or notes.
    status is planned, pending, or paid. receipt_ref is the Vault document's ref.
    """
    store = await _ready(npub, "save_expense", office_id)
    owner = await access.owner_for_save(runtime, store, npub, office_id, "expenses", expense_id, subject_ref=subject_ref)
    saved = await budgets.save_expense(
        store, owner, office_id=office_id, description=description, amount_usd=amount_usd,
        category=category, fiscal_year=fiscal_year or None, budget_id=budget_id, subject_ref=subject_ref,
        vendor=vendor, due_date=due_date, paid_date=paid_date, status=status,
        receipt_ref=receipt_ref, notes=notes, expense_id=expense_id,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(DELETE_EXPENSE_UUID)
async def delete_expense(expense_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Delete an expense."""
    store = await _ready(npub, "delete_expense")
    owner, office_id = await access.owner_for_record(runtime, store, "expenses", npub, expense_id, write=True)
    deleted = await budgets.delete_expense(store, owner, expense_id)
    return await access.with_roles(runtime, npub, office_id, deleted)


@tool
@runtime.paid_tool(BUDGET_SUMMARY_UUID)
async def budget_summary(
    office_id: str,
    subject_ref: str = "",
    fiscal_year: int = 0,
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Budgeted, YTD paid, pending, planned, remaining, and variance by category and total."""
    store = await _ready(npub, "budget_summary", office_id)
    seen, owner = await access.reading(runtime, store, npub, office_id, "budgets")
    summary = await budgets.budget_summary(
        seen, owner, office_id=office_id, subject_ref=subject_ref, fiscal_year=fiscal_year,
    )
    return await access.with_roles(runtime, npub, office_id, summary)


@tool
@runtime.paid_tool(LIST_DOCUMENTS_UUID)
async def list_documents(
    office_id: str = "all",
    subject_ref: str = "",
    folder_path: str = "",
    category: str = "",
    expiring_within_days: int = 0,
    q: str = "",
    name: str = "",
    date_from: str = "",
    date_to: str = "",
    content: str = "",
    limit: int = 20,
    offset: int = 0,
    cursor: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Paginated vault documents. Filter by office_id, subject_ref, folder_path, category, name, date_from, date_to, content, expiring_within_days, and q. Each row's cited_by names the properties and assets that point at the document, and via says how: document, display_photo, service_record, or policy."""
    await _ready(npub, "list_documents", office_id)

    async def _load(folio, owner, oid, limit=limit, offset=offset, cursor=cursor):
        roles = await access.roles_in(runtime, npub, oid) if oid else []
        return await vault.list_documents(
            folio, owner, office_id=oid, subject_ref=subject_ref, folder_path=folder_path,
            category=category, expiring_within_days=expiring_within_days, q=q,
            name=name, date_from=date_from, date_to=date_to, content=content,
            limit=limit, offset=offset, cursor=cursor,
            caller=npub, roles=roles, owner=owner,
        )

    return await _owned_page(npub, office_id, "documents", _load, limit=limit, offset=offset, cursor=cursor)


@tool
@runtime.paid_tool(SAVE_DOCUMENT_UUID)
async def save_document(
    office_id: str,
    filename: str = "",
    title: str = "",
    category: str = "",
    folder_path: str = "",
    subject_ref: str | None = None,
    mime_type: str = "",
    size_bytes: int | None = None,
    sha256: str = "",
    r2_key: str = "",
    file_url: str = "",
    expires_at: str | None = None,
    notes: str | None = None,
    doc_id: str = "",
    visibility: str = "",
    allowed_npubs: list[str] | str | None = None,
    signature_event: dict[str, Any] | str | None = None,
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Create or update vault metadata. Move or rename with folder_path. Store an external file_url or uploaded r2_key. Attach a verified signature_event, including a co-signature from a member who can read the document. On an update, a field you omit keeps what is stored; an empty subject_ref, notes, or expires_at clears it."""
    store = await _ready(npub, "save_document", office_id)
    owner = await access.office_owner(runtime, store, office_id, npub)
    roles = await access.roles_in(runtime, npub, office_id)
    if not any(role in access.WRITE_ROLES for role in roles):
        if not signature_event or not doc_id:
            raise FolioError("Only a principal or steward can save a document. A member who can read it may attach a signature.")
        await access.owner_for_record(runtime, store, "documents", npub, doc_id, write=False)
        saved = await vault.save_document(
            store, owner, office_id=office_id, doc_id=doc_id, signature_event=signature_event,
            caller=npub, roles=roles, signature_only=True,
        )
        return await access.with_roles(runtime, npub, office_id, saved)
    await access.owner_for_save(runtime, store, npub, office_id, "documents", doc_id, subject_ref=subject_ref)
    if doc_id:
        try:
            existing = await store.get_row("documents", owner, doc_id)
        except NotFound:
            existing = {}
        if existing:
            access.require_document_manage(npub, roles, owner, existing)
            changing_acl = visibility not in (None, "") or allowed_npubs not in (None,)
            if changing_acl:
                access.require_document_manage(npub, roles, owner, existing)
    saved = await vault.save_document(
        store, owner, office_id=office_id, filename=filename, title=title, category=category,
        folder_path=folder_path, subject_ref=subject_ref, mime_type=mime_type, size_bytes=size_bytes,
        sha256=sha256, r2_key=r2_key, file_url=file_url, expires_at=expires_at, notes=notes, doc_id=doc_id,
        visibility=visibility, allowed_npubs=allowed_npubs, signature_event=signature_event,
        caller=npub, roles=roles,
    )
    return await access.with_roles(runtime, npub, office_id, saved)


@tool
@runtime.paid_tool(REQUEST_VAULT_TICKET_UUID)
async def request_vault_ticket(
    office_id: str,
    doc_id: str,
    method: str,
    r2_key: str = "",
    npub: PatronNpub = "",
) -> dict[str, Any]:
    """Mint a short-lived Operator-signed ticket for PUT, GET, or DELETE of one office document object."""
    store = await _ready(npub, "request_vault_ticket", office_id)
    write = (method or "").strip().upper() in {"PUT", "DELETE"}
    owner, found_office = await access.owner_for_record(runtime, store, "documents", npub, doc_id, write=write)
    if found_office != office_id:
        raise FolioError("doc_id must belong to this office")
    roles = await access.roles_in(runtime, npub, office_id)
    ticket = await vault.request_vault_ticket(
        store, owner, office_id=office_id, doc_id=doc_id, method=method, r2_key=r2_key,
        caller=npub, roles=roles,
    )
    return await access.with_roles(runtime, npub, office_id, ticket)


@tool
@runtime.paid_tool(DELETE_DOCUMENT_UUID)
async def delete_document(doc_id: str, npub: PatronNpub = "") -> dict[str, Any]:
    """Delete document metadata. When a stored file exists, also return a short-lived delete ticket."""
    store = await _ready(npub, "delete_document")
    owner, office_id = await access.owner_for_record(runtime, store, "documents", npub, doc_id, write=True)
    roles = await access.roles_in(runtime, npub, office_id)
    deleted = await vault.delete_document(store, owner, doc_id, caller=npub, roles=roles)
    return await access.with_roles(runtime, npub, office_id, deleted)


def main() -> None:
    """Main entry point for the server."""
    from tollbooth import validate_operator_tools

    missing = validate_operator_tools(mcp, "foliosteward")
    if missing:
        import sys

        print(f"⚠ Missing base-catalog tools: {', '.join(missing)}", file=sys.stderr)
    mcp.run()


if __name__ == "__main__":
    main()
