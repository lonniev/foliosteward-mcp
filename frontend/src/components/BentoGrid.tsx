import type { ReactNode } from "react";

export function BentoGrid({
  children,
  lens,
}: {
  children: ReactNode;
  lens: "principal" | "steward";
}) {
  return (
    <div className={`bento-grid bento-${lens}`} data-bento={lens}>
      {children}
    </div>
  );
}

export function BentoTile({
  id,
  title,
  summary,
  onOpen,
  wide,
}: {
  id: string;
  title: string;
  summary: ReactNode;
  onOpen: () => void;
  wide?: boolean;
}) {
  return (
    <button type="button" className={`bento-tile${wide ? " bento-wide" : ""}`} data-tile={id} onClick={onOpen}>
      <div className="kicker">{title}</div>
      <div className="bento-summary">{summary}</div>
    </button>
  );
}
