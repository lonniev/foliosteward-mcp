import { useEffect, useState } from "react";
import { formatStamp } from "../data/store.ts";
import { signDecisionAnswer } from "../lib/decisionSign.ts";
import { readFolioAddress } from "../lib/folioLinks.ts";
import {
  collectDecision,
  deleteDecision,
  folioFailureMessage,
  getDecision,
  requestDecision,
  saveDecision,
  withdrawDecision,
  type LiveDecision,
} from "../lib/mcp.ts";
import { canManageMembers, useOffice } from "../office.tsx";
import { ActionButton } from "./ActionButton.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { DeleteDialog } from "./DeleteDialog.tsx";
import { FolioModal } from "./FolioModal.tsx";
import { RecordPicker } from "./RecordPicker.tsx";

export const URGENCY: Record<string, string> = { high: "High", medium: "Medium", low: "Low" };
const ANSWERED: Record<string, string> = {
  approved: "Approved", declined: "Declined", deferred: "Deferred", answered: "Answered", withdrawn: "Withdrawn",
};

/** A pending decision is a draft until it is sent, and then it waits on the decider. */
export function decisionStatus(row: LiveDecision): string {
  return ANSWERED[row.status] ?? (row.requested_at ? "Waiting" : "Draft");
}

const blank = (office_id: string) => ({
  office_id, title: "", question: "", options: "Approve, Decline, Defer", decider_id: "", decider: "", matter: "", urgency: "medium", due: "",
});
type Draft = ReturnType<typeof blank>;

/** One decision: write it, ask it, answer it, withdraw it or delete it. */
export function DecisionModal({ row, officeId, npub, nameOf, onChanged, onClose }: {
  /** The list's row. Left out, the dialog writes a new decision. */
  row?: LiveDecision;
  /** The office a new decision is filed in. */
  officeId: string;
  /** Who is signed in. */
  npub: string;
  /** Who decides, by name when the directory has one. */
  nameOf: (row: LiveDecision) => string;
  onChanged: () => void;
  onClose: () => void;
}) {
  const { offices, officeRole } = useOffice();
  const mayWrite = (office: string) => canManageMembers(officeRole(office));
  const [held, setHeld] = useState<LiveDecision | null>(null);
  const [draft, setDraft] = useState<Draft | null>(row ? null : blank(officeId));
  const [before, setBefore] = useState<Draft>(blank(officeId));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [fault, setFault] = useState("");
  const [news, setNews] = useState("");
  const [asking, setAsking] = useState<"" | "withdraw" | "delete">("");

  useEffect(() => {
    if (!row) return;
    let gone = false;
    getDecision(row.id)
      .then((full) => { if (!gone) setHeld(full); })
      .catch((err) => { if (!gone) setFault(folioFailureMessage(err, "The decision could not be opened.")); });
    return () => { gone = true; };
  }, [row?.id]);

  /** One step at a time. What the server answers is what the dialog then shows. */
  async function step(name: string, failed: string, act: () => Promise<LiveDecision>, said: (next: LiveDecision) => string = () => "") {
    setBusy(name);
    setFault("");
    setNews("");
    try {
      const next = await act();
      setHeld(next);
      setDraft(null);
      setNews(said(next));
      onChanged();
    } catch (err) {
      setFault(folioFailureMessage(err, failed));
    } finally {
      setBusy("");
    }
  }

  function edit(from: LiveDecision) {
    const next: Draft = {
      office_id: from.office_id, title: from.title, question: from.question ?? "", options: (from.options ?? []).join(", "),
      decider_id: from.decider_id ?? "", decider: nameOf(from), matter: from.matter ?? "", urgency: from.urgency || "medium", due: from.due ?? "",
    };
    setFault("");
    setNews("");
    setBefore(next);
    setDraft(next);
  }

  function save(from: Draft) {
    const { office_id, decider: _shown, ...fields } = from;
    const changed = held ? Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== before[key as keyof Draft])) : fields;
    return step("save", "The decision could not be saved.", () => saveDecision({ office_id, ...(held ? { decision_id: held.id } : {}), ...changed }));
  }

  const decider = held ? nameOf(held) : "";
  const pending = held?.status === "pending";
  const asked = Boolean(held?.requested_at);
  const canWrite = held ? mayWrite(held.office_id) : true;
  const mine = Boolean(npub) && held?.decider_npub === npub;
  const facts: Array<[string, string]> = held ? [
    ["Who decides", mine && decider !== "You" ? `${decider} (you)` : decider],
    ["Urgency", URGENCY[held.urgency ?? ""] ?? "—"],
    ["Due", held.due || "—"],
    ["Asked", asked ? formatStamp(held.requested_at) : "Not yet"],
    ...(held.matter ? [["Matter", held.matter] as [string, string]] : []),
    ...(held.responded_at ? [[held.status === "withdrawn" ? "Withdrawn" : "Answered", formatStamp(held.responded_at)] as [string, string]] : []),
    ...(held.response_choice ? [["Answer", held.response_choice] as [string, string]] : []),
    ...(held.response_choice && held.response_note ? [["Note", held.response_note] as [string, string]] : []),
    ...(held.signed_event_id ? [["Signed event", held.signed_event_id] as [string, string]] : []),
  ] : [];

  return (
    <FolioModal title={draft ? (held ? "Edit decision" : "New decision") : (held ?? row)!.title} onClose={onClose}>
      {draft ? (
        <>
          <div className="form-grid">
            {!held && offices.filter((office) => mayWrite(office.id)).length > 1 ? (
              <label className="form-span">
                Office
                <select className="field" value={draft.office_id} onChange={(event) => setDraft({ ...draft, office_id: event.target.value, decider_id: "", decider: "" })}>
                  {offices.filter((office) => mayWrite(office.id)).map((office) => <option key={office.id} value={office.id}>{office.name}</option>)}
                </select>
              </label>
            ) : null}
            {asked ? (
              <p className="muted form-span">This was already asked, so the question stays as it is. To change it, withdraw it and ask a new one.</p>
            ) : (
              <>
                <label className="form-span">
                  Title
                  <input className="field" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
                </label>
                <label className="form-span">
                  Question
                  <textarea className="field" rows={3} value={draft.question} onChange={(event) => setDraft({ ...draft, question: event.target.value })} />
                </label>
                <div className="form-field">
                  <span>Who decides</span>
                  <RecordPicker
                    officeId={draft.office_id}
                    kinds={["person"]}
                    label="Who decides"
                    placeholder="A person with an npub"
                    held={draft.decider}
                    onPick={(option) => setDraft({ ...draft, decider_id: readFolioAddress(option?.ref ?? "")?.id ?? "", decider: option?.label ?? "" })}
                  />
                </div>
                <label>
                  Answers to choose from
                  <input className="field" value={draft.options} onChange={(event) => setDraft({ ...draft, options: event.target.value })} />
                </label>
              </>
            )}
            <label>
              Due
              <input className="field" type="date" value={draft.due} onChange={(event) => setDraft({ ...draft, due: event.target.value })} />
            </label>
            <label>
              Urgency
              <select className="field" value={draft.urgency} onChange={(event) => setDraft({ ...draft, urgency: event.target.value })}>
                {Object.entries(URGENCY).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="form-span">
              Matter
              <input className="field" value={draft.matter} onChange={(event) => setDraft({ ...draft, matter: event.target.value })} />
            </label>
          </div>
          {fault ? <p role="alert">{fault}</p> : null}
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            <ActionButton
              action="save" accent
              disabled={Boolean(busy) || !draft.title.trim() || !draft.question.trim() || !draft.options.trim() || !draft.decider}
              onClick={() => void save(draft)}
            >
              {busy ? "Saving…" : "Save"}
            </ActionButton>
            <ActionButton action="close" onClick={() => (held ? setDraft(null) : onClose())}>Cancel</ActionButton>
          </div>
        </>
      ) : held ? (
        <div className="stack">
          <div className="meta-row">
            <span className="badge">{decisionStatus(held)}</span>
            {canWrite ? (
              <div className="card-actions">
                {pending ? <ActionButton action="edit" label="Edit" disabled={Boolean(busy)} onClick={() => edit(held)} /> : null}
                <ActionButton action="delete" label="Delete" disabled={Boolean(busy)} onClick={() => setAsking("delete")} />
              </div>
            ) : null}
          </div>
          <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{held.question}</p>
          <div className="audit">
            {facts.map(([label, value]) => (
              <div key={label}>
                <span className="muted">{label}</span>
                <div style={{ overflowWrap: "anywhere" }}>{value}</div>
              </div>
            ))}
          </div>
          {pending && mine ? (
            <section className="stack" aria-label="Your answer">
              <label>
                Note with your answer
                <input className="field" value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
              <div className="card-actions">
                {(held.options ?? []).map((choice, index) => (
                  <button
                    key={choice} type="button" className={index ? "chip" : "chip chip-accent"} disabled={Boolean(busy)}
                    onClick={() => void step("answer", "Your answer could not be saved.", async () => collectDecision(held.id, await signDecisionAnswer(held, choice, note)))}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          {news ? <p role="status" className="muted">{news}</p> : null}
          {fault ? <p role="alert">{fault}</p> : null}
          {pending && (canWrite || asked) ? (
            <div className="card-actions">
              {asked ? (
                <ActionButton
                  action="refresh" accent={!mine} disabled={Boolean(busy)}
                  onClick={() => void step("check", "The answer could not be checked.", () => collectDecision(held.id), (next) => (next.status === "pending" ? "No answer yet." : ""))}
                >
                  {busy === "check" ? "Checking…" : "Check for an answer"}
                </ActionButton>
              ) : null}
              {canWrite ? (
                <ActionButton
                  action="send" accent={!asked && !mine} disabled={Boolean(busy)}
                  onClick={() => void step("ask", "The question could not be sent.", () => requestDecision(held.id), () => `Sent to ${decider === "You" ? "you" : decider} by Secure Courier.`)}
                >
                  {busy === "ask" ? "Sending…" : asked ? "Ask again" : "Ask"}
                </ActionButton>
              ) : null}
              {canWrite && asked ? <ActionButton action="withdraw" disabled={Boolean(busy)} onClick={() => setAsking("withdraw")}>Withdraw</ActionButton> : null}
            </div>
          ) : null}
        </div>
      ) : fault ? <p role="alert">{fault}</p> : <p className="muted">Opening…</p>}

      {asking === "withdraw" && held ? (
        <ConfirmDialog
          title="Withdraw this question?"
          confirmLabel="Withdraw"
          onClose={() => setAsking("")}
          onConfirm={async () => {
            try {
              setHeld(await withdrawDecision(held.id));
              setNews("");
              onChanged();
            } catch (err) {
              throw new Error(folioFailureMessage(err, "The question could not be withdrawn."));
            }
          }}
        >
          <p>“{held.title}” stays on file as withdrawn, and no answer to it will count. {decider === "You" ? "" : `${decider} is not told.`}</p>
        </ConfirmDialog>
      ) : null}
      {asking === "delete" && held ? (
        <DeleteDialog
          noun="decision"
          name={held.title}
          onClose={() => setAsking("")}
          onDelete={async () => {
            await deleteDecision(held.id);
            onChanged();
            onClose();
          }}
        >
          {held.signed_event_id ? "The record of the signed answer goes with it. " : pending && asked ? "To keep a record of the question, withdraw it instead. " : ""}This can’t be undone.
        </DeleteDialog>
      ) : null}
    </FolioModal>
  );
}
