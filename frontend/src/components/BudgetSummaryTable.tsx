import { TableShell } from "@tollbooth-dpyc/web/react";
import type { BudgetSummary, BudgetSummaryRow } from "../lib/mcp.ts";
import { usdExact, varianceLabel, varianceTone } from "../lib/money.ts";
import { TABLE_SHELL_COMPACT } from "../lib/tableUi.ts";

function Variance({ row }: { row: BudgetSummaryRow }) {
  const tone = varianceTone(row.remaining, row.budgeted);
  const klass = tone === "ok" ? "badge badge-ok" : "badge badge-warn";
  return <span className={klass}>{varianceLabel(row.variance_pct)}</span>;
}

export function BudgetSummaryTable({ summary }: { summary: BudgetSummary }) {
  const rows = [...summary.rows, { ...summary.total, category: "total" }];
  return (
    <TableShell classNames={TABLE_SHELL_COMPACT}>
      <thead>
        <tr>
          <th>Category</th>
          <th className="num">Budgeted</th>
          <th className="num">Actual</th>
          <th className="num">Pending</th>
          <th className="num">Remaining</th>
          <th className="num">Variance</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.category}>
            <td>{row.category.replaceAll("_", " ")}</td>
            <td className="num">{usdExact(row.budgeted)}</td>
            <td className="num">{usdExact(row.paid)}</td>
            <td className="num">{usdExact(row.pending)}</td>
            <td className="num">{usdExact(row.remaining)}</td>
            <td className="num"><Variance row={row} /></td>
          </tr>
        ))}
      </tbody>
    </TableShell>
  );
}
