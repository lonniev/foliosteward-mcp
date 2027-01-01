import { useEffect, useRef, useState } from "react";
import { AssetSpread } from "./AssetSpread.tsx";
import { AttachmentsPanel } from "./AttachmentsPanel.tsx";
import { CommissionsPanel } from "./CommissionsPanel.tsx";
import { HomeDataBadge } from "./HomeDataBadge.tsx";
import { PropertyCard } from "./PropertyCard.tsx";
import { PropertyWeather } from "./PropertyWeather.tsx";
import { ResidenceCard } from "./ResidenceCard.tsx";
import { SubjectFacts } from "./SubjectFacts.tsx";
import { folioRecordRef, folioSubjectRef, saveAsset, saveProperty, savedPropertyFromLive, type LiveAsset } from "../lib/mcp.ts";
import type { TrophyItem } from "../lib/trophy.ts";
import { useLens } from "../lens.tsx";
import { canManageMembers, useOffice } from "../office.tsx";
import { tagKey, tagsFromRecord } from "../lib/tags.ts";
import { TagList } from "./TagList.tsx";
import { SopsPanel } from "./SopsPanel.tsx";

/** Everything the folio holds on an asset that is not a property. */
function AssetRecord({ asset }: { asset: LiveAsset }) {
  return (
    <>
      <div className="meta-row">
        <span className="muted">Tags</span>
        <TagList tags={tagsFromRecord(asset, "asset")} />
      </div>
      <SubjectFacts
        officeId={asset.office_id}
        kind="asset"
        id={asset.id}
        name={asset.name}
        economics={{
          estimated_value_usd: asset.estimated_value_usd,
          valuation_source: asset.valuation_source,
          valuation_as_of: asset.valuation_as_of,
          monthly_income_usd: asset.monthly_income_usd,
          monthly_carrying_cost_usd: asset.monthly_carrying_cost_usd,
        }}
      />
      <PropertyWeather propertyId={asset.id} propertyName={asset.name} />
      {asset.category === "house" || tagsFromRecord(asset, "asset").some((tag) => tagKey(tag) === "house") ? (
        <ResidenceCard assetId={asset.id} canLink={false} />
      ) : null}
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
    </>
  );
}

/** One asset on the Principal lens: the spread, and the full record when it is asked for. */
export function HoldingSpotlight({
  item,
  onClose,
  onOpen,
  onPropertyChange,
  onAssetChange,
}: {
  item: TrophyItem;
  onClose: () => void;
  onOpen?: (item: TrophyItem) => void;
  onPropertyChange?: (row: NonNullable<TrophyItem["property"]>) => void;
  onAssetChange?: (row: LiveAsset) => void;
}) {
  const record = useRef<HTMLDivElement>(null);
  const [recordOpen, setRecordOpen] = useState(false);
  const { officeRole } = useOffice();
  const { setLens } = useLens();
  const canManage = canManageMembers(officeRole(item.officeId));
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [item.id]);
  useEffect(() => {
    if (recordOpen) record.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [recordOpen]);

  async function rename(name: string) {
    if (item.property) {
      const saved = savedPropertyFromLive((await saveProperty({ office_id: item.officeId, property_id: item.id, name })).property);
      onPropertyChange?.({ ...saved, geometry: saved.geometry ?? item.property.geometry });
      return;
    }
    const { asset } = await saveAsset({ office_id: item.officeId, asset_id: item.id, name });
    onAssetChange?.({ ...item.asset, ...asset });
  }

  return (
    <section className="spotlight-spread stack" aria-label="Spotlight">
      <button type="button" className="spread-back" onClick={onClose}>
        <span aria-hidden="true">←</span> All assets
      </button>
      <AssetSpread
        item={item}
        canManage={canManage}
        onOpen={onOpen}
        recordOpen={recordOpen}
        onRecord={() => setRecordOpen((open) => !open)}
        onRename={rename}
        onSteward={() => setLens("steward")}
      />
      {recordOpen ? (
        <div ref={record} className="spread-record stack">
          {item.property ? (
            <PropertyCard row={item.property} canLocate={false} onChange={onPropertyChange ?? (() => undefined)} />
          ) : (
            <AssetRecord asset={item.asset as LiveAsset} />
          )}
        </div>
      ) : null}
    </section>
  );
}
