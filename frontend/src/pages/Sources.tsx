import { useState } from "react";
import { Link } from "react-router-dom";
import { clampPage } from "@tollbooth-dpyc/web";
import { PageControls, TableShell, tourTarget, useAppShell, useT } from "@tollbooth-dpyc/web/react";
import { FolioNotice } from "../components/FolioNotice.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { FOLIO_NS } from "../i18n/register.ts";
import { listObligations, type ObligationRow } from "../lib/mcp.ts";
import { useOffice } from "../office.tsx";
import { PAGE_CONTROLS, TABLE_SHELL_COMPACT, pageFromOffset } from "../lib/tableUi.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";

const YOUR_PLACES = "mine";

const JURISDICTIONS = [
  { id: YOUR_PLACES, labelKey: "jurisdiction.mine" },
  { id: "all", labelKey: "jurisdiction.all" },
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
  const { scope } = useOffice();
  const [jurisdiction, setJurisdiction] = useState<string>(YOUR_PLACES);
  const [offset, setOffset] = useState(0);
  const mine = jurisdiction === YOUR_PLACES;
  const sources = useFolioLoad(session.signedIn, `sources:${mine ? scope : ""}:${jurisdiction}:${offset}`, async () => {
    return listObligations(mine ? "" : jurisdiction, 50, offset, mine ? scope : "");
  });
  const rows = sources.data?.rows ?? [];
  const total = sources.data?.total ?? 0;
  const showTable = Boolean(sources.data) && !sources.failed;
  useFolioTour("sources", showTable);

  return (
    <div className="page stack">
      <div>
        <PageHeader title="Sources" />
      </div>

      {sources.failed ? <FolioGhost lens="steward" banner={<FolioNotice fault={sources.fault} onRetry={sources.retry} />} /> : null}

      <section className="card report-controls" {...tourTarget("sources.where")}>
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
              <option key={item.id} value={item.id}>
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
        <TableShell classNames={TABLE_SHELL_COMPACT}>
          <thead {...tourTarget("sources.list")}>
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
        </TableShell>
      ) : null}

      {total > 50 ? (
        <PageControls
          page={clampPage(pageFromOffset(offset, 50), total, 50)}
          pageSize={50}
          total={total}
          onPage={(next) => setOffset(next * 50)}
          hideSinglePage
          classNames={PAGE_CONTROLS}
        />
      ) : null}

      <p className="muted report-note">{t("note.advice")}</p>
    </div>
  );
}
