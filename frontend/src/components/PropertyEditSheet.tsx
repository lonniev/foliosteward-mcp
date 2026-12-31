import { useMemo, useRef, useState, type ReactNode } from "react";
import type { SavedParcelProperty } from "../data/parcels.ts";
import {
  FolioError,
  folioFailureMessage,
  linkGoodEarthPlot,
  linkPropertyStation,
  linkResidenceHome,
  saveDocument,
  saveProperty,
  savedPropertyFromLive,
} from "../lib/mcp.ts";
import { folioRecordRef } from "../lib/mcp.ts";
import { serializeTags, tagsFromRecord } from "../lib/tags.ts";
import { imageMime, isImageFile } from "../lib/imageFile.ts";
import { usd } from "../lib/money.ts";
import { folderForRecord, uploadVaultFile } from "../lib/vault.ts";
import { forgetDisplayPhoto } from "../lib/propertyPhoto.ts";
import { CardActions } from "./CardActions.tsx";
import { FolioDrawer } from "./FolioDrawer.tsx";
import { PropertyPhoto } from "./PropertyPhoto.tsx";
import { TagInput } from "./TagInput.tsx";

type Draft = {
  name: string;
  land_use: string;
  owner_name: string;
  address: string;
  town: string;
  county: string;
  state: string;
  parcel_id: string;
  acreage: string;
  deed_book: string;
  deed_page: string;
  assessed_land: string;
  assessed_improvements: string;
  assessed_total: string;
  assessed_year: string;
  estimated_value_usd: string;
  valuation_source: string;
  valuation_as_of: string;
  monthly_income_usd: string;
  monthly_carrying_cost_usd: string;
  boundary_description: string;
  notes: string;
  goodearth_plot_id: string;
  homedata_home_id: string;
  fielddata_station_id: string;
  fielddata_station_name: string;
};

type FieldErrors = Partial<Record<keyof Draft | "photo", string>>;

function fromRow(row: SavedParcelProperty): Draft {
  const num = (value: number | null | undefined) => (value == null ? "" : String(value));
  return {
    name: row.name,
    land_use: row.land_use || "",
    owner_name: row.owner_name || "",
    address: row.address || "",
    town: row.town || "",
    county: row.county || "",
    state: row.state || "",
    parcel_id: row.parcel_id || "",
    acreage: num(row.acreage),
    deed_book: row.deed_book || "",
    deed_page: row.deed_page || "",
    assessed_land: num(row.assessed_land),
    assessed_improvements: num(row.assessed_improvements),
    assessed_total: num(row.assessed_total),
    assessed_year: num(row.assessed_year),
    estimated_value_usd: num(row.estimated_value_usd),
    valuation_source: row.valuation_source || "",
    valuation_as_of: row.valuation_as_of || "",
    monthly_income_usd: num(row.monthly_income_usd),
    monthly_carrying_cost_usd: num(row.monthly_carrying_cost_usd),
    boundary_description: row.boundary_description || "",
    notes: row.notes || "",
    goodearth_plot_id: row.goodearth_plot_id || "",
    homedata_home_id: row.homedata_home_id || "",
    fielddata_station_id: row.fielddata_station_id || "",
    fielddata_station_name: row.fielddata_station_name || "",
  };
}

function parseNumber(value: string, label: string, whole = false): number | undefined {
  const text = value.replace(/[$,\s]/g, "").trim();
  if (!text) return undefined;
  const number = Number(text);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${label} must be a number, zero or more.`);
  if (whole && !Number.isInteger(number)) throw new Error(`${label} must be a whole year.`);
  return number;
}

async function cropToJpeg(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - size) / 2;
    const sy = (bitmap.height - size) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 900;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, sx, sy, size, size, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

function Field({
  label,
  error,
  span,
  children,
}: {
  label: string;
  error?: string;
  span?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={span ? "form-span" : undefined}>
      {label}
      {children}
      {error ? <span className="field-error" role="alert">{error}</span> : null}
    </label>
  );
}

export function PropertyEditSheet({
  row,
  onClose,
  onSaved,
  onDelete,
}: {
  row: SavedParcelProperty;
  onClose: () => void;
  onSaved: (row: SavedParcelProperty) => void;
  onDelete?: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => fromRow(row));
  const [tags, setTags] = useState(() => tagsFromRecord(row, "property"));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [preview, setPreview] = useState("");
  const [pendingPhoto, setPendingPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const set = (key: keyof Draft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };
  const coords = row.location ? `${row.location.lat.toFixed(5)}, ${row.location.lon.toFixed(5)}` : "";
  const listedPreview = useMemo(() => {
    try {
      const value = parseNumber(draft.assessed_total, "Listed value");
      return value == null ? "" : usd(value);
    } catch {
      return "";
    }
  }, [draft.assessed_total]);

  function focusFirst(next: FieldErrors) {
    const key = Object.keys(next).find((name) => next[name as keyof FieldErrors]);
    if (!key || !formRef.current) return;
    const field = formRef.current.querySelector<HTMLElement>(`[data-field="${key}"]`);
    field?.scrollIntoView?.({ block: "center" });
    field?.focus();
  }

  async function onPick(file: File | undefined) {
    if (!file) return;
    if (!isImageFile(file)) {
      setErrors((current) => ({ ...current, photo: "Choose an image." }));
      return;
    }
    const cropped = await cropToJpeg(file);
    setPendingPhoto(cropped);
    setRemovePhoto(false);
    setPreview(URL.createObjectURL(cropped));
    setErrors((current) => ({ ...current, photo: undefined }));
    setProblem("");
  }

  async function save() {
    setProblem("");
    setSavedNote("");
    const nextErrors: FieldErrors = {};
    const name = draft.name.trim();
    if (!name) nextErrors.name = "Give the property a name.";
    const numbers: Record<string, number | undefined> = {};
    const checks: [keyof Draft, string, boolean?][] = [
      ["acreage", "Acres"],
      ["assessed_land", "Land value"],
      ["assessed_improvements", "Improvements"],
      ["assessed_total", "Listed value"],
      ["assessed_year", "Grand List year", true],
      ["estimated_value_usd", "Estimate"],
      ["monthly_income_usd", "Income"],
      ["monthly_carrying_cost_usd", "Carrying cost"],
    ];
    for (const [key, label, whole] of checks) {
      try {
        const value = parseNumber(draft[key], label, whole);
        if (value !== undefined) numbers[key] = value;
      } catch (err) {
        nextErrors[key] = err instanceof Error ? err.message : `Check ${label}.`;
      }
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      focusFirst(nextErrors);
      return;
    }
    setBusy(true);
    try {
      let photoId = removePhoto ? "" : row.display_photo_document_id || "";
      if (pendingPhoto) {
        const savedDoc = await saveDocument({
          office_id: row.officeId,
          subject_ref: folioRecordRef(row.officeId, "property", row.id),
          title: `${name} photo`,
          filename: pendingPhoto.name || "property-photo.jpg",
          category: "photo",
          folder_path: folderForRecord("property", name),
          mime_type: imageMime(pendingPhoto),
        });
        const uploaded = await uploadVaultFile(savedDoc.document, pendingPhoto);
        photoId = uploaded.id;
        if (row.display_photo_document_id) forgetDisplayPhoto(row.display_photo_document_id);
      }
      const answer = await saveProperty({
        office_id: row.officeId,
        property_id: row.id,
        name,
        land_use: draft.land_use.trim() || undefined,
        owner_name: draft.owner_name.trim() || undefined,
        address: draft.address.trim() || undefined,
        town: draft.town.trim() || undefined,
        county: draft.county.trim() || undefined,
        state: draft.state.trim() || undefined,
        parcel_id: draft.parcel_id.trim() || undefined,
        deed_book: draft.deed_book.trim() || undefined,
        deed_page: draft.deed_page.trim() || undefined,
        valuation_source: draft.valuation_source.trim() || undefined,
        valuation_as_of: draft.valuation_as_of.trim() || undefined,
        boundary_description: draft.boundary_description.trim() || undefined,
        notes: draft.notes.trim() || undefined,
        image_ref: row.image_ref || undefined,
        display_photo_document_id: photoId,
        tags: serializeTags(tags),
        ...Object.fromEntries(Object.entries(numbers).filter(([, value]) => value !== undefined)),
      });
      let next = savedPropertyFromLive(answer.property);
      if (draft.goodearth_plot_id !== (row.goodearth_plot_id || "")) {
        const linked = await linkGoodEarthPlot(row.officeId, row.id, draft.goodearth_plot_id.trim());
        if (linked.property) next = savedPropertyFromLive(linked.property);
      }
      if (draft.homedata_home_id !== (row.homedata_home_id || "")) {
        await linkResidenceHome({ home_id: draft.homedata_home_id.trim(), property_id: row.id });
        next = { ...next, homedata_home_id: draft.homedata_home_id.trim() };
      }
      if (draft.fielddata_station_id !== (row.fielddata_station_id || "")) {
        const linked = await linkPropertyStation(row.id, draft.fielddata_station_id.trim(), draft.fielddata_station_name.trim());
        if (linked.property) next = savedPropertyFromLive(linked.property);
      }
      setSavedNote(`Saved ${next.name}.`);
      onSaved({ ...row, ...next, display_photo_document_id: photoId, image_ref: row.image_ref });
    } catch (err) {
      const message =
        err instanceof FolioError
          ? folioFailureMessage(err, "Could not save this property.")
          : folioFailureMessage(err, "Could not save this property.");
      setProblem(message);
      queueMicrotask(() => {
        formRef.current?.querySelector<HTMLElement>("[data-save-error]")?.scrollIntoView?.({ block: "center" });
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FolioDrawer
      title="Edit property"
      onClose={onClose}
      wide
      footer={
        <CardActions>
          {onDelete ? (
            <button type="button" className="chip" onClick={onDelete} disabled={busy}>
              Delete
            </button>
          ) : null}
          <button type="button" className="chip" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="chip chip-accent" onClick={() => void save()} disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
        </CardActions>
      }
    >
      <form
        ref={formRef}
        className="property-edit"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <section>
          <h3 className="kicker">Basics</h3>
          <div className="form-grid">
            <Field label="Name" error={errors.name} span>
              <input className="field" data-field="name" value={draft.name} onChange={(e) => set("name", e.target.value)} />
            </Field>
            <TagInput value={tags} onChange={setTags} />
            <Field label="Land use">
              <input className="field" value={draft.land_use} onChange={(e) => set("land_use", e.target.value)} />
            </Field>
            <Field label="Owner">
              <input className="field" value={draft.owner_name} onChange={(e) => set("owner_name", e.target.value)} />
            </Field>
          </div>
        </section>
        <section>
          <h3 className="kicker">Parcel and location</h3>
          <div className="form-grid">
            <Field label="Address" span>
              <input className="field" value={draft.address} onChange={(e) => set("address", e.target.value)} />
            </Field>
            <Field label="Town"><input className="field" value={draft.town} onChange={(e) => set("town", e.target.value)} /></Field>
            <Field label="County"><input className="field" value={draft.county} onChange={(e) => set("county", e.target.value)} /></Field>
            <Field label="State"><input className="field" value={draft.state} onChange={(e) => set("state", e.target.value)} /></Field>
            <Field label="Parcel"><input className="field" value={draft.parcel_id} onChange={(e) => set("parcel_id", e.target.value)} /></Field>
            <Field label="Acres" error={errors.acreage}>
              <input className="field num" data-field="acreage" inputMode="decimal" value={draft.acreage} onChange={(e) => set("acreage", e.target.value)} />
            </Field>
            <Field label="Deed book"><input className="field" value={draft.deed_book} onChange={(e) => set("deed_book", e.target.value)} /></Field>
            <Field label="Deed page"><input className="field" value={draft.deed_page} onChange={(e) => set("deed_page", e.target.value)} /></Field>
            <Field label="Coordinates" span>
              <input className="field mono property-coords" readOnly value={coords || "Not on the map yet"} />
            </Field>
          </div>
        </section>
        <section>
          <h3 className="kicker">Valuation</h3>
          <div className="form-grid">
            <Field label="Listed value" error={errors.assessed_total}>
              <input className="field num" data-field="assessed_total" inputMode="decimal" value={draft.assessed_total} onChange={(e) => set("assessed_total", e.target.value)} />
              {listedPreview ? <span className="muted num">{listedPreview}</span> : null}
            </Field>
            <Field label="Grand List year" error={errors.assessed_year}>
              <input className="field num" data-field="assessed_year" inputMode="numeric" value={draft.assessed_year} onChange={(e) => set("assessed_year", e.target.value)} />
            </Field>
            <Field label="Land" error={errors.assessed_land}>
              <input className="field num" data-field="assessed_land" inputMode="decimal" value={draft.assessed_land} onChange={(e) => set("assessed_land", e.target.value)} />
            </Field>
            <Field label="Improvements" error={errors.assessed_improvements}>
              <input className="field num" data-field="assessed_improvements" inputMode="decimal" value={draft.assessed_improvements} onChange={(e) => set("assessed_improvements", e.target.value)} />
            </Field>
            <Field label="Estimate" error={errors.estimated_value_usd}>
              <input className="field num" data-field="estimated_value_usd" inputMode="decimal" value={draft.estimated_value_usd} onChange={(e) => set("estimated_value_usd", e.target.value)} />
            </Field>
            <Field label="Source"><input className="field" value={draft.valuation_source} onChange={(e) => set("valuation_source", e.target.value)} /></Field>
            <Field label="As of"><input className="field" type="date" value={draft.valuation_as_of} onChange={(e) => set("valuation_as_of", e.target.value)} /></Field>
            <Field label="Income / mo" error={errors.monthly_income_usd}>
              <input className="field num" data-field="monthly_income_usd" inputMode="decimal" value={draft.monthly_income_usd} onChange={(e) => set("monthly_income_usd", e.target.value)} />
            </Field>
            <Field label="Carrying cost / mo" error={errors.monthly_carrying_cost_usd}>
              <input className="field num" data-field="monthly_carrying_cost_usd" inputMode="decimal" value={draft.monthly_carrying_cost_usd} onChange={(e) => set("monthly_carrying_cost_usd", e.target.value)} />
            </Field>
          </div>
        </section>
        <section>
          <h3 className="kicker">Boundary and notes</h3>
          <div className="form-grid">
            <Field label="Boundary" span>
              <textarea className="field" rows={5} value={draft.boundary_description} onChange={(e) => set("boundary_description", e.target.value)} />
            </Field>
            <Field label="Notes" span>
              <textarea className="field" rows={3} value={draft.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
          </div>
        </section>
        <section>
          <h3 className="kicker">Links</h3>
          <div className="form-grid">
            <Field label="GoodEarth plot"><input className="field" value={draft.goodearth_plot_id} onChange={(e) => set("goodearth_plot_id", e.target.value)} /></Field>
            <Field label="HomeData home"><input className="field" value={draft.homedata_home_id} onChange={(e) => set("homedata_home_id", e.target.value)} /></Field>
            <Field label="FieldData station"><input className="field" value={draft.fielddata_station_id} onChange={(e) => set("fielddata_station_id", e.target.value)} /></Field>
            <Field label="Station name"><input className="field" value={draft.fielddata_station_name} onChange={(e) => set("fielddata_station_name", e.target.value)} /></Field>
          </div>
        </section>
        <section>
          <h3 className="kicker">Display photo</h3>
          <div className="property-photo-edit">
            {preview ? (
              <img src={preview} alt="" className="property-photo-preview" />
            ) : (
              <PropertyPhoto row={removePhoto ? { ...row, display_photo_document_id: "" } : row} alt="" className="property-photo-preview" />
            )}
            {row.image_ref && !row.display_photo_document_id && !preview && !removePhoto ? (
              <p className="muted">Showing the saved image until you upload a display photo.</p>
            ) : null}
            <Field label="Upload" error={errors.photo}>
              <input
                className="field"
                data-field="photo"
                type="file"
                accept="image/*,.heic,.heif,.jpg,.jpeg,.png,.webp"
                onChange={(e) => void onPick(e.target.files?.[0])}
              />
            </Field>
            <CardActions>
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setPendingPhoto(null);
                  setPreview("");
                  setRemovePhoto(true);
                }}
              >
                Remove photo
              </button>
            </CardActions>
          </div>
        </section>
        {problem ? <p className="field-error" data-save-error role="alert">{problem}</p> : null}
        {savedNote ? <p className="muted" role="status">{savedNote}</p> : null}
      </form>
    </FolioDrawer>
  );
}
