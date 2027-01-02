import { useEffect, useRef, useState } from "react";
import { Bold, Heading2, Italic, Link2, List, ListChecks, ListOrdered, Quote } from "lucide-react";
import { applyMarkdown, type MarkdownTool } from "@tollbooth-dpyc/web/markdown";
import { RecordPicker, type RecordOption } from "./RecordPicker.tsx";
import { SopBody } from "./SopBody.tsx";
import { folioFailureMessage, saveSop, type LiveSop } from "../lib/mcp.ts";
import { useHoldTour } from "../lib/useFolioTour.ts";
import { ActionButton } from "./ActionButton.tsx";

export const SOP_BODY_LIMIT = 20_000;
const CATEGORIES = ["maintenance", "housekeeping", "storm_readiness", "seasonal", "vendor_protocol", "general"] as const;
const CADENCES = ["daily", "weekly", "monthly", "quarterly", "annual", "seasonal", "on_demand"] as const;
const TOOLS: { tool: MarkdownTool; icon: typeof Bold; name: string }[] = [
  { tool: "heading", icon: Heading2, name: "Heading" },
  { tool: "bold", icon: Bold, name: "Bold" },
  { tool: "italic", icon: Italic, name: "Italic" },
  { tool: "numbers", icon: ListOrdered, name: "Numbered steps" },
  { tool: "checklist", icon: ListChecks, name: "Checklist" },
  { tool: "bullets", icon: List, name: "Bullets" },
  { tool: "quote", icon: Quote, name: "Caution or note" },
  { tool: "link", icon: Link2, name: "Web link" },
];

export type SubjectOption = { ref: string; label: string };

/** Write or change an SOP: what it is about and when it is due, then the procedure in markdown. */
export function SopEditor({
  officeId,
  subjects,
  sop,
  onSaved,
  onCancel,
}: {
  officeId: string;
  subjects: SubjectOption[];
  sop?: LiveSop;
  onSaved: (sop: LiveSop) => void;
  onCancel: () => void;
}) {
  useHoldTour();
  const [draft, setDraft] = useState({
    title: sop?.title ?? "",
    subject_ref: sop?.subject_ref ?? subjects[0]?.ref ?? "",
    category: sop?.category ?? "maintenance",
    cadence: sop?.cadence ?? "monthly",
    next_due: sop?.next_due ?? "",
    assignee: sop?.assignee ?? "",
    body: sop?.body ?? "",
  });
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  // Where the writer was, so a picked record lands there after the field has lost the focus.
  const caret = useRef<[number, number]>([draft.body.length, draft.body.length]);
  // The subject on file may be a zone or an asset past the first page, and must survive a save.
  const choices = subjects.some((item) => item.ref === draft.subject_ref) || !draft.subject_ref
    ? subjects
    : [{ ref: draft.subject_ref, label: "As filed" }, ...subjects];

  useEffect(() => {
    if (!draft.subject_ref && subjects[0]) setDraft((current) => ({ ...current, subject_ref: subjects[0].ref }));
  }, [subjects]);

  function put(text: string, start: number, end: number) {
    if (text.length > SOP_BODY_LIMIT) return;
    setDraft((current) => ({ ...current, body: text }));
    caret.current = [start, end];
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(start, end);
    });
  }

  function use(tool: MarkdownTool) {
    const field = box.current;
    if (!field) return;
    const made = applyMarkdown(tool, draft.body, field.selectionStart, field.selectionEnd, "text");
    put(made.text, made.start, made.end);
  }

  function cite(option: RecordOption | null) {
    if (!option) return;
    const [start, end] = caret.current;
    const words = (draft.body.slice(start, end) || option.label).replace(/[[\]]/g, "");
    const link = `${option.picture ? "!" : ""}[${words}](${option.ref})`;
    put(draft.body.slice(0, start) + link + draft.body.slice(end), start + link.length, start + link.length);
  }

  async function save() {
    setFault("");
    setBusy(true);
    try {
      const saved = await saveSop({ office_id: officeId, ...(sop ? { sop_id: sop.id } : {}), ...draft, title: draft.title.trim() });
      onSaved(saved.sop);
    } catch (err) {
      setFault(folioFailureMessage(err, "The SOP could not be saved."));
      setBusy(false);
    }
  }

  return (
    <section className="form-card card sop-editor" aria-label={sop ? "Edit SOP" : "Add SOP"}>
      <div className="form-grid">
        <label className="form-span">
          Title
          <input className="field" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </label>
        <label>
          Subject
          <select className="field" value={draft.subject_ref} onChange={(e) => setDraft({ ...draft, subject_ref: e.target.value })}>
            {choices.map((item) => <option key={item.ref} value={item.ref}>{item.label}</option>)}
          </select>
        </label>
        <label>
          Category
          <select className="field" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })}>
            {CATEGORIES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
          </select>
        </label>
        <label>
          Cadence
          <select className="field" value={draft.cadence} onChange={(e) => setDraft({ ...draft, cadence: e.target.value })}>
            {CADENCES.map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
          </select>
        </label>
        <label>
          Next due
          <input className="field" type="date" value={draft.next_due} onChange={(e) => setDraft({ ...draft, next_due: e.target.value })} />
        </label>
        <label>
          Assignee
          <input className="field" value={draft.assignee} onChange={(e) => setDraft({ ...draft, assignee: e.target.value })} />
        </label>
      </div>
      <div className="sop-editor-bar">
        <div className="nav-row" role="group" aria-label="View">
          <button type="button" className={preview ? "chip" : "chip chip-on"} aria-pressed={!preview} onClick={() => setPreview(false)}>Write</button>
          <button type="button" className={preview ? "chip chip-on" : "chip"} aria-pressed={preview} onClick={() => setPreview(true)}>Preview</button>
        </div>
        {preview ? null : (
          <>
            <div className="sop-tools" role="toolbar" aria-label="Formatting">
              {TOOLS.map(({ tool, icon: Icon, name }) => (
                <button key={tool} type="button" className="sop-tool" aria-label={name} title={name} onMouseDown={(event) => event.preventDefault()} onClick={() => use(tool)}>
                  <Icon size={17} aria-hidden="true" />
                </button>
              ))}
            </div>
            <RecordPicker
              officeId={officeId}
              kinds={["person", "place", "asset", "document", "sop"]}
              label="Link a record"
              placeholder="Link a person, place, file or SOP"
              onPick={cite}
            />
          </>
        )}
      </div>
      {preview ? (
        <div className="sop-paper">{draft.body.trim() ? <SopBody text={draft.body} /> : <p className="muted">Nothing written yet.</p>}</div>
      ) : (
        <textarea
          ref={box}
          className="field sop-text"
          aria-label="Procedure"
          rows={18}
          maxLength={SOP_BODY_LIMIT}
          placeholder={"## Before you start\n\n## Steps\n1. "}
          value={draft.body}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
          onSelect={(e) => { caret.current = [e.currentTarget.selectionStart, e.currentTarget.selectionEnd]; }}
        />
      )}
      {fault ? <p role="alert" className="muted">{fault}</p> : null}
      <div className="card-actions" style={{ marginTop: "0.7rem" }}>
        <ActionButton action="save" accent disabled={busy || !draft.title.trim() || !draft.subject_ref} onClick={() => void save()}>
          {busy ? "Saving…" : "Save"}
        </ActionButton>
        <ActionButton action="close" onClick={onCancel}>Cancel</ActionButton>
      </div>
    </section>
  );
}
