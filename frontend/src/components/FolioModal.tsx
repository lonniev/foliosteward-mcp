import type { ReactNode } from "react";
import { FolioDialog } from "./FolioDialog.tsx";

export function FolioModal({
  title,
  fit,
  onClose,
  children,
}: {
  title: string;
  /** As tall as its content. */
  fit?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <FolioDialog title={title} fit={fit} onClose={onClose} storageKey={`foliosteward:dialog-rect:${title}`}>
      {children}
    </FolioDialog>
  );
}
