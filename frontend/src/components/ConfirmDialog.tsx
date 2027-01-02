import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useHoldTour } from "../lib/useFolioTour.ts";
import { ActionButton } from "./ActionButton.tsx";

/**
 * A question to answer before something is saved. The browser's own modal dialog holds the
 * focus and closes on Escape. It stays open, and says why, when the action fails.
 */
export function ConfirmDialog({ title, confirmLabel, children, onConfirm, onClose }: {
  title: string;
  confirmLabel: string;
  children: ReactNode;
  /** Throw an Error whose message the reader should see to keep the dialog open. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  useHoldTour();
  const box = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const words = useId();
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState("");
  useEffect(() => {
    const dialog = box.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function confirm() {
    setBusy(true);
    setFault("");
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setFault((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={box}
      className="confirm-dialog card"
      aria-labelledby={heading}
      aria-describedby={words}
      // Escape answers this question only, not the dialog it was asked from.
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    >
      <h2 id={heading} className="display">{title}</h2>
      <div id={words}>{children}</div>
      {fault ? <p role="alert">{fault}</p> : null}
      <div className="card-actions">
        <ActionButton action="close" autoFocus disabled={busy} onClick={onClose}>Cancel</ActionButton>
        <button type="button" className="chip chip-accent" disabled={busy} onClick={() => void confirm()}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}
