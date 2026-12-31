import type { ReactNode } from "react";
import { FolioDialog } from "./FolioDialog.tsx";

export function FolioModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <FolioDialog title={title} onClose={onClose} storageKey={`foliosteward:dialog-rect:${title}`}>
      {children}
    </FolioDialog>
  );
}
