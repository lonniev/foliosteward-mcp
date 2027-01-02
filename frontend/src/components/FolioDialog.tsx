import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { CardActions } from "./CardActions.tsx";
import {
  clampDialogRect,
  moveDialogRect,
  openDialogRect,
  resizeDialogRect,
  writeDialogRect,
  type DialogRect,
  type ResizeEdge,
} from "../lib/dialogRect.ts";
import { useHoldTour } from "../lib/useFolioTour.ts";
import { ActionButton } from "./ActionButton.tsx";

const EDGES: ResizeEdge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

function phoneLayout(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 47.99rem)").matches;
}

type DragState =
  | { kind: "move"; startX: number; startY: number; rect: DialogRect }
  | { kind: "resize"; edge: ResizeEdge; startX: number; startY: number; rect: DialogRect };

/** Floating dialog on tablet and desktop; full-screen on a phone. Drag the header, resize from edges. */
export function FolioDialog({
  title,
  onClose,
  children,
  footer,
  wide = false,
  fit = false,
  storageKey,
  height,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** As tall as its content, until someone resizes it. */
  fit?: boolean;
  storageKey?: string;
  /** How tall a short form first opens, in pixels. Left out, it takes most of the window. */
  height?: number;
}) {
  useHoldTour();
  const [phone, setPhone] = useState(phoneLayout);
  const [expanded, setExpanded] = useState(false);
  const [rect, setRect] = useState<DialogRect>(() => openDialogRect(storageKey, wide, height));
  const [sized, setSized] = useState(!fit);
  const drag = useRef<DragState | null>(null);
  const restore = useRef<DialogRect>(rect);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    function onResize() {
      setPhone(phoneLayout());
      setRect((current) => clampDialogRect(current));
    }
    setRect((current) => clampDialogRect(current));
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [onClose]);

  function remember(next: DialogRect) {
    const clamped = clampDialogRect(next);
    setRect(clamped);
    writeDialogRect(clamped, storageKey);
  }

  function onHeaderPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (phone || expanded) return;
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    drag.current = { kind: "move", startX: event.clientX, startY: event.clientY, rect };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* happy-dom */
    }
  }

  function onResizePointerDown(edge: ResizeEdge, event: ReactPointerEvent<HTMLButtonElement>) {
    if (phone || expanded) return;
    event.preventDefault();
    event.stopPropagation();
    const height = sized ? rect.height : event.currentTarget.parentElement?.offsetHeight || rect.height;
    drag.current = { kind: "resize", edge, startX: event.clientX, startY: event.clientY, rect: { ...rect, height } };
    setRect({ ...rect, height });
    setSized(true);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* happy-dom */
    }
  }

  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.startX;
    const dy = event.clientY - drag.current.startY;
    if (drag.current.kind === "move") remember(moveDialogRect(drag.current.rect, dx, dy));
    else remember(resizeDialogRect(drag.current.rect, drag.current.edge, dx, dy));
  }

  function onPointerUp() {
    drag.current = null;
  }

  function toggleExpanded() {
    if (expanded) {
      setExpanded(false);
      remember(restore.current);
      return;
    }
    restore.current = rect;
    setExpanded(true);
  }

  const floating = !phone && !expanded;
  const style = floating
    ? { left: rect.x, top: rect.y, width: rect.width, ...(sized ? { height: rect.height } : { maxHeight: rect.height }) }
    : undefined;

  return (
    <div className="folio-dialog-backdrop" onClick={onClose}>
      <div
        className={`folio-dialog card${wide ? " folio-dialog-wide" : ""}${expanded ? " folio-dialog-full" : ""}${phone ? " folio-dialog-phone" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={style}
        onClick={(event) => event.stopPropagation()}
      >
        {floating
          ? EDGES.map((edge) => (
              <button
                key={edge}
                type="button"
                className={`folio-dialog-resize folio-dialog-resize-${edge}`}
                aria-label={`Resize ${edge}`}
                onPointerDown={(event) => onResizePointerDown(edge, event)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              />
            ))
          : null}
        <div
          className="meta-row folio-dialog-head"
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
            {title}
          </div>
          <CardActions>
            {phone ? null : (
              <ActionButton action={expanded ? "restore" : "expand"} label={expanded ? "Restore" : "Expand"} onClick={toggleExpanded} />
            )}
            <ActionButton action="close" label="Close" onClick={onClose} />
          </CardActions>
        </div>
        <div className="folio-dialog-body">{children}</div>
        {footer ? <div className="folio-dialog-foot">{footer}</div> : null}
      </div>
    </div>
  );
}
