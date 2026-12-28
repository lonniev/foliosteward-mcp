import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { PropertyPanels } from "../components/PropertyPanels.tsx";
import { ASSETS, gbp, memberById, type Asset } from "../data/sample.ts";
import { humanError, listAssets, type LiveAsset } from "../lib/mcp.ts";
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
    officeId: (row.office_id as Asset["officeId"]) || "ashcombe",
    category: CATEGORY_LABEL[row.category] ?? row.category,
    name: row.name,
    photo: row.image_ref || "/images/houses.jpg",
    readiness: "Live",
    readinessTone: "ok",
    valuationGbp: 0,
    ytdCareGbp: 0,
    ytdBudgetGbp: 1,
    nextRenewal: "",
    stewardNote: "Live folio record.",
    decisionMakerId: "principal",
    milestones: [],
    consents: [],
  };
}

function CareBars({ assets }: { assets: Asset[] }) {
  return (
    <section className="card panel" style={{ padding: "0.9rem 1rem" }}>
      <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
        YTD Care vs Budget
      </h2>
      <div className="stack">
        {assets.map((asset) => {
          const pct = Math.min(100, Math.round((asset.ytdCareGbp / asset.ytdBudgetGbp) * 100));
          const over = asset.ytdCareGbp > asset.ytdBudgetGbp;
          return (
            <div key={asset.id}>
              <div className="meta-row">
                <span>
                  {asset.name} <OfficeBadge officeId={asset.officeId} />
                </span>
                <span className="num">
                  {gbp(asset.ytdCareGbp)} / {gbp(asset.ytdBudgetGbp)}
                </span>
              </div>
              <div className="bar-track" aria-hidden>
                <div className={over ? "bar-fill bar-fill-over" : "bar-fill"} style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Spotlight({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const maker = memberById(asset.decisionMakerId);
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
          <div className="meta-row">
            <span className="muted">Next renewal</span>
            <time className="num" dateTime={asset.nextRenewal}>
              {asset.nextRenewal}
            </time>
          </div>
          <div className="meta-row">
            <span className="muted">Decision-maker</span>
            <Link to="/rolodex">{maker?.name ?? "Rolodex"}</Link>
          </div>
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
      <PropertyPanels propertyId={asset.id} propertyName={asset.name} />
    </section>
  );
}

export default function Principal() {
  const { matches, crossOffice, scope } = useOffice();
  const { session } = useAppShell();
  const [selected, setSelected] = useState<Asset | null>(null);
  const [liveAssets, setLiveAssets] = useState<Asset[] | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  useEffect(() => {
    if (!session.signedIn) {
      setLiveAssets(null);
      setLiveError(null);
      return;
    }
    let cancelled = false;
    listAssets(scope === "all" ? "all" : scope)
      .then((page) => {
        if (!cancelled) {
          setLiveAssets(page.rows.map(liveToAsset));
          setLiveError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setLiveError(humanError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [session.signedIn, scope]);

  const source = liveAssets ?? ASSETS;
  const cards = useMemo(() => source.filter((asset) => matches(asset.officeId)), [matches, source]);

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
        <p className="muted" style={{ margin: 0 }}>
          {session.signedIn ? "Live folio from the FolioSteward MCP." : "Sample folio. Sign in with NpubGate for the live Neon record."}
        </p>
        {liveError ? (
          <p className="muted" role="alert">
            {liveError}
          </p>
        ) : null}
      </div>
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
                <span className="num">{gbp(asset.valuationGbp)}</span>
              </div>
              <div className="meta-row">
                <span className="muted">YTD care</span>
                <span className="num">{gbp(asset.ytdCareGbp)}</span>
              </div>
            </div>
          </button>
        ))}
      </div>
      {selected ? <Spotlight asset={selected} onClose={() => setSelected(null)} /> : null}
      <CareBars assets={cards} />
    </div>
  );
}
