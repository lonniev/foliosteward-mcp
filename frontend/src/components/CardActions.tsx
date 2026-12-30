import type { ReactNode } from "react";

/** Right-aligns the action buttons in a card or row. */
export function CardActions({ children }: { children: ReactNode }) {
  return <div className="card-actions">{children}</div>;
}
