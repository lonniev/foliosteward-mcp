import { sentence } from "./assetCalendar.ts";
import type { LivePolicy } from "./mcp.ts";
import { usd } from "./money.ts";

/** Cover ends as its last date begins, so a policy is not in force on that day. */
export function inForce(policy: LivePolicy, today: string): boolean {
  return policy.expires_on > today;
}

/** One thing's policies, without the terms that ran out and have a later one in their place. */
export function openTerms(rows: LivePolicy[], today: string): LivePolicy[] {
  return rows.filter((row) => inForce(row, today)
    || !rows.some((later) => later.expires_on > row.expires_on && later.coverage === row.coverage));
}

/** What a policy says beyond its insurer and its dates. */
export function policyFacts(policy: LivePolicy): [string, string][] {
  return [
    ["Cover", sentence(policy.coverage.replaceAll("_", " "))],
    ["Policy", policy.policy_number],
    ...(policy.premium_usd != null ? [["Premium", usd(policy.premium_usd)] as [string, string]] : []),
    ...(policy.vendor_name ? [["Call", policy.vendor_name] as [string, string]] : []),
  ];
}
