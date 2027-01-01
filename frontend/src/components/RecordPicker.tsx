import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import {
  everyPage,
  folioRecordRef,
  listAssets,
  listDocuments,
  listPeople,
  listProperties,
  listSops,
  listVendors,
  listZones,
} from "../lib/mcp.ts";

export type RecordKind = "sop" | "person" | "assignee" | "vendor" | "place" | "asset" | "document";

export interface RecordOption {
  ref: string;
  id: string;
  label: string;
  kind: RecordKind;
  picture?: boolean;
}

const KIND_LABEL: Record<RecordKind, string> = { sop: "SOP", person: "Person", assignee: "Person", vendor: "Vendor", place: "Place", asset: "Asset", document: "Vault file" };
const SHOWN = 12;

const READ: Record<RecordKind, (officeId: string) => Promise<RecordOption[]>> = {
  sop: async (officeId) => (await everyPage((offset) => listSops(officeId, { limit: 100, offset })))
    .map((row) => ({ kind: "sop", id: row.id, label: row.title, ref: folioRecordRef(officeId, "sop", row.id) })),
  person: async (officeId) => (await everyPage((offset) => listPeople(officeId, "", { limit: 100, offset })))
    .map((row) => ({
      kind: "person", id: row.id, label: row.name,
      ref: folioRecordRef(officeId, row.staff_id && !row.rolodex_id ? "staff" : "person", row.rolodex_id || row.staff_id || row.id),
    })),
  // Who can be given a Task: a crew member by their crew record, anyone else in the directory, or a vendor.
  assignee: async (officeId) => {
    const [people, vendors] = await Promise.all([
      everyPage((offset) => listPeople(officeId, "", { limit: 100, offset })),
      READ.vendor(officeId),
    ]);
    return [
      ...people.map((row): RecordOption => ({
        kind: "person", id: row.id, label: row.name,
        ref: folioRecordRef(officeId, row.staff_id ? "staff" : "person", row.staff_id || row.rolodex_id || row.id),
      })),
      ...vendors,
    ];
  },
  vendor: async (officeId) => (await everyPage((offset) => listVendors(officeId, { limit: 100, offset })))
    .map((row) => ({ kind: "vendor", id: row.id, label: row.name, ref: folioRecordRef(officeId, "vendor", row.id) })),
  place: async (officeId) => {
    const [properties, zones] = await Promise.all([
      everyPage((offset) => listProperties(officeId, { limit: 100, offset })),
      everyPage((offset) => listZones(officeId, { limit: 100, offset })),
    ]);
    const home = new Map(properties.map((row) => [row.id, row.name]));
    return [
      ...properties.map((row): RecordOption => ({ kind: "place", id: row.id, label: row.name, ref: folioRecordRef(officeId, "property", row.id) })),
      ...zones.map((row): RecordOption => ({
        kind: "place", id: row.id, ref: folioRecordRef(officeId, "zone", row.id),
        label: home.has(row.property_id) ? `${row.name}, ${home.get(row.property_id)}` : row.name,
      })),
    ];
  },
  asset: async (officeId) => (await everyPage((offset) => listAssets(officeId, { limit: 100, offset })))
    .map((row) => ({ kind: "asset", id: row.id, label: row.name, ref: folioRecordRef(officeId, "asset", row.id) })),
  document: async (officeId) => (await everyPage((offset) => listDocuments(officeId, { limit: 100, offset })))
    .map((row) => ({
      kind: "document", id: row.id, label: row.title || row.filename, ref: folioRecordRef(officeId, "document", row.id),
      picture: (row.mime_type || "").startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(row.filename || ""),
    })),
};

/** Type to find a record in this office and pick it. Nothing is read until the field is used. */
export function RecordPicker({
  officeId,
  kinds,
  label,
  placeholder,
  held,
  onPick,
}: {
  officeId: string;
  kinds: RecordKind[];
  label: string;
  placeholder: string;
  /** The record picked now, shown in the field with a way to remove it. */
  held?: string;
  onPick: (option: RecordOption | null) => void;
}) {
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [options, setOptions] = useState<RecordOption[] | null>(null);
  const [missed, setMissed] = useState(false);
  const listId = useId();
  const wanted = `${officeId}:${kinds.join(",")}`;

  useEffect(() => { setOptions(null); }, [wanted]);
  useEffect(() => {
    if (!open || options) return;
    let gone = false;
    void Promise.allSettled(kinds.map((kind) => READ[kind](officeId))).then((answers) => {
      if (gone) return;
      setOptions(answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : [])));
      setMissed(answers.some((answer) => answer.status === "rejected"));
    });
    return () => { gone = true; };
  }, [open, options, wanted]);

  const words = draft.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = (options ?? []).filter((item) => {
    const text = `${item.label} ${KIND_LABEL[item.kind]}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const shown = found.slice(0, SHOWN);
  const current = open ? shown[active] : undefined;

  function pick(option: RecordOption) {
    setDraft("");
    setActive(0);
    setOpen(false);
    onPick(option);
  }

  return (
    <div className="tag-picker-box record-picker">
      <div className="field tag-picker-field">
        {held ? (
          <button type="button" className="tag-chip tag-picker-held" aria-label={`Remove ${held}`} onClick={() => onPick(null)}>
            <span>{held}</span>
            <X size={12} aria-hidden="true" />
          </button>
        ) : null}
        {held ? null : (
        <input
          role="combobox"
          aria-label={label}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={current ? `${listId}-${active}` : undefined}
          autoComplete="off"
          placeholder={placeholder}
          value={draft}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(event) => { setDraft(event.target.value); setActive(0); setOpen(true); }}
          onKeyDown={(event) => {
            if ((event.key === "ArrowDown" || event.key === "ArrowUp") && shown.length) {
              event.preventDefault();
              setOpen(true);
              setActive((active + (event.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length);
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (current) pick(current);
            } else if (event.key === "Escape" && open) {
              event.stopPropagation();
              setOpen(false);
            }
          }}
        />
        )}
      </div>
      <ul id={listId} role="listbox" aria-label={label} className="tag-picker-list" hidden={!open}>
        {shown.map((item, index) => (
          <li
            key={item.ref}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            ref={index === active ? (node) => node?.scrollIntoView?.({ block: "nearest" }) : undefined}
            // Keep focus in the field, so the blur does not close the list before the click lands.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(item)}
          >
            <span>{item.label}</span>
            {kinds.length > 1 || kinds[0] === "assignee" ? <span className="muted">{KIND_LABEL[item.kind]}</span> : null}
          </li>
        ))}
        {!options ? <li role="presentation" className="muted">Reading the folio…</li> : null}
        {options && !shown.length ? <li role="presentation" className="muted">Nothing matches</li> : null}
        {found.length > SHOWN ? <li role="presentation" className="muted">{found.length - SHOWN} more. Keep typing.</li> : null}
        {missed ? <li role="presentation" className="muted">Some records could not be read.</li> : null}
      </ul>
    </div>
  );
}
