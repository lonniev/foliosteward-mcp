import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { clampPage, filterRows, type SortDir } from "@tollbooth-dpyc/web";
import { PageControls, SortHeader, TableFilter, TableShell, useAppShell } from "@tollbooth-dpyc/web/react";
import {
  type Dispatch,
  type DispatchStatus,
  type OfficeId,
  type StaffMember,
  type StaffStatus,
} from "../data/folio.ts";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { FolioModal } from "../components/FolioModal.tsx";
import { HoldingAddForm } from "../components/HoldingAddForm.tsx";
import { LoadingQuotes } from "../components/LoadingQuotes.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { PropertyCard } from "../components/PropertyCard.tsx";
import { PropertyEditSheet } from "../components/PropertyEditSheet.tsx";
import { PropertyPhoto } from "../components/PropertyPhoto.tsx";
import type { ParcelCandidate, SavedParcelProperty } from "../data/parcels.ts";
import {
  deleteProperty,
  everyPage,
  folioFailureMessage,
  folioSubjectRef,
  getAsset,
  getProperty,
  listAssets,
  listDispatches,
  listProperties,
  listSops,
  listStaff as listLiveStaff,
  listWorkOrders,
  saveDispatch,
  setDispatchStatus,
  savedPropertyFromLive,
  type LiveAsset,
} from "../lib/mcp.ts";
import { CommissionMarketCard, PurserCard, type CommissionTarget } from "../components/CompositionCards.tsx";
import { clearHoldings, holdingsKey, readHoldings, rememberHoldings } from "../lib/folioHoldings.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { readSopAddress, sopHref } from "../lib/folioLinks.ts";
import { useOpenHolding, type HoldingAddress } from "../lib/openHolding.ts";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { AssetForm } from "../components/AssetForm.tsx";
import { InfoTip } from "@tollbooth-dpyc/web/react";
import { CardActions } from "../components/CardActions.tsx";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";
import { RenewalsPanel } from "../components/RenewalsPanel.tsx";
import { RecordPicker } from "../components/RecordPicker.tsx";
import { SopReader } from "../components/SopReader.tsx";
import { SopsPanel } from "../components/SopsPanel.tsx";
import { BudgetsPanel } from "../components/BudgetsPanel.tsx";
import { AttachmentsPanel } from "../components/AttachmentsPanel.tsx";
import { folioRecordRef } from "../lib/mcp.ts";
import { assetTrophy, usd } from "../lib/trophy.ts";
import { mergeTagCounts, serializeTags, tagsFromRecord, tagsInUse, type TagMatch } from "../lib/tags.ts";
import { TagPicker } from "../components/TagPicker.tsx";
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
const DISPATCH_WIRE: Record<DispatchStatus, string> = { Queued: "queued", Dispatched: "dispatched", "In Progress": "in_progress", Done: "done" };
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

type AttentionItem = { id: string; name: string; reason: string };

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function attentionItems(
  properties: SavedParcelProperty[],
  assets: LiveAsset[],
  queue: { id: string; asset: string; task: string; due: string; status: string }[],
): AttentionItem[] {
  const items: AttentionItem[] = [];
  const today = todayIso();
  for (const order of queue) {
    if (order.status === "Done") continue;
    const overdue = Boolean(order.due && order.due.slice(0, 10) < today);
    if (order.status === "Open" || overdue) {
      items.push({
        id: `wo-${order.id}`,
        name: order.asset || order.task,
        reason: overdue ? "Overdue work" : "Open work",
      });
    }
  }
  for (const row of properties) {
    if (!row.location) items.push({ id: `loc-${row.id}`, name: row.name, reason: "Not located" });
    if (tagsFromRecord(row, "property").some((tag) => tag.toLowerCase() === "property") && !row.goodearth_plot_id) {
      items.push({ id: `plot-${row.id}`, name: row.name, reason: "No plot" });
    }
  }
  void assets;
  return items;
}

function rowAttention(row: HoldingRow, queue: { asset: string; due: string; status: string }[]): string {
  const today = todayIso();
  const hits = queue.filter((order) => order.status !== "Done" && order.asset === row.name);
  if (hits.some((order) => order.due && order.due.slice(0, 10) < today)) return "Overdue";
  if (hits.some((order) => order.status === "Open")) return "Open work";
  if (row.property && !row.property.location) return "Not located";
  return "—";
}

function AttentionStrip({ items }: { items: AttentionItem[] }) {
  if (!items.length) {
    return <p className="muted attention-empty">Nothing needs attention.</p>;
  }
  return (
    <ul className="attention-strip" aria-label="Attention">
      {items.slice(0, 8).map((item) => (
        <li key={item.id}>
          <span>{item.name}</span>
          <span className="badge badge-warn">{item.reason}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Steward({ hideHeader = false, section = "properties" }: { hideHeader?: boolean; section?: FolioSectionId }) {
  const { matches, scope, crossOffice, offices, officeRole } = useOffice();
  const { session } = useAppShell();
  const { lens } = useLens();
  const [adding, setAdding] = useState(false);
  const [editingProperty, setEditingProperty] = useState<SavedParcelProperty | null>(null);
  const [viewingProperty, setViewingProperty] = useState<SavedParcelProperty | null>(null);
  const [openingRecord, setOpeningRecord] = useState(false);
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
  const [dispatchFault, setDispatchFault] = useState("");
  const [savingDispatch, setSavingDispatch] = useState(false);
  const [params] = useSearchParams();
  const openSop = section === "sops" ? readSopAddress(params.get("sop")) : null;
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
  const folio = useFolioLoad(session.signedIn && prices.ready, `${section}:${scope}:${holdingOffset}:${holdingTags.join(",")}:${holdingMatch}:${queueOffset}:${dispatchOffset}`, async () => {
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
      section === "work-orders" || section === "commissions" || section === "properties"
        ? listWorkOrders(officeId, section === "work-orders" ? { limit: PAGE_SIZE, offset: queueOffset } : SUBJECT_PAGE)
        : Promise.resolve(emptyPage),
      section === "purser" || section === "assignments" ? listLiveStaff(officeId) : Promise.resolve(emptyPage),
      section === "assignments" ? listDispatches(officeId, { limit: PAGE_SIZE, offset: dispatchOffset }) : Promise.resolve(emptyPage),
      reuse
        ? Promise.resolve({ success: true, total: reuse.propertyTotal, limit: PAGE_SIZE, offset: 0, rows: reuse.properties.slice(0, PAGE_SIZE).map((row) => ({ ...row, office_id: row.officeId })), tags_in_use: reuse.tagsInUse })
        : needHoldings
        ? listProperties(officeId, { ...holdingPage, ...tagFilter })
        : Promise.resolve(emptyPage),
      // The held tag counts already cover both kinds, so only the property page carries them.
      reuse
        ? Promise.resolve({ success: true, total: reuse.assetTotal, limit: PAGE_SIZE, offset: 0, rows: reuse.assets.slice(0, PAGE_SIZE), tags_in_use: [] })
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
        sopId: row.sop_id || "",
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
        sopId: row.sop_id || "",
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

  // Assignments and work orders hold the SOP's id; its title comes from the office's SOPs.
  const [sopTitles, setSopTitles] = useState<Record<string, string>>({});
  const citingOffices = [...new Set([...(folio.data?.dispatches ?? []), ...(folio.data?.queue ?? [])].filter((row) => row.sopId && (section === "assignments" || section === "work-orders")).map((row) => row.officeId))].sort().join(",");
  useEffect(() => {
    if (!citingOffices) return;
    let gone = false;
    void Promise.allSettled(citingOffices.split(",").map((office) => everyPage((offset) => listSops(office, { include_archived: true, limit: 100, offset }))))
      .then((answers) => {
        if (gone) return;
        const found = answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
        setSopTitles((current) => ({ ...current, ...Object.fromEntries(found.map((row) => [row.id, row.title])) }));
      });
    return () => { gone = true; };
  }, [citingOffices]);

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
  const sopSubjects = [
    ...savedProperties
      .filter((row) => matches(row.officeId))
      .map((row) => ({ ref: folioSubjectRef(row.officeId, "property", row.id), label: row.name })),
    ...liveAssets
      .filter((row) => matches(row.office_id))
      .map((row) => ({ ref: folioSubjectRef(row.office_id, "asset", row.id), label: row.name })),
  ];
  const sopTitle = (id: string) => sopTitles[id] || "SOP";
  const defaultOffice: OfficeId = scope === "all" ? (offices[0]?.id ?? "") : scope;
  const canWrite = canManageMembers(officeRole(scope === "all" ? defaultOffice : scope));

  function startDispatch() {
    setDispatchFault("");
    setDispatchDraft({
      id: "",
      officeId: defaultOffice,
      title: "",
      estate: "",
      staffId: staff.find((row) => row.officeId === defaultOffice)?.id ?? "",
      status: "Queued",
      due: "",
      sopId: "",
    });
  }

  function editDispatch(row: Dispatch) {
    setDispatchFault("");
    setDispatchDraft({ ...row });
  }

  async function saveDispatchDraft() {
    if (!dispatchDraft) return;
    setDispatchFault("");
    setSavingDispatch(true);
    try {
      await saveDispatch({
        office_id: dispatchDraft.officeId,
        title: dispatchDraft.title.trim(),
        staff_id: dispatchDraft.staffId,
        estate: dispatchDraft.estate.trim(),
        status: DISPATCH_WIRE[dispatchDraft.status],
        due: dispatchDraft.due,
        dispatch_id: dispatchDraft.id,
        sop_id: dispatchDraft.sopId,
      });
      setDispatchDraft(null);
      folio.retry();
    } catch (err) {
      setDispatchFault(folioFailureMessage(err, "The assignment could not be saved."));
    } finally {
      setSavingDispatch(false);
    }
  }

  async function moveDispatch(row: Dispatch, next: DispatchStatus) {
    const show = (status: DispatchStatus) =>
      setDispatches((current) => current.map((item) => (item.id === row.id ? { ...item, status } : item)));
    setDispatchFault("");
    show(next);
    try {
      await setDispatchStatus(row.id, DISPATCH_WIRE[next]);
    } catch (err) {
      show(row.status);
      setDispatchFault(folioFailureMessage(err, "The status could not be saved."));
    }
  }

  async function removeProperty(row: SavedParcelProperty) {
    await deleteProperty(row.id);
    clearHoldings();
    setSavedProperties((current) => current.filter((item) => item.id !== row.id));
    setEditingProperty(null);
  }

  async function openProperty(row: SavedParcelProperty, mode: "view" | "edit") {
    setOpeningRecord(true);
    try {
      const full = savedPropertyFromLive(await getProperty(row.id));
      if (mode === "view") setViewingProperty(full);
      else setEditingProperty(full);
    } catch {
      if (mode === "view") setViewingProperty(row);
      else setEditingProperty(row);
    } finally {
      setOpeningRecord(false);
    }
  }

  async function openAsset(row: LiveAsset) {
    setOpeningRecord(true);
    try {
      setEditingAsset(await getAsset(row.id));
    } catch {
      setEditingAsset(row);
    } finally {
      setOpeningRecord(false);
    }
  }

  async function openHolding({ kind, id }: HoldingAddress) {
    setOpeningRecord(true);
    try {
      if (kind === "property") {
        setViewingProperty(savedPropertyFromLive(await getProperty(id)));
        return;
      }
      const row = await getAsset(id);
      // An asset has no page to read in this lens, only its form, so a reader is shown its row instead.
      if (canManageMembers(officeRole(row.office_id))) setEditingAsset(row);
      else setHoldingQuery(row.name);
    } catch {
      setSavedNote("That asset could not be opened.");
    } finally {
      setOpeningRecord(false);
    }
  }

  useOpenHolding(section === "properties" && Boolean(folio.data) && offices.length > 0, (address) => void openHolding(address));

  const fetching = folio.loading || folio.fetching;
  const loadingHeading = openingRecord
    ? "Reading the record…"
    : section === "work-orders"
      ? "Reading the work orders…"
      : section === "assignments"
        ? "Reading the assignments…"
        : section === "purser"
          ? "Reading the crew…"
          : "Reading the folio…";

  return (
    <div className={hideHeader ? "stack" : "page stack"}>
      <div>
        {hideHeader ? null : <PageHeader title="Folio" />}
      </div>

      {folio.failed ? (
        <FolioGhost lens={lens} banner={<FolioNotice fault={folio.fault} onRetry={folio.retry} />} />
      ) : fetching && !folio.data ? (
        <>
          <LoadingQuotes heading={loadingHeading} />
          <FolioGhost lens={lens} />
        </>
      ) : (
        <>
      {openingRecord || (!folio.failed && session.signedIn && (!folio.data || fetching)) ? (
        <LoadingQuotes heading={loadingHeading} />
      ) : null}

      {!folio.data || section !== "properties" ? null : (
          <section className="stack" aria-label="Assets">
            {hideHeader ? null : (
              <h2 className="display" style={{ fontSize: "1.15rem", margin: 0 }}>
                Assets
              </h2>
            )}
            <AttentionStrip
              items={attentionItems(savedProperties, liveAssets, folio.data.queue ?? [])}
            />
            <div className="holdings-toolbar">
              <TableFilter
                search={{
                  value: holdingQuery,
                  onSearch: setHoldingQuery,
                  placeholder: "Search",
                  label: "Search assets",
                }}
                onClear={() => {
                  setHoldingQuery("");
                  setHoldingTags([]);
                  setHoldingMatch("all");
                  setHoldingOffset(0);
                }}
                classNames={TABLE_FILTER}
              />
              <TagPicker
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
              {folio.data && holdings.length > 0 ? (
                <PageControls
                  page={holdingPage}
                  pageSize={PAGE_SIZE}
                  total={holdingTotal}
                  onPage={(next) => setHoldingOffset(next * PAGE_SIZE)}
                  classNames={PAGE_CONTROLS}
                />
              ) : null}
              {canWrite ? (
                <CardActions>
                  <button type="button" className="chip chip-accent" onClick={() => { setAdding(true); setSavedNote(""); }}>
                    Add asset
                  </button>
                </CardActions>
              ) : null}
            </div>
            {savedNote ? <p className="muted" role="status">{savedNote}</p> : null}
            {holdings.length === 0 && folio.data ? (
              <EmptyState
                scene="manor"
                title={holdingTags.length || holdingQuery ? "No assets match these tags." : "No assets yet."}
              />
            ) : folio.data ? (
              <TableShell classNames={TABLE_SHELL}>
                <thead>
                  <tr>
                    {crossOffice ? <th>Office</th> : null}
                    <SortHeader label="Name" col="name" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Tags" col="type" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Place" col="place" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="asc" classNames={SORT_HEADER} />
                    <SortHeader label="Acres" col="acres" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="asc" classNames={{ ...SORT_HEADER, cell: "num" }} />
                    <SortHeader label="Value" col="value" activeCol={holdingSort} dir={holdingDir} onSort={(col, dir) => { setHoldingSort(col); setHoldingDir(dir); }} initialDir="desc" classNames={{ ...SORT_HEADER, cell: "num" }} />
                    <th>Attention</th>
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
                          {row.asset ? <img src={assetTrophy(row.asset).photo} alt="" className="holding-thumb" /> : null}
                          {row.name}
                        </span>
                      </td>
                      <td><TagList tags={row.tags} /></td>
                      <td>{row.place}</td>
                      <td className="num">{row.spec}</td>
                      <td className="num">{row.value == null ? "—" : usd(row.value)}</td>
                      <td>{rowAttention(row, folio.data?.queue ?? [])}</td>
                      <td>
                        <CardActions>
                          {row.property ? (
                            <button
                              type="button"
                              className="chip"
                              onClick={() => void openProperty(row.property!, "view")}
                            >
                              View
                            </button>
                          ) : null}
                          {canManageMembers(officeRole(row.officeId)) ? (
                            <button
                              type="button"
                              className="chip"
                              onClick={() => {
                                if (row.property) void openProperty(row.property, "edit");
                                if (row.asset) void openAsset(row.asset);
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
            ) : null}
          </section>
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
            ) : folio.data ? (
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
                      <td>
                        {item.task}
                        {item.sopId ? <div><Link to={sopHref(item.officeId, item.sopId)}>{sopTitle(item.sopId)}</Link></div> : null}
                      </td>
                      <td>{item.priority}</td>
                      <td>{item.assignee}</td>
                      <td className="num">{item.due}</td>
                      <td>{item.status}</td>
                    </tr>
                  ))}
                </tbody>
              </TableShell>
            ) : null}
            {folio.data && rows.length > 0 ? (
            <PageControls
              page={queuePage}
              pageSize={PAGE_SIZE}
              total={queueTotal}
              onPage={(next) => setQueueOffset(next * PAGE_SIZE)}
              hideSinglePage
              classNames={PAGE_CONTROLS}
            />
            ) : null}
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
          openSop ? (
            <SopReader officeId={openSop.officeId} sopId={openSop.id} editing={params.get("edit") === "1"} subjects={sopSubjects} />
          ) : (
            <SopsPanel officeId={scope === "all" && offices.length === 1 ? offices[0].id : scope} canWrite={canWrite} hideHeading subjects={sopSubjects} />
          )
      )}

      {folio.failed || !folio.data || section !== "budgets" ? null : (
          <BudgetsPanel officeId={scope} canWrite={canWrite} hideHeading />
      )}

      {folio.failed || !folio.data || section !== "renewals" ? null : (
          <section className="stack" aria-label="Renewals">
            <RenewalsPanel officeId={scope} />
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
              {canWrite ? (
                <CardActions>
                  <button type="button" className="chip chip-accent" onClick={startDispatch}>
                    New assignment
                  </button>
                </CardActions>
              ) : null}
            </div>
            {dispatchFault && !dispatchDraft ? <p role="alert" className="muted">{dispatchFault}</p> : null}
            {visibleDispatches.length === 0 && folio.data ? (
              <EmptyState scene="jet" title="No assignments on this folio yet." action={canWrite ? { label: "New assignment", onClick: startDispatch } : undefined} />
            ) : folio.data ? (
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
                        <td style={{ whiteSpace: "normal" }}>
                          {row.title}
                          {row.sopId ? <div><Link to={sopHref(row.officeId, row.sopId)}>{sopTitle(row.sopId)}</Link></div> : null}
                        </td>
                        <td>{row.estate}</td>
                        <td>{staff.find((member) => member.id === row.staffId)?.name ?? row.staffId}</td>
                        <td>
                          <select className="field" aria-label={`Status ${row.title}`} value={row.status} disabled={!canManageMembers(officeRole(row.officeId))} onChange={(e) => void moveDispatch(row, e.target.value as DispatchStatus)}>
                            {DISPATCH_STATUSES.map((s) => (
                              <option key={s} value={s}>{statusLabel(s)}</option>
                            ))}
                          </select>
                        </td>
                        <td className="num">{row.due || "—"}</td>
                        <td>
                          <CardActions>
                            <button type="button" className="chip" onClick={() => editDispatch(row)}>
                              Edit
                            </button>
                          </CardActions>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
                {visibleDispatches.length > 0 ? (
                <PageControls
                  page={dispatchPage}
                  pageSize={PAGE_SIZE}
                  total={dispatchTotal}
                  onPage={(next) => setDispatchOffset(next * PAGE_SIZE)}
                  hideSinglePage
                  classNames={PAGE_CONTROLS}
                />
                ) : null}
              </>
            ) : null}
          </section>
      )}
        </>
      )}

      {adding || prefill ? (
        <FolioModal title="Add asset" onClose={() => { setAdding(false); setPrefill(null); }}>
          <HoldingAddForm
            prefill={prefill}
            suggestions={tagCatalog.map((item) => item.tag)}
            onCancel={() => {
              setAdding(false);
              setPrefill(null);
            }}
            onSavedProperty={(row) => {
              setPrefill(null);
              setAdding(false);
              rememberProperty(row);
              setSavedNote(`Saved ${row.name}.`);
            }}
            onSavedAsset={(row) => {
              rememberAsset(row);
              setAdding(false);
              setSavedNote(`Saved ${row.name}.`);
            }}
            onPrefill={(candidate) => { setPrefill(candidate); setAdding(true); }}
          />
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
        <FolioModal title={dispatchDraft.id ? "Edit assignment" : "New assignment"} onClose={() => setDispatchDraft(null)}>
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
                {dispatchDraft.staffId ? null : <option value="">Choose a crew member</option>}
                {staff.filter((member) => member.officeId === dispatchDraft.officeId).map((member) => (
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
            <div className="form-span form-field">
              <span>SOP to follow</span>
              <RecordPicker
                officeId={dispatchDraft.officeId}
                kinds={["sop"]}
                label="SOP to follow"
                placeholder="Type to find an SOP"
                held={dispatchDraft.sopId ? sopTitle(dispatchDraft.sopId) : ""}
                onPick={(option) => {
                  if (option) setSopTitles((current) => ({ ...current, [option.id]: option.label }));
                  setDispatchDraft({ ...dispatchDraft, sopId: option?.id ?? "", title: dispatchDraft.title || option?.label || "" });
                }}
              />
            </div>
          </div>
          {staff.some((member) => member.officeId === dispatchDraft.officeId) ? null : (
            <p className="muted">This office has no crew yet. Add a person to the crew under People first.</p>
          )}
          {dispatchFault ? <p role="alert" className="muted">{dispatchFault}</p> : null}
          <div className="card-actions" style={{ marginTop: "0.7rem" }}>
            <button type="button" className="chip chip-accent" disabled={savingDispatch || !dispatchDraft.title.trim() || !dispatchDraft.staffId} onClick={() => void saveDispatchDraft()}>
              {savingDispatch ? "Saving…" : "Save"}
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
