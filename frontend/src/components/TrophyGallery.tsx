import { GalleryCarousel, type GalleryItem } from "@tollbooth-dpyc/web/react";
import { usd, type TrophyItem } from "../lib/trophy.ts";
import { TROPHY_GALLERY } from "../lib/tableUi.ts";
import { OfficeBadge } from "../office.tsx";

function trophyKey(item: TrophyItem): string {
  return `${item.kind}-${item.id}`;
}

function TrophyStats({ item }: { item: TrophyItem }) {
  return (
    <dl className="trophy-stats">
      <div>
        <dt>Value</dt>
        <dd className="num">{item.valueUsd != null ? usd(item.valueUsd) : "—"}</dd>
      </div>
      <div>
        <dt>{item.specLabel}</dt>
        <dd className="num">{item.specValue}</dd>
      </div>
      <div>
        <dt>Status</dt>
        <dd>
          <span className="badge badge-ok">{item.status}</span>
        </dd>
      </div>
    </dl>
  );
}

export function TrophyGallery({
  items,
  selectedId,
  onOpen,
}: {
  items: TrophyItem[];
  selectedId?: string;
  onOpen: (item: TrophyItem) => void;
}) {
  const byKey = new Map(items.map((item) => [trophyKey(item), item]));
  const cards: GalleryItem[] = items.map((item) => ({
    id: trophyKey(item),
    src: item.photo,
    alt: item.name,
    badge: (
      <div className="meta-row">
        <div className="kicker">{item.kind === "property" ? "Property" : item.specValue}</div>
        <OfficeBadge officeId={item.officeId} />
      </div>
    ),
    caption: item.name,
    meta: <TrophyStats item={item} />,
  }));
  const selected = items.find((item) => item.id === selectedId);

  return (
    <div className="trophy-gallery">
      <div className="kicker">Holdings</div>
      <GalleryCarousel
        items={cards}
        selectedId={selected ? trophyKey(selected) : undefined}
        onSelect={(card) => {
          const item = byKey.get(card.id);
          if (item) onOpen(item);
        }}
        label="Properties and assets"
        classNames={TROPHY_GALLERY}
      />
    </div>
  );
}
