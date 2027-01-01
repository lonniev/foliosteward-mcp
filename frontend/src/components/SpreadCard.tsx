import { useEffect, useRef, useState, type ReactNode } from "react";

export interface Card {
  title: string;
  note?: ReactNode;
  rows?: [string, ReactNode][];
  body?: ReactNode;
}

/** Which card is open. One at a time; closing gives focus back to whatever opened it. */
export function useSpreadCard<Id extends string>() {
  const [open, setOpen] = useState<{ id: Id; day: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  function show(id: Id, day = "") {
    if (!open) opener.current = document.activeElement as HTMLElement | null;
    setOpen({ id, day });
  }
  function hide() {
    setOpen(null);
  }
  function close() {
    hide();
    opener.current?.focus({ preventScroll: true });
  }
  return { open, show, hide, close };
}

export function CardRows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="spread-facts">
      {rows.map(([label, value], index) => (
        <div key={`${label}-${index}`}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One fact's detail, laid over the spread. Key it by what it shows, so each card takes the focus. */
export function SpreadCard({ card, onClose }: { card: Card; onClose: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <section
      ref={box}
      className="spread-card"
      role="dialog"
      aria-labelledby="spread-card-title"
      onKeyDown={(event) => { if (event.key === "Escape" && box.current?.contains(event.target as Node)) onClose(); }}
    >
      <div className="spread-card-head">
        <h3 id="spread-card-title" ref={title} tabIndex={-1}>{card.title}</h3>
        <button type="button" className="spread-icon" aria-label="Close" onClick={onClose}>
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 15 15"><path d="M1 1l13 13M14 1L1 14" /></svg>
        </button>
      </div>
      {card.note ? <p className="spread-card-note">{card.note}</p> : null}
      {card.rows?.length ? <CardRows rows={card.rows} /> : null}
      {card.body}
    </section>
  );
}
