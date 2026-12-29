import { useMemo, useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "../components/FolioNotice.tsx";
import { listProperties, runReport, type LiveProperty, type ReportResult } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useOffice } from "../office.tsx";

const REPORTS = [
  { id: "report_expense_register", label: "Expenses", needsMonth: true },
  { id: "report_tax_package", label: "Tax package", needsMonth: false },
  { id: "report_vendor_roster", label: "Vendors", needsMonth: false },
  { id: "report_payroll_summary", label: "Payroll", needsMonth: false },
  { id: "report_asset_inventory", label: "Assets", needsMonth: false },
  { id: "report_insurance_schedule", label: "Insurance", needsMonth: false },
  { id: "report_deadline_calendar", label: "Deadlines", needsMonth: false },
] as const;

const NUMERIC = new Set(["amount", "payments", "wages", "assessed_total", "assessed_year", "year", "month"]);

function columnsFor(rows: Record<string, unknown>[]): string[] {
  const keys = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (key === "sources" || key === "dates" || key === "rule" || key === "your_roles") continue;
      keys.add(key);
    }
  }
  return [...keys].slice(0, 8);
}

function show(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : value.toFixed(2);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return "";
  return String(value);
}

function download(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export default function Reporting({
  initial = "report_expense_register",
  heading = "Reporting",
}: {
  initial?: (typeof REPORTS)[number]["id"];
  heading?: string;
}) {
  const { session } = useAppShell();
  const { scope, crossOffice, offices, officesFailed, officesFault, officesReady, retryOffices } = useOffice();
  const officeId = crossOffice ? "" : scope;
  const now = new Date();
  const [report, setReport] = useState<(typeof REPORTS)[number]["id"]>(initial);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [propertyId, setPropertyId] = useState("");
  const [result, setResult] = useState<ReportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState(false);

  const properties = useFolioLoad(session.signedIn && Boolean(officeId), officeId, async () => {
    const page = await listProperties(officeId);
    return page.rows;
  });

  const chosen = REPORTS.find((item) => item.id === report) ?? REPORTS[0];
  const columns = useMemo(() => columnsFor(result?.rows ?? []), [result]);
  const kind = folioKind(session.signedIn, fault, busy, result?.rows.length ?? 0);

  async function generate(format: "json" | "csv" | "markdown") {
    if (!officeId) return;
    setBusy(true);
    setFault(false);
    try {
      const args: Record<string, unknown> = { office_id: officeId, format };
      if (report !== "report_asset_inventory" && report !== "report_insurance_schedule") args.year = year;
      if (chosen.needsMonth) args.month = month;
      if (propertyId) args.property_id = propertyId;
      const answer = await runReport(report, args);
      if (format === "json") setResult(answer);
      else download(`${answer.report}.${format === "csv" ? "csv" : "md"}`, answer.rendered || "", "text/plain");
    } catch {
      setResult(null);
      setFault(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page stack">
      <div>
        <div className="kicker">Family office</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          {heading}
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          Prepare inputs for your CPA and counsel. They decide tax and legal treatment.
        </p>
      </div>

      {officesFailed ? <FolioNotice fault={officesFault} onRetry={retryOffices} /> : null}
      {!officesFailed && !officesReady ? <FolioSource kind="loading" noun="offices" /> : null}
      {!officesFailed && officesReady && !officeId ? (
        <EmptyState
          title={offices.length ? "Choose one family office to prepare a report." : "No family office yet."}
          scene="manor"
        />
      ) : null}
      {!officesFailed && officeId ? (
        <>
          <section className="card report-controls">
            <div className="nav-row" role="group" aria-label="Report">
              {REPORTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={report === item.id ? "chip chip-on" : "chip"}
                  onClick={() => {
                    setReport(item.id);
                    setResult(null);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="report-fields">
              {report !== "report_asset_inventory" && report !== "report_insurance_schedule" ? (
                <label>
                  Year
                  <input
                    className="num"
                    type="number"
                    min={2000}
                    max={2100}
                    value={year}
                    onChange={(event) => setYear(Number(event.target.value))}
                  />
                </label>
              ) : null}
              {chosen.needsMonth ? (
                <label>
                  Month
                  <input
                    className="num"
                    type="number"
                    min={1}
                    max={12}
                    value={month}
                    onChange={(event) => setMonth(Number(event.target.value))}
                  />
                </label>
              ) : null}
              <label>
                Property
                <select value={propertyId} onChange={(event) => setPropertyId(event.target.value)}>
                  <option value="">All properties</option>
                  {(properties.data ?? []).map((row: LiveProperty) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="chip chip-accent" onClick={() => generate("json")} disabled={busy}>
                Prepare
              </button>
            </div>
          </section>

          <FolioSource kind={result ? kind : properties.failed ? "unavailable" : "empty"} noun="report" />
          {properties.failed ? <FolioNotice fault={properties.fault} onRetry={properties.retry} /> : null}
          {fault ? <FolioNotice fault="unreachable" onRetry={() => generate("json")} /> : null}

          {result?.flag ? <p className="muted">{result.flag}</p> : null}
          {result?.gaps?.length ? (
            <ul className="report-notes">
              {result.gaps.map((gap) => (
                <li key={gap}>{gap}</li>
              ))}
            </ul>
          ) : null}

          {result && result.rows.length === 0 ? (
            <EmptyState title="Nothing on the folio for this report." scene="manor" scale="panel" />
          ) : null}

          {result && result.rows.length ? (
            <>
              <div className="nav-row">
                <button type="button" className="chip" onClick={() => generate("csv")}>
                  CSV
                </button>
                <button type="button" className="chip" onClick={() => generate("markdown")}>
                  Markdown
                </button>
              </div>
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      {columns.map((column) => (
                        <th key={column} className={NUMERIC.has(column) ? "num" : undefined}>
                          {column.replaceAll("_", " ")}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((row, index) => (
                      <tr key={String(row.id ?? row.work_order_id ?? row.vendor_id ?? row.staff_id ?? row.asset_id ?? index)}>
                        {columns.map((column) => (
                          <td key={column} className={NUMERIC.has(column) ? "num" : undefined}>
                            {show(row[column])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted report-count">
                <span className="num">{result.rows.length}</span> of <span className="num">{result.total}</span>
              </p>
            </>
          ) : null}

          {result?.questions?.length ? (
            <section className="card" style={{ padding: "0.9rem" }}>
              <h2 className="display" style={{ fontSize: "1.05rem", margin: "0 0 0.4rem" }}>
                Questions
              </h2>
              <ul className="report-notes">
                {result.questions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
