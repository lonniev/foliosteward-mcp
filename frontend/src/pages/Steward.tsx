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
import { FolioGhost } from "../components/FolioGhost.tsx";
import { FolioModal } from "../components/FolioModal.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { PublicRecordsFlow } from "../components/PublicRecordsFlow.tsx";
import { PropertyCard } from "../components/PropertyCard.tsx";
import type { ParcelCandidate, SavedParcelProperty } from "../data/parcels.ts";
import {
  deleteProperty,
  folioSubjectRef,
  listAssets,
  listDispatches,
  listProperties,
  listStaff as listLiveStaff,
  listWorkOrders,
  savedPropertyFromLive,
  type LiveAsset,
} from "../lib/mcp.ts";
import { CommissionMarketCard, PurserCard, type CommissionTarget } from "../components/CompositionCards.tsx";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { ManualPropertyForm } from "../components/ManualPropertyForm.tsx";
import { AssetForm } from "../components/AssetForm.tsx";
import { ConnectedServices } from "../components/ConnectedServices.tsx";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import { CardActions } from "../components/CardActions.tsx";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";
import { SopsPanel } from "../components/SopsPanel.tsx";
import { BudgetsPanel } from "../components/BudgetsPanel.tsx";
import { AttachmentsPanel } from "../components/AttachmentsPanel.tsx";
import { folioRecordRef } from "../lib/mcp.ts";
import { CATEGORY_LABEL, usd } from "../lib/trophy.ts";
import { useLens } from "../lens.tsx";

const PRIORITIES = ["All", "High", "Medium", "Low"] as const;
const STATUSES = ["All", "Open", "Booked", "Waiting"] as const;
const STATUS_LABELS: Record<string, string> = { Dispatched: "Assigned" };
const statusLabel = (status: string) => STATUS_LABELS[status] ?? status;
const DISPATCH_STATUSES: DispatchStatus[] = ["Queued", "Dispatched", "In Progress", "Done"];
const PAGE_SIZE = 20;
const TYPE_CHIPS = ["All", "Property", "house", "yacht", "plane", "auto", "golf", "falconry", "fine_art", "boat", "real_estate"] as const;

type HoldingRow = {
  id: string;
  officeId: string;
  kind: "property" | "asset";
  name: string;
  type: string;
  place: string;
  value: number | null;
  spec: string;
  property?: SavedParcelProperty;
  asset?: LiveAsset;
};

export default function Steward({ hideHeader = false }: { hideHeader?: boolean }) {
  const { matches, scope, crossOffice, offices, officeRole } = useOffice();
  const { session } = useAppShell();
  const { lens } = useLens();
  const [addingProperty, setAddingProperty] = useState(false);
  const [addingAsset, setAddingAsset] = useState(false);
  const [editingProperty, setEditingProperty] = useState<SavedParcelProperty | null>(null);
  const [viewingProperty, setViewingProperty] = useState<SavedParcelProperty | null>(null);
  const [editingAsset, setEditingAsset] = useState<LiveAsset | null>(null);
  const [savedNote, setSavedNote] = useState("");
  const [prefill, setPrefill] = useState<ParcelCandidate | null>(null);
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("All");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [query, setQuery] = useState("");
  const [holdingQuery, setHoldingQuery] = useState("");
  const [holdingType, setHoldingType] = useState<(typeof TYPE_CHIPS)[number]>("All");
  const [holdingOffset, setHoldingOffset] = useState(0);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [dispatches, setDispatches] = useState<Dispatch[]>([]);
  const [dispatchDraft, setDispatchDraft] = useState<Dispatch | null>(null);
  const [savedProperties, setSavedProperties] = useState<SavedParcelProperty[]>([]);
  const [liveAssets, setLiveAssets] = useState<LiveAsset[]>([]);
  const rememberProperty = (row: SavedParcelProperty) =>
    setSavedProperties((current) =>
      current.some((item) => item.id === row.id) ? current.map((item) => (item.id === row.id ? row : item)) : [row, ...current],
    );
  const rememberAsset = (row: LiveAsset) =>
    setLiveAssets((current) =>
      current.some((item) => item.id === row.id) ? current.map((item) => (item.id === row.id ? row : item)) : [row, ...current],
    );

  const folio = useFolioLoad(session.signedIn, `${scope}:${holdingOffset}:${holdingType}`, async () => {
    const officeId = scope === "all" ? "all" : scope;
    const assetCategory = holdingType !== "All" && holdingType !== "Property" ? holdingType : "";
    const skipProperties = holdingType !== "All" && holdingType !== "Property";
    const skipAssets = holdingType === "Property";
    const [orders, staffPage, dispatchPage, propertyPage, assetPage] = await Promise.all([
      listWorkOrders(officeId),
      listLiveStaff(officeId),
      listDispatches(officeId),
      skipProperties ? Promise.resolve({ success: true, total: 0, limit: PAGE_SIZE, offset: holdingOffset, rows: [] }) : listProperties(officeId, { limit: PAGE_SIZE, offset: holdingOffset }),
      skipAssets ? Promise.resolve({ success: true, total: 0, limit: PAGE_SIZE, offset: holdingOffset, rows: [] }) : listAssets(officeId, { limit: PAGE_SIZE, offset: holdingOffset, category: assetCategory }),
    ]);
    return {
      assets: assetPage.rows,
      assetTotal: assetPage.total,
      properties: propertyPage.rows.map(savedPropertyFromLive),
      propertyTotal: propertyPage.total,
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
      setLiveAssets([]);
      return;
    }
    setStaff(folio.data.staff);
    setDispatches(folio.data.dispatches);
    setSavedProperties(folio.data.properties);
    setLiveAssets(folio.data.assets);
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

  const holdings = useMemo(() => {
    const q = holdingQuery.trim().toLowerCase();
    const propertyRows: HoldingRow[] = savedProperties
      .filter((row) => matches(row.officeId))
      .map((row) => ({
        id: row.id,
        officeId: row.officeId,
        kind: "property" as const,
        name: row.name,
        type: "Property",
        place: row.town || row.address || "—",
        value: row.estimated_value_usd ?? row.assessed_total ?? null,
        spec: row.acreage == null ? "—" : String(row.acreage),
        property: row,
      }));
    const assetRows: HoldingRow[] = liveAssets
      .filter((row) => matches(row.office_id))
      .map((row) => ({
        id: row.id,
        officeId: row.office_id,
        kind: "asset" as const,
        name: row.name,
        type: CATEGORY_LABEL[row.category] ?? row.category,
        place: "—",
        value: row.estimated_value_usd ?? null,
        spec: "—",
        asset: row,
      }));
    return [...propertyRows, ...assetRows].filter((row) => {
      if (holdingType === "Property" && row.kind !== "property") return false;
      if (holdingType !== "All" && holdingType !== "Property" && row.asset?.category !== holdingType) return false;
      if (!q) return true;
      return `${row.name} ${row.type} ${row.place}`.toLowerCase().includes(q);
    });
  }, [savedProperties, liveAssets, matches, holdingQuery, holdingType]);

  const holdingTotal = (folio.data?.propertyTotal ?? 0) + (folio.data?.assetTotal ?? 0);
  const pageStart = holdingTotal === 0 ? 0 : holdingOffset + 1;
  const pageEnd = Math.min(holdingOffset + PAGE_SIZE, holdingTotal);

  const visibleStaff = staff.filter((row) => matches(row.officeId) || crossOffice);
  const visibleDispatches = dispatches.filter((row) => matches(row.officeId));
  const commissionTargets: CommissionTarget[] = [
    ...liveAssets
      .filter((row) => matches(row.office_id))
      .map((row) => ({ officeId: row.office_id, kind: "asset" as const, id: row.id, name: row.name, title: "Work on " + row.name })),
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
  const canWrite = canManageMembers(officeRole(scope === "all" ? defaultOffice : scope));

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

  async function removeProperty(row: SavedParcelProperty) {
    await deleteProperty(row.id);
    setSavedProperties((current) => current.filter((item) => item.id !== row.id));
    setEditingProperty(null);
    folio.retry();
  }

  return (
    <div className={hideHeader ? "stack" : "page stack"}>
      <div>
        {hideHeader ? null : <PageHeader title="Folio" />}
        {folio.failed ? <FolioNotice fault={folio.fault} onRetry={folio.retry} /> : null}
      </div>

      {folio.failed ? <FolioGhost lens={lens} /> : (
        <>
          <section className="stack" aria-label="Properties and assets">
            <div className="meta-row">
              <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
                Properties
              </h2>
              <CardActions>
                {canWrite ? (
                  <>
                    <button type="button" className="chip chip-accent" onClick={() => { setAddingProperty(true); setSavedNote(""); }}>
                      Add property
                    </button>
                    <button type="button" className="chip chip-accent" onClick={() => { setAddingAsset(true); setSavedNote(""); }}>
                      Add asset
                    </button>
                  </>
                ) : null}
              </CardActions>
            </div>
            <div className="nav-row wrap-row">
              <input
                className="field"
                style={{ maxWidth: "16rem" }}
                value={holdingQuery}
                onChange={(e) => setHoldingQuery(e.target.value)}
                placeholder="Search"
                aria-label="Search holdings"
              />
              {TYPE_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className={holdingType === chip ? "chip chip-on" : "chip"}
                  onClick={() => {
                    setHoldingType(chip);
                    setHoldingOffset(0);
                  }}
                >
                  {chip === "All" || chip === "Property" ? chip : (CATEGORY_LABEL[chip] ?? chip)}
                </button>
              ))}
            </div>
            {savedNote ? <p className="muted" role="status">{savedNote}</p> : null}
            {holdings.length === 0 && folio.data ? (
              <EmptyState scene="manor" title="No saved properties yet." />
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      {crossOffice ? <th>Office</th> : null}
                      <th>Name</th>
                      <th>Type</th>
                      <th>Place</th>
                      <th className="num">Acres</th>
                      <th className="num">Value</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {holdings.map((row) => (
                      <tr key={`${row.kind}-${row.id}`}>
                        {crossOffice ? (
                          <td>
                            <OfficeBadge officeId={row.officeId} />
                          </td>
                        ) : null}
                        <td>{row.name}</td>
                        <td>{row.type}</td>
                        <td>{row.place}</td>
                        <td className="num">{row.spec}</td>
                        <td className="num">{row.value == null ? "—" : usd(row.value)}</td>
                        <td>
                          <CardActions>
                            {row.property ? (
                              <button type="button" className="chip" onClick={() => setViewingProperty(row.property!)}>
                                View
                              </button>
                            ) : null}
                            {canManageMembers(officeRole(row.officeId)) ? (
                              <button
                                type="button"
                                className="chip"
                                onClick={() => {
                                  if (row.property) setEditingProperty(row.property);
                                  if (row.asset) setEditingAsset(row.asset);
                                }}
                              >
                                Edit
                              </button>
                            ) : null}
                          </CardActions>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="meta-row">
              <span className="muted num">{pageStart}–{pageEnd} of {holdingTotal}</span>
              <CardActions>
                <button type="button" className="chip" disabled={holdingOffset === 0} onClick={() => setHoldingOffset(Math.max(0, holdingOffset - PAGE_SIZE))}>
                  Prev
                </button>
                <button type="button" className="chip" disabled={holdingOffset + PAGE_SIZE >= holdingTotal} onClick={() => setHoldingOffset(holdingOffset + PAGE_SIZE)}>
                  Next
                </button>
              </CardActions>
            </div>
          </section>
        </>
      )}

      {folio.failed ? null : (
        <>
          <details className="card workbench-panel" open>
            <summary>
              <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>Work orders</h2>
            </summary>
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
          </details>

          <SopsPanel
            officeId={scope}
            canWrite={canWrite}
            subjects={[
              ...savedProperties
                .filter((row) => matches(row.officeId))
                .map((row) => ({ ref: folioSubjectRef(row.officeId, "property", row.id), label: row.name })),
              ...liveAssets
                .filter((row) => matches(row.office_id))
                .map((row) => ({ ref: folioSubjectRef(row.office_id, "asset", row.id), label: row.name })),
            ]}
          />

          <BudgetsPanel officeId={scope} canWrite={canWrite} />

          <details className="card workbench-panel" open>
            <summary>
              <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>Upcoming Renewals & Warranties</h2>
            </summary>
            <EmptyState scene="yacht" title="Renewals and warranties are not on this folio yet." />
          </details>

          <div className="two">
            <CommissionMarketCard targets={commissionTargets} loaded={folio.data != null} />
            <PurserCard crew={visibleStaff} loaded={folio.data != null} />
          </div>

          <details className="card workbench-panel" open>
            <summary className="meta-row">
              <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
                Assignments
                <InfoTip label="About assignments" text="An assignment is a task given to one member of the Steward's Crew, with its estate, status, and due date." />
              </h2>
              <CardActions>
                <button type="button" className="chip chip-accent" onClick={startDispatch}>
                  New assignment
                </button>
              </CardActions>
            </summary>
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
          </details>

          <ConnectedServices />
        </>
      )}

      {addingProperty || prefill ? (
        <FolioModal title="Add property" onClose={() => { setAddingProperty(false); setPrefill(null); }}>
          <ManualPropertyForm
            prefill={prefill}
            onCancel={() => {
              setAddingProperty(false);
              setPrefill(null);
            }}
            onSaved={(row) => {
              setPrefill(null);
              setAddingProperty(false);
              rememberProperty(row);
              setSavedNote(`Saved ${row.name}.`);
            }}
          />
          <PublicRecordsFlow onPrefill={(candidate) => { setPrefill(candidate); setAddingProperty(true); }} onSaved={rememberProperty} />
        </FolioModal>
      ) : null}

      {viewingProperty ? (
        <FolioModal title={viewingProperty.name} onClose={() => setViewingProperty(null)}>
          <PropertyCard
            row={viewingProperty}
            canLocate={canManageMembers(officeRole(viewingProperty.officeId))}
            onChange={(next) => {
              rememberProperty(next);
              setViewingProperty(next);
            }}
          />
        </FolioModal>
      ) : null}

      {editingProperty ? (
        <FolioModal title="Edit property" onClose={() => setEditingProperty(null)}>
          <ManualPropertyForm
            prefill={null}
            initial={editingProperty}
            onCancel={() => setEditingProperty(null)}
            onSaved={(row) => {
              rememberProperty(row);
              setEditingProperty(row);
              setSavedNote(`Saved ${row.name}.`);
            }}
          />
          <PropertyCard row={editingProperty} canLocate={canManageMembers(officeRole(editingProperty.officeId))} onChange={(next) => { rememberProperty(next); setEditingProperty(next); }} />
          <CardActions>
            <button type="button" className="chip" onClick={() => void removeProperty(editingProperty)}>
              Delete
            </button>
          </CardActions>
        </FolioModal>
      ) : null}

      {addingAsset ? (
        <FolioModal title="Add asset" onClose={() => setAddingAsset(false)}>
          <AssetForm
            onCancel={() => setAddingAsset(false)}
            onSaved={(row) => {
              rememberAsset(row);
              setAddingAsset(false);
              setSavedNote(`Saved ${row.name}.`);
            }}
          />
        </FolioModal>
      ) : null}

      {editingAsset ? (
        <FolioModal title="Edit asset" onClose={() => setEditingAsset(null)}>
          <AssetForm
            initial={editingAsset}
            onCancel={() => setEditingAsset(null)}
            onSaved={(row) => {
              rememberAsset(row);
              setEditingAsset(row);
              setSavedNote(`Saved ${row.name}.`);
            }}
          />
          <AttachmentsPanel
            officeId={editingAsset.office_id}
            subjectRef={folioRecordRef(editingAsset.office_id, "asset", editingAsset.id)}
            kind="asset"
            name={editingAsset.name}
            canWrite={canManageMembers(officeRole(editingAsset.office_id))}
          />
        </FolioModal>
      ) : null}

      {dispatchDraft ? (
        <FolioModal title={dispatches.some((row) => row.id === dispatchDraft.id) ? "Edit assignment" : "New assignment"} onClose={() => setDispatchDraft(null)}>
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
        </FolioModal>
      ) : null}
    </div>
  );
}
