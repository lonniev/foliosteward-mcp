import { CalendarClock, ChartColumn, Check, Copy, Download, FileText, House, Receipt, ShieldCheck, Store, Users } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { InfoTip, TableShell, tourTarget, useAppShell, useT } from "@tollbooth-dpyc/web/react";
import { BudgetSummaryTable } from "../components/BudgetSummaryTable.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { FOLIO_NS } from "../i18n/register.ts";
import { useLens } from "../lens.tsx";
import { budgetSummary, WHOLE_LIST, listProperties, runReport, type ReportMissing, type ReportSection } from "../lib/mcp.ts";
import { usdExact } from "../lib/money.ts";
import {
  BUDGETS,
  DEADLINE_REPORT,
  MONTHS,
  REPORTS,
  agentPrompt,
  budgetSection,
  columnClass,
  columnLabel,
  deadlineSections,
  packageSections,
  propertyPlace,
  queryForReport,
  readWholeReport,
  readableColumns,
  reportArgs,
  reportFromQuery,
  sectionTitle,
  sectionsCsv,
  showCell,
  type PageReportId,
} from "../lib/reporting.ts";
import { TABLE_SHELL_COMPACT } from "../lib/tableUi.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { useMedia } from "../lib/useMedia.ts";
import { useOffice } from "../office.tsx";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

const byId = (id: string) => REPORTS.find((item) => item.id === id) ?? REPORTS[0];

/** Every report, with the question it answers. */
const CATALOG = [
  { ...byId("report_expense_register"), icon: Receipt, says: "says.expenses" },
  { ...BUDGETS, icon: ChartColumn, says: "says.budgets" },
  { ...byId("report_deadline_calendar"), icon: CalendarClock, says: "says.deadlines" },
  { ...byId("report_tax_package"), icon: FileText, says: "says.tax" },
  { ...byId("report_vendor_roster"), icon: Store, says: "says.vendors" },
  { ...byId("report_payroll_summary"), icon: Users, says: "says.payroll" },
  { ...byId("report_asset_inventory"), icon: House, says: "says.assets" },
  { ...byId("report_insurance_schedule"), icon: ShieldCheck, says: "says.insurance" },
];

function download(name: string, text: string) {
  // The mark at the front is what makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function ReportTable({ section, title, empty, narrow, t }: { section: ReportSection; title?: string; empty: ReactNode; narrow: boolean; t: Translate }) {
  const columns = readableColumns(section, narrow);
  return (
    <section className="report-section">
      {title ? <h3 className="display report-section-title">{title}</h3> : null}
      <TableShell classNames={TABLE_SHELL_COMPACT}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} className={columnClass(column)}>{columnLabel(column, t)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {section.rows.map((row, index) => (
            <tr key={index}>
              {columns.map((column) => (
                <td key={column} className={columnClass(column)}>
                  {showCell(column, row[column], t) || <span className="muted" aria-hidden="true">—</span>}
                </td>
              ))}
            </tr>
          ))}
          {section.rows.length ? null : (
            <tr><td className="report-empty" colSpan={columns.length}>{empty}</td></tr>
          )}
        </tbody>
      </TableShell>
    </section>
  );
}

function PromptCard({ prompt, t }: { prompt: string; t: Translate }) {
  const [copied, setCopied] = useState(false);
  const Icon = copied ? Check : Copy;

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="card report-next" aria-labelledby="report-prompt-title" {...tourTarget("reporting.prompt")}>
      <div className="report-next-head">
        <h3 id="report-prompt-title" className="display report-section-title">{t("prompt.title")}</h3>
        <button type="button" className="chip report-action" onClick={() => void copy()}>
          <Icon aria-hidden size={16} strokeWidth={1.5} />
          {copied ? t("action.copied") : t("action.copyPrompt")}
        </button>
      </div>
      <p>{t("prompt.says")} <Link to="/harness">{t("prompt.connect")}</Link></p>
      <details>
        <summary>{t("prompt.read")}</summary>
        <p className="report-prompt-text">{prompt}</p>
      </details>
    </section>
  );
}

export default function Reporting() {
  const t = useT(FOLIO_NS);
  const { session } = useAppShell();
  const { scope, crossOffice, offices, officesFailed, officesFault, officesReady, retryOffices } = useOffice();
  const { lens } = useLens();
  const narrow = useMedia("(max-width: 60rem)");
  const officeId = crossOffice ? "" : scope;
  const now = new Date();
  const [params, setParams] = useSearchParams();
  const report = reportFromQuery(params.get("report"));
  const chosen = CATALOG.find((item) => item.id === report) ?? CATALOG[0];
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  // A property belongs to one office, so a choice made in another office does not count here.
  const [chosenProperty, setChosenProperty] = useState({ officeId: "", id: "" });
  const propertyId = chosen.byProperty && chosenProperty.officeId === officeId ? chosenProperty.id : "";
  const open = session.signedIn && Boolean(officeId);
  const properties = useFolioLoad(open, `report-properties:${officeId}`, async () => (await listProperties(officeId, WHOLE_LIST)).rows);
  const propertyRows = properties.data ?? [];

  const args = [officeId, report, chosen.needsYear ? year : "", chosen.needsMonth ? month : "", propertyId].join(":");
  const packaged = useFolioLoad(open && report !== "budgets", `report:${args}`, async () =>
    report === "budgets" ? null : readWholeReport((more) => runReport(report, more), reportArgs({ officeId, report, year, month, propertyId })));
  const budgets = useFolioLoad(open && report === "budgets", `report-budgets:${args}`, () =>
    budgetSummary(officeId, { fiscal_year: year, subject_ref: propertyId ? `folio://office/${officeId}/property/${propertyId}` : undefined }));
  const read = report === "budgets" ? budgets : packaged;
  useFolioTour("reporting", open && officesReady && !officesFailed && Boolean(read.data));

  const result = report === "budgets" ? null : packaged.data;
  const sections = useMemo(() => {
    if (report === "budgets") return budgets.data ? [budgetSection(budgets.data)] : [];
    if (report === DEADLINE_REPORT && result) return deadlineSections(result.rows, t("property.all"));
    return packageSections(result ?? null);
  }, [report, budgets.data, result, t]);
  const hasRows = sections.some((section) => section.rows.length > 0);

  const notes: ReportMissing[] = report === "budgets" && budgets.data && !hasRows
    ? [{ code: "budgets.none", text: "", href: "/folio/budgets?lens=steward", link: "Budgets" }]
    : result?.missing ?? [];
  // With nothing to list, the table itself says so; the rest are gaps in what it does list.
  const nothing = hasRows ? undefined : notes[0];
  const gaps = notes.filter((item) => item !== nothing);

  const office = offices.find((row) => row.id === officeId);
  const thisYear = now.getFullYear();
  const totals = Object.entries(result?.totals ?? {}).filter(([, amount]) => amount > 0);

  function choose(id: PageReportId) {
    const query = queryForReport(id);
    setParams(query ? { report: query } : {}, { replace: true });
  }

  function save() {
    const when = [chosen.needsYear ? year : "", chosen.needsMonth ? String(month).padStart(2, "0") : ""].filter(Boolean);
    download(`${[queryForReport(chosen.id) ?? "expenses", ...when].join("-")}.csv`, sectionsCsv(sections, t));
  }

  function say(prefix: string, key: string, fallback: string): string {
    const translated = t(`${prefix}.${key}`);
    return translated === `${prefix}.${key}` ? fallback : translated;
  }

  function note(item: ReportMissing): ReactNode {
    return (
      <>
        {say("missing", item.code ?? "", item.text)}{" "}
        {item.href
          ? <Link to={item.href}>{say("link", item.link.toLowerCase(), item.link)}</Link>
          : <InfoTip label={t("fix.title")} text={t("fix.ai")} />}
      </>
    );
  }

  if (officesFailed || (session.signedIn && !officesReady) || !officeId) {
    return (
      <div className="page folio-page stack" data-lens={lens}>
        <PageHeader title={t("heading.reporting")} />
        {officesFailed ? (
          <FolioGhost lens={lens} banner={<FolioNotice fault={officesFault} onRetry={retryOffices} />} />
        ) : (
          <>
            <FolioGhost lens={lens} />
            {officesReady ? <EmptyState title={offices.length ? t("office.choose") : t("office.none")} scene="manor" /> : null}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="page folio-page stack" data-lens={lens}>
      <div className="report-title">
        <PageHeader title={t("heading.reporting")} />
        <InfoTip label={t("heading.reporting")} text={t("tip.reporting")} />
      </div>
      <div className="report-layout">
        {narrow ? (
          <label className="report-pick" {...tourTarget("reporting.reports")}>
            {t("field.report")}
            <select className="field" value={report} onChange={(event) => choose(event.target.value as PageReportId)}>
              {CATALOG.map((item) => <option key={item.id} value={item.id}>{t(item.labelKey)}</option>)}
            </select>
            <span>{t(chosen.says)}</span>
          </label>
        ) : (
          <nav className="report-list" aria-label={t("field.report")} {...tourTarget("reporting.reports")}>
            {CATALOG.map(({ id, icon: Icon, labelKey, says }) => (
              <button key={id} type="button" className="report-choice" aria-label={t(labelKey)} aria-current={id === report ? "page" : undefined} onClick={() => choose(id)}>
                <Icon aria-hidden size={20} strokeWidth={1.5} />
                <span><strong>{t(labelKey)}</strong><small>{t(says)}</small></span>
              </button>
            ))}
          </nav>
        )}

        <div className="report-main">
          <section className="card report-sheet" aria-labelledby="report-name">
            <div className="report-bar" {...tourTarget("reporting.fields")}>
              <h2 id="report-name" className="display">{t(chosen.labelKey)}</h2>
              {chosen.needsMonth ? (
                <select className="field" aria-label={t("field.month")} value={month} onChange={(event) => setMonth(Number(event.target.value))}>
                  {MONTHS.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
                </select>
              ) : null}
              {chosen.needsYear ? (
                <select className="field" aria-label={t("field.year")} value={year} onChange={(event) => setYear(Number(event.target.value))}>
                  {Array.from({ length: 9 }, (_, index) => thisYear + 1 - index).map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              ) : null}
              {chosen.byProperty ? (
                <select className="field report-property" aria-label={t("field.property")} value={propertyId} onChange={(event) => setChosenProperty({ officeId, id: event.target.value })}>
                  <option value="">{t("property.all")}</option>
                  {propertyRows.map((row) => <option key={row.id} value={row.id}>{row.name || propertyPlace(row)}</option>)}
                </select>
              ) : null}
              <button type="button" className="chip report-action" onClick={save} disabled={!hasRows}>
                <Download aria-hidden size={16} strokeWidth={1.5} />
                {t("action.download")}
              </button>
            </div>

            {properties.failed && !read.failed ? <FolioNotice fault={properties.fault} onRetry={properties.retry} /> : null}
            {read.failed ? <FolioGhost lens="steward" banner={<FolioNotice fault={read.fault} onRetry={read.retry} />} /> : null}
            {!read.failed && !read.data ? <FolioGhost lens="steward" /> : null}

            {!read.failed && read.data ? (
              <>
                {totals.length ? (
                  <dl className="report-totals">
                    {totals.map(([status, amount]) => (
                      <div key={status}><dt>{t(`total.${status}`)}</dt><dd className="num">{usdExact(amount)}</dd></div>
                    ))}
                  </dl>
                ) : null}
                {gaps.length ? (
                  <div className="report-gaps">
                    <h3 className="kicker">{t("fix.title")}</h3>
                    <ul>{gaps.map((item) => <li key={item.code ?? item.text}>{note(item)}</li>)}</ul>
                  </div>
                ) : null}
                {report === "budgets" && hasRows && budgets.data
                  ? <BudgetSummaryTable summary={budgets.data} />
                  : sections.map((section) => (
                    <ReportTable
                      key={section.id}
                      section={section}
                      title={sections.length > 1 ? sectionTitle(section, t) : undefined}
                      empty={nothing ? note(nothing) : t("nothing")}
                      narrow={narrow}
                      t={t}
                    />
                  ))}
              </>
            ) : null}
          </section>

          {report !== "budgets" && result ? (
            <div className="report-after">
              <PromptCard
                t={t}
                prompt={agentPrompt({
                  report,
                  officeName: office?.name || office?.short || "this family office",
                  properties: propertyRows,
                  propertyId,
                  year,
                  month,
                })}
              />
              {result.questions?.length ? (
                <section className="card report-next">
                  <h3 className="display report-section-title">{t("questions")}</h3>
                  <ul>{result.questions.map((question) => <li key={question}>{question}</li>)}</ul>
                  <p className="muted">{t("note.advice")}</p>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
