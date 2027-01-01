import { useState } from "react";
import { TableShell } from "@tollbooth-dpyc/web/react";
import { listPolicies, type LivePolicy } from "../lib/mcp.ts";
import { todayIso } from "../lib/assetCalendar.ts";
import { usd } from "../lib/money.ts";
import { TABLE_SHELL_COMPACT } from "../lib/tableUi.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";

/** A term that has run out matters only until a later one covers the same things. */
export function openTerms(rows: LivePolicy[], today: string): LivePolicy[] {
  const covered = (row: LivePolicy) => (row.covers ?? []).map((line) => line.subject_ref);
  return rows.filter((row) => row.expires_on > today || covered(row).some((ref) =>
    !rows.some((later) => later.expires_on > row.expires_on && later.coverage === row.coverage && covered(later).includes(ref))));
}

async function everyPolicy(officeId: string): Promise<LivePolicy[]> {
  const rows: LivePolicy[] = [];
  while (true) {
    const page = await listPolicies(officeId, { include_expired: true, limit: 100, offset: rows.length });
    rows.push(...page.rows);
    if (page.rows.length === 0 || rows.length >= page.total) return rows;
  }
}

/** Insurance policies, soonest to end first. */
export function RenewalsPanel({ officeId }: { officeId: string }) {
  const prices = usePriceSignals();
  const [asked, setAsked] = useState(false);
  const mayRead = prices.ready && (prices.mayAutoCall("list_policies") || asked);
  const load = useFolioLoad(mayRead, `renewals:${officeId}`, () => everyPolicy(officeId), "The policies could not be read.");
  const today = todayIso();
  if (load.failed) return <FolioNotice fault={load.fault} message={load.message} onRetry={load.retry} />;
  if (!load.data) {
    return mayRead || !prices.ready
      ? <p className="muted">Reading the policies…</p>
      : <button type="button" className="chip" onClick={() => setAsked(true)}>Show the policies</button>;
  }
  const rows = openTerms(load.data, today);
  if (!rows.length) return <EmptyState scene="yacht" title="No insurance policies on this folio yet." />;
  return (
    <TableShell classNames={TABLE_SHELL_COMPACT}>
      <thead>
        <tr><th>Insurer</th><th>Policy</th><th>Cover</th><th>Call</th><th className="num">Premium</th><th className="num">Ends</th></tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>{row.carrier}</td>
            <td>{row.policy_number}</td>
            <td>{row.coverage.replaceAll("_", " ")}</td>
            <td>{row.vendor_name || "—"}</td>
            <td className="num">{row.premium_usd == null ? "—" : usd(row.premium_usd)}</td>
            <td className="num">{row.expires_on > today ? row.expires_on : `Ran out ${row.expires_on}`}</td>
          </tr>
        ))}
      </tbody>
    </TableShell>
  );
}
