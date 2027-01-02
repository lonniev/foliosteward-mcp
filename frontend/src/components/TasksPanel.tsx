import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { clampPage, filterRows, type SortDir } from "@tollbooth-dpyc/web";
import { InfoTip, PageControls, SortHeader, TableFilter, TableShell, tourTarget } from "@tollbooth-dpyc/web/react";
import { CardActions } from "./CardActions.tsx";
import { EmptyState } from "./FolioNotice.tsx";
import { PRIORITY, STATUS, STATUSES, TaskDialog, blankTask, hoursText, type TaskDraft } from "./TaskDialog.tsx";
import { folioPageHref, readFolioAddress, sopHref } from "../lib/folioLinks.ts";
import { everyPage, folioFailureMessage, listSops, saveTask, type LiveTask, type TaskStatus } from "../lib/mcp.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { PAGE_CONTROLS, SORT_HEADER, TABLE_FILTER, TABLE_SHELL, pageFromOffset, sortRows } from "../lib/tableUi.ts";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";
import { ActionButton } from "./ActionButton.tsx";

const PAGE_SIZE = 20;
const COLUMNS = [
  ["title", "Task"], ["subject", "For"], ["assignee", "Who"], ["priority", "Priority"], ["due", "Due"], ["status", "Status"],
] as const;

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
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [held, setHeld] = useState<LiveTask | null>(null);
  const [moved, setMoved] = useState<Record<string, TaskStatus>>({});
  const [fault, setFault] = useState("");
  const mayWrite = (office: string) => canManageMembers(officeRole(office));
  const canAdd = Boolean(officeId) && mayWrite(officeId);
  useFolioTour("tasks");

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
    const found = filterRows(shown, { search: query }, { text: (row) => `${row.title} ${row.subject ?? ""} ${row.assignee ?? ""} ${row.crew ?? ""}` });
    return sortRows(found, sort, dir, (row, col) => {
      if (col === "priority") return Object.keys(PRIORITY).indexOf(row.priority ?? "medium");
      if (col === "status") return STATUSES.indexOf(row.status);
      return String(row[col as keyof LiveTask] ?? "");
    });
  }, [tasks, moved, priority, query, sort, dir]);

  function open(row: LiveTask | null) {
    setFault("");
    setHeld(row);
    setDraft(row ? { ...blankTask(row.office_id), ...row } : blankTask(officeId));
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

  const filtered = Boolean(status || priority || query);

  return (
    <section className="stack" aria-label="Tasks">
      <div className="meta-row">
        <InfoTip label="About Tasks" text="A Task is work for someone to do, on an asset or a place, by a date. It can follow an SOP." />
        {canAdd ? (
          <CardActions>
            <ActionButton action="add" accent {...tourTarget("tasks.add")} onClick={() => open(null)}>New Task</ActionButton>
          </CardActions>
        ) : null}
      </div>
      <TableFilter
        search={{ value: query, onSearch: setQuery, placeholder: "Filter", label: "Filter Tasks" }}
        onClear={() => { setQuery(""); setPriority(""); onStatus(""); }}
        classNames={TABLE_FILTER}
      />
      {/* Priority and status chips stay local: TableFilter has no exclusive chip row. */}
      <div className="nav-row wrap-row" role="group" aria-label="Status" {...tourTarget("tasks.status")}>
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
      {fault ? <p role="alert" className="muted">{fault}</p> : null}
      {rows.length === 0 ? (
        <EmptyState
          scene="oak"
          title={filtered ? "No Tasks match." : "No Tasks on this folio yet."}
          action={canAdd && !filtered ? { label: "New Task", onClick: () => open(null) } : undefined}
        />
      ) : (
        <TableShell classNames={TABLE_SHELL}>
          <thead {...tourTarget("tasks.list")}>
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
                  <td>
                    {row.assignee || row.crew || "—"}
                    {row.assignee && row.crew ? <div className="muted">{row.crew}</div> : null}
                  </td>
                  <td>{PRIORITY[row.priority ?? ""] ?? "—"}</td>
                  <td className="num">
                    {row.due || "—"}
                    {row.estimated_hours ? <div className="muted">{hoursText(row.estimated_hours)}</div> : null}
                  </td>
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
                        label={mayWrite(row.office_id) ? "Edit" : "Open"}
                        aria-label={`${mayWrite(row.office_id) ? "Edit" : "Open"} ${row.title}`}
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
        <TaskDialog
          key={draft.id}
          start={draft}
          held={held}
          crews={[...new Set(tasks.map((row) => row.crew || "").filter(Boolean))].sort()}
          sopTitle={draft.sop_id ? sopTitle(draft.sop_id) : ""}
          onSaved={() => { setDraft(null); onSaved(); }}
          onClose={() => setDraft(null)}
        />
      ) : null}
    </section>
  );
}
