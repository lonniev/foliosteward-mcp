import { useEffect, useState } from "react";
import { GalleryCarousel, type GalleryItem } from "@tollbooth-dpyc/web/react";
import { usd, type TrophyItem } from "../lib/trophy.ts";
import { TagList } from "./TagList.tsx";
import { loadDisplayPhoto } from "../lib/propertyPhoto.ts";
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
  const [photos, setPhotos] = useState<Record<string, string>>({});
  useEffect(() => {
    let cancelled = false;
    for (const item of items) {
      if (item.kind !== "property" || !item.property) continue;
      void loadDisplayPhoto(item.property).then((src) => {
        if (!cancelled) setPhotos((current) => ({ ...current, [trophyKey(item)]: src }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [items]);

  const byKey = new Map(items.map((item) => [trophyKey(item), item]));
  const cards: GalleryItem[] = items.map((item) => ({
    id: trophyKey(item),
    src: photos[trophyKey(item)] || item.photo,
    alt: item.name,
    badge: (
      <div className="meta-row">
        <TagList tags={item.tags} empty={item.kind === "property" ? "#Property" : "—"} />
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
