import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { clampPage } from "@tollbooth-dpyc/web";
import { PageControls, tourTarget } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { FolioGhost } from "./FolioGhost.tsx";
import { CardActions } from "./CardActions.tsx";
import { deleteSop, listSops, type LiveSop, type LiveSopRun } from "../lib/mcp.ts";
import { dueTone } from "../lib/money.ts";
import { PAGE_CONTROLS, pageFromOffset } from "../lib/tableUi.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { AssignTaskDialog } from "./AssignTaskDialog.tsx";
import { MarkDoneDialog, UndoDoneDialog } from "./SopRunDialogs.tsx";
import { SopEditor, type SubjectOption } from "./SopEditor.tsx";
import { sopHref } from "../lib/folioLinks.ts";
import { ActionButton } from "./ActionButton.tsx";

const PAGE_SIZE = 20;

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
  subjectRef = "",
}: {
  officeId: string;
  subjects: SubjectOption[];
  canWrite: boolean;
  hideHeading?: boolean;
  /** Only the SOPs for this one record. Left out, every SOP in the office. */
  subjectRef?: string;
}) {
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [fault, setFault] = useState("");
  const [asking, setAsking] = useState<{ sop: LiveSop; act: "done" | "assign" } | null>(null);
  const [done, setDone] = useState<{ sop: LiveSop; said: string; run?: LiveSopRun } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [offset, setOffset] = useState(0);
  const load = useFolioLoad(Boolean(officeId) && officeId !== "all", `sops:${officeId}:${subjectRef}:${offset}`, async () => {
    const page = await listSops(officeId, { limit: PAGE_SIZE, offset, ...(subjectRef ? { subject_ref: subjectRef } : {}) });
    return page;
  });

  const rows = load.data?.rows ?? [];
  const total = load.data?.total ?? rows.length;
  useEffect(() => {
    if (load.data && !hideHeading && !subjectRef) rememberSectionCount("sops", load.data.total);
  }, [hideHeading, load.data, subjectRef]);
  const page = clampPage(pageFromOffset(offset, PAGE_SIZE), total, PAGE_SIZE);
  const subjectLabel = useMemo(() => {
    const map = new Map(subjects.map((item) => [item.ref, item.label]));
    return (ref: string) => map.get(ref) || ref;
  }, [subjects]);

  function saved(sop: LiveSop, said: string, run?: LiveSopRun) {
    setDone({ sop, said, run });
    load.retry();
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

  // A record's own SOPs are also listed in its details; the tour belongs to the page.
  useFolioTour("sops", Boolean(load.data) && !subjectRef);

  if (!officeId || officeId === "all") {
    return (
      <section className="card" style={{ padding: "0.9rem" }} aria-label="SOPs">
        {hideHeading ? null : <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>SOPs</h2>}
        <EmptyState scene="oak" title="Choose one family office to open SOPs." />
      </section>
    );
  }

  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-label="SOPs" {...tourTarget("sops.list")}>
      <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
        {hideHeading ? <span /> : <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>SOPs</h2>}
        {canWrite ? (
          <CardActions>
            <ActionButton action="add" accent {...tourTarget("sops.add")} onClick={() => { setAdding(true); setFault(""); }}>
              Add SOP
            </ActionButton>
          </CardActions>
        ) : null}
      </div>
      {adding ? (
        <SopEditor
          officeId={officeId}
          subjects={subjects}
          onSaved={(saved) => navigate(sopHref(officeId, saved.id))}
          onCancel={() => setAdding(false)}
        />
      ) : null}
      {fault ? <p className="muted" role="alert">{fault}</p> : null}
      {done ? (
        <p role="status" className="sop-said">
          <span>{done.sop.title}: {done.said}</span>
          {done.run ? <ActionButton action="undo" onClick={() => setUndoing(true)}>Undo</ActionButton> : null}
        </p>
      ) : null}
      {asking?.act === "assign" ? (
        <AssignTaskDialog
          sop={asking.sop}
          subject={subjectLabel(asking.sop.subject_ref)}
          onSaved={(said) => setDone({ sop: asking.sop, said })}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {asking?.act === "done" ? (
        <MarkDoneDialog
          sop={asking.sop}
          onSaved={(said, run) => saved(asking.sop, said, run)}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {undoing && done?.run ? (
        <UndoDoneDialog sop={done.sop} run={done.run} onSaved={(said) => saved(done.sop, said)} onClose={() => setUndoing(false)} />
      ) : null}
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
                  <Link className="sop-name" to={sopHref(row.office_id, row.id)}>{row.title}</Link>{" "}
                  {row.written === false ? <span className="badge">Not written yet</span> : null}
                  <div className="muted">{subjectLabel(row.subject_ref)} · {row.category.replaceAll("_", " ")} · {(row.cadence || "").replaceAll("_", " ")}</div>
                </div>
                {dueBadge(row.next_due || "")}
              </div>
              <div className="card-actions" style={{ marginTop: "0.55rem" }} {...(row.written === false || !canWrite ? {} : tourTarget("sops.act"))}>
                {canWrite ? (
                  <>
                    {row.written === false ? null : (
                      <>
                        <ActionButton action="done" accent onClick={() => setAsking({ sop: row, act: "done" })}>Mark Done</ActionButton>
                        <ActionButton action="assign" onClick={() => setAsking({ sop: row, act: "assign" })}>Assign Task</ActionButton>
                      </>
                    )}
                    <ActionButton action="archive" label="Archive" onClick={() => void archive(row)} />
                  </>
                ) : null}
              </div>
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
