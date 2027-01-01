import { useEffect, useMemo, useState } from "react";
import { TableFilter, useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { FolioGhost } from "../components/FolioGhost.tsx";
import { LoadingQuotes } from "../components/LoadingQuotes.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { AssetPager } from "../components/AssetPager.tsx";
import { HoldingSpotlight } from "../components/HoldingSpotlight.tsx";
import { TagSelect } from "../components/TagSelect.tsx";
import { TrophyGallery } from "../components/TrophyGallery.tsx";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { getProperty, listAssets, listProperties, saveFamilyOffice, savedPropertyFromLive, type LiveAsset } from "../lib/mcp.ts";
import { TABLE_FILTER } from "../lib/tableUi.ts";
import { mergeTagCounts, serializeTags, tagsFromRecord, tagsInUse, type TagMatch } from "../lib/tags.ts";
import { assetTrophy, foldAttached, propertyTrophy, type TrophyItem } from "../lib/trophy.ts";
import { forgetFolioSession, forgetFolioSessions } from "../lib/folioSession.ts";
import { clearHoldings, holdingsKey, readHoldings, rememberHoldings } from "../lib/folioHoldings.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
import { useOpenHolding } from "../lib/openHolding.ts";
import { usePriceSignals } from "../lib/usePriceSignals.ts";
import { useLens } from "../lens.tsx";
import { useOffice } from "../office.tsx";

function CreateOffice({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState("");
  const [place, setPlace] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      await saveFamilyOffice({ name: trimmed, short: trimmed, place: place.trim() });
      onCreated();
    } catch {
      setError("The family office could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card form-card" aria-label="Create a family office">
      <h2 className="display" style={{ fontSize: "1.15rem", margin: "0 0 0.7rem" }}>
        Create a family office
      </h2>
      <div className="form-grid">
        <label>
          Name
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Place
          <input className="field" value={place} onChange={(e) => setPlace(e.target.value)} />
        </label>
      </div>
      {error ? <p className="muted">{error}</p> : null}
      <div className="card-actions" style={{ marginTop: "0.7rem" }}>
        <button type="button" className="chip chip-accent" onClick={() => void save()} disabled={busy}>
          Save family office
        </button>
      </div>
    </section>
  );
}

export default function Principal({ hideHeader = false }: { hideHeader?: boolean }) {
  const { matches, scope, offices, officesFailed, officesFault, retryOffices } = useOffice();
  const { session } = useAppShell();
  const { lens, setLens } = useLens();
  const [selected, setSelected] = useState<TrophyItem | null>(null);
  const [lastOpen, setLastOpen] = useState("");
  const [openingRecord, setOpeningRecord] = useState(false);
  const [edits, setEdits] = useState<Record<string, SavedParcelProperty | LiveAsset>>({});
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [match, setMatch] = useState<TagMatch>("all");
  const prices = usePriceSignals();
  const folioKey = `${scope}:${selectedTags.join(",")}:${match}`;
  const folio = useFolioLoad(session.signedIn && prices.ready, folioKey, async () => {
    const officeId = scope === "all" ? "all" : scope;
    const tagFilter = selectedTags.length ? { tags: serializeTags(selectedTags), match } : {};
    const key = holdingsKey(officeId, selectedTags.join(","), match);
    const held = readHoldings(key);
    if (held && held.limit >= 50) {
      return { assets: held.assets, properties: held.properties, tags: held.tagsInUse };
    }
    const [page, propertyPage] = await Promise.all([
      listAssets(officeId, { limit: 50, offset: 0, ...tagFilter }),
      listProperties(officeId, { limit: 50, offset: 0, ...tagFilter }),
    ]);
    const nextProperties = propertyPage.rows.map(savedPropertyFromLive);
    const catalog = mergeTagCounts(propertyPage.tags_in_use, page.tags_in_use);
    const tagsInUseNow = catalog.length ? catalog : tagsInUse([
      ...nextProperties.map((row) => ({ tags: tagsFromRecord(row, "property") })),
      ...page.rows.map((row) => ({ tags: tagsFromRecord(row, "asset") })),
    ]);
    rememberHoldings({
      key,
      properties: nextProperties,
      assets: page.rows,
      propertyTotal: propertyPage.total,
      assetTotal: page.total,
      tagsInUse: tagsInUseNow,
      limit: 50,
    });
    if (!selectedTags.length) rememberSectionCount("properties", propertyPage.total + page.total);
    return { assets: page.rows, properties: nextProperties, tags: tagsInUseNow };
  });

  const cards = useMemo(() => (folio.data?.assets ?? []).map((row) => (edits[row.id] as LiveAsset | undefined) ?? row).filter((asset) => matches(asset.office_id)), [matches, folio.data, edits]);
  const visibleProperties = useMemo(
    () => (folio.data?.properties ?? []).map((row) => (edits[row.id] as SavedParcelProperty | undefined) ?? row).filter((row) => matches(row.officeId)),
    [matches, folio.data, edits],
  );
  const tagCatalog = folio.data?.tags ?? [];
  const trophies = useMemo(
    () => foldAttached([
      ...visibleProperties.map((row) => propertyTrophy(row, row.image_ref)),
      ...cards.map(assetTrophy),
    ]).filter((item) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return [item, ...(item.attached ?? [])].some((one) => `${one.name} ${one.tags.join(" ")}`.toLowerCase().includes(q));
    }),
    [visibleProperties, cards, query],
  );
  const loadFailed = folio.failed || officesFailed;
  const fetching = folio.loading || folio.fetching;
  const filteredEmpty = Boolean(folio.data) && trophies.length === 0 && (selectedTags.length > 0 || query.trim());

  // Keep this page's copy current, and make every other list read the saved record again.
  function remember(id: string, row: SavedParcelProperty | LiveAsset) {
    setEdits((current) => ({ ...current, [id]: row }));
    clearHoldings();
    forgetFolioSession(folioKey);
    forgetFolioSessions("properties:");
  }

  useEffect(() => {
    const listed = trophies.flatMap((item) => [item, ...(item.attached ?? [])]);
    if (selected && !listed.some((item) => item.id === selected.id && item.kind === selected.kind)) setSelected(null);
  }, [trophies, selected]);

  // The open asset's place in the carousel. An implement stands just after the asset it is kept with.
  const sameItem = (a: TrophyItem, b: TrophyItem) => a.id === b.id && a.kind === b.kind;
  const own = selected ? trophies.findIndex((item) => sameItem(item, selected)) : -1;
  const at = own >= 0 || !selected ? own : trophies.findIndex((item) => item.attached?.some((one) => sameItem(one, selected)));
  const before = own >= 0 ? trophies[own - 1] : trophies[at];
  const after = at >= 0 ? trophies[at + 1] : undefined;
  const readInFull = useMemo(() => new Map<string, SavedParcelProperty>(), [folio.data]);

  /** Show a neighbour at once from the list, then fill in the rest of a property when it arrives. */
  function step(by: -1 | 1) {
    const item = by > 0 ? after : before;
    if (!item) return;
    const held = readInFull.get(item.id);
    setSelected(held ? propertyTrophy(held, held.image_ref) : item);
    if (held || item.kind !== "property") return;
    void getProperty(item.id)
      .then((answer) => {
        const full = savedPropertyFromLive(answer);
        readInFull.set(item.id, full);
        setSelected((current) => (current?.property && current.property === item.property ? propertyTrophy(full, full.image_ref) : current));
      })
      .catch(() => undefined);
  }

  function openItem(item: TrophyItem) {
    if (item.kind !== "property") {
      setSelected(item);
      return;
    }
    setOpeningRecord(true);
    void getProperty(item.id)
      .then((full) => setSelected(propertyTrophy(savedPropertyFromLive(full), full.image_ref)))
      .catch(() => setSelected(item))
      .finally(() => setOpeningRecord(false));
  }

  useOpenHolding(Boolean(folio.data), ({ kind, id }) => {
    const item = trophies.flatMap((one) => [one, ...(one.attached ?? [])]).find((one) => one.kind === kind && one.id === id);
    if (item) openItem(item);
  });

  return (
    <div className={hideHeader ? "stack" : "page stack"}>
      <div>
        {hideHeader ? null : <PageHeader title="Assets" />}
      </div>
      {loadFailed ? (
        <FolioGhost
          lens={lens}
          banner={<FolioNotice fault={folio.failed ? folio.fault : officesFault} onRetry={folio.failed ? folio.retry : retryOffices} />}
        />
      ) : fetching && !folio.data ? (
        <>
          <LoadingQuotes heading="Reading the folio…" />
          <FolioGhost lens={lens} />
        </>
      ) : (
        <>
          {openingRecord || (session.signedIn && !folio.data) ? (
            <LoadingQuotes heading={openingRecord ? "Reading the record…" : "Reading the folio…"} />
          ) : null}
          {folio.data && !selected && (trophies.length > 0 || tagCatalog.length > 0 || selectedTags.length > 0 || query) ? (
            <div className="assets-board" aria-busy={fetching}>
              <div className="holdings-toolbar">
                <TableFilter
                  search={{
                    value: query,
                    onSearch: setQuery,
                    placeholder: "Search",
                    label: "Search assets",
                  }}
                  onClear={() => {
                    setQuery("");
                    setSelectedTags([]);
                    setMatch("all");
                  }}
                  classNames={TABLE_FILTER}
                />
                <TagSelect
                  tags={tagCatalog}
                  selected={selectedTags}
                  match={match}
                  onSelected={setSelectedTags}
                  onMatch={setMatch}
                />
              </div>
              {trophies.length ? (
                <TrophyGallery
                  items={trophies}
                  startAt={lastOpen}
                  filter={`${folioKey}:${query.trim()}`}
                  onOpen={openItem}
                />
              ) : null}
            </div>
          ) : null}
          {trophies.length === 0 && folio.data ? (
            offices.length === 0 ? (
              <>
                <EmptyState scene="manor" title="No family office on this folio yet." action={{ label: "Create a family office", onClick: () => setCreating(true) }} />
                {creating ? (
                  <CreateOffice
                    onCreated={() => {
                      setCreating(false);
                      retryOffices();
                      folio.retry();
                    }}
                  />
                ) : null}
              </>
            ) : (
              <EmptyState
                scene="manor"
                title={filteredEmpty ? "No assets match these tags." : "No assets on this folio yet."}
                action={filteredEmpty ? undefined : { label: "Add", onClick: () => setLens("steward") }}
              />
            )
          ) : null}
        </>
      )}
      {selected && !loadFailed ? (
        <AssetPager
          id={`${selected.kind}-${selected.id}`}
          name={selected.name}
          position={at + 1}
          total={trophies.length}
          previous={before?.name}
          next={after?.name}
          onStep={step}
          onClose={() => {
            const card = trophies[at] ?? selected;
            setLastOpen(`${card.kind}-${card.id}`);
            setSelected(null);
          }}
        >
          <HoldingSpotlight
            item={selected}
            onOpen={setSelected}
            onPropertyChange={(next) => {
              remember(next.id, next);
              readInFull.set(next.id, next);
              setSelected(propertyTrophy(next, next.image_ref));
            }}
            onAssetChange={(next) => {
              remember(next.id, next);
              setSelected({ ...assetTrophy(next), attached: selected.attached });
            }}
          />
        </AssetPager>
      ) : null}
    </div>
  );
}
