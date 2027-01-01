import { useState } from "react";
import type { ParcelCandidate, SavedParcelProperty } from "../data/parcels.ts";
import { saveAsset, saveProperty, savePropertyFromParcel, savedPropertyFromLive, type LiveAsset, type ManualProperty } from "../lib/mcp.ts";
import { locateNote } from "../lib/places.ts";
import { categoryFromTags, isPropertyTag, serializeTags } from "../lib/tags.ts";
import { CardActions } from "./CardActions.tsx";
import { PublicRecordsFlow } from "./PublicRecordsFlow.tsx";
import { TagInput } from "./TagInput.tsx";
import { useOffice } from "../office.tsx";
import { ActionButton } from "./ActionButton.tsx";

type TextKey = "name" | "address" | "town" | "county" | "state" | "owner_name" | "parcel_id" | "land_use" | "deed_book" | "deed_page";
type NumberKey = "acreage" | "assessed_total" | "assessed_year";
type PropertyDraft = Record<TextKey | NumberKey, string>;

function draftFromCandidate(candidate: ParcelCandidate): PropertyDraft {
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

const EMPTY: PropertyDraft = {
  name: "", address: "", town: "", county: "", state: "", owner_name: "", parcel_id: "",
  land_use: "", deed_book: "", deed_page: "", acreage: "", assessed_total: "", assessed_year: "",
};

const TEXT_FIELDS: { key: Exclude<TextKey, "name">; label: string }[] = [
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

function parseNumber(value: string, label: string): number | undefined {
  const text = value.replace(/,/g, "").trim();
  if (!text) return undefined;
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label} must be a number, zero or more.`);
  return number;
}

/** One Add dialog: starter tags first, then property fields when #Property is chosen. */
export function HoldingAddForm({
  prefill,
  suggestions = [],
  onSavedProperty,
  onSavedAsset,
  onPrefill,
  onCancel,
}: {
  prefill: ParcelCandidate | null;
  suggestions?: string[];
  onSavedProperty: (row: SavedParcelProperty) => void;
  onSavedAsset: (row: LiveAsset) => void;
  onPrefill?: (candidate: ParcelCandidate) => void;
  onCancel?: () => void;
}) {
  const { scope, offices } = useOffice();
  const officeId = scope === "all" ? (offices[0]?.id ?? "") : scope;
  const [tags, setTags] = useState<string[]>(() => (prefill ? ["Property"] : []));
  const [draft, setDraft] = useState<PropertyDraft>(() => (prefill ? draftFromCandidate(prefill) : EMPTY));
  const [imageRef, setImageRef] = useState("");
  const [value, setValue] = useState("");
  const [source, setSource] = useState<ParcelCandidate | null>(prefill);
  const [seenPrefill, setSeenPrefill] = useState<ParcelCandidate | null>(prefill);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(prefill ? "Filled from the public record. Change anything, then save." : "");
  const [problem, setProblem] = useState("");
  const property = isPropertyTag(tags);

  if (prefill !== seenPrefill) {
    setSeenPrefill(prefill);
    if (prefill) {
      setDraft(draftFromCandidate(prefill));
      setSource(prefill);
      setTags((current) => (isPropertyTag(current) ? current : [...current, "Property"]));
      setNote("Filled from the public record. Change anything, then save.");
      setProblem("");
    }
  }

  const set = (key: keyof PropertyDraft, next: string) => setDraft((current) => ({ ...current, [key]: next }));

  async function save() {
    setProblem("");
    setNote("");
    const name = draft.name.trim();
    if (!name) {
      setProblem(property ? "Give the property a name." : "Give the asset a name.");
      return;
    }
    if (!officeId) {
      setProblem(property ? "Create a family office before adding a property." : "Create a family office before adding an asset.");
      return;
    }
    if (property) {
      const numbers: Partial<Record<NumberKey, number>> = {};
      try {
        for (const { key, label } of NUMBER_FIELDS) {
          const parsed = parseNumber(draft[key], label);
          if (parsed !== undefined) numbers[key] = parsed;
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
        for (const { key } of TEXT_FIELDS) {
          const field = draft[key].trim();
          if (field) args[key] = field;
        }
        const answer = await saveProperty(args);
        const saved = savedPropertyFromLive(answer.property);
        onSavedProperty(fromRecord ? { ...fromRecord, ...saved, geometry: fromRecord.geometry } : saved);
        setNote([`Saved ${saved.name}.`, locateNote(answer.locate)].filter(Boolean).join(" "));
      } catch (err) {
        setProblem(err instanceof Error ? err.message : "The property could not be saved.");
      } finally {
        setBusy(false);
      }
      return;
    }
    let estimated: number | undefined;
    if (value.trim()) {
      estimated = Number(value.replace(/,/g, ""));
      if (!Number.isFinite(estimated) || estimated < 0) {
        setProblem("Value must be a number, zero or more.");
        return;
      }
    }
    setBusy(true);
    try {
      const saved = await saveAsset({
        office_id: officeId,
        tags: serializeTags(tags),
        category: categoryFromTags(tags, ""),
        name,
        image_ref: imageRef.trim(),
        asset_id: "",
        estimated_value_usd: estimated,
      });
      onSavedAsset(saved.asset);
      setNote(`Saved ${saved.asset.name}.`);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "The asset could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form-card" aria-label="Add holding">
      <div className="form-grid">
        <label className="form-span">
          Name
          <input className="field" value={draft.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <TagInput value={tags} onChange={setTags} suggestions={suggestions} />
        {property ? (
          <>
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
          </>
        ) : (
          <>
            <label>
              Photo
              <input className="field" value={imageRef} onChange={(e) => setImageRef(e.target.value)} placeholder="/images/houses.jpg" />
            </label>
            <label>
              Value
              <input className="field num" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
            </label>
          </>
        )}
      </div>
      <CardActions>
        {onCancel ? (
          <ActionButton action="close" onClick={onCancel} disabled={busy}>
            Cancel
          </ActionButton>
        ) : null}
        {source ? (
          <button type="button" className="chip" onClick={() => { setDraft(EMPTY); setSource(null); setNote(""); }} disabled={busy}>
            Clear
          </button>
        ) : null}
        <ActionButton action="save" accent onClick={() => void save()} disabled={busy}>
          {busy ? "Saving…" : property ? "Save property" : "Save asset"}
        </ActionButton>
      </CardActions>
      {note ? <p className="muted" role="status">{note}</p> : null}
      {problem ? <p role="alert">{problem}</p> : null}
      {property ? <PublicRecordsFlow onPrefill={onPrefill} onSaved={onSavedProperty} /> : null}
    </div>
  );
}
