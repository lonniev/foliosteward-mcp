import { useRef } from "react";
import { usd, type TrophyItem } from "../lib/trophy.ts";
import { OfficeBadge } from "../office.tsx";

export function TrophyCard({
  item,
  selected,
  onOpen,
}: {
  item: TrophyItem;
  selected?: boolean;
  onOpen: (item: TrophyItem) => void;
}) {
  return (
    <button
      type="button"
      className="trophy-card"
      onClick={() => onOpen(item)}
      aria-pressed={selected}
      aria-label={item.name}
    >
      <img className="trophy-photo" src={item.photo} alt="" width={1152} height={864} />
      <div className="trophy-body">
        <div className="meta-row">
          <div className="kicker">{item.kind === "property" ? "Property" : item.specValue}</div>
          <OfficeBadge officeId={item.officeId} />
        </div>
        <div className="trophy-name">{item.name}</div>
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
      </div>
    </button>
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
  const scroller = useRef<HTMLDivElement>(null);

  function scrollByCard(direction: -1 | 1) {
    const node = scroller.current;
    if (!node) return;
    const card = node.querySelector<HTMLElement>(".trophy-card");
    const width = card?.getBoundingClientRect().width ?? 280;
    node.scrollBy({ left: direction * (width + 14), behavior: "smooth" });
  }

  return (
    <section className="trophy-gallery" aria-label="Properties and assets">
      <div className="meta-row">
        <div className="kicker">Holdings</div>
        <div className="card-actions">
          <button type="button" className="chip" onClick={() => scrollByCard(-1)}>
            Prev
          </button>
          <button type="button" className="chip" onClick={() => scrollByCard(1)}>
            Next
          </button>
        </div>
      </div>
      <div className="trophy-carousel" ref={scroller}>
        {items.map((item) => (
          <TrophyCard key={`${item.kind}-${item.id}`} item={item} selected={selectedId === item.id} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}
