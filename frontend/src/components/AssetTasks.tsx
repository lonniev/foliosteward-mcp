import { useState } from "react";
import { ChevronRight, Wrench } from "lucide-react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { dayAndYear, todayIso } from "../lib/assetCalendar.ts";
import { everyPage, folioSubjectRef, listSops, listTasks, listZones, type LiveTask } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { ActionButton } from "./ActionButton.tsx";
import { CardActions } from "./CardActions.tsx";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { STATUS, TaskDialog, blankTask, type TaskDraft } from "./TaskDialog.tsx";

interface Subject {
  officeId: string;
  kind: "property" | "asset";
  id: string;
}

/**
 * The Tasks on one asset: what is left to do, soonest due first, then what is finished.
 * A property's include the work on its zones. The reads are the Schedule's own, so they share its answer.
 */
function useAssetTasks({ officeId, kind, id }: Subject) {
  const { session } = useAppShell();
  const load = useFolioLoad(session.signedIn, `asset-tasks:${officeId}`, async () => {
    const tasks = await everyPage((offset) => listTasks(officeId, { limit: 100, offset }));
    // Zones are read only when some work names one. Without them the property's own work still shows.
    const zones = tasks.some((row) => row.subject_ref?.includes("/zone/"))
      ? await everyPage((offset) => listZones(officeId, { limit: 100, offset })).catch(() => [])
      : [];
    return { tasks, zones };
  }, "The Tasks could not be read.");
  const refs = new Set([
    folioSubjectRef(officeId, kind, id),
    ...(kind === "property" ? (load.data?.zones ?? []) : [])
      .filter((zone) => zone.property_id === id)
      .map((zone) => `folio://office/${officeId}/zone/${zone.id}`),
  ]);
  const all = load.data?.tasks ?? [];
  const mine = all.filter((row) => row.subject_ref && refs.has(row.subject_ref));
  return {
    load,
    crews: [...new Set(all.map((row) => row.crew || "").filter(Boolean))].sort(),
    todo: mine.filter((row) => row.status !== "done").sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999")),
    done: mine.filter((row) => row.status === "done").sort((a, b) => (b.completed_on || "").localeCompare(a.completed_on || "")),
  };
}

function whenText(task: LiveTask, today: string): string {
  if (task.status === "done") return task.completed_on ? `finished ${dayAndYear(task.completed_on, today)}` : "";
  if (!task.due) return "";
  return task.due < today ? `was due ${dayAndYear(task.due, today)}` : task.due === today ? "due today" : `due ${dayAndYear(task.due, today)}`;
}

/** How much work is left on the asset and what comes first. It opens the list. */
export function AssetTasksBand({ onOpen, ...subject }: Subject & { onOpen: () => void }) {
  const { load, todo, done } = useAssetTasks(subject);
  const first = todo[0];
  const said = load.failed
    ? "Could not be read"
    : first
      ? [first.title, whenText(first, todayIso())].filter(Boolean).join(", ")
      : done.length ? "Everything is done" : "Nothing to do here yet";
  return (
    <button type="button" className="tasks-band" aria-busy={load.loading || undefined} onClick={onOpen}>
      <span className="tasks-band-icon" aria-hidden="true"><Wrench size={20} strokeWidth={1.5} /></span>
      <strong>Tasks</strong>
      {load.loading ? <span className="ghost-bar short" aria-hidden="true" /> : (
        <>
          <span className="tasks-band-first muted">{said}</span>
          {todo.length ? <span className="tasks-band-count"><span className="num">{todo.length}</span> to do</span> : null}
        </>
      )}
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

/** The Tasks on one asset. A row opens the Task's form, and New Task starts one already set to this asset. */
export function AssetTasks({ name, canWrite, heading = false, ...subject }: Subject & {
  name: string;
  canWrite: boolean;
  /** Named here, when nothing around it says what the list is. */
  heading?: boolean;
}) {
  const { load, crews, todo, done } = useAssetTasks(subject);
  const [draft, setDraft] = useState<{ start: TaskDraft; held: LiveTask | null } | null>(null);
  const today = todayIso();
  // A Task holds its SOP's id; the title comes from the office's SOPs, read only when a Task here follows one.
  const sops = useFolioLoad([...todo, ...done].some((row) => row.sop_id), `asset-task-sops:${subject.officeId}`, () =>
    everyPage((offset) => listSops(subject.officeId, { include_archived: true, limit: 100, offset })));
  const sopTitle = (id: string) => sops.data?.find((row) => row.id === id)?.title || "SOP";

  const list = (rows: LiveTask[]) => (
    <ul className="attach-list">
      {rows.map((row) => (
        <li key={row.id} className="attach-row">
          <div>
            <button type="button" className="holding-open" onClick={() => setDraft({ start: { ...blankTask(row.office_id), ...row }, held: row })}>
              <strong>{row.title}</strong>
            </button>
            <div className="muted">
              {[
                row.status === "done" ? "" : STATUS[row.status],
                row.subject_ref?.includes("/zone/") ? row.subject : "",
                row.assignee || row.crew,
                whenText(row, today),
              ].filter(Boolean).join(" · ")}
            </div>
          </div>
          {row.status !== "done" && row.due && row.due < today ? <span className="badge badge-warn">Overdue</span> : null}
        </li>
      ))}
    </ul>
  );

  return (
    <section className={heading ? "attachments" : "stack"} aria-label={`Tasks for ${name}`}>
      {heading ? <div className="kicker">Tasks</div> : null}
      {load.loading ? <p className="muted" aria-busy="true">Reading the Tasks…</p> : null}
      {load.failed ? <FolioNotice fault={load.fault} message={load.message} onRetry={load.retry} /> : null}
      {load.data && !todo.length ? <EmptyState scene="oak" title={done.length ? "Everything here is done." : `No Tasks for ${name} yet.`} /> : null}
      {todo.length ? list(todo) : null}
      {done.length ? (
        <details>
          <summary>Finished (<span className="num">{done.length}</span>)</summary>
          {list(done)}
        </details>
      ) : null}
      {canWrite && load.data ? (
        <CardActions>
          <ActionButton
            action="add"
            onClick={() => setDraft({
              start: { ...blankTask(subject.officeId), subject_ref: folioSubjectRef(subject.officeId, subject.kind, subject.id), subject: name },
              held: null,
            })}
          >
            New Task
          </ActionButton>
        </CardActions>
      ) : null}
      {draft ? (
        <TaskDialog
          key={draft.start.id}
          start={draft.start}
          held={draft.held}
          crews={crews}
          sopTitle={draft.start.sop_id ? sopTitle(draft.start.sop_id) : ""}
          onSaved={() => { setDraft(null); load.retry(); }}
          onClose={() => setDraft(null)}
        />
      ) : null}
    </section>
  );
}
