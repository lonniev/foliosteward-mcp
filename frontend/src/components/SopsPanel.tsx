import { useEffect, useMemo, useState } from "react";
import { clampPage } from "@tollbooth-dpyc/web";
import { PageControls } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { FolioGhost } from "./FolioGhost.tsx";
import { CardActions } from "./CardActions.tsx";
import { completeSop, deleteSop, listSops, saveSop, type LiveSop } from "../lib/mcp.ts";
import { dueTone } from "../lib/money.ts";
import { PAGE_CONTROLS, pageFromOffset } from "../lib/tableUi.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { OfficeBadge } from "../office.tsx";

const CATEGORIES = ["maintenance", "housekeeping", "storm_readiness", "seasonal", "vendor_protocol", "general"] as const;
const CADENCES = ["monthly", "quarterly", "annual", "seasonal", "on_demand"] as const;
const PAGE_SIZE = 20;

type SubjectOption = { ref: string; label: string };

function dueBadge(nextDue: string) {
  const tone = dueTone(nextDue);
  if (tone === "none") return <span className="muted">No date</span>;
  const klass = tone === "overdue" ? "badge badge-warn" : tone === "soon" ? "badge badge-warn" : "badge badge-ok";
  const label = tone === "overdue" ? "Overdue" : tone === "soon" ? "Due soon" : "Due";
  return (
    <span className={klass}>
      {label} · <time className="num" dateTime={nextDue}>{nextDue}</time>
    </span>
  );
}

export function SopsPanel({
  officeId,
  subjects,
  canWrite,
  hideHeading = false,
}: {
  officeId: string;
  subjects: SubjectOption[];
  canWrite: boolean;
  hideHeading?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState("");
  const [fault, setFault] = useState("");
  const [offset, setOffset] = useState(0);
  const [draft, setDraft] = useState({
    title: "",
    subject_ref: subjects[0]?.ref ?? "",
    category: "maintenance",
    cadence: "monthly",
    next_due: "",
    steps: "",
    assignee: "",
    notes: "",
  });
  const load = useFolioLoad(Boolean(officeId) && officeId !== "all", `${officeId}:${offset}`, async () => {
    const page = await listSops(officeId, { limit: PAGE_SIZE, offset });
    return page;
  });

  const rows = load.data?.rows ?? [];
  const total = load.data?.total ?? rows.length;
  useEffect(() => {
    if (load.data && !hideHeading) rememberSectionCount("sops", load.data.total);
  }, [hideHeading, load.data]);
  const page = clampPage(pageFromOffset(offset, PAGE_SIZE), total, PAGE_SIZE);
  const subjectLabel = useMemo(() => {
    const map = new Map(subjects.map((item) => [item.ref, item.label]));
    return (ref: string) => map.get(ref) || ref;
  }, [subjects]);

  async function save() {
    setFault("");
    try {
      await saveSop({
        office_id: officeId,
        title: draft.title,
        subject_ref: draft.subject_ref,
        category: draft.category,
        cadence: draft.cadence,
        next_due: draft.next_due,
        steps: draft.steps.split("\n").map((line) => line.trim()).filter(Boolean),
        assignee: draft.assignee,
        notes: draft.notes,
      });
      setAdding(false);
      setDraft({ ...draft, title: "", steps: "", notes: "", next_due: "" });
      load.retry();
    } catch {
      setFault("The SOP could not be saved.");
    }
  }

  async function complete(row: LiveSop, withOrder: boolean) {
    setFault("");
    try {
      await completeSop({ sop_id: row.id, create_work_order: withOrder });
      load.retry();
    } catch {
      setFault("The SOP run could not be saved.");
    }
  }

  async function archive(row: LiveSop) {
    setFault("");
    try {
      await deleteSop(row.id, true);
      load.retry();
    } catch {
      setFault("The SOP could not be archived.");
    }
  }

  if (!officeId || officeId === "all") {
    return (
      <section className="card" style={{ padding: "0.9rem" }} aria-label="SOPs">
        {hideHeading ? null : <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>SOPs</h2>}
        <EmptyState scene="oak" title="Choose one family office to open SOPs." />
      </section>
    );
  }

  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-label="SOPs">
      <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
        {hideHeading ? <span /> : <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>SOPs</h2>}
        {canWrite ? (
          <CardActions>
            <button type="button" className="chip chip-accent" onClick={() => { setAdding(true); setFault(""); }}>
              Add SOP
            </button>
          </CardActions>
        ) : null}
      </div>
      {adding ? (
        <div className="form-card" aria-label="Add SOP">
          <div className="form-grid">
            <label className="form-span">
              Title
              <input className="field" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <label>
              Subject
              <select className="field" value={draft.subject_ref} onChange={(e) => setDraft({ ...draft, subject_ref: e.target.value })}>
                {subjects.map((item) => (
                  <option key={item.ref} value={item.ref}>{item.label}</option>
                ))}
              </select>
            </label>
            <label>
              Category
              <select className="field" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
                {CATEGORIES.map((item) => (
                  <option key={item} value={item}>{item.replaceAll("_", " ")}</option>
                ))}
              </select>
            </label>
            <label>
              Cadence
              <select className="field" value={draft.cadence} onChange={(e) => setDraft({ ...draft, cadence: e.target.value })}>
                {CADENCES.map((item) => (
                  <option key={item} value={item}>{item.replaceAll("_", " ")}</option>
                ))}
              </select>
            </label>
            <label>
              Next due
              <input className="field" type="date" value={draft.next_due} onChange={(e) => setDraft({ ...draft, next_due: e.target.value })} />
            </label>
            <label>
              Assignee
              <input className="field" value={draft.assignee} onChange={(e) => setDraft({ ...draft, assignee: e.target.value })} />
            </label>
            <label className="form-span">
              Steps
              <textarea className="field" rows={4} value={draft.steps} onChange={(e) => setDraft({ ...draft, steps: e.target.value })} />
            </label>
          </div>
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            <button type="button" className="chip chip-accent" onClick={() => void save()}>Save</button>
            <button type="button" className="chip" onClick={() => { setAdding(false); setFault(""); }}>Cancel</button>
          </div>
        </div>
      ) : null}
      {fault ? <p className="muted" role="alert">{fault}</p> : null}
      {load.failed ? <FolioGhost lens="steward" banner={<FolioNotice fault={load.fault} onRetry={load.retry} />} /> : null}
      {!load.failed && rows.length === 0 && load.data ? (
        <EmptyState scene="oak" title="No SOPs on this folio yet." />
      ) : null}
      {!load.failed && rows.length ? (
        <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
          {rows.map((row) => (
            <li key={row.id} className="card" style={{ padding: "0.8rem" }}>
              <div className="meta-row">
                <div>
                  <strong>{row.title}</strong>
                  <div className="muted">{subjectLabel(row.subject_ref)} · {row.category.replaceAll("_", " ")} · {row.cadence.replaceAll("_", " ")}</div>
                </div>
                {dueBadge(row.next_due || "")}
              </div>
              <div className="card-actions" style={{ marginTop: "0.55rem" }}>
                <button type="button" className="chip" onClick={() => setOpenId(openId === row.id ? "" : row.id)}>
                  {openId === row.id ? "Hide steps" : "Steps"}
                </button>
                {canWrite ? (
                  <>
                    <button type="button" className="chip chip-accent" onClick={() => void complete(row, false)}>Complete run</button>
                    <button type="button" className="chip" onClick={() => void complete(row, true)}>Complete + order</button>
                    <button type="button" className="chip" onClick={() => void archive(row)}>Archive</button>
                  </>
                ) : null}
              </div>
              {openId === row.id ? (
                <ol className="sop-steps">
                  {(row.steps ?? []).map((step) => <li key={step}>{step}</li>)}
                </ol>
              ) : null}
              {officeId === "all" ? <OfficeBadge officeId={row.office_id} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {!load.failed && total > 0 ? (
        <PageControls
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          onPage={(next) => setOffset(next * PAGE_SIZE)}
          hideSinglePage
          classNames={PAGE_CONTROLS}
        />
      ) : null}
    </section>
  );
}
