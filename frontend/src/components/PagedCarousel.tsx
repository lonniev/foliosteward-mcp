import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { GalleryCarousel, type GalleryItem } from "@tollbooth-dpyc/web/react";
import { TROPHY_GALLERY } from "../lib/tableUi.ts";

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

/** A row of cards that turns a page at a time, by swipe, button or arrow key. */
export function PagedCarousel({
  cards,
  many,
  selectedId,
  startAt,
  filter = "",
  onOpen,
  aspectRatio,
  objectPosition,
  renderPlaceholder,
}: {
  cards: GalleryItem[];
  /** What the cards are, such as "assets". */
  many: string;
  selectedId?: string;
  /** The card to have in view at first, such as the one just closed. */
  startAt?: string;
  /** What the list is narrowed by. A new answer is read from its first page. */
  filter?: string;
  onOpen: (id: string) => void;
  aspectRatio?: string;
  objectPosition?: string;
  renderPlaceholder?: (card: GalleryItem) => ReactNode;
}) {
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
    showFrom(Math.min(Math.max(0, page * now.perPage), cards.length - 1), true);
  }
  useLayoutEffect(() => {
    const index = startAt ? cards.findIndex((card) => card.id === startAt) : -1;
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
  }, [cards.length, measure]);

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
      <div className="asset-pager-steps carousel-steps" role="group" aria-label={`Pages of ${many}`}>
        <button type="button" aria-label={`Previous ${many}`} aria-disabled={place?.atStart ?? false} onClick={() => turn(-1)}>
          <ChevronLeft aria-hidden size={20} strokeWidth={1.5} />
        </button>
        {place ? (
          <span>{place.first === place.last ? place.first + 1 : `${place.first + 1} to ${place.last + 1}`} of {cards.length}</span>
        ) : null}
        <button type="button" aria-label={`Next ${many}`} aria-disabled={place?.atEnd ?? false} onClick={() => turn(1)}>
          <ChevronRight aria-hidden size={20} strokeWidth={1.5} />
        </button>
      </div>
      <GalleryCarousel
        items={cards}
        showControls={false}
        selectedId={selectedId}
        onSelect={(card) => onOpen(card.id)}
        label={many.charAt(0).toUpperCase() + many.slice(1)}
        aspectRatio={aspectRatio}
        objectPosition={objectPosition}
        renderPlaceholder={renderPlaceholder}
        classNames={TROPHY_GALLERY}
      />
    </div>
  );
}
