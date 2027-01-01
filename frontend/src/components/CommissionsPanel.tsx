import { commissionForAssetHref, type FolioKind } from "../lib/deepLinks.ts";
import { FolioError, listCommissions } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState } from "./FolioNotice.tsx";
import { PeerConnect } from "./PeerConnect.tsx";

/** Commission work opens CommissionMarket with the folio ref. Lists TaskBooth tasks for that ref. */
export function CommissionsPanel({
  officeId,
  kind,
  id,
  name,
  preloaded,
}: {
  officeId: string;
  kind: Extract<FolioKind, "property" | "asset">;
  id: string;
  name: string;
  preloaded?: Awaited<ReturnType<typeof listCommissions>> | null;
}) {
  const { session } = useAppShell();
  const fetched = useFolioLoad(session.signedIn && preloaded === undefined, `commissions-panel:${officeId}:${kind}:${id}`, () => listCommissions(officeId, kind, id));
  const load = preloaded !== undefined
    ? { data: preloaded, failed: false, fault: null, loading: false, retry: () => undefined }
    : fetched;
  const href = commissionForAssetHref({
    officeId,
    kind,
    id,
    title: kind === "property" ? `Work at ${name}` : `Work on ${name}`,
  });
  return (
    <section aria-label="Commissions" className="stack" style={{ marginTop: "0.7rem" }}>
      <div className="meta-row">
        <div className="kicker">Commissions</div>
        <a className="chip" href={href} target="_blank" rel="noreferrer">
          Commission work
        </a>
      </div>
      {load.loading ? <p className="muted">Reading commissions…</p> : null}
      {load.failed ? (
        load.fault === "refused" ? (
          <PeerConnect peer="taskbooth" onConnected={load.retry} />
        ) : (
          <p className="muted">TaskBooth is not available. Try later.</p>
        )
      ) : null}
      {load.data && (load.data.rows ?? []).length === 0 ? (
        <EmptyState scene="falconer" title="No commissions for this record yet." />
      ) : null}
      {(load.data?.rows ?? []).map((row) => (
        <div key={row.task_id || row.id || row.title} className="meta-row">
          <span>{row.title || "Commission"}</span>
          <span className="muted">{row.status || ""}</span>
        </div>
      ))}
    </section>
  );
}

export function commissionsDown(err: unknown): boolean {
  return err instanceof FolioError;
}
