import { useEffect, useState } from "react";
import type { GalleryItem } from "@tollbooth-dpyc/web/react";
import { PagedCarousel } from "./PagedCarousel.tsx";
import { usd, type TrophyItem } from "../lib/trophy.ts";
import { TagList } from "./TagList.tsx";
import { loadDisplayPhoto } from "../lib/propertyPhoto.ts";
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
    </dl>
  );
}

export function TrophyGallery({
  items,
  selectedId,
  startAt,
  filter,
  onOpen,
}: {
  items: TrophyItem[];
  selectedId?: string;
  /** The card to have in view at first, such as the one just closed. */
  startAt?: string;
  /** What the list is narrowed by. A new answer is read from its first page. */
  filter?: string;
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
    <PagedCarousel
      cards={cards}
      many="assets"
      selectedId={selected ? trophyKey(selected) : undefined}
      startAt={startAt}
      filter={filter}
      onOpen={(id) => {
        const item = byKey.get(id);
        if (item) onOpen(item);
      }}
    />
  );
}
