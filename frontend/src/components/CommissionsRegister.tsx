import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { clampPage } from "@tollbooth-dpyc/web";
import { InfoTip, PageControls, TableShell, tourTarget, useAppShell } from "@tollbooth-dpyc/web/react";
import { ActionButton } from "./ActionButton.tsx";
import { CardActions } from "./CardActions.tsx";
import { EmptyState, FolioNotice } from "./FolioNotice.tsx";
import { FolioGhost } from "./FolioGhost.tsx";
import { MarketFault } from "./MarketFault.tsx";
import { RelateCommission } from "./RelateCommission.tsx";
import { newCommissionHref } from "../lib/deepLinks.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { folioPageHref, readFolioAddress } from "../lib/folioLinks.ts";
import { commissionStanding, listCommissions, type CommissionRow } from "../lib/mcp.ts";
import { PAGE_CONTROLS, TABLE_SHELL, pageFromOffset } from "../lib/tableUi.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";

const PAGE_SIZE = 20;

function whoIsOn(row: CommissionRow): string {
  const names = (row.people ?? []).map((person) => person.name).join(", ");
  return names || (row.invited ? `${row.invited} invited` : "—");
}

/** The commissions this office has let: what each is, for what, who is on it, and its CommissionMarket page. */
export function CommissionsRegister({ scope, officeId }: {
  scope: string;
  /** The office a new one is filed in. */
  officeId: string;
}) {
  const { session } = useAppShell();
  const { crossOffice, officeRole } = useOffice();
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<CommissionRow | "new" | null>(null);
  const load = useFolioLoad(session.signedIn, `commissions:${scope}:${offset}`, () => listCommissions(scope, { limit: PAGE_SIZE, offset }));
  const mayWrite = (office: string) => Boolean(office) && canManageMembers(officeRole(office));
  useEffect(() => { setOffset(0); }, [scope]);
  useEffect(() => {
    if (load.data) rememberSectionCount("commissions", load.data.total);
  }, [load.data]);

  useFolioTour("commissions", Boolean(load.data));

  if (load.failed) return <FolioGhost lens="steward" banner={<FolioNotice fault={load.fault} onRetry={load.retry} />} />;
  if (!load.data) return <FolioGhost lens="steward" />;
  const { rows, total } = load.data;

  return (
    <section className="stack" aria-label="Commissions">
      <div className="meta-row">
        <p className="muted" {...tourTarget("commissions.about")}>
          Work you hire out. CommissionMarket runs it; the folio keeps track.
          <InfoTip
            label="How a commission gets here"
            text="New commission opens CommissionMarket, and what you post there lists itself here. So does one you start from an asset, a property, or a Task. To add any other, choose Relate and paste its CommissionMarket link."
          />
        </p>
        {mayWrite(officeId) ? (
          <CardActions>
            <ActionButton action="relate" {...tourTarget("commissions.add")} onClick={() => setOpen("new")}>Relate</ActionButton>
            <a className="chip chip-accent" href={newCommissionHref(officeId)} target="_blank" rel="noreferrer">
              New commission
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          </CardActions>
        ) : null}
      </div>
      <MarketFault code={load.data.market_error_code} onConnected={load.retry} />
      {rows.length === 0 ? (
        <EmptyState scene="falconer" title="Nothing commissioned yet." />
      ) : (
        <TableShell classNames={TABLE_SHELL}>
          <thead>
            <tr>
              {crossOffice ? <th>Office</th> : null}
              <th>Commission</th>
              <th>For</th>
              <th>Who</th>
              <th className="num">Created</th>
              <th className="num">Due</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const place = readFolioAddress(row.subject_ref);
              const href = place ? folioPageHref(place) : "";
              return (
                <tr key={`${row.office_id}/${row.task_id}`}>
                  {crossOffice ? <td><OfficeBadge officeId={row.office_id} /></td> : null}
                  <td style={{ whiteSpace: "normal" }}>
                    <a href={row.href} target="_blank" rel="noreferrer" title="Open in CommissionMarket">
                      {row.title}{"\u00a0"}<ExternalLink className="link-out" size={13} aria-hidden="true" />
                    </a>
                  </td>
                  <td>{href && row.subject ? <Link to={href}>{row.subject}</Link> : row.subject || "—"}</td>
                  <td style={{ whiteSpace: "normal" }}>{whoIsOn(row)}</td>
                  <td className="num">{row.created_on || "—"}</td>
                  <td className="num">{row.due || "—"}</td>
                  <td>{commissionStanding(row.status) || "—"}</td>
                  <td>
                    {mayWrite(row.office_id) ? (
                      <CardActions>
                        <ActionButton action="edit" label="Edit" aria-label={`Edit ${row.title}`} onClick={() => setOpen(row)} />
                      </CardActions>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableShell>
      )}
      <PageControls
        page={clampPage(pageFromOffset(offset, PAGE_SIZE), total, PAGE_SIZE)}
        pageSize={PAGE_SIZE}
        total={total}
        onPage={(next) => setOffset(next * PAGE_SIZE)}
        hideSinglePage
        classNames={PAGE_CONTROLS}
      />
      {open ? (
        <RelateCommission
          officeId={open === "new" ? officeId : open.office_id}
          row={open === "new" ? undefined : open}
          marketUnread={Boolean(load.data.market_error_code)}
          onSaved={load.retry}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </section>
  );
}
