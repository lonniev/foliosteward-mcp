import type { ReactNode } from "react";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import type { LucideIcon } from "lucide-react";

/** One figure worth a glance: a picture, the figure, and a few words. It opens the detail behind it. */
export function GlanceTile({
  id,
  title,
  art,
  figure,
  note,
  loading = false,
  onOpen,
}: {
  id: string;
  title: string;
  art: ReactNode;
  figure: ReactNode;
  note?: ReactNode;
  loading?: boolean;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="glance-tile" data-tile={id} aria-busy={loading || undefined} onClick={onOpen}>
      <span className="glance-art" aria-hidden="true">{art}</span>
      <span className="glance-words">
        <span className="kicker">{title}</span>
        {loading ? (
          <span className="ghost-bar short" aria-hidden="true" />
        ) : (
          <>
            <span className="glance-figure">{figure}</span>
            {note ? <span className="glance-note muted">{note}</span> : null}
          </>
        )}
      </span>
    </button>
  );
}

/** How much of a whole, as a ring. */
export function GlanceRing({ share, children }: { share: number; children: ReactNode }) {
  const full = Math.min(1, Math.max(0, share));
  return (
    <span className="glance-ring">
      <svg viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="15.9" pathLength={100} />
        {full > 0 ? <circle className="is-share" cx="18" cy="18" r="15.9" pathLength={100} strokeDasharray={`${full * 100} 100`} /> : null}
      </svg>
      {children}
    </span>
  );
}

/** A way into one collection that belongs to the record. The (i) says what is inside. */
export function Chiclet({
  id,
  label,
  tip,
  icon: Icon,
  onOpen,
}: {
  id: string;
  label: string;
  tip: string;
  icon: LucideIcon;
  onOpen: () => void;
}) {
  return (
    <div className="chiclet" data-chiclet={id}>
      <button type="button" className="chiclet-open" onClick={onOpen}>
        <span className="chiclet-icon" aria-hidden="true"><Icon size={24} strokeWidth={1.5} /></span>
        {label}
      </button>
      <InfoTip label={`About ${label}`} text={tip} className="chiclet-tip" />
    </div>
  );
}
