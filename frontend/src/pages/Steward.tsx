import { useEffect, useMemo, useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import {
  type Dispatch,
  type DispatchStatus,
  type OfficeId,
  type StaffMember,
  type StaffStatus,
} from "../data/folio.ts";
import { newId } from "../data/store.ts";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { PublicRecordsFlow } from "../components/PublicRecordsFlow.tsx";
import { PropertyCard } from "../components/PropertyCard.tsx";
import type { ParcelCandidate, SavedParcelProperty } from "../data/parcels.ts";
import { folioSubjectRef, listAssets, listDispatches, listProperties, listStaff as listLiveStaff, listWorkOrders, savedPropertyFromLive } from "../lib/mcp.ts";
import { CommissionMarketCard, PurserCard, type CommissionTarget } from "../components/CompositionCards.tsx";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { ManualPropertyForm } from "../components/ManualPropertyForm.tsx";
import { ConnectedServices } from "../components/ConnectedServices.tsx";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import { CardActions } from "../components/CardActions.tsx";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";
import { SopsPanel } from "../components/SopsPanel.tsx";
import { BudgetsPanel } from "../components/BudgetsPanel.tsx";
import { AttachmentsPanel } from "../components/AttachmentsPanel.tsx";
import { folioRecordRef } from "../lib/mcp.ts";

const PRIORITIES = ["All", "High", "Medium", "Low"] as const;
const STATUSES = ["All", "Open", "Booked", "Waiting"] as const;
const STATUS_LABELS: Record<string, string> = { Dispatched: "Assigned" };
const statusLabel = (status: string) => STATUS_LABELS[status] ?? status;
const DISPATCH_STATUSES: DispatchStatus[] = ["Queued", "Dispatched", "In Progress", "Done"];
export default function Steward({ hideHeader = false }: { hideHeader?: boolean }) {
  const { matches, scope, crossOffice, offices, officeRole } = useOffice();
  const { session } = useAppShell();
  const [adding, setAdding] = useState(false);
  const [savedNote, setSavedNote] = useState("");
  const [prefill, setPrefill] = useState<ParcelCandidate | null>(null);
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("All");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [query, setQuery] = useState("");
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [dispatches, setDispatches] = useState<Dispatch[]>([]);
  const [dispatchDraft, setDispatchDraft] = useState<Dispatch | null>(null);
  const [savedProperties, setSavedProperties] = useState<SavedParcelProperty[]>([]);
  const rememberProperty = (row: SavedParcelProperty) =>
    setSavedProperties((current) =>
      current.some((item) => item.id === row.id) ? current.map((item) => (item.id === row.id ? row : item)) : [row, ...current],
    );
  const folio = useFolioLoad(session.signedIn, scope, async () => {
    const officeId = scope === "all" ? "all" : scope;
    const [orders, staffPage, dispatchPage, propertyPage, assetPage] = await Promise.all([
      listWorkOrders(officeId),
      listLiveStaff(officeId),
      listDispatches(officeId),
      listProperties(officeId),
      listAssets(officeId),
    ]);
    return {
      assets: assetPage.rows.map((row) => ({ id: row.id, officeId: row.office_id, name: row.name })),
      properties: propertyPage.rows.map(savedPropertyFromLive),
      queue: orders.rows.map((row) => ({
        id: row.id,
        officeId: row.office_id,
        asset: row.asset || "",
        task: row.task,
        priority: ((row.priority || "medium").replace(/^./, (c) => c.toUpperCase()) as "High" | "Medium" | "Low"),
        assignee: row.assignee || "",
        due: row.due || "",
        status: row.status === "booked" ? "Booked" : row.status === "waiting" ? "Waiting" : "Open",
      })),
      staff: staffPage.rows.map((row) => ({
        id: row.id,
        officeId: row.office_id,
        name: row.name,
        role: row.role || "",
        npub: row.npub,
        status: (row.status === "dispatched" ? "Dispatched" : row.status === "off_duty" ? "Off-duty" : "Available") as StaffStatus,
        notes: row.notes,
        customFields: row.custom_fields ?? [],
      })),
      dispatches: dispatchPage.rows.map((row) => ({
        id: row.id,
        officeId: row.office_id,
        title: row.title,
        estate: row.estate || "",
        staffId: row.staff_id,
        status: (row.status === "in_progress"
          ? "In Progress"
          : row.status === "dispatched"
            ? "Dispatched"
            : row.status === "done"
              ? "Done"
              : "Queued") as DispatchStatus,
        due: row.due || "",
      })),
    };
  });

  useEffect(() => {
    if (!folio.data) {
      setStaff([]);
      setDispatches([]);
      setSavedProperties([]);
      return;
    }
    setStaff(folio.data.staff);
    setDispatches(folio.data.dispatches);
    setSavedProperties(folio.data.properties);
  }, [folio.data]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (folio.data?.queue ?? []).filter((item) => {
      if (!matches(item.officeId)) return false;
      if (priority !== "All" && item.priority !== priority) return false;
      if (status !== "All" && item.status !== status) return false;
      if (!q) return true;
      return `${item.asset} ${item.task} ${item.assignee}`.toLowerCase().includes(q);
    });
  }, [priority, status, query, matches, folio.data]);

  const visibleStaff = staff.filter((row) => matches(row.officeId) || crossOffice);
  const visibleDispatches = dispatches.filter((row) => matches(row.officeId));
  const commissionTargets: CommissionTarget[] = [
    ...(folio.data?.assets ?? [])
      .filter((row) => matches(row.officeId))
      .map((row) => ({ officeId: row.officeId, kind: "asset" as const, id: row.id, name: row.name, title: "Work on " + row.name })),
    ...savedProperties
      .filter((row) => matches(row.officeId))
      .map((row) => ({ officeId: row.officeId, kind: "property" as const, id: row.id, name: row.name, title: "Work at " + row.name })),
    ...(folio.data?.queue ?? [])
      .filter((item) => matches(item.officeId))
      .map((item) => ({
      officeId: item.officeId,
      kind: "work_order" as const,
      id: item.id,
      name: item.asset ? item.task + " (" + item.asset + ")" : item.task,
      title: item.task,
    })),
  ];
  const defaultOffice: OfficeId = scope === "all" ? (offices[0]?.id ?? "") : scope;

  function persistStaff(next: StaffMember[]) {
    setStaff(next);
  }

  function persistDispatches(next: Dispatch[]) {
    setDispatches(next);
  }

  function startDispatch() {
    setDispatchDraft({
      id: newId("dp"),
      officeId: defaultOffice,
      title: "",
      estate: "",
      staffId: staff.find((row) => row.officeId === defaultOffice)?.id ?? staff[0]?.id ?? "",
      status: "Queued",
      due: "",
    });
  }

  function saveDispatchDraft() {
    if (!dispatchDraft) return;
    const title = dispatchDraft.title.trim();
    if (!title || !dispatchDraft.staffId) return;
    const cleaned = { ...dispatchDraft, title, estate: dispatchDraft.estate.trim() };
    const exists = dispatches.some((row) => row.id === cleaned.id);
    persistDispatches(exists ? dispatches.map((row) => (row.id === cleaned.id ? cleaned : row)) : [cleaned, ...dispatches]);
    persistStaff(staff.map((row) => (row.id === cleaned.staffId && cleaned.status !== "Done" ? { ...row, status: "Dispatched" } : row)));
    setDispatchDraft(null);
  }

  function setDispatchStatus(id: string, next: DispatchStatus) {
    persistDispatches(dispatches.map((row) => (row.id === id ? { ...row, status: next } : row)));
  }

  return (
    <div className={hideHeader ? "stack" : "page stack"}>
      <div>
        {hideHeader ? null : <PageHeader title="Folio" />}
        {folio.failed ? <FolioNotice fault={folio.fault} onRetry={folio.retry} /> : null}
      </div>

      {folio.failed ? null : (
        <>
          <section className="stack" aria-label="Properties">
            <div className="meta-row">
              <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
                Properties
              </h2>
              <CardActions>
                <button type="button" className="chip chip-accent" onClick={() => { setAdding(true); setSavedNote(""); }}>
                  Add a property
                </button>
              </CardActions>
            </div>
            {adding || prefill ? (
              <>
                <ManualPropertyForm
                  prefill={prefill}
                  onCancel={() => {
                    setAdding(false);
                    setPrefill(null);
                  }}
                  onSaved={(row) => {
                    setPrefill(null);
                    setAdding(false);
                    rememberProperty(row);
                    setSavedNote(`Saved ${row.name}.`);
                  }}
                />
                <PublicRecordsFlow onPrefill={(candidate) => { setPrefill(candidate); setAdding(true); }} onSaved={rememberProperty} />
              </>
            ) : null}
            {savedNote ? <p className="muted" role="status">{savedNote}</p> : null}
            {savedProperties.filter((row) => matches(row.officeId)).length === 0 && folio.data ? (
              <EmptyState scene="manor" title="No saved properties yet." />
            ) : null}
            {savedProperties.filter((row) => matches(row.officeId)).map((row) => (
              <PropertyCard key={row.id} row={row} canLocate={canManageMembers(officeRole(row.officeId))} onChange={rememberProperty} />
            ))}
          </section>

          <section className="stack" aria-label="Assets">
            <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
              Assets
            </h2>
            {(folio.data?.assets ?? []).filter((row) => matches(row.officeId)).length === 0 && folio.data ? (
              <EmptyState scene="yacht" title="No assets on this folio yet." />
            ) : (
              <ul className="stack" style={{ margin: 0, padding: 0, listStyle: "none" }}>
                {(folio.data?.assets ?? [])
                  .filter((row) => matches(row.officeId))
                  .map((row) => (
                    <li key={row.id} className="card" style={{ padding: "0.9rem" }}>
                      <div className="meta-row">
                        <strong>{row.name}</strong>
                        <OfficeBadge officeId={row.officeId} />
                      </div>
                      <AttachmentsPanel
                        officeId={row.officeId}
                        subjectRef={folioRecordRef(row.officeId, "asset", row.id)}
                        kind="asset"
                        name={row.name}
                        canWrite={canManageMembers(officeRole(row.officeId))}
                      />
                    </li>
                  ))}
              </ul>
            )}
          </section>
        </>
      )}

      {folio.failed ? null : (
        <>
          <section className="card" style={{ padding: "0.9rem" }}>
            <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
              Work orders
            </h2>
            <div className="nav-row wrap-row" style={{ marginBottom: "0.7rem" }}>
              <input
                className="field"
                style={{ maxWidth: "16rem" }}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter"
                aria-label="Filter queue"
              />
              {PRIORITIES.map((p) => (
                <button key={p} type="button" className={priority === p ? "chip chip-on" : "chip"} onClick={() => setPriority(p)}>
                  {p}
                </button>
              ))}
              {STATUSES.map((s) => (
                <button key={s} type="button" className={status === s ? "chip chip-on" : "chip"} onClick={() => setStatus(s)}>
                  {s}
                </button>
              ))}
            </div>
            {rows.length === 0 && folio.data ? (
              <EmptyState scene="oak" title="No work orders on this folio yet." />
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      {crossOffice ? <th>Office</th> : null}
                      <th>Asset</th>
                      <th>Task</th>
                      <th>Priority</th>
                      <th>Assignee</th>
                      <th className="num">Due</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((item) => (
                      <tr key={item.id}>
                        {crossOffice ? (
                          <td>
                            <OfficeBadge officeId={item.officeId} />
                          </td>
                        ) : null}
                        <td>{item.asset}</td>
                        <td>{item.task}</td>
                        <td>{item.priority}</td>
                        <td>{item.assignee}</td>
                        <td className="num">{item.due}</td>
                        <td>{item.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {rows.map((item) => (
              <article key={`${item.id}-files`} className="card" style={{ padding: "0.9rem", marginTop: "0.7rem" }} aria-label={item.task}>
                <div className="meta-row">
                  <strong>{item.task}</strong>
                  <span className="muted">{item.status}</span>
                </div>
                <AttachmentsPanel
                  officeId={item.officeId}
                  subjectRef={folioRecordRef(item.officeId, "work_order", item.id)}
                  kind="work_order"
                  name={item.task}
                  canWrite={canManageMembers(officeRole(item.officeId))}
                />
              </article>
            ))}
          </section>

          <SopsPanel
            officeId={scope}
            canWrite={canManageMembers(officeRole(scope === "all" ? defaultOffice : scope))}
            subjects={[
              ...savedProperties
                .filter((row) => matches(row.officeId))
                .map((row) => ({ ref: folioSubjectRef(row.officeId, "property", row.id), label: row.name })),
              ...(folio.data?.assets ?? [])
                .filter((row) => matches(row.officeId))
                .map((row) => ({ ref: folioSubjectRef(row.officeId, "asset", row.id), label: row.name })),
            ]}
          />

          <BudgetsPanel
            officeId={scope}
            canWrite={canManageMembers(officeRole(scope === "all" ? defaultOffice : scope))}
          />

          <section className="card" style={{ padding: "0.9rem" }}>
            <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
              Upcoming Renewals & Warranties
            </h2>
            <EmptyState scene="yacht" title="Renewals and warranties are not on this folio yet." />
          </section>

          <div className="two">
            <CommissionMarketCard targets={commissionTargets} loaded={folio.data != null} />
            <PurserCard crew={visibleStaff} loaded={folio.data != null} />
          </div>

          <section className="card" style={{ padding: "0.9rem" }}>
            <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
              <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
                Assignments
                <InfoTip label="About assignments" text="An assignment is a task given to one member of the Steward's Crew, with its estate, status, and due date." />
              </h2>
              <CardActions>
                <button type="button" className="chip chip-accent" onClick={startDispatch}>
                  New assignment
                </button>
              </CardActions>
            </div>
            {dispatchDraft ? (
              <div className="form-card" aria-label={dispatches.some((row) => row.id === dispatchDraft.id) ? "Edit assignment" : "New assignment"}>
                <div className="form-grid">
                  <label className="form-span">
                    Task
                    <input className="field" value={dispatchDraft.title} onChange={(e) => setDispatchDraft({ ...dispatchDraft, title: e.target.value })} />
                  </label>
                  <label>
                    Estate
                    <input className="field" value={dispatchDraft.estate} onChange={(e) => setDispatchDraft({ ...dispatchDraft, estate: e.target.value })} />
                  </label>
                  <label>
                    Staff
                    <select className="field" value={dispatchDraft.staffId} onChange={(e) => setDispatchDraft({ ...dispatchDraft, staffId: e.target.value })}>
                      {staff.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Status
                    <select className="field" value={dispatchDraft.status} onChange={(e) => setDispatchDraft({ ...dispatchDraft, status: e.target.value as DispatchStatus })}>
                      {DISPATCH_STATUSES.map((s) => (
                        <option key={s} value={s}>{statusLabel(s)}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Due
                    <input className="field" type="date" value={dispatchDraft.due} onChange={(e) => setDispatchDraft({ ...dispatchDraft, due: e.target.value })} />
                  </label>
                </div>
                <div className="card-actions" style={{ marginTop: "0.7rem" }}>
                  <button type="button" className="chip chip-accent" onClick={saveDispatchDraft}>
                    Save
                  </button>
                  <button type="button" className="chip" onClick={() => setDispatchDraft(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
            {visibleDispatches.length === 0 && folio.data ? (
              <EmptyState scene="jet" title="No assignments on this folio yet." action={{ label: "New assignment", onClick: startDispatch }} />
            ) : (
              <div className="table-wrap">
                <table className="data data-compact">
                  <thead>
                    <tr>
                      {crossOffice ? <th>Office</th> : null}
                      <th>Task</th>
                      <th>Estate</th>
                      <th>Staff</th>
                      <th>Status</th>
                      <th className="num">Due</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleDispatches.map((row) => (
                      <tr key={row.id}>
                        {crossOffice ? (
                          <td>
                            <OfficeBadge officeId={row.officeId} />
                          </td>
                        ) : null}
                        <td style={{ whiteSpace: "normal" }}>{row.title}</td>
                        <td>{row.estate}</td>
                        <td>{staff.find((member) => member.id === row.staffId)?.name ?? row.staffId}</td>
                        <td>
                          <select className="field" aria-label={`Status ${row.title}`} value={row.status} onChange={(e) => setDispatchStatus(row.id, e.target.value as DispatchStatus)}>
                            {DISPATCH_STATUSES.map((s) => (
                              <option key={s} value={s}>{statusLabel(s)}</option>
                            ))}
                          </select>
                        </td>
                        <td className="num">{row.due || "—"}</td>
                        <td>
                          <button type="button" className="chip" onClick={() => setDispatchDraft({ ...row })}>
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <ConnectedServices />
        </>
      )}
    </div>
  );
}
