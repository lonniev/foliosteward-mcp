import { useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "../components/FolioNotice.tsx";
import { listObligations, type ObligationRow } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";

const JURISDICTIONS = [
  { id: "", label: "All" },
  { id: "US", label: "Federal" },
  { id: "CA", label: "California" },
  { id: "TX", label: "Texas" },
  { id: "FL", label: "Florida" },
  { id: "VA", label: "Virginia" },
  { id: "VT", label: "Vermont" },
] as const;

function reviewLabel(row: ObligationRow): string {
  if (row.verified && row.review === "verified") return "Verified";
  if (row.review === "needs_review") return "Needs review";
  if (row.review === "none_found") return "None found";
  if (row.review === "gap") return "Gap";
  return "Unverified";
}

export default function Sources() {
  const { session } = useAppShell();
  const [jurisdiction, setJurisdiction] = useState("");
  const [offset, setOffset] = useState(0);
  const sources = useFolioLoad(session.signedIn, `${jurisdiction}:${offset}`, async () => {
    return listObligations(jurisdiction, 50, offset);
  });
  const rows = sources.data?.rows ?? [];
  const kind = folioKind(session.signedIn, sources.failed, sources.loading, rows.length);
  const total = sources.data?.total ?? 0;

  return (
    <div className="page stack">
      <div>
        <div className="kicker">Reporting</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          Sources
        </h1>
        <p className="muted" style={{ margin: 0 }}>
          Obligations from the folio catalog. FolioSteward prepares inputs. Your CPA and counsel decide.
        </p>
      </div>

      <FolioSource kind={kind} noun="sources" />
      {sources.failed ? <FolioNotice fault={sources.fault} onRetry={sources.retry} /> : null}

      <section className="card report-controls">
        <label>
          Jurisdiction
          <select
            value={jurisdiction}
            onChange={(event) => {
              setJurisdiction(event.target.value);
              setOffset(0);
            }}
          >
            {JURISDICTIONS.map((item) => (
              <option key={item.id || "all"} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </section>

      {sources.data?.coverage ? (
        <p className="muted">
          {sources.data.coverage}. See the jurisdiction-obligations playbook.
        </p>
      ) : null}

      {kind === "empty" && !sources.data?.coverage ? (
        <EmptyState title="No obligations in this view." scene="manor" scale="panel" />
      ) : null}

      {rows.length ? (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Obligation</th>
                <th>Place</th>
                <th>As of</th>
                <th>Review</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.title}</td>
                  <td>{row.jurisdiction_code}</td>
                  <td className="num">{row.as_of || ""}</td>
                  <td>{reviewLabel(row)}</td>
                  <td>
                    {row.source_url ? (
                      <a href={row.source_url} target="_blank" rel="noreferrer">
                        {row.source_title || "Source"}
                      </a>
                    ) : (
                      "No source recorded"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {total > 50 ? (
        <div className="nav-row">
          <button type="button" className="chip" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>
            Previous
          </button>
          <button type="button" className="chip" disabled={offset + 50 >= total} onClick={() => setOffset(offset + 50)}>
            Next
          </button>
          <span className="muted">
            <span className="num">{Math.min(offset + rows.length, total)}</span> of <span className="num">{total}</span>
          </span>
        </div>
      ) : null}
    </div>
  );
}
