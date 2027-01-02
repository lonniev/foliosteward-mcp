import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { FolioNotice } from "./FolioNotice.tsx";
import { SopBody } from "./SopBody.tsx";
import { SpreadPager } from "./SpreadPager.tsx";
import { AssignTaskDialog } from "./AssignTaskDialog.tsx";
import { MarkDoneDialog, UndoDoneDialog } from "./SopRunDialogs.tsx";
import { SopEditor, type SubjectOption } from "./SopEditor.tsx";
import { folioPageHref, longDate, readFolioAddress, sopHref } from "../lib/folioLinks.ts";
import { folioSectionHref } from "../lib/folioSections.ts";
import { everyPage, folioRecordRef, getByRef, listSops, type LiveSop, type LiveSopRun } from "../lib/mcp.ts";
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

/** One SOP as an open folio: the page itself at the left, what is known about it at the right, and the other SOPs a swipe away. */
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
  // In the list's own order. Without it this SOP still opens, with nothing either side.
  const list = useFolioLoad(true, `sop-pages:${officeId}`, () => everyPage((offset) => listSops(officeId, { limit: 100, offset })));

  useEffect(() => { setNote(""); setPrinting(0); setAsking(""); setUndoing(null); }, [sopId]);

  const rows = list.data ?? [];
  const at = rows.findIndex((row) => row.id === sopId);
  const opened = load.data?.sop.id === sopId ? load.data : null;
  // The list knows all but the writing, so a page just turned to has its details at once.
  const sop: LiveSop | undefined = opened?.sop ?? rows[at];
  const subject = opened?.subject ?? subjects.find((item) => item.ref === sop?.subject_ref)?.label ?? "";

  if (editing && canWrite && opened) {
    return (
      <SopEditor
        key={opened.sop.id}
        officeId={officeId}
        sop={opened.sop}
        subjects={subjects.some((item) => item.ref === opened.sop.subject_ref) || !subject ? subjects : [{ ref: opened.sop.subject_ref, label: subject }, ...subjects]}
        onSaved={() => { load.retry(); list.retry(); navigate(sopHref(officeId, sopId), { replace: true }); }}
        onCancel={() => navigate(sopHref(officeId, sopId), { replace: true })}
      />
    );
  }

  function saved(said: string) {
    setNote(said);
    load.retry();
    list.retry();
  }

  const edit = () => navigate(sopHref(officeId, sopId, true));
  const about = readFolioAddress(sop?.subject_ref);
  const aboutPage = about ? folioPageHref(about) : "";
  const office = offices.find((item) => item.id === officeId)?.name ?? "";
  const written = Boolean(opened?.sop.body?.trim());
  const runs = opened?.sop.recent_runs ?? [];
  return (
    <section className="stack" aria-label="SOP">
      <SpreadPager
        one="SOP"
        many="SOPs"
        id={sopId}
        name={sop?.title ?? ""}
        position={at + 1}
        total={at < 0 ? 0 : rows.length}
        previous={rows[at - 1]?.title}
        next={at < 0 ? undefined : rows[at + 1]?.title}
        // The way back leads to the list, however many pages were turned.
        onStep={(by) => { const to = rows[at + by]; if (to) navigate(sopHref(officeId, to.id), { replace: true }); }}
        onClose={() => navigate(folioSectionHref("sops"))}
      >
        <article className="spread is-sop" aria-label={sop?.title ?? "SOP"}>
          <div className="file-words">
            {sop ? (
              <>
                <p className="kicker">{aboutPage && subject ? <Link to={aboutPage}>{subject}</Link> : subject || sop.category.replaceAll("_", " ")}</p>
                <h2>{sop.title}</h2>
                <hr />
                <SopFacts sop={sop} />
                {sop.notes ? <p className="muted">{sop.notes}</p> : null}
                {opened ? (
                  <div className="file-acts">
                    {canWrite && written ? <ActionButton action="done" accent onClick={() => setAsking("done")}>Mark Done</ActionButton> : null}
                    {canWrite && written ? <ActionButton action="assign" onClick={() => setAsking("assign")}>Assign Task</ActionButton> : null}
                    {canWrite ? <ActionButton action="edit" onClick={edit}>{written ? "Edit" : "Write it"}</ActionButton> : null}
                    {written ? <ActionButton action="download" disabled={printing > 0} onClick={() => setPrinting(Date.now())}>Export as PDF</ActionButton> : null}
                  </div>
                ) : null}
                {note ? <p role="status" className="muted">{note}</p> : null}
                {runs.length ? (
                  <section className="sop-runs" aria-label="Past completions">
                    <h3>Past completions</h3>
                    <ul>
                      {runs.map((run) => (
                        <li key={run.id}>
                          <div>
                            {longDate(run.completed_at.slice(0, 10)) || run.completed_at}
                            {run.completed_by && !run.completed_by.startsWith("npub1") ? <span className="muted"> · {run.completed_by}</span> : null}
                            {run.notes ? <p className="muted">{run.notes}</p> : null}
                          </div>
                          {canWrite && run.can_undo ? <span className="file-acts"><ActionButton action="undo" onClick={() => setUndoing(run)}>Undo</ActionButton></span> : null}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
              </>
            ) : null}
          </div>
          <div className="sop-plate">
            <div className="sop-paper">
              {sop ? <p className="sop-paper-title" aria-hidden="true">{sop.title}</p> : null}
              {load.failed ? <FolioNotice fault={load.fault} message={load.message} onRetry={load.retry} />
                : !opened ? <p className="muted">Opening the SOP…</p>
                : written ? <SopBody text={opened.sop.body ?? ""} />
                : <p className="muted">This SOP has a title and no steps yet.</p>}
            </div>
          </div>
        </article>
      </SpreadPager>
      {opened && asking === "assign" ? <AssignTaskDialog sop={opened.sop} subject={subject} onSaved={setNote} onClose={() => setAsking("")} /> : null}
      {opened && asking === "done" ? <MarkDoneDialog sop={opened.sop} onSaved={saved} onClose={() => setAsking("")} /> : null}
      {opened && undoing ? <UndoDoneDialog sop={opened.sop} run={undoing} onSaved={saved} onClose={() => setUndoing(null)} /> : null}
      {opened && printing ? <PrintSheet key={printing} sop={opened.sop} subject={subject} office={office} onDone={() => setPrinting(0)} /> : null}
    </section>
  );
}
