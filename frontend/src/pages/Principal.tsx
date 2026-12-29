import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "../components/FolioNotice.tsx";
import { PropertyWeather } from "../components/PropertyWeather.tsx";
import { gbp, type Asset } from "../data/folio.ts";
import { listAssets, saveFamilyOffice, type LiveAsset } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { MembersPanel } from "../components/MembersPanel.tsx";
import { CommissionsPanel } from "../components/CommissionsPanel.tsx";
import { ResidenceCard } from "../components/ResidenceCard.tsx";
import { TeamsPanel } from "../components/TeamsPanel.tsx";
import { OfficeBadge, useOffice } from "../office.tsx";

const CATEGORY_LABEL: Record<string, string> = {
  house: "Houses & Estates",
  yacht: "Yachts",
  plane: "Planes",
  auto: "Autos",
  golf: "Golf Courses",
  falconry: "Falconries",
};

function liveToAsset(row: LiveAsset): Asset {
  return {
    id: row.id,
    officeId: row.office_id,
    category: CATEGORY_LABEL[row.category] ?? row.category,
    name: row.name,
    photo: row.image_ref || "/images/houses.jpg",
    readiness: "Live",
    readinessTone: "ok",
    valuationGbp: 0,
    ytdCareGbp: 0,
    ytdBudgetGbp: 0,
    nextRenewal: "",
    stewardNote: "Live folio record.",
    decisionMakerId: "",
    milestones: [],
    consents: [],
  };
}

function Spotlight({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [asset.id]);
  return (
    <section ref={ref} className="spotlight card" style={{ padding: "0.9rem" }} aria-label="Asset Spotlight">
      <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
        <div>
          <div className="kicker">Asset Spotlight</div>
          <h2 className="display" style={{ fontSize: "1.45rem", margin: 0 }}>
            {asset.name}
          </h2>
        </div>
        <button type="button" className="chip" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="spotlight-grid">
        <img className="asset-photo" src={asset.photo} alt={asset.name} width={1152} height={864} />
        <div className="stack">
          <p className="muted" style={{ margin: 0 }}>
            {asset.stewardNote}
          </p>
          {asset.nextRenewal ? (
            <div className="meta-row">
              <span className="muted">Next renewal</span>
              <time className="num" dateTime={asset.nextRenewal}>
                {asset.nextRenewal}
              </time>
            </div>
          ) : null}
          <div className="meta-row">
            <span className="muted">Decision-maker</span>
            <Link to="/rolodex">Rolodex</Link>
          </div>
          {asset.milestones.length ? (
            <div>
              <div className="kicker">Care milestones</div>
              <ul style={{ margin: "0.35rem 0 0", paddingLeft: "1.1rem" }}>
                {asset.milestones.map((m) => (
                  <li key={m.label}>
                    {m.label} · <time className="num">{m.when}</time> · {m.state}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {asset.consents.map((c) => (
            <article key={c.title} className="consent">
              <div className="kicker">{c.rail} signed consent</div>
              <strong>{c.title}</strong>
              <div className="meta-row">
                <span className="muted">{c.status}</span>
                <span className="num">{gbp(c.amountGbp)}</span>
              </div>
            </article>
          ))}
        </div>
      </div>
      <PropertyWeather propertyId={asset.id} propertyName={asset.name} />
      {asset.category === "Houses & Estates" || asset.category === "house" ? (
        <ResidenceCard assetId={asset.id} canLink />
      ) : null}
      <CommissionsPanel officeId={asset.officeId} kind="asset" id={asset.id} name={asset.name} />
    </section>
  );
}

function CreateOffice({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState("");
  const [place, setPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      await saveFamilyOffice({ name: trimmed, short: trimmed, place: place.trim() });
      onCreated();
    } catch {
      setError("The family office could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card form-card" aria-label="Create a family office">
      <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
        Create a family office
      </h2>
      <div className="form-grid">
        <label>
          Name
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Place
          <input className="field" value={place} onChange={(e) => setPlace(e.target.value)} />
        </label>
      </div>
      {error ? <p className="muted">{error}</p> : null}
      <div className="nav-row" style={{ marginTop: "0.7rem" }}>
        <button type="button" className="chip chip-accent" onClick={() => void save()} disabled={busy}>
          Save family office
        </button>
      </div>
    </section>
  );
}

export default function Principal() {
  const { matches, crossOffice, scope, offices, officesFailed, officesFault, retryOffices } = useOffice();
  const { session } = useAppShell();
  const [selected, setSelected] = useState<Asset | null>(null);
  const [creating, setCreating] = useState(false);
  const folio = useFolioLoad(session.signedIn, scope, async () => {
    const page = await listAssets(scope === "all" ? "all" : scope);
    return page.rows.map(liveToAsset);
  });

  const cards = useMemo(() => (folio.data ?? []).filter((asset) => matches(asset.officeId)), [matches, folio.data]);
  const kind = folioKind(folio.data != null, folio.failed, folio.loading, cards.length);

  useEffect(() => {
    if (selected && !cards.some((asset) => asset.id === selected.id)) setSelected(null);
  }, [cards, selected]);

  return (
    <div className="page stack">
      <div>
        <div className="kicker">Principal</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          {crossOffice ? "Cross-Families View" : "Visual Gallery"}
        </h1>
        <FolioSource kind={kind} />
        {folio.failed ? (
          <FolioNotice fault={folio.fault} onRetry={folio.retry} scene="manor" />
        ) : officesFailed ? (
          <FolioNotice fault={officesFault} onRetry={retryOffices} scene="manor" />
        ) : null}
      </div>
      {folio.failed ? null : cards.length === 0 && folio.data ? (
        offices.length === 0 ? (
          <>
            <EmptyState scene="manor" title="No family office on this folio yet." action={{ label: "Create a family office", onClick: () => setCreating(true) }} />
            {creating ? (
              <CreateOffice
                onCreated={() => {
                  setCreating(false);
                  retryOffices();
                  folio.retry();
                }}
              />
            ) : null}
          </>
        ) : (
          <EmptyState
            scene="manor"
            title="No properties on this folio yet."
            action={{ label: "Add from public records", to: "/steward" }}
          />
        )
      ) : (
        <div className="gallery">
          {cards.map((asset) => (
            <button
              key={asset.id}
              type="button"
              className="asset-card"
              onClick={() => setSelected(asset)}
              aria-pressed={selected?.id === asset.id}
            >
              <img className="asset-photo" src={asset.photo} alt="" width={1152} height={864} />
              <div className="asset-body">
                <div className="meta-row">
                  <div className="kicker">{asset.category}</div>
                  <OfficeBadge officeId={asset.officeId} />
                </div>
                <div className="asset-name">{asset.name}</div>
                <div className="meta-row">
                  <span className={asset.readinessTone === "ok" ? "badge badge-ok" : "badge badge-warn"}>{asset.readiness}</span>
                  {asset.valuationGbp ? <span className="num">{gbp(asset.valuationGbp)}</span> : null}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      {selected ? <Spotlight asset={selected} onClose={() => setSelected(null)} /> : null}
      {session.signedIn ? (
        <>
          <TeamsPanel />
          <MembersPanel />
        </>
      ) : null}
    </div>
  );
}
