import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import { ActionButton } from "./ActionButton.tsx";
import { CardActions } from "./CardActions.tsx";
import { EmptyState } from "./FolioNotice.tsx";
import { MarketFault } from "./MarketFault.tsx";
import { RelateCommission } from "./RelateCommission.tsx";
import { commissionForAssetHref, folioRef, type FolioKind } from "../lib/deepLinks.ts";
import { commissionStanding, listCommissions } from "../lib/mcp.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { canManageMembers, useOffice } from "../office.tsx";

/** One property's or asset's commissions, each a link to its CommissionMarket page. */
export function CommissionsPanel({
  officeId,
  kind,
  id,
  name,
}: {
  officeId: string;
  kind: Extract<FolioKind, "property" | "asset">;
  id: string;
  name: string;
}) {
  const { session } = useAppShell();
  const { officeRole } = useOffice();
  const [relating, setRelating] = useState(false);
  const load = useFolioLoad(session.signedIn, `commissions-panel:${officeId}:${kind}:${id}`, () => listCommissions(officeId, { kind, record_id: id }));
  const href = commissionForAssetHref({
    officeId,
    kind,
    id,
    title: kind === "property" ? `Work at ${name}` : `Work on ${name}`,
  });
  const rows = load.data?.rows ?? [];
  return (
    <section aria-label="Commissions" className="stack" style={{ marginTop: "0.7rem" }}>
      <div className="meta-row">
        <div className="kicker">Commissions</div>
        <CardActions>
          {canManageMembers(officeRole(officeId)) ? <ActionButton action="relate" onClick={() => setRelating(true)}>Relate</ActionButton> : null}
          <a className="chip" href={href} target="_blank" rel="noreferrer">
            Commission work
            <ExternalLink size={14} aria-hidden="true" />
          </a>
        </CardActions>
      </div>
      {load.loading ? <p className="muted">Reading commissions…</p> : null}
      {load.failed ? <p className="muted">{load.message}</p> : null}
      <MarketFault code={load.data?.market_error_code} onConnected={load.retry} />
      {load.data && !load.data.market_error_code && rows.length === 0 ? (
        <EmptyState scene="falconer" title="No commissions for this record yet." />
      ) : null}
      {rows.map((row) => (
        <div key={row.task_id} className="meta-row">
          <a href={row.href} target="_blank" rel="noreferrer">{row.title || "Commission"}</a>
          <span className="muted">{[commissionStanding(row.status), row.due ? `due ${row.due}` : ""].filter(Boolean).join(", ")}</span>
        </div>
      ))}
      {relating ? (
        <RelateCommission
          officeId={officeId}
          subject={{ ref: folioRef(officeId, kind, id), name }}
          marketUnread={Boolean(load.data?.market_error_code)}
          onSaved={load.retry}
          onClose={() => setRelating(false)}
        />
      ) : null}
    </section>
  );
}
