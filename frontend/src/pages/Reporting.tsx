import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { TableShell, tourTarget, useAppShell, useT } from "@tollbooth-dpyc/web/react";
import { TABLE_SHELL_COMPACT } from "../lib/tableUi.ts";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { CardActions } from "../components/CardActions.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { FOLIO_NS } from "../i18n/register.ts";
import { budgetSummary, WHOLE_LIST, listProperties, runReport, type BudgetSummary, type ReportResult, type ReportSection } from "../lib/mcp.ts";
import { BudgetSummaryTable } from "../components/BudgetSummaryTable.tsx";
import {
  DEADLINE_REPORT,
  REPORTS,
  UPCOMING_DEADLINE_COLUMNS,
  agentPrompt,
  columnClass,
  columnLabel,
  packageSections,
  propertyPlace,
  queryForReport,
  reportArgs,
  reportFromQuery,
  sectionTitle,
  showCell,
  upcomingDeadlineRows,
  type ReportId,
} from "../lib/reporting.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { useOffice } from "../office.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { useLens } from "../lens.tsx";

function download(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function PackageTable({
  section,
  t,
  id,
}: {
  section: ReportSection;
  t: (key: string, vars?: Record<string, string | number>) => string;
  id?: string;
}) {
  const columns = section.columns;
  const rows = section.rows.length ? section.rows : [Object.fromEntries(columns.map((column) => [column, ""]))];
  return (
    <section className="report-section" id={id}>
      <h2 className="display report-section-title">{sectionTitle(section, t)}</h2>
      <TableShell classNames={TABLE_SHELL_COMPACT}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} className={columnClass(column)}>
                {columnLabel(column, t)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={String(row.id ?? row.task_id ?? row.vendor_id ?? row.staff_id ?? row.asset_id ?? index)}>
              {columns.map((column) => (
                <td key={column} className={columnClass(column)}>
                  {showCell(row[column])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </TableShell>
      <p className="muted report-count">
        {t("count.of", { shown: section.rows.length, total: section.total })}
      </p>
    </section>
  );
}

export default function Reporting() {
  const t = useT(FOLIO_NS);
  const { session } = useAppShell();
  const { scope, crossOffice, offices, officesFailed, officesFault, officesReady, retryOffices } = useOffice();
  const { lens } = useLens();
  const officeId = crossOffice ? "" : scope;
  const now = new Date();
  const [params, setParams] = useSearchParams();
  const report = reportFromQuery(params.get("report"));
  const budgetsView = params.get("report") === "budgets";
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  // A property belongs to one office, so a choice made in another office does not count here.
  const [chosenProperty, setChosenProperty] = useState({ officeId: "", id: "" });
  const propertyId = chosenProperty.officeId === officeId ? chosenProperty.id : "";
  const [exportFault, setExportFault] = useState(false);
  const [copied, setCopied] = useState(false);
  const properties = useFolioLoad(session.signedIn && Boolean(officeId), `report-properties:${officeId}`, async () => {
    const page = await listProperties(officeId, WHOLE_LIST);
    return page.rows;
  });
  const propertyRows = properties.data ?? [];
  useFolioTour("reporting", Boolean(officeId) && officesReady && !officesFailed && Boolean(properties.data));

  const chosen = REPORTS.find((item) => item.id === report) ?? REPORTS[0];
  const previewKey = `${officeId}:${report}:${year}:${month}:${propertyId}`;
  const preview = useFolioLoad(session.signedIn && Boolean(officeId) && !budgetsView, `report:${previewKey}`, async () => {
    return runReport(report, reportArgs({ officeId, report, year, month, propertyId }));
  });
  const budgetPreview = useFolioLoad(session.signedIn && Boolean(officeId) && budgetsView, `report-budgets:${officeId}:${year}:${propertyId}`, async () => {
    const selected = propertyRows.find((row) => row.id === propertyId);
    const subject = selected ? `folio://office/${officeId}/property/${selected.id}` : "";
    return budgetSummary(officeId, { fiscal_year: year, subject_ref: subject || undefined });
  });

  const calendarNeeded = !budgetsView && report !== DEADLINE_REPORT;
  const calendarKey = `${officeId}:deadlines:${year}:${propertyId}`;
  const calendar = useFolioLoad(session.signedIn && Boolean(officeId) && calendarNeeded, `report:${calendarKey}`, async () => {
    return runReport(DEADLINE_REPORT, reportArgs({ officeId, report: DEADLINE_REPORT, year, month, propertyId }));
  });

  const office = offices.find((row) => row.id === officeId);
  const prompt = agentPrompt({
    report,
    officeName: office?.name || office?.short || "this family office",
    properties: propertyRows,
    propertyId,
    year,
    month,
  });
  const result: ReportResult | null = preview.data;
  const sections = useMemo(() => packageSections(result), [result]);
  const calendarResult: ReportResult | null = calendarNeeded ? calendar.data : preview.data;
  const calendarRows = packageSections(calendarResult)[0]?.rows ?? [];
  const upcomingRows = upcomingDeadlineRows(calendarRows);
  const upcomingSection: ReportSection = {
    id: "upcoming",
    title: t("section.upcoming"),
    columns: [...UPCOMING_DEADLINE_COLUMNS],
    rows: upcomingRows,
    total: upcomingRows.length,
  };

  useEffect(() => {
    if (params.get("report") !== "deadlines") return;
    document.getElementById("deadlines")?.scrollIntoView({ block: "start" });
  }, [params, officeId, calendarResult]);

  function chooseReport(id: ReportId | "budgets") {
    if (id === "budgets") {
      setParams({ report: "budgets" }, { replace: true });
      return;
    }
    const query = queryForReport(id);
    setParams(query ? { report: query } : {}, { replace: true });
  }

  async function generate(format: "json" | "csv" | "markdown") {
    if (!officeId) return;
    setExportFault(false);
    try {
      const answer = await runReport(report, reportArgs({ officeId, report, year, month, propertyId, format }));
      if (format === "json") preview.retry();
      else download(`${answer.report}.${format === "csv" ? "csv" : "md"}`, answer.rendered || "", "text/plain");
    } catch {
      setExportFault(true);
    }
  }

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  function missingText(item: { code?: string; text: string }): string {
    if (!item.code) return item.text;
    const key = `missing.${item.code}`;
    const translated = t(key);
    return translated === key ? item.text : translated;
  }

  function missingLink(link: string): string {
    const key = `link.${link.toLowerCase()}`;
    const translated = t(key);
    return translated === key ? link : translated;
  }

  return (
    <div className="page stack" data-lens={lens}>
      <div>
        <PageHeader title={t("heading.reporting")} />
      </div>

      {officesFailed ? (
        <FolioGhost lens={lens} banner={<FolioNotice fault={officesFault} onRetry={retryOffices} />} />
      ) : null}
      {session.signedIn && !officesFailed && (!officesReady || !officeId) ? (
        <FolioGhost lens={lens} />
      ) : null}
      {!officesFailed && officesReady && !officeId ? (
        <EmptyState
          title={offices.length ? t("office.choose") : t("office.none")}
          scene="manor"
        />
      ) : null}
      {/* The offices answer first, so a refusal is drawn once and stays where it is. */}
      {!officesFailed && officesReady && officeId ? (
        <>
          <section className="card report-controls">
            <div className="nav-row" role="group" aria-label="Report" {...tourTarget("reporting.reports")}>
              {REPORTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={!budgetsView && report === item.id ? "chip chip-on" : "chip"}
                  onClick={() => chooseReport(item.id)}
                >
                  {t(item.labelKey)}
                </button>
              ))}
              <button
                type="button"
                className={budgetsView ? "chip chip-on" : "chip"}
                onClick={() => chooseReport("budgets")}
              >
                Budgets
              </button>
            </div>
            <PackageTable section={upcomingSection} t={t} id="deadlines" />
            {calendarNeeded && calendar.failed ? <FolioNotice fault={calendar.fault} onRetry={calendar.retry} /> : null}
            <div className="report-fields" {...tourTarget("reporting.fields")}>
              {chosen.needsYear ? (
                <label>
                  {t("field.year")}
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
                  {t("field.month")}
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
                {t("field.property")}
                <select value={propertyId} onChange={(event) => setChosenProperty({ officeId, id: event.target.value })}>
                  <option value="">{t("property.all")}</option>
                  {propertyRows.map((row) => (
                    <option key={row.id} value={row.id}>
                      {propertyPlace(row, row.name)}
                    </option>
                  ))}
                </select>
              </label>
              <CardActions>
                <button type="button" className="chip chip-accent" onClick={() => preview.retry()} disabled={preview.loading}>
                  {t("action.prepare")}
                </button>
              </CardActions>
            </div>
          </section>

          {budgetsView ? (
            <>
              {budgetPreview.failed ? <FolioNotice fault={budgetPreview.fault} onRetry={budgetPreview.retry} /> : null}
              {!budgetPreview.failed && budgetPreview.data && budgetPreview.data.rows.length === 0 ? (
                <EmptyState scene="manor" title="No budgets on this folio yet." />
              ) : null}
              {!budgetPreview.failed && budgetPreview.data && budgetPreview.data.rows.length ? (
                <section className="card">
                  <h2 className="display report-section-title">Budget vs actual</h2>
                  <BudgetSummaryTable summary={budgetPreview.data as BudgetSummary} />
                </section>
              ) : null}
            </>
          ) : (
          <>
          <section className="card report-prompt" {...tourTarget("reporting.prompt")}>
            <div className="report-prompt-row">
              <span className="kicker">{t("prompt.label")}</span>
              <button type="button" className="chip" onClick={() => void copyPrompt()}>
                {copied ? t("action.copied") : t("action.copy")}
              </button>
            </div>
            <p className="report-prompt-text">{prompt}</p>
          </section>

          {preview.loading || budgetPreview.loading ? <FolioGhost lens={lens} /> : null}
          {properties.failed ? (
            <FolioGhost lens={lens} banner={<FolioNotice fault={properties.fault} onRetry={properties.retry} />} />
          ) : null}
          {preview.failed ? (
            <FolioGhost lens={lens} banner={<FolioNotice fault={preview.fault} onRetry={preview.retry} />} />
          ) : null}
          {exportFault ? <FolioNotice fault="unreachable" onRetry={() => generate("csv")} /> : null}

          {result?.missing?.length ? (
            <ul className="report-notes">
              {result.missing.map((item) => (
                <li key={item.code ?? item.text}>
                  {missingText(item)} <Link to={item.href}>{missingLink(item.link)}</Link>
                </li>
              ))}
            </ul>
          ) : null}

          {result
            ? sections.map((section) => <PackageTable key={section.id} section={section} t={t} />)
            : null}

          {result ? (
            <CardActions>
              <button type="button" className="chip" onClick={() => generate("csv")}>
                {t("action.csv")}
              </button>
              <button type="button" className="chip" onClick={() => generate("markdown")}>
                {t("action.markdown")}
              </button>
            </CardActions>
          ) : null}

          {result?.questions?.length ? (
            <section className="card report-questions">
              <h2 className="display report-section-title">{t("questions")}</h2>
              <ul className="report-notes">
                {result.questions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <p className="muted report-note">{t("note.advice")}</p>
          </>
          )}
        </>
      ) : null}
    </div>
  );
}
