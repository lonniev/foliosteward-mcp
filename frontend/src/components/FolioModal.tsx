import { useEffect, type ReactNode } from "react";
import { CardActions } from "./CardActions.tsx";

export function FolioModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="folio-modal-backdrop" onClick={onClose}>
      <div
        className="folio-modal card"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
          <div className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
            {title}
          </div>
          <CardActions>
            <button type="button" className="chip" onClick={onClose}>
              Close
            </button>
          </CardActions>
        </div>
        {children}
      </div>
    </div>
  );
}
