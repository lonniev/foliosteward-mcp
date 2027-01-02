import { useId, useState, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { ActionButton } from "./ActionButton.tsx";
import { AttachmentsPanel } from "./AttachmentsPanel.tsx";
import { FolioModal } from "./FolioModal.tsx";
import { RecordPicker, type RecordKind } from "./RecordPicker.tsx";
import { commissionForAssetHref } from "../lib/deepLinks.ts";
import { folioFailureMessage, folioRecordRef, getByRef, saveTask, type LiveTask, type TaskStatus } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { canManageMembers, useOffice } from "../office.tsx";

export const STATUS: Record<TaskStatus, string> = {
  open: "Open", assigned: "Assigned", in_progress: "In progress", waiting: "Waiting", done: "Done",
};
export const STATUSES = Object.keys(STATUS) as TaskStatus[];
export const PRIORITY: Record<string, string> = { high: "High", medium: "Medium", low: "Low" };

export type TaskDraft = Required<Omit<LiveTask, "status">> & { status: TaskStatus | "" };

export const blankTask = (officeId: string): TaskDraft => ({
  id: "", office_id: officeId, title: "", subject_ref: "", subject: "", assignee_ref: "", assignee: "",
  priority: "medium", status: "", due: "", completed_on: "", sop_id: "",
  description: "", crew: "", estimated_hours: null,
});

/** "1 hour", "2.5 hours", or nothing without an estimate. */
export const hoursText = (hours: number | null | undefined) => (hours ? `${hours} ${Number(hours) === 1 ? "hour" : "hours"}` : "");

/** One Task in a dialog, to write or to change. */
export function TaskDialog({ start, held = null, sopTitle = "", heading = "New Task", crews = [], note, onSaved, onClose }: {
  /** What the form opens with. */
  start: TaskDraft;
  /** The Task as it is stored, or null for a new one. */
  held?: LiveTask | null;
  /** The title of the SOP it opens with. */
  sopTitle?: string;
  /** What a new Task is headed. */
  heading?: string;
  /** The crews other Tasks name, offered as the field is typed in. */
  crews?: string[];
  note?: ReactNode;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { officeRole } = useOffice();
  const mayWrite = canManageMembers(officeRole(start.office_id));
  const [draft, setDraft] = useState(start);
  const [sopName, setSopName] = useState(sopTitle);
  const [fault, setFault] = useState("");
  const [saving, setSaving] = useState(false);
  const crewList = useId();
  // A list leaves the instructions out, so they are read from the Task itself. Until then they cannot be edited.
  const full = useFolioLoad(
    Boolean(held), `task:${start.id}`,
    async () => String((await getByRef(folioRecordRef(start.office_id, "task", start.id))).row?.description ?? ""),
    "The instructions could not be read.",
  );
  const stored = held ? full.data : "";
  const [typed, setTyped] = useState<string | null>(null);
  const description = typed ?? stored ?? "";

  async function save() {
    setFault("");
    setSaving(true);
    // Only what changed is sent, so a name with no record behind it is never cleared by another edit.
    const before = held ? { ...blankTask(held.office_id), ...held } : blankTask(draft.office_id);
    const { id, office_id, description: _unread, ...fields } = draft;
    const changed = Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== before[key as keyof TaskDraft]));
    if (typed !== null && typed !== stored) changed.description = typed;
    if ("estimated_hours" in changed) changed.estimated_hours ??= 0;
    if (changed.subject_ref) delete changed.subject;
    if (changed.assignee_ref) delete changed.assignee;
    try {
      await saveTask({ office_id, ...(id ? { task_id: id } : {}), ...changed });
      onSaved();
    } catch (err) {
      setFault(folioFailureMessage(err, "The Task could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  const picker = (label: string, kinds: RecordKind[], placeholder: string, now: string, onPick: (ref: string, name: string, id: string) => void, span = false) => (
    <div className={`form-field${span ? " form-span" : ""}`}>
      <span>{label}</span>
      <RecordPicker
        officeId={draft.office_id}
        kinds={kinds}
        label={label}
        placeholder={placeholder}
        held={now}
        onPick={(option) => onPick(option?.ref ?? "", option?.label ?? "", option?.id ?? "")}
      />
    </div>
  );

  return (
    <FolioModal title={!draft.id ? heading : mayWrite ? "Edit Task" : draft.title} fit onClose={onClose}>
      {mayWrite ? (
        <>
          {note}
          <div className="form-grid">
            <label className="form-span">
              Task
              <input className="field" value={draft.title} placeholder="Start with a verb" onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            </label>
            {picker("For", ["place", "asset"], "An asset or a place", draft.subject, (subject_ref, subject) => setDraft({ ...draft, subject_ref, subject }))}
            {picker("Who", ["assignee"], "A person or a vendor", draft.assignee, (assignee_ref, assignee) => setDraft({ ...draft, assignee_ref, assignee }))}
            <label>
              Crew
              <input className="field" list={crewList} value={draft.crew} placeholder="Such as Grounds Crew" onChange={(event) => setDraft({ ...draft, crew: event.target.value })} />
              <datalist id={crewList}>{crews.map((crew) => <option key={crew} value={crew} />)}</datalist>
            </label>
            <label>
              Estimated hours
              <input
                className="field" type="number" min="0" step="any" value={draft.estimated_hours ?? ""}
                onChange={(event) => setDraft({ ...draft, estimated_hours: event.target.value ? Number(event.target.value) : null })}
              />
            </label>
            <label>
              Due
              <input className="field" type="date" value={draft.due} onChange={(event) => setDraft({ ...draft, due: event.target.value })} />
            </label>
            <label>
              Priority
              <select className="field" value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value })}>
                {Object.entries(PRIORITY).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {draft.id ? (
              <label>
                Status
                <select className="field" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as TaskStatus })}>
                  {STATUSES.map((value) => <option key={value} value={value}>{STATUS[value]}</option>)}
                </select>
              </label>
            ) : null}
            {draft.status === "done" ? (
              <label>
                Finished on
                <input className="field" type="date" value={draft.completed_on} onChange={(event) => setDraft({ ...draft, completed_on: event.target.value })} />
              </label>
            ) : null}
            {picker("SOP to follow", ["sop"], "Type to find an SOP", sopName, (_ref, label, id) => {
              setSopName(label);
              setDraft({ ...draft, sop_id: id, title: draft.title || label });
            }, true)}
            <label className="form-span">
              Instructions
              <textarea
                className="field" rows={4} value={description} disabled={stored === null}
                placeholder={full.loading ? "Reading the Task…" : "What to do, and where on the place"}
                onChange={(event) => setTyped(event.target.value)}
              />
            </label>
            {full.message ? <p role="alert" className="muted form-span">{full.message}</p> : null}
          </div>
          {fault ? <p role="alert" className="muted">{fault}</p> : null}
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            {draft.id && draft.status !== "done" ? (
              <a
                className="chip"
                href={commissionForAssetHref({ officeId: draft.office_id, kind: "task", id: draft.id, title: draft.title })}
                target="_blank"
                rel="noreferrer"
              >
                Commission this work
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            ) : null}
            <ActionButton action="save" accent disabled={saving || !draft.title.trim()} onClick={() => void save()}>
              {saving ? "Saving…" : "Save"}
            </ActionButton>
            <ActionButton action="close" onClick={onClose}>Cancel</ActionButton>
          </div>
        </>
      ) : (
        <>
          <p className="muted">{[draft.crew, draft.assignee, hoursText(draft.estimated_hours), draft.due && `due ${draft.due}`].filter(Boolean).join(" · ")}</p>
          {description ? <p style={{ whiteSpace: "pre-line" }}>{description}</p> : null}
          {full.message ? <p role="alert" className="muted">{full.message}</p> : null}
        </>
      )}
      {draft.id ? (
        <AttachmentsPanel
          officeId={draft.office_id}
          subjectRef={folioRecordRef(draft.office_id, "task", draft.id)}
          kind="task"
          name={draft.title}
          canWrite={mayWrite}
        />
      ) : null}
    </FolioModal>
  );
}
