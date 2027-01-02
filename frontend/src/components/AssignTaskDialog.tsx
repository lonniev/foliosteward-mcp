import { useEffect, useState } from "react";
import { TaskDialog, blankTask } from "./TaskDialog.tsx";
import { longDate } from "../lib/folioLinks.ts";
import { everyPage, listTasks, type LiveSop, type LiveTask } from "../lib/mcp.ts";

/** A new Task that follows an SOP, filled in from it. */
export function AssignTaskDialog({ sop, subject, onSaved, onClose }: {
  sop: LiveSop;
  /** The name of what the SOP is for. */
  subject: string;
  onSaved: (said: string) => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState<LiveTask[]>([]);
  useEffect(() => {
    let gone = false;
    // Only a warning, so a list that could not be read does not stop the steward.
    void everyPage((offset) => listTasks(sop.office_id, { limit: 100, offset })).then((rows) => {
      if (!gone) setOpen(rows.filter((row) => row.sop_id === sop.id && row.status !== "done"));
    }, () => undefined);
    return () => { gone = true; };
  }, [sop.office_id, sop.id]);

  return (
    <TaskDialog
      start={{
        ...blankTask(sop.office_id),
        title: sop.title, subject_ref: sop.subject_ref, subject, due: sop.next_due ?? "", assignee: sop.assignee ?? "", sop_id: sop.id,
      }}
      sopTitle={sop.title}
      heading="Assign Task"
      note={open.length ? (
        <p role="status" className="muted" style={{ margin: "0 0 0.7rem" }}>
          Already assigned: {open.map((row) => [row.assignee || "nobody yet", row.due ? `due ${longDate(row.due) || row.due}` : ""].filter(Boolean).join(", ")).join("; ")}. Saving adds another Task.
        </p>
      ) : null}
      onSaved={() => { onSaved("Task assigned."); onClose(); }}
      onClose={onClose}
    />
  );
}
