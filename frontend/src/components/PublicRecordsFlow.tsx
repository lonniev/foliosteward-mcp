import { useState } from "react";
import { FolioSource } from "./FolioNotice.tsx";
import { ParcelOutline } from "./ParcelOutline.tsx";
import { BoundaryMap, boundaryGeometry, type BoundaryValue } from "./BoundaryMap.tsx";
import { type ParcelCandidate, type SavedParcelProperty } from "../data/parcels.ts";
import {
  createGoodEarthPlot,
  locateAddress,
  lookupParcel,
  savePropertyFromParcel,
  saveUserDrawnBoundary,
  FolioError,
} from "../lib/mcp.ts";
import { useOffice } from "../office.tsx";

type Step = "describe" | "pick" | "review" | "saved" | "map";

function money(value: number | null | undefined): string {
  if (value == null) return "—";
  return value.toLocaleString("en-US");
}

function parcelFault(err: unknown): "funding" | "connect" | "unavailable" | "other" {
  const code = err instanceof FolioError ? err.code : "";
  const message = err instanceof Error ? err.message.toLowerCase() : "";
  if (code === "insufficient_balance" || code === "payment_required" || message.includes("needs funding")) return "funding";
  if (code === "goodearth_connect" || message.includes("connect goodearth")) return "connect";
  if (code === "parcel_unavailable" || message.includes("parcel service not available")) return "unavailable";
  return "other";
}

export function PublicRecordsFlow({
  onSaved,
  onPrefill,
}: {
  onSaved: (row: SavedParcelProperty) => void;
  onPrefill?: (candidate: ParcelCandidate) => void;
}) {
  const { scope, offices } = useOffice();
  const [step, setStep] = useState<Step>("describe");
  const [description, setDescription] = useState("");
  const [name, setName] = useState("");
  const [rows, setRows] = useState<ParcelCandidate[]>([]);
  const [picked, setPicked] = useState<ParcelCandidate | null>(null);
  const [saved, setSaved] = useState<SavedParcelProperty | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState<"funding" | "connect" | "unavailable" | "other" | null>(null);
  const [located, setLocated] = useState<string | null>(null);
  const [centre, setCentre] = useState<[number, number] | null>(null);
  const [boundary, setBoundary] = useState<BoundaryValue>({ mode: "pin", pin: null, ring: [] });

  function officeId(): string {
    const id = scope === "all" ? (offices[0]?.id ?? "") : scope;
    return id === "all" ? "" : id;
  }

  async function lookup() {
    setBusy(true);
    setMessage(null);
    setFault(null);
    setRows([]);
    setLocated(null);
    try {
      const answer = await lookupParcel(description);
      setRows(
        (answer.rows ?? []).map((row) => ({
          ...row,
          geometry: row.geometry?.type === "Polygon" ? { type: "Polygon", coordinates: row.geometry.coordinates } : null,
        })),
      );
      setMessage(answer.message ?? null);
      setStep((answer.rows ?? []).length ? "pick" : "describe");
    } catch (err: unknown) {
      const kind = parcelFault(err);
      setFault(kind);
      setStep("describe");
      if (kind === "unavailable" || kind === "other") {
        try {
          const found = await locateAddress(description);
          if (found.match) {
            setLocated(found.match.matched_address);
            setCentre([found.match.lon, found.match.lat]);
          }
        } catch {
          setLocated(null);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!picked) return;
    setBusy(true);
    setMessage(null);
    setFault(null);
    try {
      const answer = await savePropertyFromParcel({
        office_id: officeId(),
        source_id: picked.source_id,
        record_id: picked.record_id,
        name: name.trim() || picked.address || picked.parcel_id,
      });
      const prop = answer.property;
      const row: SavedParcelProperty = {
        id: prop.id,
        officeId: prop.office_id,
        estate: "",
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
      setFault(parcelFault(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveDrawn() {
    const geometry = boundaryGeometry(boundary);
    if (!geometry) return;
    setBusy(true);
    setFault(null);
    try {
      const answer = await saveUserDrawnBoundary({
        office_id: officeId(),
        name: name.trim() || located || "User-drawn boundary",
        geometry,
        address: located || description,
      });
      const prop = answer.property;
      const row: SavedParcelProperty = {
        id: prop.id,
        officeId: prop.office_id,
        estate: "",
        name: prop.name,
        address: prop.address || "",
        town: prop.town || "",
        county: prop.county || "",
        state: prop.state || "",
        parcel_id: "",
        acreage: null,
        land_use: "",
        assessed_total: null,
        assessed_year: null,
        deed_book: "",
        deed_page: "",
        owner_name: "",
        geometry: prop.geometry?.type === "Polygon" ? (prop.geometry as SavedParcelProperty["geometry"]) : null,
        provenance: prop.provenance ?? [],
        field_sources: {},
        goodearth_plot_id: "",
      };
      setSaved(row);
      onSaved(row);
      setStep("saved");
    } catch (err: unknown) {
      setFault(parcelFault(err));
    } finally {
      setBusy(false);
    }
  }

  async function makePlot() {
    if (!saved) return;
    setBusy(true);
    setFault(null);
    try {
      const answer = await createGoodEarthPlot(saved.id);
      const next = { ...saved, goodearth_plot_id: answer.plot_id };
      setSaved(next);
      onSaved(next);
    } catch (err: unknown) {
      setFault(parcelFault(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" style={{ padding: "0.9rem" }} aria-labelledby="public-records-heading">
      <div className="kicker">Optional</div>
      <h2 id="public-records-heading" className="display" style={{ fontSize: "1.15rem", margin: "0.15rem 0 0.55rem" }}>
        Public records
      </h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Look up a parcel to fill in a property, or mark the boundary on the map.
      </p>
      {message ? <p className="muted" role="status">{message}</p> : null}
      {fault === "funding" ? <p role="alert">Needs funding.</p> : null}
      {fault === "connect" ? <p role="alert">Connect GoodEarth.</p> : null}
      {fault === "unavailable" ? <p role="alert">Parcel service not available. Try later.</p> : null}
      {fault === "other" ? <p role="alert">Parcel service not available. Try later.</p> : null}
      {located ? <p className="muted">Address: {located}</p> : null}
      {rows.length ? <FolioSource kind="live" noun="parcel record" /> : null}

      {step === "describe" || step === "pick" || step === "map" ? (
        <div className="form-grid">
          <label className="form-span">
            Description
            <input
              className="field"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Address, parcel id, or owner and town"
            />
          </label>
          <div className="nav-row form-span">
            <button type="button" className="chip chip-accent" onClick={() => void lookup()} disabled={busy || !description.trim()}>
              Look up
            </button>
            {step !== "map" ? (
              <button type="button" className="chip" onClick={() => setStep("map")}>
                Map
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {step === "map" ? (
        <div style={{ marginTop: "0.7rem" }}>
          <div className="nav-row">
            <button type="button" className={boundary.mode === "pin" ? "chip chip-accent" : "chip"} onClick={() => setBoundary({ mode: "pin", pin: boundary.pin, ring: [] })}>
              Pin
            </button>
            <button type="button" className={boundary.mode === "draw" ? "chip chip-accent" : "chip"} onClick={() => setBoundary({ mode: "draw", pin: null, ring: boundary.ring })}>
              Draw
            </button>
            <button type="button" className="chip" onClick={() => setBoundary({ ...boundary, pin: null, ring: [] })}>
              Clear
            </button>
          </div>
          <BoundaryMap value={boundary} onChange={setBoundary} centre={centre} />
          <p className="muted">User-drawn boundary</p>
          <label>
            Name
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="nav-row" style={{ marginTop: "0.7rem" }}>
            <button type="button" className="chip chip-accent" onClick={() => void saveDrawn()} disabled={busy || !boundaryGeometry(boundary)}>
              Save
            </button>
            <button type="button" className="chip" onClick={() => setStep("describe")}>
              Back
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
            <label>
              Name
              <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <dl className="record-dl">
              <div><dt>Parcel</dt><dd className="mono">{picked.parcel_id}</dd></div>
              <div><dt>Owner</dt><dd>{picked.owner || "—"}</dd></div>
              <div><dt>Town</dt><dd>{picked.town}</dd></div>
              <div><dt>County</dt><dd>{picked.county}</dd></div>
              <div><dt>Acres</dt><dd className="num">{picked.acreage ?? "—"}</dd></div>
              <div><dt>Listed value</dt><dd className="num">{money(picked.assessed_total)}</dd></div>
              <div><dt>Source</dt><dd>{picked.source_name}</dd></div>
            </dl>
            <div className="nav-row" style={{ marginTop: "0.7rem" }}>
              {onPrefill ? (
                <button
                  type="button"
                  className="chip chip-accent"
                  onClick={() => {
                    onPrefill(picked);
                    setStep("describe");
                    setPicked(null);
                  }}
                >
                  Use these details
                </button>
              ) : null}
              <button type="button" className="chip" onClick={() => void save()} disabled={busy}>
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
              Saved <strong>{saved.name}</strong>.
            </p>
            {saved.geometry ? null : <p className="muted">User-drawn pin</p>}
            {saved.goodearth_plot_id ? (
              <p className="muted">GoodEarth plot {saved.goodearth_plot_id}</p>
            ) : saved.geometry ? (
              <div className="nav-row">
                <button type="button" className="chip chip-accent" onClick={() => void makePlot()} disabled={busy}>
                  Create plot
                </button>
                <button type="button" className="chip" onClick={() => { setStep("describe"); setPicked(null); setSaved(null); }}>
                  Add another
                </button>
              </div>
            ) : (
              <button type="button" className="chip" onClick={() => { setStep("describe"); setSaved(null); }}>
                Add another
              </button>
            )}
          </div>
          <ParcelOutline geometry={saved.geometry} label="Saved parcel outline" />
        </div>
      ) : null}
    </section>
  );
}
