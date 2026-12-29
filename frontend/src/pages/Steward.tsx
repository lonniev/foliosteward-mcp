import { useEffect, useMemo, useState } from "react";
import { useAppShell } from "@tollbooth-dpyc/web/react";
import {
  type CustomField,
  type Dispatch,
  type DispatchStatus,
  type OfficeId,
  type StaffMember,
  type StaffStatus,
} from "../data/folio.ts";
import { newId } from "../data/store.ts";
import { EmptyState, FolioNotice, FolioSource, folioKind } from "../components/FolioNotice.tsx";
import { PublicRecordsFlow } from "../components/PublicRecordsFlow.tsx";
import { PropertyCard } from "../components/PropertyCard.tsx";
import type { ParcelCandidate, SavedParcelProperty } from "../data/parcels.ts";
import { listAssets, listDispatches, listProperties, listStaff as listLiveStaff, listWorkOrders, savedPropertyFromLive } from "../lib/mcp.ts";
import { CommissionMarketCard, PurserCard, type CommissionTarget } from "../components/CompositionCards.tsx";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { MembersPanel } from "../components/MembersPanel.tsx";
import { TeamsPanel } from "../components/TeamsPanel.tsx";
import { FundMember } from "../components/FundMember.tsx";
import { ManualPropertyForm } from "../components/ManualPropertyForm.tsx";
import { ConnectedServices } from "../components/ConnectedServices.tsx";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";

const PRIORITIES = ["All", "High", "Medium", "Low"] as const;
const STATUSES = ["All", "Open", "Booked", "Waiting"] as const;
const STAFF_STATUSES: StaffStatus[] = ["Available", "Dispatched", "Off-duty"];
const STATUS_LABELS: Record<string, string> = { Dispatched: "Assigned" };
const statusLabel = (status: string) => STATUS_LABELS[status] ?? status;
const DISPATCH_STATUSES: DispatchStatus[] = ["Queued", "Dispatched", "In Progress", "Done"];
const TABS = [
  { id: "Queue", label: "Queue" },
  { id: "Staff", label: "Steward's Crew" },
  { id: "Property", label: "Property" },
  { id: "Members", label: "Family Members" },
  { id: "Services", label: "Services" },
] as const;
const TAB_TIPS: Partial<Record<(typeof TABS)[number]["id"], string>> = {
  Staff: "The Steward's Crew are the people who work on the estate, such as a housekeeper or groundskeeper. They are a work roster, not sign-in access.",
  Members: "Family Members are the npubs that can open this family office: the principal, stewards, staff, and advisors.",
};

export default function Steward() {
  const { matches, scope, crossOffice, offices, officeRole } = useOffice();
  const { session } = useAppShell();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("Queue");
  const [prefill, setPrefill] = useState<ParcelCandidate | null>(null);
  const [priority, setPriority] = useState<(typeof PRIORITIES)[number]>("All");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("All");
  const [query, setQuery] = useState("");
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [dispatches, setDispatches] = useState<Dispatch[]>([]);
  const [staffDraft, setStaffDraft] = useState<StaffMember | null>(null);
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

  function startStaff() {
    setStaffDraft({
      id: newId("st"),
      officeId: defaultOffice,
      name: "",
      role: "",
      npub: "",
      status: "Available",
      notes: "",
      customFields: [],
    });
  }

  function saveStaffDraft() {
    if (!staffDraft) return;
    const name = staffDraft.name.trim();
    const npub = staffDraft.npub.trim();
    if (!name || !npub) return;
    const cleaned: StaffMember = {
      ...staffDraft,
      name,
      role: staffDraft.role.trim(),
      npub,
      notes: staffDraft.notes?.trim() || undefined,
      customFields: staffDraft.customFields.map((f) => ({ key: f.key.trim(), value: f.value.trim() })).filter((f) => f.key || f.value),
    };
    const exists = staff.some((row) => row.id === cleaned.id);
    persistStaff(exists ? staff.map((row) => (row.id === cleaned.id ? cleaned : row)) : [...staff, cleaned]);
    setStaffDraft(null);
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

  function workload(staffId: string): number {
    return dispatches.filter((row) => row.staffId === staffId && row.status !== "Done").length;
  }

  return (
    <div className="page stack">
      <div>
        <div className="kicker">Steward</div>
        <h1 className="display" style={{ fontSize: "1.85rem", margin: "0.15rem 0 0.25rem" }}>
          {crossOffice ? "Cross-Families View" : "Tasks"}
        </h1>
        <FolioSource kind={folioKind(folio.data != null, folio.failed, folio.loading, (folio.data?.queue.length ?? 0) + staff.length)} noun="operations queue" />
        {folio.failed ? <FolioNotice fault={folio.fault} onRetry={folio.retry} scene="oak" /> : null}
      </div>

      <div className="nav-row" role="tablist" aria-label="Steward sections">
        {TABS.map((item) => (
          <span key={item.id} className="tab-with-tip">
            <button type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? "chip chip-on" : "chip"} onClick={() => setTab(item.id)}>
              {item.label}
            </button>
            {TAB_TIPS[item.id] ? <InfoTip label={`About ${item.label}`} text={TAB_TIPS[item.id]} /> : null}
          </span>
        ))}
      </div>

      {folio.failed && tab !== "Property" && tab !== "Members" && tab !== "Services" ? null : tab === "Queue" ? (
        <>
          <section className="card" style={{ padding: "0.9rem" }}>
            <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
              Maintenance & Seasonal Walkthrough Queue
            </h2>
            <div className="nav-row" style={{ marginBottom: "0.7rem" }}>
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
          </section>

          <section className="card" style={{ padding: "0.9rem" }}>
            <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
              Upcoming Renewals & Warranties
            </h2>
            <EmptyState scene="yacht" scale="panel" title="Renewals and warranties are not on this folio yet." />
          </section>

          <div className="two">
            <CommissionMarketCard targets={commissionTargets} loaded={folio.data != null} />
            <PurserCard crew={visibleStaff} loaded={folio.data != null} />
          </div>
        </>
      ) : tab === "Property" ? (
        <>
          <ManualPropertyForm prefill={prefill} onSaved={(row) => {
            setPrefill(null);
            rememberProperty(row);
          }} />
          <PublicRecordsFlow onPrefill={(candidate) => setPrefill(candidate)} onSaved={rememberProperty} />
          {savedProperties.filter((row) => matches(row.officeId)).length === 0 && folio.data ? (
            <EmptyState scene="manor" title="No saved properties yet." action={{ label: "Add a property", onClick: () => setTab("Property") }} />
          ) : null}
          {savedProperties.filter((row) => matches(row.officeId)).map((row) => (
            <PropertyCard key={row.id} row={row} canLocate={canManageMembers(officeRole(row.officeId))} onChange={rememberProperty} />
          ))}
        </>
      ) : tab === "Members" ? (
        <>
          <TeamsPanel />
          <MembersPanel />
        </>
      ) : tab === "Services" ? (
        <ConnectedServices />
      ) : (
        <>
          <section className="card" style={{ padding: "0.9rem" }}>
            <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
              <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
                Steward's Crew
              </h2>
              <button type="button" className="chip chip-accent" onClick={startStaff}>
                Add staff
              </button>
            </div>
            {staffDraft ? (
              <div className="form-card" aria-label={staff.some((row) => row.id === staffDraft.id) ? "Edit staff" : "Add staff"}>
                <div className="form-grid">
                  <label>
                    Name
                    <input className="field" value={staffDraft.name} onChange={(e) => setStaffDraft({ ...staffDraft, name: e.target.value })} />
                  </label>
                  <label>
                    Role
                    <input className="field" value={staffDraft.role} onChange={(e) => setStaffDraft({ ...staffDraft, role: e.target.value })} />
                  </label>
                  <label>
                    npub
                    <input className="field mono" value={staffDraft.npub} onChange={(e) => setStaffDraft({ ...staffDraft, npub: e.target.value })} />
                  </label>
                  <label>
                    Status
                    <select className="field" value={staffDraft.status} onChange={(e) => setStaffDraft({ ...staffDraft, status: e.target.value as StaffStatus })}>
                      {STAFF_STATUSES.map((s) => (
                        <option key={s} value={s}>{statusLabel(s)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="form-span">
                    Notes
                    <textarea className="field" rows={2} value={staffDraft.notes ?? ""} onChange={(e) => setStaffDraft({ ...staffDraft, notes: e.target.value })} />
                  </label>
                </div>
                <div className="stack" style={{ marginTop: "0.6rem" }}>
                  {staffDraft.customFields.map((field, index) => (
                    <div key={index} className="kv-row">
                      <input className="field" aria-label={`Staff field key ${index + 1}`} value={field.key} onChange={(e) => setStaffDraft({ ...staffDraft, customFields: staffDraft.customFields.map((f, i) => (i === index ? { ...f, key: e.target.value } : f)) })} />
                      <input className="field" aria-label={`Staff field value ${index + 1}`} value={field.value} onChange={(e) => setStaffDraft({ ...staffDraft, customFields: staffDraft.customFields.map((f, i) => (i === index ? { ...f, value: e.target.value } : f)) })} />
                      <button type="button" className="chip" onClick={() => setStaffDraft({ ...staffDraft, customFields: staffDraft.customFields.filter((_, i) => i !== index) })}>
                        Remove
                      </button>
                    </div>
                  ))}
                  <button type="button" className="chip" onClick={() => setStaffDraft({ ...staffDraft, customFields: [...staffDraft.customFields, { key: "", value: "" } as CustomField] })}>
                    Add field
                  </button>
                </div>
                <div className="nav-row" style={{ marginTop: "0.7rem" }}>
                  <button type="button" className="chip chip-accent" onClick={saveStaffDraft}>
                    Save
                  </button>
                  <button type="button" className="chip" onClick={() => setStaffDraft(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
            {visibleStaff.length === 0 && folio.data ? (
              <EmptyState scene="coach" title="No staff on this folio yet." action={{ label: "Add staff", onClick: startStaff }} />
            ) : (
              <div className="two">
                {visibleStaff.map((member) => (
                  <article key={member.id} className="advisor" style={{ padding: "0.75rem 0.85rem" }}>
                    <div className="meta-row">
                      <div className="kicker">{member.role}</div>
                      <OfficeBadge officeId={member.officeId} />
                    </div>
                    <strong>{member.name}</strong>
                    <div className="mono" style={{ fontSize: "0.75rem", overflowWrap: "anywhere" }}>
                      {member.npub}
                    </div>
                    <div className="meta-row">
                      <span className="badge">{statusLabel(member.status)}</span>
                      <span className="num">{workload(member.id)} open</span>
                    </div>
                    {member.notes ? <div className="muted">{member.notes}</div> : null}
                    {member.customFields.map((field) => (
                      <div key={`${member.id}-${field.key}`} className="muted">
                        {field.key}: {field.value}
                      </div>
                    ))}
                    <div className="nav-row" style={{ marginTop: "0.45rem" }}>
                      <button type="button" className="chip" onClick={() => setStaffDraft({ ...member, customFields: member.customFields.map((f) => ({ ...f })) })}>
                        Edit
                      </button>
                      <FundMember npub={member.npub} name={member.name} />
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="card" style={{ padding: "0.9rem" }}>
            <div className="meta-row" style={{ marginBottom: "0.7rem" }}>
              <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
                Assignments
                <InfoTip label="About assignments" text="An assignment is a task given to one member of the Steward's Crew, with its estate, status, and due date." />
              </h2>
              <button type="button" className="chip chip-accent" onClick={startDispatch}>
                New assignment
              </button>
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
                <div className="nav-row" style={{ marginTop: "0.7rem" }}>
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
        </>
      )}
    </div>
  );
}
