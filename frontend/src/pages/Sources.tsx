import { useState } from "react";
import { Link } from "react-router-dom";
import { useAppShell, useT } from "@tollbooth-dpyc/web/react";
import { FolioNotice, FolioSource } from "../components/FolioNotice.tsx";
import { FOLIO_NS } from "../i18n/register.ts";
import { listObligations, type ObligationRow } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";

const JURISDICTIONS = [
  { id: "", labelKey: "jurisdiction.all" },
  { id: "US", labelKey: "jurisdiction.us" },
  { id: "CA", labelKey: "jurisdiction.ca" },
  { id: "TX", labelKey: "jurisdiction.tx" },
  { id: "FL", labelKey: "jurisdiction.fl" },
  { id: "VA", labelKey: "jurisdiction.va" },
  { id: "VT", labelKey: "jurisdiction.vt" },
] as const;

function reviewKey(row: ObligationRow): string {
  if (row.verified && row.review === "verified") return "review.verified";
  if (row.review === "needs_review") return "review.needs";
  if (row.review === "none_found") return "review.none";
  if (row.review === "gap") return "review.gap";
  return "review.unverified";
}

export default function Sources() {
  const t = useT(FOLIO_NS);
  const { session } = useAppShell();
  const [jurisdiction, setJurisdiction] = useState("");
  const [offset, setOffset] = useState(0);
  const sources = useFolioLoad(session.signedIn, `${jurisdiction}:${offset}`, async () => {
    return listObligations(jurisdiction, 50, offset);
  });
  const rows = sources.data?.rows ?? [];
  const total = sources.data?.total ?? 0;
  const showTable = Boolean(sources.data) && !sources.failed;

  return (
    <div className="page stack">
      <div>
        <div className="kicker">{t("kicker.reporting")}</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          {t("heading.sources")}
        </h1>
      </div>

      {sources.loading ? <FolioSource kind="loading" noun="sources" /> : null}
      {sources.failed ? <FolioNotice fault={sources.fault} onRetry={sources.retry} /> : null}

      <section className="card report-controls">
        <label>
          {t("field.jurisdiction")}
          <select
            value={jurisdiction}
            onChange={(event) => {
              setJurisdiction(event.target.value);
              setOffset(0);
            }}
          >
            {JURISDICTIONS.map((item) => (
              <option key={item.id || "all"} value={item.id}>
                {t(item.labelKey)}
              </option>
            ))}
          </select>
        </label>
      </section>

      {sources.data?.coverage ? (
        <p className="muted">
          {t("sources.coverage", { coverage: sources.data.coverage })}{" "}
          <Link to="/harness">{t("link.harness")}</Link>
        </p>
      ) : null}

      {showTable && rows.length === 0 && !sources.data?.coverage ? (
        <p className="muted">
          {t("sources.record")} <Link to="/harness">{t("link.harness")}</Link>
        </p>
      ) : null}

      {showTable ? (
        <div className="table-wrap">
          <table className="data data-compact">
            <thead>
              <tr>
                <th>{t("sources.obligation")}</th>
                <th>{t("sources.place")}</th>
                <th className="date">{t("sources.asOf")}</th>
                <th>{t("sources.review")}</th>
                <th>{t("sources.source")}</th>
              </tr>
            </thead>
            <tbody>
              {(rows.length ? rows : [{ id: "empty" } as ObligationRow]).map((row) => (
                <tr key={row.id}>
                  <td>{row.title || ""}</td>
                  <td>{row.jurisdiction_code || ""}</td>
                  <td className="date">{row.as_of || ""}</td>
                  <td>{row.title ? t(reviewKey(row)) : ""}</td>
                  <td>
                    {row.source_url ? (
                      <a href={row.source_url} target="_blank" rel="noreferrer">
                        {row.source_title || t("sources.source")}
                      </a>
                    ) : row.title ? (
                      t("sources.noSource")
                    ) : (
                      ""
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
            {t("action.previous")}
          </button>
          <button type="button" className="chip" disabled={offset + 50 >= total} onClick={() => setOffset(offset + 50)}>
            {t("action.next")}
          </button>
          <span className="muted">{t("count.of", { shown: Math.min(offset + rows.length, total), total })}</span>
        </div>
      ) : null}

      <p className="muted report-note">{t("note.advice")}</p>
    </div>
  );
}
