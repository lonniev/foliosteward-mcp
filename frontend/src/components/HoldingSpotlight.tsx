import { useEffect, useRef } from "react";
import { AttachmentsPanel } from "./AttachmentsPanel.tsx";
import { CommissionsPanel } from "./CommissionsPanel.tsx";
import { HomeDataBadge } from "./HomeDataBadge.tsx";
import { PropertyCard } from "./PropertyCard.tsx";
import { PropertyWeather } from "./PropertyWeather.tsx";
import { ResidenceCard } from "./ResidenceCard.tsx";
import { SubjectFacts } from "./SubjectFacts.tsx";
import { folioRecordRef, folioSubjectRef, type LiveAsset } from "../lib/mcp.ts";
import { CATEGORY_LABEL, photoFor, usd, type TrophyItem } from "../lib/trophy.ts";
import { SopsPanel } from "./SopsPanel.tsx";

export function HoldingSpotlight({
  item,
  onClose,
  onPropertyChange,
}: {
  item: TrophyItem;
  onClose: () => void;
  onPropertyChange?: (row: NonNullable<TrophyItem["property"]>) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [item.id]);

  if (item.kind === "property" && item.property) {
    return (
      <section ref={ref} className="spotlight card" style={{ padding: "0.9rem" }} aria-label="Spotlight">
        <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
          <div>
            <div className="kicker">Spotlight</div>
            <div className="display" style={{ fontSize: "1.45rem", margin: 0 }}>
              {item.name}
            </div>
          </div>
          <button type="button" className="chip" onClick={onClose}>
            Close
          </button>
        </div>
        <img className="asset-photo" src={item.photo} alt="" width={1152} height={864} />
        <PropertyCard row={item.property} canLocate={false} onChange={onPropertyChange ?? (() => undefined)} />
        <SopsPanel
          officeId={item.officeId}
          canWrite={false}
          subjects={[{ ref: folioSubjectRef(item.officeId, "property", item.id), label: item.name }]}
        />
      </section>
    );
  }

  const asset = item.asset as LiveAsset;
  return (
    <section ref={ref} className="spotlight card" style={{ padding: "0.9rem" }} aria-label="Spotlight">
      <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
        <div>
          <div className="kicker">Spotlight</div>
          <h2 className="display" style={{ fontSize: "1.45rem", margin: 0 }}>
            {item.name}
          </h2>
        </div>
        <button type="button" className="chip" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="spotlight-grid">
        <img className="asset-photo" src={photoFor(asset.category, asset.image_ref)} alt="" width={1152} height={864} />
        <div className="stack">
          <div className="meta-row">
            <span className="muted">Type</span>
            <span>{CATEGORY_LABEL[asset.category] ?? asset.category}</span>
          </div>
          {asset.estimated_value_usd != null ? (
            <div className="meta-row">
              <span className="muted">Value</span>
              <span className="num">{usd(asset.estimated_value_usd)}</span>
            </div>
          ) : null}
        </div>
      </div>
      <SubjectFacts
        officeId={asset.office_id}
        kind="asset"
        id={asset.id}
        economics={{
          estimated_value_usd: asset.estimated_value_usd,
          valuation_source: asset.valuation_source,
          valuation_as_of: asset.valuation_as_of,
          monthly_income_usd: asset.monthly_income_usd,
          monthly_carrying_cost_usd: asset.monthly_carrying_cost_usd,
        }}
      />
      <PropertyWeather propertyId={asset.id} propertyName={asset.name} />
      {asset.category === "house" ? <ResidenceCard assetId={asset.id} canLink={false} /> : null}
      <HomeDataBadge propertyId={asset.id} />
      <CommissionsPanel officeId={asset.office_id} kind="asset" id={asset.id} name={asset.name} />
      <SopsPanel
        officeId={asset.office_id}
        canWrite={false}
        subjects={[{ ref: folioSubjectRef(asset.office_id, "asset", asset.id), label: asset.name }]}
      />
      <AttachmentsPanel
        officeId={asset.office_id}
        subjectRef={folioRecordRef(asset.office_id, "asset", asset.id)}
        kind="asset"
        name={asset.name}
        canWrite={false}
      />
    </section>
  );
}
