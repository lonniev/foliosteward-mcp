import { useEffect, useMemo, useState } from "react";
import { clampPage, filterRows, type SortDir } from "@tollbooth-dpyc/web";
import { PageControls, SortHeader, TableFilter, TableShell, useAppShell } from "@tollbooth-dpyc/web/react";
import {
  type Dispatch,
  type DispatchStatus,
  type OfficeId,
  type StaffMember,
  type StaffStatus,
} from "../data/folio.ts";
import { newId } from "../data/store.ts";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { FolioGhost, LoadAction } from "../components/FolioGhost.tsx";
import { FolioModal } from "../components/FolioModal.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { PublicRecordsFlow } from "../components/PublicRecordsFlow.tsx";
import { PropertyCard } from "../components/PropertyCard.tsx";
import { PropertyEditSheet } from "../components/PropertyEditSheet.tsx";
import { PropertyPhoto } from "../components/PropertyPhoto.tsx";
import type { ParcelCandidate, SavedParcelProperty } from "../data/parcels.ts";
import {
  deleteProperty,
  folioSubjectRef,
  getProperty,
  listAssets,
  listDispatches,
  listProperties,
  listStaff as listLiveStaff,
  listWorkOrders,
  savedPropertyFromLive,
  type LiveAsset,
  type LiveProperty,
} from "../lib/mcp.ts";
import { CommissionMarketCard, PurserCard, type CommissionTarget } from "../components/CompositionCards.tsx";
import { clearHoldings, holdingsKey, readHoldings, rememberHoldings } from "../lib/folioHoldings.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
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
import { usd } from "../lib/trophy.ts";
import { mergeTagCounts, serializeTags, tagsFromRecord, tagsInUse, type TagMatch } from "../lib/tags.ts";
import { TagFilter } from "../components/TagFilter.tsx";
import { TagList } from "../components/TagList.tsx";
import { useLens } from "../lens.tsx";
import type { FolioSectionId } from "../lib/folioSections.ts";
import {
  PAGE_CONTROLS,
  SORT_HEADER,
  TABLE_FILTER,
  TABLE_SHELL,
  TABLE_SHELL_COMPACT,
  pageFromOffset,
  sortRows,
} from "../lib/tableUi.ts";

const PRIORITIES = ["All", "High", "Medium", "Low"] as const;
const STATUSES = ["All", "Open", "Booked", "Waiting"] as const;
const STATUS_LABELS: Record<string, string> = { Dispatched: "Assigned" };
const statusLabel = (status: string) => STATUS_LABELS[status] ?? status;
const DISPATCH_STATUSES: DispatchStatus[] = ["Queued", "Dispatched", "In Progress", "Done"];
const PAGE_SIZE = 20;
type HoldingRow = {
  id: string;
  officeId: string;
  kind: "property" | "asset";
  name: string;
  tags: string[];
  place: string;
  value: number | null;
  spec: string;
  property?: SavedParcelProperty;
  asset?: LiveAsset;
};

const SUBJECT_PAGE = { limit: 50, offset: 0 };

export default function Steward({ hideHeader = false, section = "properties" }: { hideHeader?: boolean; section?: FolioSectionId }) {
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
  const [holdingTags, setHoldingTags] = useState<string[]>([]);
  const [holdingMatch, setHoldingMatch] = useState<TagMatch>("all");
  const [holdingOffset, setHoldingOffset] = useState(0);
  const [tagCatalog, setTagCatalog] = useState<{ tag: string; count: number }[]>([]);
  const [holdingSort, setHoldingSort] = useState("");
  const [holdingDir, setHoldingDir] = useState<SortDir>("asc");
  const [queueSort, setQueueSort] = useState("");
  const [queueDir, setQueueDir] = useState<SortDir>("asc");
  const [queueOffset, setQueueOffset] = useState(0);
  const [dispatchSort, setDispatchSort] = useState("");
  const [dispatchDir, setDispatchDir] = useState<SortDir>("asc");
  const [dispatchOffset, setDispatchOffset] = useState(0);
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

  const emptyPage = { success: true, total: 0, limit: PAGE_SIZE, offset: 0, rows: [] as never[], tags_in_use: [] as { tag: string; count: number }[] };
  const prices = usePriceSignals();
  const [asked, setAsked] = useState(false);
  const sectionTools = section === "work-orders" ? ["list_work_orders"]
    : section === "assignments" ? ["list_staff", "list_dispatches"]
    : section === "purser" ? ["list_staff"]
    : section === "sops" ? ["list_sops", "list_properties", "list_assets"]
    : section === "budgets" ? ["list_budgets", "list_expenses", "budget_summary"]
    : section === "commissions" ? ["list_properties", "list_assets"]
    : ["list_properties", "list_assets"];
  const loadLabel = section === "work-orders" ? "Load work orders"
    : section === "assignments" ? "Load assignments"
    : section === "purser" ? "Load crew"
    : section === "sops" ? "Load SOPs"
    : section === "budgets" ? "Load budgets"
    : section === "commissions" ? "Load commissions"
    : section === "renewals" ? "Load offices"
    : "Load properties";
  const listsAuto = sectionTools.every((tool) => prices.mayAutoCall(tool));
  const heldAlready = Boolean(readHoldings(holdingsKey(scope === "all" ? "all" : scope, holdingTags.join(","), holdingMatch)));
  const folio = useFolioLoad(session.signedIn && prices.ready && (listsAuto || asked || heldAlready), `${section}:${scope}:${holdingOffset}:${holdingTags.join(",")}:${holdingMatch}:${queueOffset}:${dispatchOffset}`, async () => {
    const officeId = scope === "all" ? "all" : scope;
    const needHoldings = section === "properties" || section === "sops" || section === "commissions";
    const holdingPage = section === "properties" ? { limit: PAGE_SIZE, offset: holdingOffset } : SUBJECT_PAGE;
    const tagFilter = section === "properties" && holdingTags.length
      ? { tags: serializeTags(holdingTags), match: holdingMatch }
      : {};
    const holdKey = holdingsKey(officeId, holdingTags.join(","), holdingMatch);
    const held = needHoldings && section === "properties" && holdingOffset === 0 ? readHoldings(holdKey) : null;
    const reuse = held && held.limit >= PAGE_SIZE ? held : null;
    const [orders, staffPage, dispatchPage, propertyPage, assetPage] = await Promise.all([
      section === "work-orders" || section === "commissions"
        ? listWorkOrders(officeId, section === "work-orders" ? { limit: PAGE_SIZE, offset: queueOffset } : SUBJECT_PAGE)
        : Promise.resolve(emptyPage),
      section === "purser" || section === "assignments" ? listLiveStaff(officeId) : Promise.resolve(emptyPage),
      section === "assignments" ? listDispatches(officeId, { limit: PAGE_SIZE, offset: dispatchOffset }) : Promise.resolve(emptyPage),
      reuse
        ? Promise.resolve({ success: true, total: reuse.propertyTotal, limit: PAGE_SIZE, offset: 0, rows: reuse.properties.slice(0, PAGE_SIZE).map((row) => ({ ...row, office_id: row.officeId })), tags_in_use: reuse.tagsInUse })
        : needHoldings
        ? listProperties(officeId, { ...holdingPage, ...tagFilter })
        : Promise.resolve(emptyPage),
      reuse
        ? Promise.resolve({ success: true, total: reuse.assetTotal, limit: PAGE_SIZE, offset: 0, rows: reuse.assets.slice(0, PAGE_SIZE), tags_in_use: reuse.tagsInUse })
        : needHoldings
        ? listAssets(officeId, { ...holdingPage, ...tagFilter })
        : Promise.resolve(emptyPage),
    ]);
    if (section === "properties" && holdingOffset === 0) {
      rememberHoldings({
        key: holdKey,
        properties: propertyPage.rows.map(savedPropertyFromLive),
        assets: assetPage.rows,
        propertyTotal: propertyPage.total,
        assetTotal: assetPage.total,
        tagsInUse: mergeTagCounts(propertyPage.tags_in_use, assetPage.tags_in_use),
        limit: reuse ? reuse.limit : PAGE_SIZE,
      });
      if (!holdingTags.length) rememberSectionCount("properties", propertyPage.total + assetPage.total);
    }
    if (section === "work-orders") rememberSectionCount("work-orders", orders.total);
    if (section === "assignments") rememberSectionCount("assignments", dispatchPage.total);
    if (section === "purser") rememberSectionCount("purser", staffPage.total);
    return {
      assets: assetPage.rows,
      assetTotal: assetPage.total,
      properties: propertyPage.rows.map(savedPropertyFromLive),
      propertyTotal: propertyPage.total,
      tagsInUse: (() => {
        const catalog = mergeTagCounts(propertyPage.tags_in_use, assetPage.tags_in_use);
        if (catalog.length) return catalog;
        return tagsInUse([
          ...propertyPage.rows.map((row) => ({ tags: tagsFromRecord(row, "property") })),
          ...assetPage.rows.map((row) => ({ tags: tagsFromRecord(row, "asset") })),
        ]);
      })(),
      queueTotal: orders.total,
      dispatchTotal: dispatchPage.total,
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
      setTagCatalog([]);
      return;
    }
    setStaff(folio.data.staff);
    setDispatches(folio.data.dispatches);
    setSavedProperties(folio.data.properties);
    setLiveAssets(folio.data.assets);
    setTagCatalog(folio.data.tagsInUse ?? []);
  }, [folio.data]);

  const rows = useMemo(() => {
    const scoped = (folio.data?.queue ?? []).filter((item) => {
      if (!matches(item.officeId)) return false;
      if (priority !== "All" && item.priority !== priority) return false;
      if (status !== "All" && item.status !== status) return false;
      return true;
    });
    const filtered = filterRows(scoped, { search: query }, { text: (item) => `${item.asset} ${item.task} ${item.assignee}` });
    return sortRows(filtered, queueSort, queueDir, (item, col) => {
      if (col === "asset") return item.asset;
      if (col === "task") return item.task;
      if (col === "priority") return item.priority;
      if (col === "assignee") return item.assignee;
      if (col === "due") return item.due;
      if (col === "status") return item.status;
      return "";
    });
  }, [priority, status, query, matches, folio.data, queueSort, queueDir]);

  const serviceProperties = useMemo(
    () => savedProperties.map((row) => ({ id: row.id, office_id: row.officeId, name: row.name } as LiveProperty)),
    [savedProperties],
  );
  const holdings = useMemo(() => {
    const q = holdingQuery.trim().toLowerCase();
    const propertyRows: HoldingRow[] = savedProperties
      .filter((row) => matches(row.officeId))
      .map((row) => ({
        id: row.id,
        officeId: row.officeId,
        kind: "property" as const,
        name: row.name,
        tags: tagsFromRecord(row, "property"),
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
        tags: tagsFromRecord(row, "asset"),
        place: "—",
        value: row.estimated_value_usd ?? null,
        spec: "—",
        asset: row,
      }));
    const combined = [...propertyRows, ...assetRows];
    const filtered = filterRows(combined, { search: q }, { text: (row) => `${row.name} ${row.tags.join(" ")} ${row.place}` });
    return sortRows(filtered, holdingSort, holdingDir, (row, col) => {
      if (col === "name") return row.name;
      if (col === "type") return row.tags.join(" ");
      if (col === "place") return row.place;
      if (col === "acres") return row.spec === "—" ? null : Number(row.spec);
      if (col === "value") return row.value;
      return "";
    });
  }, [savedProperties, liveAssets, matches, holdingQuery, holdingSort, holdingDir]);

  const holdingTotal = (folio.data?.propertyTotal ?? 0) + (folio.data?.assetTotal ?? 0);
  const holdingPage = clampPage(pageFromOffset(holdingOffset, PAGE_SIZE), holdingTotal, PAGE_SIZE);
  const queueTotal = folio.data?.queueTotal ?? 0;
  const queuePage = clampPage(pageFromOffset(queueOffset, PAGE_SIZE), queueTotal, PAGE_SIZE);
  const dispatchTotal = folio.data?.dispatchTotal ?? 0;
  const dispatchPage = clampPage(pageFromOffset(dispatchOffset, PAGE_SIZE), dispatchTotal, PAGE_SIZE);

  const visibleStaff = staff.filter((row) => matches(row.officeId) || crossOffice);
  const visibleDispatches = sortRows(
    dispatches.filter((row) => matches(row.officeId)),
    dispatchSort,
    dispatchDir,
    (row, col) => {
      if (col === "task") return row.title;
      if (col === "estate") return row.estate;
      if (col === "staff") return staff.find((member) => member.id === row.staffId)?.name ?? row.staffId;
      if (col === "status") return row.status;
      if (col === "due") return row.due;
      return "";
    },
  );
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
    clearHoldings();
    setSavedProperties((current) => current.filter((item) => item.id !== row.id));
    setEditingProperty(null);
  }

  return (
    <div className={hideHeader ? "stack" : "page stack"}>
      <div>
        {hideHeader ? null : <PageHeader title="Folio" />}
      </div>

      {folio.failed ? (
        <FolioGhost lens={lens} banner={<FolioNotice fault={folio.fault} onRetry={folio.retry} />} />
      ) : session.signedIn && prices.ready && !listsAuto && !asked && !heldAlready ? (
        <FolioGhost lens={lens} banner={<LoadAction label={loadLabel} onClick={() => setAsked(true)} />} />
      ) : section !== "properties" ? null : (
        <>
          <section className="stack" aria-label="Properties and assets">
            <div className="meta-row">
              {hideHeader ? <span /> : (
                <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
                  Properties
                </h2>
              )}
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
            <TableFilter
              search={{
                value: holdingQuery,
                onSearch: setHoldingQuery,
                placeholder: "Search",
                label: "Search holdings",
              }}
              onClear={() => {
                setHoldingQuery("");
                setHoldingTags([]);
                setHoldingMatch("all");
                setHoldingOffset(0);
              }}
              classNames={TABLE_FILTER}
            />
            <TagFilter
              tags={tagCatalog}
              selected={holdingTags}
              match={holdingMatch}
              onSelected={(next) => {
                setHoldingTags(next);
                setHoldingOffset(0);
              }}
              onMatch={(next) => {
                setHoldingMatch(next);
                setHoldingOffset(0);
              }}
            />
            {savedNote ? <p className="muted" role="status">{savedNote}</p> : null}
            {holdings.length === 0 && folio.data ? (
              <EmptyState
                scene="manor"
                title={holdingTags.length || holdingQuery ? "No holdings match these tags." : "No saved properties yet."}
              />
            ) : (
              <TableShell classNames={TABLE_SHELL}>
                <thead>
                  <tr>
                    {crossOffice ? <th>Office</th> : null}
                    <SortHeader label="Name" col="name" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Tags" col="type" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Place" col="place" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Acres" col="acres" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="asc" classNames={{ ...SORT_HEADER, cell: "num" }} />
                    <SortHeader label="Value" col="value" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="desc" classNames={{ ...SORT_HEADER, cell: "num" }} />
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
                      <td>
                        <span className="holding-name">
                          {row.property ? <PropertyPhoto row={row.property} alt="" className="holding-thumb" /> : null}
                          {row.name}
                        </span>
                      </td>
                      <td><TagList tags={row.tags} /></td>
                      <td>{row.place}</td>
                      <td className="num">{row.spec}</td>
                      <td className="num">{row.value == null ? "—" : usd(row.value)}</td>
                      <td>
                        <CardActions>
                          {row.property ? (
                            <button
                              type="button"
                              className="chip"
                              onClick={() => {
                                void getProperty(row.property!.id)
                                  .then((full) => setViewingProperty(savedPropertyFromLive(full)))
                                  .catch(() => setViewingProperty(row.property!));
                              }}
                            >
                              View
                            </button>
                          ) : null}
                          {canManageMembers(officeRole(row.officeId)) ? (
                            <button
                              type="button"
                              className="chip"
                              onClick={() => {
                                if (row.property) {
                                  void getProperty(row.property.id)
                                    .then((full) => setEditingProperty(savedPropertyFromLive(full)))
                                    .catch(() => setEditingProperty(row.property!));
                                }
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
              </TableShell>
            )}
            <PageControls
              page={holdingPage}
              pageSize={PAGE_SIZE}
              total={holdingTotal}
              onPage={(next) => setHoldingOffset(next * PAGE_SIZE)}
              classNames={PAGE_CONTROLS}
            />
          </section>
          <ConnectedServices properties={serviceProperties} />
        </>
      )}

      {folio.failed || !folio.data || section !== "work-orders" ? null : (
        <>
          <section className="stack" aria-label="Work orders">
            <TableFilter
              search={{
                value: query,
                onSearch: setQuery,
                placeholder: "Filter",
                label: "Filter queue",
              }}
              onClear={() => setQuery("")}
              classNames={TABLE_FILTER}
            />
            {/* Priority and status chips stay local: TableFilter has no exclusive chip row. */}
            <div className="nav-row wrap-row" style={{ marginBottom: "0.7rem" }}>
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
              <TableShell classNames={TABLE_SHELL}>
                <thead>
                  <tr>
                    {crossOffice ? <th>Office</th> : null}
                    <SortHeader label="Asset" col="asset" activeCol={queueSort} dir={queueDir} onSort={(col, dir) => { setQueueSort(col); setQueueDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Task" col="task" activeCol={queueSort} dir={queueDir} onSort={(col, dir) => { setQueueSort(col); setQueueDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Priority" col="priority" activeCol={queueSort} dir={queueDir} onSort={(col, dir) => { setQueueSort(col); setQueueDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Assignee" col="assignee" activeCol={queueSort} dir={queueDir} onSort={(col, dir) => { setQueueSort(col); setQueueDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Due" col="due" activeCol={queueSort} dir={queueDir} onSort={(col, dir) => { setQueueSort(col); setQueueDir(dir); }} initialDir="asc" classNames={{ ...SORT_HEADER, cell: "num" }} />
                    <SortHeader label="Status" col="status" activeCol={queueSort} dir={queueDir} onSort={(col, dir) => { setQueueSort(col); setQueueDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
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
              </TableShell>
            )}
            <PageControls
              page={queuePage}
              pageSize={PAGE_SIZE}
              total={queueTotal}
              onPage={(next) => setQueueOffset(next * PAGE_SIZE)}
              hideSinglePage
              classNames={PAGE_CONTROLS}
            />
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
        </>
      )}

      {folio.failed || !folio.data || section !== "sops" ? null : (
          <SopsPanel
            officeId={scope}
            canWrite={canWrite}
            hideHeading
            subjects={[
              ...savedProperties
                .filter((row) => matches(row.officeId))
                .map((row) => ({ ref: folioSubjectRef(row.officeId, "property", row.id), label: row.name })),
              ...liveAssets
                .filter((row) => matches(row.office_id))
                .map((row) => ({ ref: folioSubjectRef(row.office_id, "asset", row.id), label: row.name })),
            ]}
          />
      )}

      {folio.failed || !folio.data || section !== "budgets" ? null : (
          <BudgetsPanel officeId={scope} canWrite={canWrite} hideHeading />
      )}

      {folio.failed || section !== "renewals" || (session.signedIn && prices.ready && !listsAuto && !asked && !heldAlready) ? null : (
          <section className="stack" aria-label="Renewals">
            <EmptyState scene="yacht" title="Renewals and warranties are not on this folio yet." />
          </section>
      )}

      {folio.failed || !folio.data || section !== "commissions" ? null : (
            <CommissionMarketCard targets={commissionTargets} loaded={folio.data != null} hideHeading />
      )}

      {folio.failed || !folio.data || section !== "purser" ? null : (
            <PurserCard crew={visibleStaff} loaded={folio.data != null} hideHeading />
      )}

      {folio.failed || !folio.data || section !== "assignments" ? null : (
          <section className="stack" aria-label="Assignments">
            <div className="meta-row">
              <InfoTip label="About assignments" text="An assignment is a task given to one member of the Steward's Crew, with its estate, status, and due date." />
              <CardActions>
                <button type="button" className="chip chip-accent" onClick={startDispatch}>
                  New assignment
                </button>
              </CardActions>
            </div>
            {visibleDispatches.length === 0 && folio.data ? (
              <EmptyState scene="jet" title="No assignments on this folio yet." action={{ label: "New assignment", onClick: startDispatch }} />
            ) : (
              <>
                <TableShell classNames={TABLE_SHELL_COMPACT}>
                  <thead>
                    <tr>
                      {crossOffice ? <th>Office</th> : null}
                      <SortHeader label="Task" col="task" activeCol={dispatchSort} dir={dispatchDir} onSort={(col, dir) => { setDispatchSort(col); setDispatchDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                      <SortHeader label="Estate" col="estate" activeCol={dispatchSort} dir={dispatchDir} onSort={(col, dir) => { setDispatchSort(col); setDispatchDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                      <SortHeader label="Staff" col="staff" activeCol={dispatchSort} dir={dispatchDir} onSort={(col, dir) => { setDispatchSort(col); setDispatchDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                      <SortHeader label="Status" col="status" activeCol={dispatchSort} dir={dispatchDir} onSort={(col, dir) => { setDispatchSort(col); setDispatchDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                      <SortHeader label="Due" col="due" activeCol={dispatchSort} dir={dispatchDir} onSort={(col, dir) => { setDispatchSort(col); setDispatchDir(dir); }} initialDir="asc" classNames={{ ...SORT_HEADER, cell: "num" }} />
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
                          <CardActions>
                            <button type="button" className="chip" onClick={() => setDispatchDraft({ ...row })}>
                              Edit
                            </button>
                          </CardActions>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
                <PageControls
                  page={dispatchPage}
                  pageSize={PAGE_SIZE}
                  total={dispatchTotal}
                  onPage={(next) => setDispatchOffset(next * PAGE_SIZE)}
                  hideSinglePage
                  classNames={PAGE_CONTROLS}
                />
              </>
            )}
          </section>
      )}

      {addingProperty || prefill ? (
        <FolioModal title="Add property" onClose={() => { setAddingProperty(false); setPrefill(null); }}>
          <ManualPropertyForm
            prefill={prefill}
            suggestions={tagCatalog.map((item) => item.tag)}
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
        <PropertyEditSheet
          row={editingProperty}
          onClose={() => setEditingProperty(null)}
          onSaved={(row) => {
            rememberProperty(row);
            setEditingProperty(null);
            setSavedNote(`Saved ${row.name}.`);
          }}
          onDelete={() => void removeProperty(editingProperty)}
        />
      ) : null}

      {addingAsset ? (
        <FolioModal title="Add asset" onClose={() => setAddingAsset(false)}>
          <AssetForm
            suggestions={tagCatalog.map((item) => item.tag)}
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
            suggestions={tagCatalog.map((item) => item.tag)}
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
