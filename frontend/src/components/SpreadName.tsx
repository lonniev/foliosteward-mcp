import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { folioFailureMessage } from "../lib/mcp.ts";

const HOLD_MS = 550;
const HOLD_SLIP_PX = 10;

function Pencil() {
  return (
    <svg aria-hidden="true" width="17" height="17" viewBox="0 0 17 17">
      <path d="M1.5 15.5l1-4L12 2l3 3-9.5 9.5z" />
    </svg>
  );
}

/** The name of what the page is about. Press and hold it, or use the pencil, to rename. */
export function SpreadName({ noun, name, canEdit, onRename }: {
  /** What it names, in a word: "asset", "file". */
  noun: string;
  name: string;
  canEdit: boolean;
  onRename: (name: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const editing = draft != null;

  useEffect(() => {
    if (!editing) return;
    input.current?.focus();
    input.current?.select();
  }, [editing]);
  useEffect(() => () => letGo(), []);

  function letGo() {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  }
  function edit() {
    letGo();
    setProblem("");
    setDraft(name);
  }
  function press(event: ReactPointerEvent) {
    if (!canEdit || event.button) return;
    letGo();
    hold.current = { timer: window.setTimeout(edit, HOLD_MS), x: event.clientX, y: event.clientY };
  }
  function slide(event: ReactPointerEvent) {
    if (hold.current && Math.hypot(event.clientX - hold.current.x, event.clientY - hold.current.y) > HOLD_SLIP_PX) letGo();
  }
  async function save() {
    const next = (draft ?? "").trim();
    if (!next || next === name) {
      setDraft(null);
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await onRename(next);
      setDraft(null);
    } catch (err) {
      setProblem(folioFailureMessage(err, "The name could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <form className="spread-rename" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label htmlFor="spread-name">Name of this {noun}</label>
        <input
          id="spread-name"
          ref={input}
          value={draft}
          autoComplete="off"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Escape") setDraft(null); }}
        />
        <div>
          <button type="submit" className="spread-text-button is-strong" disabled={busy}>Save</button>
          <button type="button" className="spread-text-button" onClick={() => setDraft(null)} disabled={busy}>Cancel</button>
        </div>
        {problem ? <p role="alert">{problem}</p> : null}
      </form>
    );
  }
  return (
    <div className={`spread-name spread-touch${canEdit ? " can-edit" : ""}`}>
      <h2
        title={canEdit ? "Press and hold to rename" : undefined}
        onPointerDown={press}
        onPointerMove={slide}
        onPointerUp={letGo}
        onPointerLeave={letGo}
        onPointerCancel={letGo}
        onContextMenu={canEdit ? (event) => event.preventDefault() : undefined}
      >
        {name}
      </h2>
      {canEdit ? (
        <button type="button" className="spread-icon spread-more" aria-label={`Rename this ${noun}`} onClick={edit}>
          <Pencil />
        </button>
      ) : null}
    </div>
  );
}
