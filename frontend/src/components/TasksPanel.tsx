import { useEffect, useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { clampPage, filterRows, type SortDir } from "@tollbooth-dpyc/web";
import { InfoTip, PageControls, SortHeader, TableFilter, TableShell } from "@tollbooth-dpyc/web/react";
import { AttachmentsPanel } from "./AttachmentsPanel.tsx";
import { CardActions } from "./CardActions.tsx";
import { FolioModal } from "./FolioModal.tsx";
import { EmptyState } from "./FolioNotice.tsx";
import { RecordPicker, type RecordKind } from "./RecordPicker.tsx";
import { commissionForAssetHref } from "../lib/deepLinks.ts";
import { folioPageHref, readFolioAddress, sopHref } from "../lib/folioLinks.ts";
import { everyPage, folioFailureMessage, folioRecordRef, listSops, saveTask, type LiveTask, type TaskStatus } from "../lib/mcp.ts";
import { PAGE_CONTROLS, SORT_HEADER, TABLE_FILTER, TABLE_SHELL, pageFromOffset, sortRows } from "../lib/tableUi.ts";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";
import { ActionButton } from "./ActionButton.tsx";

const PAGE_SIZE = 20;
const STATUS: Record<TaskStatus, string> = {
  open: "Open", assigned: "Assigned", in_progress: "In progress", waiting: "Waiting", done: "Done",
};
const STATUSES = Object.keys(STATUS) as TaskStatus[];
const PRIORITY: Record<string, string> = { high: "High", medium: "Medium", low: "Low" };
const COLUMNS = [
  ["title", "Task"], ["subject", "For"], ["assignee", "Who"], ["priority", "Priority"], ["due", "Due"], ["status", "Status"],
] as const;

type Draft = Required<Omit<LiveTask, "status">> & { status: TaskStatus | "" };

const blank = (officeId: string): Draft => ({
  id: "", office_id: officeId, title: "", subject_ref: "", subject: "", assignee_ref: "", assignee: "",
  priority: "medium", status: "", due: "", completed_on: "", sop_id: "",
});

/** The work in the folio: who does what, to which asset or place, by when. */
export function TasksPanel({ tasks, total, offset, onOffset, status, onStatus, officeId, onSaved }: {
  tasks: LiveTask[];
  total: number;
  offset: number;
  onOffset: (offset: number) => void;
  status: TaskStatus | "";
  onStatus: (status: TaskStatus | "") => void;
  /** The office a new Task is filed in. */
  officeId: string;
  onSaved: () => void;
}) {
  const { crossOffice, officeRole } = useOffice();
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState("");
  const [sort, setSort] = useState("");
  const [dir, setDir] = useState<SortDir>("asc");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [held, setHeld] = useState<LiveTask | null>(null);
  const [moved, setMoved] = useState<Record<string, TaskStatus>>({});
  const [fault, setFault] = useState("");
  const [saving, setSaving] = useState(false);
  const mayWrite = (office: string) => canManageMembers(officeRole(office));
  const canAdd = Boolean(officeId) && mayWrite(officeId);

  useEffect(() => { setMoved({}); }, [tasks.map((row) => `${row.id}:${row.status}`).join()]);

  // A Task holds its SOP's id; the title comes from the office's SOPs.
  const [sopTitles, setSopTitles] = useState<Record<string, string>>({});
  const citing = [...new Set(tasks.filter((row) => row.sop_id).map((row) => row.office_id))].sort().join(",");
  useEffect(() => {
    if (!citing) return;
    let gone = false;
    void Promise.allSettled(citing.split(",").map((office) => everyPage((at) => listSops(office, { include_archived: true, limit: 100, offset: at }))))
      .then((answers) => {
        if (gone) return;
        const found = answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
        setSopTitles((current) => ({ ...current, ...Object.fromEntries(found.map((row) => [row.id, row.title])) }));
      });
    return () => { gone = true; };
  }, [citing]);
  const sopTitle = (id: string) => sopTitles[id] || "SOP";

  const rows = useMemo(() => {
    const shown = tasks.map((row) => ({ ...row, status: moved[row.id] ?? row.status })).filter((row) => !priority || row.priority === priority);
    const found = filterRows(shown, { search: query }, { text: (row) => `${row.title} ${row.subject ?? ""} ${row.assignee ?? ""}` });
    return sortRows(found, sort, dir, (row, col) => {
      if (col === "priority") return Object.keys(PRIORITY).indexOf(row.priority ?? "medium");
      if (col === "status") return STATUSES.indexOf(row.status);
      return String(row[col as keyof LiveTask] ?? "");
    });
  }, [tasks, moved, priority, query, sort, dir]);

  function open(row: LiveTask | null) {
    setFault("");
    setHeld(row);
    setDraft(row ? { ...blank(row.office_id), ...row } : blank(officeId));
  }

  async function save() {
    if (!draft) return;
    setFault("");
    setSaving(true);
    // Only what changed is sent, so a name with no record behind it is never cleared by another edit.
    const before = held ? { ...blank(held.office_id), ...held } : blank(draft.office_id);
    const { id, office_id, ...fields } = draft;
    const changed = Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== before[key as keyof Draft]));
    if (changed.subject_ref) delete changed.subject;
    if (changed.assignee_ref) delete changed.assignee;
    try {
      await saveTask({ office_id, ...(id ? { task_id: id } : {}), ...changed });
      setDraft(null);
      onSaved();
    } catch (err) {
      setFault(folioFailureMessage(err, "The Task could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  async function move(row: LiveTask, next: TaskStatus) {
    setFault("");
    setMoved((current) => ({ ...current, [row.id]: next }));
    try {
      await saveTask({ office_id: row.office_id, task_id: row.id, status: next });
    } catch (err) {
      setMoved((current) => ({ ...current, [row.id]: row.status }));
      setFault(folioFailureMessage(err, "The status could not be saved."));
    }
  }

  const picker = (label: string, kinds: RecordKind[], placeholder: string, now: string, onPick: (ref: string, name: string, id: string) => void) => (
    <div className="form-field">
      <span>{label}</span>
      <RecordPicker
        officeId={draft!.office_id}
        kinds={kinds}
        label={label}
        placeholder={placeholder}
        held={now}
        onPick={(option) => onPick(option?.ref ?? "", option?.label ?? "", option?.id ?? "")}
      />
    </div>
  );
  const filtered = Boolean(status || priority || query);

  return (
    <section className="stack" aria-label="Tasks">
      <div className="meta-row">
        <InfoTip label="About Tasks" text="A Task is work for someone to do, on an asset or a place, by a date. It can follow an SOP." />
        {canAdd ? (
          <CardActions>
            <ActionButton action="add" accent onClick={() => open(null)}>New Task</ActionButton>
          </CardActions>
        ) : null}
      </div>
      <TableFilter
        search={{ value: query, onSearch: setQuery, placeholder: "Filter", label: "Filter Tasks" }}
        onClear={() => { setQuery(""); setPriority(""); onStatus(""); }}
        classNames={TABLE_FILTER}
      />
      {/* Priority and status chips stay local: TableFilter has no exclusive chip row. */}
      <div className="nav-row wrap-row" role="group" aria-label="Status">
        {(["", ...STATUSES] as const).map((value) => (
          <button key={value} type="button" aria-pressed={status === value} className={status === value ? "chip chip-on" : "chip"} onClick={() => onStatus(value)}>
            {value ? STATUS[value] : "All"}
          </button>
        ))}
      </div>
      <div className="nav-row wrap-row" role="group" aria-label="Priority">
        {["", ...Object.keys(PRIORITY)].map((value) => (
          <button key={value} type="button" aria-pressed={priority === value} className={priority === value ? "chip chip-on" : "chip"} onClick={() => setPriority(value)}>
            {value ? PRIORITY[value] : "Any priority"}
          </button>
        ))}
      </div>
      {fault && !draft ? <p role="alert" className="muted">{fault}</p> : null}
      {rows.length === 0 ? (
        <EmptyState
          scene="oak"
          title={filtered ? "No Tasks match." : "No Tasks on this folio yet."}
          action={canAdd && !filtered ? { label: "New Task", onClick: () => open(null) } : undefined}
        />
      ) : (
        <TableShell classNames={TABLE_SHELL}>
          <thead>
            <tr>
              {crossOffice ? <th>Office</th> : null}
              {COLUMNS.map(([col, label]) => (
                <SortHeader
                  key={col} label={label} col={col} activeCol={sort} dir={dir} initialDir="asc"
                  onSort={(next, way) => { setSort(next); setDir(way); }}
                  classNames={col === "due" ? { ...SORT_HEADER, cell: "num" } : SORT_HEADER}
                />
              ))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const place = readFolioAddress(row.subject_ref);
              const href = place ? folioPageHref(place) : "";
              return (
                <tr key={row.id}>
                  {crossOffice ? <td><OfficeBadge officeId={row.office_id} /></td> : null}
                  <td style={{ whiteSpace: "normal" }}>
                    {row.title}
                    {row.sop_id ? <div><Link to={sopHref(row.office_id, row.sop_id)}>{sopTitle(row.sop_id)}</Link></div> : null}
                  </td>
                  <td>{href ? <Link to={href}>{row.subject}</Link> : row.subject || "—"}</td>
                  <td>{row.assignee || "—"}</td>
                  <td>{PRIORITY[row.priority ?? ""] ?? "—"}</td>
                  <td className="num">{row.due || "—"}</td>
                  <td>
                    {mayWrite(row.office_id) ? (
                      <select className="field" aria-label={`Status ${row.title}`} value={row.status} onChange={(event) => void move(row, event.target.value as TaskStatus)}>
                        {STATUSES.map((value) => <option key={value} value={value}>{STATUS[value]}</option>)}
                      </select>
                    ) : STATUS[row.status]}
                    {row.status === "done" && row.completed_on ? <div className="muted num">{row.completed_on}</div> : null}
                  </td>
                  <td>
                    <CardActions>
                      <ActionButton
                        action={mayWrite(row.office_id) ? "edit" : "view"}
                        label={mayWrite(row.office_id) ? "Edit" : "Files"}
                        aria-label={`${mayWrite(row.office_id) ? "Edit" : "Files for"} ${row.title}`}
                        onClick={() => open(row)}
                      />
                    </CardActions>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableShell>
      )}
      {total > 0 ? (
        <PageControls
          page={clampPage(pageFromOffset(offset, PAGE_SIZE), total, PAGE_SIZE)}
          pageSize={PAGE_SIZE}
          total={total}
          onPage={(next) => onOffset(next * PAGE_SIZE)}
          hideSinglePage
          classNames={PAGE_CONTROLS}
        />
      ) : null}

      {draft ? (
        <FolioModal title={!draft.id ? "New Task" : mayWrite(draft.office_id) ? "Edit Task" : draft.title} onClose={() => setDraft(null)}>
          {mayWrite(draft.office_id) ? (
            <>
              <div className="form-grid">
                <label className="form-span">
                  Task
                  <input className="field" value={draft.title} placeholder="Start with a verb" onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
                </label>
                {picker("For", ["place", "asset"], "An asset or a place", draft.subject, (subject_ref, subject) => setDraft({ ...draft, subject_ref, subject }))}
                {picker("Who", ["assignee"], "A person or a vendor", draft.assignee, (assignee_ref, assignee) => setDraft({ ...draft, assignee_ref, assignee }))}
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
                {picker("SOP to follow", ["sop"], "Type to find an SOP", draft.sop_id ? sopTitle(draft.sop_id) : "", (_ref, label, id) => {
                  if (id) setSopTitles((current) => ({ ...current, [id]: label }));
                  setDraft({ ...draft, sop_id: id, title: draft.title || label });
                })}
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
                <ActionButton action="close" onClick={() => setDraft(null)}>Cancel</ActionButton>
              </div>
            </>
          ) : null}
          {draft.id ? (
            <AttachmentsPanel
              officeId={draft.office_id}
              subjectRef={folioRecordRef(draft.office_id, "task", draft.id)}
              kind="task"
              name={draft.title}
              canWrite={mayWrite(draft.office_id)}
            />
          ) : null}
        </FolioModal>
      ) : null}
    </section>
  );
}
