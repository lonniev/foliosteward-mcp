import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { todayIso } from "../lib/assetCalendar.ts";
import { longDate } from "../lib/folioLinks.ts";
import { completeSop, folioFailureMessage, undoSopRun, type LiveSop, type LiveSopRun } from "../lib/mcp.ts";

const inWords = (day: string) => longDate(day) || day;

/** Asks before the SOP is marked done, because it also moves the due date on. */
export function MarkDoneDialog({ sop, onSaved, onClose }: {
  sop: LiveSop;
  onSaved: (said: string, run?: LiveSopRun) => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      title="Mark this done?"
      confirmLabel="Mark Done"
      onClose={onClose}
      onConfirm={async () => {
        const done = await completeSop({ sop_id: sop.id, completed_at: todayIso() }).catch((err) => {
          throw new Error(folioFailureMessage(err, "The SOP could not be marked done."));
        });
        onSaved(done.sop.next_due ? `Marked done. Next due ${inWords(done.sop.next_due)}.` : "Marked done.", done.run);
      }}
    >
      <p>This records that “{sop.title}” was done today.</p>
      {sop.next_due ? <p>It is due {inWords(sop.next_due)}. Its due date moves on to the next one.</p> : null}
      <p className="muted">You can undo it afterwards.</p>
    </ConfirmDialog>
  );
}

export function UndoDoneDialog({ sop, run, onSaved, onClose }: {
  sop: LiveSop;
  run: LiveSopRun;
  onSaved: (said: string) => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      title="Undo Mark Done?"
      confirmLabel="Undo"
      onClose={onClose}
      onConfirm={async () => {
        const back = await undoSopRun(sop.id, run.id).catch((err) => {
          throw new Error(folioFailureMessage(err, "It could not be undone."));
        });
        const due = back.sop.next_due ? ` Next due ${inWords(back.sop.next_due)}.` : "";
        onSaved(back.next_due_restored ? `Undone.${due}` : `Undone. Its due date was left as it is.${due}`);
      }}
    >
      <p>“{sop.title}” will no longer be marked done on {inWords(run.completed_at.slice(0, 10))}. The earlier due date comes back, unless it was changed since.</p>
      {run.task_id ? <p>The Task it filed is deleted too.</p> : null}
    </ConfirmDialog>
  );
}
