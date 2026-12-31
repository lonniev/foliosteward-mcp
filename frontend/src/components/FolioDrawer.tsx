import { useEffect, type ReactNode } from "react";
import { CardActions } from "./CardActions.tsx";

/** Side sheet on a wide screen, full-screen on a phone. */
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
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="folio-drawer-backdrop" onClick={onClose}>
      <div
        className={`folio-drawer card${wide ? " folio-drawer-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="meta-row folio-drawer-head">
          <div className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
            {title}
          </div>
          <CardActions>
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
