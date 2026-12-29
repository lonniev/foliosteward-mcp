import { useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { FolioNotice, FolioSource } from "./FolioNotice.tsx";
import { ParcelOutline } from "./ParcelOutline.tsx";
import { SAMPLE_ADDISON, sampleLookup, type ParcelCandidate, type SavedParcelProperty } from "../data/parcels.ts";
import {
  classifyFolioFault,
  createGoodEarthPlot,
  humanError,
  lookupParcel,
  savePropertyFromParcel,
  type FolioFault,
} from "../lib/mcp.ts";
import { useOffice } from "../office.tsx";

type Step = "describe" | "pick" | "review" | "saved";

function money(value: number | null | undefined): string {
  if (value == null) return "—";
  return value.toLocaleString("en-US");
}

export function PublicRecordsFlow({
  onSaved,
}: {
  onSaved: (row: SavedParcelProperty) => void;
}) {
  const { session } = useAppShell();
  const { scope, offices } = useOffice();
  const [step, setStep] = useState<Step>("describe");
  const [description, setDescription] = useState("4029 Case Street, Middlebury, VT");
  const [estate, setEstate] = useState("VanZandt Family Estate");
  const [name, setName] = useState("");
  const [rows, setRows] = useState<ParcelCandidate[]>([]);
  const [picked, setPicked] = useState<ParcelCandidate | null>(null);
  const [saved, setSaved] = useState<SavedParcelProperty | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fault, setFault] = useState<FolioFault | null>(null);
  const [sampleRows, setSampleRows] = useState(false);
  const [retryAction, setRetryAction] = useState<"lookup" | "save" | "plot" | null>(null);

  async function lookup() {
    setBusy(true);
    setMessage(null);
    setFailed(false);
    setFault(null);
    try {
      if (!session.signedIn) {
        const sample = sampleLookup(description);
        setRows(sample.rows);
        setSampleRows(true);
        setMessage(sample.message);
        setStep(sample.rows.length ? "pick" : "describe");
        return;
      }
      const answer = await lookupParcel(description);
      setRows(
        (answer.rows ?? []).map((row) => ({
          ...row,
          geometry: row.geometry?.type === "Polygon" ? { type: "Polygon", coordinates: row.geometry.coordinates } : null,
        })),
      );
      setSampleRows(false);
      setMessage(answer.message ?? null);
      setStep((answer.rows ?? []).length ? "pick" : "describe");
    } catch (err: unknown) {
      const sample = sampleLookup(description);
      setRows(sample.rows);
      setSampleRows(true);
      setFailed(true);
      setFault(classifyFolioFault(err));
      setRetryAction("lookup");
      setStep(sample.rows.length ? "pick" : "describe");
    } finally {
      setBusy(false);
    }
  }

  function saveSample(officeId: string) {
    if (!picked) return;
    const row: SavedParcelProperty = {
      id: "sample-addison",
      officeId,
      estate,
      name: name.trim() || picked.address || picked.parcel_id,
      address: picked.address,
      town: picked.town,
      county: picked.county,
      state: picked.state,
      parcel_id: picked.parcel_id,
      acreage: picked.acreage,
      land_use: picked.land_use,
      assessed_total: picked.assessed_total,
      assessed_year: picked.assessed_year,
      deed_book: picked.deed_book,
      deed_page: picked.deed_page,
      owner_name: picked.owner,
      geometry: picked.geometry,
      provenance: picked.provenance,
      field_sources: {
        parcel_id: { source_name: picked.source_name, retrieved_at: picked.retrieved_at },
        assessed_total: { source_name: picked.source_name, retrieved_at: picked.retrieved_at },
      },
      goodearth_plot_id: "",
    };
    setSaved(row);
    onSaved(row);
    setStep("saved");
  }

  async function save() {
    if (!picked) return;
    setBusy(true);
    setMessage(null);
    setFailed(false);
    setFault(null);
    try {
      const officeId = scope === "all" ? (offices[0]?.id ?? "") : scope;
      if (!session.signedIn) {
        saveSample(officeId);
        return;
      }
      const answer = await savePropertyFromParcel({
        office_id: officeId === "all" ? "" : officeId,
        source_id: picked.source_id,
        record_id: picked.record_id,
        name: name.trim() || picked.address || picked.parcel_id,
      });
      const prop = answer.property;
      const row: SavedParcelProperty = {
        id: prop.id,
        officeId: prop.office_id,
        estate,
        name: prop.name,
        address: prop.address || "",
        town: prop.town || "",
        county: prop.county || "",
        state: prop.state || "",
        parcel_id: prop.parcel_id || "",
        acreage: prop.acreage ?? null,
        land_use: prop.land_use || "",
        assessed_total: prop.assessed_total ?? null,
        assessed_year: prop.assessed_year ?? null,
        deed_book: prop.deed_book || "",
        deed_page: prop.deed_page || "",
        owner_name: prop.owner_name || "",
        geometry: (prop.geometry as SavedParcelProperty["geometry"]) ?? null,
        provenance: prop.provenance ?? [],
        field_sources: prop.field_sources ?? {},
        goodearth_plot_id: prop.goodearth_plot_id || "",
      };
      setSaved(row);
      onSaved(row);
      setStep("saved");
    } catch (err: unknown) {
      const officeId = scope === "all" ? (offices[0]?.id ?? "") : scope;
      setFailed(true);
      setFault(classifyFolioFault(err));
      setRetryAction("save");
      saveSample(officeId);
    } finally {
      setBusy(false);
    }
  }

  async function makePlot() {
    if (!saved) return;
    setBusy(true);
    setMessage(null);
    setFailed(false);
    setFault(null);
    try {
      if (!session.signedIn) {
        const next = { ...saved, goodearth_plot_id: "sample-plot" };
        setSaved(next);
        onSaved(next);
        return;
      }
      const answer = await createGoodEarthPlot(saved.id);
      const next = { ...saved, goodearth_plot_id: answer.plot_id };
      setSaved(next);
      onSaved(next);
    } catch (err: unknown) {
      setFailed(true);
      setFault(classifyFolioFault(err));
      setRetryAction("plot");
      const next = { ...saved, goodearth_plot_id: "sample-plot" };
      setSaved(next);
      onSaved(next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="public-records-heading">
      <div className="kicker">Public records</div>
      <h2 id="public-records-heading" className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0 0.55rem" }}>
        Add from public records
      </h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Describe a property. Pick a parcel. Review values and sources, then save.
      </p>
      {message ? (
        <p className="muted" role="status">
          {humanError(message)}
        </p>
      ) : null}
      {failed ? (
        <FolioNotice
          fault={fault}
          onRetry={() => {
            if (retryAction === "save") void save();
            else if (retryAction === "plot") void makePlot();
            else void lookup();
          }}
        />
      ) : null}
      {rows.length || failed ? (
        sampleRows || !session.signedIn ? (
          <FolioSource kind="sample" noun="parcel record" />
        ) : (
          <FolioSource kind="live" noun="parcel record" />
        )
      ) : null}

      {step === "describe" || step === "pick" ? (
        <div className="form-grid">
          <label className="form-span">
            Description
            <input
              className="field"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Address, SPAN, or owner and town"
            />
          </label>
          <div className="nav-row form-span">
            <button type="button" className="chip chip-accent" onClick={() => void lookup()} disabled={busy}>
              Look up
            </button>
          </div>
        </div>
      ) : null}

      {step === "pick" ? (
        <div className="table-wrap" style={{ marginTop: "0.7rem" }}>
          <table className="data data-compact">
            <thead>
              <tr>
                <th>Parcel</th>
                <th>Address</th>
                <th>Town</th>
                <th className="num">Acres</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.candidate_id}>
                  <td className="mono">{row.parcel_id}</td>
                  <td>{row.address || "—"}</td>
                  <td>{row.town}</td>
                  <td className="num">{row.acreage ?? "—"}</td>
                  <td>
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        setPicked(row);
                        setName(row.address || row.parcel_id);
                        setStep("review");
                      }}
                    >
                      Pick
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {step === "review" && picked ? (
        <div className="review-grid" style={{ marginTop: "0.7rem" }}>
          <div>
            <div className="form-grid">
              <label>
                Name
                <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label>
                Estate
                <input className="field" value={estate} onChange={(e) => setEstate(e.target.value)} />
              </label>
            </div>
            <dl className="record-dl">
              <div><dt>SPAN</dt><dd className="mono">{picked.parcel_id}</dd></div>
              <div><dt>Owner</dt><dd>{picked.owner || "—"}</dd></div>
              <div><dt>Town</dt><dd>{picked.town}</dd></div>
              <div><dt>County</dt><dd>{picked.county}</dd></div>
              <div><dt>Acres</dt><dd className="num">{picked.acreage ?? "—"}</dd></div>
              <div><dt>Land use</dt><dd>{picked.land_use || "—"}</dd></div>
              <div><dt>Listed value</dt><dd className="num">{money(picked.assessed_total)}</dd></div>
              <div><dt>Grand List</dt><dd className="num">{picked.assessed_year ?? "—"}</dd></div>
              <div><dt>Deed</dt><dd className="mono">{picked.deed_book && picked.deed_page ? `${picked.deed_book}/${picked.deed_page}` : "—"}</dd></div>
              <div><dt>Source</dt><dd>{picked.source_name}</dd></div>
            </dl>
            <div className="nav-row" style={{ marginTop: "0.7rem" }}>
              <button type="button" className="chip chip-accent" onClick={() => void save()} disabled={busy}>
                Save
              </button>
              <button type="button" className="chip" onClick={() => setStep("pick")}>
                Back
              </button>
            </div>
          </div>
          <ParcelOutline geometry={picked.geometry} label="Candidate parcel outline" />
        </div>
      ) : null}

      {step === "saved" && saved ? (
        <div className="review-grid" style={{ marginTop: "0.7rem" }}>
          <div>
            <p style={{ marginTop: 0 }}>
              Saved <strong>{saved.name}</strong>
              {saved.estate ? ` under ${saved.estate}` : ""}.
            </p>
            {saved.goodearth_plot_id ? (
              <p className="muted">GoodEarth plot {saved.goodearth_plot_id}</p>
            ) : (
              <div className="nav-row">
                <button type="button" className="chip chip-accent" onClick={() => void makePlot()} disabled={busy}>
                  Create GoodEarth plot
                </button>
                <button type="button" className="chip" onClick={() => { setStep("describe"); setPicked(null); setSaved(null); }}>
                  Add another
                </button>
              </div>
            )}
          </div>
          <ParcelOutline geometry={saved.geometry ?? SAMPLE_ADDISON.geometry} label="Saved parcel outline" />
        </div>
      ) : null}
    </section>
  );
}
