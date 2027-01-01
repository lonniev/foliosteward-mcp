import { ConfirmDialog } from "./ConfirmDialog.tsx";
import { folioFailureMessage, type LiveDocument } from "../lib/mcp.ts";
import { removeVaultFile } from "../lib/vault.ts";

/** Asks before a file leaves the Vault, because nothing brings it back. */
export function DeleteFileDialog({ file, onDeleted, onClose }: {
  file: LiveDocument;
  onDeleted: () => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      title="Delete this file?"
      confirmLabel="Delete file"
      onClose={onClose}
      onConfirm={async () => {
        await removeVaultFile(file).catch((err) => {
          throw new Error(folioFailureMessage(err, "The file could not be deleted."));
        });
        onDeleted();
      }}
    >
      <p>“{file.title || file.filename}” will be removed from the Vault. This can’t be undone.</p>
    </ConfirmDialog>
  );
}
