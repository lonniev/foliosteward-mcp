import { useEffect, useMemo, useState } from "react";
import { TableFilter, useAppShell } from "@tollbooth-dpyc/web/react";
import { EmptyState, FolioNotice } from "../components/FolioNotice.tsx";
import { FolioGhost, LoadAction } from "../components/FolioGhost.tsx";
import { LoadingQuotes } from "../components/LoadingQuotes.tsx";
import { PageHeader } from "../components/PageHeader.tsx";
import { HoldingSpotlight } from "../components/HoldingSpotlight.tsx";
import { TagFilter } from "../components/TagFilter.tsx";
import { TrophyGallery } from "../components/TrophyGallery.tsx";
import type { SavedParcelProperty } from "../data/parcels.ts";
import { getProperty, listAssets, listProperties, saveFamilyOffice, savedPropertyFromLive } from "../lib/mcp.ts";
import { TABLE_FILTER } from "../lib/tableUi.ts";
import { mergeTagCounts, serializeTags, tagsFromRecord, tagsInUse, type TagMatch } from "../lib/tags.ts";
import { assetTrophy, propertyTrophy, type TrophyItem } from "../lib/trophy.ts";
import { holdingsKey, readHoldings, rememberHoldings } from "../lib/folioHoldings.ts";
import { rememberSectionCount } from "../lib/folioCounts.ts";
import { useFolioLoad } from "../lib/useFolioLoad.ts";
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
  const [openingRecord, setOpeningRecord] = useState(false);
  const [properties, setProperties] = useState<SavedParcelProperty[]>([]);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [match, setMatch] = useState<TagMatch>("all");
  const [tagCatalog, setTagCatalog] = useState<{ tag: string; count: number }[]>([]);
  const prices = usePriceSignals();
  const [asked, setAsked] = useState(false);
  const listsAuto = prices.mayAutoCall("list_properties") && prices.mayAutoCall("list_assets");
  const folio = useFolioLoad(session.signedIn && prices.ready && (listsAuto || asked), `${scope}:${selectedTags.join(",")}:${match}`, async () => {
    const officeId = scope === "all" ? "all" : scope;
    const tagFilter = selectedTags.length ? { tags: serializeTags(selectedTags), match } : {};
    const key = holdingsKey(officeId, selectedTags.join(","), match);
    const held = readHoldings(key);
    if (held && held.limit >= 50) {
      setProperties(held.properties);
      setTagCatalog(held.tagsInUse);
      return held.assets;
    }
    const [page, propertyPage] = await Promise.all([
      listAssets(officeId, { limit: 50, offset: 0, ...tagFilter }),
      listProperties(officeId, { limit: 50, offset: 0, ...tagFilter }),
    ]);
    const nextProperties = propertyPage.rows.map(savedPropertyFromLive);
    setProperties(nextProperties);
    const catalog = mergeTagCounts(propertyPage.tags_in_use, page.tags_in_use);
    const tagsInUseNow = catalog.length ? catalog : tagsInUse([
      ...nextProperties.map((row) => ({ tags: tagsFromRecord(row, "property") })),
      ...page.rows.map((row) => ({ tags: tagsFromRecord(row, "asset") })),
    ]);
    setTagCatalog(tagsInUseNow);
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
    return page.rows;
  });

  const cards = useMemo(() => (folio.data ?? []).filter((asset) => matches(asset.office_id)), [matches, folio.data]);
  const visibleProperties = properties.filter((row) => matches(row.officeId));
  const trophies = useMemo(
    () => [
      ...visibleProperties.map((row) => propertyTrophy(row, row.image_ref)),
      ...cards.map(assetTrophy),
    ].filter((item) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return `${item.name} ${item.tags.join(" ")}`.toLowerCase().includes(q);
    }),
    [visibleProperties, cards, query],
  );
  const loadFailed = folio.failed || officesFailed;
  const waitingToAsk = session.signedIn && prices.ready && !listsAuto && !asked;
  const fetching = folio.loading || folio.fetching;
  const filteredEmpty = Boolean(folio.data) && trophies.length === 0 && (selectedTags.length > 0 || query.trim());

  useEffect(() => {
    if (selected && !trophies.some((item) => item.id === selected.id && item.kind === selected.kind)) setSelected(null);
  }, [trophies, selected]);

  return (
    <div className={hideHeader ? "stack" : "page stack"}>
      <div>
        {hideHeader ? null : <PageHeader title="Properties" />}
      </div>
      {loadFailed ? (
        <FolioGhost
          lens={lens}
          banner={<FolioNotice fault={folio.failed ? folio.fault : officesFault} onRetry={folio.failed ? folio.retry : retryOffices} />}
        />
      ) : waitingToAsk ? (
        <FolioGhost lens={lens} banner={<LoadAction label="Load properties" onClick={() => setAsked(true)} />} />
      ) : (
        <>
          {openingRecord || (session.signedIn && (!folio.data || fetching)) ? (
            <LoadingQuotes heading={openingRecord ? "Reading the record…" : "Reading the folio…"} />
          ) : null}
          {folio.data && (trophies.length > 0 || tagCatalog.length > 0 || selectedTags.length > 0 || query) ? (
            <div className="holdings-toolbar">
              <TableFilter
                search={{
                  value: query,
                  onSearch: setQuery,
                  placeholder: "Search",
                  label: "Search holdings",
                }}
                onClear={() => {
                  setQuery("");
                  setSelectedTags([]);
                  setMatch("all");
                }}
                classNames={TABLE_FILTER}
              />
              <TagFilter
                tags={tagCatalog}
                selected={selectedTags}
                match={match}
                onSelected={setSelectedTags}
                onMatch={setMatch}
              />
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
                title={filteredEmpty ? "No holdings match these tags." : "No properties or assets on this folio yet."}
                action={filteredEmpty ? undefined : { label: "Add", onClick: () => setLens("steward") }}
              />
            )
          ) : trophies.length ? (
            <TrophyGallery
              items={trophies}
              selectedId={selected?.id}
              onOpen={(item) => {
                if (item.kind === "property") {
                  setOpeningRecord(true);
                  void getProperty(item.id)
                    .then((full) => setSelected(propertyTrophy(savedPropertyFromLive(full), full.image_ref)))
                    .catch(() => setSelected(item))
                    .finally(() => setOpeningRecord(false));
                  return;
                }
                setSelected(item);
              }}
            />
          ) : null}
        </>
      )}
      {selected && !loadFailed ? (
        <HoldingSpotlight
          item={selected}
          onClose={() => setSelected(null)}
          onPropertyChange={(next) => {
            setProperties((current) => current.map((item) => (item.id === next.id ? next : item)));
            setSelected(propertyTrophy(next, next.image_ref));
          }}
        />
      ) : null}
    </div>
  );
}
