import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { CardActions } from "./CardActions.tsx";

const WIDTH_KEY = "foliosteward:drawer-width";
const MIN_WIDTH = 320;
const DEFAULT_WIDTH = 832;

function readWidth(): number {
  try {
    const stored = Number(localStorage.getItem(WIDTH_KEY));
    if (Number.isFinite(stored) && stored >= MIN_WIDTH) return stored;
  } catch {
    /* private mode */
  }
  return DEFAULT_WIDTH;
}

function phoneLayout(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 47.99rem)").matches;
}

/** Side sheet on a wide screen, full-screen on a phone. Drag the left edge to resize. */
export function FolioDrawer({
  title,
  onClose,
  children,
  footer,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const [width, setWidth] = useState(() => (wide ? readWidth() : 576));
  const [expanded, setExpanded] = useState(false);
  const [phone, setPhone] = useState(phoneLayout);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    function onResize() {
      setPhone(phoneLayout());
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [onClose]);

  function remember(next: number) {
    const clamped = Math.min(Math.max(next, MIN_WIDTH), Math.max(MIN_WIDTH, window.innerWidth - 24));
    setWidth(clamped);
    try {
      localStorage.setItem(WIDTH_KEY, String(Math.round(clamped)));
    } catch {
      /* private mode */
    }
  }

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (phone || expanded) return;
    event.preventDefault();
    drag.current = { startX: event.clientX, startWidth: width };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!drag.current) return;
    remember(drag.current.startWidth + (drag.current.startX - event.clientX));
  }

  function onPointerUp() {
    drag.current = null;
  }

  const sheetWidth = phone || expanded ? "100%" : `${width}px`;

  return (
    <div className="folio-drawer-backdrop" onClick={onClose}>
      <div
        className={`folio-drawer card${wide ? " folio-drawer-wide" : ""}${expanded ? " folio-drawer-full" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width: sheetWidth }}
        onClick={(event) => event.stopPropagation()}
      >
        {phone ? null : (
          <button
            type="button"
            className="folio-drawer-handle"
            aria-label="Resize sheet"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          />
        )}
        <div className="meta-row folio-drawer-head">
          <div className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
            {title}
          </div>
          <CardActions>
            {phone ? null : (
              <button type="button" className="chip" onClick={() => setExpanded((value) => !value)}>
                {expanded ? "Restore" : "Expand"}
              </button>
            )}
            <button type="button" className="chip" onClick={onClose}>
              Close
            </button>
          </CardActions>
        </div>
        <div className="folio-drawer-body">{children}</div>
        {footer ? <div className="folio-drawer-foot">{footer}</div> : null}
      </div>
    </div>
  );
}
