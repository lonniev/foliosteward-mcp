import type { ReactNode } from "react";

/** One compact title. The heading matches the nav label for that page. */
export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="meta-row">
      <h1 className="display" style={{ fontSize: "1.45rem", margin: 0 }}>
        {title}
      </h1>
      {action ?? null}
    </div>
  );
}
