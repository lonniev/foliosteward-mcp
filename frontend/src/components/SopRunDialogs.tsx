import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { todayIso } from "../lib/assetCalendar.ts";
import { longDate } from "../lib/folioLinks.ts";
import { completeSop, folioFailureMessage, undoSopRun, type LiveSop, type LiveSopRun } from "../lib/mcp.ts";

const inWords = (day: string) => longDate(day) || day;

/** Asks before a run is recorded, because it also moves the due date on. */
export function CompleteRunDialog({ sop, withTask = false, onSaved, onClose }: {
  sop: LiveSop;
  withTask?: boolean;
  onSaved: (said: string, run?: LiveSopRun) => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      title="Complete this run?"
      confirmLabel="Complete run"
      onClose={onClose}
      onConfirm={async () => {
        const done = await completeSop({ sop_id: sop.id, create_task: withTask, completed_at: todayIso() }).catch((err) => {
          throw new Error(folioFailureMessage(err, "The SOP run could not be saved."));
        });
        onSaved(done.sop.next_due ? `Run saved. Next due ${inWords(done.sop.next_due)}.` : "Run saved.", done.run);
      }}
    >
      <p>This records that “{sop.title}” was done today.</p>
      {sop.next_due ? <p>It is due {inWords(sop.next_due)}. Its due date moves on to the next one.</p> : null}
      {withTask ? <p>It also files a finished Task.</p> : null}
      <p className="muted">You can undo it afterwards.</p>
    </ConfirmDialog>
  );
}

export function UndoRunDialog({ sop, run, onSaved, onClose }: {
  sop: LiveSop;
  run: LiveSopRun;
  onSaved: (said: string) => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      title="Undo this run?"
      confirmLabel="Undo run"
      onClose={onClose}
      onConfirm={async () => {
        const back = await undoSopRun(sop.id, run.id).catch((err) => {
          throw new Error(folioFailureMessage(err, "The run could not be undone."));
        });
        const due = back.sop.next_due ? ` Next due ${inWords(back.sop.next_due)}.` : "";
        onSaved(back.next_due_restored ? `Run undone.${due}` : `Run undone. Its due date was left as it is.${due}`);
      }}
    >
      <p>This removes the run of “{sop.title}” from {inWords(run.completed_at.slice(0, 10))} and puts back the earlier due date, unless it was changed since.</p>
      {run.task_id ? <p>The Task it filed is deleted too.</p> : null}
    </ConfirmDialog>
  );
}
