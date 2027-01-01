import type { ReactNode } from "react";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { folioFailureMessage } from "../lib/mcp.ts";

/** Asks before a record is deleted, and says what goes with it. */
export function DeleteDialog({ noun, name, children, onDelete, onClose }: {
  /** What it is, in a word: "file", "expense". */
  noun: string;
  name: string;
  /** What else the delete does. Left out, it warns that there is no undo. */
  children?: ReactNode;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      title={`Delete this ${noun}?`}
      confirmLabel={`Delete ${noun}`}
      onClose={onClose}
      onConfirm={async () => {
        await onDelete().catch((err) => {
          throw new Error(folioFailureMessage(err, `The ${noun} could not be deleted.`));
        });
      }}
    >
      <p>“{name}” will be deleted. {children ?? "This can’t be undone."}</p>
    </ConfirmDialog>
  );
}
