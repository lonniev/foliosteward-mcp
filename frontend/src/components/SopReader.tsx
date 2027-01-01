import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { CardActions } from "./CardActions.tsx";
import { FolioNotice } from "./FolioNotice.tsx";
import { SopBody } from "./SopBody.tsx";
import { AssignTaskDialog } from "./AssignTaskDialog.tsx";
import { MarkDoneDialog, UndoDoneDialog } from "./SopRunDialogs.tsx";
import { SopEditor, type SubjectOption } from "./SopEditor.tsx";
import { folioPageHref, longDate, readFolioAddress, sopHref } from "../lib/folioLinks.ts";
import { folioSectionHref } from "../lib/folioSections.ts";
import { folioRecordRef, getByRef, type LiveSop, type LiveSopRun } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { canManageMembers, useOffice } from "../office.tsx";
import { ActionButton } from "./ActionButton.tsx";

/** The longest wait for the pictures before the page goes to the printer without them. */
const PICTURE_WAIT_MS = 15_000;

async function picturesReady(sheet: HTMLElement): Promise<void> {
  const deadline = Date.now() + PICTURE_WAIT_MS;
  while (sheet.querySelector("[data-loading]") && Date.now() < deadline) await new Promise((next) => setTimeout(next, 100));
  await Promise.race([
    Promise.allSettled([...sheet.querySelectorAll("img")].map((picture) => picture.decode?.())),
    new Promise((next) => setTimeout(next, Math.max(0, deadline - Date.now()))),
  ]);
}

/** The SOP alone on paper, handed to the browser to print or save as a PDF. */
function PrintSheet({ sop, subject, office, onDone }: { sop: LiveSop; subject: string; office: string; onDone: () => void }) {
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let gone = false;
    const before = document.title;
    const restore = () => { document.title = before; };
    const done = () => { restore(); onDone(); };
    window.addEventListener("afterprint", done);
    void picturesReady(sheet.current!).then(() => {
      if (gone) return;
      // The browser names the PDF after the page.
      document.title = sop.title;
      window.print();
    });
    return () => {
      gone = true;
      window.removeEventListener("afterprint", done);
      restore();
    };
  }, []);
  return createPortal(
    <div ref={sheet} className="sop-sheet" aria-hidden="true">
      <p className="sop-sheet-kicker">{[office, subject].filter(Boolean).join(" · ")}</p>
      <h1>{sop.title}</h1>
      <SopFacts sop={sop} />
      <SopBody text={sop.body ?? ""} still />
      <p className="sop-sheet-foot">Printed {new Date().toLocaleDateString("en-US", { dateStyle: "long" })}. The current version is in FolioSteward.</p>
    </div>,
    document.body,
  );
}

function SopFacts({ sop }: { sop: LiveSop }) {
  const last = (sop.last_completed_at ?? "").slice(0, 10);
  const facts: [string, string][] = [
    ["How often", sop.cadence.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase())],
    ["Next due", sop.next_due ? longDate(sop.next_due) || sop.next_due : ""],
    ["Last done", last ? longDate(last) || last : ""],
    ["Assigned to", sop.assignee ?? ""],
  ];
  return (
    <dl className="sop-facts">
      {facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}

/** One SOP on its own page: read it, print it, change it, mark it done. */
export function SopReader({ officeId, sopId, editing, subjects }: { officeId: string; sopId: string; editing: boolean; subjects: SubjectOption[] }) {
  const navigate = useNavigate();
  const { officeRole, offices } = useOffice();
  const canWrite = canManageMembers(officeRole(officeId));
  const [printing, setPrinting] = useState(0);
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState<"" | "done" | "assign">("");
  const [undoing, setUndoing] = useState<LiveSopRun | null>(null);
  const load = useFolioLoad(true, `sop:${officeId}:${sopId}`, async () => {
    const { row } = await getByRef(folioRecordRef(officeId, "sop", sopId));
    const sop = row as unknown as LiveSop;
    const known = subjects.find((item) => item.ref === sop.subject_ref)?.label;
    const subject = known ?? await getByRef(sop.subject_ref).then(({ row: about }) => String(about?.name ?? ""), () => "");
    return { sop, subject };
  }, "The SOP could not be opened.");

  useEffect(() => { setNote(""); setPrinting(0); setAsking(""); setUndoing(null); }, [sopId]);

  const back = <Link className="chip" to={folioSectionHref("sops")}><ChevronLeft size={15} aria-hidden="true" />All SOPs</Link>;
  if (load.failed) return <section className="stack" aria-label="SOP"><div>{back}</div><FolioNotice fault={load.fault} message={load.message} onRetry={load.retry} /></section>;
  if (!load.data || load.data.sop.id !== sopId) return <section className="stack" aria-label="SOP"><div>{back}</div><p className="muted">Opening the SOP…</p></section>;
  const { sop, subject } = load.data;

  if (editing && canWrite) {
    return (
      <SopEditor
        key={sop.id}
        officeId={officeId}
        sop={sop}
        subjects={subjects.some((item) => item.ref === sop.subject_ref) || !subject ? subjects : [{ ref: sop.subject_ref, label: subject }, ...subjects]}
        onSaved={() => { load.retry(); navigate(sopHref(officeId, sopId), { replace: true }); }}
        onCancel={() => navigate(sopHref(officeId, sopId), { replace: true })}
      />
    );
  }

  function saved(said: string) {
    setNote(said);
    load.retry();
  }

  const edit = () => navigate(sopHref(officeId, sopId, true));
  const about = readFolioAddress(sop.subject_ref);
  const aboutPage = about ? folioPageHref(about) : "";
  const office = offices.find((item) => item.id === officeId)?.name ?? "";
  const written = Boolean(sop.body?.trim());
  const runs = sop.recent_runs ?? [];
  return (
    <section className="stack" aria-label="SOP">
      <div className="meta-row">
        {back}
        <CardActions>
          {written ? <ActionButton action="download" disabled={printing > 0} onClick={() => setPrinting(Date.now())}>Export as PDF</ActionButton> : null}
          {canWrite ? <ActionButton action="edit" label="Edit" onClick={edit} /> : null}
          {canWrite && written ? <ActionButton action="assign" onClick={() => setAsking("assign")}>Assign Task</ActionButton> : null}
          {canWrite && written ? <ActionButton action="done" accent onClick={() => setAsking("done")}>Mark Done</ActionButton> : null}
        </CardActions>
      </div>
      {note ? <p role="status" className="muted">{note}</p> : null}
      <article className="card sop-page">
        <p className="kicker">{aboutPage && subject ? <Link to={aboutPage}>{subject}</Link> : subject || sop.category.replaceAll("_", " ")}</p>
        <h2 className="display sop-title">{sop.title}</h2>
        <SopFacts sop={sop} />
        {written ? <SopBody text={sop.body ?? ""} /> : (
          <div className="sop-unwritten">
            <p className="muted">This SOP has a title and no steps yet.</p>
            {canWrite ? <button type="button" className="chip chip-accent" onClick={edit}>Write it</button> : null}
          </div>
        )}
        {sop.notes ? <p className="muted">{sop.notes}</p> : null}
      </article>
      {runs.length ? (
        <section className="card sop-runs" aria-label="Past completions">
          <h3 className="display">Past completions</h3>
          <ul>
            {runs.map((run) => (
              <li key={run.id}>
                <div>
                  {longDate(run.completed_at.slice(0, 10)) || run.completed_at}
                  {run.completed_by && !run.completed_by.startsWith("npub1") ? <span className="muted"> · {run.completed_by}</span> : null}
                  {run.notes ? <p className="muted">{run.notes}</p> : null}
                </div>
                {canWrite && run.can_undo ? <ActionButton action="undo" onClick={() => setUndoing(run)}>Undo</ActionButton> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {asking === "assign" ? <AssignTaskDialog sop={sop} subject={subject} onSaved={setNote} onClose={() => setAsking("")} /> : null}
      {asking === "done" ? <MarkDoneDialog sop={sop} onSaved={saved} onClose={() => setAsking("")} /> : null}
      {undoing ? <UndoDoneDialog sop={sop} run={undoing} onSaved={saved} onClose={() => setUndoing(null)} /> : null}
      {printing ? <PrintSheet key={printing} sop={sop} subject={subject} office={office} onDone={() => setPrinting(0)} /> : null}
    </section>
  );
}
