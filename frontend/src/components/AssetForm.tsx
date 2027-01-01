import { useState } from "react";
import { saveAsset, type AssetIdentifier, type LiveAsset } from "../lib/mcp.ts";
import { categoryFromTags, serializeTags, tagsFromRecord } from "../lib/tags.ts";
import { CardActions } from "./CardActions.tsx";
import { IdentifierInput } from "./IdentifierInput.tsx";
import { TagInput } from "./TagInput.tsx";
import { useOffice } from "../office.tsx";
import { ActionButton } from "./ActionButton.tsx";

export function AssetForm({
  initial,
  suggestions = [],
  onSaved,
  onCancel,
}: {
  initial?: LiveAsset | null;
  suggestions?: string[];
  onSaved: (row: LiveAsset) => void;
  onCancel?: () => void;
}) {
  const { scope, offices } = useOffice();
  const officeId = initial?.office_id || (scope === "all" ? (offices[0]?.id ?? "") : scope);
  const [name, setName] = useState(initial?.name ?? "");
  const [tags, setTags] = useState(() => (initial ? tagsFromRecord(initial, "asset") : []));
  const [imageRef, setImageRef] = useState(initial?.image_ref ?? "");
  // Unset until edited. A light row carries no identifiers, so it offers no editor that could overwrite them.
  const knowsIdentifiers = !initial || initial.identifiers !== undefined;
  const [identifiers, setIdentifiers] = useState<AssetIdentifier[] | null>(null);
  const [value, setValue] = useState(initial?.estimated_value_usd == null ? "" : String(initial.estimated_value_usd));
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem("Give the asset a name.");
      return;
    }
    if (!officeId) {
      setProblem("Create a family office before adding an asset.");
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
    setProblem("");
    setNote("");
    try {
      const saved = await saveAsset({
        office_id: officeId,
        tags: serializeTags(tags),
        category: categoryFromTags(tags, initial?.category || ""),
        name: trimmed,
        image_ref: imageRef.trim(),
        asset_id: initial?.id ?? "",
        estimated_value_usd: estimated,
        ...(identifiers ? { identifiers: identifiers.filter((row) => row.value.trim()) } : {}),
      });
      setIdentifiers(null);
      setNote(`Saved ${saved.asset.name}.`);
      onSaved(saved.asset);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "The asset could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form-card" aria-label={initial ? "Edit asset" : "Add asset"}>
      <div className="form-grid">
        <label className="form-span">
          Name
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <TagInput value={tags} onChange={setTags} suggestions={suggestions} />
        <label>
          Photo
          <input className="field" value={imageRef} onChange={(e) => setImageRef(e.target.value)} placeholder="/images/houses.jpg" />
        </label>
        <label>
          Value
          <input className="field num" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        {knowsIdentifiers ? <IdentifierInput value={identifiers ?? initial?.identifiers ?? []} onChange={setIdentifiers} /> : null}
      </div>
      <CardActions>
        {onCancel ? (
          <ActionButton action="close" onClick={onCancel} disabled={busy}>
            Cancel
          </ActionButton>
        ) : null}
        <ActionButton action="save" accent onClick={() => void save()} disabled={busy}>
          {busy ? "Saving…" : "Save asset"}
        </ActionButton>
      </CardActions>
      {note ? <p className="muted" role="status">{note}</p> : null}
      {problem ? <p role="alert">{problem}</p> : null}
    </div>
  );
}
