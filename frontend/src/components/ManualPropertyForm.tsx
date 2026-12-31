import { useState } from "react";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import type { ParcelCandidate, SavedParcelProperty } from "../data/parcels.ts";
import { saveProperty, savePropertyFromParcel, savedPropertyFromLive, type ManualProperty } from "../lib/mcp.ts";
import { locateNote } from "../lib/places.ts";
import { serializeTags, tagsFromRecord } from "../lib/tags.ts";
import { CardActions } from "./CardActions.tsx";
import { TagInput } from "./TagInput.tsx";
import { useOffice } from "../office.tsx";

type TextKey = "name" | "address" | "town" | "county" | "state" | "owner_name" | "parcel_id" | "land_use" | "deed_book" | "deed_page";
type NumberKey = "acreage" | "assessed_total" | "assessed_year";
type Draft = Record<TextKey | NumberKey, string>;

const EMPTY: Draft = {
  name: "", address: "", town: "", county: "", state: "", owner_name: "", parcel_id: "",
  land_use: "", deed_book: "", deed_page: "", acreage: "", assessed_total: "", assessed_year: "",
};

const TEXT_FIELDS: { key: TextKey; label: string }[] = [
  { key: "address", label: "Address" },
  { key: "town", label: "Town" },
  { key: "county", label: "County" },
  { key: "state", label: "State" },
  { key: "owner_name", label: "Owner" },
  { key: "parcel_id", label: "Parcel id" },
  { key: "land_use", label: "Land use" },
  { key: "deed_book", label: "Deed book" },
  { key: "deed_page", label: "Deed page" },
];

const NUMBER_FIELDS: { key: NumberKey; label: string }[] = [
  { key: "acreage", label: "Acres" },
  { key: "assessed_total", label: "Listed value" },
  { key: "assessed_year", label: "Grand List year" },
];

export function draftFromCandidate(candidate: ParcelCandidate): Draft {
  const text = (value: string | null | undefined) => value ?? "";
  const num = (value: number | null | undefined) => (value == null ? "" : String(value));
  return {
    name: candidate.address || candidate.parcel_id,
    address: text(candidate.address),
    town: text(candidate.town),
    county: text(candidate.county),
    state: text(candidate.state),
    owner_name: text(candidate.owner),
    parcel_id: text(candidate.parcel_id),
    land_use: text(candidate.land_use),
    deed_book: text(candidate.deed_book),
    deed_page: text(candidate.deed_page),
    acreage: num(candidate.acreage),
    assessed_total: num(candidate.assessed_total),
    assessed_year: num(candidate.assessed_year),
  };
}

function parseNumber(value: string, label: string): number | undefined {
  const text = value.replace(/,/g, "").trim();
  if (!text) return undefined;
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label} must be a number, zero or more.`);
  return number;
}

/** The first-class way to add a property: by hand, with or without a public record. */
function draftFromSaved(row: SavedParcelProperty): Draft {
  const text = (value: string | null | undefined) => value ?? "";
  const num = (value: number | null | undefined) => (value == null ? "" : String(value));
  return {
    name: row.name,
    address: text(row.address),
    town: text(row.town),
    county: text(row.county),
    state: text(row.state),
    owner_name: text(row.owner_name),
    parcel_id: text(row.parcel_id),
    land_use: text(row.land_use),
    deed_book: text(row.deed_book),
    deed_page: text(row.deed_page),
    acreage: num(row.acreage),
    assessed_total: num(row.assessed_total),
    assessed_year: num(row.assessed_year),
  };
}

export function ManualPropertyForm({
  prefill,
  initial,
  suggestions = [],
  onSaved,
  onCancel,
}: {
  prefill: ParcelCandidate | null;
  initial?: SavedParcelProperty | null;
  suggestions?: string[];
  onSaved: (row: SavedParcelProperty) => void;
  onCancel?: () => void;
}) {
  const { scope, offices } = useOffice();
  const [draft, setDraft] = useState<Draft>(() => (initial ? draftFromSaved(initial) : EMPTY));
  const [tags, setTags] = useState(() => (initial ? tagsFromRecord(initial, "property") : ["Property"]));
  const [source, setSource] = useState<ParcelCandidate | null>(null);
  const [seenPrefill, setSeenPrefill] = useState<ParcelCandidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");

  if (prefill !== seenPrefill) {
    setSeenPrefill(prefill);
    if (prefill) {
      setDraft(draftFromCandidate(prefill));
      setSource(prefill);
      setNote("Filled from the public record. Change anything, then save.");
      setProblem("");
    }
  }

  const officeId = scope === "all" ? (offices[0]?.id ?? "") : scope;
  const set = (key: keyof Draft, value: string) => setDraft((current) => ({ ...current, [key]: value }));

  async function save() {
    setProblem("");
    setNote("");
    const name = draft.name.trim();
    if (!name) {
      setProblem("Give the property a name.");
      return;
    }
    if (!officeId) {
      setProblem("Create a family office before adding a property.");
      return;
    }
    const numbers: Partial<Record<NumberKey, number>> = {};
    try {
      for (const { key, label } of NUMBER_FIELDS) {
        const value = parseNumber(draft[key], label);
        if (value !== undefined) numbers[key] = value;
      }
      if (numbers.assessed_year !== undefined && !Number.isInteger(numbers.assessed_year)) {
        throw new Error("Grand List year must be a whole year.");
      }
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Check the numbers.");
      return;
    }
    setBusy(true);
    try {
      let propertyId = "";
      let fromRecord: SavedParcelProperty | null = null;
      if (source) {
        const answer = await savePropertyFromParcel({
          office_id: officeId,
          source_id: source.source_id,
          record_id: source.record_id,
          name,
        });
        fromRecord = savedPropertyFromLive(answer.property);
        propertyId = answer.property.id;
      }
      const args: ManualProperty & { property_id?: string } = { office_id: officeId, name, tags: serializeTags(tags), ...numbers };
      if (propertyId) args.property_id = propertyId;
      else if (initial?.id) args.property_id = initial.id;
      for (const { key } of TEXT_FIELDS) {
        const value = draft[key].trim();
        if (value) args[key] = value;
      }
      const answer = await saveProperty(args);
      const saved = savedPropertyFromLive(answer.property);
      onSaved(fromRecord ? { ...fromRecord, ...saved, geometry: fromRecord.geometry } : saved);
      setDraft(EMPTY);
      setTags(["Property"]);
      setSource(null);
      setNote([`Saved ${saved.name}.`, locateNote(answer.locate)].filter(Boolean).join(" "));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "The property could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="manual-property-heading">
      <div className="kicker">Property</div>
      <h2 id="manual-property-heading" className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0 0.55rem" }}>
        {initial ? "Edit property" : "Add property"}
        <InfoTip label="About adding a property" text="Add any property by hand. A public record is optional: look one up below to fill in these details." />
      </h2>
      <div className="form-grid">
        <label className="form-span">
          Name
          <input className="field" value={draft.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <TagInput value={tags} onChange={setTags} suggestions={suggestions} />
        {TEXT_FIELDS.map(({ key, label }) => (
          <label key={key}>
            {label}
            <input className="field" value={draft[key]} onChange={(e) => set(key, e.target.value)} />
          </label>
        ))}
        {NUMBER_FIELDS.map(({ key, label }) => (
          <label key={key}>
            {label}
            <input className="field num" inputMode="decimal" value={draft[key]} onChange={(e) => set(key, e.target.value)} />
          </label>
        ))}
      </div>
      <CardActions>
        {onCancel ? (
          <button type="button" className="chip" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
        {source ? (
          <button type="button" className="chip" onClick={() => { setDraft(EMPTY); setSource(null); setNote(""); }}>
            Clear
          </button>
        ) : null}
        <button type="button" className="chip chip-accent" onClick={() => void save()} disabled={busy}>
          Save property
        </button>
      </CardActions>
      {note ? <p className="muted" role="status">{note}</p> : null}
      {problem ? <p role="alert">{problem}</p> : null}
    </section>
  );
}
