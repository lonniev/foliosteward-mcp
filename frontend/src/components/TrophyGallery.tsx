import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GalleryCarousel, type GalleryItem } from "@tollbooth-dpyc/web/react";
import { usd, type TrophyItem } from "../lib/trophy.ts";
import { TagList } from "./TagList.tsx";
import { loadDisplayPhoto } from "../lib/propertyPhoto.ts";
import { TROPHY_GALLERY } from "../lib/tableUi.ts";
import { OfficeBadge } from "../office.tsx";

interface Place {
  first: number;
  last: number;
  perPage: number;
  atStart: boolean;
  atEnd: boolean;
}

/** Which cards are in view. Null until the row has been laid out. */
function placeIn(track: HTMLElement): Place | null {
  const cards = [...track.children] as HTMLElement[];
  if (!cards.length || !track.clientWidth) return null;
  const pitch = cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : track.clientWidth;
  const perPage = Math.max(1, Math.floor((track.clientWidth + 16) / pitch));
  const first = Math.min(Math.round(track.scrollLeft / pitch), Math.max(0, cards.length - perPage));
  return {
    first,
    last: Math.min(first + perPage, cards.length) - 1,
    perPage,
    atStart: track.scrollLeft < 2,
    atEnd: track.scrollLeft + track.clientWidth > track.scrollWidth - 2,
  };
}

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
  filter = "",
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

  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const track = () => box.current?.querySelector<HTMLElement>(".trophy-carousel") ?? null;
  const measure = useCallback(() => {
    const node = track();
    setPlace(node ? placeIn(node) : null);
  }, []);
  function showFrom(index: number, smooth: boolean) {
    const node = track();
    const card = node?.children[index] as HTMLElement | undefined;
    if (!node || !card) return;
    const still = !smooth || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    node.scrollTo({ left: card.offsetLeft - (node.children[0] as HTMLElement).offsetLeft, behavior: still ? "auto" : "smooth" });
  }
  // The row itself turns by swipe, a page at a time; these turn it by button and arrow key.
  function turn(by: -1 | 1) {
    const node = track();
    const now = node ? placeIn(node) : null;
    if (!now) return;
    const page = by > 0 ? Math.floor(now.first / now.perPage) + 1 : Math.ceil(now.first / now.perPage) - 1;
    showFrom(Math.min(Math.max(0, page * now.perPage), items.length - 1), true);
  }
  useLayoutEffect(() => {
    const index = startAt ? items.findIndex((item) => trophyKey(item) === startAt) : -1;
    const node = track();
    const now = node ? placeIn(node) : null;
    if (index > 0 && now) showFrom(Math.floor(index / now.perPage) * now.perPage, false);
  }, []);
  const narrowed = useRef(filter);
  useEffect(() => {
    if (narrowed.current === filter) return;
    narrowed.current = filter;
    showFrom(0, false);
  }, [filter]);
  useEffect(() => {
    const node = track();
    if (!node) return;
    measure();
    node.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      node.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [items, measure]);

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
    <div
      ref={box}
      className="trophy-gallery"
      onKeyDownCapture={(event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
        event.preventDefault();
        event.stopPropagation();
        turn(event.key === "ArrowRight" ? 1 : -1);
      }}
    >
      <div className="asset-pager-steps carousel-steps" role="group" aria-label="Pages of assets">
        <button type="button" aria-label="Previous assets" aria-disabled={place?.atStart ?? false} onClick={() => turn(-1)}>
          <ChevronLeft aria-hidden size={20} strokeWidth={1.5} />
        </button>
        {place ? (
          <span>{place.first === place.last ? place.first + 1 : `${place.first + 1} to ${place.last + 1}`} of {items.length}</span>
        ) : null}
        <button type="button" aria-label="Next assets" aria-disabled={place?.atEnd ?? false} onClick={() => turn(1)}>
          <ChevronRight aria-hidden size={20} strokeWidth={1.5} />
        </button>
      </div>
      <GalleryCarousel
        items={cards}
        showControls={false}
        selectedId={selected ? trophyKey(selected) : undefined}
        onSelect={(card) => {
          const item = byKey.get(card.id);
          if (item) onOpen(item);
        }}
        label="Assets"
        classNames={TROPHY_GALLERY}
      />
    </div>
  );
}
