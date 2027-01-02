import { useMemo, useState } from "react";
import { filterRows } from "@tollbooth-dpyc/web";
import { TableFilter, TableShell, tourTarget, useAppShell } from "@tollbooth-dpyc/web/react";
import { ActionButton } from "../components/ActionButton.tsx";
import { DecisionModal, URGENCY, decisionStatus } from "../components/DecisionModal.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { useLens } from "../lens.tsx";
import { truncateNpub } from "../lib/documentSign.ts";
import { everyPage, listDecisions, listPeople, type LiveDecision } from "../lib/mcp.ts";
import { TABLE_FILTER, TABLE_SHELL } from "../lib/tableUi.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useFolioTour } from "../lib/useFolioTour.ts";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";

const STATUSES = ["Draft", "Waiting", "Approved", "Declined", "Deferred", "Answered", "Withdrawn"];

export default function Decisions() {
  const { scope, crossOffice, offices, officeRole } = useOffice();
  const { lens } = useLens();
  const { session } = useAppShell();
  const ready = session.signedIn;
  const folio = useFolioLoad(ready, `decisions:${scope}`, () => everyPage((offset) => listDecisions(scope, { limit: 100, offset })));
  const people = useFolioLoad(ready, `decision-people:${scope}`, () => everyPage((offset) => listPeople(scope, "", { limit: 100, offset })));
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<LiveDecision | "new" | null>(null);

  const me = session.npub ?? "";
  const names = useMemo(
    () => new Map((people.data ?? []).flatMap((row) => [row.rolodex_id, row.staff_id].filter(Boolean).map((id) => [id, row.name] as const))),
    [people.data],
  );
  const nameOf = (row: LiveDecision) => names.get(row.decider_id ?? "") ?? (row.decider_npub === me ? "You" : truncateNpub(row.decider_npub));
  const rows = filterRows(
    (folio.data ?? []).filter((row) => !status || decisionStatus(row) === status),
    { search: query },
    { text: (row) => `${row.title} ${nameOf(row)}` },
  );
  const writable = offices.filter((office) => canManageMembers(officeRole(office.id)));
  const fileIn = scope === "all" ? writable[0]?.id ?? "" : writable.some((office) => office.id === scope) ? scope : "";
  const filtered = Boolean(status || query);
  useFolioTour("decisions", Boolean(folio.data));

  return (
    <div className="page stack" data-lens={lens}>
      <PageHeader
        title="Decisions"
        action={fileIn ? <ActionButton action="add" accent {...tourTarget("decisions.add")} onClick={() => setOpen("new")}>New decision</ActionButton> : undefined}
      />
      {folio.failed ? (
        <FolioGhost lens={lens} banner={<FolioNotice fault={folio.fault} onRetry={folio.retry} />} />
      ) : ready && !folio.data ? (
        <FolioGhost lens={lens} />
      ) : folio.data ? (
        <section className="stack" aria-label="Decisions">
          <TableFilter
            search={{ value: query, onSearch: setQuery, placeholder: "Filter", label: "Filter decisions" }}
            onClear={() => { setQuery(""); setStatus(""); }}
            classNames={TABLE_FILTER}
          />
          <div className="nav-row wrap-row" role="group" aria-label="Status" {...tourTarget("decisions.status")}>
            {["", ...STATUSES].map((value) => (
              <button key={value} type="button" aria-pressed={status === value} className={status === value ? "chip chip-on" : "chip"} onClick={() => setStatus(value)}>
                {value || "All"}
              </button>
            ))}
          </div>
          {rows.length === 0 ? (
            <EmptyState
              scene="falconer"
              title={filtered ? "No decisions match." : "No decisions on this folio yet."}
              action={fileIn && !filtered ? { label: "New decision", onClick: () => setOpen("new") } : undefined}
            />
          ) : (
            <TableShell classNames={TABLE_SHELL}>
              <thead {...tourTarget("decisions.list")}>
                <tr>
                  {crossOffice ? <th>Office</th> : null}
                  <th>Decision</th>
                  <th>Who decides</th>
                  <th>Status</th>
                  <th>Urgency</th>
                  <th className="num">Asked</th>
                  <th className="num">Due</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    {crossOffice ? <td><OfficeBadge officeId={row.office_id} /></td> : null}
                    <td style={{ whiteSpace: "normal" }}>
                      <button type="button" className="linkish" onClick={() => setOpen(row)}>{row.title}</button>
                    </td>
                    <td>{nameOf(row)}</td>
                    <td>{decisionStatus(row)}</td>
                    <td>{URGENCY[row.urgency ?? ""] ?? "—"}</td>
                    <td className="num">{row.requested_at?.slice(0, 10) || "—"}</td>
                    <td className="num">{row.due || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
          )}
        </section>
      ) : null}
      {open ? (
        <DecisionModal
          key={open === "new" ? "new" : open.id}
          row={open === "new" ? undefined : open}
          officeId={fileIn}
          npub={me}
          nameOf={nameOf}
          onChanged={folio.retry}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}
