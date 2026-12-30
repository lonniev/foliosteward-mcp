import { useState } from "react";
import { saveAsset, type LiveAsset } from "../lib/mcp.ts";
import { CardActions } from "./CardActions.tsx";
import { useOffice } from "../office.tsx";

const CATEGORIES = ["house", "yacht", "plane", "auto", "golf", "falconry", "fine_art", "boat", "real_estate"] as const;

export function AssetForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: LiveAsset | null;
  onSaved: (row: LiveAsset) => void;
  onCancel?: () => void;
}) {
  const { scope, offices } = useOffice();
  const officeId = initial?.office_id || (scope === "all" ? (offices[0]?.id ?? "") : scope);
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState(initial?.category ?? "house");
  const [imageRef, setImageRef] = useState(initial?.image_ref ?? "");
  const [value, setValue] = useState(initial?.estimated_value_usd == null ? "" : String(initial.estimated_value_usd));
  const [problem, setProblem] = useState("");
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
    try {
      const saved = await saveAsset({
        office_id: officeId,
        category,
        name: trimmed,
        image_ref: imageRef.trim(),
        asset_id: initial?.id ?? "",
        estimated_value_usd: estimated,
      });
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
        <label>
          Category
          <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {item.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          Photo
          <input className="field" value={imageRef} onChange={(e) => setImageRef(e.target.value)} placeholder="/images/houses.jpg" />
        </label>
        <label>
          Value
          <input className="field num" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
      </div>
      {problem ? <p role="alert">{problem}</p> : null}
      <CardActions>
        {onCancel ? (
          <button type="button" className="chip" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
        <button type="button" className="chip chip-accent" onClick={() => void save()} disabled={busy}>
          Save asset
        </button>
      </CardActions>
    </div>
  );
}
