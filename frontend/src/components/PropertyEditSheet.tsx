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
import { serializeTags, tagsFromRecord, type TagCount } from "../lib/tags.ts";
import { imageMime, isImageFile } from "../lib/imageFile.ts";
import { usd } from "../lib/money.ts";
import { folderForRecord, uploadVaultFile } from "../lib/vault.ts";
import { forgetDisplayPhoto } from "../lib/propertyPhoto.ts";
import {
  errorsFromServerMessage,
  parseNumber,
  summaryForErrors,
  validatePropertyDraft,
  type FieldErrors,
  type PropertyDraft,
} from "../lib/propertyEditForm.ts";
import { CardActions } from "./CardActions.tsx";
import { FolioDialog } from "./FolioDialog.tsx";
import { PeerConnect } from "./PeerConnect.tsx";
import { PropertyPhoto } from "./PropertyPhoto.tsx";
import { TagInput } from "./TagInput.tsx";
import { PlotPicker } from "./PlotPicker.tsx";
import { ActionButton } from "./ActionButton.tsx";

type Draft = PropertyDraft;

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
    homedata_homes: (row.homedata_homes?.length
      ? row.homedata_homes
      : row.homedata_home_id
        ? [{ home_id: row.homedata_home_id, label: "" }]
        : [{ home_id: "", label: "" }]
    ).map((home) => ({ home_id: home.home_id || "", label: home.label || "" })),
    fielddata_station_id: row.fielddata_station_id || "",
    fielddata_station_name: row.fielddata_station_name || "",
  };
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
  suggestions = [],
  onClose,
  onSaved,
  onDelete,
}: {
  row: SavedParcelProperty;
  suggestions?: TagCount[];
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
  const summary = problem || summaryForErrors(errors);

  function focusFirst(next: FieldErrors) {
    const key = Object.keys(next).find((name) => next[name as keyof FieldErrors]);
    if (!key || !formRef.current) return;
    const field = formRef.current.querySelector<HTMLElement>(`[data-field="${key}"]`);
    field?.scrollIntoView?.({ block: "center" });
    field?.focus();
  }

  function showFailure(message: string) {
    const mapped = errorsFromServerMessage(message);
    setProblem(message);
    if (Object.keys(mapped).length) {
      setErrors((current) => ({ ...current, ...mapped }));
      focusFirst(mapped);
    }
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
    const { errors: nextErrors, numbers } = validatePropertyDraft(draft);
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      setProblem(summaryForErrors(nextErrors));
      focusFirst(nextErrors);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const name = draft.name.trim();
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
      const nextHomes = draft.homedata_homes
        .map((home) => ({ home_id: home.home_id.trim(), label: home.label.trim() }))
        .filter((home) => home.home_id);
      const heldHomes = (row.homedata_homes?.length
        ? row.homedata_homes
        : row.homedata_home_id
          ? [{ home_id: row.homedata_home_id, label: "" }]
          : []
      ).map((home) => ({ home_id: home.home_id || "", label: home.label || "" }));
      if (JSON.stringify(nextHomes) !== JSON.stringify(heldHomes)) {
        await linkResidenceHome({ homes: nextHomes, property_id: row.id });
        next = { ...next, homedata_home_id: nextHomes[0]?.home_id || "", homedata_homes: nextHomes };
      }
      if (
        draft.fielddata_station_id !== (row.fielddata_station_id || "") ||
        draft.fielddata_station_name !== (row.fielddata_station_name || "")
      ) {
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
      showFailure(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <FolioDialog
      title="Edit property"
      onClose={onClose}
      wide
      storageKey="foliosteward:dialog-rect:property-edit"
      footer={
        <div className="folio-dialog-save">
          {summary ? (
            <p className="field-error save-error-summary" data-save-error role="alert">
              {summary}
            </p>
          ) : null}
          {savedNote ? <p className="muted" role="status">{savedNote}</p> : null}
          <div className="folio-dialog-actions">
            <div>
              {onDelete ? (
                <ActionButton action="delete" onClick={onDelete} disabled={busy}>
                  Delete
                </ActionButton>
              ) : null}
            </div>
            <CardActions>
              <ActionButton action="close" onClick={onClose} disabled={busy}>
                Cancel
              </ActionButton>
              <ActionButton action="save" accent type="submit" form="property-edit-form" disabled={busy}>
                {busy ? "Saving…" : "Save property"}
              </ActionButton>
            </CardActions>
          </div>
        </div>
      }
    >
      <form
        id="property-edit-form"
        ref={formRef}
        className="property-edit"
        noValidate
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
            <TagInput value={tags} onChange={setTags} suggestions={suggestions} />
            <Field label="Land use" error={errors.land_use}>
              <input className="field" data-field="land_use" value={draft.land_use} onChange={(e) => set("land_use", e.target.value)} />
            </Field>
            <Field label="Owner" error={errors.owner_name}>
              <input className="field" data-field="owner_name" value={draft.owner_name} onChange={(e) => set("owner_name", e.target.value)} />
            </Field>
          </div>
        </section>
        <section>
          <h3 className="kicker">Parcel and location</h3>
          <div className="form-grid">
            <Field label="Address" error={errors.address} span>
              <input className="field" data-field="address" value={draft.address} onChange={(e) => set("address", e.target.value)} />
            </Field>
            <Field label="Town" error={errors.town}><input className="field" data-field="town" value={draft.town} onChange={(e) => set("town", e.target.value)} /></Field>
            <Field label="County" error={errors.county}><input className="field" data-field="county" value={draft.county} onChange={(e) => set("county", e.target.value)} /></Field>
            <Field label="State" error={errors.state}><input className="field" data-field="state" value={draft.state} onChange={(e) => set("state", e.target.value)} /></Field>
            <Field label="Parcel" error={errors.parcel_id}><input className="field" data-field="parcel_id" value={draft.parcel_id} onChange={(e) => set("parcel_id", e.target.value)} /></Field>
            <Field label="Acres" error={errors.acreage}>
              <input className="field num" data-field="acreage" inputMode="decimal" value={draft.acreage} onChange={(e) => set("acreage", e.target.value)} />
            </Field>
            <Field label="Deed book" error={errors.deed_book}><input className="field" data-field="deed_book" value={draft.deed_book} onChange={(e) => set("deed_book", e.target.value)} /></Field>
            <Field label="Deed page" error={errors.deed_page}><input className="field" data-field="deed_page" value={draft.deed_page} onChange={(e) => set("deed_page", e.target.value)} /></Field>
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
            <Field label="Source" error={errors.valuation_source}><input className="field" data-field="valuation_source" value={draft.valuation_source} onChange={(e) => set("valuation_source", e.target.value)} /></Field>
            <Field label="As of" error={errors.valuation_as_of}>
              <input className="field" data-field="valuation_as_of" type="date" value={draft.valuation_as_of} onChange={(e) => set("valuation_as_of", e.target.value)} />
            </Field>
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
            <Field label="Boundary" error={errors.boundary_description} span>
              <textarea className="field" data-field="boundary_description" rows={5} value={draft.boundary_description} onChange={(e) => set("boundary_description", e.target.value)} />
            </Field>
            <Field label="Notes" error={errors.notes} span>
              <textarea className="field" data-field="notes" rows={3} value={draft.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
          </div>
        </section>
        <section>
          <h3 className="kicker">Links</h3>
          <div className="form-grid">
            <Field label="GoodEarth plot" error={errors.goodearth_plot_id}>
              <PlotPicker officeId={row.officeId} value={draft.goodearth_plot_id} onChange={(plotId) => set("goodearth_plot_id", plotId)} />
            </Field>
            {draft.homedata_homes.map((home, index) => (
              <Field key={`home-${index}`} label={index === 0 ? "HomeData home" : `HomeData home ${index + 1}`} error={index === 0 ? errors.homedata_home_id : undefined}>
                <input
                  className="field"
                  data-field="homedata_home_id"
                  value={home.home_id}
                  onChange={(e) =>
                    setDraft((current) => ({
                      ...current,
                      homedata_home_id: index === 0 ? e.target.value : current.homedata_home_id,
                      homedata_homes: current.homedata_homes.map((item, at) => (at === index ? { ...item, home_id: e.target.value } : item)),
                    }))
                  }
                />
              </Field>
            ))}
            {draft.homedata_homes.map((home, index) => (
              <Field key={`label-${index}`} label={index === 0 ? "Home label" : `Home label ${index + 1}`}>
                <input
                  className="field"
                  placeholder="Main house or Barn"
                  value={home.label}
                  onChange={(e) =>
                    setDraft((current) => ({
                      ...current,
                      homedata_homes: current.homedata_homes.map((item, at) => (at === index ? { ...item, label: e.target.value } : item)),
                    }))
                  }
                />
              </Field>
            ))}
            <div className="card-actions">
              <ActionButton action="add"
                onClick={() => setDraft((current) => ({ ...current, homedata_homes: [...current.homedata_homes, { home_id: "", label: "" }] }))}
              >
                Add home
              </ActionButton>
            </div>
            <Field label="FieldData station" error={errors.fielddata_station_id}>
              <input className="field" data-field="fielddata_station_id" value={draft.fielddata_station_id} onChange={(e) => set("fielddata_station_id", e.target.value)} />
            </Field>
            <Field label="Station name" error={errors.fielddata_station_name}>
              <input className="field" data-field="fielddata_station_name" value={draft.fielddata_station_name} onChange={(e) => set("fielddata_station_name", e.target.value)} />
            </Field>
            <PeerConnect peer="goodearth" officeId={row.officeId} />
            <PeerConnect peer="homedata" />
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
              <ActionButton action="delete"
                onClick={() => {
                  setPendingPhoto(null);
                  setPreview("");
                  setRemovePhoto(true);
                }}
              >
                Remove photo
              </ActionButton>
            </CardActions>
          </div>
        </section>
      </form>
    </FolioDialog>
  );
}
