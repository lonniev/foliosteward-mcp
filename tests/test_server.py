"""Server wiring: slug prefix, pagination arguments, and playbooks."""

from __future__ import annotations

import re

from foliosteward_mcp import catalog, server


async def test_domain_tools_carry_the_foliosteward_prefix():
    tools = await server.mcp.list_tools()
    names = {t.name for t in tools}
    assert "foliosteward_list_family_offices" in names
    assert "foliosteward_property_weather" in names
    assert "foliosteward_property_home_status" in names
    assert "foliosteward_ingest_device_snapshot" not in names
    assert "foliosteward_lookup_parcel" in names
    assert "foliosteward_report_tax_package" in names
    assert "foliosteward_list_obligations" in names
    assert "foliosteward_record_obligation" in names
    assert "foliosteward_get_by_ref" in names
    assert "foliosteward_record_vendor_payment" in names
    assert "foliosteward_save_property_from_parcel" in names
    assert "foliosteward_create_goodearth_plot" in names
    assert "foliosteward_delete_property" in names
    assert "foliosteward_list_goodearth_plots" in names
    assert "foliosteward_link_goodearth_plot" in names
    assert "foliosteward_check_balance" in names
    assert "foliosteward_request_npub_proof" in names


async def test_team_listing_is_the_sdk_tool():
    """FolioSteward does not register a second list_teams or list_team_members."""
    from tollbooth.tool_identity import LIST_TEAM_MEMBERS_UUID, LIST_TEAMS_UUID

    tools = await server.mcp.list_tools()
    by_name = {tool.name: tool for tool in tools}
    assert "foliosteward_list_teams" in by_name
    assert "foliosteward_list_team_members" in by_name
    assert "foliosteward_list_pending_office_invites" not in by_name
    assert "foliosteward_list_my_group_invites" in by_name
    teams_tool = by_name["foliosteward_list_teams"]
    members_tool = by_name["foliosteward_list_team_members"]
    assert "belong to" in (teams_tool.description or "")
    teams_schema = teams_tool.parameters if hasattr(teams_tool, "parameters") else teams_tool.inputSchema
    members_schema = members_tool.parameters if hasattr(members_tool, "parameters") else members_tool.inputSchema
    assert "group_id" in teams_schema.get("properties", teams_schema)
    assert "owner_npub" in teams_schema.get("properties", teams_schema)
    assert "group_id" in members_schema.get("properties", members_schema)
    assert "kind" in members_schema.get("properties", members_schema)
    assert "office_id" not in teams_schema.get("properties", teams_schema)
    registry = server.runtime._tool_registry
    assert LIST_TEAMS_UUID in registry
    assert LIST_TEAM_MEMBERS_UUID in registry
    assert "569d3715-c024-4c0e-c71f-18d9f13c5a48" not in registry
    assert "67ae4826-d135-4d1f-d820-29e0a24d6b59" not in registry


async def test_collection_tools_accept_limit_and_offset():
    tools = await server.mcp.list_tools()
    for name in (
        "foliosteward_list_family_offices",
        "foliosteward_list_assets",
        "foliosteward_list_rolodex",
        "foliosteward_list_decisions",
        "foliosteward_list_staff",
        "foliosteward_list_dispatches",
        "foliosteward_list_work_orders",
        "foliosteward_list_playbooks",
        "foliosteward_list_call_log",
        "foliosteward_list_parcel_sources",
        "foliosteward_lookup_parcel",
        "foliosteward_list_obligations",
        "foliosteward_list_valuations",
        "foliosteward_list_stakeholders",
        "foliosteward_list_bookings",
        "foliosteward_list_goodearth_plots",
        "foliosteward_report_expense_register",
        "foliosteward_report_deadline_calendar",
    ):
        tool = next(t for t in tools if t.name == name)
        schema = tool.parameters if hasattr(tool, "parameters") else tool.inputSchema
        properties = schema.get("properties", schema)
        assert "limit" in properties
        assert "offset" in properties


async def test_report_tools_accept_period_and_address_for_agent_prompts():
    tools = await server.mcp.list_tools()
    for name in (
        "foliosteward_report_expense_register",
        "foliosteward_report_tax_package",
        "foliosteward_report_vendor_roster",
        "foliosteward_report_payroll_summary",
        "foliosteward_report_asset_inventory",
        "foliosteward_report_insurance_schedule",
        "foliosteward_report_deadline_calendar",
    ):
        tool = next(t for t in tools if t.name == name)
        schema = tool.parameters if hasattr(tool, "parameters") else tool.inputSchema
        properties = schema.get("properties", schema)
        assert "period" in properties
        assert "address" in properties
        description = (tool.description or "").lower()
        assert "generate for me" in description
        assert "mm/yy" in description
        assert "address" in description


def test_playbooks_are_listed_and_readable():
    listed = catalog.list_playbooks(limit=2, offset=0)
    assert listed["total"] >= 8
    assert listed["rows"][0]["body"].startswith("# ")
    assert listed["rows"][0]["steps"]
    research = catalog.get_playbook("jurisdiction-obligations")
    assert "source_url" in research["body"]
    briefing = catalog.get_playbook("counsel-briefing")
    assert "counsel decides" in briefing["body"].lower()
    assert len(listed["rows"]) == 2
    one = catalog.get_playbook("onboard-estate")
    assert "principal" in one["body"].lower()
    commission = catalog.get_playbook("commission-for-asset")
    assert "taskbooth_post_task" in commission["body"]
    assert "`refs`" in commission["body"]
    assert "taskbooth_list_tasks" in commission["body"]
    assert "taskbooth_task_receipts" in commission["body"]
    assert "foliosteward_record_vendor_payment" in commission["body"]
    assert "put the folio ref in `description`" not in commission["body"]
    crew = catalog.get_playbook("fund-crew-member")
    assert "purser_save_member" in crew["body"]
    assert "capped allowances" in crew["body"].lower()
    consultant = catalog.get_playbook("retain-ai-consultant")
    assert "taskbooth_draft_task" in consultant["body"]
    artisan = catalog.get_playbook("dispatch-artisan")
    assert "taskbooth_request_payout" in artisan["body"]
    assert artisan["body"].lstrip().startswith("# Dispatch Vetted Artisan")
    assert artisan["steps"][0].startswith("Call `foliosteward_list_vendors`")
    assert any("taskbooth_request_payout" in step for step in artisan["steps"])


async def test_the_parcel_playbook_names_only_real_tools():
    body = catalog.get_playbook("property-from-parcel")["body"]
    named = set(re.findall(r"`(foliosteward_[a-z_]+)`", body))
    live = {tool.name for tool in await server.mcp.list_tools()}
    assert {
        "foliosteward_lookup_parcel", "foliosteward_save_property_from_parcel",
        "foliosteward_link_goodearth_plot", "foliosteward_create_goodearth_plot",
    } <= named
    assert named <= live
    assert "https://goodearth.tollbooth-dpyc.com/#/plots?block=<goodearth_plot_id>" in body
