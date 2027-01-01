import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { clampPage, filterRows, type SortDir } from "@tollbooth-dpyc/web";
import { PageControls, SortHeader, TableFilter, TableShell, useAppShell } from "@tollbooth-dpyc/web/react";
import {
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
  folioSubjectRef,
  getAsset,
  getProperty,
  listAssets,
  listProperties,
  listStaff as listLiveStaff,
  listTasks,
  savedPropertyFromLive,
  type LiveAsset,
  type LiveTask,
  type TaskStatus,
} from "../lib/mcp.ts";
import { CommissionMarketCard, PurserCard, type CommissionTarget } from "../components/CompositionCards.tsx";
import { clearHoldings, holdingsKey, readHoldings, rememberHoldings } from "../lib/folioHoldings.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { readSopAddress } from "../lib/folioLinks.ts";
import { useOpenHolding, type HoldingAddress } from "../lib/openHolding.ts";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { AssetForm } from "../components/AssetForm.tsx";
import { CardActions } from "../components/CardActions.tsx";
import { OfficeBadge, canManageMembers, useOffice } from "../office.tsx";
import { RenewalsPanel } from "../components/RenewalsPanel.tsx";
import { SopReader } from "../components/SopReader.tsx";
import { SopsPanel } from "../components/SopsPanel.tsx";
import { BudgetsPanel } from "../components/BudgetsPanel.tsx";
import { TasksPanel } from "../components/TasksPanel.tsx";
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
  pageFromOffset,
  sortRows,
} from "../lib/tableUi.ts";
import { ActionButton } from "../components/ActionButton.tsx";
import { DeleteDialog } from "../components/DeleteDialog.tsx";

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
  tasks: LiveTask[],
): AttentionItem[] {
  const items: AttentionItem[] = [];
  const today = todayIso();
  for (const task of tasks) {
    if (task.status === "done") continue;
    const overdue = Boolean(task.due && task.due.slice(0, 10) < today);
    if (task.status === "open" || overdue) {
      items.push({
        id: `task-${task.id}`,
        name: task.subject || task.title,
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

function rowAttention(row: HoldingRow, tasks: LiveTask[]): string {
  const today = todayIso();
  const ref = folioSubjectRef(row.officeId, row.kind, row.id);
  const hits = tasks.filter((task) => task.status !== "done" && task.subject_ref === ref);
  if (hits.some((task) => task.due && task.due.slice(0, 10) < today)) return "Overdue";
  if (hits.some((task) => task.status === "open")) return "Open work";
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
  const [deletingProperty, setDeletingProperty] = useState<SavedParcelProperty | null>(null);
  const [viewingProperty, setViewingProperty] = useState<SavedParcelProperty | null>(null);
  const [openingRecord, setOpeningRecord] = useState(false);
  const [editingAsset, setEditingAsset] = useState<LiveAsset | null>(null);
  const [savedNote, setSavedNote] = useState("");
  const [prefill, setPrefill] = useState<ParcelCandidate | null>(null);
  const [holdingQuery, setHoldingQuery] = useState("");
  const [holdingTags, setHoldingTags] = useState<string[]>([]);
  const [holdingMatch, setHoldingMatch] = useState<TagMatch>("all");
  const [holdingOffset, setHoldingOffset] = useState(0);
  const [tagCatalog, setTagCatalog] = useState<{ tag: string; count: number }[]>([]);
  const [holdingSort, setHoldingSort] = useState("");
  const [holdingDir, setHoldingDir] = useState<SortDir>("asc");
  const [taskOffset, setTaskOffset] = useState(0);
  const [taskStatus, setTaskStatus] = useState<TaskStatus | "">("");
  const [staff, setStaff] = useState<StaffMember[]>([]);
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
  const folio = useFolioLoad(session.signedIn && prices.ready, `${section}:${scope}:${holdingOffset}:${holdingTags.join(",")}:${holdingMatch}:${taskOffset}:${taskStatus}`, async () => {
    const officeId = scope === "all" ? "all" : scope;
    const needHoldings = section === "properties" || section === "sops" || section === "commissions";
    const holdingPage = section === "properties" ? { limit: PAGE_SIZE, offset: holdingOffset } : SUBJECT_PAGE;
    const tagFilter = section === "properties" && holdingTags.length
      ? { tags: serializeTags(holdingTags), match: holdingMatch }
      : {};
    const holdKey = holdingsKey(officeId, holdingTags.join(","), holdingMatch);
    const held = needHoldings && section === "properties" && holdingOffset === 0 ? readHoldings(holdKey) : null;
    const reuse = held && held.limit >= PAGE_SIZE ? held : null;
    const [taskPage, staffPage, propertyPage, assetPage] = await Promise.all([
      section === "tasks" || section === "commissions" || section === "properties"
        ? listTasks(officeId, section === "tasks" ? { limit: PAGE_SIZE, offset: taskOffset, ...(taskStatus ? { status: taskStatus } : {}) } : SUBJECT_PAGE)
        : Promise.resolve(emptyPage),
      section === "purser" ? listLiveStaff(officeId) : Promise.resolve(emptyPage),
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
    if (section === "tasks" && !taskStatus) rememberSectionCount("tasks", taskPage.total);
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
      taskTotal: taskPage.total,
      tasks: taskPage.rows as LiveTask[],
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
    };
  });

  useEffect(() => {
    if (!folio.data) {
      setStaff([]);
      setSavedProperties([]);
      setLiveAssets([]);
      setTagCatalog([]);
      return;
    }
    setStaff(folio.data.staff);
    setSavedProperties(folio.data.properties);
    setLiveAssets(folio.data.assets);
    setTagCatalog(folio.data.tagsInUse ?? []);
  }, [folio.data]);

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

  const visibleStaff = staff.filter((row) => matches(row.officeId) || crossOffice);
  const commissionTargets: CommissionTarget[] = [
    ...liveAssets
      .filter((row) => matches(row.office_id))
      .map((row) => ({ officeId: row.office_id, kind: "asset" as const, id: row.id, name: row.name, title: "Work on " + row.name })),
    ...savedProperties
      .filter((row) => matches(row.officeId))
      .map((row) => ({ officeId: row.officeId, kind: "property" as const, id: row.id, name: row.name, title: "Work at " + row.name })),
    ...(folio.data?.tasks ?? [])
      .filter((task) => matches(task.office_id) && task.status !== "done")
      .map((task) => ({
        officeId: task.office_id,
        kind: "task" as const,
        id: task.id,
        name: task.subject ? `${task.title} (${task.subject})` : task.title,
        title: task.title,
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
  const defaultOffice: OfficeId = scope === "all" ? (offices[0]?.id ?? "") : scope;
  const canWrite = canManageMembers(officeRole(scope === "all" ? defaultOffice : scope));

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
    : section === "tasks"
      ? "Reading the Tasks…"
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
              items={attentionItems(savedProperties, liveAssets, folio.data.tasks)}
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
                  <ActionButton action="add" accent onClick={() => { setAdding(true); setSavedNote(""); }}>
                    Add asset
                  </ActionButton>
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
                      <td>{rowAttention(row, folio.data?.tasks ?? [])}</td>
                      <td>
                        <CardActions>
                          {row.property ? (
                            <ActionButton action="view" label="View" onClick={() => void openProperty(row.property!, "view")} />
                          ) : null}
                          {canManageMembers(officeRole(row.officeId)) ? (
                            <ActionButton action="edit" label="Edit" onClick={() => {
                                if (row.property) void openProperty(row.property, "edit");
                                if (row.asset) void openAsset(row.asset);
                              }} />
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

      {folio.failed || !folio.data || section !== "tasks" ? null : (
        <TasksPanel
          tasks={folio.data.tasks.filter((row) => matches(row.office_id))}
          total={folio.data.taskTotal}
          offset={taskOffset}
          onOffset={setTaskOffset}
          status={taskStatus}
          onStatus={(next) => { setTaskStatus(next); setTaskOffset(0); }}
          officeId={defaultOffice}
          onSaved={folio.retry}
        />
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
          onDelete={() => setDeletingProperty(editingProperty)}
        />
      ) : null}

      {deletingProperty ? (
        <DeleteDialog
          noun="property"
          name={deletingProperty.name}
          onDelete={() => removeProperty(deletingProperty)}
          onClose={() => setDeletingProperty(null)}
        >
          Its zones, SOPs, budgets, expenses, bookings, valuations, service records and files go with it. Its assets stay. This can’t be undone.
        </DeleteDialog>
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
    </div>
  );
}
